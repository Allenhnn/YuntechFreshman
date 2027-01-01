import { ChalkLayer, ChalkTray } from './chalkTray';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import './bulletinBoard.css';

// Newest first. Use one entry per player-facing change.
const notices: { date: string; kind: '更新' | '修正' | '維修'; title: string; detail: string }[] = [
  { date: '2026-12-30', kind: '修正', title: '回到遊戲後，音樂會繼續播放', detail: '切換畫面或接完電話後，回到遊戲即可恢復背景音樂。若音樂下載中斷，也會自動重試。' },
  { date: '2026-12-30', kind: '更新', title: '校園路跑加入速度特效', detail: '加速和減速時，畫面會直接顯示效果，原本的提示框也移除了。' },
  { date: '2026-12-30', kind: '修正', title: '改善校園探索的流暢度', detail: '減少遠處建築和室內場景的載入量，改善移動時的卡頓，也降低手機路跑途中重新整理的機會。' },
];

export function BulletinBoard({ tap }: { tap: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    const board = dialog.current;
    if (!closing || !board) return;
    let active = true;
    // A cancelled or disabled animation must still release the modal and restore focus.
    Promise.allSettled(board.getAnimations().map(animation => animation.finished)).then(() => {
      if (!active) return;
      board.close();
      setClosing(false);
    });
    return () => { active = false; };
  }, [closing]);

  function dismiss() {
    if (closing) return;
    tap();
    setClosing(true);
  }
  return (
    <>
      <button className="bulletin-launch" aria-haspopup="dialog" aria-label="佈告欄"
        onClick={() => { tap(); dialog.current?.showModal(); }}>
        <Icon name="megaphone" size={24} /><span>佈告欄</span>
      </button>
      <dialog ref={dialog} className="bulletin" aria-labelledby="bulletin-title" data-closing={closing}
        onCancel={e => { e.preventDefault(); dismiss(); }}
        onClick={e => { if (e.target === e.currentTarget) dismiss(); }}>
        <section>
          <div className="chalk-surface">
            <header className="chalk-text">
              <h2 id="bulletin-title"><Icon name="megaphone" size={30} />佈告欄</h2>
            </header>
            <ChalkLayer id="chalk-heading" />
            <button className="bulletin-close" aria-label="收起佈告欄" onClick={dismiss}>
              <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 16l8-8 8 8" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
          </div>
          <div className="bulletin-log" tabIndex={0} role="region" aria-label="更新與維修紀錄">
            <div className="chalk-surface">
              <div className="chalk-text">
                {notices.map(n => (
                  <article key={n.title}>
                    <div><strong data-kind={n.kind}>{n.kind}</strong><time dateTime={n.date}>{n.date.replaceAll('-', '.')}</time></div>
                    <div><h3>{n.title}</h3><p>{n.detail}</p></div>
                  </article>
                ))}
              </div>
              <ChalkLayer id="chalk-notices" />
            </div>
          </div>
          <ChalkTray />
        </section>
      </dialog>
    </>
  );
}
