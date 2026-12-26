import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, ConeGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, OctahedronGeometry, PlaneGeometry, Shape,
  SphereGeometry, TubeGeometry, Vector3, type Material, type MeshStandardMaterial, type Scene,
} from 'three';
import type { ResourceTracker } from '../core/resources';
import type { LooseVehicle } from '../bikes/bikeSystem';
import type { RAPIER } from '../physics/physics';
import type { CampusData, Ring } from './campusTypes';
import { poly, rnd, type P } from './groundMesh';
import { quarterParts } from './quarterParts';
import { createStoneKit, ringOf, span, wingRing, world, type Frame, type Opening, type StoneKit, type Wing } from './stoneKit';

/**
 * 設計一館、設計學院（一、二館中間相連的那段與階梯教室）、設計二館、設計三館（使用者 2026-12-27：照 Google 街景與俯視圖重做外觀與四周）。
 * 都不開放進入，整棟由這裡蓋（campus 擠出不畫）。
 *
 *  - 一館：四層花崗石主棟、三層西棟與北棟，東側兩層與一層的矮棟；東、西兩面各一座淺灰門樓，寫著「1 設計一館」。
 *  - 設計學院：主棟往南接到二館；西側是階梯教室：灰磁磚立面、斜桿吊著的薄雨遮、拱形白屋頂。
 *  - 一館北牆邊的 3R house 貨櫃屋、白柵欄圍的機房；二館西南角的入口與石磚步道（使用者 2026-12-27 第二輪）。
 *  - 二館：四層主棟（奶油色壓頂、屋頂太陽能板）、三層西棟，東側矮棟；東、西兩面各一座「2 設計二館」門樓。
 *  - 三館：白牆五層長樓，每層陽台與遮陽板，南面外斜的鋼柱撐著玻璃雨遮，弧形白屋頂；西端青色玻璃圓塔；南側紅磚廣場、大草坪與榕樹。
 *
 * All in one frame, the same as 人科一館's: u roughly east, v toward the south, metres.
 */
const DES: Frame = { o: [-16.2, -62], c: 0.9845, s: 0.1753 };
export const DESIGN = 'designQuarter';

/** 三館's round tower: centre and radius. */
const TOWER = { u: 103.2, v: 82.6, r: 6.4 } as const;
const RINGS: readonly { id: number; height: number; levels: number; pts: readonly P[] }[] = [
  { id: 296668625, height: 16.4, levels: 4, pts: [[19, 108.1], [19, 85.8], [-1.5, 85.6], [-1.5, 70], [12, 70], [12, 64.9], [25.6, 64.9], [25.6, 60], [39.6, 60], [39.6, 63.8], [50.6, 63.8], [50.6, 68], [71.1, 68], [71.1, 92.7], [52.8, 92.7], [52.8, 97.6], [42.1, 97.6], [42.1, 108.1]] },
  { id: 296668627, height: 16.4, levels: 4, pts: [[18.1, 138.6], [-1.2, 138.4], [-8.8, 108], [19, 108.1], [42.1, 108.1], [42.1, 112.7], [46.8, 112.7], [46.8, 133.8], [42.5, 133.8], [42.5, 138.6]] },
  { id: 296668626, height: 17, levels: 4, pts: [[0.8, 190.8], [0.8, 185.1], [-3.3, 185.1], [-3.3, 179.1], [-8, 179.1], [-8, 160.6], [18.1, 160.5], [18.1, 138.6], [42.5, 138.6], [42.5, 145.7], [56.6, 145.7], [56.6, 152.7], [70.2, 152.7], [70.2, 177.5], [56.6, 177.5], [56.6, 181.5], [43.1, 181.5], [43.1, 185.5], [21.7, 185.5], [21.7, 190.8]] },
  { id: 234786946, height: 18.4, levels: 5, pts: [[109.6, 91], [109.6, 88], [106.5, 88.3], [103.2, 89.2], [98.6, 87.3], [96.7, 82.6], [98.6, 78], [103.2, 76.1], [109.6, 78], [109.6, 72.8], [176, 72.8], [176, 91]] },
];

/** Outlines at the ground (map, routing); the chunks draw nothing of these four. */
export function reshapeDesign(campus: CampusData): void {
  for (const { id, height, levels, pts } of RINGS) {
    const b = campus.buildings.find((q) => q.id === id);
    if (b) Object.assign(b, { outer: ringOf(DES, pts), holes: [], height, levels, sealed: true, doorless: true, replacedBy: DESIGN });
  }
}

/** Gatehouses, steps and ramps outside the walls, 三館's canopy posts and low walls: routes go round them. */
const BLOCKS: readonly (readonly [number, number, number, number])[] = [
  [42.1, 97.6, 49, 108], [47, 98, 57, 99.8], [42.5, 134, 49, 143.4], [47, 143.6, 57, 145.5], [12.6, 86, 19, 102.4], [4, 87, 14.6, 89.4], [12.2, 144.6, 18.1, 158], [4, 155.6, 14, 157.6],
  [-2.2, 65.4, 5.8, 69.4], [7.3, 64.4, 10.6, 67.4], [-8.8, 119.4, -5, 126.2], [-8.5, 178, -2.8, 181.2], // 3R house, the fenced pumps, the hall's steps, 二館's south-west door
  [71.1, 77, 74.4, 92], [70.2, 161, 73.6, 176], [40.6, 60.4, 48.6, 63.8], [96, 90.8, 109.6, 94.2], [122, 94, 176, 98.6],
];
export const designBlockers = (): Ring[] => BLOCKS.map((w) => wingRing(DES, [...w, 0]));

/** No scattered trees or props here: planted by hand below. */
export const designClearings = (): Ring[] => ([
  [-16, 59.4, 20, 110], [-15.5, 104, 20, 162], [-15, 158, 6, 196], [0, 180, 80, 196], [40, 58, 80.4, 196], [90.8, 62, 183, 122], [90.8, 118, 190, 197],
] as const).map((w) => wingRing(DES, [...w, 0]));

/** Rows of racks: u from, to, v, share taken. */
const RACKS: readonly (readonly [number, number, number, number])[] = [[-14, -3, 82.4, 0.55], [-14, -3, 78, 0.4], [-14.5, 2, 142.6, 0.6], [-15, -9.4, 168.5, 0.75], [-15, -9.4, 175.5, 0.7], [-2.8, 20.6, 192.4, 0.55], [22.6, 42.4, 187.2, 0.45], [45, 68, 184.6, 0.4], [112, 172, 69.2, 0.4]];
export function designBikes(): LooseVehicle[] {
  const out: LooseVehicle[] = [];
  for (const [u0, u1, v0, fill] of RACKS) for (const dir of [1, -1]) for (let u = u0 + 0.4, k = 0; u < u1; u += 0.95, k++) {
    if (rnd(k * 7 + v0 * 3 + dir * 11) > fill * (dir > 0 ? 1 : 0.55)) continue;
    const v = v0 - dir * 0.9, [x, z] = world(DES, u, v), [a, c] = world(DES, u + (rnd(k + v0) - 0.5) * 0.3, v + dir);
    out.push({ x, z, y: 0.08, yaw: Math.atan2(a - x, c - z), kind: 'bike' });
  }
  return out;
}

export function createDesignQuarter(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker,
  mats: { trunk: Material; canopy: MeshStandardMaterial }, tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): { dispose(): void } {
  const kit = createStoneKit(scene, physics, tracker);
  const { site, M, std, canvas, T } = kit;
  const { granite, over, tiles, speckled, words, pane, each, hung, rack, shrubs, white, concrete } = quarterParts(kit);
  type Site = ReturnType<StoneKit['site']>;
  type Sides = Parameters<Site['wing']>[1];

  // ---------------------------------------------------------------- Materials
  const stone = granite('#b1b2ae', 0.3, 'rgba(60,62,62,0.6)'), cream = std(0xcfc8a4, { roughness: 0.7 }), panel = std(0xc6c5bf, { roughness: 0.7 }), slab = std(0xdcdad0, { roughness: 0.7, side: DoubleSide });
  const eave = std(0x30363a, { roughness: 0.6 }), zinc = std(0xbfc0b8, { roughness: 0.6, metalness: 0.2 }), dirt = speckled('#8a7a64', 'rgba(50,38,24,0.2)');
  /** 三館's white wall panels: long courses with thin joints, 4.8 m per image. */
  const board = std(0xffffff, { roughness: 0.55, side: DoubleSide, map: canvas(512, 512, (g) => {
    g.fillStyle = '#e4e6e5'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(90,98,104,${0.02 + rnd(i) * 0.03})`; g.fillRect(rnd(i + 4) * 500, 0, 5 + rnd(i + 8) * 26, 512); }
    g.fillStyle = 'rgba(96,104,110,0.55)';
    for (let k = 0; k < 8; k++) { g.fillRect(0, k * 64, 512, 2); g.fillRect((k % 2 ? 0.25 : 0.75) * 512, k * 64, 2, 64); }
  }, [1 / 4.8, 1 / 4.8]) });
  const teal = std(0x2f9a98, { roughness: 0.12, metalness: 0.45 }), blue = std(0x5f8fae, { roughness: 0.2, metalness: 0.3 }), strut = std(0x9aa0a3, { roughness: 0.4, metalness: 0.5 });
  const shade = std(0x8fa6ad, { transparent: true, opacity: 0.55, roughness: 0.2, side: DoubleSide }), green = std(0x1f6a55, { roughness: 0.5, metalness: 0.2 });
  /** The walk's muted red brick between grey bands, 4.8 m per image. */
  const brick = std(0xffffff, { ...over, map: canvas(512, 512, (g) => {
    g.fillStyle = '#6d5b56'; g.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 16; x++) {
      const k = rnd(x * 41 + y * 7), band = x < 3 || y < 6;
      g.fillStyle = band ? `rgb(${156 + k * 22},${154 + k * 22},${147 + k * 20})` : `rgb(${142 + k * 32},${92 + k * 20},${80 + k * 18})`;
      g.fillRect((x + (y % 2) * 0.5) * 32 + 1, y * 16 + 1, 30, 14); if (y % 2 && x === 15) g.fillRect(-15, y * 16 + 1, 30, 14);
    }
  }) });
  const flags = std(0xffffff, { ...over, map: canvas(256, 256, (g) => {
    g.fillStyle = '#5d5956'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 32; i++) { const k = rnd(i + 2), y = i >> 2; g.fillStyle = `rgb(${146 + k * 26},${134 + k * 24},${126 + k * 24})`; g.fillRect((i % 4) * 64 + (y % 2) * 32 + 1, y * 32 + 1, 62, 30); if (y % 2 && i % 4 === 3) g.fillRect(-31, y * 32 + 1, 62, 30); }
  }) });
  const grid = std(0xffffff, { ...over, map: canvas(256, 256, (g) => {
    g.fillStyle = '#a39c90'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#77736c'; g.fillRect(28, 28, 200, 200); g.fillStyle = '#6b6862'; g.fillRect(40, 40, 176, 176);
  }) });

  // ---------------------------------------------------------------- Builders
  const a = site(DES, '設計一館外觀'), b = site(DES, '設計學院外觀'), c = site(DES, '設計二館外觀'), d = site(DES, '設計三館外觀'), g = site(DES, '設計學院四周');
  const block = (s: Site, w: Wing, sides: Sides, o: Parameters<Site['wing']>[3] = {}): void => s.wing(w, sides, 0, { mat: stone, ...o });
  const creamCap = { cap: cream };
  /** Flat piece of ground, laid square to the buildings; `tile` metres per image. */
  const area = (pts: readonly P[], mat: MeshStandardMaterial, y: number, tile: number): void => { g.add(poly(pts, y, tile), mat, 0, 0, 0, 0, false); };
  const floor = ([u0, v0, u1, v1]: readonly [number, number, number, number], mat: MeshStandardMaterial, y: number, tile: number): void => area([[u0, v0], [u0, v1], [u1, v1], [u1, v0]], mat, y, tile);
  /** Upright prism over an outline. */
  const prism = (s: Site, pts: readonly P[], y0: number, y1: number, mat: MeshStandardMaterial): void => {
    const q = new Shape(); pts.forEach(([u, v], i) => (i ? q.lineTo(u, -v) : q.moveTo(u, -v))); q.closePath();
    s.add(new ExtrudeGeometry(q, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2), mat, 0, y0, 0);
  };
  /** Curved sheet through rows of points [u, y, v]. */
  const sheet = (s: Site, rows: readonly (readonly (readonly [number, number, number])[])[], mat: MeshStandardMaterial): void => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], n = rows[0]!.length;
    rows.forEach((r, i) => r.forEach(([u, y, v], k) => { pos.push(u, y, v); uv.push(u, v); if (i && k) { const q = i * n + k; idx.push(q - n - 1, q - 1, q, q - n - 1, q, q - n); } }));
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); geo.setIndex(idx); geo.computeVertexNormals();
    s.add(geo, mat);
  };
  /** Straight box from p to q, `w` thick. */
  const run = (s: Site, p: P, q: P, y0: number, y1: number, w: number, mat: MeshStandardMaterial, collide = true): void => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), turn = -Math.atan2(q[1] - p[1], q[0] - p[0]), u = (p[0] + q[0]) / 2, v = (p[1] + q[1]) / 2;
    s.add(new BoxGeometry(l, y1 - y0, w), mat, u, (y0 + y1) / 2, v, turn);
    if (collide) s.solid(u, v, l, y1 - y0, w, y0, turn);
  };
  /** Round bar between two points [u, y, v]. */
  const bar = (s: Site, p: readonly [number, number, number], q: readonly [number, number, number], r: number, mat: MeshStandardMaterial): void => {
    const A = new Vector3(...p), D = new Vector3(...q).sub(A), geo = new CylinderGeometry(r, r, D.length(), 8);
    const m = s.add(geo, mat, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2);
    m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), D.normalize());
  };
  /** Ramp along u from height ya at ua to yb at ub, rails both sides. */
  const rampU = (s: Site, ua: number, ub: number, v0: number, v1: number, ya: number, yb: number): void => {
    const L = Math.abs(ub - ua), n = Math.ceil(L / 0.45);
    for (let i = 0; i < n; i++) {
      const u = ua + ((ub - ua) * (i + 0.5)) / n, y = ya + ((yb - ya) * (i + 0.5)) / n;
      s.solid(u, (v0 + v1) / 2, L / n, y, v1 - v0);
    }
    s.add(new BoxGeometry(Math.hypot(L, yb - ya), 0.12, v1 - v0).rotateZ(Math.atan2(yb - ya, ub - ua)), concrete, (ua + ub) / 2, (ya + yb) / 2 - 0.05, (v0 + v1) / 2);
    for (const v of [v0 + 0.06, v1 - 0.06]) {
      const q = new Shape(); q.moveTo(ua, 0); q.lineTo(ua, ya + 0.08); q.lineTo(ub, yb + 0.08); q.lineTo(ub, 0); q.closePath();
      s.add(new ExtrudeGeometry(q, { depth: 0.12, bevelEnabled: false }), concrete, 0, 0, v - 0.06);
      for (let i = 0; i < 4; i++) s.railing([[ua + ((ub - ua) * i) / 4, v], [ua + ((ub - ua) * (i + 1)) / 4, v]], ya + ((yb - ya) * (i + 0.5)) / 4 + 0.05);
    }
  };
  /** Air-conditioners on a wall facing east (+1) or west (−1). */
  const hungU = (s: Site, vs: readonly number[], u: number, out: 1 | -1, seed: number, ys: readonly number[]): void => {
    for (const v of vs) for (const y of ys) {
      if (rnd(v * 5 + y * 11 + seed) < 0.45) continue;
      const w = u + out * T;
      s.box(Math.min(w - out * 0.1, w + out * 0.36), v - 0.45, Math.max(w - out * 0.1, w + out * 0.36), v + 0.45, y, y + 0.66, white);
      s.add(new CylinderGeometry(0.25, 0.25, 0.02, 14).rotateZ(Math.PI / 2), M.dark, w + out * 0.365, y + 0.33, v - 0.1, 0, false);
    }
  };
  /**
   * Gatehouse on a wall facing east (+1) or west (−1): a pale lintel on two piers over a raised porch, five steps down, dark glazed doors behind,
   * the hall's number and name on the lintel. `v0`…`v1` with the piers, `deep` metres out from the wall line u.
   */
  const portal = (s: Site, u: number, out: 1 | -1, v0: number, v1: number, deep: number, no: string, name: string): void => {
    const F = u + out * T, E = u + out * deep, Y = 0.75, mid = (v0 + v1) / 2;
    const span2 = (p: number, q: number, va: number, vb: number, ya: number, yb: number, mat: MeshStandardMaterial, hit = false): void => s.box(Math.min(p, q), va, Math.max(p, q), vb, ya, yb, mat, hit);
    span2(F, E, v0, v1, 0, Y, concrete, true);
    for (let i = 1; i < 5; i++) span2(E, E + out * i * 0.36, v0 + 0.6, v1 - 0.6, 0, Y * (1 - i / 5), concrete, true);
    span2(E, E - out * 0.7, v0, v0 + 0.6, Y, 3.3, panel, true); span2(E, E - out * 0.7, v1 - 0.6, v1, Y, 3.3, panel, true);
    span2(F, E, v0, v1, 3.3, 5.1, panel); span2(F, E + out * 0.08, v0 - 0.08, v1 + 0.08, 5.1, 5.2, M.coping); span2(F, E - out * 0.1, v0 + 0.1, v1 - 0.1, 3.24, 3.3, M.soffit);
    span2(F, F + out * 0.06, mid - 2.5, mid + 2.5, Y, 3.2, M.dark);
    for (let k = 0; k <= 6; k++) span2(F, F + out * 0.14, mid - 2.5 + (k * 5) / 6 - 0.04, mid - 2.5 + (k * 5) / 6 + 0.04, Y, 3.2, M.frame);
    for (const y of [Y, 2.6, 3.12]) span2(F, F + out * 0.14, mid - 2.5, mid + 2.5, y, y + 0.08, M.frame);
    for (const k of [-0.16, 0.16]) span2(F + out * 0.16, F + out * 0.2, mid + k - 0.02, mid + k + 0.02, 1.4, 2.1, M.steel);
    const sign = (w: number, h: number, mat: MeshStandardMaterial, y: number, along: number): void => { s.add(new PlaneGeometry(w, h), mat, E + out * 0.02, y, mid - out * along, (out * Math.PI) / 2, false); };
    sign(1.1, 1.4, words(1.1, 1.4, [[no, 0.98, 0.54]], '#5b5e62'), 4.2, -1.9);
    sign(2.6, 0.95, words(2.6, 0.95, [[name, 0.56, 0.34], ['College of Design', 0.26, 0.8]], '#5b5e62'), 4.2, 0.2);
  };

  // ---------------------------------------------------------------- Openings
  const R1 = pane(2.5, 1.3, 4, 2), R2 = pane(2.1, 5.5, 7.4), R3 = pane(2.1, 9.1, 11), R4 = pane(2.1, 12.7, 14.6);
  /** Rows of windows from `from` to `to`, about `pitch` apart. */
  const rows = (from: number, to: number, pitch: number, ...make: ((s: number) => Opening)[]): Opening[] => span(from, to, pitch, (s) => make.map((m) => m(s)));
  const vent = (y: number) => pane(2.5, y, y + 0.6, 0), low = pane(2.5, 0.8, 3.7, 2);
  /** Open undercroft below a wing. */
  const garage = (s: number, w: number): Opening => ({ s, w, y0: 0, y1: 2.4, fill: [[0, 2.4, 'louvre']] });
  const wide = (from: number, to: number, pitch: number): number[] => span(from, to, pitch, (s) => ({ s } as Opening)).map((o) => o.s);
  const glazed = std(0xd9dcda, { flatShading: true, roughness: 0.4 });
  const pyramid = (s: Site, u: number, v: number, y: number): void => { s.box(u - 2.5, v - 2.5, u + 2.5, v + 2.5, y, y + 0.7, stone); s.add(new ConeGeometry(3.1, 2.3, 4, 1).rotateY(Math.PI / 4), glazed, u, y + 1.85, v); };

  // ---------------------------------------------------------------- 設計一館
  block(a, [-1.5, 70, 19, 85.6, 12.6], {
    w: [...each([3.2], R2, R3), { s: 3.2, w: 1.3, y0: 0, y1: 2.5, fill: [[0, 2.5, 'louvre']] }], n: rows(0.8, 12.4, 3.9, R1, R2, R3), s: rows(0.8, 20, 3.85, R1, R2, R3),
  });
  a.box(-4, 80.4, -1.5 - T, 84.4, 3, 3.1, cream); for (const v of [80.7, 82.4, 84.1]) a.box(-4, v - 0.04, -1.5 - T, v + 0.04, 2.9, 3, M.steel);
  const dot = (y: number) => pane(0.6, y, y + 0.6, 0);
  block(a, [12, 64.9, 25.6, 76, 12.6], { w: [], n: each([3, 4.7, 6.4], dot(4.2), dot(7), dot(9.8)) });
  block(a, [25.6, 60, 39.6, 76, 12.6], { w: each([13], R2, R3), n: each([2.6, 7, 11.4], R1, R2, R3), e: each([2], R3) });
  const lime = std(0x7fae2c), olive = std(0x8d7a2a); // coloured panes in one window
  for (let i = 0; i < 16; i++) a.box(31.5 + (i % 4) * 0.55, 59.76, 32.03 + (i % 4) * 0.55, 59.79, 1.4 + (i >> 2) * 0.63, 2 + (i >> 2) * 0.63, rnd(i + 3) > 0.5 ? lime : olive);
  block(a, [19, 76, 42.1, 108.2, 16.4], {
    n: rows(1, 22.4, 3.8, R4), w: [...rows(0.9, 21.8, 3.7, R2, R3, R4).filter((o) => o.y0 !== 5.5 || o.s < 5.4 || o.s > 19.2), ...each([2.8, 20], R1)], e: [...rows(22.4, 31.6, 3.8, R2, R3, R4), ...rows(0.6, 21, 3.9, R4)],
  });
  block(a, [39.6, 63.8, 52.8, 97.6, 9], {
    n: each([2.8, 8], pane(2.4, 1.4, 4.2, 2), vent(6.2)), e: each([31.6], pane(1.8, 3.6, 6.2), pane(1.8, 7.2, 7.8, 0)), s: [...each([2.8, 7.2], pane(2.8, 3.5, 6.2, 2), pane(2.8, 7.2, 7.8, 0)), garage(5.2, 8.4)],
  });
  block(a, [52.8, 68, 71.1, 92.7, 6.4], {
    n: rows(0.6, 17.8, 4.3, low, vent(4.9)), s: rows(0.6, 17.8, 4.3, low, vent(4.9)),
    e: [...each([3.2, 7.6, 15.6, 19.2, 22.6], low), { s: 11.7, w: 2.6, y0: 0, y1: 3, rails: 1, fill: [[0, 3, 'glass']] }],
  });
  a.box(71.1 + T, 77.4, 73.2, 86, 3.95, 4.08, eave); a.box(71.1 + T, 77.8, 73.4, 81.8, 0, 0.3, concrete, true); a.box(73.4, 78.2, 73.8, 81.4, 0, 0.15, concrete, true);
  a.box(71.1 + T, 81.8, 73, 91.8, 0, 0.12, concrete); a.railing([[73, 82], [73, 91.8]], 0.1); a.box(71.56, 82.4, 71.62, 84.2, 1.6, 2.7, M.steel);
  a.add(new PlaneGeometry(1.7, 1), words(1.7, 1, [['設計一館', 0.3, 0.34], ['視覺傳達設計系', 0.18, 0.72]], '#e9eae6', '#54585a'), 71.64, 2.15, 83.3, Math.PI / 2, false);
  a.box(21, 76.6, 31, 82, 15.7, 18.6, panel); pyramid(a, 31, 87, 15.7); a.box(36, 77, 41, 92, 15.7, 16.95, zinc);
  a.solar(-0.6, 17.6, 71, 85, 11.9); a.units(24, 96, 6, 15.7); a.units(56, 74, 5, 5.7);
  hung(a, wide(0.8, 20, 3.85).map((s) => 19 - s), 85.6, 1, 3, [0.5, 4.7, 8.3]); hung(a, [28.2, 32.6, 37], 60, -1, 5, [0.5, 0.9]); hung(a, [42.6, 47.8], 63.8, -1, 8, [4.8]);
  hungU(a, wide(98.6, 107.4, 3.8), 42.1, 1, 4, [6, 8.2, 11.8]);
  // Green ribbed shed against the north wall.
  a.box(41, 60.8, 48.4, 63.8 - T, 0, 2, green, true); a.add(new CylinderGeometry(1.35, 1.35, 7.4, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), green, 44.7, 2, 62.1);
  a.box(39.2, 59, 40.8, 59.5, 0.7, 2.3, white, true);
  for (let v = 90.4; v < 101.6; v += 0.7) a.box(18.4, v, 18.5, v + 0.1, 5.7, 7.2, M.frame);
  a.box(18.42, 90.2, 18.56, 101.6, 5.6, 7.3, blue);
  portal(a, 19, -1, 90, 102, 4.6, '1', '設計一館'); portal(a, 42.1, 1, 100, 108, 5, '1', '設計一館');
  a.box(14.4, 86.6, 19 - T, 90, 0, 0.75, concrete, true); rampU(a, 14.4, 5.4, 87.2, 89, 0.75, 0.02); a.railing([[18.4, 87.26], [14.4, 87.26]], 0.75);
  a.box(42.1 + T, 98.1, 47.1, 100, 0, 0.75, concrete, true); rampU(a, 47.1, 56.4, 98.2, 99.8, 0.75, 0.02); a.railing([[42.7, 98.26], [47.1, 98.26]], 0.75);

  // ---------------------------------------------------------------- 設計學院: the spine on to 二館, the lecture hall on the west
  block(b, [19, 108.2, 42.1, 138.6, 16.4], { w: rows(0.6, 29.8, 3.65, R2, R3, R4), e: rows(0.6, 29.8, 3.65, R2, R3, R4) });
  block(b, [42.1, 112.7, 46.8, 133.8, 4.9], { n: [], e: each([3, 7.4, 13.4, 17.8], low), s: [] });
  hungU(b, wide(108.8, 138, 3.65), 42.1, 1, 9, [4.95, 8.2, 11.8]); b.units(24, 116, 6, 15.7); b.units(24, 128, 5, 15.7); b.box(36, 110, 41, 126, 15.7, 16.6, zinc);
  {
    // Lecture hall: one flat tiled front to the road, a thin canopy hung from slanting rods over a recessed door; clerestory windows under the deep
    // eaves of the vaulted roof on the north and south.
    const west = (v: number): number => -8.8 + ((v - 108) * 7.6) / 30.4, L = 31.34, H = 12.2, ash = std(0xffffff, { roughness: 0.75, map: canvas(512, 512, (q) => {
      q.fillStyle = '#8f948f'; q.fillRect(0, 0, 512, 512);
      for (let y = 0; y < 32; y++) for (let x = 0; x < 16; x++) { const k = rnd(x * 13 + y * 37); q.fillStyle = `rgb(${156 + k * 14},${161 + k * 14},${156 + k * 14})`; q.fillRect(x * 32 + 1, y * 16 + 1, 31, 15); }
      for (let i = 0; i < 12; i++) { q.fillStyle = 'rgba(60,66,62,0.05)'; q.fillRect(rnd(i + 3) * 490, 0, 8 + rnd(i) * 30, 512); }
      q.fillStyle = 'rgba(70,76,74,0.55)'; q.fillRect(0, 0, 512, 4); q.fillRect(0, 256, 512, 3);
    }, [1 / 3.2, 1 / 3.2]) });
    const ring: P[] = [[west(138.4), 138.4], [west(108), 108], [18, 108], [18, 138.4]];
    const big = pane(3.4, 1.2, 3.4, 1), mid = pane(3, 5, 6.6, 1), clear = pane(4.1, 8.7, 11.2, 1), slot = (y: number) => pane(0.85, y, y + 0.9, 0), front = pane(2.1, 6.4, 8.2, 2), upper = pane(2.1, 9.7, 11.3, 2);
    const N = [5.4, 10.2, 15, 19.8, 24.2], S = [2.7, 7.4, 12.1];
    b.wrap(ring, H, {
      0: [{ s: 16, w: 5.4, y0: 0, y1: 4.2, fill: [[0, 4.2, 'spandrel']] }, front(16), upper(16), ...each([1.6], slot(6.2), slot(9.6)), ...each([29.8], slot(6.2))],
      1: [...each(N, big, mid, clear), ...each([1.6], slot(5.4), slot(9.2))], 3: [...each(S, big, mid, clear), ...each([15.6, 17.6], slot(1.8), slot(5.4), slot(9.2))],
    }, { mat: ash, cap: ash });
    b.solid(8, 123.2, 18, 12, 29); prism(b, ring, H - 0.9, H - 0.8, M.roof);
    for (const s of N) for (const k of [-0.65, 0.65]) if (rnd(s + k * 3) > 0.3) { const u = west(108) + s + k; b.box(u - 0.45, 107.45, u + 0.45, 107.8, 5.05, 5.7, white); b.add(new CylinderGeometry(0.24, 0.24, 0.02, 14).rotateX(Math.PI / 2), M.dark, u - 0.1, 5.38, 107.44, 0, false); }
    hung(b, S.map((s) => 18 - s), 138.4, 1, 4, [4.98]);
    /** On the front: `s` metres from its south end, `o` out from the wall line. */
    const at = (s: number, o: number): P => [west(138.4) - 0.2425 * s - 0.9701 * o, 138.4 - 0.9701 * s + 0.2425 * o], turn = -Math.atan2(-0.9701, -0.2425);
    const strip = (s0: number, s1: number, o0: number, o1: number, y0: number, y1: number, mat: MeshStandardMaterial, hit = false): void => run(b, at(s0, (o0 + o1) / 2), at(s1, (o0 + o1) / 2), y0, y1, o1 - o0, mat, hit);
    // Door: dark frame and glass at the back of the recess, four steps between two plinths, the institute's board on the north side.
    strip(13.35, 18.65, 0, T, 0, 0.6, concrete, true); for (let i = 0; i < 4; i++) strip(14.2, 17.8, T + i * 0.36, T + (i + 1) * 0.36, 0, 0.6 - i * 0.15, concrete, true);
    strip(14.4, 17.6, 0.2, 0.26, 0.6, 4, M.glass); for (const s of [14.4, 15.1, 16, 16.9, 17.6]) strip(s - 0.05, s + 0.05, 0.2, 0.34, 0.6, 4, M.frame);
    for (const y of [0.6, 2.9, 3.45, 3.94]) strip(14.4, 17.6, 0.2, 0.34, y, y + 0.09, M.frame);
    for (const s of [15.88, 16.12]) strip(s - 0.02, s + 0.02, 0.36, 0.41, 1.3, 2.1, M.steel);
    for (const s of [13.7, 18.3]) strip(s - 0.4, s + 0.4, T, T + 0.9, 0, 0.85, concrete, true);
    { const board = std(0x4a3222, { roughness: 0.8 }), [u, v] = at(19.3, T + 0.09); strip(18.95, 19.65, T, T + 0.07, 1.5, 4.1, board); b.add(new PlaneGeometry(0.46, 1.9), words(0.46, 1.9, [['設', 0.17, 0.2], ['計', 0.17, 0.5], ['所', 0.17, 0.8]], '#22211f', '#e9e6db'), u, 2.75, v, turn + Math.PI, false); }
    // Canopy on beams, its rods running back up to the wall.
    const rust = std(0x7d5a3c, { roughness: 0.95 }), pale = std(0xcfc3a4, { roughness: 0.9 });
    strip(3.6, 28.6, T, 2.7, 4.62, 4.78, concrete); strip(3.6, 28.6, 2.62, 2.72, 4.56, 4.84, M.coping);
    for (const s of [25.4, 21.6, 17.9, 14.1, 10.3, 6.5]) {
      strip(s - 0.09, s + 0.09, T, 2.6, 4.36, 4.62, rust);
      const p = at(s, T), q = at(s, 2.5), y = (k: number): number => 8.4 - k * 3.6;
      for (let i = 0; i < 7; i++) { const k0 = i / 7, k1 = (i + 1) / 7, m = (k: number): [number, number, number] => [p[0] + (q[0] - p[0]) * k, y(k), p[1] + (q[1] - p[1]) * k]; bar(b, m(k0), m(k1), 0.075, i % 3 === 1 ? rust : pale); }
    }
    // Vaulted roof, highest halfway along the front.
    const V = Array.from({ length: 17 }, (_, i) => i / 16), rise = (k: number): number => H + 0.1 + 7.2 * k * (1 - k), v = (k: number): number => 106.3 + 33.8 * k;
    const cover = (dy: number, mat: MeshStandardMaterial): void => sheet(b, V.map((k) => [[west(v(k)) - 1.2, rise(k) + dy, v(k)], [18.9, rise(k) + dy, v(k)]] as [number, number, number][]), mat);
    cover(0.24, slab); cover(0, zinc);
    const arc = (u: (k: number) => number): void => sheet(b, V.map((k) => [[u(k), rise(k), v(k)], [u(k), rise(k) + 0.24, v(k)]] as [number, number, number][]), slab);
    arc((k) => west(v(k)) - 1.2); arc(() => 18.9);
    for (const k of [0, 1]) sheet(b, [[[west(v(k)) - 1.2, rise(k), v(k)], [18.9, rise(k), v(k)]], [[west(v(k)) - 1.2, rise(k) + 0.24, v(k)], [18.9, rise(k) + 0.24, v(k)]]], eave);
    const fill = (len: number): ExtrudeGeometry => { // the wall under the vault
      const q = new Shape(); q.moveTo(0, H - 0.4); q.lineTo(len, H - 0.4);
      for (let i = 16; i >= 0; i--) q.lineTo((len * i) / 16, rise((1.7 + (30.4 * (16 - i)) / 16) / 33.8) + 0.02);
      q.closePath(); return new ExtrudeGeometry(q, { depth: 0.4, bevelEnabled: false });
    };
    { const [u, w] = at(0, T); b.add(fill(L), ash, u, 0, w, turn); b.add(fill(30.4), ash, 18.05, 0, 138.4, Math.PI / 2); }
    for (const [list, w, out] of [[N.map((s) => west(108) + s + 2.4), 108, -1], [S.map((s) => 18 - s - 2.35), 138.4, 1]] as const) for (const u of list) { bar(b, [u, 9.4, w + out * T], [u, H + 0.1, w + out * 1.55], 0.07, eave); b.box(u - 0.14, Math.min(w + out * T, w + out * (T + 0.1)), u + 0.14, Math.max(w + out * T, w + out * (T + 0.1)), 8.5, 11.4, eave); }
    { const y = (q: number): number => rise((q - 106.3) / 33.8) + 0.34; bar(b, [-1.6, y(115.6), 115.6], [14.4, y(115.6), 115.6], 0.16, eave); bar(b, [-1.6, y(115.6), 115.6], [-1.6, y(121.8), 121.8], 0.16, eave); }
  }

  // ---------------------------------------------------------------- 設計二館
  block(c, [18.1, 138.6, 42.5, 160.6, 17], { w: [...rows(0.7, 21.4, 3.5, R2, R3, R4), ...each([2.4], R1)], e: [...rows(0.5, 7.4, 3.4, R2, R3), ...rows(0.5, 21.6, 3.5, R4)] }, creamCap);
  block(c, [0.8, 160.6, 42.5, 181.4, 17], { n: rows(0.6, 17, 3.7, R1, R2, R3, R4), w: rows(0.6, 20, 3.8, pane(2.1, 13, 14.8)), e: rows(0.6, 20, 3.8, R4), s: [] }, creamCap);
  block(c, [0.8, 181.4, 21.7, 190.8, 17], { w: each([3], R1, R2, R3, R4), s: rows(0.7, 20.4, 4, R1, R2, R3, R4), e: each([6.6], R1, R2, R3, R4) }, creamCap);
  block(c, [21.7, 181.4, 43.1, 185.5, 17], { s: rows(0.6, 20.8, 4, R1, R2, R3, R4), e: each([2], R2, R3, R4) }, creamCap);
  block(c, [-8, 160.6, 0.8, 176.7, 12.6], { w: rows(0.8, 15.4, 3.6, R1, R2, R3), n: each([2.6, 6.4], R1, R2, R3), s: [] });
  // South-west door: two storeys of tile and windows over an open porch, beside the tall tiled stair with its slit window.
  block(c, [-8, 176.7, -3.3, 179.1, 12.6], { w: [], s: [{ s: 2.2, w: 3.5, y0: 4.4, y1: 11.7, rails: 2, fill: [[4.4, 5.7, 'tile'], [5.7, 7.5, 'glass'], [7.5, 9.2, 'tile'], [9.2, 11, 'glass'], [11, 11.7, 'tile']] }] }, { mat: stone, base: 3.9 });
  c.box(-8 - T, 176.7, -7.3, 179.1 + T, 0, 3.95, stone, true); c.box(-7.3, 176.8, -3.4, 179.1, 3.84, 3.92, M.soffit);
  c.box(-7.3, 176.7, -3.3 - T, 179.1 + T, 0, 0.6, concrete, true); for (let i = 1; i < 4; i++) c.box(-7.6, 179.1 + T, -3.3 - T, 179.1 + T + i * 0.38, 0, 0.6 * (1 - i / 4), concrete, true);
  c.box(-7.2, 176.7 + T, -3.9, 176.7 + T + 0.05, 0.6, 3.8, M.glass); for (let k = 0; k <= 4; k++) { const u = -7.2 + k * 0.825; c.box(u - 0.05, 176.7 + T, u + 0.05, 176.7 + T + 0.14, 0.6, 3.8, M.frame); }
  for (const y of [0.6, 2.8, 3.72]) c.box(-7.2, 176.7 + T, -3.9, 176.7 + T + 0.14, y, y + 0.09, M.frame);
  for (const u of [-5.45, -5.65]) c.box(u - 0.02, 176.7 + T + 0.16, u + 0.02, 176.7 + T + 0.2, 1.3, 2.1, M.steel);
  for (const u of [-7.5, -3.95]) c.railing([[u, 179.3], [u, 180.7]], 0.25);
  const strip = (s: number): Opening => ({ s, w: 0.95, y0: 3.2, y1: 11.8, rails: 9, fill: [[3.2, 11.8, 'glass']] });
  block(c, [-3.3, 176.7, 0.8, 185.1, 12.6], { w: [strip(3)], s: [strip(1.9)] }, { mat: M.tile });
  c.box(-3.3 - T - 0.05, 185.1 + T - 0.5, -2.7, 185.1 + T + 0.06, 0, 12.6, stone); c.box(-3.3 - T - 0.05, 185.1, 0.8, 185.1 + T + 0.06, 0, 2.3, stone); c.box(-3.3 - T - 0.05, 176.7, -3.3 - T, 185.1, 0, 2.3, stone);
  c.box(-0.5, 185.1 + T, 0.3, 185.1 + T + 0.4, 1.35, 2, white); c.add(new CylinderGeometry(0.25, 0.25, 0.02, 14).rotateX(Math.PI / 2), M.dark, -0.2, 1.68, 185.1 + T + 0.41, 0, false);
  const mesh = pane(2.6, 2.3, 5, 2);
  block(c, [42.5, 145.7, 56.6, 181.5, 9], { n: [...each([6.8, 11.2], pane(2.8, 3.5, 6.2, 2), pane(2.8, 7.2, 7.8, 0)), garage(9, 8)], e: each([3.4, 33.6], pane(1.8, 3.5, 6.2)), s: each([2.9, 7.1, 11.3], mesh, vent(6.9)) });
  block(c, [56.6, 152.7, 70.2, 177.5, 6.4], {
    n: each([3.4, 8, 12], low, vent(4.9)), s: each([2.8, 7, 11.2], low, vent(4.9)), e: [...each([2.6, 6.8, 18.6, 22.4], low), ...each([10.8, 14.4], (s) => ({ s, w: 2.6, y0: 0, y1: 3, rails: 1, fill: [[0, 3, 'glass']] }))],
  });
  c.box(70.2 + T, 161.4, 72.4, 170.4, 3.95, 4.08, eave); c.box(70.2 + T, 161.8, 72.8, 168.8, 0, 0.3, concrete, true); c.box(72.8, 162.2, 73.2, 168.4, 0, 0.15, concrete, true);
  c.railing([[72.6, 169], [72.6, 176]], 0.05); c.box(70.2 + T, 168.8, 72.6, 176, 0, 0.1, concrete);
  c.solar(19.4, 28.6, 140, 160, 16.3); c.solar(29.6, 40.6, 140, 160, 16.3); c.solar(3, 40, 171, 181, 16.3); c.solar(3, 20.4, 181.4, 189.6, 16.3); c.solar(3, 19, 163, 169.8, 16.3);
  pyramid(c, 24, 165.2, 16.3); c.box(29.4, 162, 34.4, 167, 16.3, 17.6, blue); c.box(28.9, 161.5, 34.9, 167.5, 16.3, 16.9, stone); c.units(44.5, 152, 5, 8.3); c.units(44.5, 172, 4, 8.3); c.units(58.5, 158, 4, 5.7);
  hung(c, wide(0.7, 20.4, 4).map((s) => 21.7 - s), 190.8, 1, 2, [0.5, 1.4, 5, 8.6, 12.2]); hung(c, wide(0.6, 20.8, 4).map((s) => 43.1 - s), 185.5, 1, 6, [0.4, 0.5, 5, 8.6]); hung(c, [45.3, 49.5, 53.7], 181.5, 1, 7, [2.35, 2.4]);
  hungU(c, wide(139.1, 160, 3.5), 18.1, -1, 5, [8.3, 11.9]); hungU(c, [172, 176], -8, -1, 3, [0.6, 4.9]);
  for (const u of [11.2, 21.2, 31.6, 41]) c.add(new CylinderGeometry(0.07, 0.07, 16, 8), white, u, 8, (u < 21.7 ? 190.8 : 185.5) + T + 0.09);
  portal(c, 42.5, 1, 135, 143, 4.8, '2', '設計二館'); portal(c, 18.1, -1, 145, 154.4, 4.6, '2', '設計二館');
  c.box(42.5 + T, 143, 47.1, 145.2, 0, 0.75, concrete, true); rampU(c, 47.1, 56.4, 143.6, 145.2, 0.75, 0.02); c.railing([[43, 145.14], [47.1, 145.14]], 0.75);
  c.box(13.5, 154.4, 18.1 - T, 157.6, 0, 0.75, concrete, true); rampU(c, 13.5, 4.6, 155.8, 157.5, 0.75, 0.02); c.railing([[17.6, 157.44], [13.5, 157.44]], 0.75);

  // ---------------------------------------------------------------- 設計三館
  {
    const U0 = 110, U1 = 175.6, N = 73, S = 90, FL = [0, 4, 7.4, 10.8, 14.2, 17.6], n = 12, W = (U1 - U0) / n;
    d.box(U0, N, U1, S, 0, 17.6, board, true);
    for (const [v, out] of [[N, -1], [S, 1]] as const) {
      const put = (u0: number, u1: number, from: number, to: number, y0: number, y1: number, mat: MeshStandardMaterial, hit = false): void => d.box(u0, Math.min(v + out * from, v + out * to), u1, Math.max(v + out * from, v + out * to), y0, y1, mat, hit);
      for (let i = 0; i < n; i++) {
        const u0 = U0 + i * W + 0.5, u1 = U0 + (i + 1) * W - 0.5, door = out > 0 && i === 1;
        for (let k = 0; k < 5; k++) {
          const y = FL[k]!, hollow = out > 0 && i === 3 && k > 1;
          const y0 = k ? y + 0.55 : 1.1, y1 = k ? y + 2.7 : 3.2;
          if (door && !k) continue;
          if (hollow) put(u0, u1, 0.005, 0.03, y + 0.1, y + 3.2, M.dark);
          else {
            put(u0, u1, 0.005, 0.05, y0, y1, k ? blue : M.glass); put(u0, u1, 0.04, 0.09, y1 - 0.72, y1 - 0.64, white);
            for (let m = 0; m <= 7; m++) { const u = u0 + ((u1 - u0) * m) / 7; put(u - 0.06, u + 0.06, 0.03, 0.12, y0, y1, white); }
            for (const q of [y0, y1 - 0.09]) put(u0, u1, 0.03, 0.12, q, q + 0.09, white);
          }
          // Sun slats on brackets over the windows.
          if (out > 0) for (let m = 0; m < 4; m++) put(u0 - 0.2, u1 + 0.2, 0.3 + m * 0.28, 0.42 + m * 0.28, y1 + 0.32 - m * 0.05, y1 + 0.36 - m * 0.05, eave);
          else if (k) put(u0, u1, 0.05, 0.5, y1 + 0.2, y1 + 0.25, white);
          if (!k) continue;
          put(u0 - 0.35, u1 + 0.35, 0, 1.25, y - 0.18, y + 0.02, board);
          for (const q of [0.25, 0.5, 0.75, 1]) put(u0 - 0.35, u1 + 0.35, 1.17, 1.21, y + q, y + q + 0.035, M.frame);
          for (let m = 0; m <= 4; m++) { const u = u0 - 0.3 + ((u1 - u0 + 0.6) * m) / 4; put(u - 0.025, u + 0.025, 1.16, 1.22, y, y + 1.05, M.frame); }
          if (rnd(i * 5 + k * 3 + out) > 0.45) { const u = u0 + 0.6 + rnd(i + k * 7) * 2.6; put(u, u + 0.85, 0.35, 0.7, y + 0.04, y + 0.62, white); }
        }
        if (!door && out < 0 && rnd(i + 2) > 0.4) put(u0 + 1.4, u0 + 2.3, 0.1, 0.5, 0.3, 1, white);
      }
      // Piers at the bays, their struts: straight and leaning out on the south, bowed on the north.
      for (let i = 0; i <= n; i++) {
        const u = Math.min(U1 - 0.3, Math.max(U0 + 0.3, U0 + i * W));
        put(u - 0.35, u + 0.35, 0, 0.75, 0, 4, board, true);
        if (out > 0) bar(d, [u, 3.8, S + 0.8], [u, 18.6, S + 4.9], 0.15, strut);
        else d.add(new TubeGeometry(new CatmullRomCurve3([new Vector3(u, 3.9, N - 0.5), new Vector3(u, 8.4, N - 1.9), new Vector3(u, 13.4, N - 2.3), new Vector3(u, 18.1, N - 1.5)]), 10, 0.17, 6), strut);
      }
    }
    // Curved roof: high toward the south; past u 165 only its southern part, a terrace with a plant room behind.
    const R: P[] = [[71, 17.7], [73, 18.7], [76, 19.7], [80, 20.5], [84, 20.8], [88, 20.6], [91, 20]];
    const row = (u: number, q: readonly P[]): [number, number, number][] => q.map(([v, y]) => [u, y, v]);
    sheet(d, [row(U0 - 0.7, R), row(165, R)], slab); sheet(d, [row(165, R.slice(4)), row(U1 + 0.5, R.slice(4))], slab);
    const gable = (u: number, pts: readonly P[]): void => { const q = new Shape(); pts.forEach(([v, y], i) => (i ? q.lineTo(v, y) : q.moveTo(v, y))); q.closePath(); d.add(new ExtrudeGeometry(q, { depth: 0.45, bevelEnabled: false }).rotateY(-Math.PI / 2), board, u, 0, 0); };
    gable(U0 + 0.05, [[N - 0.5, 0], [S + 0.9, 0], [S + 1.7, 4], [S + 4.2, 15.5], [S + 2.6, 18.6], ...[...R].reverse(), [N - 1.4, 14], [N - 0.5, 6]]);
    gable(U1 + 0.45, [[N, 0], [S + 0.9, 0], [S + 1.7, 4], [S + 4.2, 15.5], [S + 2.6, 18.6], ...[...R.slice(4)].reverse(), [84, 18.5], [N, 18.5]]);
    gable(165.2, [[71, 17.6], ...R.slice(0, 5), [84, 17.6]]);
    d.box(166, 73.4, U1, 78.4, 17.6, 20.4, panel); d.box(165.4, N - 0.2, U1, N + 0.05, 17.6, 18.6, board);
    d.box(U0, 90.7, U1, 90.95, 17.4, 20, board);
    // Glass roof over the south struts.
    sheet(d, [row(U0, [[90.9, 19.6], [96.2, 18.3]]), row(U1, [[90.9, 19.6], [96.2, 18.3]])], shade);
    for (let i = 0; i <= 48; i++) { const u = U0 + ((U1 - U0) * i) / 48; bar(d, [u, 19.6, 90.9], [u, 18.3, 96.2], i % 4 ? 0.035 : 0.09, eave); }
    for (let k = 0; k <= 5; k++) d.box(U0, 90.9 + k * 1.06 - 0.05, U1, 90.9 + k * 1.06 + 0.05, 19.5 - k * 0.26, 19.62 - k * 0.26, eave);
    for (const u of [123, 147]) { d.box(u - 3.1, 77.6, u + 3.1, 83, 19.8, 21.4, eave); for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) d.box(u - 2.9 + i * 1.5, 77.9 + k * 1.7, u - 1.6 + i * 1.5, 79.3 + k * 1.7, 21.4, 21.46, blue); }
    d.box(U1 + 0.42, 76, U1 + 0.5, 77.2, 2.6, 3.4, M.glass); d.box(U1 + 0.42, 80, U1 + 0.52, 81.2, 0, 2.3, M.steel);

    // South entrance under its canopy.
    const D0 = U0 + W + 0.5, D1 = U0 + 2 * W - 0.5;
    d.box(D0, S, D1, S + 0.05, 0, 3.2, M.glass); for (let k = 0; k <= 6; k++) { const u = D0 + ((D1 - D0) * k) / 6; d.box(u - 0.05, S, u + 0.05, S + 0.14, 0, 3.2, M.steel); }
    for (const y of [2.3, 3.12]) d.box(D0, S, D1, S + 0.14, y, y + 0.08, M.steel);
    d.box(112.4, S + 1.3, 124, 97.4, 3.75, 3.95, eave); d.box(112.2, S + 1.3, 124.2, 97.6, 3.95, 4.55, board);
    for (const u of [114.6, 121.8]) { d.add(new CylinderGeometry(0.16, 0.16, 3.8, 12), eave, u, 1.9, 96.2); d.solid(u, 96.2, 0.4, 3.8, 0.4); d.box(u - 0.35, 95.85, u + 0.35, 96.55, 0, 0.1, M.dark); }
    for (const u of [112.4, 113.6, 122.8, 124]) { d.add(new CylinderGeometry(0.3, 0.22, 0.5, 10), concrete, u, 0.25, S + 1.5); d.add(new OctahedronGeometry(0.45, 1), M.hedge, u, 0.8, S + 1.5, u); }
    const west = (w: number, h: number, mat: MeshStandardMaterial, y: number, v: number): void => { d.add(new PlaneGeometry(w, h), mat, U0 - 0.43, y, v, -Math.PI / 2, false); };
    west(1, 1.3, words(1, 1.3, [['3', 1, 0.54]], '#3c4044'), 3.1, 88.5); west(2.2, 0.8, words(2.2, 0.8, [['設計三館', 0.56, 0.34], ['College of Design', 0.24, 0.8]], '#3c4044'), 3, 90.2);

    // Round tower: green glass storeys between dark bands with sun-shade rings, white panels round the north.
    const { u: cu, v: cv, r } = TOWER, drum = (rad: number, y0: number, y1: number, mat: MeshStandardMaterial, t0 = 0, t = Math.PI * 2, open = false): void => { d.add(new CylinderGeometry(rad, rad, y1 - y0, 48, 1, open, t0, t), mat, cu, (y0 + y1) / 2, cv); };
    drum(r + 0.15, 0, 1, panel); drum(r, 1, 17.4, teal); drum(r + 0.12, 17.4, 18.8, slab); drum(r - 0.6, 18.8, 19.1, zinc);
    for (const y of [4, 7.4, 10.8, 14.2]) {
      drum(r + 0.06, y - 0.75, y, eave); drum(r + 1.05, y + 0.02, y + 0.07, eave, Math.PI * 1.32, Math.PI * 1.36);
      for (let i = 0; i < 26; i++) { const q = Math.PI * (1.34 + (1.32 * i) / 25); d.add(new BoxGeometry(0.06, 0.34, 1.2).translate(0, 0, r + 0.65), strut, cu, y - 0.15, cv, q, false); }
    }
    for (let i = 0; i < 28; i++) { const q = (i / 28) * Math.PI * 2; d.add(new BoxGeometry(0.06, 16.4, 0.06).translate(0, 0, r + 0.02), eave, cu, 9.2, cv, q, false); }
    for (const y of [2.4, 5.7, 9.1, 12.5, 15.9]) drum(r + 0.03, y, y + 0.05, eave);
    drum(r + 0.2, 0, 17.6, board, Math.PI * 0.72, Math.PI * 0.58);
    for (let k = 0; k < 4; k++) d.solid(cu, cv, r * 1.9, 18, r * 0.82, 0, (k * Math.PI) / 4);
    d.box(107.4, 78.4, U0, 87.6, 0, 17.4, board, true);
    for (const y of [4.6, 8, 11.4, 14.8]) d.box(107.6, 87.6, 109.4, 87.66, y, y + 1.9, blue);
    // Side ramp between white balustrades, a glass lean-to over the door.
    sheet(d, [row(104.6, [[88.6, 4], [93.6, 3.1]]), row(109.6, [[88.6, 4], [93.6, 3.1]])], teal);
    for (const v of [91.2, 93.8]) {
      d.box(97, v - 0.07, 109.4, v + 0.07, 0.95, 1.08, board); d.box(97, v - 0.07, 109.4, v + 0.07, 0, 0.16, board);
      for (let u = 97; u < 109.4; u += 0.5) d.box(u, v - 0.05, u + 0.16, v + 0.05, 0.16, 0.95, board);
      d.solid(103.2, v, 12.4, 1.08, 0.14);
    }
  }

  // ---------------------------------------------------------------- Ground
  // East of 一、二館: the walk's brick reaches in to both gatehouses, a planted lawn between them.
  floor([47.2, 93.9, 80.7, 110.6], brick, 0.066, 4.8); floor([62.6, 110.6, 80.7, 136], brick, 0.066, 4.8); area([[47.2, 136], [47.2, 151.4], [72.4, 151.4], [72.4, 146], [80.7, 146], [80.7, 136]], brick, 0.066, 4.8);
  for (const [v0, v1, u] of [[77.4, 82.2, 71.6], [161.4, 169.2, 70.7]] as const) floor([u, v0, 80.7, v1], flags, 0.066, 2.4);
  area([[72.6, 178.6], [70.6, 195], [80.4, 195], [80.6, 178.6]], brick, 0.066, 4.8);
  const planter = (u0: number, v0: number, u1: number, v1: number, n = 12, s = 0.55): void => { g.box(u0, v0, u1, v1, 0, 0.75, concrete, true); shrubs(g, u0 + 0.25, v0 + 0.25, u1 - 0.25, v1 - 0.25, n, 0.98, s); };
  for (const [u0, v0, u1, v1] of [[60.6, 111.2, 62.4, 114.6], [60.6, 121.4, 62.4, 125], [60.6, 131.4, 62.4, 135], [72.6, 93.6, 76, 95.2], [66, 93.6, 69.4, 95.2], [73.2, 149.6, 76.6, 151.2], [66.6, 150.2, 70, 151.8]] as const) planter(u0, v0, u1, v1);
  for (const [v0, v1] of [[114.6, 121.4], [125, 131.4]] as const) { g.box(61.4, v0, 62, v1, 0, 0.45, concrete, true); shrubs(g, 59.8, v0 + 0.3, 61.2, v1 - 0.3, 14, 0.4, 0.5); }
  g.hedge(49.6, 111.4, 60, 112.2, 0.6); g.hedge(49.6, 134.2, 60, 135, 0.6);
  shrubs(g, 47.8, 114, 48.6, 132.6, 26, 0.35, 0.45); shrubs(g, 72.4, 69, 73.4, 76, 18, 0.7, 0.8);
  // West yards: slab paths from the brick sidewalk to both gatehouses, bicycles, lawns.
  area([[-19.6, 92.6], [-19, 100.6], [-6, 101.4], [12.6, 101.4], [12.6, 90.6], [-6, 91]], flags, 0.066, 2.4);
  area([[-15.4, 146], [-14.6, 153.4], [12.2, 153.8], [12.2, 145.6], [-6, 145.4]], flags, 0.066, 2.4);
  floor([-14.6, 141, 2.4, 144.2], flags, 0.064, 2.4); floor([-14.4, 76.4, -2.6, 84], dirt, 0.062, 2.4);
  area([[-17.6, 119.6], [-17, 127], [-3.2, 126.6], [-5, 119.4]], flags, 0.066, 2.4); // to the lecture hall
  // Paved path from the corner to 二館's south-west door; a strip of grass, hoops and a globe lamp beside it.
  area([[-7.9, 180.6], [-8.6, 195.4], [-3.4, 195.4], [-3.6, 180.6]], M.slab, 0.066, 1.2); floor([-3.4, 191.3, 0.4, 195.2], flags, 0.066, 2.4); floor([-15.2, 167, -9.2, 177.2], dirt, 0.062, 2.4);
  g.box(-3.4, 191.1, 0.8, 191.3, 0, 0.12, concrete); g.box(-3.6, 181.2, -3.45, 191.3, 0, 0.1, concrete);
  for (const [u, v] of [[-3.1, 184], [-8.5, 183], [-8.8, 190]] as const) { g.add(new CylinderGeometry(0.09, 0.09, 0.8, 10), M.dark, u, 0.4, v); g.solid(u, v, 0.2, 0.8, 0.2); }
  // South of 二館: racks, brick beds with grass squares left in them.
  floor([0.4, 191.3, 21.9, 195.2], flags, 0.066, 2.4); floor([21.9, 186, 43.4, 195.2], flags, 0.066, 2.4); floor([43.4, 183.4, 70.6, 187], flags, 0.066, 2.4);
  for (const [u, v] of [[25, 190], [31, 190], [37, 190]] as const) { for (const [p, q, x, y] of [[-1.6, -1.1, 1.6, -1], [-1.6, 1, 1.6, 1.1], [-1.6, -1, -1.5, 1], [1.5, -1, 1.6, 1]] as const) g.box(u + p, v + q, u + x, v + y, 0, 0.12, concrete); floor([u - 1.5, v - 1, u + 1.5, v + 1], M.turf, 0.09, 1); }
  for (const u of [74.4, 76.6, 78.8]) { g.add(new CylinderGeometry(0.42, 0.42, 0.55, 12), concrete, u, 0.28, 194); g.solid(u, 194, 0.7, 0.55, 0.7); }
  for (const [u0, u1, v] of RACKS) rack(g, u0, u1, v);
  // 三館: red tile plaza inside a low white wall, slab panels toward the walk, dark brick by the tower.
  const redTile = tiles(1.2, 1.2, '#b98a72', '#a87a64');
  area([[104.6, 94.2], [103.4, 117.3], [123.2, 110.8], [122.4, 94.2]], redTile, 0.068, 1);
  area([[91.4, 99], [91.4, 118.4], [97.4, 119.2], [103.4, 117.3], [104.2, 99]], grid, 0.066, 2.4);
  area([[90.6, 90], [90.6, 99], [104.4, 99], [104.6, 94.2], [97, 94]], brick, 0.064, 4.8); floor([97, 91.2, 109.6, 93.8], flags, 0.07, 2.4);
  run(g, [97.4, 119.4], [123.4, 111], 0, 0.6, 0.35, board); run(g, [123.4, 111], [122.7, 99], 0, 0.6, 0.35, board);
  for (let k = 0; k < 6; k++) { const u = 99.4 + k * 4.4, v = 118.75 - k * 1.42; g.add(new CylinderGeometry(0.18, 0.18, 2.6, 10), board, u, 1.3, v); g.solid(u, v, 0.36, 2.6, 0.36); }
  area([[122.8, 98.8], [122.8, 100.4], [178, 100.4], [178, 98.8]], dirt, 0.062, 2.4);
  floor([110, 66.9, 176, 70.8], flags, 0.062, 2.4);
  g.hedge(110.6, 71.1, 175, 71.8, 0.75);
  run(g, [177.6, 71], [180.6, 88], 0, 1.05, 0.3, board);

  // ---------------------------------------------------------------- Planting and lamps
  const tone = (hex: number): Material => { const m = tracker.material(mats.canopy.clone()); m.color.setHex(hex); return m; };
  const leaf = tone(0x55833a), light = tone(0x7fa347), autumn = tone(0xa8974a), deep = tone(0x3f6b30);
  const plant = (m: Material, list: readonly (readonly [number, number, number])[]): void => {
    for (const [u, v, s] of list) {
      for (const [geo, q] of [[tree.trunk, mats.trunk], [tree.canopy, m]] as const) g.add(geo.clone(), q, u, 0, v, u * 2 + v).scale.setScalar(s);
      g.solid(u, v, 0.5 * s, 3, 0.5 * s);
    }
  };
  const line = (from: P, to: P, n: number, s: number): [number, number, number][] => Array.from({ length: n }, (_, i) => { const k = n > 1 ? i / (n - 1) : 0; return [from[0] + (to[0] - from[0]) * k + (rnd(i + from[1]) - 0.5), from[1] + (to[1] - from[1]) * k + (rnd(i * 3 + from[0]) - 0.5), s + rnd(i + to[1]) * 0.25]; });
  plant(leaf, [
    ...line([-13, 66], [-12.6, 87.6], 4, 1.25), [-6.6, 72, 1.15], [-6.4, 80, 1.2], ...line([-14.6, 105], [-13.4, 117], 3, 1.25), ...line([-12.8, 130], [-13, 139.4], 2, 1.25), ...line([-12.6, 158], [-12.2, 179.4], 4, 1.3),
    [52.4, 117.4, 1.15], [55.6, 129.4, 1.2], [76, 70.6, 1.25], [77, 88.6, 1.2], [77.2, 157, 1.25], [76.6, 173.4, 1.25], [60, 190.4, 1.05],
    ...line([94.6, 124], [95.4, 188], 10, 1.35), ...line([101, 191.4], [180, 191.4], 12, 1.4), ...line([186, 108], [187.4, 184], 10, 1.35), [94.6, 66, 1.25], [101.6, 67.4, 1.2],
  ]);
  plant(light, [[4.6, 104, 0.8], [0.4, 90.4, 0.8], [-8, 103.6, 0.75], [9, 141.4, 0.9], [6, 159, 0.8], [50, 189.4, 0.9], [67, 189.8, 0.9], ...line([116, 67.4], [170, 67.4], 7, 1.2), [92.6, 95.6, 1]]);
  plant(autumn, [[57.4, 114.4, 1.15], [50.6, 124, 1.1], [57, 122.6, 1.2], ...line([99.6, 187], [172, 187], 9, 1.15)]);
  plant(deep, [[170.6, 121, 2.1], [177.6, 126.4, 2], [175.4, 114.6, 1.85], [168.4, 129, 1.8]]); // the banyans in the field
  /** Areca palm clump: thin ringed stems, arching fronds. */
  const areca = (u: number, v: number, s: number): void => {
    for (let k = 0; k < 3; k++) {
      const p = u + (k - 1) * 0.55 * s, q = v + ((k * 7) % 3 - 1) * 0.35 * s, h = (2 + rnd(u + k) * 0.9) * s;
      g.add(new CylinderGeometry(0.07 * s, 0.1 * s, h, 8), concrete, p, h / 2, q);
      for (let i = 0; i < 7; i++) g.add(new ConeGeometry(0.34 * s, 2.3 * s, 4, 1).scale(1, 1, 0.12).translate(0, 1.15 * s, 0).rotateX(0.55 + (i % 3) * 0.35), M.frond, p, h, q, i * 0.9 + k, false);
    }
    g.solid(u, v, 1.4 * s, 2, 0.8 * s);
  };
  const crimson = std(0x7c1f3a, { roughness: 0.9 });
  for (let u = 125; u < 176; u += 5.6) areca(u, 96.9, 1 + rnd(u) * 0.25);
  for (const [u, v] of [[178.6, 92], [180.6, 95.4], [50.6, 113.6], [53.6, 133]] as const) areca(u, v, 1.25);
  shrubs(g, 123.4, 95.4, 176, 98, 90, 0.5, 0.65);
  for (let i = 0; i < 34; i++) g.add(new ConeGeometry(0.5, 1.1, 6), crimson, 124 + rnd(i) * 52, 0.75, 94.4 + rnd(i + 50) * 1.1, i, false);
  shrubs(g, 0.2, 86.6, 4.6, 87.4, 10, 0.4, 0.5); shrubs(g, -8, 87.6, -2.6, 89, 12, 0.5, 0.55); shrubs(g, 7, 102.6, 17.6, 104, 20, 0.45, 0.5); shrubs(g, 5, 142, 16, 143.4, 20, 0.45, 0.5);
  const globe = (u: number, v: number): void => { g.add(new CylinderGeometry(0.05, 0.07, 3.1, 10), M.dark, u, 1.55, v); g.add(new SphereGeometry(0.25, 12, 8), white, u, 3.3, v, 0, false); g.solid(u, v, 0.2, 3.2, 0.2); };
  for (const [u, v] of [[-4, 90.2], [8, 102.4], [-6, 102.4], [-8, 144.8], [2, 154.8], [-12, 154.4], [-1.4, 193.8]] as const) globe(u, v);
  const post = (u: number, v: number): void => { g.add(new CylinderGeometry(0.06, 0.08, 3.4, 8), M.dark, u, 1.7, v); g.add(new CylinderGeometry(0.34, 0.12, 0.3, 10), M.steel, u, 3.45, v, 0, false); g.add(new CylinderGeometry(0.4, 0.4, 0.05, 12), M.dark, u, 3.65, v, 0, false); g.solid(u, v, 0.2, 3.5, 0.2); };
  for (const [u, v] of [[58, 96.4], [64.4, 118], [64.4, 128], [58, 149.6], [91.6, 97.4], [107, 106]] as const) post(u, v);

  // The old pollarded tree at the corner: thick trunk, sawn limbs, a few tufts of leaves.
  {
    const u = -13, v = 187.4, bark = mats.trunk as MeshStandardMaterial;
    g.add(new CylinderGeometry(0.42, 0.75, 3.4, 9), bark, u, 1.7, v); g.solid(u, v, 1.1, 3.4, 1.1);
    for (let i = 0; i < 8; i++) {
      const q = i * 0.79 + 0.2, l = 1.7 + rnd(i) * 1.3, h = 2.9 + rnd(i + 4) * 1.4, e: [number, number, number] = [u + Math.cos(q) * l, h + 0.9 + rnd(i + 9), v + Math.sin(q) * l];
      bar(g, [u, h - 0.5, v], e, 0.2 - (i % 3) * 0.03, bark); bar(g, e, [e[0] + Math.cos(q + 0.6) * 0.9, e[1] + 0.7, e[2] + Math.sin(q + 0.6) * 0.9], 0.11, bark);
      if (i % 2) g.add(new OctahedronGeometry(0.7, 1).scale(1, 0.6, 1), light, e[0], e[1] + 0.9, e[2], i);
    }
  }

  // ---------------------------------------------------------------- 3R house and the fenced pumps by 一館's north wall
  {
    const steel = std(0x8b9ba5, { roughness: 0.55, metalness: 0.35 }), pale = std(0xb9bec0, { roughness: 0.6 }), red = std(0xa8332c, { roughness: 0.6 });
    const A = -0.9, B = 5.3, F = 66.2, K = 68.7, X = 2.75; // west and east ends, front (north), back, height
    g.box(A, F, B, K, 0.12, X, steel, true); g.box(A + 0.1, F + 0.1, B - 0.1, K - 0.1, 0, 0.12, concrete);
    const rib = (u0: number, u1: number, y0: number, y1: number): void => { for (let u = u0; u < u1 - 0.1; u += 0.3) g.box(u, F - 0.05, u + 0.15, F, y0, y1, steel); };
    rib(A + 0.1, A + 0.5, 0.2, 2.62); rib(1.45, 1.75, 0.2, 2.62); rib(4.35, B - 0.1, 0.2, 2.62); rib(A + 0.5, 4.35, 2.36, 2.62);
    for (let v = F + 0.15; v < K - 0.15; v += 0.3) g.box(B, v, B + 0.05, v + 0.15, 0.2, 2.62, steel);
    for (let u = A + 0.1; u < B - 0.15; u += 0.3) g.box(u, K, u + 0.15, K + 0.05, 0.2, 2.62, steel);
    g.box(A - 0.04, F + 0.06, A, K - 0.06, 0.2, 2.65, pale); // the plain west end
    for (const u of [A, B]) for (const v of [F, K]) g.box(u - 0.07, v - 0.07, u + 0.07, v + 0.07, 0.06, X + 0.02, steel);
    for (const y of [0.1, 2.62]) g.box(A, F - 0.07, B, F, y, y + 0.13, steel);
    // Window wall: three vents propped open over a large pane, three small lights below; a sliding door on the west side.
    const W0 = 1.75, W1 = 4.3, D0 = -0.4, D1 = 1.4, sash = (u0: number, u1: number, y0: number, y1: number): void => {
      g.box(u0, F - 0.04, u1, F - 0.01, y0, y1, M.glass);
      for (const u of [u0, u1]) g.box(u - 0.04, F - 0.11, u + 0.04, F, y0, y1, white); for (const y of [y0, y1]) g.box(u0 - 0.04, F - 0.11, u1 + 0.04, F, y - 0.04, y + 0.04, white);
    };
    sash(W0, W1, 0.78, 1.86); const third = (W1 - W0) / 3;
    for (let i = 0; i < 3; i++) {
      const u0 = W0 + i * third, c = u0 + third / 2; sash(u0, u0 + third, 0.3, 0.78); g.box(u0, F - 0.04, u0 + third, F - 0.01, 1.86, 2.32, M.dark);
      const flap = (w: number, h: number, z: number, m: MeshStandardMaterial): void => { g.add(new BoxGeometry(w, h, 0.04).translate(0, -0.23, z).rotateX(0.75), m, c, 2.33, F - 0.06); };
      flap(third - 0.04, 0.46, 0, white); flap(third - 0.16, 0.34, -0.012, shade);
    }
    g.box(W0 - 0.04, F - 0.11, W1 + 0.04, F, 2.3, 2.38, white);
    sash(D0, (D0 + D1) / 2, 0.2, 2.3); sash((D0 + D1) / 2, D1, 0.2, 2.3); for (const u of [0.05, 0.8]) g.box(u, F - 0.06, u + 0.28, F - 0.05, 1.5, 1.9, white);
    // Dark ribbed awning on brackets.
    g.add(new BoxGeometry(B - A + 0.5, 0.07, 1.5).rotateX(-0.12), eave, (A + B) / 2, 2.86, F - 0.35);
    for (let u = A - 0.2; u < B + 0.2; u += 0.36) g.add(new BoxGeometry(0.07, 0.05, 1.5).rotateX(-0.12), eave, u, 2.91, F - 0.35, 0, false);
    for (const u of [A + 0.2, 1.55, 3.1, B - 0.25]) bar(g, [u, 2.3, F - 0.03], [u, 2.74, F - 0.85], 0.035, eave);
    /** Sticker of a small round monster: body colour, eyes, a bottle or can in its hand. */
    const monster = (body: string, eyes: number, extra: string): MeshStandardMaterial => std(0xffffff, { transparent: true, alphaTest: 0.4, roughness: 0.6, map: canvas(128, 160, (q) => {
      const disc = (x: number, y: number, rx: number, ry: number, col: string): void => { q.fillStyle = col; q.beginPath(); q.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); q.fill(); };
      disc(64, 92, 36, 52, body); disc(44, 146, 12, 10, body); disc(84, 146, 12, 10, body); disc(24, 100, 13, 8, body); disc(104, 84, 13, 8, body);
      q.fillStyle = body; for (const x of [40, 88]) { q.beginPath(); q.moveTo(x - 9, 56); q.lineTo(x, 26); q.lineTo(x + 9, 56); q.fill(); }
      for (let i = 0; i < eyes; i++) { const x = 64 + (i - (eyes - 1) / 2) * 24; disc(x, 72, 10, 10, '#ffffff'); disc(x, 73, 5, 5, '#26222a'); }
      q.strokeStyle = '#4a2430'; q.lineWidth = 4; q.beginPath(); q.arc(64, 92, 13, 0.2, Math.PI - 0.2); q.stroke();
      disc(108, 104, 9, 16, extra);
    }) });
    const pink = monster('#d79ad0', 2, '#5aa7d8'), yellow = monster('#f0cf2e', 1, '#3b8fd0'), lime = monster('#8cc63f', 2, '#7a5cc0'), violet = monster('#7a4fa8', 1, '#58b05a');
    for (const [m, u, y, w] of [[pink, 4.75, 1.35, 0.72], [yellow, 3, 1.18, 0.7], [yellow, 0.9, 1.3, 0.45], [violet, 0.1, 0.65, 0.45], [lime, -0.62, 0.7, 0.42]] as const) g.add(new PlaneGeometry(w, w * 1.25), m, u, y, F - 0.13, Math.PI, false);
    for (const [m, v, y, w] of [[yellow, 66.6, 0.9, 0.42], [lime, 67.1, 1, 0.62], [lime, 67.6, 2.05, 0.4], [yellow, 68.2, 1.45, 0.5]] as const) g.add(new PlaneGeometry(w, w * 1.25), m, A - 0.06, y, v, -Math.PI / 2, false);
    const sign = words(2.5, 0.62, [['3R house', 0.86, 0.52]], '#f3f3ef'); sign.side = DoubleSide;
    for (let i = 0; i < 4; i++) g.add(new PlaneGeometry(2.5, 0.62), sign, A - 1 + i * 0.03, 0.34, 67.7, -Math.PI / 2, false); // cut-out letters standing in the grass
    floor([D0 - 0.2, 62.8, D1 + 0.2, 66], M.slab, 0.067, 1.2);
    // Pumps inside a white picket fence under a small roof, on a rough stone kerb; red pipes run back to the wall.
    const P0 = 7.7, P1 = 10.2, Q0 = 64.8, Q1 = 67;
    g.box(P0 - 0.15, Q0 - 0.15, P1 + 0.15, Q1 + 0.15, 0, 0.14, concrete, true); g.solid((P0 + P1) / 2, (Q0 + Q1) / 2, P1 - P0, 2.1, Q1 - Q0);
    for (let u = P0; u <= P1 + 0.01; u += 0.156) for (const v of [Q0, Q1]) g.box(u - 0.045, v - 0.02, u + 0.045, v + 0.02, 0.2, 1.95, white);
    for (let v = Q0; v <= Q1 + 0.01; v += 0.157) for (const u of [P0, P1]) g.box(u - 0.02, v - 0.045, u + 0.02, v + 0.045, 0.2, 1.95, white);
    for (const y of [0.45, 1.65]) { for (const v of [Q0 + 0.05, Q1 - 0.05]) g.box(P0, v - 0.025, P1, v + 0.025, y, y + 0.08, white); for (const u of [P0 + 0.05, P1 - 0.05]) g.box(u - 0.025, Q0, u + 0.025, Q1, y, y + 0.08, white); }
    for (const u of [P0 + 0.1, P1 - 0.1]) for (const v of [Q0 + 0.1, Q1 - 0.1]) g.box(u - 0.04, v - 0.04, u + 0.04, v + 0.04, 0.1, 2.2, eave);
    g.add(new BoxGeometry(P1 - P0 + 0.5, 0.06, Q1 - Q0 + 0.6).rotateX(0.07), eave, (P0 + P1) / 2, 2.25, (Q0 + Q1) / 2); g.box(P0 - 0.27, Q0 - 0.34, P1 + 0.27, Q0 - 0.28, 2.1, 2.3, cream);
    for (const u of [8.4, 9.4]) { g.add(new CylinderGeometry(0.22, 0.22, 0.8, 12), red, u, 0.6, 65.9); g.add(new CylinderGeometry(0.06, 0.06, 1.5, 8), red, u, 1.2, 66.3); }
    const wall = 70 - T; // 一館's north wall
    bar(g, [9.4, 1.95, 66.3], [9.4, 1.95, wall - 0.08], 0.05, red); bar(g, [9.4, 1.95, wall - 0.08], [5.6, 1.95, wall - 0.08], 0.05, red); bar(g, [5.6, 1.95, wall - 0.08], [5.6, 1.1, wall - 0.08], 0.05, red);
    for (const u of [6.1, 7.3]) { g.box(u - 0.45, wall - 0.4, u + 0.45, wall, 0.75, 1.45, white); g.add(new CylinderGeometry(0.26, 0.26, 0.02, 16).rotateX(Math.PI / 2), M.dark, u + 0.1, 1.1, wall - 0.41, 0, false); }
    g.box(5.4, wall - 0.12, 11.4, wall - 0.04, 0.3, 0.36, M.dark);
    // Two papayas in the corner.
    for (const [u, v, h] of [[10.9, 68.2, 3.9], [10.4, 69, 4.5]] as const) {
      bar(g, [u, 0, v], [u + 0.1, h, v], 0.07, concrete); g.solid(u, v, 0.25, 3, 0.25);
      for (let i = 0; i < 9; i++) { const q = i * 0.7, l = 0.6 + rnd(i + u) * 0.5; bar(g, [u + 0.1, h - 0.1, v], [u + 0.1 + Math.cos(q) * l, h + 0.15, v + Math.sin(q) * l * 0.6], 0.015, M.frond); g.add(new OctahedronGeometry(0.34, 0).scale(1, 0.2, 1), leaf, u + 0.1 + Math.cos(q) * l, h + 0.12, v + Math.sin(q) * l * 0.6, q, false); }
      for (let i = 0; i < 4; i++) g.add(new SphereGeometry(0.1, 8, 6).scale(1, 1.4, 1), green, u + 0.1 + Math.cos(i * 1.6) * 0.13, h - 0.35 - (i % 2) * 0.15, v + Math.sin(i * 1.6) * 0.13, 0, false);
    }
  }

  return kit.finish();
}
