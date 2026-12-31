import type { AudioBus } from '../audio/audio';
import type { Fullscreen } from '../input/fullscreen';
import type { PointerLock } from '../input/pointerLock';
import { dispatch } from '../state/commands';
import { actions, gameStore, type Modal } from '../state/store';
import type { Settings } from '../state/settings';
import { ITEMS, type ItemId } from '../state/items';
import { storyEvents } from '../story/storyRuntime';

/**
 * Everything the React UI is allowed to do. Methods that need a user gesture (pointer lock,
 * audio unlock) run synchronously inside the click / keydown handler that calls them.
 */
export interface GameApi {
  /** Starts over: wipes any saved progress. */
  startGame(): void;
  /** Resumes the progress saved in this browser. */
  continueGame(): void;
  resume(): void;
  pause(): void;
  quitToMenu(): void;
  toggleModal(modal: Exclude<Modal, 'none'>): void;
  /** E key: use the nearest interactable, if any. */
  interact(): void;
  /** Opens a modal from game code (e.g. the elevator menu after an interaction). */
  openModal(modal: Exclude<Modal, 'none'>): void;
  /** Phone camera mode (first person, phone held up). */
  openCamera(): void;
  takePhoto(): void;
  /** Quits the ball game in progress (Q). */
  leaveSport(): void;
  flipCamera(): void;
  setCameraZoom(zoom: number): void;
  cameraLook(dx: number, dy: number): void;
  /** Opens the phone on its album. */
  openAlbum(): void;
  elevatorTo(level: string): void;
  closeModal(): void;
  /** Esc on an open window: closes it; the mouse comes back once the key is up (see acquire). */
  closeModalByEsc(): void;
  /** Esc on the pause menu: back to the game (the mouse as above, else with the next key or click). */
  resumeByEsc(): void;
  toggleMap(): void;
  selectHotbar(index: number): void;
  clickSlot(index: number): void;
  /** Drag and drop in the inventory. */
  moveSlot(from: number, to: number): void;
  useItem(slot: number): void;
  /** Takes the item out to look at (in hand, turned with the mouse); its use is offered there. */
  inspectItem(slot: number): void;
  /** Starts navigation to a map place; closes the full map. */
  /** `y`: the goal's floor, when it is not the ground. */
  navigateTo(x: number, z: number, name: string, y?: number): void;
  /** Ends navigation (button or X). */
  stopNav(): void;
  /** Quits the track time trial (button or Q). */
  leaveRace(): void;
  /** Cafeteria stall purchase. */
  buy(id: ItemId, price: number): void;
  respawn(): void;
  updateSettings(patch: Partial<Settings>): void;
  /** Canvas click while playing without pointer lock. */
  relock(): void;
  click(): void;
  /** A character speaks this line aloud (nonsense syllables in their voice); cuts off the line before. */
  say(who: string, text: string, volume?: number, /** 2 = half as fast. */ pace?: number): void;
  /** 大風吹's punishment: `who` sings; the returned function stops them. */
  sing(who: string): () => void;
  /** 考試第三次被抓：the jump scare's sound. */
  scare(): void;
  /** 打哈欠的聲音. */
  yawn(): void;
  /** 換天轉場的鬧鐘. */
  alarm(): void;
  /** The phone vibrates. */
  buzz(): void;
  /** 上課撐住別睡：a dream cloud popping, the bell. */
  awake(what: 'pop' | 'bell'): void;
  /** Stops whoever is speaking. */
  hush(): void;
}

export function createSession(lock: PointerLock, audio: AudioBus, fullscreen: Fullscreen): GameApi {
  const get = gameStore.getState;
  /** Set while we release the lock on purpose (opening a modal) so the unlock doesn't pause. */
  let expectUnlock = false;
  /** When the game last paused (performance.now()). */
  let pausedAt = -Infinity;

  /** Playing with nothing open, so the mouse belongs to the camera, but it is not locked. */
  const wantsLock = (): boolean => {
    const s = get();
    return s.phase === 'playing' && s.modal === 'none' && s.mapMode === 'mini' && s.lookMode !== 'drag' && !lock.isLocked();
  };
  // Esc closes windows, but to the browser it also means "leave pointer lock": a lock taken while the key is
  // down is dropped again (and would pause the game). So after an Esc the lock waits until the key is up.
  const ESC_SETTLE = 80;
  let escHeld = false;
  let escAt = -Infinity;
  let regainRun = 0;
  /** When a lock was last taken back after an Esc: losing it at once is still that Esc, not a new one. */
  let regainedAt = -Infinity;
  const regain = async (): Promise<void> => {
    const run = ++regainRun;
    // The browser may refuse for about a second after the mouse was let go: a few tries, then the hint.
    for (const wait of [ESC_SETTLE, 200, 500, 700]) {
      await new Promise((r) => window.setTimeout(r, wait));
      while (escHeld && performance.now() - escAt < 1500) await new Promise((r) => window.setTimeout(r, 40));
      if (run !== regainRun || !wantsLock()) return;
      if (await lock.request() === 'locked') { regainedAt = performance.now(); return; }
      if (run !== regainRun || !wantsLock()) return;
      actions.setNeedsRelock(true);
    }
  };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') { escHeld = true; escAt = performance.now(); return; }
    // Still without the mouse (the browser wanted a gesture): any game key is one, no click needed.
    if (!get().needsRelock || e.metaKey || e.ctrlKey || e.altKey) return;
    window.setTimeout(() => { if (get().needsRelock && wantsLock()) void lock.request(); }, 0); // after the hotkeys: the key may open a window
  }, true);
  window.addEventListener('keyup', (e) => { if (e.code === 'Escape') escHeld = false; }, true);
  window.addEventListener('blur', () => { escHeld = false; });

  /** `early`: right after fullscreen went on, when a refusal does not mean the mouse can't be captured here. */
  const acquire = async (early = false): Promise<void> => {
    if (get().lookMode === 'drag') return;
    if (escHeld) { void regain(); return; }
    regainRun++;
    const result = await lock.request();
    if (result === 'unsupported' && early) {
      if (get().phase === 'playing' && get().modal === 'none') actions.setNeedsRelock(true); // the next press captures it
    } else if (result === 'unsupported') {
      actions.setLookMode('drag');
      actions.setNeedsRelock(false);
      actions.toast('此環境無法鎖定滑鼠：按住左鍵拖曳旋轉視角，Esc 暫停');
    } else if (result === 'cooldown') {
      if (get().phase === 'playing' && get().modal === 'none') actions.setNeedsRelock(true);
      else actions.setMenuHint('瀏覽器需要約 1 秒冷卻，請稍候再點一次');
    }
  };

  lock.onChange((locked) => {
    if (locked) {
      actions.setNeedsRelock(false);
      if (get().phase !== 'playing') actions.setPhase('playing');
      // A lock that lands after a window opened (closing one modal and the story opening the next in
      // the same moment) is handed straight back: windows use the mouse, and Esc must not pause there.
      if (get().modal !== 'none') {
        expectUnlock = true;
        lock.release();
      }
      return;
    }
    if (expectUnlock) {
      expectUnlock = false;
      return;
    }
    if (performance.now() - regainedAt < 350 && get().phase === 'playing') {
      regainedAt = -Infinity;
      void regain();
      return;
    }
    // A story scene (mini-game, dialog) is never paused from under itself: it would unmount and
    // lose its state, leaving the story waiting on a scene that is gone.
    if (get().modal === 'story') return;
    // Esc while locked: the browser releases the lock and swallows the key, so pause here.
    if (get().phase === 'playing') {
      actions.setPhase('paused');
      pausedAt = performance.now();
      audio.play('close');
    }
  });

  const enterPlaying = (): void => {
    audio.unlock();
    audio.play('click');
    actions.setMenuHint('');
    actions.setPhase('playing');
    // 進遊戲一律全螢幕：first, straight from the click; the mouse is captured once the screen has settled.
    void fullscreen.enter().then((went) => { if (get().phase === 'playing' && get().modal === 'none') void acquire(went); });
  };

  const closeModal = (): void => {
    if (get().modal === 'none') return;
    actions.setModal('none');
    audio.play('close');
    // Takes the mouse back: at once after Tab / P / a click, when the key is up after Esc.
    void acquire();
  };

  const toggleMap = (): void => {
    if (get().phase !== 'playing' || get().modal !== 'none') return;
    actions.toggleMap();
    const full = get().mapMode === 'full';
    audio.play(full ? 'open' : 'close');
    // The full map is interactive (zoom, pan, teleport): free the mouse while it is open.
    if (full && lock.isLocked()) {
      expectUnlock = true;
      lock.release();
    } else if (!full) {
      void acquire();
    }
  };

  return {
    startGame() {
      actions.resetProgress();
      dispatch({ type: 'newGame' });
      enterPlaying();
    },
    continueGame() {
      dispatch({ type: 'loadSave' });
      enterPlaying();
    },
    resume: enterPlaying,
    resumeByEsc() {
      if (get().phase !== 'paused') return;
      // The Esc that left the pointer lock (and paused) can reach the page too: not a second press.
      if (performance.now() - pausedAt < 300) return;
      audio.play('click');
      actions.setMenuHint('');
      actions.setPhase('playing');
      void acquire();
    },
    pause() {
      if (get().phase !== 'playing' || get().modal === 'story') return;
      lock.release();
      actions.setPhase('paused');
      pausedAt = performance.now();
      audio.play('close');
    },
    quitToMenu() {
      audio.play('click');
      lock.release();
      fullscreen.exit();
      actions.setPhase('menu');
      dispatch({ type: 'toStart' });
    },
    toggleModal(modal) {
      if (get().phase !== 'playing' || get().modal === 'story') return; // a story scene must be finished
      if (get().modal === modal) {
        closeModal();
        return;
      }
      if (modal === 'phone') actions.setPhonePage('home'); // the phone opens on its home screen
      actions.setModal(modal);
      audio.play('open');
      if (lock.isLocked()) {
        expectUnlock = true;
        lock.release();
      }
    },
    closeModal: () => closeModal(),
    closeModalByEsc: () => closeModal(),
    interact() {
      if (get().phase === 'playing' && get().modal === 'none' && get().interactPrompt) dispatch({ type: 'interact' });
    },
    openCamera() {
      if (get().phase !== 'playing') return;
      actions.setModal('camera');
      audio.play('open');
      if (lock.isLocked()) {
        expectUnlock = true;
        lock.release();
      }
    },
    leaveSport() {
      dispatch({ type: 'leaveSport' });
    },
    takePhoto() {
      if (get().modal === 'camera') dispatch({ type: 'photo' });
    },
    flipCamera() {
      actions.setCameraSelfie(!get().cameraSelfie);
      audio.play('click', 0.6);
    },
    setCameraZoom(zoom) {
      if (get().cameraZoom === zoom) return;
      actions.setCameraZoom(zoom);
      audio.play('click', 0.5);
    },
    cameraLook(dx, dy) {
      if (get().modal === 'camera') dispatch({ type: 'cameraLook', dx, dy });
    },
    openAlbum() {
      actions.setPhonePage('album');
      actions.setModal('phone');
      audio.play('open');
    },
    openModal(modal) {
      if (get().phase !== 'playing' || get().modal === modal) return;
      actions.setModal(modal);
      audio.play('open');
      if (lock.isLocked()) {
        expectUnlock = true;
        lock.release();
      }
    },
    elevatorTo(level) {
      const menu = get().elevator;
      if (!menu) return;
      audio.play('click');
      dispatch({ type: 'elevatorTo', building: menu.building, level });
      closeModal();
    },
    toggleMap,
    selectHotbar(index) {
      actions.selectHotbar(index);
      audio.play('click', 0.6);
    },
    clickSlot(index) {
      actions.clickSlot(index);
      audio.play('click', 0.6);
    },
    moveSlot(from, to) {
      actions.moveSlot(from, to);
      audio.play('click', 0.6);
    },
    buy(id, price) {
      const problem = actions.buy(id, price);
      if (problem) {
        actions.toast(problem);
        audio.play('close');
      } else {
        actions.toast(id === 'coopProof' ? '入股成功！入會證明已放進背包' : `買了 ${ITEMS[id].name}，放進背包了`);
        audio.play('coin');
        storyEvents.buy(get().shop?.menu, id);
      }
    },
    navigateTo(x, z, name, y) {
      if (get().phase !== 'playing') return;
      audio.play('click');
      dispatch({ type: 'navigate', x, z, name, ...(y === undefined ? {} : { y }) });
      if (get().mapMode === 'full') toggleMap();
    },
    stopNav() {
      if (!get().nav) return;
      audio.play('close');
      dispatch({ type: 'stopNav' });
    },
    leaveRace() {
      if (get().race) {
        audio.play('close');
        dispatch({ type: 'leaveRace' });
      }
    },
    inspectItem(slot) {
      const id = get().inventory[slot]?.id;
      if (!id || get().phase !== 'playing') return;
      const fromInventory = get().modal === 'inventory';
      actions.setModal('inspect');
      actions.setInspect({ slot, id, fromInventory });
      audio.play('open');
      if (lock.isLocked()) {
        expectUnlock = true;
        lock.release();
      }
    },
    useItem(slot) {
      dispatch({ type: 'useItem', slot });
    },
    respawn() {
      dispatch({ type: 'respawn' });
      closeModal();
    },
    updateSettings(patch) {
      actions.updateSettings(patch);
    },
    relock() {
      const s = get();
      if (s.phase === 'playing' && s.modal === 'none' && s.mapMode === 'mini' && !lock.isLocked()) void acquire();
    },
    click() {
      audio.unlock();
      audio.play('click');
    },
    say(who, text, volume, pace) { audio.babble?.say(who, text, volume, pace); },
    sing(who) { return audio.sing(who); },
    scare() { audio.scare(); },
    yawn() { audio.yawn(); },
    alarm() { audio.play('alarm'); },
    buzz() { audio.play('buzz'); },
    awake(what) {
      if (what === 'bell') audio.play('bell');
      else audio.play('click', 0.7);
    },
    hush() { audio.babble?.hush(); },
  };
}
