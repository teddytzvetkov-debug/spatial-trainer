import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { drawBlocks, FACING, PICTURE } from '../draw/blocks';
import { size, type Blocks, type View } from '../geometry/blocks';
import { matOf, mul, quatOf, slerp, turnX, turnY, type M3 } from '../geometry/vec';
import { Picture } from './Picture';

const NAMES: Record<View, string> = { front: 'Front', top: 'Top', right: 'Right' };

/** The object, turned by dragging or snapped to face a view. */
export function Turner({ cells, buttons = ['front', 'top', 'right'] }: { cells: Blocks; buttons?: readonly View[] }) {
  const [m, setM] = useState<M3>(PICTURE);
  const raf = useRef(0);
  const grab = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const box = useMemo(() => {
    const r = Math.hypot(...size(cells)) / 2 + 0.5;
    return { x: -r - 0.4, y: -r, w: 2 * r + 0.8, h: 2 * r };
  }, [cells]);

  const go = (to: M3) => {
    cancelAnimationFrame(raf.current);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setM(to);
    const a = quatOf(m), b = quatOf(to);
    let start = 0;
    const step = (ms: number) => {
      start ||= ms;
      const t = Math.min(1, (ms - start) / 700);
      setM(t < 1 ? matOf(slerp(a, b, t * t * (3 - 2 * t))) : to);
      if (t < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  return (
    <div class="replay">
      <div class="stage grab"
        onPointerDown={(e) => { cancelAnimationFrame(raf.current); grab.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => {
          if (!grab.current) return;
          const dx = e.clientX - grab.current.x, dy = e.clientY - grab.current.y;
          grab.current = { x: e.clientX, y: e.clientY };
          setM((o) => mul(mul(turnY(dx * 0.012), turnX(dy * 0.012)), o));
        }}
        onPointerUp={() => (grab.current = null)} onPointerCancel={() => (grab.current = null)}>
        <Picture inks={drawBlocks(cells, m)} box={box} label="The object. Drag to turn it." />
      </div>
      <div class="tabs" role="group" aria-label="Turn to face">
        {buttons.map((v) => <button key={v} aria-pressed={m === FACING[v]} onClick={() => go(FACING[v])}>{NAMES[v]}</button>)}
        <button aria-pressed={m === PICTURE} onClick={() => go(PICTURE)}>Corner</button>
      </div>
    </div>
  );
}
