import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Action } from '../input/input';
import { isTouchDevice, touchLook, touchSetBits, touchTap, touchUse } from '../input/touchBridge';
import { dispatch } from '../state/commands';
import { TUTORIAL } from '../story/storyData';
import { useStory } from '../state/story';
import { useGame } from '../state/store';
import { useApi } from './api';
import { Icon } from './icons';
import { safeSides, uiScale } from './uiScale';

/** Stick travel (UI px) from the centre to full deflection. */
const STICK_R = 62;
/** Deflection (0–1) past which a direction counts. */
const DEAD = 0.3;
/**
 * 拖得夠遠就跑（使用者 2026-12-23，取代「跑」按鈕）: dragging the finger this far (UI px) from where it landed runs, any
 * way; it walks again a little closer in, so a thumb resting on the line does not flicker. `.touch-stick .run-ring` shows it.
 */
const RUN_AT = 100;
const RUN_OFF = 86;
/** A finger this close (screen px) to the edge can go no further: that counts as far enough. */
const EDGE = 12;
/** Look drag gain on top of the mouse sensitivity setting (a finger moves less than a mouse). */
const LOOK_GAIN = 1.6;
/** A touch that moves less than this (screen px) and lifts within TAP_MS is a tap (clicks the view). */
const TAP_MOVE = 10;
const TAP_MS = 300;
/** A finger on the view turns it from this far (screen px) on, one that landed on a button from a little further, so that pressing it does not. */
const LOOK_FROM = 3;
const LOOK_FROM_BUTTON = 14;

/** A finger that turns the view: where it landed and was last, and what of it is still to be settled. */
interface LookFinger { x: number; y: number; lastX: number; lastY: number; t: number; looking: boolean; tap: boolean; button: boolean }

/** Whether this device gets the on-screen controls (fixed for the session). */
export const TOUCH = isTouchDevice();
if (TOUCH && typeof document !== 'undefined') document.documentElement.classList.add('touch');

/** What 100 % of the two settings is (使用者 2026-12-25：預設大一點、寬一點): the size against ui.css's 68 px button, the gap in px. */
const BASE_SIZE = 1.2;
const BASE_GAP = 24;

/** Puts the button size and gap settings where ui.css reads them (`.tb`, `.phone-btn`). Used once, in App. */
export function useTouchLayout(): void {
  const size = useGame((s) => s.settings.touchSize);
  const gap = useGame((s) => s.settings.touchGap);
  useEffect(() => {
    if (!TOUCH) return;
    const st = document.documentElement.style;
    st.setProperty('--tb-k', String(size * BASE_SIZE));
    st.setProperty('--tb-g', `${BASE_GAP * gap}px`);
  }, [size, gap]);
}

/** The settings page's picture of the buttons at the chosen size and gap (they are hidden behind the page itself). */
export function TouchPreview(): ReactNode {
  return (
    <div className="tb-preview" aria-hidden>
      <div className="touch-buttons">
        <span className="tb tb-jump"><Icon name="jump" /></span>
        <span className="tb tb-crouch"><Icon name="crouch" /></span>
        <span className="tb tb-act"><Icon name="point" /></span>
        <span className="tb tb-use"><Icon name="palm" /></span>
      </div>
    </div>
  );
}

/** 新手教學 on touch (使用者 2026-12-23：按鈕視覺指示): the task being taught, null when none is or it was just done. */
export function useTutTask(): (typeof TUTORIAL)[number]['id'] | null {
  return useStory((s) => (TOUCH && s.live.tutorial && !s.live.tutorial.done ? TUTORIAL[s.live.tutorial.i]?.id ?? null : null));
}

/** "Press this": a pulsing ring around the button it is put in, and a bubble pointing at it from `side`. */
export function TapHint({ text, side }: { text: string; side: 'left' | 'top' | 'bottom' }): ReactNode {
  return <span className={`tap-hint ${side}`} aria-hidden><b>{text}</b></span>;
}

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
 * a longer drag on the stick to run, and buttons for jump, crouch, use (left click) and interact (E). Rendered under the HUD so its
 * buttons, the hotbar and the minimap still take their own taps. `stickOnly` (phone camera): just the stick.
 */
export function TouchControls({ stickOnly = false }: { stickOnly?: boolean }): ReactNode {
  const api = useApi();
  const prompt = useGame((s) => s.interactPrompt);
  const held = useGame((s) => s.inventory[s.hotbarIndex]);
  const race = useStory((s) => !!s.live.race);
  const task = useTutTask();
  const stickBits = useRef(0);
  const stickId = useRef<number | null>(null);
  // Every finger but the stick's turns the view, each on its own (使用者 2027-01-02：同時移動和轉視角時，視角有時沒反應): with
  // room for only one, a palm or a second touch on the left took it and the right thumb did nothing.
  const looks = useRef(new Map<number, LookFinger>());
  const origin = useRef({ x: 0, y: 0 });
  const shift = useRef(0); // where #ui-root starts
  const [stick, setStick] = useState<{ ox: number; oy: number; dx: number; dy: number; run: boolean } | null>(null);
  const running = useRef(false);
  const [crouchLock, setCrouchLock] = useState(false);
  const crouch = useRef(false);
  crouch.current = crouchLock;

  const push = (): void => touchSetBits(stickBits.current | (crouchLock ? Action.Crouch : 0));
  useEffect(push);
  useEffect(() => () => touchSetBits(0), []);

  const dropStick = (): void => {
    stickId.current = null;
    stickBits.current = 0;
    running.current = false;
    setStick(null); // drawn again: `push` runs after that
    touchSetBits(crouch.current ? Action.Crouch : 0);
  };
  const startLook = (e: { pointerId: number; clientX: number; clientY: number }, button: boolean): void => {
    const x = e.clientX, y = e.clientY;
    looks.current.set(e.pointerId, { x, y, lastX: x, lastY: y, t: performance.now(), looking: false, tap: !button, button });
  };
  const moveLook = (e: { pointerId: number; clientX: number; clientY: number }): void => {
    const f = looks.current.get(e.pointerId);
    if (!f) return;
    const far = Math.hypot(e.clientX - f.x, e.clientY - f.y);
    if (far >= TAP_MOVE) f.tap = false;
    if (!f.looking) {
      if (far < (f.button ? LOOK_FROM_BUTTON : LOOK_FROM)) return;
      f.looking = true;
      if (f.button) { f.lastX = e.clientX; f.lastY = e.clientY; return; } // no jump by what it took to leave the button's tap
    }
    touchLook((e.clientX - f.lastX) * LOOK_GAIN, (e.clientY - f.lastY) * LOOK_GAIN);
    f.lastX = e.clientX;
    f.lastY = e.clientY;
  };
  // The lower right is mostly buttons: a drag that starts on one (or on anything else of the HUD) turns the view too.
  useEffect(() => {
    if (stickOnly) return;
    const down = (e: PointerEvent): void => {
      const at = e.target;
      if (e.pointerType === 'mouse' || !(at instanceof Element) || !at.closest('#ui-root') || at.closest('.touch-pad, input, textarea, [role="dialog"], .screen')) return;
      startLook(e, true);
    };
    const move = (e: PointerEvent): void => { if (looks.current.get(e.pointerId)?.button) moveLook(e); };
    const up = (e: PointerEvent): void => { if (looks.current.get(e.pointerId)?.button) looks.current.delete(e.pointerId); };
    // No finger left on the screen: whatever is still noted never told that it was lifted.
    const none = (e: TouchEvent): void => {
      if (e.touches.length) return;
      looks.current.clear();
      if (stickId.current !== null) dropStick();
    };
    window.addEventListener('touchend', none);
    window.addEventListener('touchcancel', none);
    window.addEventListener('pointerdown', down, true); // before the button, which keeps the event to itself
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      window.removeEventListener('touchend', none);
      window.removeEventListener('touchcancel', none);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, [stickOnly]);

  const onDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const leftSide = e.clientX < window.innerWidth * 0.45 && e.clientY > window.innerHeight * 0.35;
    if (leftSide && stickId.current === null) {
      const s = uiScale();
      stickId.current = e.pointerId;
      shift.current = safeSides().left;
      origin.current = { x: (e.clientX - shift.current) / s, y: e.clientY / s };
      setStick({ ox: origin.current.x, oy: origin.current.y, dx: 0, dy: 0, run: false });
    } else if (!stickOnly) startLook(e, false);
    else return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* already released */ }
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.pointerId === stickId.current) {
      const o = origin.current, s = uiScale();
      let dx = (e.clientX - shift.current) / s - o.x, dy = e.clientY / s - o.y;
      const len = Math.hypot(dx, dy);
      const edge = Math.min(e.clientX, e.clientY, window.innerWidth - e.clientX, window.innerHeight - e.clientY) < EDGE;
      const run = len > (running.current ? RUN_OFF : RUN_AT) || (edge && len > STICK_R * 0.75);
      if (run && !running.current) { try { navigator.vibrate?.(12); } catch { /* not supported */ } }
      running.current = run;
      if (len > STICK_R) { dx = (dx / len) * STICK_R; dy = (dy / len) * STICK_R; }
      setStick({ ox: o.x, oy: o.y, dx, dy, run });
      const x = dx / STICK_R, y = dy / STICK_R, m = Math.min(1, len / STICK_R);
      let bits = 0;
      if (m > DEAD) {
        if (y < -DEAD * 0.9) bits |= Action.Forward;
        if (y > DEAD * 0.9) bits |= Action.Back;
        if (x < -DEAD * 0.9) bits |= Action.Left;
        if (x > DEAD * 0.9) bits |= Action.Right;
        if (run) bits |= Action.Sprint;
      }
      stickBits.current = bits;
      push();
    } else moveLook(e);
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.pointerId === stickId.current) dropStick();
    const f = looks.current.get(e.pointerId);
    looks.current.delete(e.pointerId);
    if (e.type === 'pointerup' && f?.tap && performance.now() - f.t < TAP_MS) touchTap(e.clientX, e.clientY);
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
        <div className={`touch-stick${stick.run ? ' running' : ''}`} style={{ left: stick.ox, top: stick.oy }}>
          <span className="run-ring" style={{ width: RUN_AT * 2, height: RUN_AT * 2 }} />
          <i style={{ transform: `translate(${stick.dx}px, ${stick.dy}px)` }}>{stick.run && <Icon name="run" size={38} />}</i>
        </div>
      ) : (
        <div className={`touch-stick idle${task === 'walk' || task === 'run' ? ` teach ${task}` : ''}`}>
          {task === 'run' && <span className="run-ring" style={{ width: RUN_AT * 2, height: RUN_AT * 2 }} />}
          <i />
          {(task === 'walk' || task === 'run') && <><em><Icon name="point" size={46} /></em><b>{task === 'walk' ? '拖曳走動' : '拖到虛線圈外'}</b></>}
        </div>
      )}
      {!stickOnly && <div className={`touch-buttons${task ? ' teach' : ''}`}>
        <button type="button" className={`tb tb-jump${task === 'jump' ? ' target' : ''}`} aria-label="跳（Space）" {...holdHandlers(jump)}><Icon name="jump" size={46} />{task === 'jump' && <TapHint text="按這裡跳" side="top" />}</button>
        <button type="button" className={`tb tb-crouch${crouchLock ? ' on' : ''}`} aria-label="蹲下（Ctrl）" aria-pressed={crouchLock} {...press(() => setCrouchLock((v) => !v))}><Icon name="crouch" size={34} /></button>
        <button type="button" className={`tb tb-act${prompt ? ' ready' : ''}`} aria-label="互動（E）" {...press(() => api.interact())}><Icon name="point" size={34} /></button>
        <button type="button" className="tb tb-use" aria-label={race ? '使用道具 1' : held ? '使用手上的物品（左鍵）' : '出拳（左鍵）'} {...press(touchUse)}>
          <Icon name={race || held ? 'palm' : 'fist'} size={34} />
        </button>
      </div>}
    </>
  );
}

/**
 * The keyboard-only HUD key that stays on the screen as a button: F 出拳, once you have it. 背包、地圖、任務、暫停 are apps on the
 * phone (使用者 2026-12-22、2026-12-23); 對話 is for keyboards only (使用者 2026-12-30).
 */
export function TouchMenu({ strong }: { strong: boolean }): ReactNode {
  if (!strong) return null;
  return (
    <div className="touch-menu interactive">
      <button type="button" aria-label="出拳（F）" onClick={() => dispatch({ type: 'punch' })}><Icon name="fist" size={20} /><span>出拳</span></button>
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
