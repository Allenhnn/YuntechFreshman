import { useEffect, useRef, useState, type ReactNode } from 'react';
import { actions, useGame } from '../state/store';
import { storyActions, useStory } from '../state/story';
import { storyEvents } from '../story/storyRuntime';
import { CONTACTS } from '../story/chatData';
import { deletePhoto, listPhotos, type Photo } from '../state/album';
import { AchievementList } from './achievements';
import { useApi } from './api';
import { TapHint, TOUCH, useTutTask } from './touch';
import { useEscape } from './escape';
import { SettingsPanel } from './menus';
import { Face } from './story';
import { Icon, Rich } from './icons';

interface AppSpec {
  id: string;
  label: string;
  icon: string;
  color: string;
  run?: () => void;
}

/** Album: thumbnails newest first; one opens full size with download and delete. */
function Album(): ReactNode {
  const api = useApi();
  const version = useGame((s) => s.albumVersion);
  const [photos, setPhotos] = useState<(Photo & { url: string })[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    let live = true, urls: string[] = [];
    void listPhotos().then((list) => {
      if (!live) return;
      const withUrls = list.map((p) => ({ ...p, url: URL.createObjectURL(p.blob) }));
      urls = withUrls.map((p) => p.url);
      setPhotos(withUrls);
    });
    return () => {
      live = false;
      for (const u of urls) URL.revokeObjectURL(u);
    };
  }, [version]);

  const current = photos?.find((p) => p.id === open) ?? null;
  if (current) {
    const download = (): void => {
      const a = document.createElement('a');
      const d = new Date(current.at);
      a.href = current.url;
      a.download = `雲寶寶_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}.jpg`;
      a.click();
      api.click();
    };
    const remove = (): void => {
      void deletePhoto(current.id).then(() => {
        setOpen(null);
        actions.bumpAlbum();
      });
      api.click();
    };
    return (
      <div className="album-view">
        <img src={current.url} alt={current.label} />
        <div className="album-caption">{current.label}　{new Date(current.at).toLocaleString('zh-TW', { hour12: false })}</div>
        <div className="album-actions">
          <button className="btn small" onClick={() => { api.click(); setOpen(null); }}>返回</button>
          <button className="btn small" onClick={download}>下載</button>
          <button className="btn small danger" onClick={remove}>刪除</button>
        </div>
      </div>
    );
  }
  if (!photos) return <div className="desc">讀取中…</div>;
  if (!photos.length) return <div className="desc album-empty">還沒有照片。打開「相機」拍一張吧！</div>;
  return (
    <div className="album-grid">
      {photos.map((p) => (
        <button key={p.id} className="album-thumb" onClick={() => { api.click(); setOpen(p.id); }} title={p.label}>
          <img src={p.url} alt={p.label} />
        </button>
      ))}
    </div>
  );
}

/**
 * 聊天室: threads, then one thread with bubbles and the quick replies the story offers. The whole screen, in the
 * look of the opening messages (使用者 2026-12-29; story.tsx MessagePhone).
 */
function Chat({ clock, onBack, backHint }: { clock: string; onBack: () => void; backHint?: ReactNode }): ReactNode {
  const api = useApi();
  const phone = useStory((s) => s.phone);
  const friends = useStory((s) => s.progress.flags.friends) ?? [];
  const [open, setOpen] = useState<string | null>(phone.focus);
  const end = useRef<HTMLDivElement>(null);
  const names = [...new Set([...CONTACTS, ...friends, ...Object.keys(phone.threads)])];
  useEffect(() => { if (phone.focus) { setOpen(phone.focus); storyActions.focusThread(null); } }, [phone.focus]);
  useEscape(() => { if (!open) return false; setOpen(null); return true; }, 2); // Esc: thread → list
  useEffect(() => { if (open) storyActions.readThread(open); }, [open, phone.threads]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [open, phone.threads]);
  if (open) {
    const msgs = phone.threads[open] ?? [];
    const story = phone.replies[open] ?? [];
    const replies = story.length ? story : storyEvents.chatTopics(open);
    const typing = storyEvents.chatTyping(open);
    return (
      <div className="vn-chat chat-app" key={open}>
        <header>
          <button className="chat-back" aria-label="返回聊天列表" onClick={() => { api.click(); setOpen(null); }}>‹</button>
          <Face who={open} mood="happy" /><span className="chat-who"><b>{open}</b><small>{typing ? '輸入中…' : '在線上'}</small></span>
        </header>
        <div className="vn-msgs">
          <small>{msgs.length ? `今天 ${clock}` : '還沒有訊息'}</small>
          {msgs.map((m, i) => <p key={i} className={m.me ? 'me' : ''}><Rich t={m.text} /></p>)}
          {typing && <p className="typing" role="status" aria-label="輸入中"><s /><s /><s /></p>}
          <div ref={end} />
        </div>
        <div className="chat-replies">
          {replies.length ? replies.map((r) => <button key={r.id} onClick={() => { api.click(); storyEvents.chat(open, r.id); }}><Rich t={r.text} /></button>)
            : <span>{typing ? '等對方回覆…' : '沒有可以聊的話題'}</span>}
        </div>
      </div>
    );
  }
  return (
    <div className="vn-chat chat-app">
      <header><button className="chat-back" aria-label="返回手機桌面" onClick={onBack}>‹{backHint}</button><b>聊天室</b></header>
      <div className="chat-list">
        {names.map((n) => {
          const msgs = phone.threads[n] ?? [];
          const lastMsg = msgs[msgs.length - 1];
          return (
            <button key={n} className="chat-row" onClick={() => { api.click(); setOpen(n); }}>
              <Face who={n} mood="happy" />
              <span><b>{n}</b><small><Rich t={lastMsg ? lastMsg.text : '沒有訊息'} /></small></span>
              {(phone.unread[n] ?? 0) > 0 && <em>{phone.unread[n]}</em>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** 點名系統: a 4-digit keypad for the open digital roll call. */
function Rollcall(): ReactNode {
  const api = useApi();
  const rc = useStory((s) => s.phone.rollcall);
  const [code, setCode] = useState('');
  const [state, setState] = useState<'idle' | 'ok' | 'bad'>('idle');
  const press = (k: string): void => {
    api.click();
    setState('idle');
    if (k === '⌫') setCode((c) => c.slice(0, -1));
    else if (code.length < 4) setCode((c) => c + k);
  };
  const submit = (): void => {
    if (code.length !== 4) return;
    if (storyEvents.rollcallCode(code)) { setState('ok'); actions.toast('✅ 數位點名簽到成功'); }
    else { setState('bad'); setCode(''); }
  };
  if (!rc && state !== 'ok') return <div className="desc rc-none">目前沒有進行中的點名 <Icon name="checkCircle" /></div>;
  return (
    <div className="rc">
      <div className="rc-course">{rc?.course ?? '已簽到'}</div>
      {state === 'ok' ? <div className="rc-ok"><Icon name="checkCircle" size={30} /> 簽到成功！</div> : (
        <>
          <div className={`rc-code${state === 'bad' ? ' bad' : ''}`}>{[0, 1, 2, 3].map((i) => <span key={i}>{code[i] ?? ''}</span>)}</div>
          <div className="rc-msg">{state === 'bad' ? <><Icon name="closeCircle" /> 點名碼錯誤，請重試</> : '輸入 4 位數點名碼'}</div>
          <div className="rc-keys">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'].map((k) => (
              <button key={k} className={k === '✓' ? 'go' : ''} disabled={k === '✓' && code.length !== 4} onClick={() => (k === '✓' ? submit() : press(k))}><Rich t={k} /></button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Your own arm holding the phone from the lower right (使用者 2026-12-29 示意圖), in the phone's 292 × 600 units; it runs on past the screen's edge. */
function PhoneHand(): ReactNode {
  const arm = 'M 1240 1600 C 1000 1270 640 790 458 612 C 410 565 372 532 328 504 C 314 513 300 513 284 506 C 256 494 238 472 238 446 C 239 418 252 388 278 380 C 300 374 330 374 346 382 C 364 392 363 414 355 432 C 349 446 345 456 343 466 C 420 490 490 555 545 618 C 760 870 1120 1330 1330 1600 Z';
  return (
    <svg className="phone-hand" viewBox="220 360 1120 1250" preserveAspectRatio="xMinYMin meet" aria-hidden="true">
      <defs>
        <clipPath id="phone-hand-clip"><path d={arm} /></clipPath>
      </defs>
      {/* its shadow, drawn: Safari cuts whatever a CSS filter is on (使用者 2026-12-30：手會不見) */}
      {[4, 8].map((y) => <path key={y} d={arm} transform={`translate(0 ${y})`} fill="#000" stroke="#000" strokeWidth={y} opacity="0.1" />)}
      <path d={arm} fill="#fbfaf6" />
      {/* the cel-shaded underside of the mitt and the arm */}
      <g clipPath="url(#phone-hand-clip)" fill="none" stroke="#dcdad3" strokeLinecap="round">
        <path d="M 236 458 C 250 500 290 520 326 500 C 372 528 410 561 458 608 C 640 786 1000 1266 1240 1596" strokeWidth="34" />
      </g>
      <path d={arm} fill="none" stroke="#17130f" strokeWidth="5" strokeLinejoin="round" />
    </svg>
  );
}

export function PhoneDrawer(): ReactNode {
  const api = useApi();
  const minutes = useGame((s) => s.gameMinutes);
  const page = useGame((s) => s.phonePage);
  const unread = useStory((s) => Object.values(s.phone.unread).reduce((a, b) => a + b, 0));
  useEscape(() => { if (page === 'home') return false; actions.setPhonePage('home'); return true; }); // Esc: app → home
  const toBag = useTutTask() === 'bag';
  const teaching = useStory((s) => !!s.live.tutorial); // 新手教學: its card is hidden here, so the ✕ says how to put the phone away
  const rcOpen = useStory((s) => !!s.phone.rollcall);
  const sport = useGame((s) => !!s.sport);
  const setPage = (p: typeof page): void => {
    api.click();
    actions.setPhonePage(p);
  };
  const hh = String(Math.floor((minutes % 1440) / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');

  const apps: AppSpec[] = [
    {
      id: 'map', label: '地圖', icon: '🗺️', color: '#cfe8ff',
      run: () => {
        api.closeModal();
        api.toggleMap();
      },
    },
    { id: 'bag', label: '背包', icon: '🎒', color: '#ffe3c2', run: () => api.toggleModal('inventory') },
    // Phones and tablets have no keys for these (使用者 2026-12-22：HUD 按鈕移進手機).
    ...(TOUCH && !sport ? [{ id: 'quests', label: '任務', icon: '📋', color: '#ffe9a8', run: () => api.toggleModal('quests') }] : []),
    ...(TOUCH ? [{ id: 'say', label: '對話', icon: '⌨️', color: '#d9f3ef', run: () => api.openModal('chat') }] : []),
    ...(TOUCH ? [{ id: 'pause', label: '暫停', icon: '⏸', color: '#ffd6c9', run: () => { api.closeModal(); api.pause(); } }] : []), // 使用者 2026-12-23
    { id: 'cam', label: '相機', icon: '📷', color: '#ffd9e0', run: api.openCamera },
    { id: 'album', label: '相簿', icon: '🖼️', color: '#fff1b8', run: () => setPage('album') },
    { id: 'settings', label: '設定', icon: '⚙️', color: '#e5e5e5', run: () => setPage('settings') },
    { id: 'home', label: '回出生點', icon: '🏠', color: '#d7f5dd', run: api.respawn },
    { id: 'msg', label: '聊天室', icon: '💬', color: '#e8e0ff', run: () => setPage('chat') },
    { id: 'rollcall', label: '點名系統', icon: '✅', color: '#d6f0ff', run: () => setPage('rollcall') },
    { id: 'ach', label: '成就', icon: '🏆', color: '#ffe08a', run: () => setPage('ach') }, // 使用者 2026-12-29
  ];

  return (
    <>
    <div className="phone-focus" aria-hidden="true" />
    <div className={`phone${page === 'chat' ? ' chatting' : ''}`} role="dialog" aria-label="手機">
      <div className="screen-inner">
        <div className="notch" />
        <div className="statusbar">
          <span>{hh}:{mm}</span>
          <span><Icon name="signal" /> <Icon name="battery" /></span>
        </div>
        {page === 'home' ? (
          <div className="apps">
            {apps.map((a) => (
              <button key={a.id} className="app" disabled={!a.run} onClick={a.run} title={a.run ? a.label : '即將推出'}>
                <span className="ico" style={{ background: a.color }}><Rich t={a.icon} />{a.id === 'msg' && unread > 0 && <em className="badge">{unread}</em>}{a.id === 'rollcall' && rcOpen && <em className="badge">!</em>}</span>
                {a.label}
                {toBag && a.id === 'bag' && <TapHint text="點背包" side="bottom" />}
              </button>
            ))}
          </div>
        ) : page === 'chat' ? (
          <Chat clock={`${hh}:${mm}`} onBack={() => setPage('home')} backHint={toBag && <TapHint text="先返回" side="bottom" />} />
        ) : (
          <div className="page">
            <div className="modal-head">
              <h2 style={{ fontSize: 17 }}>{page === 'album' ? '相簿' : page === 'rollcall' ? '點名系統' : page === 'ach' ? '成就' : '設定'}</h2>
              <button className="btn small" onClick={() => setPage('home')}>返回{toBag && <TapHint text="先返回" side="left" />}</button>
            </div>
            {page === 'album' ? <Album /> : page === 'rollcall' ? <Rollcall /> : page === 'ach' ? <AchievementList /> : <SettingsPanel />}
          </div>
        )}
        <div style={{ flex: page === 'home' ? 1 : 0 }} />
        <div className="home-bar" />
      </div>
      <PhoneHand />
    </div>
    <button className="phone-x interactive" aria-label="關閉手機" onClick={() => { api.click(); api.closeModal(); }}>
      <Icon name="close" size={28} />
      {teaching && !toBag && <TapHint text={TOUCH ? '點這裡關閉' : '按 P、Esc 或點這裡關閉'} side="left" />}
    </button>
    </>
  );
}
