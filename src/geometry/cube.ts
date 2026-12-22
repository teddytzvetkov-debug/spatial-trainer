import { TURN_PERIOD } from './glyphs';
import { fold, upOf, type Frame, type Mark, type Net, type Shape } from './net';
import { apply, neg, ROTATIONS, same, type M3, type V3 } from './vec';

export interface Painted { g: string; n: V3; up: V3 }
export type PaintedCube = readonly Painted[];

/** The three faces you see: front-left, right and top. Turns are relative to the frames below. */
export type Spot = 'front' | 'right' | 'top';
export type CubeView = Record<Spot, Mark>;
export const SPOTS: readonly Spot[] = ['front', 'right', 'top'];
export const SPOT_FRAMES: Record<Spot, Frame> = {
  front: { n: [0, 0, 1], v: [0, 1, 0], u: [1, 0, 0] },
  right: { n: [1, 0, 0], v: [0, 1, 0], u: [0, 0, -1] },
  top: { n: [0, 1, 0], v: [0, 0, -1], u: [1, 0, 0] },
};

export const tidyMark = (m: Mark): Mark => ({ g: m.g, t: (((m.t % 4) + 4) % 4) % TURN_PERIOD[m.g]! });
export const markKey = (m: Mark) => { const k = tidyMark(m); return `${k.g}${k.t}`; };
const turnIn = (f: Frame, up: V3) => [0, 1, 2, 3].find((t) => same(upOf(f, t), up))!;

export const paint = (net: Net, root = 0): PaintedCube =>
  fold(net.shape, root).map((f, i) => ({ g: net.marks[i]!.g, n: f.n, up: upOf(f, net.marks[i]!.t) }));

export const rotate = (cube: PaintedCube, m: M3): PaintedCube =>
  cube.map((p) => ({ g: p.g, n: apply(m, p.n), up: apply(m, p.up) }));

/** Exact mirror image. Valid because every mark is left-right symmetric. */
export const mirror = (cube: PaintedCube): PaintedCube => {
  const flip = (a: V3): V3 => [-a[0] + 0, a[1], a[2]];
  return cube.map((p) => ({ g: p.g, n: flip(p.n), up: flip(p.up) }));
};

export function look(cube: PaintedCube, m: M3): CubeView {
  const at = (s: Spot): Mark => {
    const f = SPOT_FRAMES[s];
    const p = cube.find((q) => same(apply(m, q.n), f.n))!;
    return tidyMark({ g: p.g, t: turnIn(f, apply(m, p.up)) });
  };
  return { front: at('front'), right: at('right'), top: at('top') };
}
export const viewKey = (v: CubeView) => SPOTS.map((s) => markKey(v[s])).join('/');

/** Same three faces around the same corner, however the cube is stood. */
export function cornerKey(v: CubeView): string {
  const faces = SPOTS.map((s): Painted => ({ g: v[s].g, n: SPOT_FRAMES[s].n, up: upOf(SPOT_FRAMES[s], v[s].t) }));
  return ROTATIONS.filter((m) => faces.every((f) => apply(m, f.n).every((x) => x >= 0)))
    .map((m) => viewKey(look(faces, m))).sort()[0]!;
}

export const shows = (cube: PaintedCube, v: CubeView) => {
  const k = viewKey(v);
  return ROTATIONS.some((m) => viewKey(look(cube, m)) === k);
};

const SIX: Frame[] = SPOTS.flatMap((s) => {
  const f = SPOT_FRAMES[s];
  return [f, { n: neg(f.n), v: f.v, u: neg(f.u) }];
});
const wholeKey = (cube: PaintedCube) =>
  SIX.map((f) => { const p = cube.find((q) => same(q.n, f.n))!; return markKey({ g: p.g, t: turnIn(f, p.up) }); }).join('/');
export const cubeKey = (cube: PaintedCube) => ROTATIONS.map((m) => wholeKey(rotate(cube, m))).sort()[0]!;

/** Prints a cube's marks onto any net outline so that the outline folds into that cube. */
export function unfoldOnto(cube: PaintedCube, shape: Shape): Net {
  return {
    shape,
    marks: fold(shape).map((f) => {
      const p = cube.find((q) => same(q.n, f.n))!;
      return tidyMark({ g: p.g, t: turnIn(f, p.up) });
    }),
  };
}

export interface Fit { m: M3; wrongFace: Spot[]; wrongTurn: Spot[] }
/** The way of standing the cube that comes closest to a view: most marks in place first, then fewest turned. */
export function closest(cube: PaintedCube, v: CubeView): Fit {
  let best: Fit | null = null;
  for (const m of ROTATIONS) {
    const got = look(cube, m);
    const wrongFace = SPOTS.filter((s) => got[s].g !== v[s].g);
    const wrongTurn = SPOTS.filter((s) => got[s].g === v[s].g && markKey(got[s]) !== markKey(v[s]));
    if (!best || wrongFace.length * 4 + wrongTurn.length < best.wrongFace.length * 4 + best.wrongTurn.length)
      best = { m, wrongFace, wrongTurn };
  }
  return best!;
}
