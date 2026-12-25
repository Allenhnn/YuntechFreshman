import { BoxGeometry, CylinderGeometry, Matrix4, Mesh, MeshStandardMaterial, type BufferGeometry, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { Bridge } from './ponds';

/**
 * 溪流上的人行橋（使用者 2026-12-25：河跟河之間的走道是橋）：混凝土橋面架空在水上，兩側古銅灰欄杆，兩端橋台。
 * The campus path's own paving runs over the deck, whose top is level with the ground.
 */
export function createFootBridge(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, b: Bridge): { dispose(): void } {
  const rot = Math.atan2(-b.uz, b.ux), q = { x: 0, y: Math.sin(rot / 2), z: 0, w: Math.cos(rot / 2) };
  const L = b.length, W = b.width;
  const parts: { concrete: BufferGeometry[]; steel: BufferGeometry[] } = { concrete: [], steel: [] };
  const colliders: RAPIER.Collider[] = [];
  // Local frame: +x along the path, +z across it.
  const solid = (hx: number, hy: number, hz: number, y: number, c: number): void => {
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(b.x - b.uz * c, y, b.z + b.ux * c).setRotation(q)));
  };
  parts.concrete.push(new BoxGeometry(L, 0.2, W - 0.1).translate(0, -0.115, 0));
  for (const e of [-1, 1]) parts.concrete.push(new BoxGeometry(0.7, 2.4, W + 0.3).translate(e * (L / 2 - 0.35), -1.22, 0)); // abutments
  for (const s of [-1, 1]) {
    const c = s * (W / 2 - 0.1), n = Math.round(L / 1.6);
    parts.concrete.push(new BoxGeometry(L, 0.42, 0.2).translate(0, -0.1, c)); // edge beam, a low kerb above the deck
    for (let i = 0; i <= n; i++) parts.steel.push(new BoxGeometry(0.06, 1, 0.08).translate(-L / 2 + 0.06 + ((L - 0.12) * i) / n, 0.58, c));
    parts.steel.push(new BoxGeometry(L, 0.06, 0.13).translate(0, 1.1, c));
    for (let k = 0; k < 4; k++) parts.steel.push(new CylinderGeometry(0.018, 0.018, L, 6).rotateZ(Math.PI / 2).translate(0, 0.3 + k * 0.2, c));
    solid(L / 2, 0.6, 0.1, 0.55, c);
    solid(L / 2, 1.3, 0.1, -1.35, c); // nobody swims under: there is no room for a head
  }
  const frame = new Matrix4().makeRotationY(rot).setPosition(b.x, 0, b.z);
  const meshes = ([[parts.concrete, 0xc4bfb4, 0.88, 0], [parts.steel, 0x8b847a, 0.45, 0.55]] as const).map(([list, color, roughness, metalness]) => {
    const m = new Mesh(tracker.geometry(mergeGeometries(list.map((g) => g.toNonIndexed()))!.applyMatrix4(frame)), tracker.material(new MeshStandardMaterial({ color, roughness, metalness })));
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    return m;
  });
  return {
    dispose() {
      for (const c of colliders) physics.removeCollider(c, false);
      for (const m of meshes) m.removeFromParent();
    },
  };
}
