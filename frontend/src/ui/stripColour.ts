import { stripBare } from './uiScale';

/** How often (ms) the strip's colour is taken again. */
const EVERY = 400;

/**
 * Where the browser keeps the bare strip beside the notch (uiScale.ts), the strip takes the colour of the picture's
 * edge beside it, so that it reads as part of the game. Call right after the frame is drawn: later the canvas is blank.
 */
export function createStripColour(canvas: HTMLCanvasElement): { tick(now: number): void } {
  const dot = document.createElement('canvas');
  dot.width = dot.height = 1;
  const ctx = dot.getContext('2d', { willReadFrequently: true });
  let next = 0, last = '';
  return {
    tick(now) {
      if (!ctx || now < next || !stripBare()) return;
      next = now + EVERY;
      ctx.drawImage(canvas, 0, 0, Math.max(1, canvas.width * 0.02), canvas.height, 0, 0, 1, 1);
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      const colour = `rgb(${r}, ${g}, ${b})`;
      if (colour === last) return;
      last = colour;
      document.documentElement.style.background = document.body.style.background = colour;
    },
  };
}
