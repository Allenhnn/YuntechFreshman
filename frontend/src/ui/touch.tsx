import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Action } from '../input/input';
import { isTouchDevice, touchLook, touchSetBits } from '../input/touchBridge';
import { useGame } from '../state/store';
import { useApi } from './api';

/** Stick travel (CSS px) from the centre to full deflection. */
const STICK_R = 52;
/** Deflection (0–1) past which a direction counts, and past which the stick sprints. */
const DEAD = 0.3;
const SPRINT_AT = 0.92;
/** Look drag gain on top of the mouse sensitivity setting (a finger moves less than a mouse). */
const LOOK_GAIN = 1.6;

/** Whether this device gets the on-screen controls (fixed for the session). */
export const TOUCH = isTouchDevice();
if (TOUCH && typeof document !== 'undefined') document.documentElement.classList.add('touch');

/** Phones held upright: the 3D view and HUD need landscape (shown by CSS in portrait only). */
export function RotateHint(): ReactNode {
  return (
    <div className="rotate-hint">
      <div className="rotate-phone" />
      <p>請將手機轉成橫向遊玩</p>
    </div>
  );
}

/**
 * On-screen controls for phones and tablets (使用者 2026-12-09：手機版本): a floating stick on the left half,
 * drag anywhere else to look, and buttons for jump, sprint and interact. Rendered under the HUD so its
 * buttons, the hotbar and the minimap still take their own taps.
 */
export function TouchControls(): ReactNode {
  const api = useApi();
  const prompt = useGame((s) => s.interactPrompt);
  const stickBits = useRef(0);
  const btnBits = useRef(0);
  const stickId = useRef<number | null>(null);
  const lookId = useRef<number | null>(null);
  const lookLast = useRef({ x: 0, y: 0 });
  const origin = useRef({ x: 0, y: 0 });
  const [stick, setStick] = useState<{ ox: number; oy: number; dx: number; dy: number } | null>(null);
  const [sprintLock, setSprintLock] = useState(false);

  const push = (): void => touchSetBits(stickBits.current | btnBits.current | (sprintLock ? Action.Sprint : 0));
  useEffect(push);
  useEffect(() => () => touchSetBits(0), []);

  const onDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const leftHalf = e.clientX < window.innerWidth * 0.45 && e.clientY > window.innerHeight * 0.35;
    if (leftHalf && stickId.current === null) {
      stickId.current = e.pointerId;
      origin.current = { x: e.clientX, y: e.clientY };
      setStick({ ox: e.clientX, oy: e.clientY, dx: 0, dy: 0 });
    } else if (lookId.current === null) {
      lookId.current = e.pointerId;
      lookLast.current = { x: e.clientX, y: e.clientY };
    } else return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* already released */ }
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.pointerId === stickId.current) {
      const o = origin.current;
      let dx = e.clientX - o.x, dy = e.clientY - o.y;
      const len = Math.hypot(dx, dy);
      if (len > STICK_R) { dx = (dx / len) * STICK_R; dy = (dy / len) * STICK_R; }
      setStick({ ox: o.x, oy: o.y, dx, dy });
      const x = dx / STICK_R, y = dy / STICK_R, m = Math.min(1, len / STICK_R);
      let bits = 0;
      if (m > DEAD) {
        if (y < -DEAD * 0.9) bits |= Action.Forward;
        if (y > DEAD * 0.9) bits |= Action.Back;
        if (x < -DEAD * 0.9) bits |= Action.Left;
        if (x > DEAD * 0.9) bits |= Action.Right;
        if (m > SPRINT_AT && y < -0.5) bits |= Action.Sprint;
      }
      stickBits.current = bits;
      push();
    } else if (e.pointerId === lookId.current) {
      const ddx = e.clientX - lookLast.current.x, ddy = e.clientY - lookLast.current.y;
      lookLast.current = { x: e.clientX, y: e.clientY };
      touchLook(ddx * LOOK_GAIN, ddy * LOOK_GAIN);
    }
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.pointerId === stickId.current) {
      stickId.current = null;
      stickBits.current = 0;
      setStick(null);
      push();
    }
    if (e.pointerId === lookId.current) lookId.current = null;
  };
  const hold = (bit: number) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic or released */ }
      btnBits.current |= bit; push();
    },
    onPointerUp: () => { btnBits.current &= ~bit; push(); },
    onPointerCancel: () => { btnBits.current &= ~bit; push(); },
  });

  return (
    <>
      <div className="touch-pad" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onContextMenu={(e) => e.preventDefault()} />
      {stick ? (
        <div className="touch-stick" style={{ left: stick.ox, top: stick.oy }}>
          <i style={{ transform: `translate(${stick.dx}px, ${stick.dy}px)` }} />
        </div>
      ) : (
        <div className="touch-stick idle"><i /></div>
      )}
      <div className="touch-buttons">
        <button type="button" className={`tb tb-sprint${sprintLock ? ' on' : ''}`} aria-label="衝刺" onPointerDown={(e) => { e.stopPropagation(); setSprintLock((v) => !v); }}>衝</button>
        <button type="button" className="tb tb-jump" aria-label="跳" {...hold(Action.Jump)}>跳</button>
        <button type="button" className={`tb tb-act${prompt ? ' ready' : ''}`} aria-label="互動" onPointerDown={(e) => { e.stopPropagation(); api.interact(); }}>E</button>
      </div>
    </>
  );
}
