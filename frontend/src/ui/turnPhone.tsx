import { useEffect, useState, type ReactNode } from 'react';
import { gameStore } from '../state/store';
import { useApi } from './api';

const upright = (): boolean => {
  const c = document.documentElement.classList;
  return c.contains('ui-phone') && c.contains('ui-portrait');
};

type Lockable = ScreenOrientation & { lock?: (to: string) => Promise<void> };

/**
 * 手機要橫向才能玩（使用者 2026-12-22）: covers the lobby and the game while a phone is held upright; tablets play
 * either way. A game in progress is paused meanwhile. Android can be turned from here (fullscreen, then the
 * orientation lock); iPhones have no such thing, so the player turns the phone.
 */
export function TurnPhone(): ReactNode {
  const api = useApi();
  const [show, setShow] = useState(upright);
  useEffect(() => {
    const watch = new MutationObserver(() => setShow(upright())); // uiScale.ts keeps the classes
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    const s = gameStore.getState();
    if (show && s.phase === 'playing' && s.modal === 'none') api.pause(); // a story scene keeps its state: not paused
  }, [show, api]);
  if (!show) return null;
  const root = document.documentElement, orientation = screen.orientation as Lockable | undefined;
  const canTurn = !!root.requestFullscreen && !!orientation?.lock;
  const turn = async (): Promise<void> => {
    try {
      if (!document.fullscreenElement) await root.requestFullscreen({ navigationUI: 'hide' });
      await orientation!.lock!('landscape');
    } catch { /* refused: the player turns the phone */ }
  };
  return (
    <div className="turn-phone" role="alertdialog" aria-modal="true" aria-labelledby="turn-title" aria-describedby="turn-how">
      <div className="turn-picture" aria-hidden="true"><i /></div>
      <h2 id="turn-title">請把手機轉成橫向</h2>
      <p id="turn-how">橫向才能進行遊戲。<br />轉了沒反應的話，iPhone 請關閉「直向鎖定」，Android 請開啟「自動旋轉」。</p>
      {canTurn && <button type="button" className="btn primary" onClick={() => void turn()}>幫我轉成橫向</button>}
    </div>
  );
}
