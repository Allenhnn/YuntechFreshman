import { Frustum, Matrix4, Mesh, Sprite, Vector3, type Texture, type Camera, type Material, type Object3D, type WebGLRenderer } from 'three';
import { texturesOf } from './materialTextures';
import { canPaintAgain } from './paintedTexture';

/**
 * Phones and tablets: every painted texture you had walked past stayed on the GPU (180 MB at the start, over 500 MB
 * after a tour of the campus), until the phone closed the page and loaded it again (使用者 2026-12-29：頻繁重載). Above
 * BUDGET, those that have been out of view the longest are let go; `paintedTexture` paints them again when needed.
 */
const BUDGET = 110e6;
/** Never let go of anything seen this recently (ms): you may only have turned round. */
const REST_MS = 8000;
/** …unless there is far too much: running past building after building, 8 s is a long way (使用者 2026-12-30：路跑跑到一半重新整理). */
const FULL = BUDGET * 1.25, REST_FULL_MS = 2000;
/** Objects looked at per frame. */
const NODES = 160;
/** Painted textures this close (m) are kept and painted ahead whichever way you look, so that turning round does not stop the game: only while there is room. */
const NEAR = 45;

export interface TextureBudget {
  /** Call every frame, after drawing. */
  tick(now: number): void;
  /** Bytes of painted textures on the GPU, as of the last round (dev checks). */
  readonly bytes: number;
}

export function createTextureBudget(renderer: WebGLRenderer, scene: Object3D, camera: Camera): TextureBudget {
  const seenAt = new Map<Texture, number>();
  const frustum = new Frustum(), m = new Matrix4();
  let stack: { o: Object3D; shown: boolean }[] = [];
  let found = new Set<Texture>();
  let bytes = 0;
  /** Close by but not on the GPU yet: one is painted per frame. */
  const ahead = new Set<Texture>();
  const at = new Vector3();
  const near = (o: Mesh | Sprite): boolean => {
    if (o instanceof Sprite) return false;
    const s = o.geometry.boundingSphere; // three.js makes it for the first frame; none yet = not drawn yet
    return !!s && at.copy(s.center).applyMatrix4(o.matrixWorld).distanceTo(camera.position) - s.radius * o.matrixWorld.getMaxScaleOnAxis() < NEAR;
  };

  const onGpu = (t: Texture): boolean => (renderer.properties.get(t) as { __webglInit?: boolean }).__webglInit === true;
  const sizeOf = (t: Texture): number => {
    const { width = 0, height = 0 } = (t.image ?? {}) as { width?: number; height?: number };
    return width * height * 4 * (t.generateMipmaps ? 4 / 3 : 1);
  };

  /** The scene has been gone through: over the budget, the longest unseen go. */
  const settle = (now: number): void => {
    bytes = 0;
    const on: Texture[] = [];
    for (const t of seenAt.keys()) if (!found.has(t)) seenAt.delete(t); // taken down
    for (const t of found) if (onGpu(t)) { on.push(t); bytes += sizeOf(t); }
    if (bytes <= BUDGET) return;
    const rest = bytes > FULL ? REST_FULL_MS : REST_MS;
    on.sort((a, b) => seenAt.get(a)! - seenAt.get(b)!);
    for (const t of on) {
      if (bytes <= BUDGET || now - seenAt.get(t)! < rest) return;
      t.dispose();
      bytes -= sizeOf(t);
    }
  };

  return {
    get bytes() { return bytes; },
    tick(now) {
      if (!stack.length) {
        settle(now);
        stack = [{ o: scene, shown: true }];
        found = new Set();
      }
      for (const t of ahead) {
        ahead.delete(t);
        if (onGpu(t) || bytes + sizeOf(t) > BUDGET) continue;
        renderer.initTexture(t);
        bytes += sizeOf(t);
        break;
      }
      frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (let i = 0; i < NODES && stack.length; i++) {
        const { o, shown } = stack.pop()!;
        const here = shown && o.visible;
        for (const child of o.children) stack.push({ o: child, shown: here });
        if (!(o instanceof Mesh || o instanceof Sprite)) continue;
        let inView: boolean | null = null, close: boolean | null = null;
        const mats = o.material as Material | Material[];
        for (const mat of Array.isArray(mats) ? mats : [mats]) {
          for (const v of texturesOf(mat, now)) {
            if (!canPaintAgain(v)) continue;
            found.add(v);
            inView ??= here && o.layers.test(camera.layers) && (!o.frustumCulled || (o instanceof Sprite ? frustum.intersectsSprite(o) : frustum.intersectsObject(o)));
            close ??= here && near(o);
            if (inView || (close && bytes < BUDGET) || !seenAt.has(v)) seenAt.set(v, now);
            if (close && !onGpu(v)) ahead.add(v);
          }
        }
      }
    },
  };
}
