import { NOTICE_KINDS, type NoticeKind } from '../net/announcementApi';
import type { NoticeDraft } from './adminApi';

/** A notice as a .md file: what the form holds goes in the front matter, the text below it. */
export function toMarkdown(n: NoticeDraft): string {
  return `---\nsubject: ${JSON.stringify(n.subject)}\nkind: ${n.kind}\ndate: ${n.published_on}\npinned: ${n.pinned}\n---\n\n${n.body}\n`;
}

/** Reads back such a file, or any other Markdown: then a first line `# …` is the subject. Whatever is missing is left out. */
export function fromMarkdown(text: string): Partial<NoticeDraft> & { body: string } {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const front = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(src);
  const out: Partial<NoticeDraft> & { body: string } = { body: (front ? src.slice(front[0].length) : src).trim() };
  for (const line of front?.[1].split('\n') ?? []) {
    const at = line.indexOf(':');
    const key = line.slice(0, at).trim();
    let value = line.slice(at + 1).trim();
    if (/^".*"$/.test(value)) { try { value = String(JSON.parse(value)); } catch { /* as written */ } }
    if (key === 'subject' || key === 'title') out.subject = value;
    else if (key === 'kind' && NOTICE_KINDS.includes(value as NoticeKind)) out.kind = value as NoticeKind;
    else if (key === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) out.published_on = value;
    else if (key === 'pinned') out.pinned = value === 'true';
  }
  const title = out.subject === undefined ? /^# +(.+)(?:\n|$)/.exec(out.body) : null;
  if (title) {
    out.subject = title[1].trim();
    out.body = out.body.slice(title[0].length).trim();
  }
  return out;
}

export function download(n: NoticeDraft): void {
  const url = URL.createObjectURL(new Blob([toMarkdown(n)], { type: 'text/markdown;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${n.published_on}-${n.subject.replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 40) || '公告'}.md`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
