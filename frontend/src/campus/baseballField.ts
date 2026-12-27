import {
  BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, DoubleSide, MeshStandardMaterial, OctahedronGeometry, PlaneGeometry, SphereGeometry, type Material, type Scene,
} from 'three';
import type { ResourceTracker } from '../core/resources';
import type { RAPIER } from '../physics/physics';
import type { CampusData, Ring } from './campusTypes';
import { poly, rnd, type P } from './groundMesh';
import { quarterParts } from './quarterParts';
import { createStoneKit, ringOf, wingRing, world, type Frame } from './stoneKit';

/**
 * 棒球場（使用者 2026-12-27，照俯視圖與街景重做）：紅土繞場一圈，內野是以投手丘為圓心的大圓弧，本壘離場地西北角約 12 m；
 * 西北角 L 形藍灰屋頂看台、後面擋球網；兩側界外牛棚鋪人工草皮；外圍黑框綠網圍籬，外野另有 12 m 白桿大網；
 * 四周草坡上種一圈小樹與圓球路燈。迷你遊戲用的本壘與全壘打牆也由這裡算（sportsArea.ts fieldEventSites）。
 *
 * F: the field's north-west corner (OSM), u along the first-base side (east), v along the third-base side (south). Metres.
 */
const F: Frame = { o: [263.33, 286.76], c: 0.99864, s: 0.0521 };
/** Home plate in F; the first-base line runs along +u, the third-base line along +v. */
export const HOME: P = [13, 12];
/** Corners of the fence round the outfield, from the end of the first-base side to the end of the third-base side. */
const ARC: readonly P[] = [
  [361.89, 281.62], [373.71, 304.26], [375.06, 326.34], [372.31, 345.89], [364.84, 364.8], [348.68, 380.58], [330.07, 389.85], [311.08, 393.83], [287.78, 392.87], [268.34, 386.15],
].map(([x, z]): P => { const dx = x! - F.o[0], dz = z! - F.o[1]; return [dx * F.c - dz * F.s, dx * F.s + dz * F.c]; });
/** Gates, 3 m: on the first-base side toward 產學研, on the third-base side toward the dorms. */
const GATE_N: P = [82.5, 85.7], GATE_W: P = [47.6, 50.8];
const STAND_E = 20.5, STAND_S = 23, DEEP = 8;
const SHEDS: readonly (readonly [number, number, number, number])[] = [[-6.2, 25.6, -2.6, 32], [-6, 33.4, -2.6, 45]];
const inF = (u: number, v: number): P => world(F, u, v);

export function reshapeBaseball(campus: CampusData): void {
  const hidden = (...pts: P[]): void => { campus.roads.push({ kind: 'walkway', width: 3, points: pts.flat(), hidden: true, offMap: true, noBollards: true } as CampusData['roads'][number]); };
  const n = (GATE_N[0] + GATE_N[1]) / 2, w = (GATE_W[0] + GATE_W[1]) / 2;
  hidden([337.4, 281.6], inF(n, -1.2), inF(n, 6), inF(60, 34), inF(45, 45), inF(5, w), inF(-4, w), [252.95, 336]);
}
const thin = (a: P, b: P): Ring => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), m: P = [(-(b[1] - a[1]) / l) * 0.2, ((b[0] - a[0]) / l) * 0.2]; return ringOf(F, [[a[0] - m[0], a[1] - m[1]], [b[0] - m[0], b[1] - m[1]], [b[0] + m[0], b[1] + m[1]], [a[0] + m[0], a[1] + m[1]]]); };
/** Fence runs (from, to), without the gates. */
const RUNS: readonly (readonly [P, P])[] = [
  [[STAND_E, 0], [GATE_N[0], 0]], [[GATE_N[1], 0], ARC[0]!], ...ARC.slice(1).map((q, i) => [ARC[i]!, q] as const), [ARC[ARC.length - 1]!, [0, GATE_W[1]]], [[0, GATE_W[0]], [0, STAND_S]],
];
/** Routes go round these. */
export const baseballBlockers = (): Ring[] => [
  ringOf(F, [[-DEEP - 0.4, STAND_S], [-DEEP - 0.4, -DEEP - 0.4], [STAND_E, -DEEP - 0.4], [STAND_E, 0.3], [6, 0.3], [0.3, 6], [0.3, STAND_S]]),
  ...SHEDS.map(([a, b, c, d]) => wingRing(F, [a, b, c, d, 0])), ...RUNS.map(([a, b]) => thin(a, b)),
];
/** No scattered trees or props on the field, its stand, the nets and the ring of small trees. */
export const baseballClearings = (): Ring[] => {
  const mid: P = [48, 48];
  return [ringOf(F, [[-11, -11], [40, -11], [40, -2], ...ARC.map(([u, v]): P => { const r = Math.hypot(u - mid[0], v - mid[1]), q = (r + 5.5) / r; return [mid[0] + (u - mid[0]) * q, mid[1] + (v - mid[1]) * q]; }), [-4, 90], [-7, 47], [-11, 26]])];
};

export function createBaseballField(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker,
  mats: { trunk: Material; canopy: MeshStandardMaterial }, tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): { dispose(): void } {
  const kit = createStoneKit(scene, physics, tracker), { site, M, std, canvas } = kit, { over, speckled, words, white, concrete } = quarterParts(kit);
  const g = site(F, 'baseballField');
  type Mat = MeshStandardMaterial;
  const floor = (pts: readonly P[], y: number, mat: Mat, tile = 3): void => { g.add(poly(pts, y, tile), mat, 0, 0, 0, 0, false); };
  const pole = (u: number, v: number, y0: number, y1: number, r: number, mat: Mat, top = r): void => { g.add(new CylinderGeometry(top, r, y1 - y0, 10), mat, u, (y0 + y1) / 2, v); };
  const beam = (a: P, b: P, y: number, w: number, mat: Mat): void => { g.add(new BoxGeometry(Math.hypot(b[0] - a[0], b[1] - a[1]), w, w), mat, (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, -Math.atan2(b[1] - a[1], b[0] - a[0])); };
  /** Upright sheet with uv in metres. */
  const sheet = (a: P, b: P, y0: number, y1: number, mat: Mat): void => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), p = new PlaneGeometry(l, y1 - y0), uv = p.attributes.uv!;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * l, uv.getY(i) * (y1 - y0));
    g.add(p, mat, (a[0] + b[0]) / 2, (y0 + y1) / 2, (a[1] + b[1]) / 2, -Math.atan2(b[1] - a[1], b[0] - a[0]), false);
  };
  const wall = (a: P, b: P, h: number): void => { g.solid((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]), h, 0.16, 0, -Math.atan2(b[1] - a[1], b[0] - a[0])); };
  const at = (u: number, v: number): P => [HOME[0] + u, HOME[1] + v];

  // ---------------------------------------------------------------- Ground
  const clay = speckled('#b06c46', 'rgba(96,50,28,0.20)'), worn = speckled('#bd8058', 'rgba(130,78,48,0.18)'), chalk = std(0xf4f2ea, { ...over, roughness: 0.95 });
  const grass = std(0xffffff, { ...over, roughness: 1, map: canvas(256, 256, (q) => {
    q.fillStyle = '#6f8f45'; q.fillRect(0, 0, 256, 256); q.fillStyle = 'rgba(150,170,90,0.16)'; q.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 5000; i++) { q.fillStyle = i % 3 ? 'rgba(60,90,36,0.20)' : 'rgba(190,176,112,0.16)'; q.fillRect(rnd(i) * 256, rnd(i + 7000) * 256, 2, 5); }
  }) });
  const turf = std(0x2f8a54, { ...over, roughness: 0.95 });
  floor([[6, 0], ...ARC, [0, 6]], 0.045, clay);
  // Grass: inside the warning track, from a metre behind the foul lines, cut out by the infield's arc round the mound.
  const mound = at(13.04, 13.04), RAD = 29, u0 = HOME[0] + 1, v0 = HOME[1] + 1;
  {
    const pull = ARC.map(([u, v]): P => { const c: P = [48, 48], r = Math.hypot(u - c[0], v - c[1]), q = (r - 5.6) / r; return [c[0] + (u - c[0]) * q, c[1] + (v - c[1]) * q]; });
    const clip = (ps: readonly P[], keep: (p: P) => number): P[] => ps.flatMap((p, i) => { const q = ps[(i + 1) % ps.length]!, d = keep(p), e = keep(q), out: P[] = d >= 0 ? [p] : []; if (d * e < 0) { const t = d / (d - e); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } return out; });
    const far = clip(clip([[-9, -9], [pull[0]![0], -9], ...pull, [-9, pull[pull.length - 1]![1]]], ([u]) => u - u0), ([, v]) => v - v0).filter(([u, v]) => Math.hypot(u - u0, v - v0) > 1);
    const a0 = Math.asin((v0 - mound[1]) / RAD), a1 = Math.PI - Math.acos((mound[0] - u0) / RAD);
    const arc = Array.from({ length: 33 }, (_, i): P => { const t = a1 + ((a0 - a1) * i) / 32; return [mound[0] + RAD * Math.cos(t), mound[1] + RAD * Math.sin(t)]; });
    far.sort((p, q) => Math.atan2(p[1] - v0, p[0] - u0) - Math.atan2(q[1] - v0, q[0] - u0));
    floor([...far, ...arc], 0.056, grass, 9);
  }
  // Paler worn dirt on the diamond, the circle round home.
  floor(Array.from({ length: 48 }, (_, i): P => at(13.7 + 12.8 * Math.cos((i * Math.PI) / 24), 13.7 + 12.8 * Math.sin((i * Math.PI) / 24))), 0.054, worn, 5);
  const disc = (c: P, r: number, y: number, mat: Mat): void => floor(Array.from({ length: 28 }, (_, i): P => [c[0] + r * Math.cos((i * Math.PI) / 14), c[1] + r * Math.sin((i * Math.PI) / 14)]), y, mat);
  disc(at(0, 0), 4, 0.062, clay);
  const line = (a: P, b: P, w = 0.1): void => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), m: P = [(-(b[1] - a[1]) / l) * w / 2, ((b[0] - a[0]) / l) * w / 2]; floor([[a[0] - m[0], a[1] - m[1]], [b[0] - m[0], b[1] - m[1]], [b[0] + m[0], b[1] + m[1]], [a[0] + m[0], a[1] + m[1]]], 0.072, chalk); };
  /** Where a foul line meets the outfield fence. */
  const meet = (axis: 0 | 1): P => { const o = axis ? 0 : 1; for (let i = 0; i + 1 < ARC.length; i++) { const p = ARC[i]!, q = ARC[i + 1]!, d = p[o]! - HOME[o]!, e = q[o]! - HOME[o]!; if (d * e <= 0) { const t = d / (d - e), k = p[axis]! + (q[axis]! - p[axis]!) * t; if (k > 40) return axis ? [HOME[0], k] : [k, HOME[1]]; } } return axis ? [HOME[0], 95] : [95, HOME[1]]; };
  const first = meet(0), third = meet(1);
  line(at(1.4, 0), first); line(at(0, 1.4), third); line(at(13.7, -0.9), at(27.4, -0.9), 0.08); line(at(27.4, -0.9), at(27.4, 0), 0.08);
  // Batter's boxes either side of the plate (turned 45°), catcher's box, coaches' boxes.
  const diag = (x: number, z: number): P => at((x - z) * Math.SQRT1_2, (x + z) * Math.SQRT1_2); // x toward the mound, z toward third
  const frameBox = (x0: number, z0: number, x1: number, z1: number): void => { const c = [diag(x0, z0), diag(x1, z0), diag(x1, z1), diag(x0, z1)]; c.forEach((p, i) => line(p, c[(i + 1) % 4]!, 0.08)); };
  for (const e of [-1, 1]) frameBox(-0.9, e * 0.45, 0.9, e * 1.65);
  frameBox(-2.6, -0.55, -0.9, 0.55);
  for (const [a, b, c] of [[at(24, -3), at(30, -3), [0, -1.5]], [at(-3, 24), at(-3, 30), [-1.5, 0]]] as const) { line(a, b, 0.08); for (const p of [a, b]) line(p, [p[0] + c[0]!, p[1] + c[1]!], 0.08); }
  for (const [u, v] of [[27.43, 0], [27.43, 27.43], [0, 27.43]] as const) { const [x, z] = at(u, v); g.box(x - 0.2, z - 0.2, x + 0.2, z + 0.2, 0.03, 0.13, white); }
  g.add(new CylinderGeometry(0.28, 0.28, 0.04, 5), white, HOME[0], 0.075, HOME[1], Math.PI / 4);
  g.add(new CylinderGeometry(0.9, 2.74, 0.25, 32), worn, mound[0], 0.17, mound[1]); g.add(new BoxGeometry(0.6, 0.06, 0.15), white, mound[0], 0.31, mound[1], Math.PI / 4);

  // ---------------------------------------------------------------- Fence: dark frames with green netting; tall net on white poles round the outfield
  const steel = std(0x2b3335, { roughness: 0.5, metalness: 0.4 }), pale = std(0xeceeeb, { roughness: 0.6 }), yellow = std(0xe5b52c, { roughness: 0.5 });
  const mesh = (ink: string, cell: number, o: object = {}): Mat => std(0xffffff, { side: DoubleSide, alphaTest: 0.35, map: canvas(64, 64, (q) => { q.clearRect(0, 0, 64, 64); q.strokeStyle = ink; q.lineWidth = 9; for (let i = -64; i <= 64; i += 32) { q.beginPath(); q.moveTo(i, 0); q.lineTo(i + 64, 64); q.moveTo(i, 64); q.lineTo(i + 64, 0); q.stroke(); } }, [1 / cell, 1 / cell]), ...o });
  const green = mesh('#2f7d5c', 0.35), veil = std(0x4f9c93, { transparent: true, opacity: 0.2, side: DoubleSide, depthWrite: false, roughness: 0.9 }), black = std(0x1f2a28, { transparent: true, opacity: 0.38, side: DoubleSide, depthWrite: false });
  RUNS.forEach(([a, b], r) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 2.5)), p = (t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    sheet(a, b, 0.1, 2.4, green); for (const y of [0.1, 1.25, 2.42]) beam(a, b, y, 0.06, steel);
    for (let i = 0; i <= n; i++) { const [u, v] = p(i / n); pole(u, v, 0, 2.5, 0.05, steel); }
    wall(a, b, 2.5);
    // White banners on a few outfield bays.
    if (r === 3 || r === 6 || r === 8) { const c = r === 3 ? 0.2 : 0.35, d = c + 7.5 / l, off = (q: P): P => { const k = Math.hypot(48 - q[0], 48 - q[1]); return [q[0] + ((48 - q[0]) / k) * 0.08, q[1] + ((48 - q[1]) / k) * 0.08]; }; sheet(off(p(c)), off(p(d)), 0.5, 2, std(0xdfe3e4, { side: DoubleSide })); }
  });
  for (const [a, b, along] of [[[GATE_N[0], 0], [GATE_N[1], 0], 0], [[0, GATE_W[0]], [0, GATE_W[1]], 1]] as const) {
    beam(a, b, 2.5, 0.08, steel); // leaves standing open
    for (const p of [a, b] as const) { const q: P = along ? [p[0]! - 1.5, p[1]!] : [p[0]!, p[1]! - 1.2]; sheet(p, q, 0.12, 2.1, green); for (const y of [0.12, 2.1]) beam(p, q, y, 0.05, steel); pole(q[0], q[1], 0.05, 2.15, 0.04, steel); }
  }
  {
    const line2: P[] = [[60.2, -0.35], ...ARC.map(([u, v]): P => { const r = Math.hypot(u - 48, v - 48), q = (r + 0.9) / r; return [48 + (u - 48) * q, 48 + (v - 48) * q]; }), [-0.35, 66]];
    let carry = 0;
    for (let i = 0; i + 1 < line2.length; i++) {
      const a = line2[i]!, b = line2[i + 1]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      sheet(a, b, 2.4, 11.4, veil); for (const y of [2.5, 7, 11.4]) beam(a, b, y, 0.035, pale);
      for (let d = carry; d < l; d += 11) { const u = a[0] + ((b[0] - a[0]) * d) / l, v = a[1] + ((b[1] - a[1]) * d) / l; pole(u, v, 0, 12.2, 0.2, pale, 0.13); g.solid(u, v, 0.35, 5, 0.35); }
      carry = (Math.ceil((l - carry) / 11) * 11 + carry) - l;
    }
  }
  for (const p of [first, third]) pole(p[0], p[1], 0, 9, 0.09, yellow);

  // ---------------------------------------------------------------- Stand: L round the corner, blue-grey roof, tiers of benches, backstop net
  {
    const plaster = std(0xe7e8e5, { roughness: 0.85 }), seat = std(0x3f6ea6, { roughness: 0.6 }), back = std(0x8f9698, { roughness: 0.8 });
    const roof = std(0xffffff, { roughness: 0.5, metalness: 0.25, side: DoubleSide, map: canvas(64, 64, (q) => { q.fillStyle = '#8299ad'; q.fillRect(0, 0, 64, 64); q.fillStyle = '#6b8196'; q.fillRect(0, 0, 5, 64); q.fillStyle = '#9db1c2'; q.fillRect(6, 0, 3, 64); }, [1 / 0.6, 1 / 0.6]) });
    const D = DEEP;
    // Two roof slopes, low at the back, high toward the field, meeting on the diagonal.
    const slope = (pts: readonly (readonly [number, number, number])[], uAxis: 0 | 2): void => {
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      pts.forEach((p) => { pos.push(...p); uv.push(p[uAxis], p[uAxis ? 0 : 2]); });
      for (let i = 2; i < pts.length; i++) idx.push(0, i - 1, i);
      const q = new BufferGeometry(); q.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); q.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); q.setIndex(idx); q.computeVertexNormals();
      const up = q.attributes.normal!; if (up.getY(0) < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1]!, idx[i]!]; q.setIndex(idx); q.computeVertexNormals(); }
      g.add(q, roof);
    };
    const lo = 3.7, hi = 4.9, e = 0.6;
    slope([[-D - e, lo, -D - e], [STAND_E + e, lo, -D - e], [STAND_E + e, hi, 0.5], [6.4, hi, 0.5], [3.45, hi, 3.45]], 0);
    slope([[-D - e, lo, -D - e], [3.45, hi, 3.45], [0.5, hi, 6.4], [0.5, hi, STAND_S + e], [-D - e, lo, STAND_S + e]], 2);
    for (const [a, b, y] of [[[6.4, 0.5], [STAND_E + e, 0.5], hi], [[0.5, 6.4], [0.5, STAND_S + e], hi], [[6.4, 0.5], [0.5, 6.4], hi], [[-D - e, -D - e], [STAND_E + e, -D - e], lo], [[-D - e, -D - e], [-D - e, STAND_S + e], lo]] as const) beam(a as unknown as P, b as unknown as P, y - 0.08, 0.22, back);
    // Back walls with a strip of high windows, end walls half open.
    g.box(-D, -D, STAND_E, -D + 0.25, 0, lo, plaster, true); g.box(-D, -D, -D + 0.25, STAND_S, 0, lo, plaster, true);
    g.box(STAND_E - 0.2, -D, STAND_E, -2.6, 0, 3.4, plaster, true); g.box(-D, STAND_S - 0.2, -2.6, STAND_S, 0, 3.4, plaster, true);
    for (let i = 0; i < 6; i++) { const u = -6 + i * 4.4; g.box(u, -D - 0.05, u + 2, -D + 0.02, 2.2, 3, M.glass); if (u < STAND_S - 3) g.box(-D - 0.05, u, -D + 0.02, u + 2, 2.2, 3, M.glass); }
    // Three tiers in each leg; the corner between them is a flat floor.
    for (let i = 0; i < 3; i++) {
      const d0 = -3 - i * 1.5, y = 0.42 * (i + 1);
      g.box(5, -D + 0.25, STAND_E - 0.2, d0, y - 0.42, y, concrete, true); g.box(-D + 0.25, 5, d0, STAND_S - 0.2, y - 0.42, y, concrete, true);
      g.box(5.4, d0 - 0.85, STAND_E - 0.6, d0 - 0.45, y + 0.34, y + 0.42, seat); g.box(d0 - 0.85, 5.4, d0 - 0.45, STAND_S - 0.6, y + 0.34, y + 0.42, seat);
      for (let q = 6; q < STAND_S - 0.8; q += 3) { if (q < STAND_E - 0.8) g.box(q - 0.05, d0 - 0.8, q + 0.05, d0 - 0.5, y, y + 0.34, back); g.box(d0 - 0.8, q - 0.05, d0 - 0.5, q + 0.05, y, y + 0.34, back); }
    }
    floor([[-D, -D], [STAND_E, -D], [STAND_E, 0], [6, 0], [0, 6], [0, STAND_S], [-D, STAND_S]], 0.06, speckled('#b4b2aa', 'rgba(60,60,58,0.2)'));
    // Posts, parapet and the net in front.
    const front: P[] = [[STAND_E, 0], [6, 0], [0, 6], [0, STAND_S]];
    front.slice(1).forEach((b, i) => {
      const a = front[i]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(l / 3.6);
      g.add(new BoxGeometry(l, 0.85, 0.2), plaster, (a[0] + b[0]) / 2, 0.425, (a[1] + b[1]) / 2, -Math.atan2(b[1] - a[1], b[0] - a[0])); wall(a, b, 4.6);
      sheet(a, b, 0.85, 8, black); for (const y of [4.4, 8]) beam(a, b, y, 0.06, steel);
      for (let k = 0; k <= n; k++) pole(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, 0, 8.1, 0.07, steel);
    });
    const name = words(7, 0.9, [['雲科大棒球場', 0.62, 0.52]], '#2b4a6b'); g.add(new PlaneGeometry(7, 0.9), name, -D - 0.06, 3.1, 12.4, -Math.PI / 2, false);
  }
  // Store and container beside the third-base stand, players' benches, bullpens in foul ground.
  SHEDS.forEach(([a, b, c, d], i) => { g.box(a, b, c, d, 0.1, 2.7, i ? white : std(0xa9b7bd, { roughness: 0.6 }), true); g.box(a - 0.2, b - 0.2, c + 0.2, d + 0.2, 2.7, 2.82, M.roof); for (let v = b + 0.7; v < d - 1.4; v += 3.4) g.box(a - 0.04, v, a + 0.02, v + 1, 0.15, 2.1, M.frame); });
  for (const [a, b, c, d] of [[26, 0.7, 36, 1.15], [0.7, 29, 1.15, 39]] as const) { g.box(a, b, c, d, 0, 0.42, concrete, true); g.box(a - 0.04, b - 0.04, c + 0.04, d + 0.04, 0.42, 0.48, std(0x3f6ea6, { roughness: 0.6 })); }
  for (const [a, b, c, d] of [[57, 0.7, 77, 6.2], [0.7, 56, 6.2, 76]] as const) {
    floor([[a, b], [c, b], [c, d], [a, d]], 0.062, turf);
    const wide = c - a > d - b;
    for (const q of [0.3, 0.7]) {
      const m: P = wide ? [a + 1.6, b + (d - b) * q] : [a + (c - a) * q, b + 1.6], p: P = wide ? [m[0] + 17, m[1]] : [m[0], m[1] + 17];
      g.add(new CylinderGeometry(0.6, 1.3, 0.2, 18), worn, m[0], 0.16, m[1]); g.box(m[0] - 0.25, m[1] - 0.08, m[0] + 0.25, m[1] + 0.08, 0.26, 0.3, white); g.add(new CylinderGeometry(0.26, 0.26, 0.03, 5), white, p[0], 0.085, p[1]);
    }
    // Low net between the pen and the field.
    const [p, q]: [P, P] = wide ? [[a + 3, d + 0.2], [c, d + 0.2]] : [[c + 0.2, b + 3], [c + 0.2, d]]; sheet(p, q, 0.05, 2, green); beam(p, q, 2, 0.05, steel); wall(p, q, 2); for (let i = 0; i <= 5; i++) pole(p[0] + ((q[0] - p[0]) * i) / 5, p[1] + ((q[1] - p[1]) * i) / 5, 0, 2.05, 0.04, steel);
  }

  // ---------------------------------------------------------------- Round the field: small trees outside the net, globe lamps on the banks
  const leaf = tracker.material(mats.canopy.clone()); leaf.color.setHex(0x557f3a);
  let run = 3;
  for (let i = 0; i + 1 < ARC.length; i++) {
    const a = ARC[i]!, b = ARC[i + 1]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), nu = (b[1] - a[1]) / l, nv = -(b[0] - a[0]) / l;
    for (; run < l; run += 6.4) {
      const u = a[0] + ((b[0] - a[0]) * run) / l + nu * 3.7, v = a[1] + ((b[1] - a[1]) * run) / l + nv * 3.7, s = 0.5 + rnd(i * 9 + run) * 0.22;
      for (const [geo, q] of [[tree.trunk, mats.trunk], [tree.canopy, leaf]] as const) g.add(geo.clone(), q, u, 0, v, u + v).scale.setScalar(s);
      g.solid(u, v, 0.4 * s, 2, 0.4 * s);
      if (rnd(run + i) > 0.5) g.add(new OctahedronGeometry(0.4, 1), M.hedge, u + 1.6, 0.3, v + 1.2, run, false);
    }
    run -= l;
  }
  const o = site({ o: [0, 0], c: 1, s: 0 }, 'baseballLamps');
  for (const [x, z] of [[246.9, 291], [250.8, 311], [256.5, 330], [261.2, 349], [300, 401.4], [335, 396.1], [370, 390.8]] as const) { o.add(new CylinderGeometry(0.06, 0.08, 3.6, 10), M.dark, x, 1.8, z); o.add(new SphereGeometry(0.28, 16, 12), white, x, 3.8, z, 0, false); o.solid(x, z, 0.2, 3.5, 0.2); }

  return kit.finish();
}
