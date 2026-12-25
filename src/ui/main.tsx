import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Level } from '../engine/types';
import { parseId } from '../engine/build';
import { TYPES, typeByKey } from '../engine/registry';
import { Home } from './Home';
import { ChoicePractice } from './ChoicePractice';
import { PadPractice } from './PadPractice';
import { PaperPractice } from './PaperPractice';
import { CHOICE_VIEWS } from './views';
import './style.css';

const recall = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const remember = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* not essential */ } };
const savedType = () => { const t = recall('type'); return t && typeByKey(t) ? t : TYPES[0]!.key; };
/** Each type keeps its own level. 'level' is where the first release stored it. */
const savedLevel = (type: string) => {
  const n = Number(recall(`level-${type}`) ?? (type === TYPES[0]!.key ? recall('level') : null));
  return (typeByKey(type)?.levels[n as Level] ? n : 1) as Level;
};

function App() {
  const [type, pickType] = useState(savedType);
  const [level, pickLevel] = useState<Level>(() => savedLevel(type));
  const [paper, setPaperState] = useState(() => recall('paper') === 'yes');
  const setPaper = (on: boolean) => { setPaperState(on); remember('paper', on ? 'yes' : 'no'); };
  const [open, setOpen] = useState<{ only?: string } | null>(null);
  const [update, setUpdate] = useState<ServiceWorker | null>(null);
  const setLevel = (l: Level) => { pickLevel(l); remember(`level-${type}`, String(l)); };
  const setType = (t: string) => { pickType(t); pickLevel(savedLevel(t)); remember('type', t); };

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const updating = !!navigator.serviceWorker.controller; // false on the very first visit
    navigator.storage?.persist?.().catch(() => {});
    navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').then((reg) => {
      const offer = (w: ServiceWorker | null) => { if (w && updating) setUpdate(w); };
      offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
      });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }, () => {});
  }, []);
  const reload = () => {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload());
    update!.postMessage('activate');
  };

  if (open) {
    const p = open.only ? parseId(open.only) : null;
    const Practice = CHOICE_VIEWS[p?.type ?? type] ? ChoicePractice : paper ? PaperPractice : PadPractice;
    return <Practice type={p?.type ?? type} level={p?.level ?? level} only={open.only} onLevel={setLevel} onClose={() => setOpen(null)} />;
  }
  return (
    <>
      {update && <button class="update" onClick={reload}>A new version is ready. Tap to update.</button>}
      <Home paper={paper} setPaper={setPaper} type={type} setType={setType} level={level} setLevel={setLevel} onStart={() => { scrollTo(0, 0); setOpen({}); }} onOpen={(only) => { scrollTo(0, 0); setOpen({ only }); }} />
    </>
  );
}
render(<App />, document.getElementById('app')!);
