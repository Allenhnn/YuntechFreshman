import { BoxGeometry, BufferGeometry, CylinderGeometry, DoubleSide, OctahedronGeometry, PlaneGeometry, SphereGeometry, type Material, type MeshStandardMaterial, type Scene } from 'three';
import type { LooseVehicle } from '../bikes/bikeSystem';
import type { ResourceTracker } from '../core/resources';
import type { RAPIER } from '../physics/physics';
import type { CampusData, Ring } from './campusTypes';
import { ENG } from './engineeringHalls';
import { poly, rnd, type P } from './groundMesh';
import { quarterParts } from './quarterParts';
import { createStoneKit, ringOf, wingRing, world, type Frame } from './stoneKit';
import { HALL_OUTLINES, TEST_PORCH, YX, createYunxuHalls } from './yunxuHalls';

/**
 * 雲旭樓、營建材料檢測中心（使用者 2026-12-27：照 Google 街景與俯視圖重做外觀與四周）。都不開放進入，外觀在 yunxuHalls.ts。
 * 四周：雲旭樓東側兩排大王椰子與草坪、圓形鋪面上的銅像、通往中山路的步道與黃色小屋、北側水泥空地；
 * 兩棟試驗棟之間的車道、砂石分隔槽與帆布堆、門廊前的水泥坡道、西側老樹林。
 */
export const YUNXU = 'yunxuQuarter';
const y = (u: number, v: number): P => world(YX, u, v), e = (u: number, v: number): P => world(ENG, u, v);
const OLD_SCHOOL = 296668612;

const STATUE: P = [30.3, 15.8];
/** 黃色小屋 (YX), sand and gravel bins (ENG). */
const HUT = [43.4, 24.2, 49.4, 31.6] as const, BINS = [198.9, 5, 203.2, 26.6] as const;
const SHED = [-0.4, 26.8, 11.6, 33.6] as const; // lean-to and ramp at 雲旭樓's south end
/** Tarpaulins: frame, corners, height. */
const HEAPS: readonly (readonly [Frame, readonly [number, number, number, number], number])[] = [
  [ENG, [192, 35.8, 197.2, 37.8], 1.3], [ENG, [199.2, 28.4, 202.4, 32.4], 1.2],
];

export function reshapeYunxu(campus: CampusData): void {
  for (const { id, frame, height, levels, box: [u0, v0, u1, v1] } of HALL_OUTLINES) {
    const b = campus.buildings.find((q) => q.id === id);
    if (b) Object.assign(b, { outer: wingRing(frame, [u0, v0, u1, v1, 0]), holes: [], height, levels, sealed: true, doorless: true, replacedBy: YUNXU });
  }
  const old = campus.buildings.find((q) => q.id === OLD_SCHOOL);
  if (old) Object.assign(old, { outer: ringOf(YX, [[-8.4, -18.6], [-8.4, -33.2], [24, -33.2], [24, -39.2], [42.4, -39.2], [42.4, -26], [24, -26], [24, -18.6]]), holes: [], levels: 2, sealed: true, doorless: true, replacedBy: YUNXU });
  /** A corner added to a road between two of its corners, for the hidden walks to join. */
  const joint = (x0: number, z0: number, x1: number, z1: number, t: number): P => {
    const near = (p: number[], i: number, x: number, z: number): boolean => Math.hypot(p[i]! - x, p[i + 1]! - z) < 0.3, at: P = [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t];
    for (const r of campus.roads) for (let i = 0; i + 3 < r.points.length; i += 2) if (near(r.points, i, x0, z0) && near(r.points, i + 2, x1, z1)) { r.points.splice(i + 2, 0, ...at); return at; }
    return at;
  };
  const hidden = (width: number, ...pts: P[]): void => { campus.roads.push({ kind: 'walkway', width, points: pts.flat(), hidden: true, noBollards: true } as CampusData['roads'][number]); };
  const west = joint(321.9, -370.5, 332.7, -316.3, 0.55), porch = joint(332.7, -316.3, 343.7, -261.6, 0.52), yard = joint(366.8, -318.9, 332.7, -316.3, 0.28);
  joint(343.7, -261.6, 379.7, -267.5, 0.9); // the lane south of the test hall bends away from its shutter
  for (const r of campus.roads) for (let i = 0; i + 3 < r.points.length; i += 2) if (Math.hypot(r.points[i]! - 343.7, r.points[i + 1]! + 261.6) < 0.3 && Math.hypot(r.points[i + 2]! - 376.1, r.points[i + 3]! + 266.91) < 0.3) { r.points.splice(i + 2, 2, ...e(181, 41.6), ...e(199, 41.8)); break; }
  const south = y(14.6, 31), hub = y(22.6, 15.6), front = y(13.8, 12);
  hidden(3, yard, south, front, y(13.8, -8));
  hidden(3, front, hub, y(25, 22.4), y(38.6, 22.4), y(39, 17), y(49.5, 17)); // ends inside the campus fence: nobody leaves the campus
  hidden(3, west, y(-3, 11.7));
  hidden(3, porch, e(174.6, 9));
}

/** Routes go round these. */
export const yunxuBlockers = (): Ring[] => [
  wingRing(YX, [...SHED, 0]), wingRing(YX, [...HUT, 0]), wingRing(YX, [STATUE[0] - 3, STATUE[1] - 3, STATUE[0] + 3, STATUE[1] + 3, 0]), wingRing(YX, [-0.8, -7.8, 2.8, -4.4, 0]),
  wingRing(ENG, [...BINS, 0]), wingRing(ENG, [...TEST_PORCH, 0]), ...HEAPS.map(([f, b]) => wingRing(f, [...b, 0])),
];
/** No scattered trees or props: planted by hand below. */
export const yunxuClearings = (): Ring[] => [wingRing(YX, [-9, -40, 53, 34, 0]), wingRing(YX, [30, 33, 55, 109, 0]), wingRing(ENG, [173.6, -9, 208, 40, 0])];

/** Bikes in front of 混凝土材料實驗室 and by 南棟's porch. */
export function yunxuBikes(): LooseVehicle[] {
  const out: LooseVehicle[] = [];
  const put = (u: number, v: number, du: number, dv: number): void => { const [x, z] = y(u, v), [a, c] = y(u + du, v + dv); out.push({ x, z, y: 0.09, yaw: Math.atan2(a - x, c - z), kind: 'bike' }); };
  for (let v = 66.4; v < 73.6; v += 0.9) if (rnd(v * 4.3) < 0.75) put(35.8, v, 1, 0.5 + rnd(v) * 0.3);
  for (let u = 33.8; u < 36.6; u += 0.8) put(u, 100.4, (rnd(u) - 0.5) * 0.3, -1);
  return out;
}

export function createYunxuQuarter(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker,
  mats: { trunk: Material; canopy: MeshStandardMaterial }, tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): { dispose(): void } {
  const kit = createStoneKit(scene, physics, tracker);
  const { site, M, std, canvas } = kit;
  const parts = quarterParts(kit);
  const { speckled, words, shrubs, white } = parts;
  createYunxuHalls(kit, parts);
  const g = site(YX, '雲旭樓四周'), t = site(ENG, '營建材料檢測中心四周'), flat = site({ o: [0, 0], c: 1, s: 0 }, '雲旭樓鋪面');

  // ---------------------------------------------------------------- Ground
  const layer = (m: MeshStandardMaterial, n: number): MeshStandardMaterial => { m.polygonOffset = true; m.polygonOffsetFactor = -n; m.polygonOffsetUnits = -2 * n; return m; };
  const area = (f: (u: number, v: number) => P, pts: readonly P[], mat: MeshStandardMaterial, h = 0.065): void => { flat.add(poly(pts.map(([u, v]) => f(u, v)), h, 1), mat, 0, 0, 0, 0, false); };
  const floor = (f: (u: number, v: number) => P, u0: number, v0: number, u1: number, v1: number, mat: MeshStandardMaterial, h = 0.065): void => area(f, [[u0, v0], [u0, v1], [u1, v1], [u1, v0]], mat, h);
  const round = (u: number, v: number, r: number, a0 = 0, a1 = Math.PI * 2, n = 28): P[] => Array.from({ length: n + 1 }, (_, i): P => { const a = a0 + ((a1 - a0) * i) / n; return [u + Math.cos(a) * r, v - Math.sin(a) * r]; });
  const conc = (ground: string): MeshStandardMaterial => { const m = speckled(ground, 'rgba(70,66,58,0.14)'); m.map!.repeat.set(0.3, 0.3); return m; };
  const concrete = layer(conc('#b9b5a9'), 3), yardMat = layer(conc('#a19d92'), 2), earth = layer(conc('#8f8064'), 1), cobble = layer(std(0xffffff, { roughness: 0.95, map: canvas(128, 128, (q) => {
    q.fillStyle = '#7f7a6c'; q.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 16; i++) { const k = rnd(i) * 30; q.fillStyle = `rgb(${150 + k},${144 + k},${126 + k})`; q.fillRect((i % 4) * 32 + 1.5, (i >> 2) * 32 + 1.5, 29, 29); }
  }, [1, 1]) }), 4);
  const lawn = layer(std(0x6f9141, { roughness: 1 }), 1), paint = layer(std(0xe9ebe6), 6), blue = layer(std(0x9fd0dc), 6), rockMat = std(0xa9a69c, { flatShading: true });
  floor(y, 11.4, -19, 54, 33.6, lawn, 0.05); area(y, [[11.4, 33.6], [11.4, 34.2], [30, 34.2], [30, 33.6]], lawn, 0.05); // the great lawn
  area(y, [[11.4, -18.4], [11.4, -0.5], [16, -1.5], [19.6, -7], [22.6, -12], [24, -18.4]], concrete, 0.066); // yard before the old school
  floor(y, 24, -26, 42.4, -24.2, concrete, 0.066); area(y, [[36, -24.2], [36, -21.6], [50, -14.6], [54, -14.6], [54, -17.4], [42.4, -24.2]], concrete, 0.0655);
  floor(y, 11.4, -0.5, 13, 27, concrete); area(y, [[13, 9.6], [13, 13.6], [23, 17.4], [25, 13.6]], concrete, 0.0675); // apron and the walk to the statue
  // Round the statue: a half circle to the west, square to the north-east.
  area(y, [...round(STATUE[0], STATUE[1], 6.6, Math.PI / 2, Math.PI * 2), [36.9, 9.2]], concrete, 0.068);
  floor(y, 36.6, 15.4, 56, 18.2, concrete, 0.0672); area(y, [[31.6, 21.8], [32, 34.2], [35, 34.2], [35, 20.4]], cobble, 0.0666); // to 中山路; the stone walk south
  floor(y, 39.6, 18.2, 43.4, 34.2, concrete, 0.0668); floor(y, 43.4, 18.2, 49.6, 24.2, concrete, 0.0669);
  area(y, [[11.6, 26.8], [11.6, 34.3], [21, 34.3], [21, 30], [16.6, 28]], concrete, 0.0664); // ramp foot and the disabled bay
  floor(y, 12.8, 29.6, 12.95, 34, blue, 0.085); floor(y, 16.4, 29.6, 16.55, 34, blue, 0.085); for (let v = 29.6; v <= 33.8; v += 0.72) floor(y, 12.95, v, 16.4, v + 0.1, paint, 0.085);
  floor(y, -3.4, 9.2, 0, 14.2, concrete, 0.0665); area(y, [[-14.2, 9.4], [-14.2, 12.4], [-3.4, 13.4], [-3.4, 10.4]], concrete, 0.0663);
  // Yard road between the halls, and concrete aprons.
  area(y, [[31.4, 33.6], [31.4, 37], [34.7, 41.4], [35.1, 44], [36.8, 88], [36.8, 92], [37.6, 92], [37.6, 33.6]], yardMat, 0.0622); area(y, [[36.8, 92], [32.4, 96], [32.4, 107], [39.2, 107], [39.2, 92]], yardMat, 0.0622); floor(y, 37.4, 33.6, 51.2, 35.8, yardMat, 0.0621); floor(y, 37.4, 77.7, 39.2, 92, yardMat, 0.062); floor(y, 37.1, 50.9, 51, 52.3, yardMat, 0.0621);
  floor(y, 37.1, 74.9, 51, 77.7, yardMat, 0.0623); floor(y, 39.2, 104, 51, 107, yardMat, 0.0624); floor(y, 50.6, 34, 54, 107, earth, 0.056);
  area(e, [[197.6, -5.8], [197.6, 4.6], [205.4, 4.6], [206.5, -5.8]], yardMat, 0.0615); area(e, [[197.6, 4.6], [197.6, 35.6], [202.4, 35.6], [205.4, 4.6]], earth, 0.058); floor(e, 181.2, 33, 199, 38.4, concrete, 0.0625); area(e, [[203.2, 5], [203.2, 26.6], [203.4, 26.6], [205.4, 5]], yardMat, 0.0616);
  area(e, [[171.6, 4.8], [171.6, 14.6], [176.6, 15], [181.1, 15], [181.1, 2.6], [176.6, 4.2]], concrete, 0.066); floor(e, 173.6, -5.8, 180.7, 2.4, earth, 0.056); floor(e, 173.6, 15, 180.7, 35, earth, 0.056);
  floor(y, 4, 40.7, 21.6, 43.8, yardMat, 0.0617); // parking along the hall's north wall
  floor(y, 35.2, 66, 37, 66.12, paint, 0.085);

  // ---------------------------------------------------------------- Statue
  {
    const [u, v] = STATUE, bronze = std(0x4f5a55, { roughness: 0.45, metalness: 0.45 }), slate = std(0x8d9a90, { roughness: 0.8 });
    g.box(u - 3.3, v - 3.3, u + 3.3, v + 3.3, 0, 0.2, M.slab, true); g.box(u - 2.8, v - 2.8, u + 2.8, v + 2.8, 0.2, 0.4, M.slab, true);
    g.add(new CylinderGeometry(1.75, 1.85, 0.35, 32), parts.concrete, u, 0.57, v); g.solid(u, v, 2.6, 0.35, 2.6, 0.4);
    g.add(new CylinderGeometry(1.32, 1.4, 2.3, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.85), slate, u, 1.9, v); g.solid(u, v, 1.9, 2.3, 1.6, 0.75); g.box(u - 1.02, v - 0.88, u + 1.02, v + 0.88, 3.02, 3.14, slate);
    g.add(new PlaneGeometry(0.7, 1.9), words(0.7, 1.9, [['禮', 0.19, 0.14], ['義', 0.19, 0.38], ['廉', 0.19, 0.62], ['恥', 0.19, 0.86]], '#e9ece6'), u, 1.92, v + 0.845, 0, false);
    g.add(new PlaneGeometry(0.7, 1.9), words(0.7, 1.9, [['禮', 0.19, 0.14], ['義', 0.19, 0.38], ['廉', 0.19, 0.62], ['恥', 0.19, 0.86]], '#e9ece6'), u + 0.995, 1.92, v, Math.PI / 2, false);
    // Figure facing 中山路, a long coat, one hand held out.
    const top = 3.14, put = (geo: BufferGeometry, du: number, h: number, dv: number): void => { g.add(geo, bronze, u + du, top + h, v + dv); };
    for (const k of [-0.15, 0.15]) { put(new CylinderGeometry(0.12, 0.13, 0.95, 10), 0, 0.5, k); put(new BoxGeometry(0.42, 0.12, 0.18), 0.08, 0.06, k); }
    put(new CylinderGeometry(0.27, 0.35, 1, 14).scale(0.85, 1, 1), 0, 1.15, 0); put(new CylinderGeometry(0.2, 0.29, 0.45, 14).scale(0.85, 1, 1.15), 0, 1.82, 0);
    put(new SphereGeometry(0.3, 14, 10).scale(0.8, 0.45, 1.2), 0, 1.95, 0); put(new CylinderGeometry(0.08, 0.1, 0.16, 10), 0, 2.1, 0); put(new SphereGeometry(0.17, 16, 12).scale(1, 1.2, 0.92), 0.03, 2.32, 0);
    put(new CylinderGeometry(0.075, 0.095, 1, 10), 0.02, 1.48, -0.38); put(new CylinderGeometry(0.08, 0.095, 0.5, 10), 0.04, 1.72, 0.38); put(new CylinderGeometry(0.06, 0.08, 0.6, 10).rotateZ(Math.PI / 2 - 0.1), 0.34, 1.5, 0.38); put(new SphereGeometry(0.085, 10, 8).scale(1.4, 0.6, 1), 0.68, 1.54, 0.38);
  }

  // ---------------------------------------------------------------- Yellow hut, rails to the street, lamps
  {
    const [u0, v0, u1, v1] = HUT, ochre = std(0xe2c069), glass = std(0x8fa0a0, { roughness: 0.25 }), foot = std(0x9a9484);
    g.box(u0, v0, u1, v1, 0, 2.7, ochre, true); g.box(u0 - 0.04, v0 - 0.04, u1 + 0.04, v1 + 0.04, 0, 0.35, foot); g.box(u0 - 0.6, v0 - 0.6, u1 + 0.6, v1 + 0.6, 2.7, 2.92, parts.concrete); g.box(u0 - 0.5, v0 - 0.5, u1 + 0.5, v1 + 0.5, 2.92, 2.98, M.roof);
    g.box(u0 - 0.05, v0 + 0.6, u0, v0 + 1.5, 0.02, 2.15, M.dark); g.box(u0 - 0.09, v0 + 0.85, u0 - 0.05, v0 + 1.2, 1.5, 1.9, white);
    for (const [a, c] of [[v0 + 1.8, v0 + 4], [v0 + 4.8, v0 + 6.6]] as const) { g.box(u0 - 0.05, a, u0, c, 0.95, 2, glass); for (const q of [0.95, 1.47, 1.96]) g.box(u0 - 0.08, a, u0, c, q, q + 0.05, white); for (const k of [0, 0.5, 1]) { const p = a + (c - a - 0.05) * k; g.box(u0 - 0.08, p, u0, p + 0.05, 0.95, 2, white); } }
    for (const [a, c] of [[v0 + 0.8, v0 + 3], [v0 + 4, v0 + 6.4]] as const) { g.box(u1, a, u1 + 0.05, c, 1, 2, glass); for (const q of [1, 1.95]) g.box(u1, a, u1 + 0.08, c, q, q + 0.05, white); }
    g.box(u0 + 1, v0 - 0.05, u0 + 3, v0, 1.1, 1.9, glass);
    for (const [u, w, h] of [[50.6, 1, 1.1], [51.9, 0.9, 1.15]] as const) { g.box(u, 25, u + w, 26.6, 0.2, h + 0.2, M.steel, true); } g.box(50.3, 24.7, 53.1, 26.9, 0, 0.2, parts.concrete, true);
    g.railing([[43.5, 15.2], [52, 15.2]]); g.railing([[43.5, 13.2], [52, 13.2]]); g.box(43.5, 13.4, 52, 15, 0, 0.08, parts.concrete);
    // Lamps: black posts, a flat brass dish over the light.
    const dish = std(0xc9bb8c, { side: DoubleSide, roughness: 0.4, metalness: 0.4 });
    for (const [u, v] of [[38.4, 20.8], [38.6, 9.4], [24.4, 9.2], [22.8, 21.4], [37, 32.6], [44, 12.4], [15.6, 28.4], [28, -2], [40, -4], [17, -12]] as const) {
      g.add(new CylinderGeometry(0.06, 0.07, 3.1, 10), M.dark, u, 1.55, v); g.add(new CylinderGeometry(0.17, 0.12, 0.12, 14), M.dark, u, 3.14, v); g.add(new CylinderGeometry(0.11, 0.11, 0.4, 12), white, u, 3.38, v, 0, false);
      for (let k = 0; k < 4; k++) g.add(new CylinderGeometry(0.012, 0.012, 0.42, 4), M.dark, u + Math.cos(k * 1.57) * 0.15, 3.38, v + Math.sin(k * 1.57) * 0.15, 0, false);
      g.add(new CylinderGeometry(0.16, 0.5, 0.1, 20), dish, u, 3.62, v); g.add(new CylinderGeometry(0.12, 0.16, 0.1, 14), M.dark, u, 3.71, v); g.solid(u, v, 0.18, 3.6, 0.18);
    }
    g.box(12.2, 30.2, 12.26, 30.26, 0, 2, M.steel); g.add(new PlaneGeometry(0.55, 0.75), words(0.55, 0.75, [['♿', 0.62, 0.42], ['專用車位', 0.17, 0.86]], '#ffffff', '#2a56a5'), 12.23, 1.75, 30.28, 0, false); g.box(11.98, 30.2, 12.48, 30.26, 1.4, 2.1, white);
  }

  // ---------------------------------------------------------------- Bins of sand and gravel, tarpaulins
  {
    const [u0, v0, u1, v1] = BINS, wallMat = std(0x9c9382), n = 6, d = (v1 - v0) / n, green = std(0x2f6f55, { roughness: 0.7 }), sack = std(0xd9d4c4), net = std(0x2b2e30);
    for (let i = 0; i <= n; i++) t.box(u0, v0 + i * d - 0.1, u1, v0 + i * d + 0.1, 0, 1.1, wallMat, true);
    t.box(u0, v0, u0 + 0.2, v1, 0, 1.1, wallMat); t.solid((u0 + u1) / 2 - 0.4, (v0 + v1) / 2, u1 - u0 - 0.8, 0.8, v1 - v0);
    const fills = [std(0x77736a, { roughness: 1 }), std(0x8c8577, { roughness: 1 }), std(0xa39a86, { roughness: 1 })];
    for (let i = 0; i < n; i++) {
      const v = v0 + (i + 0.5) * d;
      t.add(new SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale((u1 - u0) / 2 - 0.1, 0.75 + rnd(i) * 0.4, d / 2 - 0.12), fills[i % 3]!, (u0 + u1) / 2 - 0.1, 0.05, v, 0);
      if (i % 2 === 0) for (let k = 0; k < 6; k++) t.add(new OctahedronGeometry(0.42 + rnd(k + i) * 0.3, 1).scale(1.4, 0.5, 1.1), k % 3 === 0 ? green : sack, u0 + 0.9 + rnd(k * 3 + i) * 2.4, 0.95, v - 1 + rnd(k * 5 + i) * 2, k);
      shrubs(t, u0 + 0.2, v - 1.2, u0 + 1.1, v + 1.2, 7, 1, 0.45);
    }
    // Black bulk bags north of the bins, pallets with green netting.
    for (let i = 0; i < 7; i++) { const u = 199.8 + (i % 3) * 1.25, v = -0.4 + Math.floor(i / 3) * 1.35; t.add(new OctahedronGeometry(0.66, 2).scale(1, 0.85, 1), i % 4 === 3 ? green : net, u, 0.52, v, i); t.solid(u, v, 1, 1, 1); }
    // Striped tarpaulins over the stock.
    const tarp = std(0xffffff, { roughness: 0.65, side: DoubleSide, map: canvas(64, 128, (q) => { q.fillStyle = '#e6ebee'; q.fillRect(0, 0, 64, 128); q.fillStyle = '#7fa9c4'; for (let i = 0; i < 128; i += 32) q.fillRect(0, i, 64, 15); }, [1, 1]) });
    for (const [f, [a, b, c, k], h] of HEAPS) {
      const s = f === ENG ? t : g;
      for (let i = 0; i < 3; i++) { const w = (c - a) / 3; s.box(a + i * w, b + rnd(i) * 0.3, a + (i + 1) * w - 0.08, k - rnd(i + 3) * 0.3, 0, h - rnd(i + a) * 0.35, tarp, true); }
      s.box(a + 0.3, b + 0.5, c - 0.3, k - 0.5, h - 0.1, h + 0.12, tarp);
    }
    for (const [u, v] of [[198.2, 37], [191.2, 37.4], [204.4, 29.4]] as const) { t.add(new CylinderGeometry(0.03, 0.15, 0.65, 14), M.orange, u, 0.37, v); t.box(u - 0.2, v - 0.2, u + 0.2, v + 0.2, 0, 0.05, M.orange); t.add(new CylinderGeometry(0.085, 0.11, 0.13, 14), white, u, 0.42, v, 0, false); }
  }

  // ---------------------------------------------------------------- Cars, planting
  for (const [u, v, a, i] of [[6.6, 42.2, 0, 1], [12.4, 42.1, Math.PI, 4], [18.4, 42.2, 0, 3]] as const) kit.car(g, u, v, a, i);
  const tint = (hex: number): MeshStandardMaterial => { const m = tracker.material(mats.canopy.clone()); m.color.setHex(hex); return m; };
  const camphor = tint(0x6f9a42), dark = tint(0x4c7a35), flame = tint(0x7ea64a);
  const plant = (s: typeof g, m: Material, list: readonly (readonly [number, number, number])[]): void => {
    for (const [u, v, k] of list) { for (const [geo, q] of [[tree.trunk, mats.trunk], [tree.canopy, m]] as const) s.add(geo.clone(), q, u, 0, v, u * 2 + v).scale.setScalar(k); s.solid(u, v, 0.5 * k, 3, 0.5 * k); }
  };
  plant(g, camphor, [[-7.4, 1.4, 1.45], [-8.4, 7.6, 1.5], [-7.2, 17.4, 1.45], [-8.2, 23.4, 1.5], [-7, 29.6, 1.35], [-8.6, -7.4, 1.4]]); // the grove west of 雲旭樓
  plant(g, dark, [[46.4, 7.4, 1.25], [50.6, 9.6, 1.1], [52.6, 34.2, 1.15], [53, 45.4, 1.1], [53, 57.4, 1.15], [53, 69, 1.1], [53, 81.4, 1.15], [53, 92.4, 1.1], [53, 102.6, 1.1], [50, -10, 1.15]]); // along 中山路
  plant(g, camphor, [[36.1, 57, 0.6]]); plant(g, flame, [[35.8, 45, 0.45]]);
  plant(t, flame, [[202.6, -3.2, 1.2]]); plant(t, camphor, [[175.4, -3.6, 1.45], [177.4, 19.4, 1.3], [175.6, 26, 1.45], [176.4, 32.6, 1.35]]);
  shrubs(t, 178.8, -3.4, 180, 1.6, 10, 0.5, 0.6); shrubs(t, 178.6, 16.6, 180, 22, 14, 0.5, 0.6); shrubs(t, 182, -6.8, 190, -6.3, 12, 0.3, 0.42);
  { // clipped hedge ring in the north lawn, bushes in a row
    const u = 28.6, v = -10.8; for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2; if (Math.abs(a - 1.6) < 0.35) continue; g.add(new OctahedronGeometry(0.55, 1).scale(1.2, 0.85, 1.2), i % 3 ? M.hedge : M.ixora, u + Math.cos(a) * 4.6, 0.35, v + Math.sin(a) * 3.4, i); }
    g.add(new OctahedronGeometry(0.8, 1).scale(1.2, 0.8, 1), rockMat, u, 0.45, v); g.solid(u, v, 1.3, 1, 1.3); shrubs(g, u - 1.8, v - 1.2, u + 1.8, v + 1.2, 12, 0.35, 0.4);
    for (let i = 0; i < 7; i++) g.add(new OctahedronGeometry(0.7, 1).scale(1.1, 0.8, 1.1), M.hedge, 40 + i * 1.7, 0.45, -6.6, i);
  }
  // Royal palms: a tall grey stem swelling in the middle, a green shaft, feathered fronds.
  const feather = std(0xffffff, { side: DoubleSide, alphaTest: 0.4, roughness: 0.8, map: canvas(64, 256, (q) => {
    q.clearRect(0, 0, 64, 256); q.fillStyle = '#7d9a4a'; q.fillRect(30, 0, 4, 256);
    for (let i = 0; i < 30; i++) { const k = rnd(i); q.strokeStyle = `rgb(${66 + k * 36},${104 + k * 34},${42 + k * 20})`; q.lineWidth = 5; const x = i * 8.6, r = 31 * Math.min(1, 0.45 + Math.sin((i / 30) * Math.PI) * 0.7); q.beginPath(); q.moveTo(32 - r, x + 13); q.lineTo(32, x); q.lineTo(32 + r, x + 13); q.stroke(); }
  }) }), stem = std(0xa8a69c), shaft = std(0x7f9f55);
  const frond = (l: number, lift: number): BufferGeometry => {
    const geo = new PlaneGeometry(1.15, l, 2, 7).rotateX(-Math.PI / 2).translate(0, 0, -l / 2), p = geo.attributes.position!;
    for (let i = 0; i < p.count; i++) { const k = -p.getZ(i) / l; p.setY(i, l * (lift * k - 0.95 * k * k) - Math.abs(p.getX(i)) * 0.5); p.setZ(i, p.getZ(i) * (1 - 0.22 * k)); }
    geo.computeVertexNormals();
    return geo;
  };
  const royal = (u: number, v: number, h: number): void => {
    g.add(new CylinderGeometry(0.25, 0.3, h * 0.5, 12), stem, u, h * 0.25, v); g.add(new CylinderGeometry(0.17, 0.25, h * 0.5, 12), stem, u, h * 0.75, v); g.add(new CylinderGeometry(0.1, 0.18, 1.5, 12), shaft, u, h + 0.7, v);
    for (let i = 0; i < 13; i++) g.add(frond(3 + rnd(i + u) * 0.5, i < 5 ? 0.95 : i < 9 ? 0.55 : 0.1), feather, u, h + 1.35, v, i * 2.4 + u);
    g.solid(u, v, 0.55, h, 0.55);
  };
  for (const [u, v, h] of [
    [16.6, 0.6, 9.6], [16.8, 4.8, 10.4], [16.4, 8.6, 9.8], [17, 16.8, 10.6], [16.6, 21.4, 10], [17, 25.6, 9.4], [23, 25.4, 9.8], [27.4, 27.2, 10.2], [30.4, 25.4, 9.6], [30.4, 31.8, 9.2], [38, 28.8, 10],
    [21.4, -3.4, 10], [25.8, -4.2, 9.4], [32.4, -8.4, 10.4], [36.2, -12.4, 9.8], [41.4, -13, 10.2], [46.6, -4.6, 9.6], [48, 1.8, 10],
  ] as const) royal(u, v, h);
  shrubs(g, 13.4, 1, 14, 8, 10, 0.25, 0.32);
  return kit.finish();
}
