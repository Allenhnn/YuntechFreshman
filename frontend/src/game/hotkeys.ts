import { dispatch } from '../state/commands';
import { HOTBAR_SIZE } from '../state/items';
import { TESTER_AVAILABLE, TESTER_SPEEDS, actions, gameStore } from '../state/store';
import type { GameApi } from './session';
import type { Fullscreen } from '../input/fullscreen';
import type { PointerLock } from '../input/pointerLock';
import { runEscape } from '../ui/escape';
import { storyStore } from '../state/story';
import { storyEvents } from '../story/storyRuntime';

/**
 * UI hotkeys (not gameplay actions, which go through input.ts at the fixed step):
 *   Tab  背包     P  手機     M  小地圖 ⇄ 全螢幕     1–5／滾輪  快捷欄     E  互動（電梯）     G  導航開／關     Q  離開計時賽     X  結束導航
 *   Esc  關閉視窗；未鎖定滑鼠時暫停（鎖定時由 pointerlockchange 處理）；暫停中再按一下回到遊戲
 *   F  出拳（稱號「強者」才有）
 *   Enter  對話框（可輸入 /指令，/help 列出）
 * 測試員模式（開發版 ` 開關，或在對話框輸入 /tester）：`  開關     F  飛行     N  穿牆     + / -  速度倍率
 */
function testerKey(code: string): boolean {
  const t = gameStore.getState().tester;
  if (code === 'Backquote') {
    if (!TESTER_AVAILABLE) return false; // production: switch it on with /tester in the chat box
    actions.setTester({ enabled: !t.enabled });
    actions.toast(t.enabled ? '測試員模式：關閉' : '測試員模式：開啟（F 飛行、N 穿牆、+/- 速度）');
    return true;
  }
  if (!t.enabled) return false;
  switch (code) {
    case 'KeyF':
      actions.setTester({ fly: !t.fly, noclip: t.fly ? false : t.noclip });
      actions.toast(t.fly ? '飛行：關閉' : '飛行：開啟（Space 上升、C 下降）');
      return true;
    case 'KeyN':
      actions.setTester({ noclip: !t.noclip });
      actions.toast(t.noclip ? '穿牆：關閉（仍在飛行，按 F 落地）' : '穿牆：開啟（同時開啟飛行）');
      return true;
    case 'Equal':
    case 'NumpadAdd':
    case 'Minus':
    case 'NumpadSubtract': {
      const i = TESTER_SPEEDS.indexOf(t.speed as (typeof TESTER_SPEEDS)[number]);
      const up = code === 'Equal' || code === 'NumpadAdd';
      const speed = TESTER_SPEEDS[Math.max(0, Math.min(TESTER_SPEEDS.length - 1, i + (up ? 1 : -1)))]!;
      actions.setTester({ speed });
      actions.toast(`速度 ×${speed}`);
      return true;
    }
  }
  return false;
}

export function installHotkeys(api: GameApi, lock: PointerLock, fullscreen: Fullscreen): () => void {
  const onKeyDown = (e: KeyboardEvent): void => {
    const s = gameStore.getState();
    // Pause menu: Esc steps back out of 操作介紹 / 設定, then returns to the game.
    if (s.phase === 'paused' && e.code === 'Escape' && !e.repeat && !e.isComposing) {
      if (s.menuPanel !== 'root') actions.setMenuPanel('root');
      else api.resumeByEsc();
      return;
    }
    if (s.phase !== 'playing' || e.repeat) return;
    // Typing in a field (map search) is not a hotkey.
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (s.modal === 'none' && testerKey(e.code)) return;
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && s.modal === 'none' && s.mapMode === 'mini') {
      e.preventDefault(); // the chat input mounts focused; this Enter must not reach it
      api.openModal('chat');
      return;
    }
    switch (e.code) {
      case 'Tab':
        e.preventDefault();
        api.toggleModal('inventory');
        return;
      case 'KeyP':
        api.toggleModal('phone');
        return;
      case 'KeyM':
        api.toggleMap();
        return;
      case 'KeyJ':
        if (s.sport) return; // no quest log mid-game
        api.toggleModal('quests');
        return;
      case 'KeyG':
        // G toggles navigation: off when it is on, else toward the current objective.
        if (s.modal !== 'none') return;
        if (s.nav) api.stopNav();
        else dispatch({ type: 'storyGuide' });
        return;
      case 'KeyX':
        if (s.nav && s.modal === 'none' && s.mapMode === 'mini') api.stopNav();
        return;
      case 'KeyF':
        dispatch({ type: 'punch' }); // 強者 only
        return;
      case 'KeyQ':
        if (s.race) api.leaveRace();
        else if (s.sport) api.leaveSport();
        return;
      case 'KeyE':
        api.interact();
        return;
      case 'Escape':
        // Innermost first: a story scene is finished with its buttons (a mini-game's 離開 takes
        // Esc); then a window's own back step (chat thread → app → phone home), the window, the
        // full map; pausing is last.
        if (s.modal === 'story') { runEscape(); return; }
        if (s.modal !== 'none' && runEscape()) return;
        if (s.modal !== 'none') api.closeModalByEsc();
        else if (s.mapMode === 'full') api.toggleMap();
        // Normally Esc also frees a captured mouse, which pauses by itself; kept for the game in fullscreen it does not.
        else if (!lock.isLocked() || fullscreen.keepsEsc()) api.pause();
        return;
    }
    if (e.code.startsWith('Digit') && s.modal !== 'story' && s.modal !== 'camera') { // story games and the phone camera use the number keys
      const n = Number(e.code.slice(5));
      // 路跑: 1 and 2 use the two race item slots.
      if (storyStore.getState().live.race) { if (s.modal === 'none' && (n === 1 || n === 2)) storyEvents.raceSlot(n - 1); return; }
      if (n >= 1 && n <= HOTBAR_SIZE) api.selectHotbar(n - 1);
    }
  };
  // Mouse wheel: down = next hotbar slot, up = the one before, round the ends. One step at once when the wheel
  // starts turning, then one per WHEEL_STEP: a notched wheel moves slot by slot, a trackpad swipe does not race.
  const WHEEL_STEP = 100, WHEEL_GAP = 90, WHEEL_REST = 220;
  let turned = 0, lastWheel = -Infinity, lastStep = -Infinity;
  const onWheel = (e: WheelEvent): void => {
    const s = gameStore.getState();
    if (s.phase !== 'playing' || s.modal !== 'none' || s.mapMode !== 'mini' || s.sport || e.ctrlKey || storyStore.getState().live.race) return;
    const d = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 100 : 1);
    if (!d) return;
    const now = performance.now();
    const fresh = now - lastWheel > WHEEL_REST || Math.sign(d) !== Math.sign(turned);
    lastWheel = now;
    turned = fresh ? Math.sign(d) * Math.max(WHEEL_STEP, Math.abs(d)) : turned + d;
    if (Math.abs(turned) < WHEEL_STEP || (!fresh && now - lastStep < WHEEL_GAP)) return;
    turned = Math.sign(d) * 1e-6; // spent, but the direction is kept
    lastStep = now;
    api.selectHotbar((s.hotbarIndex + (d > 0 ? 1 : HOTBAR_SIZE - 1)) % HOTBAR_SIZE);
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('wheel', onWheel, { passive: true });
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('wheel', onWheel);
  };
}
