import { BufferGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, OctahedronGeometry, PlaneGeometry, Shape, SphereGeometry, type MeshStandardMaterial } from 'three';
import { rnd, type P } from './groundMesh';
import type { quarterParts } from './quarterParts';
import type { Frame, StoneKit } from './stoneKit';

/**
 * 校園西北角的房子（使用者 2026-12-27：照學校官方地圖、Google 街景與俯視圖重做）：學人宿舍四排紅瓦連棟、四棟七層公寓、
 * 誠敬幼兒園、四維路警衛室、北邊的小瓦房、潔綠創新園區、招待所。位置與四周在 staffQuarter.ts。
 *
 * HOMES: u along the terraces (roughly east), v toward 龍潭路, metres; the origin is the north-west corner of the first terrace.
 */
export const HOMES: Frame = { o: [-386.4, -308.3], c: 0.9839, s: 0.1786 };
type Site = ReturnType<StoneKit['site']>;
type Mat = MeshStandardMaterial;
type Face = 'n' | 's' | 'e' | 'w';

/** Terraces: OSM id, u0, u1, north and south edge of house and garden, houses. */
export const TERRACES: readonly (readonly [id: number, u0: number, u1: number, v0: number, v1: number, n: number])[] = [
  [296668589, 1, 72.6, 0, 15.9, 8], [296668587, 1.2, 66.6, 22.8, 41.2, 7], [296668588, 1.6, 68, 47.9, 63.8, 7], [296668590, 1.2, 74.4, 69.8, 85.4, 8],
];
const DEEP = 9.2, stagger = (i: number): number => [0, 0.9, 0.3, 1.3][i % 4]!;
/** Seven-storey blocks: OSM id, north-west and north-east corner (world), metres moved north (the lane runs along the south side), flat roof colour. */
const BLOCKS: readonly (readonly [id: number, nw: P, ne: P, north: number, roof: number])[] = [
  [296668610, [-411.3, -177], [-380.4, -181], 2, 0x5f86a6], [296668611, [-386.4, -148.2], [-356.8, -152.9], 4.2, 0x6f9a78],
  [296668606, [-423.8, -142.1], [-397.1, -145.6], 0, 0xb9b9b2], [296668607, [-422.6, -112.5], [-395.4, -115.4], 4.2, 0xa8a8a0],
];
export const BLOCK_DEEP = 10.8;
export const blocks = BLOCKS.map(([id, a, b, north, roof]) => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), c = (b[0] - a[0]) / l, s = -(b[1] - a[1]) / l;
  return { id, l, roof, frame: { o: [a[0] - north * s, a[1] - north * c], c, s } satisfies Frame as Frame };
});
/** Single-storey houses under the trees, outlines in HOMES. */
export const PRESCHOOL: readonly P[] = [[-36, 47], [-14, 47], [-14, 83.5], [-25, 83.5], [-25, 61], [-36, 61]];
export const GUARD = [-56.4, 77, -49.6, 86] as const;
/** The hut beside the lane from the ring road (街景). */
export const LANE_HUT = [88.5, 221.6, 92.1, 227.1] as const;
export const COTTAGE: readonly P[] = [[-28, 3], [-19, 3], [-19, 10], [-15, 14], [-15, 22], [-30, 22], [-30, 14], [-28, 10]];
export const CARPORTS: readonly P[] = [[-80, -60.4], [-58, -38.4]];
export const CARPORT_V = [240.4, 246.8] as const;

export function createStaffHomes(kit: StoneKit, parts: ReturnType<typeof quarterParts>): void {
  const { site, M, std, canvas } = kit, { words } = parts;
  const g = site(HOMES, '學人宿舍');
  const stained = (base: string, ink: string, n: number): Mat => std(0xffffff, { map: canvas(256, 256, (q) => {
    q.fillStyle = base; q.fillRect(0, 0, 256, 256);
    for (let i = 0; i < n; i++) { const k = rnd(i); q.fillStyle = `rgba(${ink},${0.01 + k * 0.028})`; q.fillRect(rnd(i + 300) * 256, rnd(i + 700) * 256, 3 + k * 16, 10 + k * 60); }
  }, [1 / 6, 1 / 6]) });
  const plaster = stained('#ebe8df', '92,88,76', 160), stucco = stained('#dfe0db', '84,88,86', 260), grey = stained('#b4b2ab', '60,60,56', 320), concrete = std(0xb0afa8, { side: DoubleSide }), rim = std(0xf0eee8);
  /** Clay tiles, 1.2 m per image: x runs down the slope (courses), y along the eaves (ribs). */
  const tiles = (r: number, gr: number, b: number): Mat => std(0xffffff, { roughness: 0.95, map: canvas(256, 256, (q) => {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) {
      const k = 0.78 + rnd(x * 7.7 + y * 3.1 + r) * 0.36, l = q.createLinearGradient(0, y * 32, 0, y * 32 + 32);
      for (const [at, m] of [[0, 0.55], [0.3, 1.08], [0.6, 0.95], [1, 0.5]] as const) l.addColorStop(at, `rgb(${Math.min(255, r * k * m)},${gr * k * m},${b * k * m})`);
      q.fillStyle = l; q.fillRect(x * 64, y * 32, 64, 32); q.fillStyle = 'rgba(40,22,18,0.45)'; q.fillRect(x * 64, y * 32, 5, 32);
    }
  }, [1 / 1.2, 1 / 1.2]) });
  const clay = tiles(158, 104, 84), brown = tiles(132, 94, 78), slate = tiles(98, 88, 82);
  const lattice = std(0xffffff, { map: canvas(64, 64, (q) => { q.fillStyle = '#4f2c24'; q.fillRect(0, 0, 64, 64); q.fillStyle = '#a8644f'; for (let i = -64; i < 128; i += 16) { q.save(); q.translate(i, 0); q.rotate(Math.PI / 4); q.fillRect(0, -90, 5, 200); q.restore(); q.save(); q.translate(i, 64); q.rotate(-Math.PI / 4); q.fillRect(0, -110, 5, 200); q.restore(); } }, [1.4, 1.4]) });
  const wood = std(0x6e5140, { roughness: 0.6 }), brick = std(0x9a5648), pane = std(0x4a5a60, { roughness: 0.2, metalness: 0.3 }), black = std(0x1c1f21, { roughness: 0.5 }), green = std(0x4d8a63), pot = [M.hedge, M.frond];

  // ---------------------------------------------------------------- Builders
  const OUT = { n: -1, s: 1, w: -1, e: 1 } as const;
  /** Box on a wall facing `f` whose face is at `line`: p along the wall, o metres out of it. */
  const bar = (b: Site, f: Face, line: number, p0: number, p1: number, y0: number, y1: number, o0: number, o1: number, m: Mat, collide = false): void => {
    const a = line + OUT[f] * o0, c = line + OUT[f] * o1, lo = Math.min(a, c), hi = Math.max(a, c);
    if (f === 'w' || f === 'e') b.box(lo, p0, hi, p1, y0, y1, m, collide); else b.box(p0, lo, p1, hi, y0, y1, m, collide);
  };
  /** Window: frame plate, `n` panes, a sill; `grille` for the bars over ground-floor ones. */
  const win = (b: Site, f: Face, line: number, p: number, y: number, w: number, h: number, o: { n?: number; frame?: Mat; grille?: boolean; sill?: boolean } = {}): void => {
    const n = o.n ?? 2, d = w / n;
    bar(b, f, line, p - w / 2 - 0.07, p + w / 2 + 0.07, y - 0.07, y + h + 0.07, -0.02, 0.05, o.frame ?? rim);
    for (let i = 0; i < n; i++) bar(b, f, line, p - w / 2 + i * d + 0.03, p - w / 2 + (i + 1) * d - 0.03, y, y + h, 0.03, 0.075, pane);
    if (o.sill !== false) bar(b, f, line, p - w / 2 - 0.12, p + w / 2 + 0.12, y - 0.16, y - 0.07, 0, 0.16, o.frame ?? rim);
    if (o.grille) { for (let i = 0, k = Math.round(w / 0.16); i <= k; i++) { const c = p - w / 2 + (i * w) / k; bar(b, f, line, c - 0.01, c + 0.01, y, y + h, 0.2, 0.22, black); } for (const q of [0.05, 0.5, 0.95]) bar(b, f, line, p - w / 2, p + w / 2, y + h * q - 0.012, y + h * q + 0.012, 0.19, 0.23, black); }
  };
  const cooler = (b: Site, f: Face, line: number, p: number, y: number): void => { bar(b, f, line, p - 0.42, p + 0.42, y, y + 0.62, 0.05, 0.42, M.white); bar(b, f, line, p - 0.3, p + 0.14, y + 0.09, y + 0.53, 0.42, 0.43, M.dark); };
  /** Solid with a cross-section drawn in (across, y), run along u or v. */
  const prism = (b: Site, along: 'u' | 'v', from: number, to: number, pts: readonly P[], m: Mat): void => {
    const q = new Shape(), k = along === 'u' ? -1 : 1;
    pts.forEach(([x, y], i) => (i ? q.lineTo(k * x, y) : q.moveTo(k * x, y))); q.closePath();
    const geo = new ExtrudeGeometry(q, { depth: to - from, bevelEnabled: false });
    if (along === 'u') b.add(geo.rotateY(Math.PI / 2), m, from, 0, 0); else b.add(geo, m, 0, 0, from);
  };
  const slab = (b: Site, along: 'u' | 'v', from: number, to: number, [x0, y0]: P, [x1, y1]: P, m: Mat, t = 0.17): void => prism(b, along, from, to, [[x0, y0], [x1, y1], [x1, y1 + t], [x0, y0 + t]], m);
  /** House under one even gable. */
  const gable = (b: Site, along: 'u' | 'v', from: number, to: number, a0: number, a1: number, eave: number, ridge: number, wall: Mat, roof: Mat, over = 0.7, base = 0): void => {
    const c = (a0 + a1) / 2, k = (ridge - eave) / (c - a0);
    if (base < eave) {
      prism(b, along, from, to, [[a0, base], [a0, eave], [c, ridge], [a1, eave], [a1, base]], wall);
      if (along === 'u') b.solid((from + to) / 2, c, to - from, ridge - base, a1 - a0, base); else b.solid(c, (from + to) / 2, a1 - a0, ridge - base, to - from, base);
    }
    slab(b, along, from - over * 0.6, to + over * 0.6, [a0 - over, eave - over * k], [c, ridge], roof); slab(b, along, from - over * 0.6, to + over * 0.6, [a1 + over, eave - over * k], [c, ridge], roof);
    if (along === 'u') b.box(from - over * 0.6, c - 0.14, to + over * 0.6, c + 0.14, ridge + 0.08, ridge + 0.27, roof); else b.box(c - 0.14, from - over * 0.6, c + 0.14, to + over * 0.6, ridge + 0.08, ridge + 0.27, roof);
  };
  const pole = (b: Site, u: number, v: number, h: number, w: number, m: Mat, y = 0): void => b.box(u - w / 2, v - w / 2, u + w / 2, v + w / 2, y, y + h, m, true);
  const bush = (u: number, v: number, s: number, i: number, y = 0.3): void => { g.add(new OctahedronGeometry(s, 1).scale(1, 0.85, 1), pot[i % 2]!, u, y, v, i, false); };

  // ================================================================ 學人宿舍: two storeys, each house set back and raised a little differently
  for (const [id, u0, u1, v0, v1, n] of TERRACES) {
    const w = (u1 - u0) / n;
    for (let i = 0; i < n; i++) {
      const j = i + (id % 3), a = u0 + i * w, c = a + w, b0 = v0 + 1.8 + stagger(j), b1 = b0 + DEEP, m = b0 + 3.9, eave = 5.6 + [0, 0.5, 0.15, 0.65][(j + 1) % 4]!;
      const body: readonly P[] = [[b0, 0], [b0, eave], [m, eave + 1.75], [m, eave + 2.75], [b1, eave + 0.1], [b1, 0]];
      prism(g, 'u', a, c, body, plaster); g.solid((a + c) / 2, (b0 + b1) / 2, w, eave + 1.6, DEEP);
      const l = i ? a + 0.13 : a - 0.45, r = i < n - 1 ? c - 0.13 : c + 0.45;
      slab(g, 'u', l, r, [b0 - 0.6, eave - 0.27], [m, eave + 1.75], clay); slab(g, 'u', l, r, [b1 + 0.65, eave - 0.22], [m - 0.4, eave + 2.95], clay);
      if (i) prism(g, 'u', a - 0.13, a + 0.13, [[b0 - 0.35, 0], [b0 - 0.35, eave + 0.15], [m, eave + 2.1], [m, eave + 3.1], [b1 + 0.3, eave + 0.3], [b1 + 0.3, 0]], rim); // party wall
      win(g, 'n', m, (a + c) / 2, eave + 2.08, w * 0.5, 0.42, { n: 4, sill: false }); // clerestory
      // Kitchen lean-to under dark tiles, upstairs windows.
      g.box(a + 0.7, b0 - 1.6, c - 2.2, b0, 0, 2.35, plaster, true); slab(g, 'u', a + 0.45, c - 1.95, [b0 - 1.95, 2.3], [b0, 2.95], slate, 0.12);
      win(g, 'n', b0 - 1.6, a + 2.4, 1.1, 1.3, 0.8, { grille: true }); bar(g, 'n', b0, c - 1.7, c - 0.8, 0, 2.05, 0, 0.06, wood);
      for (const p of [a + w * 0.28, a + w * 0.72]) win(g, 'n', b0, p, 3.75, 1.3, 1.05); cooler(g, 'n', b0, a + w * 0.5, 3.7);
      // Garden side: door under a tiled hood, grilled window, balcony box with a solid parapet.
      bar(g, 's', b1, a + 1.1, a + 2.15, 0, 2.15, 0, 0.07, wood); slab(g, 'u', a + 0.6, a + 2.7, [b1 + 1.15, 2.4], [b1, 2.8], clay, 0.12);
      win(g, 's', b1, a + w * 0.63, 0.75, 2.7, 1.45, { n: 4, grille: true }); win(g, 's', b1, a + 1.6, 3.85, 1, 1.15);
      const p0 = a + w * 0.36, p1 = c - 0.55;
      bar(g, 's', b1, p0, p1, 2.88, 3.06, 0, 1.35, rim, true); bar(g, 's', b1, p0, p1, 3.06, 4.02, 1.22, 1.35, rim, true); for (const q of [p0, p1 - 0.13]) bar(g, 's', b1, q, q + 0.13, 3.06, 4.02, 0, 1.22, rim);
      win(g, 's', b1, (p0 + p1) / 2, 3.12, 2.5, 2.05, { n: 3, sill: false }); cooler(g, 's', b1, p1 - 0.6, 3.1);
      if (j % 3 === 0) { g.add(new CylinderGeometry(0.5, 0.5, 1.1, 14), M.steel, a + w * 0.3, eave + 2.3, m - 1); }
      // Front garden: low wall, stepping path, shrubs.
      g.box(a + 2.4, v1 - 0.16, c, v1, 0, 0.6, grey, true); if (i) g.box(a - 0.06, b1 + 0.3, a + 0.06, v1, 0, 0.6, grey);
      for (let q = b1 + 0.4; q < v1 - 0.3; q += 0.75) g.box(a + 1.2, q, a + 2.05, q + 0.5, 0, 0.05, rim);
      for (let k = 0; k < 7; k++) bush(a + 3 + rnd(k + j * 9) * (w - 3.4), b1 + 0.7 + rnd(k * 3 + j) * Math.max(0.4, v1 - b1 - 1.4), 0.35 + rnd(k + j) * 0.4, k + j);
      // Gable ends: the east one with its long balcony (街景), the west one plain.
      for (const [f, line, on] of [['w', a, i === 0], ['e', c, i === n - 1]] as const) {
        if (!on) continue;
        win(g, f, line, m + 2.6, 0.8, 3, 1.4, { n: 4, grille: true }); win(g, f, line, b0 + 1.9, 0.9, 0.9, 1.2);
        if (f === 'w') { win(g, f, line, m + 2.6, 3.8, 1.5, 1.2); win(g, f, line, b0 + 1.9, 3.8, 0.9, 1.1); continue; }
        bar(g, f, line, m - 0.2, b1 - 0.5, 2.9, 3.08, 0, 1.3, rim, true); bar(g, f, line, m - 0.2, b1 - 0.5, 3.08, 4.15, 1.17, 1.3, rim, true); for (const q of [m - 0.2, b1 - 0.63]) bar(g, f, line, q, q + 0.13, 3.08, 4.15, 0, 1.17, rim);
        win(g, f, line, m + 1.6, 3.12, 1.7, 2.05, { sill: false }); win(g, f, line, b0 + 1.9, 3.8, 0.9, 1.2);
      }
    }
  }

  // ================================================================ Seven-storey blocks: grey with paler bands, pink ground floor
  const FH = 3.05, N = 7, TOP = FH * N;
  const banded = std(0xffffff, { map: canvas(256, 256, (q) => {
    q.fillStyle = '#a7a7a1'; q.fillRect(0, 0, 256, 256); q.fillStyle = '#c0c0b9'; q.fillRect(0, 190, 256, 66); // image foot = floor level
    q.fillStyle = 'rgba(66,66,62,0.35)'; q.fillRect(0, 189, 256, 2); q.fillRect(0, 254, 256, 2);
    for (let i = 0; i < 200; i++) { const k = rnd(i + 3); q.fillStyle = `rgba(58,58,54,${0.02 + k * 0.05})`; q.fillRect(rnd(i + 40) * 256, rnd(i + 90) * 256, 2 + k * 8, 10 + k * 50); }
  }, [1 / 6, 1 / FH]) });
  const pink = std(0xffffff, { roughness: 0.6, map: canvas(128, 128, (q) => { q.fillStyle = '#8e7a73'; q.fillRect(0, 0, 128, 128); for (let i = 0; i < 64; i++) { const k = rnd(i + 60) * 16; q.fillStyle = `rgb(${172 + k},${142 + k},${132 + k})`; q.fillRect((i % 8) * 16 + 1, (i >> 3) * 16 + 1, 14, 14); } }, [1, 1]) });
  blocks.forEach(({ id, l, roof, frame }, bi) => {
    const b = site(frame, `教職員公寓${id}`), cover = std(roof), D = 9.7, w = l / 3;
    for (let k = 0; k < 3; k++) {
      const a = k * w, c = a + w, v0 = [0, 1.1, 0.35][(k + bi) % 3]!, v1 = v0 + D, top = TOP + [0, 0.06, 0.03][k]!, mid = (a + c) / 2, s = bi * 31 + k * 7;
      b.box(a, v0, c, v1, FH, top, banded, true); b.box(a - (k ? 0 : 0.05), v0 - 0.05, c + (k === 2 ? 0.05 : 0), v1 + 0.05, 0, FH, pink, true);
      b.box(a + 0.2, v0 + 0.2, c - 0.2, v1 - 0.2, top, top + 0.06, k === 1 ? M.roof : cover);
      for (const [x0, z0, x1, z1] of [[a, v0, c, v0 + 0.2], [a, v1 - 0.2, c, v1], [a, v0, a + 0.2, v1], [c - 0.2, v0, c, v1]] as const) b.box(x0, z0, x1, z1, top, top + 0.95, grey);
      // Stair head under brown tiles, water tanks.
      gable(b, 'v', v0 + 2.4, v1 - 1.4, mid - 2.3, mid + 2.3, top + 2.5, top + 3.7, grey, brown, 0.6, top); win(b, 's', v1 - 1.4, mid, top + 1.1, 1.2, 1);
      b.add(new CylinderGeometry(0.75, 0.75, 1.5, 18), M.steel, a + 1.5, top + 1.1, v0 + 2); b.add(new CylinderGeometry(0.75, 0.75, 1.5, 18), M.steel, a + 1.5, top + 1.1, v0 + 3.9);
      const round = a + 2.15, square = c - 1.95, R = 1.55;
      for (let f = 0; f < N; f++) {
        const y = f * FH, face = f ? v1 : v1 + 0.05, back = f ? v0 : v0 - 0.05;
        for (const p of [round, square]) win(b, 's', face, p, y + (f ? 0.12 : 0.75), 2.2, f ? 2.15 : 1.5, { n: 2, sill: false, grille: !f });
        if (f) {
          // Rounded balcony with a solid parapet; square one with half parapet and steel rail.
          b.add(new CylinderGeometry(R, R, 0.16, 16, 1, false, -Math.PI / 2, Math.PI), concrete, round, y, v1); b.add(new CylinderGeometry(R, R - 0.12, 0.92, 16, 1, true, -Math.PI / 2, Math.PI), concrete, round, y + 0.54, v1);
          b.add(new CylinderGeometry(R - 0.12, R - 0.16, 0.9, 16, 1, true, -Math.PI / 2, Math.PI), grey, round, y + 0.53, v1, 0, false);
          bar(b, 's', v1, square - 1.55, square + 1.55, y - 0.12, y + 0.06, 0, 1.25, concrete); bar(b, 's', v1, square - 1.55, square + 1.55, y + 0.06, y + 0.55, 1.13, 1.25, concrete);
          for (const q of [square - 1.55, square + 1.45]) bar(b, 's', v1, q, q + 0.1, y + 0.06, y + 1.05, 0, 1.2, concrete);
          for (const q of [0.75, 1]) bar(b, 's', v1, square - 1.5, square + 1.5, y + q, y + q + 0.05, 1.16, 1.21, M.steel);
          win(b, 's', v1, mid, y + 1, 1.15, 1.25); if (rnd(s + f * 3) > 0.4) cooler(b, 's', v1, mid + 0.95, y + 0.3);
          for (const [p, o] of [[round, 1.25], [square, 1.15]] as const) if (rnd(s + f * 5 + p) > 0.5) b.add(new OctahedronGeometry(0.3 + rnd(f + p) * 0.18, 1), pot[f % 2]!, p + rnd(f * 3 + s) - 0.5, y + 1.08, v1 + o, f, false);
        }
        for (const p of [a + 1.7, mid + 1.5, c - 1.5]) { win(b, 'n', back, p, y + 1, 1.35, 1.25, { grille: !f }); if (f && rnd(p + f * 7 + s) > 0.55) cooler(b, 'n', back, p - 0.1, y + 0.16); }
        win(b, 'n', back, mid - 0.6, y + 1.5, 0.5, 1.1, { n: 1 }); // stair slits
      }
      // Hoods: a half barrel over the rounded stack, a flat slab over the square one.
      b.add(new CylinderGeometry(R + 0.1, R + 0.1, 1.75, 16, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2), concrete, round, TOP - 0.25, v1 + 0.86); bar(b, 's', v1, square - 1.7, square + 1.7, TOP - 0.3, TOP, 0, 1.4, concrete);
      for (const p of [round + 1.75, square - 1.85]) bar(b, 's', v1, p - 0.14, p + 0.14, FH, TOP, 0, 0.18, concrete);
      // Porch: red tiles on a white truss, terracotta lattice either side.
      const e = v1 + 0.05, P0 = 1.45;
      bar(b, 's', e, mid - 0.75, mid + 0.75, 0, 2.3, 0, 0.06, black); for (const q of [-1.25, 1.25]) { pole(b, mid + q, e + P0 - 0.12, 2.5, 0.24, rim); bar(b, 's', e, mid + q - 0.05, mid + q + 0.05, 0.1, 2.3, 0.1, P0 - 0.25, lattice); }
      bar(b, 's', e, mid - 1.4, mid + 1.4, 2.5, 2.68, 0, P0, rim); gable(b, 'v', e, e + P0, mid - 1.4, mid + 1.4, 2.7, 3.7, rim, clay, 0.35, 9);
      for (const q of [-1, 1]) prism(b, 'v', e + P0 - 0.12, e + P0, [[mid + q * 1.4, 2.7], [mid, 3.66], [mid, 3.5], [mid + q * 1.15, 2.7]], rim); b.box(mid - 0.05, e + P0 - 0.12, mid + 0.05, e + P0, 2.68, 3.6, rim);
    }
    // End walls: one column of windows, pilaster strips.
    for (const [f, line, v0] of [['w', 0, [0, 1.1, 0.35][bi % 3]!], ['e', l, [0, 1.1, 0.35][(2 + bi) % 3]!]] as const) for (let q = 0; q < N; q++) { win(b, f, q ? line : line + OUT[f] * 0.05, v0 + 2.6, q * FH + 1, 1.1, 1.25); if (q) win(b, f, line, v0 + 7.4, q * FH + 1.3, 0.6, 0.8, { n: 1 }); }
  });

  // ================================================================ 誠敬幼兒園: hall behind a parapet, tiled veranda, wing to the south
  {
    g.box(-36, 47, -32.4, 61, 0, 5.3, stucco, true); g.box(-36.15, 46.85, -32.25, 61.15, 5.3, 5.48, grey);
    for (const v of [50, 54, 58]) { bar(g, 'w', -36, v - 1.6, v + 1.6, 4.2, 4.72, 0, 0.05, brick); for (let q = -1.4; q < 1.6; q += 0.35) bar(g, 'w', -36, v + q, v + q + 0.06, 4.2, 4.72, 0.05, 0.08, grey); }
    gable(g, 'u', -32.4, -14, 47, 61, 3.4, 5.1, stucco, clay, 0.8); gable(g, 'v', 61, 83.5, -25, -14, 3.4, 5, stucco, clay, 0.8);
    slab(g, 'v', 45.6, 62.4, [-40.3, 2.75], [-36, 3.95], clay); g.box(-40.1, 45.8, -39.9, 62.2, 2.6, 2.78, rim);
    for (const v of [46, 50.1, 54, 57.9, 62]) { pole(g, -39.9, v, 2.7, 0.3, stucco); g.box(-40.08, v - 0.18, -39.72, v + 0.18, 0, 1.1, green); }
    g.box(-40.3, 45.6, -36, 62.4, 0, 0.12, grey); // veranda floor
    for (const v of [49.2, 58.8]) win(g, 'w', -36, v, 0.7, 2.8, 1.7, { n: 4 }); win(g, 'w', -36, 54, 0.14, 3.4, 2.35, { n: 4, sill: false });
    const awning = std(0xffffff, { side: DoubleSide, map: canvas(64, 16, (q) => { q.fillStyle = '#f3f4f2'; q.fillRect(0, 0, 64, 16); q.fillStyle = '#7e97ad'; q.fillRect(0, 0, 24, 16); }, [12, 1]) });
    g.add(new PlaneGeometry(9.5, 1.9).rotateX(-1.25).rotateY(-Math.PI / 2), awning, -41.1, 2.35, 54);
    g.add(new PlaneGeometry(3.6, 0.42), words(3.6, 0.42, [['誠敬幼兒園', 0.8, 0.52]], '#3b2d24'), -36.17, 5.02, 54, -Math.PI / 2, false);
    for (const u of [-29, -24, -19]) win(g, 'n', 47, u, 0.9, 2.6, 1.6, { n: 4 }); for (const v of [51, 57]) win(g, 'e', -14, v, 0.9, 2, 1.6);
    for (const v of [65, 69.5, 74, 78.5]) { win(g, 'w', -25, v, 0.8, 2.6, 1.7, { n: 4 }); win(g, 'e', -14, v, 1, 2.2, 1.4); } win(g, 's', 83.5, -21.5, 0.9, 1.8, 1.5); bar(g, 's', 83.5, -18.6, -17.4, 0, 2.2, 0, 0.07, wood);
    // White canopy along the hall's south side.
    g.box(-35.6, 62.2, -26, 65, 2.75, 2.85, M.white); for (const u of [-35.3, -30.8, -26.3]) for (const v of [62.4, 64.8]) pole(g, u, v, 2.75, 0.1, M.white);
    // Playground: climbing tower with two slides, spring riders, tunnel; rubber mats under them.
    const red = std(0xd8443a, { roughness: 0.5 }), yellow = std(0xf0b92c, { roughness: 0.5 }), blue = std(0x3b74c4, { roughness: 0.5 }), violet = std(0x7a56b0, { roughness: 0.5 }), matA = std(0x4f8f66), matB = std(0xc2664c);
    g.box(-50, 46.5, -42.4, 53, 0, 0.11, matA); g.box(-50, 53, -42.4, 60.5, 0, 0.11, matB);
    for (const [u, v] of [[-48, 48], [-46, 48], [-48, 50], [-46, 50]] as const) pole(g, u, v, 2.9, 0.12, violet);
    g.box(-48, 48, -46, 50, 1.2, 1.32, yellow, true); for (const v of [48, 50]) g.box(-48, v - 0.03, -46, v + 0.03, 1.32, 1.95, red); g.add(new CylinderGeometry(0.05, 1.7, 0.9, 4).rotateY(Math.PI / 4), blue, -47, 3.3, 49);
    slab(g, 'v', 48.6, 49.4, [-45.9, 1.2], [-43.4, 0.15], red, 0.08); for (const v of [48.6, 49.35]) slab(g, 'v', v, v + 0.06, [-45.9, 1.28], [-43.4, 0.23], red, 0.2); g.solid(-44.6, 49, 2.6, 0.7, 0.9);
    for (let i = 0; i < 4; i++) g.box(-49.2 + i * 0.3, 48.7, -48.9 + i * 0.3, 49.5, 0, 0.3 * (i + 1), blue, true);
    [red, yellow, blue].forEach((m, i) => { const v = 54.6 + i * 1.9; g.add(new CylinderGeometry(0.11, 0.13, 0.45, 10), M.steel, -44.4, 0.25, v); g.add(new SphereGeometry(0.36, 14, 10).scale(1.4, 0.8, 0.7), m, -44.4, 0.7, v); g.add(new SphereGeometry(0.2, 12, 8), m, -44.9, 1.05, v); g.solid(-44.5, v, 1, 1.1, 0.5); });
    for (const [i, m] of [yellow, green, yellow].entries()) g.add(new CylinderGeometry(0.62, 0.62, 0.9, 18, 1, true).rotateZ(Math.PI / 2), std(m.color.getHex(), { side: DoubleSide }), -48.6 + i * 0.9, 0.62, 58); g.solid(-47.7, 58, 2.7, 1.2, 1.2);
  }

  // ================================================================ 四維路警衛室: grey, tiled gable towards the gate
  {
    const [u0, v0, u1, v1] = GUARD;
    gable(g, 'v', v0, v1, u0, u1, 3, 4.6, grey, brown, 0.6); prism(g, 'v', v1, v1 + 0.06, [[u0 + 0.6, 3.1], [(u0 + u1) / 2, 4.35], [u1 - 0.6, 3.1]], stucco);
    win(g, 's', v1, u0 + 1.9, 1, 1.9, 1.35); bar(g, 's', v1, u1 - 2, u1 - 1, 0, 2.15, 0, 0.07, wood); win(g, 'e', u1, v1 - 2, 1, 2.2, 1.35, { n: 3 }); win(g, 'e', u1, v0 + 2.2, 1, 1.4, 1.2); win(g, 'w', u0, v1 - 2.4, 1, 1.3, 1.3); win(g, 'w', u0, v0 + 2.4, 1, 2, 1.3);
    cooler(g, 'e', u1, v0 + 4.4, 0.4); g.box(u1 - 2.2, v1, u1 - 0.8, v1 + 0.8, 0, 0.14, grey);
  }

  // ================================================================ Hut at the east entrance: pale plaster over a grey base, windows round the corner to the lane, hipped clay roof
  {
    const [u0, v0, u1, v1] = LANE_HUT, dado = std(0x9b958b), H = 2.75, o = 0.5, top = H + 1.05, c = (u0 + u1) / 2, r = (u1 - u0) / 2;
    g.box(u0, v0, u1, v1, 0, H, plaster, true); g.box(u0 - 0.03, v0 - 0.03, u1 + 0.03, v1 + 0.03, 0, 0.75, dado); g.box(u0 - o, v0 - o, u1 + o, v1 + o, H, H + 0.13, rim);
    /** One slope of the roof: eaves a–b, ridge c–d (the same point on the short sides), tiles running down. */
    const slope = (pts: readonly (readonly [number, number, number])[]): void => {
      const [a, b] = pts as [readonly [number, number, number], readonly [number, number, number]], l = Math.hypot(b[0] - a[0], b[2] - a[2]), e = [(b[0] - a[0]) / l, (b[2] - a[2]) / l] as const, pos: number[] = [], uv: number[] = [];
      for (const t of pts.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) { const p = pts[t]!, x = p[0] - a[0], z = p[2] - a[2], s = x * e[0] + z * e[1]; pos.push(...p); uv.push(Math.hypot(x - e[0] * s, z - e[1] * s, p[1] - a[1]), s); }
      const geo = new BufferGeometry(); geo.setAttribute('position', new Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new Float32BufferAttribute(uv, 2)); geo.computeVertexNormals(); g.add(geo, clay, 0, 0, 0);
    };
    const y = H + 0.13, a0 = u0 - o, a1 = u1 + o, b0 = v0 - o, b1 = v1 + o, r0 = v0 + r - 0.2, r1 = v1 - r + 0.2;
    slope([[a1, y, b1], [a1, y, b0], [c, top, r0], [c, top, r1]]); slope([[a0, y, b0], [a0, y, b1], [c, top, r1], [c, top, r0]]); slope([[a0, y, b1], [a1, y, b1], [c, top, r1]]); slope([[a1, y, b0], [a0, y, b0], [c, top, r0]]);
    g.box(c - 0.12, r0, c + 0.12, r1, top - 0.05, top + 0.12, clay);
    win(g, 'e', u1, v1 - 1.25, 0.95, 1.6, 1.35, { n: 2, frame: black }); win(g, 's', v1, u1 - 1.15, 0.95, 1.5, 1.35, { n: 2, frame: black }); bar(g, 's', v1, u0 + 0.35, u0 + 1.25, 0, 2.1, 0, 0.07, black); win(g, 'n', v0, c, 1.3, 1.2, 0.8);
    bar(g, 'e', u1, v1 - 2.35, v1 - 0.15, 0.68, 0.8, 0, 0.18, rim); cooler(g, 'w', u0, v0 + 1.4, 1.7);
  }

  // ================================================================ Cottage under the trees by 大學路
  {
    gable(g, 'u', -30, -15, 14, 22, 4.4, 6.2, stucco, clay, 0.7); gable(g, 'v', 10, 23, -27.4, -20.6, 4.7, 6.7, stucco, brown, 0.7); g.box(-28, 3, -19, 10, 0, 3, grey, true); g.box(-28.15, 2.85, -18.85, 10.1, 3, 3.18, concrete);
    for (const u of [-29, -17.6]) win(g, 's', 22, u, 1, 1.3, 1.3, { grille: true }); win(g, 's', 23, -25.4, 1, 1.9, 1.4, { grille: true }); bar(g, 's', 23, -23.4, -22.3, 0, 2.15, 0, 0.07, wood); win(g, 's', 23, -24, 3.3, 1.7, 1.1);
    for (const v of [16, 20]) { win(g, 'w', -30, v, 1, 1.4, 1.3); win(g, 'e', -15, v, 1, 1.4, 1.3); } win(g, 'n', 3, -25.5, 1, 1.5, 1.1); win(g, 'n', 3, -21.5, 1, 1.5, 1.1); win(g, 'w', -28, 6.5, 1, 1.5, 1.1);
  }

  // ================================================================ 潔綠創新園區: glass box under a wide, low metal roof
  {
    const sheet = std(0xcfd3cf, { roughness: 0.5, metalness: 0.3 }), u0 = -81.5, u1 = -62, v0 = 268, v1 = 278;
    gable(g, 'u', u0, u1, v0, v1, 3.1, 4.5, stucco, sheet, 1.9);
    for (let u = u0 + 1.7; u < u1 - 1; u += 3.2) for (const [f, line] of [['n', v0], ['s', v1]] as const) win(g, f, line, u, 0.15, 2.7, 2.6, { n: 3, frame: black, sill: false });
    for (const v of [270, 273, 276]) for (const [f, line] of [['w', u0], ['e', u1]] as const) win(g, f, line, v, 0.15, 2.5, 2.6, { n: 3, frame: black, sill: false });
    for (let u = u0; u <= u1 + 0.1; u += 3.9) for (const v of [v0 - 1.5, v1 + 1.5]) pole(g, u, v, 2.5, 0.14, M.steel);
    g.box(u0 - 1.2, v0 - 1.8, u1 + 1.2, v0, 0, 0.1, concrete); g.box(-75.2, 266.35, -68.2, 266.45, 2.55, 3.15, rim); g.add(new PlaneGeometry(6.8, 0.56), words(6.8, 0.56, [['潔綠創新園區', 0.74, 0.52]], '#2f6a45'), -71.7, 2.85, 266.33, Math.PI, false);
  }

  // ================================================================ Guest house: stepped white blocks, red brick panels under the windows
  {
    const F = 3.3;
    const masses: readonly (readonly [number, number, number, number, number])[] = [[-40.4, 252.5, -21.8, 273.4, 16.5], [-42.4, 258.2, -40.4, 266.8, 17.9], [-21.8, 255.6, -17.1, 262, 13.2], [-21.8, 260.5, -6.5, 277.5, 16.4], [-24.5, 270, -7.8, 282, 16.6], [-6.5, 266, -1.3, 276.4, 9.9], [-29, 273.4, -24.5, 277.5, 6.6]];
    for (const [u0, v0, u1, v1, h] of masses) { g.box(u0, v0, u1, v1, 0, h, stucco, true); g.box(u0 - 0.12, v0 - 0.12, u1 + 0.12, v1 + 0.12, h, h + 0.16, grey); g.box(u0 + 0.15, v0 + 0.15, u1 - 0.15, v1 - 0.15, h + 0.16, h + 0.7, stucco); }
    /** Windows in rows: brick panels below the upper ones, grilles on the ground floor. */
    const rows = (f: Face, line: number, ps: readonly number[], n: number, w = 1.7, red = false): void => { for (const p of ps) for (let k = 0; k < n; k++) { win(g, f, line, p, k * F + 1, w, 1.45, { grille: !k }); if (red && k) bar(g, f, line, p - w / 2 - 0.05, p + w / 2 + 0.05, k * F + 0.3, k * F + 0.72, 0, 0.07, brick); else if (k && rnd(p + k * 3) > 0.5) cooler(g, f, line, p, k * F + 0.14); } };
    rows('n', 252.5, [-38.4, -35.2, -26.8, -23.8], 5); rows('n', 255.6, [-19.5], 4); rows('n', 260.5, [-14.6, -11.6, -8.6], 5); rows('n', 266, [-3.9], 3);
    rows('w', -40.4, [254.4, 256.6, 268.6, 271.4], 5, 1.4); rows('e', -21.8, [254.1], 5, 1.4); rows('e', -17.1, [258.2], 4, 1.4); rows('e', -6.5, [262.4, 264.6], 5, 1.3); rows('e', -1.3, [268.4, 271.2, 274], 3, 1.5, true); rows('e', -7.8, [279.4], 5, 1.5);
    rows('s', 273.4, [-38.6, -35.4], 5, 1.7, true); rows('s', 273.4, [-31.4], 5, 1.7); rows('s', 277.5, [-26.8], 2, 1.5); rows('s', 276.4, [-3.9], 3); rows('w', -24.5, [279.6], 5, 1.4);
    // Bay on the garden front.
    g.box(-19.6, 282, -12.8, 283, F, 16.2, stucco, true); g.box(-19.8, 282, -12.6, 283.15, 16.2, 16.4, grey);
    for (let k = 1; k < 5; k++) for (const p of [-17.8, -14.6]) { win(g, 's', 283, p, k * F + 1, 2.3, 1.45, { n: 3 }); bar(g, 's', 283, p - 1.2, p + 1.2, k * F + 0.28, k * F + 0.72, 0, 0.07, brick); }
    rows('s', 282, [-22.4, -10.2], 5, 1.5);
    for (const [v, u0, u1] of [[273.4, -39.8, -33.6], [282, -23.8, -20.6], [282, -12, -8.4]] as const) { slab(g, 'u', u0, u1, [v + 1.3, 2.75], [v, 3.2], clay, 0.12); g.box(u0, v + 1.1, u1, v + 1.25, 2.6, 2.76, rim); }
    for (let k = 0; k < 5; k++) win(g, 'w', -42.4, 262.5, k * F + 1.8, 2.4, 1.1, { n: 3 });
    // Entrance on the lane side.
    for (let k = 1; k < 5; k++) for (const p of [-32.4, -29.6]) win(g, 'n', 252.5, p, k * F + 1, 1.7, 1.45);
    win(g, 'n', 252.5, -31, 0.12, 3.6, 2.6, { n: 4, frame: black, sill: false }); g.box(-34, 248.6, -28, 252.5, 3.05, 3.3, rim); for (const u of [-33.6, -28.4]) pole(g, u, 249, 3.05, 0.36, stucco);
    g.box(-34, 248.4, -28, 252.5, 0, 0.12, grey); g.add(new PlaneGeometry(3.4, 0.5), words(3.4, 0.5, [['貴賓招待所', 0.78, 0.52]], '#7a3a2c'), -31, 3.62, 252.44, Math.PI, false);
  }

  // ================================================================ Carport: two teal vaults on white arches
  {
    const teal = std(0x7fc3b4, { transparent: true, opacity: 0.62, side: DoubleSide, roughness: 0.4 }), [v0, v1] = CARPORT_V, c = (v0 + v1) / 2, half = (v1 - v0) / 2 + 0.25, rise = 1.25, r = (half * half + rise * rise) / (2 * rise), ang = Math.asin(half / r), low = 2.45 - (r - rise);
    let id = 3;
    for (const [u0, u1] of CARPORTS as readonly (readonly [number, number])[]) {
      const l = u1 - u0, n = Math.round(l / 5.2);
      g.add(new CylinderGeometry(r, r, l + 0.6, 20, 1, true, Math.PI / 2 - ang, ang * 2).rotateZ(Math.PI / 2), teal, (u0 + u1) / 2, low, c);
      for (let i = 0; i <= n; i++) {
        const u = u0 + (i * l) / n;
        for (let k = 0; k < 10; k++) { const a0 = -ang + (k * ang) / 5, a1 = a0 + ang / 5, x = [Math.sin(a0) * (r - 0.08), Math.sin(a1) * (r - 0.08)], y = [Math.cos(a0) * (r - 0.08), Math.cos(a1) * (r - 0.08)]; prism(g, 'u', u - 0.06, u + 0.06, [[c + x[0]!, low + y[0]!], [c + x[1]!, low + y[1]!], [c + x[1]!, low + y[1]! - 0.14], [c + x[0]!, low + y[0]! - 0.14]], M.white); }
        for (const v of [v0, v1]) { pole(g, u, v, 2.5, 0.16, M.white); const s = v === v0 ? 1 : -1; prism(g, 'u', u - 0.05, u + 0.05, [[v, 1.5], [v + s * 1.1, 2.75], [v + s * 1.1, 2.9], [v, 1.75]], M.white); }
      }
      for (const v of [v0, v1]) g.box(u0 - 0.2, v - 0.06, u1 + 0.2, v + 0.06, 2.42, 2.56, M.white);
      for (let u = u0 + 1.5; u < u1 - 1; u += 2.6) if (rnd(u * 1.7) > 0.2) kit.car(g, u, c + rnd(u) * 0.4, rnd(u + 5) > 0.35 ? -Math.PI / 2 : Math.PI / 2, id++);
    }
  }
}
