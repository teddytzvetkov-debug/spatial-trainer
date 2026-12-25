import { describe, expect, it } from 'vitest';
import { Tracer, segmentNear } from '../src/draw/trace';
import { buildQuestion } from '../src/engine/build';
import { makeRng, type Rng } from '../src/engine/rng';
import type { Level } from '../src/engine/types';
import { size, type View } from '../src/geometry/blocks';
import { projectedEdges } from '../src/geometry/edges';
import { viewsType, type ViewsBody } from '../src/questions/views';
import { answerSheet, ends, grade, gridSize, seg, shapes, shift, type Drawing, type Kind } from '../src/questions/views/grade';

const N = Number(process.env.N ?? 10000) / 5;
interface Case { b: ViewsBody; keys: string[]; rng: Rng; x: number; y: number; gap: number; sheet: Map<string, Kind> }
function* cases(level: Level, n: number, label: string): Generator<Case> {
  for (let i = 0, made = 0; made < n; i++) {
    const rng = makeRng(`${label}-${level}-${i}`);
    const d = viewsType.generate(level, rng);
    if (!d) continue;
    made++;
    const [w, h, dd] = size(d.body.cells), G = gridSize(d.body.asked), three = level > 1;
    const room = G - (three ? Math.max(w + dd, h + dd) : Math.max(w, h));
    const gap = three ? 1 + rng.int(Math.max(1, room)) : 0;
    const x = rng.int(G - w - (three ? dd + gap : 0) + 1), y = rng.int(G - h - (three ? dd + gap : 0) + 1);
    yield { b: d.body, keys: d.response.kind === 'sketch' ? d.response.checks.map((c) => c.key) : [], rng, x, y, gap, sheet: answerSheet(d.body.cells, d.body.lines, d.body.asked, x, y, gap) };
  }
}
const mark = (c: Case, d: Drawing) => grade(c.b.cells, c.b.lines, c.b.asked, d, c.keys);

/** Judged separately, from projected 3D edges: is this drawing the right sheet, somewhere on the grid? */
function exact(c: Case, d: Drawing): boolean {
  const G = gridSize(c.b.asked), [w, h] = size(c.b.cells);
  const want = new Map(c.b.asked.map((v) => [v, projectedEdges(c.b.cells, v)]));
  const text = (m: Drawing) => [...m].map(String).sort().join(';');
  const have = text(d);
  for (let x = 0; x <= G; x++) for (let y = 0; y <= G; y++) for (let g1 = 1; g1 <= G; g1++) for (let g2 = 1; g2 <= (c.b.asked.length > 1 ? G : 1); g2++) {
    const all = new Map<string, Kind>();
    const put = (v: View, dx: number, dy: number) => { const m = want.get(v); if (m) shift(m, dx, dy).forEach((k, s) => all.set(s, k)); };
    put('front', x, y); put('top', x, y + h + g1); put('right', x + w + g2, y);
    if (all.size === d.size && text(all) === have) return true;
    if (c.b.asked.length === 1) break;
  }
  return false;
}

describe.each([[1], [2], [3]] as [Level][])('grading level %i', (level) => {
  it('accepts every correct drawing, wherever it sits', () => {
    for (const c of cases(level, N, 'ok')) {
      const g = mark(c, c.sheet);
      if (!g.right || !Object.values(g.checks).every(Boolean)) throw new Error(`${c.b.cells.join('|')} at ${c.x},${c.y} gap ${c.gap}: ${g.findings.join(' ')}`);
      expect(shapes(c.sheet).length).toBe(c.b.asked.length);
    }
  });

  it('passes a drawing exactly when a separate method says it is right', () => {
    let yes = 0, no = 0;
    for (const c of cases(level, N / 10, 'fuzz')) {
      const d = new Map(c.sheet), G = gridSize(c.b.asked);
      for (let k = c.rng.int(3); k > 0; k--) {
        const x = c.rng.int(G), y = c.rng.int(G), s = c.rng.chance(0.5) ? seg([x, y], [x + 1, y]) : seg([x, y], [x, y + 1]);
        const key = c.rng.chance(0.6) ? c.rng.pick([...d.keys()]) : s;
        const r = c.rng.int(3);
        if (r === 0) d.delete(key); else d.set(key, r === 1 ? 'visible' : 'hidden');
      }
      const e = exact(c, d);
      expect(mark(c, d).right).toBe(e);
      e ? yes++ : no++;
    }
    console.log(`L${level} fuzz: ${yes} right, ${no} wrong, all agreed`);
    expect(Math.min(yes, no)).toBeGreaterThan(N / 100);
  });

  it('names single mistakes correctly', () => {
    for (const c of cases(level, N / 4, 'slip')) {
      const front = [...projectedEdges(c.b.cells, 'front')].map(([k, v]) => [[...shift(new Map([[k, v]]), c.x, c.y).keys()][0]!, v] as const);
      const [key, kind] = c.rng.pick(front);
      const gone = new Map(c.sheet); gone.delete(key);
      const g = mark(c, gone);
      expect(g.right).toBe(false);
      expect(g.checks.mirrored).toBe(true);
      expect(Object.values(g.checks).filter((x) => !x).length).toBeGreaterThan(0);
      const swapped = new Map(c.sheet).set(key, kind === 'visible' ? 'hidden' : 'visible');
      expect(mark(c, swapped).right).toBe(false);
      for (const f of [...g.findings, ...mark(c, swapped).findings]) expect(f).not.toMatch(/\d,\d/);
    }
  });

  it('recognises a mirrored front view, and a view that slipped out of line', () => {
    let mirrored = 0;
    for (const c of cases(level, N / 4, 'mirror')) {
      const [w] = size(c.b.cells);
      const lines = { ...c.b.lines, front: c.b.lines.front.map((l) => ({ ...l, a: [w - l.a[0], l.a[1]] as const, b: [w - l.b[0], l.b[1]] as const })) };
      const d = answerSheet(c.b.cells, lines, c.b.asked, c.x, c.y, c.gap);
      if ([...d].map(String).sort().join() !== [...c.sheet].map(String).sort().join()) {
        mirrored++;
        const g = mark(c, d);
        expect(g.checks).toEqual(Object.fromEntries(c.keys.map((k) => [k, k !== 'mirrored'])));
        expect(g.findings).toEqual(['Front view: mirrored.']);
      }
      if (level > 1) {
        const top = shift(answerSheet(c.b.cells, { ...c.b.lines, front: [], right: [] }, ['top'], 0, 0, 0), 0, 0);
        const slipped = new Map(answerSheet(c.b.cells, c.b.lines, ['front', 'right'], 1, 0, 1));
        shift(top, 0, 1).forEach((v, k) => slipped.set(k, v));
        const g = mark(c, slipped);
        expect(g.checks).toEqual(Object.fromEntries(c.keys.map((k) => [k, k !== 'aligned'])));
      }
    }
    expect(mirrored).toBeGreaterThan(N / 20);
  });

  it('copes with anything scribbled on the grid', () => {
    for (const c of cases(level, N / 10, 'mess')) {
      const G = gridSize(c.b.asked), d = new Map<string, Kind>();
      for (let k = 1 + c.rng.int(30); k > 0; k--) { const x = c.rng.int(G), y = c.rng.int(G); d.set(c.rng.chance(0.5) ? seg([x, y], [x + 1, y]) : seg([x, y], [x, y + 1]), c.rng.chance(0.5) ? 'visible' : 'hidden'); }
      const g = mark(c, d);
      if (g.right) expect(exact(c, d)).toBe(true); else expect(g.findings.length).toBeGreaterThan(0);
      expect(Object.values(g.checks).every(Boolean)).toBe(g.right);
    }
  });
});

describe('tracing', () => {
  const run = (pts: [number, number][]) => { const t = new Tracer(8); pts.forEach((p) => t.to(p)); return [...t.segments].sort(); };
  it('draws a whole square in one wobbly stroke', () =>
    expect(run([[0.1, -0.2], [2.1, 0.15], [1.9, 2.2], [-0.1, 1.9], [0.1, 0.1]])).toEqual(
      ['0,0 1,0', '1,0 2,0', '2,0 2,1', '2,1 2,2', '1,2 2,2', '0,2 1,2', '0,1 0,2', '0,0 0,1'].sort()));
  it('fills in a fast stroke', () => expect(run([[0, 0], [5, 0.2]])).toHaveLength(5));
  it('takes back a line you retrace', () => expect(run([[0, 0], [3, 0], [1, 0]])).toEqual(['0,0 1,0']));
  it('ignores a tap', () => expect(run([[2, 2], [2.1, 2.1]])).toEqual([]));
  it('stays on the grid', () => { for (const k of run([[7, 7], [12, 7], [12, 12], [7, 12]])) for (const p of ends(k)) expect(Math.max(...p)).toBeLessThanOrEqual(8); });
  it('erases the nearest piece only', () => {
    const d = new Map<string, Kind>([['0,0 1,0', 'visible'], ['0,1 1,1', 'visible']]);
    expect(segmentNear(d, [0.5, 0.2])).toBe('0,0 1,0');
    expect(segmentNear(d, [0.5, 0.5])).toBeNull();
  });
});

describe('a view at the wrong scale', () => {
  it('calls a right shape at the wrong scale just that (VIEW-3-CQ11GP, drawn by Teddy)', () => {
    const q = buildQuestion('VIEW-3-CQ11GP'), b = q.body as ViewsBody;
    const d = new Map<string, Kind>();
    const path = (...p: [number, number][]) => p.slice(1).forEach(([X, Y], i) => {
      for (let [x, y] = p[i]!; x !== X || y !== Y; ) { const n: [number, number] = [x + Math.sign(X - x), y + Math.sign(Y - y)]; d.set(seg([x, y], n), 'visible'); [x, y] = n; }
    });
    path([0, 1], [0, 4], [2, 4], [2, 1], [3, 1], [3, 0], [1, 0], [1, 1], [0, 1]);
    path([0, 5], [0, 7], [3, 7], [3, 5], [0, 5]); path([2, 5], [2, 7]);
    path([6, 0], [6, 4], [7, 4], [7, 0], [6, 0]); path([6, 1], [7, 1]);
    const g = grade(b.cells, b.lines, b.asked, d, ['outline', 'visible', 'hidden', 'aligned', 'mirrored']);
    expect(g.findings).toEqual([
      'Front view: right shape, wrong size, 4 squares tall where the object is 3 cubes tall.',
      'Top view: 2 squares deep where the object is 1 cube deep, one edge missing.',
      'Right view: right shape, wrong size, 4 squares tall where the object is 3 cubes tall.',
    ]);
  });
});
