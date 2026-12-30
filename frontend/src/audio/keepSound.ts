/**
 * Keeps an AudioContext sounding for as long as the page is in front（使用者 2026-12-30：切換畫面後音樂不見）.
 *
 * A browser may refuse `resume()` on the way back until you touch the page, and an iPhone also stops the sound for a call, Siri
 * or another app's player (state 'interrupted'), sometimes with the page in view all along. So it is tried again on every way
 * back, on every change of state and on every press. An iPhone can also come back 'running' with its clock standing still: that
 * is kicked, and if nothing helps, the next press asks for a new context (`rebuild`).
 */
const TICK = 1000;
/** Ticks without sound before the clock is kicked. */
const KICK = 2;
/** Still silent this long (ms) after a press that should have brought it back: the next press makes a new context. */
const GIVE_UP = 2500;
const PRESSES = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const;

export interface KeepSound { wake(): void; dispose(): void }

export function keepSound(get: () => AudioContext | null, rebuild: () => void, onTick: () => void): KeepSound {
  let clock = -1, silent = 0;
  /** The first press since the sound went (performance.now()), 0 = none. */
  let pressed = 0;
  let watched: AudioContext | null = null;
  const quiet = (): void => undefined; // refused: the next press tries again
  const wake = (): void => {
    const c = get();
    if (!c || document.hidden) return;
    if (c !== watched) {
      watched = c;
      clock = -1;
      silent = pressed = 0;
      // A suspend() that ends after you are back leaves it asleep, and so does an interruption with the page in view.
      c.addEventListener('statechange', () => { if (c === get()) wake(); });
    }
    if (c.state !== 'running' && c.state !== 'closed') void c.resume().catch(quiet);
  };
  const onVisibility = (): void => {
    clock = -1;
    silent = pressed = 0;
    if (document.hidden) void get()?.suspend().catch(quiet); // everything pauses, and goes on from the same spot
    else wake();
  };
  const onPress = (): void => {
    const c = get();
    if (!c || document.hidden) return;
    const now = performance.now();
    if (c.state === 'closed' || (pressed && now - pressed > GIVE_UP)) rebuild();
    else if (!pressed && (silent || c.state !== 'running')) pressed = now;
    wake();
  };
  const timer = window.setInterval(() => {
    const c = get();
    if (!c || document.hidden) return;
    const stuck = c.state !== 'running' || c.currentTime === clock;
    clock = c.currentTime;
    silent = stuck ? silent + 1 : 0;
    if (!stuck) pressed = 0;
    if (c.state === 'running' && silent > 0 && silent % KICK === 0) void c.suspend().then(() => c.resume()).catch(quiet);
    else wake();
    onTick();
  }, TICK);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pageshow', wake);
  window.addEventListener('focus', wake);
  for (const p of PRESSES) window.addEventListener(p, onPress, { capture: true, passive: true });
  return {
    wake,
    dispose() {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', wake);
      window.removeEventListener('focus', wake);
      for (const p of PRESSES) window.removeEventListener(p, onPress, { capture: true });
    },
  };
}
