import type { AudioBus } from '../audio/audio';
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
  cameraLook(dx: number, dy: number): void;
  /** Opens the phone on its album. */
  openAlbum(): void;
  elevatorTo(level: string): void;
  closeModal(): void;
  /** Esc on an open window: closes it without taking the mouse back (see closeModal). */
  closeModalByEsc(): void;
  /** Esc on the pause menu: back to the game (the mouse comes back with a click, as above). */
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
  navigateTo(x: number, z: number, name: string): void;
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
}

export function createSession(lock: PointerLock, audio: AudioBus): GameApi {
  const get = gameStore.getState;
  /** Set while we release the lock on purpose (opening a modal) so the unlock doesn't pause. */
  let expectUnlock = false;
  /** When the game last paused (performance.now()). */
  let pausedAt = -Infinity;

  const acquire = async (): Promise<void> => {
    if (get().lookMode === 'drag') return;
    const result = await lock.request();
    if (result === 'unsupported') {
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
    void acquire();
  };

  const closeModal = (byEsc = false): void => {
    if (get().modal === 'none') return;
    actions.setModal('none');
    audio.play('close');
    // Tab / P / clicks take the mouse back at once. Esc doesn't try: the browser treats that same
    // Esc as "leave pointer lock", so a lock taken here is dropped again and the game would pause.
    // One Esc closes the window; the next one pauses. A click on the screen takes the mouse back.
    if (byEsc) {
      if (get().lookMode !== 'drag') actions.setNeedsRelock(true);
    } else void acquire();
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
      if (get().lookMode !== 'drag') actions.setNeedsRelock(true);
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
    closeModalByEsc: () => closeModal(true),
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
        actions.toast(`買了 ${ITEMS[id].name}，放進背包了`);
        audio.play('coin');
        storyEvents.buy(get().shop?.menu);
      }
    },
    navigateTo(x, z, name) {
      if (get().phase !== 'playing') return;
      audio.play('click');
      dispatch({ type: 'navigate', x, z, name });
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
  };
}
