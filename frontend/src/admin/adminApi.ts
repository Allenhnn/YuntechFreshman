import { request } from '../net/authApi';
import type { Notice } from '../net/announcementApi';

/** Client for the report dashboard's API (backend/app/api/admin.py). Its login has nothing to do with player accounts. */
export const KINDS = ['畫面', '操作', '任務', '當機／卡頓', '其他'] as const;
export type Status = 'open' | 'doing' | 'done';
export type Show = Status | 'active' | 'all';

export interface AdminReport {
  id: number;
  kind: string;
  text: string;
  details: string;
  reply_email: string | null;
  status: Status;
  note: string;
  created_at: string;
  updated_at: string;
}
export interface ReportPage {
  items: AdminReport[];
  total: number;
  page: number;
  page_size: number;
  counts: Record<Status, number>;
}
export interface Filter { show: Show; kind: string; q: string; page: number }

const KEY = 'yfm.admin.token';
let token: string | null = null;
try { token = localStorage.getItem(KEY); } catch { /* private mode: signed in until the page closes */ }

export const signedIn = (): boolean => token !== null;
export function setToken(t: string | null): void {
  token = t;
  try { if (t === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, t); } catch { /* private mode */ }
}

export async function login(username: string, password: string): Promise<void> {
  setToken((await request<{ token: string }>('POST', '/admin/login', { username, password })).token);
}
export function listReports(f: Filter): Promise<ReportPage> {
  const q = new URLSearchParams({ show: f.show, page: String(f.page) });
  if (f.kind) q.set('kind', f.kind);
  if (f.q) q.set('q', f.q);
  return request('GET', `/admin/reports?${q.toString()}`, undefined, token);
}
export const updateReport = (id: number, change: { status?: Status; note?: string }): Promise<AdminReport> =>
  request('PATCH', `/admin/reports/${id}`, change, token);
export const deleteReport = (id: number): Promise<void> => request('DELETE', `/admin/reports/${id}`, undefined, token);

export interface PlayerDay { day: string; new: number; logins: number }
export interface PlayerStats {
  password: number;
  google: number;
  guest: number;
  /** Uploaded a save within the last minute; the game does about every 20 s while playing. */
  playing_now: number;
  played_7d: number;
  /** Oldest first, today last; every day is there. */
  days: PlayerDay[];
}
export const playerStats = (days: number): Promise<PlayerStats> => request('GET', `/admin/players?days=${days}`, undefined, token);

export type PlayerSort = 'new' | 'played';
export interface Player {
  id: string;
  username: string;
  display_name: string;
  kind: 'password' | 'google';
  is_active: boolean;
  created_at: string;
  last_login_at: string | null;
  /** Last uploaded save; null when there is none. */
  last_played_at: string | null;
  playing_now: boolean;
}
export interface PlayerPage { items: Player[]; total: number; page: number; page_size: number }
export interface PlayerFilter { q: string; sort: PlayerSort; page: number }
/** Registered players only, no guests. */
export function listPlayers(f: PlayerFilter): Promise<PlayerPage> {
  const q = new URLSearchParams({ sort: f.sort, page: String(f.page) });
  if (f.q) q.set('q', f.q);
  return request('GET', `/admin/players/list?${q.toString()}`, undefined, token);
}

export type NoticeStatus = 'draft' | 'published';
export interface AdminNotice extends Notice { status: NoticeStatus; created_at: string; updated_at: string }
export type NoticeDraft = Omit<AdminNotice, 'id' | 'created_at' | 'updated_at'>;
/** Drafts too, in the board's order. */
export const listNotices = (): Promise<AdminNotice[]> => request('GET', '/admin/announcements', undefined, token);
/** Without an id, a new one. */
export const saveNotice = (id: number | null, n: NoticeDraft): Promise<AdminNotice> =>
  (id === null ? request('POST', '/admin/announcements', n, token) : request('PUT', `/admin/announcements/${id}`, n, token));
export const deleteNotice = (id: number): Promise<void> => request('DELETE', `/admin/announcements/${id}`, undefined, token);
