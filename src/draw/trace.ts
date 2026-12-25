import { ends, seg, type Drawing, type Kind } from '../questions/views/grade';

type P = readonly [number, number];
/**
 * Turns a moving pencil or finger into segments between dots. You can trace a whole outline without lifting:
 * each dot you pass near is joined to the last one, as long as they share a row or column.
 */
export class Tracer {
  private at: P | null = null;
  private last: P | null = null;
  readonly segments: string[] = [];
  private n: number;
  private reach: number;
  constructor(n: number, reach = 0.42) { this.n = n; this.reach = reach; }

  /** Feed raw positions in grid units. Fast strokes are filled in between. */
  to(p: P): void {
    const from = this.last ?? p;
    const steps = Math.max(1, Math.ceil(Math.hypot(p[0] - from[0], p[1] - from[1]) / 0.1));
    for (let i = 1; i <= steps; i++) this.visit([from[0] + ((p[0] - from[0]) * i) / steps, from[1] + ((p[1] - from[1]) * i) / steps]);
    this.last = p;
  }
  private visit(p: P): void {
    const dot: P = [Math.round(p[0]), Math.round(p[1])];
    if (dot.some((x) => x < 0 || x > this.n)) return;
    // The first dot may be further off: people aim roughly, then correct.
    if (Math.hypot(p[0] - dot[0], p[1] - dot[1]) > (this.at ? this.reach : 0.7)) return;
    if (!this.at) { this.at = dot; return; }
    const [x, y] = this.at;
    if ((dot[0] === x) === (dot[1] === y)) return; // same dot, or a diagonal: wait for a clear direction
    const len = Math.abs(dot[0] - x) + Math.abs(dot[1] - y), dx = Math.sign(dot[0] - x), dy = Math.sign(dot[1] - y);
    for (let k = 0; k < len; k++) {
      const s = seg([x + dx * k, y + dy * k], [x + dx * (k + 1), y + dy * (k + 1)]);
      // Going straight back over the last piece takes it back.
      if (this.segments.at(-1) === s) this.segments.pop(); else this.segments.push(s);
    }
    this.at = dot;
  }
  /** The dot the stroke has reached, for drawing the live end. */
  get dot(): P | null { return this.at; }
}

export function withStroke(d: Drawing, segments: string[], kind: Kind): Map<string, Kind> {
  const out = new Map(d);
  for (const s of segments) out.set(s, kind);
  return out;
}
/** The drawn segment under the eraser, if any. */
export function segmentNear(d: Drawing, p: P, reach = 0.33): string | null {
  let best: string | null = null, near = reach;
  for (const k of d.keys()) {
    const [[ax, ay], [bx, by]] = ends(k);
    const t = Math.max(0, Math.min(1, (p[0] - ax) * (bx - ax) + (p[1] - ay) * (by - ay)));
    const r = Math.hypot(p[0] - ax - t * (bx - ax), p[1] - ay - t * (by - ay));
    if (r < near) { near = r; best = k; }
  }
  return best;
}
