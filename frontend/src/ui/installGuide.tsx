import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { IOS } from '../input/touchBridge';
import { TOUCH } from './touch';
import { useApi } from './api';
import { useEscape } from './escape';
import { Icon } from './icons';

/**
 * 加入主畫面（使用者 2026-12-22）: on phones and tablets the game plays best from a home-screen icon — no address
 * bar, the whole screen, and on iPhone the only way to get it (its browsers have no fullscreen for pages).
 * The lobby shows a tip that opens the steps for this phone; Android's own install dialog is used when offered.
 */

interface InstallEvent extends Event { prompt(): Promise<unknown>; userChoice: Promise<{ outcome: string }> }
let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();
const setOffer = (e: InstallEvent | null): void => { offer = e; for (const l of listeners) l(); };
if (TOUCH) {
  // The browser offers this once, early: kept until the player taps 安裝.
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); setOffer(e as InstallEvent); });
  window.addEventListener('appinstalled', () => { setOffer(null); hideTip(); });
}
const useOffer = (): InstallEvent | null => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => offer);

const TIP_KEY = 'yfm.installTip.hidden';
const tipHidden = (): boolean => { try { return localStorage.getItem(TIP_KEY) === '1'; } catch { return false; } };
const hideTip = (): void => { try { localStorage.setItem(TIP_KEY, '1'); } catch { /* private mode: shown again next time */ } };

/** Opened from the home screen already. Read once at load: the Fullscreen API also matches display-mode later on. */
const INSTALLED = typeof window !== 'undefined' && (
  (navigator as { standalone?: boolean }).standalone === true || !!window.matchMedia?.('(display-mode: standalone), (display-mode: fullscreen)').matches
);
export const CAN_INSTALL = TOUCH && !INSTALLED;

const UA = typeof navigator === 'undefined' ? '' : navigator.userAgent;
/** Pages opened inside a chat or social app: those browsers cannot add to the home screen, and many do not turn sideways. */
export const IN_APP = /\bLine\/|FBAN|FBAV|Instagram|Threads|Barcelona|MicroMessenger/i.test(UA);
export const IN_LINE = /\bLine\//i.test(UA);

/** iPhone's share symbol: a box with an arrow up. */
function ShareGlyph(): ReactNode {
  return (
    <svg className="ig-share" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 10H6v11h12V10h-2M12 15V3M8.5 6.5 12 3l3.5 3.5" />
    </svg>
  );
}

function steps(): ReactNode[] {
  const open = <>回到主畫面，點「雲寶寶上學趣」圖示開始玩</>;
  if (IOS) {
    return [
      ...(IN_APP ? [<>先用 <b>Safari</b> 開啟這個網頁（在選單選「用瀏覽器開啟」）</>] : []),
      <>點瀏覽器的<b>分享</b> <ShareGlyph />（找不到就先點「⋯」）</>,
      <>往下滑，選<b>「加入主畫面」</b></>,
      <>點右上角的<b>「加入」</b></>,
      open,
    ];
  }
  return [
    ...(IN_APP ? [<>先用 <b>Chrome</b> 開啟這個網頁（在選單選「用瀏覽器開啟」）</>] : []),
    <>點瀏覽器的<b>選單「⋮」</b></>,
    <>選<b>「加到主畫面」</b>或<b>「安裝應用程式」</b></>,
    <>點<b>「安裝」</b>或<b>「新增」</b></>,
    open,
  ];
}

/** 進入遊戲時先教怎麼加到主畫面（使用者 2027-01-02）: once per page load, until it is installed or 不再提醒. */
let offered = false;
export function offerOnEntry(): boolean {
  if (!CAN_INSTALL || offered || tipHidden()) return false;
  offered = true;
  return true;
}

/** The steps, over whatever menu is open. `entering`: on the way into the game, so closing it goes on. */
export function InstallGuide({ onClose, entering = false }: { onClose: () => void; entering?: boolean }): ReactNode {
  const api = useApi();
  const ready = useOffer();
  useEscape(() => { onClose(); return true; });
  const install = async (): Promise<void> => {
    if (!ready) return;
    await ready.prompt();
    const { outcome } = await ready.userChoice;
    setOffer(null); // an offer can be used once
    if (outcome === 'accepted') onClose();
  };
  return (
    <div className="screen install-screen" role="dialog" aria-modal="true" aria-labelledby="install-title" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card install-card">
        <div className="modal-head">
          <h2 id="install-title">加到主畫面，玩起來更好</h2>
          <button className="close-x" aria-label="關閉" onClick={onClose}><Icon name="close" /></button>
        </div>
        <ul className="install-why">
          <li><Icon name="check" /> 沒有網址列，畫面更大</li>
          <li><Icon name="check" /> 滑動時不會誤觸瀏覽器</li>
          <li><Icon name="check" /> 點一下圖示就能玩</li>
        </ul>
        {ready
          ? <button className="btn primary" onClick={() => void install()}>安裝到主畫面</button>
          : <ol className="install-steps">{steps().map((s, i) => <li key={i}><b>{i + 1}</b><span>{s}</span></li>)}</ol>}
        {IOS && <p className="install-note">從主畫面開啟時要重新登入。訪客進度不會跟過去，請先註冊帳號再加入。</p>}
        {entering && (
          <div className="install-go">
            <button className="btn" onClick={() => { api.click(); hideTip(); onClose(); }}>不再提醒</button>
            <button className={ready ? 'btn' : 'btn primary'} onClick={() => { api.click(); onClose(); }}>先這樣玩，進入遊戲</button>
          </div>
        )}
      </div>
    </div>
  );
}

/** The lobby's tip: opens the guide; ✕ puts it away for good (the guide stays under 操作介紹). */
export function InstallTip({ onOpen }: { onOpen: () => void }): ReactNode {
  const api = useApi();
  const [hidden, setHidden] = useState(tipHidden);
  if (!CAN_INSTALL || hidden) return null;
  return (
    <div className="install-tip">
      <button type="button" className="install-tip-main" onClick={() => { api.click(); onOpen(); }}>
        <Icon name="phone" size={26} />
        <span><b>加到主畫面，體驗更好</b><small>全螢幕、沒有網址列，看怎麼做 ›</small></span>
      </button>
      <button type="button" className="install-tip-x" aria-label="不再顯示" onClick={() => { api.click(); hideTip(); setHidden(true); }}><Icon name="close" size={16} /></button>
    </div>
  );
}
