import { foldTo, type Shape } from '../geometry/net';
import { apply, IDENTITY, matOf, mul, quatOf, slerp, type M3 } from '../geometry/vec';
import { ISO } from './draw';

export const ease = (a: number, b: number, t: number) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
export const CLOSED_AT = 0.68;
/** Partly folded, when the halfway question is asked. Not 45 degrees: from this angle some squares would be edge-on. */
export const HALFWAY = 0.31;


const Q_FLAT = quatOf(IDENTITY), Q_ISO = quatOf(ISO);
/** t runs 0 to 1: tip the net over, fold it shut, then turn the cube to match the picture. */
export function sceneView(stand: M3, t: number): M3 {
  if (t <= 0) return IDENTITY;
  if (t >= 1) return mul(ISO, stand);
  // Tip gently at first, so squares don't hide each other at the halfway stop, then the rest of the way.
  if (t < CLOSED_AT) return matOf(slerp(Q_FLAT, Q_ISO, 0.45 * ease(0, 0.28, t) + 0.55 * ease(HALFWAY, CLOSED_AT, t)));
  return matOf(slerp(Q_ISO, quatOf(mul(ISO, stand)), ease(CLOSED_AT + 0.02, 1, t)));
}
export const foldAngle = (t: number) => (t >= CLOSED_AT ? Math.PI / 2 : (ease(0.1, CLOSED_AT, t) * Math.PI) / 2);

/** How much of a square can be seen at time t: its size on screen after foreshortening, less what others cover. 1 is flat and clear. */
export function visibleShare(shape: Shape, root: number, cell: number, t: number): number {
  const view = sceneView(IDENTITY, t);
  const f = foldTo(shape, root, foldAngle(t)).map((q) => ({
    u: apply(view, q.u), v: apply(view, q.v), n: apply(view, q.n), c: apply(view, q.center),
  }));
  const me = f[cell]!;
  if (me.n[2] <= 0) return 0; // only the blank side shows
  let open = 0;
  const STEPS = [-0.8, -0.4, 0, 0.4, 0.8];
  for (const a of STEPS) for (const b of STEPS) {
    const p = [0, 1, 2].map((k) => me.c[k]! + a * me.u[k]! + b * me.v[k]!);
    const covered = f.some((o, i) => {
      if (i === cell || Math.abs(o.n[2]) < 1e-6) return false;
      const z = o.c[2] - ((p[0]! - o.c[0]) * o.n[0] + (p[1]! - o.c[1]) * o.n[1]) / o.n[2];
      if (z <= p[2]! + 1e-6) return false;
      const d = [p[0]! - o.c[0], p[1]! - o.c[1], z - o.c[2]];
      const along = (x: readonly number[]) => Math.abs(d[0]! * x[0]! + d[1]! * x[1]! + d[2]! * x[2]!);
      return along(o.u) < 1 && along(o.v) < 1;
    });
    if (!covered) open++;
  }
  return (open / 25) * me.n[2];
}
