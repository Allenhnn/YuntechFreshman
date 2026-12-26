import {
  BoxGeometry, ConeGeometry, CylinderGeometry, OctahedronGeometry, PlaneGeometry, SphereGeometry,
  type BufferGeometry, type Material, type MeshStandardMaterial, type Scene,
} from 'three';
import type { ResourceTracker } from '../core/resources';
import type { LooseVehicle } from '../bikes/bikeSystem';
import type { RAPIER } from '../physics/physics';
import type { CampusData, Ring } from './campusTypes';
import { poly, rnd, type P } from './groundMesh';
import { createStoneKit, ringOf, span, wingRing, world, type Frame, type Opening, type StoneKit, type Wing } from './stoneKit';

/**
 * 技職大樓、人科一館、人科二館（使用者 2026-12-27：照 Google 街景與俯視圖重做外觀與四周）。三棟都不開放進入，整棟由這裡蓋（campus 擠出不畫）。
 *
 *  - 技職大樓：五層淺色花崗石方樓，深凹方窗；北側兩層裙樓、東側兩層門樓（深凹大門、玻璃磚窗），屋頂中央四角錐採光罩；南、西側植草磚停車場。
 *  - 人科一館：三層石牆圍著中庭，一二樓深窗夾藍灰小磁磚、三樓一排小窗；西面內凹的大門（六階、長坡道、花格磚矮棟），東面斜頂講堂一排細長窗。
 *  - 人科二館：北側長條、西南方樓、南側長條和東側講堂；西面內凹入口前有木構涼亭；講堂南邊腳踏車棚，南側植草磚車格。
 *
 * Each is laid out in its own frame: u along its front (roughly east), v toward the south, metres.
 */
const TECH: Frame = { o: [-100.4, -46.6], c: 0.9845, s: 0.1753 };
const ONE: Frame = { o: [-16.2, -62], c: 0.9845, s: 0.1753 };
const TWO: Frame = { o: [80, -88.7], c: 0.9863, s: 0.165 };

const RINGS: readonly { id: number; f: Frame; height: number; levels: number; pts: readonly P[] }[] = [
  { id: 234786928, f: TECH, height: 18.6, levels: 5, pts: [[0, 36.3], [0, 0], [2, 0], [2, -3], [36, -3], [36, 0], [38.8, 0], [38.8, 1], [42.6, 1], [42.6, 18.5], [38.8, 18.5], [38.8, 25], [40.2, 25], [40.2, 32.5], [38.8, 32.5], [38.8, 36.3]] },
  { id: 234786940, f: ONE, height: 12.8, levels: 3, pts: [[0.3, 11.4], [0, 8.6], [0, 0], [61, 0], [61, 1.8], [63.3, 1.8], [63.3, 13.5], [75.4, 13.5], [75.4, 28.5], [71.8, 30], [71.8, 41.1], [11.8, 41.1], [11.8, 33], [9.4, 33], [9.4, 25.6], [16, 25.6], [16, 11.9]] },
  { id: 234786941, f: TWO, height: 12.8, levels: 3, pts: [[0, 13.5], [0, 0], [49.7, 0], [50, 16.1], [65.7, 16.1], [65.7, 33.7], [50, 33.7], [50, 43.2], [83, 43.2], [83, 62], [36.6, 62], [36.6, 55.7], [18.2, 55.7], [18.2, 48.3], [-4.3, 48.3], [-4.3, 28.3], [6, 28.3], [6, 13.5]] },
];
export const HUMANITIES = 'humanitiesQuarter';

/** Outlines at the ground (map, routing); the chunks draw nothing of these three. */
export function reshapeHumanities(campus: CampusData): void {
  for (const { id, f, height, levels, pts } of RINGS) {
    const b = campus.buildings.find((q) => q.id === id);
    if (b) Object.assign(b, { outer: ringOf(f, pts), holes: [], height, levels, sealed: true, doorless: true, replacedBy: HUMANITIES });
  }
}

/** 技職大樓's drive along the west side, narrowing toward the scooter stand, and its two car park aisles. */
const TECH_DRIVE: readonly P[] = [[49, 38.8], [49, 43.4], [-7.6, 43.4], [-7.6, 54], [42, 54], [42, 58.6], [-14.8, 58.6], [-12.2, 41], [-6.6, 6], [-1.6, 6], [-1.6, 38.8]];

/** No scattered trees or props here: planted by hand below. */
export function humanitiesClearings(): Ring[] {
  const r = (f: Frame, ...w: number[]): Ring => wingRing(f, [w[0]!, w[1]!, w[2]!, w[3]!, 0]);
  return [
    r(TECH, -5, -7, 47, 38), r(TECH, -15, 5, 0, 66), r(TECH, -8, 36, 47, 66), r(TECH, 40, 38.4, 52, 44),
    r(ONE, -14, 8, 14, 47), r(ONE, 0, -8, 82, 0), r(ONE, 60, -4, 80, 46), r(ONE, 8, 40, 78, 50),
    r(TWO, -6, -10, 92, 0), r(TWO, -5, 12, 8, 30), r(TWO, 48, -4, 92, 45), r(TWO, 82, 40, 90, 76), r(TWO, -5, 47, 38, 60), r(TWO, 34, 60, 96, 76),
  ];
}

/** Students' bikes: under the trees by 一館's door, the stands south of 二館 and in its shed. */
export function humanitiesBikes(): LooseVehicle[] {
  const out: LooseVehicle[] = [];
  const row = (f: Frame, u0: number, u1: number, v: number, dir: 1 | -1, fill: number, y: number): void => {
    for (let u = u0, k = 0; u < u1; u += 0.95, k++) {
      if (rnd(k * 7 + v * 3 + u0) > fill) continue;
      const [x, z] = world(f, u, v), [a, c] = world(f, u + (rnd(k + v) - 0.5) * 0.3, v + dir);
      out.push({ x, z, y, yaw: Math.atan2(a - x, c - z), kind: 'bike' });
    }
  };
  row(ONE, -11, 7.5, 31, 1, 0.6, 0.075);
  row(ONE, -11, 7.5, 36, -1, 0.5, 0.075);
  row(TWO, 0, 16, 51.4, -1, 0.5, 0.075);
  row(TWO, 55, 80, 35.9, -1, 0.4, 0.085);
  row(TWO, 55, 80, 40.3, 1, 0.35, 0.085);
  return out;
}

export function createHumanitiesQuarter(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker,
  mats: { trunk: Material; canopy: MeshStandardMaterial }, tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): { dispose(): void } {
  const kit = createStoneKit(scene, physics, tracker);
  const { site, M, std, canvas, T } = kit;
  type Site = ReturnType<StoneKit['site']>;
  const font = "'PingFang TC','Noto Sans TC','Microsoft JhengHei',sans-serif";

  // ---------------------------------------------------------------- Materials
  /** Flamed granite in tall and thin courses with dark open joints; 4.8 m per image. */
  const granite = (ground: string, dark: number, joint: string): MeshStandardMaterial => std(0xffffff, { map: canvas(512, 512, (g) => {
    g.fillStyle = ground; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 16000; i++) { const k = rnd(i); g.fillStyle = k > 0.5 ? `rgba(240,240,236,${k * 0.2})` : `rgba(50,52,54,${dark - k * dark})`; g.fillRect(rnd(i + 20000) * 512, rnd(i + 40000) * 512, 2, 2); }
    g.fillStyle = joint;
    let y = 0;
    [118, 46, 122, 100, 40, 86].forEach((h, r) => {
      g.fillRect(0, y, 512, 2.5);
      const n = h < 50 ? 3 : 4;
      for (let i = 0; i < n; i++) g.fillRect(((i + (r % 2 ? 0.5 : 0.12) + rnd(r * 9 + i) * 0.16) / n) * 512, y, 2.5, h);
      y += h;
    });
  }, [1 / 4.8, 1 / 4.8]) });
  const grey = granite('#a3a49f', 0.3, 'rgba(44,46,46,0.72)'), pale = granite('#c0c2c4', 0.26, 'rgba(56,58,62,0.7)');
  const cream = std(0xd8cdb6, { roughness: 0.7 }), eave = std(0x30363a, { roughness: 0.6 }), white = std(0xe6e7e4, { roughness: 0.6 }), wood = std(0x54301f, { roughness: 0.8 }), red = std(0xc3262b, { roughness: 0.6 });
  const zinc = std(0x8d9a9a, { roughness: 0.5, metalness: 0.4 }), rust = std(0x8c4630, { roughness: 0.95 }), concrete = std(0xaba89f), skylight = std(0x7d8596, { roughness: 0.35, metalness: 0.25, flatShading: true });
  const mosaic = std(0xffffff, { map: canvas(256, 256, (g) => {
    g.fillStyle = '#8f8a7c'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 128; i++) { const k = rnd(i + 3), y = i >> 3; g.fillStyle = `rgb(${198 + k * 26},${190 + k * 26},${166 + k * 26})`; g.fillRect((i % 8) * 32 + (y % 2) * 16 - 15, y * 16 + 1, 30, 14); if (y % 2) g.fillRect(241, y * 16 + 1, 15, 14); }
  }, [1, 1]) });
  const ivy = std(0xffffff, { roughness: 1, map: canvas(256, 256, (g) => {
    g.fillStyle = '#22391c'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1800; i++) { const k = rnd(i); g.fillStyle = `rgb(${34 + k * 44},${66 + k * 56},${28 + k * 22})`; g.beginPath(); g.ellipse(rnd(i + 3000) * 256, rnd(i + 6000) * 256, 4 + k * 4, 3 + k * 3, k * 6, 0, 7); g.fill(); }
  }, [0.5, 0.5]) });
  const words = (w: number, h: number, lines: readonly (readonly [text: string, size: number, y: number])[], ink: string, ground?: string): MeshStandardMaterial => std(0xffffff, {
    transparent: !ground, alphaTest: ground ? 0 : 0.35, roughness: 0.6,
    map: canvas(1024, Math.round((1024 * h) / w), (g) => {
      const H = (1024 * h) / w;
      if (ground) { g.fillStyle = ground; g.fillRect(0, 0, 1024, H); }
      g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const [text, size, y] of lines) { g.font = `700 ${Math.round(size * H)}px ${font}`; g.fillText(text, 512, y * H, 980); }
    }),
  });

  // ---------------------------------------------------------------- Openings
  /** Two storeys in one deep bay: blue-grey tiles under and between the two windows. */
  const bay = (w: number) => (s: number): Opening => ({ s, w, y0: 0.9, y1: 7.8, rails: 2, fill: [[0.9, 1.5, 'tile'], [1.5, 3.9, 'glass'], [3.9, 5.7, 'tile'], [5.7, 7.8, 'glass']] });
  const pane = (w: number, y0: number, y1: number, rails = 1) => (s: number): Opening => ({ s, w, y0, y1, rails, fill: [[y0, y1, 'glass']] });
  const top = (w = 2.3) => pane(w, 9.5, 11.5);
  const lattice = (w: number, y0: number, y1: number, what: 'lattice' | 'block' | 'tile' | 'louvre' = 'lattice') => (s: number): Opening => ({ s, w, y0, y1, fill: [[y0, y1, what]] });
  /** Lecture halls: slits in two parts with tiles between. */
  const slit = (s: number): Opening => ({ s, w: 0.66, y0: 0.9, y1: 6.6, fill: [[0.9, 1.8, 'tile'], [1.8, 3.5, 'glass'], [3.5, 4.5, 'tile'], [4.5, 6.6, 'glass']] });
  const each = (list: readonly number[], ...make: ((s: number) => Opening)[]): Opening[] => list.flatMap((s) => make.map((m) => m(s)));

  type Sides = Parameters<Site['wing']>[1];
  const builder = (b: Site, mat: MeshStandardMaterial) => (w: Wing, sides: Sides, o: Parameters<Site['wing']>[3] = {}): void => b.wing(w, sides, 0, { mat, ...o });
  /** Air-conditioners hung under the windows of a wall facing north or south (v: the wall line). */
  const hung = (b: Site, us: readonly number[], v: number, out: 1 | -1, seed: number, ys: readonly number[] = [0.95, 4.6]): void => {
    for (const u of us) for (const y of ys) {
      const k = rnd(u * 5 + y * 11 + seed);
      if (k < 0.35) continue;
      const c = u + (k - 0.68) * 2.6, a = v + out * T;
      b.box(c - 0.45, Math.min(a - out * 0.1, a + out * 0.38), c + 0.45, Math.max(a - out * 0.1, a + out * 0.38), y, y + 0.68, white);
      b.add(new CylinderGeometry(0.25, 0.25, 0.02, 16).rotateX(Math.PI / 2), M.dark, c - 0.1, y + 0.34, a + out * 0.385, 0, false);
    }
  };
  /** A hall's metal roof, a little higher toward `rise`, with a dark eave all round. */
  const metalRoof = (b: Site, [u0, v0, u1, v1, h]: Wing, mat: MeshStandardMaterial, over = 0.9): void => {
    const tilt = 0.045, w = u1 - u0 + over * 2, d = v1 - v0 + over * 2;
    b.add(new BoxGeometry(w, 0.18, d).rotateX(tilt), mat, (u0 + u1) / 2, h + 0.62, (v0 + v1) / 2);
    b.add(new BoxGeometry(w - 0.1, 0.5, d - 0.1).rotateX(tilt), eave, (u0 + u1) / 2, h + 0.3, (v0 + v1) / 2);
  };
  /** Glazed double doors facing west at u: posts, a transom rail and pull handles over the glass. */
  const doors = (b: Site, u: number, v0: number, v1: number, y0: number, y1: number): void => {
    for (let k = 0; k <= 4; k++) { const v = v0 + ((v1 - v0) * k) / 4; b.box(u - 0.1, v - 0.05, u, v + 0.05, y0, y1, M.steel); }
    for (const y of [y0, y0 + 2.2, y1 - 0.09]) b.box(u - 0.1, v0, u, v1, y, y + 0.09, M.steel);
    for (const k of [-0.18, 0.18]) b.box(u - 0.17, (v0 + v1) / 2 + k - 0.02, u - 0.12, (v0 + v1) / 2 + k + 0.02, y0 + 0.75, y0 + 1.35, M.steel);
  };
  /** `n` steps going down from height `top` toward −u, their upper edge at u. */
  const stepsWest = (b: Site, u: number, v0: number, v1: number, height: number, n: number, mat: MeshStandardMaterial): void => {
    for (let i = 1; i < n; i++) b.box(u - i * 0.36, v0, u, v1, 0, height * (1 - i / n), mat, true);
  };
  const g = site({ o: [0, 0], c: 1, s: 0 }, '人科、技職鋪面');
  const area = (f: Frame, pts: readonly P[], mat: MeshStandardMaterial, y = 0.065, tile = 1.2): void => { g.add(poly(pts.map(([u, v]) => world(f, u, v)), y, tile), mat, 0, 0, 0, 0, false); };
  const floor = (f: Frame, [u0, v0, u1, v1]: readonly [number, number, number, number], mat: MeshStandardMaterial, y = 0.065): void => area(f, [[u0, v0], [u0, v1], [u1, v1], [u1, v0]], mat, y, mat === M.tar || mat === M.turf ? 1 : 1.2);
  /** A row of grass-block bays: `n` of `pitch` metres from u0, cars in some of them. */
  const bays = (f: Frame, b: Site, u0: number, v0: number, v1: number, n: number, pitch: number, cars: readonly (readonly [number, number])[], open: number): void => {
    floor(f, [u0, v0, u0 + n * pitch, v1], M.turf, 0.08);
    for (let i = 0; i <= n; i++) floor(f, [u0 + i * pitch - 0.06, v0, u0 + i * pitch + 0.06, v1], M.line, 0.096);
    floor(f, [u0, open - 0.06, u0 + n * pitch, open + 0.06], M.line, 0.096);
    for (const [i, k] of cars) kit.car(b, u0 + (i + 0.5) * pitch, (v0 + v1) / 2, i % 3 ? -Math.PI / 2 : Math.PI / 2, k);
  };

  // ---------------------------------------------------------------- 技職大樓
  const t = site(TECH, '技職大樓外觀');
  {
    const block = builder(t, pale), H = 18.6;
    const upper = (from: number, to: number, ys: readonly number[]): Opening[] => span(from, to, 3.5, (s) => ys.map((y) => pane(2, y, y + 1.7)(s)));
    const row = (s: number): Opening[] => [pane(2, 1.2, 3.9, 2)(s), pane(2, 5.8, 7.5)(s)];
    block([0, 0, 38.8, 36.3, H], {
      n: upper(1.6, 37.2, [9.5, 12.8, 16.1]),
      e: [...upper(1, 23.6, [9.5, 12.8, 16.1]), { s: 8.5, w: 6.2, y0: 0, y1: 3.8, rails: 1, fill: [[0, 3.8, 'glass']] }],
      s: [...upper(1.6, 37.2, [9.5, 12.8, 16.1]), ...span(1.6, 37.2, 3.5, row)],
      w: [...upper(1.4, 34.9, [9.5, 12.8, 16.1]), ...span(1.4, 34.9, 3.5, row)],
    });
    // South-east pier with glass-block slits right up it.
    block([38.8, 25, 40.2, 32.5, H], { e: each([2.2, 5.4], lattice(0.8, 0.9, 5.4, 'block'), lattice(0.8, 6.6, 17.2, 'block')), n: [], s: [] });
    // North podium: grilles below, a band of windows over them.
    const deck = span(1, 33, 3.6, (s) => [{ s, w: 2.2, y0: 0.8, y1: 4.5, fill: [[0.8, 1.4, 'tile'], [1.4, 4.5, 'grille']] } as Opening, pane(2.4, 5.9, 7.5)(s)]);
    block([2, -3, 36, 0, 8.8], { n: deck, w: [], e: [] });
    // East gatehouse: a 3.8 m deep porch between glass-block windows.
    const G = 8.8, glass = lattice(1.9, 1.1, 4.1, 'block'), up = pane(2.2, 5.8, 7.5);
    block([38.8, 1, 42.6, 5, G], { n: [], e: each([2], glass, up), s: [] });
    block([38.8, 12, 42.6, 18.5, G], { n: [], e: each([1.8, 4.7], glass, up), s: each([1.9], glass, up) });
    block([38.8, 5, 42.6, 12, G], { e: each([1.9, 5.1], up) }, { base: 4.2 });
    t.box(38.8 + T, 5, 42.6, 12, 4.12, 4.2, M.soffit);
    t.box(38.8 + T, 5, 42.6, 12, 0, 0.12, M.plinth, true);
    for (let k = 0; k <= 5; k++) t.box(39.02, 5.55 + k * 1.18 - 0.05, 39.12, 5.55 + k * 1.18 + 0.05, 0.1, 3.75, white);
    for (const y of [2.5, 3.65]) t.box(39.02, 5.5, 39.12, 11.5, y, y + 0.1, white);
    t.add(new PlaneGeometry(4.6, 0.8), words(4.6, 0.8, [['技  職  大  樓', 0.72, 0.52]], '#33363a'), 42.6 + T + 0.02, 4.95, 8.5, Math.PI / 2, false);
    // Diamonds in the stone between the storeys.
    const gem = (u: number, y: number, v: number, turn: number): void => { t.add(new BoxGeometry(0.5, 0.5, 0.05).rotateZ(Math.PI / 4), M.spandrel, u, y, v, turn, false); };
    for (const o of deck.filter((q) => q.y0 < 1)) gem(2 + o.s, 5.15, -3 - T - 0.01, 0);
    for (const s of [2, 13.8, 16.7]) gem(42.6 + T + 0.01, 4.95, 1 + s, Math.PI / 2);
    for (const y of [10.2, 13.6]) for (const v of [20.7, 22.9]) gem(38.8 + T + 0.01, y, v, Math.PI / 2);
    // Banner on the north side.
    t.add(new PlaneGeometry(4.6, 2.9), words(4.6, 2.9, [['技職教育', 0.2, 0.26], ['產學合作．實務增能', 0.1, 0.52], ['YunTech', 0.13, 0.8]], '#fff6ea', '#d9772f'), 33.5, 6.6, -3 - T - 0.05, Math.PI, false);
    hung(t, span(1.6, 37.2, 3.5, (s) => ({ s } as Opening)).map((o) => 38.8 - o.s), 36.3, 1, 3, [0.4, 4.9, 8.6, 11.9, 15.2]);
    // Roof: the four-sided skylight over the middle, plant rooms round it.
    const R = H - 0.7;
    t.box(11.6, 7.8, 29.2, 25.2, R, R + 0.7, M.coping);
    t.add(new ConeGeometry(12, 4.4, 4, 1).rotateY(Math.PI / 4), skylight, 20.4, R + 2.9, 16.5);
    t.box(3, 2, 12, 7, R, R + 3, pale); t.box(2.9, 1.9, 12.1, 7.1, R + 3, R + 3.15, M.coping);
    t.box(23, 27.6, 34, 34.4, R, R + 3.2, pale); t.box(22.9, 27.5, 34.1, 34.5, R + 3.2, R + 3.35, M.coping);
    t.units(3, 28, 4, R); t.units(3, 31, 4, R); t.units(31.6, 5, 3, R);
  }
  // Around it: the gate path, drive, two rows of bays under trees, notice boards and shrubs on 龍潭路.
  floor(TECH, [42.6, 4.6, 50.6, 12.4], M.slab);
  for (const v of [6.2, 8.5, 10.8]) floor(TECH, [42.6, v - 0.2, 50.6, v + 0.2], M.spandrelFlat, 0.078);
  for (const u of [44.4, 46.8, 49.2]) floor(TECH, [u - 0.2, 4.6, u + 0.2, 12.4], M.spandrelFlat, 0.08);
  t.box(42.6 + T, 4.3, 50.4, 4.6, 0, 0.16, M.coping); t.box(42.6 + T, 12.4, 50.4, 12.7, 0, 0.16, M.coping);
  area(TECH, TECH_DRIVE, M.tar, 0.078, 1);
  floor(TECH, [50.6, 38.8, 52.7, 43.4], M.slab, 0.08); // paved verge between the sidewalk and the road
  bays(TECH, t, -5, 43.4, 48.6, 17, 2.75, [[0, 0], [2, 4], [3, 1], [5, 2], [8, 5], [9, 0], [11, 3], [14, 2], [16, 4]], 43.4);
  bays(TECH, t, -5, 48.9, 54, 17, 2.75, [[1, 2], [4, 0], [6, 1], [7, 4], [10, 2], [13, 5], [15, 0]], 54);
  bays(TECH, t, -10, 58.6, 63.7, 18, 2.75, [[0, 1], [3, 0], [5, 5], [6, 2], [9, 4], [12, 0], [13, 3], [17, 1]], 58.6);
  for (let i = 0; i < 4; i++) { floor(TECH, [-3.9, 9 + i * 6.4, -1.6, 15.2 + i * 6.4], M.turf, 0.082); floor(TECH, [-3.98, 9 + i * 6.4, -3.86, 15.2 + i * 6.4], M.line, 0.098); if (i !== 2) kit.car(t, -2.75, 12.1 + i * 6.4, i % 2 ? Math.PI / 2 : -Math.PI / 2, i + 1); }
  t.hedge(1, 37.4, 34, 38.2, 0.9);
  for (let i = 0; i < 3; i++) {
    const u = 5 + i * 3.4;
    for (const k of [-1.15, 1.15]) t.box(u + k - 0.05, -6.65, u + k + 0.05, -6.55, 0, 2.1, M.steel);
    t.box(u - 1.2, -6.7, u + 1.2, -6.5, 0.85, 2.2, M.steel, true);
    t.add(new PlaneGeometry(2.1, 1.15), words(2.1, 1.15, [['公 佈 欄', 0.2, 0.2], [['研習活動', '證照考試', '徵才資訊'][i]!, 0.17, 0.55], ['歡迎參加', 0.12, 0.82]], '#2b3f55', '#e9edee'), u, 1.52, -6.71, Math.PI, false);
  }
  {
    const [x, z] = world(TECH, 44, -2.5); // finger post at the corner
    g.add(new BoxGeometry(0.9, 2.5, 0.18), M.spandrel, x, 1.25, z, 0.17); g.solid(x, z, 0.9, 2.5, 0.2, 0, 0.17);
    g.add(new PlaneGeometry(0.8, 2.3), words(0.8, 2.3, [['↑ 設計學院', 0.055, 0.1], ['↑ 技職大樓', 0.055, 0.22], ['↑ 學生活動中心', 0.05, 0.34], ['↑ 學生宿舍區', 0.05, 0.46], ['→ 人文與科學學院', 0.045, 0.72]], '#eceef0', '#5b5862'), x - 0.016, 1.27, z - 0.095, Math.PI + 0.17, false);
  }

  // ---------------------------------------------------------------- 人科一館
  const a = site(ONE, '人科一館外觀');
  {
    const block = builder(a, grey), H = 12.8;
    block([0, 0, 61, 8.6, H], {
      n: [...span(1.4, 45, 5.4, bay(3.3)), ...span(1.4, 45, 3.6, top(2.6)), ...span(46.6, 59.4, 1.6, (s) => slit(s))],
      s: [...span(11, 27.6, 4.2, bay(2.6)), ...span(1, 59, 4, top()), pane(2.6, 5.4, 7.2)(50)], w: [], e: [],
    });
    // Two low blocks stepping up beside the ramp, panels of concrete screen blocks.
    block([0.3, 8.6, 8.6, 11.4, 4.9], { s: each([2.6, 4.9], lattice(1.35, 0.8, 2, 'block'), lattice(1.35, 2.5, 3.7)), w: [] });
    block([8.6, 8.6, 15.5, 11.9, 7.6], { s: [...each([2.9, 5], lattice(1.4, 2.6, 3.9, 'block'), lattice(1.4, 4.6, 5.9)), lattice(0.5, 1.2, 6.2, 'tile')(0.9)], w: [] });
    // Main entrance deep in the west side.
    block([16, 8.6, 33, 30, H], {
      w: [{ s: 11.4, w: 4.4, y0: 0, y1: 3.9, rails: 1, fill: [[0, 0.9, 'louvre'], [0.9, 3.9, 'glass']] }, ...each([7.6, 15.2], lattice(1, 0.9, 3.7)), ...each([9.5, 13.3], pane(3, 5.5, 7.1)), ...each([5.6, 9.5, 13.4, 17.2], top(2.4))],
      e: [...each([4, 9.3, 14.6], bay(3)), ...each([3, 7, 11, 15], top())], n: [], s: [],
    });
    for (const v of [15.2, 21.2]) a.box(13.2, v, 16, v + 0.8, 0.9, 4, grey, true);
    a.box(13.2, 15.2, 15.6, 22, 3.9, 5.5, grey); a.box(13.1, 15.1, 15.6, 22.1, 5.5, 5.62, M.coping);
    a.box(13.4, 15.3, 15.6, 21.9, 3.84, 3.9, M.soffit);
    doors(a, 16 - T + 0.12, 16.5, 20.7, 0.9, 3.85);
    a.box(12.6, 12.1, 16 - T, 25.6 - T, 0, 0.9, mosaic, true);
    stepsWest(a, 12.6, 15, 22.4, 0.9, 6, mosaic);
    a.railing([[12.6, 14.9], [10.8, 14.9]], 0.45); a.railing([[12.6, 22.5], [10.8, 22.5]], 0.45);
    a.box(10.4, 22.7, 12.6, 25, 0, 1.15, mosaic, true); a.hedge(10.7, 23, 12.3, 24.7, 1.75);
    a.add(new PlaneGeometry(1.5, 0.3), words(1.5, 0.3, [['人文與科學學院 一館', 0.5, 0.52]], '#eef4ec', '#2f7a68'), 10.38, 0.8, 23.85, -Math.PI / 2, false);
    a.add(new PlaneGeometry(5.4, 0.62), words(5.4, 0.62, [['人 文 與 科 學 學 院 一 館', 0.66, 0.52]], '#33363a'), 13.18, 4.75, 18.6, -Math.PI / 2, false);
    // Long ramp along the low blocks.
    {
      const L = 15, h = 0.9, u1 = 12.6, tilt = Math.atan2(h, L);
      a.add(new BoxGeometry(Math.hypot(L, h), 0.12, 1.7).rotateZ(tilt), concrete, u1 - L / 2, h / 2 - 0.06, 13.1);
      for (let i = 0; i < 30; i++) a.solid(u1 - L + (i + 0.5) * 0.5, 13.1, 0.5, (h * (i + 0.5)) / 30, 1.7);
      for (let i = 0; i < 5; i++) { const y = (h * (i + 0.5)) / 5; a.box(u1 - L + i * 3, 13.95, u1 - L + (i + 1) * 3, 14.15, 0, y + 0.12, concrete); for (const v of [12.2, 14.05]) a.railing([[u1 - L + i * 3, v], [u1 - L + (i + 1) * 3, v]], y + 0.05); }
    }
    // Low block with slits right of the door, the corner block and stair tower behind it.
    block([9.4, 25.6, 16, 33, 5.4], { w: each([1.3, 2.9, 4.5, 6.1], lattice(0.85, 0.8, 4.3, 'louvre')), n: each([2, 3.8], pane(0.75, 2.8, 3.6, 0)), s: [] });
    block([11.8, 30, 20.5, 41.1, H], { s: each([4.4], bay(4.6), top(4.4)), w: [...each([3], bay(3)), ...each([2.6, 7.6], top(2.2))], n: [] });
    block([20.5, 30, 25, 42, 13.7], { s: [], w: [], e: [] });
    block([25, 30, 71.8, 41.1, H], {
      s: [...span(1.2, 45.8, 5.3, bay(3.3)), ...span(1.2, 45.8, 3.5, top(2.3))], n: [...span(9, 25, 5.3, bay(3)), ...span(9, 25, 3.8, top())],
      e: each([5.6], bay(3.8), top(3.4)),
    });
    block([50.5, 8.6, 61, 30, H], { w: [...each([4, 9.6, 15.2], bay(3)), ...each([3, 7, 11, 15, 19], top())], e: [], n: [], s: [] });
    block([58.4, 1.8, 63.3, 13.5, 14.8], { n: [pane(2.4, 10.9, 13.2, 2)(2.45), lattice(0.4, 0.8, 10.4, 'louvre')(2.7)], e: [], w: [], s: [] });
    // Lecture hall under a dark-eaved metal roof.
    const hall: Wing = [61, 13.5, 75.4, 28.5, 10.4];
    block(hall, {
      e: [...span(2.6, 12.4, 1.22, (s) => [slit(s), pane(0.66, 7.9, 9.4, 1)(s)])],
      n: [...each([6.2, 9, 11.8], pane(1.9, 7.4, 8.7)), ...each([9, 11.8], pane(1.9, 4.5, 5.9)), { s: 4.8, w: 2.4, y0: 0, y1: 3.4, rails: 1, fill: [[0, 0.75, 'louvre'], [0.75, 3.4, 'glass']] }], s: [],
    }, { coping: false });
    metalRoof(a, hall, white);
    a.box(63.8, 9.4, 75.8, 13.5 - T, 0, 0.75, mosaic, true);
    for (let i = 1; i < 5; i++) a.box(75.8, 9.8, 75.8 + i * 0.36, 12.8, 0, 0.75 - i * 0.15, mosaic, true);
    a.railing([[63.9, 9.5], [75.7, 9.5]], 0.75);
    a.box(50, -3.6, 63.8, -3.3, 0, 0.7, mosaic, true); a.box(63.5, -3.6, 63.8, 9.4, 0, 0.7, mosaic, true); // planted bank at the corner
    for (let i = 0; i < 13; i++) a.add(new OctahedronGeometry(0.4 + rnd(i) * 0.2, 1), M.hedge, 51 + i, 0.3, -2.2 + rnd(i + 5) * 1.2, i);
    a.solar(2, 42, 0.6, 8, H - 0.7); a.solar(52, 60, 9.5, 29, H - 0.7); a.solar(29, 70, 31.4, 40.4, H - 0.7); a.solar(13, 20, 31, 40.4, H - 0.7);
    a.units(18, 12, 5, H - 0.7); a.units(18, 25, 4, H - 0.7);
    hung(a, span(1.4, 45, 5.4, (s) => ({ s } as Opening)).map((o) => o.s), 0, -1, 7);
    hung(a, span(1.2, 45.8, 5.3, (s) => ({ s } as Opening)).map((o) => 71.8 - o.s), 41.1, 1, 2);
  }
  area(ONE, [[10.8, 14.3], [10.8, 23], [-4, 23.4], [-16.4, 24.4], [-16.4, 14.6], [-4, 14.3]], M.slab);
  floor(ONE, [77.2, 9.8, 80.8, 12.8], M.slab); // from the hall's steps to the walk
  floor(ONE, [-14, 28.6, 9, 38.4], M.slab); // bikes under the trees
  for (let i = 0; i < 5; i++) floor(ONE, [1.4 + i * 1.5, 24.2 + (i % 2) * 0.4, 2.6 + i * 1.5, 25 + (i % 2) * 0.4], M.slab, 0.06);

  // ---------------------------------------------------------------- 人科二館
  const h = site(TWO, '人科二館外觀');
  {
    const block = builder(h, grey), H = 12.8, three = (w: number) => [pane(w, 1.3, 3.1, 2), pane(w, 5.2, 7, 2), pane(w, 9.3, 11, 2)];
    block([0, 0, 49.7, 13.5, H], {
      n: [...each([2.3, 4.6], ...three(1.3)), ...span(6.4, 48.6, 5.2, bay(3.4)), ...span(6.4, 48.6, 3.7, top(2.6))],
      w: each([4, 9.5], ...three(1.7)), s: [...span(1.4, 29, 5.2, bay(3)), ...span(1.4, 48, 4, top())], e: each([4.5, 9.5], ...three(1.8)),
    });
    // Low entrance block set back between the two wings; the garden court lies behind it.
    block([6, 13.5, 19, 28.3, 4.9], { w: [{ s: 8.6, w: 5.6, y0: 0, y1: 3.6, rails: 1, fill: [[0, 0.75, 'louvre'], [0.75, 3.6, 'glass']] }], e: each([4, 10], pane(3, 1, 3.4)) });
    h.box(4.6, 15.4, 6 - T, 24.4, 3.75, 4.3, M.stone); h.box(2.4, 14, 6 - T, 27.2, 0, 0.75, mosaic, true);
    doors(h, 6 - T + 0.12, 17, 22.4, 0.75, 3.55);
    stepsWest(h, 2.4, 16, 23.6, 0.75, 5, mosaic);
    h.add(new PlaneGeometry(4.8, 0.5), words(4.8, 0.5, [['人 文 與 科 學 學 院 二 館', 0.72, 0.52]], '#33363a'), 4.58, 4.03, 19.8, -Math.PI / 2, false);
    h.railing([[2.4, 14.1], [2.4, 15.9]], 0.75); h.railing([[2.4, 23.7], [2.4, 27.1]], 0.75);
    block([-4.3, 28.3, 18.2, 48.3, H], { w: each([6, 9.4], ...three(1.8)), n: each([2.4, 5.6, 8.6], ...three(1.8)), s: [...each([4, 9.6, 15.2], bay(3)), ...each([3, 7, 11, 15, 19], top())], e: [] }, { coping: false });
    metalRoof(h, [-4.3, 28.3, 18.2, 48.3, H], cream, 0.6);
    block([18.2, 35, 36.6, 55.7, H], { s: [...each([3.2, 9.2, 15.2], bay(3.2)), ...each([3.2, 9.2, 15.2], top(3))], w: each([3.8], bay(3), top()), n: [...each([4, 9.4, 14.6], bay(3)), ...each([4, 9.4, 14.6], top())] });
    block([36.6, 13.5, 50, 43.2, H], { w: [...span(9, 28, 5.2, bay(3)), ...span(9, 28, 3.8, top())], e: each([23, 27], ...three(1.6)) });
    const lots = span(1, 45.4, 4.1, (s) => [bay(2.7)(s), top(2.7)(s)]);
    block([36.6, 43.2, 83, 62, H], { s: lots, n: [...span(15, 45, 4.6, bay(2.7)), ...span(15, 45, 4.6, top(2.4))], e: [lattice(0.45, 0.3, 11.9, 'louvre')(12.4)], w: [] });
    block([81.2, 43.2, 84.4, 53, 13.2], { e: [], n: [], s: [] });
    const hall: Wing = [50, 16.1, 65.7, 33.7, 9.8];
    block(hall, { e: span(3, 14.8, 1.25, (s) => slit(s)), n: each([4, 8, 12], pane(1.9, 5, 6.6)), s: [] }, { coping: false });
    metalRoof(h, hall, white);
    hung(h, span(1, 45.4, 4.1, (s) => ({ s } as Opening)).map((o) => 83 - o.s), 62, 1, 5);
    hung(h, span(6.4, 48.6, 5.2, (s) => ({ s } as Opening)).map((o) => o.s), 0, -1, 4, [0.95, 4.6, 8.3]);
    h.units(22, 40, 6, H - 0.7); h.units(4, 5, 6, H - 0.7); h.units(40, 46, 5, H - 0.7); h.units(62, 46, 5, H - 0.7);
    h.box(39, 20, 47, 28, H - 0.7, H + 2.2, grey); h.box(38.9, 19.9, 47.1, 28.1, H + 2.2, H + 2.35, M.coping);
    // Timber pavilion before the steps.
    for (const [u, v] of [[-5.2, 16.4], [-5.2, 23.2], [0, 16.4], [0, 23.2]] as const) {
      h.add(new CylinderGeometry(0.17, 0.2, 3.4, 12), u === 0 && v < 17 ? red : wood, u, 1.7, v); h.solid(u, v, 0.4, 3.4, 0.4);
      h.box(u - 0.3, v - 0.3, u + 0.3, v + 0.3, 0, 0.5, concrete);
    }
    for (const v of [16.4, 23.2]) h.box(-6, v - 0.12, 0.8, v + 0.12, 3.05, 3.4, wood);
    for (const u of [-5.2, -2.6, 0]) h.box(u - 0.12, 15.8, u + 0.12, 23.8, 3.4, 3.66, wood);
    for (let v = 15.9; v < 24; v += 0.8) h.box(-6.1, v, 0.9, v + 0.12, 3.66, 3.8, wood);
    for (const k of [-1, 1]) h.add(new BoxGeometry(3.8, 0.06, 9.2).rotateZ(-k * 0.17), zinc, -2.6 + k * 1.82, 4.12, 19.8);
    // Bicycle shed between the hall and the south wing, a red baluster wall along it.
    for (const [v, k] of [[36, -1], [40.2, 1]] as const) {
      h.add(new BoxGeometry(27, 0.07, 2.7).rotateX(k * 0.1), eave, 67.6, 2.6, v);
      for (let u = 54.6; u <= 81; u += 3.25) { h.add(new CylinderGeometry(0.15, 0.15, 2.5, 10), concrete, u, 1.25, v - k * 0.7); h.solid(u, v - k * 0.7, 0.3, 2.5, 0.3); }
    }
    for (let u = 53; u < 80; u += 2.2) {
      h.box(u, 41.75, u + 0.35, 42.1, 0, 1.45, rust);
      for (const y of [0.15, 1.1]) h.box(u, 41.82, u + 2.2, 42.03, y, y + 0.16, rust);
      for (let i = 0; i < 4; i++) h.add(new SphereGeometry(0.2, 8, 6).scale(1, 2, 0.7), rust, u + 0.62 + i * 0.42, 0.7, 41.92, 0, false);
    }
    h.solid(66.6, 41.92, 27.4, 1.45, 0.3);
    // Ivy-covered plant enclosure by the junction.
    h.box(84, 4, 90, 13, 0, 3.7, ivy, true); h.box(83.9, 3.9, 90.1, 13.1, 0, 0.8, grey); h.box(90, 9.6, 90.13, 11.3, 0.1, 2.4, white);
  }
  floor(TWO, [-8.5, 14.4, 2, 25.4], M.slab);
  floor(TWO, [52, 34.6, 84, 41.7], M.tar, 0.075);
  floor(TWO, [-3, 49.6, 17.4, 53], M.slab);
  floor(TWO, [36, 70.4, 94, 75.2], M.tar, 0.078);
  bays(TWO, h, 40, 65.2, 70.4, 16, 2.75, [[0, 1], [1, 4], [3, 0], [4, 2], [6, 5], [9, 0], [10, 3], [12, 1], [14, 4], [15, 2]], 70.4);
  h.hedge(37.5, 63, 58, 64, 0.75); h.hedge(60, 63, 82.6, 64, 0.75);
  h.hedge(-5.8, 30, -5, 46, 0.7); h.hedge(19, 56.6, 35.8, 57.4, 0.6);
  h.box(84, 66, 84.1, 66.1, 0, 1.9, M.steel); h.box(83.7, 66.1, 84.4, 66.14, 1.3, 1.9, M.blue);

  // ---------------------------------------------------------------- Planting, lamps, stones
  const leaf = tracker.material(mats.canopy.clone()), light = tracker.material(mats.canopy.clone()), autumn = tracker.material(mats.canopy.clone());
  leaf.color.setHex(0x5b8a3c); light.color.setHex(0x86aa4a); autumn.color.setHex(0xb39a45);
  const plant = (f: Frame, m: Material, list: readonly (readonly [number, number, number])[]): void => {
    for (const [u, v, s] of list) {
      const [x, z] = world(f, u, v);
      for (const [geo, q] of [[tree.trunk, mats.trunk], [tree.canopy, m]] as const) g.add(geo.clone(), q, x, 0, z, x * 2 + z).scale.setScalar(s);
      g.solid(x, z, 0.5 * s, 3, 0.5 * s);
    }
  };
  const alongU = (u0: number, u1: number, v: number, pitch: number, s: number): [number, number, number][] => span(u0, u1, pitch, (q) => ({ s: q } as Opening)).map((o, i) => [o.s, v + (rnd(i + v) - 0.5) * 0.7, s + rnd(i * 3 + u0) * 0.2]);
  plant(TECH, leaf, [...alongU(-5, 41.7, 48.75, 5.5, 1.05), ...alongU(-10, 39.5, 64.6, 5.5, 1.15), [45.6, 16, 1.2], [46, 26, 1.15], [45.4, 33.4, 1.2]]);
  plant(TECH, light, [[2.6, -5.4, 1], [18.5, -5.6, 1.15], [25.5, -5.2, 1.1], [32, -5.6, 1.15], [39.4, -4.2, 1], [45.2, 1.4, 1]]);
  plant(ONE, leaf, [[-9, 33.4, 1.2], [-3.4, 33.8, 1.25], [2.4, 33.4, 1.2], [7, 33.8, 1.1], [-12, 26.4, 1.2], [6, 27, 1.25], ...alongU(4, 60, -4.6, 7.4, 1.25), [38, 17, 1.1], [45.6, 24, 1.15], [38.4, 25.4, 1], [45.4, 15.2, 0.95], [16, 45.8, 1.25], [36, 46.6, 1.3], [54, 46, 1.25]]);
  plant(ONE, light, [[-6, 26, 1.1], [68, 5.4, 1.25], [74, 2, 1.2], [78.4, 6.6, 1.15], [78.6, 17.6, 1.2], [78.8, 25.4, 1.15], [76, 34, 1.2], [76.4, 41, 1.1]]);
  plant(TWO, leaf, [...alongU(3, 82, -5.4, 7.2, 1.25), [24, 17.4, 1.2], [31, 21, 1.25], [25, 27, 1.15], [32, 30, 1.1], [70, 8, 1.3], [78, 4, 1.25], [76, 16, 1.3], [84.4, 20, 1.25], [79, 27, 1.2], [88, 30, 1.25], [87.4, 42, 1.2], [88, 52, 1.25], [87.6, 62, 1.2]]);
  plant(TWO, light, [[-3, 12, 1], [58, 6, 1.2], [57.4, 12.4, 1.1], [6, 56, 1.2], [14, 57, 1.25], [24, 60, 1.2], [31.6, 61.6, 1.15]]);
  plant(TWO, autumn, [[-6.6, 37, 1.05], [-6.6, 45.4, 1.1]]);
  const palm = (f: Frame, u: number, v: number, s: number): void => {
    const [x, z] = world(f, u, v);
    g.add(new CylinderGeometry(0.17 * s, 0.26 * s, 7 * s, 10), concrete, x, 3.5 * s, z);
    g.add(new CylinderGeometry(0.13 * s, 0.17 * s, 1.2 * s, 10), M.hedge, x, 7.5 * s, z);
    for (let i = 0; i < 12; i++) g.add(new ConeGeometry(0.42 * s, 3.2 * s, 4, 1).scale(1, 1, 0.12).translate(0, 1.6 * s, 0).rotateX(0.95 + (i % 3) * 0.42), M.frond, x, 8 * s, z, i * 0.524);
    g.solid(x, z, 0.5, 6, 0.5);
  };
  for (const [u, v, s] of [[46.4, 3, 0.95], [46.6, 14.4, 1], [46.2, 21.6, 1.05], [46, 30, 0.95]] as const) palm(TECH, u, v, s);
  // Shrubs along 技職's north side, rocks in the lawns.
  for (let i = 0; i < 26; i++) t.add(new OctahedronGeometry(0.5 + rnd(i) * 0.35, 1).scale(1, 1.15, 0.8), i % 4 ? M.hedge : M.frond, 3 + i * 1.27, 0.5, -4.3 + rnd(i + 9) * 0.5, i);
  const rock = (f: Frame, u: number, v: number, r: number): void => { const [x, z] = world(f, u, v); g.add(new OctahedronGeometry(r, 1).scale(1.3, 0.7, 1), M.coping, x, r * 0.3, z, u); g.solid(x, z, r * 1.7, r * 0.9, r * 1.4); };
  for (const [u, v, r] of [[42.4, -2.6, 0.6], [43.4, -0.6, 0.8], [40.8, -1, 0.5]] as const) rock(TECH, u, v, r);
  for (const [u, v, r] of [[7.6, 24.6, 0.6], [5, 27.6, 0.5], [-7, 12.4, 0.7]] as const) rock(ONE, u, v, r);
  const lamp = (f: Frame, u: number, v: number): void => {
    const [x, z] = world(f, u, v);
    for (const k of [-0.13, 0.13]) { g.add(new CylinderGeometry(0.045, 0.055, 3.3, 8), M.dark, x + k, 1.65, z); g.add(new CylinderGeometry(0.11, 0.09, 0.3, 10), white, x + k, 3.42, z, 0, false); g.add(new CylinderGeometry(0.2, 0.2, 0.04, 12), M.dark, x + k, 3.6, z, 0, false); }
    g.solid(x, z, 0.4, 3.4, 0.2);
  };
  for (const [u, v] of [[-4, 13.4], [-11, 24.8], [8, 24.8], [77.4, 21], [77, 37]] as const) lamp(ONE, u, v);
  for (const [u, v] of [[-6, 27.6], [2, 54.4], [20, 58.4], [52, -3], [84, 34]] as const) lamp(TWO, u, v);
  for (const [u, v] of [[44.2, 20], [44.4, 36.4]] as const) lamp(TECH, u, v);

  return kit.finish();
}
