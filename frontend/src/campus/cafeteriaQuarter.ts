import {
  BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, ExtrudeGeometry, OctahedronGeometry, PlaneGeometry, Shape, SphereGeometry,
  type Material, type MeshStandardMaterial, type Scene,
} from 'three';
import type { LooseVehicle } from '../bikes/bikeSystem';
import type { ResourceTracker } from '../core/resources';
import type { RAPIER } from '../physics/physics';
import type { CampusData, Ring } from './campusTypes';
import { buildPassage, pine } from './cafeteriaPassage';
import { CAFETERIA_ID } from './customFacades';
import { poly, rnd, type P } from './groundMesh';
import { quarterParts } from './quarterParts';
import { createStoneKit, wingRing, world, type Frame, type Opening } from './stoneKit';

/**
 * 學生餐廳的外觀與四周（照 Google 街景 2024-07 環景與俯視圖）。中間穿廊在 cafeteriaPassage.ts，用餐區室內不動；這裡只在外牆外面包皮、
 * 在一樓屋頂（SHELL）以上加二樓量體。
 *  - 灰色洗石子兩層樓：南面主棟六開間（上排藍灰凹框小方窗、下排黑框大窗，兩端灰磁磚格）、正門旁深色磁磚塔與綠玻璃直帶、正門上方 X 形桁架空橋。
 *  - 西半棟一樓白牆黑框窗、二樓後退露台，兩片木色天花的翹屋頂；西南角深色磁磚塊。北翼只有一層，廚房兩排小方窗。
 *  - 東側鐵皮棚與深色格柵圍籬；南側石磚廣場、腳踏車棚、行道樹、仙丹花綠籬；北側草坪踏石與矮松。
 * 座標用平面圖的 (u, v)：跟 public/data/buildings/plan-234786939.json 同一組數字。
 */
const C = Math.cos((11 * Math.PI) / 180), S = Math.sin((11 * Math.PI) / 180);
/** Same transform as the plan's (349°, plan centroid 49.025, 71.866 → world 156.385, 219.218). */
const CAF: Frame = { o: [156.385 - 49.025 * C - 71.866 * S, 219.218 + 49.025 * S - 71.866 * C], c: C, s: S };
/** Top of the ground floor: the campus shell stops here, the upper floor is built below. */
const SHELL = 4.3;
const SHED = [49, 91.6, 87, 94] as const, YARD = [97.4, 65.4, 105.2, 83.6] as const;
const STAIR = [12, 64.9, 17.8, 66.3] as const;

export function reshapeCafeteria(campus: CampusData): void {
  const b = campus.buildings.find((q) => q.id === CAFETERIA_ID);
  if (b) Object.assign(b, { height: SHELL, levels: 1 });
}

/** Routes go round these. */
export const cafeteriaBlockers = (): Ring[] => [
  [...YARD], [...STAIR], [SHED[0] + 1, 92.6, SHED[2], 93.6], [21.1, 84.7, 27.3, 88], [38.6, 84.5, 43.3, 89.6], [8.7, 75.3, 13, 80], [91.6, 86.4, 103.6, 92.4],
].map(([u0, v0, u1, v1]) => wingRing(CAF, [u0!, v0!, u1!, v1!, 0]));
/** No scattered trees or props: planted by hand below. */
export const cafeteriaClearings = (): Ring[] => [wingRing(CAF, [2, 84, 108, 95, 0]), wingRing(CAF, [67, 52, 108, 90, 0]), wingRing(CAF, [4, 62, 20, 90, 0]), wingRing(CAF, [15, 92, 42, 98, 0])];

/** Bicycles under the shed. */
export function cafeteriaBikes(): LooseVehicle[] {
  const out: LooseVehicle[] = [];
  for (let u = 53; u < 86; u += 1.1) {
    if (rnd(u * 3.7) > 0.5) continue;
    const [x, z] = world(CAF, u, 92.9), [a, c] = world(CAF, u + (rnd(u) - 0.5) * 0.25, 91.9);
    out.push({ x, z, y: 0.09, yaw: Math.atan2(a - x, c - z), kind: 'bike' });
  }
  return out;
}

export function createCafeteriaQuarter(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, campus: CampusData,
  mats: { trunk: Material; canopy: MeshStandardMaterial }, tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): { dispose(): void } {
  const shell = campus.buildings.find((q) => q.id === CAFETERIA_ID);
  if (!shell) return { dispose: () => undefined };
  const kit = createStoneKit(scene, physics, tracker);
  const { site, M, std, canvas } = kit;
  const parts = quarterParts(kit), { words, pane, lattice, each, rack, shrubs, speckled } = parts;
  const b = site(CAF, '學生餐廳外觀'), g = site(CAF, '學生餐廳四周');
  type Mat = MeshStandardMaterial;

  // ---------------------------------------------------------------- Materials
  /** Small grey mosaic with the pour joints and rain marks; 3.6 m per image. */
  const mosaic = (r: number, gr: number, bl: number, spread: number, joint: string): Mat => std(0xffffff, { roughness: 0.9, map: canvas(512, 512, (q) => {
    q.fillStyle = `rgb(${r - 14},${gr - 14},${bl - 14})`; q.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4096; i++) { const k = Math.round((rnd(i) - 0.5) * spread); q.fillStyle = `rgb(${r + k},${gr + k},${bl + k})`; q.fillRect((i % 64) * 8, (i >> 6) * 8, 7, 7); }
    for (let i = 0; i < 16; i++) { q.fillStyle = 'rgba(50,50,46,0.05)'; q.fillRect(rnd(i + 7) * 500, 0, 5 + rnd(i) * 24, 512); }
    q.fillStyle = joint; q.fillRect(0, 0, 3, 512); q.fillRect(256, 0, 2, 512); q.fillRect(0, 0, 512, 3);
  }, [1 / 3.6, 1 / 3.6]) });
  const wash = mosaic(170, 168, 160, 26, 'rgba(70,70,66,0.55)'), kitchen = mosaic(138, 141, 142, 16, 'rgba(60,62,64,0.5)'), tile = mosaic(74, 82, 92, 30, 'rgba(28,32,38,0.7)');
  const painted = std(0xdcdfdc, { roughness: 0.8 }), slate = std(0x747f8e), cap = std(0x77776f), black = std(0x1c1f22, { roughness: 0.5 }), mesh = std(0x32373b, { roughness: 0.6 });
  const green = std(0x2f8a78, { roughness: 0.15, metalness: 0.35 }), timber = std(0xffffff, { roughness: 0.7, map: canvas(256, 256, (q) => {
    q.fillStyle = '#a8602f'; q.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 16; i++) { q.fillStyle = `rgba(${i % 2 ? '255,190,130' : '70,30,10'},${0.05 + rnd(i) * 0.14})`; q.fillRect(0, i * 16, 256, 15); q.fillStyle = 'rgba(50,22,8,0.55)'; q.fillRect(0, i * 16, 256, 1.5); }
  }, [0.5, 0.5]) });
  const metal = std(0x9ba1a4, { roughness: 0.45, metalness: 0.5 }), rust = std(0x6b3b28), teal = std(0x2c8f8a), red = std(0xb3242b);

  M.tile.color.setHex(0xfffff0); M.tile.color.b = 0.86; // plain grey mosaic in the blind bays

  // ---------------------------------------------------------------- Helpers
  const ring = Array.from({ length: shell.outer.length / 2 }, (_, i): P => {
    const x = shell.outer[i * 2]! - CAF.o[0], z = shell.outer[i * 2 + 1]! - CAF.o[1];
    return [x * CAF.c - z * CAF.s, x * CAF.s + z * CAF.c];
  });
  const corner = (i: number): P => ring[i % ring.length]!;
  const D = 0.4;
  /** Skin on outline wall i, `holes` measured along it. */
  const face = (i: number, H: number, mat: Mat, holes: readonly Opening[] = [], ext = D): void => b.skin(corner(i), corner(i + 1), H, holes, ext, true, D, { mat, cap });
  /** Box standing on the wall a → b: centred `s` along it, from `o0` to `o1` in front of it. */
  const on = (p: P, q: P, s: number, w: number, y0: number, y1: number, o0: number, o1: number, mat: Mat): void => {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]), du = (q[0] - p[0]) / len, dv = (q[1] - p[1]) / len, o = (o0 + o1) / 2;
    b.add(new BoxGeometry(w, y1 - y0, o1 - o0), mat, p[0] + du * s + dv * o, (y0 + y1) / 2, p[1] + dv * s - du * o, Math.atan2(dv, -du), false);
  };
  /** Upper-floor block standing on the shell's roof: walls, a sunk roof, a parapet with its coping. */
  const mass = (u0: number, v0: number, u1: number, v1: number, H: number, mat: Mat, y0 = SHELL - 0.1): void => {
    b.box(u0, v0, u1, v1, y0, H - 0.55, mat, true);
    b.box(u0 + 0.05, v0 + 0.05, u1 - 0.05, v1 - 0.05, H - 0.55, H - 0.5, M.roof);
    for (const [a, c, d, e] of [[u0, v0, u1, v0 + 0.2], [u0, v1 - 0.2, u1, v1], [u0, v0 + 0.2, u0 + 0.2, v1 - 0.2], [u1 - 0.2, v0 + 0.2, u1, v1 - 0.2]] as const) {
      b.box(a, c, d, e, H - 0.55, H, mat, true); b.box(a - 0.03, c - 0.03, d + 0.03, e + 0.03, H, H + 0.1, cap);
    }
  };
  /** Dark mesh balustrade. */
  const guard = (p: P, q: P, y: number): void => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), turn = -Math.atan2(q[1] - p[1], q[0] - p[0]), cu = (p[0] + q[0]) / 2, cv = (p[1] + q[1]) / 2, n = Math.max(1, Math.round(l / 1.6));
    b.add(new BoxGeometry(l, 0.7, 0.03), mesh, cu, y + 0.5, cv, turn);
    for (const h of [0.1, 0.95]) b.add(new BoxGeometry(l, 0.06, 0.07), black, cu, y + h, cv, turn);
    for (let i = 0; i <= n; i++) b.add(new BoxGeometry(0.06, 1, 0.06), black, p[0] + ((q[0] - p[0]) * i) / n, y + 0.5, p[1] + ((q[1] - p[1]) * i) / n, turn);
    b.solid(cu, cv, l, 1.1, 0.1, y, turn);
  };
  type V3 = readonly [u: number, y: number, v: number];
  /** Flat four-cornered sheet seen from both sides. */
  const sheet = (p: readonly [V3, V3, V3, V3], mat: Mat): void => {
    const pos = [p[0], p[1], p[2], p[0], p[2], p[3], p[0], p[2], p[1], p[0], p[3], p[2]].flat(), geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('uv', new BufferAttribute(new Float32Array(pos.length / 3 * 2).map((_, i) => pos[(i >> 1) * 3 + (i % 2 ? 2 : 0)]!), 2));
    geo.computeVertexNormals();
    b.add(geo, mat);
  };
  /** Sloping roof slab: metal above, its own ceiling below, a pale fascia round it. */
  const slab = (p: readonly [V3, V3, V3, V3], t: number, top: Mat, under: Mat, edge: Mat): void => {
    const up = p.map(([u, y, v]): V3 => [u, y + t, v]) as unknown as [V3, V3, V3, V3];
    sheet(up, top); sheet(p, under);
    p.forEach((q, i) => sheet([q, p[(i + 1) % 4]!, up[(i + 1) % 4]!, up[i]!], edge));
  };
  const column = (u: number, v: number, y0: number, y1: number, r: number, mat: Mat, collide = false): void => {
    b.add(new CylinderGeometry(r, r, y1 - y0, 10), mat, u, (y0 + y1) / 2, v);
    if (collide) b.solid(u, v, r * 2, y1 - y0, r * 2, y0);
  };

  // ---------------------------------------------------------------- Main block (the dining hall), two storeys
  const MAIN = 7.9;
  mass(37.75, 59.75, 67.6, 84.25, MAIN, wash); mass(36.1, 59.55, 37.75, 66.6, MAIN, wash); mass(43.2, 84.25, 67.25, 88.05, MAIN, wash);
  // South front: six bays from the east end (s = 0) to the tower.
  {
    const a = corner(12), c = corner(13), glazed = [6, 10, 14, 18], blind = [2, 21.9], upper = (s: number): Opening => ({ s, w: 2.9, y0: 4.35, y1: 6.75, fill: [] });
    face(12, MAIN, wash, [...each(glazed, pane(2.9, 0.95, 3.45, 2)), ...each(blind, lattice(2.9, 0.95, 3.45, 'tile')), ...glazed.map(upper)], 0);
    for (const s of glazed) {
      on(a, c, s, 2.9, 4.35, 6.75, 0.02, 0.14, slate);
      on(a, c, s, 1.25, 5.05, 6.3, 0.14, 0.34, M.white); on(a, c, s, 0.95, 5.2, 6.15, 0.34, 0.35, M.glass); on(a, c, s, 0.05, 5.2, 6.15, 0.35, 0.37, black);
    }
  }
  face(11, MAIN, wash, [], 0); face(2, MAIN, wash); face(3, MAIN, wash, [...each([4.4], lattice(2.8, 0.9, 3.5, 'tile'))], 0);
  face(21, MAIN, wash); face(22, MAIN, wash, [], 0);
  b.skin([40.5, 59.5], [66, 59.85], MAIN, [], 0, true, 0.3, { mat: wash, cap, base: SHELL }); // above the north wing
  for (const v of [69, 73, 77]) b.box(37.66, v - 0.6, 37.74, v + 0.6, 5.1, 6.5, M.glass); // towards the light well

  // North wing: one storey, doors on the lake side, blind tiled bays at the east end.
  face(0, 4.75, wash, [{ s: 4.2, w: 3.6, y0: 0.1, y1: 3.3, rails: 1, fill: [[0.1, 3.3, 'glass']] }, ...each([9.6], pane(3.4, 0.9, 3.3, 1)), ...each([15.4, 21], lattice(3.8, 0.7, 3.5, 'tile'))]);
  face(1, 4.75, wash, each([4], lattice(2.9, 0.9, 3.5, 'tile'))); face(23, 4.75, wash, each([4], lattice(2.9, 0.9, 3.5, 'tile')));

  // Kitchen: darker, two rows of small openings, pipes, condensers and a wall fan.
  const KIT = 7.1, small = (y: number, w = 1.15, h = 0.75) => (s: number): Opening => ({ s, w, y0: y, y1: y + h, fill: [[y, y + h, 'glass']] });
  mass(67.6, 68.45, 89.5, 84.15, KIT, kitchen);
  face(4, KIT, kitchen, each([3, 5.3, 7.6, 9.9, 12.6, 15.6, 18.6], small(2.1), small(4.9))); face(5, KIT, kitchen, [], 0);
  face(6, 4.75, kitchen, [], 0); face(7, 4.75, kitchen, each([2, 5.4], small(2.3))); face(8, 4.75, kitchen); face(9, KIT, kitchen, [], 0);
  face(10, KIT, kitchen, [...each([5.2, 7.2, 9.2, 11.2], small(3, 0.9, 0.7)), ...each([12.6, 14.4, 16.2, 18], small(5.3, 0.6, 0.6))]);
  {
    const a = corner(4), c = corner(5), e = corner(10), f = corner(11);
    for (const s of [6.4, 13.9]) { on(a, c, s, 0.95, 1.1, 1.75, D, D + 0.4, M.white); on(a, c, s, 0.5, 1.2, 1.65, D + 0.4, D + 0.42, black); }
    on(a, c, 11, 20, 4, 4.07, D, D + 0.08, M.white); on(a, c, 20.2, 1.5, 3.2, 4.7, D, D + 0.5, metal); on(a, c, 20.2, 1.1, 3.4, 4.5, D + 0.5, D + 0.52, black);
    for (const s of [1, 21]) on(a, c, s, 0.09, 0, KIT, D, D + 0.1, M.white);
    on(e, f, 20.6, 0.1, 0, KIT, D, D + 0.12, red);
    // Glazed cage against the south wall.
    for (let k = 0; k <= 4; k++) on(e, f, 1.4 + k * 1.9, 0.07, 0, 2.2, D + 1.3, D + 1.37, M.white);
    for (const y of [0.05, 1.05, 2.13]) on(e, f, 5.2, 7.6, y, y + 0.07, D + 1.3, D + 1.37, M.white);
    on(e, f, 5.2, 7.6, 0.1, 2.1, D + 1.32, D + 1.34, M.glass); on(e, f, 5.2, 7.7, 2.2, 2.26, D, D + 1.45, metal);
    b.solid(83.7, 85.8, 7.7, 2.2, 1.5, 0);
  }
  mass(68.35, 65.2, 70.2, 68, 4.3, kitchen, 0); b.box(70.2, 66.3, 70.24, 66.9, 2.4, 3.2, M.dark); // stub against the hall

  // ---------------------------------------------------------------- Entrance: tiled tower, truss bridge, light-well parapet
  const TOWER = 8.8;
  b.box(38.72, 84.72, 39.02, 88.56, 0, TOWER, slate, true); b.box(38.72, 88.55, 43.25, 89.5, 0, TOWER, tile, true);
  b.box(39.02, 84.3, 43.25, 88.55, SHELL + 0.05, TOWER - 0.4, tile, true); b.box(38.66, 84.25, 43.3, 89.56, TOWER, TOWER + 0.12, cap); b.box(39.02, 84.3, 43.25, 88.55, TOWER - 0.4, TOWER, tile);
  b.box(41, 89.5, 42.9, 89.56, 0.35, 8.2, green); for (const u of [40.96, 41.92, 42.86]) b.box(u, 89.5, u + 0.07, 89.62, 0.35, 8.2, mesh);
  for (let y = 0.35; y < 8.3; y += 1.3) b.box(40.96, 89.5, 42.93, 89.6, y, y + 0.06, mesh);
  b.box(29.05, 84.28, 37.6, 84.5, 3.3, 6.3, slate); // behind the truss
  buildPassage(kit, parts, b, wash, slate);
  b.box(29.05, 78.1, 37.7, 84.28, SHELL, 6.9, wash, true); b.box(29.05, 84.28, 37.75, 84.56, 6.1, 7, wash); b.box(29, 78, 37.8, 84.6, 7, 7.1, cap); b.box(29.05, 84.28, 37.75, 84.5, 6.9, 7, wash);
  b.add(new PlaneGeometry(4.8, 0.66), words(4.8, 0.66, [['學生餐廳', 0.82, 0.54]], '#2b2f33'), 33.3, 6.56, 84.575, 0, false);
  for (const [a, c, d, e] of [[29.05, 70.3, 30.82, 78.1], [35.54, 70.3, 37.7, 78.1], [30.82, 70.3, 35.54, 72.02], [30.82, 76.53, 35.54, 78.1]] as const) b.box(a, c, d, e, SHELL, 4.95, wash, true);
  for (const [a, c, d, e] of [[30.75, 72, 35.6, 72.05], [30.75, 76.5, 35.6, 76.55], [30.75, 72, 30.8, 76.55], [35.55, 72, 35.6, 76.55]] as const) for (const y of [5.15, 5.4, 5.65, 5.9]) b.box(a, c, d, e, y, y + 0.05, M.white);
  for (const u of [30.75, 33.15, 35.55]) for (const v of [72, 76.5]) b.box(u, v, u + 0.05, v + 0.05, 4.95, 5.95, M.white);
  b.box(37.66, 84.4, 38.7, 84.8, 0, MAIN, wash, true); b.add(new PlaneGeometry(0.75, 1.15), words(0.75, 1.15, [['學生', 0.24, 0.24], ['餐廳', 0.24, 0.52], ['營業中', 0.17, 0.82]], '#ffffff', '#b3242b'), 38.18, 2.5, 84.82, 0, false);

  // ---------------------------------------------------------------- West half (國際園地)
  const SOUTH = (u: number): P => [u, 84.36 - ((39.18 - u) / 30.59) * 0.47];
  b.box(13.3, 84.9, 13.62, 85.02, 1.05, 1.4, M.white); b.box(14, 84.28, 14.45, 84.42, 1.25, 1.5, M.dark); for (const [a, d] of [[13.42, 13.46], [13.52, 13.56]] as const) b.box(a, 84.92, d, 84.96, 0, 1.05, M.steel); // switch box and conduits
  // Plain block by the entrance with the tiled recess, the low wall under the terrace, the dark tiled corner.
  b.skin(SOUTH(29), SOUTH(24.4), 8.3, [...each([1.9], lattice(2.5, 0.5, 3.6, 'tile')), { s: 3.55, w: 0.5, y0: 0.5, y1: 3.6, fill: [[0.5, 3.6, 'louvre']] }], D, true, 0.55, { mat: wash, cap }); mass(24.45, 79.2, 29.02, 83.95, 8.3, wash);
  b.skin(SOUTH(24.4), SOUTH(13.8), 4.75, each([2, 4.2, 6.4, 8.6], small(2.3, 0.75, 0.75)), 0, true, D, { mat: wash, cap }); guard([13.9, 83.9], [24.4, 84], 4.85);
  b.skin(SOUTH(13.8), corner(15), 8.4, [...each([1.5, 3.55], small(2.35, 0.82, 1.15)), ...each([1.75], small(6.55, 0.85, 0.75))], 0.55, true, 0.5, { mat: tile, cap });
  b.skin(corner(15), corner(16), 8.4, [], 0, true, 0.5, { mat: painted, cap }); mass(8.65, 80.15, 13.8, 83.9, 8.4, painted);
  b.box(8.7, 79.7, 13.6, 80.1, SHELL, 8.4, painted);
  const big = (w: number) => pane(w, 0.75, 3.35, 2);
  face(17, 4.4, painted, each([2.45], big(3.3)), 0); face(18, 4.4, painted, each([2.2], big(2.9)), 0); face(19, 4.4, painted, each([2.5, 6.3], big(3.1)));
  // Terrace side: thin, the plan's lettering stands on this wall.
  {
    const a = corner(20), c = corner(21);
    on(a, c, 5.72, 11.44, 0, 4.4, 0, 0.16, painted); on(a, c, 14.7, 6.6, 3.62, 4.4, 0, 0.16, painted); on(a, c, 17.9, 0.2, 0, 4.4, 0, 0.16, painted);
    b.solid(23.4, 66.6, 11.4, 4.4, 0.3);
    for (const s of [3.4]) { on(a, c, s, 5, 0.7, 3.2, 0.16, 0.19, M.glass); for (let k = 0; k <= 4; k++) on(a, c, s - 2.5 + k * 1.25, 0.07, 0.7, 3.2, 0.19, 0.23, black); for (const y of [0.7, 2.4, 3.13]) on(a, c, s, 5, y, y + 0.07, 0.19, 0.23, black); }
  }
  // Upper floor set back behind its terraces; the white end leans out over the lawn.
  mass(18.4, 71.2, 28.95, 79.2, 7.7, wash); mass(14.6, 67.4, 18.4, 79.2, 7.7, painted);
  b.add(new ExtrudeGeometry(((): Shape => { const q = new Shape(); q.moveTo(14.6, SHELL - 0.08); q.lineTo(17.32, SHELL - 0.08); q.lineTo(17.32, 3.45); q.closePath(); return q; })(), { depth: 7.4, bevelEnabled: false }), painted, 0, 0, 67.6);
  for (const [u0, u1] of [[18.9, 23.6], [24.4, 28.6]] as const) { b.box(u0, 71.12, u1, 71.2, 4.9, 7, M.glass); for (let u = u0; u <= u1 + 0.01; u += (u1 - u0) / 4) b.box(u - 0.035, 71.06, u + 0.035, 71.14, 4.9, 7, black); }
  b.box(14.52, 69, 14.6, 73.6, 5, 7, M.glass); for (let v = 69; v <= 73.7; v += 1.15) b.box(14.47, v - 0.035, 14.55, v + 0.035, 5, 7, black);
  b.box(15, 79.2, 24.2, 79.27, 4.7, 6.9, M.glass); for (let u = 15; u < 24.4; u += 1.15) b.box(u - 0.035, 79.2, u + 0.035, 79.33, 4.7, 6.9, black);
  guard([18.5, 66.5], [29, 66.7], SHELL + 0.1); guard([29.1, 66.7], [36, 66.8], SHELL + 0.1);
  // Two lifted roofs with timber ceilings.
  slab([[17, 8.2, 61.6], [23, 9.7, 61.2], [23, 8, 72.4], [17, 7.9, 72.4]], 0.28, metal, timber, M.white);
  slab([[23, 9.7, 61.2], [30.5, 8.7, 61.8], [30.5, 7.8, 72.4], [23, 8, 72.4]], 0.28, metal, timber, M.white);
  slab([[5.4, 9.1, 74.4], [14.6, 7.8, 74.4], [14.6, 7.8, 80.4], [5.4, 9.1, 80.4]], 0.28, metal, timber, M.white);
  slab([[14, 7.85, 78.9], [24.4, 7.85, 78.9], [24.4, 8.35, 83.4], [14, 8.35, 83.4]], 0.24, metal, timber, M.white);
  for (const u of [17.5, 21]) column(u, 83, SHELL, 8.25, 0.09, black);
  for (const [u, v, y] of [[20, 67.2, 8.4], [23.2, 67.2, 8.75], [26.6, 67.2, 8.3], [28.4, 67.2, 8.1]] as const) column(u, v, SHELL, y, 0.13, M.white, true);
  // White loggia under the western roof.
  b.box(8.75, 75.4, 13.05, 79.95, 4, SHELL + 0.05, painted, true); b.box(8.75, 75.4, 13.05, 79.95, 0, 0.16, M.plinth, true);
  for (const [u, v] of [[8.75, 75.4], [8.75, 79.5], [12.1, 75.4]] as const) b.box(u, v, u + 0.5, v + 0.45, 0, 4, painted, true);
  for (const y of [0.55, 0.85, 1.15]) { b.box(8.95, 75.8, 9, 79.5, y, y + 0.04, M.steel); b.box(9.2, 75.6, 12.1, 75.64, y, y + 0.04, M.steel); }
  b.solid(8.98, 77.6, 0.1, 1.2, 3.8); b.solid(10.7, 75.6, 3, 1.2, 0.1);
  guard([8.8, 75.45], [14.5, 75.45], SHELL + 0.05); guard([8.8, 75.45], [8.8, 79.7], SHELL + 0.05); column(9.4, 76, SHELL, 8.4, 0.11, M.white, true); column(9.4, 79.3, SHELL, 8.4, 0.11, M.white, true);
  // Outside stair up to the terrace.
  {
    const [u0, v0, u1, v1] = STAIR, n = 18, H = SHELL + 0.1, run = (u1 - u0) / n;
    for (let i = 0; i < n; i++) b.box(u0 + i * run, v0, u0 + (i + 1) * run + 0.04, v1, Math.max(0, (H * (i + 1)) / n - 0.34), (H * (i + 1)) / n, M.plinth, true);
    b.box(u1, v0, u1 + 1.5, v1 + 0.3, H - 0.25, H, M.plinth, true); for (const u of [15, 17.2]) b.box(u, v0 + 0.5, u + 0.28, v0 + 0.8, 0, (H * (u - u0)) / (u1 - u0) - 0.3, M.white, true);
    for (const v of [v0 + 0.05, v1 - 0.05]) for (const h of [0.5, 0.95]) b.add(new BoxGeometry(Math.hypot(u1 - u0, H), 0.05, 0.05).rotateZ(Math.atan2(H, u1 - u0)), M.white, (u0 + u1) / 2, H / 2 + h, v);
    for (const v of [v0 + 0.05, v1 - 0.05]) for (let i = 0; i <= n; i += 3) { const u = u0 + i * run; b.box(u - 0.025, v - 0.025, u + 0.025, v + 0.025, (H * i) / n, (H * i) / n + 1, M.white); }
    guard([u1, v0 + 0.03], [u1 + 1.5, v0 + 0.03], H); guard([u1 + 1.47, v0], [u1 + 1.47, v1 + 0.2], H);
  }

  // ---------------------------------------------------------------- Roofscape (aerial view)
  {
    const r = MAIN - 0.5, k = KIT - 0.5;
    for (let u = 40; u < 58; u += 3) b.box(u, 61, u + 2.5, 63.4, r, r + 0.35, M.solar);
    for (const [u, v] of [[50, 74], [59, 73.5]] as const) {
      b.box(u - 1.7, v - 1.7, u + 1.7, v + 1.7, r, r + 0.3, M.plinth); b.add(new CylinderGeometry(1.3, 1.5, 2, 20), M.white, u, r + 1.3, v); b.add(new CylinderGeometry(0.9, 0.9, 0.3, 20), M.dark, u, r + 2.4, v);
    }
    b.box(62.5, 67, 67.2, 73.5, r, r + 2.2, wash, true); b.box(62.4, 66.9, 67.3, 73.6, r + 2.2, r + 2.32, cap);
    b.units(40.5, 79, 6, r); b.units(54, 82, 4, r); b.units(71, 72, 5, k); b.units(71, 78, 4, k); b.units(44, 54.5, 4, SHELL);
    for (const u of [43, 47.4]) { b.add(new CylinderGeometry(0.75, 0.75, 1.5, 18), M.steel, u, r + 1, 68.5); b.box(u - 0.8, 67.7, u + 0.8, 69.3, r, r + 0.25, M.plinth); }
    for (let u = 52; u < 66; u += 2.4) { b.box(u, 65, u + 1.7, 65.5, r, r + 0.3, M.plinth); }
  }

  // ---------------------------------------------------------------- East: covered plant yard behind a slatted fence
  {
    const [u0, v0, u1, v1] = YARD;
    b.box(93.95, 66.2, 97.3, 83, 3.1, 3.24, rust); for (const v of [66.5, 82.7]) b.box(97, v - 0.1, 97.2, v + 0.1, 0, 3.1, metal, true);
    slab([[u0 - 0.9, 3.95, v0 - 1.2], [u1 + 1.1, 4.7, v0 - 1.2], [u1 + 1.1, 4.7, v1 + 1], [u0 - 0.9, 3.95, v1 + 1]], 0.22, metal, rust, metal);
    for (let i = 0; i <= 4; i++) { const v = v0 + 0.15 + ((v1 - v0 - 0.3) * i) / 4; for (const [u, h] of [[u0 + 0.2, 4], [u1 - 0.1, 4.6]] as const) b.box(u - 0.1, v - 0.1, u + 0.1, v + 0.1, 0, h, metal, true); b.add(new BoxGeometry(u1 - u0 + 1.8, 0.16, 0.1).rotateZ(0.077), metal, (u0 + u1) / 2, 4.2, v); }
    g.add(poly([[u0, v0], [u0, v1], [u1, v1], [u1, v0]], 0.07, 1), speckled('#a8a59b', 'rgba(60,58,52,0.15)'), 0, 0, 0, 0, false);
    const slats = (along: 'u' | 'v', line: number, a: number, c: number): void => {
      for (let p = a; p < c; p += 0.24) if (along === 'u') b.box(p, line - 0.06, p + 0.11, line + 0.06, 0.08, 2.5, black); else b.box(line - 0.06, p, line + 0.06, p + 0.11, 0.08, 2.5, black);
      if (along === 'u') { b.box(a, line - 0.02, c, line + 0.02, 0.1, 2.45, mesh); b.solid((a + c) / 2, line, c - a, 2.5, 0.15); } else { b.box(line - 0.02, a, line + 0.02, c, 0.1, 2.45, mesh); b.solid(line, (a + c) / 2, 0.15, 2.5, c - a); }
    };
    slats('u', v0, u0, u1); slats('v', u1, v0, 74); slats('v', u0, v0, 72);
    // White-framed mesh on the other half.
    for (const y of [0.1, 1.25, 2.4]) { b.box(u1 - 0.03, 74, u1 + 0.03, v1, y, y + 0.07, M.white); b.box(u0, v1 - 0.03, u1, v1 + 0.03, y, y + 0.07, M.white); }
    for (let v = 74; v <= v1; v += 1.6) b.box(u1 - 0.03, v - 0.03, u1 + 0.03, v + 0.03, 0, 2.45, M.white); for (let u = u0; u <= u1; u += 1.56) b.box(u - 0.03, v1 - 0.03, u + 0.03, v1 + 0.03, 0, 2.45, M.white);
    b.solid(u1, (74 + v1) / 2, 0.12, 2.5, v1 - 74); b.solid((u0 + u1) / 2, v1, u1 - u0, 2.5, 0.12); b.solid(u0, (72 + v1) / 2, 0.12, 2.5, v1 - 72);
    for (const [u, v, w, d, h, m] of [[99, 76, 2, 1.5, 1.9, metal], [99, 79.4, 2.2, 1.6, 2.1, M.white], [102.4, 77, 1.4, 2.4, 1.7, metal], [100, 68.5, 3, 2, 2.9, teal], [103, 80.8, 1.1, 1.1, 1.5, M.white]] as const) b.box(u, v, u + w, v + d, 0.07, h, m, true);
    b.box(95, 84.3, 95.9, 84.8, 0, 1.4, red, true); // hydrant cabinet
  }

  // ---------------------------------------------------------------- Ground
  const layer = (m: Mat, n: number): Mat => { m.polygonOffset = true; m.polygonOffsetFactor = -n; m.polygonOffsetUnits = -2 * n; return m; };
  const area = (pts: readonly P[], mat: Mat, y = 0.065): void => { g.add(poly(pts, y, 1), mat, 0, 0, 0, 0, false); };
  const floor = (u0: number, v0: number, u1: number, v1: number, mat: Mat, y = 0.065): void => area([[u0, v0], [u0, v1], [u1, v1], [u1, v0]], mat, y);
  const brick = layer(std(0xffffff, { roughness: 0.95, map: canvas(512, 512, (q) => {
    q.fillStyle = '#6c7075'; q.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 128; i++) { const r = i >> 3, k = Math.round(rnd(i) * 26); q.fillStyle = `rgb(${138 + k},${142 + k},${146 + k})`; for (const w of [0, 512]) q.fillRect((i % 8) * 64 + (r % 2) * 32 - w + 1.5, r * 32 + 1.5, 61, 29); if (r % 2 === 0) continue; }
  }, [1 / 1.6, 1 / 1.6]) }), 3);
  const conc = speckled('#b3b0a6', 'rgba(70,66,58,0.14)'); conc.map!.repeat.set(0.3, 0.3); layer(conc, 3);
  const turf = layer(std(0x86a552, { roughness: 1 }), 1), stone = std(0xa39d8c, { flatShading: true }), kerb = std(0xa9a79f);
  area([[29, 86.9], [27.3, 86.45], [27.3, 88], [24, 89.4], [17, 93], [11, 98], [10, 100.8], [46, 100.8], [44.6, 96.5], [43.6, 89.7], [38, 89.6], [38, 86.9]], brick); // the forecourt
  area([[10, 100.8], [10, 102.6], [46, 102.6], [46, 100.8]], brick, 0.066);
  floor(10, 102.6, 22, 104.3, brick, 0.0655);
  floor(44.4, 96.2, 104, 98.2, brick, 0.067); // path along the trees
  floor(SHED[0], 91.2, SHED[2] + 0.4, 94.3, conc, 0.07); area([[49, 94.3], [48.4, 96.2], [52.6, 96.2], [52.6, 94.3]], conc, 0.069);
  for (const [u0, v0, u1, v1] of [[52.6, 94.3, 87.4, 94.42], [48.88, 91.2, 49, 94.3], [87.4, 91.2, 87.52, 94.42]] as const) g.box(u0, v0, u1, v1, 0, 0.16, kerb);
  floor(90.6, 86, 104, 93, M.turf, 0.064); floor(104, 86.6, 111, 92.2, conc, 0.064); for (let u = 91.6; u < 104; u += 2.9) floor(u, 86.6, u + 0.1, 92, M.white, 0.085);
  floor(105.2, 64.4, 111, 72, conc, 0.064);
  kit.car(g, 93.2, 89.4, Math.PI / 2, 0); kit.car(g, 96.1, 89.2, Math.PI / 2, 3); kit.car(g, 101.9, 89.5, Math.PI / 2, 1);
  area([[13.9, 84.9], [13.9, 90.4], [18.4, 92.3], [20.6, 91.2], [15.3, 88.8], [15.3, 84.9]], conc, 0.064); // service path along the tiled corner
  area([[9.6, 66.2], [9.6, 69.4], [12.4, 75.2], [14.4, 75.2], [14.2, 69], [18, 66.5]], brick, 0.064); // foot of the outside stair
  // North lawn: stepping stones, low terraces, clipped pines.
  for (let i = 0; i < 20; i++) g.add(new CylinderGeometry(0.55 + rnd(i) * 0.22, 0.6, 0.07, 6), stone, 70.6 + i * 1.75, 0.045, 62.4 + Math.sin(i * 0.5) * 0.7, rnd(i) * 3, false);
  for (const [u0, v0, u1, v1] of [[67.4, 56.4, 72.4, 56.7], [67.4, 58.6, 73.6, 58.9]] as const) g.box(u0, v0, u1, v1, 0, 0.42, kerb, true);
  floor(67.4, 56.7, 73, 58.6, turf, 0.05);
  const needles = std(0x55793a, { roughness: 1, flatShading: true });
  for (const [u, v, k] of [[75.6, 57.2, 1.3], [78.6, 59, 1], [74.6, 60, 0.8], [88, 60.4, 1.1]] as const) {
    for (let i = 0; i < 9; i++) g.add(new OctahedronGeometry((0.5 + rnd(i + u) * 0.5) * k, 1).scale(1.35, 0.6, 1.2), needles, u + (rnd(i * 3 + u) - 0.5) * 1.9 * k, (0.45 + rnd(i * 7 + v) * 1.2) * k, v + (rnd(i * 5 + v) - 0.5) * 1.9 * k, i, true);
    g.solid(u, v, 1.3 * k, 1.5, 1.3 * k);
  }

  // ---------------------------------------------------------------- Bicycle shed, hedges, lamps, trees
  {
    const [u0, v0, u1, v1] = SHED;
    for (let u = u0; u < u1; u += 9.5) { g.box(u, v0 - 0.4, Math.min(u1, u + 9.46), v1 + 0.3, 2.55, 2.63, metal); }
    for (let u = u0 + 0.3; u <= u1; u += 6.2) for (const v of [v0 + 0.1, v1 - 0.2]) g.box(u - 0.05, v - 0.05, u + 0.05, v + 0.05, 0, 2.55, M.white, true);
    for (const v of [v0 + 0.1, v1 - 0.2]) g.box(u0 + 0.2, v - 0.04, u1, v + 0.04, 2.42, 2.55, M.white);
    rack(g, 52, 86.6, 92.1);
  }
  const leaves = std(0xffffff, { roughness: 1, map: canvas(256, 256, (q) => {
    q.fillStyle = '#3f6226'; q.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1500; i++) { const k = rnd(i); q.fillStyle = `rgb(${70 + k * 70},${104 + k * 66},${34 + k * 34})`; q.beginPath(); q.ellipse(rnd(i + 3000) * 256, rnd(i + 6000) * 256, 6, 3, k * 6.3, 0, 6.3); q.fill(); }
  }, [1, 1]) }), bloom = [0xe2571f, 0xef7a2e, 0xd43c1c].map((hex) => std(hex, { roughness: 1 }));
  /** Clipped ixora hedge: leafy block with a softened top, small flower heads along its upper edges. */
  const ixora = (u0: number, v0: number, u1: number, v1: number, h = 0.8): void => {
    g.box(u0, v0, u1, v1, 0, h - 0.1, leaves, true); g.box(u0 + 0.08, v0 + 0.08, u1 - 0.08, v1 - 0.08, h - 0.1, h, leaves);
    const n = Math.round((u1 - u0) * (v1 - v0) * 15);
    for (let i = 0; i < n; i++) {
      const u = u0 + rnd(i * 3 + u0) * (u1 - u0), side = i % 3, v = side ? v0 + rnd(i * 5 + v0) * (v1 - v0) : rnd(i) > 0.5 ? v1 : v0, y = side ? h : h - 0.08 - rnd(i * 7) * 0.22;
      if (i % 2) g.add(new OctahedronGeometry(0.06 + rnd(i) * 0.05, 0).scale(1, 0.7, 1), bloom[i % 3]!, u, y, v, i, false);
      else g.add(new OctahedronGeometry(0.1 + rnd(i) * 0.08, 0).scale(1.2, 0.6, 1.2), leaves, u, y, v, i, false);
    }
  };
  ixora(2.2, 91.4, 12.6, 92.4); ixora(1, 94, 10.6, 95.1); ixora(6, 88.8, 11.6, 89.7); ixora(19.2, 88.9, 22.6, 89.8); ixora(11.9, 86.4, 13.5, 87.4);
  for (const [u, v, H] of [[4.4, 84.4, 5.4], [7, 82, 4.4], [1.6, 89, 4.8]] as const) { pine(g, std(0x6b4f3c), needles, u, v, H, u); g.solid(u, v, 0.4, 3, 0.4); }
  for (const [u, v, k] of [[5.6, 86.8, 0.6], [8.4, 85.8, 0.4], [3, 87, 0.45]] as const) g.add(new OctahedronGeometry(k, 1).scale(1.3, 0.8, 1), stone, u, k * 0.35, v, u);
  shrubs(g, 44, 90, 48, 90.8, 7, 0.25, 0.4);
  g.box(45.2, 91.6, 45.75, 92.15, 0, 2.3, red, true); for (let i = 0; i < 26; i++) g.add(new SphereGeometry(0.07, 6, 4), M.white, 45.2 + rnd(i) * 0.55, 0.2 + rnd(i + 40) * 2, 92.16, 0, false); // the red lantern post
  for (const [u, v] of [[45.6, 89.9], [47.2, 95.4], [60, 95.4], [74, 95.4], [88.6, 95.4], [8, 97], [24.4, 88.4]] as const) {
    g.add(new CylinderGeometry(0.05, 0.07, 3.6, 8), M.steel, u, 1.8, v); g.add(new SphereGeometry(0.24, 12, 8), M.white, u, 3.78, v, 0, false); g.solid(u, v, 0.14, 3.6, 0.14);
  }
  for (let u = 50.5; u < 104; u += 7.5) { g.add(new CylinderGeometry(0.1, 0.1, 0.9, 10), M.dark, u, 0.45, 95.7); g.add(new CylinderGeometry(0.102, 0.102, 0.1, 10), M.white, u, 0.72, 95.7, 0, false); }
  for (const u of [20.2, 21.4]) { for (const k of [-0.35, 0.35]) g.box(u + k - 0.03, 93.6, u + k + 0.03, 93.66, 0, 1, M.steel); g.box(u - 0.38, 93.6, u + 0.38, 93.66, 0.96, 1.02, M.steel); }
  const shade = [0x6f9a3f, 0x7ea648].map((hex) => { const m = tracker.material(mats.canopy.clone()); m.color.setHex(hex); return m; });
  const trees: readonly (readonly [number, number, number])[] = [
    [16.4, 86.3, 1.35], [19.2, 86.6, 1.4], [46.6, 90.6, 1.45], [48.4, 99.2, 1.3], [24.6, 91.4, 1.15],
    [54, 95.5, 1.35], [61.6, 95.4, 1.45], [69.4, 95.6, 1.3], [77.2, 95.4, 1.4], [85, 95.5, 1.35], [92.6, 94.8, 1.4], [100.6, 94.9, 1.35], [89.2, 88.6, 1.5], [107.6, 94.4, 1.3],
    [7.6, 70.6, 1.2], [11, 63, 1.15], [76, 87.6, 1.1], [69.6, 88.8, 1.05],
  ];
  for (const [u, v, k] of trees) {
    for (const [geo, m] of [[tree.trunk, mats.trunk], [tree.canopy, shade[Math.round(u) % 2]!]] as const) g.add(geo.clone(), m, u, 0, v, u * 2 + v).scale.set(k, k * 1.35, k); // tall trunks: the façade shows under the crowns, as in the photos
    g.solid(u, v, 0.5 * k, 3, 0.5 * k);
  }
  return kit.finish();
}
