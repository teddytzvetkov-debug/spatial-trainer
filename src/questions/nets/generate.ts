import type { Rng } from '../../engine/rng';
import type { Draft, Level } from '../../engine/types';
import { byPeriod } from '../../geometry/glyphs';
import { cornerKey, cubeKey, look, mirror, paint, shows, unfoldOnto, viewKey, type CubeView, type PaintedCube } from '../../geometry/cube';
import { ALL_NETS, fold, height, isFourStrip, sideDir, upOf, variants, width, type Mark, type Net, type Shape } from '../../geometry/net';
import { add, neg, ROTATIONS, same } from '../../geometry/vec';
import { cubeFault, viewFault } from './diagnose';
import { LETTERS, type Edge, type NetBody } from './model';

export const FOLD_RULE = 'Printed side faces you. Fold away from you, so the print ends up outside.';

const FOUR_STRIP = ALL_NETS.filter(isFourStrip);
/** Nets are laid out wider than tall so they stay large on a phone. */
const lay = (rng: Rng, s: Shape): Shape => rng.pick(variants(s).filter((v) => width(v) >= height(v)));

function marksFor(level: Level, rng: Rng): Mark[] {
  const plain = byPeriod(1), stripes = byPeriod(2), arrows = byPeriod(4);
  let ids: string[];
  if (level <= 2) ids = rng.shuffle(plain).slice(0, 6);
  else if (level === 3) ids = [...rng.shuffle([...stripes, ...arrows]).slice(0, 3), ...rng.shuffle(plain).slice(0, 3)];
  else {
    // Repeated marks: a face can no longer be found by its symbol alone.
    const kinds = rng.shuffle([...rng.shuffle(arrows).slice(0, 2), rng.pick([...stripes, ...arrows])]);
    const counts = rng.pick([[2, 2, 2], [3, 2, 1], [1, 2, 3]]);
    ids = kinds.flatMap((k, i) => Array<string>(counts[i]!).fill(k));
  }
  return rng.shuffle(ids).map((g) => ({ g, t: level <= 2 ? 0 : rng.int(4) }));
}

/** One deliberate change to a cube. Whether it is a fair wrong answer is decided afterwards, never assumed. */
function spoil(cube: PaintedCube, rng: Rng): PaintedCube {
  const kind = rng.int(3);
  if (kind === 0) return mirror(cube);
  const i = rng.int(6);
  if (kind === 1) {
    const f = cube[i]!;
    const [x, y, z] = [f.n, f.up, [f.up[1] * f.n[2] - f.up[2] * f.n[1], f.up[2] * f.n[0] - f.up[0] * f.n[2], f.up[0] * f.n[1] - f.up[1] * f.n[0]] as const];
    const up = upOf({ n: x, v: y, u: z }, 1 + rng.int(3));
    return cube.map((p, j) => (j === i ? { ...p, up } : p));
  }
  const j = (i + 1 + rng.int(5)) % 6;
  return cube.map((p, k) => (k === i ? { ...p, g: cube[j]!.g } : k === j ? { ...p, g: cube[i]!.g } : p));
}

const anyView = (cube: PaintedCube, rng: Rng) => look(cube, rng.pick(ROTATIONS));

function wrongViews(cube: PaintedCube, wanted: string[][], taken: Set<string>, rng: Rng): CubeView[] | null {
  const out: CubeView[] = [];
  for (const tags of wanted) {
    let found: CubeView | null = null;
    for (let i = 0; i < 150 && !found; i++) {
      const v = anyView(spoil(cube, rng), rng);
      const fault = viewFault(cube, v);
      if (fault && tags.includes(fault.tag) && !taken.has(cornerKey(v))) found = v;
    }
    if (!found) return null;
    taken.add(cornerKey(found));
    out.push(found);
  }
  return out;
}

const WRONG: Record<Level, string[][]> = {
  // Never more than one 'opposite': spotting those needs a rule of thumb, not folding. See tests/shortcut.test.ts.
  1: [['opposite'], ['mirror'], ['mirror']],
  2: [['opposite'], ['mirror'], ['mirror']],
  3: [['quarter-turn', 'half-turn'], ['quarter-turn', 'mirror'], ['opposite', 'mirror']],
  4: [['quarter-turn'], ['quarter-turn', 'mirror'], ['quarter-turn', 'half-turn', 'mirror']],
  5: [['quarter-turn'], ['quarter-turn', 'mirror'], ['quarter-turn', 'half-turn', 'mirror']],
};

/** Shuffles options and reports where the right one landed. Right one must come first. */
function place<T>(rng: Rng, options: T[]): { options: T[]; answer: number } {
  const order = rng.shuffle(options.map((_, i) => i));
  return { options: order.map((i) => options[i]!), answer: order.indexOf(0) };
}

const draft = (body: NetBody, answer: number, prompt: string, convention = FOLD_RULE): Draft<NetBody> =>
  ({ format: body.kind, prompt, convention, response: { kind: 'choice', optionCount: 4, answer }, body });

export function generate(level: Level, rng: Rng): Draft<NetBody> | null {
  const r = rng.next();
  const kind: NetBody['kind'] =
    level === 1 ? (r < .85 ? 'whichCube' : 'opposite')
    : level === 2 ? (r < .7 ? 'whichCube' : 'notCube')
    : level === 3 ? (r < .45 ? 'whichCube' : r < .7 ? 'notCube' : 'edge')
    : level === 4 ? (r < .4 ? 'whichCube' : r < .6 ? 'notCube' : r < .8 ? 'missing' : 'edge')
    : (r < .55 ? 'whichNet' : 'sameCube');

  const shape = lay(rng, rng.pick(level === 1 ? FOUR_STRIP : ALL_NETS));
  const net: Net = { shape, marks: marksFor(level, rng) };
  const cube = paint(net);

  switch (kind) {
    case 'whichCube': {
      const right = anyView(cube, rng);
      const wrong = wrongViews(cube, WRONG[level], new Set([cornerKey(right)]), rng);
      if (!wrong) return null;
      const p = place(rng, [right, ...wrong]);
      return draft({ kind, net, options: p.options }, p.answer, 'Which cube does this net fold into?');
    }
    case 'notCube': {
      const taken = new Set<string>();
      const wrong = wrongViews(cube, [rng.pick(WRONG[level])], taken, rng);
      if (!wrong) return null;
      const fine: CubeView[] = [];
      for (let i = 0; i < 80 && fine.length < 3; i++) {
        const v = anyView(cube, rng);
        if (!taken.has(cornerKey(v))) { taken.add(cornerKey(v)); fine.push(v); }
      }
      if (fine.length < 3) return null;
      const p = place(rng, [wrong[0]!, ...fine]);
      return draft({ kind, net, options: p.options }, p.answer, 'Three of these fold from the net. Which one can’t?');
    }
    case 'opposite': {
      const f = fold(shape);
      const asked = rng.int(6);
      const right = f.findIndex((x) => same(x.n, neg(f[asked]!.n)));
      const others = rng.shuffle([0, 1, 2, 3, 4, 5].filter((i) => i !== asked && i !== right)).slice(0, 3);
      const p = place(rng, [right, ...others]);
      return draft({ kind, net, asked, cells: p.options }, p.answer, 'Which face ends up opposite the marked one?');
    }
    case 'edge': return edgeQuestion(net, level, rng);
    case 'missing': {
      const view = anyView(cube, rng);
      const gaps = net.marks.flatMap((m, i) => (byPeriod(4).includes(m.g) ? [i] : []));
      const gap = rng.pick(gaps);
      const right = net.marks[gap]!;
      const all = [0, 1, 2, 3].map((k): Mark => ({ g: right.g, t: (right.t + k) % 4 }));
      // Fair only if exactly one way of filling the gap can give this picture.
      const works = all.filter((m) => shows(paint({ shape, marks: net.marks.map((x, i) => (i === gap ? m : x)) }), view));
      if (works.length !== 1) return null;
      const p = place(rng, all);
      return draft({ kind, net, gap, view, options: p.options }, p.answer, 'The net folds into this cube. Which tile fills the gap?');
    }
    case 'whichNet': {
      const view = anyView(cube, rng);
      const wanted = WRONG[5];
      const nets = wrongNets(cube, 3, [shape], rng, (c, i) => {
        const fault = viewFault(c, view);
        return !!fault && wanted[i]!.includes(fault.tag);
      });
      if (!nets) return null;
      const p = place(rng, [net, ...nets]);
      return draft({ kind, view, options: p.options }, p.answer, 'Which net folds into this cube?');
    }
    case 'sameCube': {
      const used = [shape];
      const twin = unfoldOnto(turned(cube, rng), freshShape(used, rng));
      used.push(twin.shape);
      const nets = wrongNets(cube, 3, used, rng, (c) => ['turned', 'mirror', 'swapped'].includes(cubeFault(cube, c)?.tag ?? ''));
      if (!nets) return null;
      const p = place(rng, [twin, ...nets]);
      return draft({ kind, net, options: p.options }, p.answer, 'Which net folds into the same cube as this one?');
    }
  }
}

const turned = (cube: PaintedCube, rng: Rng): PaintedCube => {
  const m = rng.pick(ROTATIONS);
  const by = (a: readonly [number, number, number]) => [
    m[0][0] * a[0] + m[0][1] * a[1] + m[0][2] * a[2] + 0,
    m[1][0] * a[0] + m[1][1] * a[1] + m[1][2] * a[2] + 0,
    m[2][0] * a[0] + m[2][1] * a[1] + m[2][2] * a[2] + 0] as const;
  return cube.map((p) => ({ g: p.g, n: by(p.n), up: by(p.up) }));
};

const outline = (s: Shape) => variants(s).map((v) => v.map((k) => `${k.r}${k.c}`).join()).sort()[0]!;
function freshShape(used: Shape[], rng: Rng): Shape {
  const seen = new Set(used.map(outline));
  return lay(rng, rng.pick(ALL_NETS.filter((s) => !seen.has(outline(s)))));
}

function wrongNets(cube: PaintedCube, count: number, used: Shape[], rng: Rng, fair: (c: PaintedCube, i: number) => boolean): Net[] | null {
  const seenCubes = new Set([cubeKey(cube)]);
  const shapes = used.slice();
  const out: Net[] = [];
  for (let i = 0; i < count; i++) {
    let found: PaintedCube | null = null;
    for (let k = 0; k < 100 && !found; k++) {
      const c = spoil(cube, rng);
      if (!seenCubes.has(cubeKey(c)) && fair(c, i)) found = c;
    }
    if (!found) return null;
    seenCubes.add(cubeKey(found));
    const shape = freshShape(shapes, rng);
    shapes.push(shape);
    out.push(unfoldOnto(turned(found, rng), shape));
  }
  return out;
}

/** Corner points of a boundary edge on the flat net, for spotting edges that already touch. */
export function edgeEnds(shape: Shape, e: Edge): string[] {
  const { r, c } = shape[e.cell]!;
  const q = [[r, c], [r, c + 1], [r + 1, c + 1], [r + 1, c]];
  return [q[e.side]!.join(), q[(e.side + 1) % 4]!.join()];
}
export function rim(shape: Shape): Edge[] {
  const has = (r: number, c: number) => shape.some((k) => k.r === r && k.c === c);
  return shape.flatMap(({ r, c }, cell) =>
    [[r - 1, c], [r, c + 1], [r + 1, c], [r, c - 1]].flatMap(([a, b], side) => (has(a!, b!) ? [] : [{ cell, side }])));
}

function edgeQuestion(net: Net, level: Level, rng: Rng): Draft<NetBody> | null {
  const frames = fold(net.shape);
  const where = (e: Edge) => add(frames[e.cell]!.n, sideDir(frames[e.cell]!, e.side));
  const edges = rim(net.shape);
  const touching = (a: Edge, b: Edge) => edgeEnds(net.shape, a).some((p) => edgeEnds(net.shape, b).includes(p));
  const pairs = edges.flatMap((a) => edges.filter((b) => b !== a && same(where(a), where(b))).map((b) => [a, b] as const))
    // Edges that already share a corner on paper are too easy to be the answer.
    .filter(([a, b]) => !touching(a, b));
  if (!pairs.length) return null;
  const [asked, right] = rng.pick(pairs);
  let others = edges.filter((e) => e !== asked && e !== right);
  if (level >= 4) {
    // Closest wrong answers: edges of the right square, or edges landing next to the marked one.
    const close = others.filter((e) => e.cell === right.cell || same(frames[e.cell]!.n, frames[asked.cell]!.n) ||
      where(e).reduce((s, x, i) => s + Math.abs(x - where(asked)[i]!), 0) <= 2);
    if (close.length >= 3) others = close;
  }
  const chosen = [right, ...rng.shuffle(others).slice(0, 3)]
    // Letters run in reading order; the answer's letter then depends only on where it sits.
    .sort((a, b) => net.shape[a.cell]!.r - net.shape[b.cell]!.r || net.shape[a.cell]!.c - net.shape[b.cell]!.c || a.side - b.side);
  return draft({ kind: 'edge', net: { shape: net.shape, marks: [] }, asked, options: chosen },
    chosen.indexOf(right), 'When the cube closes, which edge meets the marked edge?',
    `Fold away from you. Letters ${LETTERS[0]} to ${LETTERS[3]} sit just inside their edges.`);
}
