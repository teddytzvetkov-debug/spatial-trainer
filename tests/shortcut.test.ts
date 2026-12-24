import { describe, expect, it } from 'vitest';
import { makeRng } from '../src/engine/rng';
import { choiceOf, LEVELS } from '../src/engine/types';
import { netsType } from '../src/questions/nets';
import type { NetBody } from '../src/questions/nets/model';
import type { Net, Shape } from '../src/geometry/net';
import type { CubeView } from '../src/geometry/cube';

/**
 * A player who never folds anything. They know one trick: squares two apart in a straight line end up
 * opposite, and once two pairs are known the last two squares pair up as well. They rule out what the
 * trick rules out and guess among the rest. If they do well, the questions aren't training folding.
 */
function pairs(shape: Shape, deduce: boolean): [number, number][] {
  const at = (r: number, c: number) => shape.findIndex((k) => k.r === r && k.c === c);
  const out: [number, number][] = [];
  shape.forEach(({ r, c }, i) => {
    if (at(r, c + 1) >= 0 && at(r, c + 2) >= 0) out.push([i, at(r, c + 2)]);
    if (at(r + 1, c) >= 0 && at(r + 2, c) >= 0) out.push([i, at(r + 2, c)]);
  });
  const left = [0, 1, 2, 3, 4, 5].filter((i) => !out.flat().includes(i));
  if (deduce && out.length === 2 && left.length === 2) out.push([left[0]!, left[1]!]);
  return out;
}
/** Does the trick say this drawn cube is impossible? */
function ruledOut(net: Net, v: CubeView, deduce: boolean): boolean {
  const known = pairs(net.shape, deduce);
  const opposite = (i: number, j: number) => known.some(([a, b]) => (a === i && b === j) || (a === j && b === i));
  const where = (g: string) => net.marks.flatMap((m, i) => (m.g === g ? [i] : []));
  return ([['front', 'right'], ['front', 'top'], ['right', 'top']] as const).some(([a, b]) => {
    const all = where(v[a].g).flatMap((i) => where(v[b].g).filter((j) => j !== i).map((j) => [i, j] as const));
    return all.length > 0 && all.every(([i, j]) => opposite(i, j));
  });
}
const pairNames = (n: Net) => pairs(n.shape, true).map(([a, b]) => [n.marks[a]!.g, n.marks[b]!.g].sort().join('+')).sort().join();

/** Chance the trick player gets this question right. */
function odds(b: NetBody, answer: number, deduce: boolean): number {
  const among = (keep: boolean[]) => {
    const n = keep.filter(Boolean).length;
    return n ? (keep[answer] ? 1 / n : 0) : 1 / keep.length;
  };
  switch (b.kind) {
    case 'whichCube': return among(b.options.map((v) => !ruledOut(b.net, v, deduce)));
    case 'notCube': return among(b.options.map((v) => ruledOut(b.net, v, deduce)));
    case 'whichNet': return among(b.options.map((n) => !ruledOut(n, b.view, deduce)));
    case 'sameCube': {
      const given = pairNames(b.net);
      const full = (n: Net) => pairs(n.shape, true).length === 3;
      return among(b.options.map((n) => !(full(b.net) && full(n)) || pairNames(n) === given));
    }
    case 'opposite': {
      const known = pairs(b.net.shape, deduce);
      const mate = known.find((p) => p.includes(b.asked))?.find((i) => i !== b.asked);
      return among(b.cells.map((i) => (mate !== undefined ? i === mate : !known.some((p) => p.includes(i)))));
    }
    default: return 1 / 4;
  }
}

describe.each(LEVELS.map((l) => [l] as const))('level %i', (level) => {
  it('can’t be passed with the "two apart means opposite" trick', () => {
    const sum: Record<string, [number, number]> = {};
    let total = 0, simple = 0, n = 0;
    for (let i = 0; n < 5000; i++) {
      const d = netsType.generate(level, makeRng(`trick-${level}-${i}`));
      if (!d) continue;
      n++;
      const p = odds(d.body, choiceOf(d).answer, true);
      total += p;
      simple += odds(d.body, choiceOf(d).answer, false);
      const s = (sum[d.format] ??= [0, 0]); s[0] += p; s[1]++;
    }
    console.log(`L${level} trick player ${(100 * total / n).toFixed(1)}% (without deducing the last pair ${(100 * simple / n).toFixed(1)}%)`,
      Object.fromEntries(Object.entries(sum).map(([k, [a, b]]) => [k, `${(100 * a / b).toFixed(0)}% of ${b}`])));
    expect(total / n).toBeLessThan(0.45);
  }, 120000);
});
