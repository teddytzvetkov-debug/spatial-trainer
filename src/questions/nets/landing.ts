import { makeRng } from '../../engine/rng';
import { HALFWAY, visibleShare } from '../../draw/camera';
import { hinges, fold, type Net } from '../../geometry/net';
import { closest, paint } from '../../geometry/cube';
import { rollOver } from '../../geometry/roll';
import type { NetBody } from './model';

/** Where a square ends up when one square, the front, stays still. */
export const PLACES = ['Top', 'Bottom', 'Left', 'Right', 'Back'] as const;
export type Place = (typeof PLACES)[number];

export function placeByFolding(shape: Net['shape'], root: number, cell: number): Place | null {
  const [x, y, z] = fold(shape, root)[cell]!.n;
  return z < 0 ? 'Back' : y > 0 ? 'Top' : y < 0 ? 'Bottom' : x > 0 ? 'Right' : x < 0 ? 'Left' : null;
}
/** The same by rolling: which corners of the front does the square share? */
export function placeByRolling(shape: Net['shape'], root: number, cell: number): Place | null {
  const all = rollOver(shape), front = all[root]!, there = all[cell]!;
  const shared = front.map((k) => (there.includes(k) ? '1' : '0')).join(''); // top-left, top-right, bottom-right, bottom-left
  return ({ '0000': 'Back', '1100': 'Top', '0110': 'Right', '0011': 'Bottom', '1001': 'Left' } as Record<string, Place>)[shared] ?? null;
}

/** Both squares must be this visible where the replay stops. */
export const CLEAR = 0.3;

export interface Landing { net: Net; gap?: number; root: number; cell: number; answer: number }

/** The halfway question. Uses a net the player can already see, so it doesn't reveal the answer. */
export function landingFor(body: NetBody, wrongPick: number | null): Landing {
  const net = body.kind === 'whichNet' ? body.options[wrongPick ?? 0]! : body.net;
  // Squares tied to the mistake or to what was asked are preferred.
  const relevant = new Set<number>();
  if (body.kind === 'edge') relevant.add(body.asked.cell);
  else if (body.kind === 'opposite') relevant.add(body.asked);
  else if (body.kind === 'missing') relevant.add(body.gap);
  else if (wrongPick !== null && (body.kind === 'whichCube' || body.kind === 'whichNet')) {
    const view = body.kind === 'whichCube' ? body.options[wrongPick]! : body.view;
    const fit = closest(paint(net), view);
    const marks = [...fit.wrongFace, ...fit.wrongTurn].map((s) => view[s].g);
    net.marks.forEach((m, i) => { if (marks.includes(m.g)) relevant.add(i); });
  }
  // Every fair pairing of a still square and a landing square. Hinged straight onto the front is too easy.
  const fair = net.shape.flatMap((_, root) => {
    const tree = hinges(net.shape, root);
    return tree.filter((h) => h.parent !== root).map((h) => ({ root, cell: h.child, place: placeByFolding(net.shape, root, h.child)! }));
  }).filter((f) => visibleShare(net.shape, f.root, f.cell, HALFWAY) > CLEAR && visibleShare(net.shape, f.root, f.root, HALFWAY) > CLEAR);
  // Pick the landing side first, so no side is a safe guess. Seeded, so a question always asks the same thing.
  const rng = makeRng(`landing${JSON.stringify(body)}${wrongPick}`);
  const place = rng.pick(PLACES.filter((p) => fair.some((f) => f.place === p)));
  const onSide = fair.filter((f) => f.place === place);
  const best = onSide.filter((f) => relevant.has(f.cell));
  const { root, cell } = rng.pick(best.length ? best : onSide);
  return {
    net, root, cell, ...(body.kind === 'missing' ? { gap: body.gap } : {}),
    answer: PLACES.indexOf(placeByFolding(net.shape, root, cell)!),
  };
}
