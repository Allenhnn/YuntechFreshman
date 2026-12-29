import { Texture, type Material } from 'three';

/** Going through a material's fields for its textures is slow, and they hardly ever change: asked again after this long (ms). */
const FRESH_MS = 6000;
const known = new WeakMap<Material, { at: number; textures: readonly Texture[] }>();

export function texturesOf(m: Material, now: number): readonly Texture[] {
  const k = known.get(m);
  if (k && now - k.at < FRESH_MS) return k.textures;
  const textures: Texture[] = [];
  for (const key in m) {
    const v = (m as unknown as Record<string, unknown>)[key];
    if (v instanceof Texture) textures.push(v);
  }
  known.set(m, { at: now, textures });
  return textures;
}
