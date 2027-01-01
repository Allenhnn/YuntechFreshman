import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, OctahedronGeometry, PlaneGeometry, RingGeometry, Shape, ShapeUtils, SphereGeometry, TorusGeometry, Vector2, Vector3,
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
/** Everything built in the water is solid down to here, under the lake bed: one can swim up to it, not into it. */
const FOOT = -4.2;

/**
 * 學生餐廳臨水的兩側與往西到橋頭的湖岸（照 Google 街景 2014-07、2024-07 環景與俯視圖）：西側石板廣場，外挑水泥板的大階梯沿水道直走、轉角後彎成弧形，
 * 下到水邊的步道、白磚花台和西北角凸出水面的紅磚圓台與白柱；
 * 北翼窗下的綠籬、矮牆和臨水台階；再往西是沿岸的蜘蛛百合、水泥板步道、矮燈與仙丹花籬。岸線取自 ponds.ts，土坡在階梯底下。
 */
export function buildShore(
  kit: StoneKit, parts: ReturnType<typeof quarterParts>, g: Site, f: Frame, physics: RAPIER.World, bank: LakeBank, ixora: (u0: number, v0: number, u1: number, v1: number, h?: number) => void,
): { brick: Mat; float: Mat } {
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
  const paving = slabs('#a09a8e', 'rgba(50,46,38,0.75)', 3), walk = slabs('#b5b0a4', 'rgba(70,66,58,0.55)', 3);
  const brick = std(0xffffff, { roughness: 0.9, map: canvas(128, 128, (q) => { q.fillStyle = '#b9b6ac'; q.fillRect(0, 0, 128, 128); for (let i = 0; i < 32; i++) { const r = i >> 2; q.fillStyle = `rgba(232,229,220,${0.75 + rnd(i) * 0.25})`; for (const w of [0, 128]) q.fillRect((i % 4) * 32 + (r % 2) * 16 - w + 1, r * 16 + 1, 30, 14); } }, [1, 1]) });
  /** Round platform: red mosaic in rings with white borders between them; fills its circle. */
  const mosaic = std(0xffffff, { roughness: 0.9, ...over(6), map: canvas(1024, 1024, (q) => {
    const disc = (r: number, c: string): void => { q.fillStyle = c; q.beginPath(); q.arc(512, 512, r, 0, Math.PI * 2); q.fill(); };
    const tiles = (r0: number, r1: number): void => {
      disc(r1, '#8d5548');
      for (let r = r0, j = 0; r < r1 - 4; r += 17, j++) { const n = Math.max(6, Math.round((Math.PI * 2 * (r + 8)) / 19)); for (let i = 0; i < n; i++) { const k = rnd(j * 311 + i) * 34, t = ((i + (j % 2) / 2) * Math.PI * 2) / n, w = (Math.PI / n) * 0.84; q.fillStyle = `rgb(${170 + k},${98 + k},${82 + k})`; q.beginPath(); q.arc(512, 512, Math.min(r + 15, r1), t - w, t + w); q.arc(512, 512, r, t + w, t - w, true); q.fill(); } }
    };
    q.fillStyle = '#e0dacb'; q.fillRect(0, 0, 1024, 1024);
    tiles(236, 466); disc(234, '#e6e0d2'); // the school's seal lies in the middle
  }) });
  /** 雲科大校徽: six petals and six chevrons round a white star, the school's name round them. */
  const seal = std(0xffffff, { roughness: 0.8, ...over(8), map: canvas(1024, 1024, (q) => {
    const teal = '#00958d', grey = '#77716a';
    q.fillStyle = '#f4f2ea'; q.fillRect(0, 0, 1024, 1024); q.translate(512, 512);
    q.strokeStyle = grey; for (const [r, w] of [[500, 7], [484, 3], [330, 4]] as const) { q.lineWidth = w; q.beginPath(); q.arc(0, 0, r, 0, 7); q.stroke(); }
    q.fillStyle = teal;
    for (let i = 0; i < 6; i++) {
      q.save(); q.rotate((i * Math.PI) / 3); q.scale(0.66, 0.66);
      const line = (pts: readonly P[]): void => { pts.forEach(([x, y], k) => { if (k) q.lineTo(x, y); else q.moveTo(x, y); }); q.closePath(); };
      q.beginPath(); line([[26, 0], [226, -115], [440, -38], [440, 38], [226, 115]]); line([[98, 0], [224, -77], [432, 0], [224, 77]]); q.fill('evenodd');
      q.beginPath(); line([[0, -274], [-166, -408], [-131, -430], [0, -319], [131, -430], [166, -408]]); q.fill();
      q.restore();
    }
    q.fillStyle = grey; q.textAlign = 'center'; q.textBaseline = 'middle';
    const round = (text: string, font: string, r: number, gap: number, top: boolean): void => {
      q.font = font; const widths = [...text].map((c) => q.measureText(c).width + gap), total = widths.reduce((a, w) => a + w, 0);
      let s = -total / 2;
      [...text].forEach((c, i) => { const a = (s + widths[i]! / 2) / r; s += widths[i]!; q.save(); q.rotate(top ? a : -a); q.translate(0, top ? -r : r); q.fillText(c, 0, 0); q.restore(); });
    };
    round('國立雲林科技大學', "700 84px 'Noto Serif TC','PMingLiU','Noto Sans TC',serif", 408, 16, true);
    round('National Yunlin University of Science & Technology', "600 50px Georgia,'Times New Roman',serif", 408, 1.5, false);
  }) });
  /** Exposed-aggregate concrete of the steps, rain-stained; smoother floated concrete by the water. */
  const aggregate = (ground: string, k: number): Mat => std(0xffffff, { roughness: 0.97, map: canvas(512, 512, (q) => {
    q.fillStyle = ground; q.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 26; i++) { const x = rnd(i) * 512, y = rnd(i + 50) * 512, r = 30 + rnd(i + 90) * 80, c = q.createRadialGradient(x, y, 0, x, y, r); c.addColorStop(0, `rgba(40,38,34,${0.16 * k})`); c.addColorStop(1, 'rgba(40,38,34,0)'); q.fillStyle = c; q.fillRect(0, 0, 512, 512); }
    for (let i = 0; i < 16000 * k; i++) { const t = rnd(i); q.fillStyle = t > 0.5 ? `rgba(228,222,208,${t * 0.34})` : `rgba(38,35,30,${0.34 - t * 0.4})`; q.fillRect(rnd(i + 20000) * 512, rnd(i + 40000) * 512, 3, 3); }
  }, [1 / 3, 1 / 3]) });
  const step = aggregate('#8f8a80', 1), riser = aggregate('#5f5b54', 1), float = aggregate('#aca79b', 0.4), joint = std(0x6d685e, { ...over(4) });
  const rock = std(0x8c887c, { flatShading: true }), slat = std(0x6d4a33);

  // ---------------------------------------------------------------- Lines along the shore; the water is on their right
  const shore = southShore().map(([x, z]) => local(x, z));
  const smooth = (pts: readonly P[], n: number): P[] => new CatmullRomCurve3(pts.map(([u, v]) => new Vector3(u, 0, v)), false, 'centripetal').getSpacedPoints(n).map((p): P => [p.x, p.z]);
  /** The line moved `d` metres towards the water (negative: inland). */
  const shifted = (line: readonly P[], d: (i: number) => number): P[] => line.map(([u, v], i) => {
    const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = d(i) / l;
    return [u - (b[1] - a[1]) * k, v + (b[0] - a[0]) * k];
  });
  const fixed = (d: number) => () => d;
  const along = (line: readonly P[]): number[] => { let s = 0; return line.map((p, i) => (s += i ? Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]) : 0)); };
  type V3 = readonly [number, number, number];
  /** Flat strips between the offsets in `edges`, at the heights in `tops`; the last one drops to `foot`. */
  const terrace = (line: readonly P[], edges: readonly ((i: number) => number)[], tops: readonly number[], foot: number | null, mat: Mat): void => {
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
    g.add(geo, mat, 0, 0, 0, 0, false);
  };
  /** Solid block under a convex outline. */
  const block = (pts: readonly P[], y1: number, y0 = FOOT): void => {
    const w = new Float32Array(pts.flatMap(([u, v]) => { const [x, z] = world(f, u, v); return [x, y0, z, x, y1, z]; })), hull = RAPIER.ColliderDesc.convexHull(w);
    if (hull) colliders.push(physics.createCollider(hull));
  };
  /** Solid under any outline. */
  const blocks = (pts: readonly P[], y1: number): void => { for (const t of ShapeUtils.triangulateShape(pts.map(([u, v]) => new Vector2(u, v)), [])) block(t.map((i) => pts[i!]!), y1); };
  /** Slab with the given outline; uv in metres. */
  const plate = (pts: readonly P[], top: number, h: number, mat: Mat): void => { g.add(new ExtrudeGeometry(new Shape(pts.map(([u, v]) => new Vector2(u, -v))), { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, top - h, 0), mat); };
  /** `line` moved `d` metres towards the water, corners kept sharp. */
  const offset = (line: readonly P[], d: number): P[] => line.map(([u, v], i) => {
    const dir = (a: P, b: P): P => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const p = dir(line[Math.max(0, i - 1)]!, line[Math.max(1, i)]!), q = dir(line[Math.min(line.length - 2, i)]!, line[Math.min(line.length - 1, i + 1)]!), nu = -(p[1] + q[1]), nv = p[0] + q[0], k = d / ((nu * -p[1] + nv * p[0]) || 1);
    return [u + nu * k, v + nv * k];
  });
  /** Flight from `line` down to the water: thick slabs standing out a little over their set-back risers, solid underneath. */
  const flight = (line: readonly P[], back: number, n: number, tread: number, rise: number): void => {
    for (let k = 0; k <= n; k++) {
      const y = TOP - k * rise, d = k * tread, front = offset(line, d), rear = offset(line, k ? d - tread - 0.14 : -back), low = k < n ? y - rise : FOOT;
      plate([...front, ...rear.reverse()], k < n ? y : y - 0.02, 0.17, step); // the last one lies under the floor where there is one
      terrace(offset(line, d - 0.08), [fixed(-0.01), fixed(0)], [y - 0.16], low, riser);
      const solid = offset(line, k ? d - tread - 0.02 : -back);
      for (let i = 0; i + 1 < line.length; i++) block([front[i]!, front[i + 1]!, solid[i + 1]!, solid[i]!], y);
    }
  };
  /** Sloping cheek wall closing a flight at one end of its line, solid down into the lake bed. */
  const cheek = (line: readonly P[], i: number, from: number, flat: number, to: number, low: number): void => {
    const p = line[i]!, n = offset(line, 1)[i]!, du = n[0] - p[0], dv = n[1] - p[1], q = new Shape();
    q.moveTo(from, -0.1); q.lineTo(from, 0.34); q.lineTo(flat, 0.34); q.lineTo(to, low + 0.34); q.lineTo(to, FOOT); q.lineTo(from, FOOT); q.closePath();
    g.add(new ExtrudeGeometry(q, { depth: 0.36, bevelEnabled: false }).translate(0, 0, -0.18), step, p[0], 0, p[1], -Math.atan2(dv, du));
    const w = new Float32Array([-0.18, 0.18].flatMap((s) => ([[from, 0.34], [flat, 0.34], [to, low + 0.34], [to, FOOT], [from, FOOT]] as const).flatMap(([d, y]) => { const [x, z] = world(f, p[0] + du * d - dv * s, p[1] + dv * d + du * s); return [x, y, z]; }))), hull = RAPIER.ColliderDesc.convexHull(w);
    if (hull) colliders.push(physics.createCollider(hull));
  };
  // ---------------------------------------------------------------- West: slab terrace, curved flight, round stage
  // Starts where the footbridge's sunken lawn ends.
  const raw = southShore(), bend = raw.findIndex(([x]) => x < bank.landing[0]), last = shore.findIndex(([u]) => u < 0);
  const cut = ((): P => { const a = raw[bend - 1]!, b = raw[bend]!, x = bank.landing[0] - 0.5; return local(x, a[1] + ((b[1] - a[1]) * (a[0] - x)) / (a[0] - b[0])); })();
  /** Edge of the terrace over the water: straight along the channel, a sharp corner, then a hollow sweep round the stage floor to the lake. */
  const edge: P[] = [[17.2, cut[1] - 1.2], [11, 57.8], [4.8, 58], ...smooth([[4.6, 58.6], [4.1, 62.5], [3.1, 67], [1.2, 71.6], [-1.6, 76], [-5.4, 80.2]], 20)];
  // The corner is one point, not the spline's start beside it.
  edge.splice(2, 2, [4.6, 58]);
  const plants = { orange: std(0xd9622b), grass: std(0x7f9f4a) };
  /** White glazed-brick trough: coping, soil, ixora or grass. */
  const trough = (u0: number, v0: number, u1: number, v1: number, y: number, h: number, kind: 'ixora' | 'grass' | 'green', seed: number): void => {
    g.box(u0, v0, u1, v1, y, y + h - 0.06, brick, true); g.box(u0 - 0.03, v0 - 0.03, u1 + 0.03, v1 + 0.03, y + h - 0.06, y + h, std(0xd9d5c9));
    g.box(u0 + 0.11, v0 + 0.11, u1 - 0.11, v1 - 0.11, y + h, y + h + 0.012, std(0x57442f));
    const n = Math.round((u1 - u0) * (v1 - v0) * 13);
    for (let i = 0; i < n; i++) {
      const u = u0 + 0.22 + rnd(seed + i) * (u1 - u0 - 0.44), v = v0 + 0.22 + rnd(seed + i + 40) * (v1 - v0 - 0.44), r = 0.15 + rnd(seed + i + 80) * 0.12;
      if (kind === 'grass') { for (let k = 0; k < 4; k++) g.add(new CylinderGeometry(0, 0.022, 0.32, 3).rotateZ((rnd(i + k) - 0.5) * 0.9), plants.grass, u + k * 0.05 - 0.1, y + h + 0.15, v + (rnd(i * 3 + k) - 0.5) * 0.14, k, false); continue; }
      g.add(new OctahedronGeometry(r, 1).scale(1.1, 0.95, 1), i % 3 ? M.hedge : M.frond, u, y + h + r * 0.75, v, i, false);
      if (kind === 'ixora') for (let k = 0; k < 4; k++) g.add(new OctahedronGeometry(0.052, 0).scale(1.3, 0.6, 1.3), plants.orange, u + Math.cos(k * 1.7 + i) * r * 0.75, y + h + r * (1.35 + rnd(i + k) * 0.35), v + Math.sin(k * 1.7 + i) * r * 0.75, k, false);
    }
  };
  {
    const n = 8, tread = 0.6, low = TOP - n * WEST_RISE, E = edge.length - 1;
    flight(edge, 0.5, n, tread, WEST_RISE);
    cheek(edge, 0, -0.5, 0.1, n * tread, low); cheek(edge, E, -0.5, 0.1, n * tread, low);
    // The terrace between the old shore and that edge.
    const inland: P[] = [[17.2, cut[1] + 0.8], ...shifted(shore.slice(bend, last + 1), fixed(-0.9)).slice(0, -1), [-0.9, 84.2]];
    plate([...edge.slice(0, E), [-5.4, 80.2], ...[...inland].reverse()], TOP, 0.17, paving); blocks([...edge, ...[...inland].reverse()], TOP);
    terrace([edge[E]!, [-0.9, 84.2]], [fixed(-0.01), fixed(0)], [TOP - 0.02], FOOT, riser);
    g.add(poly([[17.9, 59], [17.9, 66.6], [13, 67.2], [12.4, 74.6], [8, 74.8], [7.2, 80.8], [2.2, 83.4], [-0.9, 84.1], ...inland.slice(0, -1).reverse()], TOP, 1), paving, 0, 0, 0, 0, false);
    // Floor by the water: promenade along the channel, the round stage standing out at the corner, a broad floor in the hollow.
    const B = offset(edge, (n - 1) * tread - 0.1), SU = -8.6, SV = 53, R = 3.3, NV = 49.9;
    const floor: P[] = [[17, B[0]![1]], ...B.slice(1), [-10.4, B[E]![1] + 0.1], [-10.5, 72], [-10.1, 66], [-9.7, 60], [-9.6, 54], [-7, NV], [5, NV], [16.3, NV]];
    plate(floor, low, -FOOT + low, float); blocks(floor, low);
    const ring = Array.from({ length: 20 }, (_, i): P => [SU + Math.cos((i * Math.PI) / 10) * R, SV + Math.sin((i * Math.PI) / 10) * R]);
    g.add(new CylinderGeometry(R, R, low + 0.03 - FOOT, 48), float, SU, (low + 0.03 + FOOT) / 2, SV); block(ring, low + 0.03);
    g.add(new CircleGeometry(R, 56).rotateX(-Math.PI / 2), mosaic, SU, low + 0.045, SV, 0, false);
    g.add(new CircleGeometry(1.5, 56).rotateX(-Math.PI / 2), seal, SU, low + 0.049, SV, 1.01, false); // reads from the steps
    for (let i = 0; i < 6; i++) { // white posts round the water side, grooved near the top
      const a = Math.PI * (0.83 + i * 0.165), u = SU + Math.cos(a) * (R - 0.24), v = SV + Math.sin(a) * (R - 0.24);
      g.add(new CylinderGeometry(0.11, 0.11, 2.6, 14), M.white, u, low + 1.3, v); g.add(new CylinderGeometry(0.17, 0.19, 0.06, 14), M.white, u, low + 0.06, v, 0, false); g.solid(u, v, 0.22, 2.6, 0.22, low);
      for (let k = 0; k < 5; k++) g.add(new TorusGeometry(0.112, 0.009, 5, 14).rotateX(Math.PI / 2), M.steel, u, low + 2.1 + k * 0.08, v, 0, false);
    }
    // Joints: arcs in the hollow, one line along the promenade with cross cuts.
    for (const r of [1.5, 3, 4.1]) g.add(new RingGeometry(r, r + 0.035, 64).rotateX(-Math.PI / 2), joint, -5.6, low + 0.012, 62.4, 0, false);
    const cut2 = (u0: number, v0: number, u1: number, v1: number): void => { g.add(poly([[u0, v0], [u0, v1], [u1, v1], [u1, v0]], low + 0.012, 1), joint, 0, 0, 0, 0, false); };
    cut2(-5, 52, 16.2, 52.03); for (let u = 1; u < 16; u += 3) cut2(u, 50.9, u + 0.03, 53); for (const v of [68, 71.5]) cut2(-10.2, v, -3.6, v + 0.03);
    // Troughs at the water's edge, low and high in turn.
    for (let i = 0; i < 8; i++) { const u = 13.7 - i * 2.35, high = i % 3 === 1; trough(u, NV + 0.08, u + 2.1, NV + (high ? 0.95 : 0.85), low, high ? 0.78 : 0.52, (['grass', 'ixora', 'ixora', 'green'] as const)[i % 4]!, i * 31); }
    for (const [i, v] of [69.4, 71.8, 74.2].entries()) trough(-10.35, v, -9.45, v + 2.1, low, 0.52, i === 1 ? 'ixora' : 'green', 300 + i * 17);
    // Control cabinet and the white box on two posts beside the stage.
    g.box(-5.6, 50.1, -4.7, 50.8, low, low + 1.85, M.white, true); g.box(-5.66, 50.04, -4.64, 50.86, low + 1.85, low + 1.91, M.steel); g.box(-5.17, 50.8, -5.14, 50.81, low + 0.15, low + 1.75, M.steel);
    for (const u of [-5.9, -4]) { g.add(new CylinderGeometry(0.13, 0.13, 2.9, 14), M.white, u, low + 1.45, 51.15); g.solid(u, 51.15, 0.26, 2.9, 0.26, low); }
    g.box(-6.5, 50.2, -3.4, 51.9, low + 2.9, low + 3.95, M.white); g.box(-6.56, 50.14, -3.34, 51.96, low + 3.95, low + 4.03, M.steel);
    // Lamp posts with red banners at the head of the steps.
    const flag = std(0xffffff, { side: DoubleSide, map: canvas(128, 512, (q) => { q.fillStyle = '#b3202c'; q.fillRect(0, 0, 128, 512); q.strokeStyle = '#e9b8a0'; q.lineWidth = 7; for (let i = 0; i < 3; i++) { q.beginPath(); q.moveTo(20 + i * 24, 512); q.bezierCurveTo(130, 380 - i * 30, -20, 250, 90 - i * 10, 60 + i * 30); q.stroke(); } }) });
    for (const [u, v, turn] of [[6.1, 59.4, 0.2], [-1.2, 77.6, -0.8]] as const) {
      g.add(new CylinderGeometry(0.055, 0.085, 5.2, 10), M.steel, u, 2.6, v); g.add(new CylinderGeometry(0.2, 0.24, 0.14, 12), M.plinth, u, 0.12, v); g.solid(u, v, 0.18, 5.2, 0.18);
      for (let k = 0; k < 3; k++) { const a = k * 2.094 + turn; g.add(new SphereGeometry(0.17, 14, 10), M.white, u + Math.cos(a) * 0.3, 5.3, v + Math.sin(a) * 0.3, 0, false); g.add(new BoxGeometry(0.3, 0.035, 0.035).translate(0.15, 0, 0), M.steel, u, 5.14, v, -a, false); }
      for (const s of [-1, 1]) { g.add(new PlaneGeometry(0.42, 1.7).translate(s * 0.31, 0, 0), flag, u, 3.55, v, turn, false); for (const y of [2.7, 4.4]) g.add(new BoxGeometry(0.5, 0.025, 0.025).translate(s * 0.27, 0, 0), M.steel, u, y, v, turn, false); }
    }
    // South end: brick trough with ixora and the white rails above the water.
    trough(0.4, 81.6, 3, 82.5, TOP, 0.72, 'ixora', 500); trough(-3.4, 79.6, -1.6, 80.5, TOP, 0.72, 'ixora', 540);
    {
      const p: P = [-5.1, 80.5], q: P = [-1.1, 84], l = Math.hypot(q[0] - p[0], q[1] - p[1]), turn = -Math.atan2(q[1] - p[1], q[0] - p[0]), c: P = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      for (const y of [0.35, 0.65, 0.95]) g.add(new BoxGeometry(l, 0.09, 0.05), M.white, c[0], TOP + y, c[1], turn);
      for (let i = 0; i <= 4; i++) g.add(new BoxGeometry(0.09, 1.05, 0.09), M.white, p[0] + ((q[0] - p[0]) * i) / 4, TOP + 0.52, p[1] + ((q[1] - p[1]) * i) / 4, turn);
      g.solid(c[0], c[1], l, 1.1, 0.12, TOP, turn);
    }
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
    const us = [69, 66.6, ...shore.filter(([u]) => u < 66 && u > 39.6).map(([u]) => u), 39.4], line = us.map(point), n = 7, D0 = 0.45, tread = 0.38, low = TOP - n * NORTH_RISE, top = offset(line, D0);
    flight(top, D0 + 0.9, n, tread, NORTH_RISE);
    cheek(line, 0, -0.9, D0, D0 + n * tread, low); cheek(line, line.length - 1, -0.9, D0, D0 + n * tread, low);
    g.add(poly([...shifted(line, fixed(-0.85)), [39.4, 49.5], [64.6, 49.5], [67, 51.4], [69, 51.4]], 0.05, 1), walk, 0, 0, 0, 0, false);
    g.box(45.2, 49.3, 64.6, 49.48, 0, 0.36, brick, true); // west of it: the timber deck (cafeteriaCorner.ts)
    for (let i = 0; i < 92; i++) { const u = 45.5 + (i * 18.8) / 92; g.add(new OctahedronGeometry(0.34 + rnd(i) * 0.2, 1).scale(1, 0.95, 0.85), i % 5 ? M.hedge : M.frond, u, 0.28 + rnd(i + 9) * 0.24, 49.9 + (rnd(i + 4) - 0.5) * 0.3, i, false); }
    g.solid(54.9, 49.95, 19.4, 0.9, 0.8);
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
  terrace(path, [fixed(-3.5), fixed(-1.5)], [0.06], null, walk);
  for (const d of [-3.6, -1.5]) terrace(path, [fixed(d), fixed(d + 0.1)], [0.085], 0, M.plinth);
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
  const east = shore.filter(([u]) => u > 69.5), stop = shore.find(([u]) => u < 69.5)!, from = east[east.length - 1]!, t = (from[0] - 69.6) / (from[0] - stop[0]);
  const eastLine: P[] = Array.from({ length: 12 }, (_, i) => { const k = (i / 11) * t; return [from[0] + (stop[0] - from[0]) * k, from[1] + (stop[1] - from[1]) * k]; });
  lilies(eastLine, 7001, -1, 2); boulders(eastLine, 50);
  return { brick, float };
}
