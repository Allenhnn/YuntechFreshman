import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, DoubleSide, ExtrudeGeometry, OctahedronGeometry, PlaneGeometry, Shape,
  SphereGeometry, Vector3, type Material, type MeshStandardMaterial, type Scene,
} from 'three';
import { pointInRing } from '../bikes/buildingTest';
import type { ResourceTracker } from '../core/resources';
import type { RAPIER } from '../physics/physics';
import type { CampusData, Ring } from './campusTypes';
import { APPLIED_ID } from './customFacades';
import { poly, rnd, type P } from './groundMesh';
import { quarterParts } from './quarterParts';
import { createStoneKit, ringOf, span, wingRing, world, type Frame, type Opening, type StoneKit, type Wing } from './stoneKit';

/**
 * 產學研大樓北棟、南棟、應用科技大樓與四周（使用者 2026-12-27：照 Google 街景與俯視圖重做）。
 *
 *  - 南棟：八層長條磚牆，北面百葉與內凹陽台交錯，中段退縮成屋頂露台，東北角四、五樓挑空；屋頂太陽能板。不開放。
 *  - 北棟：三層 L 形（公開資料：北 3 層、南 8 層、空橋連通），長條外廊加白色斜撐，東端懸挑在柱廊上。不開放。
 *  - 兩棟之間：折板大雨遮、玻璃門入口、白色格柵、「Dream Hub」立體字與動物塑像；東側石磚廣場與不鏽鋼葉形雕像。
 *    這裡全部照 y = 0 建，整區再由 mound.ts 抬高（地形隆起）。
 *  - 應用科技大樓：八層，照俯視圖縮掉北側空地、切出採光凹槽；仍可進入（外框由 campus 擠出，這裡只包外皮）。
 *    街景停在 2024-07 施工中，牆面細節是依俯視圖與鷹架裡看得到的量體推估。
 *
 * S: 南棟's north-west corner, u along its north wall (east), v toward the south. N: the same for 北棟. Metres.
 */
const S: Frame = { o: [344, 261.29], c: 0.9972, s: 0.0742 }, N: Frame = { o: [310.95, 242.73], c: 0.982, s: 0.188 };
const FLAT: Frame = { o: [0, 0], c: 1, s: 0 };
export const RESEARCH = 'researchQuarter';
const NORTH_ID = 1139732487, SOUTH_ID = 1139732488;
const s = (u: number, v: number): P => world(S, u, v), n = (u: number, v: number): P => world(N, u, v);

const NORTH: readonly P[] = [[50, 0], [50, 11.3], [14.2, 11.3], [14.2, 38.4], [1.5, 38.4], [1.5, 11.3], [0, 11.3], [0, 0]];
const SOUTH: readonly P[] = [[0, 2], [0, 0], [78, 0], [78, 18], [-9.5, 18], [-9.5, 2]];
/** 應用科技大樓: narrower north bar, wider south block, light wells on the west, south and east. The last wall is the entrance front. */
const APPLIED: readonly P[] = [
  [74, 43], [74, 56], [70.5, 56], [70.5, 62], [74, 62], [74, 82], [70.5, 82], [70.5, 88], [74, 88], [74, 106], [60, 106], [60, 102.5],
  [54, 102.5], [54, 106], [41.5, 106], [41.5, 81], [48.5, 81], [48.5, 62], [52, 62], [52, 56], [48.5, 56], [48.5, 43],
];

/** The lane through the car park west of 北棟 (its first stretch stays an ordinary road). */
const LANE_U = -12.3, LANE_END = 30;
/** Joins 校內環路 south of 應用科技大樓. */
const RING_ROAD: P = [388.4, 394.52];

export function reshapeResearch(campus: CampusData): void {
  const set = (id: number, f: Frame, pts: readonly P[], more: object): void => {
    const b = campus.buildings.find((q) => q.id === id);
    if (b) Object.assign(b, { outer: ringOf(f, pts), holes: [], ...more });
  };
  set(NORTH_ID, N, NORTH, { height: 11.3, levels: 3, sealed: true, doorless: true, replacedBy: RESEARCH });
  set(SOUTH_ID, S, SOUTH, { height: 29.6, levels: 8, sealed: true, doorless: true, replacedBy: RESEARCH });
  set(APPLIED_ID, S, APPLIED, { height: 28.8, levels: 8 });
  const hidden = (width: number, ...pts: P[]): void => { campus.roads.push({ kind: 'walkway', width, points: pts.flat(), hidden: true, noBollards: true } as CampusData['roads'][number]); };
  const mouth = n(LANE_U, -5), end = n(LANE_U, LANE_END);
  const lane = campus.roads.find((r) => r.kind !== 'walkway' && r.points.length === 8 && Math.hypot(r.points[0]! - 295.86, r.points[1]! - 229.13) < 0.3 && Math.hypot(r.points[4]! - 345.63, r.points[5]! - 279.67) < 0.3);
  if (lane) {
    lane.points = [lane.points[0]!, lane.points[1]!, ...mouth];
    campus.roads.push({ ...lane, points: [...mouth, ...end], hidden: true });
  }
  const ring = campus.roads.find((r) => r.points.some((x, i) => i % 2 === 0 && Math.hypot(x - 269.72, r.points[i + 1]! - 412.52) < 0.3) && r.points.some((x, i) => i % 2 === 0 && Math.hypot(x - 450, r.points[i + 1]! - 385.17) < 0.3));
  if (ring) for (let i = 0; i + 3 < ring.points.length; i += 2) if (Math.hypot(ring.points[i]! - 269.72, ring.points[i + 1]! - 412.52) < 0.3) { ring.points.splice(i + 2, 0, ...RING_ROAD); break; }
  const court = s(23, -12), pass = s(57.4, -20), leaf = s(58.8, -25), east = s(81, -4), lawn = s(81, 21), front = s(61, 33), back = s(38.6, 21), yard = s(38.8, 70);
  hidden(3, [427.82, 211.84], leaf, pass, s(24, -16), court); // past the leaf sculpture
  hidden(3, [396.87, 208.64], n(88, -8), s(55.4, -33.5), leaf, pass, s(57.6, -13.5), s(62, -9.5), east, lawn);
  hidden(3, end, n(-1.4, 32.5), n(-1, 40.7), n(14.6, 40.7), s(-8, 20.4), back, s(57, 21), lawn);
  hidden(3, back, front, s(61.25, 40));
  hidden(3, front, s(39, 36), yard, s(38.8, 109), s(38.8, 116), RING_ROAD);
}

/** Low concrete planters on the plaza, corners in S. The last one is the sloping brick bed. */
const BEDS: readonly (readonly P[])[] = [
  [[43, -12], [40, -8], [44, -6], [58, -7], [56, -11]],
  [[60, -20], [62, -14], [75, -16], [72, -22]],
  [[34, -30], [36, -22], [53, -27], [50, -33]],
  [[58, -34], [60, -28], [78, -30], [74, -37]],
];
const BAYS: readonly (readonly [number, number])[] = [[-20.4, -15.4], [-9.2, -4.2]]; // the two rows west of 北棟, u from / to
const [BAY0, BAY1, BAY_W] = [2, 29.5, 2.5];
const RAMP: Wing = [32.4, 40, 36.6, 62, 1];
/** The doors between the two buildings stand at this u, facing east (使用者 2026-12-27：照街景往前挪，門口緊接 Dream Hub 字牆). */
const DOOR_U = 14;
/** 「Dream Hub」 screen: slantwise from 南棟's wall to the doors' left jamb. */
const HUB: readonly [P, P] = [[DOOR_U + 6.6, -0.5], [DOOR_U + 0.8, -6.8]];
/** Leaf sculpture on the plaza: middle of its base, and the way its long tail points (local +x, yaw in S). */
const LEAF = { u: 55.8, v: -25, turn: Math.atan2(0.923, -0.384) };
const LOT: Wing = [44, 111, 74, 124, 0]; // car park south of 應用科技大樓: cars along its north side

/** Routes go round these. */
export const researchBlockers = (): Ring[] => [
  ...BEDS.map((b) => ringOf(S, b)), wingRing(S, RAMP), wingRing(S, [DOOR_U, -14, DOOR_U + 1.5, 0, 0]), ringOf(S, [[DOOR_U, 0], [DOOR_U + 0.5, -6.8], [20.4, -11.9], [26.2, -5.6], [26.2, 0]]),
  ...BAYS.map(([a, b]) => wingRing(N, [a, BAY0, b, BAY1, 0])), wingRing(N, [0, -3.2, 50, 0, 0]), wingRing(S, [48, 111.4, 74, 116.6, 0]), wingRing(S, [LEAF.u - 2.1, LEAF.v - 2.7, LEAF.u + 2.1, LEAF.v + 2.7, 0]),
];
/** No scattered trees or props: planted by hand below. */
export const researchClearings = (): Ring[] => [
  wingRing(N, [-22, -9, 62, 43, 0]), wingRing(N, [60, -9, 121, 40, 0]), wingRing(S, [30, -10, 86, 128, 0]), wingRing(S, [-10, 17, 40, 21.5, 0]),
];

export function createResearchQuarter(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker,
  mats: { trunk: Material; canopy: MeshStandardMaterial }, tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): { dispose(): void } {
  const kit = createStoneKit(scene, physics, tracker);
  const { site, M, std, canvas, T } = kit;
  const { over, speckled, words, pane, lattice, shrubs, white, concrete } = quarterParts(kit);
  type Site = ReturnType<StoneKit['site']>;
  type Mat = MeshStandardMaterial;
  type V3 = readonly [number, number, number];

  // ---------------------------------------------------------------- Materials
  /** Running-bond brick, `tones` mixed; 2.4 m per image. */
  const brick = (joint: string, tones: readonly string[]): Mat => std(0xffffff, { roughness: 0.85, map: canvas(512, 512, (g) => {
    g.fillStyle = joint; g.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 32; y++) for (let x = -1; x < 10; x++) { g.fillStyle = tones[Math.floor(rnd(((x + 10) % 10) * 31 + y * 17) * tones.length)]!; g.fillRect((x + (y % 2) * 0.5) * 51.2 + 1, y * 16 + 1, 49, 14); }
  }, [1 / 2.4, 1 / 2.4]) });
  const taupe = brick('#8f8a82', ['#a39c92', '#978f85', '#aaa398', '#9d958a']), pale = brick('#b1a99d', ['#c3bbae', '#b7ada0', '#cbc4b8', '#a99f92']);
  const tan = brick('#b9ae9c', ['#cabfad', '#c3b7a4', '#d0c6b5']), base = brick('#55524f', ['#6a6662', '#5e5a57', '#74706b']);
  /** Board-marked concrete of 北棟. */
  const boards = std(0xffffff, { roughness: 0.9, map: canvas(256, 256, (g) => {
    for (let i = 0; i < 16; i++) { const k = rnd(i + 4) * 16; g.fillStyle = `rgb(${150 + k},${150 + k},${146 + k})`; g.fillRect(0, i * 16, 256, 15); g.fillStyle = 'rgba(60,60,58,0.35)'; g.fillRect(0, i * 16 + 15, 256, 1); }
    for (let i = 0; i < 1500; i++) { g.fillStyle = 'rgba(50,50,48,0.08)'; g.fillRect(rnd(i) * 256, rnd(i + 3000) * 256, 6, 1); }
  }, [1 / 2.4, 1 / 2.4]) });
  /** Large wall panels of 應用科技大樓; 3.6 m per image. */
  const panel = (c: string): Mat => std(0xffffff, { roughness: 0.75, map: canvas(256, 256, (g) => {
    g.fillStyle = c; g.fillRect(0, 0, 256, 256); g.fillStyle = 'rgba(70,68,62,0.3)';
    for (const y of [0, 64, 128, 192]) g.fillRect(0, y, 256, 1.5); for (const x of [0, 128]) g.fillRect(x, 0, 1.5, 256);
  }, [1 / 3.6, 1 / 3.6]) });
  const ash = panel('#b7b5ae'), cream = panel('#d9d0bd'), fair = std(0xb9b8b2, { roughness: 0.8 });
  /** Upright white bars (balcony rails), 1 m per image; star-and-hexagon screen by the entrance. */
  const cut = { transparent: false, alphaTest: 0.5, side: DoubleSide };
  const bars = std(0xffffff, { ...cut, map: canvas(128, 128, (g) => { g.clearRect(0, 0, 128, 128); g.fillStyle = '#e8e9e6'; for (let x = 0; x < 128; x += 16) g.fillRect(x, 0, 5, 128); g.fillRect(0, 0, 128, 9); g.fillRect(0, 117, 128, 8); }) });
  /** Dark grey horizontal louvre blades, 1 m per image. */
  const slats = std(0xffffff, { roughness: 0.6, side: DoubleSide, map: canvas(32, 128, (g) => { g.fillStyle = '#3b3e40'; g.fillRect(0, 0, 32, 128); for (let y = 0; y < 128; y += 16) { g.fillStyle = '#777b7c'; g.fillRect(0, y, 32, 8); g.fillStyle = '#93979a'; g.fillRect(0, y, 32, 2); } }) });
  const star = std(0xffffff, { ...cut, map: canvas(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256); g.strokeStyle = '#f0f0ec'; g.lineWidth = 9;
    for (let k = -4; k <= 8; k++) { g.beginPath(); g.moveTo(0, k * 64); g.lineTo(256, k * 64 + 128); g.moveTo(0, k * 64); g.lineTo(256, k * 64 - 128); g.stroke(); }
    g.fillStyle = '#f0f0ec'; for (let x = 0; x <= 256; x += 64) g.fillRect(x - 4, 0, 9, 256);
  }) });
  const paving = std(0xffffff, { ...over, map: canvas(512, 512, (g) => {
    g.fillStyle = '#7b7f6c'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 64; i++) { const k = rnd(i + 9) * 18, d = rnd(i * 3 + 1) > 0.84 ? -46 : 0; g.fillStyle = `rgb(${172 + k + d},${168 + k + d},${156 + k + d})`; g.fillRect((i % 8) * 64 + 2, (i >> 3) * 64 + 2, 60, 60); }
  }) });
  const blueGrey = std(0xffffff, { ...over, map: canvas(256, 256, (g) => {
    g.fillStyle = '#5c646b'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 32; i++) { const k = rnd(i + 3) * 18, y = i >> 2, x = (i % 4) * 64 + (y % 2) * 32; g.fillStyle = `rgb(${116 + k},${124 + k},${132 + k})`; g.fillRect(x + 1, y * 32 + 1, 62, 30); if (x === 224) g.fillRect(-31, y * 32 + 1, 62, 30); }
  }) });
  const slabs = speckled('#c9c1b1', 'rgba(80,70,56,0.16)'), gravel = speckled('#4a4b4c', 'rgba(20,20,20,0.35)');
  const zinc = std(0xbfc1c0, { roughness: 0.55, metalness: 0.25, side: DoubleSide }), lining = std(0xd6d5cf, { side: DoubleSide });
  const terracotta = std(0xa9644a, { roughness: 0.9 }), mint = std(0xa9c4ac, { roughness: 0.6 }), teal = std(0x1f8a8c, { roughness: 0.5 });
  const black = std(0x26282a, { roughness: 0.55 });

  // ---------------------------------------------------------------- Builders
  const a = site(S, '產學研大樓南棟外觀'), b = site(N, '產學研大樓北棟外觀'), c = site(S, '應用科技大樓外觀'), h = site(S, '產學研入口與廣場'), g = site(FLAT, '產學研大樓四周');
  type Sides = Partial<Record<'n' | 'e' | 's' | 'w', readonly [holes: readonly Opening[], mat: Mat, corner?: boolean]>>;
  /** Block with a different brick on each side; `foot`: starts at that height. */
  const block = (q: Site, [u0, v0, u1, v1, H]: Wing, sides: Sides, foot = 0, coping = true): void => {
    q.box(u0, v0, u1, v1, foot, coping ? H - 0.7 : H, M.roof, true);
    const edge = { w: [[u0, v1], [u0, v0]], n: [[u0, v0], [u1, v0]], e: [[u1, v0], [u1, v1]], s: [[u1, v1], [u0, v1]] } as const;
    for (const k of ['w', 'n', 'e', 's'] as const) { const e = sides[k]; if (e) q.skin(edge[k][0], edge[k][1], H, e[0], e[2] === false ? 0 : T, coping, T, { mat: e[1], cap: fair, base: foot }); }
  };
  const bar = (q: Site, p: V3, r: V3, t: number, mat: Mat): void => {
    const A = new Vector3(...p), D = new Vector3(...r).sub(A);
    q.add(new BoxGeometry(t, D.length(), t), mat, (p[0] + r[0]) / 2, (p[1] + r[1]) / 2, (p[2] + r[2]) / 2).quaternion.setFromUnitVectors(new Vector3(0, 1, 0), D.normalize());
  };
  /** Upright see-through sheet from (u0, v0) to (u1, v1); one image every `tile` metres. */
  const screen = (q: Site, u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, mat: Mat, tile = 1): void => {
    const L = Math.hypot(u1 - u0, v1 - v0), geo = new PlaneGeometry(L, y1 - y0), uv = geo.attributes.uv!;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * L) / tile, tile === 1 ? uv.getY(i) : (uv.getY(i) * (y1 - y0)) / tile);
    q.add(geo, mat, (u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2, -Math.atan2(v1 - v0, u1 - u0), false);
  };
  const sheet = (q: Site, rows: readonly (readonly V3[])[], mat: Mat): void => {
    const pos: number[] = [], uv: number[] = [];
    for (let i = 1; i < rows.length; i++) for (let k = 1; k < rows[i]!.length; k++) { // flat facets: no shared corners
      const [p, r, t, w] = [rows[i - 1]![k - 1]!, rows[i - 1]![k]!, rows[i]![k]!, rows[i]![k - 1]!];
      for (const x of [p, w, t, p, t, r]) { pos.push(...x); uv.push(x[0], x[2]); }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); geo.computeVertexNormals();
    q.add(geo, mat);
  };
  const area = (pts: readonly P[], mat: Mat, y: number, tile = 2.4): void => { g.add(poly(pts, y, tile), mat, 0, 0, 0, 0, false); };
  const floor = (at: (u: number, v: number) => P, [u0, v0, u1, v1]: readonly [number, number, number, number], mat: Mat, y: number, tile = 2.4): void => area([at(u0, v0), at(u0, v1), at(u1, v1), at(u1, v0)], mat, y, tile);
  const column = (q: Site, u: number, v: number, y0: number, y1: number, r: number, mat: Mat): void => { q.add(new CylinderGeometry(r, r, y1 - y0, 18), mat, u, (y0 + y1) / 2, v); q.solid(u, v, r * 1.8, y1 - y0, r * 1.8, y0); };

  // ---------------------------------------------------------------- 產學研大樓南棟
  {
    const G = 4, F = 3.65, fl = (k: number): number => G + F * (k - 2); // floor level of storey k
    const TOP = fl(9) + 0.7, V = 18;
    /** North front: a dark louvre panel beside a recessed balcony in every bay. */
    const bays = (from: number, to: number, storeys: readonly number[], flip = 0): Opening[] => storeys.flatMap((k) => span(from, to, 4, (x) => {
      const y = fl(k), d = (k + flip) % 2 ? 0.88 : -0.88;
      return [lattice(1.5, y + 0.35, y + 3.15, 'louvre')(x - d), { s: x + d, w: 1.8, y0: y + 0.12, y1: y + 3.15, fill: [[y + 0.12, y + 2.45, 'glass'], [y + 2.45, y + 3.15, 'louvre']] }];
    }));
    const rails = (holes: readonly Opening[], u0: number, v: number): Opening[] => { for (const o of holes) { if (o.w === 1.8) screen(a, u0 + o.s - 0.9, v - T - 0.03, u0 + o.s + 0.9, v - T - 0.03, o.y0, o.y0 + 1.15, bars); else a.box(u0 + o.s - 0.75, v - T + 0.12, u0 + o.s + 0.75, v - T + 0.2, o.y0, o.y1, slats); } return [...holes]; };
    const shop = (from: number, to: number): Opening[] => span(from, to, 4.4, pane(3.5, 0.35, 3.4, 1));
    const back = (from: number, to: number, storeys: readonly number[]): Opening[] => storeys.flatMap((k) => span(from, to, 3.4, (x) => [pane(1.25, fl(k) + 0.95, fl(k) + 2.5, 0)(x - 0.6), lattice(0.7, fl(k) + 0.95, fl(k) + 2.5, 'louvre')(x + 0.75)]));
    const slits = (storeys: readonly number[]): Opening[] => storeys.flatMap((k) => [pane(0.65, fl(k) + 0.5, fl(k) + 3, 1)(3.2), pane(0.8, fl(k) + 1.3, fl(k) + 2.1, 0)(8), pane(0.8, fl(k) + 1.3, fl(k) + 2.1, 0)(10)]);
    const all = [2, 3, 4, 5, 6, 7, 8];
    // Ground storey in dark brick under everything.
    block(a, [0, 0.35, 78, V - 0.2, G + 0.1], { n: [shop(1, 77), base], e: [[pane(5, 0.2, 3.4, 1)(4.4), lattice(1.4, 0, 2.5, 'louvre')(12)], base], s: [span(2, 76, 5.2, pane(2.2, 1.2, 3, 0)), base], w: [[], base] }, 0, false);
    // West block, eight storeys.
    block(a, [0, 0, 18, V, TOP], { n: [rails(bays(1, 17, all), 0, 0), taupe], w: [all.flatMap((k) => [pane(0.8, fl(k) + 1.2, fl(k) + 2.2, 0)(5), pane(0.8, fl(k) + 1.2, fl(k) + 2.2, 0)(12)]), pale], e: [[], pale], s: [back(1, 17, all), tan] }, G);
    // Middle: five storeys in front with terraces on top, seven behind.
    block(a, [18, 0.3, 50, 9, fl(6) + 0.9], { n: [rails(bays(1, 31, [2, 3, 4, 5], 1), 18, 0.3), taupe] }, G);
    block(a, [18, 9, 50, V - 0.3, fl(8) + 0.7], { n: [[...span(1, 31, 5, pane(3.6, fl(6) + 0.1, fl(6) + 2.8, 1)), ...span(1, 31, 5, pane(3.6, fl(7) + 0.6, fl(7) + 2.8, 1))], taupe], s: [back(1, 31, [2, 3, 4, 5, 6, 7]), tan] }, G);
    // East block; storeys 4 and 5 stay open at the north-east corner.
    block(a, [50, 0, 70, V, fl(6)], { n: [rails(bays(1, 19, [2, 3, 4, 5]), 50, 0), taupe], e: [[pane(5, fl(4) + 0.1, fl(4) + 3, 1)(4.6), pane(5, fl(5) + 0.3, fl(5) + 3, 1)(4.6)], pale], s: [back(1, 19, [2, 3, 4, 5]), tan, false] }, G, false);
    block(a, [70, 0, 78, V, fl(4)], { n: [rails(bays(0.4, 7.6, [2, 3]), 70, 0), taupe, false], e: [slits([2, 3]), pale], s: [[], tan] }, G, false);
    block(a, [70, 9, 78, V, fl(6)], { n: [[pane(5, fl(4) + 0.1, fl(4) + 3, 1)(4)], pale, false], e: [slits([4, 5]).filter((o) => o.s > 6).map((o) => ({ ...o, s: o.s - 5 })), pale], s: [[], tan] }, fl(4), false);
    block(a, [50, 0, 78, V, TOP], { n: [rails(bays(1, 27, [6, 7, 8]), 50, 0), taupe], w: [[], pale], e: [slits([6, 7, 8]), pale], s: [back(5, 27, [6, 7, 8]), tan] }, fl(6));
    a.box(77, -T, 78 + T, 1, fl(4), fl(6), taupe); // corner post of the void
    screen(a, 70.2, -T + 0.1, 77, -T + 0.1, fl(4), fl(4) + 1.2, bars); screen(a, 78 + T - 0.1, 1, 78 + T - 0.1, 9, fl(4), fl(4) + 1.2, bars);
    // Pale green louvres in front of the stair at the south-east corner; the round school badge.
    for (let y = G + 0.4; y < TOP - 1; y += 0.5) a.box(78 + T, 13.6, 78 + T + 0.35, 17.6, y, y + 0.14, mint);
    for (const v of [13.6, 17.5]) a.box(78 + T, v, 78 + T + 0.3, v + 0.1, G, TOP - 0.8, mint);
    a.add(new CylinderGeometry(1.15, 1.15, 0.12, 32).rotateZ(Math.PI / 2), teal, 78 + T + 0.06, fl(8) + 1.9, 5.7); a.add(new CylinderGeometry(0.95, 0.95, 0.14, 32).rotateZ(Math.PI / 2), white, 78 + T + 0.07, fl(8) + 1.9, 5.7);
    a.add(new PlaneGeometry(1.6, 0.7), words(1.6, 0.7, [['雲科', 0.8, 0.52]], '#1f8a8c'), 78 + T + 0.16, fl(8) + 1.9, 5.7, Math.PI / 2, false);
    // Slanted white beam over the south side.
    bar(a, [55, fl(6), V + 0.9], [71, TOP + 1.2, V + 0.9], 0.8, white); a.box(70.4, V, 71.6, V + 1.3, TOP - 0.6, TOP + 0.4, white);
    // Terraces: concrete portals, pergola, planters, the outside stair.
    const D = fl(6) + 0.2;
    for (const u of [19.4, 27, 34.6]) { for (const q of [u, u + 6]) a.box(q, 0.6, q + 0.5, 1.1, D, D + 6.9, fair); a.box(u, 0.6, u + 6.5, 1.1, D + 6.4, D + 6.9, fair); a.box(u, 0.6, u + 0.5, 9, D + 6.4, D + 6.9, fair); a.box(u + 6, 0.6, u + 6.5, 9, D + 6.4, D + 6.9, fair); }
    for (let u = 20; u < 32.6; u += 0.7) a.box(u, 1.1, u + 0.12, 8.6, D + 6.55, D + 6.75, M.steel);
    for (let i = 0; i < 18; i++) a.box(42 + i * 0.4, 5.6, 42.44 + i * 0.4, 8.4, D + i * 0.203, D + 0.2 + i * 0.203, fair);
    for (const v of [5.6, 8.4]) bar(a, [42, D + 1, v], [49.2, D + 4.7, v], 0.07, M.steel);
    for (const u of [21, 30, 38]) { a.box(u, 1.8, u + 4.4, 2.9, D, D + 0.6, fair); shrubs(a, u + 0.2, 2, u + 4.2, 2.7, 9, D + 0.8, 0.45); }
    // Roof: raised solar arrays, the plant box at the east end, cooling units.
    const roof = fl(9);
    for (const [u0, u1, v0, v1] of [[1.5, 16.5, 1, 16], [52, 68, 1, 16]] as const) { a.solar(u0, u1, v0, v1, roof + 1.7); for (const u of [u0 + 0.8, (u0 + u1) / 2, u1 - 0.8]) for (const v of [v0 + 0.6, v1 - 1.4]) a.box(u - 0.08, v - 0.08, u + 0.08, v + 0.08, roof, roof + 2.4, M.steel); }
    a.solar(20, 48, 10, 17, fl(8)); a.box(70.4, 6, 77, 15, roof, roof + 3.2, pale); a.box(70.2, 5.8, 77.2, 15.2, roof + 3.2, roof + 3.35, fair); a.units(70.6, 3, 3, roof);
    // Low grey-roofed part toward 北棟.
    block(a, [-9.5, 2, 0, V - 0.2, 4.6], { n: [span(1, 8.5, 3.6, pane(2.6, 0.4, 3.2, 1)), base], w: [span(1, 14.5, 4.4, lattice(2, 0.5, 3, 'louvre')), base], s: [[], base] });
    a.units(-8, 13, 4, 3.9);
  }

  // ---------------------------------------------------------------- 產學研大樓北棟
  {
    const TOP = 12, L2 = 3.9, L3 = 7.6;
    /** Long open corridors on the two upper floors; bay `louvred` is closed with louvres. */
    const wide = (from: number, to: number, louvred: number): Opening[] => {
      const count = Math.round((to - from) / 6), d = (to - from) / count;
      return [L2, L3].flatMap((y) => Array.from({ length: count }, (_, i): Opening => {
        const x = from + (i + 0.5) * d;
        if (i === louvred) return lattice(d - 0.5, y + 0.35, y + 3.2, 'louvre')(x);
        return { s: x, w: d - 0.4, y0: y + 0.35, y1: y + 3.2, rails: 0, fill: [[y + 0.35, y + 3.2, 'glass']] };
      }));
    };
    const pairs = (from: number, to: number): Opening[] => span(from, to, 5, (x) => [pane(1.7, 1.1, 3.1, 1)(x - 1), pane(1.7, 1.1, 3.1, 1)(x + 1)]);
    /** White slanted struts and rails in front of the corridors of a wall: `at` maps metres along it to (u, v). */
    const dress = (holes: readonly Opening[], at: (x: number) => P): Opening[] => {
      for (const o of holes) if (o.y0 > 3 && o.fill[0]![2] === 'glass') {
        const [p, q] = [at(o.s - o.w / 2), at(o.s + o.w / 2)];
        screen(b, p[0], p[1], q[0], q[1], o.y0, o.y0 + 1.1, bars);
        const m = 4; for (let i = 0; i < m; i++) { const [x0, x1] = [o.s - o.w / 2 + (o.w * i) / m, o.s - o.w / 2 + (o.w * (i + 1)) / m], [e, f] = [at(x0), at(x1)], up = i % 2 === 0; bar(b, [e[0], up ? o.y0 : o.y1, e[1]], [f[0], up ? o.y1 : o.y0, f[1]], 0.09, white); }
      }
      for (const o of holes) if (o.y0 > 3 && o.fill[0]![2] === 'louvre') { const [p, q] = [at(o.s - o.w / 2), at(o.s + o.w / 2)]; screen(b, p[0], p[1], q[0], q[1], o.y0, o.y1, slats, 1.001); }
      return [...holes];
    };
    const D = T + 0.04;
    block(b, [0, 0, 50, 11.3, TOP], {
      n: [dress([...wide(0.6, 49.4, 5), ...pairs(1, 49)], (x) => [x, -D]), boards], w: [[pane(0.9, 1.2, 3, 0)(5.6), pane(1.6, L2 + 0.8, L2 + 2.8, 1)(5.6), pane(1.6, L3 + 0.8, L3 + 2.8, 1)(5.6)], boards],
      s: [dress([...wide(0.6, 35, 3), ...pairs(1, 35)], (x) => [50 - x, 11.3 + D]), boards], e: [[], boards],
    });
    block(b, [1.5, 11.3, 14.2, 38.4, TOP], {
      w: [dress([...wide(0.6, 26.4, 2), ...pairs(1, 26)], (x) => [1.5 - D, 38.4 - x]), boards], e: [dress([...wide(1, 26.6, 1), ...pairs(1, 26)], (x) => [14.2 + D, 11.3 + x]), boards],
      s: [[...[L2, L3].map((y) => pane(3, y + 0.8, y + 2.8, 1)(6.3)), lattice(2.4, 0, 2.7, 'louvre')(6.3)], boards],
    });
    // The east end hangs over an open ground floor.
    const grey = brick('#807f7b', ['#94938e', '#8a8984', '#9c9b96']);
    block(b, [50 + T, 0.2, 61, 11.1, TOP], { n: [[], grey], e: [[], grey], s: [[], grey] }, L2);
    for (const u of [54.4, 60]) for (const v of [1.2, 10]) column(b, u, v, 0, L2, 0.32, fair);
    for (const [v0, v1] of [[-1.5, 1.4], [9.8, 12.6]] as const) for (const y of [L2, L3]) { // small stacked balconies at the corners
      b.box(58.4, v0, 62.6, v1, y, y + 0.18, fair, true); for (const v of [v0, v1]) screen(b, 58.4, v, 62.6, v, y + 0.18, y + 1.3, bars); screen(b, 62.6, v0, 62.6, v1, y + 0.18, y + 1.3, bars);
    }
    for (const [i, m] of [M.orange, white].entries()) { b.box(50.55 + T, 7.2 - i * 1.3, 51.4 + T, 8.3 - i * 1.3, 0.05, 1.95, m, true); b.box(51.4 + T, 7.3 - i * 1.3, 51.43 + T, 8.2 - i * 1.3, 0.8, 1.8, M.glass); } // vending machines
    b.solar(2, 48, 2, 9.6, TOP - 0.7); for (const v of [14, 18, 22, 26, 30, 34]) b.units(3, v, 6, TOP - 0.7);
    // Raised planted base along the drive.
    b.box(0, -3.2, 50, -T, 0, 0.75, concrete, true); b.box(0.2, -3, 49.8, -T - 0.2, 0.75, 0.78, M.shutter); shrubs(b, 0.6, -2.7, 49.4, -0.9, 90, 1.05, 0.55);
  }

  // ---------------------------------------------------------------- Between the two: folded canopy, entrance, air bridges
  {
    // Creased metal canopy from 南棟's fourth storey down to 北棟's roof.
    const folds = (lift: number): V3[][] => Array.from({ length: 9 }, (_, i) => { const u = -6 + i * 3.4, k = i % 2 ? 0.85 : -0.35; return [[u, 15 + lift, -T], [u, 14.6 + k + lift, -5], [u, 13.2 - k + lift, -10.4], [u, 12.7 + lift, -14.2 - (u + 6) * 0.09]] as V3[]; });
    sheet(h, folds(0), lining); sheet(h, folds(0.28), zinc);
    for (const i of [0, 8]) sheet(h, [folds(0)[i]!, folds(0.28)[i]!], zinc);
    for (const u of [0.8, 9.6]) { column(h, u, -4.6, 0, 14.4, 0.26, fair); column(h, u + 1, -11.6, 0, 13.1, 0.26, fair); }
    // Concrete portal with glazed doors, closed; star-pattern screens beside it.
    const U = DOOR_U;
    for (const [v0, v1] of [[-12.6, -11.9], [-7.5, -6.8]] as const) h.box(U, v0, U + 1.5, v1, 0, 4.6, fair, true);
    h.box(U, -12.6, U + 1.5, -6.8, 3.8, 4.6, fair); h.box(U + 0.6, -11.9, U + 0.66, -7.5, 0, 3.8, M.glass, true);
    for (let k = 0; k <= 4; k++) h.box(U + 0.6, -11.9 + k * 1.08, U + 0.74, -11.82 + k * 1.08, 0, 3.8, M.frame); for (const y of [0, 2.5, 3.7]) h.box(U + 0.6, -11.9, U + 0.74, -7.5, y, y + 0.09, M.frame);
    h.add(new PlaneGeometry(4.2, 0.5), words(4.2, 0.5, [['產學研大樓', 0.86, 0.54]], '#34373a'), U + 1.52, 4.2, -9.7, Math.PI / 2, false);
    { // right of the doors, up to 北棟's corner; left of them the slanting one behind the letters
      screen(h, U + 0.4, -15.2, U + 0.4, -12.6, 0, 3.6, star, 1.6); h.box(U + 0.34, -15.2, U + 0.46, -12.6, 3.55, 3.68, white); h.solid(U + 0.4, -13.9, 0.2, 3.6, 2.6);
      const [[ua, va], [ub, vb]] = HUB, L = Math.hypot(ub - ua, vb - va), along: P = [(ub - ua) / L, (vb - va) / L], out: P = [-along[1], along[0]], turn = -Math.atan2(along[1], along[0]);
      /** `x` metres from the middle of the screen toward the doors, `z` in front of it. */
      const at = (x: number, z: number): P => [(ua + ub) / 2 + along[0] * x + out[0] * z, (va + vb) / 2 + along[1] * x + out[1] * z];
      screen(h, ua, va, ub, vb, 0.1, 3.9, star, 1.6); h.solid(...at(0, 0), L, 3.9, 0.2, 0, turn);
      for (const y of [0.1, 3.85]) h.add(new BoxGeometry(L, 0.13, 0.12), white, at(0, 0)[0], y, at(0, 0)[1], turn);
      // Kerbed bed of dark gravel, the letters standing in it.
      const bed: P[] = [at(-L / 2, 0), at(L / 2, 0), at(L / 2 - 0.3, 1.5), at(-L / 2 + 0.2, 1.9)];
      const q = new Shape(); bed.forEach(([u, v], k) => (k ? q.lineTo(u, -v) : q.moveTo(u, -v))); q.closePath();
      h.add(new ExtrudeGeometry(q, { depth: 0.2, bevelEnabled: false }).rotateX(-Math.PI / 2), gravel); h.solid(...at(0, 0.85), L - 0.5, 0.2, 1.7, 0, turn);
      const W = 7, H = 2.3, face = words(W, H, [['Dream Hub', 0.98, 0.52]], '#f6f6f2'), side = words(W, H, [['Dream Hub', 0.98, 0.52]], '#5e6264'); face.side = side.side = DoubleSide;
      for (let i = 0; i < 8; i++) { const [u, v] = at(0, 0.75 + i * 0.045); h.add(new PlaneGeometry(W, H), i === 7 ? face : side, u, 1.5, v, turn, i === 7); }
      h.add(new BoxGeometry(L - 1, 0.62, 0.7), gravel, at(0, 0.9)[0], 0.51, at(0, 0.9)[1], turn); // low wall that carries them

      // Painted animals on the paving, as they stand in the street view: `x` along the screen, `z` in front; `look`: turned away from facing you.
      type Pose = 'stand' | 'sit' | 'lie';
      interface Paint { body: Mat; head?: Mat; limb?: Mat; wear?: Mat; ear?: Mat; ears?: 'flop' | 'round' | 'none'; belly?: Mat }
      const animal = (x: number, z: number, look: number, pose: Pose, { body, head = body, limb = body, wear, ear = limb, ears = 'flop', belly }: Paint, k = 1): void => {
        const [u, v] = at(x, z), yaw = turn + look;
        /** Ellipsoid at (sideways, up, forward) with half axes r. */
        const blob = (sx: number, y: number, f: number, r: V3, m: Mat, pitch = 0): void => {
          h.add(new SphereGeometry(1, 16, 12).scale(r[0] * k, r[1] * k, r[2] * k).rotateX(pitch), m, u + (sx * Math.cos(yaw) + f * Math.sin(yaw)) * k, y * k, v + (-sx * Math.sin(yaw) + f * Math.cos(yaw)) * k, yaw);
        };
        const face = (y: number, f: number): void => {
          blob(0, y, f, [0.29, 0.27, 0.28], head); blob(0, y - 0.07, f + 0.22, [0.15, 0.11, 0.13], belly ?? head); blob(0, y - 0.02, f + 0.35, [0.055, 0.04, 0.03], black);
          for (const e of [-1, 1]) {
            blob(e * 0.12, y + 0.07, f + 0.245, [0.032, 0.04, 0.025], black);
            if (ears === 'round') blob(e * 0.2, y + 0.24, f - 0.02, [0.1, 0.1, 0.06], ear); else if (ears === 'flop') blob(e * 0.29, y - 0.02, f + 0.02, [0.06, 0.2, 0.12], ear);
          }
        };
        if (pose === 'stand') {
          blob(0, 0.72, 0, [0.31, 0.3, 0.58], body); if (wear) blob(0, 0.74, 0.02, [0.335, 0.32, 0.36], wear);
          for (const e of [-1, 1]) for (const f of [-0.4, 0.38]) { blob(e * 0.18, 0.32, f, [0.105, 0.36, 0.115], limb); blob(e * 0.18, 0.07, f + 0.05, [0.12, 0.08, 0.16], limb); }
          blob(0, 0.86, -0.62, [0.05, 0.05, 0.2], body, 0.5); face(1.02, 0.6);
        } else if (pose === 'sit') {
          blob(0, 0.42, -0.12, [0.44, 0.44, 0.46], body); blob(0, 0.72, 0.02, [0.33, 0.44, 0.32], wear ?? body); if (belly) blob(0, 0.6, 0.14, [0.23, 0.36, 0.23], belly);
          for (const e of [-1, 1]) { blob(e * 0.17, 0.32, 0.32, [0.1, 0.34, 0.11], limb); blob(e * 0.17, 0.08, 0.42, [0.12, 0.08, 0.17], limb); blob(e * 0.36, 0.13, 0.2, [0.15, 0.13, 0.32], limb); }
          face(1.24, 0.08);
        } else {
          blob(0, 0.32, -0.12, [0.42, 0.33, 0.66], body); if (wear) blob(0, 0.35, -0.02, [0.435, 0.335, 0.4], wear);
          for (const e of [-1, 1]) { blob(e * 0.24, 0.1, 0.62, [0.11, 0.1, 0.28], limb); blob(e * 0.4, 0.14, -0.45, [0.16, 0.14, 0.26], limb); }
          face(0.42, 0.62);
        }
        h.solid(u, v, 0.85 * k, (pose === 'lie' ? 0.7 : 1.3) * k, 1.3 * k, 0, yaw);
      };
      const c1 = (hex: number): Mat => std(hex, { roughness: 0.45 });
      /** Spots, stripes or stars painted over a colour. */
      const print = (ground: string, paint: (g: CanvasRenderingContext2D) => void): Mat => std(0xffffff, { roughness: 0.5, map: canvas(256, 128, (g) => { g.fillStyle = ground; g.fillRect(0, 0, 256, 128); paint(g); }) });
      const chalk = c1(0xf1efe8), coal = c1(0x232226), fawn = c1(0xd9a867), sky = c1(0x5fb1de), rose = c1(0xe6c6d3), blue = c1(0x2c5fa8), red = c1(0xb03a37);
      const spots = print('#c08a45', (g) => { g.fillStyle = '#3a2718'; for (let i = 0; i < 90; i++) { g.beginPath(); g.ellipse(rnd(i) * 256, rnd(i + 99) * 128, 5, 4, 0, 0, 7); g.fill(); } });
      const wrap = print('#e4e2da', (g) => { g.strokeStyle = '#8f8c84'; g.lineWidth = 2; for (let y = -20; y < 150; y += 11) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y + (y % 3) * 6); g.stroke(); } });
      const stars = print('#24365f', (g) => { g.strokeStyle = '#cfd9ee'; g.lineWidth = 1.5; for (let i = 0; i < 12; i++) for (let a = 0; a < 8; a++) { const [x, y] = [rnd(i) * 256, rnd(i + 40) * 128]; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a * 0.785) * 11, y + Math.sin(a * 0.785) * 11); g.stroke(); } });
      const kimono = print('#b23a34', (g) => { g.fillStyle = '#f0e6da'; for (let x = 0; x < 256; x += 32) g.fillRect(x, 0, 13, 128); });
      const scarf = print('#2f7a45', (g) => { g.fillStyle = '#1b4d2b'; for (let i = 0; i < 40; i++) g.fillRect(rnd(i) * 256, rnd(i + 60) * 128, 9, 9); });
      animal(-4.0, 3.4, -0.9, 'stand', { body: chalk, wear: red });
      animal(-2.6, 3.3, 2.3, 'lie', { body: fawn, limb: chalk, belly: chalk });
      animal(-1.0, 3.3, 0.5, 'sit', { body: stars, ears: 'round' });
      animal(0.4, 3.2, 0, 'stand', { body: blue, head: coal, limb: blue, ears: 'none' }, 0.95);
      animal(2.0, 3.3, 0.1, 'sit', { body: spots, head: fawn, ear: spots, belly: chalk });
      animal(3.4, 3.5, -0.9, 'lie', { body: rose, head: chalk });
      animal(-4.9, 6.6, -0.5, 'stand', { body: chalk, wear: blue, ear: rose }, 1.1);
      animal(-3.1, 6.7, -0.35, 'sit', { body: coal, belly: coal, ears: 'round' }, 1.05);
      animal(-0.9, 6.7, 0, 'lie', { body: rose, head: sky, limb: sky, belly: chalk, ears: 'round' });
      animal(0.9, 6.6, 0.35, 'lie', { body: wrap, limb: wrap, ears: 'none' });
      animal(2.5, 6.8, 0.25, 'sit', { body: kimono, head: chalk, limb: coal, ears: 'round' });
      animal(4.0, 6.2, 0.05, 'sit', { body: fawn, head: chalk, wear: scarf, ear: fawn });
    }
    // Two enclosed air bridges to 北棟's west leg.
    for (const y of [4.7, 8.2]) { h.box(-14.6, 6, 0, 9, y, y + 0.3, fair); h.box(-14.6, 6.1, 0, 8.9, y + 0.3, y + 2.8, M.glass); h.box(-14.6, 5.9, 0, 9.1, y + 2.8, y + 3.1, fair); for (let u = -14; u < 0; u += 2) for (const v of [6, 8.94]) h.box(u, v, u + 0.1, v + 0.06, y + 0.3, y + 2.8, white); }
  }

  // ---------------------------------------------------------------- 應用科技大樓
  {
    const F = 3.6, TOP = 30, up = [1, 2, 3, 4, 5, 6, 7];
    const rows = (len: number, pitch: number, make: (y: number) => (x: number) => Opening | Opening[]): Opening[] => up.flatMap((k) => span(0.9, len - 0.9, pitch, (x) => make(k * F)(x)));
    const west = (len: number): Opening[] => [...rows(len, 3.1, (y) => pane(1.9, y + 0.95, y + 2.75, 0)), ...span(0.9, len - 0.9, 4.4, pane(2.6, 0.5, 3, 1))];
    /** East: ribbons above, a two-storey row of tall piers at the foot. */
    const east = (len: number): Opening[] => [...rows(len, 3.4, (y) => pane(2.7, y + 0.8, y + 2.8, 0)).filter((o) => o.y0 > 2 * F), ...span(0.7, len - 0.7, 4.6, (x) => ({ s: x, w: 3.5, y0: 0.35, y1: 6.7, rails: 3, fill: [[0.35, 6.7, 'glass']] }))];
    const south = (len: number): Opening[] => [...rows(len, 2.3, (y) => pane(1, y + 1, y + 2.4, 0)), ...span(0.9, len - 0.9, 4, pane(2.2, 0.8, 3, 1))];
    const well: Opening[] = up.flatMap((k) => [{ s: 3, w: 4.4, y0: k * F + 0.3, y1: k * F + 3, rails: 0, fill: [[k * F + 0.3, k * F + 1.2, 'tile'], [k * F + 1.2, k * F + 3, 'glass']] } as Opening]);
    const north: Opening[] = [...rows(25.5, 3.1, (y) => pane(2.2, y + 0.9, y + 2.8, 0)), { s: 12.75, w: 7, y0: 0, y1: 3.1, door: 2.4, fill: [] }, ...[3.6, 21.9].map(pane(4, 0.4, 3.1, 1))];
    c.wrap(APPLIED, TOP, { 0: east(13), 2: well, 4: east(20), 6: well, 8: east(18), 14: west(25), 15: rows(7, 3, (y) => pane(1.6, y + 0.95, y + 2.75, 0)), 16: west(19), 18: well, 20: west(13), 21: north }, { mat: ash, cap: fair });
    // Light tiles on the south side, a finger thicker than the panels under them.
    for (const [p, q] of [[[54, 106 + T], [41.5, 106 + T]], [[74, 106 + T], [60, 106 + T]]] as const) c.skin(p, q, TOP, south(p[0] - q[0]), 0, false, 0.12, { mat: cream });
    c.skin([60, 102.5 + T], [54, 102.5 + T], TOP, well, 0, false, 0.12, { mat: cream });
    // Continuous shading ledges along the east side, small white boxes beside the west windows.
    for (const [v0, v1] of [[43, 56], [62, 82], [88, 106]] as const) for (let k = 2; k <= 8; k++) c.box(74 + T, v0, 74 + T + 0.85, v1, k * F - 0.06, k * F + 0.1, fair);
    for (const [u, v0, len] of [[48.5, 43, 13], [48.5, 62, 19], [41.5, 81, 25]] as const) { const m = Math.round((len - 1.8) / 3.1), d = (len - 1.8) / m; for (const k of up) for (let i = 0; i < m; i++) { const v = v0 + len - 0.9 - (i + 0.5) * d; c.box(u - T - 0.5, v - 1.35, u - T, v - 0.95, k * F + 0.7, k * F + 2.9, white); } }
    // Entrance canopy on the forecourt and the name over it.
    c.box(56.2, 38.6, 66.3, 43 - T, 3.35, 4.35, fair); c.box(56.4, 38.8, 66.1, 43 - T, 3.28, 3.35, M.soffit); for (const u of [57, 65.5]) column(c, u, 39.4, 0, 3.3, 0.24, fair);
    c.add(new PlaneGeometry(7, 0.95), words(7, 0.95, [['應用科技大樓', 0.9, 0.54]], '#33373a'), 61.25, 3.86, 38.57, Math.PI, false);
    // Roof: the open concrete frame and stair block at the north-east, lift tower and cooling units on the south block.
    const R = 28.8;
    for (const v of [44, 57]) c.box(72.4, v, 73.9, v + 1.4, R, 36, ash); c.box(72.4, 44, 73.9, 58.4, 34.6, 36, ash); c.box(63, 45, 72.2, 53, R, 33, ash); c.box(62.8, 44.8, 72.4, 53.2, 33, 33.15, cream);
    c.box(50, 84, 58, 92, R, 33.6, cream); c.box(49.8, 83.8, 58.2, 92.2, 33.6, 33.75, white); for (const v of [94.6, 97.4, 100.2]) c.units(44, v, 5, R); c.solar(50.5, 60.5, 64, 80, R); c.units(62, 95, 5, R);
  }

  // ---------------------------------------------------------------- Ground
  // Plaza and court, running on under the buildings' feet.
  area([n(50, -9.4), n(50, 11), n(14, 11), n(14, 28), s(-9.5, 12), s(84.4, 12), n(120, -9.4)], paving, 0.066, 3.2);
  floor(s, [-10, 17.5, 84.4, 22], slabs, 0.067); floor(s, [36.6, 22, 84.4, 43.5], blueGrey, 0.067); floor(s, [41, 43.5, 49, 81.5], blueGrey, 0.067); floor(s, [37, 65, 41, 110], blueGrey, 0.067); floor(s, [36.6, 43.5, 41, 65], slabs, 0.067); floor(s, [74, 43.5, 78.4, 110], slabs, 0.067);
  area([n(-1.8, 11), n(-1.8, 42), n(16, 42), s(-10, 22), s(-10, 17.5), n(14, 28), n(14, 11)], slabs, 0.064);
  area([n(14, 20), n(14, 42), s(-9.2, 22), s(-9.2, 8)], slabs, 0.063);
  for (const w of [[48, 55.5, 52.4, 62.5], [70, 55.5, 74.4, 62.5], [70, 81.5, 74.4, 88.5], [53.5, 102, 60.5, 108], [41, 106, 74.4, 110.2]] as const) floor(s, w, slabs, 0.0665);
  // Entrance to the basement: a ramp going down between low walls, fading into the dark.
  {
    const [u0, v0, u1, v1] = RAMP, W = 0.3, fade = std(0xffffff, { ...over, map: canvas(16, 128, (q) => { const k = q.createLinearGradient(0, 0, 0, 128); k.addColorStop(0, '#0c0d0e'); k.addColorStop(0.55, '#26292b'); k.addColorStop(1, '#6d6f70'); q.fillStyle = k; q.fillRect(0, 0, 16, 128); }) });
    h.add(new PlaneGeometry(u1 - u0, v1 - v0).rotateX(-Math.PI / 2), fade, (u0 + u1) / 2, 0.075, (v0 + v1) / 2, 0, false);
    h.box(u0, v0, u0 + W, v1, 0, 1, fair, true); h.box(u1 - W, v0, u1, v1, 0, 1, fair, true); h.box(u0, v0, u1, v0 + 6, 2.5, 2.8, fair); h.box(u0, v0, u1, v0 + W, 0, 2.8, fair, true); for (const u of [u0, u1 - W]) h.box(u, v0, u + W, v0 + 6, 1, 2.5, fair, true);
    h.box(u0 + W, v0 + 5.8, u1 - W, v0 + 5.9, 0.05, 2.5, M.shutter); h.box(u0 + W, v1 - 0.4, u1 - W, v1 - 0.3, 0.75, 0.87, M.orange, true); h.solid((u0 + u1) / 2, v1 - 0.35, u1 - u0, 1, 0.15);
  }
  // Planters.
  BEDS.forEach((ring, i) => {
    const q = new Shape(); ring.forEach(([u, v], k) => (k ? q.lineTo(u, -v) : q.moveTo(u, -v))); q.closePath();
    h.add(new ExtrudeGeometry(q, { depth: i === 3 ? 0.3 : 0.5, bevelEnabled: false }).rotateX(-Math.PI / 2), i === 3 ? terracotta : fair);
    h.add(poly(ring.map(([u, v]): P => { const m = ring.reduce((t, p) => [t[0] + p[0] / ring.length, t[1] + p[1] / ring.length] as [number, number], [0, 0] as [number, number]); return [m[0] + (u - m[0]) * 0.92, m[1] + (v - m[1]) * 0.92]; }), i === 3 ? 0.31 : 0.51, 2.4), i === 3 ? terracotta : M.shutter, 0, 0, 0, 0, false);
    ring.forEach((p, k) => { const r = ring[(k + 1) % ring.length]!; h.solid((p[0] + r[0]) / 2, (p[1] + r[1]) / 2, Math.hypot(r[0] - p[0], r[1] - p[1]), 0.5, 0.2, 0, -Math.atan2(r[1] - p[1], r[0] - p[0])); });
    const us = ring.map((p) => p[0]), vs = ring.map((p) => p[1]), [a0, a1, b0, b1] = [Math.min(...us) + 2.4, Math.max(...us) - 3, Math.min(...vs) + 1.8, Math.max(...vs) - 1.8];
    if (i !== 3) {
      // Only where the whole bush fits in the slanting bed.
      const clear = (u: number, v: number): boolean => ring.every(([pu, pv], k) => { const [qu, qv] = ring[(k + 1) % ring.length]!; return Math.abs((qu - pu) * (v - pv) - (qv - pv) * (u - pu)) / Math.hypot(qu - pu, qv - pv) > 0.8; });
      for (let k = 0; k < 60; k++) { const u = a0 + rnd(k * 3 + b0) * (a1 - a0), v = b0 + rnd(k * 5 + a1) * (b1 - b0); if (pointInRing(u, v, ring.flat()) && clear(u, v)) h.add(new OctahedronGeometry(0.4 + rnd(k + a0) * 0.32, 1).scale(1, 0.9, 1), k % 4 ? M.hedge : M.frond, u, 0.7, v, k, false); }
    } else h.add(new BoxGeometry(11, 0.5, 4).rotateX(0.16), terracotta, 67.6, 0.5, -32.4, 0.1);
  });
  // Leaf sculpture (使用者 2026-12-27 街景照): a sprout of polished steel on a two-step granite oval, a green leaf over its broad blade.
  {
    const { u: U, v: V, turn } = LEAF;
    const chrome = std(0xdfe4e8, { metalness: 1, roughness: 0.13, envMapIntensity: 2.6 }), satin = std(0xc9cccc, { metalness: 0.55, roughness: 0.38, envMapIntensity: 1.6 });
    const enamel = std(0x1f9a3f, { metalness: 0.2, roughness: 0.22, envMapIntensity: 1.6, side: DoubleSide }), granite = speckled('#a3a4a3', 'rgba(50,50,52,0.3)'), lens = std(0x8b9196, { metalness: 0.5, roughness: 0.3 });
    /** Placed by (x: along the sculpture, z: across it). */
    const put = (geo: BufferGeometry, mat: Mat, x = 0, y = 0, z = 0): void => { h.add(geo, mat, U + x * Math.cos(turn) + z * Math.sin(turn), y, V - x * Math.sin(turn) + z * Math.cos(turn), turn); };
    const oval = (a0: number, b0: number, y0: number, y1: number, x: number, z: number): void => {
      put(new CylinderGeometry(1, 1, y1 - y0, 56).scale(a0, 1, b0), granite, x, (y0 + y1) / 2, z);
      h.solid(U + x * Math.cos(turn) + z * Math.sin(turn), V - x * Math.sin(turn) + z * Math.cos(turn), a0 * 1.75, y1 - y0, b0 * 1.6, y0, turn);
    };
    oval(2.6, 1.95, 0, 0.36, 0, 0); oval(1.8, 1.35, 0.36, 0.58, -0.45, -0.25);
    put(new SphereGeometry(1, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.45, 0.3, 1.05), satin, -0.45, 0.57, -0.25);
    put(new SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.46, 0.16, 0.3), satin, 1.75, 0.35, 0.45);
    for (const [x, z] of [[-1.95, 0.1], [-0.7, 0.88], [0.75, 0.55]] as const) put(new CylinderGeometry(0.1, 0.1, 0.03, 18), lens, x, 0.585, z);
    /** Smooth body along a spine: points [x, y, z, half width in the upright plane, half thickness across]. */
    const sweep = (spine: readonly (readonly [number, number, number, number, number])[], mat: Mat, steps = 44, around = 18): void => {
      const curve = new CatmullRomCurve3(spine.map(([x, y, z]) => new Vector3(x, y, z)), false, 'centripetal'), last = spine.length - 1;
      const pos: number[] = [], idx: number[] = [], P0 = new Vector3(), D = new Vector3(), up = new Vector3(), sideways = new Vector3(0, 0, 1);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, j = Math.min(last - 1, Math.floor(t * last)), f = t * last - j, e = f * f * (3 - 2 * f), p = spine[j]!, q = spine[j + 1]!;
        curve.getPoint(t, P0); curve.getTangent(t, D); up.crossVectors(sideways, D).normalize();
        const w = p[3] + (q[3] - p[3]) * e, d = p[4] + (q[4] - p[4]) * e;
        for (let k = 0; k <= around; k++) { const a0 = (k / around) * Math.PI * 2, c0 = Math.cos(a0) * w, s0 = Math.sin(a0) * d; pos.push(P0.x + up.x * c0, P0.y + up.y * c0, P0.z + up.z * c0 + s0); }
        if (i) for (let k = 0; k < around; k++) { const m = i * (around + 1) + k, o = m - around - 1; idx.push(o, o + 1, m, m, o + 1, m + 1); }
      }
      const geo = new BufferGeometry();
      geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); geo.setIndex(idx); geo.computeVertexNormals();
      put(geo, mat, -0.05, 0.12, -0.2);
    };
    // The blade: from its pointed tip high on one side, broad in the middle, down to the foot.
    sweep([[-2.75, 2.75, 0.1, 0.02, 0.02], [-2.1, 2.3, 0.08, 0.46, 0.1], [-1.35, 1.72, 0.04, 0.62, 0.15], [-0.6, 1.12, 0, 0.46, 0.17], [-0.05, 0.62, 0, 0.21, 0.17]], chrome);
    // The shoot: up from the foot, over in a loop, down into a drop, then out in a long flat point.
    sweep([[0.02, 0.6, 0, 0.2, 0.17], [-0.24, 1.15, 0.02, 0.15, 0.18], [-0.3, 1.68, 0.05, 0.12, 0.17], [0.02, 2.04, 0.08, 0.08, 0.16], [0.42, 1.98, 0.1, 0.09, 0.17], [0.72, 1.68, 0.1, 0.2, 0.23], [1.12, 1.6, 0.1, 0.3, 0.27], [1.5, 1.86, 0.1, 0.22, 0.2], [1.78, 2.16, 0.08, 0.1, 0.14], [2.4, 2.3, 0.05, 0.055, 0.12], [3.7, 2.42, 0, 0.012, 0.03]], chrome, 90);
    // The green leaf lying along the blade's upper edge.
    sweep([[-3.25, 3.62, 0.12, 0.01, 0.01], [-2.5, 3.24, 0.12, 0.13, 0.26], [-1.6, 2.8, 0.1, 0.17, 0.34], [-0.85, 2.28, 0.06, 0.09, 0.18], [-0.3, 1.76, 0.03, 0.012, 0.02]], enamel, 40);
    h.solid(U + 1.2 * Math.cos(turn + Math.PI), V + 1.2 * Math.sin(turn), 2, 2, 0.4, 0.6, turn);
    // Stone balls along the east side.
    for (let i = 0; i < 9; i++) { const [x, z] = [81.6, -31 + i * 3.4]; h.add(new SphereGeometry(0.32, 16, 12), fair, x, 0.32, z); h.solid(x, z, 0.5, 0.6, 0.5); }
  }
  // South side gate: white posts, raised barrier, speed sign.
  // (the north one stands west of the scooter park's drive, rinkQuarter.ts)
  for (const [u, v] of [[112, -13.2], [107.2, -21.8]] as const) { b.box(u, v - 0.45, u + 0.9, v + 0.45, 0, 2.9, white, true); b.box(u - 0.1, v - 0.55, u + 1, v + 0.55, 2.9, 3.05, fair); }
  b.add(new PlaneGeometry(0.62, 2.5), words(0.62, 2.5, [...'雲科大南側門'].map((q, i) => [q, 0.14, 0.09 + i * 0.165] as const), '#2c3033', '#f2f1ec'), 112.93, 1.45, -13.2, Math.PI / 2, false);
  b.box(109.6, -13.6, 110.1, -13.1, 0, 1.1, M.orange, true); bar(b, [109.85, 1, -13.5], [109.85, 5.2, -14.9], 0.1, white);
  b.box(107, -13.3, 107.08, -13.22, 0, 2.5, M.steel); b.add(new CylinderGeometry(0.36, 0.36, 0.03, 24).rotateZ(Math.PI / 2), M.red, 107.1, 2.4, -13.26); b.add(new CylinderGeometry(0.28, 0.28, 0.04, 24).rotateZ(Math.PI / 2), white, 107.1, 2.4, -13.26); b.add(new PlaneGeometry(0.4, 0.3), words(0.4, 0.3, [['30', 0.9, 0.54]], '#222222'), 107.13, 2.4, -13.26, Math.PI / 2, false);
  // Clipped hedges between the plaza and the drive.
  for (const u of [64, 74, 84, 94, 104]) if (u !== 84) b.hedge(u, -9.3, u + 8, -8.3, 0.8);

  // Car park west of 北棟: the lane, two rows of bays.
  floor(n, [LANE_U - 3, -5.4, LANE_U + 3, 33.4], M.tar, 0.062); for (const [u0, u1] of BAYS) floor(n, [u0, BAY0, u1, BAY1], M.tar, 0.064);
  const line = (q: Site, u0: number, v0: number, u1: number, v1: number): void => q.box(u0, v0, u1, v1, 0.02, 0.078, M.line);
  BAYS.forEach(([u0, u1], k) => {
    for (let v = BAY0, i = 0; v <= BAY1 + 0.01; v += BAY_W, i++) {
      line(b, u0, v - 0.05, u1, v + 0.05);
      if (v + 1 < BAY1 && rnd(i * 7 + k * 31 + 2) > 0.35) kit.car(b, (u0 + u1) / 2, v + BAY_W / 2, rnd(i + k) > 0.3 ? (k ? Math.PI : 0) : (k ? 0 : Math.PI), i + k * 5);
    }
    b.box(k ? u1 : u0 - 0.15, BAY0, k ? u1 + 0.15 : u0, BAY1, 0, 0.16, concrete);
  });
  // Car park and drive south of 應用科技大樓.
  {
    const [u0, v0, u1, v1] = LOT;
    floor(s, [u0, v0 - 1, u1, v1], M.tar, 0.064); area([s(36, 108), s(36, 124), [386, 391.6], [391.4, 390.8], s(44, 124), s(44, 108)], M.tar, 0.063);
    for (let u = 48.5, i = 0; u <= 74; u += 2.5, i++) { line(c, u - 0.05, 111.4, u + 0.05, 116.4); if (u + 2 < 74 && i % 3 !== 1) kit.car(c, u + 1.25, 113.9, i % 2 ? Math.PI / 2 : -Math.PI / 2, i + 3); }
    c.box(u0 + 1, v1, u1, v1 + 0.3, 0, 0.7, concrete, true); c.box(u1, v0 - 1, u1 + 0.3, v1 + 0.3, 0, 0.7, concrete, true);
  }

  // ---------------------------------------------------------------- Planting and lamps
  const tone = (hex: number): Material => { const m = tracker.material(mats.canopy.clone()); m.color.setHex(hex); return m; };
  const leaf = tone(0x4d7f38), light = tone(0x8aa84a);
  const plant = (m: Material, at: (u: number, v: number) => P, list: readonly (readonly [number, number, number])[], y = 0): void => {
    for (const [u, v, k] of list) { const [x, z] = at(u, v); for (const [geo, q] of [[tree.trunk, mats.trunk], [tree.canopy, m]] as const) g.add(geo.clone(), q, x, y, z, u * 2 + v).scale.setScalar(k); g.solid(x, z, 0.5 * k, 3, 0.5 * k); }
  };
  const row = (from: P, to: P, count: number, k: number): [number, number, number][] => Array.from({ length: count }, (_, i) => { const t = count > 1 ? i / (count - 1) : 0; return [from[0] + (to[0] - from[0]) * t + (rnd(i + from[1]) - 0.5) * 0.6, from[1] + (to[1] - from[1]) * t + (rnd(i * 3 + from[0]) - 0.5), k + rnd(i + to[1]) * 0.25]; });
  plant(leaf, s, [...row([83.6, 2], [82.4, 108], 14, 1.3), ...row([84, -28], [84, -8], 3, 1.25)]); // blackboard trees along 仁義路
  plant(light, s, [[48, -9, 0.75], [53, -9, 0.7], [67, -18, 0.8], [43, -27.4, 0.75], [47, -29.6, 0.7]]);
  plant(light, s, [...row([33, 68], [34, 104], 7, 0.7), ...row([31, 42], [30.6, 60], 3, 0.65)]);
  plant(leaf, n, [...row([3, -6.2], [47, -6.2], 7, 1.05), ...row([-2.4, 3], [-2.4, 28], 5, 0.85), ...row([-22, 3], [-22, 27], 5, 1.05)]);
  for (let i = 0; i < 40; i++) { const [x, z] = s(31 + rnd(i) * 4, 66 + rnd(i + 50) * 40); g.add(new OctahedronGeometry(0.4 + rnd(i + 9) * 0.3, 1), i % 3 ? M.hedge : M.frond, x, 0.3, z, i, false); }
  const post = ([x, z]: P): void => { g.add(new CylinderGeometry(0.06, 0.1, 4.6, 10), black, x, 2.3, z); g.add(new CylinderGeometry(0.34, 0.2, 0.3, 14), black, x, 4.75, z); g.add(new CylinderGeometry(0.18, 0.18, 0.12, 12), white, x, 4.56, z, 0, false); g.solid(x, z, 0.3, 4, 0.3); };
  for (const p of [s(33, -14), s(53, -17), s(76.4, -10), s(56, -37), s(30, -4), s(80, 30), s(46, 30), s(38, 88), n(-3.4, 34)]) post(p);

  return kit.finish();
}
