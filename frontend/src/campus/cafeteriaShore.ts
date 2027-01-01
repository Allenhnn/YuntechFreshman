import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, OctahedronGeometry, Shape, SphereGeometry, Vector3,
  type MeshStandardMaterial,
} from 'three';
import { RAPIER } from '../physics/physics';
import { poly, rnd, type P } from './groundMesh';
import { southBed, southShore, type activityLakeBank } from './ponds';
import type { quarterParts } from './quarterParts';
import { world, type Frame, type StoneKit } from './stoneKit';

type Mat = MeshStandardMaterial;
type LakeBank = ReturnType<typeof activityLakeBank>;
type Site = ReturnType<StoneKit['site']>;

/** Top of the paving, and the risers of the two flights: all under the 0.35 m one can step up. */
const TOP = 0.05, WEST_RISE = 0.31, NORTH_RISE = 0.335;

/**
 * 學生餐廳臨水的兩側與往西到橋頭的湖岸（照 Google 街景 2014-07、2024-07 環景與俯視圖）：西側石板廣場、弧形大階梯下到水邊的紅磚圓形平台與白柱；
 * 北翼窗下的綠籬、矮牆和臨水台階；再往西是沿岸的蜘蛛百合、水泥板步道、矮燈與仙丹花籬。岸線取自 ponds.ts，土坡在階梯底下。
 */
export function buildShore(
  kit: StoneKit, parts: ReturnType<typeof quarterParts>, g: Site, f: Frame, physics: RAPIER.World, bank: LakeBank, ixora: (u0: number, v0: number, u1: number, v1: number, h?: number) => void,
): void {
  const { M, std, canvas, colliders } = kit, { shrubs } = parts;
  const local = (x: number, z: number): P => { const a = x - f.o[0], b = z - f.o[1]; return [a * f.c - b * f.s, a * f.s + b * f.c]; };
  const over = (n: number) => ({ polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -2 * n });
  /** Weathered granite slabs with open joints, 4 m per image. */
  const slabs = (ground: string, joint: string, n: number): Mat => std(0xffffff, { roughness: 0.95, ...over(n), map: canvas(512, 512, (q) => {
    q.fillStyle = ground; q.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) { const k = rnd(i); q.fillStyle = k > 0.5 ? `rgba(240,236,224,${k * 0.16})` : `rgba(50,46,40,${0.2 - k * 0.2})`; q.fillRect(rnd(i + 20000) * 512, rnd(i + 40000) * 512, 2, 2); }
    q.fillStyle = joint;
    for (let r = 0; r < 4; r++) { q.fillRect(0, r * 128, 512, 3); for (let c = 0; c < 3; c++) q.fillRect(((c + (r % 2 ? 0.5 : 0) + rnd(r * 3 + c) * 0.2) * 512) / 3, r * 128, 3, 128); }
  }, [1 / 4, 1 / 4]) });
  const paving = slabs('#a09a8e', 'rgba(50,46,38,0.75)', 3), step = slabs('#a7a195', 'rgba(70,66,56,0.3)', 0), walk = slabs('#b5b0a4', 'rgba(70,66,58,0.55)', 3);
  const brick = std(0xffffff, { roughness: 0.9, map: canvas(128, 128, (q) => { q.fillStyle = '#b9b6ac'; q.fillRect(0, 0, 128, 128); for (let i = 0; i < 32; i++) { const r = i >> 2; q.fillStyle = `rgba(232,229,220,${0.75 + rnd(i) * 0.25})`; for (const w of [0, 128]) q.fillRect((i % 4) * 32 + (r % 2) * 16 - w + 1, r * 16 + 1, 30, 14); } }, [1, 1]) });
  /** Round platform: red mosaic in rings with white borders between them; fills its circle. */
  const mosaic = std(0xffffff, { roughness: 0.9, ...over(6), map: canvas(1024, 1024, (q) => {
    const disc = (r: number, c: string): void => { q.fillStyle = c; q.beginPath(); q.arc(512, 512, r, 0, Math.PI * 2); q.fill(); };
    const tiles = (r0: number, r1: number): void => {
      disc(r1, '#8d5548');
      for (let r = r0, j = 0; r < r1 - 4; r += 17, j++) { const n = Math.max(6, Math.round((Math.PI * 2 * (r + 8)) / 19)); for (let i = 0; i < n; i++) { const k = rnd(j * 311 + i) * 34, t = ((i + (j % 2) / 2) * Math.PI * 2) / n, w = (Math.PI / n) * 0.84; q.fillStyle = `rgb(${170 + k},${98 + k},${82 + k})`; q.beginPath(); q.arc(512, 512, Math.min(r + 15, r1), t - w, t + w); q.arc(512, 512, r, t + w, t - w, true); q.fill(); } }
    };
    q.fillStyle = '#e0dacb'; q.fillRect(0, 0, 1024, 1024);
    tiles(210, 460); disc(208, '#e0dacb'); tiles(4, 140);
  }) });
  const rock = std(0x8c887c, { flatShading: true }), slat = std(0x6d4a33);

  // ---------------------------------------------------------------- Lines along the shore; the water is on their right
  const shore = southShore().map(([x, z]) => local(x, z));
  const smooth = (pts: readonly P[], n: number): P[] => new CatmullRomCurve3(pts.map(([u, v]) => new Vector3(u, 0, v)), false, 'centripetal').getSpacedPoints(n).map((p): P => [p.x, p.z]);
  /** The line moved `d` metres towards the water (negative: inland). */
  const shifted = (line: readonly P[], d: (i: number) => number): P[] => line.map(([u, v], i) => {
    const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = d(i) / l;
    return [u - (b[1] - a[1]) * k, v + (b[0] - a[0]) * k];
  });
  const along = (line: readonly P[]): number[] => { let s = 0; return line.map((p, i) => (s += i ? Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]) : 0)); };
  type V3 = readonly [number, number, number];
  /** Treads between the offsets in `edges`, at the heights in `tops`; the last one drops to `foot`. With `hard` one can stand on them. */
  const terrace = (line: readonly P[], edges: readonly ((i: number) => number)[], tops: readonly number[], foot: number | null, mat: Mat, hard: boolean): void => {
    const rows = edges.map((e) => shifted(line, e)), s = along(line), pos: number[] = [], uv: number[] = [];
    const put = (p: V3, a: number, b: number): void => { pos.push(...p); uv.push(a, b); };
    const at = (r: number, i: number, y: number): V3 => [rows[r]![i]![0], y, rows[r]![i]![1]];
    tops.forEach((y, k) => {
      for (let i = 0; i + 1 < line.length; i++) {
        const d0 = edges[k]!(i), d1 = edges[k + 1]!(i), a = at(k, i, y), b = at(k, i + 1, y), c = at(k + 1, i + 1, y), d = at(k + 1, i, y), p = s[i]!, q = s[i + 1]!;
        put(a, p, d0); put(c, q, d1); put(b, q, d0); put(a, p, d0); put(d, p, d1); put(c, q, d1);
        const low = tops[k + 1] ?? foot;
        if (low === null) continue;
        const d2 = at(k + 1, i, low), c2 = at(k + 1, i + 1, low);
        put(d, p, y); put(d2, p, low); put(c, q, y); put(c, q, y); put(d2, p, low); put(c2, q, low);
      }
    });
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); geo.computeVertexNormals();
    g.add(geo, mat, 0, 0, 0, 0, hard);
    if (!hard) return;
    const w = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 3) { const [x, z] = world(f, pos[i]!, pos[i + 2]!); w[i] = x; w[i + 1] = pos[i + 1]!; w[i + 2] = z; }
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.trimesh(w, Uint32Array.from({ length: pos.length / 3 }, (_, i) => i))));
  };
  /** Sloping cheek wall closing a flight at one end of its line. */
  const cheek = (line: readonly P[], i: number, from: number, flat: number, to: number, low: number): void => {
    const p = line[i]!, n = shifted(line, () => 1)[i]!, du = n[0] - p[0], dv = n[1] - p[1], q = new Shape();
    q.moveTo(from, -0.1); q.lineTo(from, 0.34); q.lineTo(flat, 0.34); q.lineTo(to, low + 0.34); q.lineTo(to, low - 1.4); q.lineTo(flat, -1.8); q.closePath();
    g.add(new ExtrudeGeometry(q, { depth: 0.36, bevelEnabled: false }).translate(0, 0, -0.18), step, p[0], 0, p[1], -Math.atan2(dv, du));
  };
  const fixed = (d: number) => () => d;

  // ---------------------------------------------------------------- West: slab terrace, curved flight, round stage
  // Starts where the footbridge's sunken lawn ends.
  const raw = southShore(), bend = raw.findIndex(([x]) => x < bank.landing[0]), last = shore.findIndex(([u]) => u < 0);
  const cut = ((): P => { const a = raw[bend - 1]!, b = raw[bend]!, x = bank.landing[0] - 0.5; return local(x, a[1] + ((b[1] - a[1]) * (a[0] - x)) / (a[0] - b[0])); })();
  const west = smooth([cut, ...shore.slice(bend, last + 1)], 44), N = west.length - 1;
  {
    const n = 8, D0 = 1.1, tread = 0.78, low = TOP - n * WEST_RISE, swell = (i: number): number => 0.8 + 4.4 * Math.sin((Math.PI * i) / N) ** 2;
    const edges = [fixed(-1.3), ...Array.from({ length: n }, (_, k) => fixed(D0 + k * tread)), (i: number): number => D0 + (n - 1) * tread + swell(i)];
    terrace(west, edges, Array.from({ length: n + 1 }, (_, k) => TOP - k * WEST_RISE), -4, step, true);
    cheek(west, 0, -1.3, D0, D0 + n * tread, low); cheek(west, N, -1.3, D0, D0 + n * tread, low);
    const mid = N / 2, [su, sv] = shifted(west, fixed(D0 + (n - 1) * tread + 2.6))[mid]!;
    g.add(new CircleGeometry(2.5, 48).rotateX(-Math.PI / 2), mosaic, su, low + 0.02, sv, 0, false);
    const rim = shifted(west, (i) => D0 + (n - 1) * tread + swell(i) - 0.3);
    for (const i of [14, 18, 22, 26, 30]) { const [u, v] = rim[i]!; g.add(new CylinderGeometry(0.1, 0.1, 2.3, 12), M.white, u, low + 1.15, v); g.solid(u, v, 0.2, 2.3, 0.2, low); }
    // Brick planters by the water, left of the stage.
    for (const i of [6, 9]) { const [u, v] = shifted(west, fixed(D0 + (n - 1) * tread + 0.9))[i]!; g.box(u - 0.6, v - 0.3, u + 0.6, v + 0.3, low, low + 0.5, brick, true); shrubs(g, u - 0.45, v - 0.12, u + 0.45, v + 0.12, 7, low + 0.62, 0.24); }
    g.add(poly([[17.9, 59], ...shifted(west, fixed(-1.25)), [2.2, 83.4], [7.2, 80.8], [8, 74.8], [12.4, 74.6], [13, 67.2], [17.9, 66.6]], 0.05, 1), paving, 0, 0, 0, 0, false);
  }
  // Trees stand in brick kerbs, benches between them.
  for (const [u, v] of [[7.6, 70.6], [11, 63]] as const) {
    for (const [a, c, d, e] of [[-0.95, -0.95, 0.95, -0.77], [-0.95, 0.77, 0.95, 0.95], [-0.95, -0.77, -0.77, 0.77], [0.77, -0.77, 0.95, 0.77]] as const) g.box(u + a, v + c, u + d, v + e, 0, 0.42, brick, true);
    shrubs(g, u - 0.6, v - 0.6, u + 0.6, v + 0.6, 12, 0.42, 0.26);
  }
  const bench = (u: number, v: number, turn: number): void => {
    for (let k = 0; k < 4; k++) g.add(new BoxGeometry(1.7, 0.05, 0.1).translate(0, 0, -0.2 + k * 0.13), slat, u, 0.46, v, turn);
    for (const k of [-0.65, 0.65]) g.add(new BoxGeometry(0.1, 0.42, 0.46).translate(k, 0, 0), M.plinth, u, 0.23, v, turn);
    g.solid(u, v, 1.7, 0.48, 0.5, 0, turn);
  };
  bench(9.4, 65.3, 0.9); bench(6.1, 74, 1.25); bench(4.4, 79.4, 1.25);

  // ---------------------------------------------------------------- North wing: hedge, brick kerb, steps into the channel
  {
    const point = (u: number): P => { for (let i = 1; i < shore.length; i++) { const a = shore[i - 1]!, b = shore[i]!; if (a[0] >= u && b[0] <= u) return [u, a[1] + ((b[1] - a[1]) * (a[0] - u)) / (a[0] - b[0])]; } return shore[0]!; };
    const us = [69, 66.6, ...shore.filter(([u]) => u < 66 && u > 39.6).map(([u]) => u), 39.4], line = us.map(point), n = 7, D0 = 0.45, tread = 0.38, low = TOP - n * NORTH_RISE;
    terrace(line, [fixed(-0.9), ...Array.from({ length: n }, (_, k) => fixed(D0 + k * tread)), fixed(D0 + n * tread)], Array.from({ length: n + 1 }, (_, k) => TOP - k * NORTH_RISE), -4, step, true);
    cheek(line, 0, -0.9, D0, D0 + n * tread, low); cheek(line, line.length - 1, -0.9, D0, D0 + n * tread, low);
    g.add(poly([...shifted(line, fixed(-0.85)), [39.4, 49.5], [64.6, 49.5], [67, 51.4], [69, 51.4]], 0.05, 1), walk, 0, 0, 0, 0, false);
    g.box(41.2, 49.3, 64.6, 49.48, 0, 0.36, brick, true);
    for (let i = 0; i < 110; i++) { const u = 41.5 + (i * 22.8) / 110; g.add(new OctahedronGeometry(0.34 + rnd(i) * 0.2, 1).scale(1, 0.95, 0.85), i % 5 ? M.hedge : M.frond, u, 0.28 + rnd(i + 9) * 0.24, 49.9 + (rnd(i + 4) - 0.5) * 0.3, i, false); }
    g.solid(52.9, 49.95, 23.4, 0.9, 0.8);
  }

  // ---------------------------------------------------------------- Spider lilies along the water, slab path behind them
  const ground = (u: number, v: number): number => southBed(...world(f, u, v), bank);
  const lilies = (line: readonly P[], seed: number, d0: number, d1: number): void => {
    const pos: number[] = [], col: number[] = [], tint = new Color(), total = along(line)[line.length - 1]!, rows = Math.round((d1 - d0) / 0.5), cols = Math.round(total / 0.55);
    const leaf = (a: V3, b: V3, c: V3): void => { pos.push(...a, ...b, ...c); for (let k = 0; k < 3; k++) col.push(tint.r, tint.g, tint.b); };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const id = seed + r * 997 + c, d = d0 + ((r + rnd(id)) * (d1 - d0)) / rows, t = ((c + rnd(id + 3)) / cols) * (line.length - 1), i = Math.min(line.length - 2, Math.floor(t)), k = t - i, e = shifted(line, fixed(d));
        const u = e[i]![0] + (e[i + 1]![0] - e[i]![0]) * k, v = e[i]![1] + (e[i + 1]![1] - e[i]![1]) * k, y = ground(u, v) - 0.03;
        if (y < -2.15) continue;
        for (let n = 0; n < 9; n++) {
          const a = n * 0.7 + rnd(id + n) * 0.6, x = Math.cos(a), z = Math.sin(a), h = 0.5 + rnd(id + n * 5) * 0.3, reach = 0.25 + rnd(id + n * 7) * 0.3, w = 0.045;
          tint.setHSL(0.25 + rnd(id + n) * 0.05, 0.5, 0.13 + rnd(id + n * 3) * 0.13);
          const l: V3 = [u + x * reach * 0.5 - z * w, y + h, v + z * reach * 0.5 + x * w], m: V3 = [u + x * reach * 0.5 + z * w, y + h, v + z * reach * 0.5 - x * w];
          leaf([u, y, v], l, m); leaf(m, l, [u + x * reach, y + h * 0.72, v + z * reach]);
        }
        if (rnd(id + 11) > 0.52) continue;
        const top = y + 0.82 + rnd(id) * 0.2; // flower head: narrow white petals
        tint.setHex(0xa9bd84); leaf([u - 0.012, y, v], [u + 0.012, y, v], [u, top, v]);
        for (let n = 0; n < 8; n++) { const a = n * 0.785, x = Math.cos(a), z = Math.sin(a); tint.setHex(n % 3 ? 0xfbfaf0 : 0xeef0d8); leaf([u - z * 0.025, top, v + x * 0.025], [u + z * 0.025, top, v - x * 0.025], [u + x * 0.17, top + (n % 2 ? 0.05 : -0.04), v + z * 0.17]); }
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3)); geo.computeVertexNormals();
    g.add(geo, std(0xffffff, { vertexColors: true, side: DoubleSide, roughness: 1 }), 0, 0, 0, 0, false);
  };
  /** Boulders at the foot of the bank. */
  const boulders = (line: readonly P[], seed: number): void => {
    const total = along(line)[line.length - 1]!, rows = Array.from({ length: 24 }, (_, k) => shifted(line, fixed(0.6 + k * 0.2))), n = Math.round(total / 0.8);
    for (let c = 0; c < n; c++) {
      const t = (c / n) * (line.length - 1), i = Math.floor(t), k = t - i, r = 0.32 + rnd(seed + c) * 0.34;
      const want = -2.3 - rnd(c + 8) * 0.4, spots = rows.map((e): P => [e[i]![0] + (e[i + 1]![0] - e[i]![0]) * k, e[i]![1] + (e[i + 1]![1] - e[i]![1]) * k]), [u, v] = spots.find(([a, b]) => ground(a, b) < want) ?? spots[23]!;
      g.add(new OctahedronGeometry(r, 1).scale(1.2, 0.75, 1), rock, u, want + 0.08, v, c, false);
    }
  };
  const south = smooth(shore.slice(last), 60);
  lilies(south.slice(1), 1, -1.15, 2.1); boulders(south.slice(1), 3);
  const end = local(29.6, 246.2), path = smooth([...shore.slice(last), end], 64);
  terrace(path, [fixed(-3.5), fixed(-1.5)], [0.06], null, walk, false);
  for (const d of [-3.6, -1.5]) terrace(path, [fixed(d), fixed(d + 0.1)], [0.085], 0, M.plinth, false);
  const lamps = shifted(path, fixed(-3.95));
  for (let i = 5; i < 62; i += 8) { const [u, v] = lamps[i]!; g.add(new CylinderGeometry(0.1, 0.1, 0.8, 10), M.dark, u, 0.4, v); g.add(new CylinderGeometry(0.103, 0.103, 0.1, 10), M.white, u, 0.66, v, 0, false); g.solid(u, v, 0.2, 0.8, 0.2); }
  for (const i of [9, 33, 53]) {
    const [u, v] = lamps[i]!;
    g.add(new CylinderGeometry(0.05, 0.08, 4, 8), M.steel, u, 2, v); g.add(new BoxGeometry(1, 0.05, 0.05), M.steel, u, 3.9, v);
    for (const k of [-0.45, 0.45]) g.add(new SphereGeometry(0.2, 12, 8), M.white, u + k, 4.1, v, 0, false);
    g.solid(u, v, 0.16, 4, 0.16);
  }
  for (const [a, b] of [[-20, -13], [-30, -22.5], [-40, -32.5]] as const) ixora(a, 99.9, b, 100.9);
  // East of the kitchen steps the bank stays planted.
  const east = shore.filter(([u]) => u > 69.5), edge = shore.find(([u]) => u < 69.5)!, from = east[east.length - 1]!, t = (from[0] - 69.6) / (from[0] - edge[0]);
  const eastLine: P[] = Array.from({ length: 12 }, (_, i) => { const k = (i / 11) * t; return [from[0] + (edge[0] - from[0]) * k, from[1] + (edge[1] - from[1]) * k]; });
  lilies(eastLine, 7001, -1, 2); boulders(eastLine, 50);
}
