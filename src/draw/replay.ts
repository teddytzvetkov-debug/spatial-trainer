import { landingFor } from '../questions/nets/landing';
import { closest, look, paint, shows, SPOT_FRAMES, type CubeView, type PaintedCube } from '../geometry/cube';
import { fold, hub, type Mark, type Net, type Shape } from '../geometry/net';
import { apply, IDENTITY, mul, ROTATIONS, same, type M3 } from '../geometry/vec';
import type { Edge, NetBody } from '../questions/nets/model';
import { LETTERS } from '../questions/nets/model';
import { foldAngle, sceneView } from './camera';
import { drawQuads, netQuads, type Ink, type Quad } from './draw';

/** One foldable net, ending in a chosen stance. */
export interface Scene {
  label: string;
  shape: Shape;
  root: number;
  stand: M3;
  dress(i: number, t: number): Omit<Quad, 'frame'>;
}

export function drawScene(s: Scene, t: number, orbit: M3 = IDENTITY): Ink[] {
  const quads = netQuads(s.shape, s.root, foldAngle(t), (i) => s.dress(i, t));
  const mid = [0, 1, 2].map((k) => quads.reduce((a, q) => a + q.frame.center[k]!, 0) / 6);
  return drawQuads(quads.map((q) => ({
    ...q, frame: { ...q.frame, center: [q.frame.center[0] - mid[0]!, q.frame.center[1] - mid[1]!, q.frame.center[2] - mid[2]!] },
  })), mul(orbit, sceneView(s.stand, t)));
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

export function halfwayScene(body: NetBody, wrongPick: number | null): Scene {
  const x = landingFor(body, wrongPick);
  return {
    label: 'Halfway', shape: x.net.shape, root: x.root, stand: IDENTITY,
    dress: (i) => ({
      ...(i === x.gap ? {} : { mark: x.net.marks[i] }),
      ...(body.kind === 'edge' ? { edges: edgeTags(i, body.asked, body.options) } : {}),
      ...(i === x.cell ? { tone: 'hot' as const } : i === x.gap ? { tone: 'gap' as const } : {}),
      ...(i === x.root ? { note: 'FRONT' } : {}),
    }),
  };
}

export const edgeTags = (cell: number, asked: Edge, options: Edge[]) => [
  ...options.flatMap((e, k) => (e.cell === cell ? [{ side: e.side, label: LETTERS[k]! as string }] : [])),
  ...(asked.cell === cell ? [{ side: asked.side, label: '', hot: true }] : []),
];
