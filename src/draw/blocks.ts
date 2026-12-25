import { filled, PICTURE, size, type Blocks, type Line, type View } from '../geometry/blocks';
import type { Pt } from '../geometry/glyphs';
import { add, apply, dot, IDENTITY, scale, turnX, turnY, type M3, type V3 } from '../geometry/vec';
import { ends } from '../questions/views/grade';
import type { Ink } from './draw';

const LIGHT: V3 = [-0.35, 0.6, 0.72];
const FACES: { n: V3; a: V3; b: V3 }[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((n) => {
  const [a, b] = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).filter((x) => dot(x, n as unknown as V3) === 0);
  return { n: n as unknown as V3, a: a!, b: b! };
});

/** Turns the object so that the named view faces you square on. */
export const FACING: Record<View, M3> = { front: IDENTITY, top: turnX(Math.PI / 2), right: turnY(-Math.PI / 2) };
export { PICTURE };

/** The object, seen from any direction. An edge is drawn only where two faces really meet at an angle. */
export function drawBlocks(s: Blocks, view: M3, labels = true): Ink[] {
  const has = filled(s), mid = scale(size(s), 0.5);
  const at = (p: V3): Pt => { const q = apply(view, add(p, scale(mid, -1))); return [q[0], -q[1]]; };
  const full = (p: V3) => has(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2]));
  const depth = (c: V3) => dot(view[2], c);
  const out: Ink[] = [];
  // Equal cubes on a grid never overlap out of order when painted by distance.
  for (const c of [...s].sort((p, q) => depth(p) - depth(q))) for (const f of FACES) {
    const toward = dot(view[2], f.n);
    if (toward < 1e-6 || has(c[0] + f.n[0], c[1] + f.n[1], c[2] + f.n[2])) continue;
    const mid3: V3 = add(add(c, [0.5, 0.5, 0.5]), scale(f.n, 0.5));
    const corner = (a: number, b: number) => add(mid3, add(scale(f.a, a / 2), scale(f.b, b / 2)));
    const poly = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)].map(at);
    const lit = Math.max(0, dot(apply(view, f.n), LIGHT));
    out.push({ polys: [poly], cls: 'solid', shadow: 0.36 * (1 - lit) });
    const edges: Pt[][] = [];
    for (const [along, across] of [[f.a, f.b], [f.b, f.a]] as const) for (const k of [-1, 1]) {
      const beside = add(mid3, scale(across, k)); // middle of the neighbouring square in the same plane
      const under = full(add(beside, scale(f.n, -0.5))), over = full(add(beside, scale(f.n, 0.5)));
      if (under && !over) continue; // flush: the surface carries straight on
      edges.push([-1, 1].map((e) => at(add(mid3, add(scale(across, k / 2), scale(along, e / 2))))));
    }
    if (edges.length) {
      out.push({ polys: edges, cls: 'line solid', open: true });
      // One dot per cube length along the edges, to match the drawing grid.
      out.push({ polys: edges.flat().map((p) => [p, p]), cls: 'tick', open: true });
    }
  }
  if (labels) {
    const [w, , d] = size(s);
    const tag = (p: V3, text: string) => out.push({ polys: [[at(p)]], cls: 'side', text });
    // Name a side only while it faces you. From above, FRONT marks the near edge.
    if (view[2][2] > 0.05 || view[2][1] > 0.95) tag([w / 2, view[2][2] > 0.95 ? -0.4 : -0.15, d + 0.7], 'FRONT');
    if (view[2][0] > 0.05) tag([w + 0.7, view[2][0] > 0.95 ? -0.4 : -0.15, d / 2], 'RIGHT');
  }
  return out;
}

const lineInk = (lines: Line[], x: number, y: number): Ink[] => {
  const poly = ({ a, b }: Line): Pt[] => [[x + a[0], y - a[1]], [x + b[0], y - b[1]]];
  // Visible lines last: where the two meet, the solid one wins.
  return [true, false].map((h): Ink => ({ polys: lines.filter((l) => l.hidden === h).map(poly), cls: h ? 'dash' : 'solidline', open: true })).filter((k) => k.polys.length);
};

/** Unit segments from the drawing grid (y up), drawn on a grid n units tall. */
export function segmentInks(keys: Iterable<string>, n: number, cls: string): Ink[] {
  const polys = [...keys].map((k) => ends(k).map(([x, y]): Pt => [x, n - y]));
  return polys.length ? [{ polys, cls, open: true }] : [];
}
export interface Sheet { inks: Ink[]; box: { x: number; y: number; w: number; h: number } }
/** The answer sheet, third-angle: top above front, right beside front. */
export function drawSheet(s: Blocks, lines: Record<View, Line[]>, asked: readonly View[]): Sheet {
  const [w, h, d] = size(s);
  const GAP = 1, inks: Ink[] = [];
  const label = (x: number, y: number, text: string) => inks.push({ polys: [[[x, y]]], cls: 'side', text });
  if (asked.length === 1) {
    inks.push(...lineInk(lines.front, 0, h));
    label(w / 2, h + 0.4, 'FRONT');
    return { inks, box: { x: -0.4, y: -0.3, w: w + 0.8, h: h + 1.1 } };
  }
  const x2 = w + GAP, y1 = d + GAP;
  // Light guides show how the views line up.
  const guides: Pt[][] = [[[0, d], [0, y1]], [[w, d], [w, y1]], [[w, y1], [x2, y1]], [[w, y1 + h], [x2, y1 + h]]];
  inks.push({ polys: guides, cls: 'guide', open: true });
  inks.push(...lineInk(lines.top, 0, d), ...lineInk(lines.front, 0, y1 + h), ...lineInk(lines.right, x2, y1 + h));
  label(w / 2, y1 + h + 0.4, 'FRONT'); label(x2 + d / 2, y1 + h + 0.4, 'RIGHT'); label(w / 2, -0.35, 'TOP');
  return { inks, box: { x: -0.3, y: -0.8, w: x2 + d + 0.6, h: y1 + h + 1.6 } };
}
