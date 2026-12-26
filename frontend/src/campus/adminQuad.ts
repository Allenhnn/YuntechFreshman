import {
  BoxGeometry, CylinderGeometry, ExtrudeGeometry, MeshStandardMaterial, OctahedronGeometry, PlaneGeometry, Shape, SphereGeometry,
  type BufferGeometry, type Material, type Scene,
} from 'three';
import type { ResourceTracker } from '../core/resources';
import { RAPIER } from '../physics/physics';
import type { LooseVehicle } from '../bikes/bikeSystem';
import type { CampusBuilding, CampusData, Ring } from './campusTypes';
import { QUAD_IDS } from './customFacades';
import { createStoneKit, ringOf, span, wingRing, world, type Frame, type Opening, type Wing } from './stoneKit';
import { poly, rnd, type P } from './groundMesh';

/**
 * 行政大樓、資訊中心、國際會議廳與中間的廣場（使用者 2026-12-26：照 Google 街景與俯視圖重做外觀和周圍）。
 *
 *  - 三棟都是灰色斬石子牆、直向分割縫；開窗深凹，上下窗之間貼灰紫色小口磚。
 *  - 俯視圖上每棟都是「三層主量體＋較矮的側棟」：主量體沿用校園擠出（室內、大門都在裡面），外框由 `reshapeAdminQuad` 縮成那一塊，
 *    矮的側棟、連廊、迴廊由這裡蓋（實心，不能進）。
 *  - 行政大樓與資訊中心隔著中軸左右對稱：轉角內凹的大門、出挑雨遮、旁邊開方格花磚的矮棟；兩棟南側一整排方柱迴廊，中間一座穿堂門。
 *  - 國際會議廳：二樓一排細長窗、一樓深凹大窗，南面大門接一條往圖書館的迴廊，步道從迴廊的門樓穿過。
 *  - 廣場：灰石磚鋪面、仙丹花圃、LED 看板、小葉欖仁；南側鋪面有紅磚分割帶、橘紅鐘塔（四根水泥柱、斜撐框、頂端掛鐘）和石砌矮牆。
 *  - 行政大樓東南側停車場；資訊中心／國際會議廳西側（坡道、花磚牆、鋪面中庭、弧形挑簷、蒲葵與旅人蕉）（使用者 2026-12-26 第二輪截圖）。
 *
 * Each building is laid out in its own frame: u along its front (roughly east), v toward the south, metres.
 */
const ADMIN: Frame = { o: [48.16, -270.2], c: 0.987, s: 0.161 };
/** 資訊中心 and 國際會議廳 share one grid. */
const INFO: Frame = { o: [-47.69, -275.52], c: 0.9848, s: 0.1737 };
/** The covered walk between the two buildings: u from 資訊中心's south-east corner to 行政大樓's south-west one. */
const LINK_A = world(INFO, 65.1, 43.05), LINK_B = world(ADMIN, 0, 20.4);
const LINK_L = Math.hypot(LINK_B[0] - LINK_A[0], LINK_B[1] - LINK_A[1]);
const LINK: Frame = { o: LINK_A, c: (LINK_B[0] - LINK_A[0]) / LINK_L, s: -(LINK_B[1] - LINK_A[1]) / LINK_L };

/** The three-storey part of each building (counter-clockwise in x/z). Doors: customFacades.ts `CUSTOM_ENTRANCES`. */
const MAIN = {
  admin: [[0, 16.2], [0, 0], [30, 0], [30, -10.56], [57.2, -10.56], [57.2, 35.66], [38.4, 35.66], [38.4, 16.2]],
  info: [[24, 39], [24, 13.65], [33, 13.65], [33, 22.05], [65.1, 22.05], [65.1, 39]],
  hall: [[-17.25, 72.33], [-17.25, 50.3], [1.14, 50.3], [1.14, 59.6], [39.7, 59.6], [39.7, 75.05], [1.14, 75.05], [1.14, 72.33]],
} satisfies Record<string, P[]>;
const LEVELS = 3, ROOF = LEVELS * 3.6;
const A_NORTH: Wing = [21.9, -23.4, 60.35, -10.56, 8.4];
const A_EAST: Wing = [57.2, -10.56, 76.2, 6.13, 4.9], A_ANNEX: Wing = [18.2, 16.2, 38.4, 26.56, 4.9];
const I_LATTICE: Wing = [0, 0, 39.12, 13.65, 7.6], I_WEST: Wing = [8.15, 13.65, 24, 43.05, 7.6], I_YARD: Wing = [-4.66, 30.5, 8.15, 43.05, 4.6];
const I_JOINT: Wing = [24, 39, 35.1, 43.05, 8.2], H_JOINT: Wing = [1.14, 43.05, 35.1, 59.6, 8.2], H_WEST: Wing = [-4.66, 43.05, 1.14, 50.3, 8.2];


/** Shrink the three OSM outlines to their tall part and add the lower wings as closed blocks (map, routing, tree scatter). */
export function reshapeAdminQuad(campus: CampusData): void {
  const set = (id: number, f: Frame, pts: readonly P[]): void => {
    const b = campus.buildings.find((q) => q.id === id);
    if (b) Object.assign(b, { outer: ringOf(f, pts), holes: [], levels: LEVELS, height: ROOF });
  };
  set(QUAD_IDS.admin, ADMIN, MAIN.admin);
  set(QUAD_IDS.info, INFO, MAIN.info);
  set(QUAD_IDS.hall, INFO, MAIN.hall);
  const wings: [Frame, Wing][] = [
    ...[A_NORTH, A_EAST, A_ANNEX].map((w): [Frame, Wing] => [ADMIN, w]),
    ...[I_LATTICE, I_WEST, I_YARD, I_JOINT, H_JOINT, H_WEST].map((w): [Frame, Wing] => [INFO, w]),
  ];
  campus.buildings.push(...wings.map(([f, w], i): CampusBuilding => ({
    id: -4301 - i, outer: wingRing(f, w), holes: [], height: w[4], levels: Math.max(1, Math.round(w[4] / 3.8)), inCampus: true, replacedBy: 'adminQuad', sealed: true, doorless: true,
  })));
  // The way through the middle, for the map and routing (the paving itself is laid below).
  const walk = (width: number, ...pts: P[]): void => { campus.roads.push({ kind: 'walkway', width, points: pts.flat(), hidden: true, noBollards: true }); };
  const gate = world(LINK, GATE_U, -2.1);
  walk(5, [42.72, -316.85], [41, -297], [35.2, -279], gate, [40.2, -239], [30.42, -236.4]); // both ends on existing footpath vertices, or routing would see an island
  walk(4, world(INFO, 38, 18), [16, -273.6], [35.2, -279], [52, -279.6], world(ADMIN, 25, -5));
}

/** No scattered trees or bike stands on the paving, in the arcades or along the hedges: planted by hand below. */
export function adminQuadClearings(): Ring[] {
  return [[20, -240, 64, -240, 64, -226, 44, -214, 24, -214], FRONT.flat(), NORTH_PLAZA.flat(), SOUTH_PLAZA.flat(), LAWN.flat(), wingRing(INFO, [22, 74, 31, 103, 0]), wingRing(INFO, [-25, -4, 10, 45, 0]), wingRing(ADMIN, [57.5, 6.5, 82, 34, 0]), wingRing(ADMIN, [78, 12.4, 91, 22, 0]), wingRing(INFO, [-21, 48, 42, 79, 0])];
}

/** Students' bikes in a loose row against 資訊中心's arcade, front wheels to the railing. */
export function adminQuadBikes(): LooseVehicle[] {
  const out: LooseVehicle[] = [];
  for (let u = 37.4, k = 0; u < 62; u += 1.1 + rnd(k) * 0.5, k++) {
    if (rnd(k + 40) < 0.3) continue;
    const turn = (rnd(k + 80) - 0.5) * 0.4, [x, z] = world(INFO, u, 44.9), [fx, fz] = world(INFO, u + Math.sin(turn), 44.9 - Math.cos(turn));
    out.push({ x, z, y: 0.075, yaw: Math.atan2(fx - x, fz - z), kind: 'bike' });
  }
  for (let u = -12.4; u < -5.4; u += 1.15) { // the stand by the west door
    const [x, z] = world(INFO, u, 2.4), [fx, fz] = world(INFO, u + 0.08, 1.4);
    if (rnd(u * 7) > 0.25) out.push({ x, z, y: 0.14, yaw: Math.atan2(fx - x, fz - z), kind: 'bike' });
  }
  return out;
}

/** The bell tower's own frame, square with the two buildings. */
export const TOWER: Frame = { o: [30.2, -230.2], c: INFO.c, s: INFO.s };

/** Opening through the covered walk, on the axis of the fountain. */
const GATE_U = 13.6, GATE_W = 7;
/** The colonnades either side of the two gateways: routes go through the gateway, not between the piers. */
export function adminQuadBlockers(): Ring[] {
  const w = GATE_W / 2 + 1.5;
  return [wingRing(LINK, [0, -4.1, GATE_U - w, 0, 0]), wingRing(LINK, [GATE_U + w, -4.1, LINK_L, 0, 0]), wingRing(INFO, [23.9, 88.2, 28.1, 111.4, 0])];
}
const NORTH_PLAZA: readonly P[] = [
  world(INFO, 40.6, 13.9), world(INFO, 40.6, 21.6), world(INFO, 47, 18.6), [15, -269.9], [27, -272.8], [30.6, -272.4], [33, -251.2], [41.8, -252.6], [40.2, -274.4],
  [48, -275.0], world(ADMIN, 20.4, -2.6), world(ADMIN, 29.6, -0.5), world(ADMIN, 29.6, -10.1), world(ADMIN, 20.4, -10.8), [52, -283.4], [38.6, -284], [38, -297.6], [33.4, -294], [28.4, -292.7], [30.6, -282.4], [14, -277.8], world(INFO, 46, 12.6),
];
const SOUTH_PLAZA: readonly P[] = [
  world(INFO, 64, 43.6), world(LINK, LINK_L, 0.1), world(ADMIN, 18.2, 21), world(ADMIN, 18.2, 31), world(ADMIN, 37.2, 31), world(ADMIN, 37.2, 37), world(ADMIN, 57.6, 37),
  world(ADMIN, 59.6, 44), [108, -229.6], [84, -230.4], [62, -239], [30, -235.6], [22.5, -234.6],
];
/** Lawn beds between the fountain and the two lattice wings (planted by hand). */
const FRONT: readonly P[] = [[-8, -276], [-8, -296], [16, -296], [18, -291], [40, -291], [42, -299], [68, -301], [66, -272], [40, -270], [14, -270]];
const LAWN: readonly P[] = [world(INFO, 36, 44), world(INFO, 63, 44), [21.5, -234.8], [24.6, -212], world(INFO, 41, 76), world(INFO, 41, 58), world(INFO, 36, 58)];

/** The offices' bay: two storeys of glass in one tall recess with mosaic tile between, small windows on the third floor. */
const officeBay = (s: number): Opening[] => [
  { s, w: 2.5, y0: 0.25, y1: 6.2, fill: [[0.25, 0.95, 'tile'], [0.95, 2.75, 'glass'], [2.75, 4.35, 'tile'], [4.35, 6.2, 'glass']] },
  ...topWindows(s, 1.9),
];
const topWindows = (s: number, pitch: number): Opening[] => [-0.5, 0.5].map((k) => ({ s: s + k * pitch, w: 1.35, y0: 8.3, y1: 9.8, fill: [[8.3, 9.8, 'glass']] }));
const strip = (s: number): Opening[] => [{ s, w: 2.6, y0: 5.6, y1: 6.5, fill: [[5.6, 6.5, 'glass']] }, ...topWindows(s, 1.9)];
const slit = (s: number): Opening => ({ s, w: 0.6, y0: 0.9, y1: 3.1, fill: [[0.9, 3.1, 'glass']] });
const casement = (s: number): Opening[] => [[1, 3], [4.8, 6.5]].map(([y0, y1]) => ({ s, w: 1.7, y0: y0!, y1: y1!, fill: [[y0!, y1!, 'glass']] }));
/** 國際會議廳: a tall slit over a deep square recess, tile above its glass. */
const hallBay = (s: number): Opening[] => [
  { s: s - 0.95, w: 0.5, y0: 5.4, y1: 8.7, fill: [[5.4, 8.7, 'glass']] }, { s: s + 0.95, w: 0.5, y0: 5.4, y1: 8.7, fill: [[5.4, 8.7, 'glass']] },
  { s, w: 2.6, y0: 0.95, y1: 3.7, fill: [[0.95, 2.4, 'glass'], [2.4, 3.7, 'tile']] },
];
/** Two storeys of narrow windows between deep full-height piers (the low north wings), `w` wide. */
const pierBay = (s: number, w = 1.55): Opening => ({ s, w, y0: 0.3, y1: 6.6, fill: [[0.3, 0.95, 'tile'], [0.95, 2.75, 'glass'], [2.75, 4.7, 'tile'], [4.7, 6.6, 'glass']] });
/** The dark full-height slot beside the pierced-block panels. */
const slot = (s: number, y1: number): Opening => ({ s, w: 2, y0: 0.25, y1, fill: [[0.25, y1, 'louvre']] });
/** 3 × 3 squares of pierced block. */
const lattice = (s: number): Opening[] => [-2, 0, 2].flatMap((d) => [0.9, 2.75, 4.6].map((y): Opening => ({ s: s + d, w: 1.55, y0: y, y1: y + 1.45, fill: [[y, y + 1.45, 'lattice']] })));
/** Glazed lobby front with the building's own sliding door in the middle. */
const lobby = (s: number, w: number): Opening => ({ s, w, y0: 0, y1: 3.1, door: 2.4, fill: [] });

export function createAdminQuad(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker,
  mats: { trunk: Material; canopy: MeshStandardMaterial }, tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): { dispose(): void } {
  const kit = createStoneKit(scene, physics, tracker);
  const { site, M, std, canvas, colliders, T } = kit;

  // ---------------------------------------------------------------- 行政大樓
  const TOP = 12.1; // parapet of the three-storey parts
  {
    const a = site(ADMIN, '行政大樓外觀');
    a.wrap(MAIN.admin, TOP, {
      1: span(2.2, 28.6, 3.75, officeBay), // north front, seen from the fountain
      2: [lobby(5, 7), ...[2.6, 5, 7.4].map((s): Opening => ({ s, w: 1.3, y0: 8.3, y1: 9.8, fill: [[8.3, 9.8, 'glass']] }))],
      4: [...span(1.6, 16, 3.75, (s) => topWindows(s, 1.9)), ...span(17.8, 45, 3.75, officeBay)],
      5: [{ s: 13.4, w: 3, y0: 0.6, y1: 6.2, fill: [[0.6, 1.1, 'tile'], [1.1, 2.9, 'glass'], [2.9, 4.4, 'tile'], [4.4, 6.2, 'glass']] }, ...[12.4, 14.4].map((s): Opening => ({ s, w: 1.4, y0: 8.3, y1: 9.7, fill: [[8.3, 9.7, 'louvre']] }))],
      6: [...span(1, 5.2, 3.75, officeBay), ...span(9.2, 18.6, 4.4, strip)],
      7: span(0.8, 37.8, 4.1, strip),
    });
    // Two-storey north wing: deep narrow bays, one wide bay at the corner, then the dark slot and the pierced blocks round it.
    a.wing(A_NORTH, { w: [...lattice(4.4), slot(10.4, 7.6)], n: [pierBay(2.7, 2.8), ...span(5.2, 37.9, 2.3, (s) => pierBay(s))], e: [], s: [] }, 0.55);
    a.units(33, -14, 6, 7.7);
    a.units(48, -17.5, 4, 7.7);
    a.wing(A_EAST, { n: span(4, 18, 2.2, slit), e: [{ s: 4.6, w: 3.2, y0: 0.9, y1: 3, fill: [[0.9, 3, 'glass']] }, { s: 11.4, w: 3.2, y0: 0.9, y1: 3, fill: [[0.9, 3, 'glass']] }], s: span(1, 18.2, 2.1, (s) => ({ s, w: 0.95, y0: 0.7, y1: 3.5, fill: [[0.7, 3.5, 'glass']] })) });
    a.units(60, 3.6, 7, 4.2);
    a.wing(A_ANNEX, { w: span(5, 10, 2.4, slit), s: span(0.8, 19.4, 1.55, slit) });
    // The recessed entrance: a deep flat canopy between the office wing and the lattice wing.
    a.box(21.6, -10.2, 30, 0, 3.55, 5.0, M.stone);
    a.box(21.7, -10.1, 30, -0.4, 3.45, 3.55, M.soffit);
    a.box(21.5, -10.2, 21.9, 0, 5.0, 5.12, M.coping);
    for (const v of [-8.6, -1.6]) a.box(22, v - 0.5, 23, v + 0.5, 0, 3.5, M.stone, true);
    a.railing([[21, -21.8], [21, -12], [23.4, -12]].map(([u, v]) => [u! - 1.4, v!] as P));
    a.railing([[18.2, -21.8], [18.2, -10.6]]);
    a.box(18.2, -21.8, 19.6, -12, 0.02, 0.12, M.plinth);
    // Stair and lift block with its slanted light on the roof, solar arrays, cooling units.
    a.box(31.5, -8.5, 45, 5, ROOF, 14.6, M.stone);
    a.box(31.3, -8.7, 45.2, 5.2, 14.6, 14.75, M.coping);
    a.solar(3, 25, 2, 14.5, ROOF);
    a.solar(42.5, 55.5, 9, 34, ROOF);
    for (const u of [33, 36, 39]) a.add(new CylinderGeometry(0.95, 1.05, 1.9, 14), M.white, u, ROOF + 0.95, 9.5);
    // South: the open arcade in front of the offices.
    a.arcade(0, 18.2, 16.2 + T, 20.4, { s: true });
    // South-east side door: steps, canopy, flower pots.
    a.box(35.6, 27.9, 38.4 - T, 32.7, 3.35, 4.1, M.stone);
    a.box(38.4 - T - 0.1, 28.6, 38.4 - T, 32, 0, 2.7, M.frame);
    a.box(38.4 - T - 0.16, 28.8, 38.4 - T - 0.1, 31.8, 0.5, 2.55, M.glass);
    for (let i = 0; i < 3; i++) a.box(35.2 + i * 0.4, 28.2, 38.4 - T, 32.4, i * 0.16, (i + 1) * 0.16, M.plinth, true);
    for (const v of [28, 32.7]) for (let i = 0; i < 3; i++) { a.add(new CylinderGeometry(0.2, 0.15, 0.3, 8), M.orange, 35 + i * 0.6, 0.15, v); a.add(new OctahedronGeometry(0.28, 1), M.hedge, 35 + i * 0.6, 0.5, v); }
    // Planting along the walls.
    a.hedge(0.4, -2.9, 19.6, -1.7);
    a.hedge(23, -25.4, 59.8, -24.3, 1);
    a.hedge(19.4, 27.4, 34, 28.4, 0.75);
    a.hedge(40, 36.8, 56.5, 37.8, 0.6);
    a.hedge(58.6, 8, 59.6, 34, 0.75);
  }

  // ---------------------------------------------------------------- 資訊中心、國際會議廳
  {
    const b = site(INFO, '資訊中心與國際會議廳外觀');
    b.wrap(MAIN.info, TOP, {
      0: [], 1: [],
      2: [lobby(4, 6), ...[2, 4, 6].map((s): Opening => ({ s, w: 1.2, y0: 8.3, y1: 9.8, fill: [[8.3, 9.8, 'glass']] }))],
      3: span(1.6, 30.6, 3.75, officeBay),
      4: [], // blank east end, joints only (the green banner hangs here)
      5: [...span(0.8, 29.4, 4.1, strip)],
    });
    b.box(65.1 + T, 34.6, 65.1 + T + 0.06, 36.2, 2.2, 10.4, std(0x3f8f45, { roughness: 0.8 }));
    b.wing(I_LATTICE, {
      e: [slot(2.4, 6.9), ...lattice(8.4)], s: span(1, 7.4, 3.2, casement),
      w: [{ s: 2.4, w: 1.7, y0: 0.3, y1: 2.7, fill: [[0.3, 2.7, 'glass']] }, ...lattice(8)],
      n: [...span(1.2, 33.9, 2.3, (s) => pierBay(s)), pierBay(36.4, 2.8)],
    }, 0.55);
    b.hedge(1.5, -2, 38, -0.9, 1);
    b.units(4, 9.6, 5, 6.9);
    b.units(18, 3.4, 6, 6.9);
    b.box(14, 7, 17.5, 11, 6.9, 9, M.plinth);
    for (const v of [5.2, 6.4]) b.box(3, v, 14, v + 0.5, 7.1, 7.6, M.steel); // ducts
    // West side: glazed doors on to the paved court, windows over them.
    b.wing(I_WEST, { w: [...span(1, 28.4, 3.4, (s): Opening => ({ s, w: 1.7, y0: 4.8, y1: 6.5, fill: [[4.8, 6.5, 'glass']] })), ...span(13.4, 28.4, 3.4, (s): Opening => ({ s, w: 2.1, y0: 0.12, y1: 2.6, fill: [[0.12, 2.6, 'glass']] }))] });
    const deepWindow = (s: number): Opening => ({ s, w: 2.3, y0: 0.9, y1: 3.4, fill: [[0.9, 2.5, 'glass'], [2.5, 3.4, 'tile']] });
    b.wing(I_YARD, { w: span(0.8, 11.8, 3.6, deepWindow), n: span(0.8, 12.2, 3.6, deepWindow) });
    b.box(1.5, 33, 7.6, 41.5, 3.9, 6, M.stone);
    b.box(1.4, 32.9, 7.6, 41.6, 6, 6.12, M.coping);
    b.units(-3.6, 34, 3, 3.9);
    b.wing(I_JOINT, {});
    // The two-storey joint to 國際會議廳: 2 × 4 dark casements on the lawn side.
    b.wing(H_JOINT, { e: span(4.6, 16, 2.9, casement), w: [], s: [] });
    b.wing(H_WEST, { w: span(0.6, 6.8, 3.2, casement) });
    // Entrance canopy, mirrored from 行政大樓's.
    b.box(33, 13.9, 41.4, 22.05 - T, 3.55, 5.0, M.stone);
    b.box(33, 14.2, 41.3, 21.5, 3.45, 3.55, M.soffit);
    for (const v of [15.2, 20.4]) b.box(39.8, v - 0.5, 40.8, v + 0.5, 0, 3.5, M.stone, true);
    b.railing([[41.6, 2.4], [41.6, 12.2]]);
    b.railing([[43.2, 2.4], [43.2, 12.2]]);
    b.box(41.6, 2.4, 43.2, 12.2, 0.02, 0.12, M.plinth);
    b.box(26, 15, 33 - T, 26, ROOF, 14.2, M.stone);
    b.box(25.8, 14.8, 33.2 - T, 26.2, 14.2, 14.35, M.coping);
    b.solar(39, 63, 28, 37.5, ROOF);
    b.arcade(35.1 + T, 65.1, 39 + T, 43.05, { s: true }, true);
    b.hedge(44.5, 18.9, 64.6, 20.2);

    // The court between the wings, open to the lawn (the screen and its trees are left out: 使用者 2026-12-26).
    b.box(-5, 30.2 - T - 0.6, 7.6, 30.2 - T, 0.02, 0.45, M.plinth);
    b.box(-4.9, 30.3 - T - 0.6, 7.5, 30.1 - T, 0.45, 0.8, M.hedge);
    for (let v = 15; v <= 29; v += 3.5) b.box(5.5, v, 5.6, v + 0.1, 0, 2.95, M.frame, true); // steel pergola over the doors
    for (const u of [5.5, 7.4]) b.box(u, 14.6, u + 0.1, 29.4, 2.95, 3.07, M.frame);
    for (let v = 14.6; v < 29.5; v += 0.62) b.box(5.2, v, 7.8, v + 0.06, 3.07, 3.15, M.frame);
    for (const [u, v] of [[1.6, 18], [1.6, 24.4]] as const) { b.box(u - 0.9, v - 0.25, u + 0.9, v + 0.25, 0.38, 0.46, M.husk, true); for (const k of [-0.7, 0.7]) b.box(u + k - 0.08, v - 0.2, u + k + 0.08, v + 0.2, 0, 0.38, M.plinth); }
    // West door of the north wing: landing and steps, the ramp beside it, a low-walled bicycle stand.
    b.box(-2.6, 9.8, -T, 12.8, 0, 0.3, M.plinth, true);
    b.box(-3, 9.8, -2.6, 12.8, 0, 0.15, M.plinth, true);
    b.box(-3, 9.6, -T, 13, 3.0, 3.25, M.stone);
    b.box(-2, 1.2, -T - 0.1, 9.8, 0.02, 0.14, M.plinth);
    b.railing([[-2.1, 1.2], [-2.1, 9.6]]);
    b.box(-13.2, 0.4, -4.6, 4.4, 0.02, 0.14, M.plinth);
    for (const [u0, v0, u1, v1] of [[-13.4, 0.1, -4.4, 0.4], [-13.4, 0.4, -13.1, 4.4]] as const) b.box(u0, v0, u1, v1, 0, 0.6, M.plinth, true);
    for (let u = -12.2; u < -5; u += 1.15) { b.box(u + 0.5, 0.9, u + 0.54, 1.9, 0.75, 0.79, M.steel); for (const v of [0.9, 1.86]) b.box(u + 0.5, v, u + 0.54, v + 0.04, 0.14, 0.75, M.steel); }

    // 國際會議廳
    b.wrap(MAIN.hall, TOP, {
      // West face: deep square windows (the northernmost is a blind mosaic panel), one tall slit beyond the overhang.
      0: [...[2.7, 7, 11.3, 15.5].map((s): Opening => ({ s, w: 3, y0: 0.95, y1: 3.7, fill: [[0.95, 2.45, 'glass'], [2.45, 3.7, 'tile']] })), { s: 19.6, w: 2.2, y0: 0.95, y1: 3.4, fill: [[0.95, 3.4, 'tile']] }, { s: 19.6, w: 0.6, y0: 5.2, y1: 9.4, fill: [[5.2, 7.3, 'glass'], [7.3, 9.4, 'glass']] }],
      // North face: tall slits over white louvred grilles.
      1: [2.4, 5.6, 8.8].flatMap((s): Opening[] => [{ s, w: 0.8, y0: 5, y1: 9.2, fill: [[5, 7.1, 'glass'], [7.1, 9.2, 'glass']] }, { s, w: 2.2, y0: 1, y1: 2.5, fill: [[1, 2.5, 'grille']] }]),
      3: [],
      4: [],
      5: [...span(1, 9.6, 3.8, hallBay), lobby(13.7, 5), { s: 21, w: 0.5, y0: 5.4, y1: 8.7, fill: [[5.4, 8.7, 'glass']] }, ...span(24, 38, 3.8, hallBay)],
      7: span(1, 17.6, 4.1, hallBay),
    });
    for (const [u0, v0, u1, v1] of [[-17.4 - T, 50, -17.25, 73], [-17.4 - T, 72.33 + T, 1.1, 72.8 + T / 2], [1.2, 75.05 + T, 23, 75.5 + T / 2], [29, 75.05 + T, 40.1, 75.5 + T / 2]] as const) b.box(u0, v0, u1, v1, 0, 0.9, M.plinth);
    // The upper wall swells out over the windows in a curve, deeper toward the south, on a pale soffit.
    {
      const depth = (v: number): number => 1.6 * (1 - (1 - (v - 54) / 18.33) ** 2), face = -17.25 - T;
      const s = new Shape(); // plan (u, −v)
      s.moveTo(face, -54);
      for (let i = 1; i <= 14; i++) { const v = 54 + 18.33 * i / 14; s.lineTo(face - depth(v), -v); }
      s.lineTo(face, -72.33); s.closePath();
      b.add(new ExtrudeGeometry(s, { depth: TOP - 4.25, bevelEnabled: false }).rotateX(-Math.PI / 2), M.stone, 0, 4.25, 0);
      b.add(new ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false }).rotateX(-Math.PI / 2), M.soffit, 0, 4.15, 0);
      b.add(new ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false }).rotateX(-Math.PI / 2), M.coping, 0, TOP, 0);
      for (const v of [58.4, 62.4, 66.4, 70.2]) for (const [y0, y1] of [[5.4, 7.3], [7.38, 9.3]] as const) b.box(face - depth(v) - 0.05, v - 0.28, face - depth(v) + 0.35, v + 0.28, y0, y1, M.glass);
    }
    b.solar(-15, -0.5, 52.5, 71, ROOF);
    b.solar(17, 37, 61.5, 73.5, ROOF);
    // Ridge skylight over the joint.
    {
      const s = new Shape();
      s.moveTo(-1.7, 0); s.lineTo(1.7, 0); s.lineTo(0, 1.3); s.closePath();
      b.add(new ExtrudeGeometry(s, { depth: 11.5, bevelEnabled: false }), M.glass, 21, 7.5, 47);
    }
    // The arcade from the entrance toward the library, with the footpath's gateway in it; it runs along v, so in a frame of its own.
    const [ox, oz] = world(INFO, 23.9, 75.05 + T + 0.2);
    const c = site({ o: [ox, oz], c: INFO.s, s: -INFO.c }, '國際會議廳迴廊'); // u → south, v → west (v = 0 at the west side, −4.2 at the east)
    // From this hall's doors straight to the library's (使用者 2026-12-27): mosaic piers, planter walls between them, a white slatted ceiling
    // under cross beams, a taller bay where the footpath goes through. The library's landing and porch take over at WALK_END.
    const mosaic = std(0xffffff, { map: canvas(256, 256, (q) => {
      q.fillStyle = '#8d877c'; q.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 256; i++) { const k = rnd(i + 11); q.fillStyle = `rgb(${168 + k * 44},${161 + k * 42},${148 + k * 40})`; q.fillRect((i % 16) * 16 + 1, (i >> 4) * 16 + 1, 14, 14); }
    }, [1.1, 1.1]) });
    const slats = std(0xffffff, { map: canvas(64, 64, (q) => { q.fillStyle = '#eceae4'; q.fillRect(0, 0, 64, 64); q.fillStyle = '#6f6d68'; q.fillRect(0, 0, 64, 9); }, [1, 6]) });
    const V0 = -4.7, V1 = 0.5, DEEP = 0.9, WIDE = 1.1, WALK_END = 32.4;
    const pier = (u: number, h: number): void => { for (const v of [V0, V1 - DEEP]) { c.box(u - WIDE / 2, v, u + WIDE / 2, v + DEEP, 0, h, mosaic, true); c.box(u - WIDE / 2 - 0.02, v - 0.02, u + WIDE / 2 + 0.02, v + DEEP + 0.02, 2.36, 2.4, M.plinth); } };
    /** Roof over u0 … u1 with its underside at y. */
    const cover = (u0: number, u1: number, y: number, top: number): void => {
      c.box(u0, V0 + DEEP, u1, V1 - DEEP, y + 0.35, y + 0.42, slats);
      c.box(u0, V0 + 0.05, u1, V1 - 0.05, top - 0.35, top - 0.2, M.roof);
      for (const v of [V0, V1 - DEEP]) { c.box(u0, v, u1, v + DEEP, y, top, mosaic); c.box(u0 - 0.04, v - 0.05, u1 + 0.04, v + DEEP + 0.05, top, top + 0.12, M.coping); }
    };
    const beam = (u: number, y: number): void => c.box(u - 0.3, V0 + DEEP, u + 0.3, V1 - DEEP, y - 0.05, y + 0.36, mosaic);
    const planter = (u0: number, u1: number): void => {
      for (const v of [V0, V1 - DEEP]) {
        c.box(u0, v, u1, v + DEEP, 0, 0.62, M.stone, true);
        for (let u = u0 + 0.3, k = 0; u < u1; u += 0.42, k++) c.add(new OctahedronGeometry(0.34 + rnd(k + u0) * 0.14, 1).scale(1, 0.85, 0.9), M.hedge, u, 0.84, v + 0.3 + rnd(k * 3 + v) * 0.35, k, false);
      }
    };
    cover(0, 2.9, 3.9, 5.3);
    pier(2.35, 3.9);
    cover(2.9, 12.3, 5.2, 6.7);
    for (const u of [3.45, 11.75]) { pier(u, 5.2); beam(u, 5.2); }
    for (const [v, out] of [[V0 - 0.02, -1], [V1 + 0.02, 1]] as const) { c.add(new BoxGeometry(1, 1, 0.1).rotateZ(Math.PI / 4), M.coping, 7.6, 5.95, v, 0, false); c.add(new BoxGeometry(0.6, 0.6, 0.1), M.glass, 7.6, 5.95, v + out * 0.04, 0, false); }
    cover(12.3, WALK_END, 3.9, 5.3);
    const N = 6, first = 12.85, pitch = (WALK_END - 0.55 - first) / N;
    for (let i = 0; i <= N; i++) {
      const u = first + i * pitch;
      pier(u, 3.9); beam(u, 3.9);
      if (i < N - 1) planter(u + WIDE / 2, u + pitch - WIDE / 2); // open beside the steps at the library's end
    }
    const label = std(0xffffff, { transparent: true, alphaTest: 0.35, map: canvas(1024, 200, (q) => {
      q.fillStyle = '#3a332b'; q.textAlign = 'center'; q.textBaseline = 'middle';
      q.font = "700 104px 'Noto Serif TC','PingFang TC','Noto Sans TC',serif"; q.fillText('國 際 會 議 廳', 512, 66, 980);
      q.font = "italic 600 52px Georgia,serif"; q.fillText('International Conference Hall', 512, 158, 980);
    }) });
    b.add(new PlaneGeometry(3.6, 0.7), label, 26, 3.5, 75.05 + T + 0.04, 0, false);
  }

  // ---------------------------------------------------------------- The walk between the two buildings
  {
    const l = site(LINK, '行政大樓與資訊中心連廊');
    const w = GATE_W / 2 + 1.5;
    l.arcade(0.4, GATE_U - w, -4.1, 0, { n: true, s: true });
    l.gateway(GATE_U, GATE_W, -4.1, 0);
    l.arcade(GATE_U + w, LINK_L - 0.4, -4.1, 0, { n: true, s: true });
    // LED sign on the plaza side.
    const text = canvas(1024, 256, (g) => {
      g.fillStyle = '#08090b'; g.fillRect(0, 0, 1024, 256);
      g.textAlign = 'center'; g.font = "bold 92px 'PingFang TC','Noto Sans TC',sans-serif";
      g.fillStyle = '#ff4a34'; g.fillText('國立雲林科技大學', 512, 108, 980);
      g.fillStyle = '#4b8dff'; g.fillText('歡迎蒞臨', 512, 222, 980);
    });
    const led = std(0xffffff, { map: text, emissive: 0xffffff, emissiveMap: text, emissiveIntensity: 0.7, roughness: 0.4 });
    const su = GATE_U - w - 2.6, sv = -8.4;
    l.box(su - 2.3, sv - 0.14, su + 2.3, sv + 0.14, 2.6, 3.9, M.dark);
    l.add(new PlaneGeometry(4.4, 1.1), led, su, 3.25, sv - 0.15, Math.PI, false);
    for (const k of [-1, 1]) { l.box(su + k * 1.9 - 0.07, sv - 0.07, su + k * 1.9 + 0.07, sv + 0.07, 0, 2.6, M.dark); l.solid(su + k * 1.9, sv, 0.2, 2.6, 0.2); }
  }

  // ---------------------------------------------------------------- Ground and planting (world axes)
  const g = site({ o: [0, 0], c: 1, s: 0 }, '行政大樓前廣場');
  const PAVE = 0.075;
  g.add(poly(NORTH_PLAZA, PAVE, 1.2), M.slab, 0, 0, 0, 0, false);
  g.add(poly(SOUTH_PLAZA, PAVE, 1.2), M.slab, 0, 0, 0, 0, false);
  const floor = (f: Frame, [u0, v0, u1, v1]: readonly [number, number, number, number]): void => {
    g.add(poly([world(f, u0, v0), world(f, u1, v0), world(f, u1, v1), world(f, u0, v1)], PAVE + 0.005, 1.2), M.slab, 0, 0, 0, 0, false);
  };
  floor(LINK, [0, -4.8, LINK_L, 0.8]);
  floor(ADMIN, [0, 16.4, 18.2, 21.2]);
  floor(INFO, [35.2, 39.2, 65.3, 46.2]);
  floor(INFO, [22.6, 75.2, 29.4, 113]);
  floor(ADMIN, [21.5, -10.4, 30, -0.2]);
  floor(INFO, [33.2, 13.8, 42, 21.8]);
  // West side: drive from the footpath to the north wing's door, and the court.
  floor(INFO, [-25.2, 6, -0.3, 13.2]);
  floor(INFO, [-5.2, 13.2, 8.1, 30]);
  // Round the bell tower.
  floor(TOWER, [-7.4, -8, 13, 0.4]);
  floor(TOWER, [-7.4, 0.4, 3.6, 10]);
  // Red brick lines through the south paving, every 7 m, and one across.
  const red = (a: P, b: P, w = 0.55): void => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l * w / 2, nz = (b[0] - a[0]) / l * w / 2;
    g.add(poly([[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]], PAVE + 0.01, 1.1), M.red, 0, 0, 0, 0, false);
  };
  for (const [u, v0, v1] of [[21, 31.4, 38], [28, 31.4, 40], [35, 31.4, 42.5], [42, 38.2, 45], [49, 38.2, 46], [56, 38.2, 46]] as const) red(world(ADMIN, u, v0), world(ADMIN, u, v1));
  red(world(TOWER, -7.4, -4), world(TOWER, 13, -4));
  red(world(TOWER, -4.6, -8), world(TOWER, -4.6, 10));
  red(world(ADMIN, 19, 34.6), world(ADMIN, 58, 37.6));

  const cylinder = (x: number, z: number, r: number, h: number): void => { colliders.push(physics.createCollider(RAPIER.ColliderDesc.cylinder(h / 2, r).setTranslation(x, h / 2, z))); };
  // Clipped oval beds: ixora in front of 行政大樓, plain hedge in front of 資訊中心.
  const oval = (x: number, z: number, rx: number, rz: number, flowers: boolean): void => {
    g.add(new CylinderGeometry(1, 1.04, 0.62, 28).scale(rx, 1, rz), M.hedge, x, 0.31, z);
    if (flowers) for (let i = 0; i < 170; i++) {
      const t = rnd(i) * Math.PI * 2, k = 0.62 + rnd(i + 300) * 0.4, y = k > 0.98 ? 0.3 + rnd(i + 600) * 0.3 : 0.64;
      g.add(new OctahedronGeometry(0.1 + rnd(i + 900) * 0.07), M.ixora, x + Math.cos(t) * rx * k, y, z + Math.sin(t) * rz * k, i, false);
    }
    cylinder(x, z, Math.min(rx, rz), 0.7);
  };
  oval(49, -289.5, 3.6, 2.4, true);
  oval(13, -284, 3.2, 2.1, false);
  // Bell tower: dark steps, four concrete columns, a cross-braced red frame between their heads, a slim mast with the bells.
  {
    const t = site(TOWER, '鐘塔');
    [2.35, 1.95, 1.55].forEach((h, i) => t.box(-h, -h, h, h, i * 0.17, (i + 1) * 0.17, M.plinth, true));
    /** Square bar between two points. */
    const bar = (a: readonly [number, number, number], b: readonly [number, number, number], w: number): void => {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], flat = Math.hypot(dx, dz), l = Math.hypot(flat, dy);
      t.add(new BoxGeometry(w, l, w).rotateX(Math.atan2(flat, dy)), M.orange, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.atan2(dx, dz));
    };
    const C = 1.02, B = 0.92, K = 0.55, Y = 0.51, HEAD = 5.4, LOW = 3.9, EAVE = 10, RIDGE = 10.55;
    for (const i of [-1, 1]) for (const k of [-1, 1]) {
      t.box(i * C - 0.19, k * C - 0.19, i * C + 0.19, k * C + 0.19, Y, HEAD + 0.1, M.coping, true);
      t.box(i * K - 0.07, k * K - 0.07, i * K + 0.07, k * K + 0.07, Y, EAVE, M.orange, true);
      for (const y of [LOW, HEAD - 0.1]) bar([i * K, y, k * K], [i * B, y, k * B], 0.1);
    }
    const ring = (h: number, y: number, w: number): void => { for (const k of [-1, 1]) { bar([-h, y, k * h], [h, y, k * h], w); bar([k * h, y, -h], [k * h, y, h], w); } };
    ring(B, LOW, 0.16); ring(B, HEAD - 0.1, 0.16); ring(K, EAVE, 0.12); ring(K, 7.7, 0.08); ring(K, 9.4, 0.08);
    for (const k of [-1, 1]) {
      bar([-B, LOW, k * B], [B, HEAD - 0.1, k * B], 0.11); bar([B, LOW, k * B], [-B, HEAD - 0.1, k * B], 0.11);
      bar([k * B, LOW, -B], [k * B, HEAD - 0.1, B], 0.11); bar([k * B, LOW, B], [k * B, HEAD - 0.1, -B], 0.11);
      for (const i of [-1, 1]) bar([i * K, EAVE, k * K], [0, RIDGE, k * K], 0.12);
    }
    bar([0, RIDGE, -K], [0, RIDGE, K], 0.12);
    [[0, 0, 9, 0.2], [-0.24, 0.16, 8.6, 0.22], [0.24, -0.14, 8.55, 0.22], [-0.16, -0.24, 8.05, 0.26], [0.2, 0.24, 8, 0.26]].forEach(([u, v, y, q]) => {
      t.add(new CylinderGeometry(q! * 0.5, q!, q! * 1.5, 12), M.bell, u, y, v);
      bar([u!, y! + q! * 0.7, v!], [u!, 9.4, v!], 0.03);
    });
    bar([-K, 9.4, 0], [K, 9.4, 0], 0.08);
    // Low stone walls round the corner of the big lawn, with a block at each end.
    for (const [u0, v0, u1, v1] of [[3.7, 0.4, 4.4, 9.4], [4.4, 0.4, 12.6, 1.1]] as const) { t.box(u0, v0, u1, v1, -0.9, 0.75, M.stone, true); // down to the sunken lawn (sunkenGrounds.ts)
      t.box(u0 - 0.05, v0 - 0.05, u1 + 0.05, v1 + 0.05, 0.75, 0.85, M.coping); }
    for (const [u, v] of [[4.05, 9.9], [13.1, 0.75]] as const) t.box(u - 0.65, v - 0.65, u + 0.65, v + 0.65, -0.9, 1, M.plinth, true);
  }
  // Car park in the corner of 行政大樓's south-east and east wings: three rows round a paved yard, grass with a tree by the way in.
  {
    const c = site(ADMIN, '行政大樓停車場');
    const [U0, V0, U1, V1] = [60.1, 7.5, 78.4, 31.4], BAY = 2.6, DEEP = 5.1;
    const paint = (u0: number, v0: number, u1: number, v1: number): void => { g.add(poly([world(ADMIN, u0, v0), world(ADMIN, u1, v0), world(ADMIN, u1, v1), world(ADMIN, u0, v1)], 0.09, 1), M.line, 0, 0, 0, 0, false); };
    for (const [u0, v0, u1, v1] of [[U0, V0, U1, 20.6], [U0, 20.6, 71.6, V1], [71.6, 26.3, U1, V1], [U1, 13.4, 90.4, 20.6]] as const) g.add(poly([world(ADMIN, u0, v0), world(ADMIN, u1, v0), world(ADMIN, u1, v1), world(ADMIN, u0, v1)], 0.07, 1.1), M.asphalt, 0, 0, 0, 0, false);
    const kerb = (u0: number, v0: number, u1: number, v1: number): void => c.box(Math.min(u0, u1) - 0.09, Math.min(v0, v1) - 0.09, Math.max(u0, u1) + 0.09, Math.max(v0, v1) + 0.09, 0, 0.16, M.white);
    kerb(U0, V0, U1, V0); kerb(U0, V0, U0, V1); kerb(U0, V1, U1, V1); kerb(U1, V0, U1, 13.4); kerb(U1, 26.3, U1, V1);
    kerb(U1, 13.4, 86, 13.4); kerb(U1, 20.6, 86, 20.6); kerb(71.6, 20.6, U1, 20.6); kerb(71.6, 20.6, 71.6, 26.3); kerb(71.6, 26.3, U1, 26.3);
    // Noses out along the east wing, toward the lawn on the south, toward the wall on the west.
    for (let i = 0; i <= 7; i++) paint(U0 + 0.05 + i * BAY - 0.05, V0 + 0.1, U0 + 0.05 + i * BAY + 0.05, V0 + DEEP);
    [0, 2, 3, 4, 5].forEach((b, i) => kit.car(c, U0 + (b + 0.5) * BAY, V0 + 2.65, -Math.PI / 2, i + 1));
    for (let i = 0; i <= 5; i++) paint(U0 + 0.1, 13.2 + i * BAY - 0.05, U0 + DEEP, 13.2 + i * BAY + 0.05);
    [0, 1, 3].forEach((b, i) => kit.car(c, U0 + 2.7, 13.2 + (b + 0.5) * BAY, Math.PI, i + 3));
    for (let i = 0; i <= 5; i++) paint(65.4 + i * BAY - 0.05, V1 - DEEP, 65.4 + i * BAY + 0.05, V1 - 0.1);
    [0, 1, 2, 4].forEach((b, i) => kit.car(c, 65.4 + (b + 0.5) * BAY, V1 - 2.65, -Math.PI / 2, i * 2 + 2));
    // Accessible bay sign by the wall.
    c.box(U0 + 1.5 * BAY - 0.03, 7.1, U0 + 1.5 * BAY + 0.03, 7.16, 0, 2, M.steel);
    c.box(U0 + 1.5 * BAY - 0.28, 7.16, U0 + 1.5 * BAY + 0.28, 7.2, 1.45, 2.2, M.blue);
    c.box(U0 + 1.5 * BAY - 0.05, 7.2, U0 + 1.5 * BAY + 0.05, 7.22, 1.6, 2.05, M.white);
  }
  // Raised hedge planter and rocks on the lawn between the two buildings.
  {
    const [x, z] = world(INFO, 47, 48.6), turn = Math.atan2(INFO.s, INFO.c);
    g.add(new BoxGeometry(18, 0.7, 2.4), M.plinth, x, 0.35, z, turn);
    g.add(new BoxGeometry(17.6, 0.55, 2), M.hedge, x, 0.95, z, turn);
    g.solid(x, z, 18, 1.2, 2.4, 0, turn);
    [[47, 55], [52, 57.5], [59, 52]].forEach(([u, v], i) => { const [rx, rz] = world(INFO, u!, v!); g.add(new OctahedronGeometry(0.75, 1).scale(1.3, 0.8, 1), M.coping, rx, 0.25, rz, i * 1.7); cylinder(rx, rz, 0.7, 0.8); });
  }
  // Path lights: dark bollards along the footpath south of 國際會議廳, globe lamps on the plaza.
  for (const [u, v] of [[36, 79], [42, 79.5], [8, 78.4], [16, 79]] as const) { const [x, z] = world(INFO, u, v); g.add(new CylinderGeometry(0.08, 0.08, 0.95, 10), M.dark, x, 0.475, z); g.add(new CylinderGeometry(0.085, 0.085, 0.14, 10), M.white, x, 0.86, z, 0, false); }
  for (const [x, z] of [[28.6, -276], [42, -271.6], [28.4, -262], [44, -259], [80, -238.4], [100, -236], ...([[80, 11.4], [79.6, 32.4], [66, 32.6], [59, 21]] as const).map(([u, v]) => world(ADMIN, u, v)), ...([[-8, 14.6], [-19, 14.6], [-19, 4.6]] as const).map(([u, v]) => world(INFO, u, v))] as const) {
    g.add(new CylinderGeometry(0.05, 0.07, 3.1, 10), M.dark, x, 1.55, z);
    g.add(new SphereGeometry(0.25, 12, 8), M.white, x, 3.3, z, 0, false);
    cylinder(x, z, 0.1, 3.2);
  }
  // Trees: tall, flat-tiered 小葉欖仁 round the plaza, ordinary shade trees on the lawns.
  const leaf = tracker.material(mats.canopy.clone()), pale = tracker.material(mats.canopy.clone());
  leaf.color.setHex(0x6f9a45);
  pale.color.setHex(0x8fae4e);
  const bark = mats.trunk;
  const almond = (x: number, z: number, s: number): void => {
    g.add(new CylinderGeometry(0.1, 0.2, 8.6 * s, 8), bark, x, 4.3 * s, z);
    for (const [y, r] of [[4.1, 2.5], [5.9, 2.1], [7.5, 1.5], [8.8, 0.85]] as const) {
      const c = g.add(tree.canopy.clone().translate(0, -3.9, 0), leaf, x, y * s, z, x + z + y);
      c.scale.set(r * 0.62 * s, 0.32 * s, r * 0.62 * s);
    }
    cylinder(x, z, 0.24, 3);
  };
  const shade = (x: number, z: number, s: number, mat: Material = leaf): void => {
    for (const [geo, m] of [[tree.trunk, bark], [tree.canopy, mat]] as const) g.add(geo.clone(), m, x, 0, z, x * 2 + z).scale.setScalar(s);
    cylinder(x, z, 0.28 * s, 3);
  };
  for (const [x, z, s] of [
    [27.2, -267.6, 1], [26.4, -260.6, 1.08], [45.2, -266.2, 1.05], [45, -260, 0.95], [46, -254.6, 1], [22.4, -257, 1], // both sides of the axis
    [42.6, -288.6, 1.05], [46, -295, 1], [54.6, -288.8, 1.1], [58, -294.6, 1], [62.4, -289.6, 0.95], // before 行政大樓's lattice wing
    [20.4, -283.6, 1], [8, -281.6, 1.05], [5.4, -287.6, 1], [12.4, -291.6, 0.95], [-2.4, -289.4, 1.05], // before 資訊中心's
  ] as const) almond(x, z, s);
  for (const [u, v, s] of [[44, 53.4, 1.3], [54, 54, 1.25], [56.4, 60.5, 1.35], [47, 63, 1.4], [55, 68, 1.3], [46, 72.5, 1.2]] as const) { const [x, z] = world(INFO, u, v); shade(x, z, s); }
  for (const [u, v, s] of [[35, 78.4, 1.25], [10, 78.6, 1.2], [-4, 77.6, 1.15], [-12, 79, 1.2]] as const) { const [x, z] = world(INFO, u, v); shade(x, z, s, pale); }
  for (const [u, v, s] of [[22.5, 29.4, 1.05], [28.5, 29.6, 1.15], [33.6, 30, 1.1], [44, 38.8, 1.05], [52.6, 38.8, 1.1], [75.2, 23.4, 1.3], [80.6, 9, 1.25], [81, 24.4, 1.25], [81, 30.6, 1.2], [70, 33, 1.1], [76.4, 33, 1.15]] as const) { const [x, z] = world(ADMIN, u, v); shade(x, z, s, v < 34 ? leaf : pale); }
  // West lawn: shade trees toward the road, fan palms by the low wing, traveller's palms in the corner of 國際會議廳.
  for (const [u, v, s] of [[-15, 35, 1.3], [-17, 42.5, 1.35], [-15.6, 49.5, 1.25], [-8, -5.6, 1.2], [-16, -4, 1.3]] as const) { const [x, z] = world(INFO, u, v); shade(x, z, s); }
  const fanPalm = (u: number, v: number, h: number): void => {
    const [x, z] = world(INFO, u, v);
    g.add(new CylinderGeometry(0.13, 0.2, h, 8), bark, x, h / 2, z);
    g.add(new CylinderGeometry(0.18, 0.62, 1.1, 9), M.husk, x, h - 0.45, z);
    for (let i = 0; i < 20; i++) {
      const tilt = [-0.75, -0.25, 0.3, 0.7][i % 4]!, l = 0.95 + rnd(i + u) * 0.2;
      g.add(new OctahedronGeometry(1).scale(0.42, 0.03, l).translate(0, 0, l * 0.95).rotateX(tilt).rotateY(i * 2.4), M.frond, x, h + 0.1, z);
    }
    cylinder(x, z, 0.24, 3);
  };
  for (const [u, v, h] of [[-8, 32.6, 4.6], [-7.6, 36.6, 5.1], [-8.4, 40.6, 4.4], [-7, 44.6, 4.9]] as const) fanPalm(u, v, h);
  for (const [u, v, h] of [[-7.4, 48.6, 1.5], [-10.4, 48.9, 1.8], [-13.6, 48.7, 1.4], [-19.6, 51.4, 1.2]] as const) {
    const [x, z] = world(INFO, u, v);
    g.add(new CylinderGeometry(0.12, 0.2, h, 7), M.husk, x, h / 2, z);
    for (let i = 0; i < 9; i++) {
      const l = 1 + rnd(i + v) * 0.35;
      g.add(new OctahedronGeometry(1).scale(0.34, l, 0.035).translate(0, l, 0).rotateZ((i - 4) * 0.27).rotateY((rnd(i + h) - 0.5) * 0.8), M.blade, x, h - 0.1, z);
    }
    cylinder(x, z, 0.25, 2);
  }
  // Golden-leaved trees in a row along the big lawn, and beside the way to the library.
  const gold = tracker.material(mats.canopy.clone());
  gold.color.setHex(0xc8a83e);
  for (const [u, v, s] of [[15.6, -1.9, 1], [20.4, -1.8, 1.05], [25.2, -1.9, 1], [30, -1.7, 1.05], [0.4, 14, 1.1], [0.2, 20, 1.05]] as const) { const [x, z] = world(TOWER, u, v); shade(x, z, s, gold); }

  return kit.finish();
}
