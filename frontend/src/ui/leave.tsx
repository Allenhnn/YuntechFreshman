import { useEffect, useRef, useState, type ReactNode } from 'react';
import { TYPE_MS } from '../audio/babble';
import { useDepartment } from '../state/department';
import { usePlayerName, studentId } from '../state/playerName';
import { useStory } from '../state/story';
import { LEAVE_CLERK, LEAVE_CLOSING, LEAVE_ENDING, LEAVE_REASONS, LEAVE_STAY, leaveIntro } from '../story/leaveStory';
import { storyEvents } from '../story/storyRuntime';
import type { Line } from '../story/storyData';
import { useApi } from './api';
import { useEscape } from './escape';
import { Icon } from './icons';
import { TOUCH } from './touch';
import './leave.css';

/**
 * 隱藏劇情「休學」(使用者 2026-12-23): only for the player called 陳家豪, at the 資管系辦. The clerk asks twice, you give a
 * reason, sign the form, it is stamped, and the hidden ending plays. Until the signature you can still change your mind
 * (Esc too); after the ending you 復學 and carry on where you were: nothing of the save is lost.
 */
type Phase = 'intro' | 'ask' | 'reason' | 'reply' | 'form' | 'closing' | 'ending' | 'card' | 'stay';

export function Leave(): ReactNode {
  const api = useApi();
  const name = usePlayerName(), dept = useDepartment();
  const no = useStory((s) => s.progress.studentNo);
  const [again] = useState(() => !!storyEvents.leftBefore());
  const [phase, setPhase] = useState<Phase>('intro');
  const [i, setI] = useState(0);
  const [reason, setReason] = useState(0);
  const [form, setForm] = useState<'blank' | 'signed' | 'stamped'>('blank');
  const [shown, setShown] = useState(0);

  const lines: Line[] = phase === 'intro' ? leaveIntro(name, again)
    : phase === 'ask' ? [{ who: LEAVE_CLERK, text: '你真的想好了嗎？' }]
      : phase === 'reason' ? [{ who: LEAVE_CLERK, text: '申請書上要寫休學原因，你要寫哪一個？' }]
        : phase === 'reply' ? [{ who: LEAVE_CLERK, text: LEAVE_REASONS[reason]!.reply }]
          : phase === 'closing' ? LEAVE_CLOSING
            : phase === 'ending' ? LEAVE_ENDING
              : phase === 'stay' ? LEAVE_STAY : [];
  const line = lines[i] ?? null;
  const text = line?.text ?? '';
  const full = shown >= text.length;
  const go = (p: Phase): void => { setPhase(p); setI(0); setShown(0); };

  useEffect(() => {
    setShown(0);
    if (!text) return undefined;
    const t = window.setInterval(() => setShown((n) => (n >= text.length ? n : n + 1)), TYPE_MS);
    return () => window.clearInterval(t);
  }, [phase, i, text]);
  useEffect(() => {
    if (!line?.who) return undefined;
    api.say(line.who, line.text);
    return () => api.hush();
  }, [phase, i]); // eslint-disable-line react-hooks/exhaustive-deps
  // Signed: the clerk stamps it, then hands it back.
  useEffect(() => {
    if (form === 'blank') return undefined;
    const t = window.setTimeout(() => {
      if (form === 'signed') { setForm('stamped'); storyEvents.leaveStamp(); } else go('closing');
    }, form === 'signed' ? 1700 : 1500);
    return () => window.clearTimeout(t);
  }, [form]);

  const choosing = phase === 'ask' || phase === 'reason';
  const next = (): void => {
    if (phase === 'form' || phase === 'card') return;
    if (!full) { setShown(text.length); api.hush(); return; }
    if (choosing) return;
    api.click();
    if (i + 1 < lines.length) { setI(i + 1); setShown(0); return; }
    if (phase === 'intro') go('ask');
    else if (phase === 'reply') go('form');
    else if (phase === 'closing') go('ending');
    else if (phase === 'ending') go('card');
    else storyEvents.finishScene({ kind: 'leave', done: false });
  };
  const stay = (): void => { api.click(); go('stay'); };
  const sign = (): void => { if (form === 'blank') { api.click(); setForm('signed'); } };
  const back = (): void => { api.click(); storyEvents.finishScene({ kind: 'leave', done: true }); };

  const key = useRef(next);
  key.current = phase === 'form' ? sign : phase === 'card' ? back : next;
  useEffect(() => {
    const k = (e: KeyboardEvent): void => {
      if (e.repeat || (e.code !== 'Space' && e.code !== 'Enter' && e.code !== 'NumpadEnter')) return;
      e.preventDefault();
      key.current();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  useEscape(() => {
    if (phase === 'intro' || choosing || phase === 'reply' || (phase === 'form' && form === 'blank')) go('stay');
    return true;
  });

  const away = phase === 'ending' || phase === 'card';
  return (
    <div className={`vn leave${away ? ' away' : ''}`} onClick={next}>
      <div className="vn-shade" />
      {phase === 'form' && (
        <div className="lv-form">
          <h2>休學申請書</h2>
          <dl>
            <dt>系所</dt><dd>{dept}</dd>
            <dt>學號</dt><dd>{studentId(no)}</dd>
            <dt>姓名</dt><dd>{name}</dd>
            <dt>原因</dt><dd>{LEAVE_REASONS[reason]!.text}</dd>
          </dl>
          <div className="lv-sign"><span>申請人簽名</span><b className={form === 'blank' ? '' : 'on'}>{name}</b></div>
          {form === 'stamped' && <div className="lv-stamp">准予<br />休學</div>}
          <div className="lv-btns">
            {form === 'blank' ? (
              <>
                <button className="btn" onClick={(e) => { e.stopPropagation(); stay(); }}>我再想想</button>
                <button className="btn primary" onClick={(e) => { e.stopPropagation(); sign(); }}>簽名{TOUCH ? '' : '（Space）'}</button>
              </>
            ) : <small>{form === 'signed' ? '簽名中…' : `${LEAVE_CLERK}蓋章了`}</small>}
          </div>
        </div>
      )}
      {phase === 'card' && (
        <div className="lv-card">
          <small>隱藏結局</small>
          <h2>休學</h2>
          <p>{name}的大學生活，先在這裡按下暫停。<br />暫停不是結束，想回來的時候，位子都還在。</p>
          <button className="btn primary" onClick={(e) => { e.stopPropagation(); back(); }}>辦理復學，回到校園</button>
        </div>
      )}
      {line && (
        <div className="vn-box">
          {line.who && <div className={`vn-name${line.who === '你' ? ' me' : ''}`}>{line.who}</div>}
          <p className={`vn-text${line.who ? '' : ' narration'}`}>{text.slice(0, shown)}<span className={`vn-caret${full ? ' done' : ''}`} /></p>
          {phase === 'ask' && (
            <div className="lv-opts two">
              <button className="btn" onClick={(e) => { e.stopPropagation(); api.click(); go('reason'); }}>想好了，我要休學</button>
              <button className="btn" onClick={(e) => { e.stopPropagation(); stay(); }}>我再想想</button>
            </div>
          )}
          {phase === 'reason' && (
            <div className="lv-opts">
              {LEAVE_REASONS.map((r, k) => <button key={r.text} className="btn" onClick={(e) => { e.stopPropagation(); api.click(); setReason(k); go('reply'); }}>{r.text}</button>)}
            </div>
          )}
          {!choosing && <div className="vn-hint">{full ? (TOUCH ? '點一下繼續 ▼' : '點擊或按 Space 繼續 ▼') : ''}</div>}
        </div>
      )}
      {phase === 'ending' && <div className="lv-door"><Icon name="door" size={72} /></div>}
    </div>
  );
}
