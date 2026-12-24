import type { Rng } from './rng';

/** Bump whenever a generator changes what a given seed produces. Stored with every attempt and report. */
export const ENGINE_VERSION = 2;

export type Level = 1 | 2 | 3 | 4 | 5;
export const LEVELS: readonly Level[] = [1, 2, 3, 4, 5];

/** One thing to check when grading your own drawing. */
export interface Check { key: string; label: string; /** Names it when missed. */ fix: string }

/** How a question is answered: tap one option, or draw on paper and grade yourself. */
export type Response =
  | { kind: 'choice'; optionCount: number; answer: number }
  | { kind: 'sketch'; checks: Check[] };

export function choiceOf(q: { response: Response }) {
  if (q.response.kind !== 'choice') throw new Error('Not a multiple-choice question');
  return q.response;
}

/** What every question carries, whatever its type. The body is private to its type and its screens. */
export interface Question<Body = unknown> {
  id: string;
  type: string;
  level: Level;
  item?: string;
  /** Sub-kind of question, used to bring misses back as new variations of the same pattern. */
  format: string;
  prompt: string;
  /** The convention the picture relies on, always shown on screen. */
  convention: string;
  response: Response;
  body: Body;
}

export interface Draft<Body> {
  /** Names the object, when a level has few enough that repeats would be noticed. */
  item?: string;
  format: string;
  prompt: string;
  convention: string;
  response: Response;
  body: Body;
}

/** The engine's account of one wrong choice. */
export interface Mistake {
  tag: string;
  title: string;
  detail: string;
  /** Names the error for a second try. Must never give the answer away. */
  hint: string;
}

export interface Verdict {
  ok: boolean;
  /** Options the independent method accepts. A sound choice question has exactly one, equal to the answer. Empty for drawings. */
  accepted: number[];
  problems: string[];
}

/** To add a question type: implement this, register it, and register a view for it in ui/views.tsx. */
export interface QuestionType<Body = any> {
  key: string;
  name: string;
  /** Only the levels that exist. */
  levels: Partial<Record<Level, { title: string; detail: string }>>;
  /** Returns null when a random draw can't meet the level's rules; the caller draws again. */
  generate(level: Level, rng: Rng): Draft<Body> | null;
  /** Must solve the question by a method that shares no solving code with generate(). */
  verify(draft: Draft<Body>): Verdict;
  explain(draft: Draft<Body>, choice: number): Mistake | null;
  /** Can the answer be pictured before seeing the options? If so they stay hidden until asked for. */
  picturable(draft: Draft<Body>, level: Level): boolean;
}

export const levelsOf = (t: QuestionType): Level[] => LEVELS.filter((l) => t.levels[l]);
