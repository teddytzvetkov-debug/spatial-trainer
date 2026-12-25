import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { drawBlocks, PICTURE, segmentInks } from '../draw/blocks';
import { boxOf, type Ink } from '../draw/draw';
import type { Question } from '../engine/types';
import { size } from '../geometry/blocks';
import { unitSegments } from '../geometry/edges';
import type { ViewsBody } from '../questions/views';
import { ends, grade, gridSize, shapes, shift, type Drawing, type Grade } from '../questions/views/grade';
import { Frame } from './Frame';
import { Dots, Pad } from './Pad';
import { Picture } from './Picture';
import { Turner } from './Turner';
import { moveText, usePractice, type PracticeProps } from './usePractice';

/** draw: first try, scored. turn: the faults are named, not shown. redraw: from memory. result: everything shown. */
type Step = 'draw' | 'turn' | 'redraw' | 'result' | 'won';
const EMPTY: Drawing = new Map();

/** The correct views where the player put them, with every difference marked. */
function marked(g: Grade, body: ViewsBody, drawing: Drawing, n: number): { inks: Ink[]; missing: number; extra: number } {
  const [, h] = size(body.cells);
  const right = new Map<string, 'visible' | 'hidden'>(), missing = new Set<string>(), extra = new Set(g.stray);
  const front = g.views.find((v) => v.view === 'front' && !v.absent);
  for (const v of g.views) {
    if (v.absent) {
      // Never drawn: show it only where it belongs and fits.
      const [w, , d] = size(body.cells);
      const at = !front ? null : v.view === 'top' ? [front.dx, front.dy + h + 1] : v.view === 'right' ? [front.dx + w + 1, front.dy] : null;
      if (!at || at[0]! + d > n || at[1]! + d > n + 1) continue;
      shift(unitSegments(body.lines[v.view]), at[0]!, at[1]!).forEach((k, s) => { if (ends(s).flat().every((x) => x >= 0 && x <= n)) { right.set(s, k); missing.add(s); } });
      continue;
    }
    const want = shift(unitSegments(body.lines[v.view]), v.dx, v.dy);
    want.forEach((k, s) => right.set(s, k));
    if (v.flaw) {
      want.forEach((k, s) => { if (drawing.get(s) !== k) missing.add(s); });
      continue;
    }
    v.missing.forEach((s) => missing.add(s));
    v.restyle.forEach((s) => missing.add(s));
    v.extra.forEach((s) => extra.add(s));
  }
  const of = (k: 'visible' | 'hidden') => [...right].filter(([, x]) => x === k).map(([s]) => s);
  const crosses: Ink[] = [...extra].flatMap((s) => {
    const [a, b] = ends(s), x = (a[0] + b[0]) / 2, y = n - (a[1] + b[1]) / 2, r = 0.13;
    return [{ polys: [[[x - r, y - r], [x + r, y + r]], [[x - r, y + r], [x + r, y - r]]], cls: 'cross', open: true }];
  });
  return {
    missing: missing.size, extra: extra.size,
    inks: [...segmentInks(missing, n, 'glow'), ...segmentInks(extra, n, 'wrong'), ...segmentInks(of('hidden'), n, 'dash'), ...segmentInks(of('visible'), n, 'solidline'), ...crosses],
  };
}

export function PadPractice(props: PracticeProps) {
  const s = usePractice(props);
  const q = s.q as Question<ViewsBody>;
  const { cells, asked, lines } = q.body;
  const keys = q.response.kind === 'sketch' ? q.response.checks.map((c) => c.key) : [];
  const n = gridSize(asked), many = asked.length > 1;
  const [step, setStep] = useState<Step>('draw');
  const [first, setFirst] = useState<Drawing>(EMPTY);
  const [again, setAgain] = useState<Drawing>(EMPTY);
  const [marks, setMarks] = useState<{ first: Grade | null; again: Grade | null }>({ first: null, again: null });
  // The warning stays up while drawing, because removing it would shift the grid under the pencil.
  const [warned, setWarned] = useState(0);
  const edited = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const object = useMemo(() => { const inks = drawBlocks(cells, PICTURE); return <Picture inks={inks} box={boxOf(inks, 0.3)} label="The object to draw" />; }, [cells]);
  useEffect(() => { if (step !== 'draw') { scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); } }, [step]);
  useEffect(() => {
    // Thinking takes longer than the screen's patience. Older devices ignore this.
    let lock: { release(): Promise<void> } | null = null, over = false;
    const hold = () => { if (!document.hidden) navigator.wakeLock?.request('screen').then((l) => { if (over) l.release().catch(() => {}); else lock = l; }, () => {}); };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => { over = true; document.removeEventListener('visibilitychange', hold); lock?.release().catch(() => {}); };
  }, []);

  const judge = (d: Drawing) => grade(cells, lines, asked, d, keys);
  /** Views that touch or are missing are a layout slip, so ask before marking. */
  const count = (d: Drawing) => shapes(d).length;
  const check = (d: Drawing, then: () => void) => {
    const c = count(d);
    const told = warned === c && !edited.current;
    edited.current = false;
    if (c !== asked.length && !told) return setWarned(c);
    setWarned(0);
    then();
  };
  const checkFirst = () => check(first, () => {
    const g = judge(first);
    s.save({
      first: g.right ? 'right' : 'wrong', choice: null, tag: keys.find((k) => !g.checks[k]) ?? null, ms: s.lap(),
      thinkMs: null, chooseMs: null, checklist: g.checks, graded: 'app',
    });
    setMarks({ first: g, again: null });
    setStep(g.right ? 'won' : 'turn');
  });
  const giveUp = () => {
    s.save({ first: 'unsure', choice: null, tag: null, ms: s.lap(), thinkMs: null, chooseMs: null, graded: 'app' });
    setWarned(0);
    setStep('turn');
  };
  const checkAgain = () => check(again, () => {
    const g = judge(again);
    s.amend({ retryRight: g.right });
    setMarks((m) => ({ ...m, again: g }));
    setStep('result');
  });
  const next = () => { if (s.next()) { setStep('draw'); setFirst(EMPTY); setAgain(EMPTY); setMarks({ first: null, again: null }); setWarned(0); } };

  const pad = (d: Drawing, set: (d: Drawing) => void) => <Pad key={`${q.id}${step}`} n={n} names={many} dashes={keys.includes('hidden')} drawing={d} onChange={(x) => { set(x); edited.current = true; }} />;
  const warning = warned > 0 && <p class="hint" role="status">{warned > asked.length ? `I see ${warned} separate shapes, but there should be ${asked.length}.`
    : `I see ${warned} separate ${warned === 1 ? 'shape' : 'shapes'}, but there should be ${asked.length}. Leave a gap between views.`} Or tap Check again to mark it as it is.</p>;
  const still = (inks: Ink[], label: string) => <div class="fit"><div class="grid still"><Picture box={{ x: -0.5, y: -0.5, w: n + 1, h: n + 1 }} inks={inks} label={label}><Dots n={n} /></Picture></div></div>;
  const plain = (d: Drawing) => [...segmentInks([...d].filter(([, v]) => v === 'hidden').map(([k]) => k), n, 'dash'), ...segmentInks([...d].filter(([, v]) => v === 'visible').map(([k]) => k), n, 'solidline')];
  const names = asked.join(', ').replace(/, (\w+)$/, ' and $1');
  const stuck = marks.first === null;
  const last = marks.again;
  const shown = useMemo(() => (step === 'result' && last ? marked(last, q.body, again, n) : null), [step, last]);

  return (
    <Frame s={s} step={`pad-${step}`} choice={null} wide>
      {step === 'draw' && <>
        <div class="ask"><h1>{q.prompt}</h1>{warning || <p><b>One cube is one grid square.</b> {many ? 'Top above front, right beside it. ' : 'Draw it anywhere on the grid. '}No line between flush cubes. Treat anything out of sight as empty.</p>}</div>
        <div class="work"><div class="look">{object}</div>{pad(first, setFirst)}</div>
        <div class="act"><button class="unsure" onClick={giveUp}>Not sure</button><button class="primary" disabled={!first.size} onClick={checkFirst}>Check</button></div>
      </>}

      {step === 'turn' && <>
        <div class="ask">
          <h1 ref={heading} tabIndex={-1}>{stuck ? 'Turn it and look' : 'Not quite. Turn it until you see why'}</h1>
          {stuck ? <p>Face each view square on and notice where the lines come from. Next you’ll draw from memory.</p>
            : <ul class="found">{marks.first!.findings.map((f) => <li key={f}>{f}</li>)}</ul>}
        </div>
        <div class="work"><Turner key={q.id} cells={cells} buttons={asked} />{!stuck && still(plain(first), 'Your drawing')}</div>
        <button class="primary" onClick={() => setStep('redraw')}>Hide it, I’ll {stuck ? 'draw' : 'redraw'}</button>
      </>}

      {step === 'redraw' && <>
        <div class="ask"><h1 ref={heading} tabIndex={-1}>Now from memory: {names}</h1>{warning || <p>Picture the object first. This one isn’t scored.</p>}</div>
        <div class="work alone">{pad(again, setAgain)}</div>
        <div class="act"><button class="unsure" onClick={() => { setWarned(0); setStep('turn'); }}>Look again</button><button class="primary" disabled={!again.size} onClick={checkAgain}>Check</button></div>
      </>}

      {step === 'result' && last && shown && <>
        <div class="ask">
          <h1 ref={heading} tabIndex={-1} class={last.right ? 'good' : ''}>{last.right ? 'You’ve got it now' : 'Here’s the difference'}</h1>
          {last.right ? <p>Every line is right.</p> : <ul class="found">{last.findings.map((f) => <li key={f}>{f}</li>)}</ul>}
        </div>
        <div class="work"><div class="look">{object}</div>{still(shown.inks, 'The correct views with your mistakes marked')}</div>
        {(shown.missing > 0 || shown.extra > 0) && <p class="key">{shown.missing > 0 && <span class="k-miss">You missed or changed</span>}{shown.extra > 0 && <span class="k-extra">Shouldn’t be there</span>}</p>}
        {s.move && <p class="move">{moveText(s.move)}</p>}
        <button class="primary" onClick={next}>{s.only ? 'Done' : 'Next drawing'}</button>
      </>}

      {step === 'won' && <>
        <div class="ask"><h1 ref={heading} tabIndex={-1} class="good">Every line is right</h1><p>Turn it to compare, or move on.</p></div>
        <div class="work"><Turner key={q.id} cells={cells} buttons={asked} />{still(plain(first), 'Your drawing')}</div>
        {s.move && <p class="move">{moveText(s.move)}</p>}
        <button class="primary" onClick={next}>{s.only ? 'Done' : 'Next drawing'}</button>
      </>}
    </Frame>
  );
}
