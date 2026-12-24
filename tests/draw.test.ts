import { expect, it } from 'vitest';
import { makeRng } from '../src/engine/rng';
import { choiceOf, LEVELS } from '../src/engine/types';
import { drawCube, drawNet, type Ink } from '../src/draw/draw';
import { drawScene, scenesFor } from '../src/draw/replay';
import { netsType } from '../src/questions/nets';

/** A picture reduced to where its ink is, ignoring draw order and where the picture sits. */
const trace = (inks: Ink[]) => {
  const marks = inks.filter((k) => k.cls === 'mark');
  const faces = inks.filter((k) => k.cls.startsWith('face')).flatMap((k) => k.polys.flat());
  const cx = (Math.min(...faces.map((p) => p[0])) + Math.max(...faces.map((p) => p[0]))) / 2;
  const cy = (Math.min(...faces.map((p) => p[1])) + Math.max(...faces.map((p) => p[1]))) / 2;
  const pts = marks.map((k) => k.polys.map((p) => p.map(([x, y]) => [x - cx, y - cy] as const)));
  return pts;
};
/** Each mark in a must have a mark in b whose every point is within a hair of one of its points. */
const alike = (a: ReturnType<typeof trace>, b: ReturnType<typeof trace>) =>
  a.length === b.length && a.every((m) => b.some((k) => {
    const pa = m.flat(), pb = k.flat();
    return pa.length === pb.length && pa.every(([x, y]) => pb.some(([p, q]) => Math.hypot(x - p, y - q) < 1e-6));
  }));

it('the replay starts as the printed net and ends as the picture in the correct option', () => {
  let cubes = 0;
  for (const level of LEVELS) for (let i = 0; i < 600; i++) {
    const d = netsType.generate(level, makeRng(`draw-${level}-${i}`));
    if (!d) continue;
    const b = d.body;
    const [scene] = scenesFor(b, choiceOf(d).answer, null);
    if (b.kind === 'whichCube') {
      expect(alike(trace(drawScene(scene!, 0)), trace(drawNet(b.net)))).toBe(true);
      const end = trace(drawScene(scene!, 1).filter((k) => k.cls !== 'back'));
      expect(alike(end, trace(drawCube(b.options[choiceOf(d).answer]!)))).toBe(true);
      b.options.forEach((v, k) => { if (k !== choiceOf(d).answer) expect(alike(end, trace(drawCube(v)))).toBe(false); });
      cubes++;
    } else if (b.kind === 'whichNet') {
      expect(alike(trace(drawScene(scene!, 0)), trace(drawNet(b.options[choiceOf(d).answer]!)))).toBe(true);
      expect(alike(trace(drawScene(scene!, 1)), trace(drawCube(b.view)))).toBe(true);
      cubes++;
    } else if (b.kind === 'missing') {
      expect(alike(trace(drawScene(scene!, 1)), trace(drawCube(b.view)))).toBe(true);
      cubes++;
    } else if (b.kind === 'sameCube') {
      const s = scenesFor(b, choiceOf(d).answer, (choiceOf(d).answer + 1) % 4).map((x) => trace(drawScene(x, 1)));
      expect(alike(s[0]!, s[1]!)).toBe(true);
      expect(alike(s[0]!, s[2]!)).toBe(false);
      cubes++;
    }
  }
  expect(cubes).toBeGreaterThan(1500);
}, 120000);
