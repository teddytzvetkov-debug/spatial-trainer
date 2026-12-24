import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { buildQuestion } from '../engine/build';
import { typeByKey } from '../engine/registry';
import { ENGINE_VERSION, type Level } from '../engine/types';
import { HALFWAY } from '../draw/camera';
import { addAttempt, allAttempts, saveReport, updateAttempt } from '../store/db';
import type { Attempt } from '../store/model';
import { freshQuestion, pickQuestion, type Picked } from '../training/pick';
import { nextLevel, WINDOW } from '../training/progress';
import { Stopwatch } from '../training/stopwatch';
import { Replay } from './Replay';
import { VIEWS } from './views';

interface Props { type: string; level: Level; only?: string; onLevel(l: Level): void; onClose(): void }
const LETTER = 'ABCD';

/**
 * think: options covered. choose: first try, the only one scored. retry: error named, answer not.
 * halfway: replay stopped, player predicts. done: everything shown.
 */
type Step = 'think' | 'choose' | 'retry' | 'halfway' | 'done';

const breathe = () => new Promise<void>((r) => setTimeout(r, 8));

export function Practice({ type, level: startLevel, only, onLevel, onClose }: Props) {
  const [level, setLevel] = useState(startLevel);
  const [picked, setPicked] = useState<Picked>(() => (only ? { q: buildQuestion(only), revisit: null } : freshQuestion(type, startLevel)));
  const q = picked.q;
  const kind = typeByKey(q.type)!;
  const view = VIEWS[q.type]!;
  const covered = kind.picturable(q, q.level);

  const [step, setStep] = useState<Step>(covered ? 'think' : 'choose');
  const [first, setFirst] = useState<{ choice: number | null; right: boolean } | null>(null);
  const [second, setSecond] = useState<number | null>(null);
  const [landed, setLanded] = useState<number | null>(null);
  const [tally, setTally] = useState({ right: 0, done: 0 });
  const [move, setMove] = useState<{ to: Level; right: number } | null>(null);
  const [reported, setReported] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const log = useRef<Attempt[]>([]);
  const row = useRef<{ data: Attempt; key: Promise<IDBValidKey> } | null>(null);
  const upNext = useRef<Picked | null>(null);
  const watch = useRef(new Stopwatch());
  const thought = useRef<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { allAttempts().then((a) => { log.current = [...a, ...log.current]; }, () => setSaveFailed(true)); }, []);
  useEffect(() => {
    // Time with the app in the background doesn't count.
    const seen = () => (document.hidden ? watch.current.pause() : watch.current.start());
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, []);
  useEffect(() => { watch.current.lap(); if (!document.hidden) watch.current.start(); }, [q.id]);
  useEffect(() => { if (step === 'retry' || step === 'halfway' || step === 'done') { scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); } }, [step]);

  /** The wrong option worth talking about: the latest one picked. */
  const wrongPick = second !== null && second !== q.answer ? second : first && !first.right ? first.choice : null;
  const mistake = useMemo(() => (wrongPick === null ? null : kind.explain(q, wrongPick)), [q, wrongPick]);
  const half = useMemo(() => (step === 'halfway' || step === 'done' ? view.halfway(q, wrongPick) : null), [q, step === 'halfway' || step === 'done', wrongPick]);
  const scenes = useMemo(() => (step === 'done' ? view.scenes(q, wrongPick) : []), [q, step, wrongPick]);
  // Faulty faces are only highlighted once the answer is out.
  const pictures = useMemo(() => view.options(q, step === 'done' ? wrongPick ?? (q.format === 'notCube' ? q.answer : null) : null), [q, step === 'done', wrongPick]);

  const amend = (change: Partial<Attempt>) => {
    const r = row.current;
    if (!r) return;
    Object.assign(r.data, change);
    const copy = { ...r.data };
    r.key.then((key) => updateAttempt(key, copy)).catch(() => setSaveFailed(true));
  };
  const show = () => { thought.current = watch.current.lap(); setStep('choose'); };

  const tryFirst = (choice: number | null) => {
    const lap = watch.current.lap();
    const right = choice === q.answer;
    const think = step === 'think' ? lap : thought.current;
    setFirst({ choice, right });
    setStep(right ? 'done' : choice === null ? 'halfway' : 'retry');
    if (only) return;
    setTally((s) => ({ right: s.right + (right ? 1 : 0), done: s.done + 1 }));
    const data: Attempt = {
      id: q.id, at: Date.now(), type: q.type, level: q.level, format: q.format, engine: ENGINE_VERSION, mode: 'practice',
      first: right ? 'right' : choice === null ? 'unsure' : 'wrong', choice,
      tag: choice === null ? null : kind.explain(q, choice)?.tag ?? null,
      ms: (step === 'think' ? 0 : thought.current ?? 0) + lap,
      thinkMs: covered ? think : null, chooseMs: covered && step !== 'think' ? lap : null,
      retry: null, retryRight: null, landing: null, revisit: picked.revisit, checklist: null,
    };
    const key = addAttempt({ ...data });
    key.catch(() => setSaveFailed(true));
    row.current = { data, key };
    log.current.push(data);
    const to = nextLevel(log.current, type, level);
    if (to !== level) setMove({ to, right: log.current.filter((a) => a.type === type).slice(-WINDOW).filter((a) => a.first === 'right').length });
    // Look for the next question in the background, so Next is instant.
    upNext.current = null;
    const forLevel = to;
    setTimeout(() => pickQuestion(log.current, type, forLevel, Date.now(), Math.random, breathe).then((p) => { upNext.current = p; }), 80);
  };
  const trySecond = (choice: number | null) => {
    setSecond(choice);
    if (choice !== null) amend({ retry: choice, retryRight: choice === q.answer });
    setStep('halfway');
  };
  const land = (i: number | null) => {
    setLanded(i);
    if (i !== null) amend({ landing: i === half!.answer });
    setStep('done');
  };
  const next = () => {
    if (only) return onClose();
    const to = move?.to ?? level;
    if (move) { setLevel(to); onLevel(to); }
    const ready = upNext.current;
    const p = ready && ready.q.level === to && ready.q.id !== q.id ? ready : freshQuestion(type, to);
    upNext.current = null;
    row.current = null;
    thought.current = null;
    setPicked(p);
    setStep(typeByKey(p.q.type)!.picturable(p.q, p.q.level) ? 'think' : 'choose');
    setFirst(null); setSecond(null); setLanded(null); setMove(null); setReported(false);
    scrollTo(0, 0);
  };
  const close = () => { if (move) onLevel(move.to); onClose(); };
  const report = () => {
    saveReport({ id: q.id, at: Date.now(), engine: ENGINE_VERSION, choice: first?.choice ?? null }).then(() => setReported(true), () => setSaveFailed(true));
  };

  const options = (act: (i: number) => void, out: number | null) => (
    <div class={view.row(q) ? 'options row' : 'options'}>
      {pictures.map((p, i) => (
        <button key={`${q.id}${i}`} class={i === out ? 'option out' : 'option'} disabled={i === out} onClick={() => act(i)} aria-label={`Option ${LETTER[i]}${i === out ? ', already tried' : ''}`}>
          {q.format !== 'edge' && <b>{LETTER[i]}</b>}{p}
        </button>
      ))}
    </div>
  );

  let body: ComponentChildren;
  if (step === 'think' || step === 'choose' || step === 'retry') {
    const hint = step === 'retry' ? mistake!.hint : '';
    body = (
      <>
        <div class={step === 'retry' ? 'ask again' : 'ask'} aria-live="polite">
          <h1 ref={heading} tabIndex={-1}>{step === 'retry' ? hint : q.prompt}</h1>
          <p>{step === 'retry' ? 'Try once more. Only your first try counts.' : step === 'think' ? `${FOLD_FIRST} ${q.format === 'edge' ? 'Fold away from you.' : q.convention}` : q.convention}</p>
        </div>
        <div class="stage" key={q.id}><view.Stimulus q={q} hidden={step === 'think'} /></div>
        {step === 'think'
          ? <button class="primary" onClick={show}>I can see it</button>
          : options(step === 'retry' ? trySecond : tryFirst, step === 'retry' ? first!.choice : null)}
        <button class="unsure" onClick={() => (step === 'retry' ? trySecond(null) : tryFirst(null))}>{step === 'retry' ? 'Show me' : 'Not sure'}</button>
      </>
    );
  } else if (step === 'halfway') {
    body = (
      <>
        <div class="ask"><h1 ref={heading} tabIndex={-1}>{half!.ask}</h1><p>{half!.note}</p></div>
        <Replay key={`${q.id}half`} scenes={[half!.scene]} autoplay limit={HALFWAY} />
        <div class="places">{half!.options.map((o, i) => <button key={o} onClick={() => land(i)}>{o}</button>)}</div>
        <button class="unsure" onClick={() => land(null)}>Not sure</button>
      </>
    );
  } else {
    const won = first!.right, late = !won && second === q.answer;
    const title = won ? 'Right' : late ? 'Right on the second try' : mistake ? mistake.title : `The answer is ${LETTER[q.answer]}`;
    const text = won || !mistake ? view.praise(q) : `${late ? `Your first pick, ${LETTER[first!.choice!]}: ` : ''}${mistake.detail}`;
    body = (
      <>
        <Replay key={`${q.id}done`} scenes={scenes} autoplay={!won} resting={!won && scenes[0]!.shape === half!.scene.shape && scenes[0]!.root === half!.scene.root ? HALFWAY : 0} />
        <section class="after" aria-live="polite">
          {landed !== null && <p class="landed">{landed === half!.answer ? `Yes, the orange face lands on the ${half!.options[half!.answer]!.toLowerCase()}.` : `The orange face lands on the ${half!.options[half!.answer]!.toLowerCase()}, not the ${half!.options[landed]!.toLowerCase()}.`}</p>}
          <h1 ref={heading} tabIndex={-1} class={won || late ? 'good' : mistake ? 'bad' : ''}>
            {(won || mistake) && <svg viewBox="0 0 24 24" aria-hidden="true"><path d={won || late ? 'M5 13l4.5 4.5L19 7' : 'M6 6l12 12M18 6L6 18'} /></svg>}
            {title}
          </h1>
          <p>{text}</p>
          {move && <p class="move">{move.right} of your last {WINDOW} right on the first try. {move.to > level ? 'Moving up' : 'Going back'} to level {move.to}.</p>}
          {q.format !== 'edge' && <div class="compare">
            {wrongPick !== null && <figure class="bad"><div>{pictures[wrongPick]}</div><figcaption>You picked {LETTER[wrongPick]}</figcaption></figure>}
            <figure class="good"><div>{pictures[q.answer]}</div><figcaption>Answer: {LETTER[q.answer]}</figcaption></figure>
          </div>}
        </section>
        <button class="primary" onClick={next}>{only ? 'Done' : 'Next question'}</button>
      </>
    );
  }

  return (
    <main class={`practice s-${step}`}>
      <header class="bar">
        <button class="icon" onClick={close} aria-label="Close practice"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        <span>Level {q.level}</span>
        <span class="tally">{tally.done > 0 && `${tally.right} of ${tally.done} first try`}</span>
      </header>
      {body}
      <footer class="seed">
        <span>Seed {q.id}</span>
        <button onClick={report} disabled={reported}>{reported ? 'Reported' : 'Report this question'}</button>
      </footer>
      {saveFailed && <p class="warn" role="alert">This phone isn’t letting the app save. Private browsing can cause that.</p>}
    </main>
  );
}
const FOLD_FIRST = 'Fold it in your head, then look at the options.';
