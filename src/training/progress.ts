import { ENGINE_VERSION, type Level } from '../engine/types';
import type { Attempt } from '../store/model';

/** Everything here is worked out from the answer log, oldest first. Nothing is stored twice. */
export const WINDOW = 20;
export const MOVE_UP = 0.85; // at or above
export const MOVE_DOWN = 0.65; // below

/** Older engines had a shortcut that inflated Levels 1 and 2, so their answers are kept but not scored. */
/** Before this moment the app marked drawings on scale without ever stating it, so they aren't scored. */
const SCALE_STATED = 1798157440000;
const scored = (log: Attempt[], type: string) =>
  // Paper drawings are graded by the person who drew them, so they can't be compared with the app's grading.
  log.filter((a) => a.type === type && a.engine >= ENGINE_VERSION && a.graded !== 'self' && !(a.graded === 'app' && a.at < SCALE_STATED));

export interface Recent { right: number; wrong: number; unsure: number; total: number }
export function recent(log: Attempt[], type: string, level: Level): Recent {
  const last = scored(log, type).filter((a) => a.level === level).slice(-WINDOW);
  const n = (f: Attempt['first']) => last.filter((a) => a.first === f).length;
  return { right: n('right'), wrong: n('wrong'), unsure: n('unsure'), total: last.length };
}

/** Level to move to, once there are 20 first tries in a row at this level. "Not sure" counts as not right. */
export function nextLevel(log: Attempt[], type: string, level: Level, top: Level = 5): Level {
  const mine = scored(log, type);
  let run = 0;
  while (run < mine.length && mine[mine.length - 1 - run]!.level === level) run++;
  if (run < WINDOW) return level;
  const share = mine.slice(-WINDOW).filter((a) => a.first === 'right').length / WINDOW;
  if (share >= MOVE_UP && level < top) return (level + 1) as Level;
  if (share < MOVE_DOWN && level > 1) return (level - 1) as Level;
  return level;
}

const FAMILY: Record<string, string> = {
  outline: 'Outline', visible: 'Visible edges', hidden: 'Hidden edges', aligned: 'Views not lined up', mirrored: 'Mirrored views',
  mirror: 'Mirror images', reversed: 'Mirror images', opposite: 'Opposite faces', adjacent: 'Opposite faces',
  'quarter-turn': 'Faces turned the wrong way', 'half-turn': 'Faces turned the wrong way', turned: 'Faces turned the wrong way',
  edge: 'Matching edges', swapped: 'Faces in the wrong place', corner: 'Faces in the wrong place', different: 'Faces in the wrong place',
};
/** "possible-mirror" means a real cube was picked while a mirror image was the impossible one. Same confusion. */
export const family = (tag: string) => FAMILY[tag.replace(/^possible-/, '')] ?? tag;

export function commonMistake(log: Attempt[], type: string): { name: string; count: number; of: number } | null {
  const last = log.filter((a) => a.type === type && a.first === 'wrong' && a.tag).slice(-10);
  if (last.length < 3) return null;
  const tally = new Map<string, number>();
  for (const a of last) {
    // A drawing can miss several checks at once. Count each.
    const tags = a.checklist ? Object.keys(a.checklist).filter((k) => !a.checklist![k]) : [a.tag!];
    for (const name of new Set(tags.map(family))) tally.set(name, (tally.get(name) ?? 0) + 1);
  }
  const [name, count] = [...tally].sort((a, b) => b[1] - a[1])[0]!;
  return count > 1 ? { name, count, of: last.length } : null;
}

const median = (xs: number[]) => { const s = xs.slice().sort((a, b) => a - b); return s.length ? s[s.length >> 1]! : null; };
/** Typical seconds spent picturing, and then choosing, over the last 20 questions that hid their options. */
export function pace(log: Attempt[], type: string, level: Level): { think: number; choose: number } | null {
  const last = scored(log, type).filter((a) => a.level === level && a.thinkMs !== null && a.chooseMs !== null).slice(-WINDOW);
  if (last.length < 5) return null;
  return { think: median(last.map((a) => a.thinkMs!))! / 1000, choose: median(last.map((a) => a.chooseMs!))! / 1000 };
}

/** Typical seconds spent on a drawing at this level. */
export function drawTime(log: Attempt[], type: string, level: Level): number | null {
  const last = scored(log, type).filter((a) => a.level === level && a.checklist).slice(-WINDOW);
  return last.length < 3 ? null : median(last.map((a) => a.ms))! / 1000;
}

const DAY = 86400000;
/** After the first return, wait this many days before each further one. Then the mistake is retired. */
const WAITS = [1, 3, 7];
const GAP = 4;

export interface Pattern { key: string; format: string; tag: string }
export const patternKey = (format: string, tag: string) => `${format}:${tag}`;

/** Mistakes at this level that are ready to come back as a new question, longest-waiting first. */
export function due(log: Attempt[], type: string, level: Level, now: number): Pattern[] {
  const mine = scored(log, type).filter((a) => a.level === level);
  const open = new Map<string, Pattern & { stage: number; at: number; index: number }>();
  mine.forEach((a, index) => {
    if (a.revisit && a.first === 'right') {
      const p = open.get(a.revisit);
      if (p) {
        p.stage++; p.at = a.at; p.index = index;
        if (p.stage > WAITS.length) open.delete(a.revisit);
      }
    }
    if (a.first !== 'right') {
      // "Not sure" has no named mistake, so it returns as the same kind of question.
      const tag = a.tag ?? 'unsure';
      const key = a.first === 'unsure' && a.revisit ? a.revisit : patternKey(a.format, tag);
      const [format, t] = key.split(':') as [string, string];
      open.set(key, { key, format, tag: t, stage: 0, at: a.at, index });
    }
  });
  return [...open.values()]
    .filter((p) => (p.stage === 0 ? mine.length - 1 - p.index >= GAP : now - p.at >= WAITS[p.stage - 1]! * DAY))
    .sort((a, b) => a.at - b.at)
    .map(({ key, format, tag }) => ({ key, format, tag }));
}
