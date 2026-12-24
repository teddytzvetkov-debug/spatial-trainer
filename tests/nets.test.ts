import { describe, expect, it } from 'vitest';
import { makeRng } from '../src/engine/rng';
import { buildQuestion, questionId } from '../src/engine/build';
import { choiceOf, LEVELS } from '../src/engine/types';
import { netsType } from '../src/questions/nets';
import { look, mirror, paint, shows, SPOTS } from '../src/geometry/cube';
import { byPeriod, GLYPH_IDS, inked, TURN_PERIOD } from '../src/geometry/glyphs';
import { ALL_NETS, fold, foldTo, hub, variants, type Net } from '../src/geometry/net';
import { fits, rollOver } from '../src/geometry/roll';
import { add, cross, dot, ROTATIONS, scale, type V3 } from '../src/geometry/vec';

const N = Number(process.env.N ?? 10000);

describe('geometry', () => {
  it('has 24 distinct proper rotations', () => {
    expect(new Set(ROTATIONS.map(String)).size).toBe(24);
    for (const m of ROTATIONS) expect(dot(cross(m[0], m[1]), m[2])).toBe(1);
  });

  it('finds the 11 known cube nets, none missing or repeated', () => expect(ALL_NETS.length).toBe(11));

  it('folding and rolling agree on every corner, for every net, flip and turn', () => {
    for (const s of ALL_NETS.flatMap(variants)) {
      const f = fold(s), c = rollOver(s);
      const spots = new Map<number, string>();
      f.forEach((fr, i) => {
        const up = add(fr.n, fr.v), dn = add(fr.n, scale(fr.v, -1));
        const pts = [add(up, scale(fr.u, -1)), add(up, fr.u), add(dn, fr.u), add(dn, scale(fr.u, -1))];
        pts.forEach((p, k) => {
          const id = c[i]![k]!;
          expect(spots.get(id) ?? String(p)).toBe(String(p));
          spots.set(id, String(p));
        });
      });
      expect(new Set(spots.values()).size).toBe(8);
    }
  });

  it('matches a cube folded by hand', () => {
    // Cross: arrow centre, T on its right, chevron above. Fold away: arrow in front, T on the right side
    // still upright, chevron on top still pointing away.
    const net: Net = {
      shape: [{ r: 0, c: 1 }, { r: 1, c: 0 }, { r: 1, c: 1 }, { r: 1, c: 2 }, { r: 2, c: 1 }, { r: 3, c: 1 }],
      marks: [{ g: 'chevron', t: 0 }, { g: 'dot', t: 0 }, { g: 'arrow', t: 0 }, { g: 'tee', t: 0 }, { g: 'ring', t: 0 }, { g: 'plus', t: 0 }],
    };
    const seen = { front: { g: 'arrow', t: 0 }, right: { g: 'tee', t: 0 }, top: { g: 'chevron', t: 0 } };
    expect(shows(paint(net), seen)).toBe(true);
    expect(shows(mirror(paint(net)), seen)).toBe(false);
  });

  it('never drives one square through another while folding', () => {
    for (const s of ALL_NETS.flatMap(variants))
      for (let k = 1; k < 30; k++) {
        const f = foldTo(s, hub(s), (k / 30) * (Math.PI / 2));
        for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if (i !== j)
          for (let a = -0.8; a <= 0.81; a += 0.4) for (let b = -0.8; b <= 0.81; b += 0.4) {
            // Interior points of one square must not cross another square between steps.
            const p = add(f[i]!.center, add(scale(f[i]!.u, a), scale(f[i]!.v, b)));
            const g = foldTo(s, hub(s), ((k + 1) / 30) * (Math.PI / 2));
            const q = add(g[i]!.center, add(scale(g[i]!.u, a), scale(g[i]!.v, b)));
            const rel = (x: V3, fr: (typeof f)[number]) => {
              const d = add(x, scale(fr.center, -1));
              return [dot(d, fr.u), dot(d, fr.v), dot(d, fr.n)] as const;
            };
            const r0 = rel(p, f[j]!), r1 = rel(q, g[j]!);
            const inside = Math.abs(r0[0]) < 0.99 && Math.abs(r0[1]) < 0.99 && Math.abs(r1[0]) < 0.99 && Math.abs(r1[1]) < 0.99;
            expect(inside && r0[2] * r1[2] < 0).toBe(false);
          }
      }
  }, 120000);
});

describe('marks', () => {
  it('are mirror-symmetric left to right', () => {
    for (const id of GLYPH_IDS) for (let x = 0.025; x < 1; x += 0.05) for (let y = -0.975; y < 1; y += 0.05)
      expect(inked(id, 0, x, y)).toBe(inked(id, 0, -x, y));
  });
  it('have the symmetry you would expect', () => {
    expect(TURN_PERIOD).toMatchObject({ dot: 1, ex: 1, plus: 1, four: 1, bar: 2, ibeam: 2, glass: 2, arrow: 4, tee: 4, half: 4, pin: 4 });
    expect(byPeriod(1).length).toBeGreaterThanOrEqual(6);
  });
  it('differ visibly from each other and from their own turns', () => {
    const all = GLYPH_IDS.flatMap((g) => Array.from({ length: TURN_PERIOD[g]! }, (_, t) => ({ g, t })));
    const grid = Array.from({ length: 40 }, (_, i) => -0.975 + i * 0.05);
    const ink = all.map((m) => grid.flatMap((x) => grid.map((y) => inked(m.g, m.t, x, y))));
    let min = 1, who = '';
    all.forEach((a, i) => all.forEach((b, j) => {
      if (j <= i) return;
      const d = ink[i]!.filter((v, k) => v !== ink[j]![k]).length / 1600;
      if (d < min) { min = d; who = `${a.g}${a.t} vs ${b.g}${b.t}`; }
    }));
    console.log(`closest pair of marks: ${who}, ${(min * 100).toFixed(1)}% of the face differs`);
    expect(min).toBeGreaterThan(0.1);
  });
});

describe('the two solving methods', () => {
  it('agree on random cubes, possible and impossible', () => {
    const rng = makeRng('cross-check');
    let yes = 0, no = 0;
    const corner = { front: ['a', 'b', 'c', 'd'], right: ['b', 'e', 'f', 'c'], top: ['g', 'e', 'b', 'a'] };
    for (let i = 0; i < 40000; i++) {
      const pool = rng.shuffle(GLYPH_IDS).slice(0, 2 + rng.int(2));
      const mk = () => ({ g: rng.pick(pool), t: rng.int(4) });
      const shape = rng.pick(rng.pick(ALL_NETS.map(variants)));
      const net: Net = { shape, marks: shape.map(mk) };
      const v = rng.chance(0.3) ? look(paint(net), rng.pick(ROTATIONS)) : { front: mk(), right: mk(), top: mk() };
      const face = (m: { g: string; t: number }, sq: (string | number)[]) =>
        ({ g: m.g, period: TURN_PERIOD[m.g]!, corners: [0, 1, 2, 3].map((k) => sq[(k + m.t) % 4]!) });
      const c = rollOver(shape);
      const b = fits(SPOTS.map((s) => face(v[s], corner[s])), net.marks.map((m, k) => face(m, [...c[k]!])));
      expect(b).toBe(shows(paint(net), v));
      b ? yes++ : no++;
    }
    console.log(`cross-check: ${yes} possible, ${no} impossible, all agreed`);
    expect(Math.min(yes, no)).toBeGreaterThan(5000);
  }, 120000);
});

describe.each(LEVELS.map((l) => [l] as const))('level %i', (level) => {
  it(`${N} raw questions pass the independent check`, () => {
    const positions = [0, 0, 0, 0], formats: Record<string, number> = {}, tags: Record<string, number> = {};
    let made = 0, redrawn = 0;
    const unique = new Set<string>();
    for (let i = 0; made < N; i++) {
      const d = netsType.generate(level, makeRng(`test-${level}-${i}`));
      if (!d) { redrawn++; continue; }
      made++;
      const v = netsType.verify(d);
      if (!v.ok) throw new Error(`level ${level} draw ${i} ${d.format}: ${v.problems.join('; ')}`);
      positions[choiceOf(d).answer]!++;
      formats[d.format] = (formats[d.format] ?? 0) + 1;
      unique.add(JSON.stringify(d.body));
      for (let c = 0; c < 4; c++) {
        const m = netsType.explain(d, c);
        if ((m === null) !== (c === choiceOf(d).answer)) throw new Error(`level ${level} draw ${i}: no reason for option ${c}`);
        if (m) tags[m.tag] = (tags[m.tag] ?? 0) + 1;
      }
    }
    console.log(`L${level} answers ${positions} redrawn ${redrawn} unique ${unique.size}`, formats, tags);
    expect(unique.size).toBeGreaterThan(N * 0.95);
    for (const p of positions) expect(Math.abs(p / N - 0.25)).toBeLessThan(0.05);
  }, 600000);

  it('gives the same question for the same seed', () => {
    for (let i = 0; i < 50; i++) {
      const id = questionId('NET', level, String(100000 + i));
      expect(buildQuestion(id)).toEqual(buildQuestion(id));
    }
  });
});

it('catches a deliberately broken question', () => {
  const d = netsType.generate(3, makeRng('broken'))!;
  expect(netsType.verify({ ...d, response: { kind: 'choice', optionCount: 4, answer: (choiceOf(d).answer + 1) % 4 } }).ok).toBe(false);
});
