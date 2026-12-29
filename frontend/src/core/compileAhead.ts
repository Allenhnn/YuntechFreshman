import { Group, Mesh, type Camera, type Material, type Object3D, type Scene, type WebGLRenderer } from 'three';
import type { Steps } from './steps';

/** Materials handed over in one step. */
const BATCH = 24;

/**
 * Gets the shaders of everything in `scene` ready, hidden things too, a few per step: three.js otherwise does it when
 * a thing is first drawn, and the game stops for a moment whenever you turn toward something new.
 */
export function* compileAhead(renderer: WebGLRenderer, scene: Scene, camera: Camera): Steps<void> {
  const seen = new Set<Material>(), meshes: Object3D[] = [];
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    let fresh = false;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material]) as Material[]) if (!seen.has(m)) { seen.add(m); fresh = true; }
    if (fresh) meshes.push(o);
  });
  yield;
  const lent = new Group();
  for (let i = 0; i < meshes.length; i += BATCH) {
    lent.children = meshes.slice(i, i + BATCH); // lent without `add`, which would take them from their own parents
    try { renderer.compile(lent, camera, scene); } finally { lent.children = []; }
    yield;
  }
}
