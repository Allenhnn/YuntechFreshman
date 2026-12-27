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
 * 南半是「工程四館後停車場」，一排露天機車格加五排鐵皮機車棚（中間兩排共用一座雙坡棚），中間一條紅磚南北走道；東側沿黑色直條欄杆一排機車，
 * 南緣種蜘蛛百合，西側紅磚鋪面接人行道，路邊停幾輛車。
 *
 * u roughly east, v toward the south (龍潭路), metres; the origin is the north end of the west lane.
 */
const LOT: Frame = { o: [...world(YX, 11.2, 111.6)], c: 0.98178, s: 0.19 };
const NAME = '工程四館後停車場';
const p = (u: number, v: number): P => world(LOT, u, v);

/** Lane centre lines: west, east, north, south; the walk through the sheds; the aisle out to the west. */
const W = 0, E = 20.6, N = -0.7, S = 24.6, WALK = 12, AISLE = 33.6;
/** Car bays: u at the lane, u at the nose, first v, bays. */
const CARS: readonly (readonly [tail: number, nose: number, v: number, n: number])[] = [[-2, -6.8, -0.6, 7], [2, 6.8, 3, 7], [23, 27.8, 2, 9]];
const BAY = 2.5;
/** Scooter rows, 2 m deep: u0, u1, v0 and the roof — none, its own, or the north or south half of a gabled one over two rows back to back. */
const ROWS: readonly (readonly [u0: number, u1: number, v: number, roof: 'open' | 'own' | 'north' | 'south'])[] = [
  [-1.6, 11, 27.2, 'open'], [13, 27, 27.2, 'open'],
  [-1.6, 11, 30.8, 'own'], [13, 24.4, 30.8, 'own'], [-2.4, 11, 34.4, 'own'], [13, 24.4, 34.4, 'own'],
  [-3.6, 11, 38, 'north'], [-3.6, 11, 40, 'south'], [13, 33, 38, 'north'], [13, 33, 40, 'south'],
  [-5.4, 11, 43.6, 'own'], [13, 32.4, 43.6, 'own'],
];
const DEEP = 2, SLOT = 0.78;
/** Cars parked along the road west of the lot. */
const LAYBY: readonly number[] = [-5.2, 0.2, 5.6, 39];
/** North edge of 龍潭路's pavement (the road is widened and paved elsewhere): nothing of the lot goes past it. */
const street = (u: number): number => (u < 27.6 ? 48.3 - 0.0457 * u : 47);
/** The campus fence runs slightly askew to the lot. */
const fence = (v: number): number => 42.85 - 0.1275 * v;
const TARPS: readonly (readonly [number, number, number, number])[] = [[3, 7.6, 1.5, 1], [8, 11, 1.7, 1], [11.6, 14.4, 1.2, 0], [15, 17.4, 1.3, 1]]; // u0, u1, height, blue

const rect = (u0: number, v0: number, u1: number, v1: number): Ring => wingRing(LOT, [u0, v0, u1, v1, 0]);

let osmLanes: { loop: CampusData['roads'][number]; was: CampusData['roads']; exit: CampusData['roads'][number]; exitWas: number[] } | null = null;
/** Roads with the lanes as they were: the bike stations are drawn at random from this list, and a change here would move them all over campus. */
export const roadsBeforeEastLot = (campus: CampusData): CampusData['roads'] => campus.roads.flatMap((r) => (r === osmLanes?.loop ? osmLanes.was : r === osmLanes?.exit ? [{ ...r, points: osmLanes.exitWas }] : [r]));

/** The three OSM lanes become one loop (hidden: laid here), joined to the exit west; footpaths through the sheds and north to the yard. */
export function reshapeEastLot(campus: CampusData): void {
  const is = (r: CampusData['roads'][number], u: number, v: number): boolean => { const [x, z] = world(YX, u, v); return r.kind === 'service' && Math.hypot(r.points[0]! - x, r.points[1]! - z) < 0.5; };
  const loop = campus.roads.find((r) => is(r, 31.7, 108.9)), arm = campus.roads.find((r) => is(r, 11.2, 111.6));
  if (!loop || !arm) return;
  const [mx, mz] = loop.points.slice(-2) as [number, number], mouth = p(-3.8, S);
  const exit = campus.roads.find((r) => r !== loop && r !== arm && r.kind === 'service' && Math.hypot(r.points[0]! - mx, r.points[1]! - mz) < 0.3);
  if (!exit) return;
  osmLanes = { loop, was: [{ ...loop }, { ...arm }], exit, exitWas: [...exit.points] };
  // The way out runs on from the south lane, three metres further north than on the map: the scooter sheds need the room.
  const [nx, nz] = exit.points.slice(2, 4) as [number, number], [ex, ez] = p(-11.9, S + 1.35);
  for (const r of campus.roads) for (let i = 0; i < r.points.length; i += 2) if (Math.hypot(r.points[i]! - nx, r.points[i + 1]! - nz) < 0.3) { r.points[i] = ex; r.points[i + 1] = ez; }
  exit.points.splice(0, 2, ...mouth);
  campus.roads.splice(campus.roads.indexOf(arm), 1);
  Object.assign(loop, { hidden: true, width: 4.4, points: [...mouth, ...p(W, S), ...p(W, N), ...p(E, N), ...p(E, S), ...p(WALK, S), ...p(W, S)] });
  const walk = (...pts: P[]): void => { campus.roads.push({ kind: 'walkway', width: 2, points: pts.flat(), hidden: true, noBollards: true } as CampusData['roads'][number]); };
  const [lx, lz] = world(YX, 27.7, 93.3); // corner of the yard lane
  walk(p(WALK, S), p(WALK, AISLE), p(WALK, 45.2));
  const yard = campus.roads.find((r) => r.kind === 'service' && r.points.some((x, i) => i % 2 === 0 && Math.hypot(x - lx, r.points[i + 1]! - lz) < 0.5));
  if (yard) { const i = yard.points.findIndex((x, k) => k % 2 === 0 && Math.hypot(x - lx, yard.points[k + 1]! - lz) < 0.5); walk([yard.points[i]!, yard.points[i + 1]!], p(E, N)); }
  // The aisle meets the footpath along the lot's west side.
  const [bx, bz] = world(YX, 9.9, 165.8);
  for (const r of campus.roads) for (let i = 0; i + 3 < r.points.length; i += 2) if (Math.hypot(r.points[i]! - ex, r.points[i + 1]! - ez) < 0.3 && Math.hypot(r.points[i + 2]! - bx, r.points[i + 3]! - bz) < 0.3) {
    const t = (AISLE - S - 1.35) / (53.4 - S - 1.35), at: P = [ex + (r.points[i + 2]! - ex) * t, ez + (r.points[i + 3]! - ez) * t];
    r.points.splice(i + 2, 0, ...at); walk(p(WALK, AISLE), p(-2, AISLE), at);
    // The paving stops at 龍潭路's pavement; the rest of the path, out in the carriageway, only guides routes (使用者 2026-12-27：凸到路上的磁磚拿掉).
    const [cx, cz] = [r.points[i + 4]!, r.points[i + 5]!], k = (49.6 - AISLE) / (53.4 - AISLE), end: P = [at[0] + (cx - at[0]) * k, at[1] + (cz - at[1]) * k];
    const rest = r.points.splice(i + 4); r.points.push(...end); walk(end, ...Array.from({ length: rest.length / 2 }, (_, j): P => [rest[j * 2]!, rest[j * 2 + 1]!])); return;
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
  const dry = layer('#8c8a58', 4);
  /** Red-brick paving with worn, paler bricks: 1.2 m per image. */
  const brick = std(0xffffff, { roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10, map: canvas(256, 256, (q) => {
    q.fillStyle = '#8d7f72'; q.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 8; y++) for (let x = -1; x < 4; x++) { const k = rnd(((x + 4) % 4) * 3.7 + y * 9.1); q.fillStyle = `rgb(${158 + k * 38},${112 + k * 40},${98 + k * 36})`; q.fillRect(x * 64 + (y % 2) * 32 + 1.5, y * 32 + 1.5, 61, 29); }
  }, [1 / 1.2, 1 / 1.2]) });
  const sheet = std(0xffffff, { roughness: 0.55, metalness: 0.2, map: canvas(64, 64, (q) => { const l = q.createLinearGradient(0, 0, 64, 0); for (const [at, c] of [[0, '#a9b3a2'], [0.55, '#b0b9a9'], [0.7, '#c9d0c2'], [0.82, '#c5ccbe'], [0.94, '#7c8578'], [1, '#a9b3a2']] as const) l.addColorStop(at, c); q.fillStyle = l; q.fillRect(0, 0, 64, 64); }) }), post = std(0x9ba3a3, { roughness: 0.5, metalness: 0.4 }), yellow = std(0xe3a91f, { roughness: 0.6 }), red = std(0xc9281f);
  const ground = (pts: readonly P[], mat: MeshStandardMaterial, y = 0.05): void => { g.add(poly(pts, y, 1), mat, 0, 0, 0, 0, false); };
  const slab = (u0: number, v0: number, u1: number, v1: number, mat: MeshStandardMaterial, y = 0.05): void => ground([[u0, v0], [u0, v1], [u1, v1], [u1, v0]], mat, y);

  // ---------------------------------------------------------------- Painted lines, one mesh
  const lines: BufferGeometry[] = [];
  const stripe = (u0: number, v0: number, u1: number, v1: number, w = 0.09): void => {
    const l = Math.hypot(u1 - u0, v1 - v0);
    lines.push(new PlaneGeometry(l + w, w).rotateX(-Math.PI / 2).rotateY(-Math.atan2(v1 - v0, u1 - u0)).translate((u0 + u1) / 2, 0.064, (v0 + v1) / 2));
  };
  // ---------------------------------------------------------------- Ground: lanes, bays, the scooter lot's concrete
  slab(-2, -3.2, 2, 27, M.tar); slab(2, 22.2, 18.3, 27, M.tar); slab(18.3, -3.2, 23, 27, M.tar); slab(2, -3.2, 18.3, 1.8, M.tar);
  ground([[-4.2, 20.6], [-4.2, 28.6], [-2, 27], [-2, 20.6]], M.tar);
  for (const [a, b, v, n] of CARS) slab(Math.min(a, b), v, Math.max(a, b), v + n * BAY, bay);
  ground([[18.8, -11.1], [18.8, -3.2], [21.6, -3.2], [21.6, -12]], pale); // footpath from the yard
  ground([[27.8, 1.2], [27.8, 24.5], [23, 24.5], [23, 27], [fence(27) - 0.4, 27], [fence(1.2) - 0.4, 1.2]], pale); slab(23, 1.2, 27.8, 2, pale);
  ground([[-2, 27], [-2.4, 32.8], [-10.2, 32.8], [-10, 34.4], [-3, 34.4], [-6.6, 45.9], [fence(45.9) - 0.4, 45.9], [fence(27) - 0.4, 27]], pale);
  ground([[25.2, 30.4], [25.2, 37.4], [fence(37.4) - 0.5, 37.4], [fence(30.4) - 0.5, 30.4]], soil, 0.054); // under the big trees
  ground([[-7.4, 45.9], [-7.4, street(-7.4)], [27.6, street(27.6)], [35.8, 47], [35.8, 45.9]], soil, 0.052);
  slab(11, 29.2, 13, 45.78, brick, 0.056); // the walk through the sheds
  // Trodden earth under the island's trees, a strip of dry grass by the east lane, brick ends to the bays.
  ground([[7, 3.4], [7, 21.6], [15.6, 21.2], [16, 12], [15.4, 2.6]], soil, 0.052); ground([[16, 2], [15.4, 21.9], [18.1, 21.9], [18.1, 2]], dry, 0.051);
  for (const [a, b, n] of [[-7.9, 8.3, 3], [36.3, 41.7, 1]] as const) { // the lay-by: smooth asphalt, white bays
    slab(-14.3, a, -12.35, b, M.tar, 0.058);
    stripe(-12.42, a, -12.42, b); stripe(-14.25, a, -14.25, b); for (let i = 0; i <= n; i++) stripe(-14.25, a + (i * (b - a)) / n, -12.42, a + (i * (b - a)) / n);
  }
  slab(2.1, 20.6, 6.7, 22.1, brick); slab(2.1, 1.9, 6.7, 2.9, brick);
  // West of the sheds: brick paving either side of the footpath, a lay-by along the road.
  ground([[-13.9, 42.2], [-13.9, 47.6], [-11.4, 47.6], [-11.8, 42.2]], brick); ground([[-9.9, 38.4], [-9, 47.8], [-7.4, 47.8], [-7.4, 45.9], [-6.6, 45.9], [-4.6, 39], [-5.2, 38.4]], brick);
  // Kerbs round the tree island and along the planting.
  const kerb = (u0: number, v0: number, u1: number, v1: number): void => g.box(u0, v0, u1, v1, 0, 0.14, concrete);
  kerb(6.8, 1.8, 6.95, 22.2); kerb(18.15, 1.8, 18.3, 22.2); kerb(2, 1.8, 18.3, 1.95); kerb(2, 22.05, 18.3, 22.2); kerb(2, 20.5, 6.8, 20.62); kerb(-2.15, 16.9, -2, 21); kerb(-7.4, 45.78, 11, 45.9); kerb(13, 45.78, 35.8, 45.9); kerb(-9.4, 38.3, -5.2, 38.42);

  // The arrow in the east lane: north, bending west.
  stripe(20.9, 15.4, 20.9, 12.4, 0.18); stripe(20.9, 12.4, 20.3, 11.2, 0.18); ground([[19.75, 11.6], [20.85, 11], [20, 10]], paint, 0.064);
  stripe(0, 2.4, 0, 5, 0.18); ground([[-0.45, 5], [0, 6.3], [0.45, 5]], paint, 0.064); stripe(0.1, 8, 1.8, 8, 0.25); // west lane: straight on, south

  // ---------------------------------------------------------------- Cars
  let id = 0;
  for (const v of LAYBY) kit.car(g, -13.2, v, v > 20 ? Math.PI / 2 : -Math.PI / 2, id++);
  for (const [tail, nose, v0, n] of CARS) {
    const mid = (tail + nose) / 2, out = Math.sign(nose - tail);
    for (let i = 0; i <= n; i++) {
      const v = v0 + i * BAY; stripe(tail, v, nose, v);
      if (i === n || rnd(i * 3.7 + v0 + tail) > 0.84) continue;
      kit.car(g, mid + (rnd(i + tail) - 0.5) * 0.35, v + BAY / 2, (out > 0) === rnd(i + 50 + tail) < 0.75 ? 0 : Math.PI, id++);
    }
    stripe(nose, v0, nose, v0 + n * BAY);
    for (let i = 0; i < n; i++) g.box(nose - out * 0.75 - 0.07, v0 + i * BAY + 0.4, nose - out * 0.75 + 0.07, v0 + (i + 1) * BAY - 0.4, 0.05, 0.16, concrete); // wheel stops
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
      if (i < n && k < 0.88) { ride(u + SLOT / 2, mid + (k - 0.4) * 0.2, (rnd(i + v) - 0.5) * 0.2, roof === 'open' || roof === 'north' ? 1 : -1, i + u0 * 3 + v); if (from < 0) from = i; }
      else if (from >= 0) { g.solid(u0 + ((from + i) / 2) * SLOT, mid, (i - from) * SLOT - 0.2, 1.1, 1.5); from = -1; }
    }
    if (roof === 'open') continue;
    // Ribbed sheet on shallow slopes, deep eaves beams, ladder-shaped posts; the gabled roof meets its other half over the noses.
    const a = u0 - 0.35, b = u1 + 0.35, v0 = v - (roof === 'south' ? 0 : 0.35), v1 = v + DEEP + (roof === 'north' ? 0 : 0.35), c = (v0 + v1) / 2, h = 2.3;
    const tilt = roof === 'north' ? -0.07 : 0.07, top = (q: number): number => h + 0.24 - (q - c) * tilt;
    const q0 = new BoxGeometry(b - a, 0.05, v1 - v0), uv = q0.attributes.uv!;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * Math.round((b - a) / 0.32));
    g.add(q0.rotateX(tilt), sheet, (a + b) / 2, h + 0.24, c);
    for (const q of [v0 + 0.05, v1 - 0.05]) g.box(a, q - 0.05, b, q + 0.05, top(q) - 0.2, top(q) - 0.02, post);
    const m = Math.max(2, Math.round((u1 - u0) / 3.8));
    for (let i = 0; i <= m; i++) {
      const u = u0 + ((u1 - u0) * i) / m, d = i === m ? -0.32 : 0.32;
      for (const q of roof === 'south' ? [v + DEEP - 0.04] : [v + 0.04, v + DEEP - 0.04]) {
        for (const e of [0, d]) g.box(u + e - 0.035, q - 0.035, u + e + 0.035, q + 0.035, 0, top(q) - 0.15, post);
        for (let y = 0.45; y < 2; y += 0.42) g.box(Math.min(u, u + d), q - 0.02, Math.max(u, u + d), q + 0.02, y, y + 0.05, post);
        g.solid(u + d / 2, q, 0.4, h, 0.08);
      }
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
    for (const [u, v] of [[4.4, -10.7], [11.3, -10.7], [18.1, -9.8], [33.7, 44.9], [27.8, 28.4], [-7.2, 45.2], [-6.9, 46.4], [14, 33.6], [26, 42.8]] as const) { g.add(new CylinderGeometry(0.03, 0.15, 0.65, 14), M.orange, u, 0.37, v); g.box(u - 0.2, v - 0.2, u + 0.2, v + 0.2, 0, 0.05, M.orange); g.add(new CylinderGeometry(0.085, 0.11, 0.13, 14), white, u, 0.42, v, 0, false); }
  }

  // ---------------------------------------------------------------- Signs, yellow barrier boxes, gate pillar, lamps
  const block = (u: number, v: number, turn = 0): void => {
    g.add(new BoxGeometry(1.1, 0.85, 0.4), yellow, u, 0.48, v, turn); g.solid(u, v, 1.1, 0.9, 0.4, 0, turn);
    for (let k = -2; k <= 2; k++) g.add(new BoxGeometry(0.05, 0.7, 0.44), yellow, u + Math.cos(turn) * k * 0.2, 0.48, v - Math.sin(turn) * k * 0.2, turn, false);
  };
  block(28, 46.4); block(29.7, 46.5, 0.1); block(31.5, 46.4, -0.1);
  // Yellow posts with red caps either side of the way out; steel hoops and a traffic mirror by the paving.
  for (const [u, v] of [[-5.4, 19.9], [-6.6, 19.8], [-5.2, 29.4], [-6.4, 29.5]] as const) { g.box(u - 0.14, v - 0.14, u + 0.14, v + 0.14, 0, 1, yellow, true); g.box(u - 0.15, v - 0.15, u + 0.15, v + 0.15, 1, 1.08, red); }
  for (const u of [-8.8, -7.9]) { for (const e of [-0.35, 0.35]) g.box(u + e - 0.03, 46.97, u + e + 0.03, 47.03, 0, 0.7, M.steel); g.box(u - 0.38, 46.97, u + 0.38, 47.03, 0.66, 0.72, M.steel); g.solid(u, 47, 0.8, 0.8, 0.1); }
  g.box(-13.6, 46.7, -13.52, 46.78, 0, 2.6, post, true); g.add(new CylinderGeometry(0.42, 0.42, 0.06, 28).rotateX(Math.PI / 2), M.orange, -13.56, 2.45, 46.82); g.add(new SphereGeometry(0.62, 24, 8, 0, Math.PI * 2, 0, 0.62).rotateX(Math.PI / 2), M.steel, -13.56, 2.45, 46.37, 0, false);
  { // the campus fence: black pickets between two rails
    const bars: BufferGeometry[] = [], v0 = 0, v1 = 45.4, l = Math.hypot(v1 - v0, fence(v0) - fence(v1)), turn = Math.atan2(fence(v1) - fence(v0), v1 - v0);
    for (let v = v0; v <= v1; v += 0.17) bars.push(new BoxGeometry(0.025, 1.4, 0.025).translate(fence(v) + 0.05, 0.85, v));
    for (let v = v0; v <= v1 + 0.1; v += 2.52) bars.push(new BoxGeometry(0.07, 1.65, 0.07).translate(fence(v) + 0.05, 0.825, v));
    for (const y of [0.22, 1.42]) bars.push(new BoxGeometry(0.04, 0.05, l).rotateY(turn).translate((fence(v0) + fence(v1)) / 2 + 0.05, y, (v0 + v1) / 2));
    g.add(mergeGeometries(bars)!, M.dark); for (const q of bars) q.dispose();
  }
  const sign = (u: number, v: number, w: number, h: number, top: number, face: MeshStandardMaterial, turn: number, back: MeshStandardMaterial = white): void => {
    g.box(u - 0.04, v - 0.04, u + 0.04, v + 0.04, 0, top, post, true); g.add(new BoxGeometry(w, h, 0.04), back, u + Math.sin(turn) * 0.06, top - h / 2, v + Math.cos(turn) * 0.06, turn);
    g.add(new PlaneGeometry(w, h), face, u + Math.sin(turn) * 0.09, top - h / 2, v + Math.cos(turn) * 0.09, turn, false);
  };
  sign(-1, 46.8, 1.5, 1.1, 2.6, words(1.5, 1.1, [['國立雲林科技大學', 0.13, 0.28], ['機車停車場', 0.22, 0.62]], '#ffffff', '#2f7a4f'), 0);
  sign(-7.2, 28.9, 0.6, 0.6, 2.2, words(0.6, 0.6, [['機車', 0.34, 0.3], ['專用', 0.34, 0.7]], '#ffffff', '#c9281f'), -Math.PI / 2, red);
  sign(-7.1, 16.6, 0.55, 0.75, 2.2, words(0.55, 0.75, [['♿', 0.62, 0.42], ['專用車位', 0.17, 0.86]], '#ffffff', '#2a56a5'), Math.PI / 2);
  sign(23.6, 25.6, 1.2, 0.9, 2.3, words(1.2, 0.9, [['P', 0.5, 0.32], ['汽車停車場', 0.17, 0.78]], '#ffffff', '#1f5fa8'), -Math.PI / 2);
  g.box(34, 45.9, 35, 46.9, 0, 2, M.stone, true); g.box(33.9, 45.8, 35.1, 47, 2, 2.12, M.coping); g.add(new SphereGeometry(0.28, 16, 12), std(0xf0dfa6, { roughness: 0.4 }), 34.5, 2.36, 46.4, 0, false);
  for (const [u, v] of [[-7.6, 6.4], [-3, 18.6], [16.8, 5.6], [16.8, 17.6], [29.4, 8], [29.4, 23.6], [17.6, -7.4], [-8.6, 40], [35.6, 41.2], [34.4, 44.6]] as const) { g.add(new CylinderGeometry(0.05, 0.07, 3.2, 10), M.dark, u, 1.6, v); g.add(new CylinderGeometry(0.13, 0.08, 0.12, 12), M.dark, u, 3.2, v); g.add(new SphereGeometry(0.24, 14, 10), white, u, 3.42, v, 0, false); g.solid(u, v, 0.2, 3.3, 0.2); }

  // ---------------------------------------------------------------- Planting
  const tint = (hex: number): MeshStandardMaterial => { const m = tracker.material(mats.canopy.clone()); m.color.setHex(hex); return m; };
  const light = tint(0x7fa548), leaf = tint(0x679040), dark = tint(0x456f35);
  const plant = (m: Material, list: readonly (readonly [number, number, number])[]): void => {
    for (const [u, v, k] of list) { for (const [geo, q] of [[tree.trunk, mats.trunk], [tree.canopy, m]] as const) g.add(geo.clone(), q, u, 0, v, u * 2 + v).scale.setScalar(k); g.solid(u, v, 0.5 * k, 3, 0.5 * k); }
  };
  plant(light, [[9, 4.6, 1.3], [13.4, 4, 1.25], [9.6, 9, 1.4], [14, 8.8, 1.3], [9, 13.4, 1.35], [13.6, 13.4, 1.4], [9.6, 17.8, 1.3], [14, 18, 1.35]]); // the island: crowns touching
  plant(leaf, [[-8.4, -0.4, 1.45], [-8.8, 5, 1.35], [-8.3, 10.4, 1.5], [-8.8, 15.8, 1.4], [-4.8, 19.4, 1.05], [4.4, -6.8, 1.3], [8.8, -6, 1.1], [13, -6.8, 1.35], [17, -5.6, 1]]); // between the lot and the lanes round it
  plant(leaf, [[-8.2, 31.2, 1.4], [-7.6, 36.6, 1.5]]);
  plant(dark, [[27.8, 31.8, 1.5], [33, 32.2, 1.55], [29.8, 35.8, 1.45], [35.4, 35.8, 1.2]]); // the dark clump by 中山路; none by the stair hall (使用者 2026-12-27 拿掉)
  shrubs(g, 25.8, 30.8, 36.8, 37, 26, 0.3, 0.4); shrubs(g, -8.6, 30.2, -4.4, 32.2, 26, 0.6, 0.75); shrubs(g, -8.4, 35, -5.6, 37.8, 24, 0.6, 0.75); // thick bushes by the sheds' west ends
  // Spider lilies: arching strap leaves in clumps.
  const clump = mergeGeometries(Array.from({ length: 11 }, (_, i) => {
    const l = 0.75 + rnd(i) * 0.35, q = new PlaneGeometry(0.085, l, 1, 4).translate(0, l / 2, 0), a = q.attributes.position!;
    for (let j = 0; j < a.count; j++) { const t = a.getY(j) / l; a.setXYZ(j, a.getX(j) * (1 - t * 0.7), l * (t - 0.42 * t * t), 0.62 * t * t); }
    q.rotateY(i * 2.4); q.computeVertexNormals(); return q;
  }))!;
  for (let u = -6.8; u < 34; u += 0.46) for (const v of [46.2, 46.75, 47.3, 47.85]) {
    if (v > street(u) - 0.35) continue;
    const k = rnd(u * 3.3 + v); if (k < 0.12 || (u > 26.8 && u < 32.6) || (u > 11 && u < 13) || Math.abs(u + 1) < 0.4 || u > 33.6) continue;
    g.add(clump.clone(), M.blade, u + k * 0.3, 0.05, v + (k - 0.5) * 0.3, k * 9, false).scale.setScalar(1.05 + k * 0.5);
    if (k > 0.8) { g.add(new CylinderGeometry(0.012, 0.016, 1, 5), M.blade, u, 0.55, v, 0, false); for (let i = 0; i < 5; i++) g.add(new BoxGeometry(0.03, 0.02, 0.3).rotateX(-0.5).translate(0, 0, 0.12), white, u, 1.06, v, i * 1.257, false); } // flower heads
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
