import type { ComponentChildren } from 'preact';
import type { Session } from './usePractice';

/** The bar and footer around every question. */
export function Frame({ s, step, choice, wide, children }: { s: Session; step: string; choice: number | null; wide?: boolean; children: ComponentChildren }) {
  return (
    <main class={`practice s-${step}${wide ? ' wide' : ''}`}>
      <header class="bar">
        <button class="icon" onClick={s.close} aria-label="Close practice"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        <span>Level {s.q.level}</span>
        <span class="tally">{s.tally.done > 0 && `${s.tally.right} of ${s.tally.done} first try`}</span>
      </header>
      {children}
      <footer class="seed">
        <span>Seed {s.q.id}</span>
        <button onClick={() => s.report(choice)} disabled={s.reported}>{s.reported ? 'Reported' : 'Report this question'}</button>
      </footer>
      {s.saveFailed && <p class="warn" role="alert">This device isn’t letting the app save. Private browsing can cause that.</p>}
    </main>
  );
}
