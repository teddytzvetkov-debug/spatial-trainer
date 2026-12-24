import type { Rng } from './rng';

/** Bump whenever a generator changes what a given seed produces. Stored with every attempt and report. */
export const ENGINE_VERSION = 2;

export type Level = 1 | 2 | 3 | 4 | 5;
export const LEVELS: readonly Level[] = [1, 2, 3, 4, 5];

/** What every question carries, whatever its type. The body is private to its type and its screens. */
export interface Question<Body = unknown> {
  id: string;
  type: string;
  level: Level;
  /** Sub-kind of question, used to bring misses back as new variations of the same pattern. */
  format: string;
  prompt: string;
  /** The convention the picture relies on, always shown on screen. */
  convention: string;
  optionCount: number;
  answer: number;
  body: Body;
}

export interface Draft<Body> {
  format: string;
  prompt: string;
  convention: string;
  optionCount: number;
  answer: number;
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
  /** Options the independent method accepts. A sound question has exactly one, equal to the answer. */
  accepted: number[];
  problems: string[];
}

/** To add a question type: implement this, register it, and register a view for it in ui/views.tsx. */
export interface QuestionType<Body = any> {
  key: string;
  name: string;
  levels: Record<Level, { title: string; detail: string }>;
  /** Returns null when a random draw can't meet the level's rules; the caller draws again. */
  generate(level: Level, rng: Rng): Draft<Body> | null;
  /** Must solve the question by a method that shares no solving code with generate(). */
  verify(draft: Draft<Body>): Verdict;
  explain(draft: Draft<Body>, choice: number): Mistake | null;
  /** Can the answer be pictured before seeing the options? If so they stay hidden until asked for. */
  picturable(draft: Draft<Body>, level: Level): boolean;
}
