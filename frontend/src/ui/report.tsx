import { useState, type ReactNode } from 'react';
import { useApi } from './api';
import { useAuth } from '../state/auth';
import { gameStore } from '../state/store';
import { storyStore } from '../state/story';
import { telemetry } from '../state/telemetry';
import { DAYS } from '../story/storyData';

/**
 * 問題回報 (pause menu): writes the player's report as an email to the team. The game has no mail server, so
 * it opens the player's own mail (app or Gmail) with everything filled in and they press send there. Signed in
 * with Google, it is that very mailbox (使用者 2026-12-21：用 Google 登入就直接用該信箱回報).
 */
export const REPORT_EMAIL = 'yuntechfreshman@gmail.com';
const KINDS = ['畫面', '操作', '任務', '當機／卡頓', '其他'] as const;
/** Long mails do not fit in a link (Windows cuts them near 8,000 characters; one 中文字 takes nine). */
const TEXT_MAX = 500;

/** Kept while the game is open, so going back to look at the bug does not lose the text. */
const draft = { kind: KINDS[0] as (typeof KINDS)[number], text: '', info: true };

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

export function ReportPanel({ onBack }: { onBack: () => void }): ReactNode {
  const api = useApi();
  const [kind, setKind] = useState(draft.kind);
  const [text, setText] = useState(draft.text);
  const [info, setInfo] = useState(draft.info);
  const [empty, setEmpty] = useState(false);
  const [note, setNote] = useState('');
  /** The Google account you play with, or null (guest, password account, offline). */
  const mine = useAuth((s) => (s.status === 'signedIn' && s.user?.has_google ? s.user.email : null));
  const details = gameInfo();
  const subject = `[雲寶寶上學趣] 問題回報：${kind}`;
  const body = `${text.trim()}${info ? `\n\n---- 遊戲狀態 ----\n${details}` : ''}`;
  /** Gmail's compose window filled in; `from`: the account it opens in when several are signed in. */
  const openGmail = (from: string | null): void => {
    const q = new URLSearchParams({ view: 'cm', fs: '1', to: REPORT_EMAIL, su: subject, body });
    if (from) q.set('authuser', from);
    window.open(`https://mail.google.com/mail/?${q.toString()}`, '_blank', 'noopener');
  };
  /** Runs `go` when there is something to report. */
  const send = (go: () => void, done: string): void => {
    api.click();
    if (!text.trim()) { setEmpty(true); return; }
    go();
    setNote(done);
  };
  return (
    <div className="screen">
      <div className="card wide menu-card">
        <h2>問題回報</h2>
        <div className="menu-card-scroll report">
          <div className="segmented">
            {KINDS.map((k) => <button key={k} className={k === kind ? 'on' : ''} onClick={() => { draft.kind = k; setKind(k); }}>{k}</button>)}
          </div>
          <label>
            發生了什麼事？
            <textarea
              className={empty ? 'bad' : ''}
              value={text}
              maxLength={TEXT_MAX}
              placeholder="例如：在管理一館 2F 走樓梯時卡在牆裡，跳也出不來"
              onChange={(e) => { draft.text = e.currentTarget.value; setText(e.currentTarget.value); setEmpty(false); }}
            />
          </label>
          <div className="report-row"><span className="err">{empty ? '先寫一下遇到的問題' : ''}</span><span>{text.length}/{TEXT_MAX}</span></div>
          <label className="report-check">
            <input type="checkbox" checked={info} onChange={(e) => { draft.info = e.currentTarget.checked; setInfo(e.currentTarget.checked); }} />
            附上遊戲狀態，方便找問題（不含名字和帳號）
          </label>
          {info && <pre>{details}</pre>}
          <p className="report-note">{note || (mine
            ? <>會用你登入的信箱 <b>{mine}</b> 寄到 <b>{REPORT_EMAIL}</b>。Gmail 打開後內容已填好，按「傳送」就寄出。有截圖可以一起附上。</>
            : <>會打開你的信箱並填好內容，收件人是 <b>{REPORT_EMAIL}</b>，要在信箱按「傳送」才會寄出。有截圖可以一起附上。</>)}</p>
        </div>
        <div className="report-btns">
          {mine && <button className="btn primary" onClick={() => send(() => openGmail(mine), `已在新分頁打開 ${mine} 的 Gmail，記得在那裡按「傳送」。`)}>用我的 Google 信箱寄出</button>}
          <button className={mine ? 'btn' : 'btn primary'} onClick={() => send(() => { window.location.href = `mailto:${REPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`; }, '已打開郵件程式，記得在那裡按「傳送」。沒有反應的話，改用 Gmail 或複製內容。')}>用郵件程式寄出</button>
          {!mine && <button className="btn" onClick={() => send(() => openGmail(null), '已在新分頁打開 Gmail，記得在那裡按「傳送」。')}>用 Gmail 寄出</button>}
          <button className="btn" onClick={() => send(() => {
            navigator.clipboard.writeText(`收件人：${REPORT_EMAIL}\n主旨：${subject}\n\n${body}`).then(() => setNote(`已複製，貼到信件裡寄到 ${REPORT_EMAIL} 就可以了。`), () => setNote('這個瀏覽器不允許複製，請改用另外兩種方式。'));
          }, '複製中…')}>複製內容</button>
          <button className="btn" onClick={onBack}>返回</button>
        </div>
      </div>
    </div>
  );
}
