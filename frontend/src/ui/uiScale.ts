/**
 * Phones and tablets (使用者 2026-12-22：字體、HUD、所有 UI 依螢幕縮放): the whole DOM UI is laid out on a
 * virtual screen at least REF_SHORT px on its short side and then scaled down to the real one, so every
 * card, font, the HUD and the mini-games keep their desktop proportions. Desktop (mouse) is never scaled.
 *
 * `#ui-root` gets `--ui-s` (the scale) and is sized to the virtual screen; `--vw` / `--vh` are a hundredth of
 * that virtual screen, used in ui.css in place of vw / vh. `html.ui-portrait` marks an upright screen.
 */

/** Short side (px) of the virtual screen the UI is laid out on: below it, the UI is scaled down. */
const REF_SHORT = 580;
/** Landscape also needs this much width for the HUD (minimap, quest card, hotbar side by side). */
const REF_LONG = 1000;

let scale = 1;

/** The current UI scale (1 on desktop): divide screen (client) px by it to get UI layout px. */
export function uiScale(): number {
  return scale;
}

export function installUiScale(root: HTMLElement): void {
  const html = document.documentElement;
  const apply = (): void => {
    const w = window.innerWidth, h = window.innerHeight;
    const portrait = h > w;
    const short = Math.min(w, h), long = Math.max(w, h);
    scale = Math.min(1, short / REF_SHORT, portrait ? 1 : long / REF_LONG);
    scale = Math.max(0.5, Math.round(scale * 1000) / 1000);
    root.style.setProperty('--ui-s', String(scale));
    root.style.width = `${w / scale}px`;
    root.style.height = `${h / scale}px`;
    root.style.setProperty('--vw', `${w / 100 / scale}px`);
    root.style.setProperty('--vh', `${h / 100 / scale}px`);
    html.classList.toggle('ui-portrait', portrait);
    html.classList.toggle('ui-scaled', scale < 1);
  };
  apply();
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', apply);
  window.visualViewport?.addEventListener('resize', apply);
}
