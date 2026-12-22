import { add, cross, neg, same, scale, type V3 } from './vec';

/** A printed mark. t = clockwise quarter turns as seen by someone facing the print. */
export interface Mark { g: string; t: number }
export interface Cell { r: number; c: number } // r grows downward, c to the right
export type Shape = readonly Cell[];
export interface Net { shape: Shape; marks: Mark[] }

/** A face in space: right, up and outward normal of its print. right x up = out. */
export interface Frame { u: V3; v: V3; n: V3 }
export interface PlacedFrame extends Frame { center: V3 }

const STEPS = [[-1, 0], [0, 1], [1, 0], [0, -1]] as const; // up, right, down, left

export interface Hinge { parent: number; child: number; side: number }
/** The net as a tree of hinges hanging from a root cell. */
export function hinges(shape: Shape, root: number): Hinge[] {
  const out: Hinge[] = [];
  const seen = new Set([root]);
  const queue = [root];
  while (queue.length) {
    const p = queue.shift()!;
    STEPS.forEach(([dr, dc], side) => {
      const child = shape.findIndex((k) => k.r === shape[p]!.r + dr && k.c === shape[p]!.c + dc);
      if (child >= 0 && !seen.has(child)) {
        seen.add(child);
        out.push({ parent: p, child, side });
        queue.push(child);
      }
    });
  }
  return out;
}

export const sideDir = (f: Frame, side: number): V3 => [f.v, f.u, neg(f.v), neg(f.u)][side]!;

/**
 * Folds the net. angle 0 is flat, PI/2 is closed. Printed side faces the viewer (+z) and every
 * hinge folds away from the viewer, so print ends up outside. Closed cube is centred on the origin.
 */
export function foldTo(shape: Shape, root: number, angle: number): PlacedFrame[] {
  const closed = angle === Math.PI / 2;
  const cos = closed ? 0 : Math.cos(angle), sin = closed ? 1 : Math.sin(angle);
  const out: PlacedFrame[] = [];
  out[root] = { u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1], center: [0, 0, 1] };
  for (const h of hinges(shape, root)) {
    const p = out[h.parent]!;
    const d = sideDir(p, h.side);
    const n = add(scale(p.n, cos), scale(d, sin));
    const d2 = add(scale(d, cos), scale(p.n, -sin));
    const [u, v] = [[p.u, d2], [d2, p.v], [p.u, neg(d2)], [neg(d2), p.v]][h.side]! as [V3, V3];
    out[h.child] = { u, v, n, center: add(add(p.center, d), d2) };
  }
  return out;
}
export const fold = (shape: Shape, root = 0): Frame[] => foldTo(shape, root, Math.PI / 2);

/** The cell with the shortest longest path to the others: folding from it looks tidiest. */
export function hub(shape: Shape): number {
  let best = 0, bestCost = Infinity;
  shape.forEach((_, i) => {
    const depth = [0, 0, 0, 0, 0, 0];
    let cost = 0;
    for (const h of hinges(shape, i)) {
      depth[h.child] = depth[h.parent]! + 1;
      cost = Math.max(cost, depth[h.child]! * 10) + depth[h.child]! * 0.1;
    }
    if (cost < bestCost) { best = i; bestCost = cost; }
  });
  return best;
}

const tidy = (cells: Shape): Cell[] => {
  const r0 = Math.min(...cells.map((k) => k.r)), c0 = Math.min(...cells.map((k) => k.c));
  return cells.map((k) => ({ r: k.r - r0, c: k.c - c0 })).sort((a, b) => a.r - b.r || a.c - b.c);
};
const shapeKey = (cells: Shape) => tidy(cells).map((k) => `${k.r}${k.c}`).join();
/** The 8 ways to turn and flip a net outline. */
export const variants = (s: Shape): Cell[][] => {
  const out: Cell[][] = [];
  let cur = s.slice();
  for (let flip = 0; flip < 2; flip++) {
    for (let q = 0; q < 4; q++) { out.push(tidy(cur)); cur = cur.map((k) => ({ r: k.c, c: -k.r })); }
    cur = cur.map((k) => ({ r: k.r, c: -k.c }));
  }
  return [...new Map(out.map((v) => [shapeKey(v), v])).values()];
};

/** Every cube net, found by growing all six-square shapes and keeping those that fold onto six different faces. */
export const ALL_NETS: readonly Shape[] = (() => {
  let grown = new Map<string, Cell[]>([['00', [{ r: 0, c: 0 }]]]);
  for (let size = 2; size <= 6; size++) {
    const next = new Map<string, Cell[]>();
    for (const s of grown.values())
      for (const k of s)
        for (const [dr, dc] of STEPS) {
          const cell = { r: k.r + dr, c: k.c + dc };
          if (s.some((q) => q.r === cell.r && q.c === cell.c)) continue;
          const cand = [...s, cell];
          const key = variants(cand).map(shapeKey).sort()[0]!;
          if (!next.has(key)) next.set(key, tidy(cand));
        }
    grown = next;
  }
  return [...grown.values()].filter((s) => {
    const f = fold(s);
    return f.every((a, i) => f.every((b, j) => i === j || !same(a.n, b.n)));
  });
})();

export const width = (s: Shape) => Math.max(...s.map((k) => k.c)) + 1;
export const height = (s: Shape) => Math.max(...s.map((k) => k.r)) + 1;
/** A strip of four with one square on each side: the familiar family. */
export const isFourStrip = (s: Shape) =>
  variants(s).some((v) => height(v) === 3 && width(v) === 4 && v.filter((k) => k.r === 1).length === 4);

export const upOf = (f: Frame, t: number): V3 => [f.v, f.u, neg(f.v), neg(f.u)][((t % 4) + 4) % 4]!;
export const rightOf = (up: V3, n: V3): V3 => cross(up, n);
