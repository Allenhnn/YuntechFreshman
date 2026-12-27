import { Box3, BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, type Material, type MeshStandardMaterial, type Object3D, type Scene } from 'three';
import type { ResourceTracker } from '../core/resources';
import { RAPIER } from '../physics/physics';
import { MOUND_BOX, liftMesh, moundAt, moundSide, type LiftAttribute } from './mound';

export interface Mound {
  /** Raises what was put into the scene and the physics world since the last call. */
  lift(): void;
  /** What was added since the last call stands at the right height already. */
  skip(): void;
  dispose(): void;
}

/** The raised ground of mound.ts in the scene: its own lawn and collider, and everything modelled at y = 0 lifted onto it. */
export function createMound(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, ground: Material): Mound {
  const { x0, z0, x1, z1 } = MOUND_BOX, w = x1 - x0, d = z1 - z0;
  // Lawn: only the raised part; the flat plane under it stays.
  const lawn = liftMesh(new Map<string, LiftAttribute>([
    ['position', { array: new Float32Array([x0, 0, z0, x0, 0, z1, x1, 0, z1, x1, 0, z0]), size: 3 }],
    ['normal', { array: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), size: 3 }],
    ['uv', { array: new Float32Array([x0, -z0, x0, -z1, x1, -z1, x1, -z0].map((q) => q / 4)), size: 2 }],
  ]), [0, 1, 2, 0, 2, 3])!;
  const geo = new BufferGeometry(), p = lawn.attributes.get('position')!.array;
  for (const [k, a] of lawn.attributes) geo.setAttribute(k, new BufferAttribute(a.array, a.size));
  const kept: number[] = [];
  for (let i = 0; i < lawn.index.length; i += 3) { const t = [...lawn.index.subarray(i, i + 3)]; if (t.some((v) => p[v * 3 + 1]! > 1e-4)) kept.push(...t); }
  geo.setIndex(kept);
  const map = (ground as MeshStandardMaterial).map;
  const mat = tracker.material(ground.clone()) as MeshStandardMaterial;
  if (map) { mat.map = tracker.texture(map.clone()); mat.map.repeat.set(1, 1); }
  const mesh = new Mesh(tracker.geometry(geo), mat);
  mesh.name = 'mound';
  mesh.receiveShadow = true;
  scene.add(mesh);
  // Heights every metre, column by column (Rapier's order), as the flat campus ground does it.
  const heights = new Float32Array((w + 1) * (d + 1));
  for (let c = 0; c <= w; c++) for (let r = 0; r <= d; r++) heights[c * (d + 1) + r] = moundAt(x0 + c, z0 + r);
  tracker.collider(physics.createCollider(RAPIER.ColliderDesc.heightfield(d, w, heights, { x: w, y: 1, z: d }).setTranslation((x0 + x1) / 2, 0, (z0 + z1) / 2)));

  const seenObjects = new WeakSet<Object3D>(), seenColliders = new Set<number>();
  const box = new Box3(), local = new Matrix4();
  const raise = (o: Object3D, h: number): void => {
    o.parent?.updateWorldMatrix(true, false);
    const e = local.copy(o.parent?.matrixWorld ?? local.identity()).elements, s = e[4]! ** 2 + e[5]! ** 2 + e[6]! ** 2;
    o.position.x += (h * e[1]!) / s; o.position.y += (h * e[5]!) / s; o.position.z += (h * e[9]!) / s;
    if (!o.matrixAutoUpdate) o.updateMatrix();
    o.updateWorldMatrix(false, true);
  };
  const visit = (o: Object3D): void => {
    box.setFromObject(o);
    if (box.isEmpty()) return;
    const side = moundSide([[box.min.x, box.min.z], [box.max.x, box.min.z], [box.max.x, box.max.z], [box.min.x, box.max.z]]);
    if (side === 'out') return;
    if (side === 'top') { raise(o, moundAt((box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2)); return; }
    if (o instanceof InstancedMesh) {
      const a = o.instanceMatrix.array, m = o.matrixWorld.elements;
      for (let i = 0; i < o.count; i++) {
        const [x, y, z] = [a[i * 16 + 12]!, a[i * 16 + 13]!, a[i * 16 + 14]!];
        a[i * 16 + 13] = y + moundAt(m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!);
      }
      o.instanceMatrix.needsUpdate = true;
      o.computeBoundingSphere();
      o.computeBoundingBox();
    } else if (o instanceof Mesh) {
      const g = o.geometry as BufferGeometry, list = new Map<string, LiftAttribute>();
      for (const [k, a] of Object.entries(g.attributes)) if (a instanceof BufferAttribute) list.set(k, { array: a.array as LiftAttribute['array'], size: a.itemSize });
      const r = g.groups.length > 1 ? null : liftMesh(list, g.index?.array ?? null, o.matrixWorld.elements);
      if (r) {
        const to = new BufferGeometry();
        for (const [k, a] of r.attributes) to.setAttribute(k, new BufferAttribute(a.array, a.size, (g.attributes[k] as BufferAttribute).normalized));
        to.setIndex(new BufferAttribute(r.index, 1));
        to.computeBoundingSphere();
        o.geometry = tracker.geometry(to);
      } else if (g.groups.length > 1) raise(o, moundAt((box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2));
    }
    for (const c of [...o.children]) visit(c);
  };
  const each = (doIt: boolean): void => {
    scene.updateMatrixWorld(true);
    for (const o of scene.children) {
      if (seenObjects.has(o)) continue;
      seenObjects.add(o);
      if (doIt) visit(o);
    }
    physics.forEachCollider((c) => {
      if (seenColliders.has(c.handle)) return;
      seenColliders.add(c.handle);
      if (!doIt || c.parent() || c.shapeType() === RAPIER.ShapeType.HeightField) return;
      const t = c.translation(), v = (c.shape as { vertices?: Float32Array }).vertices;
      let { x, z } = t;
      if (v?.length) { // modelled away from its own origin: by the middle of its corners
        const q = c.rotation(), yaw = 2 * Math.atan2(q.y, q.w), n = v.length / 3;
        let mx = 0, mz = 0;
        for (let i = 0; i < v.length; i += 3) { mx += v[i]! / n; mz += v[i + 2]! / n; }
        x += mx * Math.cos(yaw) + mz * Math.sin(yaw); z += -mx * Math.sin(yaw) + mz * Math.cos(yaw);
      }
      const h = moundAt(x, z);
      if (h > 0) c.setTranslation({ x: t.x, y: t.y + h, z: t.z });
    });
  };
  each(false); // the campus itself: its chunks come lifted
  return { lift: () => each(true), skip: () => each(false), dispose: () => { mesh.removeFromParent(); } };
}
