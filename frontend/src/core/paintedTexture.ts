import { CanvasTexture, type Texture } from 'three';
import { LIGHT_VIEW } from './phoneView';

/**
 * A texture painted on a canvas. A desktop paints it at once. Phones and tablets close a page that uses too much
 * memory (使用者 2026-12-29：手機開幾秒就「can't open this page」): the campus has some 800 of these pictures, 680 MB
 * of canvases before the first frame. There it is painted only when three.js wants to send it to the GPU, and the
 * canvas is given back right after; should it be needed again (the phone took the GPU away), it is painted again.
 *
 * So `paint` may run late, or more than once: it must not change anything outside itself, nor draw from a random
 * sequence that others use.
 */
type Paint = (g: CanvasRenderingContext2D) => void;
const paints = new WeakMap<Texture, Paint>();
/** Pictures that paint themselves again; by source, which a texture's clones share. */
const again = new WeakSet<Texture['source']>();

/** Whether the GPU's copy can be let go of (`dispose`): it comes back by itself when it is drawn. */
export const canPaintAgain = (t: Texture): boolean => again.has(t.source);

export function paintedTexture(w: number, h: number, paint: Paint): CanvasTexture {
  const t = LIGHT_VIEW ? late(w, h, paint) : new CanvasTexture(canvasOf(w, h, paint));
  paints.set(t, paint);
  return t;
}

/** Shows what the texture's `paint` draws now. */
export function repaint(t: Texture): void {
  const g = t.image instanceof HTMLCanvasElement ? t.image.getContext('2d') : null;
  if (g) paints.get(t)?.(g);
  t.needsUpdate = true;
}

function canvasOf(w: number, h: number, paint: Paint): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) paint(g);
  return c;
}

function late(w: number, h: number, paint: Paint): CanvasTexture {
  let canvas: HTMLCanvasElement | null = null;
  const standIn = {
    width: w, height: h,
    /** three.js asks this just before it uploads, and then reads the picture from the texture again. */
    get complete(): boolean {
      canvas = canvasOf(w, h, paint);
      t.source.data = canvas;
      queueMicrotask(giveBack); // for a clone, which has the same source but not `onUpdate`
      return true;
    },
  };
  const giveBack = (): void => {
    if (!canvas) return;
    (t.source as { data: unknown }).data = standIn;
    canvas.width = canvas.height = 0; // Safari keeps the memory until the canvas is collected otherwise
    canvas = null;
  };
  const t = new CanvasTexture(standIn as unknown as HTMLCanvasElement);
  t.onUpdate = giveBack;
  again.add(t.source);
  return t;
}
