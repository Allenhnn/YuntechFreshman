import type { Input } from './input';

/**
 * Phones and tablets (使用者 2026-12-09：手機、平板版本): the on-screen stick, look pad and buttons in
 * `ui/touch.tsx` feed the game's input through this bridge, so the UI never holds the Input itself.
 */
let target: Pick<Input, 'setVirtual' | 'addLook'> | null = null;

/** A touch screen with no fine pointer (phones, tablets; not a laptop with a touch screen and a mouse). */
export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const q = new URLSearchParams(window.location.search).get('touch'); // ?touch=1 / ?touch=0 forces it (testing)
  if (q !== null) return q !== '0';
  return window.matchMedia?.('(pointer: coarse)').matches ?? false; // primary pointer is a finger
}

export function bindTouchInput(input: Pick<Input, 'setVirtual' | 'addLook'>): () => void {
  target = input;
  return () => { if (target === input) target = null; };
}

export function touchSetBits(bits: number): void {
  target?.setVirtual(bits);
}

export function touchLook(dx: number, dy: number): void {
  target?.addLook(dx, dy);
}
