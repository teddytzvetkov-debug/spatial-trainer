export type V3 = readonly [number, number, number];
export type M3 = readonly [V3, V3, V3]; // rows

// "+ 0" turns -0 into 0 so integer vectors compare cleanly.
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k + 0, a[1] * k + 0, a[2] * k + 0];
export const neg = (a: V3): V3 => scale(a, -1);
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1] + 0,
  a[2] * b[0] - a[0] * b[2] + 0,
  a[0] * b[1] - a[1] * b[0] + 0,
];
export const same = (a: V3, b: V3) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
export const apply = (m: M3, a: V3): V3 => [dot(m[0], a) + 0, dot(m[1], a) + 0, dot(m[2], a) + 0];
export const transpose = (m: M3): M3 => [
  [m[0][0], m[1][0], m[2][0]],
  [m[0][1], m[1][1], m[2][1]],
  [m[0][2], m[1][2], m[2][2]],
];
export const mul = (a: M3, b: M3): M3 => {
  const t = transpose(b);
  return [apply(t, a[0]), apply(t, a[1]), apply(t, a[2])];
};
export const IDENTITY: M3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

const AXES: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** The 24 rotations of a cube. No reflections: the third row is always the cross product of the first two. */
export const ROTATIONS: readonly M3[] = AXES.flatMap((x) =>
  AXES.filter((y) => dot(x, y) === 0).map((y): M3 => [x, y, cross(x, y)]),
);

export type Quat = readonly [number, number, number, number]; // w x y z
export function quatOf(m: M3): Quat {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const t = a + e + i;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [s / 4, (h - f) / s, (c - g) / s, (d - b) / s]; }
  if (a > e && a > i) { const s = Math.sqrt(1 + a - e - i) * 2; return [(h - f) / s, s / 4, (b + d) / s, (c + g) / s]; }
  if (e > i) { const s = Math.sqrt(1 + e - a - i) * 2; return [(c - g) / s, (b + d) / s, s / 4, (f + h) / s]; }
  const s = Math.sqrt(1 + i - a - e) * 2;
  return [(d - b) / s, (c + g) / s, (f + h) / s, s / 4];
}
export function matOf([w, x, y, z]: Quat): M3 {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
}
export function slerp(a: Quat, b: Quat, t: number): Quat {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const sign = d < 0 ? -1 : 1;
  d = Math.min(1, Math.abs(d));
  const th = Math.acos(d);
  const [p, q] = th < 1e-5 ? [1 - t, t] : [Math.sin((1 - t) * th) / Math.sin(th), Math.sin(t * th) / Math.sin(th)];
  const r = [0, 1, 2, 3].map((i) => a[i]! * p + b[i]! * q * sign);
  const n = Math.hypot(...r);
  return [r[0]! / n, r[1]! / n, r[2]! / n, r[3]! / n];
}
export const turnX = (a: number): M3 => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
export const turnY = (a: number): M3 => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
