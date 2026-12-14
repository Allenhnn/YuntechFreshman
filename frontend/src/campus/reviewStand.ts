import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Shape,
  Vector3,
  type BufferGeometry,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { CampusData } from './campusTypes';

/**
 * 體育場司令台（使用者 2026-12-10：照片＝面操場的一側，手繪草圖＝面球場的一側）。
 *
 * 面操場：前緣一道白色矮牆，後面 11 排看台往上（灰色階面、紅色長椅），5 條走道（綠色側緣）把看台
 * 分成 6 區，中間與兩端各有一座樓梯從跑道邊上到第一排；看台後面一排藍灰色圓柱，撐著一整片
 * 往操場出挑、前緣往上翹的清水混凝土大屋頂；正中央圓柱之間一個白色量體。兩端白色側牆順著看台斜下。
 * 面球場：一整面牆（左邊一扇門），兩端各一個出口；牆前一座長形平台（司令台本身），兩端各一道樓梯。
 *
 * Local frame: origin at the footprint centre, +x along the long edge, +z toward the sports ground.
 */
export const REVIEW_STAND_ID = 234786930;

interface Frame { cx: number; cz: number; yaw: number; length: number; depth: number }

function frameOf(outer: readonly number[], toward: [number, number]): Frame {
  let cx = 0, cz = 0;
  const n = outer.length / 2;
  for (let i = 0; i < outer.length; i += 2) { cx += outer[i]!; cz += outer[i + 1]!; }
  cx /= n; cz /= n;
  let length = 0, depth = Infinity, yaw = 0;
  for (let i = 0; i < n; i++) {
    const ax = outer[i * 2]!, az = outer[i * 2 + 1]!, bx = outer[((i + 1) % n) * 2]!, bz = outer[((i + 1) % n) * 2 + 1]!;
    const l = Math.hypot(bx - ax, bz - az);
    if (l > length) { length = l; yaw = Math.atan2(-(bz - az), bx - ax); }
    depth = Math.min(depth, l);
  }
  // Local +z is (sin yaw, cos yaw): turn it toward the sports ground.
  if (Math.sin(yaw) * (toward[0] - cx) + Math.cos(yaw) * (toward[1] - cz) < 0) yaw += Math.PI;
  return { cx, cz, yaw, length, depth };
}

/** The OSM box is drawn by this model instead. */
export function markReviewStand(campus: CampusData): void {
  const b = campus.buildings.find((x) => x.id === REVIEW_STAND_ID);
  if (b) b.replacedBy = 'reviewStand';
}

/** Front stairs reach this far past the footprint on the ground's side, the platform on the courts' side. */
const FRONT_REACH = 2.5, BACK_REACH = 7.5;

function standFrame(campus: CampusData): Frame | null {
  const b = campus.buildings.find((x) => x.id === REVIEW_STAND_ID);
  if (!b) return null;
  const ground = campus.fields.filter((f) => f.kind === 'soccer').map((f) => {
    const o = f.outer;
    let x = 0, z = 0;
    for (let i = 0; i < o.length; i += 2) { x += o[i]!; z += o[i + 1]!; }
    return [x / (o.length / 2), z / (o.length / 2)] as [number, number];
  }).sort((p, q) => Math.hypot(p[0] - b.outer[0]!, p[1] - b.outer[1]!) - Math.hypot(q[0] - b.outer[0]!, q[1] - b.outer[1]!))[0];
  return ground ? frameOf(b.outer, ground) : null;
}

/** No trees on the stand, its front stairs or the platform. */
export function reviewStandTreeFree(campus: CampusData): number[][] {
  const f = standFrame(campus);
  if (!f) return [];
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw), hl = f.length / 2 + 2, hw = f.depth / 2;
  return [[[hl, hw + FRONT_REACH], [-hl, hw + FRONT_REACH], [-hl, -hw - BACK_REACH], [hl, -hw - BACK_REACH]]
    .flatMap(([x, z]) => [f.cx + x! * c + z! * s, f.cz - x! * s + z! * c])];
}

export interface ReviewStand { dispose(): void }

export function createReviewStand(scene: Scene, physics: RAPIER.World, campus: CampusData, tracker: ResourceTracker): ReviewStand | null {
  const b = campus.buildings.find((x) => x.id === REVIEW_STAND_ID);
  if (!b || b.replacedBy !== 'reviewStand') return null;
  const f = standFrame(campus);
  if (!f) return null;
  const HL = f.length / 2, HW = f.depth / 2;

  const root = new Group();
  root.name = '司令台';
  root.position.set(f.cx, 0, f.cz);
  root.rotation.y = f.yaw;
  scene.add(root);
  const colliders: RAPIER.Collider[] = [];
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), f.yaw);
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw);

  const std = (color: number, roughness = 0.88, metalness = 0): MeshStandardMaterial =>
    tracker.material(new MeshStandardMaterial({ color, roughness, metalness }));
  /** Grey speckled stone (terrazzo) of the walls facing the track (photos 6897 / 6910); repeat per UV unit. */
  const speckleCanvas = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    if (g) {
      g.fillStyle = '#b4b0a8';
      g.fillRect(0, 0, 128, 128);
      let seed = 7;
      const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 900; i++) {
        const v = rnd();
        g.fillStyle = v < 0.45 ? '#8f8b84' : v < 0.8 ? '#cdc9c1' : '#6e6a64';
        g.fillRect(Math.floor(rnd() * 128), Math.floor(rnd() * 128), 1 + Math.floor(rnd() * 2), 1 + Math.floor(rnd() * 2));
      }
    }
    return c;
  })();
  const speckled = (ru: number, rv: number): MeshStandardMaterial => {
    const t = tracker.texture(new CanvasTexture(speckleCanvas));
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(ru, rv);
    return tracker.material(new MeshStandardMaterial({ map: t, roughness: 0.85 }));
  };
  const drawingMat = ((): MeshStandardMaterial => {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 64;
    const g = c.getContext('2d');
    if (g) {
      g.fillStyle = '#e4e1d9'; g.fillRect(0, 0, 512, 64);
      g.strokeStyle = '#8f8b83'; g.lineWidth = 2;
      for (let k = 0; k < 4; k++) {
        const x = 64 + k * 128;
        g.beginPath(); g.arc(x - 14, 30, 12, 0, Math.PI * 2); g.stroke();
        g.beginPath(); g.arc(x + 16, 26, 7, 0, Math.PI * 2); g.stroke();
        g.beginPath(); g.moveTo(x + 16, 33); g.lineTo(x + 14, 48); g.lineTo(x + 6, 58); g.moveTo(x + 14, 48); g.lineTo(x + 24, 58);
        g.moveTo(x + 4, 38); g.lineTo(x + 28, 36); g.stroke();
      }
    }
    const t = tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    return tracker.material(new MeshStandardMaterial({ map: t, roughness: 0.8 }));
  })();
  const red = std(0xc42a24, 0.5), wood = std(0x8a6642, 0.8), woodDark = std(0x5e4329, 0.85);
  const M = {
    white: std(0xdedbd3),
    tread: std(0xaaa69e, 0.92),
    seat: std(0x6e2a33, 0.7), // maroon benches (Street View)
    aisle: std(0x5bb8a6, 0.75), // teal aisle steps (Street View)
    green: std(0x4fae9c, 0.7),
    roof: std(0x7a7873, 0.95), // weathered fair-faced concrete (photos 6909 / 6948)
    soffit: std(0x6c6a66, 0.95),
    concrete: std(0xb9b6af, 0.85),
    mosaic: std(0xa8a6a1, 0.9),
    steel: std(0xb8bbbd, 0.35, 0.7),
    stoneBox: speckled(12, 1.2),
    stoneExt: speckled(0.5, 0.5),
    column: std(0xdcd9d1, 0.6),
    platform: std(0xc9bfae, 0.9),
    door: std(0x4d5c56, 0.6, 0.2),
    knob: std(0xc9c4b8, 0.3, 0.8),
    dark: std(0x2b2b2a, 0.95),
    sign: std(0x2f8a4e, 0.6),
    metal: std(0x6d7073, 0.4, 0.7),
  };
  const parts = new Map<MeshStandardMaterial, BufferGeometry[]>();
  const put = (mat: MeshStandardMaterial, g: BufferGeometry): void => {
    const list = parts.get(mat) ?? [];
    list.push(g.index ? g.toNonIndexed() : g);
    parts.set(mat, list);
  };
  const solid = (w: number, h: number, d: number, x: number, y0: number, z: number): void => {
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
        .setTranslation(f.cx + x * c + z * s, y0 + h / 2, f.cz - x * s + z * c)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )));
  };
  /** Box resting on y0, centred at local (x, z). */
  const box = (mat: MeshStandardMaterial, w: number, h: number, d: number, x: number, y0: number, z: number, collide = false): void => {
    put(mat, new BoxGeometry(w, h, d).translate(x, y0 + h / 2, z));
    if (collide) solid(w, h, d, x, y0, z);
  };
  /** A (z, y) outline extruded along x from x0 to x1. */
  const profile = (mat: MeshStandardMaterial, pts: [number, number][], x0: number, x1: number): void => {
    const sh = new Shape();
    pts.forEach(([z, y], i) => (i ? sh.lineTo(z, y) : sh.moveTo(z, y)));
    sh.closePath();
    // Extruded along +z, then turned so the extrusion runs along x: (u, v, w) → (−w, v, u).
    put(mat, new ExtrudeGeometry(sh, { depth: x1 - x0, bevelEnabled: false, curveSegments: 12 }).rotateY(-Math.PI / 2).translate(x1, 0, 0));
  };

  // Court side: the platform (司令台) with stairs at its ends facing the courts, and between those
  // stairs the wall steps back (RECESS) with the two passages through it.
  const P_H = 1.2, P_D = 5, EXIT = 3, P_HALF = HL - EXIT - 6, P_STAIR = 3, RECESS = 1.5;
  const RX = P_HALF - P_STAIR;
  const zWall = -HW + RECESS;

  // --- Seating, facing the sports ground ------------------------------------------------------
  const ROWS = 11, TREAD = 0.8, RISE = 0.42, FRONT_H = 1.4;
  const zFront = HW - 1.2; // behind the front parapet
  const zBack = zFront - ROWS * TREAD;
  const rowTop = (i: number): number => FRONT_H + RISE * i;
  const AISLE = 1.4, PASS = 3.6;
  const aisles = [-0.42, -0.21, 0, 0.21, 0.42].map((t) => t * f.length);
  // The 2nd and 4th aisles become wide level passages straight through the stand at the platform's
  // height: up the platform's stairs, walk through, and down the front stairs to the track (使用者 2026-12-10).
  const passes = [aisles[1]!, aisles[3]!];
  const widthOf = (x: number): number => (passes.includes(x) ? PASS : AISLE);
  const sideIn = HL - 0.4; // inside the end walls
  // Sections between the aisles: each row a solid tread, a red bench on it.
  const edges = [-sideIn, ...aisles.flatMap((x) => [x - widthOf(x) / 2, x + widthOf(x) / 2]), sideIn];
  for (let k = 0; k < edges.length; k += 2) {
    const x0 = edges[k]!, x1 = edges[k + 1]!, w = x1 - x0, xm = (x0 + x1) / 2;
    for (let i = 0; i < ROWS; i++) {
      const z1 = zFront - i * TREAD;
      box(M.tread, w, rowTop(i), z1 - zBack, xm, 0, (zBack + z1) / 2, true);
      box(M.seat, w - 0.3, 0.34, 0.38, xm, rowTop(i), z1 - 0.55);
    }
  }
  // Aisles: half-row steps (climbable), green kerbs either side.
  for (const x of aisles) {
    const w = widthOf(x);
    if (passes.includes(x)) {
      // Level floor from the platform (P_H) to the front row (FRONT_H), in 0.05 m ramps; white walls on the cut.
      const N = 4, len = zFront - zWall;
      for (let k = 0; k < N; k++) box(M.tread, w, P_H + ((FRONT_H - P_H) * (k + 1)) / N, len / N, x, 0, zWall + (k + 0.5) * (len / N), true);
      for (const side of [-1, 1]) {
        const wx = x + side * (w / 2 + 0.1);
        profile(M.stoneExt, [[HW, 0], [HW, FRONT_H + 0.9], [zFront, FRONT_H + 0.9], [zBack, rowTop(ROWS - 1) + 0.25], [zBack, 0]], wx - 0.1, wx + 0.1);
        solid(0.2, FRONT_H + 0.9, HW - zBack, wx, 0, (HW + zBack) / 2);
      }
      continue;
    } {
      for (let i = 0; i < ROWS; i++) {
        const z1 = zFront - i * TREAD;
        box(M.aisle, w, i ? rowTop(i) - RISE / 2 : rowTop(0), TREAD / 2, x, 0, z1 - TREAD / 4, true);
        box(M.aisle, w, rowTop(i), TREAD / 2, x, 0, z1 - TREAD * 0.75, true);
      }
    }
    for (const side of [-1, 1]) {
      const kx = x + side * (w / 2 + 0.06);
      profile(M.green, [[zFront, FRONT_H], [zFront, FRONT_H + 0.22], [zBack, rowTop(ROWS - 1) + 0.22], [zBack, rowTop(ROWS - 1)]], kx - 0.06, kx + 0.06);
    }
  }
  // Front parapet, broken where stairs come up from the ground (middle and both ends).
  const gaps = [aisles[0]!, aisles[2]!, aisles[4]!];
  gaps.push(...passes);
  gaps.sort((p, r) => p - r);
  const cuts = [-sideIn, ...gaps.flatMap((x) => [x - widthOf(x) / 2, x + widthOf(x) / 2]), sideIn];
  const pd = HW - zFront, pzc = (HW + zFront) / 2;
  for (let k = 0; k < cuts.length; k += 2) {
    const x0 = cuts[k]!, x1 = cuts[k + 1]!;
    box(M.stoneBox, x1 - x0, FRONT_H + 0.9, pd, (x0 + x1) / 2, 0, pzc, true);
    box(M.green, x1 - x0, 0.08, pd + 0.02, (x0 + x1) / 2, FRONT_H + 0.9, pzc);
    // Dark louvred vents low in the front wall (Street View), clear of the yellow board.
    for (let vx = x0 + 2.2; vx <= x1 - 2.2; vx += 5) {
      if (Math.abs(vx - 0.105 * f.length) < 2.4) continue;
      box(M.dark, 1.3, 0.6, 0.04, vx, 0.45, HW + 0.02);
      for (let k = 0; k < 5; k++) box(M.metal, 1.3, 0.035, 0.05, vx, 0.5 + k * 0.11, HW + 0.05);
    }
  }
  // Red banner on the front parapet (Street View: 「防疫期間 請戴好口罩！」).
  {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 80;
    const g = c.getContext('2d');
    if (g) {
      g.fillStyle = '#c8232c'; g.fillRect(0, 0, 512, 80);
      g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = "700 40px system-ui, 'PingFang TC', sans-serif";
      g.fillText('防疫期間 請戴好口罩！', 256, 42);
    }
    const t = tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    const banner = new Mesh(tracker.geometry(new PlaneGeometry(3.6, 0.56)), tracker.material(new MeshStandardMaterial({ map: t, roughness: 0.7 })));
    banner.position.set(0, FRONT_H + 0.35, HW + 1.72); // on the projecting box in the middle (Street View)
    root.add(banner);
  }
  // The yellow 「田徑場跑道使用方式」 board on the front wall, facing the track (photos 6897 / 6911).
  {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 300;
    const g = c.getContext('2d');
    if (g) {
      g.fillStyle = '#f3d84e';
      g.fillRect(0, 0, 512, 300);
      g.fillStyle = '#2f8a4e';
      g.fillRect(0, 0, 512, 74);
      g.fillStyle = '#ffffff';
      g.font = "800 46px system-ui, 'PingFang TC', sans-serif";
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('田徑場跑道使用方式', 256, 39);
      g.fillStyle = '#2a2a2a';
      g.textAlign = 'left';
      g.font = "700 28px system-ui, 'PingFang TC', sans-serif";
      ['競速練習　使用 1–3 跑道', '慢跑健走　使用 4–6 跑道', '一般運動　使用 7–8 跑道', '請勿於跑道上騎乘自行車'].forEach((line, i) => g.fillText(line, 28, 112 + i * 50));
    }
    const t = tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    const sign = new Mesh(tracker.geometry(new PlaneGeometry(3.2, 1.9)), tracker.material(new MeshStandardMaterial({ map: t, roughness: 0.6 })));
    sign.position.set(0.21 * f.length * 0.5, 1.2, HW + 0.03);
    root.add(sign);
  }
  const STEPS = 7, STEP = FRONT_H / STEPS, RUN = 0.3;
  // Front stairs, redone after the Street View front photo (使用者 2026-12-15：階梯設計依照片重新設計):
  // near each end a teal stair climbs along the wall toward the middle to a landing at the end aisle;
  // the middle has no stair but a projecting box with the red banner over a dark opening; the passages
  // keep their straight stairs down to the track (teal); a low plinth step runs along the whole front.
  box(M.stoneBox, 2 * sideIn, 0.22, 0.7, 0, 0, HW + 0.35, true);
  for (const x of gaps) {
    box(M.tread, widthOf(x), FRONT_H, pd, x, 0, pzc, true);
    if (x === aisles[2]) {
      box(M.stoneBox, 5.4, 1.1, 1.7, x, FRONT_H - 0.2, HW + 0.85, true); // the projecting box
      box(M.dark, 3.4, FRONT_H - 0.25, 0.06, x, 0.22, HW + 0.03); // dark opening below it
      for (let k = 0; k < 6; k++) box(M.metal, 3.4, 0.04, 0.05, x, 0.35 + k * 0.18, HW + 0.07);
      continue;
    }
    if (x === aisles[0] || x === aisles[4]) {
      const sx = Math.sign(x), w = widthOf(x), SW = 1.2, NS = 7, RUN2 = 0.38;
      const zS0 = HW, zS1 = HW + SW, xTop = x + sx * (w / 2), xBot = xTop + sx * NS * RUN2; // bottom toward the end
      box(M.aisle, w, FRONT_H, SW, x, 0, (zS0 + zS1) / 2, true); // landing in front of the gap
      for (let k = 0; k < NS; k++) {
        const xa = xBot - sx * k * RUN2, h = (FRONT_H * (k + 1)) / (NS + 1);
        box(M.aisle, RUN2, h, SW, xa - (sx * RUN2) / 2, 0, (zS0 + zS1) / 2, true);
      }
      // A grey wedge on the track side, just above the treads, so the teal stair shows from the track.
      const lo = Math.min(xBot, x - sx * (w / 2)), hi = Math.max(xBot, x - sx * (w / 2));
      const cheekPts: [number, number][] = sx > 0
        ? [[lo, 0], [lo, FRONT_H + 0.15], [xTop, FRONT_H + 0.15], [hi, 0.25], [hi, 0]]
        : [[lo, 0], [lo, 0.25], [xTop, FRONT_H + 0.15], [hi, FRONT_H + 0.15], [hi, 0]];
      const sh = new Shape();
      cheekPts.forEach(([px, py], i) => (i ? sh.lineTo(px, py) : sh.moveTo(px, py)));
      sh.closePath();
      put(M.stoneExt, new ExtrudeGeometry(sh, { depth: 0.2, bevelEnabled: false }).translate(0, 0, zS1));
      solid(hi - lo, FRONT_H + 0.15, 0.2, (lo + hi) / 2, 0, zS1 + 0.1);
      continue;
    }
    for (let k = 0; k < STEPS - 1; k++) box(M.aisle, widthOf(x), STEP * (k + 1), RUN, x, 0, HW + (STEPS - 1 - k) * RUN - RUN / 2, true);
  }
  // End walls following the rake.
  for (const side of [-1, 1]) {
    const x = side * (HL - 0.2);
    profile(M.stoneExt, [[HW, 0], [HW, FRONT_H + 0.9], [zBack, rowTop(ROWS - 1) + 1.1], [zBack, 0]], x - 0.2, x + 0.2);
    solid(0.4, rowTop(ROWS - 1) + 1.1, HW - zBack, x, 0, (HW + zBack) / 2);
    // On the end face (Street View): a dark window with a red notice above, low in the front block.
    const xo = side * (HL + 0.02);
    box(M.dark, 0.04, 0.8, 1.6, xo, 0.9, HW - 2.2);
    for (let k = 0; k < 4; k++) box(M.metal, 0.05, 0.8, 0.04, xo, 0.9, HW - 2.9 + k * 0.45);
    box(red, 0.04, 0.35, 1.1, xo, 1.85, HW - 2.2);
  }

  // --- Back block: the wall facing the courts --------------------------------------------------
  const BACK_H = rowTop(ROWS - 1) + 0.6;
  // Full depth outside the recess; between the platform stairs the face steps back to zWall, broken by
  // the two passages (open at the bottom, a slab across their tops).
  for (const side of [-1, 1]) box(M.white, HL - EXIT - RX, BACK_H, zBack + HW, side * (HL - EXIT + RX) / 2, 0, (zBack - HW) / 2, true);
  const runs = [-RX, ...passes.flatMap((x) => [x - PASS / 2, x + PASS / 2]), RX];
  for (let k = 0; k < runs.length; k += 2) box(M.white, runs[k + 1]! - runs[k]!, BACK_H, zBack - zWall, (runs[k]! + runs[k + 1]!) / 2, 0, (zBack + zWall) / 2, true);
  for (const x of passes) box(M.white, PASS, 0.5, zBack - zWall, x, BACK_H - 0.5, (zBack + zWall) / 2, true);
  for (const side of [-1, 1]) {
    // 出口: the ends are passages, roofed over, dark inside.
    const x = side * (HL - EXIT / 2);
    box(M.white, EXIT, BACK_H - 3, zBack + HW, x, 3, (zBack - HW) / 2, true);
    // Open right through to the track (photos 6953 / 6968): mosaic walls both sides, a light concrete
    // floor, a strip light under the slab, a round column at the court-side mouth, a drinking fountain.
    const len = zBack + HW, zc = (zBack - HW) / 2;
    for (const wx of [x - side * (EXIT / 2 - 0.1), x + side * (EXIT / 2 - 0.1)]) box(M.mosaic, 0.2, 3, len, wx, 0, zc, true);
    box(M.concrete, EXIT - 0.4, 0.03, len, x, 0, zc);
    box(M.white, 0.25, 0.08, 1.2, x, 2.9, zc);
    put(M.mosaic, new CylinderGeometry(0.35, 0.35, 3, 16).translate(x - side * (EXIT / 2 - 0.45), 1.5, -HW + 0.5));
    solid(0.7, 3, 0.7, x - side * (EXIT / 2 - 0.45), 0, -HW + 0.5);
    box(M.steel, 0.45, 1.0, 0.4, x + side * (EXIT / 2 - 0.45), 0, zc + 1.5, true);
    box(M.metal, 0.4, 0.06, 0.35, x + side * (EXIT / 2 - 0.45), 1.0, zc + 1.5);
    // Passage fittings (photos 6951–6970): a red fire-extinguisher cabinet, a white notice board,
    // a CCTV camera on the column at the mouth, a speaker under the slab.
    const wIn = (s2: number): number => x + s2 * side * (EXIT / 2 - 0.21); // inner faces of the two walls
    box(red, 0.12, 0.75, 0.5, wIn(1) - side * 0.06, 0.8, zc - 3);
    box(M.white, 0.13, 0.1, 0.4, wIn(1) - side * 0.065, 1.2, zc - 3);
    box(M.metal, 0.06, 1.0, 1.6, wIn(-1) + side * 0.03, 1.1, zc + 0.5);
    box(M.white, 0.04, 0.9, 1.5, wIn(-1) + side * 0.06, 1.15, zc + 0.5);
    const camX = x - side * (EXIT / 2 - 0.45);
    box(M.metal, 0.08, 0.08, 0.25, camX, 2.65, -HW + 0.12);
    box(M.white, 0.14, 0.12, 0.3, camX, 2.5, -HW - 0.1);
    box(M.dark, 0.08, 0.08, 0.02, camX, 2.52, -HW - 0.26);
    box(M.white, 0.3, 0.3, 0.2, x, 2.55, zc + 3);
    box(M.sign, 1.6, 0.5, 0.08, x, 3.3, -HW - 0.04);
  }
  // A door near the left end as seen from the courts (local +x is on the left when facing +z).
  const doorX = HL - EXIT - 4;
  box(M.door, 2.2, 2.6, 0.1, doorX, 0, -HW - 0.05);
  box(M.white, 2.6, 0.25, 0.25, doorX, 2.6, -HW - 0.12);
  for (const dx of [-0.15, 0.15]) box(M.knob, 0.06, 0.25, 0.08, doorX + dx, 1.0, -HW - 0.14);
  // Back face between the platform stairs (photos 6949–6971): grey mosaic on the platform storey with
  // stainless grille doors (選手休息區), a white balcony parapet, barred windows above.
  const backRuns = [-RX, ...passes.flatMap((x) => [x - PASS / 2, x + PASS / 2]), RX];
  for (let k = 0; k < backRuns.length; k += 2) {
    const x0 = backRuns[k]! + 0.3, x1 = backRuns[k + 1]! - 0.3, w = x1 - x0, xm = (x0 + x1) / 2;
    if (w < 1) continue;
    box(M.mosaic, w, 3.4 - P_H, 0.05, xm, P_H, zWall - 0.03);
    box(M.white, w + 0.6, 0.9, 0.6, xm, 3.4, zWall - 0.3);
    // Line drawings of athletes on the balcony parapet (Street View), facing the courts.
    {
      const plane = new Mesh(tracker.geometry(new PlaneGeometry(w + 0.4, 0.8).rotateY(Math.PI)), drawingMat);
      plane.position.set(xm, 3.85, zWall - 0.62);
      root.add(plane);
    }
    for (let x = x0 + 1.6; x <= x1 - 1.6; x += 3.6) {
      // Wooden louvred windows (Street View), a white frame round each.
      box(M.white, 2.1, 1.3, 0.05, x, 4.5, zWall - 0.03);
      box(wood, 1.9, 1.1, 0.06, x, 4.6, zWall - 0.05);
      for (let y = 4.65; y < 5.65; y += 0.12) box(woodDark, 1.9, 0.03, 0.05, x, y, zWall - 0.1);
    }
    for (let x = x0 + 2.5; x <= x1 - 2.5; x += 7.5) {
      box(M.steel, 1.2, 2.2, 0.06, x, P_H, zWall - 0.06);
      for (let y = P_H + 0.25; y < P_H + 2.1; y += 0.22) box(M.dark, 1.0, 0.04, 0.04, x, y, zWall - 0.1);
      // Barred transom over each grille door (photos 6951 / 6970).
      box(M.steel, 1.2, 0.05, 0.06, x, P_H + 2.2, zWall - 0.06);
      box(M.dark, 1.2, 0.7, 0.04, x, P_H + 2.25, zWall - 0.04);
      for (let b = -0.5; b <= 0.51; b += 0.125) box(M.steel, 0.03, 0.7, 0.05, x + b, P_H + 2.25, zWall - 0.08);
    }
  }
  // Middle: a white volume between the columns, up toward the roof.
  box(M.white, 10, 9.2 - BACK_H, 4, 0, BACK_H, zBack - 0.5);

  // --- Columns and the cantilevered roof ------------------------------------------------------
  const SOFFIT_BACK = 9.6;
  for (const x of [-0.33, -0.11, 0.11, 0.33].map((t) => t * f.length)) {
    const h = SOFFIT_BACK + 0.2 - BACK_H;
    put(M.column, new CylinderGeometry(0.45, 0.45, h, 16).translate(x, BACK_H + h / 2, zBack + 0.6));
    solid(0.9, h, 0.9, x, BACK_H, zBack + 0.6);
  }
  // The roof reaches back over the 司令台 platform (photos 6949 / 6950); 使用者 2026-12-14：背面那六根高柱拿掉.
  const roofBack = -HW - P_D + 0.2, roofFront = HW + 1.6;
  // Section: a U (使用者 2026-12-14：頂部再 U 一點): lowest over the column line, both edges sweeping up,
  // the front (over the seats) further than the back.
  const zLow = zBack + 0.6, RISE_F = 2.6, RISE_B = 2.0, THICK = 0.5, N = 16;
  const soffitAt = (z: number): number => z >= zLow
    ? SOFFIT_BACK + RISE_F * ((z - zLow) / (roofFront - zLow)) ** 2
    : SOFFIT_BACK + RISE_B * ((zLow - z) / (zLow - roofBack)) ** 2;
  const bottom: [number, number][] = [], top: [number, number][] = [];
  for (let k = 0; k <= N; k++) { const z = roofBack + ((zLow - roofBack) * k) / N; bottom.push([z, soffitAt(z)]); }
  for (let k = 1; k <= N; k++) { const z = zLow + ((roofFront - zLow) * k) / N; bottom.push([z, soffitAt(z)]); }
  for (let k = bottom.length - 1; k >= 0; k--) top.push([bottom[k]![0], bottom[k]![1] + THICK + (k === 0 || k === bottom.length - 1 ? 0.15 : 0)]);
  profile(M.roof, [...bottom, ...top], -HL - 1.2, HL + 1.2);
  // Tall round white columns along the back, from the ground up to the roof's underside (Street View;
  // 使用者 2026-12-15：要加回來), each with a lamp and a small camera box near the top. Kept clear of the
  // platform's end stairs.
  {
    const zc = -HW - 0.55, top = soffitAt(zc);
    for (let x = -HL + 4; x <= HL - 4 + 0.01; x += (2 * HL - 8) / 8) {
      if (Math.abs(Math.abs(x) - P_HALF) < 2.2) continue;
      put(M.column, new CylinderGeometry(0.42, 0.42, top, 16).translate(x, top / 2, zc));
      solid(0.84, top, 0.84, x, 0, zc);
      box(M.metal, 0.22, 0.3, 0.25, x, top - 2.2, zc - 0.5);
      box(M.white, 0.3, 0.12, 0.4, x, top - 1.5, zc - 0.55);
    }
  }

  // --- 司令台 platform in front of the court-side wall; stairs at both ends face the courts --------
  const pFront = -HW - P_D, STAIR_N = 6, S_RUN = 0.4;
  const slab = (x0: number, x1: number, z0: number, z1: number): void => {
    box(M.white, x1 - x0, P_H - 0.06, z1 - z0, (x0 + x1) / 2, 0, (z0 + z1) / 2, true);
    box(M.platform, x1 - x0, 0.06, z1 - z0, (x0 + x1) / 2, P_H - 0.06, (z0 + z1) / 2, true);
  };
  slab(-RX, RX, pFront, zWall); // the middle reaches into the recess and on into the passages
  for (const side of [-1, 1]) {
    const x0 = side > 0 ? RX : -P_HALF, x1 = side > 0 ? P_HALF : -RX, xm = (x0 + x1) / 2;
    slab(x0, x1, pFront + STAIR_N * S_RUN, -HW);
    for (let k = 0; k < STAIR_N; k++) box(M.green, P_STAIR, (P_H / STAIR_N) * (k + 1), S_RUN, xm, 0, pFront + (k + 0.5) * S_RUN, true); // green steps (photos)
    for (const z of [pFront, -HW]) box(M.metal, 0.05, 1, 0.05, side * P_HALF, P_H, z); // stair-side rail posts
    box(M.metal, 0.05, 0.05, P_D, side * P_HALF, P_H + 1, -HW - P_D / 2);
  }
  // Railing along the front, between the two stairs.
  for (let x = -RX + 0.3; x <= RX - 0.3; x += 2) box(M.metal, 0.05, 1, 0.05, x, P_H, pFront + 0.1);
  box(M.metal, RX * 2 - 0.6, 0.05, 0.05, 0, P_H + 1, pFront + 0.1);

  const meshes: Mesh[] = [];
  for (const [mat, list] of parts) {
    const mesh = new Mesh(tracker.geometry(mergeGeometries(list)!), mat);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    meshes.push(mesh);
  }
  return {
    dispose(): void {
      scene.remove(root);
      for (const col of colliders) physics.removeCollider(col, false);
    },
  };
}
