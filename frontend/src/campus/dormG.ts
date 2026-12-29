import {
  BoxGeometry,
  DoubleSide,
  CanvasTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { CampusData, Ring } from './campusTypes';
import { aggregate, latticeRings } from '../buildings/dormCFacade';

/**
 * 學生宿舍G（使用者 2026-11-30：舊的 G 棟打掉，照一樓平面圖的比例重新建模）。
 *
 * 平面圖（3910 × 2890 cm）是 T 字形：東西向主棟（107–112、大廳、電梯梯間）＋往北的翼（101–106）。
 * 平面圖的左邊是正門（世界的東端），往下是北：
 * - 正門在主棟東端外：平台＋台階、平台上的雨遮（「G」字）、台階北側（左手邊）一條繞花台的無障礙坡道（藍色扶手）；
 * - 主棟南側一條往西下坡的小車道（平面圖上的箭頭），從正門旁的地面降到地下室入口，外側是一道花台擋土牆；
 * - 主棟北側、北翼兩邊各一排採光井（平面圖上的虛線框），外緣一道矮牆。
 *
 * Plan pixels → metres: S m/px, origin at plan pixel P0 (mid-length of the whole bar incl. the entrance,
 * mid-depth of the main block), plan +x → world U (west), plan +y → world V (north).
 */
export const DORM_G_ID = 234786937;
const S = 0.0394;
const P0: readonly [number, number] = [730, 570];
const W0: readonly [number, number] = [-22.35, 271.4];
const U: readonly [number, number] = [-0.98558, 0.16929];
const V: readonly [number, number] = [-U[1], U[0]];
const YAW = Math.atan2(-U[1], U[0]);

/** Plan pixel → local metres (local x along U, local z along V). */
const lx = (px: number): number => (px - P0[0]) * S;
const lz = (py: number): number => (py - P0[1]) * S;
function toWorld(x: number, z: number): [number, number] {
  return [W0[0] + x * U[0] + z * V[0], W0[1] + x * U[1] + z * V[1]];
}
const planWorld = (px: number, py: number): [number, number] => toWorld(lx(px), lz(py));
function planRing(pts: readonly (readonly [number, number])[]): Ring {
  const r = pts.flatMap(([px, py]) => planWorld(px, py).map((v) => Math.round(v * 100) / 100));
  let a = 0;
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    a += r[i]! * r[j + 1]! - r[j]! * r[i + 1]!;
  }
  if (a >= 0) return r;
  const out: number[] = [];
  for (let i = r.length - 2; i >= 0; i -= 2) out.push(r[i]!, r[i + 1]!);
  return out;
}

// ---- Plan geometry (pixels) ----
/** Building outline: main block 345–1252 × 418–722, north wing 632–957 down to 1080. */
/**
 * 南面中間的樓梯電梯間那段稍微凹進去 0.6 m（使用者 2026-11-30 側面街景）。寬度收成 6.7 m、置中，
 * 讓左右兩邊各 14.5 m 剛好排四間房（每間 3.4 m 一扇窗，使用者：左右兩面各塞下四間房間）。
 */
const RECESS = { x0: 714, x1: 883, y: 433 };
const OUTLINE: readonly (readonly [number, number])[] = [[345, 418], [RECESS.x0, 418], [RECESS.x0, RECESS.y], [RECESS.x1, RECESS.y], [RECESS.x1, 418], [1252, 418], [1252, 722], [957, 722], [957, 1080], [632, 1080], [632, 722], [345, 722]];
/** Entrance: steps (x 208–245), landing (245–345) across y 548–725, 0.9 m up. */
const ENT = { x0: 208, xStep: 245, x1: 345, y0: 548, y1: 725, h: 0.9, steps: 6 };
/** Ramp round the planter: lane A along the building (x 305–345, y 548 → 432), lane B along y 420–450 out to x 208. */
const RAMP = { aX0: 305, aX1: 345, aY0: 548, aY1: 432, bY0: 420, bY1: 452, bX0: 208 };
const PLANTER = { x0: 212, x1: 303, y0: 454, y1: 546 };
/** Driveway pit along the south face: x 208 (ground) → 681 (basement door), y 352–418; retaining wall y 322–352. */
const DRIVE = { x0: 208, x1: 681, y0: 352, y1: 418, depth: 3.0 };
const RETAIN = { x0: 200, x1: 1115, y0: 322, y1: 352, h: 0.9 };
/** North light wells either side of the wing, with a low outer wall along y 800–810. */
const WELLS: readonly (readonly [number, number])[] = [[345, 632], [957, 1252]];
const WELL = { y0: 724, y1: 798, wallY0: 798, wallY1: 810 };

export function reshapeDormG(campus: CampusData): void {
  const b = campus.buildings.find((x) => x.id === DORM_G_ID);
  if (!b) return;
  b.outer = planRing(OUTLINE);
  b.holes = [];
  b.sealed = true;
  b.doorless = true;
}

/** The driveway's ground opening (ground collider off inside it). */
export function dormGPit(): { ring: Ring; contains(x: number, z: number): boolean } {
  const x0 = lx(DRIVE.x0), x1 = lx(DRIVE.x1), z0 = lz(DRIVE.y0), z1 = lz(DRIVE.y1);
  return {
    ring: planRing([[DRIVE.x0, DRIVE.y0], [DRIVE.x1, DRIVE.y0], [DRIVE.x1, DRIVE.y1], [DRIVE.x0, DRIVE.y1]]),
    contains(x, z) {
      const dx = x - W0[0], dz = z - W0[1];
      const a = dx * U[0] + dz * U[1], c = dx * V[0] + dz * V[1];
      return a >= x0 && a <= x1 && c >= z0 && c <= z1;
    },
  };
}

/** No trees on the entrance, driveway, retaining wall or light wells. */
export function dormGTreeFree(): Ring[] {
  return [
    planRing([[185, 310], [1270, 310], [1270, 420], [185, 420]]),
    planRing([[185, 420], [346, 420], [346, 770], [185, 770]]),
    planRing([[300, 720], [1270, 720], [1270, 820], [300, 820]]),
  ];
}

function signTexture(tracker: ResourceTracker): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#a3a29c';
    g.fillRect(0, 0, 512, 128);
    g.fillStyle = '#2f8f9a';
    g.font = "700 104px 'Avenir Next', 'Helvetica Neue', system-ui, sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('G', 256, 70);
  }
  const t = tracker.texture(new CanvasTexture(c));
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Box-projected UVs in metres / `scale` (axis-aligned boxes in the local frame), so the aggregate keeps its size. */
function uvBox(g: BufferGeometry, scale: number): BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv');
  if (!uv) return g;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    uv.setXY(i, (ax > 0.5 ? p.getZ(i) : p.getX(i)) / scale, (ay > 0.5 ? p.getZ(i) : p.getY(i)) / scale);
  }
  return g;
}

export function createDormG(scene: Scene, physics: RAPIER.World, campus: CampusData, tracker: ResourceTracker): { dispose(): void } {
  const root = new Group();
  root.name = '學生宿舍G 入口與車道';
  root.position.set(W0[0], 0, W0[1]);
  root.rotation.y = YAW;
  scene.add(root);
  const colliders: RAPIER.Collider[] = [];
  const yawQ = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), YAW);

  const std = (color: number, roughness = 0.85, metalness = 0): MeshStandardMaterial =>
    tracker.material(new MeshStandardMaterial({ color, roughness, metalness }));
  // 材質跟學生宿舍C 一樣（使用者 2026-11-30）：洗石子外皮、灰色窗框、深色玻璃、較深的勒腳。
  const aggTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    if (g) aggregate(g);
    const t = tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    return t;
  })();
  const agg = (color = 0xffffff): MeshStandardMaterial => tracker.material(new MeshStandardMaterial({ map: aggTex, color, roughness: 0.95 }));
  const M = {
    concrete: agg(),
    wall: agg(),
    plinth: agg(0x9a9890),
    acWhite: std(0xe8e8e4, 0.6),
    paving: std(0x8f8e89, 0.9),
    asphalt: std(0x5d5d5a, 0.95),
    canopy: agg(),
    rail: std(0x3d8fd8, 0.5, 0.3),
    glass: std(0x26323a, 0.12, 0.55),
    frame: std(0x50555b, 0.5, 0.4),
    dark: std(0x2b2b2a, 0.9),
    green: std(0x5d8a45, 0.95),
    gravel: std(0x6c6a64, 1),
    door: std(0x7d8185, 0.6, 0.4),
  };
  const lattice = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    if (g) latticeRings(g);
    const t = tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    return tracker.material(new MeshStandardMaterial({ map: t, alphaTest: 0.5, side: DoubleSide, roughness: 0.9 }));
  })();
  const textured = new Set<MeshStandardMaterial>([M.concrete, M.wall, M.plinth, M.canopy]);
  const parts = new Map<MeshStandardMaterial, BufferGeometry[]>();
  const put = (mat: MeshStandardMaterial, g: BufferGeometry): void => {
    const list = parts.get(mat) ?? [];
    list.push(g.index ? g.toNonIndexed() : g);
    parts.set(mat, list);
  };
  const collide = (w: number, h: number, d: number, x: number, y: number, z: number, q: Quaternion = yawQ): void => {
    const [wx, wz] = toWorld(x, z);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(wx, y, wz).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )));
  };
  /** Axis-aligned box over plan pixels px0–px1 × py0–py1, from height y0 to y1 (metres). */
  const bx = (mat: MeshStandardMaterial, px0: number, px1: number, py0: number, py1: number, y0: number, y1: number, solid = false): void => {
    const x0 = lx(Math.min(px0, px1)), x1 = lx(Math.max(px0, px1)), z0 = lz(Math.min(py0, py1)), z1 = lz(Math.max(py0, py1));
    const w = x1 - x0, d = z1 - z0, h = y1 - y0;
    if (w <= 0 || d <= 0 || h <= 0) return;
    put(mat, new BoxGeometry(w, h, d).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
    if (solid) collide(w, h, d, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  };
  /** A sloped slab (top surface from height ha at one end to hb at the other), running along x or z. */
  const slope = (mat: MeshStandardMaterial, px0: number, px1: number, py0: number, py1: number, ha: number, hb: number, alongX: boolean, t = 0.3): void => {
    const xa = lx(px0), xb = lx(px1), za = lz(py0), zb = lz(py1);
    const run = alongX ? xb - xa : zb - za;
    const len = Math.hypot(run, hb - ha);
    const width = alongX ? Math.abs(zb - za) : Math.abs(xb - xa);
    const ang = Math.atan2(hb - ha, Math.abs(run)) * Math.sign(run);
    const cx = (xa + xb) / 2, cz = (za + zb) / 2, cy = (ha + hb) / 2 - t / 2;
    const geo = new BoxGeometry(alongX ? len : width, t, alongX ? width : len);
    // Tilt about the cross axis so the top follows ha → hb.
    if (alongX) geo.rotateZ(ang); else geo.rotateX(-ang);
    put(mat, geo.translate(cx, cy, cz));
    const tilt = new Quaternion().setFromAxisAngle(alongX ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0), alongX ? ang : -ang);
    collide(alongX ? len : width, t, alongX ? width : len, cx, cy, cz, yawQ.clone().multiply(tilt));
  };

  // ---------------- 正門：平台、台階、雨遮、玻璃門 ----------------
  bx(M.paving, ENT.xStep, ENT.x1, ENT.y0, ENT.y1, 0, ENT.h, true);
  const tread = (ENT.xStep - ENT.x0) / (ENT.steps - 1);
  for (let i = 0; i < ENT.steps - 1; i++) {
    const h = (ENT.h * (i + 1)) / ENT.steps;
    bx(M.paving, ENT.x0 + i * tread, ENT.xStep, ENT.y0, ENT.y1, 0, h, true);
  }
  // Low planter boxes either side (north of the steps it is the ramp; south, a concrete planter).
  bx(M.concrete, ENT.x0 - 4, ENT.x1, ENT.y1, ENT.y1 + 30, 0, ENT.h + 0.5, true);
  bx(M.green, ENT.x0, ENT.x1 - 4, ENT.y1 + 4, ENT.y1 + 26, ENT.h + 0.5, ENT.h + 0.62);
  // Canopy: a deep concrete slab over the landing with the teal "G" on its front fascia.
  const CAN = { x0: 226, y0: 536, y1: 737, under: 3.9, top: 4.6 };
  bx(M.canopy, CAN.x0, ENT.x1, CAN.y0, CAN.y1, CAN.under, CAN.top, true);
  bx(M.concrete, CAN.x0 - 3, ENT.x1, CAN.y0 - 3, CAN.y1 + 3, CAN.top, CAN.top + 0.12);
  const sign = new Mesh(tracker.geometry(new PlaneGeometry(2.4, 0.6)), tracker.material(new MeshStandardMaterial({ map: signTexture(tracker), roughness: 0.8 })));
  sign.position.set(lx(CAN.x0) - 0.01, (CAN.under + CAN.top) / 2, lz((CAN.y0 + CAN.y1) / 2));
  sign.rotation.y = -Math.PI / 2; // faces plan-left (out of the entrance)
  root.add(sign);
  // Side piers under the canopy's outer corners.
  for (const y of [CAN.y0 + 6, CAN.y1 - 6]) bx(M.concrete, ENT.xStep, ENT.xStep + 12, y - 6, y + 6, ENT.h, CAN.under, true);
  // Glass entrance front on the building's east wall.
  bx(M.frame, ENT.x1 - 3, ENT.x1 + 1, 560, 712, ENT.h, CAN.under - 0.2);
  bx(M.glass, ENT.x1 - 4, ENT.x1 - 2, 564, 708, ENT.h + 0.05, CAN.under - 0.3);
  for (let y = 564; y <= 708; y += 24) bx(M.frame, ENT.x1 - 5, ENT.x1 - 3, y - 1, y + 1, ENT.h, CAN.under - 0.25);
  bx(M.frame, ENT.x1 - 5, ENT.x1 - 3, 564, 708, 2.6, 2.7);

  // ---------------- 無障礙坡道（繞花台、藍色扶手） ----------------
  const rampMid = ENT.h * 0.55; // height at the turn
  slope(M.paving, RAMP.aX0, RAMP.aX1, RAMP.aY0, RAMP.aY1, ENT.h, rampMid, false);
  bx(M.paving, RAMP.aX0, RAMP.aX1, RAMP.bY0, RAMP.aY1, 0, rampMid, true); // turn landing
  slope(M.paving, RAMP.aX0, RAMP.bX0, RAMP.bY0, RAMP.bY1, rampMid, 0.02, true);
  bx(M.concrete, PLANTER.x0, PLANTER.x1, PLANTER.y0, PLANTER.y1, 0, ENT.h + 0.2, true);
  bx(M.green, PLANTER.x0 + 3, PLANTER.x1 - 3, PLANTER.y0 + 3, PLANTER.y1 - 3, ENT.h + 0.2, ENT.h + 0.32);
  // Blue handrails: along the planter side of both lanes and the outside of lane B.
  const RAIL_H = 0.9;
  const rail = (px0: number, px1: number, py0: number, py1: number, h0: number, h1: number): void => {
    const n = Math.max(2, Math.round(Math.hypot(px1 - px0, py1 - py0) * S / 1.2) + 1);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), px = px0 + (px1 - px0) * t, py = py0 + (py1 - py0) * t, h = h0 + (h1 - h0) * t;
      bx(M.rail, px - 1, px + 1, py - 1, py + 1, h, h + RAIL_H);
    }
    const x0 = lx(px0), x1 = lx(px1), z0 = lz(py0), z1 = lz(py1);
    const len = Math.hypot(x1 - x0, z1 - z0, h1 - h0);
    const g = new BoxGeometry(len, 0.06, 0.06);
    const dir = new Vector3(x1 - x0, h1 - h0, z1 - z0).normalize();
    g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), dir));
    put(M.rail, g.translate((x0 + x1) / 2, (h0 + h1) / 2 + RAIL_H, (z0 + z1) / 2));
  };
  rail(RAMP.aX0 + 1, RAMP.aX0 + 1, RAMP.aY0, RAMP.bY1, ENT.h, rampMid);
  rail(RAMP.aX0, RAMP.bX0 + 2, RAMP.bY1 - 1, RAMP.bY1 - 1, rampMid, 0.02);
  rail(RAMP.aX0, RAMP.bX0 + 2, RAMP.bY0 + 1, RAMP.bY0 + 1, rampMid, 0.02);

  // ---------------- 小車道（往西下到地下室） ----------------
  const D = DRIVE.depth;
  slope(M.asphalt, DRIVE.x0, DRIVE.x1, DRIVE.y0, DRIVE.y1, 0, -D, true, 0.4);
  // Pit walls: north (under the ramp lane and the building), the basement-door end.
  bx(M.concrete, DRIVE.x0, ENT.x1, DRIVE.y1, RAMP.bY0, -D - 0.4, 0, true);
  bx(M.wall, ENT.x1, DRIVE.x1, DRIVE.y1, DRIVE.y1 + 6, -D - 0.4, 0.05, true);
  bx(M.wall, DRIVE.x1, DRIVE.x1 + 8, DRIVE.y0, DRIVE.y1 + 6, -D - 0.4, 0.4, true);
  bx(M.door, DRIVE.x1 - 1, DRIVE.x1, DRIVE.y0 + 6, DRIVE.y1 - 6, -D, -D + 2.6);
  for (let i = 1; i < 12; i++) bx(M.frame, DRIVE.x1 - 2, DRIVE.x1 - 1, DRIVE.y0 + 6, DRIVE.y1 - 6, -D + i * 0.22, -D + i * 0.22 + 0.03);
  // Retaining wall / planter along the outside of the driveway, full length of the bar.
  bx(M.concrete, RETAIN.x0, RETAIN.x1, RETAIN.y0, RETAIN.y1, -D - 0.4, RETAIN.h, true);
  bx(M.green, RETAIN.x0 + 3, RETAIN.x1 - 3, RETAIN.y0 + 4, RETAIN.y1 - 4, RETAIN.h, RETAIN.h + 0.1);
  // Paved strip at grade between the basement door and the east steps of the core (x 681–1105).
  bx(M.paving, DRIVE.x1 + 8, 1105, DRIVE.y0, DRIVE.y1 + 2, 0, 0.06);
  bx(M.paving, RECESS.x0, RECESS.x1, DRIVE.y1 + 2, RECESS.y, 0, 0.06);

  // ---------------- 北側採光井與矮牆 ----------------
  for (const [x0, x1] of WELLS) {
    bx(M.concrete, x0, x1, WELL.wallY0, WELL.wallY1, 0, 0.7, true);
    bx(M.gravel, x0, x1, WELL.y0, WELL.y1, 0, 0.12);
  }

  // ---------------- 外牆：洗石子外皮＋窗（跟學生宿舍C 同一套材質） ----------------
  const bld = campus.buildings.find((x) => x.id === DORM_G_ID);
  if (bld) {
    const H = bld.height, levels = Math.max(1, bld.levels || Math.round(H / 3.6)), storey = H / levels, PARAPET = 1.0;
    const r = bld.outer, n = r.length / 2;
    const loc = (i: number): [number, number] => {
      const dx = r[i * 2]! - W0[0], dz = r[i * 2 + 1]! - W0[1];
      return [dx * U[0] + dz * U[1], dx * V[0] + dz * V[1]];
    };
    const entranceX = lx(ENT.x1);
    let seed = 2937;
    const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      const [ax, az] = loc(i), [bx2, bz2] = loc((i + 1) % n);
      const len = Math.hypot(bx2 - ax, bz2 - az), dx = (bx2 - ax) / len, dz = (bz2 - az) / len;
      const nx = dz, nz = -dx; // outward (CCW ring)
      const theta = Math.atan2(-dz, dx);
      /** Box in edge coordinates: s along the edge from vertex i, t outward from the wall face. */
      const eb = (mat: MeshStandardMaterial, s0: number, s1: number, y0: number, y1: number, t0: number, t1: number): void => {
        const sm = (s0 + s1) / 2, tm = (t0 + t1) / 2;
        put(mat, new BoxGeometry(s1 - s0, y1 - y0, t1 - t0).rotateY(theta).translate(ax + dx * sm + nx * tm, (y0 + y1) / 2, az + dz * sm + nz * tm));
      };
      const entrance = Math.abs((ax + bx2) / 2 - entranceX) < 0.5 && Math.abs(dx) < 0.1;
      eb(M.wall, -0.08, len + 0.08, -0.3, H + PARAPET, 0.02, 0.08);
      eb(M.concrete, -0.1, len + 0.1, H + PARAPET, H + PARAPET + 0.12, -0.25, 0.14); // parapet cap
      eb(M.concrete, -0.1, len + 0.1, H - 0.2, H + 0.05, 0.02, 0.2); // roof band
      if (!entrance) eb(M.plinth, -0.08, len + 0.08, -0.3, 0.6, 0.02, 0.12);
      const recess = Math.abs(dz) < 0.1 && Math.abs((az + bz2) / 2 - lz(RECESS.y)) < 0.2;
      if (recess) {
        // 凹進去那段：整片實牆，左右兩端每層一扇樓梯間小窗。
        for (let f = 1; f < levels; f++) {
          const wy0 = f * storey + 1.0, wy1 = wy0 + 1.2;
          for (const [s0, s1] of [[0.45, 1.05], [len - 1.05, len - 0.45]] as const) {
            eb(M.glass, s0, s1, wy0, wy1, 0.06, 0.1);
            for (const x of [s0, s1 - 0.05]) eb(M.frame, x, x + 0.05, wy0, wy1, 0.06, 0.13);
            for (const y of [wy0, wy1 - 0.05]) eb(M.frame, s0, s1, y, y + 0.05, 0.06, 0.13);
            eb(M.concrete, s0 - 0.05, s1 + 0.05, wy0 - 0.1, wy0, 0.02, 0.16);
          }
        }
        continue;
      }
      /** Distance along this edge of a plan point (for plan-measured openings). */
      const sOf = (px: number, py: number): number => (lx(px) - ax) * dx + (lz(py) - az) * dz;
      const span = (a: number, b: number): [number, number] => [Math.min(a, b), Math.max(a, b)];
      /** Tall narrow window (stair / laundry side). */
      const smallWin = (s0: number, s1: number, fy: number): void => {
        const wy0 = fy + 0.85, wy1 = fy + 2.35;
        eb(M.glass, s0, s1, wy0, wy1, 0.06, 0.1);
        for (const x of [s0, s1 - 0.05]) eb(M.frame, x, x + 0.05, wy0, wy1, 0.06, 0.13);
        for (const y of [wy0, wy1 - 0.05, wy0 + 1.5 * 0.62]) eb(M.frame, s0, s1, y, y + 0.05, 0.06, 0.13);
        eb(M.concrete, s0 - 0.08, s1 + 0.08, wy1 + 0.05, wy1 + 0.17, 0.02, 0.22);
        eb(M.concrete, s0 - 0.05, s1 + 0.05, wy0 - 0.1, wy0, 0.02, 0.18);
      };
      /** Terracotta breeze-block screen (two lattice planes) over s0–s1 × y0–y1. */
      const screen = (l0: number, l1: number, y0: number, y1: number): void => {
        const w = l1 - l0, h = y1 - y0, sm = (l0 + l1) / 2;
        for (const tt of [0.17, 0.23]) {
          const g = new PlaneGeometry(w, h).rotateY(theta + Math.PI).translate(ax + dx * sm + nx * tt, (y0 + y1) / 2, az + dz * sm + nz * tt);
          const uv = g.getAttribute('uv');
          for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * w / 0.5, uv.getY(k) * h / 0.5);
          put(lattice, g);
        }
      };
      /** Laundry: dark opening behind a terracotta breeze-block screen, in a deep concrete frame. */
      const laundry = (l0: number, l1: number, fy: number): void => {
        const y0 = fy + 0.7, y1 = fy + 2.5;
        eb(M.dark, l0, l1, y0, y1, 0.08, 0.1);
        screen(l0, l1, y0, y1);
        for (const [a, c] of [[l0 - 0.15, l0], [l1, l1 + 0.15]] as const) eb(M.concrete, a, c, y0 - 0.15, y1 + 0.15, 0.02, 0.32);
        eb(M.concrete, l0 - 0.15, l1 + 0.15, y1, y1 + 0.15, 0.02, 0.32);
        eb(M.concrete, l0 - 0.15, l1 + 0.15, y0 - 0.15, y0, 0.02, 0.36);
      };
      /** Room window (glass, mullions, hood, sill, sometimes a split AC), centred at sc. */
      const WH = 1.5;
      const roomWin = (sc: number, f: number, ww: number): void => {
        const s0 = sc - ww / 2, s1 = sc + ww / 2, y0 = f * storey + 0.95, y1 = y0 + WH;
        eb(M.glass, s0, s1, y0, y1, 0.06, 0.1);
        for (const x of [s0, sc - 0.025, s1 - 0.05]) eb(M.frame, x, x + 0.05, y0, y1, 0.06, 0.13);
        for (const y of [y0, y1 - 0.05, y0 + WH * 0.62]) eb(M.frame, s0, s1, y, y + 0.05, 0.06, 0.13);
        eb(M.concrete, s0 - 0.1, s1 + 0.1, y1 + 0.05, y1 + 0.2, 0.02, 0.32); // concrete hood
        eb(M.concrete, s0 - 0.05, s1 + 0.05, y0 - 0.1, y0, 0.02, 0.2); // sill
        if (f > 0 && rnd() < 0.35) { // split AC on the sill
          const x = s1 - 0.5;
          eb(M.acWhite, x - 0.4, x + 0.4, y0 - 0.65, y0 - 0.1, 0.06, 0.36);
          eb(M.frame, x - 0.3, x + 0.3, y0 - 0.57, y0 - 0.18, 0.36, 0.37);
        }
      };
      /** Balcony opening o0–o1: one half terracotta drying-room screen (the o0 half when screenAtStart), the other half an open hole of the same size. */
      const halfBalcony = (o0: number, o1: number, fy: number, screenAtStart: boolean): void => {
        const y0 = fy + 0.1, y1 = fy + 2.6, m = (o0 + o1) / 2;
        eb(M.dark, o0, o1, y0, y1, 0.08, 0.1); // shadowed back of the balcony
        const [l0, l1] = screenAtStart ? [o0, m - 0.06] : [m + 0.06, o1];
        screen(l0, l1, y0, y1);
        eb(M.concrete, m - 0.06, m + 0.06, y0, y1, 0.02, 0.3); // mullion between screen and opening
        for (const [a, c] of [[o0 - 0.18, o0], [o1, o1 + 0.18]] as const) eb(M.concrete, a, c, y0 - 0.15, y1 + 0.18, 0.02, 0.36);
        eb(M.concrete, o0 - 0.18, o1 + 0.18, y1, y1 + 0.18, 0.02, 0.36);
        eb(M.concrete, o0 - 0.18, o1 + 0.18, y0 - 0.15, y0, 0.02, 0.4);
      };
      /** Ground-floor steel mesh door with a glass transom and a small hood. */
      const meshDoor = (s0: number, s1: number): void => {
        eb(M.dark, s0, s1, 0, 2.3, 0.06, 0.1);
        for (const x of [s0, s1 - 0.06]) eb(M.frame, x, x + 0.06, 0, 2.9, 0.06, 0.14);
        for (const y of [2.24, 2.84]) eb(M.frame, s0, s1, y, y + 0.06, 0.06, 0.14);
        for (let k = 1; k < 6; k++) { const x = s0 + ((s1 - s0) * k) / 6; eb(M.frame, x - 0.01, x + 0.01, 0.05, 2.24, 0.1, 0.12); }
        for (let y = 0.25; y < 2.2; y += 0.25) eb(M.frame, s0, s1, y - 0.01, y + 0.01, 0.1, 0.12);
        eb(M.glass, s0, s1, 2.3, 2.84, 0.06, 0.1); // transom
        eb(M.concrete, s0 - 0.12, s1 + 0.12, 2.9, 3.05, 0.02, 0.25);
      };
      const midX = (ax + bx2) / 2, midZ = (az + bz2) / 2;
      const wingSide = Math.abs(dx) < 0.1 && midZ > lz(722) && (Math.abs(midX - lx(632)) < 0.2 || Math.abs(midX - lx(957)) < 0.2);
      const wingEnd = Math.abs(dz) < 0.1 && Math.abs(midZ - lz(1080)) < 0.2;
      // 西端（平面圖 x 1252，正門的對面）：使用者 2026-11-30「跟正面一樣，但沒有門口」→ 同一套洗衣間＋小窗；一樓另做花磚牆＋兩扇鐵網門。
      const westEnd = Math.abs(dx) < 0.1 && Math.abs(midX - lx(1252)) < 0.2;
      if (entrance || westEnd) {
        // 正面（使用者 2026-11-30 街景）：北側（照片右邊）一欄紅色洗衣間，左邊兩扇小窗，再往南整片實牆；2F 以上每層一組，一樓是門廳。
        const fromN = (d: number): number => (dz > 0 ? len - d : d); // distance from the north corner → s
        const span2 = (d0: number, d1: number): [number, number] => span(fromN(d0), fromN(d1));
        for (let f = 1; f < levels; f++) {
          laundry(...span2(1.3, 3.2), f * storey);
          for (const [d0, d1] of [[3.9, 4.7], [5.1, 5.9]]) smallWin(...span2(d0!, d1!), f * storey);
        }
        if (westEnd) {
          // 西端一樓（使用者 2026-11-30 右側街景）：靠北角紅色花磚牆（跟樓上同大小），小窗正下方兩扇鐵網門。
          laundry(...span2(1.3, 3.2), 0); // 一樓那欄跟樓上同大小（使用者）
          for (const [d0, d1] of [[3.85, 4.75], [5.05, 5.95]]) meshDoor(...span2(d0!, d1!));
        }
        continue;
      }
      if (wingEnd) {
        // 北翼末端（使用者 2026-11-30 後面街景）：東角（平面圖 x 632 那角）一欄紅色洗衣間，旁邊兩扇小窗（走廊盡頭），其餘實牆。
        for (let f = 1; f < levels; f++) {
          laundry(...span(sOf(655, 1080), sOf(700, 1080)), f * storey);
          for (const [x0, x1] of [[738, 758], [778, 798]] as const) smallWin(...span(sOf(x0, 1080), sOf(x1, 1080)), f * storey);
        }
        // 一樓（使用者 2026-11-30「右側一樓」街景）：花磚牆跟樓上同大小，小窗正下方兩扇鐵網門。
        laundry(...span(sOf(655, 1080), sOf(700, 1080)), 0);
        for (const [x0, x1] of [[736, 760], [776, 800]] as const) meshDoor(...span(sOf(x0, 1080), sOf(x1, 1080)));
        continue;
      }
      if (wingSide && Math.abs(midX - lx(632)) < 0.2) {
        // 北翼東面（平面圖 x 632）：走廊端、105、106 各一扇寬窗；靠北角（洗衣間後面）那格陽台，
        // 使用者 2026-11-30：原本的綠網改成跟主棟東北角一樣（靠角一半紅色花磚、一半鏤空）。
        for (let f = 0; f < levels; f++) for (const py of [766, 853, 941]) roomWin(sOf(632, py), f, 2.4);
        const [b0, b1] = span(sOf(632, 988), sOf(632, 1074));
        const screenAtStart = Math.abs(sOf(632, 1080) - b0) < Math.abs(sOf(632, 1080) - b1);
        for (let f = 1; f < levels; f++) halfBalcony(b0 + 0.1, b1 - 0.1, f * storey, screenAtStart);
        continue;
      }
      const BAY = 3.4, WW = 1.8;
      // 北翼西面（平面圖 x 957）：101–104 四間，每間 3.4 m 一扇窗。
      const cols = wingSide ? 4 : Math.max(0, Math.floor((len - 0.6) / BAY));
      const start = wingSide ? Math.min(sOf(957, 1075), sOf(957, 735)) : (len - cols * BAY) / 2;
      // 主棟北面東段（平面圖 y 722、x 345–632）：使用者 2026-11-30 街景「最右邊那一格是陽台」→ 靠東北角那一格 2F 以上是陽台，
      // 開口一半（靠角）紅色花磚曬衣間、一半直接鏤空。
      const northEast = Math.abs(dz) < 0.1 && Math.abs(midZ - lz(722)) < 0.2 && midX < lx(632);
      const cornerC = northEast ? (sOf(345, 722) < len / 2 ? 0 : cols - 1) : -1;
      for (let f = 0; f < levels; f++) for (let c = 0; c < cols; c++) {
        const sc = start + BAY * (c + 0.5);
        if (c !== cornerC || f === 0) { roomWin(sc, f, WW); continue; }
        halfBalcony(sc - BAY / 2 + 0.35, sc + BAY / 2 - 0.35, f * storey, cornerC === 0);
      }
    }
  }

  for (const [mat, list] of parts) {
    if (textured.has(mat)) for (const x of list) uvBox(x, 2);
    const g = mergeGeometries(list.map((x) => { for (const k of Object.keys(x.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') x.deleteAttribute(k); return x; }));
    for (const x of list) x.dispose();
    if (!g) continue;
    const m = new Mesh(tracker.geometry(g), mat);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
  }
  parts.clear(); // `dispose` would keep all the pieces in memory
  return {
    dispose() {
      for (const c of colliders) physics.removeCollider(c, false);
      root.removeFromParent();
    },
  };
}
