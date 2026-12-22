/**
 * Phones differ a lot: when frames stay slow, the picture is drawn at fewer pixels (stretched to the screen), a step
 * at a time. A step that does not help means the pixels were not the trouble (a slow processor, or a phone in power
 * saving that shows 30 frames whatever we do): it is taken back and nothing more is tried.
 */
const SLOW_MS = 24; // under ~42 fps
const WINDOW = 90; // frames looked at before deciding
const STEP = 0.82;
const FLOOR = 0.55;
/** A step must make frames at least this much shorter to stay. */
const HELPS = 0.93;

export interface AutoResolution {
  /** Multiplier on the resolution setting. */
  readonly factor: number;
  /** Feed each frame's time while playing. */
  frame(ms: number): void;
  /** Start over (the player picked a resolution). */
  reset(): void;
}

export function createAutoResolution(apply: () => void): AutoResolution {
  let factor = 1, before = 0, previous = 1, done = false, settle = 0;
  const times: number[] = [];
  const set = (f: number): void => {
    factor = f;
    settle = 20; // the first frames at a new size are slower
    times.length = 0;
    apply();
  };
  return {
    get factor() { return factor; },
    frame(ms) {
      if (done || ms > 250) return; // a load or a switch of tabs, not the drawing
      if (settle > 0) { settle--; return; }
      times.push(ms);
      if (times.length < WINDOW) return;
      const median = times.sort((a, b) => a - b)[WINDOW >> 1]!;
      times.length = 0;
      if (before) {
        const helped = median < before * HELPS;
        before = 0;
        if (!helped) { done = true; set(previous); return; }
      }
      if (median <= SLOW_MS || factor <= FLOOR) return;
      before = median;
      previous = factor;
      set(Math.max(FLOOR, factor * STEP));
    },
    reset() { factor = previous = 1; before = 0; done = false; settle = 20; times.length = 0; },
  };
}
