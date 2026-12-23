import { StrictMode, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ApiError, OfflineError } from '../net/authApi';
import {
  KINDS, deleteReport, listReports, login, setToken, signedIn, updateReport,
  type AdminReport, type Filter, type ReportPage, type Show, type Status,
} from './adminApi';
import './admin.css';

/** 問題回報 dashboard (/admin.html): a page of its own, so none of the game is loaded. */
const STATUS: Record<Status, string> = { open: '未處理', doing: '處理中', done: '已解決' };
const STATUSES = Object.keys(STATUS) as Status[];
/** The count cards are the status filter; pressing the chosen one again goes back to 'active' (未處理＋處理中). */
const CARDS: [Show, string][] = [['open', '未處理'], ['doing', '處理中'], ['done', '已解決'], ['all', '全部']];
const NOTE_MAX = 2000;

const when = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const time = (iso: string): string => when.format(new Date(iso));

function errorText(e: unknown): string {
  if (e instanceof OfflineError) return '連不上伺服器，請稍後再試';
  return e instanceof ApiError ? e.message : '發生錯誤，請再試一次';
}

function gmailReply(r: AdminReport): string {
  const q = new URLSearchParams({ view: 'cm', fs: '1', to: r.reply_email ?? '', su: `[雲寶寶上學趣] 回覆你的問題回報：${r.kind}` });
  return `https://mail.google.com/mail/?${q.toString()}`;
}

/** True once `busy` has lasted a few seconds: the free server was asleep and takes about a minute to wake. */
function useSlow(busy: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) { setSlow(false); return; }
    const id = window.setTimeout(() => setSlow(true), 5000);
    return () => window.clearTimeout(id);
  }, [busy]);
  return slow;
}

function Login({ notice, onDone }: { notice: string; onDone: () => void }): ReactNode {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(notice);
  const slow = useSlow(busy);
  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await login(username, password);
      onDone();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <main className="login">
      <form className="panel" onSubmit={(e) => void submit(e)}>
        <h1>問題回報</h1>
        <p className="soft">雲寶寶上學趣・組員專用</p>
        <label>帳號<input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" required autoFocus /></label>
        <label>密碼<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></label>
        {error && <p className="err" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? '登入中…' : '登入'}</button>
        {slow && <p className="soft" role="status">伺服器剛醒來，可能要等一分鐘左右</p>}
      </form>
    </main>
  );
}

interface RowProps {
  report: AdminReport;
  open: boolean;
  onToggle: () => void;
  onChanged: (r: AdminReport) => void;
  onDeleted: () => void;
  /** Handles a session that ran out; true when it was that. */
  expired: (e: unknown) => boolean;
}

function Row({ report: r, open, onToggle, onChanged, onDeleted, expired }: RowProps): ReactNode {
  const [note, setNote] = useState(r.note);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const run = async (work: () => Promise<void>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      if (!expired(e)) setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const setStatus = (status: Status): Promise<void> => run(async () => onChanged(await updateReport(r.id, { status })));
  const saveNote = (): Promise<void> => run(async () => {
    const saved = await updateReport(r.id, { note });
    setNote(saved.note);
    onChanged(saved);
  });
  const remove = (): Promise<void> => run(async () => { await deleteReport(r.id); onDeleted(); });

  return (
    <li className={`panel row${open ? ' open' : ''}`}>
      <button className="row-head" aria-expanded={open} onClick={onToggle}>
        <span className={`tag ${r.status}`}>{STATUS[r.status]}</span>
        <span className="kind">{r.kind}</span>
        <span className="summary">{r.text}</span>
        {r.note && <span className="soft has-note">有備註</span>}
        <time className="soft" dateTime={r.created_at}>{time(r.created_at)}</time>
      </button>
      {open && (
        <div className="row-body">
          <p className="text">{r.text}</p>
          {r.details && <><h3>遊戲狀態</h3><pre>{r.details}</pre></>}
          {r.reply_email && (
            <p className="reply">
              <span>{r.reply_email}</span>
              <a className="button" href={gmailReply(r)} target="_blank" rel="noopener noreferrer">用 Gmail 回覆</a>
            </p>
          )}
          <h3>狀態</h3>
          <div className="segmented">
            {STATUSES.map((s) => (
              <button key={s} aria-pressed={s === r.status} disabled={busy} onClick={() => { if (s !== r.status) void setStatus(s); }}>{STATUS[s]}</button>
            ))}
          </div>
          <h3><label htmlFor={`note-${r.id}`}>內部備註（玩家看不到）</label></h3>
          <textarea id={`note-${r.id}`} value={note} maxLength={NOTE_MAX} rows={3} onChange={(e) => setNote(e.target.value)} />
          {error && <p className="err" role="alert">{error}</p>}
          <div className="actions">
            <button className="primary" disabled={busy || note === r.note} onClick={() => void saveNote()}>儲存備註</button>
            <span className="soft">#{r.id}・最後更新 {time(r.updated_at)}</span>
            {confirming ? (
              <span className="confirm">
                永久刪除，無法復原？
                <button className="danger" disabled={busy} onClick={() => void remove()}>確定刪除</button>
                <button disabled={busy} onClick={() => setConfirming(false)}>取消</button>
              </span>
            ) : <button className="danger-text" disabled={busy} onClick={() => setConfirming(true)}>刪除</button>}
          </div>
        </div>
      )}
    </li>
  );
}

function Dashboard({ onSignOut }: { onSignOut: (notice: string) => void }): ReactNode {
  const [filter, setFilter] = useState<Filter>({ show: 'active', kind: '', q: '', page: 1 });
  const [search, setSearch] = useState('');
  const [data, setData] = useState<ReportPage | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState<number | null>(null);
  const slow = useSlow(busy);
  /** Only the newest request may fill the list. */
  const latest = useRef(0);

  const expired = useCallback((e: unknown): boolean => {
    if (!(e instanceof ApiError) || e.status !== 401) return false;
    onSignOut(e.message);
    return true;
  }, [onSignOut]);

  const load = useCallback(async (): Promise<void> => {
    const mine = ++latest.current;
    setBusy(true);
    setError('');
    try {
      const page = await listReports(filter);
      if (mine !== latest.current) return;
      const last = Math.max(1, Math.ceil(page.total / page.page_size));
      if (filter.page > last) { setFilter({ ...filter, page: last }); return; } // the last page was emptied
      setData(page);
      setBusy(false);
    } catch (e) {
      if (mine !== latest.current || expired(e)) return;
      setError(errorText(e));
      setBusy(false);
    }
  }, [filter, expired]);
  useEffect(() => {
    void load();
    return () => { latest.current++; };
  }, [load]);

  const change = (f: Partial<Filter>): void => { setOpenId(null); setFilter({ ...filter, page: 1, ...f }); };
  /** The report stays in the list until the next reload even when its new status no longer matches the filter. */
  const changed = (r: AdminReport): void => setData((d) => {
    const old = d?.items.find((i) => i.id === r.id);
    if (!d || !old) return d;
    const counts = { ...d.counts };
    counts[old.status]--;
    counts[r.status]++;
    return { ...d, counts, items: d.items.map((i) => (i.id === r.id ? r : i)) };
  });

  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  const count = (s: Show): number | string => {
    if (!data) return '–';
    const { open, doing, done } = data.counts;
    return s === 'all' ? open + doing + done : data.counts[s as Status];
  };
  const filtered = filter.show !== 'active' || !!filter.kind || !!filter.q;
  return (
    <main className="dash">
      <header>
        <h1>問題回報</h1>
        <button disabled={busy} onClick={() => void load()}>{busy ? '讀取中…' : '重新整理'}</button>
        <button onClick={() => onSignOut('')}>登出</button>
      </header>
      <section className="counts" aria-label="各狀態數量">
        {CARDS.map(([s, label]) => (
          <button key={s} className="panel" aria-pressed={filter.show === s} onClick={() => change({ show: filter.show === s ? 'active' : s })}>
            <b>{count(s)}</b><span>{label}</span>
          </button>
        ))}
      </section>
      <section className="filters" aria-label="篩選">
        <div className="segmented" role="group" aria-label="類型">
          {['', ...KINDS].map((k) => <button key={k} aria-pressed={filter.kind === k} onClick={() => change({ kind: k })}>{k || '所有類型'}</button>)}
        </div>
        <form role="search" onSubmit={(e) => { e.preventDefault(); change({ q: search.trim() }); }}>
          <input type="search" aria-label="搜尋回報內容" placeholder="搜尋回報內容" maxLength={100} value={search}
            onChange={(e) => { setSearch(e.target.value); if (!e.target.value && filter.q) change({ q: '' }); }} />
          <button>搜尋</button>
        </form>
      </section>
      {error && <p className="err" role="alert">{error}</p>}
      {slow && <p className="soft" role="status">伺服器剛醒來，可能要等一分鐘左右</p>}
      {data && (
        <>
          <ul className={busy ? 'stale' : ''}>
            {data.items.map((r) => (
              <Row key={r.id} report={r} open={openId === r.id} onToggle={() => setOpenId(openId === r.id ? null : r.id)}
                onChanged={changed} onDeleted={() => { setOpenId(null); void load(); }} expired={expired} />
            ))}
          </ul>
          {!data.items.length && !busy && <p className="empty soft">{filtered ? '沒有符合條件的回報' : '目前沒有待處理的回報'}</p>}
          {pages > 1 && (
            <nav aria-label="分頁">
              <button disabled={busy || filter.page <= 1} onClick={() => change({ page: filter.page - 1 })}>上一頁</button>
              <span>第 {filter.page}／{pages} 頁，共 {data.total} 則</span>
              <button disabled={busy || filter.page >= pages} onClick={() => change({ page: filter.page + 1 })}>下一頁</button>
            </nav>
          )}
        </>
      )}
    </main>
  );
}

function App(): ReactNode {
  const [inside, setInside] = useState(signedIn);
  const [notice, setNotice] = useState('');
  const signOut = useCallback((why: string): void => { setToken(null); setNotice(why); setInside(false); }, []);
  return inside ? <Dashboard onSignOut={signOut} /> : <Login notice={notice} onDone={() => { setNotice(''); setInside(true); }} />;
}

createRoot(document.getElementById('admin-root')!).render(<StrictMode><App /></StrictMode>);
