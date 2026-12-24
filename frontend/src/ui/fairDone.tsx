import { useEffect, useRef, useState, type ReactNode } from 'react';
import { TYPE_MS } from '../audio/babble';
import { CLUB_BOOTHS, ROOMMATE } from '../story/storyData';
import { storyEvents } from '../story/storyRuntime';
import { useApi } from './api';
import { useEscape } from './escape';
import { TOUCH } from './touch';
import './leave.css';

/** 4-2, enough booths played (使用者：玩了三個，可以自由選擇要回宿舍還是繼續玩): the roommate asks; Esc keeps playing. */
export function FairDone({ n }: { n: number }): ReactNode {
  const api = useApi();
  const all = n >= CLUB_BOOTHS.length;
  const text = all ? '六攤全部玩過了，太強了吧！要回宿舍休息，還是再挑戰一次最佳紀錄？' : `已經玩了 ${n} 攤耶！要回宿舍休息，還是繼續逛其他社團？`;
  const [shown, setShown] = useState(0);
  const full = shown >= text.length;
  useEffect(() => {
    const t = window.setInterval(() => setShown((k) => Math.min(text.length, k + 1)), TYPE_MS);
    api.say(ROOMMATE, text);
    return () => { window.clearInterval(t); api.hush(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (home: boolean): void => { api.click(); storyEvents.finishScene({ kind: 'fairDone', home }); };
  const keys = useRef(pick);
  keys.current = pick;
  useEffect(() => {
    const k = (e: KeyboardEvent): void => {
      if (e.repeat || (e.code !== 'Digit1' && e.code !== 'Digit2')) return;
      e.preventDefault();
      keys.current(e.code === 'Digit2');
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  useEscape(() => { pick(false); return true; });
  return (
    <div className="vn" onClick={() => setShown(text.length)}>
      <div className="vn-shade" />
      <div className="vn-box">
        <div className="vn-name">{ROOMMATE}</div>
        <p className="vn-text">{text.slice(0, shown)}<span className={`vn-caret${full ? ' done' : ''}`} /></p>
        <div className="lv-opts two">
          <button className="btn" onClick={(e) => { e.stopPropagation(); pick(false); }}>{!TOUCH && <kbd>1</kbd>} 繼續玩</button>
          <button className="btn" onClick={(e) => { e.stopPropagation(); pick(true); }}>{!TOUCH && <kbd>2</kbd>} 回宿舍睡覺</button>
        </div>
      </div>
    </div>
  );
}
