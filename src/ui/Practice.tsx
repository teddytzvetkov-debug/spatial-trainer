import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { buildQuestion, newSeed, questionId } from '../engine/build';
import { typeByKey } from '../engine/registry';
import { ENGINE_VERSION, type Level, type Question } from '../engine/types';
import { saveAttempt, saveReport } from '../store/db';
import { Replay } from './Replay';
import { VIEWS } from './views';

interface Props { type: string; level: Level; only?: string; onClose(): void }
const LETTER = 'ABCD';

export function Practice({ type, level, only, onClose }: Props) {
  const fresh = () => buildQuestion(questionId(type, level, newSeed()));
  const [q, setQ] = useState<Question>(() => (only ? buildQuestion(only) : fresh()));
  const [choice, setChoice] = useState<number | null>(null);
  const [reported, setReported] = useState(false);
  const [tally, setTally] = useState({ right: 0, done: 0 });
  const [saveFailed, setSaveFailed] = useState(false);
  const started = useRef(performance.now());
  const verdict = useRef<HTMLHeadingElement>(null);
  const upNext = useRef<Question | null>(null);
  const view = VIEWS[q.type]!;

  useEffect(() => { started.current = performance.now(); }, [q.id]);
  useEffect(() => { if (choice !== null) verdict.current?.focus({ preventScroll: true }); }, [choice]);

  const mistake = useMemo(() => (choice === null ? null : typeByKey(q.type)!.explain(q, choice)), [q, choice]);
  const scenes = useMemo(() => (choice === null ? [] : view.scenes(q, choice)), [q, choice]);
  const pictures = useMemo(() => view.options(q, choice === q.answer && q.format !== 'notCube' ? null : choice), [q, choice]);

  const answer = (i: number) => {
    if (choice !== null) return;
    const ms = Math.round(performance.now() - started.current);
    const right = i === q.answer;
    setChoice(i);
    if (!only) {
      setTally((s) => ({ right: s.right + (right ? 1 : 0), done: s.done + 1 }));
      saveAttempt({
        id: q.id, at: Date.now(), type: q.type, level: q.level, format: q.format, engine: ENGINE_VERSION,
        choice: i, right, tag: typeByKey(q.type)!.explain(q, i)?.tag ?? null, ms, mode: 'practice',
      }).catch(() => setSaveFailed(true));
      // Build the next one now, so Next is instant.
      setTimeout(() => { upNext.current = fresh(); }, 60);
    }
  };
  const next = () => {
    if (only) return onClose();
    setQ(upNext.current ?? fresh());
    upNext.current = null;
    scrollTo(0, 0);
    setChoice(null);
    setReported(false);
  };
  const report = () => {
    saveReport({ id: q.id, at: Date.now(), engine: ENGINE_VERSION, choice }).then(() => setReported(true), () => setSaveFailed(true));
  };

  const right = choice === q.answer;
  return (
    <main class="practice">
      <header class="bar">
        <button class="icon" onClick={onClose} aria-label="Close practice"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        <span>Level {q.level}</span>
        <span class="tally">{tally.done > 0 && `${tally.right} of ${tally.done} right`}</span>
      </header>

      {choice === null ? (
        <>
          <div class="ask"><h1>{q.prompt}</h1><p>{q.convention}</p></div>
          <div class="stage" key={q.id}><view.Stimulus q={q} /></div>
          <div class={view.row(q) ? 'options row' : 'options'}>
            {pictures.map((p, i) => (
              <button key={`${q.id}${i}`} class="option" onClick={() => answer(i)} aria-label={`Option ${LETTER[i]}`}>
                {q.format !== 'edge' && <b>{LETTER[i]}</b>}{p}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <Replay key={q.id} scenes={scenes} autoplay={!right} />
          <section class="after" aria-live="polite">
            <h1 ref={verdict} tabIndex={-1} class={right ? 'good' : 'bad'}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={right ? 'M5 13l4.5 4.5L19 7' : 'M6 6l12 12M18 6L6 18'} /></svg>
              {right ? 'Right' : mistake!.title}
            </h1>
            <p>{right ? view.praise(q) : mistake!.detail}</p>
            {q.format !== 'edge' && <div class="compare">
              {!right && <figure class="bad"><div>{pictures[choice]}</div><figcaption>You picked {LETTER[choice]}</figcaption></figure>}
              <figure class="good"><div>{pictures[q.answer]}</div><figcaption>Answer: {LETTER[q.answer]}</figcaption></figure>
            </div>}
          </section>
          <button class="primary" onClick={next}>{only ? 'Done' : 'Next question'}</button>
        </>
      )}
      <footer class="seed">
        <span>Seed {q.id}</span>
        <button onClick={report} disabled={reported}>{reported ? 'Reported' : 'Report this question'}</button>
      </footer>
      {saveFailed && <p class="warn" role="alert">This phone isn’t letting the app save. Private browsing can cause that.</p>}
    </main>
  );
}
