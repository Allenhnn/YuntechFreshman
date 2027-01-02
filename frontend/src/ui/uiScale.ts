/**
 * Phones and tablets (使用者 2026-12-22：字體、HUD、所有 UI 依螢幕縮放): the whole DOM UI is laid out on a
 * virtual screen at least REF_SHORT px on its short side and then scaled down to the real one, so every
 * card, font, the HUD and the mini-games keep their desktop proportions. Desktop (mouse) is never scaled.
 *
 * `#ui-root` gets `--ui-s` (the scale) and is sized to the virtual screen; `--vw` / `--vh` are a hundredth of
 * that virtual screen, used in ui.css in place of vw / vh. `html.ui-portrait` marks an upright screen, `ui-phone` a phone.
 */
import { IOS } from '../input/touchBridge';

/** Short side (px) of the virtual screen the UI is laid out on: below it, the UI is scaled down. */
const REF_SHORT = 580;
/** Landscape also needs this much width for the HUD (minimap, quest card, hotbar side by side). */
const REF_LONG = 1000;

let scale = 1;

/** The current UI scale (1 on desktop): divide screen (client) px by it to get UI layout px. */
export function uiScale(): number {
  return scale;
}

/** Screen px at the left and right edges that the notch and the corners take: #ui-root starts after them, the canvas does not. */
export function safeSides(): { left: number; right: number } {
  const s = getComputedStyle(document.documentElement);
  return { left: parseFloat(s.scrollPaddingLeft) || 0, right: parseFloat(s.scrollPaddingRight) || 0 };
}

/** A screen with a shorter side under this (px) is a phone, else a tablet. */
const PHONE_BELOW = 600;

/** Typing with less than this share of the screen left means the on-screen keyboard is up. */
const KEYBOARD_BELOW = 0.8;

const typing = (): boolean => {
  const el = document.activeElement;
  return el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !/^(range|checkbox|radio|button)$/.test(el.type));
};

/**
 * iPhone Chrome, held sideways, starts the page past the notch and leaves a bare strip of the page's background beside
 * it (使用者 2027-01-02：旁邊還是有一條). Once a page that wide is scrolled over the strip it gets the whole width, as in
 * Safari. Returns how far the page is to stay scrolled. Everything here is `position: fixed`: nothing else moves.
 *
 * Some hold the page where it was instead. The picture then sits a strip's width to the right of where touches land
 * (使用者 2027-01-02：按跳沒反應，按蹲下的位置會跳), so once that is seen the page is left alone for good (`refused`).
 */
let covering = false, refused = false;

/** The browser keeps its bare strip beside the notch: the page starts after it. */
export function stripBare(): boolean {
  return refused && window.innerWidth > window.innerHeight;
}
function coverStrip(notch: number): number {
  const sideways = IOS && notch > 0 && window.innerWidth > window.innerHeight && Math.min(screen.width, screen.height) < PHONE_BELOW;
  covering = sideways && !refused && (covering || /CriOS/.test(navigator.userAgent) || window.outerWidth - window.innerWidth >= 20);
  const over = covering ? Math.round(notch) : 0, body = document.body.style;
  // The page's box moves along, so that shaking it (fx.ts), which ties the fixed things to that box, leaves them in place.
  body.width = covering ? '100%' : '';
  body.marginLeft = covering ? `${over}px` : '';
  return over;
}

/** Beside a strip the browser keeps, the page can still be laid out as wide as without it, its right end off the screen. */
function fitBeside(): void {
  const html = document.documentElement, game = document.getElementById('game');
  const off = stripBare() ? Math.max(0, html.clientWidth - window.innerWidth) : 0;
  html.style.setProperty('--off', `${off}px`);
  if (game) game.style.width = off ? `${window.innerWidth}px` : '';
}

export function installUiScale(root: HTMLElement): void {
  const html = document.documentElement;
  // The screen without the keyboard. While it is up the scale and the orientation stay as they were (使用者
  // 2026-12-22：取名字時跑版): only the space left over the keyboard gets shorter.
  let fullW = window.innerWidth, fullH = window.innerHeight;
  const apply = (): void => {
    const vv = window.visualViewport;
    const w = window.innerWidth;
    fitBeside();
    const seen = Math.min(window.innerHeight, vv && vv.scale < 1.01 ? vv.height : Infinity);
    if (!typing() || seen > fullH) { fullW = w; fullH = window.innerHeight; }
    else if (w !== fullW) { [fullW, fullH] = [w, Math.max(seen, fullW)]; } // turned over while typing
    const keyboard = typing() && seen < fullH * KEYBOARD_BELOW;
    const h = keyboard ? seen : fullH;
    const portrait = fullH > fullW;
    const short = Math.min(fullW, fullH), sides = safeSides();
    scale = Math.min(1, short / REF_SHORT, portrait ? 1 : (fullW - sides.left - sides.right) / REF_LONG);
    scale = Math.max(0.5, Math.round(scale * 1000) / 1000);
    root.style.setProperty('--ui-s', String(scale));
    // The size itself comes from CSS (ui.css), so turning the phone while the game loads, when this can't run for
    // seconds, still fits the screen (使用者 2026-12-22：載入畫面跑版). Only the keyboard needs numbers from here.
    root.style.height = keyboard ? `${h / scale}px` : '';
    root.style.top = keyboard && vv ? `${vv.offsetTop}px` : '0px'; // iOS slides the page up under the keyboard
    if (keyboard) root.style.setProperty('--vh', `${h / 100 / scale}px`); else root.style.removeProperty('--vh');
    html.classList.toggle('ui-portrait', portrait);
    html.classList.toggle('ui-scaled', scale < 1);
    html.classList.toggle('ui-phone', short < PHONE_BELOW);
    html.classList.toggle('ui-keyboard', keyboard);
    const over = coverStrip(sides.left);
    if (!keyboard && (window.scrollY || Math.abs(window.scrollX - over) > 1)) window.scrollTo(over, 0); // iOS leaves the page slid up
  };
  // Safari does not always honour touch-action: no zooming by a double tap or a pinch (使用者 2026-12-22).
  for (const zoom of ['dblclick', 'gesturestart']) document.addEventListener(zoom, (e) => e.preventDefault(), { passive: false });
  apply();
  // Just turned, iPhones may still tell the old size, with no word when it is right: looked at again a little later.
  let later: number[] = [];
  const turned = (): void => {
    apply();
    later.forEach((t) => window.clearTimeout(t));
    later = [250, 900].map((ms) => window.setTimeout(apply, ms));
  };
  // A page held back shows as a shifted visual viewport. Once may be the browser moving its bars (the scroll above puts
  // that right); several looks in a row, or again and again, is a browser that will not have it.
  let inRow = 0, inAll = 0;
  const watch = window.setInterval(() => {
    const vv = window.visualViewport;
    if (!covering || !vv || typing()) return;
    const held = vv.scale < 1.01 && vv.offsetLeft > 1;
    inRow = held ? inRow + 1 : 0;
    if (held) inAll++;
    if (inRow < 3 && inAll < 8) return;
    window.clearInterval(watch);
    refused = true;
    html.classList.add('strip-bare');
    turned();
  }, 200);
  window.addEventListener('resize', turned);
  window.addEventListener('orientationchange', turned);
  window.visualViewport?.addEventListener('resize', apply);
  window.visualViewport?.addEventListener('scroll', apply);
  // The keyboard goes a moment after the field is left (and focus may only move to the next field).
  document.addEventListener('focusin', apply);
  document.addEventListener('focusout', () => { window.setTimeout(apply, 60); window.setTimeout(apply, 400); });
}
