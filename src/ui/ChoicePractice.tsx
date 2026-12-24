import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { typeByKey } from '../engine/registry';
import { choiceOf } from '../engine/types';
import { HALFWAY } from '../draw/camera';
import { Frame } from './Frame';
import { Replay } from './Replay';
import { moveText, usePractice, type PracticeProps } from './usePractice';
import { CHOICE_VIEWS } from './views';

const LETTER = 'ABCD';

/**
 * think: options covered. choose: first try, the only one scored. retry: error named, answer not.
 * halfway: replay stopped, player predicts. done: everything shown.
 */
type Step = 'think' | 'choose' | 'retry' | 'halfway' | 'done';

export function ChoicePractice(props: PracticeProps) {
  const s = usePractice(props);
  const q = s.q;
  const { answer: correct } = choiceOf(q);
  const only = s.only;
  const kind = typeByKey(q.type)!;
  const view = CHOICE_VIEWS[q.type]!;
  const covered = kind.picturable(q, q.level);

  const [step, setStep] = useState<Step>(covered ? 'think' : 'choose');
  const [first, setFirst] = useState<{ choice: number | null; right: boolean } | null>(null);
  const [second, setSecond] = useState<number | null>(null);
  const [landed, setLanded] = useState<number | null>(null);
  const thought = useRef<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { if (step === 'retry' || step === 'halfway' || step === 'done') { scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); } }, [step]);

  /** The wrong option worth talking about: the latest one picked. */
  const wrongPick = second !== null && second !== correct ? second : first && !first.right ? first.choice : null;
  const mistake = useMemo(() => (wrongPick === null ? null : kind.explain(q, wrongPick)), [q, wrongPick]);
  const half = useMemo(() => (step === 'halfway' || step === 'done' ? view.halfway(q, wrongPick) : null), [q, step === 'halfway' || step === 'done', wrongPick]);
  const scenes = useMemo(() => (step === 'done' ? view.scenes(q, wrongPick) : []), [q, step, wrongPick]);
  // Faulty faces are only highlighted once the answer is out.
  const pictures = useMemo(() => view.options(q, step === 'done' ? wrongPick ?? (q.format === 'notCube' ? correct : null) : null), [q, step === 'done', wrongPick]);

  const show = () => { thought.current = s.lap(); setStep('choose'); };

  const tryFirst = (choice: number | null) => {
    const lap = s.lap();
    const right = choice === correct;
    const think = step === 'think' ? lap : thought.current;
    setFirst({ choice, right });
    setStep(right ? 'done' : choice === null ? 'halfway' : 'retry');
    s.save({
      first: right ? 'right' : choice === null ? 'unsure' : 'wrong', choice,
      tag: choice === null ? null : kind.explain(q, choice)?.tag ?? null,
      ms: (step === 'think' ? 0 : thought.current ?? 0) + lap,
      thinkMs: covered ? think : null, chooseMs: covered && step !== 'think' ? lap : null,
    });
  };
  const trySecond = (choice: number | null) => {
    setSecond(choice);
    if (choice !== null) s.amend({ retry: choice, retryRight: choice === correct });
    setStep('halfway');
  };
  const land = (i: number | null) => {
    setLanded(i);
    if (i !== null) s.amend({ landing: i === half!.answer });
    setStep('done');
  };
  const next = () => {
    const p = s.next();
    if (!p) return;
    thought.current = null;
    setStep(typeByKey(p.q.type)!.picturable(p.q, p.q.level) ? 'think' : 'choose');
    setFirst(null); setSecond(null); setLanded(null);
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
    const won = first!.right, late = !won && second === correct;
    const title = won ? 'Right' : late ? 'Right on the second try' : mistake ? mistake.title : `The answer is ${LETTER[correct]}`;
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
          {s.move && <p class="move">{moveText(s.move)}</p>}
          {q.format !== 'edge' && <div class="compare">
            {wrongPick !== null && <figure class="bad"><div>{pictures[wrongPick]}</div><figcaption>You picked {LETTER[wrongPick]}</figcaption></figure>}
            <figure class="good"><div>{pictures[correct]}</div><figcaption>Answer: {LETTER[correct]}</figcaption></figure>
          </div>}
        </section>
        <button class="primary" onClick={next}>{only ? 'Done' : 'Next question'}</button>
      </>
    );
  }

  return <Frame s={s} step={step} choice={first?.choice ?? null}>{body}</Frame>;
}
const FOLD_FIRST = 'Fold it in your head, then look at the options.';
