import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  SphereGeometry,
  Vector3,
  type Material,
  type MeshStandardMaterialParameters,
  type Scene,
} from 'three';
import { mergeStatic } from '../core/staticMerge';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { CampusData } from '../campus/campusTypes';
import { MD_STRIPS } from '../campus/customFacades';
import { speckle } from './mgmtCourtyard';

/**
 * 管理三館（MD）外觀：雲端「MD周圍」截圖（使用者 2026-12-21），用 Google 街景與衛星俯視圖定出每張照片的位置與方位
 * （街景朝南看北面＝截圖 12–29；西面主入口正對西側道路＝截圖 37–47；東南圓筒塔＝截圖 0–4；東端塔樓與斜牆＝截圖 5–10）。
 *  - 外框（`reshapeMgmt3`）：衛星圖與西側街景的入口方位都顯示北牆比 OSM 偏北約 4.5 m、西北角偏東；南牆（已貼齊中庭下沉廣場）
 *    和西南角（接管二西翼與拱門）不動。
 *  - 剖面北高南低（衛星圖一階一階的露台、截圖 88、97）：北條 6 層、中條 5 層、南條 4 層（customFacades.ts `MD_STRIPS`），
 *    每階露台外緣一排花台。
 *  - 北面女兒牆上一排「/|」鋸齒框（街景：斜邊往西升、西端垂直），每個開間一個。
 *  - 東端塔樓東面灰色小口磚、整面往外斜（截圖 5–10），東北凹口兩面直立貼磚。
 *  - 凹口裡的圓筒塔：灰色環帶、深色窗帶、扁圓頂（衛星圖的圓、截圖 3、4、85–97）。
 *  - 西面主入口：兩根方柱撐深雨遮、玻璃門廳、整排寬台階；兩側量體下段灰色斜面石材、上段紅磚；西北端部塔北面每層紅磚與
 *    小陽台（街景、截圖 28、36）。
 *  - 北面牆外的矮花台擋土牆、裡面紫花（街景、截圖 14–27）。
 * 頂點順序（`reshapeMgmt3` 之後）：0 西南、1 西北、2 東北、3、4（東北凹口）、5 東南、6（南牆西端、西翼東側）。
 */

const NAME = '管理三館';
const FLOOR = 3.6;
/** 北、中、南三條的層數，與各條從北牆往南的深度範圍（m）。 */
const STRIPS = [
  { levels: 6, d0: 0, d1: 9 },
  { levels: 5, d0: 9, d1: 15 },
  { levels: 4, d0: 15, d1: Infinity },
] as const;
export const MD_LEVELS = STRIPS[0].levels;
/** 北牆往北推多遠（衛星圖）、西北角往哪裡收（西牆從西南角朝這點走）。 */
const NORTH_SHIFT = 4.5;
const WEST_AIM: Pt = [-246.5, -226];
/** 西面道路（中心線兩點，往北）：西面轉到跟它平行（使用者 2026-12-21：西邊看起來歪）。 */
const WEST_ROAD: readonly [Pt, Pt] = [[-250.0, -120.2], [-268.7, -224.2]];

const COLOUR = {
  concrete: 0x9e9c96,
  granite: 0xa9a8a3,
  glass: 0x2c353c,
  frame: 0x6f7376,
  drumBand: 0xb9bab7,
  drumGlass: 0x2a2f33,
  rail: 0x8d9296,
  planter: 0xa7a59f,
  flowers: 0x7b62a6,
  leaves: 0x4f7a3c,
  soffit: 0xc9c8c3,
};

// ---------------------------------------------------------------- sizes (m)
const TOOTH = { width: 4.5, height: 1.9, member: 0.35, depth: 0.4, margin: 1.0 };
const TILE_SKIN = { batter: 2.6, depth: 0.05 }; // 斜牆牆腳離原牆線多遠
/** 圓筒塔：中心在凹口頂點 4 往西 `back`、往南 `south` m。 */
/** 圓筒塔：東南角（照片東 3、4，南 89–97），中心在南牆東端往西 `along`、往外 `out` m（負的＝牆裡），底在二樓、頂高出南條屋頂 `above`。 */
const DRUM = { r: 3.6, along: 3.6, out: 0.4, bottom: 2 * FLOOR, above: 3.0, capH: 1.1 };
/** 西面主入口（照片西 40–47）：三層高的門廊，上面幾層整塊往外挑；兩側斜開的牆，兩根細高的方柱。 */
const PORTAL = { width: 10.0, depth: 3.4, soffit: 3 * FLOOR, column: 0.7, colInset: 2.2, splay: 2.6, centreZ: -214 };
const STAIR = { steps: 5, rise: 0.17, tread: 0.42, landing: 2.2, spill: 1.5 };
const PYLON = { width: 6.2, depth: 1.0, plinth: 4.2, batter: 0.9 };
const BALCONY = { width: 2.6, depth: 1.1, slab: 0.18, rail: 1.0 };
/** 西北端部塔北面（照片北 26–29）：正中一列陽台，兩側每兩層一大片紅磚，底層一樘門。 */
const TOWER = { width: 7.6, brickW: 2.2, brickInset: 1.3 };
/**
 * 整座往北退 `back` m（使用者 2026-12-21：怕跟中庭重疊就整座往後移），讓出南牆外那條地面高度的帶子做整排騎樓：
 * 一樓深色玻璃牆、柱列、上面有花台的露台（照片南 85–97）。外緣是原本的南牆線（下沉廣場、草坪的北緣），外面是坑的
 * 段落加女兒牆與欄杆。
 */
const ARCADE = { back: 3.0, column: 0.55, every: 4.5, slab: 0.4, margin: 0.4, mullion: 1.8, parapet: 1.0 };
const PLANTER = { off: 3.6, wall: 0.28, height: 0.95, margin: 1.5 };
const TERRACE_PLANTER = { width: 0.7, height: 0.6, inset: 0.5 };

type Pt = [number, number];

interface Edge {
  a: Pt;
  b: Pt;
  len: number;
  /** Unit along the edge and outward unit normal (world x, z). */
  u: Pt;
  n: Pt;
  /** Yaw that turns a box's local +x onto `u`. */
  yaw: number;
}

function edgesOf(ring: readonly number[]): Edge[] {
  const n = ring.length / 2;
  let cx = 0, cz = 0;
  for (let i = 0; i < n; i++) { cx += ring[i * 2]! / n; cz += ring[i * 2 + 1]! / n; }
  return Array.from({ length: n }, (_, i) => {
    const j = (i + 1) % n;
    const a: Pt = [ring[i * 2]!, ring[i * 2 + 1]!], b: Pt = [ring[j * 2]!, ring[j * 2 + 1]!];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const u: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    let nrm: Pt = [u[1], -u[0]];
    if (nrm[0] * ((a[0] + b[0]) / 2 - cx) + nrm[1] * ((a[1] + b[1]) / 2 - cz) < 0) nrm = [-nrm[0], -nrm[1]];
    return { a, b, len, u, n: nrm, yaw: -Math.atan2(u[1], u[0]) };
  });
}

/** World point `along` metres down edge `e` and `out` metres outside it. */
const at = (e: Edge, along: number, out: number): Pt => [e.a[0] + e.u[0] * along + e.n[0] * out, e.a[1] + e.u[1] * along + e.n[1] * out];

/** The whole reshaped footprint (before the strip split), set by `reshapeMgmt3`. */
let footprint: number[] | undefined;

/** Depth south of the north wall (m) of a world point. */
function depthOf(ring: readonly number[], x: number, z: number): number {
  const north = edgesOf(ring)[1]!;
  return -((x - north.a[0]) * north.n[0] + (z - north.a[1]) * north.n[1]);
}

/** Roof height over a world point: the strip it falls in. */
function roofAt(ring: readonly number[], x: number, z: number): number {
  const d = depthOf(ring, x, z);
  const s = STRIPS.find((q) => d < q.d1) ?? STRIPS[STRIPS.length - 1];
  return s.levels * FLOOR;
}

/** Keep the part of a ring with `d0 ≤ depth < d1` (Sutherland–Hodgman against the two lines). */
function clipDepth(ring: readonly number[], ref: readonly number[], d0: number, d1: number): number[] {
  const clip = (pts: Pt[], keep: (p: Pt) => number): Pt[] => {
    const out: Pt[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!, q = pts[(i + 1) % pts.length]!, fp = keep(p), fq = keep(q);
      if (fp >= 0) out.push(p);
      if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
    return out;
  };
  let pts: Pt[] = [];
  for (let i = 0; i < ring.length; i += 2) pts.push([ring[i]!, ring[i + 1]!]);
  pts = clip(pts, (p) => depthOf(ref, p[0], p[1]) - d0);
  if (Number.isFinite(d1)) pts = clip(pts, (p) => d1 - depthOf(ref, p[0], p[1]));
  return pts.flat();
}

/**
 * 管理三館外框照衛星圖修正、切成北高南低三條（每條各自擠出）。在 `trimMgmt3South` 之後、校園擠出之前呼叫。
 */
export function reshapeMgmt3(campus: CampusData): void {
  const b = campus.buildings.find((q) => q.name === NAME);
  if (!b || b.outer.length !== 14) return;
  const r = (b.outer as number[]).slice();
  // North wall pushed out by NORTH_SHIFT (vertices 1, 2), vertex 1 then slid along the shifted north wall onto the line
  // from the SW corner towards WEST_AIM.
  const north = edgesOf(r)[1]!;
  const [nx, nz] = north.n;
  const a: Pt = [r[2]! + nx * NORTH_SHIFT, r[3]! + nz * NORTH_SHIFT];
  r[4] += nx * NORTH_SHIFT;
  r[5] += nz * NORTH_SHIFT;
  const w0: Pt = [r[0]!, r[1]!], wd: Pt = [WEST_AIM[0] - w0[0], WEST_AIM[1] - w0[1]];
  const [ux, uz] = north.u;
  const det = wd[0] * -uz - wd[1] * -ux;
  const s = ((a[0] - w0[0]) * -uz - (a[1] - w0[1]) * -ux) / det;
  r[2] = w0[0] + s * wd[0];
  r[3] = w0[1] + s * wd[1];
  // The whole building back (north) by ARCADE.back; the old south line stays as the arcade's outer edge.
  for (let i = 0; i < r.length; i += 2) { r[i] += nx * ARCADE.back; r[i + 1] += nz * ARCADE.back; }
  // West face turned about its midpoint until it runs parallel to the road west of it: the NW corner slides along the
  // north wall, the SW corner along the short diagonal edge (vertex 6 → 0).
  {
    const n = r.length / 2;
    const v = (k: number): Pt => [r[k * 2]!, r[k * 2 + 1]!];
    const meet = (p: Pt, d: Pt, q: Pt, e: Pt): Pt => {
      const det = d[0] * -e[1] - d[1] * -e[0];
      const t = ((q[0] - p[0]) * -e[1] - (q[1] - p[1]) * -e[0]) / det;
      return [p[0] + d[0] * t, p[1] + d[1] * t];
    };
    const m: Pt = [(r[0]! + r[2]!) / 2, (r[1]! + r[3]!) / 2];
    const rd: Pt = [WEST_ROAD[1][0] - WEST_ROAD[0][0], WEST_ROAD[1][1] - WEST_ROAD[0][1]];
    const v1 = meet(m, rd, v(2), [v(2)[0] - v(1)[0], v(2)[1] - v(1)[1]]);
    const v0 = meet(m, rd, v(n - 1), [v(0)[0] - v(n - 1)[0], v(0)[1] - v(n - 1)[1]]);
    [r[0], r[1], r[2], r[3]] = [v0[0], v0[1], v1[0], v1[1]];
  }
  footprint = r;
  // The short campus walkway from the arcade south to the plaza beside the bridge to MB (使用者 2026-12-21：刪掉).
  campus.roads = campus.roads.filter((q) => !(q.kind === 'walkway' && q.points.length === 4 &&
    q.points.every((v, k) => (k % 2 === 0 ? v > -233 && v < -227 : v > -211 && v < -194))));
  // Three strips: the OSM id keeps the north one; the other two are new pieces with the same look.
  const ids = [b.id, MD_STRIPS.middle, MD_STRIPS.south];
  const pieces = STRIPS.map((q, i) => ({
    ...b,
    id: ids[i]!,
    name: i === 0 ? b.name : undefined,
    outer: clipDepth(r, r, q.d0, q.d1) as typeof b.outer,
    holes: [],
    levels: q.levels,
    height: q.levels * FLOOR,
    sealed: true,
    doorless: true, // 入口由這個模組做（西面主入口）
  }));
  Object.assign(b, pieces[0]);
  campus.buildings.push(...pieces.slice(1));
}

/** 西面入口台階、北面花台：不要長樹。 */
export function mdTreeFree(): number[][] {
  if (!footprint) return [];
  const e = edgesOf(footprint);
  const west = e[0]!, north = e[1]!;
  const reach = PORTAL.depth + STAIR.landing + STAIR.steps * STAIR.tread + WEST.court + 1.5; // steps, ramp and the forecourt
  const rect = (edge: Edge, a0: number, a1: number, o0: number, o1: number): number[] =>
    [at(edge, a0, o0), at(edge, a1, o0), at(edge, a1, o1), at(edge, a0, o1)].flat();
  return [
    rect(west, -1, west.len + 1, -0.5, reach),
    rect(north, -2, north.len + 1, -0.5, EAST.path + EAST.pathW + 1.0), // planter, path and the north-west forecourt
    rect(e[5]!, -0.5, e[5]!.len + 0.5, -0.5, ARCADE.back + SOUTH.risers * SOUTH.tread + 1), // arcade and its stair
    rect(faceOut(footprint, e[6]!), -0.5, e[6]!.len + 0.5, -0.5, 4.8), // south-west planters and lane
    // East side: arcade, ramp, corner planter and the footpath (the pines are placed by hand).
    rect(e[2]!, -6, e[2]!.len + 1, -0.5, EAST.path + EAST.pathW),
    rect(e[3]!, -1, e[3]!.len + 1, -0.5, EAST.depth + EAST.ramp + EAST.wall + 0.6 + EAST.pathW),
    rect(e[4]!, -1, e[4]!.len + 4, -0.5, EAST.depth + EAST.ramp + EAST.wall + 0.6 + EAST.pathW),
  ];
}

// ---------------------------------------------------------------- context
interface Ctx {
  group: Group;
  tracker: ResourceTracker;
  mat(color: number, extra?: MeshStandardMaterialParameters): MeshStandardMaterial;
  add(geo: BufferGeometry, mat: Material | Material[], cast?: boolean): Mesh;
  /** Box `w` (along the edge) × `h` × `d` (across), bottom at `y0`, centred at world (x, z), turned by `yaw`. */
  box(x: number, z: number, yaw: number, w: number, h: number, d: number, y0: number, mat: Material, collide?: boolean): Mesh;
  solid(x: number, z: number, yaw: number, w: number, h: number, d: number, y0: number): void;
  texture(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): CanvasTexture;
  dispose(): void;
}

function createContext(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker): Ctx {
  const group = new Group();
  group.name = `${NAME} exterior`;
  scene.add(group);
  const colliders: RAPIER.Collider[] = [];
  const mat = (color: number, extra: MeshStandardMaterialParameters = {}): MeshStandardMaterial =>
    tracker.material(new MeshStandardMaterial({ color, roughness: 0.88, side: DoubleSide, ...extra }));
  const add = (geo: BufferGeometry, material: Material | Material[], cast = true): Mesh => {
    const m = new Mesh(tracker.geometry(geo), material);
    m.castShadow = cast;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const solid = (x: number, z: number, yaw: number, w: number, h: number, d: number, y0: number): void => {
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y0 + h / 2, z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )));
  };
  return {
    group,
    tracker,
    mat,
    add,
    box(x, z, yaw, w, h, d, y0, material, collide = false) {
      const m = add(new BoxGeometry(w, h, d), material);
      m.position.set(x, y0 + h / 2, z);
      m.rotation.y = yaw;
      if (collide) solid(x, z, yaw, w, h, d, y0);
      return m;
    },
    solid,
    texture(w, h, paint) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d');
      if (g) paint(g);
      const t = tracker.texture(new CanvasTexture(c));
      t.colorSpace = SRGBColorSpace;
      t.wrapS = t.wrapT = RepeatWrapping;
      return t;
    },
    dispose() {
      for (const c of colliders) physics.removeCollider(c, false);
      group.removeFromParent();
    },
  };
}

/** A material whose texture repeats every `tileW` × `tileH` m on a face `w` × `h` m. */
function tiled(ctx: Ctx, base: CanvasTexture, w: number, h: number, tileW: number, tileH: number): MeshStandardMaterial {
  const t = base.clone();
  t.needsUpdate = true;
  ctx.tracker.texture(t);
  t.repeat.set(w / tileW, h / tileH);
  return ctx.mat(0xffffff, { map: t });
}

/** Quad from four world corners (counter-clockwise seen from outside), uv in metres. */
function quad(p: [number, number, number][], uw: number, vh: number): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p.flat(), 3));
  g.setAttribute('uv', new Float32BufferAttribute([0, 0, uw, 0, uw, vh, 0, vh], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

/** Vertical prism over a convex polygon (world x, z), y0 → y1; uv in metres over `tile`. */
function prism(pts: readonly Pt[], y0: number, y1: number, tile = 1): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let run = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]), k = pos.length / 3;
    pos.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]);
    uv.push(run / tile, y0 / tile, (run + len) / tile, y0 / tile, (run + len) / tile, y1 / tile, run / tile, y1 / tile);
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    run += len;
  }
  for (const y of [y0, y1]) {
    const k = pos.length / 3;
    for (const p of pts) { pos.push(p[0], y, p[1]); uv.push(p[0] / tile, p[1] / tile); }
    for (let i = 1; i + 1 < pts.length; i++) idx.push(k, k + i, k + i + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- textures
function brickTexture(ctx: Ctx): CanvasTexture {
  // 一塊 = 1.2 m × 0.6 m：8 皮 × 4 塊，交丁。
  return ctx.texture(128, 64, (g) => {
    g.fillStyle = '#9a4a35';
    g.fillRect(0, 0, 128, 64);
    g.fillStyle = '#b8b2a8';
    for (let r = 0; r < 8; r++) {
      g.fillRect(0, r * 8, 128, 1);
      for (let c = 0; c < 5; c++) g.fillRect(((c * 32 + (r % 2) * 16) % 128), r * 8, 1, 8);
    }
    g.fillStyle = 'rgba(0,0,0,0.06)';
    for (let i = 0; i < 40; i++) g.fillRect((i * 37) % 128, (i * 13) % 64, 15, 7);
  });
}

function tileTexture(ctx: Ctx): CanvasTexture {
  // 灰色小口磚：一張 = 1.2 m × 1.2 m，10 × 20 片；最下面一道深色橫溝（截圖 5–10 的溝線）。
  return ctx.texture(128, 128, (g) => {
    g.fillStyle = '#93918c';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#6c6a66';
    for (let y = 0; y < 128; y += 6.4) g.fillRect(0, Math.round(y), 128, 1);
    for (let r = 0; r < 20; r++) for (let x = (r % 2) * 6.4; x < 128; x += 12.8) g.fillRect(Math.round(x), Math.round(r * 6.4), 1, 7);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 50; i++) g.fillRect((i * 41) % 128, Math.round(((i * 23) % 20) * 6.4) + 1, 12, 5);
  });
}

function graniteTexture(ctx: Ctx): CanvasTexture {
  // 灰色石材分割：一張 = 2.4 m × 1.2 m。
  return ctx.texture(128, 64, (g) => {
    g.fillStyle = '#aaa9a4';
    g.fillRect(0, 0, 128, 64);
    g.fillStyle = '#8a8985';
    g.fillRect(0, 0, 128, 2);
    g.fillRect(0, 0, 2, 64);
    g.fillStyle = 'rgba(0,0,0,0.05)';
    for (let i = 0; i < 60; i++) g.fillRect((i * 29) % 128, (i * 17) % 64, 2, 2);
  });
}

// ---------------------------------------------------------------- parts
/**
 * 北面女兒牆上的「/|」鋸齒框（街景）：每個開間一格，斜桿往西升到頂、西端一根直柱落回女兒牆，框裡是空的。
 * 北牆（邊 1）由西往東走，所以「往西」是沿邊往回。
 */
function addSawtooth(ctx: Ctx, e: Edge, top: number, from = 0, to = e.len): void {
  const m = ctx.mat(COLOUR.concrete);
  const { width, height, member, depth, margin } = TOOTH;
  const count = Math.floor((to - from - 2 * margin) / width);
  const start = from + (to - from - count * width) / 2;
  const slant = Math.hypot(width, height);
  const tilt = Math.atan2(height, width);
  for (let i = 0; i < count; i++) {
    const a0 = start + i * width; // west end of this bay: the tall post
    // Post at the west end.
    {
      const [x, z] = at(e, a0 + member / 2, -depth / 2);
      ctx.box(x, z, e.yaw, member, height, depth, top, m);
    }
    // Slanted member from the east end (low) up to the post's top.
    {
      const [x, z] = at(e, a0 + width / 2, -depth / 2);
      const b = ctx.box(x, z, e.yaw, slant, member, depth, top + height / 2 - member / 2, m);
      b.rotation.order = 'YZX';
      b.rotation.z = -tilt; // local +x points east along the wall: lower that end
    }
  }
}

/**
 * 東端：塔樓東面（邊 2）灰色小口磚、整面往外斜（牆腳離牆線 `batter`）；凹口兩面（邊 3、4）直立貼磚。每面只貼到那面所在
 * 最矮那條的屋頂高度。
 */
function addTileWalls(ctx: Ctx, ring: readonly number[], edges: Edge[], tile: CanvasTexture): void {
  const [prow, ...sides] = edges as [Edge, ...Edge[]];
  const top = (e: Edge): number => Math.min(roofAt(ring, ...at(e, 0.3, -0.3)), roofAt(ring, ...at(e, e.len - 0.3, -0.3)));
  const { batter, depth } = TILE_SKIN;
  const h = top(prow);
  const slant = Math.hypot(h, batter);
  const a0 = at(prow, 0, batter), b0 = at(prow, prow.len, batter), b1 = at(prow, prow.len, depth), a1 = at(prow, 0, depth);
  ctx.add(quad([[a0[0], 0, a0[1]], [b0[0], 0, b0[1]], [b1[0], h, b1[1]], [a1[0], h, a1[1]]], prow.len, slant), tiled(ctx, tile, 1, 1, 1.2, 1.2));
  // Triangles closing the slanted face against the walls either side.
  for (const [p, q, base] of [[a0, a1, at(prow, 0, 0)], [b0, b1, at(prow, prow.len, 0)]] as [Pt, Pt, Pt][]) {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute([base[0], 0, base[1], p[0], 0, p[1], q[0], h, q[1]], 3));
    g.setAttribute('uv', new Float32BufferAttribute([0, 0, batter / 1.2, 0, 0, h / 1.2], 2));
    g.computeVertexNormals();
    ctx.add(g, tiled(ctx, tile, 1, 1, 1, 1));
  }
  // Three dark grooves along the foot of the slant (截圖 5、8、9).
  const groove = ctx.mat(0x55534f);
  for (const y of [1.1, 1.5, 1.9]) {
    const [x, z] = at(prow, prow.len / 2, batter * (1 - y / h) + 0.03);
    const g = ctx.box(x, z, prow.yaw, prow.len - 0.1, 0.08, 0.04, y, groove);
    g.rotation.order = 'YXZ';
    g.rotation.x = Math.atan2(batter, h);
  }
  {
    const [x, z] = at(prow, prow.len / 2, batter / 2);
    ctx.solid(x, z, prow.yaw, prow.len, 2.2, batter, 0);
  }
  // Straight tiles: the two notch walls from the ground, and the prow's taller part above the slant, each piece of an
  // edge up to the roof of the strip it is in.
  const clad = (e: Edge, from: (roof: number) => number): void => {
    for (const [s0, s1] of stripSpans(ring, e)) {
      const [mx, mz] = at(e, (s0 + s1) / 2, -0.3);
      const roof = roofAt(ring, mx, mz), y0 = from(roof);
      if (roof - y0 < 0.05) continue;
      const len = s1 - s0;
      const [x, z] = at(e, (s0 + s1) / 2, depth / 2 + 0.01);
      ctx.box(x, z, e.yaw, len + 0.02, roof - y0, depth, y0, tiled(ctx, tile, len, roof - y0, 1.2, 1.2));
    }
  };
  clad(prow, () => h);
  for (const e of sides) clad(e, () => 0);
}

/** Pieces [along0, along1] of edge `e` lying in one strip each. */
function stripSpans(ring: readonly number[], e: Edge): [number, number][] {
  const da = depthOf(ring, ...e.a), db = depthOf(ring, ...e.b);
  const cuts = STRIPS.slice(0, -1).map((s) => s.d1).filter((d) => (d - da) * (d - db) < 0).map((d) => ((d - da) / (db - da)) * e.len);
  const ts = [0, ...cuts.sort((p, q) => p - q), e.len];
  return ts.slice(1).map((t, i) => [ts[i]!, t]);
}

/** 東南角的圓筒塔：下段環帶、深色窗帶、上段環帶、出挑的帽緣、扁圓頂；底下一圈托座（照片東 3、4，南 89–97）。 */
function addDrum(ctx: Ctx, south: Edge): void {
  const c = at(south, DRUM.along, DRUM.out);
  const y0 = DRUM.bottom, y1 = STRIPS[2].levels * FLOOR + DRUM.above, body = y1 - y0;
  const band = ctx.mat(COLOUR.drumBand);
  const glass = ctx.mat(COLOUR.drumGlass, { roughness: 0.35, metalness: 0.2 });
  const seg = 48;
  const ringAt = (r: number, h: number, y: number, m: Material): void => {
    ctx.add(new CylinderGeometry(r, r, h, seg), m).position.set(c[0], y + h / 2, c[1]);
  };
  // Horizontal bands (照片：環帶之間一道道深縫) below the window band.
  for (let k = 0; k < 3; k++) {
    ringAt(DRUM.r, body * 0.12, y0 + k * body * 0.13, band);
    ringAt(DRUM.r - 0.08, body * 0.01, y0 + k * body * 0.13 + body * 0.12, glass);
  }
  ringAt(DRUM.r - 0.12, body * 0.26, y0 + body * 0.39, glass);
  for (let k = 0; k < 12; k++) { // mullions in the window band
    const t = (k / 12) * Math.PI * 2;
    ctx.add(new BoxGeometry(0.16, body * 0.26, 0.16), band).position.set(c[0] + Math.cos(t) * (DRUM.r - 0.06), y0 + body * 0.52, c[1] + Math.sin(t) * (DRUM.r - 0.06));
  }
  ringAt(DRUM.r, body * 0.2, y0 + body * 0.65, band);
  ringAt(DRUM.r - 0.3, body * 0.1, y0 + body * 0.85, glass); // the slim window ring under the lip
  ringAt(DRUM.r + 0.35, body * 0.05, y1 - body * 0.05, band);
  const corbel = ctx.add(new CylinderGeometry(DRUM.r, DRUM.r - 1.1, 0.9, seg), band);
  corbel.position.set(c[0], y0 - 0.45, c[1]);
  const dome = ctx.add(new SphereGeometry(DRUM.r + 0.1, seg, 12, 0, Math.PI * 2, 0, Math.PI / 2), band);
  dome.scale.y = DRUM.capH / (DRUM.r + 0.1);
  dome.position.set(c[0], y1, c[1]);
}

/**
 * 西面主入口（照片西 40–47）：寬台階、平台；三層高的玻璃門廳；上面幾層整塊往外挑（紅磚帶、一排小方窗）；門廊兩側斜開的
 * 牆（下段斜面石材、上段紅磚）、兩根細高方柱。再外側兩個量體（下段斜面石材、上段紅磚，照片西 36–39、48–58）。
 * 西北端部塔的北面：正中一列陽台，兩側每兩層一大片紅磚，底層一樘門（照片北 26–29）。
 */
function addWestEntrance(ctx: Ctx, ring: readonly number[], w: Edge, north: Edge, brick: CanvasTexture, granite: CanvasTexture): void {
  const concrete = ctx.mat(COLOUR.concrete);
  const soffit = ctx.mat(COLOUR.soffit);
  const glass = ctx.mat(COLOUR.glass, { roughness: 0.3, metalness: 0.25 });
  const frame = ctx.mat(COLOUR.frame);
  const paving = ctx.mat(0xb3b0a8, { roughness: 0.95 });
  const dark = ctx.mat(0x23292d, { roughness: 0.4 });
  const { width, depth, soffit: under, column, colInset, splay, centreZ } = PORTAL;
  const outerW = width + 2 * splay;
  // Edge 0 runs south → north: the portal centre is where it crosses z = centreZ.
  const mid = Math.min(Math.max((centreZ - w.a[1]) / w.u[1], outerW / 2 + 7), w.len - outerW / 2 - 7);
  const floor = STAIR.steps * STAIR.rise;
  const top = roofAt(ring, ...at(w, mid, -0.5));

  // Landing and steps.
  {
    const d = depth + STAIR.landing;
    const [x, z] = at(w, mid, d / 2);
    ctx.box(x, z, w.yaw, outerW + 2 * STAIR.spill, floor, d, 0, paving, true);
  }
  for (let s = 0; s < STAIR.steps; s++) {
    const h = floor - (s + 1) * STAIR.rise;
    if (h <= 0.001) break;
    const [x, z] = at(w, mid, depth + STAIR.landing + (s + 0.5) * STAIR.tread);
    ctx.box(x, z, w.yaw, outerW + 2 * STAIR.spill + 2 * (s + 1) * STAIR.tread, h, STAIR.tread, 0, paving, true);
  }

  // Lobby glazing: two tall storeys of dark frames with a mezzanine band.
  {
    const gh = under - floor;
    const [x, z] = at(w, mid, 0.06);
    ctx.box(x, z, w.yaw, width, gh, 0.08, floor, glass);
    for (let k = 0; k <= 8; k++) {
      const [mx, mz] = at(w, mid - width / 2 + (k * width) / 8, 0.12);
      ctx.box(mx, mz, w.yaw, 0.12, gh, 0.1, floor, frame);
    }
    for (const y of [floor + 2.7, floor + FLOOR + 0.2, floor + 2 * FLOOR + 0.2]) {
      const [mx, mz] = at(w, mid, 0.12);
      ctx.box(mx, mz, w.yaw, width, 0.14, 0.1, y, frame);
    }
    const [bx, bz] = at(w, mid, 0.14); // mezzanine slab edge
    ctx.box(bx, bz, w.yaw, width, 0.55, 0.12, floor + FLOOR - 0.35, dark);
  }

  // The upper floors brought forward over the portal: soffit, brick band per floor, a row of small square windows.
  {
    const h = top - under;
    const [x, z] = at(w, mid, depth / 2);
    ctx.box(x, z, w.yaw, outerW, h, depth, under, concrete, true);
    ctx.box(x, z, w.yaw, outerW - 0.1, 0.02, depth - 0.1, under - 0.01, soffit);
    for (let y = under + 0.5; y + FLOOR - 0.6 <= top + 0.01; y += FLOOR) {
      const bh = FLOOR - 1.1;
      const [fx, fz] = at(w, mid, depth + 0.02);
      ctx.box(fx, fz, w.yaw, outerW - 1.0, bh, 0.04, y, tiled(ctx, brick, outerW - 1.0, bh, 1.2, 0.6));
      for (let a = -outerW / 2 + 1.6; a <= outerW / 2 - 1.5; a += 2.2) {
        const [wx, wz] = at(w, mid + a, depth + 0.06);
        ctx.box(wx, wz, w.yaw, 0.9, 0.9, 0.05, y + bh / 2 - 0.35, dark);
      }
    }
  }

  // Splayed walls either side of the glazing (triangles in plan: from the glass line out to the overhang's front corners).
  for (const side of [-1, 1]) {
    const inner = at(w, mid + side * (width / 2), 0);
    const back = at(w, mid + side * (outerW / 2), 0);
    const front = at(w, mid + side * (outerW / 2), depth);
    const tri: Pt[] = side > 0 ? [inner, back, front] : [inner, front, back];
    ctx.add(prism(tri, 0, PYLON.plinth, 1.2), tiled(ctx, granite, 1, 1, 2, 1));
    ctx.add(prism(tri, PYLON.plinth, under, 1.2), tiled(ctx, brick, 1, 1, 1, 0.5));
    const [sx, sz] = at(w, mid + side * (outerW / 2 - splay * 0.35), depth * 0.45);
    ctx.solid(sx, sz, w.yaw, splay * 0.7, under, depth * 0.8, 0);
  }
  for (const side of [-1, 1]) {
    const [x, z] = at(w, mid + side * (width / 2 - colInset), depth - column / 2 - 0.2);
    ctx.box(x, z, w.yaw, column, under - floor, column, floor, concrete, true);
  }

  // Masses either side of the portal.
  for (const side of [-1, 1]) {
    // Clipped to the face's ends; at the SW corner it reaches the chamfer, so the brick and granite run right to the corner
    // instead of leaving a strip of plain wall there (使用者 2026-12-21).
    const lo = Math.max(mid + side * (outerW / 2) + (side < 0 ? -PYLON.width : 0), 0);
    const hi = Math.min(mid + side * (outerW / 2) + (side < 0 ? 0 : PYLON.width), w.len);
    const pylonW = hi - lo, c = (lo + hi) / 2;
    if (pylonW < 1.5) continue;
    const ptop = roofAt(ring, ...at(w, c, -0.5));
    const g0 = at(w, c - pylonW / 2, PYLON.batter), g1 = at(w, c + pylonW / 2, PYLON.batter);
    const t0 = at(w, c - pylonW / 2, 0.02), t1 = at(w, c + pylonW / 2, 0.02);
    ctx.add(quad([[g0[0], 0, g0[1]], [g1[0], 0, g1[1]], [t1[0], PYLON.plinth, t1[1]], [t0[0], PYLON.plinth, t0[1]]], pylonW, PYLON.plinth),
      tiled(ctx, granite, 1, 1, 2.4, 1.2));
    for (const [p, q, b] of [[g0, t0, at(w, c - pylonW / 2, 0)], [g1, t1, at(w, c + pylonW / 2, 0)]] as [Pt, Pt, Pt][]) {
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute([b[0], 0, b[1], p[0], 0, p[1], q[0], PYLON.plinth, q[1]], 3));
      g.setAttribute('uv', new Float32BufferAttribute([0, 0, 0.4, 0, 0, 1.8], 2));
      g.computeVertexNormals();
      ctx.add(g, tiled(ctx, granite, 1, 1, 1, 1));
    }
    {
      const [x, z] = at(w, c, PYLON.batter / 2);
      ctx.solid(x, z, w.yaw, pylonW, 1.6, PYLON.batter, 0);
    }
    const [fx, fz] = at(w, c, 0.06);
    ctx.box(fx, fz, w.yaw, pylonW, ptop - PYLON.plinth, 0.1, PYLON.plinth, tiled(ctx, granite, pylonW, ptop - PYLON.plinth, 2.4, 1.2));
    for (let y = PYLON.plinth + 0.6; y + 2 * FLOOR - 1.2 <= ptop - 0.4; y += 2 * FLOOR) {
      const ph = 2 * FLOOR - 1.2, pw = pylonW - 1.4;
      const [bx, bz] = at(w, c, 0.13);
      ctx.box(bx, bz, w.yaw, pw, ph, 0.04, y, tiled(ctx, brick, pw, ph, 1.2, 0.6));
    }
  }

  // West end tower, north face (edge 1 starts at the NW corner).
  const towerTop = MD_LEVELS * FLOOR;
  const tc = TOWER.width / 2;
  {
    const [gx, gz] = at(north, tc, 0.04);
    ctx.box(gx, gz, north.yaw, TOWER.width, towerTop, 0.06, 0, tiled(ctx, granite, TOWER.width, towerTop, 2.4, 1.2));
    const [dx, dz] = at(north, tc, 0.09); // ground-floor door
    ctx.box(dx, dz, north.yaw, 1.8, 2.5, 0.04, 0, dark);
  }
  for (const a of [TOWER.brickInset, TOWER.width - TOWER.brickInset]) {
    for (let y = FLOOR + 0.4; y + 2 * FLOOR - 0.8 <= towerTop - 0.3; y += 2 * FLOOR) {
      const bh = 2 * FLOOR - 0.8;
      const [bx, bz] = at(north, a, 0.09);
      ctx.box(bx, bz, north.yaw, TOWER.brickW, bh, 0.04, y, tiled(ctx, brick, TOWER.brickW, bh, 1.2, 0.6));
    }
  }
  const railM = ctx.mat(COLOUR.rail, { metalness: 0.3, roughness: 0.5 });
  for (let lv = 1; lv < MD_LEVELS; lv++) {
    const y = lv * FLOOR;
    const [x, z] = at(north, tc, BALCONY.depth / 2);
    ctx.box(x, z, north.yaw, BALCONY.width, BALCONY.slab, BALCONY.depth, y - BALCONY.slab, concrete);
    const [rx, rz] = at(north, tc, BALCONY.depth - 0.04);
    ctx.box(rx, rz, north.yaw, BALCONY.width, BALCONY.rail, 0.05, y, railM);
    for (const s of [-1, 1]) {
      const [sx, sz] = at(north, tc + s * (BALCONY.width / 2 - 0.03), BALCONY.depth / 2);
      ctx.box(sx, sz, north.yaw, 0.05, BALCONY.rail, BALCONY.depth, y, railM);
    }
    const [ix, iz] = at(north, tc, 0.09); // the balcony door behind
    ctx.box(ix, iz, north.yaw, 1.4, 2.3, 0.04, y, dark);
  }
}

/**
 * 南面整排騎樓（照片南 85–97）：管三往北退出來的那條帶子鋪面；一樓深色玻璃牆與直櫺；外緣一排方柱撐著露台樓板，露台外緣
 * 一條花台；外面是坑（下沉廣場、草坪）的段落，柱間加女兒牆與欄杆。
 */
function addSouthArcade(ctx: Ctx, south: Edge, isPit?: (x: number, z: number) => boolean, gaps: [number, number][] = [], noColumns?: [number, number]): void {
  const concrete = ctx.mat(COLOUR.concrete);
  const paving = ctx.mat(0xc9c6bd, { roughness: 0.95 });
  const dark = ctx.mat(0x2a3034, { roughness: 0.35, metalness: 0.2 });
  const frame = ctx.mat(COLOUR.frame);
  const box = ctx.mat(COLOUR.planter);
  const green = ctx.mat(COLOUR.leaves, { roughness: 0.9 });
  const railM = ctx.mat(COLOUR.rail, { metalness: 0.3, roughness: 0.5 });
  const { back, column, every, slab, margin, mullion, parapet } = ARCADE;
  const len = south.len, mid = len / 2;
  const glassH = FLOOR - slab - 0.15;
  // Paving over the strip, and the glazed ground floor with mullions and a transom.
  {
    const [x, z] = at(south, mid, back / 2);
    ctx.box(x, z, south.yaw, len, 0.06, back, 0, paving);
    const [gx, gz] = at(south, mid, 0.04);
    ctx.box(gx, gz, south.yaw, len - 0.2, glassH, 0.05, 0.06, dark);
    for (let a = 0.6; a < len - 0.4; a += mullion) {
      const [mx, mz] = at(south, a, 0.09);
      ctx.box(mx, mz, south.yaw, 0.1, glassH, 0.08, 0.06, frame);
    }
    const [tx, tz] = at(south, mid, 0.09);
    ctx.box(tx, tz, south.yaw, len - 0.2, 0.1, 0.08, 2.4, frame);
  }
  // Terrace slab with a fascia, and the planter along its outer edge.
  {
    const [x, z] = at(south, mid, back / 2 + 0.1);
    ctx.box(x, z, south.yaw, len, slab, back + 0.2, FLOOR - slab, concrete);
    // Outer planter, broken where the outdoor stair lands and where the bridge to MB crosses (`gaps`, along the edge).
    const cuts = [...gaps].sort((p, q) => p[0] - q[0]);
    const runs: [number, number][] = [];
    let from = 0.2;
    for (const [g0, g1] of cuts) { runs.push([from, g0]); from = Math.max(from, g1); }
    runs.push([from, len - 0.2]);
    for (const [p0, p1] of runs) {
      if (p1 - p0 < 0.5) continue;
      const [px, pz] = at(south, (p0 + p1) / 2, back - 0.3);
      ctx.box(px, pz, south.yaw, p1 - p0, 0.65, 0.6, FLOOR, box);
      ctx.box(px, pz, south.yaw, p1 - p0 - 0.1, 0.3, 0.48, FLOOR + 0.65, green);
    }
    for (let a = 1.2; a < len - 1; a += 2.3) { // shrubs breaking the line (照片：花台上一叢叢)
      if (gaps.some(([g0, g1]) => a > g0 - 0.6 && a < g1 + 0.6)) continue;
      const [sx, sz] = at(south, a + ((a * 13) % 1), back - 0.3);
      const m = ctx.add(new SphereGeometry(0.45, 7, 5), green);
      m.position.set(sx, FLOOR + 0.95, sz);
      m.scale.y = 0.7;
    }
  }
  // Columns on the outer edge.
  const n = Math.max(1, Math.round((len - 2 * margin) / every));
  const step = (len - 2 * margin) / n;
  for (let k = 0; k <= n; k++) {
    if (noColumns && margin + k * step > noColumns[0] && margin + k * step < noColumns[1]) continue; // inside the bridge to MB
    const [x, z] = at(south, margin + k * step, back - column / 2);
    ctx.box(x, z, south.yaw, column, FLOOR - slab, column, 0, concrete, true);
  }
  // Parapet and rail between the columns where the ground drops away outside.
  if (isPit) {
    for (let k = 0; k < n; k++) {
      const a0 = margin + k * step + column / 2, a1 = margin + (k + 1) * step - column / 2, am = (a0 + a1) / 2;
      if (!isPit(...at(south, am, back + 0.5))) continue;
      const [x, z] = at(south, am, back - 0.12);
      ctx.box(x, z, south.yaw, a1 - a0, parapet * 0.6, 0.24, 0, concrete, true);
      const [rx, rz] = at(south, am, back - 0.12);
      ctx.box(rx, rz, south.yaw, a1 - a0, 0.05, 0.06, parapet, railM);
      for (let a = a0 + 0.6; a < a1; a += 1.2) {
        const [bx, bz] = at(south, a, back - 0.12);
        ctx.box(bx, bz, south.yaw, 0.04, parapet * 0.4, 0.04, parapet * 0.6, railM);
      }
    }
  }
}

/**
 * 北面牆外的花台（照片北 14–27）：粗面混凝土擋土牆，平面上彎彎曲曲（離牆 `off` 上下擺 `wave`），從西北塔東側起，西端圓弧
 * 收回牆邊，東端接東北角花台；裡面土、葉叢、紫花，兩處淺藍色的採光斜坡往下斜到地下層窗前。
 */
const NORTH = { wave: 0.8, waveLen: 17, slopes: [0.33, 0.6], slopeW: 3.2, endTrim: 6.5, bay: 4.5 };

function addNorthPlanter(ctx: Ctx, north: Edge): void {
  const wallM = ctx.mat(COLOUR.planter);
  const soil = ctx.mat(0x5d4a37, { roughness: 1 });
  const flowers = ctx.mat(COLOUR.flowers, { roughness: 0.9 });
  const leaves = ctx.mat(COLOUR.leaves, { roughness: 0.9 });
  const grass = ctx.mat(0x7f9a4a, { roughness: 0.95 });
  const teal = ctx.mat(0x86c9bf, { roughness: 0.6 });
  const { off, wall: t, height, margin } = PLANTER;
  const a0 = TOWER.width + 0.6, a1 = north.len - margin;
  const R = off + t / 2;
  const offAt = (a: number): number => {
    const k = (a - a0) / (a1 - a0);
    const taper = Math.sin(Math.PI * Math.min(1, Math.max(0, k)));
    return R + NORTH.wave * taper * Math.sin(((a - a0) / NORTH.waveLen) * Math.PI * 2);
  };
  // Wall line.
  const line: [number, number][] = []; // [along, offset]
  for (let a = a0; a < a1; a += 1.0) line.push([a, offAt(a)]);
  line.push([a1, R]);
  for (let i = 0; i + 1 < line.length; i++) {
    const p = at(north, line[i]![0], line[i]![1]), q = at(north, line[i + 1]![0], line[i + 1]![1]);
    span(ctx, p, q, t, height, 0, wallM, true);
    span(ctx, p, q, t + 0.08, 0.08, height, wallM);
  }
  // Rounded west end back to the building.
  {
    const r = R / 2, c = at(north, a0, r);
    const pts: Pt[] = [];
    for (let k = 0; k <= 8; k++) {
      const ang = Math.PI / 2 + (k / 8) * Math.PI; // from the wall line round the west to the facade
      const al = Math.cos(ang) * r, of = Math.sin(ang) * r;
      pts.push(at(north, a0 + al, r + of));
    }
    for (let i = 0; i + 1 < pts.length; i++) {
      span(ctx, pts[i]!, pts[i + 1]!, t, height, 0, wallM, true);
      span(ctx, pts[i]!, pts[i + 1]!, t + 0.08, 0.08, height, wallM);
    }
    const fill: Pt[] = [c, ...pts.slice(0, 9)];
    ctx.add(prism(fill, 0, height - 0.12), soil);
    ctx.add(prism(fill, height - 0.12, height + 0.15), grass);
  }
  // Soil and plants per wall segment, leaving the light-well slopes open.
  const slopeAt = NORTH.slopes.map((k) => a0 + (a1 - a0) * k);
  const inSlope = (a: number): boolean => slopeAt.some((s) => Math.abs(a - s) < NORTH.slopeW / 2);
  for (let i = 0; i + 1 < line.length; i++) {
    const [aa, oa] = line[i]!, [ab, ob] = line[i + 1]!;
    if (inSlope((aa + ab) / 2)) continue;
    const poly: Pt[] = [at(north, aa, 0.05), at(north, ab, 0.05), at(north, ab, ob - t / 2), at(north, aa, oa - t / 2)];
    ctx.add(prism(poly, 0, height - 0.12), soil);
    const grassy = Math.floor(aa / 6) % 3 === 1; // stretches of tall grass between the flowers (照片北 24–27)
    const top: Pt[] = [at(north, aa, 0.25), at(north, ab, 0.25), at(north, ab, ob - t / 2 - 0.1), at(north, aa, oa - t / 2 - 0.1)];
    ctx.add(prism(top, height - 0.12, height + (grassy ? 0.45 : 0.25)), grassy ? grass : leaves);
    if (!grassy) {
      const o = (oa - t / 2) * (0.3 + 0.45 * ((aa * 7.3) % 1));
      const [x, z] = at(north, aa + 0.5, o);
      const m = ctx.add(new SphereGeometry(0.4, 8, 6), flowers);
      m.position.set(x, height + 0.28, z);
      m.scale.y = 0.6;
    }
  }
  // Light-well slopes: teal tiles from the planter top down to the basement windows.
  for (const s of slopeAt) {
    const o = offAt(s) - t / 2;
    const A = at(north, s - NORTH.slopeW / 2, 0.08), B = at(north, s + NORTH.slopeW / 2, 0.08);
    const C = at(north, s + NORTH.slopeW / 2, o), D2 = at(north, s - NORTH.slopeW / 2, o);
    ctx.add(quad([[A[0], 0.15, A[1]], [B[0], 0.15, B[1]], [C[0], height - 0.05, C[1]], [D2[0], height - 0.05, D2[1]]], NORTH.slopeW, o), teal);
    for (const [p, q] of [[A, D2], [B, C]] as [Pt, Pt][]) { // side cheeks
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute([p[0], 0, p[1], q[0], 0, q[1], q[0], height - 0.05, q[1], p[0], 0.15, p[1]], 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      g.computeVertexNormals();
      ctx.add(g, soil);
    }
  }
}

/**
 * 北立面的生活細節（照片北 12–23）：東端一段素灰牆（每層一個小橫窗、一列深凹陽台，沒有紅磚），各層錯落的冷氣室外機、
 * 幾道爬上三四樓的爬藤、柱邊的白色排水管；地面層一扇百葉鐵捲門。
 */
function addNorthFacadeLife(ctx: Ctx, north: Edge, brick: CanvasTexture): void {
  const concrete = ctx.mat(COLOUR.concrete);
  const dark = ctx.mat(0x23292d, { roughness: 0.4 });
  const ac = ctx.mat(0xdcdcd6, { roughness: 0.6 });
  const fan = ctx.mat(0x6b6e70, { roughness: 0.5 });
  const pipe = ctx.mat(0x8f8d88, { roughness: 0.55 }); // the facade's grey
  const railM = ctx.mat(COLOUR.rail, { metalness: 0.3, roughness: 0.5 });
  const top = MD_LEVELS * FLOOR;
  const out = 0.46; // in front of the facade style's fins
  // East end bay: plain grey, small windows, a column of deep balconies.
  {
    const w = NORTH.endTrim, a = north.len - w / 2;
    const [x, z] = at(north, a, out);
    ctx.box(x, z, north.yaw, w, top + 0.9, 0.1, 0, concrete);
    for (let lv = 0; lv < MD_LEVELS; lv++) {
      const y = lv * FLOOR;
      const [wx, wz] = at(north, north.len - 1.6, out + 0.06);
      ctx.box(wx, wz, north.yaw, 1.4, 0.7, 0.03, y + 1.5, dark);
      if (lv === 0) continue;
      const [bx, bz] = at(north, north.len - w + 1.6, out + 0.06);
      ctx.box(bx, bz, north.yaw, 2.0, FLOOR - 0.5, 0.03, y + 0.1, dark); // the recess
      const [rx, rz] = at(north, north.len - w + 1.6, out + 0.12);
      ctx.box(rx, rz, north.yaw, 2.0, 0.05, 0.05, y + 1.0, railM);
      for (let k = -2; k <= 2; k++) {
        const [px, pz] = at(north, north.len - w + 1.6 + k * 0.45, out + 0.12);
        ctx.box(px, pz, north.yaw, 0.03, 1.0, 0.03, y, railM);
      }
      ctx.box(...at(north, north.len - w + 3.8, out + 0.06), north.yaw, 1.0, 0.6, 0.03, y + 1.6, dark);
    }
  }
  // Red brick spandrel band under each floor's windows (照片北 13、20), between the end towers.
  {
    const b0 = TOWER.width, b1 = north.len - NORTH.endTrim, len = b1 - b0;
    const red = tiled(ctx, brick, len, 0.75, 1.2, 0.6);
    for (let lv = 1; lv < MD_LEVELS; lv++) {
      const [x, z] = at(north, (b0 + b1) / 2, 0.06);
      ctx.box(x, z, north.yaw, len, 0.75, 0.08, lv * FLOOR + 0.35, red);
    }
  }
  // Air conditioners: scattered, more on the lower floors.
  const hash = (i: number): number => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const a0 = TOWER.width + 0.8, a1 = north.len - NORTH.endTrim - 0.6;
  let idx = 0;
  for (let a = a0; a < a1; a += NORTH.bay / 2) {
    for (let lv = 0; lv < MD_LEVELS - 1; lv++, idx++) {
      if (hash(idx) > 0.5 - lv * 0.07) continue;
      const y = lv * FLOOR + (lv === 0 ? 1.2 : 0.35);
      const [x, z] = at(north, a + 0.6, out + 0.15);
      ctx.box(x, z, north.yaw, 0.82, 0.58, 0.3, y, ac);
      const [fx, fz] = at(north, a + 0.48, out + 0.31);
      ctx.box(fx, fz, north.yaw, 0.42, 0.42, 0.02, y + 0.08, fan);
      if (hash(idx + 999) < 0.35) { // a second unit stacked beside it
        const [sx, sz] = at(north, a + 1.5, out + 0.15);
        ctx.box(sx, sz, north.yaw, 0.82, 0.58, 0.3, y, ac);
      }
    }
  }
  // Downpipes beside some piers: close to the wall, held by a bracket each floor, stopping under the roof edge (white pipes
  // half a metre out read as loose wires from a distance).
  for (const k of [0.2, 0.55, 0.83]) {
    const a = a0 + (a1 - a0) * k + 0.25;
    const [x, z] = at(north, a, 0.2);
    const p = ctx.add(new CylinderGeometry(0.07, 0.07, top - 0.6, 6), pipe);
    p.position.set(x, (top - 0.6) / 2, z);
    for (let y = FLOOR - 0.4; y < top - 0.6; y += FLOOR) {
      const [bx, bz] = at(north, a, 0.1);
      ctx.box(bx, bz, north.yaw, 0.18, 0.06, 0.22, y, pipe);
    }
  }
  // Roller door at ground level (照片北 20).
  {
    const a = a0 + (a1 - a0) * 0.42;
    const [x, z] = at(north, a, out + 0.04);
    ctx.box(x, z, north.yaw, 2.4, 2.6, 0.04, 0, ctx.mat(0x8a7a66, { roughness: 0.7 }));
    for (let y = 0.15; y < 2.6; y += 0.18) ctx.box(x, z, north.yaw, 2.4, 0.03, 0.07, y, ctx.mat(0x6c5f50));
  }
}

/**
 * 北側地面（照片北 14–31）：花台外一條沿著牆彎的步道，接到東側步道，路邊矮柱燈；西北塔前一片紅磚前庭、兩階台階上到塔門，
 * 門旁淺綠色玻璃板，前庭裡兩個矮牆圍起的草花池（照片北 28–31）。
 */
function addNorthGrounds(ctx: Ctx, north: Edge): void {
  const pathM = ctx.mat(0xbdb9ae, { roughness: 0.95 });
  const pole = ctx.mat(0x3b3e40, { roughness: 0.5, metalness: 0.4 });
  const lamp = ctx.mat(0xfff1c8, { emissive: 0xffe2a0, emissiveIntensity: 0.6 });
  const brickPave = ctx.mat(0x9a5a48, { roughness: 0.95 });
  const lowWall = ctx.mat(0xc9b8a0, { roughness: 0.9 });
  const grass = ctx.mat(0x6f8f42, { roughness: 0.95 });
  const paving = ctx.mat(0xb3b0a8, { roughness: 0.95 });
  const glassG = ctx.mat(0x8fb8a8, { roughness: 0.25, metalness: 0.1 });
  const P = EAST.path;
  // Path: from the north-west forecourt east to where the east path begins (len - 12).
  const pts: Pt[] = [];
  for (let a = TOWER.width - 1; a <= north.len - 12 + 0.01; a += 2) {
    const k = (a - TOWER.width) / (north.len - 12 - TOWER.width);
    pts.push(at(north, a, P + 0.5 * Math.sin(Math.min(1, Math.max(0, k)) * Math.PI * 3)));
  }
  pts.push(at(north, north.len - 12, P));
  for (let i = 0; i + 1 < pts.length; i++) span(ctx, pts[i]!, pts[i + 1]!, EAST.pathW, 0.05, 0, pathM);
  for (let i = 0; i < pts.length; i += 3) {
    const p = pts[i]!, o = north.n;
    const bx = p[0] - o[0] * (EAST.pathW / 2 + 0.3), bz = p[1] - o[1] * (EAST.pathW / 2 + 0.3);
    const b = ctx.add(new CylinderGeometry(0.11, 0.12, 0.75, 10), pole);
    b.position.set(bx, 0.375, bz);
    const l = ctx.add(new CylinderGeometry(0.1, 0.1, 0.12, 10), lamp, false);
    l.position.set(bx, 0.62, bz);
  }
  // Forecourt in front of the north-west tower.
  {
    const [x, z] = at(north, TOWER.width / 2, P / 2);
    ctx.box(x, z, north.yaw, TOWER.width + 1.2, 0.04, P, 0, brickPave);
    const tc = TOWER.width / 2;
    for (let s = 0; s < 2; s++) {
      const [sx, sz] = at(north, tc, 0.6 + (1 - s) * 0.35);
      ctx.box(sx, sz, north.yaw, 3.2 - s * 0.4, 0.15 * (s + 1), 1.2 - s * 0.35, 0, paving, true);
    }
    const [gx, gz] = at(north, tc + 1.6, 0.5);
    ctx.box(gx, gz, north.yaw, 1.1, 2.4, 0.04, 0.3, glassG);
    for (const [c0, c1] of [[0.4, 2.6], [5.0, 7.2]] as const) {
      const o0 = 2.3, o1 = 4.2;
      const corners: Pt[] = [at(north, c0, o0), at(north, c1, o0), at(north, c1, o1), at(north, c0, o1)];
      for (let i = 0; i < 4; i++) span(ctx, corners[i]!, corners[(i + 1) % 4]!, 0.22, 0.7, 0, lowWall, true);
      const [px, pz] = at(north, (c0 + c1) / 2, (o0 + o1) / 2);
      ctx.box(px, pz, north.yaw, c1 - c0 - 0.3, 0.55, o1 - o0 - 0.3, 0, grass);
    }
  }
}

/**
 * 每階露台外緣一排花台（衛星圖一條條白點、截圖 88、97 的女兒牆綠帶）：北條、中條屋頂的南緣，南條沿南牆。
 * 每條的南緣是一段平行北牆的線，切過外框取最長那段。
 */
function addTerracePlanters(ctx: Ctx, ring: readonly number[], north: Edge, south: Edge): void {
  const box = ctx.mat(COLOUR.planter);
  const green = ctx.mat(COLOUR.leaves, { roughness: 0.9 });
  const { width, height, inset } = TERRACE_PLANTER;
  const run = (a: Pt, b: Pt, y: number, outward: Pt): void => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 3) return;
    const u: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    // Each end pulled in until the planter's corners are over this roof (a slanted end wall or a lower roof beside it
    // left one hanging in the air at the east end: 使用者 2026-12-21).
    const onRoof = (t: number): boolean => [0.05, inset + width + 0.1].every((o) => {
      const x = a[0] + u[0] * t - outward[0] * o, z = a[1] + u[1] * t - outward[1] * o;
      return inRing(ring, x, z) && roofAt(ring, x, z) >= y - 0.05;
    });
    let t0 = 0.5, t1 = L - 0.5;
    while (t0 < t1 && !onRoof(t0)) t0 += 0.25;
    while (t1 > t0 && !onRoof(t1)) t1 -= 0.25;
    const len = t1 - t0;
    if (len < 2) return;
    const yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    const tm = (t0 + t1) / 2;
    const x = a[0] + u[0] * tm - outward[0] * (inset + width / 2), z = a[1] + u[1] * tm - outward[1] * (inset + width / 2);
    ctx.box(x, z, yaw, len, height, width, y, box);
    ctx.box(x, z, yaw, len - 0.1, 0.25, width - 0.12, y + height, green);
  };
  // Lines at the strip boundaries (depth d1 of the north and middle strips), on the roof of the strip north of them.
  for (const s of STRIPS.slice(0, 2)) {
    const pts: Pt[] = [];
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length;
      const p: Pt = [ring[i]!, ring[i + 1]!], q: Pt = [ring[j]!, ring[j + 1]!];
      const fp = depthOf(ring, ...p) - s.d1, fq = depthOf(ring, ...q) - s.d1;
      if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); pts.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
    pts.sort((p, q) => (p[0] - q[0]) * north.u[0] + (p[1] - q[1]) * north.u[1]);
    if (pts.length >= 2) run(pts[0]!, pts[pts.length - 1]!, s.levels * FLOOR, [-north.n[0], -north.n[1]]);
  }
  run(south.a, south.b, STRIPS[2].levels * FLOOR, south.n);
}

/** `isPit`: the courtyard's cut-open ground (下沉廣場、草坪), where the arcade's outer edge needs a parapet. */
// ---------------------------------------------------------------- east side (照片東 0–11)
/** 東側騎樓：凸起平台、花崗石方柱、梁架與玻璃天窗；凹口那面（邊 3）外側一道坡道，外緣斜面石材矮牆。 */
const EAST = {
  deck: 0.45, depth: 3.0, column: 0.75, beamY: 4.6, beam: 0.6, ramp: 1.3, rampRun: 4.5, parapet: 0.9, wall: 0.28,
  path: 5.9, pathW: 1.8, bollardEvery: 6.5,
};

/** Box spanning world points a → b (centre line), `w` across, bottom at `y0`. */
function span(ctx: Ctx, a: Pt, b: Pt, w: number, h: number, y0: number, m: Material, collide = false): Mesh {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  return ctx.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, yaw, len, h, w, y0, m, collide);
}

/** Closed solid from four bottom corners at y0 to four top corners at y1 (same winding). */
function frustum(bot: readonly Pt[], top: readonly Pt[], y0: number, y1: number, tile = 1.2): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, k = pos.length / 3;
    const w = Math.hypot(bot[j]![0] - bot[i]![0], bot[j]![1] - bot[i]![1]);
    pos.push(bot[i]![0], y0, bot[i]![1], bot[j]![0], y0, bot[j]![1], top[j]![0], y1, top[j]![1], top[i]![0], y1, top[i]![1]);
    uv.push(0, 0, w / tile, 0, w / tile, (y1 - y0) / tile, 0, (y1 - y0) / tile);
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const k = pos.length / 3;
  for (const p of top) { pos.push(p[0], y1, p[1]); uv.push(0, 0); }
  idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * 東側騎樓（照片東 0–4）：凹口兩面（邊 3、4）外一條比地面高三階的平台，花崗石方柱、牆到柱之間的梁、梁間玻璃天窗；
 * 邊 3 外側一道坡道從東北端升到平台高，外緣斜面石材矮牆（頂面跟著坡道斜）；邊 4 外緣矮牆、南端三階下到南面騎樓；
 * 東南角一根斜撐石柱。
 */
function addEastArcade(ctx: Ctx, notch: Edge, east: Edge, granite: CanvasTexture): void {
  const g = tiled(ctx, granite, 1, 1, 1.6, 0.8);
  const paving = ctx.mat(0xc2bfb6, { roughness: 0.95 });
  const glass = ctx.mat(0x9fc4cf, { roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.55 });
  const railM = ctx.mat(COLOUR.rail, { metalness: 0.4, roughness: 0.45 });
  const { deck, depth, column, beamY, beam, ramp, rampRun, parapet, wall } = EAST;
  for (const e of [notch, east]) {
    // Deck.
    const [x, z] = at(e, e.len / 2, depth / 2);
    ctx.box(x, z, e.yaw, e.len, deck, depth, 0, paving, true);
    // Columns on the outer edge, beams from the wall to each column, an edge beam, glass between the beams.
    const n = Math.max(1, Math.round(e.len / 3.6));
    for (let k = 0; k <= n; k++) {
      const a = 0.4 + (k * (e.len - 0.8)) / n;
      const [cx, cz] = at(e, a, depth - column / 2);
      ctx.box(cx, cz, e.yaw, column, beamY - deck, column, deck, g, true);
      for (const y of [deck + 1.0, deck + 1.12, deck + 2.4]) { // grooves round the columns (照片)
        ctx.box(cx, cz, e.yaw, column + 0.02, 0.05, column + 0.02, y, ctx.mat(0x6d6c68));
      }
      const [bx, bz] = at(e, a, depth / 2);
      ctx.box(bx, bz, e.yaw, 0.4, beam, depth, beamY, g);
    }
    const [ex, ez] = at(e, e.len / 2, depth - column / 2);
    ctx.box(ex, ez, e.yaw, e.len, beam, column, beamY, g);
    const [wx, wz] = at(e, e.len / 2, 0.2);
    ctx.box(wx, wz, e.yaw, e.len, beam, 0.4, beamY, g);
    const [gx, gz] = at(e, e.len / 2, depth / 2);
    ctx.box(gx, gz, e.yaw, e.len - 0.6, 0.04, depth - 1.0, beamY + beam - 0.08, glass);
    // Railing along the deck edge between the columns.
    const [rx, rz] = at(e, e.len / 2, depth - 0.1);
    ctx.box(rx, rz, e.yaw, e.len - 0.6, 0.05, 0.05, deck + 0.95, railM);
  }
  // The ramp outside the notch face, rising from its north-east end; parapet outside it, top following the ramp.
  {
    const steps = 6;
    for (let s = 0; s < steps; s++) {
      const a0 = 0.3 + (s * rampRun) / steps;
      const h = ((s + 1) / steps) * deck;
      const [x, z] = at(notch, a0 + rampRun / steps / 2, depth + ramp / 2);
      ctx.box(x, z, notch.yaw, rampRun / steps + 0.02, h, ramp, 0, paving, true);
    }
    const [lx, lz] = at(notch, (0.3 + rampRun + notch.len) / 2, depth + ramp / 2);
    ctx.box(lx, lz, notch.yaw, notch.len - 0.3 - rampRun, deck, ramp, 0, paving, true);
    // Parapet: battered granite wall, top sloping with the ramp then level.
    const out = depth + ramp + wall / 2;
    const a0: Pt = at(notch, 0.3, out), a1: Pt = at(notch, 0.3 + rampRun, out), a2: Pt = at(notch, notch.len, out);
    const quadWall = (p: Pt, q: Pt, hp: number, hq: number): void => {
      const n = notch.n, t = wall / 2, b = 0.25; // batter outwards at the foot
      const P0: Pt = [p[0] + n[0] * (t + b), p[1] + n[1] * (t + b)], Q0: Pt = [q[0] + n[0] * (t + b), q[1] + n[1] * (t + b)];
      const P1: Pt = [p[0] - n[0] * t, p[1] - n[1] * t], Q1: Pt = [q[0] - n[0] * t, q[1] - n[1] * t];
      const P2: Pt = [p[0] + n[0] * t, p[1] + n[1] * t], Q2: Pt = [q[0] + n[0] * t, q[1] + n[1] * t];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      // outer battered face, inner face, top
      ctx.add(quad([[P0[0], 0, P0[1]], [Q0[0], 0, Q0[1]], [Q2[0], hq, Q2[1]], [P2[0], hp, P2[1]]], len / 1.6, Math.max(hp, hq) / 0.8), g);
      ctx.add(quad([[Q1[0], 0, Q1[1]], [P1[0], 0, P1[1]], [P1[0], hp, P1[1]], [Q1[0], hq, Q1[1]]], len / 1.6, Math.max(hp, hq) / 0.8), g);
      ctx.add(quad([[P1[0], hp, P1[1]], [P2[0], hp, P2[1]], [Q2[0], hq, Q2[1]], [Q1[0], hq, Q1[1]]], len / 1.6, 0.3), g);
      const m = notch.yaw;
      const c: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      ctx.solid(c[0], c[1], m, len, Math.max(hp, hq), wall, 0);
    };
    quadWall(a0, a1, parapet * 0.6, deck + parapet);
    quadWall(a1, a2, deck + parapet, deck + parapet);
    // Ramp handrail.
    const r0 = at(notch, 0.3, depth + 0.1), r1 = at(notch, 0.3 + rampRun, depth + 0.1);
    const hr = new BufferGeometry();
    hr.setAttribute('position', new Float32BufferAttribute([r0[0], 0.9, r0[1], r1[0], deck + 0.9, r1[1], r1[0], deck + 0.95, r1[1], r0[0], 0.95, r0[1]], 3));
    hr.setIndex([0, 1, 2, 0, 2, 3]);
    hr.computeVertexNormals();
    ctx.add(hr, railM);
  }
  // Low granite wall along the east face's outer edge; three steps at its south end down to the south arcade.
  {
    const [x, z] = at(east, east.len / 2 - 0.5, depth + wall / 2);
    ctx.box(x, z, east.yaw, east.len - 1.0, deck + parapet, wall, 0, g, true);
    for (let s = 0; s < 3; s++) {
      const h = deck - (s + 1) * 0.15;
      if (h <= 0.001) break;
      const [sx, sz] = at(east, east.len + 0.2 + s * 0.35, depth / 2);
      ctx.box(sx, sz, east.yaw, 0.35, h, depth, 0, paving, true);
    }
  }
  // Raking granite strut at the south-east corner (照片東 4): from the ground outside up under the edge beam.
  {
    const foot = at(east, east.len - 0.4, depth + 1.6), head = at(east, east.len - 0.4, depth - 0.4);
    const h = beamY, run = Math.hypot(head[0] - foot[0], head[1] - foot[1]);
    const len = Math.hypot(h, run);
    const m = ctx.box((foot[0] + head[0]) / 2, (foot[1] + head[1]) / 2, east.yaw, 0.7, len, 0.7, h / 2 - len / 2, g);
    m.rotation.order = 'YXZ';
    m.rotation.x = Math.atan2(run, h); // lean the top inwards (local +z is outwards)
  }
}

/**
 * 東端的大斜柱與層層退縮的陽台（照片東 3、4）：凹口東北角一根從牆腳斜到屋頂的花崗石斜柱；凹口兩面每層一個陽台，
 * 越高越淺，實心女兒牆、後面紅磚牆與深色門窗。
 */
function addEastTowerDetails(ctx: Ctx, ring: readonly number[], notch: Edge, east: Edge, granite: CanvasTexture, brick: CanvasTexture): void {
  const g = tiled(ctx, granite, 1, 1, 1, 1);
  const concrete = ctx.mat(COLOUR.concrete);
  const dark = ctx.mat(0x23292d, { roughness: 0.4 });
  // The big raking pier at vertex 3 (notch.a), up to the roof there.
  {
    const roof = roofAt(ring, ...at(notch, 0.5, -0.5));
    const v = notch.a, u = notch.u, n = notch.n;
    const P = (a: number, o: number): Pt => [v[0] + u[0] * a + n[0] * o, v[1] + u[1] * a + n[1] * o];
    const bot = [P(-0.4, -0.6), P(1.6, -0.6), P(1.6, 2.4), P(-0.4, 2.4)];
    const top = [P(-0.2, -0.6), P(1.2, -0.6), P(1.2, 0.5), P(-0.2, 0.5)];
    ctx.add(frustum(bot, top, 0, roof + 0.3), g);
    const [sx, sz] = at(notch, 0.6, 1.0);
    ctx.solid(sx, sz, notch.yaw, 2.0, 3.0, 2.6, 0);
  }
  // Stepped balconies from the second floor up.
  for (const e of [notch, east]) {
    const mid = e.len / 2 + (e === notch ? 0.8 : 0);
    const w = Math.min(4.6, e.len - 2.6);
    const roof = roofAt(ring, ...at(e, mid, -0.5));
    let depthB = 1.7;
    for (let lv = 2; (lv + 1) * FLOOR <= roof + 0.01; lv++, depthB = Math.max(0.7, depthB - 0.45)) {
      const y = lv * FLOOR;
      const [bx, bz] = at(e, mid, 0.05);
      ctx.box(bx, bz, e.yaw, w - 0.4, FLOOR - 0.9, 0.06, y + 0.1, tiled(ctx, brick, w - 0.4, FLOOR - 0.9, 1.2, 0.6));
      const [dx, dz] = at(e, mid, 0.1);
      ctx.box(dx, dz, e.yaw, 1.5, 2.3, 0.04, y + 0.1, dark);
      const [sx, sz] = at(e, mid, depthB / 2);
      ctx.box(sx, sz, e.yaw, w, 0.25, depthB, y - 0.25, concrete);
      const [px, pz] = at(e, mid, depthB - 0.1);
      ctx.box(px, pz, e.yaw, w, 1.0, 0.2, y, concrete);
      for (const s of [-1, 1]) {
        const [qx, qz] = at(e, mid + s * (w / 2 - 0.1), depthB / 2);
        ctx.box(qx, qz, e.yaw, 0.2, 1.0, depthB, y, concrete);
      }
    }
  }
}

/** 斜面灰磚牆（邊 2）上幾道細長小窗、頂緣一條植栽（照片東 5–10）。 */
function addProwDetails(ctx: Ctx, ring: readonly number[], prow: Edge): void {
  const dark = ctx.mat(0x23292d, { roughness: 0.4 });
  const green = ctx.mat(COLOUR.leaves, { roughness: 0.9 });
  const roof = roofAt(ring, ...at(prow, prow.len / 2, -0.5));
  const slope = TILE_SKIN.batter / roof; // horizontal offset per metre of height
  for (const [a, y] of [[prow.len * 0.3, roof - 3.2], [prow.len * 0.55, roof - 3.2], [prow.len * 0.8, roof * 0.45]] as const) {
    const out = TILE_SKIN.batter * (1 - (y + 0.9) / roof) + 0.04;
    const [x, z] = at(prow, a, out);
    const m = ctx.box(x, z, prow.yaw, 0.45, 1.8, 0.04, y, dark);
    m.rotation.order = 'YXZ';
    m.rotation.x = -Math.atan(slope);
  }
  // On the roof inside the edge; each end pulled in until the strip's corners (plus 0.4 m) are inside the outline, so the
  // north end no longer pokes out over the corner with the north wall (使用者 2026-12-21).
  const ok = (t: number): boolean => [-0.3, -1.1].every((o) => [t - 0.4, t, t + 0.4].every((tt) => inRing(ring, ...at(prow, tt, o)) && roofAt(ring, ...at(prow, tt, o)) >= roof - 0.05));
  let t0 = 0.3, t1 = prow.len - 0.3;
  while (t0 < t1 && !ok(t0)) t0 += 0.2;
  while (t1 > t0 && !ok(t1)) t1 -= 0.2;
  if (t1 - t0 > 2) {
    const [gx, gz] = at(prow, (t0 + t1) / 2, -0.7);
    ctx.box(gx, gz, prow.yaw, t1 - t0, 0.5, 0.6, roof, green);
  }
}

/**
 * 東北角花台（照片東 8、11、北 14–17）：北面花台的牆從東端繞過東北角、沿斜面灰磚牆往南；外面一條弧形步道沿著管三東側
 * 一路到東南騎樓外，路邊矮柱燈；草地上幾棵南洋杉、兩張長椅（照片東 5）。
 */
function addEastGrounds(ctx: Ctx, north: Edge, prow: Edge, notch: Edge, east: Edge): void {
  const wallM = ctx.mat(COLOUR.planter);
  const soil = ctx.mat(0x5d4a37, { roughness: 1 });
  const leaves = ctx.mat(COLOUR.leaves, { roughness: 0.9 });
  const flowers = ctx.mat(COLOUR.flowers, { roughness: 0.9 });
  const pathM = ctx.mat(0xbdb9ae, { roughness: 0.95 });
  const pole = ctx.mat(0x3b3e40, { roughness: 0.5, metalness: 0.4 });
  const lamp = ctx.mat(0xfff1c8, { emissive: 0xffe2a0, emissiveIntensity: 0.6 });
  const { off, wall: t, height } = PLANTER;
  // Planter wall: north wall's east end → arc round the north-east corner → along the prow foot.
  const c = north.b; // the north-east corner
  const a0 = Math.atan2(north.n[1], north.n[0]), a1 = Math.atan2(prow.n[1], prow.n[0]);
  let da = a1 - a0;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  const R = off + t / 2;
  const chain: Pt[] = [at(north, north.len - PLANTER.margin, R)];
  for (let k = 0; k <= 8; k++) {
    const a = a0 + (da * k) / 8;
    chain.push([c[0] + Math.cos(a) * R, c[1] + Math.sin(a) * R]);
  }
  const prowRun = prow.len * 0.75;
  chain.push(at(prow, prowRun, R));
  for (let i = 0; i + 1 < chain.length; i++) {
    span(ctx, chain[i]!, chain[i + 1]!, t, height, 0, wallM, true);
    span(ctx, chain[i]!, chain[i + 1]!, t + 0.08, 0.08, height, wallM);
  }
  { // end return wall back to the prow foot
    const p = at(prow, prowRun, R), q = at(prow, prowRun, TILE_SKIN.batter);
    span(ctx, p, q, t, height, 0, wallM, true);
  }
  // Soil, leaves and flowers inside it (along the prow: between the battered foot and the wall).
  {
    const inner = TILE_SKIN.batter + 0.1, o = (inner + off) / 2;
    span(ctx, at(prow, 0, o), at(prow, prowRun, o), off - inner, height - 0.12, 0, soil);
    span(ctx, at(prow, 0, o), at(prow, prowRun, o), off - inner - 0.2, 0.35, height - 0.12, leaves);
    for (let a = 0.6; a < prowRun - 0.4; a += 1.2) {
      const [x, z] = at(prow, a, inner + (off - inner) * (0.3 + 0.4 * ((a * 7) % 1)));
      const m = ctx.add(new SphereGeometry(0.42, 8, 6), flowers);
      m.position.set(x, height + 0.25, z);
      m.scale.y = 0.6;
    }
    // Corner fill between the north planter and the prow planter.
    const ring8: Pt[] = [c];
    for (let k = 0; k <= 8; k++) {
      const a = a0 + (da * k) / 8;
      ring8.push([c[0] + Math.cos(a) * (off - 0.05), c[1] + Math.sin(a) * (off - 0.05)]);
    }
    ctx.add(prism(ring8, 0, height - 0.12), soil);
    ctx.add(prism(ring8, height - 0.12, height + 0.23), leaves);
  }
  // Footpath round the east side: from the north path, round the corner, past the prow, the notch and the east face.
  const P = EAST.path;
  const pts: Pt[] = [at(north, north.len - 12, P)];
  for (let k = 0; k <= 8; k++) {
    const a = a0 + (da * k) / 8;
    pts.push([c[0] + Math.cos(a) * P, c[1] + Math.sin(a) * P]);
  }
  // Along the notch the path keeps a strip of lawn off the ramp's wall like the other runs (使用者 2026-12-21: 往外挪);
  // along the east face it stays where it was.
  const eastOff = EAST.depth + EAST.ramp + EAST.wall + 0.3 + EAST.pathW / 2;
  const notchOff = eastOff + 1.3;
  const tail: Pt[] = [at(notch, 0, notchOff)];
  {
    const p = at(notch, 0, notchOff), q = at(east, 0, eastOff);
    const det = notch.u[0] * -east.u[1] - notch.u[1] * -east.u[0];
    if (Math.abs(det) < 1e-6) tail.push(q);
    else {
      const t = ((q[0] - p[0]) * -east.u[1] - (q[1] - p[1]) * -east.u[0]) / det;
      tail.push([p[0] + notch.u[0] * t, p[1] + notch.u[1] * t]);
    }
  }
  tail.push(at(east, east.len, eastOff));
  const prowEnd = at(prow, prow.len, P);
  pts.push(prowEnd, ...tail, at(east, east.len + 3.5, eastOff));
  for (let i = 0; i + 1 < pts.length; i++) {
    span(ctx, pts[i]!, pts[i + 1]!, EAST.pathW, 0.05, 0, pathM);
    // round joint so the corners close
    const j = ctx.add(new CylinderGeometry(EAST.pathW / 2, EAST.pathW / 2, 0.05, 12), pathM);
    j.position.set(pts[i + 1]![0], 0.025, pts[i + 1]![1]);
  }
  // Bollard lights along the path's outer side.
  let run = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = pts[i]!, q = pts[i + 1]!, len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const ux = (q[0] - p[0]) / len, uz = (q[1] - p[1]) / len;
    // outward = to the right of the walking direction (path runs clockwise round the building)
    const ox = -uz, oz = ux;
    for (let s = (EAST.bollardEvery - (run % EAST.bollardEvery)) % EAST.bollardEvery; s < len; s += EAST.bollardEvery) {
      const x = p[0] + ux * s + ox * (EAST.pathW / 2 + 0.3), z = p[1] + uz * s + oz * (EAST.pathW / 2 + 0.3);
      const b = ctx.add(new CylinderGeometry(0.11, 0.12, 0.75, 10), pole);
      b.position.set(x, 0.375, z);
      const l = ctx.add(new CylinderGeometry(0.1, 0.1, 0.12, 10), lamp, false);
      l.position.set(x, 0.62, z);
    }
    run += len;
  }
  // Norfolk pines and benches on the lawn east of the path.
  const trunk = ctx.mat(0x5b4636, { roughness: 1 });
  const needles = ctx.mat(0x2f5a2e, { roughness: 0.95 });
  const pines: [Edge, number, number][] = [[prow, prow.len * 0.25, P + 4.5], [prow, prow.len * 0.8, P + 6.5], [notch, notch.len * 0.5, notchOff + 5.5], [north, north.len - 18, P + 5]];
  for (const [e, a, o] of pines) {
    const [x, z] = at(e, a, o);
    const tr = ctx.add(new CylinderGeometry(0.18, 0.26, 11, 8), trunk);
    tr.position.set(x, 5.5, z);
    for (let k = 0; k < 6; k++) { // tiers of horizontal branches, smaller towards the top
      const r = 2.4 - k * 0.33, y = 3.2 + k * 1.45;
      const tier = ctx.add(new CylinderGeometry(r * 0.25, r, 0.9, 9), needles);
      tier.position.set(x, y, z);
    }
    const tip = ctx.add(new CylinderGeometry(0, 0.5, 1.6, 8), needles);
    tip.position.set(x, 11.6, z);
    ctx.solid(x, z, 0, 0.5, 3, 0.5, 0);
  }
  const wood = ctx.mat(0x8a6a4a, { roughness: 0.85 });
  for (const [e, a] of [[prow, prow.len * 0.5], [notch, notch.len * 0.2]] as [Edge, number][]) {
    const o = (e === prow ? P : notchOff) + EAST.pathW / 2 + 1.2;
    const [x, z] = at(e, a, o);
    ctx.box(x, z, e.yaw, 1.8, 0.08, 0.45, 0.42, wood);
    for (const s of [-1, 1]) {
      const [lx, lz] = at(e, a + s * 0.75, o);
      ctx.box(lx, lz, e.yaw, 0.1, 0.42, 0.45, 0, pole);
    }
  }
}

// ---------------------------------------------------------------- west side (照片西 32–58)
const WEST = { rampRun: 7.5, rampIn: PYLON.batter + 0.15, rampW: 1.7, wall: 0.3, rail: 0.9, court: 6.5, lampEvery: 9, hedge: 2.4 };

/** Along edge 0 where the portal centre sits (same rule as addWestEntrance). */
function portalMid(w: Edge): number {
  const outerW = PORTAL.width + 2 * PORTAL.splay;
  return Math.min(Math.max((PORTAL.centreZ - w.a[1]) / w.u[1], outerW / 2 + 7), w.len - outerW / 2 - 7);
}

/** A wall `t` thick on the centre line p → q whose top runs from hp to hq (both faces and the top). */
function slopedWall(ctx: Ctx, p: Pt, q: Pt, n: Pt, t: number, hp: number, hq: number, m: Material, collide = true): void {
  const o = (s: Pt, k: number): Pt => [s[0] + n[0] * k, s[1] + n[1] * k];
  const P0 = o(p, t / 2), Q0 = o(q, t / 2), P1 = o(p, -t / 2), Q1 = o(q, -t / 2);
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]), H = Math.max(hp, hq);
  ctx.add(quad([[P0[0], 0, P0[1]], [Q0[0], 0, Q0[1]], [Q0[0], hq, Q0[1]], [P0[0], hp, P0[1]]], len / 1.6, H / 0.8), m);
  ctx.add(quad([[Q1[0], 0, Q1[1]], [P1[0], 0, P1[1]], [P1[0], hp, P1[1]], [Q1[0], hq, Q1[1]]], len / 1.6, H / 0.8), m);
  ctx.add(quad([[P1[0], hp, P1[1]], [P0[0], hp, P0[1]], [Q0[0], hq, Q0[1]], [Q1[0], hq, Q1[1]]], len / 1.6, 0.3), m);
  if (collide) {
    const c: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    ctx.solid(c[0], c[1], -Math.atan2(q[1] - p[1], q[0] - p[0]), len, H, t, 0);
  }
}

/**
 * 西面入口南側的無障礙坡道（照片西 51、55、57）：從大台階的平台貼著南側石牆往南降到地面；外側斜頂花崗石女兒牆，
 * 牆頂一道扶手，牆外一排半圓鐵環；坡道底一個矮牆圍起的灌木花台。
 */
function addWestRamp(ctx: Ctx, w: Edge, granite: CanvasTexture): void {
  const g = tiled(ctx, granite, 1, 1, 1.6, 0.8);
  const paving = ctx.mat(0x9c978d, { roughness: 0.95 });
  const railM = ctx.mat(COLOUR.rail, { metalness: 0.45, roughness: 0.4 });
  const wallM = ctx.mat(COLOUR.planter);
  const shrub = ctx.mat(0x6c9a3a, { roughness: 0.9 });
  const soil = ctx.mat(0x5d4a37, { roughness: 1 });
  const { rampIn, rampW, wall, rail } = WEST;
  const outerW = PORTAL.width + 2 * PORTAL.splay;
  const top = STAIR.steps * STAIR.rise;
  const a1 = portalMid(w) - outerW / 2 - STAIR.spill; // the landing's south end: the ramp's top
  // The foot stays on the face: a full-length ramp ran past the SW corner and stuck out (使用者 2026-12-21).
  const a0 = Math.max(a1 - WEST.rampRun, 0.4);
  const rampRun = a1 - a0;
  const oMid = rampIn + rampW / 2;
  // Ramp surface as stepped colliders plus one sloped quad on top.
  const steps = 8;
  for (let s = 0; s < steps; s++) {
    const h = ((s + 0.5) / steps) * top;
    const [x, z] = at(w, a0 + ((s + 0.5) * rampRun) / steps, oMid);
    ctx.solid(x, z, w.yaw, rampRun / steps + 0.02, h, rampW, 0);
  }
  {
    const A = at(w, a0, rampIn), B = at(w, a1, rampIn), C = at(w, a1, rampIn + rampW), D = at(w, a0, rampIn + rampW);
    ctx.add(quad([[D[0], 0.01, D[1]], [C[0], top, C[1]], [B[0], top, B[1]], [A[0], 0.01, A[1]]], rampW, rampRun), paving);
    for (const [p, q] of [[A, B], [D, C]] as [Pt, Pt][]) { // side faces under the slope
      const sg = new BufferGeometry();
      sg.setAttribute('position', new Float32BufferAttribute([p[0], 0, p[1], q[0], 0, q[1], q[0], top, q[1]], 3));
      sg.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 1, 0.2], 2));
      sg.computeVertexNormals();
      const sm = ctx.add(sg, g);
      (sm.material as MeshStandardMaterial).side = DoubleSide;
    }
  }
  // Outer parapet: low at the foot, rising with the ramp, level along the landing's side.
  const wo = rampIn + rampW + wall / 2;
  const p0 = at(w, a0 - 0.3, wo), p1 = at(w, a1, wo), p2 = at(w, a1 + 1.2, wo);
  slopedWall(ctx, p0, p1, w.n, wall, 0.5, top + rail, g);
  slopedWall(ctx, p1, p2, w.n, wall, top + rail, top + rail, g);
  // Handrail on top of the parapet (a sloped bar), and one along the south wall.
  for (const [o, h0, h1] of [[wo, 0.55 + 0.12, top + rail + 0.12], [rampIn + 0.08, 0.9, top + 0.9]] as const) {
    const s0 = at(w, a0 - 0.2, o), s1 = at(w, a1 + 1.1, o);
    const len = Math.hypot(s1[0] - s0[0], s1[1] - s0[1]), dy = h1 - h0;
    const bar = ctx.add(new CylinderGeometry(0.035, 0.035, Math.hypot(len, dy), 6), railM);
    bar.position.set((s0[0] + s1[0]) / 2, (h0 + h1) / 2, (s0[1] + s1[1]) / 2);
    const dir = new Vector3(s1[0] - s0[0], dy, s1[1] - s0[1]).normalize();
    bar.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir));
  }
  // Posts under the handrail along the south wall.
  for (let a = a0 + 0.2; a <= a1 + 1.0; a += 1.6) {
    const k = Math.min(1, Math.max(0, (a - a0) / rampRun));
    const [x, z] = at(w, a, rampIn + 0.08);
    const post = ctx.add(new CylinderGeometry(0.025, 0.025, 0.9, 5), railM);
    post.position.set(x, k * top + 0.45, z);
  }
  // Half hoops along the parapet's outer face (照片西 51).
  for (let a = a0 + 0.4; a < a1 + 1.0; a += 0.75) {
    const k = Math.min(1, (a - a0 + 0.3) / (rampRun + 0.3));
    const y = 0.25 + k * 0.35;
    const [x, z] = at(w, a, wo + wall / 2 + 0.06);
    const hoop = ctx.add(new CylinderGeometry(0.02, 0.02, 0.32, 5), railM);
    hoop.position.set(x, y, z);
    for (const s of [-1, 1]) {
      const [lx, lz] = at(w, a, wo + wall / 2 + 0.03);
      const leg = ctx.add(new CylinderGeometry(0.02, 0.02, 0.07, 5), railM);
      leg.position.set(lx, y + s * 0.15, lz);
      leg.rotation.order = 'YXZ';
      leg.rotation.y = w.yaw;
      leg.rotation.x = Math.PI / 2;
    }
  }
  // Shrub planter (照片西 57), beside the stair landing outside the ramp's parapet (使用者 2026-12-21 截圖藍框).
  {
    const h = 0.6, c1 = a1 - 0.1, c0 = c1 - 4.6, o0 = wo + wall / 2 + 0.15, o1 = PORTAL.depth + STAIR.landing - 0.1;
    const cs: Pt[] = [at(w, c0, o0), at(w, c1, o0), at(w, c1, o1), at(w, c0, o1)];
    for (let i = 0; i < 4; i++) span(ctx, cs[i]!, cs[(i + 1) % 4]!, 0.25, h, 0, wallM, true);
    const [x, z] = at(w, (c0 + c1) / 2, (o0 + o1) / 2);
    ctx.box(x, z, w.yaw, c1 - c0 - 0.3, h - 0.1, o1 - o0 - 0.3, 0, soil);
    for (let a = c0 + 0.6; a < c1 - 0.3; a += 0.9) {
      for (let o = o0 + 0.5; o < o1 - 0.2; o += 0.9) {
        const m = ctx.add(new SphereGeometry(0.55, 8, 6), shrub);
        const [sx, sz] = at(w, a, o);
        m.position.set(sx, h + 0.15, sz);
        m.scale.y = 0.7;
      }
    }
  }
}

/**
 * 西面花崗石的三道細橫溝（照片西 37、45、51）：入口兩側石牆、斜面石牆腳、西北塔北面的牆腳都有。
 */
function addWestGrooves(ctx: Ctx, w: Edge, north: Edge): void {
  const line = ctx.mat(0x4a4a47, { roughness: 0.6 });
  const outerW = PORTAL.width + 2 * PORTAL.splay;
  const mid = portalMid(w);
  const ys = [1.05, 1.22, 1.39];
  for (const side of [-1, 1]) {
    // Same span as the pylon (clipped to the face), so the grooves no longer run past the SW corner (使用者 2026-12-21).
    const lo = Math.max(mid + side * (outerW / 2) + (side < 0 ? -PYLON.width : 0), 0);
    const hi = Math.min(mid + side * (outerW / 2) + (side < 0 ? 0 : PYLON.width), w.len);
    for (const y of hi - lo < 1.5 ? [] : ys) { // pylon front: battered, so set each groove at that height's offset
      const o = PYLON.batter * (1 - y / PYLON.plinth) + 0.015;
      const [x, z] = at(w, (lo + hi) / 2, o);
      ctx.box(x, z, w.yaw, hi - lo - 0.05, 0.05, 0.04, y, line);
    }
    // Splayed walls: groove on the outer face of each triangle (inner glass corner → front corner).
    const inner = at(w, mid + side * (PORTAL.width / 2), 0), front = at(w, mid + side * (outerW / 2), PORTAL.depth);
    const len = Math.hypot(front[0] - inner[0], front[1] - inner[1]);
    const yaw = -Math.atan2(front[1] - inner[1], front[0] - inner[0]);
    const nx = -(front[1] - inner[1]) / len * -side, nz = (front[0] - inner[0]) / len * -side;
    for (const y of ys) {
      ctx.box((inner[0] + front[0]) / 2 + nx * 0.02, (inner[1] + front[1]) / 2 + nz * 0.02, yaw, len - 0.1, 0.05, 0.04, y + STAIR.steps * STAIR.rise, line);
    }
  }
  for (const y of ys) {
    const [x, z] = at(north, TOWER.width / 2, 0.08);
    ctx.box(x, z, north.yaw, TOWER.width, 0.05, 0.03, y, line);
  }
}

/**
 * 西面入口前廣場（照片西 37、47）：大台階外一片灰色石板鋪面夾紅磚條，兩側一排雙球路燈。
 */
function addWestForecourt(ctx: Ctx, w: Edge): void {
  const stone = ctx.mat(0x8f8c86, { roughness: 0.95 });
  const red = ctx.mat(0x8d4c3e, { roughness: 0.95 });
  const pole = ctx.mat(0x4a4e50, { roughness: 0.5, metalness: 0.5 });
  const globe = ctx.mat(0xf4f2ea, { emissive: 0xfff3d0, emissiveIntensity: 0.5, roughness: 0.3 });
  const outerW = PORTAL.width + 2 * PORTAL.splay;
  const mid = portalMid(w);
  const o0 = PORTAL.depth + STAIR.landing + STAIR.steps * STAIR.tread;
  const o1 = o0 + WEST.court;
  const half = outerW / 2 + STAIR.spill + STAIR.steps * STAIR.tread + 1.5;
  {
    const [x, z] = at(w, mid, (o0 + o1) / 2);
    ctx.box(x, z, w.yaw, 2 * half, 0.04, o1 - o0, 0, stone);
  }
  for (let o = o0 + 1.2; o < o1; o += 2.4) { // red brick strips across the court
    const [x, z] = at(w, mid, o);
    ctx.box(x, z, w.yaw, 2 * half, 0.045, 0.35, 0, red);
  }
  for (const s of [-1, 1]) {
    const [x, z] = at(w, mid + s * (half - 0.2), (o0 + o1) / 2);
    ctx.box(x, z, w.yaw, 0.4, 0.05, o1 - o0, 0, red);
  }
  // Twin-globe lamps along both sides of the court.
  for (const s of [-1, 1]) {
    for (let o = o0 + 1.5; o < o1 + 0.01; o += WEST.lampEvery / 2) {
      const [x, z] = at(w, mid + s * (half + 0.6), o);
      const p = ctx.add(new CylinderGeometry(0.07, 0.1, 4.2, 8), pole);
      p.position.set(x, 2.1, z);
      const arm = ctx.box(x, z, w.yaw, 0.9, 0.06, 0.06, 4.15, pole);
      void arm;
      for (const k of [-1, 1]) {
        const [gx, gz] = at(w, mid + s * (half + 0.6) + k * 0.42, o);
        const b = ctx.add(new SphereGeometry(0.22, 10, 8), globe, false);
        b.position.set(gx, 4.42, gz);
      }
      ctx.solid(x, z, 0, 0.25, 2, 0.25, 0);
    }
  }
}

// ---------------------------------------------------------------- south side, second pass (照片南 59–97)
const SOUTH = { stairW: 1.6, risers: 20, tread: 0.3, stairOut: 0.35, parapet: 1.0, lampEvery: 2, band: 0.7, lip: 0.5 };

/** `e` with its normal made to point out of `ring` (the centroid test in edgesOf flips on short diagonals). */
function inRing(ring: readonly number[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i]!, zi = ring[i + 1]!, xj = ring[j]!, zj = ring[j + 1]!;
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** The short SW chamfer (edge 6) clad like the west entrance's pylon beside it: granite from the ground up, brick panels two
 * storeys tall, so the corner does not show a strip of plain window wall next to the pylon (使用者 2026-12-21). */
function addSouthWestChamfer(ctx: Ctx, ring: readonly number[], e: Edge, brick: CanvasTexture, granite: CanvasTexture): void {
  const top = roofAt(ring, ...at(e, e.len / 2, -0.5));
  const w = e.len - 0.1;
  const [fx, fz] = at(e, e.len / 2, 0.06);
  ctx.box(fx, fz, e.yaw, w, top, 0.12, 0, tiled(ctx, granite, w, top, 2.4, 1.2), true);
  for (let y = PYLON.plinth + 0.6; y + 2 * FLOOR - 1.2 <= top - 0.4; y += 2 * FLOOR) {
    const ph = 2 * FLOOR - 1.2, pw = w - 1.4;
    const [bx, bz] = at(e, e.len / 2, 0.14);
    ctx.box(bx, bz, e.yaw, pw, ph, 0.04, y, tiled(ctx, brick, pw, ph, 1.2, 0.6));
  }
}

/**
 * The two lawn wedges between MD's arcades and the courtyard plaza (south-west and north-east of the drum) paved in the
 * plaza's own white mosaic, its grid lined up with the plaza's (使用者 2026-12-21). The plaza's frame: world = R·local + t
 * with R a turn of −1.3788 rad about y; the plaza's UVs are local (x, −z) at one 3 m bay per repeat.
 */
const COURT_TILE = { t: [34.07691, -39.69775] as Pt, c: 0.98163, s: 0.19081, y: 0.018 }; // just under the plaza (0.02): its grid matches, so the overlap cannot be seen
const COURT_WEDGES: Pt[][] = [
  [[-202.95, -209.99], [-195.07, -211.5], [-195.56, -209.11], [-198.69, -207.54], [-201.62, -205.39], [-202.3, -205.59]],
  [[-189.52, -215.38], [-186.65, -215.71], [-186.92, -212.35], [-189.62, -212.25]],
];
function addCourtEdgePaving(ctx: Ctx): void {
  const tex = ctx.texture(256, 256, (c) => { // the plaza's tile, drawn the same way
    c.fillStyle = '#8f9192';
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#e9e9e4';
    c.fillRect(14, 14, 228, 228);
    c.strokeStyle = 'rgba(150,150,145,0.55)';
    c.lineWidth = 1;
    for (let i = 14; i <= 242; i += 9.5) {
      c.beginPath(); c.moveTo(i, 14); c.lineTo(i, 242); c.stroke();
      c.beginPath(); c.moveTo(14, i); c.lineTo(242, i); c.stroke();
    }
    speckle(c, 256, 256, 600, ['#a9aaa6', '#ffffff', '#6f7172'], 11);
  });
  tex.repeat.set(1 / 3, 1 / 3);
  tex.anisotropy = 4;
  const m = ctx.mat(0xffffff, { map: tex, roughness: 0.7 });
  const { t, c: cs, s: sn, y } = COURT_TILE;
  for (const poly of COURT_WEDGES) {
    const pos: number[] = [], uv: number[] = [];
    const push = ([x, z]: Pt): void => {
      const dx = x - t[0], dz = z - t[1];
      const lx = cs * dx - sn * dz, lz = sn * dx + cs * dz;
      pos.push(x, y, z);
      uv.push(lx, -lz);
    };
    for (let i = 1; i + 1 < poly.length; i++) { push(poly[0]!); push(poly[i + 1]!); push(poly[i]!); } // fan, facing up
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    ctx.add(g, m, false);
  }
}

function faceOut(ring: readonly number[], e: Edge): Edge {
  return inRing(ring, ...at(e, e.len / 2, 0.3)) ? { ...e, n: [-e.n[0], -e.n[1]] } : e;
}

/** Along the south edge where the outdoor stair's centre line sits (the stair runs straight out, away from the building), on
 * firm ground; undefined if nowhere. */
function southStairAt(south: Edge, isPit?: (x: number, z: number) => boolean): number | undefined {
  const run = SOUTH.risers * SOUTH.tread, half = SOUTH.stairW / 2 + 0.3;
  const ok = (c: number): boolean => {
    for (let o = ARCADE.back; o <= ARCADE.back + run + 1.5; o += 0.5) {
      for (const d of [-half, 0, half]) if (isPit?.(...at(south, c + d, o))) return false;
    }
    return true;
  };
  // Prefer just west of the middle (照片南 88；使用者 2026-12-21 截圖), then walk outwards; clear of the drum at the east end.
  const lo = DRUM.along + DRUM.r + 2, hi = south.len - 3;
  const pref = south.len * 0.5 - run / 2 - 0.8;
  for (let d = 0; d < south.len; d += 0.5) {
    for (const c of [pref - d, pref + d]) if (c >= lo && c <= hi && ok(c)) return c;
  }
  return undefined;
}

/** The line where a strip's roof meets the next strip's south face (depth `d`), sorted west → east along the north wall. */
function boundaryLine(ring: readonly number[], north: Edge, d: number): [Pt, Pt] | undefined {
  const pts: Pt[] = [];
  for (let i = 0; i < ring.length; i += 2) {
    const j = (i + 2) % ring.length;
    const p: Pt = [ring[i]!, ring[i + 1]!], q: Pt = [ring[j]!, ring[j + 1]!];
    const fp = depthOf(ring, ...p) - d, fq = depthOf(ring, ...q) - d;
    if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); pts.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  pts.sort((p, q) => (p[0] - q[0]) * north.u[0] + (p[1] - q[1]) * north.u[1]);
  return pts.length >= 2 ? [pts[0]!, pts[pts.length - 1]!] : undefined;
}

/**
 * 南面各層的紅磚窗下帶與混凝土樓板邊（照片南 86、88、90）：南牆（騎樓上方二到四樓）、中段五樓的南面、北段六樓的南面，
 * 每層一條出挑的樓板邊、窗下一條紅磚；樓板邊上錯落幾台冷氣。
 */
function addSouthBands(ctx: Ctx, ring: readonly number[], north: Edge, south: Edge, brick: CanvasTexture): void {
  const concrete = ctx.mat(COLOUR.concrete);
  const ac = ctx.mat(0xdcdcd6, { roughness: 0.6 });
  const fan = ctx.mat(0x6b6e70, { roughness: 0.5 });
  const faces: [Pt, Pt, Pt, number, number][] = [[south.a, south.b, south.n, FLOOR, STRIPS[2].levels * FLOOR]];
  for (const [i, s] of STRIPS.slice(0, 2).entries()) {
    const l = boundaryLine(ring, north, s.d1);
    if (l) faces.push([l[0], l[1], [-north.n[0], -north.n[1]], STRIPS[i + 1]!.levels * FLOOR, s.levels * FLOOR]);
  }
  let seed = 0;
  const rnd = (): number => { const v = Math.sin(++seed * 91.7) * 43758.5; return v - Math.floor(v); };
  for (const [p, q, n, y0, y1] of faces) {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]) - 1.0;
    if (len < 3) continue;
    const yaw = -Math.atan2(q[1] - p[1], q[0] - p[0]);
    const ux = (q[0] - p[0]) / (len + 1), uz = (q[1] - p[1]) / (len + 1);
    const c: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const off = (o: number, a = 0): Pt => [c[0] + n[0] * o + ux * a, c[1] + n[1] * o + uz * a];
    const red = tiled(ctx, brick, len, SOUTH.band, 1.2, 0.6);
    for (let y = y0; y < y1 - 0.5; y += FLOOR) {
      if (y > y0 + 0.1) { // slab lip (the terrace slab already gives the bottom one)
        const [lx, lz] = off(SOUTH.lip / 2);
        ctx.box(lx, lz, yaw, len, 0.28, SOUTH.lip, y - 0.14, concrete);
      }
      const [bx, bz] = off(0.07);
      ctx.box(bx, bz, yaw, len, SOUTH.band, 0.1, y + 0.3, red);
      for (let a = -len / 2 + 1.5; a < len / 2 - 1.5; a += 2.25) { // air conditioners sat on the lip
        if (rnd() > 0.28) continue;
        const [ax, az] = off(0.3, a);
        ctx.box(ax, az, yaw, 0.82, 0.58, 0.3, y + 0.15, ac);
        const [fx, fz] = off(0.46, a - 0.12);
        ctx.box(fx, fz, yaw, 0.42, 0.42, 0.02, y + 0.23, fan);
      }
    }
  }
}

/**
 * 南面騎樓外一道直上二樓露台的戶外樓梯（照片南 86、88）：從露台外緣筆直往外（往南）降到廣場，兩側實心斜頂矮牆。
 */
function addSouthStair(ctx: Ctx, south: Edge, c: number): void {
  const concrete = ctx.mat(COLOUR.concrete);
  const tread = ctx.mat(0xb9b6ae, { roughness: 0.9 });
  const { stairW, risers, tread: t, parapet } = SOUTH;
  const rise = FLOOR / risers, run = risers * t;
  const o0 = ARCADE.back + 0.1; // the terrace slab's outer edge
  // Steps: the top one flush with the terrace, each a solid block down to the ground.
  for (let s = 0; s < risers - 1; s++) {
    const h = FLOOR - (s + 1) * rise;
    const [x, z] = at(south, c, o0 + (s + 0.5) * t);
    ctx.box(x, z, south.yaw, stairW, h, t + 0.01, 0, tread, true);
  }
  // Solid side walls, high at the terrace and sloping down to the ground with the steps.
  const across: Pt = [south.u[0], south.u[1]];
  for (const s of [-1, 1]) {
    const a = c + s * (stairW / 2 + 0.1);
    slopedWall(ctx, at(south, a, ARCADE.back - 0.6), at(south, a, o0 + run + 0.15), across, 0.2, FLOOR + parapet, parapet * 0.6, concrete);
  }
}

/**
 * 南面的球形壁燈（照片南 65、68、71、74）：騎樓外緣每隔一根柱子一盞，柱外側一支鐵臂托著白色球燈。
 */
function addSouthLamps(ctx: Ctx, south: Edge, skip?: [number, number]): void {
  const arm = ctx.mat(0x2f3235, { roughness: 0.5, metalness: 0.5 });
  const globe = ctx.mat(0xf2efe6, { emissive: 0xfff0c8, emissiveIntensity: 0.45, roughness: 0.3 });
  const { back, column, every, margin } = ARCADE;
  const n = Math.max(1, Math.round((south.len - 2 * margin) / every));
  const step = (south.len - 2 * margin) / n;
  for (let k = 1; k < n; k += SOUTH.lampEvery) {
    const a = margin + k * step;
    if (skip && a > skip[0] && a < skip[1]) continue;
    const [x, z] = at(south, a, back + 0.25);
    ctx.box(x, z, south.yaw, 0.06, 0.06, 0.5, 2.55, arm);
    const [gx, gz] = at(south, a, back + 0.55);
    const g = ctx.add(new SphereGeometry(0.2, 10, 8), globe, false);
    g.position.set(gx, 2.5, gz);
    void column;
  }
}

/**
 * 西南角斜邊（邊 6）外的灌木花台（照片南 59、60、63）：矮混凝土花台裡一叢叢灌木，中間留一段讓人走過；外面紅磚鋪面的巷道。
 */
function addSouthWestPlanters(ctx: Ctx, e: Edge): void {
  const wallM = ctx.mat(COLOUR.planter);
  const soil = ctx.mat(0x5d4a37, { roughness: 1 });
  const shrub = ctx.mat(0x6c9a3a, { roughness: 0.9 });
  const lane = ctx.mat(0x9a6050, { roughness: 0.95 });
  const h = 0.55, o0 = 0.9, o1 = 2.6;
  {
    const [x, z] = at(e, e.len / 2, (o1 + 4.5) / 2);
    ctx.box(x, z, e.yaw, e.len, 0.04, 4.5 - o1 + 0.2, 0, lane);
  }
  const gapW = 2.2, gapC = e.len * 0.55; // a walk-through gap only when the edge is long enough for two planters
  const runs: [number, number][] = e.len > 10 ? [[0.6, gapC - gapW / 2], [gapC + gapW / 2, e.len - 0.6]] : [[0.4, e.len - 0.4]];
  for (const [a0, a1] of runs) {
    if (a1 - a0 < 1.5) continue;
    const cs: Pt[] = [at(e, a0, o0), at(e, a1, o0), at(e, a1, o1), at(e, a0, o1)];
    for (let i = 0; i < 4; i++) span(ctx, cs[i]!, cs[(i + 1) % 4]!, 0.22, h, 0, wallM, true);
    const [x, z] = at(e, (a0 + a1) / 2, (o0 + o1) / 2);
    ctx.box(x, z, e.yaw, a1 - a0 - 0.3, h - 0.08, o1 - o0 - 0.3, 0, soil);
    for (let a = a0 + 0.5; a < a1 - 0.2; a += 0.85) {
      for (const o of [o0 + 0.45, o1 - 0.45]) {
        const m = ctx.add(new SphereGeometry(0.5, 8, 6), shrub);
        const [sx, sz] = at(e, a + (o > 1.5 ? 0.4 : 0), o);
        m.position.set(sx, h + 0.15, sz);
        m.scale.y = 0.75;
      }
    }
  }
}

/**
 * 管三與管二之間的紅磚拱門（照片南 62–68、80、83；使用者 2026-12-21：拱門就是管二伸過來接管三的那根）：
 * - 那根凸出段（管二的一部分，本身不動）底下兩側長邊各一面牆，跟凸出段同角度、外面切齊，從管三南面騎樓外緣一路接到
 *   管二牆面（中間不留縫）；紅色面磚、花崗石牆腳，正中一個半圓拱，拱兩側各一盞球形壁燈。
 * - 兩面牆之間的走道鋪紅磚，通到管二的門。
 * - 凸出段只伸到離管三騎樓幾公尺的地方：多出來那截照凸出段的樣子補上（底面、紅磚窗下帶、玻璃、頂部混凝土帶），一直接到管三
 *   南牆；兩面牆也穿過騎樓接到南牆，騎樓那段只留上方的楣，騎樓走道照樣通。
 * 量自遊戲裡管二的模型（射線取樣）：中線 c0→c1、半寬 `half`、底面 `under`、屋頂 `roof`、凸出段管三端在 c0 往回
 * `wingEnd`、管二牆面在 c0 往前 `mbFace`。
 */
const MB_LINK = {
  c0: [-232.85, -199.0] as Pt, c1: [-230.15, -185.0] as Pt, half: 1.35, wingEnd: -1.15, mbFace: 15.3,
  under: 3.25, roof: 7.2, wall: 0.3, archR: 1.5, spring: 1.6,
};

/** Axis of the MB wing (unit u, side normal n) and where it meets a line `out` metres outside MD's south wall (along from c0). */
function mbLinkAxis(south: Edge, out: number): { u: Pt; n: Pt; t: number } {
  const { c0, c1 } = MB_LINK;
  const dx = c1[0] - c0[0], dz = c1[1] - c0[1], L0 = Math.hypot(dx, dz);
  const u: Pt = [dx / L0, dz / L0], n: Pt = [-u[1], u[0]];
  const p = at(south, 0, out), su = south.u;
  const det = u[0] * -su[1] - u[1] * -su[0];
  return { u, n, t: ((p[0] - c0[0]) * -su[1] - (p[1] - c0[1]) * -su[0]) / det };
}

/** Along MD's south edge, the stretch the bridge covers (both wall faces), for breaking the terrace planter there. */
function mbLinkSpanOnSouth(south: Edge): [number, number] {
  const { c0, half } = MB_LINK;
  const { u, n, t } = mbLinkAxis(south, ARCADE.back - 0.3);
  const along = (o: number): number => {
    const p: Pt = [c0[0] + u[0] * t + n[0] * o, c0[1] + u[1] * t + n[1] * o];
    return (p[0] - south.a[0]) * south.u[0] + (p[1] - south.a[1]) * south.u[1];
  };
  const a = along(-half - 0.6), b = along(half + 0.6);
  return [Math.min(a, b), Math.max(a, b)];
}

function addMbLinkArch(ctx: Ctx, south: Edge, brick: CanvasTexture, granite: CanvasTexture): void {
  const { c0, c1, half, wingEnd, mbFace, under, roof, wall, archR, spring } = MB_LINK;
  const red = tiled(ctx, brick, 1, 1, 0.9, 0.45);
  const g = tiled(ctx, granite, 1, 1, 1.6, 0.8);
  const lane = ctx.mat(0x9a6050, { roughness: 0.95 });
  const arm = ctx.mat(0x2f3235, { roughness: 0.5, metalness: 0.5 });
  const globe = ctx.mat(0xf2efe6, { emissive: 0xfff0c8, emissiveIntensity: 0.45, roughness: 0.3 });
  // Where the axis meets the arcade's outer edge (t0) and MD's south wall itself (tW): both behind c0 (negative).
  const { u, n, t: t0 } = mbLinkAxis(south, ARCADE.back);
  const tW = mbLinkAxis(south, 0).t;
  void c1;
  const yaw = -Math.atan2(u[1], u[0]);
  const box = (a0: number, a1: number, o: number, h: number, d: number, y0: number, m: Material, collide = false): void => {
    const am = (a0 + a1) / 2;
    ctx.box(c0[0] + u[0] * am + n[0] * o, c0[1] + u[1] * am + n[1] * o, yaw, a1 - a0, h, d, y0, m, collide);
  };
  const a0 = t0, a1 = mbFace, mid = (a0 + a1) / 2;
  const wo = half - wall / 2; // walls flush with the wing's faces
  for (const s of [-1, 1]) {
    const o = s * wo;
    for (const [p, q] of [[tW, mid - archR], [mid + archR, a1]] as const) { // solid right up to MD's wall (使用者：補洞)
      box(p, q, o, 0.9, wall + 0.04, 0, g, true);
      box(p, q, o, under - 0.9, wall, 0.9, red);
    }
    const k = 16;
    for (let i = 0; i < k; i++) { // spandrel over the arch, in slices following the semicircle
      const x0 = -archR + (2 * archR * i) / k, x1 = x0 + (2 * archR) / k, xc = (x0 + x1) / 2;
      const y = spring + Math.sqrt(Math.max(0, archR * archR - xc * xc));
      if (under - y > 0.02) box(mid + x0, mid + x1 + 0.01, o, under - y, wall, y, red);
    }
    for (const d of [-1, 1]) { // lamps on the outer face
      const a = mid + d * (archR + 0.6);
      box(a - 0.03, a + 0.03, s * (half + 0.22), 0.06, 0.45, 2.45, arm);
      const m = ctx.add(new SphereGeometry(0.2, 10, 8), globe, false);
      m.position.set(c0[0] + u[0] * a + n[0] * s * (half + 0.48), 2.4, c0[1] + u[1] * a + n[1] * s * (half + 0.48));
    }
  }
  // Brick-paved walk between the walls, from the arcade to MB's door.
  box(tW, a1, 0, 0.045, 2 * (half - wall), 0, lane);
  // The wing continued to MD, copying its skin as measured on MB's model (使用者：要跟凸出段一模一樣):
  // 3.25–3.6 light slab band, 3.6–4.8 brick, 4.8–6.3 MB's tinted glass with 0.1 m mullions about every 0.97 m,
  // 6.3–7.2 wall band; flat roof at 7.2.
  if (wingEnd - tW > 0.3) {
    const e0 = tW - 0.1, e1 = wingEnd + 0.02, w2 = 2 * half;
    const slabBand = ctx.mat(0xb9b8b2);
    const tinted = ctx.mat(0x3d4f5c, { transparent: true, opacity: 0.86, roughness: 0.12, metalness: 0.55, depthWrite: false });
    const roofM = ctx.mat(0x8c8b86, { roughness: 0.95 });
    const wallBand = ctx.mat(0x8f8d88);
    box(e0, e1, 0, 0.35, w2, under, slabBand); // underside and slab band
    box(e0, e1, 0, roof - under - 0.35, w2 - 0.1, under + 0.35, ctx.mat(0x3a3f42), false); // dark interior behind the glass
    box(e0, e1, 0, 1.2, w2, 3.6, tiled(ctx, brick, 1, 1, 0.9, 0.3));
    box(e0, e1, 0, 0.9, w2, 6.3, wallBand);
    box(e0, e1, 0, 0.04, w2, roof, roofM);
    for (const s of [-1, 1]) {
      box(e0, e1, s * (half - 0.01), 1.5, 0.02, 4.8, tinted);
      for (let a = e1 - 0.97; a > e0 + 0.05; a -= 0.97) box(a - 0.05, a + 0.05, s * (half - 0.01), 1.5, 0.06, 4.8, wallBand);
    }
  }
}

export function createMdExterior(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, isPit?: (x: number, z: number) => boolean): { dispose(): void } {
  const ring = footprint;
  if (!ring) return { dispose() {} };
  const ctx = createContext(scene, physics, tracker);
  const e = edgesOf(ring);
  const brick = brickTexture(ctx), tile = tileTexture(ctx), granite = graniteTexture(ctx);
  addSawtooth(ctx, e[1]!, MD_LEVELS * FLOOR, TOWER.width, e[1]!.len - NORTH.endTrim); // 兩端塔樓上沒有（照片北 13、22）
  addTileWalls(ctx, ring, [e[2]!, e[3]!, e[4]!], tile);
  addDrum(ctx, e[5]!);
  const stairAt = southStairAt(e[5]!, isPit);
  const half = SOUTH.stairW / 2 + 0.2;
  const bridge = mbLinkSpanOnSouth(e[5]!);
  const gaps: [number, number][] = [bridge];
  if (stairAt !== undefined) gaps.push([stairAt - half, stairAt + half]);
  addSouthArcade(ctx, e[5]!, isPit, gaps, bridge);
  if (stairAt !== undefined) addSouthStair(ctx, e[5]!, stairAt);
  addSouthBands(ctx, ring, e[1]!, e[5]!, brick);
  addSouthLamps(ctx, e[5]!, bridge);
  addSouthWestPlanters(ctx, faceOut(ring, e[6]!));
  addSouthWestChamfer(ctx, ring, faceOut(ring, e[6]!), brick, granite);
  addCourtEdgePaving(ctx);
  addMbLinkArch(ctx, e[5]!, brick, granite);
  addWestEntrance(ctx, ring, e[0]!, e[1]!, brick, granite);
  addWestRamp(ctx, e[0]!, granite);
  addWestGrooves(ctx, e[0]!, e[1]!);
  addWestForecourt(ctx, e[0]!);
  addNorthPlanter(ctx, e[1]!);
  addNorthFacadeLife(ctx, e[1]!, brick);
  addNorthGrounds(ctx, e[1]!);
  addTerracePlanters(ctx, ring, e[1]!, e[5]!);
  addEastArcade(ctx, e[3]!, e[4]!, granite);
  addEastTowerDetails(ctx, ring, e[3]!, e[4]!, granite, brick);
  addProwDetails(ctx, ring, e[2]!);
  addEastGrounds(ctx, e[1]!, e[2]!, e[3]!, e[4]!);
  mergeStatic(ctx.group, tracker);
  return { dispose: ctx.dispose };
}
