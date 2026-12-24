import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { boxOf } from '../draw/draw';
import { drawScene, type Scene } from '../draw/replay';
import { IDENTITY, mul, turnX, turnY, type M3 } from '../geometry/vec';
import { Picture } from './Picture';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** `limit` stops the fold partway: neither playing nor scrubbing goes past it. */
export function Replay({ scenes, autoplay, resting = 0, limit = 1 }: { scenes: Scene[]; autoplay: boolean; resting?: number; limit?: number }) {
  const [which, setWhich] = useState(0);
  const [t, setT] = useState(limit < 1 && calm() ? limit : resting);
  const [playing, setPlaying] = useState(autoplay && !calm());
  const [orbit, setOrbit] = useState<M3>(IDENTITY);
  const now = useRef(t);
  now.current = t;
  const scene = scenes[Math.min(which, scenes.length - 1)]!;

  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = 0;
    const step = (ms: number) => {
      const dt = last ? Math.min(50, ms - last) : 0;
      last = ms;
      const next = Math.min(limit, now.current + dt / 3600);
      now.current = next;
      setT(next);
      if (next < limit) raf = requestAnimationFrame(step); else setPlaying(false);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, which]);

  const play = () => {
    if (playing) return setPlaying(false);
    setOrbit(IDENTITY);
    if (t >= limit) { now.current = 0; setT(0); }
    setPlaying(true);
  };

  const grab = useRef<{ x: number; y: number } | null>(null);
  const move = (e: PointerEvent) => {
    if (!grab.current) return;
    const dx = e.clientX - grab.current.x, dy = e.clientY - grab.current.y;
    grab.current = { x: e.clientX, y: e.clientY };
    setOrbit((o) => mul(mul(turnY(dx * 0.012), turnX(dy * 0.012)), o));
  };

  // Frame the shot from the undisturbed view, so dragging turns the net without zooming it.
  const box = useMemo(() => {
    const b = boxOf(drawScene(scene, t));
    const w = Math.max(b.w, 4.6), h = Math.max(b.h, 4.2);
    return { x: b.x - (w - b.w) / 2, y: b.y - (h - b.h) / 2, w, h };
  }, [scene, t]);

  return (
    <div class="replay">
      <div class="stage grab"
        onPointerDown={(e) => { setPlaying(false); grab.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={move} onPointerUp={() => (grab.current = null)} onPointerCancel={() => (grab.current = null)}>
        <Picture inks={drawScene(scene, t, orbit)} box={box} label="Folding replay. Drag to turn it." />
      </div>
      {scenes.length > 1 && (
        <div class="tabs" role="group" aria-label="What to fold">
          {scenes.map((s, i) => (
            <button key={s.label} aria-pressed={i === which} onClick={() => { setWhich(i); setOrbit(IDENTITY); }}>{s.label}</button>
          ))}
        </div>
      )}
      <div class="scrub">
        <button class="play" onClick={play} aria-label={playing ? 'Pause' : 'Play the fold'}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={playing ? 'M7 5h4v14H7zM13 5h4v14h-4z' : 'M8 5l11 7-11 7z'} /></svg>
        </button>
        <input type="range" min="0" max={Math.round(limit * 1000)} value={Math.round(t * 1000)} aria-label="Fold by hand"
          style={{ '--at': `${(t / limit) * 100}%` }}
          onInput={(e) => { setPlaying(false); setOrbit(IDENTITY); setT(Number(e.currentTarget.value) / 1000); }} />
      </div>
    </div>
  );
}
