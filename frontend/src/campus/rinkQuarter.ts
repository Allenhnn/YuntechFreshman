import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, InstancedMesh, Matrix4, MeshStandardMaterial, OctahedronGeometry, PlaneGeometry, Quaternion, RingGeometry, SphereGeometry,
  CircleGeometry, Vector3, type Material, type Scene,
} from 'three';
import { PARKED_REACH, instancedCells } from '../core/instanceCulling';
import type { ResourceTracker } from '../core/resources';
import type { RAPIER } from '../physics/physics';
import type { CampusData, Ring } from './campusTypes';
import { poly, rnd, type P } from './groundMesh';
import { quarterParts } from './quarterParts';
import { SCOOTER_COLOURS, scooterGeometry } from './scooterLots';
import { createStoneKit, ringOf, wingRing, world, type Frame, type Wing } from './stoneKit';

/**
 * 網球場北側與東側（使用者 2026-12-27，照俯視圖與街景）：
 *  - 溜冰場：操場形的水泥場，外圍馬賽克矮牆、藍色飾帶與不鏽鋼扶手，北側有頂棚看台；四周是深色水泥廣場，東側弧形矮牆圍一塊草地。
 *  - 南側門機車停車場：四條混凝土板棚架、橫梁、停車格；入口在南側門旁，有石牆警衛室與柵欄機。
 *  原本 OSM 的 court 多邊形就是這座溜冰場（之前被畫成藍綠色地板）。
 *
 * K: middle of the rink, u along it (about east), v about south (parallel to the tennis courts). Metres.
 */
const K: Frame = { o: [359.9, 155.2], c: 0.985, s: 0.1725 };
const k = (u: number, v: number): P => world(K, u, v);
/** The rink: half length of its straight sides, radius of its round ends. */
const HALF = 10, R = 9.8;
/** Ways in from the stand, u from / to, through the north wall. */
const GATES: readonly P[] = [[-7.4, -4.8], [5.2, 7.8]];
const STAND: Wing = [-9.5, -15.3, 11.8, -10.2, 3.4];
/** Low curved wall round the lawn, from the pool side to the tennis courts. */
const KERB: readonly P[] = [[43, -14.6], [19.6, -17], [20.2, -13], [22.6, -6.4], [24.8, -1], [26, 4.5], [26.4, 9.5]];
const LOT: Wing = [36.6, 1.4, 61, 40, 0];
/** Concrete slab roofs, middle u of each; under them one row of scooters, a second one beside it. */
const SLABS = [40, 46.1, 52.2, 58.3] as const, SV0 = 2.6, SV1 = 37.8, ROW = 1.8;
const HOUSE: Wing = [34.5, 44.8, 42.7, 48.4, 3];
export const RINK_LOT = '南側門機車停車場';
export const rinkLotRing = (): Ring => ringOf(K, [[36.6, 1.4], [61, 1.4], [61, 40], [36.6, 40]]);

const oval = (r: number, n = 16): P[] => [
  ...Array.from({ length: n + 1 }, (_, i): P => { const a = -Math.PI / 2 + (Math.PI * i) / n; return [HALF + r * Math.cos(a), r * Math.sin(a)]; }),
  ...Array.from({ length: n + 1 }, (_, i): P => { const a = Math.PI / 2 + (Math.PI * i) / n; return [-HALF + r * Math.cos(a), r * Math.sin(a)]; }),
];

export function reshapeRink(campus: CampusData): void {
  const field = campus.fields.find((f) => f.kind === 'court' && Math.hypot(f.outer[0]! - 345.9, f.outer[1]! - 166.3) < 1);
  if (field) { field.name = '溜冰場'; field.outer = ringOf(K, oval(R).reverse()); }
  // The walk round the old lawn: its north side is the open forecourt now, its east side runs beside the tennis courts.
  const walk = campus.roads.find((r) => r.kind === 'walkway' && r.points.length === 6 && Math.hypot(r.points[0]! - 333.7, r.points[1]! - 137.3) < 0.5 && Math.hypot(r.points[4]! - 396.9, r.points[5]! - 208.6) < 0.5);
  const hidden = (width: number, ...pts: P[]): void => { campus.roads.push({ kind: 'walkway', width, points: pts.flat(), hidden: true, noBollards: true } as CampusData['roads'][number]); };
  if (!walk) return;
  const a: P = [walk.points[0]!, walk.points[1]!], end: P = [walk.points[4]!, walk.points[5]!], low = k(28, 14.2);
  walk.points = [...low, ...k(28, 40), ...end];
  hidden(3, a, k(-14, -19), k(15.6, -19), k(15.6, -13.4), k(22.4, -1), k(23.4, 9), k(24.6, 11.6), low);
  hidden(3, k(15.6, -13.4), k(12.8, -12.2), k(6.5, -12), k(6.5, -7), k(0, 0));
  hidden(3, k(-14, -19), k(-25.4, -12), k(-26.4, -6), k(-24, 6));
  hidden(3, low, k(37.6, 12.5), k(37.6, 0.2), k(43.2, 0));
  hidden(3, k(15.6, -19), k(40, -22));
  hidden(3, k(28, 41.6), k(43.2, 41.6), k(50.3, 41.6), k(50.3, 54.4));
  hidden(3, k(43.2, 41.6), k(43.2, 0), k(49.3, 0), k(49.3, 41.6)); hidden(3, k(49.3, 0), k(55.4, 0), k(55.4, 41.6), k(50.3, 41.6));
}
/** Routes go round these. */
export const rinkBlockers = (): Ring[] => {
  const o = oval(R + 0.4), wall = (a: P, b: P): Ring => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n: P = [(-(b[1] - a[1]) / l) * 0.25, ((b[0] - a[0]) / l) * 0.25]; return ringOf(K, [[a[0] - n[0], a[1] - n[1]], [b[0] - n[0], b[1] - n[1]], [b[0] + n[0], b[1] + n[1]], [a[0] + n[0], a[1] + n[1]]]); };
  return [
    ...o.flatMap((p, i) => { const q = o[(i + 1) % o.length]!; return Math.abs(p[1] + R + 0.4) < 0.01 && Math.abs(q[1] + R + 0.4) < 0.01 ? [] : [wall(p, q)]; }),
    wall([-HALF, -R], [GATES[0]![0], -R]), wall([GATES[0]![1], -R], [GATES[1]![0], -R]), wall([GATES[1]![1], -R], [HALF, -R]),
    wall([STAND[0], STAND[1]], [STAND[2], STAND[1]]), ...KERB.slice(1).map((q, i) => wall(KERB[i]!, q)),
    ...SLABS.map((u) => wingRing(K, [u - 1, SV0, u + 2.6, SV1, 0])), wingRing(K, HOUSE), wingRing(K, [-24.8, -8.2, -20.2, -3.6, 0]),
  ];
};
/** No scattered trees or props: planted by hand below. */
export const rinkClearings = (): Ring[] => [wingRing(K, [-31, -34, 66, 13, 0]), wingRing(K, [25.4, 12, 66, 52, 0])];

export function createRinkQuarter(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker,
  mats: { trunk: Material; canopy: MeshStandardMaterial }, tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): { dispose(): void } {
  const kit = createStoneKit(scene, physics, tracker), { site, M, std, canvas } = kit, { over, speckled, words, white, concrete } = quarterParts(kit);
  const g = site(K, 'rinkQuarter');
  type Mat = MeshStandardMaterial;
  const floor = (pts: readonly P[], y: number, mat: Mat, tile = 3): void => { g.add(poly(pts, y, tile), mat, 0, 0, 0, 0, false); };
  /** Upright box from a to b, `w` thick. */
  const run = (a: P, b: P, y0: number, y1: number, w: number, mat: Mat, collide = false): void => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), turn = -Math.atan2(b[1] - a[1], b[0] - a[0]), u = (a[0] + b[0]) / 2, v = (a[1] + b[1]) / 2, geo = new BoxGeometry(l + w * 0.5, y1 - y0, w);
    if (mat.map) { const uv = geo.attributes.uv!; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (i < 8 ? w : l), uv.getY(i) * (i >= 8 && i < 16 ? w : y1 - y0)); }
    g.add(geo, mat, u, (y0 + y1) / 2, v, turn);
    if (collide) g.solid(u, v, l, y1 - y0, w, y0, turn);
  };
  const pole = (u: number, v: number, y0: number, y1: number, r: number, mat: Mat): void => { g.add(new CylinderGeometry(r, r, y1 - y0, 10), mat, u, (y0 + y1) / 2, v); };

  // ---------------------------------------------------------------- Ground
  const yard = speckled('#77766f', 'rgba(35,35,33,0.22)'), pale = speckled('#cfc8b9', 'rgba(120,110,95,0.20)'), bay = std(0xe9e9e4, { ...over, roughness: 0.9 });
  const mosaic = std(0xffffff, { roughness: 0.45, map: canvas(128, 128, (q) => { q.fillStyle = '#c9cfcf'; q.fillRect(0, 0, 128, 128); for (let i = 0; i < 256; i++) { const c = rnd(i) * 60; q.fillStyle = rnd(i + 300) < 0.25 ? `rgb(${95 + c},${125 + c},${150 + c})` : `rgb(${128 + c},${140 + c},${144 + c})`; q.fillRect((i % 16) * 8 + 0.7, Math.floor(i / 16) * 8 + 0.7, 6.8, 6.8); } }, [1, 1]) });
  const blue = std(0x2673c9, { roughness: 0.6 }), dark = std(0x55595a, { roughness: 0.7 }), blueLine = std(0x3f83c6, { ...over, roughness: 0.9 }), redDot = std(0xb8483c, { ...over, roughness: 0.9 });
  const frame = std(0x7f8785, { roughness: 0.55, metalness: 0.35 });
  floor([[-31.5, 2], [-30, -20.6], [-15.4, -21.6], [-14.6, -29], [-14.4, -34.8], [52, -34.2], [51.6, -26], [43, -17], [43, -14.6], ...KERB.slice(1), [25, 13], [-17, 13], [-22, 8.6]], 0.064, yard);
  floor(oval(R), 0.075, pale, 4);

  // ---------------------------------------------------------------- Rink: wall, rail, markings, goals
  {
    const rim = oval(R + 0.18, 22), segs: [P, P][] = [];
    rim.forEach((p, i) => {
      const q = rim[(i + 1) % rim.length]!;
      if (p[1] < -R && q[1] < -R && Math.abs(p[0] - q[0]) > 5) { // the straight north side, open at the gates
        const us = [-HALF, ...GATES.flat(), HALF];
        for (let j = 0; j < us.length; j += 2) segs.push([[us[j]!, p[1]], [us[j + 1]!, p[1]]]);
      } else segs.push([p, q]);
    });
    for (const [a, b] of segs) {
      run(a, b, 0, 0.92, 0.34, mosaic, true); run(a, b, 0.92, 1, 0.42, dark);
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]), mid: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      // Blue band on the side toward the skaters.
      const c: P = [Math.max(-HALF, Math.min(HALF, mid[0])), 0], d = Math.hypot(mid[0] - c[0], mid[1] - c[1]) || 1, inn = (p: P): P => [p[0] + ((c[0] - mid[0]) / d) * 0.18, p[1] + ((c[1] - mid[1]) / d) * 0.18];
      run(inn(a), inn(b), 0.6, 0.9, 0.05, blue);
      for (const y of [1.24, 1.5]) run(a, b, y - 0.03, y + 0.03, 0.06, M.steel);
      const n = Math.max(1, Math.round(l / 1.6));
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; pole(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 1, 1.5, 0.028, M.steel); }
      g.solid(...mid, l, 0.6, 0.12, 0.95, -Math.atan2(b[1] - a[1], b[0] - a[0]));
    }
    const ring = (u: number, r: number, m: Mat, w = 0.09): void => { g.add(new RingGeometry(r - w, r, 48).rotateX(-Math.PI / 2), m, u, 0.083, 0, 0, false); };
    ring(0, 3, blueLine); g.add(new CircleGeometry(0.24, 20).rotateX(-Math.PI / 2), redDot, 0, 0.084, 0, 0, false);
    for (const e of [-1, 1]) {
      ring(e * 15.2, 1.9, blueLine);
      g.box(e * 7 - 0.05, -R, e * 7 + 0.05, R, 0.02, 0.082, blueLine);
      // Goal: white tube frame and a net.
      const u = e * 16.2;
      for (const v of [-0.9, 0.9]) { pole(u, v, 0.05, 1.25, 0.035, white); run([u, v], [u + e * 0.8, v], 0.06, 0.12, 0.05, white); }
      run([u, -0.9], [u, 0.9], 1.2, 1.27, 0.06, white); run([u + e * 0.8, -0.9], [u + e * 0.8, 0.9], 0.06, 0.12, 0.05, white); g.solid(u + e * 0.4, 0, 0.8, 1.2, 1.8);
    }
    g.box(-0.05, -R, 0.05, R, 0.02, 0.082, redDot);
  }
  // Roofed stand along the north side: ribbed sheet on steel beams and stout columns, a mosaic wall with rail behind, a long bench.
  {
    const [u0, v0, u1, v1, h] = STAND, rib = std(0xffffff, { roughness: 0.55, metalness: 0.2, side: DoubleSide, map: canvas(64, 64, (q) => { q.fillStyle = '#bfc3ae'; q.fillRect(0, 0, 64, 64); for (let x = 0; x < 64; x += 16) { q.fillStyle = '#9da28f'; q.fillRect(x, 0, 4, 64); q.fillStyle = '#d3d6c4'; q.fillRect(x + 5, 0, 3, 64); } }, [0.6, 0.6]) });
    const deck = new BoxGeometry(u1 - u0 + 1, 0.07, v1 - v0 + 1.4), uv = deck.attributes.uv!;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (u1 - u0 + 1), uv.getY(i) * 6);
    g.add(deck.rotateX(-0.05), rib, (u0 + u1) / 2, h + 0.3, (v0 + v1) / 2);
    for (const v of [v0 + 0.3, v1 - 0.5]) g.box(u0 - 0.4, v - 0.09, u1 + 0.4, v + 0.09, h - 0.05, h + 0.17 + (v > -13 ? 0.12 : -0.06), frame);
    for (let i = 0; i <= 4; i++) {
      const u = u0 + 0.7 + ((u1 - u0 - 1.4) * i) / 4;
      g.box(u - 0.07, v0 - 0.3, u + 0.07, v1 + 0.4, h - 0.02, h + 0.2, frame);
      for (const v of [v0 + 0.3, v1 - 0.5]) { g.box(u - 0.26, v - 0.26, u + 0.26, v + 0.26, 0, 1.75, concrete, true); g.box(u - 0.11, v - 0.11, u + 0.11, v + 0.11, 1.75, h, frame); }
    }
    g.box(u0, v0 - 0.1, u1, v0 + 0.14, 0, 0.9, mosaic, true); g.box(u0, v0 - 0.14, u1, v0 + 0.18, 0.9, 0.97, dark); g.railing([[u0, v0], [u1, v0]], 0.5);
    g.box(u0 + 1.2, v0 + 0.14, u1 - 2.4, v0 + 0.75, 0, 0.44, mosaic, true); g.box(u0 + 1.2, v0 + 0.14, u1 - 2.4, v0 + 0.8, 0.44, 0.5, dark);
    floor([[u0, v0], [u1, v0], [u1, v1 + 0.2], [u0, v1 + 0.2]], 0.07, pale, 4);
  }
  // Round planter west of the rink, the curved wall and its lawn, practice wall by the tennis courts.
  g.add(new CylinderGeometry(2.1, 2.1, 0.45, 32), concrete, -22.5, 0.225, -5.9); g.add(new CylinderGeometry(1.85, 1.85, 0.06, 32), M.shutter, -22.5, 0.46, -5.9, 0, false); g.solid(-22.5, -5.9, 3.4, 0.45, 3.4);
  for (let i = 0; i < 9; i++) g.add(new OctahedronGeometry(0.5, 1), i % 3 ? M.hedge : M.frond, -22.5 + Math.cos(i * 0.7) * 1.2, 0.75, -5.9 + Math.sin(i * 0.7) * 1.2, i, false);
  KERB.slice(1).forEach((q, i) => run(KERB[i]!, q, 0, 0.42, 0.45, concrete, true));
  const green = std(0x9fd0b4, { roughness: 0.85 });
  g.box(-3, 12.3, 15.5, 12.5, 0, 3, green, true); for (let u = -3; u <= 15.6; u += 3.08) g.box(u - 0.05, 12.2, u + 0.05, 12.3, 0, 3.3, frame);
  // Batting cage in the lawn's north-east corner.
  {
    const net = std(0xffffff, { side: DoubleSide, alphaTest: 0.4, map: canvas(64, 64, (q) => { q.clearRect(0, 0, 64, 64); q.strokeStyle = '#2f6b52'; q.lineWidth = 5; for (const t of [0, 32, 64]) { q.beginPath(); q.moveTo(t, 0); q.lineTo(t, 64); q.moveTo(0, t); q.lineTo(64, t); q.stroke(); } }, [4, 4]) });
    const [u0, v0, u1, v1] = [44, -13.5, 54.5, -4.5];
    for (const u of [u0, (u0 + u1) / 2, u1]) for (const v of [v0, v1]) { pole(u, v, 0, 3.6, 0.05, frame); g.solid(u, v, 0.15, 3.6, 0.15); }
    const side = (a: P, b: P): void => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), turn = -Math.atan2(b[1] - a[1], b[0] - a[0]), p = new PlaneGeometry(l, 3.5), uv = p.attributes.uv!; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * l, uv.getY(i) * 3.5); g.add(p, net, (a[0] + b[0]) / 2, 1.8, (a[1] + b[1]) / 2, turn, false); run(a, b, 3.52, 3.6, 0.07, frame); g.solid((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, l, 3.5, 0.08, 0, turn); };
    side([u0, v0], [u1, v0]); side([u1, v0], [u1, v1]); side([u1, v1], [u0, v1]); side([u0, v1], [u0, v0 + 2.4]);
    g.box(u0 + 0.2, v0 + 0.2, u1 - 0.2, v1 - 0.2, 0.01, 0.06, green);
  }
  // Floodlight masts.
  for (const [u, v, h] of [[20.6, -17.6, 9], [-13, 12.2, 9], [18.6, 12.3, 9]] as const) {
    pole(u, v, 0, h, 0.09, frame); g.solid(u, v, 0.3, h, 0.3); g.box(u - 0.7, v - 0.05, u + 0.7, v + 0.05, h - 0.1, h, frame);
    for (const e of [-0.45, 0.45]) { g.add(new BoxGeometry(0.55, 0.45, 0.2).rotateX(v > 0 ? -0.5 : 0.5), M.dark, u + e, h + 0.2, v, 0, false); g.add(new PlaneGeometry(0.45, 0.35).rotateX(v > 0 ? 0 : 0).rotateY(v > 0 ? Math.PI : 0), white, u + e, h + 0.18, v + (v > 0 ? -0.14 : 0.14), 0, false); }
  }

  // ---------------------------------------------------------------- Scooter park by the south side gate
  floor([[LOT[0], LOT[1]], [LOT[2], LOT[1]], [LOT[2], LOT[3]], [54, LOT[3]], [54, 52.9], [46.6, 52.9], [46.6, LOT[3]], [LOT[0], LOT[3]]], 0.06, M.tar);
  const places: Matrix4[] = [], tints: Color[] = [], up = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1), n = Math.floor((SV1 - SV0) / 1);
  SLABS.forEach((mid, s) => {
    g.box(mid - 1.25, SV0 - 0.3, mid + 1.25, SV1 + 0.3, 2.42, 2.6, concrete); for (const e of [-1.2, 1.2]) g.box(mid + e - 0.1, SV0 - 0.3, mid + e + 0.1, SV1 + 0.3, 2.12, 2.42, concrete);
    for (let v = SV0; v <= SV1 + 0.1; v += (SV1 - SV0) / 8) g.box(mid - 1.28, v - 0.15, mid - 1, v + 0.15, 0, 2.2, concrete, true);
    for (let r = 0; r < 2; r++) {
      const a = mid - 0.9 + r * (ROW + 0.05), c = a + ROW / 2; let from = -1;
      for (let i = 0; i <= n; i++) {
        const v = SV0 + i; g.box(a, v - 0.03, a + ROW, v + 0.03, 0.03, 0.07, bay);
        const q = rnd(s * 3.1 + r * 57 + i * 1.7 + 5), taken = i < n && q < (r ? 0.5 : 0.8);
        if (taken) {
          const nose = r ? -1 : 1, [x, z] = k(c + (q - 0.4) * 0.3, v + 0.5), [tx, tz] = k(c + (q - 0.4) * 0.3 + nose, v + 0.5 + (rnd(i + s * 9) - 0.5) * 0.16);
          places.push(new Matrix4().compose(new Vector3(x, 0.05, z), new Quaternion().setFromAxisAngle(up, Math.atan2(tx - x, tz - z)), one));
          tints.push(new Color(SCOOTER_COLOURS[Math.floor(rnd(i * 5 + s * 7 + r) * SCOOTER_COLOURS.length)]!)); if (from < 0) from = i;
        } else if (from >= 0) { g.solid(c, SV0 + (from + i) / 2, 1.5, 1.1, i - from - 0.2); from = -1; }
      }
      g.box(a + ROW - 0.03, SV0, a + ROW + 0.03, SV0 + n, 0.03, 0.07, bay);
    }
  });
  for (const v of [SV0 + 0.4, 14.3, 26, SV1 - 0.4]) for (const e of [-0.35, 0.35]) g.box(SLABS[0] - 2.6, v + e - 0.12, SLABS[3] + 2, v + e + 0.12, 2.62, 2.86, concrete);
  // Way in: brick aprons and planters, barrier, sign, the stone gatehouse.
  const brick = std(0x9d5c4c, { roughness: 0.9 });
  for (const [a, b] of [[43.4, 46.3], [54.3, 60]] as const) {
    g.box(a, 45, b, 50.6, 0, 0.45, brick, true); g.box(a + 0.2, 45.2, b - 0.2, 50.4, 0.4, 0.48, M.shutter);
    for (let i = 0; i < (b - a) * 5; i++) g.add(new OctahedronGeometry(0.32 + rnd(i + a) * 0.22, 1), i % 3 ? M.frond : M.hedge, a + 0.4 + rnd(i * 3 + b) * (b - a - 0.8), 0.65, 45.5 + rnd(i * 5 + a) * 4.6, i, false);
  }
  g.box(46.7, 46.4, 47.1, 46.8, 0, 1.1, M.orange, true); g.add(new BoxGeometry(5.4, 0.08, 0.08).rotateZ(1.1), white, 48.1, 3.35, 46.6);
  {
    const [u0, v0, u1, v1, h] = HOUSE, stone = std(0xffffff, { roughness: 0.85, map: canvas(256, 256, (q) => { q.fillStyle = '#c4c3bd'; q.fillRect(0, 0, 256, 256); q.fillStyle = 'rgba(80,80,76,0.45)'; for (const y of [0, 64, 128, 192]) q.fillRect(0, y, 256, 3); }, [1 / 2, 1 / 2]) });
    g.box(u0, v0, u1, v1, 0, h, stone, true); g.box(u0 - 0.25, v0 - 0.25, u1 + 0.25, v1 + 0.25, h, h + 0.3, concrete);
    for (const u of [u0 + 1.4, u0 + 5.2]) for (const [v, e] of [[v1, 1], [v0, -1]] as const) { g.box(u, v - 0.03 * e, u + 1.5, v + 0.05 * e, 1, 2.3, M.frame); g.box(u + 0.08, v, u + 1.42, v + 0.07 * e, 1.08, 2.22, M.glass); }
    g.box(u1 - 0.02, v0 + 1.2, u1 + 0.05, v0 + 2.2, 0.05, 2.2, M.frame);
    g.box(46.55, 43.95, 46.65, 44.05, 0, 2.5, frame, true); g.box(45.7, 43.96, 47.5, 44.04, 1.7, 2.75, blue);
    const board = words(1.7, 0.95, [['P', 0.42, 0.28], ['南側門停車場', 0.2, 0.74]], '#ffffff', '#1f5fa8'); for (const e of [-1, 1]) g.add(new PlaneGeometry(1.7, 0.95), board, 46.6, 2.22, 44 + e * 0.05, e < 0 ? Math.PI : 0, false);
  }

  // ---------------------------------------------------------------- Planting
  const tone = (hex: number): Material => { const m = tracker.material(mats.canopy.clone()); m.color.setHex(hex); return m; };
  const leaf = tone(0x4d7f38), light = tone(0x6d9a40), plant = (m: Material, list: readonly (readonly [number, number, number])[]): void => {
    for (const [u, v, s] of list) { for (const [geo, q] of [[tree.trunk, mats.trunk], [tree.canopy, m]] as const) g.add(geo.clone(), q, u, 0, v, u * 2 + v).scale.setScalar(s); g.solid(u, v, 0.5 * s, 3, 0.5 * s); }
  };
  const row = (u0: number, v0: number, u1: number, v1: number, count: number, s: number): [number, number, number][] => Array.from({ length: count }, (_, i) => { const t = i / (count - 1); return [u0 + (u1 - u0) * t + (rnd(i + v0) - 0.5) * 1.2, v0 + (v1 - v0) * t + (rnd(i * 3 + u0) - 0.5) * 1.2, s * (0.9 + rnd(i * 7 + u1) * 0.25)]; });
  plant(leaf, [...row(33.4, 4, 33.2, 38, 7, 1.3), ...row(31, -3.4, 41, -2.6, 3, 1.25), ...row(57.8, -20, 62.6, 34, 10, 1.3), [30.2, 47, 1.2], [57.4, 43, 1.1]]); // blackboard trees round the scooters, along 仁義路
  plant(light, [[29.8, 1.4, 1.1], [-28.6, 2, 1], [-28.4, -13, 0.85], [31, -13.6, 0.75], [50, -1.4, 1.1]]);
  // Fan palms and shrubs between the rink and the tennis courts.
  const trunk = std(0x8a7a62, { roughness: 0.95 }), frond = std(0x4d7a34, { roughness: 0.85, side: DoubleSide });
  for (const [u, v, h] of [[-15.8, 9.9, 3.8], [-12.4, 12, 4.6], [-8.6, 12, 4], [-5, 12.1, 4.4], [-19.4, 6.6, 4.2]] as const) {
    pole(u, v, 0, h, 0.2, trunk); g.solid(u, v, 0.4, h, 0.4);
    for (let i = 0; i < 12; i++) g.add(new PlaneGeometry(2, 0.75).translate(1, 0, 0).rotateX(-Math.PI / 2).rotateZ(-0.55 + (i % 3) * 0.42), frond, u, h, v, (i * Math.PI) / 6 + u);
  }
  for (let i = 0; i < 16; i++) g.add(new OctahedronGeometry(0.3 + rnd(i) * 0.25, 1), i % 3 ? M.hedge : M.frond, -15.6 + i * 0.75, 0.3, 11.7 + rnd(i + 8) * 0.7, i, false);
  for (const [u, v] of [[-18, -18], [31, 12], [29.8, 27], [56, 0]] as const) { pole(u, v, 0, 3.5, 0.06, M.dark); g.add(new SphereGeometry(0.26, 14, 10), white, u, 3.7, v, 0, false); g.solid(u, v, 0.2, 3.4, 0.2); }

  const { body, dark: parts } = scooterGeometry(), meshes: InstancedMesh[] = [
    ...instancedCells(scene, tracker.geometry(body), tracker.material(new MeshStandardMaterial({ roughness: 0.45, metalness: 0.2 })), places, tints, PARKED_REACH),
    ...instancedCells(scene, tracker.geometry(parts), tracker.material(new MeshStandardMaterial({ color: 0x24262a, roughness: 0.7 })), places, null, PARKED_REACH),
  ];
  for (const m of meshes) { m.castShadow = true; m.receiveShadow = true; }
  const built = kit.finish();
  return { dispose(): void { for (const m of meshes) m.removeFromParent(); built.dispose(); } };
}
