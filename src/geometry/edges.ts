import { SPOT_FRAMES } from './cube';
import type { Blocks, Line, View } from './blocks';
import { add, dot, scale, type V3 } from './vec';

/**
 * The independent method. Treats the object as a solid you can only ask "is this point inside?".
 * Finds its real 3D edges, projects them, and walks from each edge toward the viewer to see if it is covered.
 * Returns unit segments, keyed for comparison. A visible line wins over a hidden one in the same place.
 */
export function projectedEdges(s: Blocks, view: View): Map<string, 'visible' | 'hidden'> {
  const inside = (p: V3) => s.some((c) => p[0] > c[0] && p[0] < c[0] + 1 && p[1] > c[1] && p[1] < c[1] + 1 && p[2] > c[2] && p[2] < c[2] + 1);
  const { u, v, n } = SPOT_FRAMES[view];
  const out = new Map<string, 'visible' | 'hidden'>();
  const corners = s.flatMap((c) => [0, 1].flatMap((a) => [0, 1].flatMap((b) => [0, 1].map((d): V3 => [c[0] + a, c[1] + b, c[2] + d]))));
  const u0 = Math.min(...corners.map((p) => dot(p, u))), v0 = Math.min(...corners.map((p) => dot(p, v)));
  const AX: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let axis = 0; axis < 3; axis++) {
    if (dot(AX[axis]!, n) !== 0) continue; // seen end on: a point
    const side = AX.find((a, k) => k !== axis && dot(a, n) === 0)!;
    for (let x = 0; x <= 3; x++) for (let y = 0; y <= 3; y++) for (let z = 0; z <= 3; z++) {
      const start: V3 = [x, y, z], mid = add(start, scale(AX[axis]!, 0.5));
      const q = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => inside(add(mid, add(scale(side, a! * 0.25), scale(n, b! * 0.25)))));
      const count = q.filter(Boolean).length;
      const flat = count === 0 || count === 4 || (count === 2 && q[0] !== q[2]); // nothing, solid through, or a smooth face
      if (flat) continue;
      const open = [-0.25, 0.25].some((a) => ![0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25].some((t) => inside(add(mid, add(scale(side, a), scale(n, t))))));
      const end = add(start, AX[axis]!);
      const key = [start, end].map((p) => `${dot(p, u) - u0},${dot(p, v) - v0}`).sort().join(' ');
      if (open || !out.has(key)) out.set(key, open ? 'visible' : 'hidden');
    }
  }
  return out;
}

/** Drafted lines cut into the same unit segments. */
export function unitSegments(lines: Line[]): Map<string, 'visible' | 'hidden'> {
  const out = new Map<string, 'visible' | 'hidden'>();
  for (const { a, b, hidden } of lines) {
    const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    const at = (k: number) => `${a[0] + ((b[0] - a[0]) * k) / n},${a[1] + ((b[1] - a[1]) * k) / n}`;
    for (let k = 0; k < n; k++) out.set([at(k), at(k + 1)].sort().join(' '), hidden ? 'hidden' : 'visible');
  }
  return out;
}
