import { buildQuestion, newSeed, questionId } from '../engine/build';
import { typeByKey } from '../engine/registry';
import type { Level, Question } from '../engine/types';
import type { Attempt } from '../store/model';
import { due, type Pattern } from './progress';

/** Does this question offer the same kind of mistake again? */
export const features = (q: Question, p: Pattern) =>
  q.format === p.format && (p.tag === 'unsure' ||
    Array.from({ length: q.optionCount }, (_, i) => typeByKey(q.type)!.explain(q, i)?.tag).includes(p.tag));

export interface Picked { q: Question; revisit: string | null }
export const freshQuestion = (type: string, level: Level, random: () => number = Math.random): Picked =>
  ({ q: buildQuestion(questionId(type, level, newSeed(random))), revisit: null });

/**
 * The next question: about one in three brings back an earlier mistake, when one is ready.
 * `breathe` runs between tries, so a long search never freezes the screen.
 */
export async function pickQuestion(log: Attempt[], type: string, level: Level, now = Date.now(), random: () => number = Math.random, breathe: () => Promise<void> = async () => {}): Promise<Picked> {
  const waiting = due(log, type, level, now);
  if (waiting.length && random() < 0.35) {
    const p = waiting[0]!;
    for (let i = 0; i < 300; i++) {
      const q = buildQuestion(questionId(type, level, newSeed(random)));
      if (features(q, p)) return { q, revisit: p.key };
      await breathe();
    }
  }
  return freshQuestion(type, level, random);
}
