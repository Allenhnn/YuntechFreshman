import {
  BoxGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Path,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  BufferGeometry,
  Float32BufferAttribute,
  type Material,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { CampusBuilding, CampusData, Ring } from './campusTypes';
import { campusTreeGeometry } from './campusWorld';
import { pointInRing } from '../bikes/bikeStations';
import { trackLayout, type TrackLayout } from '../playground/trackLayout';
import { SCOOTER_LOTS } from './scooterLots';

/** The scooter lot that replaced the north half of the court-side lane. */
export const LANE_LOT = '機車停車場（球場與司令台之間）';

/**
 * 運動區（使用者 2026-12-14，照 Google Earth 3D／空拍）：
 *  - 體育館（經國館）：OSM 只有 leisure=stadium 的輪廓（原本被當成足球場畫成一片草地），改成建築。
 *    東西兩面是往上內收的斜牆、三道橫向帶窗；北面一個較低的門廳量體；南面一排斜頂的柱狀量體，
 *    中間是較低的入口門廳；平屋頂上 4 條淡黃色拱形天窗；東北角一座樓梯塔。
 *  - 游泳館：低矮大跨度量體，藍灰色帷幕牆、直向竪框，屋頂沿長向 5 跨淺山形、屋脊收邊。
 *  - 田徑場東側長看台：8 排階梯座位、3 條走道，上面 9 格往跑道出挑的白色遮雨棚。
 *  - 球場周邊：司令台與球場之間那條服務道路西側的停車格、排球場東側面向球場的階梯、
 *    三塊球場之間與外圍的綠色圍網（每邊中間留門），以及球場西側的一排樹。
 * 只做外觀：兩棟館都封起來（sealed），不能進去。
 *
 * 使用者 2026-12-14 雲端照片（體育館周圍／操場／球場周圍）修正：體育館是白色、窗是黑框格子窗嵌在深凹槽裡，
 * 北面一樓是方柱騎樓；牆邊草皮帶種棕櫚、圍一圈繩索矮柱；南、西側是壓花混凝土廣場、貼藍色磁磚收邊的
 * 植栽台、圓球路燈、石材立柱招牌；體育館與游泳館之間是灰色方磚廣場配鵝卵石／石板方格；體育館西北角
 * 停車場（黃線、黃色車擋柱）。跑道外圈一條深綠色跑道外緣、緊貼跑道一條藍色邊帶。球場長邊沒有圍網
 * （草地＋樹），只留球場之間與兩端的圍網。
 *
 * 第二批照片：游泳館外牆是灰色洗石子混凝土、小窗、冷氣室外機（不是帷幕牆）；跑道兩端彎道外是白色
 * 矮階梯看台（綠色走道階梯），前面一排綠籬、橘黃色收邊，看台上立高燈桿；球場長邊是草地＋一排樹，
 * 外側一道矮的花崗石緣石接停車道，西側球場邊一道矮牆（排球場東側原本猜的階梯拿掉）。
 *
 * 第三批照片：體育館東西兩面其實是直立的牆（Google Earth 3D 看起來的斜牆是建模誤差）：一樓玻璃、
 * 二樓一整條深凹窗帶、上面兩排方窗；跑道彎道看台兩端是橘色擋土牆；停車道與體育館停車場停著車。
 */
export const GYM_ID = 234786949;
export const POOL_ID = 234786958;

export interface Frame { cx: number; cz: number; yaw: number }

/** Local (x, z) in a frame → world. Local +x is (cos yaw, −sin yaw), local +z is (sin yaw, cos yaw). */
function toWorld(f: Frame, x: number, z: number): [number, number] {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  return [f.cx + x * c + z * s, f.cz - x * s + z * c];
}

/** A world ring from local corner points. */
function ringOf(f: Frame, pts: [number, number][]): Ring {
  return pts.flatMap(([x, z]) => toWorld(f, x, z));
}

// Frames fitted to the OSM outlines (centroid, long north edge).
const GYM: Frame = { cx: 285.32, cz: 130.08, yaw: 0.1799 };
const POOL: Frame = { cx: 369.05, cz: 92.52, yaw: 0.1643 };
const POOL_HX = 33.8, POOL_HZ = 25;

const signedArea = (r: Ring): number => {
  let a = 0;
  for (let i = 0, n = r.length / 2; i < n; i++) {
    const j = (i + 1) % n;
    a += r[i * 2]! * r[j * 2 + 1]! - r[j * 2]! * r[i * 2 + 1]!;
  }
  return a / 2;
};
const ccw = (r: Ring): Ring => {
  if (signedArea(r) >= 0) return r;
  const out: number[] = [];
  for (let i = r.length - 2; i >= 0; i -= 2) out.push(r[i]!, r[i + 1]!);
  return out;
};

/**
 * The gym's OSM outline is a `stadium` field: take it out of the fields (no more grass pitch there)
 * and add it as a sealed building drawn by this module; the pool's extrusion is drawn here too.
 */
export function markSportsArea(campus: CampusData): void {
  // Map names for the courts and the baseball field (使用者 2026-12-14：地圖上要顯示).
  const centre = (r: Ring): [number, number] => { let x = 0, z = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]!; z += r[i + 1]!; } return [x / (r.length / 2), z / (r.length / 2)]; };
  const courts = campus.fields.filter((fd) => fd.kind === 'court' && fd.outer.length === 8 && centre(fd.outer)[0] < 270 && centre(fd.outer)[1] > -150 && centre(fd.outer)[1] < 100)
    .sort((p, q) => centre(p.outer)[1] - centre(q.outer)[1]);
  courts.forEach((fd, i) => { fd.name = i === 1 ? '排球場' : '籃球場'; });
  const bb = campus.fields.find((fd) => fd.kind === 'soccer' && fd.outer.length >= 16 && pointInRing(320, 340, fd.outer));
  if (bb) bb.name = '棒球場';
  // 使用者 2026-12-14：體育館東北角往中山路那段步道（320,61 → 400,47）不要有.
  campus.roads = campus.roads.filter((r) => !(r.kind === 'walkway' && r.points.length === 4 && Math.abs(r.points[0]! - 320) < 1 && Math.abs(r.points[2]! - 400) < 1));
  // 使用者 2026-12-14：打叉那段（停車道北端接龍潭路的步道）拿掉；停車道北段（司令台以北）改成機車停車場.
  campus.roads = campus.roads.filter((r) => !(r.kind === 'walkway' && r.points.length === 4 && Math.abs(r.points[0]! - 241.8) < 0.5 && Math.abs(r.points[3]! + 140.7) < 0.5));
  const lane = campus.roads.find((r) => r.kind === 'service' && r.points.length === 6 && Math.abs(r.points[2]! - 253.73) < 0.5 && Math.abs(r.points[3]! + 60.71) < 0.5);
  // The walk down the courts' west side stops at the courts' south end, not beside the slope (使用者 2026-12-14).
  const westWalk = campus.roads.find((r) => r.kind === 'walkway' && r.points.length === 4 && Math.abs(r.points[0]! - 216.43) < 0.5 && Math.abs(r.points[1]! - 88.14) < 0.5);
  if (westWalk) { westWalk.points[0] = 214.2; westWalk.points[1] = 76.3; }
  // …and the lane (double yellow line) runs on to the lot's south edge instead of a driveway.
  if (lane) lane.points = [...lane.points.slice(0, 4), 253.32, -63.1];
  // 使用者 2026-12-14：圈起來那段人行道（南側球場南端那條步道接到路口的西段 276,70 → 216,88 → 211,89）拿掉.
  const walk = campus.roads.find((r) => r.kind === 'walkway' && r.points.length >= 14 && Math.abs(r.points[r.points.length - 2]! - 211) < 1.5 && Math.abs(r.points[r.points.length - 1]! - 89) < 1.5);
  if (walk) {
    const k = walk.points.findIndex((v, i) => i % 2 === 0 && Math.abs(v - 276) < 1.5 && Math.abs(walk.points[i + 1]! - 70) < 1.5);
    if (k >= 0) walk.points = walk.points.slice(0, k + 2);
  }
  const i = campus.fields.findIndex((f) => f.kind === 'soccer' && pointInRing(GYM.cx, GYM.cz, f.outer));
  if (i >= 0 && !campus.buildings.some((b) => b.id === GYM_ID)) {
    const [field] = campus.fields.splice(i, 1);
    const gym: CampusBuilding = { id: GYM_ID, name: '體育館', outer: ccw([...field!.outer]), holes: [], height: 21, levels: 4, inCampus: true, replacedBy: 'sportsArea', sealed: true };
    campus.buildings.push(gym);
  }
  const pool = campus.buildings.find((b) => b.id === POOL_ID);
  if (pool) {
    pool.name = '游泳館';
    pool.height = 10;
    pool.replacedBy = 'sportsArea';
    pool.sealed = true;
  }
}

// --- Court areas (the three OSM `court` areas west of 司令台), north to south --------------------
interface CourtArea { f: Frame; hx: number; hz: number }

function courtAreas(campus: CampusData): CourtArea[] {
  return campus.fields
    .filter((f) => f.kind === 'court' && f.outer.length === 8)
    .map((f) => {
      const o = f.outer;
      const cx = (o[0]! + o[2]! + o[4]! + o[6]!) / 4, cz = (o[1]! + o[3]! + o[5]! + o[7]!) / 4;
      const e0 = [o[2]! - o[0]!, o[3]! - o[1]!] as const, e1 = [o[4]! - o[2]!, o[5]! - o[3]!] as const;
      const l0 = Math.hypot(e0[0], e0[1]), l1 = Math.hypot(e1[0], e1[1]);
      let [lx, lz] = l0 >= l1 ? [e0[0] / l0, e0[1] / l0] : [e1[0] / l1, e1[1] / l1];
      if (lz < 0) { lx = -lx; lz = -lz; } // along: toward the south
      // Local +z = along (south), local +x = across (east).
      return { f: { cx, cz, yaw: Math.atan2(lx, lz) }, hx: Math.min(l0, l1) / 2, hz: Math.max(l0, l1) / 2 };
    })
    .filter((a) => a.f.cx < 270 && a.f.cz > -150 && a.f.cz < 100 && a.hz < 50)
    .sort((p, q) => p.f.cz - q.f.cz);
}

/** The service road between the courts and 司令台, as straight segments (north end last). */
function parkingRoad(campus: CampusData): [number, number, number, number][] {
  const road = campus.roads.find((r) => r.kind === 'service' && r.points.some((v, i) => i % 2 === 0 && Math.abs(v - 253.7) < 1 && Math.abs(r.points[i + 1]! + 60.7) < 1));
  if (!road) return [];
  const segs: [number, number, number, number][] = [];
  for (let i = 0; i + 3 < road.points.length; i += 2) segs.push([road.points[i]!, road.points[i + 1]!, road.points[i + 2]!, road.points[i + 3]!]);
  return segs;
}

/** Segment frame: local +z along the segment from its start, local +x toward the courts (west). */
function segFrame([ax, az, bx, bz]: [number, number, number, number]): { f: Frame; len: number } {
  // Local +x is (dz, −dx): it points west when the segment runs north (dz < 0), so run it northward.
  if (bz > az) [ax, az, bx, bz] = [bx, bz, ax, az];
  const len = Math.hypot(bx - ax, bz - az);
  return { f: { cx: ax, cz: az, yaw: Math.atan2((bx - ax) / len, (bz - az) / len) }, len };
}
// road: half-width of the service road after widenCampusRoads (8 m); bays run from its edge to the slope foot.
const PARK = { road: 4.0, slab: 8.3, stall: 8.3, bay: 2.5, trim: 5, northZ: -15 };

/**
 * The stretch of a segment that gets car bays: only south of world z = PARK.northZ (使用者 2026-12-14
 * 截圖：汽車格只到司令台南端那一段，其他不要). Local [z0, z1], or null.
 */
function parkSpan(f: Frame, len: number): [number, number] | null {
  const c = Math.cos(f.yaw), wz0 = f.cz - 5 * Math.sin(f.yaw);
  let z1 = len - PARK.trim;
  if (c < 0) z1 = Math.min(z1, (PARK.northZ - wz0) / c);
  const z0 = PARK.trim;
  return z1 - z0 >= PARK.bay * 2 ? [z0, z1] : null;
}

/** Rings kept free of the campus tree scatter: the grandstand, the parking strip, the court-side steps. */
export function sportsAreaClearings(campus: CampusData): Ring[] {
  const out: Ring[] = [];
  const t = trackLayout(campus);
  if (t) {
    // The apron and terraces round the track (a box round the whole oval).
    // The whole framed bank (使用者 2026-12-15 截圖紅框), a little beyond its edges.
    out.push(ringOf({ cx: t.cx, cz: t.cz, yaw: t.theta }, [[-102, -82], [95, -79], [95, 81], [-102, 55]]));
  }
  if (campus.buildings.some((b) => b.id === GYM_ID)) out.push(ringOf(GYM, [[-44, -56], [1.6, -61.5], [56, -62.5], [56, 8], [40, 8], [40, 33], [-46, 33]]));
  for (const s of parkingRoad(campus)) {
    const { f, len } = segFrame(s);
    // The whole strip stays tree-free, also where the car bays were taken out (使用者 2026-12-14：不要長樹).
    out.push(ringOf(f, [[PARK.road - 0.5, 0], [PARK.slab + 0.5, 0], [PARK.slab + 0.5, len], [PARK.road - 0.5, len]]));
  }
  const areas = courtAreas(campus);
  for (const a of areas) {
    out.push(ringOf(a.f, [[a.hx, -a.hz], [a.hx + 4.5, -a.hz], [a.hx + 4.5, a.hz], [a.hx, a.hz]]));
    out.push(ringOf(a.f, [[-a.hx - 6, -a.hz], [-a.hx, -a.hz], [-a.hx, a.hz], [-a.hx - 6, a.hz]])); // west walk + sidewalk
  }
  const sb = slopeBox(campus);
  if (sb) out.push(ringOf(sb.f, [[sb.x0 - 8, sb.zN - 1], [sb.x1 + 4, sb.zN - 1], [sb.x1 + 4, sb.zS + 3], [sb.x0 - 8, sb.zS + 3]]));
  out.push(...baseballClearings(campus));
  return out;
}

/**
 * North-west of the gym (使用者 2026-12-14 截圖＋照片 6986 / 6987): the ground rises from the road
 * junction at z ≈ 99 up toward the south end of the courts; along its west side a switchback
 * accessible ramp. World-aligned box (x east, z south).
 */
// 使用者 2026-12-14：上坡由西（路口）往東（體育館北側），無障礙坡道沿北側、貼著球場的綠色圍網；
// 整塊對齊球場（不再用正南北的框），東緣對齊體育館北側那排椰子樹.
const SLOPE = { h: 0.8, ramp: 1.8, gap: 0.3, west: [222.4, 88] as const, east: [254, 92] as const, south: [237, 99.5] as const };

/** Local (x, z) of a world point in a frame. */
function toLocal(f: Frame, x: number, z: number): [number, number] {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw), dx = x - f.cx, dz = z - f.cz;
  return [dx * c - dz * s, dx * s + dz * c];
}

/** The slope's box in the south court area's frame: x across (east), z along (south). */
function slopeBox(campus: CampusData): { f: Frame; x0: number; xFlat: number; x1: number; zN: number; zS: number } | null {
  const a = courtAreas(campus)[2];
  if (!a) return null;
  const x0 = toLocal(a.f, ...SLOPE.west)[0], x1 = toLocal(a.f, ...SLOPE.east)[0];
  return { f: a.f, x0, x1, xFlat: x1 - 6, zN: a.hz + 0.55, zS: toLocal(a.f, ...SLOPE.south)[1] };
}

/** Sidewalk along the east side of the service road west of the gym (使用者 2026-12-14). */
// Starts south of the slope (使用者 2026-12-14：坡地前那段灰色人行道拿掉).
const SIDEWALK_PTS: [number, number][] = [[212.83, 101.5], [213.7, 107], [217.4, 166.2]];
const SIDEWALK = { in: 4.1, out: 5.8 }; // the service roads are widened to 8 m at load (widenCampusRoads)

// --- 棒球場 (OSM pitch sport=baseball; 使用者 2026-12-14：照 Google 地圖空拍和 Google Earth 3D 建) ---------
// Home plate in the north-west corner, the foul lines run east (first base) and south (third base),
// the outfield fence follows the OSM arc. A large dirt infield (≈ 55 m), grass beyond, a dirt warning
// track, a roofed blue-grey stand along each line near home, a tall backstop, bullpens in foul ground.
interface Baseball { f: Frame; fence: [number, number][] }

function baseballFrame(campus: CampusData): Baseball | null {
  const field = campus.fields.find((fd) => fd.kind === 'soccer' && fd.outer.length >= 16 && pointInRing(320, 340, fd.outer));
  if (!field) return null;
  const o = field.outer, n = o.length / 2;
  let h = 0;
  for (let i = 1; i < n; i++) if (o[i * 2]! + o[i * 2 + 1]! < o[h * 2]! + o[h * 2 + 1]!) h = i;
  const hx = o[h * 2]!, hz = o[h * 2 + 1]!;
  // The neighbour more to the east is the end of the first-base line.
  const nA = (h + 1) % n, nB = (h + n - 1) % n;
  const first = o[nA * 2]! > o[nB * 2]! ? nA : nB, dir = first === nA ? 1 : -1;
  const ux = o[first * 2]! - hx, uz = o[first * 2 + 1]! - hz, L = Math.hypot(ux, uz);
  const f: Frame = { cx: hx, cz: hz, yaw: Math.atan2(-uz / L, ux / L) };
  const fence: [number, number][] = [];
  for (let k = 1; k < n; k++) { const i = (h + dir * k + n) % n; fence.push(toLocal(f, o[i * 2]!, o[i * 2 + 1]!)); }
  return { f, fence };
}

/** Local rectangles kept free of the tree scatter (stands, backstop, bullpens). */
const BB_CLEAR: [number, number, number, number][] = [[-16, -12, 32, -1], [-12, -16, -1, 32], [48, -5, 70, -0.5], [-6, 52, -0.5, 74]];
/** A place for a field mini-game: an origin, and the unit direction of play (world, horizontal). */
export interface FieldSite { x: number; z: number; dx: number; dz: number }
/**
 * Where the field mini-games happen (minigames/fieldGames.ts), from the same layout as the models:
 * the long jump runway (origin: the south take-off board, play: toward the south pit), the throwing
 * circle (play: down the sector) and home plate (play: toward the pitcher's mound; `fence` is the
 * outfield fence in the same frame as `home`: x along the first-base line, z along the third-base line).
 */
export function fieldEventSites(campus: CampusData): {
  longJump: (FieldSite & { pitLen: number; runup: number }) | null;
  shotPut: FieldSite | null;
  baseball: (FieldSite & { home: Frame; fence: [number, number][] }) | null;
} {
  const L = trackLayout(campus);
  let longJump = null, shotPut = null;
  if (L) {
    const f: Frame = { cx: L.cx, cz: L.cz, yaw: L.theta };
    const bJ = L.outerR + 2.5;
    const [bx, bz] = toWorld(f, -18.4, bJ), [px, pz] = toWorld(f, -19.5 - 1, bJ);
    const d = Math.hypot(px - bx, pz - bz);
    longJump = { x: bx, z: bz, dx: (px - bx) / d, dz: (pz - bz) / d, pitLen: 7.5, runup: 30 };
    const [qx, qz] = toWorld(f, -L.S / 2 - 13.9, 28.6);
    const yaw = f.yaw + 0.58;
    shotPut = { x: qx, z: qz, dx: Math.cos(yaw), dz: -Math.sin(yaw) };
  }
  const bb = baseballFrame(campus);
  let baseball = null;
  if (bb) {
    const [mx, mz] = toWorld(bb.f, 13.04, 13.04), d = Math.hypot(mx - bb.f.cx, mz - bb.f.cz);
    baseball = { x: bb.f.cx, z: bb.f.cz, dx: (mx - bb.f.cx) / d, dz: (mz - bb.f.cz) / d, home: bb.f, fence: bb.fence };
  }
  return { longJump, shotPut, baseball };
}

export function baseballClearings(campus: CampusData): Ring[] {
  const b = baseballFrame(campus);
  return b ? BB_CLEAR.map(([x0, z0, x1, z1]) => ringOf(b.f, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]])) : [];
}

export interface SportsArea { dispose(): void }

export function createSportsArea(
  scene: Scene,
  physics: RAPIER.World,
  campus: CampusData,
  tracker: ResourceTracker,
  trees: { trunk: Material; canopy: Material },
): SportsArea {
  const colliders: RAPIER.Collider[] = [];
  const meshes: Mesh[] = [];
  const std = (color: number, roughness = 0.88, metalness = 0, extra: Partial<ConstructorParameters<typeof MeshStandardMaterial>[0]> = {}): MeshStandardMaterial =>
    tracker.material(new MeshStandardMaterial({ color, roughness, metalness, ...extra }));
  const decal = (color: number, units: number): MeshStandardMaterial =>
    std(color, 0.9, 0, { polygonOffset: true, polygonOffsetFactor: -units, polygonOffsetUnits: -units * 2 });
  const M = {
    gymWall: std(0xe9e8e3),
    gymLow: std(0xdfddd7),
    pylon: std(0xf2f1ed),
    recess: std(0x3a3f43, 0.8),
    mullion: std(0x1d2023, 0.5, 0.3),
    roof: std(0xbab4a7, 0.95),
    vault: std(0xe8dcaa, 0.7),
    glass: std(0x34434e, 0.25, 0.5),
    dark: std(0x2b2d2e, 0.9),
    frame: std(0x56626b, 0.5, 0.5),
    concrete: std(0xb7b2a8, 0.92),
    poolWall: std(0x9c9993, 0.95),
    poolRoof: std(0xd2d5d3, 0.8),
    fascia: std(0x94a1a9, 0.6, 0.3),
    tread: std(0xa9a69f, 0.92),
    seat: std(0x8d939a, 0.7),
    standWall: std(0xe4e1da),
    canopy: std(0xf1f0ec, 0.6),
    column: std(0x9aa3a8, 0.5, 0.4),
    green: std(0x3d9a6b, 0.7),
    slab: decal(0xb9b6ad, 3),
    paint: decal(0xf3f1ea, 5),
    brick: decal(0xa2563f, 3),
    steps: std(0x9f9c95, 0.93),
    fenceSteel: std(0x2c6e36, 0.5, 0.4),
    // Gym grounds (photos).
    stamp: decal(0xb4b1a9, 1),
    tile: decal(0x8e8d88, 2),
    tileFrame: decal(0xc4c0b6, 3),
    pebble: decal(0x484743, 4),
    stone: decal(0xa9a59c, 4),
    asphalt: decal(0x5b5c5e, 2),
    yellow: decal(0xe2b23a, 5),
    lawn: decal(0x5f8f45, 2),
    apron: decal(0x2f8577, 2), // teal all round the track (aerial view)
    blueBand: decal(0x6f95bd, 3),
    palmTrunk: std(0x8a7a62, 0.95),
    palmLeaf: std(0x3d6b2d, 0.85, 0, { side: DoubleSide }),
    planter: std(0xcbc6bb, 0.9),
    blueTile: std(0x2d5fb0, 0.4),
    hedge: std(0x4b7a33, 0.95, 0, { flatShading: true }),
    lampPole: std(0x4a4f53, 0.5, 0.5),
    globe: std(0xf4f2ea, 0.3, 0, { emissive: 0x2a2820 }),
    brass: std(0xc2a560, 0.4, 0.6),
    rope: std(0x6b6256, 0.9),
    granite: std(0x8f8b85, 0.7),
    bollard: std(0xe8c23a, 0.5),
    orangeCurb: std(0xdfa93a, 0.6), // ochre-yellow (photo 6926)
    tyre: std(0x222326, 0.9),
    carGlass: std(0x2b3640, 0.2, 0.4),
    acUnit: std(0xd6d6d2, 0.5),
    netRoll: std(0x1c2220, 0.9),
    berm: std(0x5d8f42, 0.95, 0, { flatShading: true }),
    brickWalk: decal(0x9a5844, 3),
    pavers: decal(0xa8a69f, 3),
    rampSlab: std(0xb4b1a9, 0.92), // convex blocks only (no UVs)
    whiteFloor: std(0xb4b1a9, 0.92),
  };
  const decals = new Set<Material>([M.slab, M.paint, M.brick, M.stamp, M.tile, M.tileFrame, M.pebble, M.stone, M.asphalt, M.yellow, M.lawn, M.apron, M.blueBand]);

  // --- Merged geometry per material, in world space -------------------------------------------
  const parts = new Map<Material, BufferGeometry[]>();
  const put = (f: Frame, mat: Material, g: BufferGeometry): void => {
    const geo = (g.index ? g.toNonIndexed() : g).rotateY(f.yaw).translate(f.cx, 0, f.cz);
    if (geo !== g) g.dispose();
    geo.clearGroups();
    const list = parts.get(mat) ?? [];
    list.push(geo);
    parts.set(mat, list);
  };
  const rot = (f: Frame): { x: number; y: number; z: number; w: number } => ({ x: 0, y: Math.sin(f.yaw / 2), z: 0, w: Math.cos(f.yaw / 2) });
  const solid = (f: Frame, w: number, h: number, d: number, x: number, y0: number, z: number): void => {
    const [wx, wz] = toWorld(f, x, z);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(wx, y0 + h / 2, wz).setRotation(rot(f)),
    )));
  };
  /** Box resting on y0, centred at local (x, z). */
  const box = (f: Frame, mat: Material, w: number, h: number, d: number, x: number, y0: number, z: number, collide = false): void => {
    put(f, mat, new BoxGeometry(w, h, d).translate(x, y0 + h / 2, z));
    if (collide) solid(f, w, h, d, x, y0, z);
  };
  /** Box between two local corners (x0, z0)–(x1, z1). */
  const boxXZ = (f: Frame, mat: Material, x0: number, z0: number, x1: number, z1: number, y0: number, h: number, collide = false): void =>
    box(f, mat, Math.abs(x1 - x0), h, Math.abs(z1 - z0), (x0 + x1) / 2, y0, (z0 + z1) / 2, collide);
  /** A (z, y) outline extruded along x from x0 to x1. */
  const profileX = (f: Frame, mat: Material, pts: [number, number][], x0: number, x1: number): void => {
    const sh = new Shape();
    pts.forEach(([z, y], i) => (i ? sh.lineTo(z, y) : sh.moveTo(z, y)));
    sh.closePath();
    put(f, mat, new ExtrudeGeometry(sh, { depth: x1 - x0, bevelEnabled: false, curveSegments: 8 }).rotateY(-Math.PI / 2).translate(x1, 0, 0));
  };
  /** An (x, y) outline extruded along z from z0 to z1. */
  const profileZ = (f: Frame, mat: Material, pts: [number, number][], z0: number, z1: number): void => {
    const sh = new Shape();
    pts.forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y)));
    sh.closePath();
    put(f, mat, new ExtrudeGeometry(sh, { depth: z1 - z0, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, z0));
  };
  /** Convex collider from local points [x, y, z]. */
  const hull = (f: Frame, pts: [number, number, number][]): void => {
    const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(pts.flat()));
    if (!desc) return;
    colliders.push(tracker.collider(physics.createCollider(desc.setTranslation(f.cx, 0, f.cz).setRotation(rot(f)))));
  };
  /** Flat polygon on the ground, local (x, z) points. */
  const flat = (f: Frame, mat: Material, pts: [number, number][], y: number): void => {
    const sh = new Shape();
    pts.forEach(([x, z], i) => (i ? sh.lineTo(x, -z) : sh.moveTo(x, -z)));
    sh.closePath();
    put(f, mat, new ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, y, 0));
  };
  /** Flat ring on the ground: outer outline with one hole, local (x, z) points. */
  const flatRing = (f: Frame, mat: Material, outer: [number, number][], inner: [number, number][], y: number): void => {
    const sh = new Shape();
    outer.forEach(([x, z], i) => (i ? sh.lineTo(x, -z) : sh.moveTo(x, -z)));
    sh.closePath();
    const hole = new Path();
    inner.forEach(([x, z], i) => (i ? hole.lineTo(x, -z) : hole.moveTo(x, -z)));
    hole.closePath();
    sh.holes.push(hole);
    put(f, mat, new ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, y, 0));
  };
  const sq = (x: number, z: number, h: number): [number, number][] => [[x - h, z - h], [x + h, z - h], [x + h, z + h], [x - h, z + h]];
  /** Black window frames: vertical bars every `step` across a face at z, plus a transom. */
  const grid = (f: Frame, x0: number, x1: number, z: number, y0: number, h: number, step = 1.2): void => {
    const n = Math.max(1, Math.round((x1 - x0) / step));
    for (let k = 0; k <= n; k++) box(f, M.mullion, 0.07, h, 0.12, x0 + ((x1 - x0) * k) / n, y0, z);
    boxXZ(f, M.mullion, x0, z - 0.06, x1, z + 0.06, y0 + h * 0.55, 0.06);
  };
  const palm = (f: Frame, x: number, z: number, h = 7.5): void => {
    put(f, M.palmTrunk, new CylinderGeometry(0.16, 0.24, h, 7).translate(x, h / 2, z));
    for (let k = 0; k < 9; k++) {
      put(f, M.palmLeaf, new BoxGeometry(2.6, 0.04, 0.55).translate(1.3, 0, 0).rotateZ(-0.45 + (k % 2) * 0.25).rotateY((k * 2 * Math.PI) / 9 + x).translate(x, h, z));
    }
    solid(f, 0.4, h, 0.4, x, 0, z);
  };
  const lamp = (f: Frame, x: number, z: number): void => {
    put(f, M.lampPole, new CylinderGeometry(0.06, 0.08, 3.6, 8).translate(x, 1.8, z));
    put(f, M.globe, new SphereGeometry(0.26, 12, 8).translate(x, 3.85, z));
  };
  /** Raised planter: concrete box with a blue tile stripe, hedge on top. */
  const planter = (f: Frame, x0: number, z0: number, x1: number, z1: number): void => {
    boxXZ(f, M.planter, x0, z0, x1, z1, 0, 0.55, true);
    boxXZ(f, M.blueTile, x0 - 0.02, z0 - 0.02, x1 + 0.02, z1 + 0.02, 0.36, 0.09);
    boxXZ(f, M.hedge, x0 + 0.15, z0 + 0.15, x1 - 0.15, z1 - 0.15, 0.55, 0.6);
  };
  const carPaint = [0xf2f2ef, 0xb9bcc0, 0x6f7377, 0x232427, 0x9b2c2a, 0x2e4f7d].map((c) => std(c, 0.35, 0.4));
  /** A parked car at local (x, z), its length along local x or z. */
  const car = (f: Frame, x: number, z: number, alongX: boolean, seed: number): void => {
    const L = 4.3, W = 1.8;
    const [lx, lz] = alongX ? [L, W] : [W, L];
    const paint = carPaint[Math.abs(Math.floor(seed)) % carPaint.length]!;
    box(f, M.tyre, lx - 0.5, 0.35, lz - 0.1, x, 0.05, z);
    box(f, paint, lx, 0.62, lz, x, 0.35, z);
    const [cx, cz] = alongX ? [lx * 0.5, lz - 0.2] : [lx - 0.2, lz * 0.5];
    box(f, M.carGlass, cx, 0.5, cz, x, 0.97, z);
    box(f, paint, cx * 0.92, 0.06, cz * 0.92, x, 1.47, z);
    solid(f, lx, 1.5, lz, x, 0, z);
  };
  /** Brass posts with a rope between them, along a line. */
  const ropeLine = (f: Frame, x0: number, z0: number, x1: number, z1: number): void => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 2.2));
    for (let k = 0; k <= n; k++) box(f, M.brass, 0.1, 0.85, 0.1, x0 + ((x1 - x0) * k) / n, 0, z0 + ((z1 - z0) * k) / n);
    const turn = Math.atan2(-(z1 - z0), x1 - x0);
    put(f, M.rope, new BoxGeometry(len, 0.03, 0.03).rotateY(turn).translate((x0 + x1) / 2, 0.66, (z0 + z1) / 2));
  };
  const sign = (text: string, w: number, h: number): MeshStandardMaterial => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = Math.round((512 * h) / w);
    const g = c.getContext('2d');
    if (g) {
      g.fillStyle = '#2f6e4c';
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = '#f6f3ea';
      g.font = `bold ${Math.round(c.height * 0.58)}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, c.width / 2, c.height / 2 + 2);
    }
    const t = tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    return std(0xffffff, 0.6, 0, { map: t });
  };
  /** Trees standing on the raised level round the track (filled by buildTrackApron, planted with the others). */
  const bankTrees: [number, number, number, number][] = [];
  buildGym();
  buildPool();
  const t = trackLayout(campus);
  if (t) {
    buildTrackApron(t);
  }
  buildCourtSurrounds();
  buildFenceFigures();
  buildCourtSlope();
  buildRoadSidewalk();
  buildLotGates();
  buildBaseball();

  for (const [mat, list] of parts) {
    const mesh = new Mesh(tracker.geometry(mergeGeometries(list)!), mat);
    for (const g of list) g.dispose();
    const decalMat = decals.has(mat);
    mesh.castShadow = !decalMat;
    mesh.receiveShadow = true;
    mesh.name = 'sportsArea';
    scene.add(mesh);
    meshes.push(mesh);
  }

  return {
    dispose(): void {
      for (const m of meshes) m.removeFromParent();
      for (const c of colliders) physics.removeCollider(c, false);
    },
  };

  // =============================================================================================
  // 體育館（經國館）. Local: +x ≈ east (along the long north edge), +z ≈ south.
  function buildGym(): void {
    if (!campus.buildings.some((b) => b.id === GYM_ID && b.replacedBy === 'sportsArea')) return;
    const f = GYM;
    const H = 17, X0 = -38.2, X1 = 37.1, IN = 0, Z0 = -31.1, Z1 = 11.8;
    const xw = (y: number): number => X0 + (IN * y) / H, xe = (y: number): number => X1 - (IN * y) / H;
    // Main hall: plain upright box (photos; IN > 0 would lean the east and west walls in).
    profileZ(f, M.gymWall, [[X0, 0], [X1, 0], [xe(H), H], [xw(H), H]], Z0, Z1);
    hull(f, [[X0, 0, Z0], [X1, 0, Z0], [X0, 0, Z1], [X1, 0, Z1], [xw(H), H, Z0], [xe(H), H, Z0], [xw(H), H, Z1], [xe(H), H, Z1]]);
    // Ribbon windows along the slopes (just proud of the wall) and across the north / south faces.
    const bands: [number, number][] = [[3.0, 4.3], [7.2, 8.5], [11.4, 12.7]];
    for (const [y0, y1] of bands) {
      // North face: the lower bands only beside the north wing.
      // (the stair tower takes the east end from x = 31).
      boxXZ(f, M.recess, xw(y1) + 1, Z0 - 0.08, y0 > 10 ? 30 : -27.3, Z0 + 0.02, y0, y1 - y0);
      grid(f, xw(y1) + 1, y0 > 10 ? 30 : -27.3, Z0 - 0.12, y0, y1 - y0);
    }
    // West and east faces (photo): glass bays on the ground floor, one long deep window bay, two rows of square windows.
    for (const [x, sx] of [[X0, -1], [X1, 1]] as const) {
      const xo = x + sx * 0.06;
      for (let z = Z0 + 2; z + 5 <= Z1 - 1.5; z += 6.4) {
        boxXZ(f, M.glass, xo - 0.06, z, xo + 0.06, z + 5, 0.3, 3.3);
        for (let k = 0; k <= 4; k++) box(f, M.mullion, 0.12, 3.3, 0.07, xo + sx * 0.04, 0.3, z + k * 1.25);
      }
      boxXZ(f, M.recess, xo - 0.06, Z0 + 2.5, xo + 0.06, Z1 - 2.5, 5.0, 3.2);
      for (let z = Z0 + 2.5; z <= Z1 - 2.5 + 0.01; z += 1.2) box(f, M.mullion, 0.12, 3.2, 0.07, xo + sx * 0.04, 5.0, z);
      boxXZ(f, M.mullion, xo - 0.08, Z0 + 2.5, xo + 0.08, Z1 - 2.5, 6.7, 0.06);
      for (const y of [10.2, 13.2]) {
        for (let z = Z0 + 3; z <= Z1 - 3; z += 3) {
          boxXZ(f, M.recess, xo - 0.06, z - 0.6, xo + 0.06, z + 0.6, y, 1.2);
          box(f, M.mullion, 0.12, 1.2, 0.06, xo + sx * 0.04, y, z);
        }
      }
    }
    boxXZ(f, M.recess, xw(14.4) + 1, Z1 - 0.02, xe(14.4) - 1, Z1 + 0.08, 13.6, 1.2); // south, above the pylons' infill
    grid(f, xw(14.4) + 1, xe(14.4) - 1, Z1 + 0.12, 13.6, 1.2);
    // Roof: parapet round the top, four barrel-vault skylights running north–south, plant boxes.
    const P = 0.3, PH = 0.9;
    boxXZ(f, M.gymWall, xw(H), Z0, xe(H), Z0 + P, H, PH);
    boxXZ(f, M.gymWall, xw(H), Z1 - P, xe(H), Z1, H, PH);
    boxXZ(f, M.gymWall, xw(H), Z0, xw(H) + P, Z1, H, PH);
    boxXZ(f, M.gymWall, xe(H) - P, Z0, xe(H), Z1, H, PH);
    boxXZ(f, M.roof, xw(H) + P, Z0 + P, xe(H) - P, Z1 - P, H, 0.04);
    for (const vx of [-15.5, -6.5, 2.5, 11.5]) {
      const r = 3.6, rise = 2.5, arc: [number, number][] = [];
      for (let k = 0; k <= 12; k++) {
        const th = (Math.PI * k) / 12;
        arc.push([vx - r * Math.cos(th), H + 0.25 + rise * Math.sin(th)]);
      }
      profileZ(f, M.vault, [[vx - r, H], ...arc, [vx + r, H]], -21, 6);
      boxXZ(f, M.gymLow, vx - r - 0.25, -21.3, vx + r + 0.25, 6.3, H, 0.3); // curb
    }
    boxXZ(f, M.frame, 20, -26, 26, -20, H, 1.6);
    boxXZ(f, M.frame, -30, 2, -25, 7, H, 1.2);
    // North wing (toward the track, photo): a ground-floor arcade of square columns in front of a
    // recessed glass wall, and above it a deep window bay with black grid frames.
    const NZ = -38.3, NH = 9.5, AR = 2.6, AH = 4.2;
    boxXZ(f, M.gymLow, -26.3, NZ + AR, 28.5, Z0, 0, NH, true);
    boxXZ(f, M.gymLow, -26.3, NZ, 28.5, NZ + AR, AH, NH - AH, true);
    boxXZ(f, M.gymLow, -26.3, NZ, 28.5, NZ + 0.3, NH, 0.7);
    boxXZ(f, M.glass, -25.5, NZ + AR - 0.08, 27.7, NZ + AR, 0.2, AH - 0.4);
    grid(f, -25.5, 27.7, NZ + AR - 0.14, 0.2, AH - 0.4, 1.5);
    for (let k = 0; k <= 12; k++) box(f, M.gymLow, 0.8, AH, 0.8, -25.9 + k * 4.5, 0, NZ + 0.4, true);
    boxXZ(f, M.dark, -3, NZ + AR - 0.16, 5, NZ + AR - 0.06, 0, 2.6); // doors
    boxXZ(f, M.recess, -24, NZ - 0.05, 26.5, NZ + 0.02, 5.2, 3.2);
    grid(f, -24, 26.5, NZ - 0.1, 5.2, 3.2);
    // Stair tower at the north-east corner.
    boxXZ(f, M.pylon, 31, Z0 - 0.3, X1, Z0 + 6.5, 0, 21, true);
    boxXZ(f, M.glass, 33.2, Z0 - 0.38, 34.8, Z0 - 0.3, 2, 17);
    // South face: angular pylons with sloping tops, lower volumes between them, entrance in the middle.
    const pylons: [number, number][] = [[-25, 16.4], [-15.45, 19.6], [-8.4, 25.8], [19.4, 25.8], [28.3, 20.6]];
    for (const [px, zOut] of pylons) {
      const w = 1.2;
      profileX(f, M.pylon, [[Z1 - 1, 0], [zOut, 0], [zOut, 9.5], [Z1 - 1, 19.5]], px - w, px + w);
      hull(f, [[px - w, 0, Z1 - 1], [px + w, 0, Z1 - 1], [px - w, 0, zOut], [px + w, 0, zOut], [px - w, 19.5, Z1 - 1], [px + w, 19.5, Z1 - 1], [px - w, 9.5, zOut], [px + w, 9.5, zOut]]);
    }
    const infill = (x0: number, x1: number, z1: number, h: number): void => {
      boxXZ(f, M.gymLow, x0 + 1.2, Z1, x1 - 1.2, z1, 0, h, true);
      boxXZ(f, M.glass, x0 + 1.6, z1, x1 - 1.6, z1 + 0.08, h * 0.45, h * 0.3);
    };
    infill(-25, -15.45, 14.9, 11);
    infill(-15.45, -8.4, 18, 8);
    infill(19.4, 28.3, 19.3, 9);
    // Entrance hall (between the middle pylons): glass front, doors, canopy with the name, three steps.
    const EZ = 24.4, EH = 6.5;
    boxXZ(f, M.gymLow, -7.2, Z1, 18.2, EZ, 0, EH, true);
    boxXZ(f, M.glass, -6.6, EZ, 17.6, EZ + 0.08, 0.45, EH - 1.4);
    for (let x = -6.6; x <= 17.6; x += 2.2) boxXZ(f, M.frame, x - 0.05, EZ, x + 0.05, EZ + 0.12, 0.45, EH - 1.4);
    boxXZ(f, M.dark, 3, EZ, 8, EZ + 0.1, 0.45, 2.6);
    boxXZ(f, M.gymWall, -7.2, EZ, 18.2, EZ + 2.6, EH - 1.0, 0.4);
    for (let k = 0; k < 3; k++) boxXZ(f, M.concrete, -7.2, EZ, 18.2, EZ + 1.5 - k * 0.5, 0, 0.15 * (k + 1), true);
    buildGymGrounds(f, NZ, X1);
  }

  // Around the gym (photos). Same frame as the gym.
  function buildGymGrounds(f: Frame, NZ: number, X1: number): void {
    // Stamped concrete all round (the building stands on it), stopping short of the skating rink.
    // (South-west of the entrance it stops at the building: that corner is lawn with the boardwalk,
    // 使用者 2026-12-14：木棧道在南側.)
    flat(f, M.stamp, [[-44, -50], [56, -50], [56, 8], [40, 8], [40, 30], [-14, 30], [-14, 12], [-44, 12]], 0.035);
    // Between the gym and the pool: grey square tiles with framed pebble / stone panels.
    flat(f, M.tile, [[X1 + 3, -46], [55, -46], [55, 4], [X1 + 3, 4]], 0.045);
    let i = 0;
    for (let x = X1 + 5.5; x <= 53; x += 4.5) {
      for (let z = -43; z <= 1; z += 4.5, i++) {
        flat(f, M.tileFrame, sq(x, z, 1.6), 0.05);
        flat(f, i % 2 ? M.stone : M.pebble, sq(x, z, 1.35), 0.055);
      }
    }
    // North of the gym out to the walk: paved like the sidewalks (使用者 2026-12-14), palms and rope kept.
    flat(f, M.pavers, [[-44, -55.5], [1.6, -60.5], [37, -61.3], [37, -31.1], [-44, -31.1]], 0.045);
    // …and on to the north–south walk, north of the link roof (使用者 2026-12-14：那塊草皮換成地板).
    flat(f, M.pavers, [[36.8, -61.3], [46.6, -61.8], [46.6, -45.8], [36.8, -45.8]], 0.045);
    const lawnN = [[-26.3, -4], [6, 28.5]] as const;
    for (const [x0, x1] of lawnN) {
      ropeLine(f, x0, NZ - 2.9, x1, NZ - 2.9);
      for (let x = x0 + 3; x < x1 - 1; x += 7.5) palm(f, x, NZ - 1.5);
    }
    flat(f, M.lawn, [[X1, -30], [X1 + 2.9, -30], [X1 + 2.9, 10], [X1, 10]], 0.05);
    ropeLine(f, X1 + 2.9, -30, X1 + 2.9, -3);
    ropeLine(f, X1 + 2.9, 3, X1 + 2.9, 10);
    palm(f, X1 + 1.5, 7.5, 8); // the rest of the east lawn is under the link roof
    // Plaza details (photos 6998 / 7002): red folding barriers, round manhole covers.
    {
      const red = std(0xc8282a, 0.5, 0.2);
      for (const [x, z, r] of [[X1 + 9, -24, 0.4], [X1 + 14, -12, -0.7]] as const) {
        const g = [new BoxGeometry(1.3, 0.12, 0.08).translate(0, 0.75, 0), new BoxGeometry(1.3, 0.08, 0.06).translate(0, 0.35, 0),
          new BoxGeometry(0.08, 0.8, 0.08).translate(-0.6, 0.4, 0), new BoxGeometry(0.08, 0.8, 0.08).translate(0.6, 0.4, 0),
          new BoxGeometry(0.1, 0.05, 0.5).translate(-0.6, 0.02, 0), new BoxGeometry(0.1, 0.05, 0.5).translate(0.6, 0.02, 0)];
        for (const gg of g) put(f, red, gg.rotateY(r).translate(x, 0, z));
      }
      const iron = std(0x4a4440, 0.8, 0.5);
      for (const [x, z] of [[X1 + 7.5, -30], [X1 + 13, -4.5], [X1 + 6, -16]] as const) put(f, iron, new CylinderGeometry(0.35, 0.35, 0.03, 18).translate(x, 0.06, z));
    }
    // Link roof between the gym and the pool (使用者 2026-12-14; photo 7214: a glazed roof light): a flat
    // concrete roof on square columns over the plaza, a raised glass strip down the middle.
    const LX0 = X1, LX1 = 55.2, LZ0 = -46, LZ1 = 2, LY = 7.0; // the whole plaza along the pool's west side
    boxXZ(f, M.gymLow, LX0, LZ0, LX1, LZ1, LY, 0.6);
    boxXZ(f, M.gymWall, LX0, LZ0 - 0.15, LX1, LZ0 + 0.15, LY - 0.25, 1.05); // fascia
    boxXZ(f, M.gymWall, LX0, LZ1 - 0.15, LX1, LZ1 + 0.15, LY - 0.25, 1.05);
    // The roof light is a pitched glass ridge on a low kerb, gable ends glazed too (photos 7203–7216).
    {
      const gx0 = 43.6, gx1 = 48.6, gm = (gx0 + gx1) / 2, base = LY + 0.6, ridge = base + 0.5 + 1.8, kz0 = LZ0 + 2, kz1 = LZ1 - 2;
      boxXZ(f, M.gymLow, gx0 - 0.2, kz0, gx1 + 0.2, kz1, base, 0.5);
      profileZ(f, M.glass, [[gx0, base + 0.5], [gx1, base + 0.5], [gm, ridge]], kz0, kz1);
      const slope = Math.atan2(ridge - base - 0.5, gm - gx0), half = Math.hypot(gm - gx0, ridge - base - 0.5);
      for (let z = kz0; z <= kz1 + 0.01; z += 2.2) {
        for (const sx of [-1, 1]) put(f, M.mullion, new BoxGeometry(half, 0.08, 0.08).rotateZ(sx * -slope).translate(gm + sx * (gm - gx0) / 2, base + 0.5 + (ridge - base - 0.5) / 2 + 0.03, z));
      }
      for (const sx of [-1, 1]) for (let t = 0.33; t < 1; t += 0.33) {
        const x = gm + sx * (gm - gx0) * t, y = ridge - (ridge - base - 0.5) * t + 0.04;
        boxXZ(f, M.mullion, x - 0.03, kz0, x + 0.03, kz1, y - 0.03, 0.06);
      }
      boxXZ(f, M.mullion, gm - 0.06, kz0, gm + 0.06, kz1, ridge - 0.02, 0.1);
    }
    for (const x of [42, 50.5]) for (let z = LZ0 + 3; z <= LZ1 - 2; z += 7.5) box(f, M.gymLow, 0.6, LY, 0.6, x, 0, z, true);
    for (const z of [LZ0 + 1, -38.5]) box(f, M.gymLow, 0.6, LY, 0.6, LX0 + 0.6, 0, z, true); // north of the gym the west edge stands free
    for (const x of [-11, 22]) palm(f, x, 27.5, 7);
    // (The north-west car park is gone, 使用者 2026-12-14: see buildCourtSlope.)
    // South and west: raised planters with the blue tile stripe, globe lamps, the stone sign pillar.
    planter(f, 24, 28, 38, 30.5);
    planter(f, -44, -22, -41.5, -2);
    planter(f, -44, 2, -41.5, 10);
    for (const x of [0, 20, 36]) lamp(f, x, 32.5);
    for (const z of [-40, -24, -8]) lamp(f, 56.5, z);
    for (const z of [-30, -10]) lamp(f, -46, z);
    // 「P 學生專用停車場」 post signs at the planter ends by the road (photos 7027–7030): a dark grey
    // blade with a blue panel on top, an arrow plate below.
    // Wayfinding totem (photo 7337): a tall dark blade, arrow plates for 體育館 and 游泳館 on its face.
    {
      const tx = -8, tz = 32.6;
      box(f, M.dark, 0.86, 3.2, 0.22, tx, 0, tz, true);
      for (const [label, y] of [['體育館', 2.0], ['游泳館', 1.55]] as const) {
        box(f, M.canopy, 0.1, 0.05, 0.02, tx + 0.28, y - 0.21, tz + 0.12); // arrow stroke under the name
        const mesh = new Mesh(tracker.geometry(new PlaneGeometry(0.76, 0.3).translate(tx, y, tz + 0.115).rotateY(f.yaw).translate(f.cx, 0, f.cz)), sign(label, 0.76, 0.3));
        scene.add(mesh);
        meshes.push(mesh);
      }
    }
    for (const x of [-12.4, 39]) {
      box(f, M.dark, 0.5, 2.8, 0.14, x, 0, 30.9, true);
      box(f, std(0x2f5fa8, 0.5), 0.46, 0.46, 0.16, x, 2.25, 30.9);
      box(f, M.canopy, 0.08, 0.32, 0.17, x - 0.08, 2.32, 30.9);
      box(f, M.canopy, 0.18, 0.08, 0.17, x, 2.56, 30.9);
      box(f, M.canopy, 0.25, 0.04, 0.17, x, 0.6, 30.9);
    }
    buildBoardwalk(f);
  }

  // South of the gym (photos 7234–7304, 使用者 2026-12-14：體育館後方的木棧道，在南側): a lawn by the
  // building, a wooden boardwalk zig-zagging west from the entrance plaza, spurs out to railed viewing
  // decks over a reedy pond, conifers beyond it, disc-top lamps, small information plates, palms and
  // shrubs. Same frame as the gym (local +z = south).
  function buildBoardwalk(f: Frame): void {
    const wood = std(0x9c6c55, 0.85), woodDark = std(0x6e4a3a, 0.9), rail = std(0x4a4440, 0.6, 0.5);
    const plate = std(0x6f9e78, 0.5);
    const H = 0.22, W = 1.7;
    /** A straight deck from a to b, w wide, planks across it. */
    const deck = (ax: number, az: number, bx: number, bz: number, w = W): void => {
      const len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bx - ax, bz - az);
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      put(f, wood, new BoxGeometry(w, H, len + 0.02).rotateY(ang).translate(mx, H / 2, mz));
      for (let t = 0.3; t < len; t += 0.6) put(f, woodDark, new BoxGeometry(w, 0.01, 0.025).translate(0, H + 0.003, t - len / 2).rotateY(ang).translate(mx, 0, mz));
      const ux = Math.sin(ang), uz = Math.cos(ang), nx = uz * (w / 2), nz = -ux * (w / 2);
      const c = [[ax - nx, az - nz], [ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz]];
      hull(f, c.flatMap(([x, z]) => [[x!, 0, z!], [x!, H, z!]] as [number, number, number][]));
    };
    const discLamp = (x: number, z: number): void => {
      put(f, M.lampPole, new CylinderGeometry(0.05, 0.07, 3.2, 8).translate(x, 1.6, z));
      put(f, M.lampPole, new CylinderGeometry(0.42, 0.42, 0.07, 18).translate(x, 3.25, z));
      put(f, M.globe, new CylinderGeometry(0.36, 0.36, 0.03, 18).translate(x, 3.2, z));
    };
    const infoPlate = (x: number, z: number, yaw: number): void => {
      put(f, rail, new BoxGeometry(0.06, 0.6, 0.06).translate(x, 0.3, z));
      put(f, plate, new BoxGeometry(0.6, 0.04, 0.42).rotateX(-0.6).rotateY(yaw).translate(x, 0.66, z));
    };
    const shrub = (x: number, z: number, r = 0.8): void => put(f, M.hedge, new SphereGeometry(r, 9, 7).scale(1.2, 0.8, 1.1).translate(x, r * 0.6, z));
    const conifer = (x: number, z: number, h: number): void => {
      put(f, M.palmTrunk, new CylinderGeometry(0.15, 0.2, 1.2, 6).translate(x, 0.6, z));
      put(f, M.hedge, new ConeGeometry(h * 0.22, h, 8).translate(x, 1 + h / 2, z));
      solid(f, 0.5, h, 0.5, x, 0, z);
    };
    // South-west of the gym, between its south face and the long court to the south: the boardwalk runs
    // east–west along the building, spurs go south to railed decks over a reedy pond, a row of conifers
    // stands beyond the pond. Local +z = south.
    // The water is 東池 (ponds.ts): its north bank runs from about (−48.6, 31.8) to (−17.5, 37.5) here,
    // its south bank at z ≈ 48.8.
    const X0 = -52, X1 = -15; // west end … the entrance plaza
    const pondN = (x: number): number => 31.8 + 0.183 * (x + 48.6), pondS = (_x: number): number => 48.8;
    for (let x = X0 + 1; x <= X1; x += 5.5) conifer(x + (Math.abs(x) % 2), 50.6, 6 + (Math.abs(x * 7) % 3));
    // The main run: from the entrance plaza west along the building, zig-zagging, to the far corner.
    deck(-18.3, 27.5, -14.7, 27.5, 3.6); // landing at the plaza edge
    const run: [number, number][] = [[-18.3, 27.5], [-26, 27.5], [-30, 31.5], [-40, 31.5], [-44, 27.5], [-52, 27.5], [-52, 20]];
    for (let i = 0; i + 1 < run.length; i++) deck(run[i]![0], run[i]![1], run[i + 1]![0], run[i + 1]![1]);
    // Spurs south to the viewing decks (photos 7258 / 7272 / 7283), and a footbridge across the pond (7302).
    for (const [sx, sz] of [[-22, 27.5], [-35, 31.5], [-48, 27.5]] as const) {
      const pz = pondN(sx) + 0.6;
      deck(sx, sz, sx, pz - 1.6);
      deck(sx - 1.6, pz, sx + 1.6, pz, 3.2);
      for (const [x0, z0, x1, z1] of [[sx - 1.6, pz + 1.6, sx + 1.6, pz + 1.6], [sx - 1.6, pz - 1.6, sx - 1.6, pz + 1.6], [sx + 1.6, pz - 1.6, sx + 1.6, pz + 1.6]] as const) {
        for (let k = 0; k <= 2; k++) box(f, rail, 0.07, 1.0, 0.07, x0 + ((x1 - x0) * k) / 2, H, z0 + ((z1 - z0) * k) / 2);
        for (const y of [0.55, 1.0]) boxXZ(f, rail, Math.min(x0, x1) - 0.03, Math.min(z0, z1) - 0.03, Math.max(x0, x1) + 0.03, Math.max(z0, z1) + 0.03, H + y, 0.05);
        solid(f, Math.abs(x1 - x0) + 0.08, 1.2 + H, Math.abs(z1 - z0) + 0.08, (x0 + x1) / 2, 0, (z0 + z1) / 2); // invisible guard
      }
      infoPlate(sx + 1.3, pz - 2.4, 0);
    }
    deck(-29, 31.5, -29, pondS(-29) + 1.5, 1.5);
    for (const x of [-29.8, -28.2]) {
      for (let z = pondN(-29) - 1; z <= pondS(-29) + 1.1; z += 1.5) box(f, rail, 0.06, 1.0, 0.06, x, H, z);
      boxXZ(f, rail, x - 0.03, pondN(-29) - 1.1, x + 0.03, pondS(-29) + 1.2, H + 1.0, 0.05);
      solid(f, 0.08, 1.2 + H, pondS(-29) - pondN(-29) + 2.3, x, 0, (pondN(-29) + pondS(-29)) / 2 + 0.05);
    }
    for (const [x, z] of [[-21, 26], [-28, 33], [-38, 33], [-46, 26], [-53.4, 24]] as const) discLamp(x, z);
    for (const [x, z] of [[-24, 29.2], [-42, 33.2], [-50, 29.2]] as const) infoPlate(x, z, 0);
    for (const [x, z] of [[-20, 31], [-33, 35], [-41, 24.5], [-49.5, 32], [-55, 26]] as const) palm(f, x, z, 6);
    for (const [x, z] of [[-24, 24.8], [-32, 28.8], [-38, 28.8], [-45.5, 33], [-54, 30], [-18, 33]] as const) shrub(x, z);
  }

  // =============================================================================================
  // 游泳館. Local: +x ≈ east (long side), +z ≈ south.
  function buildPool(): void {
    if (!campus.buildings.some((b) => b.id === POOL_ID && b.replacedBy === 'sportsArea')) return;
    const f = POOL, HX = POOL_HX, HZ = POOL_HZ, WALL = 7.4, PLINTH = 1.1;
    boxXZ(f, M.concrete, -HX, -HZ, HX, HZ, 0, PLINTH, true);
    boxXZ(f, M.poolWall, -HX + 0.2, -HZ + 0.2, HX - 0.2, HZ - 0.2, PLINTH, WALL - PLINTH, true);
    // Grey washed-concrete walls (photo): a row of framed windows, small square ones above, AC units.
    const win = (x: number, z: number, along: 'x' | 'z', w: number, y0: number, h: number): void => {
      if (along === 'x') {
        boxXZ(f, M.recess, x - w / 2, z - 0.06, x + w / 2, z + 0.06, y0, h);
        grid(f, x - w / 2, x + w / 2, z + Math.sign(z) * 0.08, y0, h, 1.1);
      } else boxXZ(f, M.recess, x - 0.06, z - w / 2, x + 0.06, z + w / 2, y0, h);
    };
    for (let x = -HX + 4; x <= HX - 4; x += 6.2) {
      for (const z of [-HZ + 0.15, HZ - 0.15]) {
        win(x, z, 'x', 3.4, 2.0, 1.5);
        win(x, z, 'x', 1.0, 4.6, 1.0);
      }
    }
    for (let z = -HZ + 4; z <= HZ - 4; z += 6.2) {
      if (Math.abs(z) < 5.5) continue; // the west entrance
      for (const x of [-HX + 0.15, HX - 0.15]) win(x, z, 'z', 3.4, 2.0, 1.5);
    }
    put(f, M.recess, new CylinderGeometry(0.6, 0.6, 0.1, 20).rotateZ(Math.PI / 2).translate(-HX + 0.12, 5.4, 7)); // round window
    for (const x of [-20, -8, 9, 22]) box(f, M.acUnit, 0.9, 0.65, 0.4, x, 4.0, HZ + 0.2);
    // Fascia band and the roof: five shallow gabled spans along the long side.
    const FT = WALL + 0.9;
    boxXZ(f, M.fascia, -HX - 0.2, -HZ - 0.2, HX + 0.2, HZ + 0.2, WALL, 0.9, true);
    const SPANS = 5, span = (2 * HZ) / SPANS, RISE = 1.5;
    for (let k = 0; k < SPANS; k++) {
      const z0 = -HZ + k * span, z1 = z0 + span, zm = (z0 + z1) / 2;
      profileX(f, M.poolRoof, [[z0, FT], [zm, FT + RISE], [z1, FT]], -HX, HX);
      boxXZ(f, M.fascia, -HX, zm - 0.18, HX, zm + 0.18, FT + RISE - 0.1, 0.22); // ridge cap
    }
    // Entrance on the west (toward the gym): doors, canopy, name board.
    boxXZ(f, M.dark, -HX - 0.1, -3, -HX + 0.05, 3, PLINTH, 2.5);
    boxXZ(f, M.fascia, -HX - 3, -5, -HX, 5, 3.7, 0.3);
    for (const z of [-4.5, 4.5]) box(f, M.column, 0.25, 3.7, 0.25, -HX - 2.7, 0, z, true);
    for (let k = 0; k < 3; k++) boxXZ(f, M.concrete, -HX - 1.6 + k * 0.5, -4, -HX, 4, 0, (PLINTH / 3) * (k + 1), true);
    const sz = 0;
    const mesh = new Mesh(
      tracker.geometry(new PlaneGeometry(4.2, 0.9).rotateY(-Math.PI / 2).translate(-HX - 0.06, 5.2, sz).rotateY(f.yaw).translate(f.cx, 0, f.cz)),
      sign('游泳館', 4.2, 0.9),
    );
    scene.add(mesh);
    meshes.push(mesh);
  }

  // =============================================================================================
  // Track surround (photos): a blue band right outside the lanes, then the dark green apron.
  function buildTrackApron(L: TrackLayout): void {
    const f: Frame = { cx: L.cx, cz: L.cz, yaw: L.theta };
    const { outerR, S } = L;
    const stadium = (r: number): [number, number][] => {
      const pts: [number, number][] = [];
      for (let k = 0; k <= 24; k++) { const th = -Math.PI / 2 + (Math.PI * k) / 24; pts.push([S / 2 + r * Math.cos(th), r * Math.sin(th)]); }
      for (let k = 0; k <= 24; k++) { const th = Math.PI / 2 + (Math.PI * k) / 24; pts.push([-S / 2 + r * Math.cos(th), r * Math.sin(th)]); }
      return pts;
    };
    flatRing(f, M.blueBand, stadium(outerR + 0.5), stadium(outerR), 0.055);
    flatRing(f, M.apron, stadium(outerR + 4.5), stadium(outerR + 0.5), 0.05);
    // Round both bends and all along the east straight (photos 6856–6879; Street View from 中山路 shows
    // no tall stand on the east side, only these): a hedge with an orange kerb on the apron's edge, then
    // five low white steps with green stair aisles, floodlight poles on top. The west ends, by 司令台,
    // are closed by orange retaining walls.
    // 使用者 2026-12-15：高低差誇張一點 — eight steps (2.4 m) instead of five.
    const STEPS = 8, TREAD = 0.6, RISE = 0.3, r0 = outerR + 4.6, SEG = 34;
    const flowerHedge = std(0xd06a2c, 0.9, 0, { flatShading: true });
    /** One piece of terrace in a frame whose local +z points away from the track, x along it. */
    const BERM = 12; // the grass bank reaches well out behind the terraces (使用者 2026-12-15：隆起擴張遠一點)
    const piece = (seg: Frame, wIn: number, w: number, aisle: boolean, lampHere: boolean, wOut = w, ownBank = true): void => {
      if (!aisle) {
        box(seg, M.hedge, wIn, 0.55, 0.7, 0, 0, r0 - 0.45);
        box(seg, flowerHedge, wIn, 0.18, 0.72, 0, 0.55, r0 - 0.45); // orange flowers on top (Street View)
        box(seg, M.orangeCurb, wIn, 0.18, 0.12, 0, 0, r0 - 0.84);
      }
      for (let i = 0; i < STEPS; i++) box(seg, aisle ? M.green : M.standWall, w, RISE * (i + 1), TREAD * (STEPS - i), 0, 0, r0 + i * TREAD + (TREAD * (STEPS - i)) / 2, true);
      // Behind the top step the ground banks down as a grass slope (使用者 2026-12-14：外圍地面隆起，
      // 順勢而上，不要斷層). wOut covers the wider outer edge on the bends.
      const zt = r0 + STEPS * TREAD, hTop = RISE * STEPS;
      box(seg, M.orangeCurb, w, 0.12, 0.28, 0, hTop, zt - 0.14); // ochre coping along the top (photos 6866 / 6872)
      if (ownBank) {
        profileX(seg, M.berm, [[zt - 0.05, 0], [zt - 0.05, hTop], [zt + BERM, 0]], -wOut / 2, wOut / 2);
        hull(seg, [[-wOut / 2, 0, zt], [wOut / 2, 0, zt], [-wOut / 2, hTop, zt], [wOut / 2, hTop, zt], [-wOut / 2, 0, zt + BERM], [wOut / 2, 0, zt + BERM]]);
      }
      if (lampHere) {
        put(seg, M.lampPole, new CylinderGeometry(0.12, 0.18, 12, 8).translate(0, RISE * STEPS + 6, r0 + STEPS * TREAD - 0.4));
        put(seg, M.lampPole, new BoxGeometry(1.6, 0.5, 0.3).translate(0, RISE * STEPS + 12, r0 + STEPS * TREAD - 0.6));
      }
    };
    const th0 = -Math.PI / 2, th1 = Math.PI / 2;
    for (const end of [-1, 1]) {
      const [ox, oz] = toWorld(f, end * S / 2, 0);
      for (let k = 0; k < SEG; k++) {
        const ta = th0 + ((th1 - th0) * k) / SEG, tb = th0 + ((th1 - th0) * (k + 1)) / SEG, tm = (ta + tb) / 2;
        const ux = end * Math.cos(tm), uz = Math.sin(tm);
        const seg: Frame = { cx: ox, cz: oz, yaw: f.yaw + Math.atan2(ux, uz) };
        const w = (r0 + STEPS * TREAD) * (tb - ta) + 0.05;
        piece(seg, r0 * (tb - ta), w, k % 7 === 3, k % 9 === 4, (r0 + STEPS * TREAD + BERM) * (tb - ta) + 0.1, false);
      }
    }
    const N = Math.max(1, Math.round(S / 3.2));
    for (let k = 0; k < N; k++) {
      const [x, z] = toWorld(f, -S / 2 + ((k + 0.5) * S) / N, 0);
      piece({ cx: x, cz: z, yaw: f.yaw }, S / N + 0.02, S / N + 0.02, k === Math.floor(N / 2), k % 4 === 1, S / N + 0.02, false);
    }
    // The big grass bank (使用者 2026-12-15 截圖紅框): from a 2 m wide level top behind the terraces it
    // slopes all the way out to the framed area's edge — up to the scooter lots in the north and west,
    // to 中山路 in the east (askew, like the road), to the gym plaza in the south. 司令台's straight is left
    // as it was (its terraces keep their own bank). Local (a, b) = (x, z) of the track frame.
    {
      // Street View from the car parks: the ground round the track is a raised level, ending in a short
      // steep grass bank with a yellow wall along its crest; white stairs with yellow cheeks climb it.
      const H = RISE * STEPS, rTop = r0 + STEPS * TREAD, PLAT = 2, SLOPE = 5;
      const STAIRS_A = [42, 58, -45, -62]; // on the west side, by the car parks either side of 司令台 (使用者 螢光筆)
      const nearStair = (a: number, b: number): boolean => b < 0 && STAIRS_A.some((sa) => Math.abs(a - sa) < 1.7);
      const crestPts: { a: number; b: number }[] = [], footPts: { a: number; b: number }[] = [];
      const frame: [number, number][] = [[93, -77], [93, 67 + 0.134 * 93], [-100, 67 - 0.134 * 100], [-100, -80]];
      const hit = (a: number, b: number, na: number, nb: number): number => {
        let best = Infinity;
        for (let i = 0; i < frame.length; i++) {
          const [p0a, p0b] = frame[i]!, [p1a, p1b] = frame[(i + 1) % frame.length]!;
          const ea = p1a - p0a, eb = p1b - p0b, den = na * eb - nb * ea;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((p0a - a) * eb - (p0b - b) * ea) / den, u = ((p0a - a) * nb - (p0b - b) * na) / den;
          if (t > 0 && u >= 0 && u <= 1) best = Math.min(best, t);
        }
        return best;
      };
      // Samples round the terrace top, in order: east straight (north-bound), north bend, west straight
      // (skipped), south bend.
      const smp: { a: number; b: number; na: number; nb: number; skip: boolean }[] = [];
      for (let a = -S / 2; a < S / 2; a += 3) smp.push({ a, b: rTop, na: 0, nb: 1, skip: false });
      for (let k = 0; k <= 30; k++) { const th = Math.PI / 2 - (Math.PI * k) / 30; smp.push({ a: S / 2 + rTop * Math.cos(th), b: rTop * Math.sin(th), na: Math.cos(th), nb: Math.sin(th), skip: false }); }
      for (let a = S / 2 - 3; a > -S / 2; a -= 3) smp.push({ a, b: -rTop, na: 0, nb: -1, skip: true });
      for (let k = 0; k <= 30; k++) { const th = -Math.PI / 2 - (Math.PI * k) / 30; smp.push({ a: -S / 2 + rTop * Math.cos(th), b: rTop * Math.sin(th), na: Math.cos(th), nb: Math.sin(th), skip: false }); }
      const pos: number[] = [];
      const tri = (p: number[], q: number[], r: number[]): void => { pos.push(...p, ...q, ...r); };
      for (let i = 0; i < smp.length; i++) {
        const A = smp[i]!, B = smp[(i + 1) % smp.length]!;
        if (A.skip || B.skip) continue;
        const ends = [A, B].map((s2) => {
          const t = Math.max(PLAT + 1.5, hit(s2.a, s2.b, s2.na, s2.nb)), tc = Math.max(PLAT, t - SLOPE);
          return {
            top: [s2.a, H, s2.b], edge: [s2.a + s2.na * tc, H, s2.b + s2.nb * tc], foot: [s2.a + s2.na * t, 0, s2.b + s2.nb * t], base: [s2.a, 0, s2.b],
          };
        });
        const [e0, e1] = ends as [typeof ends[0], typeof ends[0]];
        // Winding so the faces point up (local +z = b, +x = a).
        tri(e0.top, e1.edge, e1.top); tri(e0.top, e0.edge, e1.edge);
        tri(e0.edge, e1.foot, e1.edge); tri(e0.edge, e0.foot, e1.foot);
        hull(f, [e0.base, e1.base, e0.top, e1.top, e0.edge, e1.edge, e0.foot, e1.foot] as [number, number, number][]);
        crestPts.push({ a: e0.edge[0]!, b: e0.edge[2]! }, { a: e1.edge[0]!, b: e1.edge[2]! });
        // Trees on the level, between the terrace top and the crest (使用者 2026-12-15：坡上面種一些樹木),
        // kept off 司令台's ends (towers, ramps), the torch, the stairs and the floodlight poles.
        {
          const ta = e0.top, te = e0.edge, span = Math.hypot(te[0]! - ta[0]!, te[2]! - ta[2]!);
          const ma = (ta[0]! + te[0]!) / 2, mb = (ta[2]! + te[2]!) / 2;
          const blocked = (mb < 0 && Math.abs(ma) < 40) || (mb > 0 && Math.abs(ma - 12) < 6) || nearStair(ma, mb);
          if (i % 3 === 0 && span > 3.2 && !blocked) {
            const [wx, wz] = toWorld(f, ma, mb);
            bankTrees.push([wx, wz, 1.0 + 0.25 * Math.abs(Math.sin(i * 1.7)), H]);
          }
        }
        footPts.push({ a: e0.foot[0]!, b: e0.foot[2]! }, { a: e1.foot[0]!, b: e1.foot[2]! });
      }
      // Yellow wall along the crest and a low concrete kerb along the foot, on the car-park (west) side.
      const seg2 = (p: { a: number; b: number }, q: { a: number; b: number }, mat: Material, y0: number, h: number, th: number): void => {
        const len = Math.hypot(q.a - p.a, q.b - p.b);
        if (len < 0.05) return;
        const ang = Math.atan2(q.b - p.b, q.a - p.a);
        put(f, mat, new BoxGeometry(len + 0.05, h, th).rotateY(-ang).translate((p.a + q.a) / 2, y0 + h / 2, (p.b + q.b) / 2));
        const nx = -Math.sin(ang) * th / 2, nz = Math.cos(ang) * th / 2;
        hull(f, [[p.a - nx, y0, p.b - nz], [p.a + nx, y0, p.b + nz], [q.a - nx, y0, q.b - nz], [q.a + nx, y0, q.b + nz],
          [p.a - nx, y0 + h, p.b - nz], [p.a + nx, y0 + h, p.b + nz], [q.a - nx, y0 + h, q.b - nz], [q.a + nx, y0 + h, q.b + nz]]);
      };
      for (let i = 0; i + 1 < crestPts.length; i += 2) {
        const p = crestPts[i]!, q = crestPts[i + 1]!, ma = (p.a + q.a) / 2, mb = (p.b + q.b) / 2;
        if (mb > -10 || nearStair(ma, mb)) continue;
        seg2(p, q, M.orangeCurb, H - 0.2, 1.0, 0.3);
        const fp = footPts[i]!, fq = footPts[i + 1]!;
        seg2(fp, fq, M.concrete, 0, 0.35, 0.45);
      }
      // The stairs: white treads with yellow cheek walls, from the car park up to the crest.
      const stairWhite = std(0xe9e7e1, 0.8);
      for (const sa of STAIRS_A) {
        const tf = hit(sa, -rTop, 0, -1);
        if (!Number.isFinite(tf)) continue;
        const bFoot = -rTop - tf, bCrest = bFoot + SLOPE + 0.3, NS = 9, W = 2.4, run = (bCrest - bFoot) / NS;
        for (let k = 0; k < NS; k++) boxXZ(f, stairWhite, sa - W / 2, bFoot + k * run, sa + W / 2, bCrest + 0.5, 0, (H * (k + 1)) / NS, true);
        for (const sx of [-1, 1]) {
          const xc = sa + sx * (W / 2 + 0.15);
          const shp: [number, number][] = [[bFoot - 0.2, 0], [bFoot - 0.2, 0.55], [bCrest, H + 0.55], [bCrest + 0.8, H + 0.55], [bCrest + 0.8, 0]];
          profileX(f, M.orangeCurb, shp, xc - 0.15, xc + 0.15);
          solid(f, 0.3, H + 0.55, bCrest - bFoot + 1, xc, 0, (bFoot + bCrest) / 2 + 0.3);
        }
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      if ((g.getAttribute('normal').getY(0) ?? 1) < 0) { for (let i = 0; i < pos.length; i += 9) { for (let k = 0; k < 3; k++) { const t2 = pos[i + 3 + k]!; pos[i + 3 + k] = pos[i + 6 + k]!; pos[i + 6 + k] = t2; } } g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); }
      const uv: number[] = [];
      for (let i = 0; i < pos.length; i += 3) uv.push(pos[i]! / 4, pos[i + 2]! / 4);
      g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
      put(f, M.berm, g);
    }
    // --- Field events (使用者 2026-12-14/15: satellite view and Street View, no photos of their own) ------
    {
      const chalk = decal(0xf4f2ea, 6), rubber = decal(0xa4473a, 4.5), sand = decal(0xd8c59a, 6), disc = decal(0x9a9890, 5.5);
      const steelF = std(0xe8e8e4, 0.45, 0.4);
      // Long jump on the east apron: a rubber runway with a sand pit at each end (使用者：兩邊都有沙坑),
      // white edge lines, a take-off board before each pit, concrete rims.
      // Aerial view: the pits sit near the two ends of the straight.
      const bJ = outerR + 2.5, pits: [number, number][] = [[-27, -19.5], [19.5, 27]];
      flat(f, rubber, [[-19.5, bJ - 0.61], [19.5, bJ - 0.61], [19.5, bJ + 0.61], [-19.5, bJ + 0.61]], 0.058);
      for (const db of [-0.61, 0.61]) flat(f, chalk, [[-19.5, bJ + db - 0.025], [19.5, bJ + db - 0.025], [19.5, bJ + db + 0.025], [-19.5, bJ + db + 0.025]], 0.06);
      for (const ab of [-18.5, 18.3]) boxXZ(f, M.canopy, ab, bJ - 0.61, ab + 0.2, bJ + 0.61, 0, 0.065);
      // The infield ends beyond the pitch (the D areas inside the bends) are red rubber (aerial view).
      flatRing(f, decal(0x8a3a33, 5.5), stadium(L.innerR), [[-47, -30], [47, -30], [47, 30], [-47, 30]], 0.052);
      for (const [p0, p1] of pits) {
        flat(f, sand, [[p0, bJ - 1.3], [p1, bJ - 1.3], [p1, bJ + 1.3], [p0, bJ + 1.3]], 0.07);
        for (const [x0, z0, x1, z1] of [[p0 - 0.15, bJ - 1.45, p1 + 0.15, bJ - 1.3], [p0 - 0.15, bJ + 1.3, p1 + 0.15, bJ + 1.45], [p0 - 0.15, bJ - 1.3, p0, bJ + 1.3], [p1, bJ - 1.3, p1 + 0.15, bJ + 1.3]] as const) boxXZ(f, M.concrete, x0, z0, x1, z1, 0, 0.12);
      }
      // Torch in the middle of the east terraces (Street View): a wide pink stair with red-brown cheeks
      // from the apron up to a platform above the top step, a slender red pedestal and a wide red-orange
      // bowl, a yellow emblem board on a brown pillar either side of the stair head, three flagpoles
      // behind, and a mosaic mural (athletes in ochre and grey) on the terrace either side.
      {
        const aT = 12, zTop = r0 + STEPS * TREAD, hTop = RISE * STEPS, Wst = 3.4, NST = 10;
        const pink = std(0xe3c9c9, 0.8), cheek = std(0x8f3b33, 0.8), torchRed = std(0xd2452c, 0.55, 0.2);
        const z0 = outerR + 4.15, hP = hTop + 0.6; // stair foot (in front of the hedge line) and platform height
        for (let i = 0; i < NST; i++) {
          const zz = z0 + ((zTop - z0) * i) / NST;
          boxXZ(f, pink, aT - Wst / 2, zz, aT + Wst / 2, zTop + 1.6, 0, (hP * (i + 1)) / NST, true);
          boxXZ(f, M.canopy, aT - Wst / 2, zz - 0.02, aT + Wst / 2, zz + 0.04, (hP * (i + 1)) / NST - 0.04, 0.05);
        }
        for (const sx of [-1, 1]) {
          const xc = aT + sx * (Wst / 2 + 0.2);
          profileX(f, cheek, [[z0, 0], [z0, 0.35], [zTop, hP + 0.35], [zTop + 1.6, hP + 0.35], [zTop + 1.6, 0]], xc - 0.2, xc + 0.2);
          // Emblem boards on brown pillars at the stair head.
          const xb = aT + sx * (Wst / 2 + 0.95);
          boxXZ(f, cheek, xb - 0.55, zTop - 0.3, xb + 0.55, zTop + 0.3, 0, hP + 0.5, true);
          boxXZ(f, std(0xe0b84a, 0.6), xb - 0.6, zTop - 0.36, xb + 0.6, zTop - 0.3, hP - 0.4, 1.0);
          put(f, std(0x9c6a1c, 0.5, 0.5), new TorusGeometry(0.22, 0.05, 6, 16).translate(xb, hP + 0.1, zTop - 0.38));
        }
        const zc = zTop + 0.6;
        put(f, torchRed, new CylinderGeometry(0.16, 0.26, 2.6, 12).translate(aT, hP + 1.3, zc));
        put(f, torchRed, new CylinderGeometry(1.35, 0.25, 0.55, 24, 1, true).translate(aT, hP + 2.85, zc));
        put(f, torchRed, new CylinderGeometry(0.26, 0.26, 0.06, 16).translate(aT, hP + 2.58, zc));
        put(f, std(0xb5361f, 0.6), new TorusGeometry(1.35, 0.06, 6, 28).rotateX(Math.PI / 2).translate(aT, hP + 3.12, zc));
        solid(f, 0.6, 3.2, 0.6, aT, hP, zc);
        for (const dx of [-1.6, 0, 1.6]) {
          put(f, M.canopy, new CylinderGeometry(0.05, 0.07, 10, 8).translate(aT + dx, hTop + 5, zTop + 1.4 + Math.abs(dx) * 0.2));
          box(f, M.dark, 0.6, 0.3, 0.6, aT + dx, hTop, zTop + 1.4 + Math.abs(dx) * 0.2);
        }
        // Murals: a picture laid on the terrace slope either side of the stair.
        const c = document.createElement('canvas');
        c.width = 512; c.height = 128;
        const g = c.getContext('2d');
        if (g) {
          g.fillStyle = '#ecebe6'; g.fillRect(0, 0, 512, 128);
          const fig = (x: number, col: string): void => {
            g.fillStyle = col;
            g.beginPath(); g.arc(x, 34, 11, 0, Math.PI * 2); g.fill();
            g.fillRect(x - 7, 46, 14, 38);
            g.save(); g.translate(x, 60); g.rotate(-0.7); g.fillRect(0, -4, 34, 8); g.restore();
            g.save(); g.translate(x, 84); g.rotate(0.5); g.fillRect(0, -5, 36, 10); g.restore();
            g.save(); g.translate(x, 84); g.rotate(2.2); g.fillRect(0, -5, 34, 10); g.restore();
          };
          g.fillStyle = '#d8c48a'; g.fillRect(20, 70, 470, 40);
          ['#c99a3a', '#8e8a80', '#d4a94a', '#6f6c66', '#c27f2e'].forEach((col, i) => fig(60 + i * 95, col));
        }
        const tex = tracker.texture(new CanvasTexture(c));
        tex.colorSpace = SRGBColorSpace;
        const muralM = std(0xffffff, 0.85, 0, { map: tex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        const slopeLen = Math.hypot(zTop - r0, hTop), tilt = Math.atan2(hTop, zTop - r0), yMid = RISE + ((zTop - r0) / 2) * (RISE / TREAD) + 0.02;
        for (const sx of [-1, 1]) {
          const xm = aT + sx * (Wst / 2 + 1.6 + 4);
          put(f, muralM, new PlaneGeometry(8, slopeLen).rotateX(-Math.PI / 2 + tilt).rotateY(Math.PI).translate(xm, yMid, (r0 + zTop) / 2));
        }
      }
      // Hammer / discus cage just inside the south-east bend (使用者 截圖 + Street View): a red rubber pad,
      // the concrete circle, a low white frame round the back with the green net let down onto it, tall white
      // poles, the two front poles taller with ladder-like gates, sector lines into the infield.
      {
        const [qx, qz] = toWorld(f, -S / 2 - 13.9, 28.6);
        const Q: Frame = { cx: qx, cz: qz, yaw: f.yaw + 0.58 }; // local +x: the throwing direction, into the infield
        const ringPts = (r: number, n = 36): [number, number][] => Array.from({ length: n }, (_, k) => [r * Math.cos((2 * Math.PI * k) / n), r * Math.sin((2 * Math.PI * k) / n)]);
        flat(Q, rubber, ringPts(4.6), 0.062);
        flat(Q, disc, ringPts(1.3), 0.07);
        flatRing(Q, chalk, ringPts(1.28), ringPts(1.22), 0.075);
        for (const sgn of [-1, 1]) {
          const ang = sgn * 0.305, L2 = 22;
          flat(Q, chalk, [[4.6 * Math.cos(ang), 4.6 * Math.sin(ang) - 0.04], [L2 * Math.cos(ang), L2 * Math.sin(ang) - 0.04], [L2 * Math.cos(ang), L2 * Math.sin(ang) + 0.04], [4.6 * Math.cos(ang), 4.6 * Math.sin(ang) + 0.04]], 0.072);
        }
        const R2 = 3.6, netG = std(0x2c7c6c, 0.9);
        const pole = (px: number, pz: number, h: number): void => { box(Q, steelF, 0.14, h, 0.14, px, 0, pz, true); };
        for (let k = 0; k <= 6; k++) {
          const t = Math.PI / 2 + (Math.PI * k) / 6, px = R2 * Math.cos(t), pz = -R2 * Math.sin(t);
          pole(px, pz, 7);
          // low white frame and the bunched net along the back
          const t2 = Math.PI / 2 + (Math.PI * (k + 1)) / 6;
          if (k < 6) {
            const qx2 = R2 * Math.cos(t2), qz2 = -R2 * Math.sin(t2), len = Math.hypot(qx2 - px, qz2 - pz), ang = Math.atan2(qx2 - px, qz2 - pz);
            put(Q, steelF, new BoxGeometry(0.08, 0.08, len).rotateY(ang).translate((px + qx2) / 2, 0.32, (pz + qz2) / 2));
            put(Q, netG, new BoxGeometry(0.35, 0.28, len).rotateY(ang).translate((px + qx2) / 2, 0.14, (pz + qz2) / 2));
          }
        }
        for (const sz of [-R2, R2]) {
          pole(1.6, sz, 9.5);
          pole(1.6, sz * 1.18, 9.5);
          for (let y = 5.5; y <= 9.2; y += 1.2) box(Q, steelF, 0.06, 0.06, Math.abs(sz) * 0.18, 1.6, y, sz * 1.09);
          boxXZ(Q, steelF, 0, sz - 0.04, 1.6, sz + 0.04, 0.28, 0.08);
          put(Q, netG, new BoxGeometry(1.6, 0.28, 0.35).translate(0.8, 0.14, sz));
        }
      }
    }
    // Steel frame tower (judging / filming) by the terrace end at 司令台's north end (photos 6927 / 6980):
    // four legs, three grated decks, a zig-zag stair on one side, railings.
    // One at each end of 司令台 (使用者 2026-12-15：司令台左邊也要有).
    for (const aT of [-(S / 2 + 2), S / 2 + 2]) {
      const bT = -(outerR + 4.6 + 3 + 6 + 2.5); // where it stood when the bank was 6 m wide
      const [tx, tz] = toWorld(f, aT, bT);
      const T: Frame = { cx: tx, cz: tz, yaw: f.yaw };
      // It stands on the raised level round the track now (使用者 2026-12-15：把塔墊高).
      const LIFT = RISE * STEPS;
      const boxT = (fr: Frame, m: Material, w: number, h: number, d: number, x: number, y0: number, z: number, c = false): void => box(fr, m, w, h, d, x, y0 + LIFT, z, c);
      const putT = (fr: Frame, m: Material, g: BufferGeometry): void => put(fr, m, g.translate(0, LIFT, 0));
      const solidT = (fr: Frame, w: number, h: number, d: number, x: number, y0: number, z: number): void => solid(fr, w, h, d, x, y0 + LIFT, z);
      const steelT = std(0x8a9096, 0.45, 0.6), grate = std(0x3e4347, 0.7, 0.4);
      const H = 8.1, W2 = 1.6;
      for (const [lx, lz] of [[-W2, -W2], [W2, -W2], [-W2, W2], [W2, W2]] as const) boxT(T, steelT, 0.16, H, 0.16, lx, 0, lz, true);
      for (const y of [2.7, 5.4, H]) {
        boxT(T, grate, W2 * 2 + 0.2, 0.1, W2 * 2 + 0.2, 0, y - 0.1, 0, true);
        if (y === H) continue; // the top deck carries the cabin
        for (const [rx, rz, rw, rd] of [[0, -W2, W2 * 2, 0.05], [0, W2, W2 * 2, 0.05], [-W2, 0, 0.05, W2 * 2]] as const) boxT(T, steelT, rw, 0.05, rd, rx, y + 1.0, rz);
        // Cross bracing between decks.
        putT(T, steelT, new BoxGeometry(0.06, 3.3, 0.06).rotateX(0.75).translate(-W2, y - 1.35, 0));
        putT(T, steelT, new BoxGeometry(0.06, 3.3, 0.06).rotateX(-0.75).translate(W2, y - 1.35, 0));
      }
      // Zig-zag stair on the +x side: a flight per storey, alternating direction.
      for (let k = 0; k < 3; k++) {
        const y0 = k * 2.7, dir = k % 2 ? -1 : 1, run = 3.4;
        const tilt = Math.atan2(2.7, run) * -dir;
        putT(T, grate, new BoxGeometry(0.9, 0.08, Math.hypot(run, 2.7)).rotateX(tilt).translate(W2 + 0.6, y0 + 1.35, 0));
        putT(T, steelT, new BoxGeometry(0.04, 0.04, Math.hypot(run, 2.7)).rotateX(tilt).translate(W2 + 1.05, y0 + 2.25, 0));
      }
      // Enclosed grey cabin on the top deck, a band of windows all round, flat roof (photos 6917–6920).
      const cabin = std(0x767d83, 0.6, 0.35), CW = W2 * 2 + 0.6, CH = 2.4;
      boxT(T, cabin, CW, CH, CW, 0, H, 0, true);
      boxT(T, M.glass, CW + 0.04, 0.9, CW - 0.5, 0, H + 1.0, 0);
      boxT(T, M.glass, CW - 0.5, 0.9, CW + 0.04, 0, H + 1.0, 0);
      boxT(T, steelT, CW + 0.4, 0.15, CW + 0.4, 0, H + CH, 0, true);
      solidT(T, W2 * 2 + 1.6, 1.2, W2 * 2 + 0.4, 0.6, 0, 0); // base keep-out
    }
    // West straight: terraces either side of 司令台 only (photo 6880), closed by ochre walls next to it.
    const stand = campus.buildings.find((b) => b.name === '司令台');
    let sMin = Infinity, sMax = -Infinity;
    if (stand) for (let i = 0; i < stand.outer.length; i += 2) { const [a] = L.toLocal(stand.outer[i]!, stand.outer[i + 1]!); sMin = Math.min(sMin, a - 1.5); sMax = Math.max(sMax, a + 1.5); } // ±1.5 m: room for a ramp at both ends (使用者：坡道兩側都要有)
    const pw = S / N;
    const byStand = (ac: number): boolean => ac + pw / 2 > sMin && ac - pw / 2 < sMax;
    for (let k = 0; k < N; k++) {
      const ac = -S / 2 + (k + 0.5) * pw;
      if (byStand(ac)) continue;
      const [x, z] = toWorld(f, ac, 0);
      const seg: Frame = { cx: x, cz: z, yaw: f.yaw + Math.PI }; // local +z = −b (west), local +x = −a
      const nextIn = k < N - 1 && byStand(ac + pw), prevIn = k > 0 && byStand(ac - pw);
      if (nextIn || prevIn) {
        // Next to 司令台 (photos 6889 / 6890, Street View): a concrete ramp climbing away from the track over
        // the bank and down behind it, low grey parapets with a steel rail on the stand side, the ochre wall
        // of the grass bank on the terrace side, a flagpole on a black base at the corner on the apron.
        const far = nextIn ? pw / 2 : -pw / 2, len = STEPS * TREAD + BERM + 1, sF = Math.sign(far);
        const zA = r0 - 0.9, zB = r0 + STEPS * TREAD, zC = zB + 1.2, zD = r0 + len, hR = 0.9;
        const x0r = far - sF * 0.3, x1r = -far + sF * 0.15; // ramp between the ochre wall and the stand-side parapet
        const rx0 = Math.min(x0r, x1r), rx1 = Math.max(x0r, x1r);
        const rampP: [number, number][] = [[zA, 0], [zA, 0.02], [zB, hR], [zC, hR], [zD, 0.02], [zD, 0]];
        profileX(seg, M.concrete, rampP, rx0, rx1);
        hull(seg, [[rx0, 0, zA], [rx1, 0, zA], [rx0, hR, zB], [rx1, hR, zB], [rx0, 0, zB], [rx1, 0, zB]]);
        hull(seg, [[rx0, 0, zB], [rx1, 0, zB], [rx0, hR, zB], [rx1, hR, zB], [rx0, hR, zC], [rx1, hR, zC], [rx0, 0, zC], [rx1, 0, zC]]);
        hull(seg, [[rx0, 0, zC], [rx1, 0, zC], [rx0, hR, zC], [rx1, hR, zC], [rx0, 0, zD], [rx1, 0, zD]]);
        const wallH = RISE * STEPS + 0.25;
        profileX(seg, M.orangeCurb, [[r0 - 0.9, 0], [r0 - 0.9, wallH], [r0 + STEPS * TREAD, wallH], [r0 + len, 0.3], [r0 + len, 0]], far - 0.15, far + 0.15);
        hull(seg, [[far - 0.15, 0, r0 - 0.9], [far + 0.15, 0, r0 - 0.9], [far - 0.15, wallH, r0 - 0.9], [far + 0.15, wallH, r0 - 0.9],
          [far - 0.15, wallH, r0 + STEPS * TREAD], [far + 0.15, wallH, r0 + STEPS * TREAD], [far - 0.15, 0, r0 + len], [far + 0.15, 0, r0 + len]]);
        // Grey parapet on the stand side, following the ramp, a steel rail along its top.
        const px = -far + sF * 0.05;
        profileX(seg, M.gymLow, rampP.map(([z, y]) => [z, y + (y > 0.01 ? 0.85 : 0)] as [number, number]).map(([z, y], i) => (i === 0 || i === rampP.length - 1 ? [z, 0] : [z, y]) as [number, number]), px - 0.1, px + 0.1);
        const railY = (z: number): number => (z < zB ? hR * (z - zA) / (zB - zA) : z < zC ? hR : hR * (zD - z) / (zD - zC)) + 0.85;
        for (const [za, zb] of [[zA + 0.2, zB], [zB, zC], [zC, zD - 0.2]] as const) {
          const ya = railY(za) + 0.2, yb = railY(zb) + 0.2, L2 = Math.hypot(zb - za, yb - ya);
          put(seg, M.lampPole, new BoxGeometry(0.05, 0.05, L2).rotateX(-Math.atan2(yb - ya, zb - za)).translate(px - sF * 0.25, (ya + yb) / 2, (za + zb) / 2));
        }
        for (let zz = zA + 0.2; zz <= zD - 0.2; zz += 1.6) box(seg, M.lampPole, 0.04, 0.2 + 0.85, 0.04, px - sF * 0.25, railY(zz) - 0.85, zz);
        // Flagpole on a black base at the corner, out on the apron.
        box(seg, M.dark, 1.1, 0.25, 1.1, far + sF * 0.4, 0, r0 - 2.0, true);
        box(seg, M.canopy, 0.9, 0.04, 0.9, far + sF * 0.4, 0.25, r0 - 2.0);
        put(seg, M.canopy, new CylinderGeometry(0.06, 0.09, 10, 8).translate(far + sF * 0.4, 5.25, r0 - 2.0));
        continue;
      }
      piece(seg, pw + 0.02, pw + 0.02, false, false);
    }
  }

  // =============================================================================================
  // Bicycles parked nose-in against the courts' west wall (photo 7057), with a low steel rack.
  function buildBikes(areas: CourtArea[]): void {
    const wheelGeo = mergeGeometries([-0.52, 0.52].map((x) => new TorusGeometry(0.33, 0.035, 6, 14).translate(x, 0.35, 0)))!;
    const frameGeo = mergeGeometries([
      new BoxGeometry(0.62, 0.04, 0.04).translate(0.02, 0.72, 0), // top tube
      new BoxGeometry(0.7, 0.04, 0.04).rotateZ(0.75).translate(0.1, 0.55, 0), // down tube
      new BoxGeometry(0.04, 0.5, 0.04).rotateZ(-0.25).translate(-0.24, 0.6, 0), // seat tube
      new BoxGeometry(0.55, 0.035, 0.035).translate(-0.27, 0.35, 0), // chain stay
      new BoxGeometry(0.22, 0.05, 0.12).translate(-0.3, 0.88, 0), // saddle
      new BoxGeometry(0.04, 0.42, 0.04).rotateZ(0.3).translate(0.47, 0.72, 0), // fork
      new BoxGeometry(0.05, 0.04, 0.52).translate(0.42, 0.95, 0), // handlebar
    ].map((g) => g.toNonIndexed()))!;
    const spots: Matrix4[] = [];
    const tints: Color[] = [];
    const palette = [0x2b2d30, 0xd9d9d4, 0x7f8c95, 0x3a5f8a, 0x9a3b34, 0x4f7a4a].map((c) => new Color(c));
    const q = new Quaternion(), up = new Vector3(0, 1, 0);
    for (const a of areas) {
      const gaps = Math.max(2, Math.round((2 * a.hz) / 20));
      const seg = (2 * a.hz) / gaps;
      for (let k = 0; k < gaps; k++) {
        const z0 = -a.hz + k * seg + 1.6, z1 = -a.hz + (k + 1) * seg - 1.6;
        // Rack: a low rail on short posts in front of the wall.
        boxXZ(a.f, M.lampPole, -a.hx - 1.05, z0, -a.hx - 1.0, z1, 0.5, 0.04);
        for (let z = z0; z <= z1 + 0.01; z += 2.4) box(a.f, M.lampPole, 0.05, 0.54, 0.05, -a.hx - 1.02, 0, z);
        let runStart: number | null = null, runEnd = 0;
        const flushRun = (): void => {
          if (runStart === null) return;
          solid(a.f, 1.6, 1.0, runEnd - runStart + 0.5, -a.hx - 1.45, 0, (runStart + runEnd) / 2);
          runStart = null;
        };
        for (let z = z0 + 0.3; z <= z1 - 0.3; z += 0.7) {
          const h = Math.abs(Math.sin(z * 12.9898 + a.f.cx * 78.233) * 43758.5453) % 1;
          if (h > 0.6) { flushRun(); continue; }
          const [x, wz] = toWorld(a.f, -a.hx - 1.45, z);
          // Bike local +x (front wheel) points at the wall, which is toward the court: area local +x.
          q.setFromAxisAngle(up, a.f.yaw + (h - 0.3) * 0.25);
          spots.push(new Matrix4().compose(new Vector3(x, 0, wz), q.clone(), new Vector3(1, 1, 1)));
          tints.push(palette[Math.floor(h * 100) % palette.length]!);
          if (runStart === null) runStart = z;
          runEnd = z;
        }
        flushRun();
      }
    }
    const tyres = new InstancedMesh(tracker.geometry(wheelGeo), M.tyre, spots.length);
    const frames = new InstancedMesh(tracker.geometry(frameGeo), std(0xffffff, 0.45, 0.4), spots.length);
    spots.forEach((mtx, i) => {
      tyres.setMatrixAt(i, mtx);
      frames.setMatrixAt(i, mtx);
      frames.setColorAt(i, tints[i]!);
    });
    for (const mesh of [tyres, frames]) {
      mesh.castShadow = true;
      mesh.computeBoundingSphere();
      scene.add(mesh);
      meshes.push(mesh);
    }
  }

  // =============================================================================================
  // North-west of the gym: ground rising eastward from the road junction, an accessible ramp along the
  // courts' fence on its north side. World-aligned (x east, z south).
  function buildCourtSlope(): void {
    const sb = slopeBox(campus);
    if (!sb) return;
    const { f, x0, xFlat, x1, zN, zS } = sb;
    const { h, ramp, gap } = SLOPE;
    const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
    const block = (pts: Vector3[]): void => {
      put(f, M.rampSlab, new ConvexGeometry(pts));
      hull(f, pts.map((p) => [p.x, p.y, p.z] as [number, number, number]));
    };
    const BANK = 2.5;
    const slopeFloor = decal(0xb4b1a9, 2);
    // 使用者 2026-12-15（照片 7048 / 7049）：the whole plaza climbs from the road up toward the gym. Across it,
    // north to south: (1) an accessible ramp with rails along the court fence, (2) hedges stepping up in
    // terraces, (3) a broad sloping walkway with the 「體育館」 stone pillar, (4) more stepped hedges by the gym.
    // 使用者 2026-12-15：上坡平緩一點 — 1 m high, and a long gentle bank down at the east end.
    const HT = 1.0, xT = x1 - 2, EB = 7; // height at the top; where the rise ends; east bank length
    const z0 = zN, z1 = zN + 2.0;            // (1) ramp
    const zB2a = z1 + 0.3, zB2b = zB2a + 5;   // (2) hedges
    const zW1 = zB2b + 7;                     // (3) walkway from zB2b to zW1
    // (4) hedges from zW1 to zS
    // The walkway: one sloping slab, level at the top, banked down east.
    block([V(x0, 0, zB2b), V(x0, 0.01, zW1), V(xT, HT, zB2b), V(xT, HT, zW1), V(x1, HT, zB2b), V(x1, HT, zW1), V(x1 + EB, 0, zB2b), V(x1 + EB, 0, zW1)]);
    // The stepped hedge terraces: each step a concrete planter a little higher, the hedge on its tread.
    const K = 6, planterM = M.planter;
    for (const [za, zb] of [[zB2a, zB2b], [zW1, zS]] as const) {
      for (let k = 0; k < K - 1; k++) {
        const xa = x0 + ((xT - x0) * k) / K, xb = x0 + ((xT - x0) * (k + 1)) / K;
        const yk = (HT * (k + 1)) / K;
        boxXZ(f, planterM, xa, za + 0.1, x1, zb - 0.1, 0, Math.max(0.12, yk - 0.3), true);
        boxXZ(f, M.hedge, xa + 0.15, za + 0.25, xb, zb - 0.25, Math.max(0.12, yk - 0.3), 0.55);
      }
      // The top row is no hedge but paving, level with the walkway (使用者：圈起來的那一階不要).
      const xLast = x0 + ((xT - x0) * (K - 1)) / K;
      block([V(xLast, 0, za + 0.1), V(xLast, 0, zb - 0.1), V(xLast, HT * (K - 1) / K, za + 0.1), V(xLast, HT * (K - 1) / K, zb - 0.1),
        V(xT, HT, za + 0.1), V(xT, HT, zb - 0.1), V(x1, HT, za + 0.1), V(x1, HT, zb - 0.1), V(x1 + EB, 0, za + 0.1), V(x1 + EB, 0, zb - 0.1)]);
    }
    // Low concrete edges along the walkway, following its slope.
    for (const ze of [zB2b, zW1]) {
      const len = Math.hypot(xT - x0, HT), tilt = Math.atan2(HT, xT - x0);
      put(f, M.concrete, new BoxGeometry(len, 0.25, 0.2).rotateZ(tilt).translate((x0 + xT) / 2, HT / 2 + 0.12, ze));
      boxXZ(f, M.concrete, xT, ze - 0.1, x1, ze + 0.1, HT, 0.25);
    }
    // South side banked down to the gym's paving.
    block([V(x0, 0, zS), V(x0, 0, zS + BANK), V(xT, HT, zS), V(x1, HT, zS), V(x1 + EB, 0, zS), V(x1 + EB, 0, zS + BANK)]);
    // The 「體育館 Gymnasium」 granite pillar in a hedge planter near the walkway's foot (photos 7048 / 7049).
    {
      // In the hedge terraces on the court side, at their foot (使用者 2026-12-15 箭頭).
      const zm = (zB2a + zB2b) / 2, px = x0 + (xT - x0) / K / 2;
      box(f, M.granite, 0.95, 4.2, 0.5, px, 0.1, zm, true);
      const c = document.createElement('canvas');
      c.width = 128; c.height = 512;
      const g = c.getContext('2d');
      if (g) {
        g.fillStyle = '#8f8c86'; g.fillRect(0, 0, 128, 512);
        g.fillStyle = '#efece4'; g.textAlign = 'center'; g.font = "700 64px system-ui, 'PingFang TC', sans-serif";
        ['體', '育', '館'].forEach((ch, i) => g.fillText(ch, 64, 110 + i * 80));
      }
      const tex = tracker.texture(new CanvasTexture(c));
      tex.colorSpace = SRGBColorSpace;
      put(f, std(0xffffff, 0.8, 0, { map: tex }), new PlaneGeometry(0.8, 3.2).rotateY(-Math.PI / 2).translate(px - 0.48, 2.3, zm));
    }
    // (1) Accessible ramp along the court fence: sloped runs with level landings, handrails both sides.
    const RUN = (xT - x0 - 4) / 3, LAND = 2, step = HT / 3;
    let x = x0, y = 0;
    const legs: [number, number, number, number][] = [];
    for (let k = 0; k < 3; k++) {
      legs.push([x, x + RUN, y, y + step]);
      x += RUN; y += step;
      const xe = k < 2 ? x + LAND : x1;
      legs.push([x, xe, y, y]);
      x = xe;
    }
    for (const [xa, xb, ya, yb] of legs) {
      if (xb - xa < 0.05) continue;
      block([V(xa, 0, z0), V(xb, 0, z0), V(xa, 0, z1), V(xb, 0, z1), V(xa, Math.max(ya, 0.01), z0), V(xb, yb, z0), V(xa, Math.max(ya, 0.01), z1), V(xb, yb, z1)]);
      const len = xb - xa, tilt = Math.atan2(yb - ya, len);
      for (const zr of [z0 + 0.05, z1 - 0.05]) {
        put(f, M.lampPole, new BoxGeometry(len, 0.05, 0.05).rotateZ(tilt).translate((xa + xb) / 2, (ya + yb) / 2 + 0.85, zr));
        put(f, M.lampPole, new BoxGeometry(0.04, 0.85, 0.04).translate(xa, ya + 0.425, zr));
      }
    }
    boxXZ(f, M.concrete, x0, z1, x1, zB2a, 0, 0.1);
    // The ramp's top landing, banked down east.
    block([V(x1, 0, z0), V(x1 + EB, 0, z0), V(x1, HT, z0), V(x1, HT, z1), V(x1 + EB, 0, z1), V(x1, 0, z1)]);
    void h; void gap; void xFlat; void ramp;
    // Between the court's south fence and the gym's north paving, east of the slope: light floor too
    // (使用者 2026-12-14：塗色處換成白色地板).
    const area = courtAreas(campus)[2]!;
    flat(f, slopeFloor, [[x1, zN - 0.3], [area.hx + 4.3, zN - 0.3], [area.hx + 4.3, zN + 7], [x1, zN + 7]], 0.044);
    // The lawn left between the slope's west end and the road: paved light like the slope (使用者 2026-12-14).
    flat(f, slopeFloor, [[x0 - 7, zN - 0.3], [x0 + 0.1, zN - 0.3], [x0 + 0.1, zS + BANK], [x0 - 7, zS + BANK]], 0.045);
    // The grass edge left between the slope's south side and the road (使用者 截圖4): light floor out
    // under the road layer (0.04).
    flat(f, slopeFloor, [[x0 - 7, zS + BANK - 0.2], [x1 + 3, zS + BANK - 0.2], [x1 + 3, zS + BANK + 4], [x0 - 7, zS + BANK + 4]], 0.03);
    // …and the grass edge along its west side, out under the north–south road (使用者 截圖4).
    flat(f, slopeFloor, [[x0 - 12, zN - 0.3], [x0 - 6.9, zN - 0.3], [x0 - 6.9, zS + BANK + 4], [x0 - 12, zS + BANK + 4]], 0.03);
    // The lawn south of that strip, east of the slope's bank, down to the crosswalk: light floor too (使用者：粉框).
    flat(f, slopeFloor, [[x1 + 2.5, zN + 6.9], [area.hx + 4.3, zN + 6.9], [area.hx + 4.3, zS + BANK], [x1 + 2.5, zS + BANK]], 0.043);
  }

  // =============================================================================================
  // 棒球場.
  function buildBaseball(): void {
    const b = baseballFrame(campus);
    if (!b) return;
    const { f, fence } = b;
    const dirt = decal(0xb98a5e, 3), track = decal(0xa47650, 3.5), turf = decal(0x4a8f3e, 3.5), chalk = decal(0xf4f2ea, 5);
    const roof = std(0x6f8494, 0.6, 0.3), wall = std(0x2f6a3f, 0.8), cap = std(0xe2c13a, 0.6), seat = std(0x3d6fa8, 0.6), mound = std(0xb07f55, 0.95);
    const arc = (r: number, a0: number, a1: number, n = 24): [number, number][] => {
      const pts: [number, number][] = [];
      for (let k = 0; k <= n; k++) { const t = a0 + ((a1 - a0) * k) / n; pts.push([r * Math.cos(t), r * Math.sin(t)]); }
      return pts;
    };
    // Dirt: the big infield fan, and a circle round home plate.
    flat(f, dirt, [[0, 0], ...arc(55, -0.08, Math.PI / 2 + 0.08)], 0.05);
    flat(f, dirt, arc(9, 0, Math.PI * 2, 32), 0.05);
    // Warning track: 5 m inside the fence.
    const inner = fence.map(([x, z]) => { const r = Math.hypot(x, z); return [(x * (r - 5)) / r, (z * (r - 5)) / r] as [number, number]; });
    flat(f, track, [...fence, ...inner.reverse()], 0.052);
    // Foul lines, bases, home plate, the mound and its rubber.
    const lineEnd = (p: [number, number]): number => Math.hypot(p[0], p[1]);
    flat(f, chalk, [[0, -0.05], [lineEnd(fence[0]!), -0.05], [lineEnd(fence[0]!), 0.05], [0, 0.05]], 0.06);
    flat(f, chalk, [[-0.05, 0], [0.05, 0], [0.05, lineEnd(fence[fence.length - 1]!)], [-0.05, lineEnd(fence[fence.length - 1]!)]], 0.06);
    for (const [x, z] of [[27.43, 0], [27.43, 27.43], [0, 27.43]]) box(f, M.canopy, 0.38, 0.08, 0.38, x!, 0, z!);
    box(f, M.canopy, 0.43, 0.05, 0.43, 0.2, 0, 0.2);
    put(f, mound, new CylinderGeometry(2.74, 2.9, 0.25, 24).translate(13.04, 0.125, 13.04));
    box(f, M.canopy, 0.6, 0.06, 0.15, 13.04, 0.25, 13.04);
    // Outfield fence: a low green padded wall with a yellow cap, foul poles at the ends.
    for (let i = 0; i + 1 < fence.length; i++) {
      const [x0, z0] = fence[i]!, [x1, z1] = fence[i + 1]!;
      const len = Math.hypot(x1 - x0, z1 - z0), turn = Math.atan2(-(z1 - z0), x1 - x0), xm = (x0 + x1) / 2, zm = (z0 + z1) / 2;
      put(f, wall, new BoxGeometry(len + 0.3, 2.2, 0.3).rotateY(turn).translate(xm, 1.1, zm));
      put(f, cap, new BoxGeometry(len + 0.3, 0.1, 0.34).rotateY(turn).translate(xm, 2.25, zm));
      const [wx, wz] = toWorld(f, xm, zm);
      solid({ cx: wx, cz: wz, yaw: f.yaw + turn }, len, 2.3, 0.3, 0, 0, 0);
    }
    for (const p of [fence[0]!, fence[fence.length - 1]!]) put(f, cap, new CylinderGeometry(0.12, 0.15, 12, 8).translate(p[0], 6, p[1]));
    // Backstop: a tall dark net round the back of home plate.
    const net = std(0x24302a, 0.8, 0, { transparent: true, opacity: 0.45, side: DoubleSide, depthWrite: false });
    const back = arc(13, Math.PI * 0.55, Math.PI * 1.95, 16);
    for (let i = 0; i + 1 < back.length; i++) {
      const [x0, z0] = back[i]!, [x1, z1] = back[i + 1]!;
      const len = Math.hypot(x1 - x0, z1 - z0), turn = Math.atan2(-(z1 - z0), x1 - x0);
      put(f, net, new PlaneGeometry(len, 7).rotateY(turn).translate((x0 + x1) / 2, 3.5, (z0 + z1) / 2));
      put(f, M.lampPole, new CylinderGeometry(0.08, 0.08, 7.2, 8).translate(x0, 3.6, z0));
      const [wx, wz] = toWorld(f, (x0 + x1) / 2, (z0 + z1) / 2);
      solid({ cx: wx, cz: wz, yaw: f.yaw + turn }, len, 3, 0.1, 0, 0, 0);
    }
    // Roofed stands along both lines near home: five rows rising away from the field, a blue-grey roof.
    const ROWS = 5, TREAD = 1.0, RISE = 0.4;
    const stand = (along: 'x' | 'z'): void => {
      // Work in (s, t): s along the line (2 → 30), t away from it (front 3 → back 3 + 5).
      const P = (s2: number, t: number): [number, number] => (along === 'x' ? [s2, -t] : [-t, s2]);
      const rect = (mat: Material, s0: number, s1: number, t0: number, t1: number, y0: number, hgt: number, collide = false): void => {
        const [ax, az] = P(s0, t0), [bx, bz] = P(s1, t1);
        boxXZ(f, mat, Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), y0, hgt, collide);
      };
      for (let i = 0; i < ROWS; i++) {
        rect(M.tread, 2, 30, 3 + i * TREAD, 3 + ROWS * TREAD, 0, RISE * (i + 1), true);
        rect(seat, 2.2, 29.8, 3 + i * TREAD + 0.15, 3 + i * TREAD + 0.5, RISE * (i + 1), 0.3);
      }
      rect(M.concrete, 2, 30, 3 + ROWS * TREAD, 3 + ROWS * TREAD + 0.3, 0, 2.6, true); // back wall
      rect(M.concrete, 2, 30, 2.6, 3, 0, 1.0, true); // front parapet
      for (let s2 = 2.3; s2 <= 30; s2 += 5.5) rect(M.lampPole, s2, s2 + 0.25, 3 + ROWS * TREAD, 3 + ROWS * TREAD + 0.25, 0, 5.0, true);
      rect(roof, 1.5, 30.5, 2.2, 3 + ROWS * TREAD + 0.6, 5.0, 0.3);
    };
    stand('x');
    stand('z');
    // Bullpens: strips of turf with a mound, in foul ground beside each line.
    flat(f, turf, [[48, -0.8], [68, -0.8], [68, -4.2], [48, -4.2]], 0.055);
    flat(f, turf, [[-0.8, 52], [-0.8, 72], [-4.2, 72], [-4.2, 52]], 0.055);
    put(f, mound, new CylinderGeometry(1.2, 1.4, 0.2, 16).translate(52, 0.1, -2.5));
    put(f, mound, new CylinderGeometry(1.2, 1.4, 0.2, 16).translate(-2.5, 0.1, 56));
  }

  // =============================================================================================
  // Scooter lots: a driveway in and one out, each with a boom barrier (使用者 2026-12-14：出口柵欄設在
  // 靠近機車的地方，不是龍潭路那頭; the entrance barrier stands at the road end of its driveway).
  function buildLotGates(): void {
    const W: Frame = { cx: 0, cz: 0, yaw: 0 };
    const red = std(0xc8312b, 0.5);
    const lotAsphalt = decal(0x2c2d2f, 1); // matches how the scooter lots' floor renders (near black)
    const roadFloor = decal(0x4b4c4f, 1);
    // The junction where the three lots meet (使用者 2026-12-14：橘框整塊用機車格的黑色地板).
    flat(W, lotAsphalt, [[234.73, -120.57], [249.48, -123.25], [247.9, -125.5], [244.6, -138.1], [238.96, -138.08], [236.2, -128]], 0.03);
    /** Barrier: post at (px, pz), arm reaching `len` along (dx, dz), lowered. */
    const barrier = (px: number, pz: number, dx: number, dz: number, len: number): void => {
      box(W, red, 0.32, 1.05, 0.32, px, 0, pz, true);
      box(W, M.canopy, 0.34, 0.12, 0.34, px, 0.7, pz);
      const yaw = Math.atan2(-dz, dx), n = Math.round(len / 0.5);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) * (len / n) + 0.2;
        put(W, k % 2 ? M.canopy : red, new BoxGeometry(len / n, 0.07, 0.07).rotateY(yaw).translate(px + dx * t, 0.95, pz + dz * t));
      }
    };
    type Gate = { lot: string; a0: number; a1: number; d0: number; d1: number; bar: [number, number, 'a' | 'd', number] | null };
    // In lot coordinates (a along p0→p1, d along p0→p3); bar = post (a, d), arm along a or d, length.
    const gates: Gate[] = [
      // 運動區西段: exit at its west end (barrier just past the last bays), entrance at its east end.
      { lot: '機車停車場（龍潭路・運動區西段）', a0: -5, a1: 0.2, d0: -6, d1: 6.2, bar: [-4.7, 1.2, 'a', 4.4] },
      // 運動區東段: exit at the east end (photo: 出口), entrance at the west end.
      { lot: '機車停車場（龍潭路・運動區東段）', a0: 108.1, a1: 113.5, d0: -7, d1: 13, bar: [109.3, 1.5, 'd', 5] },
    ];
    for (const g of gates) {
      const lot = SCOOTER_LOTS.find((l) => l.name === g.lot);
      if (!lot) continue;
      const r = lot.ring, L = Math.hypot(r[2]! - r[0]!, r[3]! - r[1]!), ux = (r[2]! - r[0]!) / L, uz = (r[3]! - r[1]!) / L;
      const D = Math.hypot(r[6]! - r[0]!, r[7]! - r[1]!), vx = (r[6]! - r[0]!) / D, vz = (r[7]! - r[1]!) / D;
      const at = (a: number, d: number): [number, number] => [r[0]! + ux * a + vx * d, r[1]! + uz * a + vz * d];
      let { a0, a1, d0, d1, bar } = g;
      if (a0 === 0 && a1 === 0) {
        // West lot entrance: at its east end, shared paving with the neighbouring exit.
        a0 = L - 0.2; a1 = L + 4.5; d0 = -2.5; d1 = 6.2; bar = [L + 0.3, -1.2, 'a', 3.8];
      }
      // Driveways in the lots' own dark floor; the west lot's west exit like the road it meets (使用者 2026-12-14).
      const roadLike = g.lot === '機車停車場（龍潭路・運動區西段）' && a1 <= 0.3;
      flat(W, roadLike ? roadFloor : lotAsphalt, [at(a0, d0), at(a1, d0), at(a1, d1), at(a0, d1)], 0.03);
      if (!bar) continue;
      const [pa, pd, along, len] = bar;
      const [px, pz] = at(pa, pd);
      barrier(px, pz, along === 'a' ? ux : vx, along === 'a' ? uz : vz, len);
    }
  }

  /** Grey paver sidewalk along the east side of the service road west of the gym, kerbed. */
  function buildRoadSidewalk(): void {
    const W: Frame = { cx: 0, cz: 0, yaw: 0 };
    for (let i = 0; i + 1 < SIDEWALK_PTS.length; i++) {
      const [ax, az] = SIDEWALK_PTS[i]!, [bx, bz] = SIDEWALK_PTS[i + 1]!;
      const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
      const nx = dz, nz = -dx; // east of a southbound segment
      const o = SIDEWALK.in, w = SIDEWALK.out;
      // Overlap a little at the joints.
      const ex = dx * 0.3, ez = dz * 0.3;
      flat(W, M.pavers, [[ax + nx * o - ex, az + nz * o - ez], [bx + nx * o + ex, bz + nz * o + ez], [bx + nx * w + ex, bz + nz * w + ez], [ax + nx * w - ex, az + nz * w - ez]], 0.055);
      const kx = ax + nx * (o - 0.1), kz = az + nz * (o - 0.1);
      put(W, M.concrete, new BoxGeometry(0.2, 0.15, len + 0.6).rotateY(Math.atan2(dx, dz)).translate(kx + (bx - ax) / 2, 0.075, kz + (bz - az) / 2));
    }
  }

  // =============================================================================================
  // 中山路 side of the track (Street View 2024): white athlete silhouettes on the boundary iron fence.
  function buildFenceFigures(): void {
    const poses: ((g: CanvasRenderingContext2D) => void)[] = [
      (g) => { g.beginPath(); g.moveTo(64, 40); g.lineTo(56, 80); g.lineTo(80, 104); g.moveTo(56, 80); g.lineTo(36, 110); g.moveTo(62, 52); g.lineTo(88, 62); g.moveTo(62, 52); g.lineTo(40, 66); g.stroke(); },
      (g) => { g.beginPath(); g.moveTo(64, 34); g.lineTo(64, 76); g.lineTo(44, 100); g.moveTo(64, 76); g.lineTo(86, 96); g.moveTo(64, 46); g.lineTo(40, 24); g.moveTo(64, 46); g.lineTo(88, 24); g.stroke(); },
      (g) => { g.beginPath(); g.moveTo(58, 40); g.lineTo(66, 78); g.lineTo(48, 108); g.moveTo(66, 78); g.lineTo(90, 100); g.moveTo(60, 52); g.lineTo(90, 40); g.moveTo(60, 52); g.lineTo(36, 58); g.stroke(); g.beginPath(); g.arc(98, 30, 9, 0, Math.PI * 2); g.fill(); },
    ];
    const mats = poses.map((pose, i) => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      if (g) {
        g.strokeStyle = g.fillStyle = '#f6f6f2';
        g.lineWidth = 11;
        g.lineCap = g.lineJoin = 'round';
        g.beginPath();
        g.arc(i === 2 ? 56 : 64, i === 1 ? 20 : 26, 10, 0, Math.PI * 2);
        g.fill();
        pose(g);
      }
      const tex = tracker.texture(new CanvasTexture(c));
      tex.colorSpace = SRGBColorSpace;
      return std(0xffffff, 0.6, 0, { map: tex, transparent: true, alphaTest: 0.4, side: DoubleSide, emissive: 0x4a4a46, emissiveMap: tex });
    });
    const r = campus.boundary;
    let n = 0;
    for (let i = 0; i < r.length / 2; i++) {
      const j = (i + 1) % (r.length / 2);
      const ax = r[i * 2]!, az = r[i * 2 + 1]!, bx = r[j * 2]!, bz = r[j * 2 + 1]!;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len;
      for (let d = 2.5; d < len; d += 6) {
        const x = ax + ux * d, z = az + uz * d;
        if (x < 360 || z < -115 || z > 20) continue; // only beside the track
        // Just outside the line, on the fence (the boundary fence stands 0.25 m out).
        const out = pointInRing(x + uz * 0.5, z - ux * 0.5, r) ? -1 : 1;
        const px = x + uz * 0.27 * out, pz = z - ux * 0.27 * out;
        const mesh = new Mesh(tracker.geometry(new PlaneGeometry(1.1, 1.1).rotateY(Math.atan2(-uz, ux)).translate(px, 0.95, pz)), mats[n++ % mats.length]!);
        scene.add(mesh);
        meshes.push(mesh);
      }
    }
  }

  // =============================================================================================
  // Around the courts: parking strip, court-side steps, fences, tree row.
  function buildCourtSurrounds(): void {
    const areas = courtAreas(campus);
    const pits: [number, number][] = [];
    // Parking along the west side of the service road (stalls at right angles, white lines, wheel stops).
    for (const s of parkingRoad(campus)) {
      const { f, len } = segFrame(s);
      const span = parkSpan(f, len);
      if (!span) continue;
      const [z0, z1] = span;
      // South end, between the last stall and the crosswalk: the lawn there is light floor like the
      // strip beside it (使用者 2026-12-14 截圖粉框).
      if (Math.max(s[1], s[3]) > 60) {
        const light = decal(0xb4b1a9, 2);
        flat(f, light, [[PARK.road, -4], [PARK.slab + 6, -4], [PARK.slab + 6, z0 - 0.9], [PARK.road, z0 - 0.9]], 0.081);
        flat(f, light, [[PARK.slab, z0 - 1], [PARK.slab + 6, z0 - 1], [PARK.slab + 6, z0 + 3], [PARK.slab, z0 + 3]], 0.081); // beside the first stalls
        // Under the crosswalk at the road's end, where the lane is narrower than the zebra (使用者 截圖2)：
        // light floor below the road layer (0.04), so only the grass gap shows it.
        flat(f, light, [[-6, -6], [PARK.road + 0.5, -6], [PARK.road + 0.5, 3], [-6, 3]], 0.03);
      }
      flat(f, M.slab, [[PARK.road, z0 - 1], [PARK.slab, z0 - 1], [PARK.slab, z1 + 1], [PARK.road, z1 + 1]], 0.05);
      const n = Math.floor((z1 - z0) / PARK.bay);
      for (let k = 0; k <= n; k++) {
        const z = z0 + k * PARK.bay;
        flat(f, M.paint, [[PARK.road + 0.3, z - 0.06], [PARK.stall, z - 0.06], [PARK.stall, z + 0.06], [PARK.road + 0.3, z + 0.06]], 0.07);
        if (k < n) box(f, M.concrete, 0.18, 0.14, 1.5, PARK.stall - 0.6, 0.05, z + PARK.bay / 2);
        // About half the bays are taken (photos), deterministic.
        const h = Math.abs(Math.sin(f.cx * 0.13 + k * 12.9898) * 43758.5453) % 1;
        // Every fifth bay is a tree pit at the bays' back (photo 6927); otherwise about half are taken.
        if (k < n && k % 5 === 2) {
          const [px, pz] = toWorld(f, PARK.stall - 0.9, z + PARK.bay / 2);
          pits.push([px, pz]);
          flat(f, M.lawn, sq(PARK.stall - 0.9, z + PARK.bay / 2, 0.7), 0.075);
          boxXZ(f, M.concrete, PARK.stall - 1.65, z + PARK.bay / 2 - 0.75, PARK.stall - 0.15, z + PARK.bay / 2 + 0.75, 0, 0.12);
        } else if (k < n && h < 0.45) car(f, (PARK.road + PARK.stall) / 2, z + PARK.bay / 2, true, h * 60);
      }
      flat(f, M.paint, [[PARK.stall - 0.06, z0], [PARK.stall + 0.06, z0], [PARK.stall + 0.06, z0 + n * PARK.bay], [PARK.stall - 0.06, z0 + n * PARK.bay]], 0.07);
    }
    if (areas.length !== 3) return;

    // East sides (photos 6941 / 6844; 使用者 2026-12-14 那裏應該有階梯): the walk is higher than the
    // courts. Three steps up from the court, a raised grass strip with the tree row and lamps on it, then
    // a grass slope back down to the parking lane (no sheer drop). West sides: a low wall along the court
    // edge, open every ~20 m, a red-brick walk with bicycles parked against the wall (photo 7057).
    const ST = { n: 3, tread: 0.5, rise: 0.2 };
    const topY = ST.n * ST.rise, x0 = (a: CourtArea): number => a.hx + 0.3, xTop = (a: CourtArea): number => x0(a) + ST.n * ST.tread;
    for (const a of areas) {
      const bermMat = M.berm;
      for (let i = 0; i < ST.n; i++) {
        boxXZ(a.f, M.steps, x0(a) + i * ST.tread, -a.hz + 0.5, xTop(a), a.hz - 0.5, 0, ST.rise * (i + 1), true);
        boxXZ(a.f, M.concrete, x0(a) + i * ST.tread, -a.hz + 0.5, x0(a) + i * ST.tread + 0.05, a.hz - 0.5, ST.rise * (i + 1) - 0.03, 0.04);
      }
      // The southernmost strip stops short: the corner by the crosswalk is light floor (使用者 2026-12-14 粉框).
      const last = a === areas[areas.length - 1], zS = last ? a.hz - 3.5 : a.hz - 0.5;
      if (last) flat(a.f, decal(0xb4b1a9, 2), [[x0(a), zS], [a.hx + 4.6, zS], [a.hx + 4.6, a.hz + 0.6], [x0(a), a.hz + 0.6]], 0.082);
      boxXZ(a.f, bermMat, xTop(a), -a.hz + 0.5, a.hx + 3.1, zS, 0, topY, true);
      profileZ(a.f, bermMat, [[a.hx + 3.1, 0], [a.hx + 3.1, topY], [a.hx + 4.3, 0]], -a.hz + 0.5, zS);
      hull(a.f, [[a.hx + 3.1, 0, -a.hz + 0.5], [a.hx + 3.1, topY, -a.hz + 0.5], [a.hx + 4.3, 0, -a.hz + 0.5], [a.hx + 3.1, 0, zS], [a.hx + 3.1, topY, zS], [a.hx + 4.3, 0, zS]]);
      for (const zEnd of [-a.hz + 0.5, zS]) {
        // The ends slope down too.
        const s2 = Math.sign(zEnd);
        profileX(a.f, bermMat, [[zEnd, 0], [zEnd, topY], [zEnd + s2 * 1.2, 0]], x0(a), a.hx + 3.1);
      }
      // Round clipped shrubs on the grass strip between the roadside trees (photos 7054–7099).
      for (let z = -a.hz + 4.6; z <= a.hz - 1; z += 8.4) {
        const r = 0.55 + 0.12 * Math.abs(Math.sin(z * 1.7 + a.f.cx));
        put(a.f, M.hedge, new SphereGeometry(r, 9, 7).scale(1, 0.85, 1).translate(-a.hx - 6.9, r * 0.8, z));
      }
      flat(a.f, M.brickWalk, [[-a.hx - 3.6, -a.hz], [-a.hx - 0.5, -a.hz], [-a.hx - 0.5, a.hz], [-a.hx - 3.6, a.hz]], 0.05);
      // Where the second tree row stood: a grey paver sidewalk (photo 7057), a kerb on its outer edge.
      flat(a.f, M.pavers, [[-a.hx - 5.8, -a.hz], [-a.hx - 3.6, -a.hz], [-a.hx - 3.6, a.hz], [-a.hx - 5.8, a.hz]], 0.05);
      boxXZ(a.f, M.concrete, -a.hx - 6.0, -a.hz, -a.hx - 5.8, a.hz, 0, 0.12);
      for (let z = -a.hz + 9; z <= a.hz - 9; z += 18) lamp(a.f, a.hx + 2.7, z);
      // A tall floodlight mast in the middle of each area's east strip (photo 6975).
      put(a.f, M.lampPole, new CylinderGeometry(0.14, 0.24, 15, 8).translate(a.hx + 2.4, 7.5, 0));
      put(a.f, M.lampPole, new BoxGeometry(0.2, 0.2, 2.4).translate(a.hx + 2.4, 15, 0));
      for (const dz of [-0.9, -0.3, 0.3, 0.9]) put(a.f, M.globe, new BoxGeometry(0.45, 0.35, 0.45).translate(a.hx + 2.15, 14.7, dz));
      solid(a.f, 0.5, 15, 0.5, a.hx + 2.4, 0, 0);
      const gaps = Math.max(2, Math.round((2 * a.hz) / 20));
      const seg = (2 * a.hz) / gaps;
      for (let k = 0; k < gaps; k++) boxXZ(a.f, M.concrete, -a.hx - 0.5, -a.hz + k * seg + 1.2, -a.hx - 0.2, -a.hz + (k + 1) * seg - 1.2, 0, 0.6, true);
    }

    // Brick-red strips between the areas.
    /** Local z (in area a's frame) of the middle of the gap between a and the next area b to its south. */
    const gapAt = (a: CourtArea, b: CourtArea): number => {
      const c = Math.cos(a.f.yaw), sn = Math.sin(a.f.yaw);
      const along = (b.f.cx - a.f.cx) * sn + (b.f.cz - a.f.cz) * c; // projection on local +z
      return (along - a.hz - b.hz) / 2 + a.hz;
    };
    for (let i = 0; i < 2; i++) {
      const a = areas[i]!, zg = gapAt(a, areas[i + 1]!);
      flat(a.f, M.brick, [[-a.hx - 0.5, zg - 1.4], [a.hx + 0.5, zg - 1.4], [a.hx + 0.5, zg + 1.4], [-a.hx - 0.5, zg + 1.4]], 0.03);
    }

    // Chain-link fences (3 m), a 2.4 m gate in the middle of every run.
    const meshTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      if (g) {
        g.strokeStyle = '#2f8a3e';
        g.lineWidth = 4;
        for (let i = -64; i <= 128; i += 16) {
          g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke();
          g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 64, 0); g.stroke();
        }
      }
      const tex = tracker.texture(new CanvasTexture(c));
      tex.colorSpace = SRGBColorSpace;
      tex.wrapS = tex.wrapT = RepeatWrapping;
      tex.generateMipmaps = false;
      tex.minFilter = LinearFilter;
      return tex;
    })();
    const fenceMat = std(0xffffff, 0.7, 0, { map: meshTex, transparent: true, alphaTest: 0.3, side: DoubleSide });
    const FH = 3, GATE = 2.4;
    const panel = (f: Frame, x0: number, z0: number, x1: number, z1: number): void => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      if (len < 0.3) return;
      const xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, turn = Math.atan2(-(z1 - z0), x1 - x0);
      const geo = new PlaneGeometry(len, FH);
      const uv = geo.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * len) / 0.9, (uv.getY(i) * FH) / 0.9);
      put(f, fenceMat, geo.rotateY(turn).translate(xm, FH / 2, zm));
      put(f, M.fenceSteel, new BoxGeometry(len, 0.07, 0.07).rotateY(turn).translate(xm, FH, zm));
      put(f, M.fenceSteel, new BoxGeometry(len, 0.05, 0.05).rotateY(turn).translate(xm, 0.12, zm));
      const posts = Math.max(1, Math.round(len / 3));
      for (let k = 0; k <= posts; k++) {
        const t2 = k / posts;
        put(f, M.fenceSteel, new CylinderGeometry(0.045, 0.045, FH + 0.1, 8).translate(x0 + (x1 - x0) * t2, (FH + 0.1) / 2, z0 + (z1 - z0) * t2));
      }
      const seg: Frame = { cx: toWorld(f, xm, zm)[0], cz: toWorld(f, xm, zm)[1], yaw: f.yaw + turn };
      solid(seg, len, FH, 0.12, 0, 0, 0);
    };
    const run = (f: Frame, x0: number, z0: number, x1: number, z1: number): void => {
      const len = Math.hypot(x1 - x0, z1 - z0), t0 = 0.5 - GATE / 2 / len, t1 = 0.5 + GATE / 2 / len;
      panel(f, x0, z0, x0 + (x1 - x0) * t0, z0 + (z1 - z0) * t0);
      panel(f, x0 + (x1 - x0) * t1, z0 + (z1 - z0) * t1, x1, z1);
    };
    const O = 0.5;
    areas.forEach((a, i) => {
      const { f, hx, hz } = a;
      // Side runs reach the middle of the gaps, so the corners close.
      const zN = i === 0 ? -hz - O : -hz - (gapAt(areas[i - 1]!, a) - areas[i - 1]!.hz);
      const zS = i === 2 ? hz + O : gapAt(a, areas[i + 1]!);
      // Long sides are open (grass and trees, photos): fences only across the ends and between areas.
      if (i === 0) run(f, -hx - O, zN, hx + O, zN); // north end
      if (i === 2) run(f, -hx - O, zS, hx + O, zS); // south end
      if (i < 2) {
        const zg = gapAt(a, areas[i + 1]!);
        run(f, -hx - O, zg, hx + O, zg); // between this area and the next
      }
      // The volleyball area does have a fence along its east side, just inside the steps (photos 6945 / 6946).
      if (i === 1) run(f, hx + 0.15, zN, hx + 0.15, zS);
      // Basketball areas: ball-stop nets rolled up on tall poles at the east edge (photos 6934–6939).
      if (i !== 1) {
        for (const zz of [-hz * 0.45, hz * 0.05, hz * 0.5]) {
          for (const dz of [-0.45, 0.45]) put(f, M.lampPole, new CylinderGeometry(0.05, 0.05, 3.4, 8).translate(hx - 0.5, 1.7, zz + dz));
          put(f, M.netRoll, new CylinderGeometry(0.42, 0.36, 2.6, 10).translate(hx - 0.5, 1.6, zz));
          solid(f, 0.8, 3, 1.2, hx - 0.5, 0, zz);
        }
      }
      // Yellow-and-white bollards along the foot of the east bank, by the parking lane (photos 6945–6947).
      for (let zz = -hz + 2; zz <= hz - 2; zz += 4) {
        if (toWorld(f, hx + 4.7, zz)[1] > PARK.northZ - 1) continue; // the car bays take that stretch
        put(f, M.bollard, new CylinderGeometry(0.08, 0.08, 0.9, 8).translate(hx + 4.7, 0.45, zz));
        for (const yb of [0.55, 0.75]) put(f, M.canopy, new CylinderGeometry(0.085, 0.085, 0.07, 8).translate(hx + 4.7, yb, zz));
      }
    });

    // Tree rows along both long sides of the courts (west: beyond the low wall; east: in the grass strip).
    const spots: [number, number, number, number][] = pits.map(([x, z]) => [x, z, 1.0, 0.12]); // x, z, scale, ground height
    spots.push(...bankTrees);
    for (const a of areas) {
      for (let z = -a.hz + 3; z <= a.hz - 3; z += 6.5) {
        // The north area's row now stands east of the new scooter lot (使用者 2026-12-14：框進來的樹往操場挪).
        for (const lx of a === areas[0] ? [] : [a.hx + 2.4]) { // the west row gave way to a sidewalk (使用者 2026-12-14)
          const [x, wz] = toWorld(a.f, lx, z + (lx > 0 ? 3.2 : 0));
          spots.push([x, wz, 1.05 + 0.2 * Math.abs(Math.sin(x * 3.7 + wz)), lx > 0 ? 0.6 : 0]);
        }
      }
      // The roadside row west of the courts stops halfway along the south area: carry it on to the
      // area's south end, same line and spacing (使用者 截圖3：這邊沒有樹怪怪的).
      if (a === areas[areas.length - 1]) {
        for (let z = 9.5; z <= a.hz; z += 8.4) {
          const [x, wz] = toWorld(a.f, -a.hx - 6.1, z);
          spots.push([x, wz, 1.05 + 0.2 * Math.abs(Math.sin(x * 3.7 + wz)), 0]);
        }
      }
    }
    const lotA = SCOOTER_LOTS.find((l) => l.name === LANE_LOT);
    if (lotA) {
      const r = lotA.ring, L = Math.hypot(r[2]! - r[0]!, r[3]! - r[1]!), ux = (r[2]! - r[0]!) / L, uz = (r[3]! - r[1]!) / L;
      const D = Math.hypot(r[6]! - r[0]!, r[7]! - r[1]!), vx = (r[6]! - r[0]!) / D, vz = (r[7]! - r[1]!) / D;
      for (let a = 4; a <= L - 3; a += 7) spots.push([r[0]! + ux * a + vx * (D + 2.2), r[1]! + uz * a + vz * (D + 2.2), 1.1, 0]);
    }
    // A row of trees along the back of the scooter lot by 龍潭路 (photos 6835 / 6837).
    for (let t2 = 0.04; t2 <= 0.97; t2 += 0.075) {
      const x = 247.9 + (352.6 - 247.9) * t2 + 0.256 * 1.6, z = -125.5 + (-153.3 + 125.5) * t2 + 0.966 * 1.6;
      spots.push([x, z, 1.0 + 0.2 * Math.abs(Math.sin(x * 2.1 + z)), 0]);
    }
    const { trunk, canopy } = campusTreeGeometry();
    const trunks = new InstancedMesh(tracker.geometry(trunk), trees.trunk, spots.length);
    const canopies = new InstancedMesh(tracker.geometry(canopy), trees.canopy, spots.length);
    const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), tint = new Color();
    spots.forEach(([x, z, s, y0], i) => {
      m.compose(new Vector3(x, y0, z), q.setFromAxisAngle(up, x * 1.7 + z), new Vector3(s, s, s));
      trunks.setMatrixAt(i, m);
      canopies.setMatrixAt(i, m);
      const k = (i % 4) / 4;
      canopies.setColorAt(i, tint.setRGB(0.17 + k * 0.07, 0.32 + k * 0.1, 0.1 + k * 0.04));
      colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.cylinder(1.6 * s, 0.28 * s).setTranslation(x, y0 + 1.6 * s, z))));
    });
    buildBikes(areas);
    for (const mesh of [trunks, canopies]) {
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      scene.add(mesh);
      meshes.push(mesh);
    }
  }
}
