import { Mesh, Sprite, type Texture, type Material, type Object3D, type WebGLRenderer } from 'three';
import { texturesOf } from './materialTextures';

/**
 * Phones close a page that uses too much memory and load it again (使用者 2026-12-22：玩到一半一直 reload). The game
 * paints hundreds of its textures on canvases, and each canvas stayed in memory after its picture had gone to the
 * GPU: about 320 MB kept twice. Here every painted texture that is on the GPU has its canvas swapped for a small PNG.
 *
 * Should three.js need the picture again (the texture was disposed and reused, repainted, or the phone took the GPU
 * away), it asks the stand-in whether it is `complete`: that brings the canvas back and three.js uploads it a frame
 * or so later, by itself.
 */

/** Objects looked at per frame. */
const NODES = 100;
/** A picture stays this long after it is first seen on the GPU (its other uses are being set up). */
const KEEP_MS = 4000;
/** Smaller canvases are not worth the trouble (px). */
const SMALLEST = 64 * 64;

interface Holder { data: unknown }

export interface CanvasSaver {
  /** Call every frame, after drawing. */
  tick(now: number): void;
}

export function createCanvasSaver(renderer: WebGLRenderer, scene: Object3D): CanvasSaver {
  const seenAt = new WeakMap<Texture['source'], number>();
  /** Brought back this often: a picture that keeps being repainted is left alone. */
  const returned = new WeakMap<Texture['source'], number>();
  let stack: Object3D[] = [];
  let looked = new Set<Material>();
  let busy = false;
  const queue: Texture[] = [];
  const pack = createPacker();

  const canvasOf = (t: Texture): HTMLCanvasElement | null => (t.source.data instanceof HTMLCanvasElement ? t.source.data : null);
  const uploaded = (t: Texture): boolean => {
    const p = renderer.properties.get(t) as { __webglInit?: boolean; __version?: number };
    return !!p.__webglInit && p.__version === t.version;
  };

  const look = (t: Texture, now: number): void => {
    const c = canvasOf(t);
    if (!c || c.width * c.height < SMALLEST || !uploaded(t) || (returned.get(t.source) ?? 0) > 1) return;
    const first = seenAt.get(t.source);
    if (first === undefined) seenAt.set(t.source, now);
    else if (now - first > KEEP_MS && !queue.includes(t)) queue.push(t);
  };

  const swap = async (t: Texture): Promise<void> => {
    const c = canvasOf(t), source = t.source, version = t.version;
    if (!c || !uploaded(t)) return;
    const png = await pack(c);
    if (!png || (source as Holder).data !== c || t.version !== version || !uploaded(t)) return;
    const original = new WeakRef(c); // still held by whoever repaints it, or by another texture
    const { width, height } = c;
    let coming = false;
    (source as Holder).data = {
      width, height,
      get complete() {
        if (coming) return false;
        coming = true;
        returned.set(source, (returned.get(source) ?? 0) + 1);
        seenAt.delete(source);
        const same = original.deref();
        if (same) { (source as Holder).data = same; return false; }
        void createImageBitmap(png).then((bmp) => {
          const back = document.createElement('canvas');
          back.width = width;
          back.height = height;
          back.getContext('2d')!.drawImage(bmp, 0, 0);
          bmp.close();
          (source as Holder).data = back;
        }, () => { coming = false; });
        return false;
      },
    };
  };

  return {
    tick(now) {
      if (!stack.length) { stack = [scene]; looked = new Set(); }
      for (let i = 0; i < NODES && stack.length; i++) {
        const o = stack.pop()!;
        for (const child of o.children) stack.push(child);
        if (!(o instanceof Mesh || o instanceof Sprite)) continue;
        const mats = o.material as Material | Material[];
        for (const m of Array.isArray(mats) ? mats : [mats]) {
          if (looked.has(m)) continue;
          looked.add(m);
          for (const v of texturesOf(m, now)) look(v, now);
        }
      }
      const next = busy ? undefined : queue.shift();
      if (!next) return;
      busy = true;
      void swap(next).catch(() => undefined).finally(() => { busy = false; });
    },
  };
}

/** Canvas → PNG: in a worker where the browser can, so a large picture never holds up a frame. */
function createPacker(): (c: HTMLCanvasElement) => Promise<Blob | null> {
  const here = (c: HTMLCanvasElement): Promise<Blob | null> => new Promise((done) => c.toBlob(done, 'image/png'));
  if (typeof OffscreenCanvas === 'undefined' || !('convertToBlob' in OffscreenCanvas.prototype)) return here;
  let worker: Worker | null = new Worker(new URL('./canvasSaver.worker.ts', import.meta.url), { type: 'module' });
  let answer: ((b: Blob | null) => void) | null = null;
  worker.onmessage = (e: MessageEvent<Blob | null>) => { answer?.(e.data); answer = null; };
  worker.onerror = () => { worker = null; answer?.(null); answer = null; };
  return async (c) => {
    if (!worker) return here(c);
    const bmp = await createImageBitmap(c);
    return new Promise((done) => { answer = done; worker!.postMessage(bmp, [bmp]); });
  };
}
