import {
  BoxGeometry, ConeGeometry, CylinderGeometry, OctahedronGeometry, PlaneGeometry, SphereGeometry, TorusGeometry,
  type BufferGeometry, type Material, type MeshStandardMaterial, type Scene,
} from 'three';
import type { ResourceTracker } from '../core/resources';
import type { LooseVehicle } from '../bikes/bikeSystem';
import type { RAPIER } from '../physics/physics';
import type { CampusData, Ring } from './campusTypes';
import { ENG, FIVE_PORCH, FIVE_TERRACE, FOUR_COURT, FOUR_SHED, FOUR_WAY, HALLS, LOUVRE_BOX, createEngineeringHalls } from './engineeringHalls';
import { poly, rnd, type P } from './groundMesh';
import { quarterParts } from './quarterParts';
import { createStoneKit, ringOf, wingRing, world } from './stoneKit';

/**
 * 工程學院（工程一館～六館，使用者 2026-12-27：照 Google 街景與俯視圖重做外觀與四周）。六棟都不開放進入，外觀在 engineeringHalls.ts。
 * 四周：西側車道旁的前庭（灰色連鎖磚、兩塊修平樹冠的草坪、立石與黑色立牆）→ 空橋底下 → 榕樹林 → 紅磚格線廣場（工程學院大門）→ 大草坪與臥石；
 * 一館南側草地上的追日太陽能板、三館前的紅磚廣場與南側爬藤腳踏車棚、三四館之間通往龍潭路的通道、沿路樹林、停車與腳踏車棚。
 */
export const ENGINEERING = 'engineeringQuarter';
const e = (u: number, v: number): P => world(ENG, u, v);

/** Clipped lawns of the west forecourt, corners in ENG. */
const FORE_LAWNS: readonly (readonly P[])[] = [
  [[-8.6, 2.6], [8.4, 2.6], [8.4, 10], [-8.6, 10]],
  [[-8, 19], [8.4, 19], [8.4, 23.4], [-0.4, 23.4], [-0.4, 29.4], [-8, 29.4]],
];
const SHEDS: readonly (readonly [number, number])[] = [[-52, -24], [40, 66], [70, 109]]; // cycle sheds along the west walls, v from / to
/** Bike hoops along 四館's east side, v from / to. */
const FOUR_RACKS: readonly (readonly [number, number])[] = [[45, 54], [66, 75], [85, 94]];
/** Steps and planter along 三館's front. */
const PORCH = [38.3, 80.9, 76.4, 84.5] as const;
/** Planting strip and ramp at 三館's front east of the tower; the plant room by its east wall. */
const THREE_BED = [81.4, 80.6, 100.4, 84.5] as const, THREE_PLANT = [101.2, 85.4, 102.7, 95.4] as const;
const STONE: P = [79.5, 38.5]; // the long rock lying in the lawn

export function reshapeEngineering(campus: CampusData): void {
  for (const { id, height, levels, pts } of HALLS) {
    const b = campus.buildings.find((q) => q.id === id);
    if (b) Object.assign(b, { outer: ringOf(ENG, pts), holes: [], height, levels, sealed: true, doorless: true, replacedBy: ENGINEERING });
  }
  const near = (r: CampusData['roads'][number], i: number, x: number, z: number): boolean => Math.hypot(r.points[i]! - x, r.points[i + 1]! - z) < 0.3;
  /** A corner added to the footpath between two of its corners, so that the hidden walks below join it. */
  const joint = (x0: number, z0: number, x1: number, z1: number, at: P): P => {
    for (const r of campus.roads) for (let i = 0; i + 3 < r.points.length; i += 2) if (near(r, i, x0, z0) && near(r, i + 2, x1, z1)) { r.points.splice(i + 2, 0, ...at); return at; }
    return at;
  };
  const north = joint(142.82, -335.9, 306.12, -367.6, e(88, -72.7)), east = joint(306.12, -367.6, 341.07, -189.87, e(152.5, 31.5)), south = joint(341.07, -189.87, 220.38, -154.82, e(104.2, 112.75));
  // The footpath between 二館 and 三館 keeps to the gap; it begins in front of 三館 now.
  const lawnW = e(58.6, 77.6), passage = e(100.9, 77.6);
  const lane = campus.roads.find((r) => near(r, 0, 236.83, -207.09));
  if (lane) lane.points = [...lawnW, ...e(44, 77.6), ...e(29.6, 76), ...e(27.6, 82), ...e(27.6, 105), 220.38, -154.82];
  const hidden = (width: number, ...pts: P[]): void => { campus.roads.push({ kind: 'walkway', width, points: pts.flat(), hidden: true, noBollards: true } as CampusData['roads'][number]); };
  const hub = e(88, 15), gate = e(101.5, 21), mid = e(58.6, 16.5);
  hidden(4, [154.92, -249.54], e(-11, 14.6), e(13, 14.6), e(30, 15.4), mid, hub, gate, e(102, 31.5), e(120, 31.5), east);
  hidden(3, hub, e(87.8, 0), e(87.8, -30), north);
  hidden(3, mid, lawnW, e(84, 77.6), passage);
  hidden(3, gate, e(100.6, 34), e(100.6, 56), passage, e(102.6, 82), e(105.2, 86), e(104.9, 105), south);
}

/** Routes go round these. */
export const engineeringBlockers = (): Ring[] => [
  ...FORE_LAWNS.map((l) => ringOf(ENG, [l[l.length - 1]!, ...l.slice(0, -1)])),
  ...SHEDS.map(([a, c]) => wingRing(ENG, [-4.6, a, -0.6, c, 0])),
  ...([LOUVRE_BOX, FOUR_COURT, FOUR_SHED, PORCH, THREE_BED, THREE_PLANT, FIVE_PORCH, FIVE_TERRACE, [STONE[0] - 4, STONE[1] - 1.6, STONE[0] + 4, STONE[1] + 1.6]] as const).map(([a, c, d, f]) => wingRing(ENG, [a, c, d, f, 0])),
];
/** No scattered trees or props: planted by hand below. */
export const engineeringClearings = (): Ring[] => [wingRing(ENG, [-16.5, -69.5, 149, 110, 0]), wingRing(ENG, [83, -78, 113, -69, 0]), wingRing(ENG, [148, -35.5, 156, -25, 0])];

/** Bikes in the west sheds and under 三館's creepers. */
export function engineeringBikes(): LooseVehicle[] {
  const out: LooseVehicle[] = [];
  const put = (u: number, v: number, du: number, dv: number): void => { const [x, z] = e(u, v), [a, c] = e(u + du, v + dv); out.push({ x, z, y: 0.09, yaw: Math.atan2(a - x, c - z), kind: 'bike' }); };
  for (const [v0, v1] of SHEDS) for (let v = v0 + 1; v < v1 - 1; v += 1) if (rnd(v * 3.7) < 0.42) put(-2.6, v, 1, (rnd(v) - 0.5) * 0.3);
  for (const [v0, v1] of FOUR_RACKS) for (let v = v0 + 0.5; v < v1; v += 0.85) if (rnd(v * 4.9) < 0.6) put(146, v, 1, (rnd(v + 1) - 0.5) * 0.4); // east of 四館
  for (let v = -44.2; v < -35; v += 0.8) if (rnd(v * 6.1) < 0.6) put(146, v, 1, (rnd(v + 1) - 0.5) * 0.4); // east of 五館
  for (let u = 107.4; u < 126; u += 0.95) if (rnd(u * 2.7) < 0.55) put(u, 110, (rnd(u + 5) - 0.5) * 0.3, -1); // under its south wall
  for (let u = 6; u < 19.4; u += 0.9) if (rnd(u * 8.3) < 0.6) put(u, 115, (rnd(u + 2) - 0.5) * 0.3, -1); // round 二館's low hall
  for (let u = 42; u < 61; u += 0.9) if (rnd(u * 5.1) < 0.55) put(u, 109.4, (rnd(u) - 0.5) * 0.3, -1);
  return out;
}

export function createEngineeringQuarter(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker,
  mats: { trunk: Material; canopy: MeshStandardMaterial }, tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): { dispose(): void } {
  const kit = createStoneKit(scene, physics, tracker);
  const { site, M, std, canvas } = kit;
  const parts = quarterParts(kit);
  const { over, speckled, words, rack, shrubs, white } = parts;
  createEngineeringHalls(kit, parts);
  const g = site(ENG, '工程學院四周'), flat = site({ o: [0, 0], c: 1, s: 0 }, '工程學院鋪面');

  // ---------------------------------------------------------------- Paving
  const paver = (tone: (k: number) => string, joint: string, n: number, size: number): MeshStandardMaterial => std(0xffffff, { roughness: 0.95, ...over, polygonOffsetFactor: -3, polygonOffsetUnits: -6, map: canvas(256, 256, (q) => {
    q.fillStyle = joint; q.fillRect(0, 0, 256, 256);
    const w = 256 / n, h = w / 2;
    for (let y = 0; y < n * 2; y++) for (let x = -1; x < n; x++) { q.fillStyle = tone(rnd(x * 7 + y * 31 + n)); q.fillRect(x * w + (y % 2) * (w / 2) + 1, y * h + 1, w - 2, h - 2); if (x === -1 && y % 2) q.fillRect(256 - w / 2 + 1, y * h + 1, w - 2, h - 2); }
  }, [1 / size, 1 / size]) });
  const red = paver((k) => `rgb(${158 + k * 28},${108 + k * 22},${98 + k * 20})`, '#7d6a60', 6, 1.5), grey = paver((k) => `rgb(${150 + k * 26},${147 + k * 25},${138 + k * 24})`, '#77746a', 6, 1.5);
  const lattice = std(0xb4ac9c, { roughness: 0.95, ...over, polygonOffsetFactor: -5, polygonOffsetUnits: -10 });
  const earth = speckled('#8a775c', 'rgba(50,38,24,0.2)'), bright = std(0x8fb04a, { roughness: 1 }), rockMat = std(0xb9b5aa, { flatShading: true }), trunkMat = std(0x6b5a48);
  earth.polygonOffsetFactor = -1; earth.polygonOffsetUnits = -2;
  const area = (pts: readonly P[], mat: MeshStandardMaterial, y = 0.065): void => { flat.add(poly(pts.map(([u, v]) => e(u, v)), y, 1), mat, 0, 0, 0, 0, false); };
  const floor = (u0: number, v0: number, u1: number, v1: number, mat: MeshStandardMaterial, y = 0.065): void => area([[u0, v0], [u0, v1], [u1, v1], [u1, v0]], mat, y);
  /** Red paving in fields between pale strips. */
  const fields = (u0: number, v0: number, u1: number, v1: number, nu: number, nv: number): void => {
    floor(u0, v0, u1, v1, red, 0.07);
    for (let i = 0; i <= nu; i++) { const u = u0 + ((u1 - u0) * i) / nu; floor(u - 0.32, v0, u + 0.32, v1, lattice, 0.085); }
    for (let i = 0; i <= nv; i++) { const v = v0 + ((v1 - v0) * i) / nv; floor(u0, v - 0.32, u1, v + 0.32, lattice, 0.086); }
  };
  floor(-16.4, 0.6, 26, 32.4, grey); floor(26, 0.6, 46, 32.4, grey, 0.065); area([[46, 24.6], [46, 32.4], [52, 32.4], [50, 28.4], [47.6, 24.6]], grey, 0.0655); // forecourt, the grove
  fields(46, 9.6, 98, 24.6, 7, 2); // the plaza
  area([[98, 9.6], [98, 24.6], [99, 35], [103.4, 35], [103.4, 24.6], [106.9, 24.6], [106.9, 13], [104, 9.6]], red, 0.07); // on to the college door
  floor(99, 28, 150, 35, red, 0.071); for (const v of [28.2, 34.8]) floor(99, v - 0.2, 150, v + 0.2, lattice, 0.086); for (let u = 106; u < 150; u += 6.2) floor(u - 0.2, 28, u + 0.2, 35, lattice, 0.087);
  floor(133.4, 24, 150, 28, red, 0.07);
  floor(85.6, -70.6, 90.4, 9.6, red, 0.07); for (const u of [85.8, 90.2]) floor(u - 0.2, -70.6, u + 0.2, 9.6, lattice, 0.086); // between 一館 and 五館
  floor(90.4, -34.2, 120.4, -26.2, red, 0.069); for (const v of [-34, -26.4]) floor(90.4, v - 0.2, 120.4, v + 0.2, lattice, 0.086);
  floor(90.4, -5, 100, 1.4, red, 0.068); 
  floor(133, -33.2, 151, -27.2, grey, 0.069); for (const v of [-33, -27.4]) floor(133, v - 0.15, 151, v + 0.15, lattice, 0.086); floor(143.6, -45, 147, -34.5, grey, 0.063); // 五館's east door and its cycle racks
  floor(96.6, -2.4, 111, 1.4, grey, 0.0675); area([[99, 1.4], [99, 9.6], [108.4, 9.6], [108.4, 13], [112.6, 13], [112.6, 1.4]], red, 0.0672); floor(99, 5.2, 112.4, 5.7, lattice, 0.086); floor(105, 1.4, 105.5, 9.6, lattice, 0.087); floor(112.4, 7.7, 147, 10.2, grey, 0.0671);
  floor(56.4, 24.6, 60.8, 80, red, 0.067); for (const u of [56.6, 60.6]) floor(u - 0.18, 24.6, u + 0.18, 76, lattice, 0.084);
  floor(102.3, 55.9, 103.5, 80, red, 0.0665); floor(98.8, 79.6, 103.1, 90.4, grey, 0.0655); floor(98.8, 35, 102.4, 76, red, 0.069); for (const u of [99, 102.2]) floor(u - 0.18, 35, u + 0.18, 76, lattice, 0.084);
  floor(30, 75.4, 102.6, 79.8, grey, 0.066); fields(50, 74, 98.8, 80.7, 8, 1); floor(76.4, 80.7, 81.4, 84.5, red, 0.07); floor(20.8, 104.6, 26.4, 112.4, red, 0.066); floor(29.3, 105, 40, 112, red, 0.0665);
  for (const u of [26.4, 101.8]) floor(u, 90.2, u + (u < 50 ? 2.9 : 4.8), 113, u < 50 ? grey : red, 0.068);
  floor(25, 70.6, 29.4, 90.2, grey, 0.067);
  // 四館's court: pale tiles in a wide cross grid.
  {
    const tile = parts.tiles(2.4, 2.4, '#e3e0d6', '#d3cfc3'), band = std(0x9a968c, { roughness: 0.95, ...over, polygonOffsetFactor: -5, polygonOffsetUnits: -10 });
    const [, v0, , v1] = FOUR_COURT, top = v1 - 0.76, u0 = FOUR_COURT[0] + 0.76;
    floor(u0, v0, 119, top, tile, 0.465); floor(FOUR_WAY.u0, FOUR_WAY.v0, FOUR_WAY.u1, FOUR_WAY.v1, tile, 0.465); floor(103, v1, 119, 90.8, tile, 0.07);
    for (let u = 106.6; u < 119; u += 4.6) { floor(u - 0.4, v0, u + 0.4, top, band, 0.475); floor(u - 0.4, v1, u + 0.4, 90.8, band, 0.085); }
    for (let v = 59.6; v < top; v += 4.6) floor(u0, v - 0.4, 119, v + 0.4, band, 0.476);
    floor(103, 86, 119, 86.8, band, 0.086);
  }
  // 一館's court: grey cobbles in the west, a path between two beds under the trees; the walk to the back door.
  floor(27.9, -35.6, 46, -20.5, grey, 0.066); floor(46, -31, 83.6, -26.2, grey, 0.066); floor(83.6, -31.6, 85.8, -25.6, red, 0.068);
  floor(46, -35.6, 83, -31, earth, 0.061); floor(46, -26.2, 73, -22.4, earth, 0.061); for (const v of [-31, -26.2]) g.box(46, v - 0.08, 83.4, v + 0.08, 0, 0.12, M.slab);
  floor(16, -71, 20.6, -59.4, grey, 0.066); floor(-8, -22, -0.3, 0.6, grey, 0.064);
  // Strips under the trees: west of the halls, by the road in the north, east.
  floor(-6, -58, -0.6, -22, grey, 0.063); floor(-6, 34, 1, 112, grey, 0.063); floor(143.3, 35, 147.2, 109.6, grey, 0.063); floor(144, 60, 147.2, 64.6, red, 0.0665); floor(144, 97, 147.2, 109.6, red, 0.0665); floor(129, 107.7, 132, 113, grey, 0.064); floor(106.6, 108.4, 126.6, 111.4, grey, 0.062); floor(120.6, 33.2, 130.6, 34.9, earth, 0.09); floor(30, 107.6, 100, 111, grey, 0.062);

  // ---------------------------------------------------------------- Forecourt
  const rock = (u: number, v: number, r: number, sx = 1.3, sy = 0.7): void => { g.add(new OctahedronGeometry(r, 1).scale(sx, sy, 1), rockMat, u, r * sy * 0.45, v, u); g.solid(u, v, r * sx * 1.4, r * sy * 1.3, r * 1.4); };
  for (const l of FORE_LAWNS) area(l, std(0x5e7f3a, { roughness: 1, ...over }), 0.075);
  /** Trees grown together into one level green roof on a few bent trunks. */
  const roofTree = (u0: number, v0: number, u1: number, v1: number, trunks: readonly P[]): void => {
    g.box(u0 + 0.5, v0 + 0.5, u1 - 0.5, v1 - 0.5, 3.3, 4.6, M.hedge);
    const nu = Math.round((u1 - u0) / 1.5), nv = Math.round((v1 - v0) / 1.5);
    for (let i = 0; i <= nu; i++) for (let k = 0; k <= nv; k++) {
      const q = i * 13 + k * 7 + u0, edge = i === 0 || k === 0 || i === nu || k === nv;
      g.add(new OctahedronGeometry(1.05 + rnd(q) * 0.35, 1).scale(1.1, edge ? 0.9 : 0.6, 1.1), rnd(q + 3) < 0.35 ? bright : M.hedge, u0 + ((u1 - u0) * i) / nu, edge ? 3.9 : 4.5, v0 + ((v1 - v0) * k) / nv, q);
    }
    for (const [u, v] of trunks) {
      g.add(new CylinderGeometry(0.2, 0.34, 3.5, 8), trunkMat, u, 1.75, v);
      for (let k = 0; k < 4; k++) g.add(new CylinderGeometry(0.06, 0.12, 2.6, 6).translate(0, 1.3, 0).rotateX(1.05), trunkMat, u, 2.3, v, k * 1.57 + u, false);
      g.solid(u, v, 0.6, 3.3, 0.6);
    }
  };
  roofTree(-8.4, 2.8, 8.2, 9.8, [[-5, 6.4], [0.4, 6.2], [5.6, 6.4]]);
  roofTree(-7.8, 19.2, -0.6, 29.2, [[-4.4, 22.4], [-4.2, 27]]); roofTree(0.6, 19.2, 8.2, 23.2, [[4.6, 21.2]]);
  g.add(new OctahedronGeometry(1.5, 1).scale(1, 1.25, 0.5), rockMat, -1.6, 1.2, 9, 0.2); g.solid(-1.6, 9, 2.4, 2.4, 1); // inscribed stone
  g.box(-9.6, 25, -9.1, 29, 0, 2, M.dark, true); g.add(new PlaneGeometry(3.4, 0.8), words(3.4, 0.8, [['工 程 學 院', 0.62, 0.53]], '#d9dcd8'), -9.63, 1.35, 27, -Math.PI / 2, false);
  for (const [u, v] of [[-8.9, 11.2], [0, 11.2], [8.6, 11.2], [-8.6, 18], [0, 18], [8.6, 18]] as const) { g.add(new CylinderGeometry(0.09, 0.09, 0.9, 10), M.dark, u, 0.45, v); g.add(new CylinderGeometry(0.1, 0.1, 0.12, 10), white, u, 0.86, v, 0, false); }
  { // finger post by the road
    g.box(-15.4, 0.7, -14.4, 0.95, 0, 3, white, true); g.add(new PlaneGeometry(0.9, 2.6), words(0.9, 2.6, [['工程一館 ↑', 0.05, 0.14], ['工程二館 →', 0.05, 0.27], ['工程三館 →', 0.05, 0.4], ['工程四館 ↑', 0.05, 0.53], ['工程五館 ↑', 0.05, 0.66], ['工程六館 ↑', 0.05, 0.79]], '#ffffff', '#2f7f96'), -15.42, 1.6, 0.825, -Math.PI / 2, false);
  }

  // ---------------------------------------------------------------- Plaza and lawn
  // Clipped hedge along 一館's lawn in two runs, ixora in flower at the foot of it.
  const ixora = std(0xd8542a, { roughness: 0.9 });
  for (const [u0, u1] of [[47, 66.4], [67.6, 74.4]] as const) {
    g.box(u0, 7.7, u1, 8.7, 0, 0.7, M.hedge, true);
    for (let i = 0; i < (u1 - u0) * 5; i++) {
      const u = u0 + rnd(i * 3 + u0) * (u1 - u0), k = rnd(i + u1);
      if (k < 0.5) g.add(new OctahedronGeometry(0.2 + k * 0.3, 1).scale(1.3, 0.6, 1), k < 0.25 ? bright : M.hedge, u, 0.68, 7.8 + rnd(i * 7) * 0.8, i, false);
      else g.add(new OctahedronGeometry(0.07 + k * 0.05, 0), ixora, u, 0.25 + rnd(i * 11) * 0.45, 8.72, i, false);
    }
  }
  { // small dish antenna on a pedestal
    const u = 69.6, v = 3.8;
    g.box(u - 0.7, v - 0.7, u + 0.7, v + 0.7, 0, 0.18, M.slab, true); g.add(new CylinderGeometry(0.16, 0.24, 1.1, 10), M.steel, u, 0.7, v); g.add(new BoxGeometry(0.5, 0.4, 0.4), white, u, 1.4, v, 0.4);
    g.add(new CylinderGeometry(0.42, 0.16, 0.16, 16).rotateX(0.7), white, u - 0.1, 1.8, v + 0.1, 0.5); g.add(new CylinderGeometry(0.03, 0.03, 1, 6).rotateZ(1.2), M.steel, u + 0.4, 1.6, v, 0.4); g.solid(u, v, 0.8, 1.8, 0.8);
  }
  for (const [u, v, r] of [[63.5, 6.4, 0.9], [66.6, 6.1, 1], [70.4, 5.9, 0.85], [60.4, 6.6, 0.7]] as const) g.add(new SphereGeometry(r, 14, 10), M.hedge, u, r * 0.85, v);
  shrubs(g, 72, 6.4, 75, 8.6, 10, 0.4, 0.5); shrubs(g, 48, 6.4, 58, 7.6, 14, 0.35, 0.45);
  { // sun-following solar panels on a post
    const u = 78.4, v = 5.2;
    g.box(u - 0.9, v - 0.7, u + 0.9, v + 0.7, 0, 0.9, M.slab, true); g.add(new CylinderGeometry(0.16, 0.2, 2.2, 12), M.steel, u, 1.9, v);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) {
      const q = new BoxGeometry(1.5, 1.42, 0.07).translate((k - 1) * 1.55 + (r - 1) * 0.55, (1 - r) * 1.5, 0).rotateX(-0.75);
      g.add(q, M.solar, u, 4.3, v, 0.5);
      for (const y of [-0.35, 0.35]) g.add(new BoxGeometry(1.5, 0.03, 0.02).translate((k - 1) * 1.55 + (r - 1) * 0.55, (1 - r) * 1.5 + y, 0.045).rotateX(-0.75), M.steel, u, 4.3, v, 0.5, false);
    }
    for (const k of [-0.9, 0.9]) g.add(new BoxGeometry(0.09, 4.4, 0.09).translate(k, 0, -0.12).rotateX(-0.75), M.steel, u, 4.3, v, 0.5);
  }
  { // the long rock on the lawn, and the small ones round it
    const [u, v] = STONE;
    for (let i = 0; i < 6; i++) g.add(new OctahedronGeometry(1.35 + rnd(i) * 0.3, 1).scale(1.25, 0.62, 1), rockMat, u - 3 + i * 1.2, 0.55, v + (rnd(i + 4) - 0.5) * 0.5, i * 1.3);
    g.box(u - 3.4, v - 1.1, u + 3.6, v + 1, 0.9, 1.35, rockMat); g.solid(u, v, 7.6, 1.35, 2.4);
    for (const [a, c, r] of [[86.4, 36, 0.5], [71, 42, 0.45], [69.6, 40.6, 0.7], [89, 43, 0.4]] as const) rock(a, c, r);
  }
  g.box(82.2, -34, 82.8, -33.4, 0, 1, M.slab, true); g.add(new OctahedronGeometry(0.34, 1).scale(1, 0.8, 1), white, 82.5, 1.2, -33.7); // stone lantern at the way into the court
  rock(94.6, 6.2, 0.9, 2.4, 0.8); rock(97.4, 3.4, 0.6); rock(99, 4.6, 0.45); rock(97.6, -25.1, 0.7); rock(93.2, -35.8, 0.6); rock(43.6, 22, 0.9, 0.9, 1.2);
  // Solar street lamps on the plaza, dark lamps on the paths, bollards at the north link.
  for (const [u, v] of [[64, 25.8], [82, 25.8], [49, 25.6]] as const) { g.add(new CylinderGeometry(0.07, 0.09, 5.2, 10), white, u, 2.6, v); g.add(new BoxGeometry(1.7, 0.06, 1).rotateZ(0.2), M.solar, u, 4.5, v); g.add(new BoxGeometry(0.35, 0.5, 0.35), white, u, 5.3, v); g.solid(u, v, 0.3, 5, 0.3); }
  const lamp = (u: number, v: number): void => { g.add(new CylinderGeometry(0.06, 0.08, 4, 10), M.dark, u, 2, v); g.add(new SphereGeometry(0.24, 12, 8), white, u, 4.15, v, 0, false); g.solid(u, v, 0.2, 4, 0.2); };
  for (const [u, v] of [[91, 8.4], [91, -16], [85.2, -40], [91, -62], [103.4, 26.4], [103, 48], [56, 40], [56, 64], [40, 74.6], [80, 74.6], [119.9, 28.4], [146, 26.6], [148, 60], [148, 88], [30, 26.4], [30.6, 7.4], [45.4, -32.6]] as const) lamp(u, v);
  for (const [u, v] of [[93.6, -25.6], [102, -25.6], [110, -25.6], [118, -25.6], [97, -34.8], [106, -34.8], [115, -34.8]] as const) { g.add(new CylinderGeometry(0.1, 0.1, 0.95, 10), M.dark, u, 0.48, v); g.add(new CylinderGeometry(0.105, 0.105, 0.14, 10), white, u, 0.8, v, 0, false); }
  for (const u of [86.6, 88.9]) { for (const k of [-0.7, 0.7]) g.add(new CylinderGeometry(0.05, 0.05, 0.85, 8), M.orange, u + k, 0.42, -69); g.add(new CylinderGeometry(0.05, 0.05, 1.4, 8).rotateZ(Math.PI / 2), M.orange, u, 0.85, -69); }

  // ---------------------------------------------------------------- 三館's trellis, hedges, sheds
  { // south side: bike frames under creepers, a small shed, brick planters, bushes by the walk
    const u0 = 41, u1 = 61.4, v0 = 108.6, v1 = 111;
    for (let u = u0; u <= u1 + 0.1; u += 3.4) { for (const v of [v0, v1]) g.box(u - 0.05, v - 0.05, u + 0.05, v + 0.05, 0, 2.2, M.steel, true); g.box(u - 0.04, v0, u + 0.04, v1, 2.15, 2.23, M.steel); }
    for (const v of [v0, (v0 + v1) / 2, v1]) g.box(u0, v - 0.04, u1, v + 0.04, 2.2, 2.28, M.steel);
    for (let i = 0; i < 170; i++) { const edge = i % 3 === 0; g.add(new OctahedronGeometry(0.3 + rnd(i) * 0.28, 1).scale(1.3, edge ? 0.9 : 0.5, 1.1), i % 4 ? M.hedge : bright, u0 + rnd(i + 50) * (u1 - u0), edge ? 2.15 - rnd(i + 5) * 0.35 : 2.35 + rnd(i + 90) * 0.2, edge ? (i % 2 ? v0 : v1) : v0 + rnd(i + 130) * (v1 - v0), i, false); }
    for (const u of [63.2, 67.4]) for (const v of [108.8, 111]) g.box(u - 0.05, v - 0.05, u + 0.05, v + 0.05, 0, 2.5, M.steel, true);
    g.add(new BoxGeometry(5, 0.07, 2.9).rotateX(0.1), white, 65.3, 2.55, 109.9); for (let v = 108.9; v < 111; v += 0.4) g.box(63.18, v, 63.22, v + 0.03, 0, 2.4, M.steel);
    const planter = std(0xa85b3e);
    for (const [a, c] of [[70, 76], [77.4, 84], [85.4, 92.6]] as const) { g.box(a, 108.6, c, 109.9, 0, 0.55, planter, true); shrubs(g, a + 0.3, 108.8, c - 0.3, 109.7, 14, 0.75, 0.4); }
    g.box(94.6, 109.2, 97.6, 109.8, 0.42, 0.52, M.dark, true); for (const u of [95, 97.2]) g.box(u - 0.05, 109.25, u + 0.05, 109.75, 0, 0.42, M.steel); // bench
    g.box(29.9, 105.4, 37.6, 106.5, 0, 0.5, planter, true); shrubs(g, 30.2, 105.6, 37.3, 106.3, 16, 0.7, 0.4); rack(g, 30.4, 39, 108.6);
    shrubs(g, 42, 112.1, 92, 112.6, 70, 0.35, 0.5);
  }
  { // front of 三館: clipped hedge before the windows, a ramp with rails, a white arch on the lawn
    g.box(82, 80.9, 99.8, 81.9, 0, 0.75, M.hedge, true); shrubs(g, 82, 81, 99.8, 81.8, 60, 0.75, 0.3); shrubs(g, 82, 82.6, 99.6, 83.4, 26, 0.3, 0.45);
    g.add(new BoxGeometry(4.4, 0.1, 1.5).rotateZ(-0.09), M.plinth, 79, 0.2, 83.2); g.railing([[77, 82.4], [81.2, 82.4]]);
    const arch = std(0xe9ebec, { roughness: 0.35 }), u = 80, v = 69.6, turn = -0.95;
    for (let i = 0; i < 12; i++) { const at = ((i + 0.5) * Math.PI) / 12, k = 1.1 * Math.cos(at); g.add(new BoxGeometry(0.12, 0.32, 0.9).rotateZ(at), arch, u + Math.cos(turn) * k, 1.28 + 1.1 * Math.sin(at), v - Math.sin(turn) * k, turn); }
    for (const k of [-1.1, 1.1]) { const du = Math.cos(turn) * k, dv = -Math.sin(turn) * k; g.add(new BoxGeometry(0.12, 1.3, 0.9), arch, u + du, 0.65, v + dv, turn); g.solid(u + du, v + dv, 0.7, 2, 0.7); }
    g.add(new CylinderGeometry(0.04, 0.05, 1, 8), M.dark, 87, 0.5, 72.8); g.add(new BoxGeometry(0.9, 0.05, 0.6).rotateX(0.5), M.dark, 87, 1.05, 72.8);
  }
  for (const [v0, v1] of SHEDS) {
    for (let v = v0 + 0.3; v < v1; v += 3.6) { g.box(-1.4, v - 0.05, -1.3, v + 0.05, 0, 2.2, M.steel, true); g.add(new BoxGeometry(3.6, 0.07, 0.07).rotateZ(-0.12), M.steel, -2.8, 2.3, v); }
    g.add(new BoxGeometry(3.7, 0.06, v1 - v0).rotateZ(-0.12), white, -2.8, 2.4, (v0 + v1) / 2);
    for (let v = v0 + 0.6; v < v1; v += 0.75) g.add(new CylinderGeometry(0.02, 0.02, 0.5, 5), M.steel, -2.2, 0.25, v, 0, false);
  }
  rack(g, 41.4, 61, 109.8);
  for (const [u0, v0, u1, v1, h] of [
    [2, -63.6, 15, -62.8, 0.6], [21.6, -63.6, 82, -62.8, 0.6], [112, -62.4, 143, -61.6, 0.6], [101, -62.4, 110.6, -61.6, 0.6], [100, -37.7, 119.4, -36.9, 0.6], [98, 25.4, 98.6, 27.6, 0.6],
    [22, 56.8, 54, 57.8, 0.8], [106.8, 111.9, 127.6, 112.6, 0.7],
  ] as const) g.hedge(u0, v0, u1, v1, h);
  { // round 四館: loose bushes with ixora on the lawn side, racks and bushes in the east, a bike roof under the south wall, its name on a stone
    for (const [a, c, n] of [[36.8, 41, 14], [43, 48, 16], [50.4, 54.6, 14]] as const) shrubs(g, 102.7, a, 103.5, c, n, 0.45, 0.55);
    for (let i = 0; i < 36; i++) g.add(new OctahedronGeometry(0.09 + rnd(i) * 0.05, 0), ixora, 102.5 + rnd(i + 4) * 1, 0.4 + rnd(i + 8) * 0.5, 52.4 + rnd(i + 2) * 1.9, i, false);
    shrubs(g, 105.4, 89.6, 106.8, 90.4, 12, 0.5, 0.5); for (let i = 0; i < 14; i++) g.add(new OctahedronGeometry(0.1, 0), white, 105.3 + rnd(i) * 1.6, 0.8 + rnd(i + 3) * 0.3, 89.5 + rnd(i + 6), i, false);
    for (const [a, c] of FOUR_RACKS) { for (const k of [-0.2, 0.2]) g.box(145.3 + k - 0.025, a, 145.3 + k + 0.025, c, 0.06, 0.11, white); for (let v = a + 0.3; v < c; v += 0.6) g.add(new TorusGeometry(0.24, 0.022, 5, 8, Math.PI), white, 145.3, 0.1, v, 0.5 + Math.PI / 2, false); }
    for (const v of [47, 59, 66.2, 73.2, 80.4, 87.4, 95]) shrubs(g, 143.1, v - 0.7, 143.6, v + 0.7, 5, 0.35, 0.42);
    for (let u = 107; u <= 126; u += 3.8) { g.box(u - 0.05, 110.9, u + 0.05, 111, 0, 2.2, M.steel, true); g.add(new BoxGeometry(0.07, 0.07, 2.7).rotateX(0.08), M.steel, u, 2.28, 109.8); }
    g.add(new BoxGeometry(19.8, 0.06, 2.8).rotateX(0.08), white, 116.5, 2.36, 109.8); rack(g, 107, 126, 109.6);
    shrubs(g, 133, 108.4, 141, 109, 14, 0.3, 0.4); shrubs(g, 121, 33.6, 130.4, 34.5, 12, 0.35, 0.4);
    g.box(102.9, 54.8, 103.2, 55.8, 0, 1.5, white, true); g.add(new PlaneGeometry(0.9, 1.2), words(0.9, 1.2, [['工程', 0.3, 0.3], ['四館', 0.3, 0.68]], '#a03a34'), 102.88, 0.85, 55.3, -Math.PI / 2, false);
  }
  shrubs(g, 100, -37.7, 119.4, -36.9, 60, 0.58, 0.34);
  shrubs(g, 30, 57, 53, 59, 30, 0.6, 0.6); // ivy and bushes at 二館's south foot
  { // round 五館: hedges by the porch steps and the galleries, yellow flowers before the south terrace, rails up to both doors, racks in the east
    g.box(89.9, -48.8, 90.5, -41.2, 0, 0.7, M.hedge, true); shrubs(g, 89.9, -48.8, 90.5, -41.2, 34, 0.68, 0.32);
    g.box(97, -2.8, 102.4, -1.4, 0, 0.8, M.hedge, true); shrubs(g, 97, -2.8, 102.4, -1.4, 40, 0.8, 0.42);
    const petals = [std(0xe9b84a, { roughness: 0.9 }), std(0xe58a5a, { roughness: 0.9 })];
    for (let i = 0; i < 90; i++) g.add(new OctahedronGeometry(0.06 + rnd(i) * 0.04, 0), petals[i % 2]!, 97 + rnd(i + 3) * 5.4, 1.05 + rnd(i + 7) * 0.2, -2.9 + rnd(i + 11) * 1.6, i, false);
    for (const v of [-33.5, -26.9]) { g.railing([[110.5, v], [116.8, v]]); g.railing([[136.6, v], [143, v]]); }
    for (const [u, v] of [[146.8, -33.9], [146.8, -26.5], [139, -33.9], [139, -26.5]] as const) { g.add(new CylinderGeometry(0.1, 0.1, 0.95, 10), M.dark, u, 0.48, v); g.add(new CylinderGeometry(0.105, 0.105, 0.14, 10), white, u, 0.8, v, 0, false); }
    for (const k of [-0.2, 0.2]) g.box(145.3 + k - 0.025, -44.6, 145.3 + k + 0.025, -35, 0.06, 0.11, white); for (let v = -44.3; v < -35; v += 0.6) g.add(new TorusGeometry(0.24, 0.022, 5, 8, Math.PI), white, 145.3, 0.1, v, 0.5 + Math.PI / 2, false);
    // Bushy junipers either side of the east door.
    const juniper = std(0x4a6b38, { roughness: 1, flatShading: true });
    for (const [u, v] of [[137.6, -35.8], [137.8, -24.6], [141.4, -24.2]] as const) { for (let k = 0; k < 9; k++) g.add(new ConeGeometry(0.55 + rnd(k + u) * 0.3, 1.7 + rnd(k + v) * 1.1, 7), k % 3 ? juniper : M.hedge, u + Math.cos(k * 2.4) * (0.2 + k * 0.1), 1.2 + rnd(k) * 1.3, v + Math.sin(k * 2.4) * (0.2 + k * 0.1), k); g.solid(u, v, 1.4, 2.4, 1.4); }
    rock(105.6, -24.6, 0.55); rock(104.4, -25, 0.4); shrubs(g, 101.4, -23.4, 104.2, -22.8, 10, 0.4, 0.4); shrubs(g, 113.6, -23.6, 117, -22.9, 14, 0.4, 0.4);
  }
  { // round 六館: strips and gratings before the college door, hoops and benches by the east door, low yellow hoops where the walk meets the road
    for (const [u0, v0, u1, v1] of [[104.5, 9.6, 104.95, 34.8], [98, 14.6, 104.5, 15.05], [98, 20, 104.5, 20.45], [133.4, 25.6, 150, 25.9]] as const) floor(u0, v0, u1, v1, lattice, 0.088);
    floor(103.4, 24.6, 107.6, 28.2, red, 0.0665); floor(107.6, 27, 133.4, 28.2, red, 0.0664); floor(104, 9.6, 110, 17, red, 0.0663);
    floor(140, 9.8, 145, 24, red, 0.0695); floor(144.8, 9.8, 145.1, 24, lattice, 0.088);
    for (const [u, v] of [[105.4, 28.6], [105.4, 15.2], [134.6, 26.6], [118, 29.4]] as const) { g.box(u - 0.55, v - 0.35, u + 0.55, v + 0.35, 0.06, 0.1, M.steel); for (let k = -0.45; k < 0.5; k += 0.15) g.box(u + k - 0.03, v - 0.28, u + k + 0.03, v + 0.28, 0.1, 0.105, M.dark); }
    const hoop = (u: number, v: number, w: number, h: number, mat: Material): void => { for (const k of [-w / 2, w / 2]) g.add(new CylinderGeometry(0.04, 0.04, h, 8), mat, u, h / 2, v + k); g.add(new CylinderGeometry(0.04, 0.04, w + 0.08, 8).rotateX(Math.PI / 2), mat, u, h, v); g.solid(u, v, 0.12, h, w); };
    for (const v of [17.4, 20, 22.6]) hoop(143.4, v, 1.5, 0.8, M.steel);
    const yellow = std(0xe3b52c, { roughness: 0.6 }); for (const v of [26.4, 28.3, 34.7]) hoop(150.4, v, 1.2, 0.55, yellow);
    for (const v of [12.6, 23]) { g.box(146.4, v - 1.3, 147, v + 1.3, 0.4, 0.52, M.slab, true); for (const k of [-0.9, 0.9]) g.box(146.45, v + k - 0.12, 146.95, v + k + 0.12, 0, 0.4, rockMat); }
    shrubs(g, 145.6, 15, 147, 20, 16, 0.3, 0.42);
  }
  // Benches of stone slabs by 五館.
  for (const [u, v] of [[104, 3.4], [100, 7.2], [66, 27.4]] as const) { g.box(u - 1.6, v - 0.35, u + 1.6, v + 0.35, 0.38, 0.52, M.slab, true); for (const k of [-1.1, 1.1]) g.box(u + k - 0.15, v - 0.28, u + k + 0.15, v + 0.28, 0, 0.38, rockMat); }
  // ---------------------------------------------------------------- Round 二館: the scrap-metal gardener, the court garden, bikes at the south end
  {
    const steel = std(0xaeb4b6, { roughness: 0.4, metalness: 0.55 }), rust = std(0x9a4a2a, { roughness: 0.9 }), u = 53.4, v = 29;
    const bar = (r0: number, l: number, tilt: number, du: number, y: number, mat: Material = steel, turn = 0): void => { g.add(new CylinderGeometry(r0, r0, l, 10).rotateZ(tilt), mat, u + du, y, v, turn); };
    g.add(new CylinderGeometry(0.42, 0.42, 0.7, 18), white, u, 0.6, v); g.add(new SphereGeometry(0.42, 16, 8, 0, 6.3, 0, 1.57).scale(1, 0.6, 1), white, u, 0.95, v); g.add(new CylinderGeometry(0.44, 0.46, 0.28, 18), rust, u, 0.14, v);
    bar(0.11, 0.9, 0, 0, 1.6); bar(0.16, 0.8, Math.PI / 2, 0.05, 2.05); bar(0.07, 0.55, 0.5, -0.42, 1.85); bar(0.08, 0.6, -0.9, 0.62, 1.9); bar(0.07, 0.6, -0.15, 0.86, 1.45); bar(0.05, 0.3, 0.9, 0.8, 1.1, M.dark);
    g.add(new CylinderGeometry(0.13, 0.17, 0.28, 12), std(0xb08a3c, { metalness: 0.5, roughness: 0.4 }), u - 0.52, 1.5, v); g.add(new CylinderGeometry(0.17, 0.11, 0.95, 12), steel, u, 2.6, v);
    for (let i = 0; i < 26; i++) { const a = i * 2.4, k = 0.1 + rnd(i) * 0.2; g.add(new CylinderGeometry(0.012, 0.02, 0.34, 4).translate(0, 0.17, 0).rotateZ(-k * 3), rust, u, 3.05, v, a, false); }
    g.solid(u, v, 1.1, 3, 1);
  }
  { // court garden: hibiscus in flower, a great boulder, pots, the marble plaque
    const bloom = std(0xd3202a, { roughness: 0.8 }), gold = std(0xe2b52e, { roughness: 0.8 }), pot = std(0x9c5238, { roughness: 0.9 });
    area([[45, 66], [45, 75], [54, 75], [54, 66]], earth, 0.061);
    for (const [u, v, h, f] of [[46, 68, 2.6, 0], [48, 69.6, 2.9, 0], [50.4, 68.2, 2.5, 1], [52.4, 70, 2.3, 0], [47, 72.4, 2.4, 1], [30.4, 58.6, 1.2, 0], [37, 58.4, 1.3, 0]] as const) {
      for (let k = 0; k < 4; k++) g.add(new CylinderGeometry(0.02, 0.04, h, 5).translate(0, h / 2, 0).rotateZ(0.25), trunkMat, u, 0, v, k * 1.6 + u, false);
      for (let i = 0; i < 11; i++) { const a = i * 2.4, q = 0.25 + rnd(i + u) * 0.6; g.add(new OctahedronGeometry(0.4 + rnd(i) * 0.2, 1), i % 4 ? M.hedge : bright, u + Math.cos(a) * q, h * (0.45 + rnd(i + v) * 0.5), v + Math.sin(a) * q, i, false); }
      for (let i = 0; i < 9; i++) { const a = i * 2.1 + v; g.add(new OctahedronGeometry(0.1, 0), f ? gold : bloom, u + Math.cos(a) * 1, h * (0.45 + rnd(i * 3 + u) * 0.5), v + Math.sin(a) * 1, i, false); }
      g.solid(u, v, 0.8, 1.6, 0.8);
    }
    rock(43, 70.6, 1.3, 1.5, 0.85); rock(41.4, 72, 0.55);
    for (const [u, v] of [[52.6, 67], [53.2, 68], [26, 69.8]] as const) { g.add(new CylinderGeometry(0.38, 0.26, 0.6, 14), pot, u, 0.3, v); shrubs(g, u - 0.25, v - 0.25, u + 0.25, v + 0.25, 5, 0.85, 0.36); g.solid(u, v, 0.7, 0.9, 0.7); }
    g.box(54.2, 65.3, 54.5, 66.2, 0, 1.7, white, true); g.add(new PlaneGeometry(0.7, 1.3), words(0.7, 1.3, [['工程', 0.2, 0.3], ['二館', 0.2, 0.55]], '#a03a34'), 54.52, 0.95, 65.75, Math.PI / 2, false);
  }
  { // bikes round the low hall: red paving, hoops, kerbs, bronze figures on the grass
    floor(-0.5, 101, 1.2, 118, red, 0.066); floor(1.2, 113.4, 20.6, 117.6, red, 0.0665);
    rack(g, 5.4, 19.6, 114.3); g.box(1.6, 117.5, 20.6, 117.8, 0, 0.3, M.slab, true); g.box(-5, 109.6, -0.6, 109.9, 0, 0.3, M.slab, true);
    const bronze = std(0x4a4038, { roughness: 0.5, metalness: 0.4 }), u = -5.4, v = 114.4;
    g.box(u - 0.7, v - 0.5, u + 0.7, v + 0.5, 0, 0.95, std(0x8b8f8e), true);
    for (const k of [-0.32, 0.32]) { g.add(new CylinderGeometry(0.17, 0.24, 0.95, 9).rotateZ(-k * 0.9), bronze, u + k, 1.42, v); g.add(new SphereGeometry(0.17, 12, 9), bronze, u + k * 1.9, 2.05, v); for (const s of [-1, 1]) g.add(new CylinderGeometry(0.05, 0.07, 0.8, 7).translate(0, 0.4, 0).rotateZ(s * 0.75 - k), bronze, u + k * 1.4, 1.75, v + s * 0.12); }
  }
  // Cars: by 一館's court and along the east side.
  for (const [u, v, t, i] of [[92.6, -20, Math.PI / 2, 0], [92.6, -2, 0.2, 2]] as const) kit.car(g, u, v, t, i);

  // ---------------------------------------------------------------- Planting
  const tint = (hex: number): MeshStandardMaterial => { const m = tracker.material(mats.canopy.clone()); m.color.setHex(hex); return m; };
  const camphor = tint(0x6f9a42), banyan = tint(0x3f7032), rain = tint(0x7fa848), autumn = tint(0xa9803f);
  const plant = (m: Material, list: readonly (readonly [number, number, number])[]): void => {
    for (const [u, v, s] of list) {
      for (const [geo, q] of [[tree.trunk, mats.trunk], [tree.canopy, m]] as const) g.add(geo.clone(), q, u, 0, v, u * 2 + v).scale.setScalar(s);
      g.solid(u, v, 0.5 * s, 3, 0.5 * s);
    }
  };
  const line = (n: number, at: (t: number) => P, s: number): [number, number, number][] => Array.from({ length: n }, (_, i) => { const [u, v] = at(n > 1 ? i / (n - 1) : 0); return [u + (rnd(i * 3 + u) - 0.5) * 1.2, v + (rnd(i * 5 + v) - 0.5) * 1, s + rnd(i + u) * 0.25]; });
  plant(camphor, [
    ...line(6, (t) => [-9.6, -57 + t * 40], 1.2), ...line(9, (t) => [-9.4, 39 + t * 68], 1.25), // west, along the road
    ...line(11, (t) => [2 + t * 78, -66.6], 1.25).filter(([u]) => u < 14.5 || u > 22), ...line(4, (t) => [116 + t * 28, -66], 1.3), // north
    ...line(5, (t) => [148.4, -54 + t * 32], 1.25).filter(([, v]) => Math.abs(v + 30.2) > 5), ...line(3, (t) => [148.6, -14 + t * 32], 1.3), ...line(6, (t) => [148.2, 40 + t * 62], 1.25), // east
    ...line(5, (t) => [26 + t * 14, 109.6], 1.1).slice(3), [-6, 109, 1.3], [23.4, 116.4, 1.2],
  ]);
  plant(banyan, [
    [94, 3.6, 1.5], [46.6, 5, 1.25],
    ...[48.6, 54.4, 60.2, 66, 71.8, 77.6].map((u, i): [number, number, number] => [u, -32.9 + rnd(i) * 0.5, 1.12 + rnd(i + 3) * 0.16]), ...[48.2, 54.2, 60.4, 66.2, 71.4].map((u, i): [number, number, number] => [u, -24.7 + rnd(i) * 0.4, 1.08 + rnd(i + 9) * 0.16]), // 一館's shaded court
  ]);
  shrubs(g, 46.6, -34.8, 82.4, -31.6, 70, 0.3, 0.45); shrubs(g, 46.6, -25.8, 72.6, -23, 46, 0.3, 0.42);
  { // an old rain tree leaning over the open part of the court, in its own patch of earth
    const u = 40.2, v = -24.8;
    area(Array.from({ length: 14 }, (_, i): P => [u + Math.cos(i * 0.449) * 2.6, v - Math.sin(i * 0.449) * 2.2]).reverse(), earth, 0.075);
    g.add(new CylinderGeometry(0.2, 0.34, 3.6, 9).translate(0, 1.8, 0).rotateZ(0.42), trunkMat, u, 0, v); g.solid(u - 0.5, v, 0.9, 3, 0.7);
    for (const [a, c, l] of [[0.9, 0.3, 3], [0.5, 2.4, 2.8], [1, 4.2, 2.6]] as const) g.add(new CylinderGeometry(0.07, 0.15, l, 7).translate(0, l / 2, 0).rotateZ(a), trunkMat, u - 1.4, 3.1, v, c);
    for (let i = 0; i < 16; i++) { const a = i * 2.4, q = 0.7 + rnd(i) * 2.6; g.add(new OctahedronGeometry(0.9 + rnd(i + 5) * 0.5, 1).scale(1.4, 0.5, 1.2), i % 3 ? rain : bright, u - 1.4 + Math.cos(a) * q, 5 + rnd(i + 8) * 1.3 - q * 0.15, v + Math.sin(a) * q, i); }
  }
  /** Terminalia: a thin straight stem with flat tiers of small leaves, in a round of grass in the paving. */
  const tiered = (u: number, v: number, h: number): void => {
    area(Array.from({ length: 14 }, (_, i): P => [u + Math.cos(i * 0.449) * 1.25, v - Math.sin(i * 0.449) * 1.25]).reverse(), std(0x5e7f3a, { roughness: 1, ...over }), 0.078);
    g.add(new CylinderGeometry(0.05, 0.14, h, 8), trunkMat, u, h / 2, v); g.solid(u, v, 0.35, 3, 0.35);
    for (let k = 0; k < 5; k++) {
      const y = h * (0.5 + k * 0.12), reach = (2.6 - k * 0.42) * (h / 6), n = 7 - k;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + k * 0.9 + u, l = reach * 0.85;
        g.add(new CylinderGeometry(0.015, 0.04, l, 5).translate(0, l / 2, 0).rotateZ(-1.35), trunkMat, u, y - 0.15, v, -a, false);
        for (const [q, s] of [[0.42, 0.27], [0.85, 0.24]] as const) {
          const w = a + (rnd(i * 5 + k + q * 10 + u) - 0.5) * 0.5;
          g.add(new OctahedronGeometry(reach * s, 1).scale(1.25, 0.3, 1), rnd(i + k * 7 + q * 20 + v) < 0.7 ? rain : bright, u + Math.cos(w) * reach * q, y + (rnd(i * 3 + k + q) - 0.4) * 0.35, v + Math.sin(w) * reach * q, -w);
        }
      }
    }
  };
  for (const [u, v, h] of [[19.6, 5, 6], [24.6, 8.6, 6.4], [26.6, 4.4, 5.6], [36.8, 5.4, 6.2], [40.6, 9, 6.6], [43, 4.6, 5.6], [36, 10.2, 5.8], [20, 22.4, 7.4], [26.4, 25, 8], [33.2, 22.2, 7.6], [40, 24.8, 8.2], [22, 29.4, 6.6], [30.4, 29.6, 7], [37.2, 29.4, 6.6], [45, 29, 7.2]] as const) tiered(u, v, h);
  plant(rain, [
    ...line(5, (t) => [63.6, 30 + t * 40], 1.05), ...line(5, (t) => [95.6, 31 + t * 40], 1.1), [84.4, 81.4, 0.8], [91.2, 81.4, 0.85], [97.4, 81.4, 0.8], // round the lawn
    [40, 66, 1.05], [48, 64, 1.1], [48.6, 71, 1], [33, 63.6, 1],
  ]);
  plant(autumn, [[95.2, -20.4, 0.75]]);
  const needles = std(0x35552f, { roughness: 1, flatShading: true }), needlesLight = std(0x466b39, { roughness: 1, flatShading: true });
  /** Norfolk pine: straight stem, flat tiers. */
  const pine = (u: number, v: number, h: number): void => {
    g.add(new CylinderGeometry(0.08, 0.26, h, 8), trunkMat, u, h / 2, v); g.solid(u, v, 0.5, 4, 0.5);
    for (let y = 1.6, k = 0; y < h; y += 0.62, k++) { const r = 2.4 * (1 - y / h) ** 0.8 * (0.85 + rnd(k + u) * 0.3) + 0.3; g.add(new ConeGeometry(r, 0.8, 9, 1), k % 3 ? needles : needlesLight, u, y, v, k * 0.4 + u); }
  };
  for (const [u, v, h] of [[148.6, 37.4, 13], [146.4, 10.6, 12], [148.4, 6, 13], [147.4, -19.6, 13], [149.4, -9.6, 12], [147.2, -3, 11.5], [95.6, -61.4, 10], [113, -63.9, 11], [120.6, -64, 12]] as const) pine(u, v, h);
  /** Small layered pines on the grass between 一館 and 五館. */
  for (const [u, v] of [[92.8, -24.4], [94.8, -23.8]] as const) { g.add(new CylinderGeometry(0.08, 0.13, 2.4, 7).rotateZ(0.12), trunkMat, u, 1.2, v); for (let k = 0; k < 4; k++) g.add(new OctahedronGeometry(0.95 - k * 0.15, 1).scale(1.3, 0.35, 1.1), needlesLight, u + (k % 2 ? 0.5 : -0.4), 1.5 + k * 0.5, v, k); }
  return kit.finish();
}
