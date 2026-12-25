import { useEffect, useRef, useState } from 'preact/hooks';
import { parseId, questionId } from '../engine/build';
import { TYPES, typeByKey } from '../engine/registry';
import { ENGINE_VERSION, levelsOf, type Level } from '../engine/types';
import { allAttempts, allReports, importBackup } from '../store/db';
import { fromFile, toFile, type Attempt, type Report } from '../store/model';
import { commonMistake, drawTime, MOVE_DOWN, MOVE_UP, pace, recent, WINDOW } from '../training/progress';
import { TOYS } from './views';

interface Props {
  type: string; setType(t: string): void;
  level: Level; setLevel(l: Level): void;
  paper: boolean; setPaper(on: boolean): void;
  onStart(): void; onOpen(id: string): void;
}
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
// An iPad calls itself a Mac. Macs have no touch screen, so touch gives it away.
const onApple = () => /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const secs = (x: number) => (x < 10 ? x.toFixed(1) : String(Math.round(x)));

export function Home({ type: key, setType, level, setLevel, paper, setPaper, onStart, onOpen }: Props) {
  const type = typeByKey(key)!;
  const [log, setLog] = useState<Attempt[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [seed, setSeed] = useState('');
  const [note, setNote] = useState('');
  const [backupNote, setBackupNote] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const load = () => Promise.all([allAttempts(), allReports()]).then(([a, r]) => { setLog(a); setReports(r); setLoaded(true); }, () => setBackupNote('This device isn’t letting the app read its saved answers.'));
  useEffect(() => { load(); }, []);

  const { hint, Toy } = TOYS[key]!;
  const sketch = drawTime(log, key, level);
  const slip = commonMistake(log, key);
  const speed = pace(log, key, level);

  const openSeed = (e: Event) => {
    e.preventDefault();
    const p = parseId(seed);
    if (p) onOpen(questionId(p.type, p.level, p.seed)); else setNote('A seed looks like NET-3-7F2K9Q.');
  };
  const send = async (title: string, text: string) => {
    try {
      if (navigator.share) await navigator.share({ title, text });
      else { await navigator.clipboard.writeText(text); setNote('Copied.'); }
    } catch (e) { if ((e as Error).name !== 'AbortError') setNote('Sharing didn’t work. The seeds are listed above.'); }
  };
  const shareReports = () => send('Spatial Trainer reports',
    reports.map((r) => `${r.id} engine ${r.engine} picked ${r.choice === null ? 'nothing' : 'ABCD'[r.choice]} ${new Date(r.at).toISOString()}`).join('\n'));

  const exportAll = async () => {
    const now = new Date();
    const name = `spatial-trainer-${now.toISOString().slice(0, 10)}.json`;
    const f = new File([toFile({ attempts: log, reports }, now)], name, { type: 'application/json' });
    // Installed iPhone apps can't download a file, so they save through the share sheet.
    if (onApple() && navigator.canShare?.({ files: [f] })) {
      try { await navigator.share({ files: [f] }); setBackupNote('Shared. Choose Save to Files to keep a copy.'); }
      catch (e) { setBackupNote((e as Error).name === 'AbortError' ? 'Export cancelled. Nothing was saved.' : 'Export didn’t work. Your answers are still on this device.'); }
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    setBackupNote(`Exported ${name}.`);
  };
  const importAll = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    try {
      const n = await importBackup(fromFile(await f.text()));
      await load();
      setBackupNote(n ? `Added ${n} answer${n === 1 ? '' : 's'}. Nothing already here was replaced.` : 'Everything in that file was already here.');
    } catch (err) { setBackupNote(err instanceof Error ? err.message : 'That file couldn’t be read.'); }
  };

  return (
    <main class="home">
      <header><h1>{type.name}</h1><p>{hint}</p></header>
      {TYPES.length > 1 && (
        <div class="tabs" role="group" aria-label="Question type">
          {TYPES.map((t) => <button key={t.key} aria-pressed={t.key === key} onClick={() => setType(t.key)}>{t.name}</button>)}
        </div>
      )}
      <Toy key={key} />
      {onApple() && !standalone() && (
        <p class="install"><b>Install it first.</b> Tap Share, then Add to Home Screen. The installed app keeps its own history, so practice there from the start.</p>
      )}
      <fieldset class="levels">
        <legend>Level</legend>
        {levelsOf(type).map((l) => {
          const r = recent(log, key, l);
          return (
            <label key={l} class={l === level ? 'on' : ''}>
              <input type="radio" name="level" checked={l === level} onChange={() => setLevel(l)} />
              <b>{l}</b>
              <span><strong>{type.levels[l]!.title}</strong><small>{type.levels[l]!.detail}</small></span>
              {r.total > 0 && <em><i>{r.right}/{r.total}</i>{r.unsure > 0 && <small>{r.unsure} not sure</small>}</em>}
            </label>
          );
        })}
      </fieldset>
      {key === 'VIEW' && (
        <div class="where">
          <div class="tabs" role="group" aria-label="Where to draw">
            <button aria-pressed={!paper} onClick={() => setPaper(false)}>Draw on screen</button>
            <button aria-pressed={paper} onClick={() => setPaper(true)}>Draw on paper</button>
          </div>
          <p>{paper ? 'You check your own drawing. It’s saved, but it doesn’t count toward your score or level.' : 'The app checks every line.'}</p>
        </div>
      )}
      <section class="facts">
        <p>Scores are first tries from your last {WINDOW} at each level. {pct(MOVE_UP)} or better moves you up, below {pct(MOVE_DOWN)} moves you back.</p>
        {slip && <p><b>{slip.name}:</b> {slip.count} of your last {slip.of} misses.</p>}
        {sketch && <p><b>Level {level} drawings:</b> about {sketch < 90 ? `${Math.round(sketch)} s` : `${(sketch / 60).toFixed(1)} min`} each.</p>}
        {speed && <p><b>Level {level} pace:</b> {secs(speed.think)} s picturing, {secs(speed.choose)} s choosing.{speed.choose > speed.think ? ' Choosing takes longer, so you may be eliminating options instead of picturing the cube.' : ''}</p>}
      </section>
      <details>
        <summary>Backup</summary>
        <p>Your answers exist only on this device. Export a copy now and then, and before deleting the app. To combine an iPhone and an iPad, export from one and import on the other.</p>
        <div class="row">
          <button class="plain" onClick={exportAll} disabled={!loaded || (!log.length && !reports.length)}>Export {log.length} answer{log.length === 1 ? '' : 's'}</button>
          <button class="plain" onClick={() => file.current!.click()}>Import</button>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={importAll} aria-label="Backup file" />
        </div>
        <p role="status">{backupNote}</p>
      </details>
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
            <ul>{reports.map((r) => <li key={r.id}>{r.engine === ENGINE_VERSION
              ? <button onClick={() => onOpen(r.id)}>{r.id}</button>
              : <span>{r.id} (engine {r.engine}, can’t be reopened here)</span>}</li>)}</ul>
            <button class="plain" onClick={shareReports}>Share reports</button>
          </>
        ) : <p>No reported questions.</p>}
        <p role="status">{note}</p>
        <p>Engine version {ENGINE_VERSION}</p>
      </details>
      <div class="dock"><button class="primary" onClick={onStart}>Practice level {level}</button></div>
    </main>
  );
}
