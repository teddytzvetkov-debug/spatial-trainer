import { choiceOf, type Draft, type Verdict } from '../../engine/types';
import type { CubeView } from '../../geometry/cube';
import { TURN_PERIOD } from '../../geometry/glyphs';
import type { Mark, Net } from '../../geometry/net';
import { fits, rollOver, type CornerFace, type Corners } from '../../geometry/roll';
import type { NetBody } from './model';

/** A mark's own corners, clockwise from its own top left, given the square it is printed on. */
const printed = (m: Mark, sq: readonly (number | string)[]): CornerFace => ({
  g: m.g, period: TURN_PERIOD[m.g]!, corners: [0, 1, 2, 3].map((i) => sq[(i + m.t) % 4]!),
});

/** Corners of the drawn cube, read straight off the picture. L/R left/right, U/D up/down, N/F near/far. */
const DRAWN = {
  front: ['LUN', 'RUN', 'RDN', 'LDN'],
  right: ['RUN', 'RUF', 'RDF', 'RDN'],
  top: ['LUF', 'RUF', 'RUN', 'LUN'],
};
const seen = (v: CubeView) => (['front', 'right', 'top'] as const).map((s) => printed(v[s], DRAWN[s]));
const wrapped = (net: Net) => { const c = rollOver(net.shape); return net.marks.map((m, i) => printed(m, c[i]!)); };
const edge = (c: Corners[], e: { cell: number; side: number }) =>
  [c[e.cell]![e.side]!, c[e.cell]![(e.side + 1) % 4]!].sort().join();

const canon = (m: Mark) => ({ g: m.g, t: m.t % TURN_PERIOD[m.g]! });
const picture = (o: unknown): string => JSON.stringify(o, (_, v) => (v && typeof v === 'object' && 'g' in v ? canon(v) : v));

export function verify(draft: Draft<NetBody>): Verdict {
  const { body } = draft, { answer, optionCount } = choiceOf(draft);
  let right: boolean[];
  let pictures: unknown[];
  switch (body.kind) {
    case 'whichCube':
    case 'notCube': {
      const net = wrapped(body.net);
      right = body.options.map((v) => fits(seen(v), net) === (body.kind === 'whichCube'));
      pictures = body.options;
      break;
    }
    case 'opposite': {
      const c = rollOver(body.net.shape);
      right = body.cells.map((i) => c[i]!.every((k) => !c[body.asked]!.includes(k)));
      pictures = body.cells.map((i) => body.net.marks[i]);
      break;
    }
    case 'edge': {
      const c = rollOver(body.net.shape);
      right = body.options.map((e) => edge(c, e) === edge(c, body.asked));
      pictures = body.options;
      break;
    }
    case 'missing':
      right = body.options.map((m) =>
        fits(seen(body.view), wrapped({ shape: body.net.shape, marks: body.net.marks.map((x, i) => (i === body.gap ? m : x)) })));
      pictures = body.options;
      break;
    case 'whichNet':
      right = body.options.map((n) => fits(seen(body.view), wrapped(n)));
      pictures = body.options;
      break;
    case 'sameCube': {
      const net = wrapped(body.net);
      right = body.options.map((n) => fits(wrapped(n), net));
      pictures = body.options;
      break;
    }
  }
  const accepted = right.flatMap((ok, i) => (ok ? [i] : []));
  const problems: string[] = [];
  if (right.length !== optionCount) problems.push(`has ${right.length} options`);
  if (accepted.length !== 1) problems.push(`${accepted.length} options are correct`);
  else if (accepted[0] !== answer) problems.push(`marked ${answer}, independent method says ${accepted[0]}`);
  if (new Set(pictures.map(picture)).size !== pictures.length) problems.push('two options look the same');
  return { ok: !problems.length, accepted, problems };
}
