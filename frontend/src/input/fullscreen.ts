import { IOS } from './touchBridge';

/**
 * 進遊戲就全螢幕（使用者 2026-12-22）. Browsers only allow it from a click or key press and always leave the player a way
 * out, so "forced" means: asked for on every way into the game, and again at the next click or key if it was left
 * while playing. Where Chrome / Edge allow it, Esc is kept for the game (closes windows, pauses); holding Esc leaves.
 * iPhone and iPad: never asked for. iPhones have none for pages, and on iPads the system ends it at every downward
 * swipe and cancels the touch (WebKit's own gesture, which a page can't stop), so the stick and the view kept dropping
 * out of it (使用者 2026-12-25). There the whole screen comes from the home-screen icon (installGuide.tsx).
 */
export interface Fullscreen {
  /** Call straight from a click / key press; resolves once it is on, or at once where it can't be. True when it just went on. */
  enter(): Promise<boolean>;
  exit(): void;
  /** Esc reaches the game instead of ending fullscreen (and the pointer lock). */
  keepsEsc(): boolean;
  dispose(): void;
}

type Prefixed<T> = T & { webkitRequestFullscreen?: () => Promise<void> | void; webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
interface KeyboardLock { lock?(keys: string[]): Promise<void>; unlock?(): void }

/** Refused this often in a row (an embedded page, a policy): stop asking. */
const GIVE_UP = 3;
/** Some embedded browsers never answer: the game goes on without after this long (ms). */
const PATIENCE = 1500;

/** `wanted`: whether the game is being played, so fullscreen should come back by itself. */
export function createFullscreen(wanted: () => boolean): Fullscreen {
  const doc = document as Prefixed<Document>, root = document.documentElement as Prefixed<HTMLElement>;
  const keyboard = (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard;
  const isOn = (): boolean => !!(document.fullscreenElement ?? doc.webkitFullscreenElement);
  let refused = 0, escKept = false;
  let asking: Promise<boolean> | null = null;

  const ask = async (): Promise<boolean> => {
    try {
      const going = root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : Promise.resolve(root.webkitRequestFullscreen!());
      await Promise.race([going, new Promise((_, no) => window.setTimeout(() => no(new Error('no answer')), PATIENCE))]);
      refused = 0;
    } catch {
      refused++;
      return false;
    }
    try {
      await keyboard?.lock?.(['Escape']);
      escKept = !!keyboard?.lock;
    } catch { escKept = false; }
    // Phones play on their side only (使用者 2026-12-22): Android holds it there while in fullscreen; elsewhere TurnPhone asks.
    if (root.classList.contains('ui-phone')) void (screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> } | undefined)?.lock?.('landscape').catch(() => undefined);
    return true;
  };
  const enter = (): Promise<boolean> => {
    if (asking) return asking;
    if (IOS || isOn() || refused >= GIVE_UP || !(root.requestFullscreen ?? root.webkitRequestFullscreen)) return Promise.resolve(false);
    asking = ask().finally(() => { asking = null; });
    return asking;
  };

  const onChange = (): void => {
    if (isOn()) { refused = 0; return; }
    escKept = false;
    keyboard?.unlock?.();
  };
  /** Left while playing: back at the next press. Esc itself (and the browser's own F11) never counts. */
  const onPress = (e: Event): void => {
    if (e instanceof PointerEvent && e.type === 'pointerup' && e.pointerType !== 'touch') return;
    if (e instanceof KeyboardEvent && (e.key === 'Escape' || e.key === 'F11' || e.metaKey || e.ctrlKey || e.altKey || e.repeat)) return;
    if (wanted() && !isOn()) void enter();
  };
  document.addEventListener('fullscreenchange', onChange);
  document.addEventListener('webkitfullscreenchange', onChange);
  // `click`, not `pointerdown`: on touch screens only a lifted finger counts as a press that may ask. A drag on the stick
  // or the view never clicks, so its end asks too (Android: the back swipe from the edge leaves fullscreen).
  window.addEventListener('click', onPress, true);
  window.addEventListener('pointerup', onPress, true);
  window.addEventListener('keydown', onPress, true);

  return {
    enter,
    exit() {
      if (!isOn()) return;
      if (document.exitFullscreen) void document.exitFullscreen().catch(() => undefined);
      else doc.webkitExitFullscreen?.();
    },
    keepsEsc: () => escKept && isOn(),
    dispose() {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
      window.removeEventListener('click', onPress, true);
      window.removeEventListener('pointerup', onPress, true);
      window.removeEventListener('keydown', onPress, true);
    },
  };
}
