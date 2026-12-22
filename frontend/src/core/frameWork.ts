import type { Steps } from './steps';

/**
 * Long jobs (building an interior, taking one down) done a little every frame, in the order they came in.
 * Each `yield` in a job is a place to stop for this frame.
 */
export interface FrameJob {
  readonly done: boolean;
  /** Does the rest of it now. */
  finish(): void;
  /** Drops it where it is; whoever started it clears up. */
  cancel(): void;
}

const queue: { steps: Steps<void>; job: FrameJob }[] = [];

export const frameWork = {
  add(steps: Steps<void>): FrameJob {
    let done = false;
    const entry = {
      steps: (function* (): Steps<void> { yield* steps; done = true; })(),
      job: {
        get done() { return done; },
        finish() { drop(); while (!entry.steps.next().done); },
        cancel: () => drop(),
      },
    };
    const drop = (): void => { const i = queue.indexOf(entry); if (i >= 0) queue.splice(i, 1); };
    queue.push(entry);
    return entry.job;
  },
  /** Works for about `ms`, at least one step. */
  run(ms: number): void {
    const until = performance.now() + ms;
    while (queue.length) {
      const entry = queue[0]!;
      try {
        if (entry.steps.next().done) queue.shift();
      } catch (err: unknown) {
        queue.shift(); // one broken job must not hold up the rest
        console.warn('[frameWork] job failed', err);
      }
      if (performance.now() >= until) return;
    }
  },
  /** Does everything that is waiting now. */
  finish(): void {
    while (queue.length) queue[0]!.job.finish();
  },
};
