import { request } from './authApi';

/** 佈告欄的公告 (backend/app/api/announcement.py). Written in the dashboard (admin.html#announcements); only published ones come back here. */
export const NOTICE_KINDS = ['更新', '修正', '維修', '活動'] as const;
export type NoticeKind = typeof NOTICE_KINDS[number];

export interface Notice {
  id: number;
  subject: string;
  kind: NoticeKind;
  /** Markdown, as written. */
  body: string;
  /** YYYY-MM-DD */
  published_on: string;
  pinned: boolean;
}

const CACHE = 'yfm.notices';
const SEEN = 'yfm.notices.seen';

function read<T>(key: string): T[] | null {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return Array.isArray(v) ? v as T[] : null;
  } catch { return null; }
}
function write(key: string, v: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode or full: nothing is kept */ }
}

/** What the server last sent, for when it is asleep or out of reach; null when there never was an answer. */
export const cachedNotices = (): Notice[] | null => read<Notice>(CACHE);
/** Everything published, in the order to show it. */
export async function fetchNotices(): Promise<Notice[]> {
  const list = await request<Notice[]>('GET', '/announcements');
  write(CACHE, list);
  return list;
}

export function hasUnseen(list: Notice[]): boolean {
  const seen = new Set(read<number>(SEEN));
  return list.some((n) => !seen.has(n.id));
}
export const markSeen = (list: Notice[]): void => write(SEEN, list.map((n) => n.id));
