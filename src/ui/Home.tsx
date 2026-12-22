import { useEffect, useMemo, useState } from 'preact/hooks';
import { buildQuestion, newSeed, parseId, questionId } from '../engine/build';
import { TYPES } from '../engine/registry';
import { ENGINE_VERSION, LEVELS, type Level } from '../engine/types';
import { scenesFor } from '../draw/replay';
import type { NetBody } from '../questions/nets/model';
import { allAttempts, allReports, type Report } from '../store/db';
import { Replay } from './Replay';

interface Props { level: Level; setLevel(l: Level): void; onStart(): void; onOpen(id: string): void }

const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const onIphone = () => /iPhone|iPad/.test(navigator.userAgent);

export function Home({ level, setLevel, onStart, onOpen }: Props) {
  const type = TYPES[0]!;
  const [record, setRecord] = useState<Partial<Record<Level, [number, number]>>>({});
  const [reports, setReports] = useState<Report[]>([]);
  const [seed, setSeed] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    allAttempts().then((all) => {
      const r: Partial<Record<Level, [number, number]>> = {};
      for (const a of all) if (a.type === type.key) { const c = (r[a.level] ??= [0, 0]); c[1]++; if (a.right) c[0]++; }
      setRecord(r);
    }, () => {});
    allReports().then(setReports, () => {});
  }, []);

  // A fresh net to play with each visit.
  const toy = useMemo(() => {
    for (;;) {
      const q = buildQuestion(questionId('NET', 3, newSeed()));
      if (q.format === 'whichCube') return scenesFor(q.body as NetBody, q.answer, null);
    }
  }, []);

  const openSeed = (e: Event) => {
    e.preventDefault();
    const p = parseId(seed);
    if (p) onOpen(questionId(p.type, p.level, p.seed)); else setNote('A seed looks like NET-3-7F2K9Q.');
  };
  const share = async () => {
    const text = reports.map((r) => `${r.id} engine ${r.engine} picked ${r.choice === null ? 'nothing' : 'ABCD'[r.choice]} ${new Date(r.at).toISOString()}`).join('\n');
    try {
      if (navigator.share) await navigator.share({ title: 'Spatial Trainer reports', text });
      else { await navigator.clipboard.writeText(text); setNote('Copied.'); }
    } catch (e) { if ((e as Error).name !== 'AbortError') setNote('Sharing didn’t work. The seeds are listed above.'); }
  };

  return (
    <main class="home">
      <header><h1>{type.name}</h1><p>Drag the slider to fold this one.</p></header>
      <Replay scenes={toy} autoplay={false} resting={0.36} />
      {onIphone() && !standalone() && (
        <p class="install"><b>Install it first.</b> Tap Share, then Add to Home Screen. The installed app keeps its own history, so practice there from the start.</p>
      )}
      <fieldset class="levels">
        <legend>Level</legend>
        {LEVELS.map((l) => (
          <label key={l} class={l === level ? 'on' : ''}>
            <input type="radio" name="level" checked={l === level} onChange={() => setLevel(l)} />
            <b>{l}</b>
            <span><strong>{type.levels[l].title}</strong><small>{type.levels[l].detail}</small></span>
            {record[l] && <em>{record[l]![0]}/{record[l]![1]}</em>}
          </label>
        ))}
      </fieldset>
      <details>
        <summary>Seeds and reports</summary>
        <form onSubmit={openSeed}>
          <label for="seed">Open a question by its seed</label>
          <div class="row">
            <input id="seed" value={seed} onInput={(e) => { setSeed(e.currentTarget.value); setNote(''); }} placeholder="NET-3-7F2K9Q" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck={false} />
            <button>Open</button>
          </div>
        </form>
        {reports.length > 0 ? (
          <>
            <p>Reported questions</p>
            <ul>{reports.map((r) => <li key={r.id}><button onClick={() => onOpen(r.id)}>{r.id}</button></li>)}</ul>
            <button class="plain" onClick={share}>Share reports</button>
          </>
        ) : <p>No reported questions.</p>}
        <p role="status">{note}</p>
        <p>Engine version {ENGINE_VERSION}</p>
      </details>
      <div class="dock"><button class="primary" onClick={onStart}>Practice level {level}</button></div>
    </main>
  );
}
