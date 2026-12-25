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
/** Every way to place n points in order on 0..to, with the first at 0 and the last at the far end. */
function spreads(n: number, to: number): number[][] {
  const grow = (row: number[]): number[][] => (row.length === n ? (row.at(-1) === to ? [row] : [])
    : Array.from({ length: to - row.at(-1)! }, (_, i) => row.at(-1)! + i + 1).flatMap((x) => grow([...row, x])));
  return grow([0]);
}
/** Redraws a view at the right size, keeping its shape, so a wrong size isn't reported as a pile of wrong edges. */
function resized(d: Drawing, w: number, h: number, right: Drawing): (Match & { drawn: Drawing }) | null {
  const b = bounds(d.keys()), at = [new Set<number>(), new Set<number>()] as const;
  for (const [k, v] of d) {
    const [p, q] = ends(k), along = p[0] === q[0] ? 1 : 0, step: P = along ? [0, 1] : [1, 0];
    at[1 - along]!.add(p[1 - along]!);
    // A line's corners and ends, and where solid turns to dashed.
    if (d.get(seg([p[0] - step[0], p[1] - step[1]], p)) !== v) at[along]!.add(p[along]!);
    if (d.get(seg(q, [q[0] + step[0], q[1] + step[1]])) !== v) at[along]!.add(q[along]!);
  }
  const xs = [...at[0]].sort((x, y) => x - y), ys = [...at[1]].sort((x, y) => x - y);
  if (xs[0] !== b.x0 || ys[0] !== b.y0) return null;
  let best: (Match & { drawn: Drawing }) | null = null, bestCost = Infinity;
  for (const nx of spreads(xs.length, w)) for (const ny of spreads(ys.length, h)) {
    const drawn = new Map<string, Kind>();
    for (const [k, v] of d) {
      const [p, q] = ends(k), up = p[0] === q[0], from = up ? ys : xs, to = up ? ny : nx, start = up ? p[1] : p[0];
      const i = from.filter((x) => x <= start).length - 1, fixed = up ? nx[xs.indexOf(p[0])]! : ny[ys.indexOf(p[1])]!;
      for (let t = to[i]!; t < to[i + 1]!; t++) drawn.set(up ? seg([fixed, t], [fixed, t + 1]) : seg([t, fixed], [t + 1, fixed]), v);
    }
    const missing = [...right.keys()].filter((k) => !drawn.has(k)), extra = [...drawn.keys()].filter((k) => !right.has(k));
    const restyle = [...right].filter(([k, v]) => drawn.has(k) && drawn.get(k) !== v).map(([k]) => k);
    const cost = missing.length + extra.length + restyle.length / 2;
    if (cost < bestCost) { bestCost = cost; best = { dx: 0, dy: 0, missing, extra, restyle, drawn }; }
  }
  return best;
}
const clean = (m: Match) => !m.missing.length && !m.extra.length && !m.restyle.length;

export interface ViewGrade extends Match {
  view: View;
  /** Nothing drawn for this view. */
  absent: boolean;
  /** Drawn perfectly, but as its mirror image or from the opposite side. */
  flaw: 'mirrored' | 'opposite' | null;
  /** Drawn at the wrong size: what is still wrong once the size is put right. */
  size: (Match & { drawn: Drawing; wide: number; tall: number }) | null;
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

const measure = (drawn: number, is: number, word: string) => `${drawn} ${drawn === 1 ? 'square' : 'squares'} ${word} where the object is ${is} ${is === 1 ? 'cube' : 'cubes'} ${word}`;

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
    if (!g) return { view, absent: true, flaw: null, size: null, dx: 0, dy: 0, missing: [...right[view].keys()], extra: [], restyle: [] };
    const m = overlay(g, right[view]);
    if (clean(m)) return { ...m, view, absent: false, flaw: null, size: null };
    const mirrored = [flipX(right[view], across[view]), flipY(right[view], up[view])].some((x) => clean(overlay(g, x)));
    const opposite = !mirrored && behind(view).some((x) => clean(overlay(g, x)));
    const b = bounds(g.keys());
    if (!mirrored && !opposite) {
      const wide = b.x1 - b.x0, tall = b.y1 - b.y0;
      const fit = wide === across[view] && tall === up[view] ? null : resized(g, across[view], up[view], right[view]);
      const better = fit && fit.missing.length + fit.extra.length + fit.restyle.length / 2 < m.missing.length + m.extra.length + m.restyle.length / 2;
      return { ...m, view, absent: false, flaw: null, size: better ? { ...fit, wide, tall } : null };
    }
    // Same outline box, so corners tell where it sits.
    return { view, absent: false, flaw: mirrored ? 'mirrored' : 'opposite', size: null, dx: b.x0, dy: b.y0, missing: [], extra: [], restyle: [] };
  };
  const mid = (g: Drawing) => { const b = bounds(g.keys()); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2] as const; };

  // Decide which shape is which view: by what is drawn first, by where it sits when that doesn't settle it.
  let views: ViewGrade[] = [], placed: (Drawing | undefined)[] = [], best = -Infinity;
  const slots = asked.map((_, i) => groups[i]);
  for (const order of permute(slots)) {
    const out = asked.map((v, i) => judge(v, order[i]));
    let score = 0;
    out.forEach((g) => {
      const total = right[g.view].size;
      const e = g.size ?? g;
      score += g.absent ? -1 : g.flaw ? 0.9 : (g.size ? 0.7 : 1) - (e.missing.length + e.extra.length + e.restyle.length / 2) / total;
    });
    const spot = (v: View) => { const g = order[asked.indexOf(v)]; return g && mid(g); };
    const f = spot('front'), t = asked.includes('top') ? spot('top') : undefined, r = asked.includes('right') ? spot('right') : undefined;
    if (f && t && t[1] - f[1] > Math.abs(t[0] - f[0])) score += 0.3;
    if (f && r && r[0] - f[0] > Math.abs(r[1] - f[1])) score += 0.3;
    if (score > best + 1e-9) { best = score; views = out; placed = order; }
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
    const e = g.size ?? g, drawn = g.size?.drawn ?? drawing;
    const inside = silhouette(cells, g.view), local = (k: string) => [...shift(new Map([[k, 'visible' as Kind]]), -e.dx, -e.dy).keys()][0]!;
    const want = shift(right[g.view], e.dx, e.dy);
    if (g.size) checks.outline = false;
    const rim = [...e.missing, ...e.extra, ...e.restyle].filter((k) => !inside(local(k)));
    if (rim.length) checks.outline = false;
    if (e.missing.some((k) => inside(local(k)) && want.get(k) === 'visible') || e.extra.some((k) => inside(local(k)) && drawn.get(k) === 'visible')) checks.visible = false;
    if (e.missing.some((k) => inside(local(k)) && want.get(k) === 'hidden') || e.extra.some((k) => inside(local(k)) && drawn.get(k) === 'hidden') || e.restyle.some((k) => inside(local(k)))) checks.hidden = false;
    const [W, H] = [across[g.view], up[g.view]];
    const parts = [
      g.size && clean(e) && 'right shape, wrong size',
      g.size && g.size.wide !== W && measure(g.size.wide, W, g.view === 'right' ? 'deep' : 'wide'),
      g.size && g.size.tall !== H && measure(g.size.tall, H, g.view === 'top' ? 'deep' : 'tall'),
      e.missing.length && some(lineCount(e.missing), 'edge missing', 'edges missing'),
      e.extra.length && some(lineCount(e.extra), 'extra edge', 'extra edges'),
      e.restyle.length && some(lineCount(e.restyle), 'edge with solid and dashed mixed up', 'edges with solid and dashed mixed up'),
    ].filter(Boolean);
    if (parts.length) findings.push(`${N}: ${parts.join(', ')}.`);
  }
  if (stray.length) findings.push('There are lines outside the views.');
  const get = (v: View) => views.find((g) => g.view === v && !g.absent);
  const groupOf = (g: ViewGrade) => placed[asked.indexOf(g.view)];
  const F = get('front'), T = get('top'), R = get('right');
  if (F && T) {
    if (mid(groupOf(T)!)[1] <= mid(groupOf(F)!)[1] || (T.dy < F.dy + h && !T.size && !F.size)) { checks.aligned = false; findings.push('The top view goes above the front view.'); }
    else if (T.dx !== F.dx && !T.size && !F.size) { checks.aligned = false; findings.push('The top view isn’t lined up with the front view.'); }
  }
  if (F && R) {
    if (mid(groupOf(R)!)[0] <= mid(groupOf(F)!)[0] || (R.dx < F.dx + w && !R.size && !F.size)) { checks.aligned = false; findings.push('The right view goes to the right of the front view.'); }
    else if (R.dy !== F.dy && !R.size && !F.size) { checks.aligned = false; findings.push('The right view isn’t lined up with the front view.'); }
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
