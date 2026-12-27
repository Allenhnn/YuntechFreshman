/**
 * 管理學院轉正（使用者 2026-12-10）：the whole college (管理一館、二館、三館 and everything laid out with them) turned
 * 2° counter-clockwise on the map about 管理二館's south-west corner, so its south faces run parallel to 北環路.
 * Roads stay put. ma.json / mb.json carry the turn in their transforms already; this is for what is placed in
 * world coordinates (the OSM outlines, hard-coded spots).
 */
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Material, type Scene } from 'three';
import { campusTreeGeometry } from '../campus/campusWorld';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import { createPlanTransform } from './planTransform';
import type { BuildingSource } from './buildingTypes';
import type { CampusData } from '../campus/campusTypes';

/** 管理二館 plan (63.9, 55.7), its south-west corner (= its transform's world centroid). */
export const MGMT_PIVOT: readonly [number, number] = [-231.1, -122.6];
/** World-angle change in degrees (negative = counter-clockwise seen from above with north up). */
export const MGMT_TURN_DEG = -2;

const T = (MGMT_TURN_DEG * Math.PI) / 180, C = Math.cos(T), S = Math.sin(T);

/** A world point that belonged to the college before the turn → where it is now. */
export function mgmtTurn(x: number, z: number): [number, number] {
  const dx = x - MGMT_PIVOT[0], dz = z - MGMT_PIVOT[1];
  return [MGMT_PIVOT[0] + dx * C - dz * S, MGMT_PIVOT[1] + dx * S + dz * C];
}

/**
 * 管理一館北翼（plan y 45.5 以北整段）往北移這麼多公尺（使用者 2026-12-17 截圖虛線→實線），讓 2F 走廊東端的門正對雲鄉 2F 的橋。
 * ma.json is already moved; this is for what is laid out in code in that wing's old plan coordinates.
 */
export const MA_NORTH_SHIFT = 7.3;

/** The OSM outline of 管理一館 (map, minimap) follows its north wing. Call after turnMgmtCollege. */
export function shiftMgmt1North(campus: CampusData, src: Pick<BuildingSource, 'transform'>): void {
  const b = campus.buildings.find((q) => q.name === '管理一館');
  if (!b) return;
  const xf = createPlanTransform(src), r = b.outer as number[];
  for (let i = 0; i < r.length; i += 2) {
    const [x, y] = xf.toPlan(r[i]!, r[i + 1]!);
    if (y > 45) [r[i], r[i + 1]] = xf.toWorld(x, y + MA_NORTH_SHIFT);
  }
}

const NAMES = ['管理一館', '管理二館', '管理三館'];

/** Turn the OSM outlines of the three buildings with the college (map, minimap, 管理三館's extruded shell). */
export function turnMgmtCollege(campus: CampusData): void {
  const turnFlat = (ring: number[]): number[] => {
    const out: number[] = [];
    for (let i = 0; i < ring.length; i += 2) out.push(...mgmtTurn(ring[i]!, ring[i + 1]!));
    return out;
  };
  for (const b of campus.buildings) {
    if (!b.name || !NAMES.includes(b.name)) continue;
    b.outer = turnFlat(b.outer as number[]) as typeof b.outer;
    if (b.holes) b.holes = b.holes.map((h) => turnFlat(h as number[]) as typeof h);
  }
}

/**
 * 管理三館's south wall follows the sunken court's north wall north of 雲鄉 (衛星圖＋使用者 2026-12-16): the amphitheatre
 * and its canopy reach up to it, and the court is turned with 雲鄉 into 管理二館's plan frame. `line` is two world
 * points on that wall; the two corners of the OSM outline's long south edge (world, after the turn, z ≈ −208) are slid
 * along their other edges onto it.
 */
export function trimMgmt3South(campus: CampusData, line: readonly [number, number, number, number]): void {
  const b = campus.buildings.find((q) => q.name === '管理三館');
  if (!b) return;
  const [ax, az, bx, bz] = line;
  // Signed distance from the line (positive on the side the corner is on), to intersect each moving edge with it.
  const side = (x: number, z: number): number => (bx - ax) * (z - az) - (bz - az) * (x - ax);
  const r = b.outer as number[];
  const orig = r.slice();
  for (let i = 0; i < r.length; i += 2) {
    if (Math.abs(orig[i + 1]! + 208) > 1) continue;
    const n = r.length / 2, k = i / 2;
    const prev = ((k - 1 + n) % n) * 2, next = ((k + 1) % n) * 2;
    const o = Math.abs(orig[prev + 1]! + 208) > 1 ? prev : next; // the corner's other edge
    const x0 = orig[i]!, z0 = orig[i + 1]!, x1 = orig[o]!, z1 = orig[o + 1]!;
    const s0 = side(x0, z0), s1 = side(x1, z1);
    const t = s0 / (s0 - s1); // along the edge (extended either way) to the line
    r[i] = x0 + (x1 - x0) * t;
    r[i + 1] = z0 + (z1 - z0) * t;
  }
}

/**
 * 管院那側（北環路北邊）的樹全部移除（使用者 2026-12-10）：從北環路北路緣往北 16 m 的帶狀範圍，
 * 西起轉角、東到東邊路口，行道樹和步道兩旁的樹都不種。
 */
export function mgmtFrontageTreeFree(): number[] {
  const A = [-224.72, -109.53], B = [-58.8, -143.4]; // 北環路 (OSM centreline, campusFixes LAWN_ROADS)
  const L = Math.hypot(B[0]! - A[0]!, B[1]! - A[1]!), ux = (B[0]! - A[0]!) / L, uz = (B[1]! - A[1]!) / L;
  const nx = uz, nz = -ux; // north of the road
  const pt = (t: number, o: number): [number, number] => [A[0]! + ux * t + nx * o, A[1]! + uz * t + nz * o];
  return [...pt(-12, 1.5), ...pt(L + 4, 1.5), ...pt(L + 4, 17), ...pt(-12, 17)];
}

/** 管院那側緊貼北環路北路緣再加一條人行道（使用者 2026-12-10 截圖紅線），寬度跟管院前那條一樣。 */
export const MGMT_KERB_WALK = { from: 2, to: 159, off: 3.4, width: 1.8 } as const;
/** Doorway centres (world, after 管院轉正) and widths of the entrances facing 北環路: ma.json / mb.json 1F openings. */
const MGMT_ENTRANCE_DOORS: readonly (readonly [number, number, number])[] = [
  [-219.65, -126.86, 2.3], // 管二 東側入口（凹口）
  [-185.97, -135.85, 2.15], // 管二 東側出口（花圃缺口）
  [-135.42, -141.87, 2.4], // 管一 穿堂（西）
  [-106.05, -148.0, 2.4], // 管一 穿堂（東）
];
export function addMgmtKerbWalk(campus: CampusData): void {
  const A = [-224.72, -109.53], B = [-58.8, -143.4]; // 北環路 OSM centreline; its north kerb is 2.5 m north of it
  const L = Math.hypot(B[0]! - A[0]!, B[1]! - A[1]!), ux = (B[0]! - A[0]!) / L, uz = (B[1]! - A[1]!) / L;
  const nx = uz, nz = -ux;
  const pt = (t: number): [number, number] => [A[0]! + ux * t + nx * MGMT_KERB_WALK.off, A[1]! + uz * t + nz * MGMT_KERB_WALK.off];
  // West end: bend onto the corner's existing sidewalk (nearest walkway vertex) instead of stopping on the corner asphalt.
  const w0 = pt(MGMT_KERB_WALK.from - 10);
  let best: [number, number] | null = null, bd = 8;
  for (const r of campus.roads) {
    if (r.kind !== 'walkway') continue;
    for (let i = 0; i < r.points.length; i += 2) {
      const d = Math.hypot(r.points[i]! - w0[0], r.points[i + 1]! - w0[1]);
      if (d < bd) { bd = d; best = [r.points[i]!, r.points[i + 1]!]; }
    }
  }
  campus.roads.push({ kind: 'walkway', width: MGMT_KERB_WALK.width, points: [...(best ?? []), ...pt(MGMT_KERB_WALK.from), ...pt(MGMT_KERB_WALK.to)], sidewalk: true });
  // 面向北環路的入口各拉一條步道到這條最外側人行道（使用者 2026-12-10 看過提案；兩館之間那條不用），寬度＝門寬。
  for (const [x, z, w] of MGMT_ENTRANCE_DOORS) {
    const o = (x - A[0]!) * nx + (z - A[1]!) * nz; // door's offset north of the centreline
    campus.roads.push({ kind: 'walkway', width: w, points: [x, z, x - nx * (o - MGMT_KERB_WALK.off), z - nz * (o - MGMT_KERB_WALK.off)], sidewalk: true });
  }
}

/**
 * 管二前的車棚（使用者 2026-12-10 截圖兩個紅框，看過提案）：東側入口步道兩邊各一組，作法同管一前（`bikeSheds.ts`）。
 * 用北環路的座標：plan +x 往西、+y 往北；y = 0 是離北環路中心線 13.55 m（管二外牆附近），往路那側到 y −4.75（管院前人行道北緣）。
 */
export const MB_SHED_FRAME = {
  planToWorld(x: number, y: number): [number, number] {
    const A = [-224.72, -109.53] as const, B = [-58.8, -143.4] as const;
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L;
    const nx = uz, nz = -ux, o = 13.55 + y; // north of the road
    return [A[0] - ux * x + nx * o, A[1] - uz * x + nz * o];
  },
};
/** 沿北環路（從 OSM 中心線起點往東量）：西邊那組 −3 … 6.9，東邊那組 10 … 36.9（原本花圃的位置）；x 往西所以取負。 */
export const MB_SHED_SITES = [{ x0: -6.9, x1: 3.0 }, { x0: -36.9, x1: -10.0 }] as const;
export const MB_SHED_DEPTH = 4.75;

/** 北環路兩側人行道抬高（使用者 2026-12-10：人行道的地方抬高一點點，包含草地那邊的人行道）。 */
export const MGMT_WALK_RAISE = 0.2; // 10 cm → 使用者「再幫我抬高1倍」→ 20 cm（角色自動跨步上限 0.35 m）

/**
 * 抬高北環路這段兩側的人行道：管院那側的路緣人行道、管院前人行道、各入口步道，和草地那側的人行道。
 * 挑法：步道（walkway）的線段，兩端都在北環路這段（沿路 −9 … 160 m）而且在同一側的人行道帶裡——
 * 北側離中心線 2 … 17 m，南側 −10.5 … −8.5 m。橫過馬路、往草地裡去的、兩館之間那條都不會被選到。
 * 每段蓋一塊 MGMT_WALK_RAISE 高的鋪面（頂面跟一般步道同材質、同一套世界座標貼圖，所以重疊處看不出接縫），
 * 側面是淺灰路緣，加一個碰撞盒讓人走上去。
 */
export function createMgmtRaisedWalks(scene: Scene, physics: RAPIER.World, campus: CampusData, tracker: ResourceTracker, walkMat: Material): { dispose(): void } {
  const A = [-224.72, -109.53] as const, B = [-58.8, -143.4] as const;
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L, nx = uz, nz = -ux;
  const band = (x: number, z: number): number => {
    const a = (x - A[0]) * ux + (z - A[1]) * uz, o = (x - A[0]) * nx + (z - A[1]) * nz;
    if (a < -9 || a > 160) return 0;
    return o >= 2 && o <= 17 ? 1 : o >= -10.5 && o <= -8.5 ? -1 : 0;
  };
  const H = MGMT_WALK_RAISE;
  const top: number[] = [], topUv: number[] = [], topN: number[] = [], side: number[] = [], sideN: number[] = [];
  const colliders: RAPIER.Collider[] = [];
  const up = new Vector3(0, 1, 0), q = new Quaternion();
  for (const r of campus.roads) {
    if (r.kind !== 'walkway' || r.hidden) continue; // hidden: laid by hand elsewhere
    const p = r.points, hw = r.width / 2;
    const segs: [number, number][] = [];
    for (let i = 0; i + 3 < p.length; i += 2) {
      const s0 = band(p[i]!, p[i + 1]!), s1 = band(p[i + 2]!, p[i + 3]!);
      if (s0 !== 0 && s0 === s1) segs.push([i, i + 2]);
    }
    for (const [i, j] of segs) {
      let ax = p[i]!, az = p[i + 1]!, bx = p[j]!, bz = p[j + 1]!;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.2) continue;
      const dx = (bx - ax) / len, dz = (bz - az) / len, sx = -dz * hw, sz = dx * hw;
      // Overlap at bends shared with the neighbouring raised segment.
      if (segs.some(([, jj]) => jj === i)) { ax -= dx * hw; az -= dz * hw; }
      if (segs.some(([ii]) => ii === j)) { bx += dx * hw; bz += dz * hw; }
      const c = [[ax + sx, az + sz], [bx + sx, bz + sz], [bx - sx, bz - sz], [ax - sx, az - sz]] as const;
      // Wind both triangles counter-clockwise seen from above (normal +y).
      const cy = (c[1]![1] - c[0]![1]) * (c[2]![0] - c[0]![0]) - (c[1]![0] - c[0]![0]) * (c[2]![1] - c[0]![1]);
      for (const k of cy > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { top.push(c[k]![0], H, c[k]![1]); topUv.push(c[k]![0] / 2, c[k]![1] / 2); topN.push(0, 1, 0); }
      for (let e = 0; e < 4; e++) {
        const [x0, z0] = c[e]!, [x1, z1] = c[(e + 1) % 4]!;
        const ex = x1 - x0, ez = z1 - z0, el = Math.hypot(ex, ez) || 1, n = [ez / el, -ex / el];
        const mx = (x0 + x1) / 2 - (ax + bx) / 2, mz = (z0 + z1) / 2 - (az + bz) / 2;
        if (n[0]! * mx + n[1]! * mz < 0) { n[0] = -n[0]!; n[1] = -n[1]!; } // outward
        for (const [x, y, z] of [[x0, 0, z0], [x1, H, z1], [x1, 0, z1], [x0, 0, z0], [x0, H, z0], [x1, H, z1]] as const) { side.push(x, y, z); sideN.push(n[0]!, 0, n[1]!); }
      }
      const L2 = Math.hypot(bx - ax, bz - az);
      q.setFromAxisAngle(up, Math.atan2(-dz, dx));
      colliders.push(tracker.collider(physics.createCollider(
        RAPIER.ColliderDesc.cuboid(L2 / 2, H / 2, hw).setTranslation((ax + bx) / 2, H / 2, (az + bz) / 2).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
      )));
    }
  }
  const topGeo = new BufferGeometry();
  topGeo.setAttribute('position', new Float32BufferAttribute(top, 3));
  topGeo.setAttribute('uv', new Float32BufferAttribute(topUv, 2));
  topGeo.setAttribute('normal', new Float32BufferAttribute(topN, 3));
  const sideGeo = new BufferGeometry();
  sideGeo.setAttribute('position', new Float32BufferAttribute(side, 3));
  sideGeo.setAttribute('normal', new Float32BufferAttribute(sideN, 3));
  const meshes = [
    new Mesh(tracker.geometry(topGeo), walkMat),
    new Mesh(tracker.geometry(sideGeo), tracker.material(new MeshStandardMaterial({ color: 0xc9c6bd, roughness: 0.85, side: DoubleSide }))),
  ];
  for (const m of meshes) { m.receiveShadow = true; m.name = 'mgmt-raised-walks'; scene.add(m); }
  return {
    dispose() {
      for (const m of meshes) m.removeFromParent();
      for (const c of colliders) physics.removeCollider(c, false);
    },
  };
}

/**
 * 車棚前面那條草地種一排樹（使用者 2026-12-10：腳踏車棚前面的草地可以種樹上去了）：路緣人行道和管院前人行道中間的草帶
 * （離北環路中心線 5.55 m），只種在四組車棚前面（沿路 m）——入口步道都在車棚之間，所以不會擋路。每組約 10 m 一棵、平均排開（原本 6 m，使用者嫌太多）。
 */
const SHED_TREE_SPANS: readonly (readonly [number, number])[] = [[-3, 6.9], [10, 36.9], [76.5, 92.2], [95.5, 122.5]];
const SHED_TREE_OFF = 5.55;

export function createMgmtShedTrees(scene: Scene, tracker: ResourceTracker, mats: { trunk: Material; canopy: Material }): { dispose(): void } {
  const A = [-224.72, -109.53] as const, B = [-58.8, -143.4] as const;
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L, nx = uz, nz = -ux;
  const spots: [number, number][] = [];
  for (const [a0, a1] of SHED_TREE_SPANS) {
    const n = Math.max(1, Math.round((a1 - a0) / 10)); // 6 m → 使用者「樹有一點太多了」→ 約 10 m 一棵
    for (let i = 0; i < n; i++) {
      const a = a0 + ((a1 - a0) * (i + 0.5)) / n;
      spots.push([A[0] + ux * a + nx * SHED_TREE_OFF, A[1] + uz * a + nz * SHED_TREE_OFF]);
    }
  }
  const { trunk, canopy } = campusTreeGeometry();
  const trunks = new InstancedMesh(tracker.geometry(trunk), mats.trunk, spots.length);
  const canopies = new InstancedMesh(tracker.geometry(canopy), mats.canopy, spots.length);
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), tint = new Color();
  spots.forEach(([x, z], i) => {
    const s = 0.95 + ((i * 37) % 10) / 40; // 0.95 … 1.2
    m.compose(new Vector3(x, 0, z), q.setFromAxisAngle(up, i * 1.7), new Vector3(s, s, s));
    trunks.setMatrixAt(i, m);
    canopies.setMatrixAt(i, m);
    const k = ((i * 53) % 10) / 10;
    canopies.setColorAt(i, tint.setRGB(0.17 + k * 0.07, 0.31 + k * 0.1, 0.11 + k * 0.04));
  });
  for (const mesh of [trunks, canopies]) {
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    mesh.name = 'mgmt-shed-trees';
    scene.add(mesh);
  }
  return { dispose() { trunks.removeFromParent(); canopies.removeFromParent(); } };
}
