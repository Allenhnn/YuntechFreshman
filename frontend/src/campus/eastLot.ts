import { Color, CylinderGeometry, Matrix4, MeshStandardMaterial, PlaneGeometry, Quaternion, SphereGeometry, Vector3, BoxGeometry, type BufferGeometry, type InstancedMesh, type Material, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PARKED_REACH, instancedCells } from '../core/instanceCulling';
import type { ResourceTracker } from '../core/resources';
import type { RAPIER } from '../physics/physics';
import type { CampusData, Ring } from './campusTypes';
import { poly, rnd, type P } from './groundMesh';
import { quarterParts } from './quarterParts';
import { SCOOTER_COLOURS, scooterGeometry } from './scooterLots';
import { createStoneKit, wingRing, world, type Frame } from './stoneKit';
import { YX } from './yunxuHalls';

/**
 * 中山路與龍潭路口的停車場（使用者 2026-12-27：照 Google 街景與俯視圖重做）：北半是口字形車道的汽車停車場，中間樹島、兩側車格；
 * 南半是「工程四館後停車場」，一排露天機車格加四排鐵皮機車棚，中間一條南北走道；東側沿校園圍欄一排機車，南緣種蜘蛛百合。
 *
 * u roughly east, v toward the south (龍潭路), metres; the origin is the north end of the west lane.
 */
const LOT: Frame = { o: [...world(YX, 11.2, 111.6)], c: 0.98178, s: 0.19 };
const NAME = '工程四館後停車場';
const p = (u: number, v: number): P => world(LOT, u, v);

/** Lane centre lines: west, east, north, south; the walk through the sheds; the aisle out to the west. */
const W = 0, E = 20.6, N = -0.7, S = 27.6, WALK = 12, AISLE = 32.9;
/** Car bays: u at the lane, u at the nose, first v, bays. */
const CARS: readonly (readonly [tail: number, nose: number, v: number, n: number])[] = [[-2, -6.8, -0.6, 8], [2, 6.8, 3.4, 8], [23, 27.8, 3, 9]];
const BAY = 2.5;
/** Scooter rows: u0, u1, v0 (2 m deep), roofed. */
const ROWS: readonly (readonly [number, number, number, boolean])[] = [
  [-1.6, 11, 30.2, false], [13, 27, 30.2, false],
  [-1.6, 11, 33.6, true], [13, 24.4, 33.6, true], [-3, 11, 36.9, true], [13, 24.4, 36.9, true],
  [-4.4, 11, 40.2, true], [13, 33, 40.2, true], [-5.8, 11, 43.5, true], [13, 32.6, 43.5, true],
];
const DEEP = 2, SLOT = 0.78;
/** North edge of 龍潭路's pavement (the road is widened and paved elsewhere): nothing of the lot goes past it. */
const street = (u: number): number => (u < 27.6 ? 48.3 - 0.0457 * u : 47);
/** The campus fence runs slightly askew to the lot. */
const fence = (v: number): number => 42.85 - 0.1275 * v;
const TARPS: readonly (readonly [number, number, number, number])[] = [[3, 7.6, 1.5, 1], [8, 11, 1.7, 1], [11.6, 14.4, 1.2, 0], [15, 17.4, 1.3, 1]]; // u0, u1, height, blue

const rect = (u0: number, v0: number, u1: number, v1: number): Ring => wingRing(LOT, [u0, v0, u1, v1, 0]);

let osmLanes: { loop: CampusData['roads'][number]; was: CampusData['roads'] } | null = null;
/** Roads with the lanes as they were: the bike stations are drawn at random from this list, and a change here would move them all over campus. */
export const roadsBeforeEastLot = (campus: CampusData): CampusData['roads'] => campus.roads.flatMap((r) => (r === osmLanes?.loop ? osmLanes.was : [r]));

/** The three OSM lanes become one loop (hidden: laid here), joined to the exit west; footpaths through the sheds and north to the yard. */
export function reshapeEastLot(campus: CampusData): void {
  const is = (r: CampusData['roads'][number], u: number, v: number): boolean => { const [x, z] = world(YX, u, v); return r.kind === 'service' && Math.hypot(r.points[0]! - x, r.points[1]! - z) < 0.5; };
  const loop = campus.roads.find((r) => is(r, 31.7, 108.9)), arm = campus.roads.find((r) => is(r, 11.2, 111.6));
  if (!loop || !arm) return;
  const mouth = loop.points.slice(-2) as [number, number];
  osmLanes = { loop, was: [{ ...loop }, { ...arm }] };
  campus.roads.splice(campus.roads.indexOf(arm), 1);
  Object.assign(loop, { hidden: true, width: 4.4, points: [...mouth, ...p(W, S), ...p(W, N), ...p(E, N), ...p(E, S), ...p(WALK, S), ...p(W, S)] });
  const walk = (...pts: P[]): void => { campus.roads.push({ kind: 'walkway', width: 2, points: pts.flat(), hidden: true, noBollards: true } as CampusData['roads'][number]); };
  const [lx, lz] = world(YX, 27.7, 93.3); // corner of the yard lane
  walk(p(WALK, S), p(WALK, AISLE), p(WALK, 45.2));
  const yard = campus.roads.find((r) => r.kind === 'service' && r.points.some((x, i) => i % 2 === 0 && Math.hypot(x - lx, r.points[i + 1]! - lz) < 0.5));
  if (yard) { const i = yard.points.findIndex((x, k) => k % 2 === 0 && Math.hypot(x - lx, yard.points[k + 1]! - lz) < 0.5); walk([yard.points[i]!, yard.points[i + 1]!], p(E, N)); }
  // The aisle meets the footpath along the lot's west side.
  const [ax, az] = world(YX, 3.5, 140.4), [bx, bz] = world(YX, 9.9, 165.8);
  for (const r of campus.roads) for (let i = 0; i + 3 < r.points.length; i += 2) if (Math.hypot(r.points[i]! - ax, r.points[i + 1]! - az) < 0.3 && Math.hypot(r.points[i + 2]! - bx, r.points[i + 3]! - bz) < 0.3) {
    const t = 0.212, at: P = [r.points[i]! + (r.points[i + 2]! - r.points[i]!) * t, r.points[i + 1]! + (r.points[i + 3]! - r.points[i + 1]!) * t];
    r.points.splice(i + 2, 0, ...at); walk(p(WALK, AISLE), p(-2, AISLE), at); return;
  }
}

/** Rows, bays and heaps: routes keep to the lanes and aisles. */
export const eastLotBlockers = (): Ring[] => [
  ...ROWS.map(([u0, u1, v]) => rect(u0, v, u1, v + DEEP)), ...CARS.map(([a, b, v, n]) => rect(Math.min(a, b), v, Math.max(a, b), v + n * BAY)),
  rect(TARPS[0]![0], -10.6, TARPS[3]![1], -8.2),
];
export const eastLotClearings = (): Ring[] => [rect(-9.8, -11.2, 21, 47.4), rect(20, -0.5, 38.6, 46.9)];

export function createEastLot(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker,
  mats: { trunk: Material; canopy: MeshStandardMaterial }, tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): { dispose(): void } {
  const kit = createStoneKit(scene, physics, tracker), g = kit.site(LOT, NAME), { M, std, canvas } = kit;
  const { concrete, white, words, shrubs, speckled } = quarterParts(kit);
  const over = { polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 };
  const layer = (hex: string, n: number): MeshStandardMaterial => { const m = speckled(hex, 'rgba(70,62,48,0.16)'); m.map!.repeat.set(0.3, 0.3); m.polygonOffset = true; m.polygonOffsetFactor = -n; m.polygonOffsetUnits = -2 * n; return m; };
  const paint = std(0xe9e9e4, over), pale = layer('#b7b1a2', 3), bay = layer('#a3957f', 3), soil = layer('#7d7156', 5);
  const sheet = std(0xc9cdc6, { roughness: 0.55, metalness: 0.25 }), post = std(0x9ba3a3, { roughness: 0.5, metalness: 0.4 }), yellow = std(0xe3a91f, { roughness: 0.6 }), red = std(0xc9281f);
  const ground = (pts: readonly P[], mat: MeshStandardMaterial, y = 0.05): void => { g.add(poly(pts, y, 1), mat, 0, 0, 0, 0, false); };
  const slab = (u0: number, v0: number, u1: number, v1: number, mat: MeshStandardMaterial, y = 0.05): void => ground([[u0, v0], [u0, v1], [u1, v1], [u1, v0]], mat, y);

  // ---------------------------------------------------------------- Ground: lanes, bays, the scooter lot's concrete
  slab(-2, -3.2, 2, 30, M.tar); slab(2, 24.8, 18.3, 30, M.tar); slab(18.3, -3.2, 23, 30, M.tar); slab(2, -3.2, 18.3, 1.8, M.tar);
  ground([[-4.2, 23.4], [-4.2, 31.4], [-2, 30], [-2, 23.4]], M.tar);
  for (const [a, b, v, n] of CARS) slab(Math.min(a, b), v, Math.max(a, b), v + n * BAY, bay);
  ground([[18.8, -11.1], [18.8, -3.2], [21.6, -3.2], [21.6, -12]], pale); // footpath from the yard
  ground([[27.8, 1.2], [27.8, 25.5], [23, 25.5], [23, 30], [fence(30) - 0.4, 30], [fence(1.2) - 0.4, 1.2]], pale); slab(23, 1.2, 27.8, 3, pale);
  ground([[-2, 30], [-2.2, 32.3], [-10.2, 32.3], [-10, 33.7], [-2.2, 33.7], [-6.6, 45.9], [fence(45.9) - 0.4, 45.9], [fence(30) - 0.4, 30]], pale);
  slab(28.6, 4, 30.4, 25, soil, 0.052); ground([[25.2, 32.8], [25.2, 39.4], [fence(39.4) - 0.5, 39.4], [fence(32.8) - 0.5, 32.8]], soil, 0.054); // beds: by the cars, under the big trees
  ground([[-7.4, 45.9], [-7.4, street(-7.4)], [27.6, street(27.6)], [35.8, 47], [35.8, 45.9]], soil, 0.052);
  // Kerbs round the tree island and along the planting.
  const kerb = (u0: number, v0: number, u1: number, v1: number): void => g.box(u0, v0, u1, v1, 0, 0.14, concrete);
  kerb(6.8, 3.4, 6.95, 23.6); kerb(18.15, 1.8, 18.3, 24.8); kerb(2, 1.8, 18.3, 1.95); kerb(2, 24.65, 18.3, 24.8); kerb(-2.15, 19.4, -2, 24.2); kerb(-7.4, 45.78, 11, 45.9); kerb(13, 45.78, 35.8, 45.9);

  // ---------------------------------------------------------------- Painted lines, one mesh
  const lines: BufferGeometry[] = [];
  const stripe = (u0: number, v0: number, u1: number, v1: number, w = 0.09): void => {
    const l = Math.hypot(u1 - u0, v1 - v0);
    lines.push(new PlaneGeometry(l + w, w).rotateX(-Math.PI / 2).rotateY(-Math.atan2(v1 - v0, u1 - u0)).translate((u0 + u1) / 2, 0.064, (v0 + v1) / 2));
  };
  // The arrow in the east lane: north, bending west.
  stripe(20.9, 15.4, 20.9, 12.4, 0.18); stripe(20.9, 12.4, 20.3, 11.2, 0.18); ground([[19.75, 11.6], [20.85, 11], [20, 10]], paint, 0.064);

  // ---------------------------------------------------------------- Cars
  let id = 0;
  for (const [tail, nose, v0, n] of CARS) {
    const mid = (tail + nose) / 2, out = Math.sign(nose - tail);
    for (let i = 0; i <= n; i++) {
      const v = v0 + i * BAY; stripe(tail, v, nose, v);
      if (i === n || rnd(i * 3.7 + v0 + tail) > 0.84) continue;
      kit.car(g, mid + (rnd(i + tail) - 0.5) * 0.35, v + BAY / 2, (out > 0) === rnd(i + 50 + tail) < 0.75 ? 0 : Math.PI, id++);
    }
    stripe(nose, v0, nose, v0 + n * BAY);
  }

  // ---------------------------------------------------------------- Scooters
  const places: Matrix4[] = [], tints: Color[] = [], up = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1);
  const ride = (u: number, v: number, du: number, dv: number, k: number): void => {
    const [x, z] = p(u, v), [tx, tz] = p(u + du, v + dv);
    places.push(new Matrix4().compose(new Vector3(x, 0.05, z), new Quaternion().setFromAxisAngle(up, Math.atan2(tx - x, tz - z)), one));
    tints.push(new Color(SCOOTER_COLOURS[Math.floor(rnd(k * 7.3) * SCOOTER_COLOURS.length)]!));
  };
  for (const [u0, u1, v, roof] of ROWS) {
    const n = Math.floor((u1 - u0) / SLOT), mid = v + DEEP / 2;
    stripe(u0, v, u0 + n * SLOT, v, 0.07); stripe(u0, v + DEEP, u0 + n * SLOT, v + DEEP, 0.07);
    let from = -1;
    for (let i = 0; i <= n; i++) {
      const u = u0 + i * SLOT, k = rnd(u0 * 3.1 + v * 5.7 + i * 1.9);
      stripe(u, v, u, v + DEEP, 0.06);
      if (i < n && k < 0.88) { ride(u + SLOT / 2, mid + (k - 0.4) * 0.2, (rnd(i + v) - 0.5) * 0.2, roof ? -1 : 1, i + u0 * 3 + v); if (from < 0) from = i; }
      else if (from >= 0) { g.solid(u0 + ((from + i) / 2) * SLOT, mid, (i - from) * SLOT - 0.2, 1.1, 1.5); from = -1; }
    }
    if (!roof) continue;
    // A shallow sheet roof with ribs across, gutters, slim posts in pairs.
    const a = u0 - 0.35, b = u1 + 0.35, v0 = v - 0.3, v1 = v + DEEP + 0.3, h = 2.35, tilt = 0.06;
    g.add(new BoxGeometry(b - a, 0.05, v1 - v0).rotateX(tilt), sheet, (a + b) / 2, h + 0.2, mid);
    for (let u = a + 0.3; u < b; u += 0.75) g.add(new BoxGeometry(0.05, 0.04, v1 - v0).rotateX(tilt), sheet, u, h + 0.24, mid, 0, false);
    for (const q of [v0 + 0.06, v1 - 0.06]) { const y = h + 0.12 - (q - mid) * tilt; g.box(a, q - 0.06, b, q + 0.06, y - 0.08, y + 0.08, post); }
    const m = Math.max(2, Math.round((u1 - u0) / 3.8));
    for (let i = 0; i <= m; i++) {
      const u = u0 + ((u1 - u0) * i) / m;
      for (const q of [v + 0.04, v + DEEP - 0.04]) g.box(u - 0.05, q - 0.05, u + 0.05, q + 0.05, 0, h + 0.1 - (q - mid) * tilt, post, true);
      g.box(u - 0.04, v0 + 0.05, u + 0.04, v1 - 0.05, h + 0.02, h + 0.12, post);
    }
  }
  { // one row along the campus fence, noses to it
    let from = -1; const v0 = 4, n = 34;
    for (let i = 0; i <= n; i++) {
      const v = v0 + i * SLOT, k = rnd(i * 2.3 + 91);
      if (i < n && k < 0.86) { ride(fence(v) - 1.5, v, 1, -0.12 + (rnd(i) - 0.5) * 0.2, i + 300); if (from < 0) from = i; }
      else if (from >= 0) { const c = v0 + ((from + i) / 2) * SLOT; g.solid(fence(c) - 1.5, c, 1.6, 1.1, (i - from) * SLOT - 0.2); from = -1; }
    }
  }
  g.add(mergeGeometries(lines)!, paint, 0, 0, 0, 0, false); for (const q of lines) q.dispose();

  // ---------------------------------------------------------------- Tarpaulins along the yard lane, cones
  {
    const cloth = (stripeHex: string): MeshStandardMaterial => std(0xffffff, { roughness: 0.7, map: canvas(64, 128, (q) => { q.fillStyle = '#e6ebee'; q.fillRect(0, 0, 64, 128); q.fillStyle = stripeHex; for (let i = 0; i < 128; i += 32) q.fillRect(0, i, 64, 15); }, [1, 1]) });
    const blue = cloth('#7fa9c4'), brown = cloth('#a99482');
    TARPS.forEach(([a, b, h, k], i) => { const m = k ? blue : brown; 
      // Draped: the top sags between the crates, the foot spreads on the grass.
      const w = b - a, q = new BoxGeometry(w, h, 2.1, 10, 4, 6).translate(0, h / 2, 0), s = q.attributes.position!;
      for (let j = 0; j < s.count; j++) {
        const x = s.getX(j), y = s.getY(j), z = s.getZ(j), t = y / h, n = Math.sin(x * 2.3 + i * 2) * 0.11 + Math.sin(z * 3.1 + x * 1.3) * 0.07;
        s.setXYZ(j, x * (1.03 - 0.12 * t * t) + n * 0.5 * (1 - t), y * (1 + n - 0.16 * Math.abs(z) * t), z * (1.12 - 0.24 * t) + n * (1 - t));
      }
      q.computeVertexNormals(); g.add(q, m, (a + b) / 2, 0, -9.4); g.solid((a + b) / 2, -9.4, w, h, 2);
    });
    for (const [u, v] of [[4.4, -10.7], [11.3, -10.7], [18.1, -9.8], [33.7, 44.9], [27.6, 31.4]] as const) { g.add(new CylinderGeometry(0.03, 0.15, 0.65, 14), M.orange, u, 0.37, v); g.box(u - 0.2, v - 0.2, u + 0.2, v + 0.2, 0, 0.05, M.orange); g.add(new CylinderGeometry(0.085, 0.11, 0.13, 14), white, u, 0.42, v, 0, false); }
  }

  // ---------------------------------------------------------------- Signs, yellow barrier boxes, gate pillar, lamps
  const block = (u: number, v: number, turn = 0): void => {
    g.add(new BoxGeometry(1.1, 0.85, 0.4), yellow, u, 0.48, v, turn); g.solid(u, v, 1.1, 0.9, 0.4, 0, turn);
    for (let k = -2; k <= 2; k++) g.add(new BoxGeometry(0.05, 0.7, 0.44), yellow, u + Math.cos(turn) * k * 0.2, 0.48, v - Math.sin(turn) * k * 0.2, turn, false);
  };
  block(-3, 31.6, 0.5); block(-3, 22.4, 1.4); block(28, 46.4); block(29.7, 46.5, 0.1); block(31.5, 46.4, -0.1);
  const sign = (u: number, v: number, w: number, h: number, top: number, face: MeshStandardMaterial, turn: number, back: MeshStandardMaterial = white): void => {
    g.box(u - 0.04, v - 0.04, u + 0.04, v + 0.04, 0, top, post, true); g.add(new BoxGeometry(w, h, 0.04), back, u + Math.sin(turn) * 0.06, top - h / 2, v + Math.cos(turn) * 0.06, turn);
    g.add(new PlaneGeometry(w, h), face, u + Math.sin(turn) * 0.09, top - h / 2, v + Math.cos(turn) * 0.09, turn, false);
  };
  sign(-1, 46.8, 1.5, 1.1, 2.6, words(1.5, 1.1, [['國立雲林科技大學', 0.13, 0.28], ['機車停車場', 0.22, 0.62]], '#ffffff', '#2f7a4f'), 0);
  sign(-6.2, 34.3, 0.6, 0.6, 2.2, words(0.6, 0.6, [['機車', 0.34, 0.3], ['專用', 0.34, 0.7]], '#ffffff', '#c9281f'), -Math.PI / 2, red);
  sign(-7.1, 18.2, 0.55, 0.75, 2.2, words(0.55, 0.75, [['♿', 0.62, 0.42], ['專用車位', 0.17, 0.86]], '#ffffff', '#2a56a5'), Math.PI / 2);
  sign(23.5, 27.4, 1.2, 0.9, 2.3, words(1.2, 0.9, [['P', 0.5, 0.32], ['汽車停車場', 0.17, 0.78]], '#ffffff', '#1f5fa8'), -Math.PI / 2);
  g.box(34, 45.9, 35, 46.9, 0, 2, M.stone, true); g.box(33.9, 45.8, 35.1, 47, 2, 2.12, M.coping); g.add(new SphereGeometry(0.28, 16, 12), std(0xf0dfa6, { roughness: 0.4 }), 34.5, 2.36, 46.4, 0, false);
  for (const [u, v] of [[-8, 4], [-3, 21.6], [12.4, 4.4], [12.4, 21.4], [29.5, 6], [29.5, 23.6], [17.6, -7.4]] as const) { g.add(new CylinderGeometry(0.05, 0.07, 3.2, 10), M.dark, u, 1.6, v); g.add(new CylinderGeometry(0.13, 0.08, 0.12, 12), M.dark, u, 3.2, v); g.add(new SphereGeometry(0.24, 14, 10), white, u, 3.42, v, 0, false); g.solid(u, v, 0.2, 3.3, 0.2); }

  // ---------------------------------------------------------------- Planting
  const tint = (hex: number): MeshStandardMaterial => { const m = tracker.material(mats.canopy.clone()); m.color.setHex(hex); return m; };
  const light = tint(0x7fa548), leaf = tint(0x679040), dark = tint(0x456f35);
  const plant = (m: Material, list: readonly (readonly [number, number, number])[]): void => {
    for (const [u, v, k] of list) { for (const [geo, q] of [[tree.trunk, mats.trunk], [tree.canopy, m]] as const) g.add(geo.clone(), q, u, 0, v, u * 2 + v).scale.setScalar(k); g.solid(u, v, 0.5 * k, 3, 0.5 * k); }
  };
  plant(light, [[8.8, 5.6, 0.95], [9.2, 11.4, 1], [8.8, 17.4, 0.95], [14.8, 8, 1], [15.2, 14.4, 0.95], [14.6, 20.6, 1.05], [9.6, 22.4, 0.85]]); // the island
  plant(leaf, [[-8.6, 0.6, 1.2], [-8.8, 8.4, 1.25], [-8.4, 15.4, 1.2], [-8.6, 22, 1.15], [4.4, -6.8, 1.15], [11.6, -7, 1.2], [17, -5.6, 1]]); // between the lot and the lanes round it
  plant(leaf, [[-8, 36.8, 1.2], [-8.4, 42.8, 1.15]]);
  plant(dark, [[28, 33.8, 1.3], [33.4, 35.4, 1.35], [28.6, 38.2, 1.15], [29.5, 14.6, 0.85]]); // the dark clump by 中山路
  shrubs(g, 28.7, 4.4, 30.2, 24.6, 26, 0.35, 0.4); shrubs(g, -8, 38, -6, 41.6, 12, 0.45, 0.6); shrubs(g, 25.8, 33.2, 36.8, 39, 22, 0.3, 0.4);
  // Spider lilies: arching strap leaves in clumps.
  const clump = mergeGeometries(Array.from({ length: 11 }, (_, i) => {
    const l = 0.75 + rnd(i) * 0.35, q = new PlaneGeometry(0.085, l, 1, 4).translate(0, l / 2, 0), a = q.attributes.position!;
    for (let j = 0; j < a.count; j++) { const t = a.getY(j) / l; a.setXYZ(j, a.getX(j) * (1 - t * 0.7), l * (t - 0.42 * t * t), 0.62 * t * t); }
    q.rotateY(i * 2.4); q.computeVertexNormals(); return q;
  }))!;
  for (let u = -6.8; u < 34; u += 0.62) for (const v of [46.25, 46.95, 47.65]) {
    if (v > street(u) - 0.35) continue;
    const k = rnd(u * 3.3 + v); if (k < 0.12 || (u > 26.8 && u < 32.6) || (u > 11 && u < 13) || Math.abs(u + 1) < 0.4 || u > 33.6) continue;
    g.add(clump.clone(), M.blade, u + k * 0.3, 0.05, v + (k - 0.5) * 0.3, k * 9, false).scale.setScalar(0.85 + k * 0.4);
  }
  clump.dispose();

  const { body, dark: trim } = scooterGeometry(), meshes: InstancedMesh[] = [
    ...instancedCells(scene, tracker.geometry(body), tracker.material(new MeshStandardMaterial({ roughness: 0.45, metalness: 0.2 })), places, tints, PARKED_REACH),
    ...instancedCells(scene, tracker.geometry(trim), tracker.material(new MeshStandardMaterial({ color: 0x24262a, roughness: 0.7 })), places, null, PARKED_REACH),
  ];
  for (const m of meshes) { m.castShadow = true; m.receiveShadow = true; }
  const built = kit.finish();
  return { dispose(): void { for (const m of meshes) m.removeFromParent(); built.dispose(); } };
}
