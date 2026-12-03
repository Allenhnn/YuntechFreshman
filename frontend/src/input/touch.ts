/**
 * Phones and tablets (使用者 2026-12-03：新增手機、平板版本). The game is keyboard-driven everywhere (movement,
 * hotkeys, the story mini-games, the sports), so the on-screen controls press and release the same keys as
 * synthetic KeyboardEvents on `window`; looking around is a separate touch-drag channel into the input.
 */

/** A touch-first device: coarse pointer and no hover, or touch points without a fine pointer. */
export const IS_TOUCH: boolean = typeof window !== 'undefined' && (
  window.matchMedia?.('(pointer: coarse)').matches === true ||
  ((navigator.maxTouchPoints ?? 0) > 0 && window.matchMedia?.('(hover: none)').matches === true)
);

/** Phone-sized (short side under 600 CSS px) versus tablet. */
export function deviceClass(): 'phone' | 'tablet' | 'desktop' {
  if (!IS_TOUCH) return 'desktop';
  return Math.min(window.innerWidth, window.innerHeight) < 600 ? 'phone' : 'tablet';
}

const held = new Set<string>();
const keyOf = (code: string): string =>
  code.startsWith('Key') ? code.slice(3).toLowerCase() : code.startsWith('Digit') ? code.slice(5) : code === 'Space' ? ' ' : code;

/** Press a key (held until `releaseKey`). */
export function pressKey(code: string): void {
  if (held.has(code)) return;
  held.add(code);
  window.dispatchEvent(new KeyboardEvent('keydown', { code, key: keyOf(code), bubbles: true, cancelable: true }));
}
export function releaseKey(code: string): void {
  if (!held.delete(code)) return;
  window.dispatchEvent(new KeyboardEvent('keyup', { code, key: keyOf(code), bubbles: true, cancelable: true }));
}
/** A short press (down, then up on the next frame so per-frame handlers still see it held once). */
export function tapKey(code: string): void {
  pressKey(code);
  requestAnimationFrame(() => requestAnimationFrame(() => releaseKey(code)));
}
export function releaseAllKeys(): void {
  for (const code of [...held]) releaseKey(code);
}

/** Touch-drag look deltas (pixels), drained by the input with the mouse movement. */
const look = { dx: 0, dy: 0 };
export function addTouchLook(dx: number, dy: number): void {
  look.dx += dx;
  look.dy += dy;
}
export function drainTouchLook(out: { dx: number; dy: number }): void {
  out.dx += look.dx;
  out.dy += look.dy;
  look.dx = 0;
  look.dy = 0;
}

/**
 * Phones play in landscape only (使用者 2026-12-03：手機僅支援橫向操作、僅接受橫向畫面). On the first tap, go full
 * screen and lock the orientation where the browser allows it (Android Chrome); elsewhere (iOS Safari) the
 * portrait cover (.rotate-lock) asks to turn the phone.
 */
export function installLandscapeLock(): void {
  if (deviceClass() !== 'phone') return;
  const lock = (): void => {
    window.removeEventListener('pointerup', lock, true);
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
    const full = el.requestFullscreen?.bind(el) ?? el.webkitRequestFullscreen?.bind(el);
    const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    const tryLock = (): void => { orient?.lock?.('landscape').catch(() => undefined); };
    if (full && !document.fullscreenElement) Promise.resolve(full()).then(tryLock).catch(() => undefined);
    else tryLock();
  };
  window.addEventListener('pointerup', lock, true);
}
