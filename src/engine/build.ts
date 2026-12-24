import { makeRng } from './rng';
import type { Level, Question } from './types';
import { typeByKey } from './registry';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function newSeed(random: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < 6; i++) s += ALPHABET[Math.floor(random() * 32)];
  return s;
}

export const questionId = (type: string, level: Level, seed: string) => `${type}-${level}-${seed}`;

export function parseId(text: string): { type: string; level: Level; seed: string } | null {
  const m = /^([A-Z]+)-([1-5])-([0-9A-Z]{6})$/.exec(text.trim().toUpperCase());
  if (!m || !typeByKey(m[1]!)?.levels[Number(m[2]) as Level]) return null;
  return { type: m[1]!, level: Number(m[2]) as Level, seed: m[3]! };
}

/** Rebuilds the exact question for an id. Anything the independent check rejects is never returned. */
export function buildQuestion(id: string): Question {
  const p = parseId(id);
  if (!p) throw new Error(`Not a question seed: ${id}`);
  const type = typeByKey(p.type)!;
  for (let attempt = 0; attempt < 5000; attempt++) {
    const draft = type.generate(p.level, makeRng(`${id}#${attempt}`));
    if (draft && type.verify(draft).ok) return { id, type: p.type, level: p.level, ...draft };
  }
  throw new Error(`No valid question for ${id}`);
}
