import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../net/authApi';
import { listPlayers, type PlayerFilter, type PlayerPage, type PlayerSort } from './adminApi';
import { errorText, time, type PageProps } from './shared';

/** 已註冊玩家: everyone with an account of their own (password or Google), guests left out. */
const SORTS: [PlayerSort, string][] = [['new', '最新註冊'], ['played', '最近遊玩']];
const KIND = { password: '帳號密碼', google: 'Google' } as const;

export function PlayerList({ round, onSignOut }: PageProps & { round: number }): ReactNode {
  const [filter, setFilter] = useState<PlayerFilter>({ q: '', sort: 'new', page: 1 });
  const [search, setSearch] = useState('');
  const [data, setData] = useState<PlayerPage | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  /** Only the newest request may fill the list. */
  const latest = useRef(0);

  const load = useCallback(async (): Promise<void> => {
    const mine = ++latest.current;
    setBusy(true);
    setError('');
    try {
      const page = await listPlayers(filter);
      if (mine === latest.current) setData(page);
    } catch (e) {
      if (mine !== latest.current) return;
      if (e instanceof ApiError && e.status === 401) { onSignOut(e.message); return; }
      setError(errorText(e));
    }
    if (mine === latest.current) setBusy(false);
  }, [filter, onSignOut]);
  useEffect(() => {
    void load();
    return () => { latest.current++; };
  }, [load, round]);

  const change = (f: Partial<PlayerFilter>): void => setFilter({ ...filter, page: 1, ...f });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  return (
    <section className="panel players" aria-label="已註冊玩家">
      <h2>已註冊玩家{data && <span className="soft">{filter.q ? '符合 ' : '共 '}{data.total.toLocaleString('zh-TW')} 人，不含訪客</span>}</h2>
      <div className="filters">
        <div className="segmented" role="group" aria-label="排序">
          {SORTS.map(([s, label]) => <button key={s} aria-pressed={filter.sort === s} onClick={() => change({ sort: s })}>{label}</button>)}
        </div>
        <form role="search" onSubmit={(e) => { e.preventDefault(); change({ q: search.trim() }); }}>
          <input type="search" aria-label="搜尋暱稱或帳號" placeholder="搜尋暱稱或帳號" maxLength={100} value={search}
            onChange={(e) => { setSearch(e.target.value); if (!e.target.value && filter.q) change({ q: '' }); }} />
          <button>搜尋</button>
        </form>
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      {!data && busy && <p className="soft">讀取中…</p>}
      {data && data.items.length > 0 && (
        <div className={`scroll${busy ? ' stale' : ''}`} tabIndex={0} role="group" aria-label="玩家名單">
          <table>
            <thead><tr><th>暱稱</th><th>帳號</th><th>登入方式</th><th>註冊時間</th><th>最後登入</th><th>最後遊玩</th></tr></thead>
            <tbody>
              {data.items.map((p) => (
                <tr key={p.id}>
                  <td className="name">{p.display_name}{!p.is_active && <span className="tag open">已停用</span>}</td>
                  <td className="name">{p.username}</td>
                  <td>{KIND[p.kind]}</td>
                  <td>{time(p.created_at)}</td>
                  <td>{p.last_login_at ? time(p.last_login_at) : '–'}</td>
                  <td>{p.playing_now ? <span className="tag done">現在在玩</span> : p.last_played_at ? time(p.last_played_at) : '沒有存檔'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && !data.items.length && !busy && <p className="empty soft">{filter.q ? '找不到符合的玩家' : '還沒有人註冊'}</p>}
      {pages > 1 && (
        <nav aria-label="玩家名單分頁">
          <button disabled={busy || filter.page <= 1} onClick={() => change({ page: filter.page - 1 })}>上一頁</button>
          <span>第 {filter.page}／{pages} 頁</span>
          <button disabled={busy || filter.page >= pages} onClick={() => change({ page: filter.page + 1 })}>下一頁</button>
        </nav>
      )}
    </section>
  );
}
