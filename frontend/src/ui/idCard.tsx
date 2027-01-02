import { BulletinBoard } from './bulletinBoard';
import { useState, type ReactNode } from 'react';
import { auth, useAuth } from '../state/auth';
import { department } from '../state/department';
import { nameStore } from '../state/playerName';
import { useStory } from '../state/story';
import { DAYS } from '../story/storyData';
import { useApi } from './api';
import { useEscape } from './escape';
import { Icon, type IconName } from './icons';
import { CAN_INSTALL } from './installGuide';
import './idCard.css';

/**
 * 學生證風格的手機、平板大廳（使用者 2026-12-23 選的草稿 B）: your student card on the left — tapping it opens the
 * account — and everything to press on the right, under the thumb. The login screen (login.tsx) uses the same card.
 */

/** A tap on these screens: the click sound, and a short buzz on phones that have one. */
export function useTap(): () => void {
  const api = useApi();
  return () => {
    api.click();
    try { navigator.vibrate?.(10); } catch { /* not supported */ }
  };
}

export function IdHead({ note = '學生證 STUDENT ID' }: { note?: string }): ReactNode {
  return (
    <span className="idc-head">
      <span className="idc-leaves" aria-hidden><i /><i /><i /></span>
      <b>雲寶寶上學趣</b>
      <small>{note}</small>
    </span>
  );
}

/** A question or a few choices over the lobby; a tap beside it closes it. */
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }): ReactNode {
  useEscape(() => { onClose(); return true; });
  return (
    <div className="idl-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="idl-sheet-card">
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="close-x" aria-label="關閉" onClick={onClose}><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function AccountSheet({ onClose }: { onClose: () => void }): ReactNode {
  const tap = useTap();
  const { status, user } = useAuth((s) => s);
  const [leaving, setLeaving] = useState(false);
  if (status === 'offline' || !user) {
    return (
      <Sheet title="離線遊玩中" onClose={onClose}>
        <p>進度只存在這個瀏覽器，登入後會同步到帳號。</p>
        <button className="idb green" onClick={() => { tap(); auth.backToLogin(); }}>登入</button>
      </Sheet>
    );
  }
  if (user.is_guest) {
    return (
      <Sheet title={leaving ? '確定要登出嗎？' : '訪客帳號'} onClose={onClose}>
        <p>{leaving ? '訪客登出後就無法再登入這個帳號，進度也拿不回來。' : `你現在是${user.display_name}。註冊後進度會直接移到新帳號，換手機也能繼續玩。`}</p>
        <button className="idb green" onClick={() => { tap(); auth.startUpgrade(); }}>註冊帳號，保留進度</button>
        {leaving
          ? <button className="idb danger" onClick={() => { tap(); void auth.logout(); }}>不保留，仍要登出</button>
          : <button className="idb plain" onClick={() => { tap(); setLeaving(true); }}>登出</button>}
      </Sheet>
    );
  }
  return (
    <Sheet title={user.display_name || user.username} onClose={onClose}>
      <p>@{user.username}・進度已同步到帳號，登出後再登入就能繼續。</p>
      <button className="idb plain" onClick={() => { tap(); void auth.logout(); }}>登出</button>
    </Sheet>
  );
}

interface LobbyProps {
  hasSave: boolean;
  hint: string;
  onContinue: () => void;
  onNew: () => void;
  onControls: () => void;
  onSettings: () => void;
  onInstall: () => void;
}

export function IdLobby({ hasSave, hint, onContinue, onNew, onControls, onSettings, onInstall }: LobbyProps): ReactNode {
  const tap = useTap();
  const { status, user } = useAuth((s) => s);
  const storyOn = useStory((s) => s.enabled);
  const p = useStory((s) => s.progress);
  const [sheet, setSheet] = useState<null | 'account' | 'new'>(null);
  const name = nameStore.getState().name;
  const day = storyOn && hasSave ? DAYS[p.day - 1] : undefined;
  const step = day?.steps[p.step];
  const done = storyOn && hasSave && !day;
  const online = status === 'signedIn';
  const tile = (icon: IconName, label: string, onClick: () => void): ReactNode => (
    <button className="idb tile" onClick={onClick}><Icon name={icon} size={30} />{label}</button>
  );
  return (
    <div className="idl">
      <button className="idc" aria-label="學生證：帳號、註冊與登出" onClick={() => { tap(); setSheet('account'); }}>
        <IdHead />
        <span className="idc-body">
          <span className="idc-photo"><img src="/icons/student-photo.jpg" alt="" draggable={false} /></span>
          <span className="idc-rows">
            <span className="idc-row"><small>{name ? department() : '姓名'}</small><b>{name || '還沒取名字'}</b></span>
            <span className="idc-row">
              <small>帳號</small>
              <b>{online && user ? user.display_name || user.username : '離線遊玩'}</b>
              {(!online || user?.is_guest) && <em>{online ? '註冊' : '登入'}</em>}
            </span>
            <span className="idc-row"><small>進度</small><b>{day ? `第 ${p.day} 天・${day.title}` : done ? '主線全部完成' : hasSave ? '自由探索' : '新生報到'}</b></span>
          </span>
        </span>
        <span className="idc-foot">
          {day && <><span>今日任務 {p.step + 1}/{day.steps.length}</span><i><b style={{ width: `${((p.step + 1) / day.steps.length) * 100}%` }} /></i></>}
          <span className="idc-sync"><Icon name={online ? 'cloud' : 'save'} /> {online ? '已同步' : '存在這台裝置'}</span>
          <span className="idc-more">帳號 ›</span>
        </span>
      </button>

      <nav className="idl-menu">
        <button className="idb green big" onClick={hasSave ? onContinue : onNew}>
          <b><Icon name="play" size={40} />{hasSave ? '繼續上學' : '開始上學'}</b>
          <small>{step?.text ?? (hasSave ? '回到上次離開的地方' : '開始你的大學第一天')}</small>
        </button>
        <div className="idl-tiles">
          {hasSave && tile('sparkle', '新遊戲', () => { tap(); setSheet('new'); })}
          {tile('question', '操作介紹', onControls)}
          {tile('gear', '設定', onSettings)}
        </div>
        <div className="idl-tiles">
          <BulletinBoard tap={tap} />
          {CAN_INSTALL && <button className="idb install-open" onClick={onInstall}><Icon name="phone" size={24} />加到主畫面</button>}
        </div>
        {hint && <p className="idl-hint" role="status">{hint}</p>}
      </nav>

      {sheet === 'account' && <AccountSheet onClose={() => setSheet(null)} />}
      {sheet === 'new' && (
        <Sheet title="開始新遊戲？" onClose={() => setSheet(null)}>
          <p>目前的進度會被清除，無法復原。</p>
          <button className="idb green" onClick={() => { tap(); setSheet(null); }}>先不要，保留進度</button>
          <button className="idb danger" onClick={onNew}>清除進度，重新開始</button>
        </Sheet>
      )}
    </div>
  );
}
