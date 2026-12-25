import { useEffect, useRef, useState } from 'preact/hooks';
import { buildQuestion } from '../engine/build';
import { typeByKey } from '../engine/registry';
import { ENGINE_VERSION, levelsOf, type Level } from '../engine/types';
import { addAttempt, allAttempts, saveReport, updateAttempt } from '../store/db';
import type { Attempt } from '../store/model';
import { freshQuestion, pickQuestion, type Picked } from '../training/pick';
import { nextLevel, WINDOW } from '../training/progress';
import { Stopwatch } from '../training/stopwatch';

export interface PracticeProps { type: string; level: Level; only?: string; onLevel(l: Level): void; onClose(): void }
export interface Move { to: Level; from: Level; right: number }
type Result = Pick<Attempt, 'first' | 'choice' | 'tag' | 'ms' | 'thinkMs' | 'chooseMs'> & Partial<Attempt>;

const breathe = () => new Promise<void>((r) => setTimeout(r, 8));

/** Everything the two kinds of practice share: the question, the clock, saving, levels and reports. */
export function usePractice({ type, level: startLevel, only, onLevel, onClose }: PracticeProps) {
  const [level, setLevel] = useState(startLevel);
  const [picked, setPicked] = useState<Picked>(() => (only ? { q: buildQuestion(only), revisit: null } : freshQuestion(type, startLevel)));
  const [tally, setTally] = useState({ right: 0, done: 0 });
  const [move, setMove] = useState<Move | null>(null);
  const [reported, setReported] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const log = useRef<Attempt[]>([]);
  const row = useRef<{ data: Attempt; key: Promise<IDBValidKey> } | null>(null);
  const upNext = useRef<Picked | null>(null);
  const watch = useRef(new Stopwatch());
  const q = picked.q;

  useEffect(() => { allAttempts().then((a) => { log.current = [...a, ...log.current]; }, () => setSaveFailed(true)); }, []);
  useEffect(() => {
    // Time with the app in the background doesn't count.
    const seen = () => (document.hidden ? watch.current.pause() : watch.current.start());
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, []);
  useEffect(() => { watch.current.lap(); if (!document.hidden) watch.current.start(); }, [q.id]);

  /** Saves the first try, works out any level move, and starts finding the next question. */
  const save = (r: Result) => {
    if (only) return;
    const right = r.first === 'right';
    setTally((s) => ({ right: s.right + (right ? 1 : 0), done: s.done + 1 }));
    const data: Attempt = {
      id: q.id, at: Date.now(), type: q.type, level: q.level, format: q.format, engine: ENGINE_VERSION, mode: 'practice',
      retry: null, retryRight: null, landing: null, revisit: picked.revisit, checklist: null, item: q.item ?? null, graded: null, ...r,
    };
    const key = addAttempt({ ...data });
    key.catch(() => setSaveFailed(true));
    row.current = { data, key };
    log.current.push(data);
    const to = nextLevel(log.current, type, level, levelsOf(typeByKey(type)!).at(-1));
    setMove(to === level ? null : { to, from: level, right: log.current.filter((a) => a.type === type).slice(-WINDOW).filter((a) => a.first === 'right').length });
    upNext.current = null;
    setTimeout(() => pickQuestion(log.current, type, to, Date.now(), Math.random, breathe).then((p) => { upNext.current = p; }), 80);
  };
  /** Adds what happened after the first try to the line already saved. */
  const amend = (change: Partial<Attempt>) => {
    const r = row.current;
    if (!r) return;
    Object.assign(r.data, change);
    const copy = { ...r.data };
    r.key.then((key) => updateAttempt(key, copy)).catch(() => setSaveFailed(true));
  };
  /** Moves on and returns the new question, or null when practice is over. */
  const next = (): Picked | null => {
    if (only) { onClose(); return null; }
    const to = move?.to ?? level;
    if (move) { setLevel(to); onLevel(to); }
    const ready = upNext.current;
    const p = ready && ready.q.level === to && ready.q.id !== q.id ? ready : freshQuestion(type, to);
    upNext.current = null;
    row.current = null;
    setPicked(p);
    setMove(null);
    setReported(false);
    scrollTo(0, 0);
    return p;
  };
  const close = () => { if (move) onLevel(move.to); onClose(); };
  const report = (choice: number | null) => {
    saveReport({ id: q.id, at: Date.now(), engine: ENGINE_VERSION, choice }).then(() => setReported(true), () => setSaveFailed(true));
  };
  return { q, lap: () => watch.current.lap(), save, amend, next, close, report, tally, move, reported, saveFailed, only: !!only };
}
export type Session = ReturnType<typeof usePractice>;

export const moveText = (m: Move) => `${m.right} of your last ${WINDOW} right on the first try. ${m.to > m.from ? 'Moving up' : 'Going back'} to level ${m.to}.`;
