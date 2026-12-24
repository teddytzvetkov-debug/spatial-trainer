import type { Rng } from '../../engine/rng';
import type { Check, Draft, Level, QuestionType, Verdict } from '../../engine/types';
import { draft, filled, settle, settled, size, VIEWS3, type Blocks, type Cell3, type Line, type View } from '../../geometry/blocks';
import { projectedEdges, unitSegments } from '../../geometry/edges';

export interface ViewsBody { cells: Blocks; asked: View[]; lines: Record<View, Line[]> }

const NEXT = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;

function grow(rng: Rng, count: number): Blocks {
  const cells: Cell3[] = [[1, 1, 1]];
  while (cells.length < count) {
    const has = filled(cells);
    const c = rng.pick(cells), d = rng.pick(NEXT);
    const n: Cell3 = [c[0] + d[0], c[1] + d[1], c[2] + d[2]];
    if (n.every((x) => x >= 0 && x < 3) && !has(...n)) cells.push(n);
  }
  return settle(cells);
}

/** Two cubes touching only along an edge would make a drawing no one could build or read. */
function pinched(s: Blocks): boolean {
  const has = filled(s);
  return s.some(([x, y, z]) => [[1, 1, 0], [1, -1, 0], [1, 0, 1], [1, 0, -1], [0, 1, 1], [0, 1, -1]].some(([a, b, c]) => {
    if (!has(x + a!, y + b!, z + c!)) return false;
    const [p, q] = a ? [[a, 0, 0], [0, b!, c!]] : [[0, b!, 0], [0, 0, c!]];
    return !has(x + p![0]!, y + p![1]!, z + p![2]!) && !has(x + q![0]!, y + q![1]!, z + q![2]!);
  }));
}

const flipped = (lines: Line[], w: number) =>
  [...unitSegments(lines.map((l) => ({ ...l, a: [w - l.a[0], l.a[1]] as const, b: [w - l.b[0], l.b[1]] as const })))].map(String).sort().join();
const plain = (lines: Line[]) => [...unitSegments(lines)].map(String).sort().join();

const CHECKS: Record<'outline' | 'visible' | 'hidden' | 'aligned' | 'mirrored', Check> = {
  outline: { key: 'outline', label: 'Outline correct', fix: 'the outline' },
  visible: { key: 'visible', label: 'All visible edges there, no extras', fix: 'visible edges' },
  hidden: { key: 'hidden', label: 'Hidden edges there and dashed', fix: 'hidden edges' },
  aligned: { key: 'aligned', label: 'Views lined up with each other', fix: 'lining up the views' },
  mirrored: { key: 'mirrored', label: 'Nothing mirrored', fix: 'a mirrored view' },
};

function generate(level: Level, rng: Rng): Draft<ViewsBody> | null {
  if (level > 3) return null;
  const count = level === 1 ? 4 + rng.int(3) : level === 2 ? 4 + rng.int(6) : 6 + rng.int(5);
  // Only 83 usable solids have no hidden edge in any view, so Level 2 looks harder for each one.
  for (let i = level === 2 ? 150 : 1; i > 0; i--) {
    const d = compose(level, grow(rng, count));
    if (d) return d;
  }
  return null;
}

function compose(level: Level, cells: Blocks): Draft<ViewsBody> | null {
  if (pinched(cells)) return null;
  if (level === 2 && VIEWS3.some((v) => draft(cells, v).some((l) => l.hidden))) return null;
  const lines = Object.fromEntries(VIEWS3.map((v) => [v, draft(cells, v)])) as Record<View, Line[]>;
  const asked: View[] = level === 1 ? ['front'] : [...VIEWS3];
  const [w, h, d] = size(cells);
  const across: Record<View, number> = { front: w, top: w, right: d };
  const tall: Record<View, number> = { front: h, top: d, right: h };
  // Mirroring a symmetrical view changes nothing, so the check would mean nothing.
  const lopsided = asked.filter((v) => plain(lines[v]) !== flipped(lines[v], across[v]));
  if (!lopsided.length || (level === 3 && lopsided.length < 2)) return null;
  // More than a bare rectangle: some line that isn't on the view's border.
  const rich = asked.filter((v) => lines[v].some(({ a, b }) => (a[0] === b[0] ? a[0] > 0 && a[0] < across[v] : a[1] > 0 && a[1] < tall[v])));
  if (rich.length < Math.min(2, asked.length)) return null;
  const hidden = asked.some((v) => lines[v].some((l) => l.hidden));
  if (hidden !== (level === 3)) return null;
  if (!settled(cells)) return null;
  const checks = [CHECKS.outline, CHECKS.visible, ...(level === 3 ? [CHECKS.hidden] : []), ...(level > 1 ? [CHECKS.aligned] : []), CHECKS.mirrored];
  return {
    format: level === 1 ? 'front' : level === 2 ? 'three' : 'hidden',
    prompt: level === 1 ? 'Draw the front view.' : level === 2 ? 'Draw the front, top and right views.' : 'Draw the front, top and right views. Dash the hidden edges.',
    convention: `${level === 1 ? '' : 'Top goes above front, right goes beside it. '}No line where cubes sit flush. Treat anything out of sight as empty.`,
    response: { kind: 'sketch', checks },
    body: { cells, asked, lines },
    item: cells.map((c) => c.join('')).join(' '),
  };
}

function verify({ body }: Draft<ViewsBody>): Verdict {
  const problems: string[] = [];
  for (const v of VIEWS3) {
    const a = unitSegments(body.lines[v]), b = projectedEdges(body.cells, v);
    for (const [k, x] of a) if (b.get(k) !== x) problems.push(`${v} ${k}: drafted ${x}, projected ${b.get(k) ?? 'nothing'}`);
    for (const k of b.keys()) if (!a.has(k)) problems.push(`${v} ${k}: missing from the drafted view`);
  }
  return { ok: !problems.length, accepted: [], problems };
}

export const viewsType: QuestionType<ViewsBody> = {
  key: 'VIEW',
  name: 'Drawing views',
  levels: {
    1: { title: 'Front view', detail: 'One view, no hidden edges.' },
    2: { title: 'Three views', detail: 'Front, top and right, lined up.' },
    3: { title: 'Hidden edges', detail: 'Three views, hidden edges dashed.' },
  },
  generate,
  verify,
  explain: () => null,
  picturable: () => false,
};
