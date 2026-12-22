import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Level } from '../engine/types';
import { parseId } from '../engine/build';
import { Home } from './Home';
import { Practice } from './Practice';
import './style.css';

const saved = () => { try { const n = Number(localStorage.getItem('level')); return (n >= 1 && n <= 5 ? n : 1) as Level; } catch { return 1 as Level; } };

function App() {
  const [level, pick] = useState<Level>(saved);
  const [open, setOpen] = useState<{ only?: string } | null>(null);
  const [update, setUpdate] = useState<ServiceWorker | null>(null);
  const setLevel = (l: Level) => { pick(l); try { localStorage.setItem('level', String(l)); } catch { /* not essential */ } };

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
    return <Practice type={p?.type ?? 'NET'} level={p?.level ?? level} only={open.only} onClose={() => setOpen(null)} />;
  }
  return (
    <>
      {update && <button class="update" onClick={reload}>A new version is ready. Tap to update.</button>}
      <Home level={level} setLevel={setLevel} onStart={() => { scrollTo(0, 0); setOpen({}); }} onOpen={(only) => { scrollTo(0, 0); setOpen({ only }); }} />
    </>
  );
}
render(<App />, document.getElementById('app')!);
