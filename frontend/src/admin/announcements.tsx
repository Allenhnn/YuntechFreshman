import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../net/authApi';
import { NOTICE_KINDS } from '../net/announcementApi';
import { NoticeBody } from '../ui/noticeBody';
import { deleteNotice, listNotices, saveNotice, type AdminNotice, type NoticeDraft, type NoticeStatus } from './adminApi';
import { download, fromMarkdown } from './noticeFile';
import { Header, errorText, setLeaveGuard, time, useSlow, type PageProps } from './shared';

/** 公告: what the game's 佈告欄 shows. The list on the left, the chosen one (or a new one) on the right with a live preview. */
const SUBJECT_MAX = 60;
const BODY_MAX = 20_000;
const LEAVE = '有還沒儲存的修改，離開後會消失。確定要離開嗎？';

const today = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date());
const blank = (): NoticeDraft => ({ subject: '', kind: '更新', body: '', published_on: today(), status: 'draft', pinned: false });
const draftOf = ({ subject, kind, body, published_on, status, pinned }: AdminNotice): NoticeDraft => ({ subject, kind, body, published_on, status, pinned });
/** The server's order: pinned, then newest. */
const inOrder = (a: AdminNotice, b: AdminNotice): number => Number(b.pinned) - Number(a.pinned)
  || b.published_on.localeCompare(a.published_on) || Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id;

export function Announcements({ onSignOut }: PageProps): ReactNode {
  const [items, setItems] = useState<AdminNotice[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [confirming, setConfirming] = useState(false);
  /** The one being edited (null: a new one), its form, and the form as last saved. */
  const [current, setCurrent] = useState<AdminNotice | null>(null);
  const [form, setForm] = useState<NoticeDraft>(blank);
  const [saved, setSaved] = useState<NoticeDraft>(form);
  const file = useRef<HTMLInputElement>(null);
  const slow = useSlow(loading || saving);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError('');
    try {
      setItems(await listNotices());
    } catch (e) {
      // With something unsaved, stay: signing out would throw it away.
      if (e instanceof ApiError && e.status === 401 && mayLeave.current()) { onSignOut(e.message); return; }
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [onSignOut]);

  const mayLeave = useRef<() => boolean>(() => true);
  mayLeave.current = () => !dirty || window.confirm(LEAVE);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    setLeaveGuard(() => mayLeave.current());
    return () => setLeaveGuard(null);
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent): void => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const edit = (n: AdminNotice | null, draft = n ? draftOf(n) : blank()): void => {
    setCurrent(n);
    setForm(draft);
    setSaved(draft);
    setConfirming(false);
    setError('');
    setDone('');
  };
  const change = (c: Partial<NoticeDraft>): void => { setForm({ ...form, ...c }); setDone(''); };

  const run = async (work: () => Promise<void>): Promise<void> => {
    if (saving) return;
    setSaving(true);
    setError('');
    setDone('');
    try {
      await work();
    } catch (e) {
      setError(e instanceof ApiError && e.status === 401
        ? '登入已過期，還沒儲存。請先「下載 .md」留一份，重新登入後再匯入。' : errorText(e));
    } finally {
      setSaving(false);
    }
  };
  const save = (status: NoticeStatus): Promise<void> => run(async () => {
    if (!form.subject.trim()) throw new ApiError(422, '請填寫主旨');
    if (!form.body.trim()) throw new ApiError(422, '請填寫內文');
    if (!form.published_on) throw new ApiError(422, '請選擇公告日期');
    const n = await saveNotice(current?.id ?? null, { ...form, status });
    setItems((list) => [n, ...(list ?? []).filter((i) => i.id !== n.id)].sort(inOrder));
    edit(n);
    setDone(status === 'draft' ? '已存成草稿，玩家看不到' : '已發布，玩家打開佈告欄就看得到');
  });
  const remove = (n: AdminNotice): Promise<void> => run(async () => {
    await deleteNotice(n.id);
    setItems((list) => list?.filter((i) => i.id !== n.id) ?? null);
    edit(null);
    setDone('已刪除');
  });
  const importFile = async (f: File): Promise<void> => {
    if (!mayLeave.current()) return;
    const got = fromMarkdown(await f.text());
    if (got.body.length > BODY_MAX) { setError(`檔案太長，內文最多 ${BODY_MAX.toLocaleString('zh-TW')} 字`); return; }
    const fresh = blank();
    edit(null, fresh);
    setForm({ ...fresh, ...got, subject: (got.subject ?? '').slice(0, SUBJECT_MAX) });
    setDone(`已帶入「${f.name}」，還沒儲存`);
  };

  const live = current?.status === 'published';
  return (
    <main className="dash wide">
      <Header tab="announcements" busy={loading} onReload={() => void load()} onSignOut={(why) => { if (mayLeave.current()) onSignOut(why); }} />
      {slow && <p className="soft" role="status">伺服器剛醒來，可能要等一分鐘左右</p>}
      <div className="notices">
        <section aria-label="公告列表">
          <div className="actions">
            <button className="primary" disabled={saving} onClick={() => { if (mayLeave.current()) edit(null); }}>新增公告</button>
            <button disabled={saving} onClick={() => file.current?.click()}>匯入 .md</button>
            <input ref={file} type="file" accept=".md,.markdown,text/markdown" hidden
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importFile(f); }} />
          </div>
          {!items && loading && <p className="soft">讀取中…</p>}
          {items && !items.length && <p className="empty soft">還沒有公告</p>}
          <ul className={loading ? 'stale' : ''}>
            {items?.map((n) => (
              <li key={n.id}>
                <button className="panel notice-item" aria-pressed={current?.id === n.id} disabled={saving}
                  onClick={() => { if (current?.id !== n.id && mayLeave.current()) edit(n); }}>
                  <span><span className={`tag ${n.status === 'published' ? 'done' : 'doing'}`}>{n.status === 'published' ? '已發布' : '草稿'}</span>{n.pinned && <span className="tag open">置頂</span>}</span>
                  <b>{n.subject}</b>
                  <span className="soft">{n.kind}・{n.published_on.replaceAll('-', '/')}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <form className="panel editor" aria-label={current ? '編輯公告' : '新增公告'} onSubmit={(e) => { e.preventDefault(); void save(form.status); }}>
          <h2>{current ? '編輯公告' : '新增公告'}{dirty && <span className="soft">有未儲存的修改</span>}</h2>
          <label>主旨<input value={form.subject} maxLength={SUBJECT_MAX} onChange={(e) => change({ subject: e.target.value })} /></label>
          <div className="fields">
            <div className="segmented" role="group" aria-label="類型">
              {NOTICE_KINDS.map((k) => <button key={k} type="button" aria-pressed={form.kind === k} onClick={() => change({ kind: k })}>{k}</button>)}
            </div>
            <input type="date" aria-label="公告日期" value={form.published_on} onChange={(e) => change({ published_on: e.target.value })} />
            <label className="check"><input type="checkbox" checked={form.pinned} onChange={(e) => change({ pinned: e.target.checked })} />置頂</label>
          </div>
          <div className="write">
            <label>內文（Markdown）<textarea value={form.body} maxLength={BODY_MAX} rows={18} spellCheck={false}
              placeholder={'## 小標題\n一般文字，**粗體**，[連結](https://…)\n\n- 清單'} onChange={(e) => change({ body: e.target.value })} /></label>
            <div className="preview-col">
              <span>預覽</span>
              <div className="preview"><NoticeBody notice={{ ...form, subject: form.subject || '（主旨）' }} /></div>
            </div>
          </div>
          {error && <p className="err" role="alert">{error}</p>}
          {done && <p className="ok" role="status">{done}</p>}
          <div className="actions">
            {live ? (
              <>
                <button type="button" className="primary" disabled={saving || !dirty} onClick={() => void save('published')}>{saving ? '儲存中…' : '儲存修改'}</button>
                <button type="button" disabled={saving} onClick={() => void save('draft')}>改回草稿</button>
              </>
            ) : (
              <>
                <button type="button" className="primary" disabled={saving} onClick={() => void save('published')}>{saving ? '儲存中…' : '發布'}</button>
                <button type="button" disabled={saving || (!!current && !dirty)} onClick={() => void save('draft')}>存成草稿</button>
              </>
            )}
            <button type="button" disabled={!form.subject && !form.body} onClick={() => download(form)}>下載 .md</button>
            {current && <span className="soft">最後更新 {time(current.updated_at)}</span>}
            {current && (confirming ? (
              <span className="confirm">
                永久刪除，無法復原？
                <button type="button" className="danger" disabled={saving} onClick={() => void remove(current)}>確定刪除</button>
                <button type="button" disabled={saving} onClick={() => setConfirming(false)}>取消</button>
              </span>
            ) : <button type="button" className="danger-text" disabled={saving} onClick={() => setConfirming(true)}>刪除</button>)}
          </div>
        </form>
      </div>
    </main>
  );
}
