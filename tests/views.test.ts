import { describe, expect, it } from 'vitest';
import { makeRng } from '../src/engine/rng';
import type { Level } from '../src/engine/types';
import { draft, size, VIEWS3, type Blocks, type Cell3 } from '../src/geometry/blocks';
import { projectedEdges, unitSegments } from '../src/geometry/edges';
import { viewsType } from '../src/questions/views';

const N = Number(process.env.N ?? 10000);
const show = (s: Blocks, v: 'front' | 'top' | 'right') => [...unitSegments(draft(s, v))].map(([k, x]) => `${x === 'hidden' ? '~' : ''}${k}`).sort();

describe('views worked out by hand', () => {
  it('a single cube is a square with no other lines', () => {
    for (const v of VIEWS3) expect(show([[0, 0, 0]], v)).toEqual(['0,0 0,1', '0,0 1,0', '0,1 1,1', '1,0 1,1']);
  });
  it('flush cubes give one long line and no joint', () =>
    expect(draft([[0, 0, 0], [1, 0, 0]], 'front')).toHaveLength(4));
  it('an L with its foot toward you', () => {
    // Two cubes tall at the back, one cube in front of it.
    const s: Blocks = [[0, 0, 0], [0, 1, 0], [0, 0, 1]];
    expect(show(s, 'front')).toContain('0,1 1,1'); // step edge
    expect(show(s, 'top')).toContain('0,1 1,1');
    // Right view: front is on the left, so the tall part is on the right.
    expect(show(s, 'right')).toEqual(['0,0 0,1', '0,0 1,0', '0,1 1,1', '1,0 2,0', '1,1 1,2', '1,2 2,2', '2,0 2,1', '2,1 2,2'].sort());
  });
  it('a notch behind a wall is dashed from the front', () => {
    // A 2 x 2 wall with one lower cube behind it.
    const s: Blocks = [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1], [0, 0, 0]];
    const f = show(s, 'front');
    expect(f).toContain('~0,1 1,1');
    expect(f).toContain('~1,0 1,1');
    expect(f.filter((x) => x.startsWith('~'))).toHaveLength(2);
  });
});

it('both methods agree on random solids of any kind, including ones never used', () => {
  const rng = makeRng('solids');
  for (let i = 0; i < 5000; i++) {
    let s: Cell3[] = [];
    for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) for (let z = 0; z < 3; z++) if (rng.chance(0.4)) s.push([x, y, z]);
    if (!s.length) continue;
    const lo = [0, 1, 2].map((k) => Math.min(...s.map((c) => c[k]!)));
    s = s.map((c) => [c[0] - lo[0]!, c[1] - lo[1]!, c[2] - lo[2]!]);
    for (const v of VIEWS3) expect([...unitSegments(draft(s, v))].sort()).toEqual([...projectedEdges(s, v)].sort());
  }
});

describe.each([[1], [2], [3]] as [Level][])('level %i', (level) => {
  it(`${N} raw questions pass the independent check`, () => {
    const cubes: Record<number, number> = {}, unique = new Set<string>();
    let made = 0, drawn = 0, dashed = 0;
    for (; made < N; drawn++) {
      const d = viewsType.generate(level, makeRng(`views-${level}-${drawn}`));
      if (!d) continue;
      made++;
      const v = viewsType.verify(d);
      if (!v.ok) throw new Error(`draw ${drawn}: ${v.problems[0]}`);
      const { cells, lines, asked } = d.body;
      cubes[cells.length] = (cubes[cells.length] ?? 0) + 1;
      unique.add(cells.join('|'));
      expect(size(cells).every((x) => x <= 3)).toBe(true);
      expect(cells.length).toBeGreaterThanOrEqual(4);
      expect(cells.length).toBeLessThanOrEqual(10);
      const h = asked.flatMap((a) => lines[a]).some((l) => l.hidden);
      if (h) dashed++;
      expect(h).toBe(level === 3);
    }
    console.log(`VIEW L${level}: one in ${(drawn / made).toFixed(1)} draws kept, ${unique.size} different objects, cubes`, cubes, 'with dashes', dashed);
    expect(unique.size).toBeGreaterThan(75);
  }, 900000);

  it('the picture shows exactly the cubes in the object', () => {
    for (let i = 0, made = 0; made < 500; i++) {
      const d = viewsType.generate(level, makeRng(`seen-${level}-${i}`));
      if (!d) continue;
      made++;
      const met = new Set<string>();
      for (let a = 0.05; a < 3; a += 0.1) for (let b = 0.05; b < 3; b += 0.1)
        for (const p of [[a, b, 3], [3, a, b], [a, 3, b]] as const) met.add(inSightFrom(d.body.cells, p).split(':')[0]!);
      met.delete('');
      expect([...met].sort()).toEqual(d.body.cells.map(String).sort());
    }
  });
});

/** Walks in from the viewer through p and names the face first met. */
import { apply, transpose } from '../src/geometry/vec';
import { PICTURE } from '../src/geometry/blocks';
function inSightFrom(s: Blocks, p: readonly [number, number, number]): string {
  const d = apply(transpose(PICTURE), [0, 0, -1]);
  let best = Infinity, name = '';
  for (const c of s) for (let k = 0; k < 3; k++) {
    const t = (c[k]! + 1 - p[k]!) / d[k]!;
    const at = [0, 1, 2].map((j) => p[j]! + d[j]! * t);
    if ([0, 1, 2].every((j) => j === k || (at[j]! > c[j]! && at[j]! < c[j]! + 1)) && t < best) { best = t; name = `${c}:${k}`; }
  }
  return name;
}
