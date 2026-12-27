import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { CampusData, CampusRoad, Ring } from './campusTypes';
import { LAWN_PARKING_SHIFT } from './campusFixes';

/**
 * 管院外面（原汽車停車場西邊）那兩段東西向小路旁草地上的植草磚停車格（使用者 2026-12-04 照片＋俯視圖確認）：
 * 停車格垂直於路、2.5 × 5 m，地面是有洞的混凝土植草磚、洞裡長草；分線使用者不要，整排就是一片植草磚。
 * A（33，北邊那段）北側一排、A 與 B 中間那條 6 m 草地一排（貼著 B 北側）；B 南側那排使用者不要。
 * 每排從 C（35）的柏油邊開始往外排（最靠 C 那格的內緣順著 C 的路緣，貼齊但不壓到柏油），
 * 往外排到路的盡頭前（東端留給步道 200，x ≤ −191）。
 * 車子稀疏停（使用者：稀疏一點）：約三成的格子有車，車頭朝路，跟 scooterLots.ts 同一款方塊車、有碰撞。
 */
const CAR_FILL = 0.3;
const BAY_W = 2.5;
const BAY_D = 5;
/** A = 33, B = 32 (OSM start points, moved 8 m south with LAWN_PARKING_SHIFT): segment 0 runs east → C, segment 1 runs C → west. side 1 = north. */
const ROWS: readonly { start: readonly [number, number]; side: 1 | -1 }[] = [
  { start: [-188.46 + LAWN_PARKING_SHIFT[0], -97.32 + LAWN_PARKING_SHIFT[1]], side: 1 },
  { start: [-184.89 + LAWN_PARKING_SHIFT[0], -83.24 + LAWN_PARKING_SHIFT[1]], side: 1 },
];
const C_START: readonly [number, number] = [-223.85, -106.86]; // moved onto 北環路's centre line by mgmtCorner.ts
/** East ends stop short of walkway 200; west ends 0.3 m short of the asphalt end. */
const X_MAX = -191;
const END_GAP = 0.3;

type Pt = [number, number];
type Quad = [Pt, Pt, Pt, Pt];

function findRoad(campus: CampusData, [x, z]: readonly [number, number]): CampusRoad | undefined {
  return campus.roads.find((r) => r.kind !== 'walkway' && Math.hypot(r.points[0]! - x, r.points[1]! - z) < 0.5);
}

/** Unit direction of road C at the vertex nearest (x, z), using the C segment on the `side` of that vertex. */
function cDirection(c: CampusRoad, x: number, z: number, side: 1 | -1): Pt {
  const p = c.points, n = p.length / 2;
  let k = 0;
  for (let i = 1; i < n; i++) if (Math.hypot(p[i * 2]! - x, p[i * 2 + 1]! - z) < Math.hypot(p[k * 2]! - x, p[k * 2 + 1]! - z)) k = i;
  // C runs north → south (z grows). North side: the segment before the vertex; south side: the one after.
  const i0 = side === 1 ? Math.max(0, k - 1) : Math.min(k, n - 2);
  const dx = p[i0 * 2 + 2]! - p[i0 * 2]!, dz = p[i0 * 2 + 3]! - p[i0 * 2 + 1]!, l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}

/** Every bay as four corners: road edge (2) then the far side (2). */
function bays(campus: CampusData): Quad[] {
  const out: Quad[] = [];
  // C（35）從轉角往南走；北環路加寬段（campusFixes.ts widenLawnRoads）也從同一點開始、往東走，要排除。
  const c = campus.roads.find((r) => r.kind !== 'walkway' && Math.hypot(r.points[0]! - C_START[0], r.points[1]! - C_START[1]) < 1 && r.points[3]! - r.points[1]! > Math.abs(r.points[2]! - r.points[0]!));
  if (!c) return out;
  const hc = c.width / 2;
  for (const row of ROWS) {
    const r = findRoad(campus, row.start);
    if (!r || r.points.length < 6) continue; // needs start, C vertex, end
    const p = r.points, hw = r.width / 2;
    // Two stretches meet at C (vertex 1): start → C, and C → the far end (B has a 1.3 m kink there, so straight to the end).
    const last = p.length / 2 - 1;
    for (const seg of [0, 1] as const) {
      const [i0, i1] = seg === 0 ? [0, 1] : [1, last];
      const ax = p[i0 * 2]!, az = p[i0 * 2 + 1]!, bx = p[i1 * 2]!, bz = p[i1 * 2 + 1]!;
      const len = Math.hypot(bx - ax, bz - az);
      const ux = (bx - ax) / len, uz = (bz - az) / len;
      const n: Pt = [-uz * row.side, ux * row.side];
      // V = the vertex at C; d = along the road away from C.
      const V: Pt = seg === 0 ? [bx, bz] : [ax, az];
      const d: Pt = seg === 0 ? [-ux, -uz] : [ux, uz];
      // C's kerb on our side: the line V + m·hc along C, with m ⟂ C pointing toward d.
      const [cx, cz] = cDirection(c, V[0], V[1], row.side);
      let m: Pt = [-cz, cx];
      if (m[0] * d[0] + m[1] * d[1] < 0) m = [cz, -cx];
      const dm = d[0] * m[0] + d[1] * m[1], nm = n[0] * m[0] + n[1] * m[1];
      const tAt = (o: number): number => (hc - o * nm) / dm;
      const t0 = tAt(hw), t1 = tAt(hw + BAY_D);
      const at = (t: number, o: number): Pt => [V[0] + d[0] * t + n[0] * o, V[1] + d[1] * t + n[1] * o];
      // Far limit: the road end, or x −191 on the east side.
      let tEnd = len - END_GAP;
      if (d[0] > 0.1) tEnd = Math.min(tEnd, (X_MAX - V[0]) / d[0]);
      // First bay: its inner edge follows C's kerb; the rest are regular 2.5 m bays.
      let s = Math.max(t0, t1) + BAY_W;
      if (s > tEnd) continue;
      out.push([at(t0, hw), at(s, hw), at(s, hw + BAY_D), at(t1, hw + BAY_D)]);
      for (; s + BAY_W <= tEnd; s += BAY_W) out.push([at(s, hw), at(s + BAY_W, hw), at(s + BAY_W, hw + BAY_D), at(s, hw + BAY_D)]);
    }
  }
  return out;
}

/** Keep the tree scatter off the bays (0.8 m margin). */
export function grassParkingClearings(campus: CampusData): Ring[] {
  return bays(campus).map((b) => {
    const cx = (b[0][0] + b[2][0]) / 2, cz = (b[0][1] + b[2][1]) / 2;
    return b.flatMap(([x, z]) => {
      const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1;
      return [x + (dx / l) * 0.8, z + (dz / l) * 0.8];
    });
  });
}

/** 1 m of grass pavers: light concrete lattice, square holes (set diagonally) full of grass. */
function paverTexture(g: CanvasRenderingContext2D): void {
  const S = 256;
  let seed = 7;
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#b4b2aa';
  g.fillRect(0, 0, S, S);
  // 5 × 5 holes per metre on a diagonal lattice (two offset grids).
  const step = S / 5, hole = step * 0.36;
  for (const off of [0, step / 2]) {
    for (let y = -step; y < S + step; y += step) for (let x = -step; x < S + step; x += step) {
      const cx = x + off, cy = y + off;
      const v = Math.floor(rnd() * 30);
      g.fillStyle = `rgb(${70 + v},${118 + v},${52 + v / 2})`;
      g.beginPath();
      g.moveTo(cx, cy - hole);
      g.lineTo(cx + hole, cy);
      g.lineTo(cx, cy + hole);
      g.lineTo(cx - hole, cy);
      g.closePath();
      g.fill();
      // A few blades poking out.
      g.fillStyle = `rgba(${96 + v},${150 + v},${70},0.8)`;
      for (let k = 0; k < 4; k++) g.fillRect(cx + (rnd() - 0.5) * hole, cy + (rnd() - 0.5) * hole, 2, 2);
    }
  }
}

export function createGrassParking(scene: Scene, physics: RAPIER.World, campus: CampusData, tracker: ResourceTracker): { dispose(): void } {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  if (g) paverTexture(g);
  const tex = tracker.texture(new CanvasTexture(c));
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.anisotropy = 8;
  const paverMat = tracker.material(new MeshStandardMaterial({ map: tex, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));

  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const Y = 0.05;
  const quad = (P: number[], I: number[], pts: [number, number][], uvs?: number[]): void => {
    const b = P.length / 3;
    for (const [x, z] of pts) P.push(x, Y, z);
    if (uvs) uv.push(...uvs);
    // Face up whichever side of the road the bay is on (+y normal needs (p1−p0)×(p2−p0) to have y > 0).
    const [p0, p1, p2] = pts as [[number, number], [number, number], [number, number]];
    const up = (p1[1] - p0[1]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[1] - p0[1]) > 0;
    if (up) I.push(b, b + 1, b + 2, b, b + 2, b + 3);
    else I.push(b, b + 2, b + 1, b, b + 3, b + 2);
  };
  const all = bays(campus);
  for (const b of all) {
    // 使用者：停車格分線都刪掉，只剩一片植草磚。UV＝沿路／垂直路的公尺數（世界座標投影），整排的磚紋連續、不會在格界錯開。
    const d = [b[1][0] - b[0][0], b[1][1] - b[0][1]], dl = Math.hypot(d[0]!, d[1]!) || 1;
    const n = [b[3][0] - b[0][0], b[3][1] - b[0][1]], nl = Math.hypot(n[0]!, n[1]!) || 1;
    quad(pos, idx, b, b.flatMap(([x, z]) => [(x * d[0]! + z * d[1]!) / dl, (x * n[0]! + z * n[1]!) / nl]));
  }
  const mk = (P: number[], I: number[], mat: MeshStandardMaterial, name: string, withUv: boolean): Mesh => {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
    if (withUv) geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    geo.setIndex(I);
    geo.computeVertexNormals();
    const m = new Mesh(tracker.geometry(geo), mat);
    m.receiveShadow = true;
    m.name = name;
    scene.add(m);
    return m;
  };
  const pavers = mk(pos, idx, paverMat, '管院外植草磚停車格', true);

  // 稀疏停車：每格用中心點雜湊決定有沒有車、什麼顏色。車頭朝路（車身 local +z ＝ 車頭）。
  const hash = (x: number, z: number): number => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
  const cars: { x: number; z: number; yaw: number; tint: number }[] = [];
  for (const b of all) {
    const cx = (b[0][0] + b[1][0] + b[2][0] + b[3][0]) / 4, cz = (b[0][1] + b[1][1] + b[2][1] + b[3][1]) / 4;
    if (hash(cx, cz) >= CAR_FILL) continue;
    const ix = b[0][0] - b[3][0] + b[1][0] - b[2][0], iz = b[0][1] - b[3][1] + b[1][1] - b[2][1]; // toward the road
    cars.push({ x: cx, z: cz, yaw: Math.atan2(ix, iz), tint: hash(cz, cx) });
  }
  const box = (w: number, h: number, d: number, x: number, y: number, z: number): BoxGeometry => new BoxGeometry(w, h, d).translate(x, y + h / 2, z) as BoxGeometry;
  const carBody = tracker.geometry(mergeGeometries([box(1.78, 0.62, 4.3, 0, 0.3, 0), box(1.5, 0.08, 2.0, 0, 1.42, -0.25)])!);
  const carDark = tracker.geometry(mergeGeometries([
    box(1.56, 0.52, 2.3, 0, 0.92, -0.2),
    ...[[-0.82, 1.35], [0.82, 1.35], [-0.82, -1.35], [0.82, -1.35]].map(([x, z]) => box(0.24, 0.62, 0.62, x!, 0, z!)),
  ])!);
  const n = Math.max(1, cars.length);
  const paint = new InstancedMesh(carBody, tracker.material(new MeshStandardMaterial({ roughness: 0.35, metalness: 0.45 })), n);
  const glass = new InstancedMesh(carDark, tracker.material(new MeshStandardMaterial({ color: 0x1e2830, roughness: 0.15, metalness: 0.5 })), n);
  paint.count = glass.count = cars.length;
  const colours = [0xf4f4f2, 0x1b1c1f, 0x9ea4a9, 0x5a5f66, 0xb3262a, 0x274f8c, 0xd9d4c7, 0x3d5a46];
  const m = new Matrix4(), q = new Quaternion(), p = new Vector3(), one = new Vector3(1, 1, 1), up = new Vector3(0, 1, 0), col = new Color();
  const colliders: RAPIER.Collider[] = [];
  cars.forEach((car, i) => {
    q.setFromAxisAngle(up, car.yaw + (car.tint - 0.5) * 0.06);
    m.compose(p.set(car.x, 0, car.z), q, one);
    paint.setMatrixAt(i, m);
    glass.setMatrixAt(i, m);
    paint.setColorAt(i, col.setHex(colours[Math.floor(car.tint * colours.length) % colours.length]!));
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid(0.89, 0.75, 2.15).setTranslation(car.x, 0.75, car.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )));
  });
  for (const mesh of [paint, glass]) {
    mesh.name = '管院外停車格的車';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
  return {
    dispose(): void {
      scene.remove(pavers, paint, glass);
      for (const c of colliders) physics.removeCollider(c, false);
    },
  };
}
