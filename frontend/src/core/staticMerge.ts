import { BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector3, type Camera, type Material, type Object3D, type Texture } from 'three';
import type { ResourceTracker } from './resources';

/**
 * Scenery is built from many small boxes and panels, and each is a draw call (two with its shadow). Once a
 * piece is finished, `mergeStatic` joins those that never move into one mesh per material.
 */

/** Pieces further apart than this stay separate, so what is behind you is still skipped (m). */
const CELL = 100;
/** A piece is left out once it is this many times its own radius away: some 6 pixels high on a 1080p screen. */
const TOO_SMALL = 300;

/** Marks something that moves, hides or changes material later, so it (and all under it) stays as it is. */
export function keepSeparate<T extends Object3D>(o: T): T {
  o.userData.keepSeparate = true;
  return o;
}

const TEXTURES = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'aoMap', 'lightMap', 'displacementMap'] as const;

/** An opaque untextured surface: its colour can go into the vertices, so different colours share a mesh. */
function isPlain(m: Material): m is MeshStandardMaterial {
  if (m.type !== 'MeshStandardMaterial' || m.transparent || m.alphaTest > 0 || !m.colorWrite || !m.depthWrite || m.vertexColors) return false;
  const s = m as MeshStandardMaterial;
  return s.emissive.getHex() === 0 && !s.wireframe && TEXTURES.every((k) => !(s as unknown as Record<string, Texture | null>)[k]);
}

/** Roughness to the nearest 0.1 on dull surfaces, where less than that does not show; glossy ones keep theirs. */
const sheen = (m: MeshStandardMaterial): number => (m.roughness < 0.4 ? m.roughness : Math.round(m.roughness * 10) / 10);

interface Bucket { material: Material; plain: boolean; castShadow: boolean; receiveShadow: boolean; attributes: string[]; meshes: Mesh[] }

/**
 * Joins the still meshes under `root`. Call it when the piece is finished and in place. With `within`, the
 * whole piece is hidden from further away than that: things in closed rooms, which cannot be seen from there.
 */
export function mergeStatic(root: Object3D, tracker: ResourceTracker, within = Infinity): void {
  root.updateWorldMatrix(true, true);
  const toRoot = new Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<string, Bucket>();
  const kept = new Set<BufferGeometry>();
  const at = new Vector3();

  const visit = (o: Object3D): void => {
    if (o !== root && (o.userData.keepSeparate || !o.visible)) {
      o.traverse((k) => { if (k instanceof Mesh) kept.add(k.geometry as BufferGeometry); });
      return;
    }
    for (const c of o.children) visit(c);
    if (o === root || !(o instanceof Mesh)) return;
    const g = o.geometry as BufferGeometry, material = o.material as Material | Material[];
    if (!mergeable(o, g, material)) { kept.add(g); return; }
    if (!g.boundingSphere) g.computeBoundingSphere();
    at.copy(g.boundingSphere!.center).applyMatrix4(o.matrixWorld).applyMatrix4(toRoot);
    const plain = isPlain(material);
    const attributes = (plain ? ['position', 'normal'] : Object.keys(g.attributes)).sort();
    const look = plain
      ? [sheen(material), material.metalness, material.side, material.flatShading, material.polygonOffset, material.polygonOffsetFactor, material.polygonOffsetUnits, material.envMapIntensity, material.fog].join()
      : material.uuid;
    const key = [look, o.castShadow, o.receiveShadow, attributes.join('+'), Math.floor(at.x / CELL), Math.floor(at.z / CELL)].join('|');
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { material, plain, castShadow: o.castShadow, receiveShadow: o.receiveShadow, attributes, meshes: [] }));
    b.meshes.push(o);
  };
  visit(root);

  const plainMaterials = new Map<string, Material>();
  const gone = new Set<BufferGeometry>();
  for (const [key, b] of buckets) {
    if (b.meshes.length < 2) { kept.add(b.meshes[0]!.geometry as BufferGeometry); continue; }
    const tint = b.plain && b.meshes.some((m) => !(m.material as MeshStandardMaterial).color.equals((b.material as MeshStandardMaterial).color));
    let material = b.material;
    if (tint) {
      const look = key.split('|')[0]!;
      let shared = plainMaterials.get(look);
      if (!shared) {
        const m = (b.material as MeshStandardMaterial).clone();
        m.color.set(0xffffff);
        m.vertexColors = true;
        m.roughness = sheen(b.material as MeshStandardMaterial);
        plainMaterials.set(look, (shared = tracker.material(m)));
      }
      material = shared;
    }
    const { geometry, centre } = join(b, toRoot, tint);
    const mesh = new Mesh(tracker.geometry(geometry), material);
    mesh.position.copy(centre); // transparent things are drawn far to near by their position
    mesh.castShadow = b.castShadow;
    mesh.receiveShadow = b.receiveShadow;
    for (const m of b.meshes) {
      gone.add(m.geometry as BufferGeometry);
      m.removeFromParent();
    }
    root.add(mesh);
  }
  for (const g of gone) if (!kept.has(g)) tracker.forget(g);
  root.updateWorldMatrix(false, true);
  watch(root, within);
}

function mergeable(o: Mesh, g: BufferGeometry, material: Material | Material[]): material is Material {
  return o.constructor === Mesh && !(o instanceof InstancedMesh) && !Array.isArray(material) && !o.children.length
    && o.frustumCulled && o.renderOrder === 0 && o.layers.mask === 1
    && !Object.hasOwn(o, 'onBeforeRender') && !o.customDepthMaterial && !Object.keys(g.morphAttributes).length
    && g.drawRange.start === 0 && g.drawRange.count === Infinity
    && !!g.getAttribute('position') && !!g.getAttribute('normal')
    && Object.values(g.attributes).every((a) => a instanceof BufferAttribute && !a.normalized && a.array instanceof Float32Array);
}

/** One geometry from a bucket's meshes, round its own centre in `root`'s space. */
function join(b: Bucket, toRoot: Matrix4, tint: boolean): { geometry: BufferGeometry; centre: Vector3 } {
  let vertices = 0, indices = 0;
  for (const m of b.meshes) {
    const n = m.geometry.getAttribute('position').count;
    vertices += n;
    indices += m.geometry.index?.count ?? n;
  }
  const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  const arrays = new Map(b.attributes.map((k) => [k, new Float32Array(vertices * b.meshes[0]!.geometry.getAttribute(k).itemSize)]));
  const colour = tint ? new Float32Array(vertices * 3) : null;
  const matrix = new Matrix4(), v = new Vector3();
  let v0 = 0, i0 = 0;
  for (const m of b.meshes) {
    const g = m.geometry as BufferGeometry, n = g.getAttribute('position').count;
    matrix.multiplyMatrices(toRoot, m.matrixWorld);
    const normals = matrix.clone().invert().transpose();
    for (const [k, to] of arrays) {
      const from = g.getAttribute(k) as BufferAttribute;
      if (k === 'position') for (let i = 0; i < n; i++) v.fromBufferAttribute(from, i).applyMatrix4(matrix).toArray(to, (v0 + i) * 3);
      else if (k === 'normal') for (let i = 0; i < n; i++) v.fromBufferAttribute(from, i).transformDirection(normals).toArray(to, (v0 + i) * 3);
      else to.set((from.array as Float32Array).subarray(0, n * from.itemSize), v0 * from.itemSize);
    }
    if (colour) { const c = (m.material as MeshStandardMaterial).color; for (let i = 0; i < n; i++) c.toArray(colour, (v0 + i) * 3); }
    // A mirrored piece has its triangles the other way round.
    const flip = matrix.determinant() < 0, count = g.index?.count ?? n;
    for (let i = 0; i < count; i++) {
      const j = flip ? i - (i % 3) + (2 - (i % 3)) : i;
      index[i0 + i] = v0 + (g.index ? g.index.getX(j) : j);
    }
    v0 += n;
    i0 += count;
  }
  const geometry = new BufferGeometry();
  for (const [k, a] of arrays) geometry.setAttribute(k, new BufferAttribute(a, a.length / vertices));
  if (colour) geometry.setAttribute('color', new BufferAttribute(colour, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.computeBoundingBox();
  const centre = geometry.boundingBox!.getCenter(new Vector3());
  geometry.translate(-centre.x, -centre.y, -centre.z);
  geometry.computeBoundingSphere();
  return { geometry, centre };
}

// --- Leaving out what is too small to see ---------------------------------------------------------

interface Piece { o: Object3D; x: number; y: number; z: number; reach: number }
interface Scenery { root: Object3D; whole: Piece | null; parts: Piece[] }
const sceneries: Scenery[] = [];

function watch(root: Object3D, within: number): void {
  const parts: Piece[] = [], lo = new Vector3(Infinity, Infinity, Infinity), hi = new Vector3(-Infinity, -Infinity, -Infinity), c = new Vector3();
  const visit = (o: Object3D): void => {
    if (o.userData.keepSeparate || !o.visible) return; // someone else decides about these
    for (const k of o.children) visit(k);
    if (!(o instanceof Mesh) || o instanceof InstancedMesh) return;
    const g = o.geometry as BufferGeometry;
    if (!g.getAttribute('position')) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    c.copy(g.boundingSphere!.center).applyMatrix4(o.matrixWorld);
    const r = g.boundingSphere!.radius * o.matrixWorld.getMaxScaleOnAxis();
    lo.min(c); hi.max(c);
    if (!o.children.length) parts.push({ o, x: c.x, y: c.y, z: c.z, reach: r * TOO_SMALL });
  };
  visit(root);
  const whole = within < Infinity && parts.length ? { o: root, x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2, z: (lo.z + hi.z) / 2, reach: within } : null;
  sceneries.push({ root, whole, parts });
}

/** Every few frames is enough: shows what is big enough to see from the camera, hides the rest. */
export function hideTooSmall(camera: Camera): void {
  const p = camera.position;
  const near = (q: Piece): boolean => (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2 < q.reach ** 2;
  for (let i = sceneries.length - 1; i >= 0; i--) {
    const s = sceneries[i]!;
    if (!s.root.parent) { sceneries.splice(i, 1); continue; } // taken down
    if (s.whole && (s.root.visible = near(s.whole)) === false) continue;
    for (const q of s.parts) q.o.visible = near(q);
  }
}
