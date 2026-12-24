import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { drawBlocks, drawSheet, PICTURE } from '../draw/blocks';
import { boxOf } from '../draw/draw';
import type { Question } from '../engine/types';
import type { ViewsBody } from '../questions/views';
import { Frame } from './Frame';
import { Picture } from './Picture';
import { Turner } from './Turner';
import { moveText, usePractice, type PracticeProps } from './usePractice';

/** draw on paper, grade yourself, and after a miss: turn the object, redraw it from memory, compare. */
type Step = 'draw' | 'grade' | 'won' | 'turn' | 'redraw' | 'compare';

export function SketchPractice(props: PracticeProps) {
  const s = usePractice(props);
  const q = s.q as Question<ViewsBody>;
  const { cells, asked, lines } = q.body;
  const checks = q.response.kind === 'sketch' ? q.response.checks : [];
  const [step, setStep] = useState<Step>('draw');
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [stuck, setStuck] = useState(false);
  const spent = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);

  const object = useMemo(() => { const inks = drawBlocks(cells, PICTURE); return <Picture inks={inks} box={boxOf(inks, 0.35)} label="The object to draw" />; }, [cells]);
  const sheet = useMemo(() => { const d = drawSheet(cells, lines, asked); return <Picture inks={d.inks} box={d.box} label="The correct views" />; }, [cells, lines, asked]);
  const missed = checks.filter((c) => !ticks[c.key]);
  const views = asked.length === 1 ? 'view' : 'views';

  useEffect(() => { if (step !== 'draw') { scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); } }, [step]);
  useEffect(() => {
    // Keep the screen on while the pencil is moving. Older iPhones ignore this.
    if (step !== 'draw' && step !== 'redraw') return;
    let lock: { release(): Promise<void> } | null = null, over = false;
    const hold = () => {
      if (document.hidden) return;
      navigator.wakeLock?.request('screen').then((l) => { if (over) l.release().catch(() => {}); else lock = l; }, () => {});
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => { over = true; document.removeEventListener('visibilitychange', hold); lock?.release().catch(() => {}); };
  }, [step, q.id]);

  const reveal = () => { spent.current = s.lap(); setStep('grade'); };
  const giveUp = () => {
    s.save({ first: 'unsure', choice: null, tag: null, ms: s.lap(), thinkMs: null, chooseMs: null });
    setStuck(true);
    setStep('turn');
  };
  const grade = () => {
    s.save({
      first: missed.length ? 'wrong' : 'right', choice: null, tag: missed[0]?.key ?? null, ms: spent.current, thinkMs: null, chooseMs: null,
      checklist: Object.fromEntries(checks.map((c) => [c.key, !!ticks[c.key]])),
    });
    setStep(missed.length ? 'turn' : 'won');
  };
  const next = () => { if (s.next()) { setStep('draw'); setTicks({}); setStuck(false); } };
  const compared = (ok: boolean) => { s.amend({ retryRight: ok }); next(); };
  const nextLabel = s.only ? 'Done' : 'Next drawing';

  return (
    <Frame s={s} step={step} choice={null}>
      {step === 'draw' && <>
        <div class="ask"><h1>{q.prompt}</h1><p>Use paper and pencil. {q.convention}</p></div>
        <div class="stage">{object}</div>
        <button class="primary" onClick={reveal}>I’ve drawn it</button>
        <button class="unsure" onClick={giveUp}>Not sure</button>
      </>}

      {step === 'grade' && <>
        <div class="ask"><h1 ref={heading} tabIndex={-1}>Check your drawing</h1><p id="checks">Tap each one you got right.</p></div>
        <div class={asked.length === 1 ? 'stage reveal one' : 'stage reveal'}><div>{sheet}</div><div>{object}</div></div>
        <div class="checks" role="group" aria-labelledby="checks">
          {checks.map((c) => (
            <label key={c.key}>
              <input type="checkbox" checked={!!ticks[c.key]} onChange={(e) => { const on = e.currentTarget.checked; setTicks((t) => ({ ...t, [c.key]: on })); }} />
              <i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 13l4.5 4.5L19 7" /></svg></i>
              {c.label}
            </label>
          ))}
        </div>
        <button class="primary" onClick={grade}>{missed.length ? `Save ${checks.length - missed.length} of ${checks.length}` : 'Save, all correct'}</button>
      </>}

      {step === 'won' && <>
        <div class="ask"><h1 ref={heading} tabIndex={-1} class="good">All correct</h1><p>Turn it to check your {views}, or move on.</p></div>
        <Turner key={q.id} cells={cells} buttons={asked} />
        {s.move && <p class="move">{moveText(s.move)}</p>}
        <button class="primary" onClick={next}>{nextLabel}</button>
      </>}

      {step === 'turn' && <>
        <div class="ask">
          <h1 ref={heading} tabIndex={-1}>Turn it until you see why</h1>
          <p>{stuck ? `Face each view square on and notice where the lines come from. Next you’ll draw the ${views} from memory.`
            : `To fix: ${missed.map((c) => c.fix).join(', ')}. Next you’ll redraw from memory.`}</p>
        </div>
        <Turner key={q.id} cells={cells} buttons={asked} />
        <button class="primary" onClick={() => setStep('redraw')}>Hide it, I’ll {stuck ? 'draw' : 'redraw'}</button>
      </>}

      {step === 'redraw' && <>
        <div class="ask"><h1 ref={heading} tabIndex={-1}>{stuck ? 'Draw' : 'Redraw'} the {asked.join(', ').replace(/, (\w+)$/, ' and $1')} {views} from memory</h1><p>Start on a clean patch of paper. Picture the object first.</p></div>
        <div class="stage blank" />
        <button class="primary" onClick={() => setStep('compare')}>Compare</button>
        <button class="unsure" onClick={() => setStep('turn')}>Look again</button>
      </>}

      {step === 'compare' && <>
        <div class="ask"><h1 ref={heading} tabIndex={-1}>Does it match now?</h1><p>This doesn’t change your score.</p></div>
        <div class={asked.length === 1 ? 'stage reveal one' : 'stage reveal'}><div>{sheet}</div><div>{object}</div></div>
        {s.move && <p class="move">{moveText(s.move)}</p>}
        <button class="primary" onClick={() => compared(true)}>Yes, it matches</button>
        <button class="unsure" onClick={() => compared(false)}>Not yet, {s.only ? 'close' : 'move on'}</button>
      </>}
    </Frame>
  );
}
