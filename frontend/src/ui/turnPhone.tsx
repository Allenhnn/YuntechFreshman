import { useEffect, useState, type ReactNode } from 'react';
import { gameStore } from '../state/store';
import { IOS } from '../input/touchBridge';
import { useApi } from './api';
import { IN_APP, IN_LINE } from './installGuide';

const upright = (): boolean => {
  const c = document.documentElement.classList;
  return c.contains('ui-phone') && c.contains('ui-portrait');
};

type Lockable = ScreenOrientation & { lock?: (to: string) => Promise<void> };

/** This page in the phone's own browser, where the app around it lets a page ask for that; null: only its menu can. */
function outsideUrl(): string | null {
  const here = new URL(location.href);
  if (IN_LINE) { here.searchParams.set('openExternalBrowser', '1'); return here.href; }
  if (IN_APP && !IOS) return `intent://${here.host}${here.pathname}${here.search}#Intent;scheme=${here.protocol.slice(0, -1)};action=android.intent.action.VIEW;end`;
  return null;
}

/** 轉不了時改用外部瀏覽器（使用者 2027-01-01）: shown to everyone, as not every app's browser can be told apart. */
function OutsideTip(): ReactNode {
  const api = useApi();
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no');
  const url = outsideUrl();
  const copy = async (): Promise<void> => {
    api.click();
    try { await navigator.clipboard.writeText(location.origin); setCopied('yes'); } catch { setCopied('failed'); }
  };
  return (
    <div className="turn-outside">
      <b>{IN_APP ? '這個 App 裡可能轉不了' : '還是轉不過來？'}</b>
      <div>
        <p>{IN_APP ? '' : '從 LINE、IG、FB 點進來的話，'}請點畫面角落的選單「⋯」或「⋮」，選<em>「用瀏覽器開啟」</em>，手機就可以轉成橫向了。</p>
        {url && <button type="button" className="btn" onClick={() => { api.click(); location.href = url; }}>用外部瀏覽器開啟</button>}
        {IN_APP && !url && <button type="button" className="btn" onClick={() => void copy()}>{copied === 'yes' ? '已複製，貼到 Safari 開啟' : '複製網址'}</button>}
        {copied === 'failed' && <p>複製失敗，請在 Safari 輸入 {location.host}</p>}
        {IN_APP && <small>換瀏覽器後要重新登入，訪客進度不會跟過去。</small>}
      </div>
    </div>
  );
}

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
      <OutsideTip />
    </div>
  );
}
