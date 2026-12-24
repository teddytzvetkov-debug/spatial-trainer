import { GLYPHS, turnPt, type Pt } from '../geometry/glyphs';
import { SPOT_FRAMES, SPOTS, type CubeView, type Spot } from '../geometry/cube';
import { foldTo, type Mark, type Net, type PlacedFrame, type Shape } from '../geometry/net';
import { add, apply, dot, IDENTITY, mul, scale, turnX, turnY, type M3, type V3 } from '../geometry/vec';

/** Everything on screen is a list of these. The pictures come from the same frames the tests check. */
export interface Ink {
  polys: Pt[][];
  cls: string;
  open?: boolean;
  opacity?: number;
  text?: string;
  /** Share of shadow mixed into the face colour, so neighbouring squares blend with no seam. */
  shadow?: number;
}
export interface Quad {
  frame: PlacedFrame;
  mark?: Mark;
  tone?: 'hot' | 'bad' | 'gap';
  ghost?: boolean;
  note?: string;
  edges?: { side: number; label: string; hot?: boolean }[];
}

/** Isometric: all three faces of a cube are foreshortened equally. */
export const ISO: M3 = mul(turnX(Math.atan(Math.SQRT1_2)), turnY(-Math.PI / 4));
const LIGHT: V3 = [-0.35, 0.6, 0.72];

const at = (f: PlacedFrame, x: number, y: number): V3 => add(f.center, add(scale(f.u, x), scale(f.v, y)));
const flat = (p: V3): Pt => [p[0], -p[1]];

const overlap = (a: Pt[], b: Pt[]) => {
  for (const poly of [a, b])
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!, q = poly[(i + 1) % poly.length]!;
      const nx = q[1] - p[1], ny = p[0] - q[0];
      const len = Math.hypot(nx, ny);
      if (len < 1e-6) continue;
      const on = (s: Pt[]) => s.map(([x, y]) => (x * nx + y * ny) / len);
      const sa = on(a), sb = on(b);
      if (Math.max(...sa) <= Math.min(...sb) + 1e-4 || Math.max(...sb) <= Math.min(...sa) + 1e-4) return false;
    }
  return true;
};

/** Far to near. A square goes in front of another when it lies wholly on the viewer's side of its plane. */
function paintOrder(frames: PlacedFrame[], corners: V3[][]): number[] {
  const screen = corners.map((c) => c.map(flat));
  const relation = (a: number, b: number): number => {
    const f = frames[a]!;
    if (Math.abs(f.n[2]) < 1e-6) return 0;
    const s = corners[b]!.map((p) => dot(add(p, scale(f.center, -1)), f.n) * Math.sign(f.n[2]));
    if (s.every((x) => x > -1e-6) && s.some((x) => x > 1e-6)) return 1;
    if (s.every((x) => x < 1e-6) && s.some((x) => x < -1e-6)) return -1;
    return 0;
  };
  const behind = frames.map(() => new Set<number>());
  for (let a = 0; a < frames.length; a++)
    for (let b = a + 1; b < frames.length; b++) {
      if (!overlap(screen[a]!, screen[b]!)) continue;
      const r = relation(a, b) || -relation(b, a) || Math.sign(frames[b]!.center[2] - frames[a]!.center[2]);
      if (r > 0) behind[b]!.add(a); else behind[a]!.add(b);
    }
  const out: number[] = [];
  const state = frames.map(() => 0);
  const visit = (i: number) => {
    if (state[i]) return;
    state[i] = 1;
    behind[i]!.forEach(visit);
    out.push(i);
  };
  frames.map((_, i) => i).sort((a, b) => frames[a]!.center[2] - frames[b]!.center[2]).forEach(visit);
  return out;
}

export function drawQuads(quads: Quad[], view: M3): Ink[] {
  const frames = quads.map(({ frame: f }): PlacedFrame => ({
    u: apply(view, f.u), v: apply(view, f.v), n: apply(view, f.n), center: apply(view, f.center),
  }));
  const corners = frames.map((f) => [at(f, -1, 1), at(f, 1, 1), at(f, 1, -1), at(f, -1, -1)]);
  const out: Ink[] = [];
  for (const i of paintOrder(frames, corners)) {
    const q = quads[i]!, f = frames[i]!;
    const poly = corners[i]!.map(flat);
    const printSide = f.n[2] > -1e-9;
    const opacity = q.ghost ? 0.16 : 1;
    const lit = Math.max(0, dot(f.n, LIGHT) * (printSide ? 1 : -1));
    const tone = q.tone ? ` ${q.tone}` : '';
    out.push({ polys: [poly], cls: (printSide ? 'face' : 'back') + tone, opacity });
    if (!q.ghost) out.push({ polys: [poly], cls: 'shade', opacity: (q.tone === 'hot' ? 0.12 : 0.3) * (1 - lit) });
    if (printSide && q.mark) {
      const t = q.mark.t;
      out.push({
        polys: GLYPHS[q.mark.g]!.polys.map((p) => p.map((k) => { const [x, y] = turnPt(k, t); return flat(at(f, x, y)); })),
        cls: 'mark', opacity: q.ghost ? 0.3 : 1,
      });
    }
    if (printSide && q.tone === 'gap') out.push({ polys: [[flat(f.center)]], cls: 'ask', text: '?' });
    out.push({ polys: [poly], cls: 'line' + tone, opacity: q.ghost ? 0.4 : 1 });
    if (printSide && q.note) out.push({ polys: [[flat(at(f, 0, q.mark || q.tone === 'gap' ? -0.76 : 0))]], cls: 'note', text: q.note });
    if (printSide) for (const e of q.edges ?? []) {
      const [dx, dy] = [[0, 1], [1, 0], [0, -1], [-1, 0]][e.side]!;
      const [k, inset] = [0.8, 0.85];
      const end = (s: number) => flat(at(f, dx! * inset + (dx ? 0 : s * k), dy! * inset + (dy ? 0 : s * k)));
      out.push({ polys: [[end(-1), end(1)]], cls: e.hot ? 'edge hot' : 'edge', open: true });
      if (e.label) out.push({ polys: [[flat(at(f, dx! * 0.46, dy! * 0.46))]], cls: e.hot ? 'tag hot' : 'tag', text: e.label });
    }
  }
  return out;
}

export const netQuads = (shape: Shape, root: number, angle: number, dress: (i: number) => Omit<Quad, 'frame'>): Quad[] =>
  foldTo(shape, root, angle).map((frame, i) => ({ frame, ...dress(i) }));

export const drawNet = (net: Net, dress: (i: number) => Omit<Quad, 'frame'> = (i) => ({ mark: net.marks[i] })): Ink[] =>
  drawQuads(netQuads(net.shape, 0, 0, dress), IDENTITY);

export const drawCube = (v: CubeView, bad: readonly Spot[] = []): Ink[] =>
  drawQuads(SPOTS.map((s) => ({
    frame: { ...SPOT_FRAMES[s], center: SPOT_FRAMES[s].n }, mark: v[s], ...(bad.includes(s) ? { tone: 'bad' as const } : {}),
  })), ISO);

export const drawTile = (m: Mark, tone?: Quad['tone']): Ink[] =>
  drawQuads([{ frame: { u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1], center: [0, 0, 0] }, mark: m, tone }], IDENTITY);

export interface Box { x: number; y: number; w: number; h: number }
export function boxOf(inks: Ink[], pad = 0.15): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const k of inks) for (const p of k.polys) for (const [x, y] of p) {
    const [a, b] = k.cls === 'side' ? [0.55, 0.15] : [0, 0]; // room for a word
    x0 = Math.min(x0, x - a); x1 = Math.max(x1, x + a); y0 = Math.min(y0, y - b); y1 = Math.max(y1, y + b);
  }
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
}
/** Same scale for a set of pictures: widen each box to the largest, keeping it centred. */
export function matchBoxes(boxes: Box[]): Box[] {
  const w = Math.max(...boxes.map((b) => b.w)), h = Math.max(...boxes.map((b) => b.h));
  return boxes.map((b) => ({ x: b.x - (w - b.w) / 2, y: b.y - (h - b.h) / 2, w, h }));
}
