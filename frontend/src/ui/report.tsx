import { useEffect, useState, type ReactNode } from 'react';
import { useApi } from './api';
import { Icon } from './icons';
import { ApiError, OfflineError, reportStatus, sendReport } from '../net/authApi';
import { errorText, useAuth } from '../state/auth';
import { gameStore } from '../state/store';
import { storyStore } from '../state/story';
import { telemetry } from '../state/telemetry';
import { DAYS } from '../story/storyData';

/**
 * 問題回報 (pause menu, 使用者 2026-12-21)：「直接送出」 has the server store it (POST /report,
 * backend/app/services/report.py), read in the dashboard (admin.html), and mail the team; 「用 Gmail 寄出」 opens Gmail filled in, in the mailbox you signed in with.
 */
export const REPORT_EMAIL = 'yuntechfreshman@gmail.com';
const KINDS = ['畫面', '操作', '任務', '當機／卡頓', '其他'] as const;
/** The server takes no more; the Gmail link has room for it too (one 中文字 takes nine characters there). */
const TEXT_MAX = 500;

/** Kept while the game is open, so going back to look at the bug does not lose the text. */
const draft = { kind: KINDS[0] as (typeof KINDS)[number], text: '', info: true, reply: true };

/** What helps to find the bug. No names or account data. */
function gameInfo(): string {
  const g = gameStore.getState(), p = storyStore.getState().progress;
  const step = DAYS[p.day - 1]?.steps[p.step];
  return [
    `位置：x ${telemetry.x.toFixed(1)}, z ${telemetry.z.toFixed(1)}`,
    `主線：${step ? `Day ${p.day}・${step.id}` : '已完成'}`,
    `畫質：解析度 ${Math.round(g.settings.renderScale * 100)}%・陰影 ${g.settings.shadows}`,
    `視窗：${window.innerWidth}×${window.innerHeight}（×${window.devicePixelRatio}）`,
    `瀏覽器：${navigator.userAgent}`,
  ].join('\n');
}

/** A switch with its label and what it does, the whole row clickable (the settings panel's switch). */
function SwitchRow({ on, label, sub, onChange }: { on: boolean; label: string; sub: string; onChange: (v: boolean) => void }): ReactNode {
  return (
    <button type="button" className="report-switch" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span><b>{label}</b><small>{sub}</small></span>
      <i className={`switch${on ? ' on' : ''}`} aria-hidden />
    </button>
  );
}

export function ReportPanel({ onBack }: { onBack: () => void }): ReactNode {
  const api = useApi();
  const [kind, setKind] = useState(draft.kind);
  const [text, setText] = useState(draft.text);
  const [info, setInfo] = useState(draft.info);
  const [reply, setReply] = useState(draft.reply);
  const [empty, setEmpty] = useState(false);
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  /** Why the server cannot take reports now (the day's limit reached, database down), or null. */
  const [closed, setClosed] = useState<string | null>(null);
  /** The notice about that has been read: only Gmail is offered from here on. */
  const [gmailOnly, setGmailOnly] = useState(false);
  /** Still waiting after a few seconds: the server was asleep. */
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState('');
  /** The Google account you play with, or null (guest, password account, offline). */
  const mine = useAuth((s) => (s.status === 'signedIn' && s.user?.has_google ? s.user.email : null));
  const details = gameInfo();
  useEffect(() => {
    if (state !== 'sending') { setSlow(false); return; }
    const id = window.setTimeout(() => setSlow(true), 5000);
    return () => window.clearTimeout(id);
  }, [state]);

  useEffect(() => {
    let here = true;
    // No answer (offline, an older server): the form stays, and sending says what is wrong.
    reportStatus().then((s) => { if (here && s && !s.available) setClosed(s.message); }).catch(() => undefined);
    return () => { here = false; };
  }, []);

  const ready = (): boolean => {
    api.click();
    setError('');
    setEmpty(!text.trim());
    return !!text.trim();
  };
  const send = async (): Promise<void> => {
    if (state === 'sending' || !ready()) return;
    setState('sending');
    try {
      await sendReport({ kind, text: text.trim(), details: info ? details : '', reply: reply && !!mine });
      draft.text = '';
      setText('');
      setState('sent');
    } catch (e) {
      setState('idle');
      if (e instanceof ApiError && e.status === 503) { setClosed(e.message); setGmailOnly(false); return; }
      setError(e instanceof OfflineError ? '現在連不上伺服器，請改用 Gmail 寄出' : errorText(e));
    }
  };
  const gmail = (): void => {
    if (!ready()) return;
    const q = new URLSearchParams({
      view: 'cm', fs: '1', to: REPORT_EMAIL,
      su: `[雲寶寶上學趣] 問題回報：${kind}`,
      body: `${text.trim()}${info ? `\n\n---- 遊戲狀態 ----\n${details}` : ''}`,
    });
    if (mine) q.set('authuser', mine); // the account it opens in when several are signed in
    window.open(`https://mail.google.com/mail/?${q.toString()}`, '_blank', 'noopener');
  };

  if (state === 'sent') {
    return (
      <div className="screen">
        <div className="card wide menu-card">
          <div className="report-sent">
            <Icon name="checkCircle" size={56} />
            <h2>已送出，謝謝你！</h2>
            <p>我們收到後會盡快處理。{mine && reply ? `需要更多資訊時，會回信到 ${mine}。` : ''}</p>
          </div>
          <div className="report-btns">
            <button className="btn primary" onClick={onBack}>返回</button>
            <button className="btn" onClick={() => { api.click(); setState('idle'); }}>再回報一個</button>
          </div>
        </div>
      </div>
    );
  }
  if (closed && !gmailOnly) {
    const written = !!text.trim();
    return (
      <div className="screen">
        <div className="card wide menu-card">
          <div className="report-sent closed">
            <Icon name="ban" size={56} />
            <h2>目前不支援直接送出</h2>
            <p>{closed}<br />還是可以用你的 Gmail 寄給我們{written ? '，剛剛寫的內容都還在，會一起帶過去。' : '。'}</p>
          </div>
          <div className="report-btns">
            <button className="btn primary" onClick={() => { if (written) gmail(); else api.click(); setGmailOnly(true); }}>{written ? '用 Gmail 寄出' : '改用 Gmail 回報'}</button>
            {written && <button className="btn" onClick={() => { api.click(); setGmailOnly(true); }}>修改內容</button>}
            <button className="btn" onClick={onBack}>返回</button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="screen report-screen">
      <div className="card wide menu-card">
        <h2>問題回報</h2>
        <button className="btn primary report-typed" onClick={() => (document.activeElement as HTMLElement | null)?.blur()}>完成</button>
        <div className="menu-card-scroll report">
          <div className="segmented">
            {KINDS.map((k) => <button key={k} className={k === kind ? 'on' : ''} onClick={() => { draft.kind = k; setKind(k); }}>{k}</button>)}
          </div>
          <label>
            <span>發生了什麼事？</span>
            <textarea
              className={empty ? 'bad' : ''}
              value={text}
              maxLength={TEXT_MAX}
              placeholder="例如：在管理一館 2F 走樓梯時卡在牆裡，跳也出不來"
              onChange={(e) => { draft.text = e.currentTarget.value; setText(e.currentTarget.value); setEmpty(false); }}
            />
          </label>
          <div className="report-row"><span className="err">{empty ? '先寫一下遇到的問題' : ''}</span><span>{text.length}/{TEXT_MAX}</span></div>
          <SwitchRow on={info} label="附上遊戲狀態" sub="方便找問題，不含名字和帳號" onChange={(v) => { draft.info = v; setInfo(v); }} />
          {info && <pre>{details}</pre>}
          {mine && !closed && <SwitchRow on={reply} label="附上我的信箱，方便回覆" sub={mine} onChange={(v) => { draft.reply = v; setReply(v); }} />}
        </div>
        {(error || state === 'sending') && (
          <p className={`report-note${error ? ' bad' : ''}`} role="status">{error || (slow ? '送出中…伺服器剛醒來，可能要等一分鐘左右' : '送出中…')}</p>
        )}
        <div className="report-btns">
          {!closed && <button className="btn primary" disabled={state === 'sending'} onClick={() => void send()}>{state === 'sending' ? '送出中…' : '直接送出'}</button>}
          <button className={closed ? 'btn primary' : 'btn'} disabled={state === 'sending'} onClick={gmail}>用 Gmail 寄出</button>
          <button className="btn" onClick={onBack}>返回</button>
        </div>
      </div>
    </div>
  );
}
