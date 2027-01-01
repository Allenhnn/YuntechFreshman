import Markdown, { type Components } from 'react-markdown';
import type { ReactNode } from 'react';
import type { Notice } from '../net/announcementApi';
import './noticeBody.css';

/** One notice as the board shows it. The dashboard's preview uses it too, so what you write is what players get. */
const ALLOWED = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'strong', 'em', 'ul', 'ol', 'li', 'a', 'blockquote', 'hr', 'code', 'pre', 'br', 'img'];

/** Links go to other sites (or a mailbox) and pictures come over https; any other address is dropped. */
const safeUrl = (url: string, key: string): string => ((key === 'src' ? /^https:\/\//i : /^(https?:\/\/|mailto:)/i).test(url) ? url : '');

const components: Components = {
  // The subject is the page's h3, so headings in the text start below it.
  h1: ({ children }) => <h4 className="nb-1">{children}</h4>,
  h2: ({ children }) => <h5 className="nb-2">{children}</h5>,
  h3: ({ children }) => <h6 className="nb-3">{children}</h6>,
  a: ({ href, children }) => (href ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> : <>{children}</>),
  img: ({ src, alt }) => (src ? <img src={src} alt={alt ?? ''} referrerPolicy="no-referrer" draggable={false} /> : <>{alt}</>),
};

export function NoticeMeta({ notice }: { notice: Pick<Notice, 'kind' | 'published_on' | 'pinned'> }): ReactNode {
  return (
    <span className="notice-meta">
      {notice.pinned && <b data-kind="置頂">置頂</b>}
      <b data-kind={notice.kind}>{notice.kind}</b>
      <time dateTime={notice.published_on}>{notice.published_on.replaceAll('-', '.')}</time>
    </span>
  );
}

export function NoticeBody({ notice }: { notice: Omit<Notice, 'id'> }): ReactNode {
  return (
    <article className="notice-page">
      <NoticeMeta notice={notice} />
      <h3>{notice.subject}</h3>
      {/* Raw HTML in the text is left out, never run. */}
      <div className="notice-body"><Markdown skipHtml allowedElements={ALLOWED} unwrapDisallowed urlTransform={safeUrl} components={components}>{notice.body}</Markdown></div>
    </article>
  );
}
