/**
 * The size (CSS px) the game's canvas really has on the screen. Not `window.innerWidth` / `innerHeight`: phones and
 * tablets report those late, or for a moment the wrong way round, when they are turned or the browser's bars slide
 * away, and then the picture was drawn for another shape and squeezed into the canvas (使用者 2026-12-29：角色、地圖變扁).
 */
let canvas: HTMLElement | null = null;
let w = 0, h = 0;

const read = (): boolean => {
  const nw = canvas?.clientWidth || window.innerWidth, nh = canvas?.clientHeight || window.innerHeight;
  if (nw === w && nh === h) return false;
  w = nw;
  h = nh;
  return true;
};

export const viewWidth = (): number => { if (!w) read(); return w; };
export const viewHeight = (): number => { if (!h) read(); return h; };

export interface View {
  /** Call as each frame starts: true when the canvas's size, or the screen's pixel density, is another one. (Not at once: a canvas given a new size is blank until it is drawn on.) */
  changed(): boolean;
  dispose(): void;
}

export function watchView(el: HTMLElement): View {
  canvas = el;
  read();
  let density = window.devicePixelRatio, look = false;
  const note = (): void => { look = true; };
  const seen = new ResizeObserver(note);
  seen.observe(el);
  window.addEventListener('resize', note);
  return {
    changed() {
      if (!look) return false;
      look = false;
      const other = density !== window.devicePixelRatio;
      density = window.devicePixelRatio;
      return read() || other;
    },
    dispose() {
      seen.disconnect();
      window.removeEventListener('resize', note);
    },
  };
}
