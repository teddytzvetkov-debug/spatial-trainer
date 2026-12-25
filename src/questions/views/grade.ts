import { draft, size, type Blocks, type Line, type View } from '../../geometry/blocks';
import { unitSegments } from '../../geometry/edges';

export type Kind = 'visible' | 'hidden';
/** What is on the grid: unit segments between dots, y up. Key is "x,y x,y" with the ends sorted. */
export type Drawing = ReadonlyMap<string, Kind>;
type P = readonly [number, number];

/** Dots per side, less one. The same for every question at a level, so the grid never hints at the answer. */
export const gridSize = (asked: readonly View[]) => (asked.length === 1 ? 6 : 8);

export const seg = (a: P, b: P) => [`${a[0]},${a[1]}`, `${b[0]},${b[1]}`].sort().join(' ');
export const ends = (key: string): [P, P] => key.split(' ').map((p) => p.split(',').map(Number) as unknown as P) as [P, P];
const move = (d: Drawing, f: (p: P) => P): Map<string, Kind> => new Map([...d].map(([k, v]) => { const [a, b] = ends(k); return [seg(f(a), f(b)), v]; }));
export const shift = (d: Drawing, x: number, y: number) => move(d, (p) => [p[0] + x, p[1] + y]);

interface Box { x0: number; y0: number; x1: number; y1: number }
function bounds(keys: Iterable<string>): Box {
  const ps = [...keys].flatMap(ends);
  const x = ps.map((p) => p[0]), y = ps.map((p) => p[1]);
  return { x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y) };
}

/** Splits the drawing into separate shapes. Anything touching or inside a shape's outline belongs to it. */
export function shapes(d: Drawing): Map<string, Kind>[] {
  let groups = [...d].map(([k, v]) => new Map([[k, v]]));
  for (let merged = true; merged; ) {
    merged = false;
    const next: Map<string, Kind>[] = [];
    for (const g of groups) {
      const b = bounds(g.keys());
      const home = next.find((o) => { const c = bounds(o.keys()); return b.x0 <= c.x1 && c.x0 <= b.x1 && b.y0 <= c.y1 && c.y0 <= b.y1; });
      if (home) { g.forEach((v, k) => home.set(k, v)); merged = true; } else next.push(new Map(g));
    }
    groups = next;
  }
  return groups;
}

/** Joins unit segments back into the straight lines a person would count. */
export function lineCount(keys: Iterable<string>): number {
  const set = new Set(keys);
  let n = 0;
  for (const k of set) {
    const [[x, y], [p, q]] = ends(k);
    const before = seg([2 * x - p, 2 * y - q], [x, y]);
    if (!set.has(before)) n++;
  }
  return n;
}

interface Match { dx: number; dy: number; missing: string[]; extra: string[]; restyle: string[] }
/** Lays the correct view over a drawn shape where it fits best, then lists every difference. Keys are grid positions. */
function overlay(drawn: Drawing, right: Drawing): Match {
  const d = bounds(drawn.keys()), r = bounds(right.keys());
  let best: Match | null = null, bestCost = Infinity;
  for (let dx = d.x0 - r.x1; dx <= d.x1 - r.x0; dx++) for (let dy = d.y0 - r.y1; dy <= d.y1 - r.y0; dy++) {
    const want = shift(right, dx, dy);
    const missing = [...want.keys()].filter((k) => !drawn.has(k));
    const extra = [...drawn.keys()].filter((k) => !want.has(k));
    const restyle = [...want].filter(([k, v]) => drawn.has(k) && drawn.get(k) !== v).map(([k]) => k);
    // Ties go to the spot where the corners line up.
    const cost = missing.length + extra.length + restyle.length * 0.5 + 0.01 * (Math.abs(d.x0 - r.x0 - dx) + Math.abs(d.y0 - r.y0 - dy));
    if (cost < bestCost) { bestCost = cost; best = { dx, dy, missing, extra, restyle }; }
  }
  return best!;
}
const clean = (m: Match) => !m.missing.length && !m.extra.length && !m.restyle.length;

export interface ViewGrade extends Match {
  view: View;
  /** Nothing drawn for this view. */
  absent: boolean;
  /** Drawn perfectly, but as its mirror image or from the opposite side. */
  flaw: 'mirrored' | 'opposite' | null;
}
export type CheckKey = 'outline' | 'visible' | 'hidden' | 'aligned' | 'mirrored';
export interface Grade {
  right: boolean;
  views: ViewGrade[];
  /** Lines that belong to none of the views. */
  stray: string[];
  checks: Record<string, boolean>;
  /** Says what is wrong without saying where. */
  findings: string[];
}

const OTHER: Record<View, string> = { front: 'back', right: 'left', top: 'below' };
const FLIP_AXIS: Record<View, number> = { front: 2, right: 0, top: 1 };
const NAME: Record<View, string> = { front: 'Front', top: 'Top', right: 'Right' };
const some = (n: number, one: string, many: string) => (n === 1 ? `one ${one}` : `${n} ${many}`);

/** Edges of the view's silhouette, and whether a segment lies strictly inside it. */
function silhouette(cells: Blocks, view: View) {
  const [, , d] = size(cells);
  const at = (c: readonly [number, number, number]): P => (view === 'front' ? [c[0], c[1]] : view === 'top' ? [c[0], d - 1 - c[2]] : [d - 1 - c[2], c[1]]);
  const full = new Set(cells.map((c) => at(c).join()));
  return (key: string): boolean => {
    const [[x, y], [p]] = ends(key);
    const [a, b] = p === x ? [`${x - 1},${y}`, `${x},${y}`] : [`${x},${y - 1}`, `${x},${y}`];
    return full.has(a) && full.has(b);
  };
}

export function grade(cells: Blocks, lines: Record<View, Line[]>, asked: readonly View[], drawing: Drawing, keys: readonly string[]): Grade {
  const right = Object.fromEntries(asked.map((v) => [v, unitSegments(lines[v])])) as Record<View, Map<string, Kind>>;
  const found = shapes(drawing).sort((a, b) => b.size - a.size);
  const groups = found.slice(0, asked.length);
  const stray = found.slice(asked.length).flatMap((g) => [...g.keys()]);
  const [w, h, d] = size(cells);

  const flipX = (m: Drawing, width: number) => move(m, (p) => [width - p[0], p[1]]);
  const flipY = (m: Drawing, tall: number) => move(m, (p) => [p[0], tall - p[1]]);
  const across: Record<View, number> = { front: w, top: w, right: d }, up: Record<View, number> = { front: h, top: d, right: h };
  /** The same solid seen from the far side, in the same outline and turned over either way. */
  const behind = (v: View): Map<string, Kind>[] => {
    const k = FLIP_AXIS[v], span = size(cells)[k]!;
    const turned = unitSegments(draft(cells.map((c) => c.map((x, i) => (i === k ? span - 1 - x : x)) as unknown as Blocks[number]), v));
    return [turned, flipX(turned, across[v]), flipY(turned, up[v])];
  };

  const known = new Map<string, ViewGrade>();
  const judge = (view: View, g: Drawing | undefined): ViewGrade => {
    const key = view + (g ? groups.indexOf(g as Map<string, Kind>) : '-');
    if (!known.has(key)) known.set(key, assess(view, g));
    return known.get(key)!;
  };
  const assess = (view: View, g: Drawing | undefined): ViewGrade => {
    if (!g) return { view, absent: true, flaw: null, dx: 0, dy: 0, missing: [...right[view].keys()], extra: [], restyle: [] };
    const m = overlay(g, right[view]);
    if (clean(m)) return { ...m, view, absent: false, flaw: null };
    const mirrored = [flipX(right[view], across[view]), flipY(right[view], up[view])].some((x) => clean(overlay(g, x)));
    const opposite = !mirrored && behind(view).some((x) => clean(overlay(g, x)));
    if (!mirrored && !opposite) return { ...m, view, absent: false, flaw: null };
    // Same outline box, so corners tell where it sits.
    const b = bounds(g.keys());
    return { view, absent: false, flaw: mirrored ? 'mirrored' : 'opposite', dx: b.x0, dy: b.y0, missing: [], extra: [], restyle: [] };
  };
  const mid = (g: Drawing) => { const b = bounds(g.keys()); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2] as const; };

  // Decide which shape is which view: by what is drawn first, by where it sits when that doesn't settle it.
  let views: ViewGrade[] = [], best = -Infinity;
  const slots = asked.map((_, i) => groups[i]);
  for (const order of permute(slots)) {
    const out = asked.map((v, i) => judge(v, order[i]));
    let score = 0;
    out.forEach((g) => {
      const total = right[g.view].size;
      score += g.absent ? -1 : g.flaw ? 0.9 : 1 - (g.missing.length + g.extra.length + g.restyle.length / 2) / total;
    });
    const spot = (v: View) => { const g = order[asked.indexOf(v)]; return g && mid(g); };
    const f = spot('front'), t = asked.includes('top') ? spot('top') : undefined, r = asked.includes('right') ? spot('right') : undefined;
    if (f && t && t[1] - f[1] > Math.abs(t[0] - f[0])) score += 0.3;
    if (f && r && r[0] - f[0] > Math.abs(r[1] - f[1])) score += 0.3;
    if (score > best + 1e-9) { best = score; views = out; }
  }

  const checks = { outline: !stray.length, visible: true, hidden: true, aligned: true, mirrored: true };
  const findings: string[] = [];
  for (const g of views) {
    const N = `${NAME[g.view]} view`;
    if (g.absent) { checks.outline = false; findings.push(`${N}: not drawn.`); continue; }
    if (g.flaw) {
      checks.mirrored = false;
      findings.push(g.flaw === 'mirrored' ? `${N}: mirrored.` : `${N}: that’s the view from ${g.view === 'top' ? 'below' : `the ${OTHER[g.view]}`}.`);
      continue;
    }
    const inside = silhouette(cells, g.view), local = (k: string) => [...shift(new Map([[k, 'visible' as Kind]]), -g.dx, -g.dy).keys()][0]!;
    const want = shift(right[g.view], g.dx, g.dy);
    const rim = [...g.missing, ...g.extra, ...g.restyle].filter((k) => !inside(local(k)));
    if (rim.length) checks.outline = false;
    if (g.missing.some((k) => inside(local(k)) && want.get(k) === 'visible') || g.extra.some((k) => inside(local(k)) && drawing.get(k) === 'visible')) checks.visible = false;
    if (g.missing.some((k) => inside(local(k)) && want.get(k) === 'hidden') || g.extra.some((k) => inside(local(k)) && drawing.get(k) === 'hidden') || g.restyle.some((k) => inside(local(k)))) checks.hidden = false;
    const parts = [
      g.missing.length && some(lineCount(g.missing), 'edge missing', 'edges missing'),
      g.extra.length && some(lineCount(g.extra), 'extra edge', 'extra edges'),
      g.restyle.length && some(lineCount(g.restyle), 'edge with solid and dashed mixed up', 'edges with solid and dashed mixed up'),
    ].filter(Boolean);
    if (parts.length) findings.push(`${N}: ${parts.join(', ')}.`);
  }
  if (stray.length) findings.push('There are lines outside the views.');
  const get = (v: View) => views.find((g) => g.view === v && !g.absent);
  const F = get('front'), T = get('top'), R = get('right');
  if (F && T) {
    if (T.dy < F.dy + h) { checks.aligned = false; findings.push('The top view goes above the front view.'); }
    else if (T.dx !== F.dx) { checks.aligned = false; findings.push('The top view isn’t lined up with the front view.'); }
  }
  if (F && R) {
    if (R.dx < F.dx + w) { checks.aligned = false; findings.push('The right view goes to the right of the front view.'); }
    else if (R.dy !== F.dy) { checks.aligned = false; findings.push('The right view isn’t lined up with the front view.'); }
  }
  // Levels without hidden edges have no such check: stray dashes there count as wrong edges.
  if (!keys.includes('hidden') && !checks.hidden) checks.visible = false;
  const kept = Object.fromEntries(keys.map((k) => [k, checks[k as CheckKey]]));
  return { right: !findings.length, views, stray, checks: kept, findings };
}

function permute<T>(xs: T[]): T[][] {
  return xs.length <= 1 ? [xs] : xs.flatMap((x, i) => permute([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r]));
}

/** The correct sheet as grid lines, placed at the given corner of the front view. */
export function answerSheet(cells: Blocks, lines: Record<View, Line[]>, asked: readonly View[], x: number, y: number, gap = 1): Map<string, Kind> {
  const [w, h] = size(cells);
  const out = shift(unitSegments(lines.front), x, y);
  if (asked.includes('top')) shift(unitSegments(lines.top), x, y + h + gap).forEach((v, k) => out.set(k, v));
  if (asked.includes('right')) shift(unitSegments(lines.right), x + w + gap, y).forEach((v, k) => out.set(k, v));
  return out;
}
