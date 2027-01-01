import { ChalkLayer, ChalkTray } from './chalkTray';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cachedNotices, fetchNotices, hasUnseen, markSeen, type Notice } from '../net/announcementApi';
import { Icon } from './icons';
import { NoticeBody, NoticeMeta } from './noticeBody';
import { TOUCH } from './touch';
import './bulletinBoard.css';

/** 進網頁先彈出佈告欄（使用者 2027-01-01）: it comes down by itself once per page load, on the login page or the lobby, whichever is first. */
let greeted = false;

/** `launcher` false: only the board that comes down by itself, without the button (login page). */
export function BulletinBoard({ tap, launcher = true }: { tap: () => void; launcher?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  /** Asked for as soon as the menu shows (the free server may need a minute to wake) and again each time the board opens. Until then, what it said last time. */
  const [notices, setNotices] = useState<Notice[] | null>(cachedNotices);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [unseen, setUnseen] = useState(() => hasUnseen(notices ?? []));
  const [openId, setOpenId] = useState<number | null>(null);
  /** Where the list was, and which notice was read, for the way back. */
  const left = useRef({ id: 0, scroll: 0 });
  const notice = notices?.find(n => n.id === openId);
  const page = notice ? 'notice-' + notice.id : 'list';

  const load = useCallback(async () => {
    setState('loading');
    try {
      const fresh = await fetchNotices();
      setNotices(fresh);
      if (dialog.current?.open) markSeen(fresh);
      setUnseen(hasUnseen(fresh));
      setState('ready');
    } catch {
      setState('failed');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const board = dialog.current;
    if (!closing || !board) return;
    let active = true;
    // A cancelled or disabled animation must still release the modal and restore focus.
    Promise.allSettled(board.getAnimations().map(animation => animation.finished)).then(() => {
      if (!active) return;
      board.close();
      left.current = { id: 0, scroll: 0 };
      setOpenId(null);
      setClosing(false);
    });
    return () => { active = false; };
  }, [closing]);

  // A new page starts at its top; the list comes back where it was left.
  useLayoutEffect(() => {
    if (!dialog.current?.open) return;
    log.current!.scrollTop = page === 'list' ? left.current.scroll : 0;
    dialog.current.querySelector<HTMLElement>(page === 'list' ? '[data-notice="' + left.current.id + '"]' : '.bulletin-back')
      ?.focus({ preventScroll: true });
  }, [page]);

  // Nothing to show yet: wait for the server, but never drop over someone who has already started typing or pressing.
  useEffect(() => {
    if (greeted) return;
    const started = (): void => { greeted = true; };
    window.addEventListener('pointerdown', started, true);
    window.addEventListener('keydown', started, true);
    return () => {
      window.removeEventListener('pointerdown', started, true);
      window.removeEventListener('keydown', started, true);
    };
  }, []);
  useEffect(() => {
    if (greeted || !notices?.length) return;
    greeted = true;
    open();
  });

  function show() {
    tap();
    open();
  }
  function open() {
    dialog.current?.showModal();
    log.current!.scrollTop = 0;
    if (notices) { markSeen(notices); setUnseen(false); }
    if (state !== 'loading') void load(); // what is on the board stays until the answer is in
  }
  function read(id: number) {
    tap();
    left.current = { id, scroll: log.current!.scrollTop };
    setOpenId(id);
  }
  function dismiss() {
    if (closing) return;
    tap();
    setClosing(true);
  }
  const retry = <button className="bulletin-retry" onClick={() => { tap(); void load(); }}>再試一次</button>;

  return (
    <>
      {launcher && <button className="bulletin-launch" aria-haspopup="dialog" aria-label={unseen ? '佈告欄，有新公告' : '佈告欄'} onClick={show}>
        <Icon name="megaphone" size={24} /><span>佈告欄</span>
        {unseen && <i className="bulletin-dot" />}
      </button>}
      <dialog ref={dialog} className="bulletin" aria-labelledby="bulletin-title" data-closing={closing}
        onCancel={e => { e.preventDefault(); dismiss(); }}
        onClick={e => { if (e.target === e.currentTarget) dismiss(); }}>
        <section>
          <div className="chalk-surface">
            <header className={notice ? 'chalk-text reading' : 'chalk-text'}>
              <h2 id="bulletin-title"><Icon name="megaphone" size={30} />佈告欄</h2>
            </header>
            <ChalkLayer id="chalk-heading" />
            {notice && (
              <button className="bulletin-back" aria-label="返回公告列表" onClick={() => { tap(); setOpenId(null); }}>
                <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M15 4l-8 8 8 8" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </button>
            )}
            <button className="bulletin-close" aria-label="收起佈告欄" onClick={dismiss}>
              <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 16l8-8 8 8" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
          </div>
          <div ref={log} className="bulletin-log" tabIndex={0} role="region" aria-label={notice ? '公告內容' : '公告列表'}>
            <div key={page} className="chalk-surface">
              <div className="chalk-text">
                {notice ? <NoticeBody notice={notice} /> : <>
                  {notices && state === 'failed' && <p className="bulletin-note" role="status">暫時連不上，這是上次看到的公告{retry}</p>}
                  {!!notices?.length && (
                    <ul className="bulletin-list">
                      {notices.map(n => (
                        <li key={n.id}>
                          <button data-notice={n.id} onClick={() => read(n.id)}>
                            <NoticeMeta notice={n} />
                            <span className="subject">{n.subject}</span>
                            <span className="go" aria-hidden="true">›</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {notices?.length === 0 && state !== 'failed' && <p className="bulletin-empty">目前沒有公告</p>}
                  {!notices && (state === 'failed'
                    ? <p className="bulletin-empty" role="status">暫時連不上{retry}</p>
                    : <p className="bulletin-empty" role="status">公告載入中…</p>)}
                </>}
              </div>
              <ChalkLayer id="chalk-notices" />
            </div>
          </div>
          {/* 手機、平板沒有粉筆和板擦（使用者 2027-01-01）: a finger there only reads and scrolls. */}
          {!TOUCH && <ChalkTray page={page} />}
        </section>
      </dialog>
    </>
  );
}
