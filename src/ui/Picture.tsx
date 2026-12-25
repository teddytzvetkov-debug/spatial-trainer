import type { ComponentChildren } from 'preact';
import { boxOf, type Box, type Ink } from '../draw/draw';

const path = (k: Ink) => k.polys.map((p) => 'M' + p.map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`).join('L') + (k.open ? '' : 'Z')).join('');

export function Picture({ inks, box = boxOf(inks), label, children }: { inks: Ink[]; box?: Box; label?: string; children?: ComponentChildren }) {
  return (
    <svg class="picture" viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {children}
      {inks.map((k, i) => k.text
        ? <text key={i} class={`i-${k.cls}`} x={k.polys[0]![0]![0]} y={k.polys[0]![0]![1]} dy=".35em">{k.text}</text>
        : <path key={i} class={k.cls.split(' ').map((c) => `i-${c}`).join(' ')} d={path(k)} opacity={k.opacity ?? 1} fill-rule="evenodd"
          style={k.shadow === undefined ? undefined : { '--s': `${(k.shadow * 100).toFixed(1)}%` }} />)}
    </svg>
  );
}
