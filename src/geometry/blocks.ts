import { apply, transpose, mul, turnX, turnY, type M3, type V3 } from './vec';

/** A solid made of unit cubes. x runs right, y up, z toward someone looking at the front. Lowest corner is 0,0,0. */
export type Cell3 = readonly [number, number, number];
export type Blocks = readonly Cell3[];
export type View = 'front' | 'top' | 'right';
export const VIEWS3: readonly View[] = ['front', 'top', 'right'];

/** A line in a view, in cube units from the view's lower left corner. */
export interface Line { a: readonly [number, number]; b: readonly [number, number]; hidden: boolean }

export const size = (s: Blocks): V3 => [0, 1, 2].map((k) => Math.max(...s.map((c) => c[k]!)) + 1) as unknown as V3;
export const filled = (s: Blocks) => {
  const set = new Set(s.map((c) => c.join()));
  return (x: number, y: number, z: number) => set.has(`${x},${y},${z}`);
};
export const settle = (s: Blocks): Blocks => {
  const lo = [0, 1, 2].map((k) => Math.min(...s.map((c) => c[k]!)));
  return s.map((c): Cell3 => [c[0] - lo[0]!, c[1] - lo[1]!, c[2] - lo[2]!]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
};

/** Cubes along one line of sight, nearest first, as a string of 0s and 1s. */
function column(s: Blocks, view: View): { w: number; h: number; at(i: number, j: number): string } {
  const [w, h, d] = size(s), has = filled(s);
  const line = (n: number, f: (k: number) => boolean) => Array.from({ length: n }, (_, k) => (f(n - 1 - k) ? '1' : '0')).join('');
  if (view === 'front') return { w, h, at: (i, j) => line(d, (k) => has(i, j, k)) };
  if (view === 'top') return { w, h: d, at: (i, j) => line(h, (k) => has(i, k, d - 1 - j)) };
  return { w: d, h, at: (i, j) => line(w, (k) => has(k, j, d - 1 - i)) };
}

/**
 * The drafted view, from the cube grid alone. Between two neighbouring lines of sight there is an edge
 * exactly when they pass through different cubes. It is visible when the first cube met is at a different
 * depth, and hidden otherwise. Cubes that sit flush give no line.
 */
export function draft(s: Blocks, view: View): Line[] {
  const { w, h, at } = column(s, view);
  const out: Line[] = [];
  const kind = (p: string, q: string) => {
    const [a, b] = [p.indexOf('1'), q.indexOf('1')];
    return p === q || (a < 0 && b < 0) ? '' : a !== b ? 'v' : 'h';
  };
  const run = (n: number, m: number, k: (i: number, j: number) => string, line: (i: number, j0: number, j1: number) => Pick<Line, 'a' | 'b'>) => {
    for (let i = 0; i <= n; i++) {
      let from = 0, cur = '';
      for (let j = 0; j <= m; j++) {
        const now = j < m ? k(i, j) : '';
        if (now === cur) continue;
        if (cur) out.push({ ...line(i, from, j), hidden: cur === 'h' });
        cur = now; from = j;
      }
    }
  };
  run(w, h, (i, j) => kind(at(i - 1, j), at(i, j)), (i, a, b) => ({ a: [i, a], b: [i, b] }));
  run(h, w, (j, i) => kind(at(i, j - 1), at(i, j)), (j, a, b) => ({ a: [a, j], b: [b, j] }));
  return out;
}

/** Pictures are drawn a little off isometric, so separate corners never line up by accident. */
export const PICTURE: M3 = mul(turnX((28 * Math.PI) / 180), turnY((-38 * Math.PI) / 180));
const TOWARD = apply(transpose(PICTURE), [0, 0, 1]);

/** Can the viewer of the picture see this point, past every cube? */
export function inSight(s: Blocks, p: V3): boolean {
  return !s.some((c) => {
    let near = 1e-6, far = Infinity;
    for (let k = 0; k < 3; k++) {
      const a = (c[k]! - p[k]!) / TOWARD[k]!, b = (c[k]! + 1 - p[k]!) / TOWARD[k]!;
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    return far - near > 1e-9;
  });
}

/**
 * Does every cube show? With the stated rule that anything out of sight is empty, the picture then fits
 * exactly one object: the cubes you can see.
 */
export function settled(s: Blocks): boolean {
  const has = filled(s);
  const steps = [0.1, 0.3, 0.5, 0.7, 0.9];
  for (const [x, y, z] of s) {
    let open = 0;
    for (const a of steps) for (const b of steps) {
      if (!has(x, y, z + 1) && inSight(s, [x + a, y + b, z + 1])) open++;
      if (!has(x + 1, y, z) && inSight(s, [x + 1, y + a, z + b])) open++;
      if (!has(x, y + 1, z) && inSight(s, [x + a, y + 1, z + b])) open++;
    }
    if (open < 6) return false; // under about a quarter of one face
  }
  return true;
}
