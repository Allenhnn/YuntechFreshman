/** Ctrl+Shift (Windows / Linux) or Cmd+Option / Cmd+Shift (Mac) with one of these opens the browser's developer tools. */
const LETTERS = new Set(['KeyC', 'KeyI', 'KeyJ']);

const opensDevtools = (e: KeyboardEvent): boolean =>
  e.code === 'F12' || (LETTERS.has(e.code) && ((e.ctrlKey && e.shiftKey) || (e.metaKey && (e.altKey || e.shiftKey))));

/**
 * The developer tools' shortcuts do nothing in the game (使用者 2026-12-27). Install before every other key listener, so
 * none of them takes the press for a game key. Only the keys: a page can't close off the browser's own menu.
 */
export function blockDevtoolsKeys(): () => void {
  const onKeyDown = (e: KeyboardEvent): void => {
    if (!opensDevtools(e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  window.addEventListener('keydown', onKeyDown, true);
  return () => window.removeEventListener('keydown', onKeyDown, true);
}
