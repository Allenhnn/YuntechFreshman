import {
  AdditiveBlending,
  MeshBasicMaterial,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry as Geometry,
  CanvasTexture,
  CircleGeometry,
  ConeGeometry,
  DoubleSide,
  Group,
  PlaneGeometry,
  Mesh,
  RepeatWrapping,
  SRGBColorSpace,
  TorusGeometry,
  CylinderGeometry,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { CampusData, CampusRoad, Ring } from './campusTypes';
import { MGMT_PATH, isCentralAxis, mgmtFrontage } from './campusFixes';
import { isLongtanMain } from './longtanConst';
import { PAVED_TRIM, trimEnds } from './polyline';

/**
 * Street furniture read off Street View (people's 360° photos cover almost every campus road):
 *  - campus roads: tall grey street lamps with a single arm over the carriageway, every ~30 m on
 *    one side (the street-tree rows are in chunkBuilder, the red kerb lines in roadMarkings);
 *  - the central pedestrian axis: a row of palms down each side and short black post lanterns.
 * Positions are deterministic from the road data; each item skips spots on other roads, paths,
 * buildings and the tree-free rings (bike stations, scooter lots, entrances…).
 */
const LAMP_STEP = 30;
const LAMP_H = 8;
const ARM = 1.6;
const PALM_STEP = 8;
const AXIS_LAMP_STEP = 16;
/** Roads with a clipped hedge between the carriageway and the footpath beside it (first OSM vertex). */
const HEDGE_ROADS: readonly [number, number][] = [
  [-87.04, -303.02], // 4: central N–S road
  [-47.75, -77.03], // 198: 龍潭路 – 雲泰 road
];

/** Direction signposts at the main campus nodes; each points to the nearest landmarks round it. */
const SIGNPOSTS: readonly [number, number][] = [
  [15, -291], // by the fountain at the head of the gate boulevard
  [-81, -296], // 中央南北路 × 北環路
  [69, -111], // central axis, south end
  [96, 104], // central axis, north end
  [163, -124], // 東側路 inside the 龍潭路 barrier
  [120, 190], // 學生餐廳 / 學生活動中心
  [33, 268], // dorm roads
];
/** Signpost targets: label → building name in the OSM data ('大門' is the gate). */
const LANDMARKS: readonly [string, string][] = [
  ['圖書館', '圖書館'], ['行政大樓', '行政大樓'], ['雲泰表演廳', '雲泰表演廳'], ['學生活動中心', '學生活動中心'],
  ['學生餐廳', '學生餐廳'], ['管理學院', '管理一館'], ['工程學院', '工程一館'], ['設計學院', '設計學院'],
  ['人文科學', '人科一館'], ['國際會議廳', '國際會議廳'], ['技職大樓', '技職大樓'], ['未來學院', '未來學院'],
  ['學生宿舍', '學生宿舍A1'], ['大門', '警衛室'],
];
/** Bus stop on the campus-side sidewalk of 大學路, just west of the gate forecourt: centre and road direction. */
const BUS_STOP = { x: -57, z: -399.6, ux: -0.985, uz: 0.172 };

function signTexture(text: string, arrowRight: boolean): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1f4d3a';
  g.fillRect(0, 0, 320, 64);
  g.strokeStyle = '#e9efe9';
  g.lineWidth = 3;
  g.strokeRect(4, 4, 312, 56);
  g.fillStyle = '#ffffff';
  g.font = 'bold 34px "PingFang TC", "Noto Sans TC", sans-serif';
  g.textBaseline = 'middle';
  g.textAlign = arrowRight ? 'left' : 'right';
  g.fillText(text, arrowRight ? 18 : 302, 34);
  // Arrow at the pointing end.
  const x = arrowRight ? 300 : 20, d = arrowRight ? 1 : -1;
  g.beginPath();
  g.moveTo(x, 32);
  g.lineTo(x - d * 24, 14);
  g.lineTo(x - d * 24, 26);
  g.lineTo(x - d * 46, 26);
  g.lineTo(x - d * 46, 38);
  g.lineTo(x - d * 24, 38);
  g.lineTo(x - d * 24, 50);
  g.closePath();
  g.fill();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function busSignTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(128, 128, 124, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#1d5fa8';
  g.lineWidth = 14;
  g.stroke();
  g.fillStyle = '#1d5fa8';
  g.textAlign = 'center';
  g.font = 'bold 56px "PingFang TC", "Noto Sans TC", sans-serif';
  g.fillText('公車站', 128, 112);
  g.font = 'bold 30px "PingFang TC", "Noto Sans TC", sans-serif';
  g.fillText('雲林科技大學', 128, 164);
  g.font = '22px sans-serif';
  g.fillText('BUS STOP', 128, 200);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Staff-housing (學人宿舍) entrance at the west end of its lane (Street View, from the town road): first OSM vertex. */
const STAFF_GATE_ROAD: readonly [number, number] = [-432.98, -203.75];

/** The staff-housing lane and how far along it (m) it crosses the campus boundary, where its gate stands. */
function staffGate(campus: CampusData): { road: CampusRoad; at: number } | null {
  const road = campus.roads.find((r) => r.kind !== 'walkway' && Math.hypot(r.points[0]! - STAFF_GATE_ROAD[0], r.points[1]! - STAFF_GATE_ROAD[1]) < 0.5);
  if (!road) return null;
  const p = road.points, len = Math.hypot(p[2]! - p[0]!, p[3]! - p[1]!);
  for (let t = 0; t < len; t += 0.1) {
    if (pointInRing(p[0]! + ((p[2]! - p[0]!) * t) / len, p[1]! + ((p[3]! - p[1]!) * t) / len, campus.boundary)) return { road, at: t };
  }
  return null;
}

/** Where the boundary fence leaves a gap for the staff-housing gate (its own pillars and gate fill it). */
export function staffGateZone(campus: CampusData): (x: number, z: number) => boolean {
  const g = staffGate(campus);
  if (!g) return () => false;
  const p = g.road.points, len = Math.hypot(p[2]! - p[0]!, p[3]! - p[1]!);
  const cx = p[0]! + ((p[2]! - p[0]!) * g.at) / len, cz = p[1]! + ((p[3]! - p[1]!) * g.at) / len;
  return (x, z) => Math.hypot(x - cx, z - cz) < g.road.width / 2 + 0.9;
}

/** 「管理學院」 on a white pillar sign, vertical. */
function mgmtSign(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 448;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4f3ef';
  g.fillRect(0, 0, 96, 448);
  g.fillStyle = '#2d5a3f';
  g.fillRect(0, 0, 96, 10);
  g.fillStyle = '#333';
  g.font = 'bold 50px "PingFang TC", "Noto Sans TC", sans-serif';
  g.textAlign = 'center';
  ['管', '理', '學', '院'].forEach((ch, i) => g.fillText(ch, 48, 90 + i * 62));
  g.font = '15px sans-serif';
  g.fillText('College of', 48, 360);
  g.fillText('Management', 48, 380);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Yellow and black bands for the barrier arm (along local z). */
function barTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 256;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? '#1d1d1d' : '#f2c21b';
    g.fillRect(0, i * 32, 8, 32);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Name plate on the entrance pillar, vertical text. */
function staffPlate(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 288;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2b2a27';
  g.fillRect(0, 0, 128, 288);
  g.fillStyle = '#e8dcc0';
  g.font = 'bold 54px "Songti TC", "PingFang TC", serif';
  g.textAlign = 'center';
  ['學', '人', '宿', '舍'].forEach((ch, i) => g.fillText(ch, 64, 62 + i * 64));
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Red brick, running bond, one 2 m × 2 m tile (u across, v along). */
function redBrick(): CanvasTexture {
  const S = 256, bw = S / 10, bh = S / 20; // 0.2 m × 0.1 m bricks
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#6e3328';
  g.fillRect(0, 0, S, S);
  let seed = 7;
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let row = 0; row < 20; row++) {
    for (let k = -1; k < 11; k++) {
      const x = k * bw + (row % 2 ? bw / 2 : 0);
      const r = rnd();
      const base = r < 0.12 ? [120, 112, 104] : r < 0.3 ? [128, 58, 44] : [150, 72, 54];
      const v = 0.88 + rnd() * 0.24;
      g.fillStyle = `rgb(${base.map((q) => Math.round(q * v)).join(',')})`;
      g.fillRect(x + 1, row * bh + 1, bw - 2, bh - 2);
    }
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Central-axis paving, one 8 m bay: red brick, grey edge bands, a grey cross band and a grey inset panel. */
function axisPaving(): CanvasTexture {
  const W = 320, H = 256; // 10 m across × 8 m along
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const m = W / 10;
  const bricks = (x0: number, y0: number, w: number, h: number, base: string, joint: string, bw: number, bh: number): void => {
    g.fillStyle = base;
    g.fillRect(x0, y0, w, h);
    g.strokeStyle = joint;
    g.lineWidth = 1;
    for (let y = y0, row = 0; y < y0 + h; y += bh, row++) {
      g.beginPath();
      g.moveTo(x0, y + 0.5);
      g.lineTo(x0 + w, y + 0.5);
      g.stroke();
      for (let x = x0 + (row % 2 ? bw / 2 : 0); x < x0 + w; x += bw) {
        g.beginPath();
        g.moveTo(x + 0.5, y);
        g.lineTo(x + 0.5, Math.min(y + bh, y0 + h));
        g.stroke();
      }
    }
  };
  bricks(0, 0, W, H, '#9c4e3c', '#7c3a2c', m * 0.4, m * 0.2);
  // Shade variation, brick by brick.
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,220,200' : '40,10,0'},0.08)`;
    g.fillRect(Math.floor(Math.random() * 25) * m * 0.4, Math.floor(Math.random() * 40) * m * 0.2, m * 0.4, m * 0.2);
  }
  const grey = (x: number, y: number, w: number, h: number): void => bricks(x, y, w, h, '#a9a7a2', '#8a8883', m * 0.3, m * 0.3);
  grey(0, 0, m * 0.9, H);
  grey(W - m * 0.9, 0, m * 0.9, H);
  grey(0, 0, W, m * 0.6);
  grey(W / 2 - m * 1.6, H / 2 - m * 1.6 + m * 0.3, m * 3.2, m * 3.2);
  g.strokeStyle = '#6f6d69';
  g.lineWidth = 2;
  g.strokeRect(W / 2 - m * 1.6, H / 2 - m * 1.3, m * 3.2, m * 3.2);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Flat ribbon along a polyline: u across (0..1), v along in units of `period` metres. */
function ribbon(points: readonly number[], width: number, y: number, period: number): Geometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let v = 0;
  for (let i = 0; i + 3 < points.length; i += 2) {
    const ax = points[i]!, az = points[i + 1]!, bx = points[i + 2]!, bz = points[i + 3]!;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.01) continue;
    const nx = -(bz - az) / len * width / 2, nz = (bx - ax) / len * width / 2;
    const b = pos.length / 3;
    pos.push(ax - nx, y, az - nz, ax + nx, y, az + nz, bx - nx, y, bz - nz, bx + nx, y, bz + nz);
    uv.push(0, v, 1, v, 0, v + len / period, 1, v + len / period);
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    v += len / period;
  }
  const geo = new Geometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function pointInRing(x: number, z: number, r: Ring): boolean {
  let inside = false;
  for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) {
    const xi = r[i * 2]!, zi = r[i * 2 + 1]!, xj = r[j * 2]!, zj = r[j * 2 + 1]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
const roadDist = (x: number, z: number, r: CampusRoad): number => {
  let best = Infinity;
  const p = r.points;
  for (let i = 0; i + 3 < p.length; i += 2) best = Math.min(best, segDist(x, z, p[i]!, p[i + 1]!, p[i + 2]!, p[i + 3]!));
  return best;
};

interface Spot { x: number; z: number; yaw: number }

/** Points every `step` m along a polyline at lateral offset `off` (+ = left of travel); yaw turns local +x toward the line. */
function along(points: readonly number[], step: number, off: number, phase = 0.5): Spot[] {
  const segs: { ax: number; az: number; ux: number; uz: number; len: number; at: number }[] = [];
  let total = 0;
  for (let i = 0; i + 3 < points.length; i += 2) {
    const ax = points[i]!, az = points[i + 1]!, bx = points[i + 2]!, bz = points[i + 3]!;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.01) continue;
    segs.push({ ax, az, ux: (bx - ax) / len, uz: (bz - az) / len, len, at: total });
    total += len;
  }
  const out: Spot[] = [];
  const sg = Math.sign(off) || 1;
  for (let d = step * phase; d < total; d += step) {
    const s = segs.find((q) => d >= q.at && d <= q.at + q.len) ?? segs[segs.length - 1]!;
    const t = d - s.at;
    out.push({ x: s.ax + s.ux * t - s.uz * off, z: s.az + s.uz * t + s.ux * off, yaw: Math.atan2(s.ux * sg, s.uz * sg) });
  }
  return out;
}

export function createStreetscape(scene: Scene, physics: RAPIER.World, campus: CampusData, tracker: ResourceTracker, keepClear: readonly Ring[]): { setNight(night: number): void; dispose(): void } {
  const vehicles = campus.roads.filter((r) => r.kind !== 'walkway');
  const walks = campus.roads.filter((r) => r.kind === 'walkway');
  const inCampus = (x: number, z: number): boolean => pointInRing(x, z, campus.boundary);
  const clear = (x: number, z: number, self: CampusRoad | null, pad: number): boolean => {
    if (!inCampus(x, z)) return false;
    for (const r of vehicles) if (r !== self && roadDist(x, z, r) < r.width / 2 + pad) return false;
    for (const r of walks) if (r !== self && roadDist(x, z, r) < r.width / 2 + 0.4) return false;
    for (const b of campus.buildings) if (pointInRing(x, z, b.outer)) return false;
    for (const ring of keepClear) if (pointInRing(x, z, ring)) return false;
    return true;
  };

  const colliders: RAPIER.Collider[] = [];
  const meshes: (InstancedMesh | Mesh | Group)[] = [];
  const post = (x: number, z: number, h: number, r: number): void => {
    colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.cuboid(r, h / 2, r).setTranslation(x, h / 2, z))));
  };
  const instance = (geo: BufferGeometry, mat: Material, spots: Spot[], scale: (s: Spot, i: number) => number = () => 1): void => {
    if (!spots.length) return;
    const m = new InstancedMesh(tracker.geometry(geo), mat, spots.length);
    const M = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), p = new Vector3(), s = new Vector3();
    spots.forEach((sp, i) => {
      const k = scale(sp, i);
      m.setMatrixAt(i, M.compose(p.set(sp.x, 0, sp.z), q.setFromAxisAngle(up, sp.yaw), s.set(k, k, k)));
    });
    m.computeBoundingSphere();
    m.castShadow = true;
    m.receiveShadow = true;
    m.name = 'streetscape';
    scene.add(m);
    meshes.push(m);
  };
  const mat = (color: number, extra: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}): MeshStandardMaterial =>
    tracker.material(new MeshStandardMaterial({ color, roughness: 0.6, ...extra }));

  // --- Street lamps along campus roads. ----------------------------------------------------------
  // Local frame: pole at the origin, arm along +x (over the road), lamp head at its end.
  const lampGeo = mergeGeometries([
    new CylinderGeometry(0.08, 0.13, LAMP_H, 10).translate(0, LAMP_H / 2, 0),
    new BoxGeometry(ARM, 0.08, 0.08).translate(ARM / 2, LAMP_H - 0.15, 0),
    new BoxGeometry(0.55, 0.12, 0.26).translate(ARM, LAMP_H - 0.25, 0),
    new CylinderGeometry(0.2, 0.2, 0.25, 10).translate(0, 0.12, 0),
  ])!;
  const lamps: Spot[] = [];
  for (const r of vehicles) {
    if (isLongtanMain(r) || r.median) continue;
    const p = r.points;
    const mid = Math.floor(p.length / 4) * 2;
    if (!inCampus(p[mid]!, p[mid + 1]!)) continue;
    let len = 0;
    for (let i = 0; i + 3 < p.length; i += 2) len += Math.hypot(p[i + 2]! - p[i]!, p[i + 3]! - p[i + 1]!);
    if (len < 25) continue;
    const off = r.width / 2 + 0.7;
    for (const s of along(p, LAMP_STEP, off)) {
      if (!clear(s.x, s.z, r, 1.5)) continue;
      if (lamps.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < 12)) continue; // junctions: one lamp, not a cluster
      lamps.push(s);
      post(s.x, s.z, LAMP_H, 0.13);
    }
  }
  instance(lampGeo, mat(0x9a9d9f, { metalness: 0.4 }), lamps);
  // Lit heads: a small emissive box at the arm end.
  const lampHead = mat(0xffffff, { emissive: 0xfff2d6, emissiveIntensity: 0.8 });
  instance(new BoxGeometry(0.45, 0.04, 0.2).translate(ARM, LAMP_H - 0.32, 0), lampHead, lamps);
  // Night: a warm pool of light on the road under each head (additive decal, no real light cost).
  const poolCanvas = document.createElement('canvas');
  poolCanvas.width = poolCanvas.height = 128;
  const pg = poolCanvas.getContext('2d');
  if (pg) {
    const grad = pg.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255, 214, 150, 1)');
    grad.addColorStop(0.5, 'rgba(255, 196, 120, 0.45)');
    grad.addColorStop(1, 'rgba(255, 190, 110, 0)');
    pg.fillStyle = grad;
    pg.fillRect(0, 0, 128, 128);
  }
  const poolTex = tracker.texture(new CanvasTexture(poolCanvas));
  poolTex.colorSpace = SRGBColorSpace;
  const poolMat = tracker.material(new MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 }));
  const pools = new InstancedMesh(tracker.geometry(new PlaneGeometry(9, 9).rotateX(-Math.PI / 2).translate(ARM, 0.07, 0)), poolMat, Math.max(1, lamps.length));
  {
    const M = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), p = new Vector3(), one = new Vector3(1, 1, 1);
    lamps.forEach((sp, i) => pools.setMatrixAt(i, M.compose(p.set(sp.x, 0, sp.z), q.setFromAxisAngle(up, sp.yaw), one)));
    pools.count = lamps.length;
    pools.computeBoundingSphere();
  }
  pools.visible = false;
  pools.renderOrder = 2;
  scene.add(pools);
  meshes.push(pools);

  // --- Central axis: palms both sides and black post lanterns. -----------------------------------
  const paving = tracker.material(new MeshStandardMaterial({ map: tracker.texture(axisPaving()), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 }));
  const barStripe = tracker.material(new MeshStandardMaterial({ map: tracker.texture(barTexture()), roughness: 0.6 }));
  const racks: Spot[] = [];
  const bins: Spot[] = [];
  for (const axis of campus.roads.filter(isCentralAxis)) {
    const half = axis.width / 2;
    const palms: Spot[] = [];
    for (const side of [-1, 1]) {
      for (const s of along(axis.points, PALM_STEP, side * (half + 1.2))) {
        if (!clear(s.x, s.z, axis, 1.0)) continue;
        palms.push(s);
        post(s.x, s.z, 3, 0.22);
      }
    }
    // Palm: tapered grey trunk, a bulge at the crown, eight drooping fronds.
    const trunk = mergeGeometries([
      new CylinderGeometry(0.17, 0.26, 7.2, 8).translate(0, 3.6, 0),
      new SphereGeometry(0.35, 8, 6).translate(0, 7.2, 0),
    ])!;
    const fronds: BufferGeometry[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const f = new ConeGeometry(0.45, 3.4, 4, 1).scale(1, 1, 0.15).translate(0, 1.7, 0).rotateZ(-Math.PI / 2 - 0.35).rotateY(a).translate(0, 7.25, 0);
      fronds.push(f);
    }
    const crown = mergeGeometries(fronds)!;
    const sz = (s: Spot): number => 0.9 + (((s.x * 12.9898 + s.z * 78.233) % 1) + 1) % 1 * 0.25;
    instance(trunk, mat(0x8f8a80, { roughness: 0.95 }), palms, sz);
    instance(crown, mat(0x3f7a35, { roughness: 0.8 }), palms, sz);

    const lanterns: Spot[] = [];
    for (const side of [-1, 1]) {
      for (const s of along(axis.points, AXIS_LAMP_STEP, side * (half - 0.4), side > 0 ? 0.25 : 0.75)) {
        if (!clear(s.x, s.z, axis, 1.0)) continue;
        lanterns.push(s);
        post(s.x, s.z, 3.6, 0.09);
      }
    }
    instance(mergeGeometries([
      new CylinderGeometry(0.07, 0.09, 3.4, 8).translate(0, 1.7, 0),
      new BoxGeometry(0.3, 0.45, 0.3).translate(0, 3.55, 0),
      new ConeGeometry(0.26, 0.2, 4).rotateY(Math.PI / 4).translate(0, 3.88, 0),
    ])!, mat(0x1f2124, { metalness: 0.5 }), lanterns);
    instance(new BoxGeometry(0.22, 0.34, 0.22).translate(0, 3.55, 0), mat(0xffffff, { emissive: 0xfff0cc, emissiveIntensity: 0.7 }), lanterns);

    // Red-and-grey paving laid over the plain path ribbon.
    const pave = new Mesh(tracker.geometry(ribbon(axis.points, axis.width, 0.062, 8)), paving);
    pave.receiveShadow = true;
    pave.name = 'streetscape';
    scene.add(pave);
    meshes.push(pave);

    // Bike racks between the palms (Street View: bikes parked along the edges) and a bin by every other lantern.
    for (const side of [-1, 1]) {
      for (const s of along(axis.points, PALM_STEP * 3, side * (half - 1.1), side > 0 ? 1 / 3 : 5 / 6)) {
        if (!clear(s.x, s.z, axis, 1.0)) continue;
        racks.push(s);
        post(s.x, s.z, 0.8, 0.3);
      }
    }
    lanterns.forEach((l, i) => {
      if (i % 2) return;
      const s = { x: l.x + Math.sin(l.yaw + Math.PI / 2) * 0.7, z: l.z + Math.cos(l.yaw + Math.PI / 2) * 0.7, yaw: l.yaw };
      bins.push(s);
      post(s.x, s.z, 0.95, 0.25);
    });
  }
  // Rack: three inverted-U hoops across the axis edge (local +x points into the axis), spaced along it.
  instance(mergeGeometries([-0.9, 0, 0.9].map((z) => new TorusGeometry(0.38, 0.03, 6, 12, Math.PI).translate(0, 0.42, z)))!, mat(0x8a8d90, { metalness: 0.6 }), racks);
  // Bin: green cylinder with a grey lid.
  instance(new CylinderGeometry(0.26, 0.23, 0.9, 12).translate(0, 0.45, 0), mat(0x2f6b45), bins);
  instance(new CylinderGeometry(0.29, 0.29, 0.06, 12).translate(0, 0.93, 0), mat(0x6d7174, { metalness: 0.3 }), bins);

  // --- Clipped hedges between road and footpath (roads 4, 198). ----------------------------------
  const hedgeRoads = vehicles.filter((r) => HEDGE_ROADS.some(([x, z]) => Math.hypot(r.points[0]! - x, r.points[1]! - z) < 0.5));
  const hedges: { x: number; z: number; yaw: number; len: number }[] = [];
  for (const w of walks) {
    if (w.width > 4 || isCentralAxis(w)) continue;
    const p = w.points;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i]!, az = p[i + 1]!, bx = p[i + 2]!, bz = p[i + 3]!;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 8) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      // A hedge road running alongside: which side of the path it is on.
      let side = 0;
      for (const r of hedgeRoads) {
        const d = roadDist(mx, mz, r);
        if (d < r.width / 2 + 1.5 || d > 14) continue;
        const l = roadDist(mx - uz * 2, mz + ux * 2, r), rr = roadDist(mx + uz * 2, mz - ux * 2, r);
        // Parallel: both ends about as far from the road as the middle.
        if (Math.abs(roadDist(ax, az, r) - d) > 2.5 || Math.abs(roadDist(bx, bz, r) - d) > 2.5) continue;
        side = l < rr ? 1 : -1;
      }
      if (!side) continue;
      const off = w.width / 2 + 0.75;
      // Runs of clear 1 m steps, broken at crossings.
      let run: number[] = [];
      const flush = (): void => {
        if (run.length >= 3) {
          const t0 = run[0]!, t1 = run[run.length - 1]! + 1;
          const t = (t0 + t1) / 2;
          hedges.push({ x: ax + ux * t - uz * side * off, z: az + uz * t + ux * side * off, yaw: Math.atan2(ux, uz), len: t1 - t0 });
        }
        run = [];
      };
      for (let t = 1; t + 1 < len; t += 1) {
        const x = ax + ux * (t + 0.5) - uz * side * off, z = az + uz * (t + 0.5) + ux * side * off;
        if (clear(x, z, w, 1.2) && hedgeRoads.every((r) => roadDist(x, z, r) > r.width / 2 + 0.6)) run.push(t);
        else flush();
      }
      flush();
    }
  }
  if (hedges.length) {
    const geo = new BoxGeometry(0.8, 0.75, 1).translate(0, 0.375, 0);
    const m = new InstancedMesh(tracker.geometry(geo), mat(0x3e6f2e, { roughness: 0.95 }), hedges.length);
    const M = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0);
    hedges.forEach((h, i) => {
      m.setMatrixAt(i, M.compose(new Vector3(h.x, 0, h.z), q.setFromAxisAngle(up, h.yaw), new Vector3(1, 1, h.len)));
      colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.cuboid(0.4, 0.375, h.len / 2).setTranslation(h.x, 0.375, h.z).setRotation(q.clone()))));
    });
    m.computeBoundingSphere();
    m.castShadow = true;
    m.receiveShadow = true;
    m.name = 'streetscape';
    scene.add(m);
    meshes.push(m);
  }

  // --- Bollards where a footpath meets a campus road (Street View: grey concrete posts). ---------
  const bollards: Spot[] = [];
  for (const w of walks) {
    if (w.width < 2 || w.sidewalk || w.noBollards || isCentralAxis(w)) continue;
    const p = w.points, n = p.length / 2;
    for (const [e, f] of [[0, 1], [n - 1, n - 2]] as const) {
      const ex = p[e * 2]!, ez = p[e * 2 + 1]!, fx = p[f * 2]!, fz = p[f * 2 + 1]!;
      const road = vehicles.find((r) => !isLongtanMain(r) && !r.median && roadDist(ex, ez, r) < r.width / 2 + 1.5);
      if (!road || !inCampus(ex, ez)) continue;
      const len = Math.hypot(fx - ex, fz - ez);
      if (len < 4) continue;
      const ux = (fx - ex) / len, uz = (fz - ez) / len;
      // The path must leave the road, not run along it.
      const back = roadDist(ex + ux * 3, ez + uz * 3, road);
      if (back < roadDist(ex, ez, road) + 2) continue;
      // Walk in from the end to just past the kerb.
      let t = 0;
      while (t < len && roadDist(ex + ux * t, ez + uz * t, road) < road.width / 2 + 0.5) t += 0.25;
      if (t >= len) continue;
      const cx = ex + ux * t, cz = ez + uz * t;
      const count = Math.max(2, Math.round(w.width / 1.3) + 1);
      for (let k = 0; k < count; k++) {
        const o = (k - (count - 1) / 2) * (w.width / (count - 1 || 1)) * 0.9;
        const x = cx - uz * o, z = cz + ux * o;
        if (bollards.some((b) => Math.hypot(b.x - x, b.z - z) < 0.9)) continue;
        bollards.push({ x, z, yaw: 0 });
        post(x, z, 0.8, 0.12);
      }
    }
  }
  instance(mergeGeometries([
    new CylinderGeometry(0.12, 0.13, 0.75, 10).translate(0, 0.375, 0),
    new SphereGeometry(0.12, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.75, 0),
  ])!, mat(0xb4b2ac, { roughness: 0.85 }), bollards);


  // --- Direction signposts. ------------------------------------------------------------------------
  const centre = (name: string): [number, number] | null => {
    const b = campus.buildings.find((q) => q.name === name);
    if (!b) return null;
    let x = 0, z = 0;
    const n = b.outer.length / 2;
    for (let i = 0; i < n; i++) { x += b.outer[i * 2]!; z += b.outer[i * 2 + 1]!; }
    return [x / n, z / n];
  };
  const targets = LANDMARKS.flatMap(([label, name]) => { const c = centre(name); return c ? [{ label, x: c[0], z: c[1] }] : []; });
  const signPole = mat(0x6d7174, { metalness: 0.4 });
  for (const [sx0, sz0] of SIGNPOSTS) {
    // Nearest clear spot within a few metres (off roads, paths and buildings).
    let spot: [number, number] | null = null;
    for (let r = 0; r <= 6 && !spot; r += 1) {
      for (let k = 0; k < Math.max(1, r * 6) && !spot; k++) {
        const t = (k / Math.max(1, r * 6)) * Math.PI * 2;
        const x = sx0 + Math.cos(t) * r, z = sz0 + Math.sin(t) * r;
        if (clear(x, z, null, 0.8)) spot = [x, z];
      }
    }
    if (!spot) continue;
    const [px, pz] = spot;
    // Up to four landmarks 40–400 m away, nearest first, in clearly different directions.
    const picks: { label: string; ang: number }[] = [];
    for (const t of targets.map((t) => ({ ...t, d: Math.hypot(t.x - px, t.z - pz) })).filter((t) => t.d > 40 && t.d < 400).sort((a, b) => a.d - b.d)) {
      const ang = Math.atan2(t.z - pz, t.x - px);
      if (picks.some((p) => Math.abs(Math.atan2(Math.sin(ang - p.ang), Math.cos(ang - p.ang))) < 0.45)) continue;
      picks.push({ label: t.label, ang });
      if (picks.length === 4) break;
    }
    const pm = new Mesh(tracker.geometry(new CylinderGeometry(0.05, 0.05, 3, 8).translate(0, 1.5, 0)), signPole);
    pm.position.set(px, 0, pz);
    pm.castShadow = true;
    pm.name = 'streetscape';
    scene.add(pm);
    meshes.push(pm);
    post(px, pz, 3, 0.06);
    picks.forEach((p, i) => {
      const y = 2.65 - i * 0.36;
      const yaw = -p.ang; // R_y(φ) sends +x to (cos φ, −sin φ): the board's +x end points at the target
      for (const back of [false, true]) {
        const plane = new PlaneGeometry(1.5, 0.3);
        if (back) plane.rotateY(Math.PI);
        plane.translate(0.82, y, back ? -0.011 : 0.011);
        const m = new Mesh(tracker.geometry(plane), tracker.material(new MeshStandardMaterial({ map: tracker.texture(signTexture(p.label, !back)), roughness: 0.6 })));
        m.position.set(px, 0, pz);
        m.rotation.y = yaw;
        m.castShadow = !back;
        m.name = 'streetscape';
        scene.add(m);
        meshes.push(m);
      }
      const edge = new Mesh(tracker.geometry(new BoxGeometry(1.5, 0.3, 0.02).translate(0.82, y, 0)), mat(0x1f4d3a));
      edge.position.set(px, 0, pz);
      edge.rotation.y = yaw;
      edge.scale.set(1, 0.98, 1);
      edge.name = 'streetscape';
      scene.add(edge);
      meshes.push(edge);
    });
  }

  // --- Bus stop on 大學路 at the gate: shelter, bench, stop sign. ---------------------------------
  {
    const B = BUS_STOP;
    const g = new Group();
    g.position.set(B.x, 0, B.z);
    g.rotation.y = Math.atan2(-B.uz, B.ux); // local +x along the road, +z toward it
    const frame = mat(0x4a5157, { metalness: 0.5 });
    const glass = tracker.material(new MeshStandardMaterial({ color: 0xbfd6dd, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.35, depthWrite: false }));
    const part = (geo: BufferGeometry, m: Material, x: number, y: number, z: number): void => {
      const o = new Mesh(tracker.geometry(geo), m);
      o.position.set(x, y, z);
      o.castShadow = m !== glass;
      o.receiveShadow = true;
      g.add(o);
    };
    for (const x of [-2, 2]) for (const z of [-0.7, 0.6]) part(new BoxGeometry(0.08, 2.5, 0.08), frame, x, 1.25, z);
    part(new BoxGeometry(4.6, 0.1, 1.9).rotateX(-0.06), mat(0x2f6f8f, { roughness: 0.5 }), 0, 2.58, -0.05); // roof, sloping back
    part(new BoxGeometry(4.0, 1.9, 0.02), glass, 0, 1.25, -0.7); // back panel
    for (const x of [-2, 2]) part(new BoxGeometry(0.02, 1.9, 1.2), glass, x, 1.25, -0.15);
    part(new BoxGeometry(3.0, 0.06, 0.42), mat(0x9a7b55), 0, 0.46, -0.45); // bench seat
    for (const x of [-1.3, 1.3]) part(new BoxGeometry(0.06, 0.44, 0.38), frame, x, 0.22, -0.45);
    // Route panel on the back wall.
    part(new BoxGeometry(1.2, 0.8, 0.03), mat(0xf2f2ee), 1.2, 1.55, -0.68);
    // Stop sign on its own pole at the kerb.
    part(new CylinderGeometry(0.04, 0.04, 2.9, 8), frame, 2.9, 1.45, 0.8);
    const sign = new Mesh(tracker.geometry(new CircleGeometry(0.32, 32)), tracker.material(new MeshStandardMaterial({ map: tracker.texture(busSignTexture()), roughness: 0.5, side: DoubleSide })));
    sign.position.set(2.9, 2.6, 0.84);
    g.add(sign);
    g.name = 'streetscape';
    scene.add(g);
    meshes.push(g);
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), g.rotation.y);
    // Colliders: back wall and the two side panels (open to the road), the sign pole.
    const local = (x: number, z: number): Vector3 => new Vector3(x, 0, z).applyQuaternion(q).add(new Vector3(B.x, 0, B.z));
    for (const [x, z, hx, hz] of [[0, -0.7, 2.0, 0.05], [-2, -0.15, 0.05, 0.6], [2, -0.15, 0.05, 0.6], [2.9, 0.8, 0.05, 0.05]] as const) {
      const w = local(x, z);
      colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.cuboid(hx, 1.3, hz).setTranslation(w.x, 1.3, w.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }))));
    }
  }

  // --- Red-brick lanes (road 31): laid over the grey paver ribbon the chunks draw. ----------------
  const brick = tracker.material(new MeshStandardMaterial({ map: tracker.texture(redBrick()), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 }));
  for (const r of vehicles) {
    if (r.brick !== 'red') continue;
    const geo = ribbon(trimEnds(r.points, PAVED_TRIM, PAVED_TRIM), r.width, 0.045, 2);
    // u runs 0..1 across the lane; tile every 2 m across too.
    const uv = geo.getAttribute('uv') as BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * r.width / 2);
    const m = new Mesh(tracker.geometry(geo), brick);
    m.receiveShadow = true;
    m.name = 'streetscape';
    scene.add(m);
    meshes.push(m);
  }

  // --- 學人宿舍 entrance: gate pillars with a name plate, a guard booth, a raised barrier, hedges. ---
  const sg = staffGate(campus);
  if (sg) {
    const gateRoad = sg.road, G = sg.at;
    const p = gateRoad.points, w = gateRoad.width;
    const len = Math.hypot(p[2]! - p[0]!, p[3]! - p[1]!);
    const ux = (p[2]! - p[0]!) / len, uz = (p[3]! - p[1]!) / len;
    const nx = -uz, nz = ux; // +side: the right-hand side coming in from the town road
    const g = new Group();
    g.position.set(p[0]!, 0, p[1]!);
    g.rotation.y = Math.atan2(-uz, ux); // local +x along the lane, +z toward the + side
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), g.rotation.y);
    const world = (t: number, o: number): [number, number] => [p[0]! + ux * t + nx * o, p[1]! + uz * t + nz * o];
    const part = (geo: BufferGeometry, m: Material, t: number, y: number, o: number, solid?: [number, number, number]): Mesh => {
      const o3 = new Mesh(tracker.geometry(geo), m);
      o3.position.set(t, y, o);
      o3.castShadow = true;
      o3.receiveShadow = true;
      g.add(o3);
      if (solid) {
        const [wx, wz] = world(t, o);
        colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.cuboid(solid[0], solid[1], solid[2]).setTranslation(wx, solid[1], wz).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }))));
      }
      return o3;
    };
    const white = mat(0xeeece6, { roughness: 0.8 });
    const stone = mat(0x9d9a92, { roughness: 0.9 });
    // Pillars either side of the lane mouth, a plate on the + side one.
    for (const side of [-1, 1]) part(new BoxGeometry(0.7, 2.0, 0.7).translate(0, 1, 0), stone, G, 0, side * (w / 2 + 0.6), [0.35, 1, 0.35]);
    // Closed iron sliding gate between them (the invisible boundary is the collision).
    const iron = mat(0x3b3f42, { metalness: 0.6, roughness: 0.5 });
    const span = w + 0.5;
    part(new BoxGeometry(0.06, 0.08, span), iron, G, 1.55, 0);
    part(new BoxGeometry(0.06, 0.08, span), iron, G, 0.18, 0);
    for (let z = -span / 2; z <= span / 2 + 1e-6; z += 0.16) part(new BoxGeometry(0.03, 1.45, 0.03), iron, G, 0.86, z);
    for (const z of [-span / 4, span / 4]) part(new CylinderGeometry(0.08, 0.08, 0.06, 10).rotateZ(Math.PI / 2), iron, G, 0.06, z); // rollers
    const plate = new Mesh(tracker.geometry(new PlaneGeometry(0.62, 1.4)), tracker.material(new MeshStandardMaterial({ map: tracker.texture(staffPlate()), roughness: 0.6 })));
    plate.position.set(G - 0.36, 1.1, w / 2 + 0.6);
    plate.rotation.y = -Math.PI / 2;
    g.add(plate);
    // Guard booth on the + side.
    part(new BoxGeometry(2.2, 2.5, 2.0).translate(0, 1.25, 0), white, G + 4, 0, w / 2 + 2.2, [1.1, 1.25, 1.0]);
    part(new BoxGeometry(2.8, 0.15, 2.6), mat(0x5c6266), G + 4, 2.6, w / 2 + 2.2);
    const pane = tracker.material(new MeshStandardMaterial({ color: 0x3a4a52, roughness: 0.15, metalness: 0.3 }));
    part(new BoxGeometry(1.6, 0.9, 0.04), pane, G + 4, 1.55, w / 2 + 1.18); // window toward the lane
    part(new BoxGeometry(0.04, 0.9, 1.2), pane, G + 2.88, 1.55, w / 2 + 2.2); // window toward the road
    // Barrier: yellow housing by the kerb, striped arm raised.
    part(new BoxGeometry(0.4, 1.0, 0.35).translate(0, 0.5, 0), mat(0xd9a520), G + 6.5, 0, w / 2 + 0.4, [0.2, 0.5, 0.18]);
    const arm = part(new BoxGeometry(0.08, 0.08, w - 0.6).translate(0, 0, -(w - 0.6) / 2), barStripe, G + 6.5, 0.95, w / 2 + 0.4);
    arm.rotation.x = 1.35; // swung up
    // Hedges along both sides of the entrance stretch, clear of the booth.
    const hedge = mat(0x3e6f2e, { roughness: 0.95 });
    const runs: [number, number, number][] = [[-1, G + 1, G + 20], [1, G + 8, G + 20]];
    for (const [side, t0, t1] of runs) {
      const L = Math.min(t1, len - 2) - t0;
      if (L < 2) continue;
      part(new BoxGeometry(L, 0.8, 0.8).translate(0, 0.4, 0), hedge, t0 + L / 2, 0, side * (w / 2 + 1.0), [L / 2, 0.4, 0.4]);
    }
    g.name = 'streetscape';
    scene.add(g);
    meshes.push(g);
  }

  // --- 管理學院 frontage (user photos): raised planter by 管理二館, kerbed path between the two
  // buildings with a pillar sign at its mouth, bikes parked along 管理一館. ------------------------
  {
    const f = mgmtFrontage();
    const concrete = mat(0xa8a69f, { roughness: 0.9 });
    const add = (geo: BufferGeometry, m: Material, x: number, y: number, z: number, yaw: number, solid?: [number, number, number]): void => {
      const o = new Mesh(tracker.geometry(geo), m);
      o.position.set(x, y, z);
      o.rotation.y = yaw;
      o.castShadow = true;
      o.receiveShadow = true;
      o.name = 'streetscape';
      scene.add(o);
      meshes.push(o);
      if (solid) {
        const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
        colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.cuboid(...solid).setTranslation(x, solid[1], z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }))));
      }
    };
    const walkYaw = Math.atan2(-f.uz, f.ux); // local +x along the footpath (westward)
    // Point on the footpath at world x, offset `o` north of its centre line.
    const at = (x: number, o: number): [number, number] => {
      const t = (x - f.ax) / f.ux;
      return [f.ax + f.ux * t + f.nx * o, f.az + f.uz * t + f.nz * o];
    };
    // Raised planter in front of 管理二館: x −173.5 … −210, 1.65–5.15 m north of the path centre — in two pieces with a
    // gap in front of 1F's east exit (the double door in the recess, world x ≈ −183.3 … −186.5), so you can walk out
    // (使用者 2026-12-06：出去的地方被花圃擋住了). A paved strip runs from the recess across the gap to the footpath.
    const GAP: [number, number] = [-182.0, -187.8];
    for (const [x0, x1] of [[-173.5, GAP[0]], [GAP[1], -210]] as const) {
      const o0 = 1.65, o1 = 5.15;
      const L = Math.abs((x1 - x0) / f.ux), D = o1 - o0, H = 0.5;
      const [cx, cz] = at((x0 + x1) / 2, (o0 + o1) / 2);
      for (const side of [-1, 1]) {
        const [ex, ez] = at((x0 + x1) / 2, (o0 + o1) / 2 + side * (D / 2 - 0.12));
        add(new BoxGeometry(L, H, 0.24).translate(0, H / 2, 0), concrete, ex, 0, ez, walkYaw);
      }
      for (const end of [x0, x1]) {
        const [ex, ez] = at(end, (o0 + o1) / 2);
        add(new BoxGeometry(0.24, H, D).translate(0, H / 2, 0), concrete, ex, 0, ez, walkYaw);
      }
      add(new BoxGeometry(L - 0.4, 0.04, D - 0.4).translate(0, H - 0.08, 0), mat(0x6f8f45, { roughness: 1 }), cx, 0, cz, walkYaw, [L / 2, H / 2, D / 2]);
    }
    {
      const L = Math.abs((GAP[1] - GAP[0]) / f.ux) - 0.24, o0 = 0.9, o1 = 7.9; // reaches the recess after 管院轉正 moved it ~1.6 m north
      const [cx, cz] = at((GAP[0] + GAP[1]) / 2, (o0 + o1) / 2);
      const paver = new Mesh(tracker.geometry(new BoxGeometry(L, 0.05, o1 - o0).translate(0, 0.025, 0)), mat(0xb9b8b1, { roughness: 0.9 }));
      paver.position.set(cx, 0, cz);
      paver.rotation.y = walkYaw;
      paver.receiveShadow = true;
      paver.renderOrder = 1;
      paver.name = 'streetscape';
      scene.add(paver);
      meshes.push(paver);
    }
    // The pillar sign at the mouth of the path between the buildings (its kerbs went with the paved path,
    // 使用者 2026-12-05：移除這條步道).
    {
      const [px0, pz0] = MGMT_PATH.points;
      const sign = tracker.material(new MeshStandardMaterial({ map: tracker.texture(mgmtSign()), roughness: 0.6 }));
      const sx = px0 - 1.9, sz = pz0 - 1.2; // west of the path mouth
      add(new BoxGeometry(0.34, 1.6, 0.12).translate(0, 0.8, 0), mat(0xf4f3ef), sx, 0, sz, 0, [0.17, 0.8, 0.06]);
      const face = new Mesh(tracker.geometry(new PlaneGeometry(0.32, 1.5)), sign);
      face.position.set(sx, 0.82, sz + 0.061); // facing the road (+z)
      face.name = 'streetscape';
      scene.add(face);
      meshes.push(face);
    }
    // Bikes along 管理一館, nose to the building, where there is room for them.
    {
      const ichi = campus.buildings.find((b) => b.name === '管理一館');
      const bikeGeo = mergeGeometries([
        new TorusGeometry(0.31, 0.025, 6, 16).rotateY(Math.PI / 2).translate(0, 0.33, -0.52),
        new TorusGeometry(0.31, 0.025, 6, 16).rotateY(Math.PI / 2).translate(0, 0.33, 0.52),
        new BoxGeometry(0.04, 0.04, 0.85).rotateX(-0.25).translate(0, 0.55, 0),
        new BoxGeometry(0.04, 0.55, 0.04).rotateX(0.3).translate(0, 0.55, 0.32),
        new BoxGeometry(0.04, 0.45, 0.04).rotateX(-0.2).translate(0, 0.55, -0.38),
        new BoxGeometry(0.12, 0.04, 0.24).translate(0, 0.84, 0.36),
        new BoxGeometry(0.5, 0.03, 0.03).translate(0, 0.86, -0.46),
      ])!;
      const bikes: Spot[] = [];
      for (let x = -164.5; x <= -142; x += 0.75) {
        const [bx, bz] = at(x, 1.25 + 1.05);
        if (ichi && (pointInRing(bx, bz, ichi.outer) || pointInRing(bx + f.nx * 1.0, bz + f.nz * 1.0, ichi.outer))) continue;
        bikes.push({ x: bx, z: bz, yaw: walkYaw }); // local +z (the bike's length) points north, at the building
      }
      const tints = [0x2b2e33, 0x8a1f24, 0x2c4f7a, 0xd8d6cf, 0x3c6a3f];
      tints.forEach((c, k) => instance(bikeGeo, mat(c, { metalness: 0.4 }), bikes.filter((_, i) => i % tints.length === k)));
    }
  }

  return {
    setNight(night) {
      pools.visible = night > 0.05;
      poolMat.opacity = night * 0.75;
      lampHead.emissiveIntensity = 0.8 + night * 2.2;
    },
    dispose() {
      for (const c of colliders) physics.removeCollider(c, false);
      for (const m of meshes) m.removeFromParent();
    },
  };
}
