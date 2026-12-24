import type { Mistake } from '../../engine/types';
import { closest, cubeKey, look, markKey, mirror, paint, rotate, shows, SPOTS, type CubeView, type PaintedCube, type Spot } from '../../geometry/cube';
import { GLYPHS } from '../../geometry/glyphs';
import { dot, neg, ROTATIONS, same } from '../../geometry/vec';
import type { NetBody } from './model';

export interface ViewFault extends Mistake { faces: Spot[] }
const name = (g: string) => GLYPHS[g]!.name;
const pair = (a: string, b: string) => (a === b ? `two ${name(a)} faces` : `the ${name(a)} and the ${name(b)}`);
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** Why a drawn cube can't come from this painted cube. Null when it can. */
export function viewFault(cube: PaintedCube, v: CubeView): ViewFault | null {
  if (shows(cube, v)) return null;

  for (const [a, b] of [['front', 'right'], ['front', 'top'], ['right', 'top']] as const) {
    const as = cube.filter((p) => p.g === v[a].g), bs = cube.filter((p) => p.g === v[b].g);
    const pairs = as.flatMap((p) => bs.filter((q) => q !== p).map((q) => [p, q] as const));
    if (pairs.length && pairs.every(([p, q]) => same(p.n, neg(q.n))))
      return {
        tag: 'opposite', title: 'Opposite faces shown together', faces: [a, b],
        detail: `${cap(pair(v[a].g, v[b].g))} fold onto opposite sides, so you can never see both at once.`,
        hint: 'Two of those faces fold onto opposite sides of the cube.',
      };
  }

  const near = closest(cube, v);
  if (!near.wrongFace.length && near.wrongTurn.length === 1) {
    const s = near.wrongTurn[0]!;
    const half = (v[s].t - look(cube, near.m)[s].t + 4) % 4 === 2;
    return {
      tag: half ? 'half-turn' : 'quarter-turn',
      title: half ? 'One face upside down' : 'One face a quarter turn off', faces: [s],
      detail: `The three faces do meet at this corner, but the ${name(v[s].g)} on the ${s === 'top' ? 'top' : s === 'front' ? 'front left' : 'right'} is turned ${half ? '180°' : '90°'} from where folding puts it.`,
      hint: 'The right three faces meet there, but one of them is turned the wrong way.',
    };
  }
  if (shows(mirror(cube), v))
    return {
      tag: 'mirror', title: 'Mirror image', faces: [...SPOTS],
      detail: 'These faces do meet at one corner, but they run around it in the opposite direction. This is what you get by folding the wrong way.',
      hint: 'Those faces run around the corner in the wrong direction.',
    };
  if (!near.wrongFace.length)
    return {
      tag: 'turned', title: `${near.wrongTurn.length === 3 ? 'Three' : 'Two'} faces turned`, faces: near.wrongTurn,
      detail: 'The right faces meet at this corner, but more than one mark points the wrong way.',
      hint: 'The right three faces meet there, but some of them are turned the wrong way.',
    };
  if (!closest(mirror(cube), v).wrongFace.length)
    return {
      tag: 'reversed', title: 'Faces in reverse order', faces: [...SPOTS],
      detail: 'These faces do meet at one corner, but they run around it in the opposite direction, and the marks are turned too.',
      hint: 'Those faces run around the corner in the wrong direction.',
    };
  return {
    tag: 'corner', title: 'These three never meet', faces: near.wrongFace,
    detail: 'No corner of the folded cube brings these three faces together.',
    hint: 'Those three faces never meet at one corner.',
  };
}

/** Why two whole cubes differ. Null when they are the same cube. */
export function cubeFault(a: PaintedCube, b: PaintedCube): Mistake | null {
  if (cubeKey(a) === cubeKey(b)) return null;
  if (cubeKey(mirror(a)) === cubeKey(b))
    return { tag: 'mirror', title: 'Mirror image', detail: 'This folds into the mirror image of the cube. Every face has the right neighbours, but they run the other way around each corner.', hint: 'That net folds into the mirror image of the cube.' };
  let faces = 9, turned: string[] = [], swapped: string[] = [];
  for (const m of ROTATIONS) {
    const r = rotate(b, m);
    const f: string[] = [], t: string[] = [];
    for (const p of a) {
      const q = r.find((x) => same(x.n, p.n))!;
      if (q.g !== p.g) f.push(p.g);
      else if (!same(q.up, p.up)) {
        // Same mark, different "up": only a fault if the mark itself looks different.
        const quarter = dot(q.up, p.up) === 0;
        if (markKey({ g: p.g, t: 0 }) !== markKey({ g: p.g, t: quarter ? 1 : 2 })) t.push(p.g);
      }
    }
    const score = f.length + t.length;
    if (score < faces) { faces = score; swapped = f; turned = t; }
  }
  if (!swapped.length && turned.length === 1)
    return { tag: 'turned', title: 'One face turned', detail: `Five faces are right, but the ${name(turned[0]!)} is turned the wrong way.`, hint: 'Five faces of that cube are right. One is turned the wrong way.' };
  if (swapped.length === 2 && !turned.length)
    return { tag: 'swapped', title: 'Two faces swapped', detail: `${cap(pair(swapped[0]!, swapped[1]!))} have traded places.`, hint: 'Two faces of that cube have traded places.' };
  return { tag: 'different', title: 'A different cube', detail: `At least ${faces} faces are in the wrong place or turned the wrong way.`, hint: 'That net makes a cube with several faces out of place.' };
}

export function explain(body: NetBody, answer: number, choice: number): Mistake | null {
  if (choice === answer) return null;
  switch (body.kind) {
    case 'whichCube': return viewFault(paint(body.net), body.options[choice]!);
    case 'notCube': {
      const f = viewFault(paint(body.net), body.options[answer]!)!;
      return { tag: `possible-${f.tag}`, title: 'That cube can be made', detail: `The impossible one is ${'ABCD'[answer]}. ${f.title}: ${f.detail[0]!.toLowerCase()}${f.detail.slice(1)}`, hint: 'That cube does fold from the net. Look for the one that doesn’t.' };
    }
    case 'opposite': {
      const m = body.net.marks;
      return { tag: 'adjacent', title: 'Those faces share an edge', detail: `The ${name(m[body.asked]!.g)} and the ${name(m[body.cells[choice]!]!.g)} end up side by side, not opposite.`, hint: 'Those two end up sharing an edge.' };
    }
    case 'edge': return { tag: 'edge', title: 'Those edges never touch', detail: `Edge ${'ABCD'[choice]} closes up against a different edge. Watch the marked edge meet ${'ABCD'[answer]}.`, hint: 'That edge closes up against a different one.' };
    case 'missing': {
      // Saying how far it is turned would give the answer away, so the hint doesn't.
      const hint = 'Right mark, but it’s turned the wrong way.';
      const d = (body.options[choice]!.t - body.options[answer]!.t + 4) % 4;
      return d === 2
        ? { tag: 'half-turn', title: 'Upside down', detail: 'Right face, but the mark is turned 180° from what the cube shows.', hint }
        : { tag: 'quarter-turn', title: 'A quarter turn off', detail: 'Right face, but the mark is turned 90° from what the cube shows.', hint };
    }
    case 'whichNet': return viewFault(paint(body.options[choice]!), body.view);
    case 'sameCube': return cubeFault(paint(body.net), paint(body.options[choice]!));
  }
}
