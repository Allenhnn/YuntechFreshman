import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Action } from '../input/input';
import { isTouchDevice, touchLook, touchSetBits, touchTap, touchUse } from '../input/touchBridge';
import { dispatch } from '../state/commands';
import { useStory } from '../state/story';
import { useGame } from '../state/store';
import { useApi } from './api';
import { Icon } from './icons';
import { uiScale } from './uiScale';

/** Stick travel (UI px) from the centre to full deflection. */
const STICK_R = 62;
/** Deflection (0–1) past which a direction counts, and past which the stick sprints. */
const DEAD = 0.3;
const SPRINT_AT = 0.92;
/** Look drag gain on top of the mouse sensitivity setting (a finger moves less than a mouse). */
const LOOK_GAIN = 1.6;
/** A touch that moves less than this (screen px) and lifts within TAP_MS is a tap (clicks the view). */
const TAP_MOVE = 10;
const TAP_MS = 300;

/** Whether this device gets the on-screen controls (fixed for the session). */
export const TOUCH = isTouchDevice();
if (TOUCH && typeof document !== 'undefined') document.documentElement.classList.add('touch');

/**
 * Hold-to-act button for touch: `on` while a finger is on it (pointer capture keeps it pressed when the
 * finger slides off a little). Used by the touch controls and the mini-games' on-screen keys.
 */
export function holdHandlers(on: (down: boolean) => void): {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
} {
  return {
    onPointerDown: (e) => {
      e.stopPropagation();
      e.preventDefault();
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic or released */ }
      on(true);
    },
    onPointerUp: () => on(false),
    onPointerCancel: () => on(false),
    onContextMenu: (e) => e.preventDefault(),
  };
}

/**
 * On-screen controls for phones and tablets (使用者 2026-12-09：手機版本；2026-12-22：所有按鍵都有觸控按鈕):
 * a floating stick on the lower left, drag anywhere else to look, a tap clicks the view (社團博覽會 booths),
 * and buttons for jump, sprint, crouch, use (left click) and interact (E). Rendered under the HUD so its
 * buttons, the hotbar and the minimap still take their own taps. `stickOnly` (phone camera): just the stick.
 */
export function TouchControls({ stickOnly = false }: { stickOnly?: boolean }): ReactNode {
  const api = useApi();
  const prompt = useGame((s) => s.interactPrompt);
  const held = useGame((s) => s.inventory[s.hotbarIndex]);
  const race = useStory((s) => !!s.live.race);
  const stickBits = useRef(0);
  const stickId = useRef<number | null>(null);
  const lookId = useRef<number | null>(null);
  const lookLast = useRef({ x: 0, y: 0 });
  const tap = useRef<{ x: number; y: number; t: number; moved: boolean } | null>(null);
  const origin = useRef({ x: 0, y: 0 });
  const [stick, setStick] = useState<{ ox: number; oy: number; dx: number; dy: number } | null>(null);
  const [sprintLock, setSprintLock] = useState(false);
  const [crouchLock, setCrouchLock] = useState(false);

  const push = (): void => touchSetBits(stickBits.current | (sprintLock ? Action.Sprint : 0) | (crouchLock ? Action.Crouch : 0));
  useEffect(push);
  useEffect(() => () => touchSetBits(0), []);

  const onDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const leftSide = e.clientX < window.innerWidth * 0.45 && e.clientY > window.innerHeight * 0.35;
    if (leftSide && stickId.current === null) {
      const s = uiScale();
      stickId.current = e.pointerId;
      origin.current = { x: e.clientX / s, y: e.clientY / s };
      setStick({ ox: origin.current.x, oy: origin.current.y, dx: 0, dy: 0 });
    } else if (lookId.current === null && !stickOnly) {
      lookId.current = e.pointerId;
      lookLast.current = { x: e.clientX, y: e.clientY };
      tap.current = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
    } else return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* already released */ }
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.pointerId === stickId.current) {
      const o = origin.current, s = uiScale();
      let dx = e.clientX / s - o.x, dy = e.clientY / s - o.y;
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
      const t = tap.current;
      if (t && !t.moved && Math.hypot(e.clientX - t.x, e.clientY - t.y) < TAP_MOVE) return; // still a tap
      if (t) t.moved = true;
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
    if (e.pointerId === lookId.current) {
      lookId.current = null;
      const t = tap.current;
      tap.current = null;
      if (e.type === 'pointerup' && t && !t.moved && performance.now() - t.t < TAP_MS) touchTap(e.clientX, e.clientY);
    }
  };
  // Jump is a real Space key: the sports games listen for the key itself (charge, swing, serve).
  const jumping = useRef(false);
  const jump = (down: boolean): void => {
    if (down === jumping.current) return;
    jumping.current = down;
    sendKey('Space', down ? 'keydown' : 'keyup');
  };
  useEffect(() => () => { if (jumping.current) sendKey('Space', 'keyup'); }, []);
  const press = (fn: () => void) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => { e.stopPropagation(); e.preventDefault(); fn(); },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  return (
    <>
      <div className={`touch-pad${stickOnly ? ' stick-only' : ''}`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onContextMenu={(e) => e.preventDefault()} />
      {stick ? (
        <div className="touch-stick" style={{ left: stick.ox, top: stick.oy }}>
          <i style={{ transform: `translate(${stick.dx}px, ${stick.dy}px)` }} />
        </div>
      ) : (
        <div className="touch-stick idle"><i /></div>
      )}
      {!stickOnly && <div className="touch-buttons">
        <button type="button" className="tb tb-jump" aria-label="跳（Space）" {...holdHandlers(jump)}>跳</button>
        <button type="button" className={`tb tb-sprint${sprintLock ? ' on' : ''}`} aria-label="跑步（Shift）" aria-pressed={sprintLock} {...press(() => setSprintLock((v) => !v))}>跑</button>
        <button type="button" className={`tb tb-crouch${crouchLock ? ' on' : ''}`} aria-label="蹲下（Ctrl）" aria-pressed={crouchLock} {...press(() => setCrouchLock((v) => !v))}>蹲</button>
        <button type="button" className={`tb tb-act${prompt ? ' ready' : ''}`} aria-label="互動（E）" {...press(() => api.interact())}>E</button>
        <button type="button" className="tb tb-use" aria-label={race ? '使用道具 1' : held ? '使用手上的物品（左鍵）' : '出拳（左鍵）'} {...press(touchUse)}>
          {race || held ? '用' : <Icon name="fist" size={24} />}
        </button>
      </div>}
    </>
  );
}

/**
 * The keyboard-only HUD keys as buttons (Tab 背包、M 地圖、J 任務、G 導航、Enter 對話、F 出拳、Esc 暫停).
 * The phone (P) has its own button on the HUD for everyone.
 */
export function TouchMenu({ strong }: { strong: boolean }): ReactNode {
  const api = useApi();
  const nav = useGame((s) => !!s.nav);
  const sport = useGame((s) => !!s.sport);
  return (
    <div className="touch-menu interactive">
      <button type="button" aria-label="暫停（Esc）" onClick={api.pause}><Icon name="gear" size={20} /><span>暫停</span></button>
      <button type="button" aria-label="背包（Tab）" onClick={() => api.toggleModal('inventory')}><Icon name="bag" size={20} /><span>背包</span></button>
      <button type="button" aria-label="地圖（M）" onClick={api.toggleMap}><Icon name="map" size={20} /><span>地圖</span></button>
      {!sport && <button type="button" aria-label="任務（J）" onClick={() => api.toggleModal('quests')}><Icon name="clipboard" size={20} /><span>任務</span></button>}
      <button type="button" className={nav ? 'on' : ''} aria-label="導航（G）" aria-pressed={nav} onClick={() => { if (nav) api.stopNav(); else dispatch({ type: 'storyGuide' }); }}>
        <Icon name="compass" size={20} /><span>{nav ? '停止' : '導航'}</span>
      </button>
      <button type="button" aria-label="對話（Enter）" onClick={() => api.openModal('chat')}><Icon name="message" size={20} /><span>對話</span></button>
      {strong && <button type="button" aria-label="出拳（F）" onClick={() => dispatch({ type: 'punch' })}><Icon name="fist" size={20} /><span>出拳</span></button>}
    </div>
  );
}

/** Sends a key to the window as if typed, so touch buttons drive the same handlers as the keyboard. */
export function sendKey(code: string, type: 'keydown' | 'keyup' = 'keydown'): void {
  window.dispatchEvent(new KeyboardEvent(type, { code, key: code === 'Space' ? ' ' : code, bubbles: true, cancelable: true }));
}

/**
 * An on-screen key for the mini-games on phones and tablets: pressing it sends `code` down, lifting it
 * sends it up (held keys such as Space in the exam work too). Renders nothing on desktop.
 */
export function TouchKey({ code, children, className }: { code: string; children: ReactNode; className?: string }): ReactNode {
  const down = useRef(false);
  useEffect(() => () => { if (down.current) sendKey(code, 'keyup'); }, [code]);
  if (!TOUCH) return null;
  return (
    <button type="button" className={`touch-key${className ? ` ${className}` : ''}`} {...holdHandlers((on) => {
      if (on === down.current) return;
      down.current = on;
      sendKey(code, on ? 'keydown' : 'keyup');
    })}>{children}</button>
  );
}
