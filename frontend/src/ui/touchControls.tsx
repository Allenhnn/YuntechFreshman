import { useEffect, useRef, useState, type ReactNode, type PointerEvent as RPointerEvent } from 'react';
import { useGame } from '../state/store';
import { useApi } from './api';
import { addTouchLook, pressKey, releaseAllKeys, releaseKey, tapKey } from '../input/touch';

/**
 * On-screen controls for phones and tablets (only mounted on touch devices):
 *  - left: a joystick that appears where your thumb lands (W A S D; push to the rim to sprint);
 *  - anywhere else: drag to look around;
 *  - right: jump, interact (E), crouch toggle, and what the moment needs — use the held item, leave the
 *    race / game (Q), the 3v3 game's shoot (J, hold), pass (K) and call (Y), the other ball games' hit (Space);
 *  - top: bag (Tab), phone (P), map (M), quests (J), navigation (G), chat (Enter), pause.
 * Every button presses the same key the keyboard would, so all the game's key handlers just work.
 */
/** Keep getting a finger's moves when it slides off the element (never fatal: some pointers cannot be captured). */
const capture = (e: { currentTarget: EventTarget; pointerId: number }): void => {
  try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* not capturable */ }
};
const DEAD = 0.32;
const SPRINT = 0.92;
const RADIUS = 56; // joystick travel (px)
const LOOK_GAIN = 1.9;

export function TouchControls(): ReactNode {
  const api = useApi();
  const modal = useGame((s) => s.modal);
  const mapMode = useGame((s) => s.mapMode);
  const sportHud = useGame((s) => s.sport);
  // The 3v3 game uses J / K / Y; the other ball games swing with Space.
  const sport = sportHud ? (sportHud.title.includes('3v3') ? 'basketball' : 'ball') : null;
  const race = useGame((s) => s.race);
  const slot = useGame((s) => s.inventory[s.hotbarIndex]);
  const hotbarIndex = useGame((s) => s.hotbarIndex);
  const [stick, setStick] = useState<{ ox: number; oy: number; x: number; y: number } | null>(null);
  const [crouch, setCrouch] = useState(false);
  const stickId = useRef<number | null>(null);
  const lookId = useRef<{ id: number; x: number; y: number } | null>(null);
  const stickKeys = useRef(new Set<string>());

  // Leaving play (a window opens, the game pauses) drops every key the controls were holding.
  const active = modal === 'none';
  useEffect(() => {
    if (!active) { releaseAllKeys(); stickKeys.current.clear(); setStick(null); stickId.current = null; lookId.current = null; setCrouch(false); }
  }, [active]);
  useEffect(() => () => releaseAllKeys(), []);

  const setStickKeys = (want: Set<string>): void => {
    for (const k of stickKeys.current) if (!want.has(k)) releaseKey(k);
    for (const k of want) if (!stickKeys.current.has(k)) pressKey(k);
    stickKeys.current = want;
  };
  const onDown = (e: RPointerEvent<HTMLDivElement>): void => {
    if (!active) return;
    const left = e.clientX < window.innerWidth * 0.42 && e.clientY > window.innerHeight * 0.35;
    capture(e);
    if (left && stickId.current === null) {
      stickId.current = e.pointerId;
      setStick({ ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
    } else if (!lookId.current) {
      lookId.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>): void => {
    if (e.pointerId === stickId.current && stick) {
      let dx = e.clientX - stick.ox, dy = e.clientY - stick.oy;
      const len = Math.hypot(dx, dy);
      if (len > RADIUS) { dx *= RADIUS / len; dy *= RADIUS / len; }
      const nx = dx / RADIUS, ny = dy / RADIUS, mag = Math.min(1, len / RADIUS);
      setStick({ ...stick, x: dx, y: dy });
      const want = new Set<string>();
      if (ny < -DEAD) want.add('KeyW');
      if (ny > DEAD) want.add('KeyS');
      if (nx < -DEAD) want.add('KeyA');
      if (nx > DEAD) want.add('KeyD');
      if (mag > SPRINT && want.size) want.add('ShiftLeft');
      setStickKeys(want);
    } else if (lookId.current && e.pointerId === lookId.current.id) {
      addTouchLook((e.clientX - lookId.current.x) * LOOK_GAIN, (e.clientY - lookId.current.y) * LOOK_GAIN);
      lookId.current = { ...lookId.current, x: e.clientX, y: e.clientY };
    }
  };
  const onUp = (e: RPointerEvent<HTMLDivElement>): void => {
    if (e.pointerId === stickId.current) { stickId.current = null; setStick(null); setStickKeys(new Set()); }
    if (lookId.current && e.pointerId === lookId.current.id) lookId.current = null;
  };

  /** A button that holds its key while pressed. */
  const Hold = ({ code, label, cls = '' }: { code: string; label: ReactNode; cls?: string }): ReactNode => (
    <button
      type="button"
      className={`tc-btn ${cls}`}
      onPointerDown={(e) => { e.stopPropagation(); capture(e); pressKey(code); }}
      onPointerUp={(e) => { e.stopPropagation(); releaseKey(code); }}
      onPointerCancel={() => releaseKey(code)}
      onContextMenu={(e) => e.preventDefault()}
    >{label}</button>
  );
  /** A button that taps its key once. */
  const Tap = ({ code, label, cls = '', onTap }: { code?: string; label: ReactNode; cls?: string; onTap?: () => void }): ReactNode => (
    <button
      type="button"
      className={`tc-btn ${cls}`}
      onPointerDown={(e) => { e.stopPropagation(); if (onTap) onTap(); else if (code) tapKey(code); }}
      onContextMenu={(e) => e.preventDefault()}
    >{label}</button>
  );

  // Windows with their own close button (bag, shop, quests…) get the whole screen; the phone has none, so the
  // top bar stays (📱 shuts it). Story scenes, the camera and the chat box have their own controls.
  if (modal !== 'none' && modal !== 'phone') return null;
  const ballGame = sport === 'ball';
  return (
    <div className="touch-ui">
      {active && mapMode === 'mini' && (
        <div className="tc-pad" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          {stick ? (
            <div className="tc-stick" style={{ left: stick.ox, top: stick.oy }}>
              <i style={{ transform: `translate(${stick.x}px, ${stick.y}px)` }} />
            </div>
          ) : <div className="tc-stick idle"><i /></div>}
        </div>
      )}
      <div className="tc-top">
        <Tap code="Tab" label="🎒" cls="sm" />
        <Tap code="KeyP" label="📱" cls="sm" />
        <Tap code="KeyM" label="🗺️" cls="sm" />
        {!sport && <Tap code="KeyJ" label="📋" cls="sm" />}
        <Tap code="KeyG" label="🧭" cls="sm" />
        <Tap code="Enter" label="💬" cls="sm" />
        <Tap label="⏸" cls="sm" onTap={() => api.pause()} />
      </div>
      {active && mapMode === 'mini' && (
        // Right-thumb arc around the jump button (slots s1–s7 in ui.css): jump in the corner, interact and
        // crouch next to it, the held item above, then whatever the moment needs further out.
        <div className="tc-actions">
          {ballGame ? <Hold code="Space" label={<><b>⎵</b>擊球</>} cls="big shoot s-main" />
            : sport === 'basketball' ? <Hold code="KeyJ" label={<><b>J</b>投籃</>} cls="big shoot s-main" />
              : <Hold code="Space" label={<><b>⤒</b>跳</>} cls="big s-main" />}
          <Tap code="KeyE" label={<><b>E</b>互動</>} cls="s1" />
          {sport === 'basketball' ? <Tap code="KeyK" label={<><b>K</b>傳球</>} cls="s2" />
            : <Tap label={<><b>⇩</b>{crouch ? '站起' : '蹲下'}</>} cls={`s2${crouch ? ' on' : ''}`} onTap={() => { if (crouch) releaseKey('ControlLeft'); else pressKey('ControlLeft'); setCrouch(!crouch); }} />}
          {sport === 'basketball' && <Tap code="KeyY" label={<><b>Y</b>要球</>} cls="s3" />}
          {!sport && slot && <Tap label={<><b>{hotbarIndex + 1}</b>使用</>} cls="s3" onTap={() => api.useItem(hotbarIndex)} />}
          {(race || sport) && <Tap code="KeyQ" label="離開" cls="exit s4" />}
        </div>
      )}
    </div>
  );
}
