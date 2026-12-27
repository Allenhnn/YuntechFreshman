import {
  BufferAttribute, BufferGeometry, ConeGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, IcosahedronGeometry, OctahedronGeometry, PlaneGeometry, Shape,
  SphereGeometry, Vector3, type Material, type MeshStandardMaterial, type Scene,
} from 'three';
import type { ResourceTracker } from '../core/resources';
import type { LooseVehicle } from '../bikes/bikeSystem';
import type { RAPIER } from '../physics/physics';
import type { CampusData, Ring } from './campusTypes';
import { poly, rnd, type P } from './groundMesh';
import { quarterParts } from './quarterParts';
import { SCOOTER_COLOURS, scooterGeometry } from './scooterLots';
import { createStoneKit, ringOf, wingRing, world, type Frame, type Opening, type StoneKit } from './stoneKit';

/**
 * 未來學院、設計工坊、卡璐佶與荷花池四周（使用者 2026-12-27：照 Google 街景與俯視圖重做）。都不開放進入，整棟由這裡蓋（campus 擠出不畫）。
 *
 *  - 未來學院：三層長條磚牆；東北角二樓玻璃盒懸在圓柱門廊上，東側大台階上到二樓平台，平台上一片大屋簷；北面清水模陽台框。
 *  - 設計工坊：北棟兩層斜屋頂廠房（東端山牆、紅色雨遮入口）、中段平屋頂、東側彩色飾帶的矮棟、南棟與綠色採光罩；草地上「創意工場 IDEA FACTORY」立體字。
 *  - 卡璐佶：一層洗石子咖啡館，弧形厚簷、玻璃牆、遮陽棚，入口一片上翹的金屬雨遮；前面木棧平台伸到荷花池邊。
 *  - 荷花池本身（水岸、荷葉）在 ponds.ts；這裡種池邊的樹、放石頭和石桌。
 *
 * Same frame as 設計一館's: u roughly east, v toward the south, metres.
 */
const FUT: Frame = { o: [-16.2, -62], c: 0.9845, s: 0.1753 };
export const FUTURE = 'futureQuarter';

const RINGS: readonly { id: number; height: number; levels: number; pts: readonly P[] }[] = [
  { id: 1139732486, height: 12, levels: 3, pts: [[-84.7, 273.6], [-84.7, 245.4], [-54, 245.4], [-54, 252.5], [-47, 252.5], [-47, 266], [-53, 266], [-53, 273.6]] },
  { id: 234786947, height: 7.2, levels: 2, pts: [[-121, 231.4], [-121, 168], [-90.6, 168], [-90.6, 167.4], [-86.6, 167.4], [-86.6, 186.4], [-82, 186.4], [-82, 221], [-91, 221], [-91, 231.4]] },
  { id: 296668634, height: 4.7, levels: 1, pts: [[-73.2, 98.4], [-73.2, 88], [-49.7, 88], [-49.7, 98.4]] },
];

/** Outlines at the ground (map, routing); the walks in front of 卡璐佶 and 未來學院 move clear of the walls. */
export function reshapeFuture(campus: CampusData): void {
  for (const { id, height, levels, pts } of RINGS) {
    const b = campus.buildings.find((q) => q.id === id);
    if (b) Object.assign(b, { outer: ringOf(FUT, pts), holes: [], height, levels, sealed: true, doorless: true, replacedBy: FUTURE });
  }
  // Path nodes to move, all in (u, v): the drive north of 未來學院 and the walk past the café's terrace.
  const moves: readonly (readonly [P, P])[] = [
    [[-94.3, 243.5], [-94.3, 240.2]], [[-59.3, 242.9], [-59.3, 239.6]], [[-59.4, 243.3], [-59.3, 239.6]],
    [[-66.9, 99.4], [-75, 100.6]], [[-65.2, 99.4], [-66, 102]], [[-56, 99.2], [-56, 102]], [[-55.2, 99.2], [-48.6, 100]],
    [[-91.1, 164.6], [-84, 164]], [[-83.2, 176.4], [-81.2, 177]], // round the workshop's entrance
  ];
  for (const r of campus.roads) for (let i = 0; i < r.points.length; i += 2) for (const [from, to] of moves) {
    const [x, z] = world(FUT, ...from);
    if (Math.hypot(r.points[i]! - x, r.points[i + 1]! - z) < 0.3) { const [a, b] = world(FUT, ...to); r.points[i] = a; r.points[i + 1] = b; break; }
  }
  // The drive and the yard road are laid by hand below: hidden, so no kerbs, lines or crossings are drawn on them.
  const [dx, dz] = world(FUT, -94.3, 240.2), node = (r: CampusData['roads'][number]): number => { for (let i = 0; i < r.points.length; i += 2) if (Math.hypot(r.points[i]! - dx, r.points[i + 1]! - dz) < 0.3) return i; return -1; };
  for (const r of [...campus.roads]) {
    const i = node(r);
    if (i < 0) continue;
    // Its first stretch, from the bike racks out to 龍潭路, is gone (使用者 2026-12-27).
    if (i > 2) r.points = r.points.slice(i - 2);
    r.hidden = true;
  }
  const [ex, ez] = world(FUT, -59.3, 239.6);
  for (const r of campus.roads) if (r.kind === 'walkway' && r.points.some((x, i) => i % 2 === 0 && Math.hypot(x - ex, r.points[i + 1]! - ez) < 0.3)) r.hidden = true;
  campus.roads.push({ kind: 'walkway', width: 2, hidden: true, noBollards: true, points: [...world(FUT, -66, 102), ...world(FUT, -56, 102)] } as CampusData['roads'][number]);
}

/** Steps, terraces, planters and yard clutter outside the walls: routes go round them. */
const BLOCKS: readonly (readonly [number, number, number, number])[] = [
  [-47, 252.5, -39.2, 274], [-53, 266, -47, 274], [-78, 244, -55.4, 245.6], [-42.6, 242.6, -40.8, 244.4], // 未來學院: stair and terrace, planter, column
  [-120, 231.4, -91.6, 236.4], [-125, 187, -121, 213], [-80, 188, -78.6, 206], // 設計工坊: lean-tos, letters
  [-72.4, 103.6, -66.6, 107], [-49.7, 90, -45.6, 98], // 卡璐佶: balcony, east deck
];
export const futureBlockers = (): Ring[] => BLOCKS.map((w) => wingRing(FUT, [...w, 0]));

/** No scattered trees or props here: planted by hand below. */
export const futureClearings = (): Ring[] => ([
  [-93, 82, -33, 177], [-117, 84, -92, 166], [-127, 162, -74, 246], [-76, 174, -34, 238], [-104, 234, -29.5, 280],
] as const).map((w) => wingRing(FUT, [...w, 0]));

/** Rows of racks: u from, to, v, share taken. */
const RACKS: readonly (readonly [number, number, number, number])[] = [[-76, -57.5, 235.4, 0.75], [-119, -92, 165, 0.5], [-122, -106, 251, 0.6], [-122, -106, 256, 0.45]];
export function futureBikes(): LooseVehicle[] {
  const out: LooseVehicle[] = [];
  for (const [u0, u1, v0, fill] of RACKS) for (let u = u0 + 0.4, k = 0; u < u1; u += 0.95, k++) {
    if (rnd(k * 7 + v0 * 3) > fill) continue;
    const v = v0 - 0.9, [x, z] = world(FUT, u, v), [a, c] = world(FUT, u + (rnd(k + v0) - 0.5) * 0.3, v + 1);
    out.push({ x, z, y: 0.08, yaw: Math.atan2(a - x, c - z), kind: 'bike' });
  }
  return out;
}

export function createFutureQuarter(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker,
  mats: { trunk: Material; canopy: MeshStandardMaterial }, tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): { dispose(): void } {
  const kit = createStoneKit(scene, physics, tracker);
  const { site, M, std, canvas, T } = kit;
  const { granite, over, speckled, words, pane, lattice, each, rack, shrubs, white, concrete } = quarterParts(kit);
  type Site = ReturnType<StoneKit['site']>;
  type Mat = MeshStandardMaterial;

  // ---------------------------------------------------------------- Materials
  /** 未來學院's long wall tiles, three taupes mixed; 2.4 m per image. */
  const brick = std(0xffffff, { roughness: 0.8, map: canvas(512, 512, (g) => {
    g.fillStyle = '#b3aaa1'; g.fillRect(0, 0, 512, 512);
    const tones = ['#a4938b', '#927f7a', '#b6a69a', '#9b8a83', '#ab9c92'];
    for (let y = 0; y < 32; y++) for (let x = -1; x < 10; x++) { g.fillStyle = tones[Math.floor(rnd(((x + 10) % 10) * 31 + y * 17) * 5)]!; g.fillRect((x + (y % 2) * 0.5) * 51.2 + 1, y * 16 + 1, 49, 14); }
  }, [1 / 2.4, 1 / 2.4]) });
  const fair = std(0xb4b5b1, { roughness: 0.75 }), fairDark = std(0x989a97), teal = std(0x3f7f78, { roughness: 0.15, metalness: 0.35 });
  const stone = granite('#8d8f89', 0.34, 'rgba(56,58,56,0.5)'), wash = granite('#a3a49d', 0.32, 'rgba(70,72,70,0.4)');
  /** Horizontal wall boards; 1.2 m per image. */
  const boards = (c: string): Mat => std(0xffffff, { roughness: 0.6, map: canvas(64, 128, (g) => { g.fillStyle = c; g.fillRect(0, 0, 64, 128); g.fillStyle = 'rgba(40,46,56,0.35)'; for (let y = 0; y < 128; y += 32) g.fillRect(0, y, 64, 3); }, [1 / 1.2, 1 / 1.2]) });
  const lilac = boards('#b7b6c3'), slate = boards('#8298a3');
  const metal = std(0xc9c6b8, { roughness: 0.55, metalness: 0.25, side: DoubleSide }), gutter = std(0xa9adad, { roughness: 0.5, metalness: 0.3 });
  const green = std(0x2f8f78, { transparent: true, opacity: 0.72, roughness: 0.3, side: DoubleSide }), awning = std(0x565759, { roughness: 0.9, side: DoubleSide });
  const wood = std(0xffffff, { roughness: 0.85, ...over, map: canvas(256, 256, (g) => { for (let i = 0; i < 16; i++) { const k = rnd(i) * 24; g.fillStyle = `rgb(${128 + k},${90 + k},${76 + k})`; g.fillRect(0, i * 16, 256, 15); g.fillStyle = '#4b352c'; g.fillRect(0, i * 16 + 15, 256, 1.5); } }) });
  /** 未來學院's forecourt: dark slate setts. */
  const setts = std(0xffffff, { ...over, map: canvas(256, 256, (g) => {
    g.fillStyle = '#4c5052'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 32; i++) { const k = rnd(i + 3) * 26, y = i >> 2, x = (i % 4) * 64 + (y % 2) * 32; g.fillStyle = `rgb(${104 + k},${108 + k},${112 + k})`; g.fillRect(x + 1, y * 32 + 1, 62, 30); if (x === 224) g.fillRect(-31, y * 32 + 1, 62, 30); }
  }) });
  const pale = std(0xffffff, { ...over, map: canvas(256, 256, (g) => {
    g.fillStyle = '#7c7d6c'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 16; i++) { const k = rnd(i + 9) * 20; g.fillStyle = `rgb(${184 + k},${185 + k},${182 + k})`; g.fillRect((i % 4) * 64 + 2, (i >> 2) * 64 + 2, 60, 60); }
  }) });
  const pink = std(0xffffff, { ...over, map: canvas(128, 128, (g) => { g.fillStyle = '#8d6a64'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 16; i++) { const k = rnd(i) * 22; g.fillStyle = `rgb(${190 + k},${138 + k},${126 + k})`; g.fillRect((i % 4) * 32 + 1, (i >> 2) * 32 + 1, 30, 30); } }) });
  const dirt = speckled('#96856c', 'rgba(50,38,24,0.2)'), path = speckled('#a5a49c', 'rgba(60,60,56,0.18)');
  const rock = std(0x85837a, { roughness: 1, flatShading: true }), red = std(0x9c3a30, { roughness: 0.7 }), orange = std(0xb8532f, { roughness: 0.85 }), timber = std(0x7a5a40), door = std(0x5a4636);
  const crimson = std(0x8a2338, { roughness: 0.9 }), blush = std(0xd98a92);

  // ---------------------------------------------------------------- Builders
  const a = site(FUT, '未來學院外觀'), b = site(FUT, '設計工坊外觀'), c = site(FUT, '卡璐佶外觀'), g = site(FUT, '未來學院與荷花池四周');
  type V3 = readonly [number, number, number];
  const area = (pts: readonly P[], mat: Mat, y: number, tile: number): void => { g.add(poly(pts, y, tile), mat, 0, 0, 0, 0, false); };
  const floor = ([u0, v0, u1, v1]: readonly [number, number, number, number], mat: Mat, y: number, tile: number): void => area([[u0, v0], [u0, v1], [u1, v1], [u1, v0]], mat, y, tile);
  /** Curved sheet through rows of points [u, y, v]. */
  const sheet = (s: Site, rows: readonly (readonly V3[])[], mat: Mat): void => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], n = rows[0]!.length;
    rows.forEach((r, i) => r.forEach(([u, y, v], k) => { pos.push(u, y, v); uv.push(u, v); if (i && k) { const q = i * n + k; idx.push(q - n - 1, q - 1, q, q - n - 1, q, q - n); } }));
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); geo.setIndex(idx); geo.computeVertexNormals();
    s.add(geo, mat);
  };
  const bar = (s: Site, p: V3, q: V3, r: number, mat: Mat): void => {
    const A = new Vector3(...p), D = new Vector3(...q).sub(A);
    s.add(new CylinderGeometry(r, r, D.length(), 8), mat, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2).quaternion.setFromUnitVectors(new Vector3(0, 1, 0), D.normalize());
  };
  /** Slab in the (v, y) plane, `deep` metres toward −u from u: gable ends, sloping walls, stair cheeks. */
  const profileU = (s: Site, u: number, deep: number, pts: readonly P[], mat: Mat): void => {
    const q = new Shape(); pts.forEach(([v, y], i) => (i ? q.lineTo(v, y) : q.moveTo(v, y))); q.closePath();
    s.add(new ExtrudeGeometry(q, { depth: deep, bevelEnabled: false }).rotateY(-Math.PI / 2), mat, u, 0, 0);
  };
  const column = (s: Site, u: number, v: number, y0: number, y1: number, r: number, mat: Mat): void => { s.add(new CylinderGeometry(r, r, y1 - y0, 20), mat, u, (y0 + y1) / 2, v); s.solid(u, v, r * 1.8, y1 - y0, r * 1.8, y0); };
  /** Upright bars over an opening in a north (−1) / south (+1) wall at v, or an east wall at u. */
  const barsN = (s: Site, u0: number, u1: number, v: number, y0: number, y1: number, pitch: number, mat: Mat = M.frame): void => { for (let u = u0 + pitch / 2; u < u1; u += pitch) s.box(u - 0.02, v - 0.02, u + 0.02, v + 0.02, y0, y1, mat); };
  const barsE = (s: Site, v0: number, v1: number, u: number, y0: number, y1: number, pitch: number, mat: Mat = M.frame): void => { for (let v = v0 + pitch / 2; v < v1; v += pitch) s.box(u - 0.02, v - 0.02, u + 0.02, v + 0.02, y0, y1, mat); };
  /** Air-conditioner on the ground or a bracket against a north wall. */
  const cooler = (s: Site, u: number, v: number, y: number): void => { s.box(u - 0.45, v - 0.36, u + 0.45, v, y, y + 0.7, white); s.add(new CylinderGeometry(0.26, 0.26, 0.02, 16).rotateX(Math.PI / 2), M.dark, u - 0.08, y + 0.35, v - 0.37, 0, false); };
  /** Free-standing letters: the text in layers, facing +u. */
  const letters = (u: number, v: number, w: number, h: number, y: number, text: string, turn = Math.PI / 2): void => {
    const face = words(w, h, [[text, 0.98, 0.54]], '#f4f4f1'), side = words(w, h, [[text, 0.98, 0.54]], '#c9cac7');
    face.side = side.side = DoubleSide;
    for (let i = 0; i < 9; i++) g.add(new PlaneGeometry(w, h), i === 8 ? face : side, u - 0.32 + i * 0.04, y + h / 2, v, turn, i === 8);
  };

  // ---------------------------------------------------------------- 未來學院
  {
    const H = 12, o = { mat: brick, cap: fair };
    const tall = pane(1.5, 5, 7.3, 1), top = pane(1.5, 8.9, 11, 1), low = pane(2.7, 0.85, 3.3, 2), slot = (y: number) => pane(0.6, y, y + 2, 0);
    // Main body, the set-back north strip and the one-storey corner.
    a.wing([-84.7, 250.4, -53, 273.6, H], {
      w: [...each([14.6], pane(1.9, 5, 6.9), pane(1.9, 8.8, 10.7)), ...each([10.4], slot(4.9), slot(8.7)), { s: 12.4, w: 3, y0: 0, y1: 2.9, rails: 1, fill: [[0, 2.9, 'glass']] }],
      s: each([2.6, 5.4, 8.2, 13.2, 16, 18.8, 21.6, 26.6, 29.2], pane(1.7, 1, 3.3, 1), pane(1.7, 4.9, 7.2, 1), pane(1.7, 8.7, 11, 1)), e: each([10.4], tall, top), n: [],
    }, 0, o);
    a.wing([-80, 246.2, -54, 250.4, H - 0.4], {
      n: [...each([5.2, 8.2, 11.4, 14.8, 18, 21, 24], low), ...each([4.6, 7.4], tall, top), ...each([21.4, 24], tall, top)], w: each([2.2], pane(1.5, 5.2, 7.2), pane(1.5, 8.8, 10.8)), e: [],
    }, 0, o);
    a.wing([-84.7, 245.4, -80, 250.4, 4.5], { w: [], n: each([2.4], pane(0.7, 2.4, 3.1, 0)) }, 0, o);
    // Diagonal-looking grilles over the upper north windows.
    for (const u of [-75.4, -72.6, -58.6, -56]) for (const y of [5, 8.9]) barsN(a, u - 0.75, u + 0.75, 246.2 - T - 0.03, y, y + 2.2, 0.17);
    // West entrance under a concrete slab, two low steps, planter beside it.
    const W = -84.7 - T;
    a.box(W - 1.9, 256.6, -84.7, 264.4, 3.15, 3.5, fair); a.box(W - 1.9, 256.6, W, 257, 0, 3.15, fair, true); a.box(W - 1.5, 257, W, 263.4, 0, 0.3, concrete, true); a.box(W - 1.9, 257, W - 1.5, 263.4, 0, 0.15, concrete, true);
    a.box(W - 1.3, 264.6, W, 272.6, 0, 0.55, fair, true); shrubs(a, W - 1.2, 264.8, W - 0.1, 272.4, 26, 0.8, 0.42);
    a.box(W - 0.05, 248, W, 248.7, 1.5, 2.2, white);
    // Fair-faced concrete balconies hung on the north side, dark upright rails.
    const N = 246.2 - T, F = N - 1.7, B0 = -70.4, B1 = -60.2;
    for (const y of [3.75, 7.65, 11.2]) a.box(B0, F, B1, N, y, y + 0.42, fair);
    for (const u of [B0, B1 - 0.3]) a.box(u, F, u + 0.3, N, 3.75, 11.62, fair);
    for (const y of [4.17, 8.07]) { a.box(B0 + 0.3, N - 0.02, B1 - 0.3, N + 0.03, y, y + 3.1, teal); for (let u = B0 + 0.4; u < B1 - 0.3; u += 1.62) a.box(u, N - 0.06, u + 0.08, N, y, y + 3.1, M.frame); a.box(B0 + 0.3, F + 0.05, B1 - 0.3, F + 0.11, y + 1.15, y + 1.22, M.frame); barsN(a, B0 + 0.3, B1 - 0.3, F + 0.08, y, y + 1.15, 0.13, M.shutter); }
    // Planter with clipped shrubs along the ground-floor windows.
    a.box(-78, 244.2, -55.6, 244.4, 0, 0.6, fair, true); a.box(-78, 244.4, -55.6, N, 0, 0.5, M.hedge, true); shrubs(a, -77.6, 244.5, -56, 245.4, 70, 0.85, 0.5);
    // North-east: the first-floor glass box on round columns over a deep porch.
    const U0 = -55, U1 = -40, V0 = 241.4, V1 = 252.5;
    a.box(U0, V0, U1, V1, 3.7, 4.2, fair, true); a.box(U0 + 0.4, V0 + 0.4, U1 - 0.4, V1, 4.2, 7.5, teal, true); a.box(U0, V0, U1, V1, 7.5, 7.95, fair); a.box(U0 + 0.3, V0 + 0.3, U1 - 0.3, V1, 7.95, 10.1, brick, true); a.box(U0 + 0.2, V0 + 0.2, U1 - 0.2, V1, 10.1, 10.25, fair);
    for (const y of [4.2, 7.42]) { a.box(U0 + 0.34, V0 + 0.34, U1 - 0.34, V0 + 0.4, y, y + 0.08, M.frame); a.box(U1 - 0.4, V0 + 0.34, U1 - 0.34, V1, y, y + 0.08, M.frame); }
    for (let u = U0 + 0.4, k = 0; u < U1 - 0.3; u += k++ % 2 ? 2.1 : 0.72) a.box(u, V0 + 0.32, u + 0.1, V0 + 0.4, 4.2, 7.5, M.frame);
    for (let v = V0 + 0.4, k = 0; v < V1; v += k++ % 2 ? 1.9 : 0.72) a.box(U1 - 0.4, v, U1 - 0.32, v + 0.1, 4.2, 7.5, M.frame);
    a.box(U0, V0, U0 + 0.4, V0 + 0.4, 4.2, 7.5, fair); a.box(U1 - 0.4, V1 - 0.4, U1, V1, 4.2, 7.5, fair);
    column(a, -41.7, 243.5, 0, 3.7, 0.42, fair); column(a, -53.4, 243.5, 0, 3.7, 0.42, fair);
    // Porch: dark glazed doors up three steps.
    const V = V1 - T;
    a.box(-53.4, V - 0.06, -45, V1, 0.45, 3.5, M.glass); for (let u = -53.4; u <= -45; u += 1.05) a.box(u - 0.04, V - 0.14, u + 0.04, V, 0.45, 3.5, M.frame); for (const y of [2.6, 3.42]) a.box(-53.4, V - 0.14, -45, V, y, y + 0.1, M.frame);
    for (let i = 0; i < 3; i++) a.box(-53.6, V - 1.5 - i * 0.38, -44.8, V1, 0, 0.45 - i * 0.15, concrete, true);
    a.box(-54.2, 246, -54, V1, 0, 3.7, brick, true);
    // Core behind the box, the broad stair up to the first-floor terrace, the roof over it.
    a.wing([-53, 252.5, -47, 266, 11.4], { e: [...each([4.2], pane(4.4, 4.7, 7.4, 1)), ...each([10.6], pane(3, 4.1, 6.9, 1)), ...each([4.2, 10.6], pane(3, 8.4, 10.4, 1))], s: [], n: [] }, 0, o);
    const Y = 4, S0 = -44.6, S1 = -39.6, R0 = 252.8, n = 24, run = 0.4;
    for (let i = 0; i < n; i++) a.box(S0, R0 + i * run, S1, R0 + (i + 1) * run, 0, (Y * (i + 1)) / n, fairDark, true);
    const R1 = R0 + n * run;
    a.box(-47, V1, S0, R1, 0, Y, brick, true); a.box(-53, 266, -47, 274, 0, Y, brick, true); a.box(-47, R1, S1, 274, 0, Y, brick, true); a.box(-53, 252.5, S0, 274, Y, Y + 0.03, concrete);
    for (const u of [S1 + 0.3, S0]) { profileU(a, u, 0.3, [[R0 - 0.3, 0], [R0 - 0.3, 0.8], [R1, Y + 0.8], [R1, 0]], brick); for (let i = 0; i < 4; i++) a.solid(u - 0.15, R0 + ((i + 0.5) * n * run) / 4, 0.3, 1.2, (n * run) / 4, (Y * i) / 4 + 0.3); }
    for (let i = 0; i < 6; i++) bar(a, [S0 + 0.12, 0.95 + (i * Y) / 6, R0 + (i * n * run) / 6], [S0 + 0.12, 0.95 + ((i + 1) * Y) / 6, R0 + ((i + 1) * n * run) / 6], 0.03, M.frame);
    for (const [p, q] of [[[S1 + 0.1, R1], [S1 + 0.1, 273.9]], [[S1 + 0.1, 273.9], [-53, 273.9]], [[-47, R1 - 9.6], [-47, V1 + 0.2]]] as readonly (readonly [P, P])[]) a.railing([p, q], Y);
    for (const [u, v] of [[-40.8, 264], [-40.8, 272.6], [-47.6, 272.6]] as const) column(a, u, v, Y, 11.4, 0.36, fair);
    a.box(-53, 254, -38.6, 275, 11.4, 12, fair); a.box(-52.8, 254.2, -38.8, 274.8, 11.34, 11.4, M.soffit);
    // Concrete bands framing the lake front, roof plant.
    for (const y of [4, 7.85]) a.box(-84.7 - T, 273.6 + T, -53, 273.6 + T + 0.5, y, y + 0.25, fair);
    for (const u of [-85.1, -73.2, -61.8]) a.box(u, 273.6 + T, u + 0.35, 273.6 + T + 0.5, 0.6, H, fair);
    a.box(-74, 258, -64, 264, 11.3, 13.6, brick); a.units(-82, 270, 4, 11.3); a.units(-73, 247.4, 7, 10.9); a.units(-72, 268, 9, 11.3);
    a.box(-61, 255, -55, 262, 11.3, 11.8, fair); a.box(-60.8, 255.2, -55.2, 261.8, 11.8, 11.86, M.solar);
  }

  // ---------------------------------------------------------------- 設計工坊
  {
    const roofed = (u0: number, u1: number, v0: number, v1: number, y: number, ridge: number): void => {
      const m = (v0 + v1) / 2, e = 0.75;
      sheet(b, [[[u0 - e, y - 0.1, v0 - e], [u0 - e, ridge, m], [u0 - e, y - 0.1, v1 + e]], [[u1 + e, y - 0.1, v0 - e], [u1 + e, ridge, m], [u1 + e, y - 0.1, v1 + e]]], metal);
      for (const v of [v0 - e, v1 + e]) b.box(u0 - e, v - 0.1, u1 + e, v + 0.1, y - 0.32, y - 0.06, gutter);
      for (const u of [u1 + e, u0 - e + 0.12]) profileU(b, u, 0.12, [[v0 - e, y - 0.34], [v0 - e, y - 0.04], [m, ridge + 0.06], [v1 + e, y - 0.04], [v1 + e, y - 0.34], [m, ridge - 0.26]], gutter);
      b.box(u0 - e, m - 0.25, u1 + e, m + 0.25, ridge - 0.04, ridge + 0.08, gutter);
    };
    const o = { mat: stone, cap: M.coping };
    // North hall: two storeys, granite piers, dark barred windows below, boarded panels with white windows above.
    const v0 = 168, v1 = 184, pitch = 30.4 / 7, grid = [...Array(7).keys()].map((i) => pitch * (i + 0.5));
    b.wing([-121, v0, -90.6, v1, 7.2], { n: each(grid, pane(3.3, 1, 3.05, 1), lattice(3.3, 3.35, 3.8, 'louvre')), w: each([4, 12], pane(3, 1, 3, 1), pane(2.2, 4.9, 6.3, 1)), e: [], s: [] }, 0, { ...o, coping: false });
    const N = v0 - T;
    grid.forEach((q, i) => {
      const u = -121 + q;
      barsN(b, u - 1.65, u + 1.65, N - 0.03, 1, 3.05, 0.22); b.box(u - 2, N - 0.36, u + 2, N + 0.05, 3.12, 3.28, M.coping);
      b.box(u - 1.75, N - 0.05, u + 1.75, N + 0.05, 3.95, 4.55, lilac); b.box(u - 1.75, N - 0.05, u + 1.75, N + 0.05, 4.55, 6.85, slate);
      b.box(u - 1.05, N - 0.12, u + 1.05, N, 4.85, 6.35, white); for (let k = 0; k < 3; k++) for (const y of [4.94, 5.9]) b.box(u - 0.97 + k * 0.66, N - 0.13, u - 0.97 + k * 0.66 + 0.6, N - 0.1, y, y === 4.94 ? 5.83 : 6.27, M.glass);
      if (i % 3 !== 2) { cooler(b, u - 0.9, N - 0.36, 3.3); cooler(b, u + 0.5, N - 0.36, 3.3); } if (i % 2) cooler(b, u + 1.7, N, 0.1);
    });
    for (const u of [-103.6, -99, -97]) { bar(b, [u, 0.7, N - 0.35], [u, 3, N - 0.35], 0.13, gutter); bar(b, [u, 3, N - 0.35], [u, 3, N + 0.1], 0.13, gutter); b.add(new CylinderGeometry(0.36, 0.36, 0.3, 14).rotateZ(Math.PI / 2), gutter, u + 0.3, 0.55, N - 0.45); }
    roofed(-121, -90.6, v0, v1, 7.35, 9.9);
    // Gable ends in lilac boards, a dark slot and two square windows in the east one.
    const E = -90.6 + T, mid = (v0 + v1) / 2;
    profileU(b, E + 0.06, 0.2, [[v0 + 0.9, 4.2], [v0 + 0.9, 7.25], [mid, 9.75], [v1 - 0.9, 7.25], [v1 - 0.9, 4.2]], lilac); profileU(b, -121 - T + 0.2, 0.2, [[v0 + 0.3, 7], [v0 + 0.3, 7.2], [mid, 9.75], [v1 - 0.3, 7.2], [v1 - 0.3, 7]], lilac);
    b.box(E + 0.06, mid - 0.4, E + 0.1, mid + 0.4, 4.4, 9.4, M.dark); for (const v of [mid - 1.7, mid + 1.7]) { b.box(E + 0.06, v - 0.6, E + 0.14, v + 0.6, 7.2, 8.4, M.frame); b.box(E + 0.14, v - 0.52, E + 0.17, v + 0.52, 7.28, 8.32, white); }
    // Entrance range in front of the gable: lattice screens, dark doors under a red and white canopy.
    b.wing([-90.6, 167.4, -86.6, 186.4, 4.9], {
      e: [...each([3.1], lattice(4.4, 0.9, 2.9), lattice(4.4, 3.25, 3.95, 'louvre')), { s: 10, w: 7, y0: 0, y1: 3, rails: 1, fill: [[0, 3, 'glass']] }, ...each([16.4], lattice(2.6, 0.9, 2.9), lattice(2.6, 3.25, 3.95, 'louvre'))], n: each([2], lattice(2, 0.9, 2.9)),
    }, 0, o);
    const X = -86.6 + T, D = 177.4;
    for (let k = -3; k <= 3; k++) b.box(X - 0.28, D + k * 1.16 - 0.05, X - 0.18, D + k * 1.16 + 0.05, 0, 3, M.frame);
    b.box(X, D - 4.6, X + 2.2, D + 4.6, 3.12, 3.5, red); for (const y of [3.1, 3.46]) b.box(X, D - 4.66, X + 2.26, D + 4.66, y, y + 0.06, white); for (let k = -2; k <= 2; k++) b.box(X + 2.19, D + k * 1.84 - 0.04, X + 2.27, D + k * 1.84 + 0.04, 3.12, 3.5, white);
    for (const k of [-3, 3]) bar(b, [X + 1.7, 3.5, D + k], [X, 4.6, D + k], 0.06, white);
    b.box(X, 172.9, X + 0.04, 173.4, 1.8, 2.3, M.shutter);
    // Low east range under a grey band with coloured panels.
    const e0 = 186.4, len = 34.6, bay = len / 8, bays = [...Array(8).keys()].map((i) => bay * (i + 0.5));
    b.wing([-91, e0, -82, 221, 4.9], { e: each(bays, pane(3.1, 0.95, 2.75, 1), lattice(3.1, 3.02, 3.66, 'louvre')), n: each([6.4], pane(3.2, 0.95, 2.75, 1), lattice(3.2, 3.02, 3.66, 'louvre')), s: each([4.5], pane(3, 0.95, 2.75, 1)) }, 0, o);
    const L = -82 + T, band = std(0xa7a49d, { roughness: 0.7 }), tint = ['#5fae93', '#4f93cf', '#b48bcf', '#a4bf5a', '#d47f8f', '#4f93cf', '#a99adb', '#5fae93'].map((q) => std(Number(`0x${q.slice(1)}`), { roughness: 0.7 }));
    b.box(L, e0 - T - 0.08, L + 0.08, 221 + T, 3.88, 5, band); b.box(-86.1, e0 - T - 0.08, L + 0.08, e0 - T, 3.88, 5, band);
    b.box(L - 1.5, e0 - T - 0.1, L + 0.1, e0 - T, 3.88, 5.01, tint[0]!);
    bays.forEach((q, i) => {
      const v = e0 + q;
      b.box(L + 0.06, v - bay / 2 - 0.65, L + 0.1, v - bay / 2 + 0.75, 3.88, 5.01, tint[i]!);
      b.box(L - 0.05, v - 1.95, L + 0.34, v + 1.95, 2.78, 2.93, M.coping); barsE(b, v - 1.55, v + 1.55, L - 0.05, 0.95, 2.75, 0.24); barsE(b, v - 1.55, v + 1.55, L - 0.05, 3.02, 3.66, 0.3);
      if (i % 3 === 1) { b.box(L, v + 1.1, L + 0.36, v + 2, 0.35, 1.05, white); bar(b, [L + 0.2, 0.9, v + 2.2], [L + 0.2, 3.1, v + 2.2], 0.07, white); }
    });
    bar(b, [L + 0.2, 3.4, e0 + 13.6], [L + 0.2, 5.3, e0 + 13.6], 0.13, gutter); bar(b, [L + 0.2, 5.3, e0 + 13.6], [L - 0.7, 5.3, e0 + 13.6], 0.13, gutter);
    b.box(-89, 192, -85.5, 210, 4.2, 5.3, M.frame); for (let v = 192.3; v < 210; v += 0.9) b.box(-89, v, -85.5, v + 0.5, 5.3, 5.36, M.slab);
    // Middle: flat roofs with vents and a saw-tooth row; south hall with its own low ridge.
    b.wing([-121, v1, -91, 216, 5.6], { w: each([4, 9, 23, 28], pane(2.6, 1.2, 3, 1)), e: [] }, 0, { ...o, cap: gutter });
    b.box(-120.6, 184.6, -91.4, 215.8, 4.9, 5.3, metal); for (let i = 0; i < 5; i++) { const u = -112 + i * 3.6; profileU(b, u + 3, 3, [[186, 5.3], [186, 6.7], [190, 5.3]], metal); b.box(u, 185.94, u + 3, 186, 5.4, 6.6, M.glass); }
    for (const [u, v] of [[-110, 197], [-104, 197], [-98, 197], [-110, 207], [-104, 207], [-98, 207]] as const) { b.add(new CylinderGeometry(0.4, 0.4, 0.6, 12), gutter, u, 5.6, v); b.add(new SphereGeometry(0.5, 12, 6), gutter, u, 6, v); }
    b.wing([-121, 216, -91, 231.4, 5.6], { s: each([3, 8, 13, 18, 23, 27.4], pane(3, 1.2, 2.6, 1)), w: each([4, 11], pane(2.6, 1.2, 3, 1)), e: [...each([6.6], lattice(3, 0.9, 2.9), lattice(3, 3.3, 4, 'louvre'))] }, 0, { ...o, coping: false });
    roofed(-121, -91, 216, 231.4, 5.75, 7.6); b.box(-116, 222.6, -96, 224.8, 7.3, 8.1, gutter); b.box(-116.4, 222.2, -95.6, 225.2, 8.1, 8.2, metal);
    // Green sheeting on curved ribs along the south wall, old furniture stored under it.
    const S = 231.4 + T, arc = (u: number): V3[] => [0, 0.2, 0.45, 0.7, 0.9, 1].map((k) => [u, 3.6 - k * k * 1.05, S + k * 4.4]);
    sheet(b, [-119.4, -92].map(arc), green); b.box(-119.5, S + 4.34, -91.9, S + 4.5, 2.44, 2.62, M.coping);
    for (let u = -119.4; u <= -91.9; u += 4.56) { const q = arc(u); for (let i = 1; i < q.length; i++) bar(b, q[i - 1]!, q[i]!, 0.05, M.frame); bar(b, [u, 0, S + 3.6], [u, 2.9, S + 3.6], 0.05, gutter); }
    b.box(-120, 236.3, -91.6, 236.5, 0, 0.16, concrete);
    const store = [timber, door, gutter, red, M.shutter, std(0xa9784a)];
    for (let i = 0; i < 24; i++) { const u = -118.6 + i * 1.1, w = 0.6 + rnd(i) * 0.45, h = 0.6 + rnd(i + 8) * 1.5, v = S + 1.4 + rnd(i + 3) * 1.7; b.box(u, v, u + w, v + 0.5 + rnd(i + 5) * 0.4, 0, h, store[i % store.length]!); }
    b.solid(-105.8, S + 2.2, 27, 2, 2.6);
    // West yard behind the fence: steel roof on posts, containers, water tanks.
    b.box(-125, 186, -121 - T, 214, 3.3, 3.42, metal); for (let v = 186.4; v < 214; v += 4.5) b.box(-124.9, v - 0.05, -124.8, v + 0.05, 0, 3.3, gutter);
    for (const v of [199.6, 206]) { b.box(-124.4, v, -122, v + 6, 0.1, 2.6, white, true); for (let k = v + 0.2; k < v + 5.9; k += 0.3) b.box(-124.46, k, -124.4, k + 0.15, 0.25, 2.45, M.coping); }
    for (const v of [189, 191.6]) { b.add(new CylinderGeometry(0.95, 0.95, 2, 20), M.steel, -123, 1.2, v); b.solid(-123, v, 1.8, 2.2, 1.8); }
    // Dark steel fence on a low concrete wall along 龍潭南路.
    const f0: P = [-126.6, 168], f1: P = [-127.4, 233];
    for (let i = 0; i < 26; i++) {
      const v = f0[1] + i * 2.5, u = f0[0] + ((f1[0] - f0[0]) * i) / 26;
      b.box(u - 0.1, v, u + 0.1, v + 2.5, 0, 0.45, concrete); for (const y of [0.6, 1.75]) b.box(u - 0.025, v, u + 0.025, v + 2.5, y, y + 0.05, M.frame);
      barsE(b, v, v + 2.5, u, 0.5, 1.95, 0.25); b.box(u - 0.05, v - 0.05, u + 0.05, v + 0.05, 0.45, 2, M.frame); b.solid(u, v + 1.25, 0.2, 2, 2.5);
    }
  }

  // ---------------------------------------------------------------- 卡璐佶
  {
    const u0 = -73.2, u1 = -49.7, v0 = 88, v1 = 98.4, H = 4.5;
    const glass = (s: number, w: number): Opening => ({ s, w, y0: 0, y1: 2.9, rails: 1, fill: [[0, 2.9, 'glass']] });
    c.wing([u0, v0, u1, v1, H], { s: [glass(3.6, 4.6), glass(9.2, 5), glass(15, 4.6), glass(20, 4)], e: [glass(5.4, 7)], w: [glass(6.4, 5)], n: each([3, 8, 13, 18], pane(1.6, 1.8, 2.9)) }, 0, { mat: wash, cap: M.coping });
    const S = v1 + T;
    // Black posts with patch fittings in front of the glass, brick-red glazing stripe.
    for (const s of [3.6, 9.2, 15, 20]) { const m = u1 - s, w = s === 20 ? 4 : 4.6; for (let k = 0; k <= 3; k++) { const u = m - w / 2 + (w * k) / 3; c.box(u - 0.05, S - 0.26, u + 0.05, S - 0.12, 0, 2.9, M.dark); } c.box(m - w / 2, S - 0.24, m + w / 2, S - 0.22, 1.18, 1.42, blush); }
    /** The heavy eaves bow outward in plan: `out` metres at the middle. */
    const bow = (y: number, h: number, out: number, mat: Mat): void => {
      const q = new Shape(), n = 16; q.moveTo(u0 - 0.7, -(v1 - 0.6)); q.lineTo(u0 - 0.7, -(S + 0.1));
      for (let i = 0; i <= n; i++) { const k = i / n; q.lineTo(u0 - 0.7 + (u1 - u0 + 1.4) * k, -(S + 0.1 + out * 4 * k * (1 - k))); }
      q.lineTo(u1 + 0.7, -(v1 - 0.6)); q.closePath();
      c.add(new ExtrudeGeometry(q, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2), mat, 0, y, 0);
    };
    bow(3.15, 0.62, 0.75, wash); bow(3.77, 0.12, 0.55, M.coping); bow(3.89, 0.75, 0.95, wash); bow(4.64, 0.1, 1, M.coping);
    // End walls lean outward toward the top.
    for (const [u, k] of [[u0 - T, -1], [u1 + T, 1]] as const) { const q = new Shape(); for (const [x, y] of [[0, 0], [k * 0.25, 0], [k * 1.1, 3.2], [k * 1.1, 4.7], [0, 4.7]] as const) (x || y ? q.lineTo(x, y) : q.moveTo(0, 0)); q.closePath(); for (const v of [v1 - 1.1, v0 + 0.3]) c.add(new ExtrudeGeometry(q, { depth: 0.9, bevelEnabled: false }), wash, u, 0, v); }
    c.units(-70, 91, 4, 3.8); c.units(-60, 90, 5, 3.8);
    // Awnings: west half of the front, the west and east ends.
    sheet(c, [[[-72.4, 3.1, S], [-66.2, 3.1, S]], [[-72.4, 2.62, S + 2], [-66.2, 2.62, S + 2]]], awning); c.box(-72.4, S + 1.96, -66.2, S + 2.04, 2.42, 2.64, awning);
    sheet(c, [[[u0 - T, 3, 89.4], [u0 - T, 3, 95.6]], [[u0 - 3, 2.5, 89.4], [u0 - 3, 2.5, 95.6]]], awning); sheet(c, [[[u1 + T, 3.1, 89.4], [u1 + T, 3.1, 97]], [[u1 + 2.9, 2.65, 89.4], [u1 + 2.9, 2.65, 97]]], awning);
    // Entrance canopy: a metal wing curling up toward the pond on black struts, ribbed pale lining; two round columns.
    const A = -65.4, B = -55.6, wingRow = (lift: number): V3[][] => [A, B].map((u) => [0, 0.15, 0.35, 0.55, 0.75, 1].map((k) => [u, 3.95 + lift + 1.15 * k ** 1.7, S - 0.3 + k * 4.2] as V3));
    const lining = std(0xe6e2d8, { roughness: 0.6, side: DoubleSide }), zinc = std(0x7f858b, { roughness: 0.45, metalness: 0.4, side: DoubleSide });
    const under = wingRow(0), upper = wingRow(0.32); sheet(c, under, lining); sheet(c, upper, zinc);
    for (const i of [0, 1]) sheet(c, [under[i]!, upper[i]!], zinc); sheet(c, [[under[0]![5]!, under[1]![5]!], [upper[0]![5]!, upper[1]![5]!]], zinc);
    for (let u = A + 0.35; u < B; u += 0.35) sheet(c, [u, u + 0.05].map((q) => under[0]!.map(([, y, v]) => [q, y - 0.015, v] as V3)), M.coping);
    for (const u of [-63.8, -57.2]) { bar(c, [u, 2.7, S + 0.1], [u, 4.72, S + 2.9], 0.07, M.dark); bar(c, [u, 2.4, S + 0.1], [u, 4.1, S + 0.1], 0.07, M.dark); column(c, u, S + 1.3, 0.35, 4.05, 0.3, wash); c.box(u - 0.45, S + 0.85, u + 0.45, S + 1.75, 0, 0.35, wash, true); }
    // Signs: glass panel by the ramp, small board by the door.
    c.box(-45.7, 92.2, -45.62, 97.6, 0.4, 2.1, std(0x40484b, { roughness: 0.15, metalness: 0.3 })); c.add(new PlaneGeometry(3, 1.1), words(3, 1.1, [['卡璐佶', 0.62, 0.42], ['CAFÉ', 0.24, 0.86]], '#f2f2ee'), -45.6, 1.35, 95, Math.PI / 2, false);
    c.box(-66.2, S + 0.35, -65.6, S + 0.42, 0.1, 1.2, M.shutter);
    // East deck with potted plants, west timber deck.
    c.box(u1 + T, 89, -45.7, 98, 0, 0.42, timber, true); for (let v = 89.2; v < 98; v += 0.4) c.box(u1 + T, v, -45.68, v + 0.03, 0.42, 0.435, M.shutter);
    for (let i = 0; i < 9; i++) { const v = 89.6 + i * 1.02; c.add(new CylinderGeometry(0.24, 0.17, 0.36, 12), orange, -46.2, 0.6, v); c.add(new OctahedronGeometry(0.34 + rnd(i) * 0.14, 1), i % 3 ? M.hedge : M.frond, -46.2, 1.05, v, i); }
    // Terrace: grey concrete along the front, red-brown decking to the water behind glass, a walled balcony over the pond.
    floor([-75.6, v1, -47.6, 103.9], path, 0.07, 2.4); floor([-66.4, 103.9, -48.4, 106.4], wood, 0.085, 2.4); floor([-79, 88, -73.2 - T, 98], wood, 0.075, 2.4);
    const clear = std(0xbfd0cf, { transparent: true, opacity: 0.35, roughness: 0.1 });
    for (let u = -66.3; u < -48.6; u += 1.78) { c.box(u, 106.42, u + 1.7, 106.46, 0.12, 1.05, clear); c.box(u - 0.05, 106.4, u - 0.01, 106.48, 0, 1.08, M.steel); }
    c.solid(-57.4, 106.44, 17.8, 1.1, 0.12);
    c.box(-72.4, 103.7, -66.6, 107.4, -1.4, 0.07, wash, true); for (const [p, q, x, y] of [[-72.4, 107.2, -66.6, 107.4], [-72.4, 104.2, -72.2, 107.4], [-66.8, 104.2, -66.6, 107.4]] as const) c.box(p, q, x, y, 0, 0.75, wash, true);
    for (const y of [0.88, 1.05]) { bar(c, [-72.3, y, 107.3], [-66.7, y, 107.3], 0.03, M.frame); for (const u of [-72.3, -66.7]) bar(c, [u, y, 104.3], [u, y, 107.3], 0.03, M.frame); }
    const lantern = (u: number, v: number, y: number): void => { c.add(new CylinderGeometry(0.05, 0.07, 0.4, 8), M.dark, u, y + 0.2, v); c.add(new CylinderGeometry(0.17, 0.11, 0.32, 6), white, u, y + 0.56, v); c.add(new ConeGeometry(0.24, 0.18, 6), M.dark, u, y + 0.81, v); };
    for (const u of [-72.3, -66.7]) lantern(u, 107.3, 0.75); for (const u of [-62.6, -57, -51.4]) { c.box(u - 0.1, 106.6, u + 0.1, 106.8, -0.8, 0.9, white); lantern(u, 106.7, 0.9); }
    // Tables and chairs.
    const seat = (u: number, v: number, m: Mat): void => {
      c.box(u - 0.55, v - 0.55, u + 0.55, v + 0.55, 0.7, 0.75, m); for (const p of [-0.45, 0.45]) for (const q of [-0.45, 0.45]) c.box(u + p - 0.025, v + q - 0.025, u + p + 0.025, v + q + 0.025, 0.08, 0.7, M.dark);
      for (const k of [-1, 1]) { c.box(u + k * 0.95 - 0.24, v - 0.24, u + k * 0.95 + 0.24, v + 0.24, 0.42, 0.46, M.dark); c.box(u + k * 1.17 - 0.02, v - 0.24, u + k * 1.17 + 0.02, v + 0.24, 0.46, 0.92, M.dark); for (const q of [-0.2, 0.2]) c.box(u + k * 0.95 - 0.2, v + q - 0.02, u + k * 0.95 + 0.2, v + q + 0.02, 0.08, 0.42, M.dark); }
      c.solid(u, v, 1.1, 0.75, 1.1);
    };
    seat(-70.6, S + 1.1, white); seat(-67.6, S + 1.1, M.dark); seat(-69.4, 105.7, white); seat(-53.4, 105, M.steel); seat(-61.6, 105, M.steel); seat(-52.6, S + 1, M.dark);
    for (const u of [-65.2, -55.8, -50.6]) { c.add(new CylinderGeometry(0.42, 0.3, 0.42, 14), white, u, 0.28, S + 0.7); c.add(new OctahedronGeometry(0.6, 1), M.hedge, u, 1, S + 0.7, u); c.solid(u, S + 0.7, 0.6, 0.8, 0.6); }
    // Ramp-like walk from the road with rails on both sides.
    floor([-47.6, 98.7, -31, 101.4], path, 0.072, 2.4); for (const v of [98.7, 101.4]) { c.box(-45.4, v - 0.08, -32.4, v + 0.08, 0, 0.14, concrete); for (let i = 0; i < 3; i++) c.railing([[-45.4 + i * 4.33, v], [-45.4 + (i + 1) * 4.33, v]], 0.05); }
  }

  // ---------------------------------------------------------------- Ground
  area([[-138.9, 240.6], [-139.3, 246.5], [-94, 243.4], [-56, 244.2], [-56, 237], [-94, 237]], pale, 0.066, 2.4); floor([-92.6, 243.4, -85.4, 263], pale, 0.066, 2.4); floor([-100, 243.2, -92.6, 256], dirt, 0.062, 2.4);
  area([[-56, 236.6], [-56, 252.5], [-39.6, 252.5], [-36.4, 252.5], [-36.4, 244.6], [-27.6, 244], [-27.6, 236.6]], setts, 0.068, 2.4); floor([-77, 234, -56.4, 236.9], setts, 0.064, 2.4);
  g.box(-77, 236.92, -56.4, 237.02, 0.02, 0.075, M.line);
  // Low brick walls and the ramp rail by the road.
  for (const [p, q, x, y] of [[-36.4, 246, -29.8, 246.5], [-36.6, 246, -36.2, 252.4], [-34.4, 235.9, -29.6, 236.4]] as const) { g.box(p, q, x, y, 0, 0.42, orange, true); g.box(p - 0.04, q - 0.04, x + 0.04, y + 0.04, 0.42, 0.5, red); }
  g.railing([[-55, 236.3], [-48, 236.3]]); g.railing([[-48, 236.3], [-41, 236.3]]);
  // Lakeside: retaining wall below 未來學院.
  g.box(-84, 277.6, -40, 278, 0, 0.55, concrete, true); shrubs(g, -84, 275.6, -54, 277.2, 40, 0.45, 0.6);
  // 設計工坊: entrance apron and slab path, brick bike yard on the north, letters on the lawn.
  area([[-86.1, 171.6], [-86.1, 183.2], [-84, 182.4], [-82.4, 180.2], [-81.8, 177.4], [-82.4, 174.6], [-84, 172.4]], pink, 0.07, 1.2); area([[-82.2, 175.4], [-82.2, 179.4], [-79.4, 178.8], [-79.4, 175.6]], pale, 0.069, 2.4);
  floor([-120, 231.4, -91.6, 236.3], path, 0.064, 2.4);
  floor([-121, 163.6, -86.6, 167.6], pink, 0.062, 1.2);
  letters(-79.2, 202.6, 6.2, 1.55, 0.05, '創意工場'); letters(-79.2, 194.2, 4, 1.15, 1.2, 'IDEA'); letters(-79.2, 193.4, 6.6, 1.15, 0.05, 'FACTORY'); g.solid(-79.3, 197.8, 0.5, 2, 16);
  for (let i = 0; i < 46; i++) { const v = 189 + rnd(i) * 31, u = -80.9 + rnd(i + 60) * 0.7, h = 0.9 + rnd(i + 20) * 0.7; for (let k = 0; k < 5; k++) g.add(new ConeGeometry(0.1, h, 4).scale(1, 1, 0.3).translate(0, h / 2, 0).rotateX(0.35 + (k % 2) * 0.3), crimson, u, 0.35, v, k * 1.26 + i, false); g.box(u - 0.02, v - 0.02, u + 0.02, v + 0.02, 0, 0.4, M.husk); }
  for (const [u0, u1, v] of RACKS) rack(g, u0, u1, v);
  floor([-122.4, 249, -105.6, 257.4], pale, 0.062, 2.4);

  // ---------------------------------------------------------------- Planting
  const tone = (hex: number): Material => { const m = tracker.material(mats.canopy.clone()); m.color.setHex(hex); return m; };
  const leaf = tone(0x55833a), light = tone(0x7fa347), deep = tone(0x3f6b30), dusk = std(0x3f6240, { roughness: 1 });
  const plant = (m: Material, list: readonly (readonly [number, number, number])[]): void => {
    for (const [u, v, s] of list) { for (const [geo, q] of [[tree.trunk, mats.trunk], [tree.canopy, m]] as const) g.add(geo.clone(), q, u, 0, v, u * 2 + v).scale.setScalar(s); g.solid(u, v, 0.5 * s, 3, 0.5 * s); }
  };
  const line = (from: P, to: P, n: number, s: number): [number, number, number][] => Array.from({ length: n }, (_, i) => { const k = n > 1 ? i / (n - 1) : 0; return [from[0] + (to[0] - from[0]) * k + (rnd(i + from[1]) - 0.5), from[1] + (to[1] - from[1]) * k + (rnd(i * 3 + from[0]) - 0.5), s + rnd(i + to[1]) * 0.25]; });
  plant(leaf, [
    ...line([-90, 84.4], [-36, 84.4], 9, 1.35), [-43, 90.4, 1.2], [-36.4, 91, 1.2], [-91, 92, 1.3], ...line([-41.4, 144], [-38.6, 170], 4, 1.2), [-41.6, 128, 1.1],
    ...line([-124, 171], [-124.6, 184], 3, 1), ...line([-125.6, 217], [-125.8, 231], 3, 1.05), ...line([-112, 114], [-117, 150], 5, 1.3), [-104.6, 160, 1.2],
    [-64, 186, 1.2], [-61, 191.4, 1.25], [-66.4, 194.4, 1.15], [-72, 219.4, 1.15], [-47, 216.4, 1.15], ...line([-101.6, 262], [-88, 270], 4, 1.25), [-36, 258.6, 0.85], [-35.4, 270.6, 1], [-33, 249.6, 0.9],
  ]);
  plant(light, [[-88.8, 247, 0.7], [-89.6, 266, 0.8], [-96.6, 249.4, 0.75], [-103, 247.6, 0.7], [-46.2, 104.4, 0.72], [-57.6, 145.6, 0.9], [-43, 222, 0.9]]);
  plant(deep, [[-83.6, 103.4, 1.75], [-42.8, 113.6, 1.8], [-62.6, 135.4, 1.35], [-90, 122, 1.5]]);
  /** Bald cypress: a narrow cone of drooping tiers. */
  const cypress = (u: number, v: number, h: number): void => {
    g.add(new CylinderGeometry(0.09, 0.26, h * 0.9, 8), mats.trunk, u, h * 0.45, v); g.solid(u, v, 0.5, 3, 0.5);
    for (let i = 0; i < 7; i++) { const k = i / 7, r = h * 0.21 * (1 - k * 0.82); g.add(new ConeGeometry(r, h * 0.24, 9), dusk, u + (rnd(i + u) - 0.5) * 0.3, h * (0.25 + k * 0.68), v + (rnd(i + v) - 0.5) * 0.3, i, true); }
  };
  for (const [u, v, h] of [[-83.4, 146, 9], [-83, 153.6, 7.6], [-82.6, 162, 8.4], [-60, 139.2, 9.4], [-64.4, 138.6, 8], [-59.8, 144.4, 8.6], [-42.6, 121.4, 9.2], [-88.6, 134, 8]] as const) cypress(u, v, h);
  const bark = std(0x8b7d6b, { roughness: 1 });
  /** Fan palm: ringed trunk, a skirt of dry leaves, a round head of flat fans. */
  const fan = (u: number, v: number, h: number): void => {
    g.add(new CylinderGeometry(0.13, 0.2, h, 10), bark, u, h / 2, v); g.solid(u, v, 0.4, 3, 0.4);
    for (let i = 0; i < 11; i++) g.add(new ConeGeometry(0.2, 1, 4, 1).scale(1, 1, 0.2).translate(0, -0.45, 0).rotateX(-0.22 - (i % 2) * 0.2), M.husk, u, h, v, i * 0.57, false);
    for (let i = 0; i < 26; i++) { // stalk and a drooping fan
      const t = 0.15 + (i % 5) * 0.4, q = i * 2.4, L = 0.95;
      g.add(new ConeGeometry(0.03, L, 3, 1).translate(0, L / 2, 0).rotateX(t), M.frond, u, h, v, q, false);
      g.add(new ConeGeometry(0.5, 1, 6, 1).rotateX(Math.PI).scale(1, 1, 0.14).translate(0, 0.4, 0).rotateX(0.45).translate(0, L - 0.1, 0).rotateX(t), M.frond, u, h, v, q, false);
    }
  };
  for (const [u, v, h] of [[-77.6, 94.6, 3.4], [-80.4, 92, 3], [-82.6, 95, 3.6], [-81, 88.4, 3.2], [-78.4, 103, 2.8], [-86, 90, 3.4], [-90.6, 246.8, 3], [-88.6, 272.6, 3.4]] as const) fan(u, v, h);
  for (const [u, v, h] of [[-36.4, 97, 6.4], [-40.4, 96.2, 7], [-36.8, 103.2, 6.8]] as const) fan(u, v, h);
  shrubs(g, -80.6, 208, -78.4, 220.6, 26, 0.75, 0.75); shrubs(g, -47.2, 102.2, -43.6, 104.2, 12, 0.6, 0.6);
  for (let i = 0; i < 18; i++) g.add(new OctahedronGeometry(0.12, 0), blush, -80.6 + rnd(i) * 2.2, 1.35 + rnd(i + 9) * 0.3, 208 + rnd(i + 30) * 12.6, i, false);
  // Boulders round the pond, the scenic rocks on the tongue of land, the inscribed stone by the ramp.
  const boulder = (u: number, v: number, s: number, tall = 0.7): void => { g.add(new IcosahedronGeometry(s, 1).scale(1, tall, 0.8 + rnd(u) * 0.4), rock, u, s * tall * 0.45, v, u + v); if (s > 0.6) g.solid(u, v, s * 1.5, s * tall * 1.2, s * 1.5); };
  for (const [u, v, s, t] of [[-66.4, 131.6, 1, 1.9], [-65.2, 132.6, 0.9, 1.5], [-67, 133.6, 0.8, 1], [-62.6, 131.2, 0.8, 0.7], [-55, 141.4, 0.8, 0.6], [-81, 144, 0.9, 0.6], [-81.4, 158, 0.7, 0.6], [-88.6, 116, 0.8, 0.6], [-79, 176 - 1.6, 0.6, 0.6], [-43.4, 117, 0.7, 0.6], [-74.6, 181, 0.7, 0.7], [-73.4, 182, 0.5, 0.8]] as const) boulder(u, v, s, t);
  boulder(-40.2, 104.2, 0.95, 1.25); g.add(new PlaneGeometry(0.8, 0.8), words(0.8, 0.8, [['荷池', 0.42, 0.5]], '#7a2f2a'), -39.36, 0.75, 104.2, Math.PI / 2, false);
  // Stone table and stools under the trees, bollard lights along the walk, two lamp posts.
  for (const [u, v] of [[-38.6, 136.4], [-39.4, 158]] as const) { g.add(new CylinderGeometry(0.75, 0.75, 0.12, 14), concrete, u, 0.72, v); g.add(new CylinderGeometry(0.28, 0.36, 0.66, 10), concrete, u, 0.33, v); g.solid(u, v, 1.2, 0.8, 1.2); for (let i = 0; i < 4; i++) { const q = i * 1.57 + 0.4; g.add(new CylinderGeometry(0.24, 0.24, 0.42, 10), concrete, u + Math.cos(q) * 1.3, 0.21, v + Math.sin(q) * 1.3); } }
  for (let u = -112; u < -76; u += 6) { g.add(new CylinderGeometry(0.09, 0.09, 0.8, 10), M.dark, u, 0.4, 97.6); g.add(new SphereGeometry(0.1, 10, 6), white, u, 0.82, 97.6, 0, false); }
  const lampPost = (u: number, v: number): void => { g.add(new CylinderGeometry(0.06, 0.09, 6, 10), gutter, u, 3, v); g.box(u - 0.9, v - 0.12, u, v + 0.12, 5.95, 6.05, gutter); g.solid(u, v, 0.3, 4, 0.3); };
  for (const [u, v] of [[-90.4, 244.8], [-78.6, 184.6], [-56.8, 234], [-46, 178.4]] as const) lampPost(u, v);

  // Scooters in 設計工坊's west yard, behind the fence: only to look at, not to ride (使用者 2026-12-27).
  const scooter = scooterGeometry(), paints = SCOOTER_COLOURS.map((hex) => std(hex, { roughness: 0.45, metalness: 0.2 })), trim = std(0x24262a, { roughness: 0.7 });
  for (let v = 216.6, k = 0; v < 231; v += 0.85, k++) {
    if (rnd(k * 5 + 2) > 0.8) continue;
    const turn = Math.PI / 2 - (rnd(k) - 0.5) * 0.25;
    g.add(scooter.body, paints[Math.floor(rnd(k * 3 + 1) * paints.length)]!, -123.1, 0, v, turn); g.add(scooter.dark, trim, -123.1, 0, v, turn); g.solid(-123.1, v, 1.7, 0.9, 0.5);
  }

  return kit.finish();
}
