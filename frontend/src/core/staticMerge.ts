import { BufferAttribute, BufferGeometry, InstancedMesh, InterleavedBuffer, InterleavedBufferAttribute, Matrix4, Mesh, MeshStandardMaterial, Vector3, type Camera, type Material, type Object3D, type Texture } from 'three';
import { LIGHT_VIEW } from './phoneView';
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

/**
 * For `foldSheen`: opaque surfaces with at most a colour map. Colour, roughness and metalness all go into the
 * vertices, so only a different texture (or cut-out, or offset) still needs a mesh of its own.
 */
function isFoldable(m: Material, g: BufferGeometry): m is MeshStandardMaterial {
  if (m.type !== 'MeshStandardMaterial' || m.transparent || !m.colorWrite || !m.depthWrite || m.vertexColors) return false;
  const s = m as MeshStandardMaterial;
  return s.emissive.getHex() === 0 && !s.wireframe && (!s.map || !!g.getAttribute('uv'))
    && TEXTURES.every((k) => k === 'map' || !(s as unknown as Record<string, Texture | null>)[k]);
}

/** A standard material that takes its colour, roughness and metalness from the vertices, as `pack` writes them. */
function foldedMaterial(like: MeshStandardMaterial): MeshStandardMaterial {
  const m = like.clone();
  m.color.set(0xffffff);
  m.vertexColors = true;
  m.flatShading = false; // flat pieces bring flat normals
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float rough;\nattribute float metal;\nvarying vec2 vSheen;\n${shader.vertexShader}`
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= vColor.rgb;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSheen = vec2(rough, metal);');
    shader.fragmentShader = `varying vec2 vSheen;\n${shader.fragmentShader}`
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSheen.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSheen.y;');
  };
  m.customProgramCacheKey = () => 'foldSheen';
  return m;
}

interface Bucket { material: Material; plain: boolean; fold: boolean; castShadow: boolean; receiveShadow: boolean; attributes: string[]; meshes: Mesh[] }

/**
 * Joins the still meshes under `root`. Call it when the piece is finished and in place.
 * - `within`: the whole piece is hidden from further away than that: things in closed rooms, which cannot be
 *   seen from there.
 * - `foldSheen`: also joins materials that differ only in roughness, metalness or flat shading. Always on phones and
 *   tablets, where every draw call counts.
 */
export function mergeStatic(root: Object3D, tracker: ResourceTracker, { within = Infinity, foldSheen = LIGHT_VIEW }: { within?: number; foldSheen?: boolean } = {}): void {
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
    const fold = foldSheen && isFoldable(material, g);
    const plain = !fold && isPlain(material);
    const attributes = (fold ? ['position', 'normal', ...(material.map ? ['uv'] : [])] : plain ? ['position', 'normal'] : Object.keys(g.attributes)).sort();
    const look = fold
      ? ['fold', material.map?.uuid, material.alphaTest, material.side, material.shadowSide, material.polygonOffset, material.polygonOffsetFactor, material.polygonOffsetUnits, material.envMapIntensity, material.fog].join()
      : plain
      ? [sheen(material), material.metalness, material.side, material.flatShading, material.polygonOffset, material.polygonOffsetFactor, material.polygonOffsetUnits, material.envMapIntensity, material.fog].join()
      : material.uuid;
    const key = [look, o.castShadow, o.receiveShadow, attributes.join('+'), Math.floor(at.x / CELL), Math.floor(at.z / CELL)].join('|');
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { material, plain, fold, castShadow: o.castShadow, receiveShadow: o.receiveShadow, attributes, meshes: [] }));
    b.meshes.push(o);
  };
  visit(root);

  const plainMaterials = new Map<string, Material>();
  const gone = new Set<BufferGeometry>();
  for (const [key, b] of buckets) {
    if (b.meshes.length < 2) { kept.add(b.meshes[0]!.geometry as BufferGeometry); continue; }
    const tint = b.plain && b.meshes.some((m) => !(m.material as MeshStandardMaterial).color.equals((b.material as MeshStandardMaterial).color));
    let material = b.material;
    if (b.fold || tint) {
      const look = key.split('|')[0]!;
      let shared = plainMaterials.get(look);
      if (!shared) {
        const like = b.material as MeshStandardMaterial;
        const m = b.fold ? foldedMaterial(like) : like.clone();
        if (!b.fold) {
          m.color.set(0xffffff);
          m.vertexColors = true;
          m.roughness = sheen(like);
        }
        plainMaterials.set(look, (shared = tracker.material(m)));
      }
      material = shared;
    }
    const { geometry, centre } = join(b, toRoot, b.fold || tint);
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
    && Object.values(g.attributes).every((a) => (a instanceof BufferAttribute ? !a.normalized && a.array instanceof Float32Array : !!g.getAttribute('rough')));
}

/** The same shape with a normal per triangle, as flat shading draws it. */
function faceted(g: BufferGeometry): BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g.clone();
  f.computeVertexNormals();
  return f;
}

/** One geometry from a bucket's meshes, round its own centre in `root`'s space. */
function join(b: Bucket, toRoot: Matrix4, tint: boolean): { geometry: BufferGeometry; centre: Vector3 } {
  let vertices = 0, indices = 0;
  const pieces = b.meshes.map((m) => ({ m, g: b.fold && (m.material as MeshStandardMaterial).flatShading ? faceted(m.geometry as BufferGeometry) : m.geometry as BufferGeometry }));
  for (const { g } of pieces) {
    const n = g.getAttribute('position').count;
    vertices += n;
    indices += g.index?.count ?? n;
  }
  const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  const arrays = new Map(b.attributes.map((k) => [k, new Float32Array(vertices * b.meshes[0]!.geometry.getAttribute(k).itemSize)]));
  const colour = tint ? new Float32Array(vertices * 3) : null;
  const rough = b.fold ? new Float32Array(vertices) : null, metal = b.fold ? new Float32Array(vertices) : null;
  const matrix = new Matrix4(), v = new Vector3();
  let v0 = 0, i0 = 0;
  for (const { m, g } of pieces) {
    const n = g.getAttribute('position').count;
    matrix.multiplyMatrices(toRoot, m.matrixWorld);
    const normals = matrix.clone().invert().transpose();
    for (const [k, to] of arrays) {
      const from = g.getAttribute(k) as BufferAttribute;
      if (k === 'position') for (let i = 0; i < n; i++) v.fromBufferAttribute(from, i).applyMatrix4(matrix).toArray(to, (v0 + i) * 3);
      else if (k === 'normal') for (let i = 0; i < n; i++) v.fromBufferAttribute(from, i).transformDirection(normals).toArray(to, (v0 + i) * 3);
      else if (from instanceof BufferAttribute) to.set((from.array as Float32Array).subarray(0, n * from.itemSize), v0 * from.itemSize);
      else for (let i = 0, s = (from as BufferAttribute).itemSize; i < n * s; i++) to[v0 * s + i] = (from as BufferAttribute).getComponent(Math.floor(i / s), i % s); // packed by an earlier merge
    }
    if (colour) { const c = (m.material as MeshStandardMaterial).color; for (let i = 0; i < n; i++) c.toArray(colour, (v0 + i) * 3); }
    if (rough && metal) {
      const s = m.material as MeshStandardMaterial;
      rough.fill(s.roughness, v0, v0 + n);
      metal.fill(s.metalness, v0, v0 + n);
      for (let i = v0 * 3; i < (v0 + n) * 3; i++) colour![i] = Math.sqrt(colour![i]!); // see `pack`
    }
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
  if (rough && metal) {
    geometry.setAttribute('rough', new BufferAttribute(rough, 1));
    geometry.setAttribute('metal', new BufferAttribute(metal, 1));
  }
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.computeBoundingBox();
  const centre = geometry.boundingBox!.getCenter(new Vector3());
  geometry.translate(-centre.x, -centre.y, -centre.z);
  geometry.computeBoundingSphere();
  if (geometry.getAttribute('rough')) pack(geometry);
  return { geometry, centre };
}

/**
 * Folded pieces carry most of the campus's vertices, and are kept twice (for the GPU, and here). A byte a number is
 * enough for all but the place: normal and metalness go into four, colour and roughness into four, not 36. The colour
 * is stored as its square root, or the dark ones would lose their shades; the shader squares it (`foldedMaterial`).
 */
function pack(g: BufferGeometry): void {
  const four = (into: Int8Array | Uint8Array, three: string, one: string): void => {
    const top = into instanceof Int8Array ? 127 : 255, a = g.getAttribute(three), b = g.getAttribute(one);
    for (let i = 0; i < a.count; i++) {
      for (let k = 0; k < 3; k++) into[i * 4 + k] = Math.round(Math.min(1, a.getComponent(i, k)) * top);
      into[i * 4 + 3] = Math.round(Math.min(1, b.getX(i)) * top);
    }
    const data = new InterleavedBuffer(into, 4);
    g.setAttribute(three, new InterleavedBufferAttribute(data, 3, 0, true));
    g.setAttribute(one, new InterleavedBufferAttribute(data, 1, 3, true));
  };
  const n = g.getAttribute('position').count;
  four(new Int8Array(n * 4), 'normal', 'metal');
  four(new Uint8Array(n * 4), 'color', 'rough');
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
