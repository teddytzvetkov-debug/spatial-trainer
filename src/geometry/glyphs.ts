/**
 * The marks printed on faces, as polygons in a [-1,1] square with y up. Filled even-odd.
 * Every mark is its own mirror image left to right, so mirroring a cube never creates a mark that isn't in the set.
 * Rotational symmetry is measured from the polygons, never declared.
 */
export type Pt = readonly [number, number];
export interface Glyph { id: string; name: string; polys: Pt[][] }

const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const circle = (r: number, cx = 0, cy = 0): Pt[] =>
  Array.from({ length: 32 }, (_, i): Pt => {
    const a = (i * Math.PI) / 16;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
const spin45 = (p: Pt[]): Pt[] => p.map(([x, y]): Pt => [(x - y) * Math.SQRT1_2, (x + y) * Math.SQRT1_2]);
const w = 0.19;
const plus: Pt[] = [[-w, -.68], [w, -.68], [w, -w], [.68, -w], [.68, w], [w, w], [w, .68], [-w, .68], [-w, w], [-.68, w], [-.68, -w], [-w, -w]];

const list: Glyph[] = [
  { id: 'dot', name: 'dot', polys: [circle(.34)] },
  { id: 'ring', name: 'ring', polys: [circle(.66), circle(.42)] },
  { id: 'target', name: 'bullseye', polys: [circle(.7), circle(.52), circle(.27)] },
  { id: 'plus', name: 'plus', polys: [plus] },
  { id: 'ex', name: 'X', polys: [spin45(plus)] },
  { id: 'four', name: 'four dots', polys: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => circle(.2, x! * .4, y! * .4)) },
  { id: 'frame', name: 'square frame', polys: [rect(-.66, -.66, .66, .66), rect(-.42, -.42, .42, .42)] },
  { id: 'solid', name: 'solid square', polys: [rect(-.58, -.58, .58, .58)] },

  { id: 'bar', name: 'stripe', polys: [rect(-.22, -1, .22, 1)] },
  { id: 'twin', name: 'double stripe', polys: [rect(-.6, -1, -.28, 1), rect(.28, -1, .6, 1)] },
  { id: 'ibeam', name: 'I-beam', polys: [[[-.56, -.74], [.56, -.74], [.56, -.5], [.13, -.5], [.13, .5], [.56, .5], [.56, .74], [-.56, .74], [-.56, .5], [-.13, .5], [-.13, -.5], [-.56, -.5]]] },
  { id: 'glass', name: 'hourglass', polys: [[[-.8, -.74], [.8, -.74], [0, 0]], [[-.8, .74], [0, 0], [.8, .74]]] },

  { id: 'arrow', name: 'arrow', polys: [[[-.17, -.72], [.17, -.72], [.17, .02], [.58, .02], [0, .74], [-.58, .02], [-.17, .02]]] },
  { id: 'tee', name: 'T', polys: [[[-.17, -.68], [.17, -.68], [.17, .3], [.64, .3], [.64, .66], [-.64, .66], [-.64, .3], [-.17, .3]]] },
  { id: 'half', name: 'half block', polys: [rect(-.74, .04, .74, .74)] },
  { id: 'chevron', name: 'chevron', polys: [[[-.68, -.5], [-.68, -.06], [0, .6], [.68, -.06], [.68, -.5], [0, .14]]] },
  { id: 'channel', name: 'U-channel', polys: [[[-.62, .64], [-.62, -.64], [.62, -.64], [.62, .64], [.3, .64], [.3, -.32], [-.3, -.32], [-.3, .64]]] },
  { id: 'pin', name: 'map pin', polys: [circle(.38, 0, .34), circle(.19, 0, .34), rect(-.1, -.78, .1, -.05)] },
];

export const GLYPHS: Readonly<Record<string, Glyph>> = Object.fromEntries(list.map((g) => [g.id, g]));
export const GLYPH_IDS = list.map((g) => g.id);

/** Turns a point clockwise by quarter turns. */
export const turnPt = ([x, y]: Pt, t: number): Pt => {
  for (let i = 0; i < ((t % 4) + 4) % 4; i++) [x, y] = [y, -x];
  return [x + 0, y + 0];
};
const fingerprint = (polys: Pt[][]) =>
  polys.map((p) => p.map(([x, y]) => `${Math.round(x * 1e4) + 0},${Math.round(y * 1e4) + 0}`).sort().join(' ')).sort().join('|');

/** Number of quarter turns before the mark looks the same: 1 (dot), 2 (stripe) or 4 (arrow). */
export const TURN_PERIOD: Readonly<Record<string, 1 | 2 | 4>> = Object.fromEntries(
  list.map((g) => {
    const base = fingerprint(g.polys);
    const looksSame = (t: number) => fingerprint(g.polys.map((p) => p.map((q) => turnPt(q, t)))) === base;
    return [g.id, looksSame(1) ? 1 : looksSame(2) ? 2 : 4];
  }),
);

export const byPeriod = (p: 1 | 2 | 4) => GLYPH_IDS.filter((id) => TURN_PERIOD[id] === p);

/** Is the point inked? Used only to measure how different two marks look. */
export function inked(id: string, turn: number, x: number, y: number): boolean {
  const [px, py] = turnPt([x, y], -turn);
  let odd = false;
  for (const poly of GLYPHS[id]!.polys)
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i]!, [xj, yj] = poly[j]!;
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) odd = !odd;
    }
  return odd;
}
