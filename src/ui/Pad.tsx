import { useEffect, useRef, useState } from 'preact/hooks';
import { segmentInks } from '../draw/blocks';
import { segmentNear, Tracer, withStroke } from '../draw/trace';
import { ends, type Drawing, type Kind } from '../questions/views/grade';
import { Picture } from './Picture';

type Tool = Kind | 'erase';
/** After the Pencil is used, touches on the grid are treated as a resting hand for this long. */
const PALM_MS = 60000;

export const Dots = ({ n }: { n: number }) => (
  <g class="dots" aria-hidden="true">{Array.from({ length: (n + 1) ** 2 }, (_, i) => <circle key={i} cx={i % (n + 1)} cy={Math.floor(i / (n + 1))} r=".055" />)}</g>
);

/** Faint names showing which corner each view belongs in. Each goes once something is drawn there. */
const Names = ({ n, drawing }: { n: number; drawing: Drawing }) => {
  const half = n / 2 + 0.5, taken = new Set([...drawing.keys()].map((k) => { const [[x, y]] = ends(k); return `${x >= half},${y >= half}`; }));
  return <g class="names" aria-hidden="true">{([['FRONT', false, false], ['TOP', false, true], ['RIGHT', true, false]] as const).map(([t, r, u]) => !taken.has(`${r},${u}`)
    && <text key={t} x={r ? n - 1.5 : 1.5} y={u ? 1.5 : n - 1.5} dy=".35em">{t}</text>)}</g>;
};

/** A dot grid you draw on with a finger or Apple Pencil. Lines join the dots you pass. */
export function Pad({ n, dashes, names, drawing, onChange }: { n: number; names: boolean; dashes: boolean; drawing: Drawing; onChange(d: Drawing): void }) {
  const [tool, setTool] = useState<Tool>('visible');
  const [past, setPast] = useState<Drawing[]>([]);
  const [live, setLive] = useState<{ d: Drawing; dot: readonly [number, number] | null; tip: readonly [number, number] } | null>(null);
  const stroke = useRef<{ id: number; pen: boolean; trace: Tracer; d: Drawing; last: readonly [number, number] } | null>(null);
  const pen = useRef(-Infinity);
  const area = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Safari can still scroll or magnify under a fast pencil unless touches are cancelled here.
    const el = area.current!, stop = (e: TouchEvent) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false });
    el.addEventListener('touchmove', stop, { passive: false });
    return () => { el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop); };
  }, []);

  const place = (e: PointerEvent): [number, number] => {
    const r = area.current!.getBoundingClientRect(), unit = r.width / (n + 1);
    return [(e.clientX - r.left) / unit - 0.5, n - ((e.clientY - r.top) / unit - 0.5)];
  };
  const down = (e: PointerEvent) => {
    const isPen = e.pointerType === 'pen';
    if (isPen) pen.current = e.timeStamp;
    else if (e.pointerType === 'touch' && e.timeStamp - pen.current < PALM_MS) return;
    // The Pencil takes over from a hand that landed first.
    if (stroke.current && !(isPen && !stroke.current.pen)) return;
    try { area.current!.setPointerCapture(e.pointerId); } catch { /* the pointer already lifted */ }
    const p = place(e), trace = new Tracer(n);
    stroke.current = { id: e.pointerId, pen: isPen, trace, d: drawing, last: p };
    step([p]);
  };
  const step = (points: [number, number][]) => {
    const s = stroke.current!;
    for (const p of points) {
      if (tool === 'erase') {
        const far = Math.max(1, Math.ceil(Math.hypot(p[0] - s.last[0], p[1] - s.last[1]) / 0.15));
        for (let i = 1; i <= far; i++) {
          const hit = segmentNear(s.d, [s.last[0] + ((p[0] - s.last[0]) * i) / far, s.last[1] + ((p[1] - s.last[1]) * i) / far]);
          if (hit) { const next = new Map(s.d); next.delete(hit); s.d = next; }
        }
      } else s.trace.to(p);
      s.last = p;
    }
    if (tool !== 'erase') s.d = withStroke(drawing, s.trace.segments, tool);
    setLive({ d: s.d, dot: tool === 'erase' ? null : s.trace.dot, tip: s.last });
  };
  const moved = (e: PointerEvent) => {
    if (stroke.current?.id !== e.pointerId) return;
    if (stroke.current.pen) pen.current = e.timeStamp;
    const all = e.getCoalescedEvents?.() ?? [];
    step((all.length ? all : [e]).map(place));
  };
  const up = (e: PointerEvent) => {
    const s = stroke.current;
    if (s?.id !== e.pointerId) return;
    stroke.current = null;
    setLive(null);
    const same = s.d.size === drawing.size && [...s.d].every(([k, v]) => drawing.get(k) === v);
    if (e.type === 'pointercancel' || same) return;
    setPast((p) => [...p, drawing]);
    onChange(s.d);
  };
  const undo = () => { onChange(past.at(-1)!); setPast((p) => p.slice(0, -1)); };
  const clear = () => { setPast((p) => [...p, drawing]); onChange(new Map()); };

  const shown = live?.d ?? drawing;
  const of = (k: Kind) => [...shown].filter(([, v]) => v === k).map(([s]) => s);
  return (
    <div class="pad">
      <div class="fit"><div class="grid" ref={area} onPointerDown={down} onPointerMove={moved} onPointerUp={up} onPointerCancel={up}>
        <Picture box={{ x: -0.5, y: -0.5, w: n + 1, h: n + 1 }} inks={[...segmentInks(of('hidden'), n, 'dash'), ...segmentInks(of('visible'), n, 'solidline')]}
          label={`Drawing grid, ${shown.size} line pieces drawn`}>
          <Dots n={n} />
          {names && <Names n={n} drawing={shown} />}
          {live?.dot && <>
            <circle class="here" cx={live.dot[0]} cy={n - live.dot[1]} r=".16" />
            <line class="reach" x1={live.dot[0]} y1={n - live.dot[1]} x2={live.tip[0]} y2={n - live.tip[1]} />
          </>}
        </Picture>
      </div></div>
      <div class="tools" role="group" aria-label="Drawing tools">
        <button aria-pressed={tool === 'visible'} onClick={() => setTool('visible')}><svg viewBox="0 0 32 12" aria-hidden="true"><path d="M2 6h28" /></svg>Solid</button>
        {dashes && <button aria-pressed={tool === 'hidden'} onClick={() => setTool('hidden')}><svg viewBox="0 0 32 12" aria-hidden="true"><path d="M2 6h28" stroke-dasharray="6 5" /></svg>Dashed</button>}
        <button aria-pressed={tool === 'erase'} onClick={() => setTool('erase')}>Erase</button>
        <button onClick={undo} disabled={!past.length}>Undo</button>
        <button onClick={clear} disabled={!drawing.size}>Clear</button>
      </div>
    </div>
  );
}
