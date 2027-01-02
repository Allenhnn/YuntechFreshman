import { BoxGeometry, CylinderGeometry, DoubleSide, SphereGeometry, type BufferGeometry, type Material, type MeshStandardMaterial } from 'three';
import { yuntayArcPoint } from '../buildings/yuntayExterior';
import { TOWER } from './adminQuad';
import type { Ring } from './campusTypes';
import { band, poly, type P } from './groundMesh';
import { ringOf, world, type Frame, type StoneKit } from './stoneKit';

/**
 * 圖書館與雲泰一帶低於路面的兩塊地（使用者 2026-12-27，照 Google 街景與俯視圖）：
 *  - 行政大樓、圖書館、雲泰表演廳之間的大草坪：四周石砌擋土牆兼座椅，三處台階往下，東側就是雲泰露台的弧形台階一路接到草地，牆頭有銅雕。
 *  - 圖書館南側「易習堂」入口前的下沉通道（門面在 libraryQuarter.ts）。
 * The campus ground is cut open over both rings (main.ts), so each brings its own floor and colliders.
 */
export const LIB: Frame = { o: [-44.06, -166.18], c: 0.97815, s: 0.20791 };
export const LAWN_LOW = -0.9, ENTRY_LOW = -1.2;
const RISE = 0.15, TREAD = 0.38;

const T = (u: number, v: number): P => world(TOWER, u, v);
/** The terrace's outer step line borders the lawn between these angles; `ARC_D` metres out from the facade. */
const ARC_A = 0.685, ARC_B = 1.03, ARC_D = 15.52, ARC_N = 48;
const arc = (d: number): P[] => Array.from({ length: ARC_N + 1 }, (_, i) => yuntayArcPoint(ARC_A + ((ARC_B - ARC_A) * i) / ARC_N, ARC_D + d));
/** Corners from the bell tower round by the north, then back along the south-west; walls unless named in STAIRS. */
const NORTH: readonly P[] = [T(4.05, 9.9), T(4.05, 0.75), T(35, 0.75), T(35, 5.5), T(42.6, 5.5), T(42.6, 11.4), T(48.8, 11.4), T(48.8, 14.8)];
const SOUTH: readonly P[] = [[53.2, -187.3], [47, -186.2], [46, -191.8], [38.3, -190.4], [36.6, -200], T(4.05, 9.9)];
const STAIRS: readonly (readonly [P, P])[] = [[NORTH[3]!, NORTH[4]!], [SOUTH[2]!, SOUTH[3]!]];
const lawnRing = (): P[] => [...NORTH, ...arc(0).reverse(), ...SOUTH.slice(0, -1)];
const ENTRY: readonly P[] = [[24.3, 52.1], [24.3, 56.6], [22.9, 56.6], [22.9, 58.6], [27.4, 58.6], [27.4, 57.4], [45.6, 57.4], [45.6, 51.8], [29.3, 51.8], [29.3, 52.1]];

const inside = (r: Ring, x: number, z: number): boolean => {
  let hit = false;
  for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) {
    const xi = r[i * 2]!, zi = r[i * 2 + 1]!, xj = r[j * 2]!, zj = r[j * 2 + 1]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};

/** `more`: further rings cut open the same way, whose floors are made elsewhere. */
export function sunkenGrounds(more: readonly Ring[] = []): { rings: Ring[]; contains(x: number, z: number): boolean } {
  const rings = [lawnRing().flat(), ringOf(LIB, ENTRY), ...more];
  return { rings, contains: (x, z) => rings.some((r) => inside(r, x, z)) };
}

/** Box with uv in metres, so stone keeps the size of its joints. */
const metric = (w: number, h: number, d: number): BufferGeometry => {
  const g = new BoxGeometry(w, h, d), uv = g.attributes.uv!;
  for (let i = 0; i < uv.count; i++) { const s = Math.floor(i / 4); uv.setXY(i, uv.getX(i) * (s < 2 ? d : w), uv.getY(i) * (s === 2 || s === 3 ? d : h)); }
  return g;
};

export function buildSunkenLawn(kit: StoneKit, grass: Material): void {
  const { M, std } = kit;
  const g = kit.site({ o: [0, 0], c: 1, s: 0 }, '下沉大草坪');
  const stone: MeshStandardMaterial = std(0xb9b8b0, { side: DoubleSide }), bronze = std(0x43352a, { roughness: 0.5, metalness: 0.5 });
  /** Box along p → q, `out` metres to the right of that direction, y0 … y1. */
  const along = (p: P, q: P, y0: number, y1: number, depth: number, mat: MeshStandardMaterial, out = 0, extra = 0, solid = true): void => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = -(q[1] - p[1]) / l, nz = (q[0] - p[0]) / l, turn = -Math.atan2(q[1] - p[1], q[0] - p[0]);
    const x = (p[0] + q[0]) / 2 + nx * out, z = (p[1] + q[1]) / 2 + nz * out;
    g.add(metric(l + extra, y1 - y0, depth), mat, x, (y0 + y1) / 2, z, turn);
    if (solid) g.solid(x, z, l + extra, y1 - y0, depth, y0, turn);
  };
  const ring = lawnRing(), flat = ring.flat();
  g.add(poly(ring, LAWN_LOW, 4), grass, 0, 0, 0, 0, false);
  g.solid(60, -211, 80, 1, 70, LAWN_LOW - 1);
  /** Six treads down from the edge p → q into the lawn. */
  const stairs = (p: P, q: P): void => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = -(q[1] - p[1]) / l, nz = (q[0] - p[0]) / l;
    const side = inside(flat, (p[0] + q[0]) / 2 + nx, (p[1] + q[1]) / 2 + nz) ? 1 : -1;
    for (let k = 0; k < 6; k++) along(p, q, LAWN_LOW, -k * RISE, TREAD, stone, side * (k + 0.5) * TREAD);
    along(p, q, LAWN_LOW, 0.09, 0.3, M.coping, -side * 0.12); // pale kerb along the paving
  };
  const seat = (p: P, q: P): void => {
    along(p, q, LAWN_LOW, 0.42, 0.8, M.stone, 0, 0.8);
    along(p, q, 0.42, 0.54, 0.98, M.coping, 0, 0.98, false);
  };
  for (const line of [NORTH, SOUTH]) line.slice(1).forEach((q, i) => {
    const p = line[i]!;
    if (STAIRS.some(([a, b]) => (a === p && b === q))) stairs(p, q);
    else if (line !== NORTH || i > 1) seat(p, q); // the tower's own two walls stand in adminQuad.ts
  });
  // Its north wall runs on from the tower's block.
  seat(T(13.7, 0.75), T(35, 0.75));
  const curve = arc(0);
  stairs(SOUTH[0]!, curve[0]!);
  stairs(NORTH[NORTH.length - 1]!, curve[ARC_N]!);
  // The terrace steps of 雲泰表演廳 carry on down to the grass.
  for (let k = 0; k < 6; k++) {
    const a = arc(k * TREAD), b = arc((k + 1) * TREAD), y = -k * RISE;
    g.add(band(a, b, y, y), stone, 0, 0, 0, 0, false);
    g.add(band(b, b, y, y - RISE), stone, 0, 0, 0, 0, false); // riser
    for (let i = 0; i < ARC_N; i++) {
      const p = b[i]!, q = b[i + 1]!, turn = -Math.atan2(q[1] - p[1], q[0] - p[0]);
      if (i % 3 === 0) {
        const e = b[Math.min(ARC_N, i + 3)]!, c = a[i]!, f = a[Math.min(ARC_N, i + 3)]!;
        g.solid((p[0] + e[0] + c[0] + f[0]) / 4, (p[1] + e[1] + c[1] + f[1]) / 4, Math.hypot(e[0] - p[0], e[1] - p[1]) + 0.1, y - LAWN_LOW, TREAD, LAWN_LOW, turn);
      }
    }
  }
  // Bronzes on the wall ends: a pair of long-legged birds, two dancers, a crouching figure.
  const top = 0.54;
  const limb = (a: readonly [number, number, number], b: readonly [number, number, number], r: number): void => {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], h = Math.hypot(dx, dz), l = Math.hypot(h, dy);
    g.add(new CylinderGeometry(r * 0.8, r, l, 8).rotateX(Math.atan2(h, dy)), bronze, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.atan2(dx, dz));
  };
  const ball = (x: number, y: number, z: number, r: number, sx = 1, sy = 1, turn = 0): void => { g.add(new SphereGeometry(r, 14, 10).scale(sx, sy, 1), bronze, x, y, z, turn); };
  const base = (x: number, z: number, w: number): void => { g.add(new BoxGeometry(w, 0.06, 0.7), bronze, x, top + 0.03, z, 0.17); g.solid(x, z, w, 1.7, 0.7, top, 0.17); };
  {
    const [x, z] = T(46.4, 11.4);
    base(x, z, 1.6);
    for (const [k, h] of [[-0.42, 1.2], [0.38, 1.05]] as const) {
      ball(x + k, top + h + 0.15, z, 0.3, 1.35, 0.95, 0.17);
      for (const [a, b] of [[-0.22, -0.1], [0.2, -0.08], [0.02, 0.14]] as const) limb([x + k + a * 1.2, top, z + b], [x + k + a, top + h, z + b], 0.045);
    }
  }
  const person = (x: number, z: number, lean: number, h = 1.5): void => {
    limb([x - 0.14, top, z], [x - 0.05 + lean, top + h * 0.5, z], 0.08);
    limb([x + 0.16, top, z + 0.08], [x + 0.05 + lean, top + h * 0.5, z], 0.08);
    limb([x + lean, top + h * 0.48, z], [x + lean * 1.8, top + h * 0.86, z], 0.15);
    ball(x + lean * 2, top + h, z, 0.13);
    limb([x + lean * 1.7, top + h * 0.8, z], [x + lean * 1.7 + 0.42, top + h * 0.92, z + 0.12], 0.045);
    limb([x + lean * 1.7, top + h * 0.8, z], [x + lean * 1.7 - 0.36, top + h * 0.6, z - 0.1], 0.045);
  };
  base(46.2, -190.9, 1.2);
  person(45.95, -190.9, 0.05);
  person(46.5, -190.8, -0.06, 1.35);
  base(38.2, -191.4, 1);
  ball(38.2, top + 0.4, -191.4, 0.36, 0.9, 1.05);
  ball(38.35, top + 0.88, -191.35, 0.16);
  limb([38, top + 0.05, -191.2], [38.4, top + 0.5, -191.1], 0.08);
}

/** The passage before 易習堂: floor, stairs from the car park side, retaining walls. */
export function buildSunkenEntry(kit: StoneKit, b: ReturnType<StoneKit['site']>): void {
  const { M } = kit, L = ENTRY_LOW, MID = -0.6;
  const g = kit.site({ o: [0, 0], c: 1, s: 0 }, '易習堂下沉通道');
  g.add(poly(ENTRY.map(([u, v]) => world(LIB, u, v)), L, 1.2), M.slab, 0, 0, 0, 0, false);
  b.solid(35, 55, 26, 1, 9, L - 1);
  for (let k = 0; k < 3; k++) b.box(22.9 + k * TREAD, 56.6, 22.9 + (k + 1) * TREAD, 58.6, L, -(k + 1) * RISE, M.plinth, true); // west, from the path
  b.box(22.9 + 3 * TREAD, 56.6, 27.4, 58.6, L, MID, M.plinth, true); // landing
  for (let k = 1; k <= 3; k++) b.box(24.4, 56.6 - k * TREAD, 27.4, 56.6 - (k - 1) * TREAD, L, MID - k * RISE, M.plinth, true); // on down to the door
  const wall = (u0: number, v0: number, u1: number, v1: number, y1: number): void => { b.box(u0, v0, u1, v1, L, y1, M.stone, true); b.box(u0 - 0.04, v0 - 0.04, u1 + 0.04, v1 + 0.04, y1, y1 + 0.07, M.coping); };
  wall(22.9, 58.6, 27.7, 58.9, 0.75);
  wall(27.4, 57.4, 27.7, 58.6, 0.35);
  wall(27.7, 57.4, 45.9, 57.7, 0.35);
  wall(45.6, 51.96, 45.9, 57.4, 0.35);
  wall(22.9, 56.3, 24, 56.6, 0.1);
  b.box(24, 55.5, 24.46, 56.6, L, 0.17, M.stone, true);
  b.box(24, 51.8, 24.46, 55.5, L, 0, M.stone, true); // the library's own walls down to the lower floor
  b.box(24.46, 51.8, 25.1, 52.26, L, 0, M.stone, true);
  b.box(28.5, 51.8, 29.46, 52.26, L, 0, M.stone, true);
  b.box(29, 51.5, 45.9, 51.96, L, 0, M.stone, true);
  b.railing([[27.3, 55.5], [27.3, 57.4]], -0.75);
  b.railing([[24.6, 58.5], [27.2, 58.5]], MID);
}
