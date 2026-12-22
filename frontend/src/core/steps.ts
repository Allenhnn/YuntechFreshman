/**
 * Long work done a bit at a time: it yields every fraction of a millisecond or so, so it can be spread
 * over several frames instead of stopping the game for one long one.
 */
export type Steps<T> = Generator<void, T, void>;
/** Does all of it now. */
export function finishSteps<T>(work: Steps<T>): T {
  for (;;) { const r = work.next(); if (r.done) return r.value; }
}
