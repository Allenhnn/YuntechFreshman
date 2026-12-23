import { useEffect, useState, type ReactNode } from 'react';
import { ApiError, OfflineError } from '../net/authApi';

/** What the dashboard's tabs share: the header, error texts and the slow-server notice. */
export type Tab = 'reports' | 'players';
const TABS: [Tab, string][] = [['reports', '問題回報'], ['players', '玩家總覽']];

export interface PageProps {
  /** Leaves for the login form, with a reason to show there. */
  onSignOut: (notice: string) => void;
}

export function errorText(e: unknown): string {
  if (e instanceof OfflineError) return '連不上伺服器，請稍後再試';
  return e instanceof ApiError ? e.message : '發生錯誤，請再試一次';
}

/** True once `busy` has lasted a few seconds: the free server was asleep and takes about a minute to wake. */
export function useSlow(busy: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) { setSlow(false); return; }
    const id = window.setTimeout(() => setSlow(true), 5000);
    return () => window.clearTimeout(id);
  }, [busy]);
  return slow;
}

export function Header({ tab, busy, onReload, onSignOut }: PageProps & { tab: Tab; busy: boolean; onReload: () => void }): ReactNode {
  return (
    <header>
      <h1>{TABS.find(([t]) => t === tab)?.[1]}</h1>
      <nav className="tabs" aria-label="後台分頁">
        {TABS.map(([t, label]) => <a key={t} href={`#${t}`} aria-current={t === tab ? 'page' : undefined}>{label}</a>)}
      </nav>
      <button disabled={busy} onClick={onReload}>{busy ? '讀取中…' : '重新整理'}</button>
      <button onClick={() => onSignOut('')}>登出</button>
    </header>
  );
}
