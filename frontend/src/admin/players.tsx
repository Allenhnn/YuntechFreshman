import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ApiError } from '../net/authApi';
import { PlayerList } from './playerList';
import { playerStats, type PlayerDay, type PlayerStats } from './adminApi';
import { Header, errorText, useSlow, type PageProps } from './shared';

/** 玩家總覽: how many players there are, how they sign in, and new accounts and sign-ins per day. */
const RANGES = [7, 30, 90] as const;
const KINDS = [['password', '帳號密碼'], ['google', 'Google'], ['guest', '訪客']] as const;

const num = (n: number): string => n.toLocaleString('zh-TW');
/** 2026-12-24 -> 12/24 */
const short = (day: string): string => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;

/** A round step (1, 2, 5, 10, 20…) so that two of them reach `max`. */
function tickStep(max: number): number {
  const need = Math.max(1, max / 2);
  const ten = 10 ** Math.floor(Math.log10(need));
  return ([1, 2, 5, 10].find((m) => m * ten >= need) ?? 10) * ten;
}

/** One column per day. Hover, or focus and use the arrow keys, for a day's number; the table below holds them all. */
function DayChart({ title, note, days, value }: { title: string; note: string; days: PlayerDay[]; value: (d: PlayerDay) => number }): ReactNode {
  const [at, setAt] = useState<number | null>(null);
  const step = tickStep(Math.max(...days.map(value)));
  const top = step * 2;
  const total = days.reduce((sum, d) => sum + value(d), 0);
  const last = days.length - 1;
  const onKey = (e: KeyboardEvent): void => {
    const to = { ArrowLeft: (at ?? last) - 1, ArrowRight: (at ?? last) + 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setAt(Math.min(last, Math.max(0, to)));
  };
  const shown = at === null ? undefined : days[at];
  return (
    <figure className="panel chart">
      <figcaption><h2>{title}</h2><p className="soft">{note}</p></figcaption>
      <div className="plot">
        {[top, step, 0].map((t) => <span key={t} className="tick" style={{ bottom: `${(t / top) * 100}%` }}>{num(t)}</span>)}
        <div className="cols" tabIndex={0} role="group" aria-label={`${title}長條圖，用左右鍵看每一天`} onKeyDown={onKey}
          onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setAt(last); }} onBlur={() => setAt(null)} onPointerLeave={() => setAt(null)}>
          {days.map((d, i) => (
            <span key={d.day} className={i === at ? 'col on' : 'col'} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}>
              <i style={{ height: `${(value(d) / top) * 100}%` }} />
            </span>
          ))}
          {shown && at !== null && (
            <output className="tip" style={{ left: `${((at + 0.5) / days.length) * 100}%`, transform: `translateX(${-((at + 0.5) / days.length) * 100}%)` }}>
              <b>{num(value(shown))} 人</b> {short(shown.day)}
            </output>
          )}
        </div>
      </div>
      <div className="x-axis soft">{[0, Math.floor(last / 2), last].map((i) => <span key={i}>{short(days[i]!.day)}</span>)}</div>
      <details>
        <summary>看每天的數字</summary>
        {total === 0 ? <p className="soft">這段時間沒有資料</p> : (
          <table>
            <thead><tr><th>日期</th><th>人數</th></tr></thead>
            <tbody>{[...days].reverse().map((d) => <tr key={d.day}><td>{d.day}</td><td>{num(value(d))}</td></tr>)}</tbody>
          </table>
        )}
      </details>
    </figure>
  );
}

function Kinds({ stats, total }: { stats: PlayerStats; total: number }): ReactNode {
  return (
    <figure className="panel chart">
      <figcaption><h2>帳號類型</h2><p className="soft">綁定 Google 的都算 Google；訪客註冊後就不再算訪客</p></figcaption>
      <div className="kind-bar" aria-hidden>
        {KINDS.map(([k, label]) => stats[k] > 0 && <i key={k} className={k} style={{ flexGrow: stats[k] }} title={`${label} ${num(stats[k])} 人`} />)}
      </div>
      <dl className="kinds">
        {KINDS.map(([k, label]) => (
          <div key={k}>
            <dt><i className={k} aria-hidden />{label}</dt>
            <dd><b>{num(stats[k])}</b> 人 <span className="soft">{total ? Math.round((stats[k] / total) * 100) : 0}%</span></dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}

export function Players({ onSignOut }: PageProps): ReactNode {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const slow = useSlow(busy);
  /** Goes up on 重新整理, so the list reloads with the numbers. */
  const [round, setRound] = useState(0);
  /** Only the newest request may fill the page. */
  const latest = useRef(0);

  const load = useCallback(async (): Promise<void> => {
    const mine = ++latest.current;
    setBusy(true);
    setError('');
    try {
      const s = await playerStats(days);
      if (mine === latest.current) setStats(s);
    } catch (e) {
      if (mine !== latest.current) return;
      if (e instanceof ApiError && e.status === 401) { onSignOut(e.message); return; }
      setError(errorText(e));
    }
    if (mine === latest.current) setBusy(false);
  }, [days, onSignOut]);
  useEffect(() => {
    void load();
    return () => { latest.current++; };
  }, [load]);

  const total = stats ? stats.password + stats.google + stats.guest : 0;
  const today = stats?.days[stats.days.length - 1];
  const tiles: [string, number | undefined][] = [
    ['現在在玩', stats?.playing_now], ['全部玩家', stats ? total : undefined], ['近 7 天有玩', stats?.played_7d], ['今天新增', today?.new], ['今天登入', today?.logins],
  ];
  return (
    <main className="dash">
      <Header tab="players" busy={busy} onReload={() => { void load(); setRound((n) => n + 1); }} onSignOut={onSignOut} />
      {error && <p className="err" role="alert">{error}</p>}
      {slow && <p className="soft" role="status">伺服器剛醒來，可能要等一分鐘左右</p>}
      <section className="counts tiles" aria-label="玩家人數">
        {tiles.map(([label, n]) => <div key={label} className="panel"><b>{n === undefined ? '–' : num(n)}</b><span>{label}</span></div>)}
      </section>
      <PlayerList round={round} onSignOut={onSignOut} />
      {stats && (
        <div className={`charts${busy ? ' stale' : ''}`}>
          <Kinds stats={stats} total={total} />
          <div className="segmented" role="group" aria-label="時間範圍">
            {RANGES.map((r) => <button key={r} aria-pressed={r === days} onClick={() => setDays(r)}>近 {r} 天</button>)}
          </div>
          <DayChart title="每日新增玩家" note="包含訪客；同一個人可能建立好幾個訪客帳號" days={stats.days} value={(d) => d.new} />
          <DayChart title="每日登入人數" note="同一人一天算一次。保持登入、直接回來玩的人不會留下登入紀錄，實際人數會更多" days={stats.days} value={(d) => d.logins} />
        </div>
      )}
      <p className="soft">「現在在玩」是最近 1 分鐘內有存檔的人，停在主選單或暫停的人可能沒算到；按「重新整理」更新。離線遊玩的人不會算進來。日期以台灣時間計算。</p>
    </main>
  );
}
