import {
  BoxGeometry, ConeGeometry, CylinderGeometry, OctahedronGeometry, PlaneGeometry, SphereGeometry, TorusGeometry,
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
 * 第二輪（使用者 2026-12-27 六張圖）：兩館中庭改鋪磁磚、一館南側步道與腳踏車樹林、一館東北入口照街景重做、二館東側補上東北入口、鋪面廣場、藤蔓機房、三排車棚。
 *
 * Each is laid out in its own frame: u along its front (roughly east), v toward the south, metres.
 */
const TECH: Frame = { o: [-100.4, -46.6], c: 0.9845, s: 0.1753 };
const ONE: Frame = { o: [-16.2, -62], c: 0.9845, s: 0.1753 };
const TWO: Frame = { o: [80, -88.7], c: 0.9863, s: 0.165 };

const RINGS: readonly { id: number; f: Frame; height: number; levels: number; pts: readonly P[] }[] = [
  { id: 234786928, f: TECH, height: 18.6, levels: 5, pts: [[0, 36.3], [0, 0], [2, 0], [2, -3], [36, -3], [36, 0], [38.8, 0], [38.8, 1], [42.6, 1], [42.6, 18.5], [38.8, 18.5], [38.8, 25], [40.2, 25], [40.2, 32.5], [38.8, 32.5], [38.8, 36.3]] },
  { id: 234786940, f: ONE, height: 12.8, levels: 3, pts: [[0.3, 11.4], [0, 8.6], [0, 0], [61, 0], [61, 1.8], [63.3, 1.8], [63.3, 4], [67.6, 4], [67.6, 13.5], [75.4, 13.5], [75.4, 28.5], [71.8, 30], [71.8, 41.1], [11.8, 41.1], [11.8, 33], [9.4, 33], [9.4, 25.6], [16, 25.6], [16, 11.9]] },
  { id: 234786941, f: TWO, height: 12.8, levels: 3, pts: [[0, 13.5], [0, 0], [49.7, 0], [49.7, 9], [54, 9], [54, 16.1], [65.7, 16.1], [65.7, 33.7], [50, 33.7], [50, 43.2], [83, 43.2], [83, 62], [36.6, 62], [36.6, 55.7], [18.2, 55.7], [18.2, 48.3], [-4.3, 48.3], [-4.3, 28.3], [6, 28.3], [6, 13.5]] },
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

/** Raised or solid things outside the walls that routes go round: 一館's north-east steps and ramp; 二館's steps, ivy-covered plant room and container. */
export const humanitiesBlockers = (): Ring[] => ([[ONE, 67.6, -2.8, 73.6, 13.5], [TWO, 54, 0.6, 57.3, 16.1], [TWO, 76.3, 3.8, 87.2, 17.2], [TWO, 71, 18, 74.2, 24.4]] as const).map(([f, ...w]) => wingRing(f, [...w, 0]));

/** No scattered trees or props here: planted by hand below. */
export function humanitiesClearings(): Ring[] {
  const r = (f: Frame, ...w: number[]): Ring => wingRing(f, [w[0]!, w[1]!, w[2]!, w[3]!, 0]);
  return [
    r(TECH, -5, -7, 47, 38), r(TECH, -15, 5, 0, 66), r(TECH, -8, 36, 47, 66), r(TECH, 40, 38.4, 52, 44),
    r(ONE, -14, 8, 14, 28), r(ONE, -19.4, 27, 12, 60), r(ONE, 10, 40, 80, 61), r(ONE, 0, -8, 82, 0), r(ONE, 60, -4, 80, 46),
    r(TWO, -6, -10, 92, 0), r(TWO, -5, 12, 8, 30), r(TWO, 48, -4, 92, 45), r(TWO, 82, 40, 90, 76), r(TWO, -5, 47, 38, 60), r(TWO, 34, 60, 96, 76),
  ];
}

/** Lines of racks under the trees west of 一館. */
const GROVE_ROWS = [31.2, 35.8, 40.4] as const;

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
  for (const v of GROVE_ROWS) { row(ONE, -16, 6.5, v - 0.9, 1, 0.5, 0.085); row(ONE, -16, 6.5, v + 0.9, -1, 0.4, 0.085); }
  row(TWO, 0, 16, 51.4, -1, 0.5, 0.075);
  row(TWO, 55, 86, 40.3, 1, 0.45, 0.085);
  row(TWO, 68.4, 86, 34.4, 1, 0.4, 0.085);
  row(TWO, 68.4, 86, 36.2, -1, 0.35, 0.085);
  row(TWO, 68.4, 86, 29.3, -1, 0.45, 0.085);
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
  const over = { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 };
  /** Courtyard floor laid square to the building: 30 cm ceramic tiles, a darker border course every eighth. */
  const tiles = (w: number, d: number, a: string, c: string): MeshStandardMaterial => std(0xffffff, { roughness: 0.55, ...over, map: canvas(512, 512, (g) => {
    g.fillStyle = '#8d897f'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 64; i++) {
      const x = i % 8, y = i >> 3;
      g.globalAlpha = 1; g.fillStyle = x === 0 || y === 0 ? c : a; g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
      g.globalAlpha = 0.13 * rnd(i + 2); g.fillStyle = i % 2 ? '#ffffff' : '#4c463c'; g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
    }
    g.globalAlpha = 1;
  }, [w / 2.4, d / 2.4]) });
  const speckled = (ground: string, dots: string): MeshStandardMaterial => std(0xffffff, { roughness: 1, ...over, map: canvas(256, 256, (g) => {
    g.fillStyle = ground; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5000; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.08)' : dots; g.fillRect(rnd(i) * 256, rnd(i + 7000) * 256, 2, 2); }
  }) });
  const earth = speckled('#8a7a64', 'rgba(50,38,24,0.2)'); earth.polygonOffsetFactor = -1; earth.polygonOffsetUnits = -2; // under the slabs where they meet
  const court = speckled('#8f8c88', 'rgba(30,30,30,0.16)');
  const brickwork = std(0xffffff, { ...over, map: canvas(256, 256, (g) => {
    g.fillStyle = '#5d5250'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 64; i++) { const k = rnd(i + 9); g.fillStyle = `rgb(${122 + k * 30},${100 + k * 22},${98 + k * 22})`; g.fillRect((i % 8) * 32 + 1, (i >> 3) * 32 + 1, 30, 30); }
  }) });
  const sheet = std(0xffffff, { roughness: 0.6, metalness: 0.2, map: canvas(64, 64, (g) => { for (let x = 0; x < 64; x++) { const k = 128 + Math.sin((x / 16) * Math.PI) * 30; g.fillStyle = `rgb(${k - 8},${k + 2},${k + 8})`; g.fillRect(x, 0, 1, 64); } }) });
  const amber = std(0xb98a4a, { ...over, polygonOffsetFactor: -6 }), canopyGreen = std(0x2f9c84, { transparent: true, opacity: 0.72, roughness: 0.25 }), bamboo = std(0x8a6a45, { roughness: 0.95 });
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
  /** Glazed double doors at u facing `out` (−1 west, 1 east): posts, a transom rail and pull handles over the glass. */
  const doors = (b: Site, u: number, v0: number, v1: number, y0: number, y1: number, out: 1 | -1 = -1, mat = M.steel): void => {
    const bar = (a: number, c: number, va: number, vb: number, ya: number, yb: number, m = mat): void => b.box(Math.min(u + out * a, u + out * c), va, Math.max(u + out * a, u + out * c), vb, ya, yb, m);
    for (let k = 0; k <= 4; k++) { const v = v0 + ((v1 - v0) * k) / 4; bar(0, 0.1, v - 0.05, v + 0.05, y0, y1); }
    for (const y of [y0, y0 + 2.2, y1 - 0.09]) bar(0, 0.1, v0, v1, y, y + 0.09);
    for (const k of [-0.18, 0.18]) bar(0.12, 0.17, (v0 + v1) / 2 + k - 0.02, (v0 + v1) / 2 + k + 0.02, y0 + 0.75, y0 + 1.35, M.steel);
  };
  /** Steps going down from `height` toward +u, their upper edge at u. */
  const stepsEast = (b: Site, u: number, v0: number, v1: number, height: number, n: number, mat: MeshStandardMaterial): void => {
    for (let i = 1; i < n; i++) b.box(u, v0, u + i * 0.36, v1, 0, height * (1 - i / n), mat, true);
  };
  /** Ramp along v between two heights, a rail on both sides. */
  const rampV = (b: Site, u0: number, u1: number, va: number, vb: number, ya: number, yb: number): void => {
    const L = Math.abs(vb - va), n = Math.ceil(L / 0.45), lo = Math.min(va, vb);
    b.add(new BoxGeometry(u1 - u0, 0.12, Math.hypot(L, yb - ya)).rotateX(-Math.atan2(yb - ya, vb - va) * 1).translate(0, -0.06, 0), concrete, (u0 + u1) / 2, (ya + yb) / 2, (va + vb) / 2);
    for (let i = 0; i < n; i++) {
      const v = va + ((vb - va) * (i + 0.5)) / n, y = ya + ((yb - ya) * (i + 0.5)) / n;
      b.solid((u0 + u1) / 2, v, u1 - u0, y, L / n);
      b.box(u0, lo + (L * i) / n, u0 + 0.12, lo + (L * (i + 1)) / n, 0, (vb > va ? y : ya + ((yb - ya) * (n - i - 0.5)) / n) + 0.1, concrete);
      b.box(u1 - 0.12, lo + (L * i) / n, u1, lo + (L * (i + 1)) / n, 0, (vb > va ? y : ya + ((yb - ya) * (n - i - 0.5)) / n) + 0.1, concrete);
    }
    for (const u of [u0 + 0.06, u1 - 0.06]) for (let i = 0; i < 4; i++) b.railing([[u, va + ((vb - va) * i) / 4], [u, va + ((vb - va) * (i + 1)) / 4]], ya + ((yb - ya) * (i + 0.5)) / 4 + 0.05);
  };
  /** `n` steps going down from height `top` toward −u, their upper edge at u. */
  const stepsWest = (b: Site, u: number, v0: number, v1: number, height: number, n: number, mat: MeshStandardMaterial): void => {
    for (let i = 1; i < n; i++) b.box(u - i * 0.36, v0, u, v1, 0, height * (1 - i / n), mat, true);
  };
  const g = site({ o: [0, 0], c: 1, s: 0 }, '人科、技職鋪面');
  const area = (f: Frame, pts: readonly P[], mat: MeshStandardMaterial, y = 0.065, tile = 1.2): void => { g.add(poly(pts.map(([u, v]) => world(f, u, v)), y, tile), mat, 0, 0, 0, 0, false); };
  const floor = (f: Frame, [u0, v0, u1, v1]: readonly [number, number, number, number], mat: MeshStandardMaterial, y = 0.065): void => area(f, [[u0, v0], [u0, v1], [u1, v1], [u1, v0]], mat, y, mat === M.tar || mat === M.turf ? 1 : 1.2);
  /** A path `w` metres wide along a line, its corners rounded. */
  const path = (f: Frame, line: readonly P[], w: number, mat: MeshStandardMaterial, y: number): void => {
    let q = [...line];
    for (let k = 0; k < 3; k++) q = [q[0]!, ...q.slice(1).flatMap((b, i): P[] => { const a = q[i]!; return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]]; }), q[q.length - 1]!];
    const side = (s: number): P[] => q.map((p, i) => { const a = q[Math.max(0, i - 1)]!, b = q[Math.min(q.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - ((b[1] - a[1]) / l) * s, p[1] + ((b[0] - a[0]) / l) * s]; });
    area(f, [...side(w / 2), ...side(-w / 2).reverse()], mat, y);
  };
  /** Bicycle rack: a line of steel hoops on two rails. */
  const rack = (b: Site, u0: number, u1: number, v: number): void => {
    for (const k of [-0.2, 0.2]) b.box(u0, v + k - 0.025, u1, v + k + 0.025, 0.06, 0.11, white);
    for (let u = u0 + 0.3; u < u1; u += 0.6) b.add(new TorusGeometry(0.24, 0.022, 5, 8, Math.PI), white, u, 0.1, v, 0.5, false);
  };
  const shrubs = (b: Site, u0: number, v0: number, u1: number, v1: number, n: number, y: number, s: number): void => {
    for (let i = 0; i < n; i++) b.add(new OctahedronGeometry(s * (0.7 + rnd(i + u0) * 0.6), 1).scale(1, 0.9, 1), i % 4 ? M.hedge : M.frond, u0 + rnd(i * 3 + v0) * (u1 - u0), y, v0 + rnd(i * 5 + u1) * (v1 - v0), i, false);
  };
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
      n: each([8.5, 10.4, 12.3], pane(1.1, 4.6, 8.6, 2)), s: [],
    }, { coping: false });
    metalRoof(a, hall, white);
    // North-east entrance (使用者 2026-12-27 圖四): a two-storey block between tower and hall, a portal before it, six steps toward the walk, a ramp folded back on itself.
    block([63.3, 4, 67.6, 13.5, 8.6], { e: [pane(3.2, 5.5, 7.4, 1)(4.6)], n: [], s: [] });
    {
      const F = 67.6 + T, Y = 0.9;
      a.box(F, 2.4, 71.6, 13.5 - T, 0, Y, mosaic, true);
      for (const [v0, v1] of [[5.7, 6.6], [10.6, 11.5]] as const) a.box(F, v0, 70, v1, Y, 3.9, grey, true);
      a.box(F, 5.7, 70, 11.5, 3.9, 4.85, grey); a.box(F, 5.55, 70.15, 11.65, 4.85, 5, M.coping); a.box(F, 6.6, 69.9, 10.6, 3.84, 3.9, M.soffit);
      a.box(F, 6.6, F + 0.08, 10.6, Y, 3.84, M.glass); doors(a, F + 0.08, 6.6, 10.6, Y, 3.84, 1, M.frame);
      for (const [v0, v1] of [[4.6, 5.55], [11.65, 12.6]] as const) { a.box(F, v0, F + 0.3, v1, Y, 3.7, white, true); for (let y = 1.05; y < 3.6; y += 0.16) a.box(F + 0.3, v0 + 0.08, F + 0.33, v1 - 0.08, y, y + 0.05, M.coping); }
      a.add(new PlaneGeometry(3.6, 0.42), words(3.6, 0.42, [['人 文 與 科 學 學 院', 0.74, 0.52]], '#33363a'), 70.02, 4.4, 8.6, Math.PI / 2, false);
      stepsEast(a, 71.6, 4.8, 11.3, Y, 6, mosaic);
      a.box(71.6, 11.4, 75.3, 13.5 - T, 0, 1, mosaic, true); // planter at the foot of the hall
      shrubs(a, 71.9, 11.7, 75, 12.8, 26, 1.12, 0.3);
      a.railing([[71.6, 11.35], [73.4, 11.35]], 0.45); a.railing([[71.6, 4.75], [73.4, 4.75]], 0.45);
      rampV(a, 69.8, 71.5, 2.4, -3, Y, 0.45);
      a.box(69.8, -4.6, 73.3, -3, 0, 0.45, concrete, true); a.railing([[69.86, -3], [69.86, -4.54], [73.24, -4.54], [73.24, -3]], 0.45);
      rampV(a, 71.6, 73.3, -3, 2.4, 0.45, 0.02);
      a.railing([[69.8, 2.44], [F + 0.06, 2.44], [F + 0.06, 4.4]], Y);
      // Notice board by the hall's corner.
      for (const v of [13, 14.7]) a.box(77, v, 77.08, v + 0.08, 0, 2.2, M.steel);
      a.box(77, 13, 77.08, 14.78, 0.75, 2.15, M.steel, true);
      a.add(new PlaneGeometry(1.6, 1.3), words(1.6, 1.3, [['人文與科學學院', 0.13, 0.16], ['應用外語系', 0.1, 0.42], ['文化資產維護系', 0.1, 0.6], ['漢學應用研究所', 0.1, 0.78]], '#3a4a56', '#eceeed'), 77.1, 1.45, 13.88, Math.PI / 2, false);
    }
    a.box(50, -3.6, 63.8, -3.3, 0, 0.7, mosaic, true); a.box(63.5, -3.6, 63.8, 1.2, 0, 0.7, mosaic, true); // planted bank at the corner
    for (let i = 0; i < 13; i++) a.add(new OctahedronGeometry(0.4 + rnd(i) * 0.2, 1), M.hedge, 51 + i, 0.3, -2.2 + rnd(i + 5) * 1.2, i);
    a.solar(2, 42, 0.6, 8, H - 0.7); a.solar(52, 60, 9.5, 29, H - 0.7); a.solar(29, 70, 31.4, 40.4, H - 0.7); a.solar(13, 20, 31, 40.4, H - 0.7);
    a.units(18, 12, 5, H - 0.7); a.units(18, 25, 4, H - 0.7);
    hung(a, span(1.4, 45, 5.4, (s) => ({ s } as Opening)).map((o) => o.s), 0, -1, 7);
    hung(a, span(1.2, 45.8, 5.3, (s) => ({ s } as Opening)).map((o) => 71.8 - o.s), 41.1, 1, 2);
  }
  area(ONE, [[10.8, 14.3], [10.8, 23], [-4, 23.4], [-16.4, 24.4], [-16.4, 14.6], [-4, 14.3]], M.slab);
  floor(ONE, [71.6, 2.4, 75.6, 11.4], tiles(1.2, 1.2, '#dedbd2', '#c9ccd0'), 0.07);
  area(ONE, [[75.6, 2.4], [75.6, 12.4], [78, 13], [80.8, 14.4], [80.8, -0.6], [78, 1.4]], brickwork, 0.068);
  /** Courtyards (使用者 2026-12-27): no trees, ceramic tiles wall to wall. */
  const patio = (b: Site, [u0, v0, u1, v1]: readonly [number, number, number, number], y: number, ca: string, cb: string): void => { b.add(new PlaneGeometry(u1 - u0, v1 - v0).rotateX(-Math.PI / 2), tiles(u1 - u0, v1 - v0, ca, cb), (u0 + u1) / 2, y, (v0 + v1) / 2, 0, false); };
  patio(a, [33, 8.6, 50.5, 30], 0.07, '#d6cdbb', '#a88670');
  // South side: a tiled path from the brick sidewalk past 設計一館's corner, a trodden track on through the lawn to the walk.
  path(ONE, [[-22.6, 48], [-6, 48.6], [4, 49.4], [11, 53.4], [17, 57], [25.4, 57.9]], 2.2, M.slab, 0.066);
  path(ONE, [[6, 50.4], [16, 51.4], [22, 54.6], [31, 53.6], [41, 52], [52, 49.4], [62, 47.6], [71, 49.4], [81, 50.6]], 1.15, earth, 0.062);
  path(ONE, [[25, 58], [29, 56.6], [33, 53.4]], 1, earth, 0.06);
  for (let u = 13; u < 71; u += 1.2) if (u < 20 || u > 25.6) a.box(u, 41.1 + T + 0.12, u + 1.1, 41.1 + T + 0.42, 0, 0.05, M.dark); // gutter along the wall
  for (const u of [26.4, 41.8, 57.6]) a.add(new CylinderGeometry(0.06, 0.06, 12, 8), white, u, 6.1, 41.1 + T + 0.08);
  shrubs(a, 26, 42.2, 40, 42.9, 26, 0.35, 0.42); shrubs(a, 44, 42.2, 56, 42.9, 22, 0.35, 0.4); shrubs(a, 60, 42.2, 71, 42.9, 20, 0.35, 0.42);
  shrubs(a, 41, 58, 50, 62.4, 34, 0.6, 0.85); // the tall bushes before 設計一館
  // Seats with planters where the track meets the walk.
  for (const [v0, v1, d] of [[43.4, 48.4, 1], [53, 58, -1]] as const) {
    const end = d > 0 ? v0 : v1;
    a.box(76.2, v0, 76.7, v1, 0, 0.45, M.coping, true);
    a.box(76.7, Math.min(end, end + d * 1.4), 80, Math.max(end, end + d * 1.4), 0, 0.75, concrete, true);
    shrubs(a, 76.9, Math.min(end, end + d * 1.4) + 0.2, 79.8, Math.max(end, end + d * 1.4) - 0.2, 14, 0.95, 0.5);
    const far = d > 0 ? v1 : v0;
    a.box(74.6, Math.min(far, far - d * 1.6), 76.2, Math.max(far, far - d * 1.6), 0, 0.75, concrete, true);
    shrubs(a, 74.8, Math.min(far, far - d * 1.6) + 0.2, 76, Math.max(far, far - d * 1.6) - 0.2, 9, 0.95, 0.5);
  }
  // Breeze-block screen with a lean-to roof before 設計一館, the small container studio beside the path.
  a.box(14.4, 60.2, 14.6, 64.3, 0, 0.4, concrete, true);
  for (let k = 0; k < 10; k++) for (let j = 0; j < 5; j++) { a.box(14.4, 60.2 + k * 0.41, 14.6, 60.28 + k * 0.41, 0.4 + j * 0.36, 0.76 + j * 0.36, white); }
  for (let j = 0; j <= 5; j++) a.box(14.4, 60.2, 14.6, 64.3, 0.38 + j * 0.36, 0.46 + j * 0.36, white);
  a.solid(14.5, 62.2, 0.2, 2.2, 4.1); a.box(14, 59.9, 18, 64.4, 2.6, 2.72, eave);
  a.box(-8, 52.6, 0, 55.6, 0.1, 2.75, sheet, true); a.box(-8.2, 51.7, 0.2, 55.8, 2.75, 2.9, eave); a.box(-8.1, 50.6, 0.1, 52.6, 0, 0.1, M.coping);
  for (let i = 0; i < 4; i++) { a.box(-7.6 + i * 1.9, 52.54, -6 + i * 1.9, 52.6, 0.35, 2.45, M.glass); a.box(-7.72 + i * 1.9, 52.5, -7.6 + i * 1.9, 52.6, 0.25, 2.55, white); }
  a.box(-0.12, 52.5, 0, 52.6, 0.25, 2.55, white); a.box(-7.7, 52.5, 0, 52.6, 2.45, 2.55, white); a.box(-7.7, 52.5, 0, 52.6, 0.25, 0.35, white);
  // Bicycles under the trees: asphalt a kerb round it, lines of hoops between the trunks.
  floor(ONE, [-18.6, 28.4, 8.4, 43.4], M.tar, 0.075);
  for (const [u0, v0, u1, v1] of [[-18.8, 28.2, 8.6, 28.4], [-18.8, 43.4, 8.6, 43.6], [8.4, 28.4, 8.6, 43.4], [-18.8, 28.4, -18.6, 34], [-18.8, 38, -18.6, 43.4]] as const) a.box(u0, v0, u1, v1, 0, 0.16, M.coping);
  floor(ONE, [-22.4, 34, -18.6, 38], M.slab, 0.066);
  for (const v of GROVE_ROWS) { rack(a, -16.6, -5.6, v); rack(a, -4, 7, v); }
  for (let i = 0; i < 5; i++) floor(ONE, [1.4 + i * 1.5, 24.2 + (i % 2) * 0.4, 2.6 + i * 1.5, 25 + (i % 2) * 0.4], M.slab, 0.06);

  // ---------------------------------------------------------------- 人科二館
  const h = site(TWO, '人科二館外觀');
  {
    const block = builder(h, grey), H = 12.8, three = (w: number) => [pane(w, 1.3, 3.1, 2), pane(w, 5.2, 7, 2), pane(w, 9.3, 11, 2)];
    block([0, 0, 49.7, 13.5, H], {
      n: [...each([2.3, 4.6], ...three(1.3)), ...span(6.4, 48.6, 5.2, bay(3.4)), ...span(6.4, 48.6, 3.7, top(2.6))],
      w: each([4, 9.5], ...three(1.7)), s: [...span(1.4, 29, 5.2, bay(3)), ...span(1.4, 48, 4, top())], e: [...each([3.4, 5.8], pane(1.9, 9.4, 11)), lattice(0.35, 5.4, 11, 'louvre')(8.6), pane(1.6, 6, 7.8)(11.6)],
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
    block([81.2, 43.2, 84.4, 53, 13.2], { e: [pane(1.7, 0.9, 3.5)(2.6), pane(1.7, 5.4, 7.2)(2.6), pane(1.7, 9.4, 11.2)(2.6)], n: [], s: [] });
    // East door: landing and steps, a green glass canopy, shrubs and a grating at the foot of the blank wall.
    {
      const F = 84.4 + T;
      h.box(F, 44.4, 86.5, 47.4, 0, 0.9, concrete, true); stepsEast(h, 86.5, 44.7, 47.1, 0.9, 6, concrete);
      for (const v of [44.5, 47.3]) { h.railing([[F, v], [86.5, v]], 0.9); h.railing([[86.5, v], [88.3, v]], 0.45); }
      h.railing([[86.5, 44.5], [86.5, 44.7]], 0.9);
      h.add(new BoxGeometry(2.3, 0.06, 3.4).rotateZ(-0.12), canopyGreen, F + 1.1, 3.85, 45.8); for (const v of [44.3, 45.8, 47.3]) h.add(new BoxGeometry(2.3, 0.08, 0.06).rotateZ(-0.12), M.steel, F + 1.1, 3.78, v);
      h.box(F, 47.6, F + 0.4, 53.4, 0, 0.05, M.dark);
      h.box(83 + T, 53.6, 85.4, 61.6, 0, 0.6, M.hedge, true); shrubs(h, 83.8, 53.8, 85.3, 61.4, 40, 0.65, 0.42);
      h.box(88.4, 49.8, 88.55, 49.95, 0, 2.2, white, true);
    }
    const hall: Wing = [50, 16.1, 65.7, 33.7, 9.8];
    block(hall, { e: span(3, 14.8, 1.25, (s) => slit(s)), n: span(4.8, 14.8, 1.25, (s) => slit(s)), s: [] }, { coping: false });
    metalRoof(h, hall, white);
    // North-east entrance: a low block in the corner, four steps, a ramp along the end wall, a planter under the hall's fins.
    block([49.7, 9, 54, 16.1, 4.9], { e: [{ s: 3.6, w: 4.6, y0: 0, y1: 3.6, rails: 1, fill: [[0, 0.6, 'louvre'], [0.6, 3.6, 'glass']] }], n: [] });
    doors(h, 54 + 0.14, 10.3, 14.9, 0.6, 3.55, 1, M.frame);
    block([49.7, 6.6, 52.4, 9, 4.3], { e: [lattice(1.4, 0.8, 3.7)(1.2)], n: [] });
    h.box(54 + T, 7.4, 56.2, 16.1 - T, 0, 0.6, court, true);
    stepsEast(h, 56.2, 9.6, 15.6, 0.6, 4, concrete);
    for (const v of [9.7, 15.5]) h.railing([[56.2, v], [57.4, v]], 0.3);
    rampV(h, 54.5, 56.2, 7.4, 0.2, 0.6, 0.02);
    block([50.4, 1.4, 53, 5.8, 2], { e: [lattice(1.5, 0.35, 1.5)(1.2), lattice(1.5, 0.35, 1.5)(3.1)], n: [], s: [] }, { coping: false });
    h.box(50.1, 1, 53.9, 6.2, 2.1, 2.2, white);
    h.box(57.6, 14.1, 66, 16.1 - T, 0, 0.6, mosaic, true); shrubs(h, 57.9, 14.4, 65.7, 15.3, 34, 0.7, 0.34);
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
    // Bicycle shed: three lines of flat metal roofs on concrete posts, open toward the road; a red baluster wall on the south, bamboo on the north.
    const roof = (v: number, u0: number, w: number, tilt: number, posts: readonly number[]): void => {
      h.add(new BoxGeometry(87 - u0, 0.07, w).rotateX(tilt), eave, (u0 + 87) / 2, 2.62, v);
      for (const p of posts) {
        h.box(u0, v + p - 0.06, 87, v + p + 0.06, 2.38, 2.5, M.dark);
        for (let u = u0 + 0.6; u <= 86.8; u += 3.2) { h.add(new CylinderGeometry(0.15, 0.15, 2.4, 10), concrete, u, 1.2, v + p); h.box(u - 0.17, v + p - 0.17, u + 0.17, v + p + 0.17, 2.1, 2.4, concrete); h.solid(u, v + p, 0.3, 2.4, 0.3); }
      }
    };
    roof(40.1, 54, 2.7, 0.08, [-0.7]); roof(35.3, 68, 3.8, 0, [-0.55, 0.55]); roof(28.7, 68, 2.7, -0.08, [0.7]);
    rack(h, 54.6, 86.6, 40.7); rack(h, 68.6, 86.6, 35.3); rack(h, 68.6, 86.6, 28.2);
    for (const v of [39, 35, 35.6, 30.2]) for (let u = 82; u < 90.6; u += 0.55) h.add(new CylinderGeometry(0.075, 0.075, 0.55, 8).rotateZ(Math.PI / 2), Math.round((u - 82) / 0.55) % 3 ? M.dark : white, u, 0.14, v, 0, false); // banded wheel stops at the open end
    for (let u = 53; u < 86.5; u += 2.2) {
      h.box(u, 41.75, u + 0.35, 42.1, 0, 1.45, rust);
      for (const y of [0.15, 1.1]) h.box(u, 41.82, u + 2.2, 42.03, y, y + 0.16, rust);
      for (let i = 0; i < 4; i++) h.add(new SphereGeometry(0.2, 8, 6).scale(1, 2, 0.7), rust, u + 0.62 + i * 0.42, 0.7, 41.92, 0, false);
    }
    h.solid(70, 41.92, 34, 1.45, 0.3);
    for (let u = 68; u < 86.6; u += 0.17) h.box(u, 26.72, u + 0.11, 26.78, 0.05, 1.75 + rnd(u) * 0.12, bamboo);
    for (const y of [0.5, 1.4]) h.box(68, 26.78, 86.7, 26.84, y, y + 0.07, bamboo);
    h.solid(77.3, 26.76, 18.7, 1.8, 0.12);
    // Plant room grown over with ivy: bare stone low on the south and east, louvres to the north and west, a steel door and a hydrant box.
    const [I0, J0, I1, J1] = [76.5, 4, 87, 17];
    h.box(I0, J0, I1, J1, 0, 3.8, grey, true);
    h.box(I0 - 0.16, J0 - 0.16, I1 + 0.16, J1 + 0.16, 1.35, 4, ivy); h.box(I0 - 0.16, J0 - 0.16, I0 + 0.4, J1 - 2, 0.05, 1.4, ivy); h.box(I0 + 0.4, J0 - 0.16, I1 - 4, J0 + 0.2, 0.05, 1.4, ivy);
    for (let i = 0; i < 130; i++) { // ragged edges: tufts along the eaves and hanging ends
      const q = rnd(i) * 47, y = i % 2 ? 3.9 + rnd(i + 7) * 0.25 : 1.35 - rnd(i + 3) * 0.35, w = I1 - I0, d = J1 - J0;
      const [u, v] = q < w ? [I0 + q, J0 - 0.12] : q < w + d ? [I1 + 0.12, J0 + q - w] : q < 2 * w + d ? [I1 - (q - w - d), J1 + 0.12] : [I0 - 0.12, J1 - (q - 2 * w - d)];
      if (y < 3 && (u < I0 || v < J0 || (u > I1 && Math.abs(v - 11) < 1.3))) continue; // grown down to the ground there; the door
      h.add(new OctahedronGeometry(i % 2 ? 0.34 + rnd(i + 11) * 0.3 : 0.2 + rnd(i + 11) * 0.14, 1).scale(1, i % 2 ? 0.6 : 1.7, 1), ivy, u, y, v, i, false);
    }
    h.box(I1 + 0.16, 10.1, I1 + 0.24, 11.9, 0, 2.5, grey); h.box(I1 + 0.24, 10.3, I1 + 0.3, 11.7, 0.1, 2.35, white); h.box(I1 + 0.3, 10.98, I1 + 0.32, 11.02, 0.1, 2.35, M.dark);
    h.box(I1 + 0.3, 12.6, I1 + 0.8, 13.4, 0, 1.2, red, true);
    for (const u of [78.4, 80.6, 82.8]) { h.box(u, J0 - 0.24, u + 1.3, J0 - 0.14, 1.9, 2.9, M.dark); for (let y = 2; y < 2.9; y += 0.16) h.box(u, J0 - 0.28, u + 1.3, J0 - 0.22, y, y + 0.05, M.coping); }
    for (let i = 0; i < 14; i++) h.add(new ConeGeometry(0.09, 1.5, 4).translate(0, 0.75, 0).rotateX(0.4 + (i % 3) * 0.25), M.frond, 79.6, 0.05, 3, i * 0.45, false);
    // Grey container beside the stepping slabs.
    h.box(71.2, 18.2, 74, 24.2, 0.1, 2.6, sheet, true); h.box(71.1, 18.1, 74.1, 24.3, 2.6, 2.7, zinc);
  }
  floor(TWO, [-8.5, 14.4, 2, 25.4], M.slab);
  patio(h, [18.2, 13.5, 36.6, 35], 0.07, '#cfd0cb', '#7f8d99');
  floor(TWO, [52, 34.3, 67.4, 41.7], M.tar, 0.075);
  floor(TWO, [67.4, 26.9, 91.4, 41.7], M.tar, 0.075);
  // Forecourt of the north-east entrance: hatched keep-clear bay by the steps, stone slabs on to the road's sidewalk, stepping slabs down to the shed.
  area(TWO, [[54, -1.6], [54, 14.2], [66.4, 14.2], [68.6, 8], [70, 2.6], [70, -3.2]], court, 0.068);
  area(TWO, [[70, -3.2], [70, 2.6], [91.4, 1.4], [91.4, -3.6]], M.slab, 0.066);
  {
    const [u0, v0, u1, v1] = [58, 9.6, 66, 13.9], w = 0.07, line = (p: P, q: P): void => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), n: P = [(-(q[1] - p[1]) / l) * w, ((q[0] - p[0]) / l) * w]; area(TWO, [[p[0] + n[0], p[1] + n[1]], [q[0] + n[0], q[1] + n[1]], [q[0] - n[0], q[1] - n[1]], [p[0] - n[0], p[1] - n[1]]], amber, 0.084); };
    line([u0, v0], [u1, v0]); line([u1, v0], [u1, v1]); line([u1, v1], [u0, v1]); line([u0, v1], [u0, v0]);
    const d = v1 - v0;
    for (let u = u0 + 1.2; u < u1 + d; u += 1.6) { const a0 = Math.max(0, u - u1), a1 = Math.min(d, u - u0); if (a1 > a0) line([u - a0, v0 + a0], [u - a1, v0 + a1]); }
    for (let u = u0 - d + 1.2; u < u1; u += 1.6) { const a0 = Math.max(0, u0 - u), a1 = Math.min(d, u1 - u); if (a1 > a0) line([u + a0, v0 + a0], [u + a1, v0 + a1]); }
  }
  for (let i = 0; i < 17; i++) for (let k = 0; k < 2; k++) { const u = 67.9 + k * 1.15 + rnd(i * 2 + k) * 0.16, v = 7.2 + i * 1.12; if (v > 26) continue; floor(TWO, [u, v, u + 1, v + 0.94], M.slab, 0.066); }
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
  plant(ONE, leaf, [[-9, 33.4, 1.2], [-3.4, 33.8, 1.25], [2.4, 33.4, 1.2], [7, 33.4, 1.1], [-14.6, 33.4, 1.25], [-15, 38.2, 1.2], [-9.4, 38, 1.25], [-3.6, 38.2, 1.2], [2.2, 38, 1.25], [6.8, 38.2, 1.15], [-12, 26.4, 1.2], [6, 26.8, 1.2], ...alongU(4, 60, -4.6, 7.4, 1.25), [16.4, 46.4, 1.75], [36, 46.8, 1.4], [-12.6, 45.9, 1.3], [-3, 45.8, 1.35], [-13, 52.6, 1.35], [-17, 57, 1.25], [4.6, 55.6, 1.25]]);
  plant(ONE, light, [[-6, 26, 1.1], [66.4, -1.4, 1.3], [76, -2.6, 1.35], [68, -7, 1.3], [79, -4.6, 1.15], [78.6, 17.6, 1.2], [78.8, 25.4, 1.15], [76, 34, 1.2], [76.4, 41, 1.1]]);
  plant(ONE, autumn, [[53.6, 52.8, 1.3], [59.6, 51.4, 1.35], [66.8, 53, 1.25], [66.4, 44.8, 1.2], [72.6, 45.6, 1.15], [71.6, 56.4, 1.2]]); // the yellowing trees toward the walk
  plant(TWO, leaf, [...alongU(3, 82, -5.4, 7.2, 1.25), [74, 10.6, 1.35], [70.9, 14.6, 1.2], [76.6, 21.4, 1.35], [82, 22.4, 1.3], [88.4, 21.6, 1.25], [89.4, 7, 1.2], [88.2, 53.6, 1.3], [88.4, 61.6, 1.25]]);
  plant(TWO, light, [[-3, 12, 1], [60, 15, 0.95], [63.8, 15, 1], [71.4, 4.8, 1.2], [66.6, 24.6, 1.05], [6, 56, 1.2], [14, 57, 1.25], [24, 60, 1.2], [31.6, 61.6, 1.15]]);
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
  for (const [u, v] of [[-4, 13.4], [-11, 24.8], [8, 24.8], [77.4, 21], [77, 37], [79, 0]] as const) lamp(ONE, u, v);
  for (const [u, v] of [[-6, 27.6], [2, 54.4], [20, 58.4], [52, -3], [89.6, 25]] as const) lamp(TWO, u, v);
  for (const [u, v] of [[44.2, 20], [44.4, 36.4]] as const) lamp(TECH, u, v);
  // Globe lamps along the south path.
  for (const [u, v] of [[7.6, 46], [-7.6, 46], [-18, 50.8], [30, 51.4]] as const) { a.add(new CylinderGeometry(0.05, 0.07, 3.1, 10), M.dark, u, 1.55, v); a.add(new SphereGeometry(0.25, 12, 8), white, u, 3.3, v, 0, false); a.solid(u, v, 0.2, 3.2, 0.2); }

  return kit.finish();
}
