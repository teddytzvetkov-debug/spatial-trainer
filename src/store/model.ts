import type { Level } from '../engine/types';

/** One line per question answered. Progress is worked out from these; nothing else is stored about it. */
export interface Attempt {
  id: string; // question seed
  at: number; // ms since 1970
  type: string;
  level: Level;
  format: string;
  engine: number;
  mode: 'practice';
  /** The only result that is scored. */
  first: 'right' | 'wrong' | 'unsure';
  choice: number | null; // first pick
  tag: string | null; // named mistake of the first pick
  /** Total time to the first answer, with the app on screen. */
  ms: number;
  /** Split of that time, only for questions that hid their options. */
  thinkMs: number | null;
  chooseMs: number | null;
  /** Second try, never scored. */
  retry: number | null;
  retryRight: boolean | null;
  /** Answer to the halfway question. */
  landing: boolean | null;
  /** The earlier mistake this question was brought back for. */
  revisit: string | null;
  /** For drawing questions, which arrive next. */
  checklist: Record<string, boolean> | null;
  /** The object drawn, so it isn't repeated too soon. */
  item: string | null;
  /** Who judged a drawing. Only drawings the app graded are scored. */
  graded: 'app' | 'self' | null;
}
export interface Report { id: string; at: number; engine: number; choice: number | null }

/** Fills in fields that did not exist when an answer was saved. Never changes what was recorded. */
export function upgrade(old: Record<string, unknown>): Attempt {
  return {
    first: old.right === true ? 'right' : 'wrong', thinkMs: null, chooseMs: null, retry: null, retryRight: null,
    landing: null, revisit: null, checklist: null, item: null, graded: old.checklist ? 'self' : null, ...old,
  } as unknown as Attempt;
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isPick = (x: unknown) => x === null || (Number.isInteger(x) && (x as number) >= 0 && (x as number) < 10);
const isOne = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const orNull = (x: unknown, ok: (v: unknown) => boolean) => x === null || ok(x);

function isAttempt(a: Attempt): boolean {
  return typeof a.id === 'string' && isNum(a.at) && typeof a.type === 'string' && [1, 2, 3, 4, 5].includes(a.level) &&
    typeof a.format === 'string' && isNum(a.engine) && ['right', 'wrong', 'unsure'].includes(a.first) && isPick(a.choice) &&
    orNull(a.tag, (v) => typeof v === 'string') && isNum(a.ms) && orNull(a.thinkMs, isNum) && orNull(a.chooseMs, isNum) &&
    isPick(a.retry) && orNull(a.retryRight, (v) => typeof v === 'boolean') && orNull(a.landing, (v) => typeof v === 'boolean') &&
    orNull(a.revisit, (v) => typeof v === 'string') && orNull(a.checklist, (c) => isOne(c) && Object.values(c).every((v) => typeof v === 'boolean')) &&
    orNull(a.item, (v) => typeof v === 'string') && [null, 'app', 'self'].includes(a.graded);
}
const isReport = (r: unknown): r is Report => isOne(r) && typeof r.id === 'string' && isNum(r.at) && isNum(r.engine) && isPick(r.choice);

export interface Backup { attempts: Attempt[]; reports: Report[] }
export const toFile = (b: Backup, now: Date) =>
  JSON.stringify({ app: 'spatial-trainer', format: 2, exportedAt: now.toISOString(), ...b });

/** Reads a backup file. Refuses the whole file if any line is damaged, so an import is all or nothing. */
export function fromFile(text: string): Backup {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error('That file isn’t a Spatial Trainer backup.'); }
  if (!isOne(raw) || raw.app !== 'spatial-trainer' || !Array.isArray(raw.attempts) || !Array.isArray(raw.reports))
    throw new Error('That file isn’t a Spatial Trainer backup.');
  if (isNum(raw.format) && raw.format > 2) throw new Error('That backup is from a newer version. Update the app first.');
  const attempts = raw.attempts.map((a) => (isOne(a) ? upgrade(a) : null));
  if (!attempts.every((a) => a && isAttempt(a)) || !raw.reports.every(isReport)) throw new Error('That backup is damaged. Nothing was imported.');
  return { attempts: attempts as Attempt[], reports: raw.reports };
}
/** Answers in the file that this phone doesn't have yet. */
export function missingFrom(have: Attempt[], file: Attempt[]): Attempt[] {
  const key = (a: Attempt) => `${a.id}@${a.at}`;
  const seen = new Set(have.map(key));
  return file.filter((a) => !seen.has(key(a)) && seen.add(key(a)));
}
