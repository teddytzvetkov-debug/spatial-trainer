/** Counts only time the app is on screen. */
export class Stopwatch {
  private total = 0;
  private since: number | null = null;
  private now: () => number;
  constructor(now: () => number = () => performance.now()) { this.now = now; }
  start() { this.since ??= this.now(); }
  pause() { if (this.since !== null) { this.total += this.now() - this.since; this.since = null; } }
  /** Time since the last lap or reset, then starts a new one. Keeps its paused or running state. */
  lap(): number {
    const running = this.since !== null;
    this.pause();
    const ms = Math.round(this.total);
    this.total = 0;
    if (running) this.start();
    return ms;
  }
}
