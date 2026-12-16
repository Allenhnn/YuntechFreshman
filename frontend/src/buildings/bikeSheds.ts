import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3, type BufferGeometry, type Material, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { LooseVehicle } from '../bikes/bikeSystem';

/**
 * 管理學院前的有屋頂腳踏車棚（使用者 2026-12-10 截圖＋照片）：鋪面、前後兩個車棚（深灰鋼柱撐單斜鐵皮，靠館低、靠路高），
 * 不畫停車格，棚下隨意停兩排可騎腳踏車。
 *
 * Built in a local plan frame like a building's: +x along the wall, +y into the building. The wall is at y = 0 and the
 * sidewalk side at y = −depth; `planToWorld` must be a proper rotation + translation (no mirror).
 */
export interface ShedFrame {
  planToWorld(x: number, y: number): [number, number];
}
export interface ShedSite {
  x0: number;
  x1: number;
}

const PAD_TOP = 0.04;
/** Roof underside: wall side and sidewalk side. */
const H_WALL = 2.3, H_WALK = 2.65;

/** The two sheds across a lot `depth` deep: each roof's y range (wall → walk) and its two post rows. */
function layout(depth: number): { roof: [number, number]; posts: [number, number] }[] {
  const yn = -0.25, ys = -(depth - 0.05), mid = (yn + ys) / 2;
  return [
    { roof: [yn, mid - 0.05], posts: [yn - 0.1, mid + 0.05] }, // posts 0.1 m in from each roof edge
    { roof: [mid + 0.05, ys], posts: [mid - 0.05, ys + 0.1] },
  ];
}

/** Posts along x: 0.3 m in from each end, about every 4.4 m. */
function postX(x0: number, x1: number): number[] {
  const n = Math.max(1, Math.round((x1 - x0 - 0.6) / 4.4));
  return Array.from({ length: n + 1 }, (_, i) => x0 + 0.3 + ((x1 - x0 - 0.6) * i) / n);
}

/** Bikes parked anyhow under the sheds: one row front-in toward the wall, one toward the road, centred between each shed's posts. */
export function shedBikes(frame: ShedFrame, sites: readonly ShedSite[], depth: number, seed = 0): LooseVehicle[] {
  const out: LooseVehicle[] = [];
  const rnd = (k: number): number => { const v = Math.sin(k * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const rows = layout(depth).map(({ posts }, i) => [(posts[0] + posts[1]) / 2, i === 0 ? 1 : -1] as const);
  sites.forEach((site, s) => rows.forEach(([y, dir], row) => {
    for (let x = site.x0 + 0.6, k = seed + s * 1000 + row * 100; x < site.x1 - 0.5; x += 0.7 + rnd(k) * 0.35, k++) {
      if (rnd(k + 50) < 0.84) continue; // gaps (使用者：停車棚的腳踏車少一半、再少一半；0.3 → 0.65 → 0.84)
      const yy = y + (rnd(k + 7) - 0.5) * 0.2, turn = (rnd(k + 13) - 0.5) * 0.4;
      const [wx, wz] = frame.planToWorld(x, yy), [fx, fz] = frame.planToWorld(x + Math.sin(turn), yy + dir * Math.cos(turn));
      out.push({ x: wx, z: wz, y: PAD_TOP, yaw: Math.atan2(fx - wx, fz - wz), kind: 'bike' });
    }
  }));
  return out;
}

export function createBikeSheds(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, frame: ShedFrame, sites: readonly ShedSite[], depth: number, name: string): { dispose(): void } {
  const [ox, oz] = frame.planToWorld(0, 0), [px, pz] = frame.planToWorld(1, 0);
  const yaw = -Math.atan2(pz - oz, px - ox);
  const g = new Group();
  g.name = name;
  g.position.set(ox, 0, oz);
  g.rotation.y = yaw; // local +x = plan +x, local +z = plan +y
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
  const colliders: RAPIER.Collider[] = [];
  const parts = new Map<Material, BufferGeometry[]>();
  const put = (m: Material, geo: BufferGeometry): void => { parts.set(m, [...(parts.get(m) ?? []), geo]); };
  const box = (m: Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void => {
    put(m, new BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
  };
  const solid = (x: number, y: number, z: number, hw: number, hh: number, hd: number): void => {
    const [wx, wz] = frame.planToWorld(x, z);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid(hw, hh, hd).setTranslation(wx, y, wz).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )));
  };
  const mat = (o: ConstructorParameters<typeof MeshStandardMaterial>[0]): MeshStandardMaterial => tracker.material(new MeshStandardMaterial(o));

  const paving = mat({ color: 0xb9b8b1, roughness: 0.9 });
  const post = mat({ color: 0x4a4f54, metalness: 0.6, roughness: 0.45 });
  const roof = mat({ color: 0x9aa3a9, metalness: 0.5, roughness: 0.5 });
  const sheds = layout(depth);
  for (const site of sites) {
    box(paving, site.x0, site.x1, 0, PAD_TOP, -depth, -0.15);
    const xs = postX(site.x0, site.x1);
    for (const { roof: [yn, ys], posts } of sheds) {
      const h = (y: number): number => H_WALK + ((y - ys) / (yn - ys)) * (H_WALL - H_WALK); // underside height at plan y
      for (const y of posts) {
        for (const x of xs) {
          box(post, x - 0.05, x + 0.05, 0, h(y) - 0.12, y - 0.05, y + 0.05);
          solid(x, h(y) / 2, y, 0.05, h(y) / 2, 0.05);
        }
        box(post, site.x0, site.x1, h(y) - 0.12, h(y) - 0.02, y - 0.05, y + 0.05); // beam along the posts
      }
      // Sloped sheet: a flat slab tilted about the long (x) axis; rise > 0 lifts the wall-side edge.
      const run = yn - ys, rise = H_WALL - H_WALK, len = Math.hypot(run, rise);
      put(roof, new BoxGeometry(site.x1 - site.x0, 0.05, len).rotateX(-Math.atan2(rise, run)).translate((site.x0 + site.x1) / 2, (H_WALL + H_WALK) / 2 + 0.025, (yn + ys) / 2));
      for (const y of [yn, ys]) box(post, site.x0, site.x1, h(y) - 0.04, h(y) + 0.08, y - 0.03, y + 0.03); // edge trim
    }
  }

  for (const [m, geos] of parts) {
    const mesh = new Mesh(tracker.geometry(mergeGeometries(geos, false)!), m);
    for (const ge of geos) ge.dispose();
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
  scene.add(g);
  return {
    dispose() {
      scene.remove(g);
      for (const c of colliders) physics.removeCollider(c, false);
    },
  };
}
