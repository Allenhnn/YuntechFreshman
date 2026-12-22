import { BoxGeometry, Camera, Color, InstancedMesh, Mesh, MeshBasicMaterial, Scene, Texture, WebGLRenderTarget, type Material, type Object3D, type WebGLRenderer } from 'three';
import type { Steps } from './steps';

/** Meshes sent to the GPU in one step, and the vertices after which a step is full. */
const MESHES = 8;
const VERTICES = 12_000;

/**
 * Sends the geometry and textures under `root` to the GPU ahead of time, a few per step. three.js otherwise
 * uploads them all in the first frame that shows them. It has no call for geometry alone, so the meshes are
 * drawn into a 1×1 target nobody looks at, with a material that writes nothing.
 */
export function* warmUp(renderer: WebGLRenderer, root: Object3D, skip: (o: Object3D) => boolean = () => false): Steps<void> {
  const w = kitOf(renderer);
  const kinds: Mesh[][] = [[], [], []]; // plain, instanced, instanced with colours: each keeps to one shader
  const textures = new Set<Texture>();
  root.traverse((o) => {
    if (!(o instanceof Mesh) || skip(o)) return;
    kinds[!(o instanceof InstancedMesh) ? 0 : o.instanceColor ? 2 : 1]!.push(o);
    for (const m of (Array.isArray(o.material) ? o.material : [o.material]) as Material[]) {
      for (const v of Object.values(m)) if (v instanceof Texture && !w.sent.has(v)) textures.add(v);
    }
  });
  for (const t of textures) {
    w.sent.add(t);
    if (!t.isRenderTargetTexture) renderer.initTexture(t);
    yield;
  }
  for (const [k, meshes] of kinds.entries()) {
    for (let i = 0; i < meshes.length;) {
      const batch: Mesh[] = [];
      for (let n = 0; i < meshes.length && batch.length < MESHES && n < VERTICES; i++) {
        batch.push(meshes[i]!);
        n += meshes[i]!.geometry.getAttribute('position').count;
      }
      draw(renderer, w, batch, w.materials[k]!);
      yield;
    }
  }
}

interface Kit { scene: Scene; camera: Camera; target: WebGLRenderTarget; materials: Material[]; sent: WeakSet<Texture> }
const kits = new WeakMap<WebGLRenderer, Kit>();
function kitOf(renderer: WebGLRenderer): Kit {
  let k = kits.get(renderer);
  if (!k) {
    const scene = new Scene();
    scene.matrixWorldAutoUpdate = false;
    k = {
      scene, camera: new Camera(), target: new WebGLRenderTarget(1, 1, { depthBuffer: false }), sent: new WeakSet(),
      materials: [0, 1, 2].map(() => new MeshBasicMaterial({ colorWrite: false, depthTest: false, depthWrite: false })),
    };
    kits.set(renderer, k);
    // Compile the three shaders now: the first interior is built behind the loading screen.
    const box = new BoxGeometry(), plain = new Mesh(box), many = new InstancedMesh(box, undefined, 1), tinted = new InstancedMesh(box, undefined, 1);
    tinted.setColorAt(0, new Color());
    [plain, many, tinted].forEach((m, i) => draw(renderer, k!, [m], k!.materials[i]!));
    many.dispose();
    tinted.dispose();
    box.dispose();
  }
  return k;
}

function draw(renderer: WebGLRenderer, w: Kit, batch: Mesh[], material: Material): void {
  const culled = batch.map((m) => m.frustumCulled);
  const before = renderer.getRenderTarget();
  for (const m of batch) m.frustumCulled = false;
  // Lent to the scene for one draw without `add`, which would take them away from their own parents.
  w.scene.children = batch;
  w.scene.overrideMaterial = material;
  renderer.setRenderTarget(w.target);
  renderer.render(w.scene, w.camera);
  renderer.setRenderTarget(before);
  w.scene.children = [];
  batch.forEach((m, i) => { m.frustumCulled = culled[i]!; });
}
