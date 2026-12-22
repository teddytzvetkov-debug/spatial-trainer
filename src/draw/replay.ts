import { closest, look, paint, shows, SPOT_FRAMES, type CubeView, type PaintedCube } from '../geometry/cube';
import { fold, hub, type Mark, type Net, type Shape } from '../geometry/net';
import { apply, IDENTITY, matOf, mul, quatOf, ROTATIONS, same, slerp, type M3 } from '../geometry/vec';
import type { Edge, NetBody } from '../questions/nets/model';
import { LETTERS } from '../questions/nets/model';
import { drawQuads, ISO, netQuads, type Ink, type Quad } from './draw';

/** One foldable net, ending in a chosen stance. */
export interface Scene {
  label: string;
  shape: Shape;
  root: number;
  stand: M3;
  dress(i: number, t: number): Omit<Quad, 'frame'>;
}

const ease = (a: number, b: number, t: number) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
export const CLOSED_AT = 0.68;

const Q_FLAT = quatOf(IDENTITY), Q_ISO = quatOf(ISO);
/** t runs 0 to 1: tip the net over, fold it shut, then turn the cube to match the picture. */
export function sceneView(s: Scene, t: number): M3 {
  if (t <= 0) return IDENTITY;
  if (t >= 1) return mul(ISO, s.stand);
  if (t < CLOSED_AT) return matOf(slerp(Q_FLAT, Q_ISO, ease(0, 0.28, t)));
  return matOf(slerp(Q_ISO, quatOf(mul(ISO, s.stand)), ease(CLOSED_AT + 0.02, 1, t)));
}
export function drawScene(s: Scene, t: number, orbit: M3 = IDENTITY): Ink[] {
  const angle = t >= CLOSED_AT ? Math.PI / 2 : (ease(0.1, CLOSED_AT, t) * Math.PI) / 2;
  const quads = netQuads(s.shape, s.root, angle, (i) => s.dress(i, t));
  const mid = [0, 1, 2].map((k) => quads.reduce((a, q) => a + q.frame.center[k]!, 0) / 6);
  return drawQuads(quads.map((q) => ({
    ...q, frame: { ...q.frame, center: [q.frame.center[0] - mid[0]!, q.frame.center[1] - mid[1]!, q.frame.center[2] - mid[2]!] },
  })), mul(orbit, sceneView(s, t)));
}

function toView(label: string, net: Net, view: CubeView, hot?: number): Scene {
  const root = hub(net.shape);
  return {
    label, shape: net.shape, root, stand: closest(paint(net, root), view).m,
    dress: (i) => ({ mark: net.marks[i], ...(i === hot ? { tone: 'hot' as const } : {}) }),
  };
}

/** The scenes worth watching after an answer. The first is always the explanation of the right one. */
export function scenesFor(body: NetBody, answer: number, choice: number | null): Scene[] {
  const missed = choice !== null && choice !== answer;
  switch (body.kind) {
    case 'whichCube':
      return [toView('Answer', body.net, body.options[answer]!),
        ...(missed ? [toView('Closest to yours', body.net, body.options[choice]!)] : [])];
    case 'notCube':
      return [toView(`Closest to ${LETTERS[answer]}`, body.net, body.options[answer]!),
        ...(missed ? [toView(`Your pick, ${LETTERS[choice]}`, body.net, body.options[choice]!)] : [])];
    case 'opposite': {
      const root = hub(body.net.shape), f = fold(body.net.shape, root);
      const pair = [body.asked, body.cells[answer]!];
      const scene = (label: string, cells: number[]): Scene => ({
        label, shape: body.net.shape, root,
        // Marked face to the front; the other one shows through the faded sides.
        stand: ROTATIONS.find((m) => same(apply(m, f[body.asked]!.n), SPOT_FRAMES.front.n))!,
        dress: (i, t) => ({ mark: body.net.marks[i], ...(cells.includes(i) ? { tone: 'hot' as const } : { ghost: t > 0.5 }) }),
      });
      return [scene('Answer', pair), ...(missed ? [scene('Your pick', [body.asked, body.cells[choice]!])] : [])];
    }
    case 'edge': {
      const root = hub(body.net.shape), f = fold(body.net.shape, root);
      const right = body.options[answer]!;
      const near = (n: readonly number[]) => n.every((x) => x >= 0);
      const stand = ROTATIONS.find((m) => near(apply(m, f[body.asked.cell]!.n)) && near(apply(m, f[right.cell]!.n)))!;
      return [{ label: 'Answer', shape: body.net.shape, root, stand, dress: (i) => ({ edges: edgeTags(i, body.asked, body.options) }) }];
    }
    case 'missing': {
      const fill = (m: Mark): Net => ({ shape: body.net.shape, marks: body.net.marks.map((x, i) => (i === body.gap ? m : x)) });
      const right = toView('Answer', fill(body.options[answer]!), body.view, body.gap);
      return missed ? [right, { ...toView('Your tile', fill(body.options[choice]!), body.view, body.gap), stand: right.stand }] : [right];
    }
    case 'whichNet':
      return [toView('Answer', body.options[answer]!, body.view), ...(missed ? [toView('Your pick', body.options[choice]!, body.view)] : [])];
    case 'sameCube': {
      const given = paint(body.net);
      const pick: PaintedCube | null = missed ? paint(body.options[choice]!) : null;
      // Look at a corner where the wrong pick actually shows its fault.
      const m = (pick && ROTATIONS.find((r) => !shows(pick, look(given, r)))) || IDENTITY;
      const view = look(given, m);
      return [toView('Answer', body.options[answer]!, view), toView('Given net', body.net, view),
        ...(missed ? [toView('Your pick', body.options[choice]!, view)] : [])];
    }
  }
}

export const edgeTags = (cell: number, asked: Edge, options: Edge[]) => [
  ...options.flatMap((e, k) => (e.cell === cell ? [{ side: e.side, label: LETTERS[k]! as string }] : [])),
  ...(asked.cell === cell ? [{ side: asked.side, label: '', hot: true }] : []),
];
