/**
 * Phones and tablets send no `click` for a finger that taps while another one is down, so with the thumb on the stick
 * the 「上樓」 prompt, the phone button and the hotbar did nothing (使用者 2027-01-02：無法點擊上樓、按鍵無法點擊). Such a tap on a
 * button clicks it from here. Buttons that act on the press itself stop the event and never get this far.
 */
export function installSecondFinger(root: HTMLElement): void {
  const down = new Set<number>();
  /** Taps under way on a button; `shared`: another finger was down at some point meanwhile. */
  const taps = new Map<number, { button: HTMLButtonElement; shared: boolean }>();
  let sent: { button: HTMLButtonElement; at: number } | null = null;
  const touch = (e: PointerEvent): boolean => e.pointerType !== 'mouse';

  window.addEventListener('pointerdown', (e) => {
    if (!touch(e)) return;
    down.add(e.pointerId);
    if (down.size > 1) for (const t of taps.values()) t.shared = true;
  }, true);
  window.addEventListener('pointerdown', (e) => {
    const button = touch(e) && e.target instanceof Element ? e.target.closest('button') : null;
    if (button && root.contains(button)) taps.set(e.pointerId, { button, shared: down.size > 1 });
  });
  window.addEventListener('pointerup', (e) => {
    const tap = taps.get(e.pointerId);
    down.delete(e.pointerId);
    taps.delete(e.pointerId);
    if (!tap?.shared || !tap.button.isConnected) return;
    const r = tap.button.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return; // slid off: no tap
    tap.button.click();
    sent = { button: tap.button, at: performance.now() };
  }, true);
  // No finger left: whatever is still noted never told that it was lifted.
  const none = (e: TouchEvent): void => { if (!e.touches.length) { down.clear(); taps.clear(); } };
  window.addEventListener('touchend', none);
  window.addEventListener('touchcancel', none);
  window.addEventListener('pointercancel', (e) => { down.delete(e.pointerId); taps.delete(e.pointerId); }, true);
  // Should a browser send its own click after all, it must not count twice.
  window.addEventListener('click', (e) => {
    if (!e.isTrusted || !sent || performance.now() - sent.at > 600 || !(e.target instanceof Node) || !sent.button.contains(e.target)) return;
    e.stopPropagation();
    e.preventDefault();
  }, true);
}
