import {
  BoxGeometry, CylinderGeometry, OctahedronGeometry, PlaneGeometry, CircleGeometry, SphereGeometry, TorusGeometry,
  type BufferGeometry, type Material, type MeshStandardMaterial, type Scene,
} from 'three';
import type { ResourceTracker } from '../core/resources';
import type { RAPIER } from '../physics/physics';
import type { CampusData, Ring } from './campusTypes';
import { YUNTAY_ID } from './customFacades';
import { poly, rnd, type P } from './groundMesh';
import { createStoneKit, ringOf, span, wingRing, world, type Frame, type Opening, type Wing } from './stoneKit';

/**
 * 圖書館（含藝術中心）、雲泰表演廳的直牆，和兩棟四周（使用者 2026-12-26：拆掉施工圍籬，照 Google 街景與俯視圖重做）。兩棟都不開放進入。
 *
 *  - 圖書館：西側四層爬滿藤蔓的矮樓，中間凸出門廊與台階；北側六層量體往東一階一階退；南北向主樓八層、頂上再高一層，南面是淺色樓梯塔、
 *    小方窗格和往東遞降的三塊方樓；東端是藝術中心：整面灰牆夾著凹進去的大片玻璃格，南北各一個藍色雨遮的入口。量體照各層平面圖。
 *  - 雲泰表演廳：灰藍色牆、上下兩層深窗夾深色窗間牆；南面凹入的大門、銀行 ATM 小門廊、咖啡店木平台與坡道，東側停車場。
 *    弧形正面、鼓形屋頂在 buildings/yuntayExterior.ts。
 *  - 周圍：兩棟之間的石磚廣場、大草地兩角的折線矮牆、藝術中心前的圓形拼花、南側停車格與花台、西側門廊前的鋪面。
 */
const LIB: Frame = { o: [-44.06, -166.18], c: 0.97815, s: 0.20791 };
/** Along 雲泰表演廳's south face: u toward the east, v out of the wall. */
const SOUTH: Frame = { o: [70.944, -132.429], c: 0.9724, s: 0.2335 };
const LIBRARY_ID = 167826284, ART_ID = 296668623;

/** Outlines at the ground (map, routing, teleports). */
const LIB_RING: readonly P[] = [[0.6, 55.5], [0.6, 36.6], [-5, 36.6], [-5, 28], [0.6, 28], [0.6, 6.9], [15.2, 6.9], [15.2, 0], [38.4, 0], [38.4, 6.9], [54, 6.9], [54, 14], [56, 14], [56, 53.5], [46, 53.5], [46, 51.5], [24, 51.5], [24, 55.5]];
const ART_RING: readonly P[] = [[56, 55], [56, 14], [64, 14], [64, 20.5], [66, 20.5], [66, 27], [84.6, 27], [84.6, 47], [65, 47], [65, 55]];

export function reshapeLibraryQuarter(campus: CampusData): void {
  for (const [id, pts] of [[LIBRARY_ID, LIB_RING], [ART_ID, ART_RING]] as const) {
    const b = campus.buildings.find((q) => q.id === id);
    if (b) Object.assign(b, { outer: ringOf(LIB, pts), holes: [] });
  }
  const hall = campus.buildings.find((q) => q.id === YUNTAY_ID);
  if (hall) hall.doorless = true;
  // The footpath past 雲泰's north end keeps clear of the new terrace.
  for (const r of campus.roads) for (let i = 0; r.kind === 'walkway' && i + 3 < r.points.length; i += 2) {
    if (Math.hypot(r.points[i]! - 143.76, r.points[i + 1]! + 239.53) < 0.1 && Math.hypot(r.points[i + 2]! - 82.92, r.points[i + 3]! + 230.92) < 0.1) r.points = [...r.points.slice(0, i + 2), 97, -236.6, ...r.points.slice(i + 2)];
  }
}

const floors = (...n: number[]): number[] => n.map((k) => (k - 1) * 4 + 1.2);
const PLAZA: readonly P[] = [[24, -206], [35.4, -206], [37.4, -190], [47, -184.6], [57, -185.6], [55, -174], [55.4, -166], [58.6, -152], [61, -137], [62, -114.5], [35, -114.5], [35, -132], [49.6, -136.6], [44.8, -160], [28, -158], [20, -163], [17.6, -179], [24.6, -186]];
const YARD: readonly P[] = [[79, -134], [90, -138], [114, -144], [117, -126.5], [80, -117.6]];
const DRIVE: readonly P[] = [[139.6, -172], [157.8, -172], [160.8, -155], [159.6, -143], [122, -132.6], [119, -147.4], [139.4, -152.4]];

/** No scattered trees or bike stands here: planted by hand below. */
export function libraryQuarterClearings(): Ring[] {
  return [
    PLAZA.flat(), YARD.flat(), DRIVE.flat(),
    wingRing(LIB, [-16, 4, 88, 74, 0]), wingRing(LIB, [12, -10, 88, 10, 0]), wingRing(LIB, [-20, 62, 50, 74, 0]),
    [35, -201, 50, -201, 57, -184, 36, -186], [62, -236, 84, -236, 84, -220, 70, -224], [100, -238, 128, -232, 126, -222, 104, -222],
  ];
}

export function createLibraryQuarter(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker,
  mats: { trunk: Material; canopy: MeshStandardMaterial }, tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): { dispose(): void } {
  const kit = createStoneKit(scene, physics, tracker);
  const { site, M, std, canvas, T } = kit;
  const font = "'PingFang TC','Noto Sans TC','Microsoft JhengHei',sans-serif";

  const ivy = std(0xffffff, { roughness: 1, map: canvas(512, 512, (g) => {
    g.fillStyle = '#2c4322'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 5200; i++) {
      const k = rnd(i), s = 6 + rnd(i + 9000) * 9;
      g.fillStyle = `rgb(${38 + k * 52},${66 + k * 62},${28 + k * 26})`;
      g.beginPath(); g.ellipse(rnd(i + 3000) * 512, rnd(i + 6000) * 512, s * 0.55, s * 0.42, k * 6, 0, 7); g.fill();
    }
  }, [1 / 4, 1 / 4]) });
  const pale = std(0xffffff, { map: canvas(256, 256, (g) => {
    g.fillStyle = '#c3c5c6'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.12)' : 'rgba(70,72,74,0.1)'; g.fillRect(rnd(i) * 256, rnd(i + 4000) * 256, 2, 3); }
    g.fillStyle = 'rgba(80,82,84,0.45)'; g.fillRect(0, 0, 256, 2); g.fillRect(0, 0, 2, 256);
  }, [1 / 4, 1 / 4]) });
  /** Glass wall in a 1.3 × 1.4 m dark grid (uv are metres). */
  const curtain = std(0xffffff, { roughness: 0.25, metalness: 0.3, map: canvas(256, 256, (g) => {
    g.fillStyle = '#8fa3ad'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4; i++) { g.fillStyle = `rgba(${i % 2 ? 40 : 225},${i % 2 ? 58 : 235},${i % 2 ? 68 : 240},0.22)`; g.fillRect((i % 2) * 128, (i >> 1) * 128, 128, 128); }
    g.fillStyle = '#2b3238';
    for (const k of [0, 128]) { g.fillRect(k, 0, 9, 256); g.fillRect(0, k, 256, 9); }
  }, [1 / 2.6, 1 / 2.8]) });
  const blue = std(0x43617f, { roughness: 0.5 }), wall = std(0x858d97), cap = std(0x4d535b), bronze = std(0x5c4a2e, { roughness: 0.45, metalness: 0.6 }), wood = std(0x6b4f3f), awning = std(0x1f8a80, { roughness: 0.5 });
  /** Raised lettering: a see-through plate with the words on it. */
  const words = (w: number, h: number, lines: readonly (readonly [text: string, size: number, y: number])[], ink: string, ground?: string): MeshStandardMaterial => std(0xffffff, {
    transparent: !ground, alphaTest: ground ? 0 : 0.35, roughness: 0.6,
    map: canvas(1024, Math.round((1024 * h) / w), (g) => {
      const H = (1024 * h) / w;
      if (ground) { g.fillStyle = ground; g.fillRect(0, 0, 1024, H); }
      g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const [text, size, y] of lines) { g.font = `700 ${Math.round(size * H)}px ${font}`; g.fillText(text, 512, y * H, 980); }
    }),
  });

  const grid = (from: number, to: number, pitch: number, ys: readonly number[], w = 1.3, h = 1.2, what: 'glass' | 'shutter' = 'glass'): Opening[] =>
    ys.flatMap((y) => span(from, to, pitch, (s): Opening => ({ s, w, y0: y, y1: y + h, fill: [[y, y + h, what]] })));
  /** The ivy wing: a pair of tall windows below, two rows of small ones above. */
  const pair = (s: number): Opening[] => [-1.35, 1.35].flatMap((k): Opening[] => [
    { s: s + k, w: 1.6, y0: 0.9, y1: 5.7, fill: [[0.9, 3.3, 'glass'], [3.3, 5.7, 'glass']] },
    ...[9, 12.7].map((y): Opening => ({ s: s + k, w: 1.55, y0: y, y1: y + 1.45, fill: [[y, y + 1.45, 'glass']] })),
  ]);
  const tall = (s: number): Opening => ({ s, w: 1.7, y0: 0.9, y1: 5.4, fill: [[0.9, 3.1, 'glass'], [3.1, 5.4, 'glass']] });

  // ---------------------------------------------------------------- 圖書館、藝術中心
  const b = site(LIB, '圖書館外觀');
  {
    const block = (w: Wing, sides: Parameters<typeof b.wing>[1], o: Parameters<typeof b.wing>[3] = {}): void => b.wing(w, sides, 0, o);
    // West: four storeys under ivy.
    block([0.6, 6.9, 24, 55.5, 16.4], { w: [...span(0.6, 18.4, 8.6, pair), ...span(28, 48, 8.6, pair)], n: span(0.4, 14.2, 6.8, pair), s: span(0.8, 22.6, 7.2, pair), e: [] }, { mat: ivy });
    // North block with the main entrance, then the lower steps toward the east.
    block([15.2, 0, 38.4, 21, 24.4], {
      n: [tall(2.6), tall(5.6), { s: 11.6, w: 5.4, y0: 0, y1: 3.5, fill: [[0, 3.5, 'glass']] }, tall(17.6), tall(20.6), ...grid(1, 22.2, 3, floors(3, 4, 5, 6), 1.5, 1.4)],
      w: grid(1, 19, 3.6, floors(5, 6)), e: grid(8, 20, 3.4, floors(4, 5, 6)),
    });
    block([38.4, 6.9, 54, 14, 12.4], { n: [{ s: 3, w: 3.2, y0: 0, y1: 3.1, fill: [[0, 3.1, 'glass']] }, tall(8), tall(11), tall(13.9), ...grid(6, 15, 3, floors(3), 1.5, 1.4)], e: [tall(2), tall(5)] });
    block([38.4, 14, 64, 20.5, 16.4], { n: [tall(18), tall(21), tall(24), ...grid(16.6, 25, 2.8, floors(3), 1.5, 1.4), ...grid(1, 25, 3.2, floors(4), 1.5, 1.4)], e: [tall(2), ...grid(1, 6, 3, floors(3, 4))] });
    block([38.4, 20.5, 66, 28, 24.4], { n: [...grid(1, 27, 3.3, floors(5, 6), 1.5, 1.4)], e: grid(0.6, 6.4, 3, floors(1, 3, 4, 5, 6)) });
    // The long bar: small square windows below, two storeys of larger ones jutting a little over them.
    block([10, 27, 66, 46, 24.4], { s: grid(0.8, 41.6, 3.5, floors(1, 2, 3, 4, 5, 6), 1.3, 1.2, 'shutter'), w: grid(1, 18, 3.6, floors(5, 6)), e: [] });
    block([12, 27, 84.6, 47, 32.4], {
      s: grid(1, 55, 3.2, floors(7, 8), 1.75, 1.6, 'shutter'), n: grid(1, 72, 3.2, floors(7, 8), 1.75, 1.6, 'shutter'), e: grid(1.4, 6, 4, floors(7, 8), 1.4, 1.6), w: grid(1, 19, 3.8, floors(7, 8)),
    }, { base: 24 });
    block([11.8, 27.6, 40, 46, 36.4], { s: [], n: grid(1, 27, 3.4, floors(9)), e: grid(1, 17, 3.6, floors(9)), w: [] }, { base: 32 });
    // Pale stair tower on the south: a column of landing windows, small squares high up.
    block([13, 46, 29, 51.8, 36.8], {
      s: [...grid(1.4, 4.2, 2.8, floors(1, 2, 3, 4, 5, 6, 7, 8), 1.6, 1.4), ...grid(6.8, 14.6, 2.6, floors(7, 8, 9), 1.15, 1), ...grid(1, 5, 2, floors(9), 1.15, 1)], w: [], e: [],
    }, { mat: pale });
    // Three square blocks stepping down toward 藝術中心.
    const small = (n: number) => (from: number, to: number): Opening[] => grid(from, to, 3.3, floors(...Array.from({ length: n }, (_, i) => i + 1)), 1.35, 1.25, 'shutter');
    block([29, 46, 46, 51.5, 20.4], { s: small(5)(0.8, 16.4), e: small(5)(0.8, 5) });
    block([46, 46, 56, 53.5, 16.4], { s: small(4)(0.8, 9.4), e: small(4)(1.6, 7) });
    block([56, 46, 65, 55.4, 12.4], { s: small(3)(0.8, 8.4), e: small(3)(2.2, 9) });
    // 藝術中心: the blank end pier with one strip of windows, and the glass set back beside it.
    const strip = [1.2, 5.2, 9.2, 13.2, 17.2].map((y): Opening => ({ s: 3, w: 1.5, y0: y, y1: y + 3.4, fill: [[y, y + 1.7, 'glass'], [y + 1.7, y + 3.4, 'glass']] }));
    block([78, 27, 84.6, 47, 24.1], { n: [], e: strip, s: [], w: [] }, { coping: false });
    b.box(65.8, 31, 78, 42.5, 0, 24.1, curtain, true);
    for (const [v0, v1] of [[43.6, 46.4], [27.4, 30]] as const) b.box(66, v0, 77.9, v1, 18.6, 20.8, M.stone);
    for (const [face, out] of [[42.5, 1], [31, -1]] as const) { // blue canopy and fin, dark doors, a low landing
      const at = (d: number): number => face + out * d;
      const lay = (u0: number, d0: number, u1: number, d1: number, y0: number, y1: number, m: MeshStandardMaterial, hit = false): void => b.box(u0, Math.min(at(d0), at(d1)), u1, Math.max(at(d0), at(d1)), y0, y1, m, hit);
      lay(70, 0, 77.6, 5.2, 3.9, 4.45, blue);
      lay(77.1, 0, 77.5, 7.4, 0, 7.6, blue, true);
      lay(70.4, 0, 77, 0.08, 0.3, 3.9, M.dark);
      for (let u = 70.6; u < 77; u += 1.25) lay(u, 0.08, u + 1.1, 0.14, 0.4, 2.7, M.glass);
      for (let u = 70.6; u < 77; u += 1.25) lay(u, 0.08, u + 1.1, 0.14, 2.85, 3.8, M.glass);
      lay(69.9, 0, 77.1, 5.4, 0, 0.15, M.plinth, true);
      lay(69.9, 0, 77.1, 5, 0.15, 0.3, M.plinth, true);
    }
    b.add(new PlaneGeometry(4, 1.5), words(4, 1.5, [['藝術中心', 0.5, 0.36], ['ART CENTER', 0.22, 0.8]], '#3a332b'), 81.3, 4.6, 47 + T + 0.03, 0, false);
    b.box(79.6, 26.9 - T - 0.08, 83, 27 - T, 11, 20.5, std(0xb93a2c));
    b.add(new PlaneGeometry(3, 8.6), words(3, 8.6, [['藝', 0.16, 0.16], ['術', 0.16, 0.38], ['展', 0.16, 0.6], ['覽', 0.16, 0.82]], '#f3ead6'), 81.3, 15.75, 26.8 - T, Math.PI, false);
    // Roofs.
    b.solar(43, 83, 28.6, 46, 31.7);
    b.solar(2, 9.4, 9, 54, 15.7);
    b.units(26, 48, 1, 36.1);
    b.units(30, 30, 5, 35.7);
    b.units(18, 4, 6, 23.7);
    b.units(41, 22, 7, 23.7);
    b.box(15, 32, 26, 42, 35.7, 38, pale);
    b.box(32, 8, 37, 14, 23.7, 26, M.stone);

    // Main entrance on the north: steps, deep canopy on two piers, the name over it.
    b.box(22.6, -4.2, 31, -T, 0, 0.15, M.plinth, true);
    b.box(23, -3.8, 30.6, -T, 0.15, 0.3, M.plinth, true);
    b.box(22.8, -4, 30.8, -T, 3.8, 5.1, M.stone);
    b.box(22.7, -4.1, 30.9, -T, 5.1, 5.22, M.coping);
    b.box(22.9, -3.9, 30.7, -T, 3.72, 3.8, M.soffit);
    for (const u of [23.1, 29.5]) b.box(u, -3.8, u + 1, -2.8, 0, 3.8, M.stone, true);
    b.add(new PlaneGeometry(5.4, 1), words(5.4, 1, [['圖書館  LIBRARY', 0.72, 0.5]], '#2f3335'), 26.8, 4.45, -4.04, Math.PI, false);
    for (const [u0, u1] of [[16, 22], [31.6, 37.6]] as const) b.hedge(u0, -2.2, u1, -1.1, 0.7);

    // West porch: two storeys of windows over an open entrance up five steps, ramp on its north side.
    b.wing([-4.6, 28, 0.2, 36.6, 13.6], { w: [2.7, 5.9].flatMap((s) => [6.2, 9.8].map((y): Opening => ({ s, w: 1.7, y0: y, y1: y + 1.6, fill: [[y, y + 1.6, 'glass']] }))), n: [], s: [] }, 0, { base: 4.8 });
    b.box(-4.6 - T, 28 - T, 0.14, 36.6 + T, 4.7, 4.8, M.soffit);
    for (const v of [28 - T, 35.4 + T]) b.box(-4.6 - T, v, -3.4, v + 1.2, 0, 4.7, M.stone, true);
    for (let i = 0; i < 5; i++) b.box(-4.9 + i * 0.36, 29.2 - T, 0.14, 35.4 + T, i * 0.15, (i + 1) * 0.15, M.plinth, true);
    b.box(0, 29.4, 0.1, 35.2, 0.75, 4.7, M.dark);
    for (let v = 29.6; v < 35; v += 1.12) for (const [y0, y1] of [[0.85, 2.9], [3.05, 4.55]] as const) b.box(-0.06, v, 0, v + 0.98, y0, y1, M.glass);
    for (const v of [30.6, 34]) b.railing([[-4.9, v], [-3.3, v]]);
    b.box(-3.2, 19, -1.4, 28 - T, 0, 0.12, M.plinth, true);
    b.add(new BoxGeometry(1.8, 0.1, 8.6).rotateX(-0.075), M.plinth, -2.3, 0.4, 23.4);
    for (const u of [-3.3, -1.3]) b.railing([[u, 19], [u, 27.4]]);
    b.hedge(-0.9, 9, -0.1, 27, 0.6);
    b.hedge(-0.9, 38, -0.1, 54, 0.6);
    // North-west and south edges: hedges along the walls.
    b.hedge(2, 5.2, 13.6, 6.2, 0.8);
    b.hedge(46.4, 5.2, 53.4, 6.1, 0.8);

    // South: grey retaining wall with a ramp and red-leaved planting behind it.
    const redLeaf = std(0x9c3040, { roughness: 1 });
    b.box(14, 57.8, 54, 58.1, 0, 1, M.coping, true);
    b.box(14, 56.6, 54, 57.8, 0, 0.6, M.plinth, true);
    for (let i = 0; i < 46; i++) b.add(new OctahedronGeometry(0.5 + rnd(i) * 0.35, 1).scale(1.1, 0.9, 0.8), i % 3 ? redLeaf : M.hedge, 14.6 + i * 0.86, 0.95 + rnd(i + 50) * 0.25, 57.2, i);
    b.hedge(55, 56.4, 64.6, 57.3, 0.7);
    b.railing([[24.6, 56.2], [54, 56.2]]);
    b.add(new PlaneGeometry(2.6, 1), words(2.6, 1, [['易習堂', 0.8, 0.5]], '#f4f4f0'), 11, 0.8, 57.2, 0, false);
    for (const u of [10, 12]) b.box(u, 57.1, u + 0.06, 57.16, 0, 0.6, M.steel);
  }

  // ---------------------------------------------------------------- 雲泰表演廳: the straight walls
  const w = site({ o: [0, 0], c: 1, s: 0 }, '雲泰表演廳直牆');
  {
    const H = 8.2, o = { mat: wall, cap };
    /** Two storeys of deep windows with a dark panel between them. */
    const deep = (s: number): Opening => ({ s, w: 1.9, y0: 0.7, y1: 6.9, fill: [[0.7, 3.3, 'glass'], [3.3, 4.9, 'spandrel'], [4.9, 6.9, 'glass']] });
    const slim = (s: number): Opening => ({ s, w: 0.85, y0: 1.2, y1: 3.7, fill: [[1.2, 3.7, 'glass']] });
    const walls: readonly (readonly [P, P, readonly Opening[]])[] = [
      // North end, east side (beside the A門 portal), then the lower plant wing.
      [[107.033, -217.71], [125.994, -222.262], [{ s: 6, w: 1.5, y0: 3, y1: 7, fill: [[3, 7, 'glass']] }, slim(9), slim(10.6)]],
      [[125.994, -222.262], [128.212, -213.025], [slim(3), slim(6)]],
      [[128.212, -213.025], [131.615, -213.842], []],
      [[131.615, -213.842], [133.95, -204.118], []],
      [[133.95, -204.118], [130.546, -203.301], []],
      [[130.546, -203.301], [137.666, -173.644], span(1, 29.6, 3.7, deep)],
      [[137.666, -173.644], [134.263, -172.827], []],
      [[134.263, -172.827], [139.049, -152.893], [slim(8), slim(10.4), ...span(13, 19.6, 1.9, slim)]],
      [[139.049, -152.893], [114.74, -147.057], span(1, 24, 2.7, slim)],
      [[114.74, -147.057], [115.557, -143.654], []],
      // South: the café's row of deep windows, the recess with the main doors, the bank's corner.
      [[115.557, -143.654], [88.33, -137.117], span(0.8, 26, 3.9, deep)],
      [[80.182, -134.647], [70.944, -132.429], [{ s: 2.6, w: 2, y0: 4.6, y1: 6.9, fill: [[4.6, 6.9, 'glass']] }]],
      [[70.944, -132.429], [68.727, -141.667], [deep(3), deep(6.6)]],
      [[69.115, -144.331], [67.248, -152.11], [slim(2.4), slim(5.4)]],
      // The short returns behind the doorway and at the two ends of the curved front.
      [[88.33, -137.117], [88.447, -136.631], []], [[88.447, -136.631], [86.502, -136.164], []], [[86.502, -136.164], [86.736, -135.192], []],
      [[86.736, -135.192], [80.415, -133.674], []], [[80.415, -133.674], [80.182, -134.647], []], [[68.727, -141.667], [70.185, -142.017], []],
      [[70.185, -142.017], [69.602, -144.448], []], [[69.602, -144.448], [69.115, -144.331], []],
      [[67.248, -152.11], [63.668, -151.251], []], [[104.762, -219.736], [106.449, -220.141], []], [[106.449, -220.141], [107.033, -217.71], []],
    ];
    for (const [a, c, holes] of walls) w.skin(a, c, H, holes, T, true, T, o);
  }
  {
    const s = site(SOUTH, '雲泰表演廳南面');
    // Main doors in a deep square frame, four steps up.
    for (const [u0, u1] of [[8.4, 9.8], [15.8, 17.2]] as const) s.box(u0, 0.4, u1, 4.6, 0, 6, wall, true);
    s.box(8.4, 0.4, 17.2, 4.6, 4.4, 6, wall);
    s.box(8.3, 0.3, 17.3, 4.75, 6, 6.2, cap);
    for (let i = 0; i < 14; i++) s.box(9.8 + i * 0.43, 1.2, 9.98 + i * 0.43, 4.4, 4.32, 4.4, M.white);
    for (let i = 0; i < 4; i++) s.box(9.8, 1, 15.8, 4.4 - i * 0.36, i * 0.15, (i + 1) * 0.15, M.plinth, true);
    s.box(9.8, 1, 15.8, 1.5, 0.6, 4.4, M.dark, true);
    for (let k = 0; k < 6; k++) for (const [y0, y1] of [[0.7, 2.9], [3.05, 4.25]] as const) s.box(9.95 + k * 0.97, 1.5, 10.82 + k * 0.97, 1.56, y0, y1, M.glass);
    // 臺灣銀行 ATM: a small glazed porch with a green awning, up its own steps.
    s.box(4.4, 0.4, 7.8, 2, 0, 0.75, M.plinth, true);
    for (let i = 0; i < 4; i++) s.box(4.6, 2, 6.8, 3.6 - i * 0.4, i * 0.15, (i + 1) * 0.15, i % 2 ? awning : M.plinth, true);
    s.box(4.5, 0.46, 7.7, 1.9, 0.75, 3, M.glass, true);
    s.add(new CylinderGeometry(1.1, 1.1, 4.4, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).scale(1, 0.45, 1.5), awning, 6.1, 3.02, 0.9);
    s.add(new PlaneGeometry(3, 0.62), words(3, 0.62, [['臺灣銀行  自動櫃員機', 0.62, 0.52]], '#ffffff', '#23407a'), 6.1, 3.95, 0.52, 0, false);
    s.railing([[4.5, 2.1], [4.5, 3.7]]);
    s.railing([[6.9, 2.1], [6.9, 3.7]]);
    // Café: timber terrace along the windows, a ramp with white walls up to it.
    s.box(21, 0, 45, 5.4, 0, 0.45, wood, true);
    for (let v = 0.6; v < 5.4; v += 0.6) s.box(21, v, 45, v + 0.03, 0.45, 0.458, M.dark);
    s.box(17.6, 5.4, 34, 5.65, 0, 1.15, M.white, true);
    s.box(17.6, 7.3, 34, 7.55, 0, 0.95, M.white, true);
    s.add(new BoxGeometry(16.4, 0.1, 1.7).rotateZ(-0.027), M.plinth, 25.8, 0.22, 6.5);
    s.add(new PlaneGeometry(3.6, 0.7), words(3.6, 0.7, [['Louisa Coffee', 0.72, 0.52]], '#ffffff', '#33302c'), 24.6, 4.1, 0.03, 0, false);
    for (const u of [27, 32, 37, 42]) { // tables with stools
      s.add(new CylinderGeometry(0.45, 0.45, 0.05, 16), M.white, u, 1.2, 3.4);
      s.add(new CylinderGeometry(0.04, 0.16, 0.74, 8), M.dark, u, 0.82, 3.4);
      s.solid(u, 3.4, 0.6, 0.8, 0.6, 0.45);
      for (const k of [-0.8, 0.8]) s.box(u + k - 0.2, 3.2, u + k + 0.2, 3.6, 0.45, 0.9, M.dark);
    }
    s.hedge(0, 1, 3.6, 2, 0.6);
    s.hedge(-2.4, -8, -1.2, 0, 0.6);
  }

  // ---------------------------------------------------------------- Ground (world axes)
  const g = site({ o: [0, 0], c: 1, s: 0 }, '圖書館與雲泰周圍');
  const PAVE = 0.075;
  const lay = (pts: readonly P[], m: MeshStandardMaterial, y = PAVE, tile = 1.2): void => { g.add(poly(pts, y, tile), m, 0, 0, 0, 0, false); };
  const floor = (f: Frame, [u0, v0, u1, v1]: readonly [number, number, number, number], m = M.slab, y = PAVE + 0.005): void => lay([world(f, u0, v0), world(f, u1, v0), world(f, u1, v1), world(f, u0, v1)], m, y);
  const red = (a: P, c: P, wide = 0.55): void => {
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]), nx = (-(c[1] - a[1]) / l) * wide / 2, nz = ((c[0] - a[0]) / l) * wide / 2;
    lay([[a[0] + nx, a[1] + nz], [c[0] + nx, c[1] + nz], [c[0] - nx, c[1] - nz], [a[0] - nx, a[1] - nz]], M.red, PAVE + 0.012, 1.1);
  };
  lay(PLAZA, M.slab);
  lay(YARD, M.slab);
  floor(LIB, [20.4, -9, 47, 7]); // before the main entrance and the end of the covered walk
  floor(LIB, [54, 8, 90, 27.2]);
  floor(LIB, [-13, 27, 0.6, 38]);
  floor(LIB, [-13, 18.6, -1, 27]);
  floor(LIB, [65, 46.5, 88, 60]);
  for (const v of [10.5, 17.5, 24.5]) red(world(LIB, 66 + v * 0.3, v), world(LIB, 90, v));
  for (const u of [74, 81, 88]) red(world(LIB, u, 6), world(LIB, u, 26));
  red(world(LIB, -13, 32.4), world(LIB, -5.2, 32.4));
  // Round mosaic before 藝術中心.
  {
    const [x, z] = [48.6, -122.8];
    const tex = canvas(1024, 1024, (q) => {
      const disc = (r: number, c: string): void => { q.fillStyle = c; q.beginPath(); q.arc(512, 512, r, 0, 7); q.fill(); };
      disc(512, '#d9d3c6');
      q.lineWidth = 10;
      for (let i = 0; i < 16; i++) { const t = (i / 16) * Math.PI * 2; q.strokeStyle = i % 2 ? '#b9776a' : '#cbbfae'; q.beginPath(); q.arc(512 + Math.cos(t) * 435, 512 + Math.sin(t) * 435, 40, t, t + 5); q.stroke(); }
      disc(356, '#7c776c'); disc(338, '#a9b4bb');
      q.strokeStyle = '#7c776c'; q.lineWidth = 30;
      for (let i = 0; i < 6; i++) {
        const t = (i / 6) * Math.PI * 2, at = (r: number, a: number): [number, number] => [512 + Math.cos(a) * r, 512 + Math.sin(a) * r];
        q.beginPath(); q.moveTo(...at(150, t)); q.lineTo(...at(150, t + Math.PI / 3)); q.stroke();
        q.beginPath(); q.moveTo(...at(150, t)); q.lineTo(...at(245, t)); q.lineTo(...at(338, t - 0.26)); q.moveTo(...at(245, t)); q.lineTo(...at(338, t + 0.26)); q.stroke();
      }
    });
    g.add(new CircleGeometry(5.2, 56).rotateX(-Math.PI / 2), std(0xffffff, { map: tex, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }), x, PAVE + 0.02, z, 0, false);
  }
  // Low stone walls stepping round two corners of the big lawn, a block at each end.
  for (const line of [
    [[36.6, -200], [38.3, -190.4], [46, -191.8], [47, -186.2], [53.2, -187.3]],
    [[65.4, -230.8], [73, -232.2], [74, -226.4], [80, -227.5], [80.9, -222.6]],
  ] as const) {
    line.slice(1).forEach((q, i) => {
      const p = line[i]!, l = Math.hypot(q[0] - p[0], q[1] - p[1]), turn = -Math.atan2(q[1] - p[1], q[0] - p[0]), x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2;
      g.add(new BoxGeometry(l + 0.6, 0.72, 0.6), M.stone, x, 0.36, z, turn);
      g.add(new BoxGeometry(l + 0.7, 0.1, 0.72), M.coping, x, 0.76, z, turn);
      g.solid(x, z, l + 0.6, 0.8, 0.6, 0, turn);
    });
    for (const [x, z] of [line[0], line[line.length - 1]!] as const) { g.add(new BoxGeometry(1.2, 1, 1.2), M.plinth, x, 0.5, z, 0.17); g.solid(x, z, 1.2, 1, 1.2, 0, 0.17); }
  }
  // Flower boxes and signs before 藝術中心's north door; bronze figures, a poster stand and a stone on its south side.
  for (const u of [57.4, 61, 64.6]) {
    b.box(u, 9.6, u + 3, 11, 0, 0.6, M.plinth, true);
    for (let i = 0; i < 22; i++) b.add(new OctahedronGeometry(0.18 + rnd(i + u) * 0.1), i % 3 ? M.ixora : M.hedge, u + 0.25 + rnd(i + u * 3) * 2.5, 0.72, 9.85 + rnd(i + u * 5) * 0.9, i, false);
  }
  for (const [u, v, turn] of [[66, 24, Math.PI], [86.6, 50, 0]] as const) {
    b.add(new BoxGeometry(1.5, 2.2, 0.1), M.dark, u, 1.35, v, turn);
    b.add(new PlaneGeometry(1.3, 1.95), words(1.3, 1.95, [['藝文活動', 0.14, 0.2], ['展覽．講座．音樂', 0.07, 0.4], ['ART CENTER', 0.09, 0.85]], '#f5efe2', '#2f6470'), u, 1.38, v + 0.06 * Math.cos(turn), turn, false);
    b.solid(u, v, 1.5, 2.4, 0.2);
  }
  b.box(79, 49, 84, 51.4, 0, 0.14, M.hedge);
  [[80.2, 0.62], [81.4, 0.8], [82.6, 0.55]].forEach(([u, r], i) => {
    b.add(new OctahedronGeometry(r!, 1).scale(1.15, 0.9, 0.8), bronze, u!, 0.55, 50.2, i);
    b.add(new SphereGeometry(0.24, 10, 8), bronze, u! + 0.2, 0.55 + r! * 0.85, 50.3);
    b.solid(u!, 50.2, 0.9, 1.1, 0.8);
  });
  b.box(60.6, 60.2, 61.6, 61.2, 0, 2.1, M.stone, true);
  b.box(62.8, 63.4, 65.6, 64, 0.35, 0.5, M.coping, true);
  // South car park: one row of bays facing the retaining wall, its aisle out to the west road.
  {
    const BAY = 2.6, U0 = 16, N = 13, V0 = 60, V1 = 65;
    const asphalt = (r: readonly [number, number, number, number]): void => floor(LIB, r, M.asphalt, 0.07);
    asphalt([U0, V0, U0 + N * BAY, V1]);
    asphalt([-19.4, V1, U0 + N * BAY, V1 + 5.6]);
    for (let i = 0; i <= N; i++) floor(LIB, [U0 + i * BAY - 0.05, V0 + 0.1, U0 + i * BAY + 0.05, V1], M.line, 0.09);
    floor(LIB, [U0 + 0.3, V0 + 0.3, U0 + BAY - 0.3, V1 - 0.4], std(0x3f74b8, { polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 }), 0.088);
    for (const [u0, v0, u1, v1] of [[U0, V0, U0 + N * BAY, V0], [U0, V0, U0, V1], [U0 + N * BAY, V0, U0 + N * BAY, V1 + 5.6]] as const) b.box(u0 - 0.09, v0 - 0.09, u1 + 0.09, v1 + 0.09, 0, 0.16, M.white);
    for (const [i, k] of [[1, 2], [2, 5], [4, 1], [5, 3], [7, 4], [10, 0], [11, 2]] as const) kit.car(b, U0 + (i + 0.5) * BAY, V0 + 2.7, Math.PI / 2, k);
    b.box(U0 + BAY / 2 - 0.03, V0 - 0.7, U0 + BAY / 2 + 0.03, V0 - 0.64, 0, 2, M.steel);
    b.box(U0 + BAY / 2 - 0.28, V0 - 0.64, U0 + BAY / 2 + 0.28, V0 - 0.6, 1.45, 2.2, M.blue);
  }
  // 雲泰's east drive and bays.
  lay(DRIVE, M.asphalt, 0.07);
  {
    const E: Frame = { o: [142.6, -152.2], c: 0.9724, s: 0.2335 };
    const e = site(E, '雲泰表演廳東側停車場');
    for (let i = 0; i <= 6; i++) floor(E, [-20 + i * 2.7 - 0.05, 3.4, -20 + i * 2.7 + 0.05, 8.4], M.line, 0.09);
    for (const [i, k] of [[0, 1], [1, 4], [3, 2], [5, 5]] as const) kit.car(e, -20 + (i + 0.5) * 2.7, 6, -Math.PI / 2, k);
    for (let i = 0; i <= 3; i++) floor(E, [4 + i * 2.8 - 0.05, -9.6, 4 + i * 2.8 + 0.05, -4.6], M.line, 0.09);
    kit.car(e, 5.4, -7.2, Math.PI / 2, 3);
    kit.car(e, 11, -7.2, Math.PI / 2, 1);
  }
  // North-east lawn: polished steel sculpture, rocks, a clipped hedge along the wall.
  {
    const [x, z] = [113, -228.6];
    g.add(new BoxGeometry(1.5, 0.6, 1), M.plinth, x, 0.3, z);
    for (const [y, r] of [[1.3, 0.62], [2.45, 0.5]] as const) g.add(new TorusGeometry(r, 0.17, 10, 26), M.steel, x, y, z, 0.5);
    g.add(new BoxGeometry(0.26, 1, 0.26).rotateZ(-0.5), M.steel, x + 0.4, 3.3, z);
    g.solid(x, z, 1.5, 3, 1);
    [[107, -227, 0.8], [117.6, -230.4, 1.1], [104.4, -230.6, 0.7]].forEach(([a, c, r], i) => { g.add(new OctahedronGeometry(r!, 1).scale(1.35, 0.75, 1), M.coping, a!, 0.25, c!, i * 1.9); g.solid(a!, c!, r! * 1.6, 0.9, r! * 1.3); });
    const turn = Math.atan2(4.552, 18.961);
    g.add(new BoxGeometry(17, 0.75, 1), M.hedge, 116.1, 0.375, -221.4, turn);
    g.solid(116.1, -221.4, 17, 0.75, 1, 0, turn);
  }
  // Globe lamps on dark posts.
  const post = (x: number, z: number): void => {
    g.add(new CylinderGeometry(0.05, 0.07, 3.1, 10), M.dark, x, 1.55, z);
    g.add(new SphereGeometry(0.25, 12, 8), M.white, x, 3.3, z, 0, false);
    g.solid(x, z, 0.2, 3.2, 0.2);
  };
  for (const [x, z] of [[38, -118], [57.6, -130], [40.4, -128.4], [56.4, -160.8], [30, -186.8], [82, -124], [114.6, -128.4], ...([[86.4, 26], [-11, 26], [-11, 39.4], [58, 58.6]] as const).map(([u, v]) => world(LIB, u, v))] as const) post(x, z);
  // Trees.
  const leaf = tracker.material(mats.canopy.clone()), light = tracker.material(mats.canopy.clone()), gold = tracker.material(mats.canopy.clone());
  leaf.color.setHex(0x5f8c3c); light.color.setHex(0x8fae4e); gold.color.setHex(0xb9a83e);
  const shade = (x: number, z: number, s: number, m: Material = leaf): void => {
    for (const [geo, q] of [[tree.trunk, mats.trunk], [tree.canopy, m]] as const) g.add(geo.clone(), q, x, 0, z, x * 2 + z).scale.setScalar(s);
    g.solid(x, z, 0.5 * s, 3, 0.5 * s);
  };
  const plant = (f: Frame, list: readonly (readonly [number, number, number])[], m?: Material): void => { for (const [u, v, s] of list) { const [x, z] = world(f, u, v); shade(x, z, s, m); } };
  plant(LIB, [[-9, 10, 1.35], [-9.6, 16, 1.25], [-9.4, 42, 1.3], [-9, 48.6, 1.35], [-8.6, 55, 1.25], [-4, 60, 1.2]]); // along the west road
  plant(LIB, [[4, 59.6, 1.1], [9, 60.4, 1.05], [20, 59, 0.95], [28, 59, 1], [36, 59, 0.95], [44, 59, 1], [52.6, 60.6, 1.15], [57, 63, 1.25], [66, 63.4, 1.1]], light); // the south side
  plant(LIB, [[2, -2, 1.2], [8, -1, 1.25], [12, -6, 1.15], [6, -7, 1.2]]);
  plant(LIB, [[49, 1.4, 1.2], [54.4, 3, 1.15], [60, 5.6, 1.2], [50, -4.4, 1.25], [56, -3, 1.2]], light); // between the lawn path and the library
  for (const [x, z, s] of [[64.4, -146, 1.5], [63.6, -138, 1.45], [66, -127.4, 1.3], [73, -126, 1.2]] as const) shade(x, z, s); // the big trees between the two buildings
  for (const [x, z, s] of [[100.6, -231, 0.9], [122.6, -228.6, 1.15], [129, -226.4, 1.1], [142.6, -206, 1.25], [144, -196, 1.3], [146, -186, 1.25], [147, -177.4, 1.2]] as const) shade(x, z, s, light);
  shade(28.6, -201.4, 1.15, gold);

  return kit.finish();
}
