import {
  BoxGeometry,
  CanvasTexture,
  Color,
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
  type BufferGeometry,
  type Material,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { CampusBuilding, CampusData, Ring } from './campusTypes';
import { campusTreeGeometry } from './campusWorld';
import { pointInRing } from '../bikes/bikeStations';
import { trackLayout, type TrackLayout } from '../playground/trackLayout';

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

interface Frame { cx: number; cz: number; yaw: number }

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
const PARK = { road: 2.5, slab: 8.3, stall: 7.6, bay: 2.5, trim: 5, northZ: -15 };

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
    const r = t.outerR + 15, ha = t.S / 2 + t.outerR + 15; // out past the grass bank
    out.push(ringOf({ cx: t.cx, cz: t.cz, yaw: t.theta }, [[-ha, -r], [ha, -r], [ha, r], [-ha, r]]));
  }
  if (campus.buildings.some((b) => b.id === GYM_ID)) out.push(ringOf(GYM, [[-44, -56], [56, -56], [56, 8], [40, 8], [40, 33], [-46, 33]]));
  for (const s of parkingRoad(campus)) {
    const { f, len } = segFrame(s);
    // The whole strip stays tree-free, also where the car bays were taken out (使用者 2026-12-14：不要長樹).
    out.push(ringOf(f, [[PARK.road - 0.5, 0], [PARK.slab + 0.5, 0], [PARK.slab + 0.5, len], [PARK.road - 0.5, len]]));
  }
  const areas = courtAreas(campus);
  for (const a of areas) out.push(ringOf(a.f, [[a.hx, -a.hz], [a.hx + 4.5, -a.hz], [a.hx + 4.5, a.hz], [a.hx, a.hz]]));
  return out;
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
    apron: decal(0x4c6a5c, 2),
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
    berm: std(0x5d8f42, 0.95, 0, { flatShading: true }),
    brickWalk: decal(0x9a5844, 3),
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
  /** A sign board facing local −z (n = −1) or +z (n = 1), centred at (x, y, z). */
  const board = (f: Frame, text: string, w: number, h: number, x: number, y: number, z: number, n: 1 | -1): void => {
    const mesh = new Mesh(tracker.geometry(new PlaneGeometry(w, h).rotateY(n > 0 ? 0 : Math.PI).translate(x, y, z + n * 0.08).rotateY(f.yaw).translate(f.cx, 0, f.cz)), sign(text, w, h));
    scene.add(mesh);
    meshes.push(mesh);
  };

  buildGym();
  buildPool();
  const t = trackLayout(campus);
  if (t) {
    buildTrackApron(t);
  }
  buildCourtSurrounds();
  buildFenceFigures();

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
    board(f, '雲科大體育館（經國館）', 9, 0.9, 5.5, EH - 0.5, EZ + 2.6, 1);
    for (let k = 0; k < 3; k++) boxXZ(f, M.concrete, -7.2, EZ, 18.2, EZ + 1.5 - k * 0.5, 0, 0.15 * (k + 1), true);
    buildGymGrounds(f, NZ, X1);
  }

  // Around the gym (photos). Same frame as the gym.
  function buildGymGrounds(f: Frame, NZ: number, X1: number): void {
    // Stamped concrete all round (the building stands on it), stopping short of the skating rink.
    flat(f, M.stamp, [[-44, -50], [56, -50], [56, 8], [40, 8], [40, 30], [-44, 30]], 0.035);
    // Between the gym and the pool: grey square tiles with framed pebble / stone panels.
    flat(f, M.tile, [[X1 + 3, -46], [55, -46], [55, 4], [X1 + 3, 4]], 0.045);
    let i = 0;
    for (let x = X1 + 5.5; x <= 53; x += 4.5) {
      for (let z = -43; z <= 1; z += 4.5, i++) {
        flat(f, M.tileFrame, sq(x, z, 1.6), 0.05);
        flat(f, i % 2 ? M.stone : M.pebble, sq(x, z, 1.35), 0.055);
      }
    }
    // Lawn strips along the walls: palms, brass posts with a rope.
    const lawnN = [[-26.3, -4], [6, 28.5]] as const;
    for (const [x0, x1] of lawnN) {
      flat(f, M.lawn, [[x0, NZ - 2.9], [x1, NZ - 2.9], [x1, NZ], [x0, NZ]], 0.05);
      ropeLine(f, x0, NZ - 2.9, x1, NZ - 2.9);
      for (let x = x0 + 3; x < x1 - 1; x += 7.5) palm(f, x, NZ - 1.5);
    }
    flat(f, M.lawn, [[X1, -30], [X1 + 2.9, -30], [X1 + 2.9, 10], [X1, 10]], 0.05);
    ropeLine(f, X1 + 2.9, -30, X1 + 2.9, -3);
    ropeLine(f, X1 + 2.9, 3, X1 + 2.9, 10);
    palm(f, X1 + 1.5, 7.5, 8); // the rest of the east lawn is under the link roof
    // Link roof between the gym and the pool (使用者 2026-12-14; photo 7214: a glazed roof light): a flat
    // concrete roof on square columns over the plaza, a raised glass strip down the middle.
    const LX0 = X1, LX1 = 55.2, LZ0 = -46, LZ1 = 2, LY = 7.0; // the whole plaza along the pool's west side
    boxXZ(f, M.gymLow, LX0, LZ0, LX1, LZ1, LY, 0.6);
    boxXZ(f, M.gymWall, LX0, LZ0 - 0.15, LX1, LZ0 + 0.15, LY - 0.25, 1.05); // fascia
    boxXZ(f, M.gymWall, LX0, LZ1 - 0.15, LX1, LZ1 + 0.15, LY - 0.25, 1.05);
    boxXZ(f, M.glass, 43.6, LZ0 + 2, 48.6, LZ1 - 2, LY + 0.6, 0.8);
    for (let z = LZ0 + 2; z <= LZ1 - 2 + 0.01; z += 2.2) box(f, M.mullion, 5.1, 0.84, 0.08, 46.1, LY + 0.6, z);
    boxXZ(f, M.mullion, 46.05, LZ0 + 2, 46.15, LZ1 - 2, LY + 1.4, 0.06);
    for (const x of [42, 50.5]) for (let z = LZ0 + 3; z <= LZ1 - 2; z += 7.5) box(f, M.gymLow, 0.6, LY, 0.6, x, 0, z, true);
    for (const z of [LZ0 + 1, -38.5]) box(f, M.gymLow, 0.6, LY, 0.6, LX0 + 0.6, 0, z, true); // north of the gym the west edge stands free
    for (const x of [-11, 22]) palm(f, x, 27.5, 7);
    // Car park at the north-west corner: asphalt, white bays, yellow line with yellow posts.
    flat(f, M.asphalt, [[-42, -56], [-12, -56], [-12, -41.5], [-42, -41.5]], 0.05);
    for (let x = -41; x <= -13; x += 2.5) flat(f, M.paint, [[x - 0.06, -47], [x + 0.06, -47], [x + 0.06, -41.8], [x - 0.06, -41.8]], 0.06);
    flat(f, M.yellow, [[-42, -41.8], [-12, -41.8], [-12, -41.55], [-42, -41.55]], 0.06);
    for (let x = -39.75, k = 0; x <= -14; x += 2.5, k++) if ((k * 7) % 3 !== 0) car(f, x, -44.4, false, k * 5 + 1);
    for (let x = -40; x <= -13; x += 5) {
      put(f, M.bollard, new CylinderGeometry(0.08, 0.08, 0.9, 8).translate(x, 0.45, -41.7));
      put(f, M.canopy, new CylinderGeometry(0.085, 0.085, 0.12, 8).translate(x, 0.62, -41.7));
    }
    // South and west: raised planters with the blue tile stripe, globe lamps, the stone sign pillar.
    planter(f, -36, 28, -13, 30.5);
    planter(f, 24, 28, 38, 30.5);
    planter(f, -44, -22, -41.5, -2);
    planter(f, -44, 2, -41.5, 20);
    for (const x of [-38, -20, 0, 20, 36]) lamp(f, x, 32.5);
    for (const z of [-40, -24, -8]) lamp(f, 56.5, z);
    for (const z of [-30, -10, 12]) lamp(f, -46, z);
    box(f, M.granite, 1.6, 0.3, 1.0, -41, 0, 25.5, true);
    box(f, M.granite, 1.0, 4.5, 0.45, -41, 0.3, 25.5, true);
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
    const STEPS = 5, TREAD = 0.6, RISE = 0.3, r0 = outerR + 4.6, SEG = 34;
    /** One piece of terrace in a frame whose local +z points away from the track, x along it. */
    const BERM = 6;
    const piece = (seg: Frame, wIn: number, w: number, aisle: boolean, lampHere: boolean, wOut = w): void => {
      if (!aisle) {
        box(seg, M.hedge, wIn, 0.7, 0.7, 0, 0, r0 - 0.45);
        box(seg, M.orangeCurb, wIn, 0.18, 0.12, 0, 0, r0 - 0.84);
      }
      for (let i = 0; i < STEPS; i++) box(seg, aisle ? M.green : M.standWall, w, RISE * (i + 1), TREAD * (STEPS - i), 0, 0, r0 + i * TREAD + (TREAD * (STEPS - i)) / 2, true);
      // Behind the top step the ground banks down as a grass slope (使用者 2026-12-14：外圍地面隆起，
      // 順勢而上，不要斷層). wOut covers the wider outer edge on the bends.
      const zt = r0 + STEPS * TREAD, hTop = RISE * STEPS;
      box(seg, M.orangeCurb, w, 0.12, 0.28, 0, hTop, zt - 0.14); // ochre coping along the top (photos 6866 / 6872)
      profileX(seg, M.berm, [[zt - 0.05, 0], [zt - 0.05, hTop], [zt + BERM, 0]], -wOut / 2, wOut / 2);
      hull(seg, [[-wOut / 2, 0, zt], [wOut / 2, 0, zt], [-wOut / 2, hTop, zt], [wOut / 2, hTop, zt], [-wOut / 2, 0, zt + BERM], [wOut / 2, 0, zt + BERM]]);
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
        piece(seg, r0 * (tb - ta), w, k % 7 === 3, k % 9 === 4, (r0 + STEPS * TREAD + BERM) * (tb - ta) + 0.1);
      }
    }
    const N = Math.max(1, Math.round(S / 3.2));
    for (let k = 0; k < N; k++) {
      const [x, z] = toWorld(f, -S / 2 + ((k + 0.5) * S) / N, 0);
      piece({ cx: x, cz: z, yaw: f.yaw }, S / N + 0.02, S / N + 0.02, k === Math.floor(N / 2), k % 4 === 1);
    }
    // West straight: terraces either side of 司令台 only (photo 6880), closed by ochre walls next to it.
    const stand = campus.buildings.find((b) => b.name === '司令台');
    let sMin = Infinity, sMax = -Infinity;
    if (stand) for (let i = 0; i < stand.outer.length; i += 2) { const [a] = L.toLocal(stand.outer[i]!, stand.outer[i + 1]!); sMin = Math.min(sMin, a - 3); sMax = Math.max(sMax, a + 3); }
    const pw = S / N;
    const byStand = (ac: number): boolean => ac + pw / 2 > sMin && ac - pw / 2 < sMax;
    for (let k = 0; k < N; k++) {
      const ac = -S / 2 + (k + 0.5) * pw;
      if (byStand(ac)) continue;
      const [x, z] = toWorld(f, ac, 0);
      const seg: Frame = { cx: x, cz: z, yaw: f.yaw + Math.PI }; // local +z = −b (west), local +x = −a
      piece(seg, pw + 0.02, pw + 0.02, false, false);
      const nextIn = k < N - 1 && byStand(ac + pw), prevIn = k > 0 && byStand(ac - pw);
      if (nextIn) box(seg, M.orangeCurb, 0.3, RISE * STEPS + 0.25, STEPS * TREAD + 0.9, -pw / 2, 0, r0 + (STEPS * TREAD) / 2 - 0.45, true);
      if (prevIn) box(seg, M.orangeCurb, 0.3, RISE * STEPS + 0.25, STEPS * TREAD + 0.9, pw / 2, 0, r0 + (STEPS * TREAD) / 2 - 0.45, true);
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
    // Parking along the west side of the service road (stalls at right angles, white lines, wheel stops).
    for (const s of parkingRoad(campus)) {
      const { f, len } = segFrame(s);
      const span = parkSpan(f, len);
      if (!span) continue;
      const [z0, z1] = span;
      flat(f, M.slab, [[PARK.road, z0 - 1], [PARK.slab, z0 - 1], [PARK.slab, z1 + 1], [PARK.road, z1 + 1]], 0.05);
      const n = Math.floor((z1 - z0) / PARK.bay);
      for (let k = 0; k <= n; k++) {
        const z = z0 + k * PARK.bay;
        flat(f, M.paint, [[PARK.road + 0.3, z - 0.06], [PARK.stall, z - 0.06], [PARK.stall, z + 0.06], [PARK.road + 0.3, z + 0.06]], 0.07);
        if (k < n) box(f, M.concrete, 0.18, 0.14, 1.5, PARK.stall - 0.6, 0.05, z + PARK.bay / 2);
        // About half the bays are taken (photos), deterministic.
        const h = Math.abs(Math.sin(f.cx * 0.13 + k * 12.9898) * 43758.5453) % 1;
        if (k < n && h < 0.45) car(f, (PARK.road + PARK.stall) / 2 + 0.3, z + PARK.bay / 2, true, h * 60);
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
      for (let i = 0; i < ST.n; i++) {
        boxXZ(a.f, M.steps, x0(a) + i * ST.tread, -a.hz + 0.5, xTop(a), a.hz - 0.5, 0, ST.rise * (i + 1), true);
        boxXZ(a.f, M.concrete, x0(a) + i * ST.tread, -a.hz + 0.5, x0(a) + i * ST.tread + 0.05, a.hz - 0.5, ST.rise * (i + 1) - 0.03, 0.04);
      }
      boxXZ(a.f, M.berm, xTop(a), -a.hz + 0.5, a.hx + 3.1, a.hz - 0.5, 0, topY, true);
      profileZ(a.f, M.berm, [[a.hx + 3.1, 0], [a.hx + 3.1, topY], [a.hx + 4.3, 0]], -a.hz + 0.5, a.hz - 0.5);
      hull(a.f, [[a.hx + 3.1, 0, -a.hz + 0.5], [a.hx + 3.1, topY, -a.hz + 0.5], [a.hx + 4.3, 0, -a.hz + 0.5], [a.hx + 3.1, 0, a.hz - 0.5], [a.hx + 3.1, topY, a.hz - 0.5], [a.hx + 4.3, 0, a.hz - 0.5]]);
      for (const zEnd of [-a.hz + 0.5, a.hz - 0.5]) {
        // The ends slope down too.
        const s2 = Math.sign(zEnd);
        profileX(a.f, M.berm, [[zEnd, 0], [zEnd, topY], [zEnd + s2 * 1.2, 0]], x0(a), a.hx + 3.1);
      }
      flat(a.f, M.brickWalk, [[-a.hx - 3.6, -a.hz], [-a.hx - 0.5, -a.hz], [-a.hx - 0.5, a.hz], [-a.hx - 3.6, a.hz]], 0.05);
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
    });

    // Tree rows along both long sides of the courts (west: beyond the low wall; east: in the grass strip).
    const spots: [number, number, number, number][] = []; // x, z, scale, ground height
    for (const a of areas) {
      for (let z = -a.hz + 3; z <= a.hz - 3; z += 6.5) {
        for (const lx of [-a.hx - 4.4, a.hx + 2.4]) {
          const [x, wz] = toWorld(a.f, lx, z + (lx > 0 ? 3.2 : 0));
          spots.push([x, wz, 1.05 + 0.2 * Math.abs(Math.sin(x * 3.7 + wz)), lx > 0 ? 0.6 : 0]);
        }
      }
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
