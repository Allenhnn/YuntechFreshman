import { BoxGeometry, Color, CylinderGeometry, DoubleSide, IcosahedronGeometry, Matrix4, MeshStandardMaterial, OctahedronGeometry, PlaneGeometry, Quaternion, SphereGeometry, Vector3, type BufferGeometry, type InstancedMesh, type Material, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { instancedCells } from '../core/instanceCulling';
import type { ResourceTracker } from '../core/resources';
import type { RAPIER } from '../physics/physics';
import type { CampusBuilding, CampusData, CampusRoad, Ring } from './campusTypes';
import { poly, rnd, type P } from './groundMesh';
import { quarterParts } from './quarterParts';
import { BLOCK_DEEP, CARPORTS, CARPORT_V, COTTAGE, GUARD, HOMES, LANE_HUT, PRESCHOOL, TERRACES, blocks, createStaffHomes } from './staffHomes';
import { createStoneKit, ringOf, wingRing, world, type Frame } from './stoneKit';

/**
 * 校園西北角（四維路、大學路、龍潭路之間）：學人宿舍、誠敬幼兒園、四維路警衛室、公寓、潔綠創新園區、招待所（使用者 2026-12-27：
 * 標示照學校官方地圖，外觀與四周照 Google 街景與俯視圖）。房子在 staffHomes.ts；這裡是外框、地圖標示、大門、車道、鐵欄杆、路燈與樹林。
 */
export const STAFF = 'staffQuarter';
const h = (u: number, v: number): P => world(HOMES, u, v);
const rect = (u0: number, v0: number, u1: number, v1: number): Ring => wingRing(HOMES, [u0, v0, u1, v1, 0]);
/** The gate: where the entrance lane crosses the campus boundary, u into campus, v toward the south. */
const GATE: Frame = { o: [-430.9, -204.25], c: 0.9752, s: 0.2217 };
/** Campus boundary along 四維路 and 龍潭路, in HOMES. */
const west = (v: number): number => -42.5 - 0.2106 * v, south = (u: number): number => 306.4 - 0.083 * u;
/** Iron fence between the houses and the ring road, down to the scooter bays on 龍潭路; open for the two lanes (使用者 2026-12-27). */
const FENCE = 88, FENCE_RUNS: readonly P[] = [[-21, 98.6], [108.8, 227.1], [233.6, 289.4]];
/** Cars beside the third block: u, nose. */
const YARD = [-71, 169.8, -35.8, 176.6] as const;

/** Lane widths (m) by the lane's first vertex: the terraces and blocks stand close to them. */
const LANES: readonly (readonly [x: number, z: number, width: number])[] = [[-386.2, -288.9, 4.8], [-373.4, -217.3, 5.4], [-353.3, -170.1, 5], [-388.2, -137.6, 4.4], [-383.7, -106.2, 5], [-378.5, -70.6, 5.6], [-361.6, -207.5, 6]];

const was = { widths: new Map<CampusRoad, number>(), houses: new Map<CampusBuilding, CampusBuilding | null>() };
/** This corner as it was before `reshapeStaff`, for placing the bike stations: they are drawn at random, and a changed lane or outline here would move them all over campus. */
export const beforeStaff = (campus: CampusData): CampusData => ({
  ...campus, roads: campus.roads.map((r) => (was.widths.has(r) ? { ...r, width: was.widths.get(r)! } : r)),
  buildings: campus.buildings.flatMap((b) => { const o = was.houses.get(b); return o === undefined ? [b] : o ? [o] : []; }),
});

export function reshapeStaff(campus: CampusData): void {
  const own = { inCampus: true, sealed: true, doorless: true, replacedBy: STAFF } as const;
  const change = (id: number, o: Partial<CampusBuilding>): void => { const b = campus.buildings.find((q) => q.id === id); if (b) was.houses.set(b, { ...b }), Object.assign(b, own, { holes: [] }, o); };
  // One name for the four rows, below them, as on the school's own map.
  for (const [id, u0, u1, v0, , n] of TERRACES) change(id, { outer: rect(u0, v0 + 0.2, u1, v0 + 12.3), height: 8.4, levels: 2, mapLabel: { at: h(36, 91) } }), void n;
  for (const b of blocks) change(b.id, { outer: wingRing(b.frame, [0, 0, b.l, BLOCK_DEEP, 0]), height: 21.4, levels: 7 });
  change(296668614, { outer: rect(-81.5, 268, -62, 278), height: 4.5, levels: 1 });
  change(296668631, { height: 16.5, levels: 5 });
  const add = (id: number, name: string | undefined, outer: Ring, height: number, o: Partial<CampusBuilding> = {}): void => { const b: CampusBuilding = { id, ...(name ? { name } : {}), outer, holes: [], height, levels: 1, ...own, ...o }; campus.buildings.push(b); was.houses.set(b, null); };
  add(-4501, '誠敬幼兒園', ringOf(HOMES, PRESCHOOL), 5.1);
  add(-4502, '四維路警衛室', rect(...GUARD), 4.6, { mapLabel: { text: '警衛室' } }); // the school's map just says 警衛室; the two other ones keep the plain name for quests and search
  add(-4503, undefined, ringOf(HOMES, COTTAGE), 6.2);
  add(-4504, undefined, rect(...LANE_HUT), 3.8);
  for (const [x, z, width] of LANES) { const r = campus.roads.find((q) => q.kind !== 'walkway' && Math.hypot(q.points[0]! - x, q.points[1]! - z) < 0.5); if (r) { was.widths.set(r, r.width); r.width = width; if (width === 4.8 || width === 5.4) r.plain = true; } } // no markings between the houses
}

export const staffBlockers = (): Ring[] => [
  ...CARPORTS.map(([a, b]) => rect(a, CARPORT_V[0], b, CARPORT_V[1])), ...FENCE_RUNS.map(([a, b]) => rect(FENCE - 0.2, a, FENCE + 0.2, b)), rect(-50.2, 46.4, -42.2, 60.6),
];
export const staffClearings = (): Ring[] => [ringOf(HOMES, [[west(-24), -24], [92, -24], [92, 100], [92, 236], [40, south(40)], [-59.8, south(-59.8)], [-100, 318], [west(300), 300]]), rect(FENCE - 2.5, 98, FENCE + 2.5, 292), rect(85, 217, 99, 238)];

export function createStaffQuarter(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, campus: CampusData, stations: readonly { x: number; z: number }[],
  mats: { trunk: Material; canopy: MeshStandardMaterial }, tree: { trunk: BufferGeometry },
): { dispose(): void } {
  const kit = createStoneKit(scene, physics, tracker), parts = quarterParts(kit), { M, std, canvas } = kit, { concrete, words, speckled, shrubs } = parts;
  createStaffHomes(kit, parts);
  const g = kit.site(HOMES, '學人宿舍四周'), e = kit.site(GATE, '學人宿舍大門');
  const layer = (hex: string, n: number): MeshStandardMaterial => { const m = speckled(hex, 'rgba(60,50,36,0.2)'); m.map!.repeat.set(0.3, 0.3); m.polygonOffset = true; m.polygonOffsetFactor = -n; m.polygonOffsetUnits = -2 * n; return m; };
  const litter = layer('#7a7450', 1), sand = layer('#b3a47f', 2), paving = layer('#b5b2a8', 3), iron = std(0x1f2224, { roughness: 0.55 }), glow = std(0xfaf6e6, { roughness: 0.35, emissive: 0x4a4636 }), yellow = std(0xe9a91c, { roughness: 0.5 });
  const ground = (pts: readonly P[], m: MeshStandardMaterial, y = 0.04): void => { g.add(poly(pts, y, 1), m, 0, 0, 0, 0, false); };
  const slab = (u0: number, v0: number, u1: number, v1: number, m: MeshStandardMaterial, y = 0.045): void => ground([[u0, v0], [u0, v1], [u1, v1], [u1, v0]], m, y);

  // ---------------------------------------------------------------- Ground
  ground([[west(-21) + 0.6, -21], [west(86) + 0.6, 86], [-7, 86], [-7, -21]], litter); // leaf litter under the big trees
  ground([[west(70) + 0.8, 44], [west(70) + 0.8, 70], [-41, 70], [-41, 44]], sand, 0.05); // the preschool's yard
  slab(-41, 63, -26, 83, paving); slab(-23.8, 23.2, -21.8, 28, paving); slab(-21.8, 26, -6.4, 28, paving);
  slab(YARD[0], YARD[1], YARD[2], YARD[3], M.tar); slab(-81, 238.6, -37.4, 247.4, M.tar);
  slab(-32.6, 238.6, -29.4, 248.4, paving); slab(-73.4, 247.4, -70, 266.2, paving); slab(-7, 238, 6, 250, M.tar); // to the guest house, 潔綠創新園區; the parking east of it
  ground(Array.from({ length: 28 }, (_, i): P => [-34.5 + Math.cos((i * Math.PI) / 14) * 6.4, 113.2 - Math.sin((i * Math.PI) / 14) * 6.4]), paving, 0.05); // round forecourt north of the first block
  slab(-36, 97.6, -33, 107.6, paving);
  { // white bays
    const lines: BufferGeometry[] = [], stripe = (u: number, v0: number, v1: number): void => { lines.push(new PlaneGeometry(0.1, v1 - v0).rotateX(-Math.PI / 2).translate(u, 0.066, (v0 + v1) / 2)); };
    for (let u = -70; u <= -36.4; u += 2.6) stripe(u, 169.9, 174.8); for (const [a, b] of CARPORTS) for (let u = a + 0.2; u <= b; u += 2.6) stripe(u, 240.8, 246.4); for (let u = -6.6; u < 6; u += 2.6) stripe(u, 243.8, 249);
    const geo = mergeGeometries(lines); if (geo) g.add(geo, M.line, 0, 0, 0, 0, false); for (const q of lines) q.dispose();
  }
  let id = 0;
  for (let u = -68.7; u < -37; u += 2.6) if (rnd(u) > 0.3) kit.car(g, u, 172.4, Math.PI / 2, id++);
  for (let u = -5.3; u < 5; u += 2.6) if (rnd(u + 9) > 0.35) kit.car(g, u, 246.5, -Math.PI / 2, id++);
  kit.car(g, -30.6, 112, 1.1, 2); kit.car(g, -38, 111.4, 2.1, 5);

  // ---------------------------------------------------------------- Gate (街景): masonry piers with terracotta grilles, a name pillar between the lanes, barrier arms
  {
    const pale = std(0xc9c5bb), pink = std(0xa98d84), terra = std(0xffffff, { map: canvas(64, 64, (q) => { q.fillStyle = '#4a221b'; q.fillRect(0, 0, 64, 64); q.fillStyle = '#a8644f'; for (let i = 0; i <= 64; i += 16) { q.fillRect(i - 2, 0, 5, 64); q.fillRect(0, i - 2, 64, 5); } }) });
    const mesh = std(0xffffff, { alphaTest: 0.5, side: DoubleSide, map: canvas(64, 64, (q) => { q.clearRect(0, 0, 64, 64); q.strokeStyle = '#1c1f21'; q.lineWidth = 7; for (const s of [-64, 0, 64]) { q.beginPath(); q.moveTo(s, 0); q.lineTo(s + 64, 64); q.moveTo(s + 64, 0); q.lineTo(s, 64); q.stroke(); } }, [5, 7]) });
    for (const k of [-1, 1]) {
      const a = k * 4.35, b = k * 6.45, lo = Math.min(a, b), hi = Math.max(a, b);
      e.box(0.6, lo, 1.1, hi, 0, 0.75, pink, true); e.box(0.6, lo, 1.1, hi, 0.75, 2.2, pale, true); e.box(0.5, lo - 0.08, 1.2, hi + 0.08, 2.2, 2.42, M.coping);
      for (const [u, turn] of [[0.58, -Math.PI / 2], [1.12, Math.PI / 2]] as const) e.add(new PlaneGeometry(1, 0.95), terra, u, 1.5, k * 5.6, turn, false);
      for (const v of [k * 6.5, k * 8]) e.box(0.82, v - 0.04, 0.9, v + 0.04, 0, 1.75, iron); e.add(new PlaneGeometry(1.5, 1.6), mesh, 0.86, 0.9, k * 7.25, Math.PI / 2, false); e.solid(0.86, k * 7.25, 0.1, 1.7, 1.5);
      e.add(new CylinderGeometry(0.2, 0.2, 1, 16), yellow, 2.2, 0.5, k * 3.95); e.add(new SphereGeometry(0.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), yellow, 2.2, 1, k * 3.95); e.solid(2.2, k * 3.95, 0.4, 1.1, 0.4);
      for (let i = 0; i < 6; i++) e.box(2.17, Math.min(k * (3.8 - i * 0.52), k * (3.28 - i * 0.52)), 2.23, Math.max(k * (3.8 - i * 0.52), k * (3.28 - i * 0.52)), 0.86, 0.95, i % 2 ? M.orange : M.white);
      const face = k > 0 ? words(0.95, 0.6, [['入口', 0.46, 0.38], ['Entrance', 0.2, 0.78]], '#1d1d1d', '#f0c81e') : words(0.95, 0.6, [['禁止進入', 0.34, 0.4], ['No entry', 0.2, 0.78]], '#b3201a', '#f0c81e');
      e.box(2.1, k * 1.9 - 0.48, 2.14, k * 1.9 + 0.48, 0.55, 1.15, yellow); e.add(new PlaneGeometry(0.95, 0.6), face, 2.08, 0.85, k * 1.9, -Math.PI / 2, false);
      // Lamp with five globes.
      const v = k * 8.7; e.add(new CylinderGeometry(0.06, 0.1, 3.3, 10), iron, 1.6, 1.65, v); e.solid(1.6, v, 0.2, 3.3, 0.2);
      for (let i = 0; i < 5; i++) { const a5 = (i * Math.PI) / 2, r = i < 4 ? 0.42 : 0; e.add(new SphereGeometry(0.21, 14, 10), glow, 1.6 + Math.cos(a5) * r, i < 4 ? 3.32 : 3.72, v + Math.sin(a5) * r, 0, false); if (i < 2) e.add(new BoxGeometry(0.9, 0.04, 0.04), iron, 1.6, 3.12, v, a5, false); }
      e.box(5, k * 5.15 - 0.4, k < 0 ? 5.6 : 24, k * 5.15 + 0.4, 0, 0.85, M.hedge, true); if (k < 0) e.box(9.6, -5.55, 24, -4.75, 0, 0.85, M.hedge, true); // open at the guard room's door
    }
    e.box(0.7, -0.62, 1.05, 0.62, 0, 2.25, pale, true); e.box(0.62, -0.7, 1.13, 0.7, 2.25, 2.4, M.coping);
    const name = words(1.1, 1, [['學人宿舍', 0.24, 0.36], ['Faculty Dormitory', 0.1, 0.66]], '#33312c');
    for (const [u, turn] of [[0.68, -Math.PI / 2], [1.07, Math.PI / 2]] as const) e.add(new PlaneGeometry(1.1, 1), name, u, 1.6, 0, turn, false);
    e.add(new CylinderGeometry(0.62, 0.55, 0.45, 18), pink, 1.95, 0.23, 0); e.add(new CylinderGeometry(0.55, 0.58, 0.6, 14), M.hedge, 1.95, 0.72, 0); e.solid(1.95, 0, 1.1, 1, 1.1);
    for (const v of [-0.13, 0.13]) e.box(2.9, v - 0.05, 16, v + 0.05, 0.05, 0.07, yellow);
  }

  // ---------------------------------------------------------------- Iron fence east of the terraces, round planters, footpath lamps
  for (const [a, b] of FENCE_RUNS) {
    const bars: BufferGeometry[] = [];
    for (let v = a; v <= b; v += 0.15) bars.push(new BoxGeometry(0.022, 1.2, 0.022).translate(FENCE, 1, v));
    for (let v = a; v <= b + 0.01; v += (b - a) / Math.round((b - a) / 2.8)) for (const k of [-0.09, 0.09]) bars.push(new BoxGeometry(0.05, 1.45, 0.05).translate(FENCE, 1.05, v + k));
    for (const y of [0.5, 0.62, 1.5, 1.62]) bars.push(new BoxGeometry(0.035, 0.035, b - a).translate(FENCE, y, (a + b) / 2));
    g.add(mergeGeometries(bars)!, iron); for (const q of bars) q.dispose();
    g.box(FENCE - 0.12, a, FENCE + 0.12, b, 0, 0.38, concrete); g.solid(FENCE, (a + b) / 2, 0.24, 1.7, b - a);
    for (const v of [a, b]) { g.box(FENCE - 0.22, v - 0.22, FENCE + 0.22, v + 0.22, 0, 1.85, concrete, true); g.add(new SphereGeometry(0.2, 14, 10), glow, FENCE, 2.02, v, 0, false); }
  }
  for (const v of [26, 34, 42, 72, 80]) { g.add(new CylinderGeometry(0.95, 0.85, 0.5, 20), concrete, 80.5, 0.25, v); g.solid(80.5, v, 1.6, 0.6, 1.6); shrubs(g, 80, v - 0.5, 81, v + 0.5, 6, 0.65, 0.42); }
  const lamp = (u: number, v: number): void => { g.add(new CylinderGeometry(0.045, 0.07, 3, 8), iron, u, 1.5, v); g.add(new CylinderGeometry(0.17, 0.1, 0.32, 8), glow, u, 3.14, v, 0, false); g.add(new CylinderGeometry(0.05, 0.24, 0.12, 8), iron, u, 3.36, v); g.solid(u, v, 0.16, 3, 0.16); };
  for (const [u, v] of [[77.2, 22], [77.2, 44], [77.2, 64], [-8.2, 30], [-8.2, 70], [20, 98.4], [46, 98.4], [70, 98.4], [-22, 98.2], [3.6, 122], [4.6, 150], [5.4, 190], [97, 217.4], [-28.4, 180], [-28.4, 214], [-36.8, 236.8 + 3.2], [-10, 238.8], [-47, 262], [-58.6, 262], [-1, 290], [-30, 286]] as const) lamp(u, v);
  { // round traffic mirror at the lane's corner
    g.box(-9.1, 97.4, -9.02, 97.48, 0, 2.5, iron, true); g.add(new CylinderGeometry(0.42, 0.42, 0.06, 24).rotateX(Math.PI / 2), M.orange, -9.06, 2.35, 97.42, 0.7); g.add(new SphereGeometry(0.62, 20, 8, 0, Math.PI * 2, 0, 0.62).rotateX(Math.PI / 2), M.steel, -9.06 - Math.sin(0.7) * 0.45, 2.35, 97.42 - Math.cos(0.7) * 0.45, 0.7, false);
  }
  { // The lane from the ring road (街景): a yellow barrier post with its arm up, signs, a warning triangle facing the ring road (使用者 2026-12-27)
    g.box(89.2, 233.3, 89.6, 233.75, 0, 1.05, yellow, true); g.box(89.15, 233.25, 89.65, 233.8, 1.05, 1.12, iron);
    for (let i = 0; i < 7; i++) g.add(new BoxGeometry(0.09, 0.62, 0.09).translate(0, 0.31 + i * 0.62, 0).rotateX(-0.2), i % 2 ? M.white : M.orange, 89.4, 1, 233.5);
    g.box(88.13, 234.92, 88.19, 235.88, 0.98, 1.52, M.white);
    g.add(new CylinderGeometry(0.04, 0.04, 2.5, 8), M.steel, 97.4, 1.25, 235.6); g.solid(97.4, 235.6, 0.12, 2.5, 0.12); g.add(new CylinderGeometry(0.42, 0.42, 0.04, 3).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), M.white, 97.45, 2.3, 235.6); g.add(new CylinderGeometry(0.33, 0.33, 0.05, 3).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), M.orange, 97.47, 2.3, 235.6, 0, false);
  }
  // Hedges and bougainvillea by the blocks.
  for (const [u0, v0, u1, v1] of [[-64, 153.6, -44, 154.6], [-26, 151.6, -4, 152.6], [-47, 119.6, -20, 120.6]] as const) g.hedge(u0, v0, u1, v1, 0.9);
  const bloom = std(0xc43f86, { roughness: 1 });
  for (const [u, v] of [[-30, 171.4], [-29.6, 139.8 + 4], [2.6, 172], [-36.4, 180], [-33.6, 100.6], [-26, 100.4]] as const) for (let i = 0; i < 7; i++) g.add(new OctahedronGeometry(0.5 + rnd(i + u) * 0.4, 1), i % 3 ? bloom : M.frond, u + (rnd(i * 3 + v) - 0.5) * 1.8, 0.6 + rnd(i * 7) * 0.9, v + (rnd(i * 5 + u) - 0.5) * 1.4, i, false);
  // Ivy over the block wall south of the gate, on the campus side and spilling over the top.
  for (let v = 128; v < 262; v += 0.55) { const k = rnd(v * 3.7); if (Math.sin(v * 0.13) + k < 0.15) continue; g.add(new OctahedronGeometry(0.34 + k * 0.3, 1).scale(0.42, 1, 1.25), k > 0.5 ? M.hedge : M.frond, west(v) + 0.12 + k * 0.1, 0.7 + rnd(v) * 1.3, v, 0.21, false); }

  // ---------------------------------------------------------------- Trees: big spreading ones wherever there is room between houses, lanes and stations
  const outlines = campus.buildings.filter((b) => b.inCampus).map((b) => b.outer), lanes: CampusRoad[] = campus.roads.filter((r) => !r.offMap);
  const seg = (x: number, z: number, a: number, b: number, c: number, d: number): number => { const dx = c - a, dz = d - b, t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a - dx * t, z - b - dz * t); };
  const inside = (x: number, z: number, r: Ring): boolean => { let q = false; for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) { const a = r[i * 2]!, b = r[i * 2 + 1]!, c = r[j * 2]!, d = r[j * 2 + 1]!; if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) q = !q; } return q; };
  const away = (x: number, z: number, r: Ring): number => { if (inside(x, z, r)) return -1; let q = Infinity; for (let i = 0, n = r.length; i < n; i += 2) q = Math.min(q, seg(x, z, r[i]!, r[i + 1]!, r[(i + 2) % n]!, r[(i + 3) % n]!)); return q; };
  const open: readonly (readonly [number, number, number, number])[] = [[-51, 45, -40, 63], [-37, 61, -25, 66], [-41.5, 106, -27.5, 120], [-36, 97, -33, 108], YARD, [86.6, 98, 89.4, 293], [85, 217, 99, 238], [-81, 238, -37, 248], [-7.5, 238, 6.5, 250.5], [-34, 238, -28, 252], [-74, 247, -69, 268], [-82, 262, -61, 268], [-24, 23, -6, 28], [78, 22, 83, 84], [-65.5, 85, -46, 100]];
  const places: Matrix4[] = [], tints: Color[] = [], stand: [number, number, number][] = [], up = new Vector3(0, 1, 0), greens = [0x5d8a3c, 0x6d9a46, 0x4f7a37, 0x77a24e, 0x588040];
  const put = (u: number, v: number, k: number, tint: number, wide = 1.3): void => {
    const [x, z] = h(u, v); stand.push([u, v, k]);
    places.push(new Matrix4().compose(new Vector3(x, 0, z), new Quaternion().setFromAxisAngle(up, u * 2 + v), new Vector3(k * wide, k, k * wide))); tints.push(new Color(tint)); g.solid(u, v, 0.5 * k, 3, 0.5 * k);
  };
  const grove = (u0: number, v0: number, u1: number, v1: number, gap: number, lo: number, hi: number, seed: number): void => {
    for (let i = 0, n = Math.ceil(((u1 - u0) * (v1 - v0)) / (gap * gap)) * 9; i < n; i++) {
      const u = u0 + rnd(seed + i * 1.37) * (u1 - u0), v = v0 + rnd(seed * 3 + i * 2.11) * (v1 - v0);
      if (u < west(v) + 2.8 || v > south(u) - 3.4 || stand.some(([a, b]) => Math.hypot(a - u, b - v) < gap) || open.some(([a, b, c, d]) => u > a - 1 && u < c + 1 && v > b - 1 && v < d + 1)) continue;
      const [x, z] = h(u, v);
      if (stations.some((s) => Math.hypot(s.x - x, s.z - z) < 5.5)) continue;
      let off = false; for (const r of lanes) for (let q = 0; q + 3 < r.points.length && !off; q += 2) off = seg(x, z, r.points[q]!, r.points[q + 1]!, r.points[q + 2]!, r.points[q + 3]!) < r.width / 2 + 1.5;
      if (off) continue;
      const room = Math.min(...outlines.map((r) => away(x, z, r))), k = Math.min(lo + rnd(i + seed) * (hi - lo), (room - 0.6) / 2.5);
      if (k >= Math.min(1, lo)) put(u, v, k, greens[Math.floor(rnd(i * 5 + seed) * greens.length)]!);
    }
  };
  put(-12, 214, 1.15, 0xe39ab4, 1.2); put(-18, 176.5, 0.95, 0xe39ab4, 1.2); // pink-flowering ones on the lawn
  for (const [u, v, k] of [[84.6, 220.4, 1.7], [90.8, 216.6, 1.5], [91.4, 238.6, 1.8], [84.8, 246, 1.6], [91.2, 251.4, 1.5]] as const) put(u, v, k, 0x4f7a37); // the big ones round the hut
  grove(-62, -21, -9, 90, 7.6, 1.6, 2.35, 11); grove(-8, -22, 94, -6, 8, 1.6, 2.2, 23); grove(-6, 87.5, 92, 99, 8.5, 1.5, 2, 31); grove(-60, 98, 95, 114, 8.5, 1.6, 2.2, 47);
  grove(14, 108, 35, 236, 7.8, 1.5, 2.2, 53); grove(-14, 108, 4, 156, 8, 1.3, 1.9, 61); grove(-68, 108, -17, 124, 8, 1.3, 1.9, 67); grove(-96, 100, -48, 238, 8, 1.3, 2, 71); grove(-28, 172, 3, 230, 17, 1, 1.4, 83);
  grove(-99, 280, 34, 306, 7.8, 1.5, 2.2, 89); grove(-98, 250, -44, 282, 7.8, 1.3, 1.9, 97); grove(1, 250, 34, 290, 8, 1.4, 2, 101); grove(82, 106, 93, 226, 11, 1.2, 1.7, 107); grove(76, -6, 87, 98, 13, 1, 1.4, 113);
  // Undergrowth along the walls.
  shrubs(g, -40, -19, 60, -15, 60, 0.35, 0.5); shrubs(g, -46, 24, -34, 42, 40, 0.35, 0.55); shrubs(g, 18, 112, 30, 228, 70, 0.3, 0.45); shrubs(g, -60, 290, 20, 298, 60, 0.35, 0.5); shrubs(g, -58, 254, -46, 278, 30, 0.35, 0.5);

  // Crown of a rain tree: a wide, flat cloud of small tufts.
  const tufts = Array.from({ length: 11 }, (_, i) => {
    const a = i * 2.4, r = i ? 0.75 + (i % 3) * 0.42 : 0, s = 1.25 - r * 0.22, q = new IcosahedronGeometry(s, 1), at = q.attributes.position!;
    for (let j = 0; j < at.count; j++) { const x = at.getX(j), y = at.getY(j), z = at.getZ(j), n = 1 + 0.16 * Math.sin(x * 5 + z * 4 + i) * Math.cos(y * 4 + x * 2); at.setXYZ(j, x * n + Math.cos(a) * r, y * n * 0.72 + 4.5 - r * 0.55 + (i % 2) * 0.2, z * n + Math.sin(a) * r); }
    const uv = q.attributes.uv!; for (let j = 0; j < at.count; j++) uv.setXY(j, at.getX(j) * 1.1 + at.getZ(j) * 0.5, at.getY(j) * 1.1 + at.getZ(j) * 0.4);
    q.computeVertexNormals(); return q;
  });
  const crown = mergeGeometries(tufts)!; for (const q of tufts) q.dispose();
  const leaf = tracker.material(mats.canopy.clone()); leaf.color.setHex(0xffffff);
  const meshes: InstancedMesh[] = [...instancedCells(scene, tracker.geometry(tree.trunk.clone()), mats.trunk, places, null, Infinity), ...instancedCells(scene, tracker.geometry(crown), leaf, places, tints, Infinity)];
  for (const m of meshes) { m.castShadow = true; m.receiveShadow = true; }
  const built = kit.finish();
  return { dispose(): void { for (const m of meshes) m.removeFromParent(); built.dispose(); } };
}
