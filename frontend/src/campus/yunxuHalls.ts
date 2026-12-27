import { BoxGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, PlaneGeometry, Shape, TorusGeometry, type BufferGeometry, type MeshStandardMaterial } from 'three';
import { ENG } from './engineeringHalls';
import { rnd, type P } from './groundMesh';
import type { quarterParts } from './quarterParts';
import type { Frame, StoneKit } from './stoneKit';

/**
 * 雲旭樓與營建材料檢測中心的外觀（使用者 2026-12-27：照 Google 街景與俯視圖重做）。四周在 yunxuQuarter.ts。
 * 雲旭樓、北邊兩層舊校舍、臨中山路的研發中心／混凝土材料實驗室／南棟幾乎正南北，共用 YX；西邊蓋太陽能板的大型試驗棟順著工程學院，用 ENG。
 */
export const YX: Frame = { o: [342.32, -354.96], c: 0.99908, s: 0.0429 };
type Site = ReturnType<StoneKit['site']>;
type Mat = MeshStandardMaterial;
export type Face = 'w' | 'n' | 'e' | 's';

/** 雲旭樓: eight gabled bays, the outer two open; rooms west, galleries east. */
export const YUN = { bay: 3.35, n: 8, len: 26.8, east: 11.4, room: 8.3 } as const;
/** 大型試驗棟 in ENG: high hall west, low bays east. */
export const TEST = { u0: 181.1, mid: 191.6, u1: 197.6, v0: -5.3, vHall: 33.2, vLow: 34.2 } as const;
/** West porch of the test hall. */
export const TEST_PORCH = [176.6, 2.4, 180.7, 15] as const;
export const HALL_OUTLINES: readonly { id: number; frame: Frame; height: number; levels: number; box: readonly [number, number, number, number] }[] = [
  { id: 296668633, frame: YX, height: 11.4, levels: 3, box: [0, 0, 11.4, 26.8] },
  { id: 296668620, frame: ENG, height: 10.4, levels: 2, box: [180.7, -5.8, 198.07, 35.05] },
  { id: 296668621, frame: YX, height: 11.3, levels: 3, box: [37.1, 35.4, 51.1, 74.9] },
  { id: 296668619, frame: YX, height: 10.8, levels: 3, box: [37.1, 77.7, 50.8, 104.7] },
];

interface Hole { p: number; w: number; y0: number; y1: number; mat: Mat; /** Frame round the opening. */ trim?: Mat; /** Projecting slab over it. */ hood?: Mat }

export function createYunxuHalls(kit: StoneKit, parts: ReturnType<typeof quarterParts>): void {
  const { site, M, std, canvas } = kit;
  const { granite, words } = parts;
  const cream = std(0xe9e3cc), pale = std(0xf0eee4), yellow = std(0xe3d28c, { roughness: 0.6 }), dado = std(0x6f757a), redPaint = std(0xb8302c, { roughness: 0.5 }), brown = std(0x6b4a3c), fair = std(0xb9b6ac), slate = std(0x55575a, { roughness: 0.8 }), black = std(0x202326, { roughness: 0.5 });
  const weathered = std(0xffffff, { map: canvas(256, 64, (g) => {
    g.fillStyle = '#cfc9b6'; g.fillRect(0, 0, 256, 64);
    for (let i = 0; i < 420; i++) { const k = rnd(i); g.fillStyle = `rgba(58,56,50,${0.04 + k * 0.13})`; g.fillRect(rnd(i + 900) * 256, 26 + rnd(i + 1800) * 34 - k * 14, 2 + k * 12, 6 + k * 30); }
  }, [0.25, 1]) });
  /** Window drawn as panes between bars; `low`: share of the height below that is solid. */
  const sash = (bar: string, glass: string, cols: number, rows: number, thick: number, low = 0, panel = '#2b2f33'): Mat => std(0xffffff, { roughness: 0.35, metalness: 0.1, map: canvas(256, 256, (g) => {
    g.fillStyle = bar; g.fillRect(0, 0, 256, 256);
    const H = 256 * (1 - low), w = 256 / cols, h = H / rows;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      g.fillStyle = glass; g.fillRect(x * w + thick / 2, y * h + thick / 2, w - thick, h - thick);
      g.fillStyle = `rgba(215,228,232,${0.05 + rnd(x * 5 + y * 3 + cols) * 0.2})`; g.fillRect(x * w + thick / 2, y * h + thick / 2, w - thick, (h - thick) * (0.3 + rnd(x + y * 9) * 0.6));
    }
    if (low) for (let x = 0; x < cols; x++) { g.fillStyle = panel; g.fillRect(x * w + thick / 2, H + 4, w - thick, 256 * low - 8); }
  }) });
  const stripes = (a: string, c: string, n: number): Mat => std(0xffffff, { roughness: 0.6, map: canvas(32, 256, (g) => { g.fillStyle = a; g.fillRect(0, 0, 32, 256); g.fillStyle = c; for (let i = 0; i < n; i++) g.fillRect(0, (i * 256) / n, 32, 256 / n / 2.6); }) });
  const school = sash('#e2d08a', '#47555a', 4, 3, 12), schoolNarrow = sash('#e2d08a', '#47555a', 2, 3, 16), shop = sash('#1b1e21', '#3a484e', 3, 4, 14, 0.26);
  const steelSash = sash('#17191b', '#333e42', 4, 4, 9), strip = sash('#17191b', '#262d30', 5, 1, 9), office = sash('#eceeec', '#4b5b63', 3, 2, 14), tealSash = sash('#dfe5e4', '#4d7f8c', 2, 2, 14), slim = sash('#3a3f42', '#3c4a50', 1, 2, 22);
  const shutter = stripes('#a59b8b', '#7f776a', 34), shutterGreen = stripes('#41574f', '#2f4139', 34), louvre = stripes('#f2f3f1', '#9da2a2', 14), grid = std(0xffffff, { map: canvas(128, 128, (g) => {
    g.fillStyle = '#56636a'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#eef0ee'; g.lineWidth = 2;
    for (let i = -128; i < 128; i += 14) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.moveTo(i + 128, 0); g.lineTo(i, 128); g.stroke(); }
    g.lineWidth = 8; for (const k of [0, 64, 128]) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 128); g.moveTo(0, k); g.lineTo(128, k); g.stroke(); }
  }) });

  const SIGN = { w: -1, n: -1, e: 1, s: 1 } as const, TURN = { w: -Math.PI / 2, n: Math.PI, e: Math.PI / 2, s: 0 } as const;
  /** A flat piece on a wall: `p` along it, `out` metres in front of it. */
  const on = (b: Site, f: Face, line: number, geo: BufferGeometry, mat: Mat, p: number, y: number, out: number): void => {
    const q = line + SIGN[f] * out;
    if (f === 'w' || f === 'e') b.add(geo, mat, q, y, p, TURN[f], false); else b.add(geo, mat, p, y, q, TURN[f], false);
  };
  const bar = (b: Site, f: Face, line: number, p0: number, p1: number, y0: number, y1: number, o0: number, o1: number, mat: Mat, collide = false): void => {
    const a = line + SIGN[f] * o0, c = line + SIGN[f] * o1, lo = Math.min(a, c), hi = Math.max(a, c);
    if (f === 'w' || f === 'e') b.box(lo, p0, hi, p1, y0, y1, mat, collide); else b.box(p0, lo, p1, hi, y0, y1, mat, collide);
  };
  /** Wall between lo and hi with windows set in it; `line` is its inner face, D its depth. */
  const wall = (b: Site, f: Face, line: number, lo: number, hi: number, H: number, holes: readonly Hole[], mat: Mat, o: { D?: number; ext?: number; base?: number; coping?: boolean; cap?: Mat } = {}): void => {
    const D = o.D ?? 0.4;
    const [a, c]: [P, P] = f === 'w' ? [[line, hi], [line, lo]] : f === 'e' ? [[line, lo], [line, hi]] : f === 'n' ? [[lo, line], [hi, line]] : [[hi, line], [lo, line]];
    b.skin(a, c, H, holes.map((h) => ({ s: f === 'w' || f === 's' ? hi - h.p : h.p - lo, w: h.w, y0: h.y0, y1: h.y1, fill: [] })), o.ext ?? D, o.coping ?? true, D, { mat, cap: o.cap ?? fair, base: o.base ?? 0 });
    for (const h of holes) {
      on(b, f, line, new PlaneGeometry(h.w, h.y1 - h.y0), h.mat, h.p, (h.y0 + h.y1) / 2, 0.09);
      if (h.trim) {
        for (const k of [-1, 1]) { const e = h.p + (k * h.w) / 2; bar(b, f, line, Math.min(e, e - k * 0.07), Math.max(e, e - k * 0.07), h.y0, h.y1, 0.09, 0.2, h.trim); }
        for (const y of [h.y0, h.y1 - 0.07]) bar(b, f, line, h.p - h.w / 2, h.p + h.w / 2, y, y + 0.07, 0.09, 0.2, h.trim);
      }
      if (h.hood) bar(b, f, line, h.p - h.w / 2 - 0.25, h.p + h.w / 2 + 0.25, h.y1 + 0.02, h.y1 + 0.2, 0.05, D + 0.4, h.hood);
    }
  };
  /** Condenser on brackets, its fan outward. */
  const cooler = (b: Site, f: Face, line: number, p: number, y: number, D = 0.4): void => {
    bar(b, f, line, p - 0.45, p + 0.45, y, y + 0.68, D, D + 0.4, M.white);
    on(b, f, line, new CylinderGeometry(0.25, 0.25, 0.02, 16).rotateX(Math.PI / 2), M.dark, p - 0.08, y + 0.34, D + 0.41);
  };
  const rail = (b: Site, p: P, q: P, base: number, mat: Mat, h = 0.95, gap = 0.3): void => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), turn = -Math.atan2(q[1] - p[1], q[0] - p[0]), cu = (p[0] + q[0]) / 2, cv = (p[1] + q[1]) / 2, n = Math.max(1, Math.round(l / gap));
    for (const y of [0.12, h]) b.add(new BoxGeometry(l, 0.05, 0.05), mat, cu, base + y, cv, turn);
    for (let i = 0; i <= n; i++) b.add(new BoxGeometry(0.03, h - 0.1, 0.03), mat, p[0] + ((q[0] - p[0]) * i) / n, base + h / 2 + 0.05, p[1] + ((q[1] - p[1]) * i) / n, turn, false);
    b.solid(cu, cv, l, h, 0.08, base, turn);
  };
  const post = (b: Site, u: number, v: number, w: number, y0: number, y1: number, mat: Mat): void => b.box(u - w / 2, v - w / 2, u + w / 2, v + w / 2, y0, y1, mat, true);

  // ================================================================ 雲旭樓
  const y = site(YX, '雲旭樓');
  {
    const { bay, n, len, east, room } = YUN, v0 = bay, v1 = len - bay, F1 = 0.3, F2 = 3.75, F3 = 7.1, EAVE = 10.2, pass = [bay * 3, bay * 4] as const, mid = (i: number): number => (i + 0.5) * bay;
    y.box(0, 0, east, len, 0, F1, fair, true); // plinth, gallery floor and passage in one
    for (const v of [pass[0] - 0.4]) { y.box(east, v, east + 0.4, v + 4.2, 0, 0.15, fair, true); y.box(-0.4, v, 0, v + 4.2, 0, 0.15, fair, true); }
    y.box(0.3, v0, room, pass[0], F1, 3.5, cream, true); y.box(0.3, pass[1], room, v1, F1, 3.5, cream, true); y.box(0.3, v0, room, v1, 3.5, EAVE, cream, true);
    // Floors: whole over the open north bay and the galleries, with a well for the stair in the south bay.
    const well = [0.8, v1 + 0.45, 6.4, v1 + 2] as const;
    for (const f of [F2, F3]) {
      y.box(0.04, 0, east, v0, f - 0.25, f, cream, true); y.box(room, v0, east, v1, f - 0.25, f, cream, true);
      y.box(0.04, v1, east, well[1], f - 0.25, f, cream, true); y.box(well[2], well[1], east, well[3], f - 0.25, f, cream, true); y.box(0.04, well[1], well[0], well[3], f - 0.25, f, cream, true); y.box(0.04, well[3], east, len, f - 0.25, f, cream, true);
      y.box(east, 0, east + 0.05, len, f - 0.3, f + 0.02, weathered); y.box(0, len, east, len + 0.05, f - 0.3, f + 0.02, weathered);
      for (let i = 0; i <= n; i++) { const v = Math.min(len - 0.3, Math.max(0, i * bay - 0.15)); y.box(room + 0.3, v, east - 0.05, v + 0.3, f - 0.6, f - 0.25, cream); }
      for (let i = 1; i <= 18; i++) y.box(well[0] + (i - 1) * 0.31, well[1] + 0.05, well[0] + i * 0.31, well[3] - 0.05, Math.max(f === F2 ? F1 : F2, (f === F2 ? F1 : F2) + ((f - (f === F2 ? F1 : F2)) * i) / 18 - 0.42), (f === F2 ? F1 : F2) + ((f - (f === F2 ? F1 : F2)) * i) / 18, fair, true);
      rail(y, [well[0], well[3]], [well[2] - 0.2, well[3]], f, redPaint);
    }
    // West front.
    const west: Hole[] = [{ p: (pass[0] + pass[1]) / 2, w: 2.95, y0: 0, y1: 3.2, mat: black }];
    for (let i = 1; i < n - 1; i++) {
      const p = mid(i);
      if (i !== 3) west.push({ p, w: 2.7, y0: 0.35, y1: 3.1, mat: shop, trim: black });
      for (const [a, c] of [[4.6, 6.5], [7.95, 9.8]] as const) west.push(i === 3 ? { p: p - 0.5, w: 1.5, y0: a, y1: c, mat: schoolNarrow, trim: yellow } : { p, w: 2.75, y0: a, y1: c, mat: school, trim: yellow });
    }
    y.skin([0.3, v1], [0.3, v0], EAVE, west.map((h) => ({ s: v1 - h.p, w: h.w, y0: h.y0, y1: h.y1, fill: [] })), 0, false, 0.3, { mat: pale });
    for (const h of west.slice(1)) { on(y, 'w', 0.3, new PlaneGeometry(h.w, h.y1 - h.y0), h.mat, h.p, (h.y0 + h.y1) / 2, 0.07); for (const q of [h.y0, h.y1 - 0.08]) bar(y, 'w', 0.3, h.p - h.w / 2, h.p + h.w / 2, q, q + 0.08, 0.07, 0.17, h.trim!); for (const k of [-1, 1]) bar(y, 'w', 0.3, h.p + (k * h.w) / 2 - 0.04, h.p + (k * h.w) / 2 + 0.04, h.y0, h.y1, 0.07, 0.17, h.trim!); }
    for (const q of [3.36, 6.72]) y.box(-0.42, v0, 0, v1, q, q + 0.12, weathered);
    for (let i = 1; i < n; i++) { y.add(new CylinderGeometry(0.06, 0.06, 10, 8), brown, -0.08, 5, i * bay); y.box(-0.05, i * bay - 0.24, 0, i * bay + 0.24, 0.3, 3.36, cream); }
    on(y, 'w', 0.3, new PlaneGeometry(0.62, 2.1), words(0.62, 2.1, [['雲', 0.25, 0.18], ['旭', 0.25, 0.5], ['樓', 0.25, 0.82]], '#1c1c1c'), mid(3) + 0.85, 5.5, 0.325);
    // Rooms' east wall under the galleries, both end walls.
    const inner: Hole[] = [{ p: mid(3), w: 2.95, y0: 0, y1: 3.2, mat: black }];
    for (let i = 1; i < n - 1; i++) { if (i !== 3) inner.push({ p: mid(i), w: 2.75, y0: 0.32, y1: 3.1, mat: shop, trim: black }); for (const [a, c] of [[4.55, 6.4], [7.9, 9.75]] as const) inner.push({ p: mid(i), w: 2.8, y0: a, y1: c, mat: school, trim: yellow }); }
    y.skin([room, v0], [room, v1], EAVE, inner.map((h) => ({ s: h.p - v0, w: h.w, y0: h.y0, y1: h.y1, fill: [] })), 0, false, 0.3, { mat: cream });
    for (const h of inner.slice(1)) { on(y, 'e', room, new PlaneGeometry(h.w, h.y1 - h.y0), h.mat, h.p, (h.y0 + h.y1) / 2, 0.07); for (const q of [h.y0, h.y1 - 0.08]) bar(y, 'e', room, h.p - h.w / 2, h.p + h.w / 2, q, q + 0.08, 0.07, 0.17, h.trim!); }
    for (let i = 1; i < n; i++) y.box(room + 0.3, i * bay - 0.27, room + 0.33, i * bay + 0.27, F1, 1.15, dado);
    for (const k of pass) { const s = k === pass[0] ? 1 : -1; y.box(0.32, Math.min(k, k + s * 0.03), room, Math.max(k, k + s * 0.03), F1, 1.15, dado); }
    y.box(3.6, pass[1] - 0.12, 5.8, pass[1] - 0.04, 1.3, 2.5, brown); y.box(3.7, pass[1] - 0.14, 5.7, pass[1] - 0.12, 1.4, 2.4, std(0x9fb39a)); // noticeboard
    for (const f of [F1, F2, F3]) for (const [face, line] of [['n', v0], ['s', v1]] as const) { on(y, face, line, new PlaneGeometry(0.95, 2.15), black, 7.4, f + 1.08, 0.02); on(y, face, line, new PlaneGeometry(1.5, 1.2), schoolNarrow, 2, f + 1.75, 0.02); }
    for (const f of [F2, F3]) { cooler(y, 's', v1, 4.6, f + 1.7, 0); cooler(y, 's', v1, 5.7, f + 1.7, 0); }
    // Columns of the open bays, red rails, the white band with the name.
    for (const v of [0.2, len - 0.2]) for (const u of [0.2, 3.9, 7.6, east - 0.2]) post(y, u, v, 0.34, F1, EAVE - 0.1, pale);
    for (const v of [v0, v1]) post(y, east - 0.2, v, 0.34, F1, EAVE - 0.1, pale);
    for (const f of [F2, F3]) {
      for (const [a, c] of [[0.2, v0], [v1, len - 0.2]] as const) { rail(y, [0.15, a], [0.15, c], f, redPaint); rail(y, [east - 0.12, a], [east - 0.12, c], f, redPaint); }
      rail(y, [0.2, len - 0.12], [east - 0.2, len - 0.12], f, redPaint); rail(y, [0.2, 0.12], [5.4, 0.12], f, redPaint);
    }
    for (let i = 1; i < n; i++) { y.box(east - 0.3, i * bay - 0.14, east, i * bay + 0.14, F2, F2 + 1, pale); if (i < n - 1) rail(y, [east - 0.12, i * bay + 0.14], [east - 0.12, (i + 1) * bay - 0.14], F2, redPaint); }
    y.box(east - 0.16, v0 + 0.17, east, v1 - 0.17, F3, F3 + 0.95, pale, true);
    on(y, 'e', east, new PlaneGeometry(6.4, 0.8), words(6.4, 0.8, [['雲　　旭　　樓', 0.85, 0.53]], '#1a1a1a'), len / 2, F3 + 0.48, 0.01);
    // Folded roof.
    const fold = (lift: number, thick: number): BufferGeometry => {
      const s = new Shape(); s.moveTo(0, EAVE - (thick ? -0.1 - lift : 0.1));
      for (let i = 0; i < n; i++) { s.lineTo(i * bay, EAVE + 0.2 + lift); s.lineTo((i + 0.5) * bay, EAVE + 1.2 + lift); }
      s.lineTo(len, EAVE + 0.2 + lift);
      if (thick) for (let i = n - 1; i >= 0; i--) { s.lineTo((i + 0.5) * bay, EAVE + 1.2 + lift - thick); s.lineTo(i * bay, EAVE + 0.2 + lift - thick); } else s.lineTo(len, EAVE - 0.1);
      s.closePath();
      return new ExtrudeGeometry(s, { depth: thick ? 11.95 : 12.2, bevelEnabled: false }).rotateY(-Math.PI / 2);
    };
    y.add(fold(0, 0), pale, 11.85); y.add(fold(0.07, 0.07), slate, 11.72);
    for (let i = 0; i < n; i++) for (const u of [-0.36, 11.86]) for (const k of [-1, 1]) y.add(new BoxGeometry(0.06, 0.1, Math.hypot(bay / 2, 1)).rotateX(k * Math.atan2(1, bay / 2)), fair, u, EAVE + 0.72, mid(i) + (k * bay) / 4, 0, false);
    // Low concrete screens before the gallery.
    for (const [a, c] of [[4, 9], [17.4, 21.6]] as const) y.box(east + 0.9, a, east + 1.08, c, 0, 1.05, fair, true);

    // Steel lean-to at the south end: rusty roof, cabinets, a brick stove.
    const rust = std(0x6e625a, { roughness: 0.7, metalness: 0.3 }), S0 = len + 0.5, S1 = 33.4;
    for (const u of [-0.2, 3.4, 6.8, 9.6]) for (const v of [S0 + 0.2, S1 - 0.2]) post(y, u, v, 0.14, 0, 3.05, rust);
    y.add(new BoxGeometry(11, 0.16, S1 - S0 + 0.8).rotateX(0.05), rust, 4.7, 3.2, (S0 + S1) / 2); y.add(new BoxGeometry(11.1, 0.06, S1 - S0 + 0.9).rotateX(0.05), std(0xd9d2bd, { roughness: 0.6 }), 4.7, 3.32, (S0 + S1) / 2);
    y.box(-0.3, S0, 9.4, S1 - 0.1, 0, 0.12, fair, true);
    for (const [a, c, h, m] of [[0.6, 2.4, 2, dado], [2.6, 3.9, 1.7, fair], [4.1, 6.2, 2.1, M.white], [6.5, 8, 1.4, fair]] as const) y.box(a, S0 + 0.6, c, S0 + 1.6, 0.12, h, m, true);
    rail(y, [-0.2, S1 - 0.2], [6.8, S1 - 0.2], 0, M.steel, 1.9, 0.45); rail(y, [-0.2, S0 + 0.2], [-0.2, S1 - 0.2], 0, M.steel, 1.9, 0.45);
    // Ramp up to the gallery from the south.
    y.add(new BoxGeometry(1.5, 0.1, 3.9).rotateX(0.077), fair, 10.6, 0.13, len + 1.95); for (let i = 0; i < 6; i++) y.solid(10.6, len + 0.3 + i * 0.62, 1.5, 0.28 - i * 0.045, 0.64);
    y.railing([[11.4, len + 0.2], [11.4, len + 3.8]]);
  }

  // ================================================================ Lift tower, bridges, the old school building north of it
  {
    const o = site(YX, '雲旭樓電梯塔與舊校舍');
    const form = std(0xffffff, { map: canvas(256, 256, (g) => { g.fillStyle = '#9a9c9a'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${i % 2 ? 230 : 50},${i % 2 ? 230 : 50},${i % 2 ? 228 : 50},0.07)`; g.fillRect(rnd(i) * 256, rnd(i + 999) * 256, 30, 2); } g.fillStyle = 'rgba(60,62,62,0.6)'; for (const k of [0, 128]) g.fillRect(0, k, 256, 2); }, [0.4, 0.4]) });
    const [t0, s0, t1, s1] = [-0.6, -7.6, 2.6, -4.6];
    o.box(t0 + 0.35, s0, t1, s1, 0, 12, form, true); o.box(t0, s0, t0 + 0.4, s0 + 0.5, 0, 12, form, true); o.box(t0, s1 - 0.9, t0 + 0.4, s1, 0, 12, form, true);
    o.box(t0 + 0.2, s0 + 0.5, t0 + 0.36, s1 - 0.9, 0.7, 11.6, std(0x24475f, { roughness: 0.12, metalness: 0.4 })); for (let q = 1.8; q < 11.6; q += 1.4) o.box(t0 + 0.14, s0 + 0.5, t0 + 0.22, s1 - 0.9, q, q + 0.06, M.steel);
    for (const f of [0.3, 3.75, 7.1]) o.box(t1, s0 + 0.7, t1 + 0.05, s0 + 2.1, f, f + 2.2, M.steel);
    for (const f of [3.75, 7.1]) { o.box(t1, s0 + 0.3, 5.4, s1 - 0.5, f - 0.2, f, black, true); for (const v of [s0 + 0.35, s1 - 0.55]) rail(o, [t1, v], [5.4, v], f, black); }
    // The gallery link: columns, two decks, red rails, a steel canopy.
    const N = -18.4, a = 5.4, c = 11.2;
    for (const f of [3.75, 7.1]) {
      o.box(a, N, c, 0, f - 0.25, f, cream, true); o.box(c, N, c + 0.05, 0, f - 0.3, f + 0.02, weathered);
      rail(o, [c - 0.1, N], [c - 0.1, -0.1], f, redPaint); rail(o, [a + 0.1, N], [a + 0.1, s0 + 0.3], f, redPaint); rail(o, [a + 0.1, s1 - 0.5], [a + 0.1, 0], f, redPaint);
    }
    rail(o, [a, N + 0.1], [c, N + 0.1], 7.1, redPaint);
    for (const v of [-4.6, -9.2, -13.8]) for (const u of [a + 0.2, c - 0.2]) post(o, u, v, 0.34, 0, 6.85, pale);
    o.box(a, N, c, 0, 0, 0.12, fair, true);
    for (const v of [-0.3, -4.2, -8.2]) for (const u of [a + 0.3, c - 0.3]) o.box(u - 0.06, v - 0.06, u + 0.06, v + 0.06, 7.1, 10.4, black);
    o.add(new BoxGeometry(9.6, 0.14, 9.4).rotateZ(0.07), black, 7.2, 10.45, -4.4); o.add(new BoxGeometry(9.4, 0.05, 9.2).rotateZ(0.07), pale, 7.2, 10.36, -4.4);

    // Old two-storey school: gallery to the south.
    const B = { u0: -8.4, u1: 24, back: -33.2, wall: -21.4, front: -18.6 }, H = 7.1;
    o.box(B.u0 + 0.3, B.back + 0.3, B.u1 - 0.3, B.wall, 0, H - 0.1, cream, true);
    o.box(B.u0, B.wall, B.u1, B.front, 0, 0.25, fair, true); o.box(B.u0, B.wall, B.u1, B.front, 3.5, 3.75, cream, true); o.box(B.u0 - 0.3, B.back - 0.3, B.u1 + 0.3, B.front + 0.5, H - 0.1, H + 0.12, fair);
    for (const q of [3.45, H - 0.12]) o.box(B.u0, B.front, B.u1, B.front + 0.05, q, q + 0.34, weathered);
    const cols = 8, step = (B.u1 - B.u0) / cols, front: Hole[] = [], rear: Hole[] = [];
    for (let i = 0; i < cols; i++) {
      const p = B.u0 + (i + 0.5) * step;
      front.push(i % 3 === 1 ? { p: p + 0.6, w: 1.1, y0: 0, y1: 2.4, mat: brown } : { p, w: 3, y0: 1.1, y1: 2.9, mat: school, trim: yellow }, { p, w: 3, y0: 4.7, y1: 6.4, mat: school, trim: yellow });
      rear.push({ p, w: 2.8, y0: 1.1, y1: 2.9, mat: school, trim: yellow }, { p, w: 2.8, y0: 4.7, y1: 6.4, mat: school, trim: yellow });
    }
    wall(o, 's', B.wall, B.u0 + 0.3, B.u1 - 0.3, H - 0.1, front, cream, { D: 0.25, ext: 0, coping: false });
    wall(o, 'n', B.back + 0.3, B.u0 + 0.3, B.u1 - 0.3, H - 0.1, rear, cream, { D: 0.3, ext: 0.3, coping: false });
    wall(o, 'w', B.u0 + 0.3, B.back + 0.3, B.wall, H - 0.1, [], cream, { D: 0.3, ext: 0, coping: false }); wall(o, 'e', B.u1 - 0.3, B.back + 0.3, B.wall, H - 0.1, [], cream, { D: 0.3, ext: 0.3, coping: false });
    for (let i = 0; i <= cols; i++) {
      const u = Math.min(B.u1 - 0.2, Math.max(B.u0 + 0.2, B.u0 + i * step));
      if (u < 5 || u > 11.6) post(o, u, B.front - 0.2, 0.3, 0.25, H - 0.1, pale);
      o.box(u - 0.15, B.front - 0.35, u + 0.15, B.front - 0.05, H + 0.12, H + 0.75, fair);
      if (i < cols) { const p = B.u0 + i * step + 0.2, q = p + step - 0.4; for (const [s, e] of [[p, Math.min(q, 5.3)], [Math.max(p, 11.3), q]] as const) if (e - s > 0.6) rail(o, [s, B.front - 0.12], [e, B.front - 0.12], 3.75, redPaint); }
    }
    // One-storey wing with a light sheet roof.
    const W = { u0: 24.1, u1: 42.4, v0: -39.2, v1: -26 };
    o.box(W.u0 + 0.3, W.v0 + 0.3, W.u1 - 0.3, W.v1 - 0.3, 0, 3.2, cream, true);
    const ws: Hole[] = [27.2, 31.2, 35.2, 39.4].map((p) => ({ p, w: 2.6, y0: 1, y1: 2.5, mat: school, trim: yellow }));
    wall(o, 's', W.v1 - 0.3, W.u0 + 0.3, W.u1 - 0.3, 3.2, [...ws, { p: 29.2, w: 0.95, y0: 0, y1: 2.3, mat: yellow }], cream, { D: 0.3, ext: 0.3, coping: false }); wall(o, 'n', W.v0 + 0.3, W.u0 + 0.3, W.u1 - 0.3, 3.2, ws, cream, { D: 0.3, ext: 0.3, coping: false });
    wall(o, 'e', W.u1 - 0.3, W.v0 + 0.3, W.v1 - 0.3, 3.2, [{ p: -32.6, w: 2.4, y0: 1, y1: 2.5, mat: school, trim: yellow }], cream, { D: 0.3, ext: 0.3, coping: false }); wall(o, 'w', W.u0 + 0.3, W.v0 + 0.3, W.v1 - 0.3, 3.2, [], cream, { D: 0.3, ext: 0.3, coping: false });
    { const d = W.v1 - W.v0 + 1.2, s = new Shape(); s.moveTo(0, 0); s.lineTo(d / 2, 1.9); s.lineTo(d, 0); s.lineTo(d, 0.12); s.lineTo(d / 2, 2.04); s.lineTo(0, 0.12); s.closePath(); o.add(new ExtrudeGeometry(s, { depth: W.u1 - W.u0 + 0.8, bevelEnabled: false }).rotateY(-Math.PI / 2), std(0xd8d9d4, { roughness: 0.5, metalness: 0.2, side: DoubleSide }), W.u1 + 0.4, 3.15, W.v0 - 0.6);
      const t = new Shape(); t.moveTo(0.6, 0); t.lineTo(d / 2, 1.8); t.lineTo(d - 0.6, 0); t.closePath(); for (const u of [W.u0 + 0.3, W.u1]) o.add(new ExtrudeGeometry(t, { depth: 0.3, bevelEnabled: false }).rotateY(-Math.PI / 2), cream, u, 3.15, W.v0 - 0.6); }
  }

  // ================================================================ 大型試驗棟 (ENG)
  const G = granite('#8d8e89', 0.26, 'rgba(38,40,40,0.72)'), G2 = granite('#8f969b', 0.3, 'rgba(30,32,34,0.8)');
  {
    const b = site(ENG, '營建材料檢測中心 大型試驗棟'), t = TEST, H = 10.4, L = 7.2;
    b.box(t.u0, t.v0, t.mid, t.vHall, 0, H - 0.5, M.roof, true); b.box(t.mid, t.v0, t.u1, t.vLow, 0, L - 0.5, M.roof, true);
    const lowWin = (p: number, w = 2.3): Hole[] => [{ p, w, y0: 3.9, y1: 6, mat: steelSash, trim: black, hood: G }, { p, w, y0: 2.7, y1: 3.2, mat: strip }];
    const slit = (p: number): Hole => ({ p, w: 0.35, y0: 6.9, y1: 9.2, mat: black });
    wall(b, 'w', t.u0, t.v0, t.vHall, H, [
      ...lowWin(-2.4), ...[18.6, 24.2, 29.8].flatMap((p) => lowWin(p)), ...[-3.9, -0.4, 3.4, 7.4, 11.4, 15.4, 21.4, 27, 32].map(slit),
      { p: 7.3, w: 4.2, y0: 0, y1: 3.3, mat: shutter }, { p: 12.4, w: 3.8, y0: 0, y1: 3.1, mat: steelSash, trim: black },
    ], G);
    for (const p of [-3.9, -0.4, 3.4, 7.4, 11.4, 15.4, 21.4, 27, 32]) bar(b, 'w', t.u0, p - 0.35, p + 0.35, 6.55, 6.85, 0.4, 0.72, G);
    for (const p of [-2.4, 18.6, 24.2, 29.8]) bar(b, 'w', t.u0, p - 1.15, p + 1.15, 0.15, 2.6, 0.4, 0.43, fair);
    wall(b, 'n', t.v0, t.u0, t.mid, H, [], G); wall(b, 'n', t.v0, t.mid, t.u1, L, [], G, { ext: 0 });
    wall(b, 'e', t.mid, t.v0, t.vHall, H, [], G, { base: 6.7, D: 0.12, ext: 0.12 });
    wall(b, 's', t.vHall, t.u0, t.mid, H, [{ p: 186.4, w: 6.2, y0: 0, y1: 4.6, mat: shutter }], G); wall(b, 's', t.vLow, t.mid, t.u1, L, [{ p: 194.2, w: 1.1, y0: 0, y1: 2.3, mat: brown }, { p: 196.2, w: 0.9, y0: 4.2, y1: 5.2, mat: strip }], G);
    // Portal round the great shutter, canopy over the side door.
    for (const [p0, p1] of [[181.9, 183.1], [189.7, 190.9]] as const) b.box(p0, t.vHall + 0.4, p1, 34.9, 0, 4.7, G, true);
    b.box(181.9, t.vHall + 0.4, 190.9, 34.9, 4.7, 6, G); b.box(181.85, t.vHall + 0.4, 190.95, 34.95, 6, 6.12, fair); b.box(193.2, t.vLow + 0.4, 195.2, t.vLow + 1.2, 2.45, 2.6, G);
    // East: a plain bay, then five bays between tall piers.
    const east: Hole[] = [], pitch = 5.94, start = 4.2;
    for (let i = 0; i < 5; i++) east.push({ p: start + (i + 0.5) * pitch, w: 3.1, y0: 3.8, y1: 6.2, mat: steelSash, trim: black, hood: G }, { p: start + (i + 0.5) * pitch, w: 3.1, y0: 2.6, y1: 3.15, mat: strip });
    wall(b, 'e', t.u1, t.v0, t.vLow, L, [...east, { p: 0.4, w: 2.6, y0: 3.9, y1: 6, mat: steelSash, trim: black, hood: G }, { p: -2.6, w: 1.1, y0: 0, y1: 2.3, mat: brown }], G);
    for (let i = 0; i <= 5; i++) { const p = Math.min(33.9, start + i * pitch); bar(b, 'e', t.u1, p - 0.5, p + 0.5, 0, 7.95, 0.35, 1, G, true); }
    for (let i = 0; i < 5; i++) { const p = start + (i + 0.5) * pitch; bar(b, 'e', t.u1, p - 1.6, p + 1.6, 0.1, 2.45, 0.4, 0.43, fair); if (i !== 1) bar(b, 'e', t.u1, p - 1.4 + i * 0.3, p - 0.7 + i * 0.3, 5.45, 5.95, 0.15, 0.62, M.white); }
    { const p = start + 1.5 * pitch; for (const k of [-0.75, 0.75]) { on(b, 'e', t.u1, new CylinderGeometry(0.72, 0.64, 0.9, 20, 1, true).rotateX(Math.PI / 2), std(0xe5e5e0, { side: DoubleSide }), p + k, 4.5, 0.75); on(b, 'e', t.u1, new CylinderGeometry(0.62, 0.62, 0.05, 20).rotateX(Math.PI / 2), M.dark, p + k, 4.5, 0.7); for (let q = 0; q < 4; q++) on(b, 'e', t.u1, new BoxGeometry(1.15, 0.16, 0.03).rotateZ((q * Math.PI) / 4), M.steel, p + k, 4.5, 0.76); } }
    cooler(b, 'e', t.u1, 31.6, 3.6); cooler(b, 'e', t.u1, 32.6, 1.2);
    // Roof: solar panels on a frame tilted to the west, a rail and coolers on the low roof.
    const pv = std(0xffffff, { roughness: 0.25, metalness: 0.3, map: canvas(128, 128, (g) => { g.fillStyle = '#c9ced2'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#26324a'; g.fillRect(3, 3, 122, 122); g.strokeStyle = 'rgba(150,165,190,0.45)'; for (let k = 23; k < 125; k += 20) { g.beginPath(); g.moveTo(k, 3); g.lineTo(k, 125); g.moveTo(3, k); g.lineTo(125, k); g.stroke(); } }) });
    { const w = 10.6, d = 38, geo = new PlaneGeometry(w, d).rotateX(-Math.PI / 2), uv = geo.attributes.uv!; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6, uv.getY(i) * 34); b.add(geo.rotateZ(0.12), pv, 186.4, 11.75, 14); b.add(new BoxGeometry(w, 0.05, d).rotateZ(0.12), M.steel, 186.4, 11.71, 14);
      for (let v = -4.6; v < 33; v += 4.65) { b.add(new BoxGeometry(w, 0.12, 0.1).rotateZ(0.12), M.steel, 186.4, 11.6, v); for (const [u, h] of [[181.6, 11.1], [186.4, 11.6], [191.2, 12.2]] as const) b.box(u - 0.05, v - 0.05, u + 0.05, v + 0.05, H - 0.5, h, M.steel); } }
    b.railing([[192, -4.9], [197.4, -4.9], [197.4, 3.6]], L); b.units(192.6, -3.4, 3, L - 0.5); b.units(192.6, -1.2, 2, L - 0.5);
    for (let i = 1; i < 5; i++) b.box(t.mid, start + i * pitch - 0.2, t.u1, start + i * pitch + 0.2, L - 0.5, L + 0.1, G);
    { const u = 196; for (const k of [-0.25, 0.25]) b.box(u + k - 0.03, -5.95, u + k + 0.03, -5.88, 1.8, 8, M.steel); for (let q = 1.9; q < 8; q += 0.33) b.box(u - 0.25, -5.95, u + 0.25, -5.9, q, q + 0.04, M.steel); }
    // West porch: long beam, a screen wall at its north end, skylights between the ribs, planter and steps before the doors.
    const [p0, q0, p1, q1] = TEST_PORCH;
    b.box(p0, q0, p0 + 0.6, 5, 0, 4.4, G, true); b.box(p0 + 0.6, q0, p1, q0 + 0.5, 0, 4.4, G, true); b.box(p0, 5, p0 + 0.6, q1, 3.15, 4.4, G); b.box(p0, q1 - 0.65, p0 + 0.6, q1, 0, 3.15, G, true); b.box(p0 + 0.6, q1 - 0.5, p1, q1, 3.15, 4.4, G); b.box(p0 - 0.04, q0 - 0.04, p1, q1 + 0.04, 4.4, 4.46, std(0x9fb2b8, { transparent: true, opacity: 0.45, roughness: 0.2 }));
    for (let v = 4.6; v < q1 - 0.6; v += 1.65) b.box(p0 + 0.6, v - 0.14, p1, v + 0.14, 3.85, 4.38, fair);
    b.add(new CylinderGeometry(0.55, 0.55, 3.3, 20), G, p1 - 0.2, 1.65, 9.95); b.solid(p1 - 0.2, 9.95, 1, 3.3, 1);
    b.box(p0 + 1.2, 10.5, p1, q1 - 0.7, 0, 0.3, fair, true); b.box(p0 + 0.85, 11.8, p0 + 1.2, q1 - 0.7, 0, 0.15, fair, true); b.box(p0 + 0.9, 9.6, p1 - 0.9, 10.5, 0, 0.75, G, true); b.box(p0 + 1.1, 9.75, p1 - 1, 10.35, 0.75, 0.82, M.hedge);
    b.add(new CylinderGeometry(0.36, 0.36, 0.05, 24).rotateZ(Math.PI / 2), redPaint, p0 - 0.03, 3.8, 6.6); b.add(new CylinderGeometry(0.28, 0.28, 0.06, 24).rotateZ(Math.PI / 2), M.white, p0 - 0.035, 3.8, 6.6); b.add(new PlaneGeometry(0.5, 0.26), words(0.5, 0.26, [['2.5m', 0.8, 0.53]], '#181818'), p0 - 0.075, 3.8, 6.6, -Math.PI / 2, false);
    for (const [u, v] of [[178.4, 13.6], [179.9, 13.8]] as const) { b.box(u - 0.4, v - 0.22, u + 0.4, v + 0.22, 0.3, 0.62, M.orange, true); b.box(u - 0.3, v - 0.15, u + 0.3, v + 0.15, 0.62, 0.95, M.hedge); }
  }

  // ================================================================ 臨中山路：研發中心（兩層）、混凝土材料實驗室（三層）
  {
    const b = site(YX, '營建材料檢測中心 東側'), u0 = 37.5, u1 = 50.7;
    { // 研發中心: two storeys under a cream sheet roof
      const v0 = 35.8, v1 = 50.6, H = 7.4;
      b.box(u0, v0, u1, v1, 0, H - 0.6, M.roof, true);
      wall(b, 'w', u0, v0, v1, H, [
        { p: 37.6, w: 2.2, y0: 0.2, y1: 3.8, mat: tealSash, trim: M.white }, { p: 41.5, w: 3.8, y0: 0, y1: 4.1, mat: shutter },
        { p: 47.4, w: 4.4, y0: 0, y1: 2.9, mat: shutter }, { p: 47.4, w: 3.6, y0: 4, y1: 6.1, mat: steelSash, trim: black, hood: G },
      ], G);
      for (const p of [35.75, 39.2, 44.1, 50.3]) bar(b, 'w', u0, p - 0.35, p + 0.35, 0, H + 0.75, 0.35, 0.8, G, true);
      bar(b, 'w', u0, 39.55, 43.75, 4.4, 5.5, 0.4, 0.95, G); on(b, 'w', u0, new PlaneGeometry(4, 0.5), words(4, 0.5, [['營建材料檢測技術研發中心', 0.62, 0.53]], '#a58a3e'), 41.65, 4.98, 0.96);
      b.add(new CylinderGeometry(0.85, 0.85, 5.6, 14, 1, true, -Math.PI / 2, Math.PI / 2).rotateX(Math.PI / 2), std(0xe9ecec, { side: DoubleSide, roughness: 0.4 }), u0 - 0.35, 3, 47.3);
      const grille = (p: number, w: number, a: number, c: number): Hole => ({ p, w, y0: a, y1: c, mat: grid, trim: M.white });
      wall(b, 'e', u1, v0, v1, H, [{ p: 38, w: 2.4, y0: 0, y1: 2.5, mat: shutter }, grille(42, 3, 1, 2.4), { p: 45.4, w: 1.2, y0: 0, y1: 2.4, mat: shutterGreen }, grille(48.4, 2.2, 1, 2.4), grille(38, 3, 4.1, 6), grille(42.6, 3, 4.1, 6), grille(47.4, 3, 4.1, 6)], G);
      for (const p of [36, 40.2, 44.4, 50.2]) bar(b, 'e', u1, p - 0.3, p + 0.3, 0, H + 0.6, 0.35, 0.75, G, true);
      bar(b, 'e', u1, 36.4, 40, 3.75, 3.95, 0.4, 1.25, fair); rail(b, [u1 + 1.2, 36.5], [u1 + 1.2, 39.9], 3.95, M.white, 0.8, 0.25);
      cooler(b, 'e', u1, 44.9, 3.9); cooler(b, 'e', u1, 49.6, 4.6); cooler(b, 'e', u1, 49.6, 3.1);
      wall(b, 'n', v0, u0, u1, H, [{ p: 41, w: 1.3, y0: 4.7, y1: 5.05, mat: strip }, { p: 47.6, w: 3.4, y0: 1.7, y1: 2.3, mat: grid, trim: black }], G); wall(b, 's', v1, u0, u1, H, [], G);
      bar(b, 'n', v0, 38.3, 39.2, 0, H + 0.5, 0.35, 0.65, G, true); bar(b, 'n', v0, 45, 50.6, 2.5, 3, 0.4, 1.6, G);
      { const u = 41.9; for (const k of [-0.25, 0.25]) b.box(u + k - 0.03, v0 - 0.62, u + k + 0.03, v0 - 0.56, 1.7, 8.2, M.steel); for (let q = 1.8; q < 8.1; q += 0.33) b.box(u - 0.25, v0 - 0.62, u + 0.25, v0 - 0.57, q, q + 0.04, M.steel); b.box(38, v0 - 0.52, 45, v0 - 0.42, 2.45, 2.55, M.white); }
      b.add(new BoxGeometry(12.4, 0.1, 14).rotateZ(0.035), std(0xddd9c6, { roughness: 0.55 }), 44.1, H + 0.55, 43.2); b.box(38.2, 36.6, 50, 49.8, H - 0.6, H + 0.25, fair);
      for (const [u, v] of [[43.6, 34.2], [46.2, 34.1]] as const) { b.add(new CylinderGeometry(0.85, 0.85, 1.5, 24), M.dark, u, 0.8, v); b.add(new CylinderGeometry(0.35, 0.85, 0.25, 24), M.dark, u, 1.67, v); b.add(new CylinderGeometry(0.3, 0.3, 0.12, 16), M.dark, u, 1.85, v); for (const q of [0.5, 0.95, 1.35]) b.add(new TorusGeometry(0.855, 0.025, 6, 24).rotateX(Math.PI / 2), black, u, q, v); b.solid(u, v, 1.6, 1.8, 1.6); }
    }
    { // 混凝土材料實驗室: three storeys, piers past the parapet
      const v0 = 52.6, v1 = 74.5, H = 11.3, n = 5, d = (v1 - v0) / n, at = (i: number): number => v0 + (i + 0.5) * d;
      b.box(u0, v0, u1, v1, 0, H - 0.6, M.roof, true);
      const w: Hole[] = [{ p: at(2), w: 3.2, y0: 0, y1: 3.1, mat: office, trim: M.white }, { p: at(0), w: 2.9, y0: 0.3, y1: 3.1, mat: shutterGreen }, { p: at(1), w: 3.1, y0: 1, y1: 3.1, mat: grid, trim: M.white }, { p: at(3), w: 3.1, y0: 1, y1: 3.1, mat: grid, trim: M.white }, { p: at(4), w: 2.9, y0: 0.3, y1: 3.1, mat: shutterGreen }];
      const e: Hole[] = [];
      for (let i = 0; i < n; i++) for (const a of [4.5, 8]) {
        w.push({ p: at(i), w: 3, y0: a, y1: a + 1.6, mat: office, trim: M.white });
        e.push(i % 2 ? { p: at(i), w: 2.6, y0: a + 0.3, y1: a + 1.4, mat: office, trim: M.white } : { p: at(i), w: 1.5, y0: a, y1: a + 1.5, mat: tealSash, trim: M.white });
      }
      for (let i = 0; i < n; i++) e.push(i % 2 ? { p: at(i), w: 3, y0: 1, y1: 3.1, mat: grid, trim: M.white } : { p: at(i), w: 1.6, y0: 2.3, y1: 2.9, mat: office, trim: M.white });
      wall(b, 'w', u0, v0, v1, H, w, G2); wall(b, 'e', u1, v0, v1, H, e, G2);
      wall(b, 'n', v0, u0, u1, H, [44, 47.4].flatMap((p) => [4.5, 8].map((a): Hole => ({ p, w: 1.6, y0: a, y1: a + 1.4, mat: office, trim: M.white }))), G2); wall(b, 's', v1, u0, u1, H, [40, 44, 48].flatMap((p) => [4.5, 8].map((a): Hole => ({ p, w: 1.8, y0: a, y1: a + 1.5, mat: office, trim: M.white }))), G2);
      for (let i = 0; i <= n; i++) { const p = Math.min(v1 + 0.05, Math.max(v0 - 0.05, v0 + i * d)); bar(b, 'w', u0, p - 0.35, p + 0.35, 0, H + 0.8, 0.35, 0.75, G2, true); bar(b, 'e', u1, p - 0.35, p + 0.35, 0, H + 0.8, 0.35, 0.75, G2, true); }
      for (let i = 0; i < n; i++) for (const a of [6.2, 9.7]) { bar(b, 'w', u0, at(i) - 1.6, at(i) + 1.6, a, a + 0.85, 0.4, 0.72, louvre); if (i % 2) bar(b, 'e', u1, at(i) - 1.4, at(i) + 1.4, a - 0.3, a + 0.45, 0.4, 0.65, louvre); }
      for (const [i, q] of [[0, 9.7], [2, 6.4], [2, 9.7], [4, 6.4]] as const) cooler(b, 'e', u1, at(i) - 0.1, q);
      // Entrance: granite beam, steps, a handrail; polycarbonate awnings over the other ground bays.
      bar(b, 'w', u0, at(2) - 1.85, at(2) + 1.85, 3.2, 4.1, 0.4, 1, G2); bar(b, 'w', u0, at(2) - 1.8, at(2) + 1.8, 0, 0.16, 0.05, 1.3, fair, true); bar(b, 'w', u0, at(2) - 1.8, at(2) + 1.8, 0, 0.3, 0.05, 0.9, fair, true);
      on(b, 'w', u0, new PlaneGeometry(3.4, 0.5), words(3.4, 0.5, [['混凝土材料實驗室', 0.72, 0.53]], '#e4d9ae'), at(2), 3.65, 1.01);
      const teal = std(0x58bfa8, { transparent: true, opacity: 0.72, side: DoubleSide, roughness: 0.3 });
      for (const [a, c] of [[v0 + 0.1, v0 + 2 * d - 0.4], [v0 + 3 * d + 0.4, v1 - 0.1]] as const) { b.add(new CylinderGeometry(0.95, 0.95, c - a, 12, 1, true, -Math.PI / 2, Math.PI / 2).rotateX(Math.PI / 2), teal, u0 - 0.38, 3.35, (a + c) / 2); for (let v = a; v <= c + 0.1; v += (c - a) / 4) b.box(u0 - 1.3, v - 0.03, u0 - 0.4, v + 0.03, 3.3, 3.36, M.white); b.box(u0 - 1.35, a, u0 - 1.29, c, 3.29, 3.37, M.white); }
      b.units(39, 58, 4, H - 0.6); b.box(43, 63, 47.6, 67, H - 0.6, H + 1.8, G2); for (const v of [61.4, 70]) { b.add(new CylinderGeometry(0.7, 0.7, 1.7, 18), M.steel, 41, H + 0.6, v); }
    }
  }

  // ================================================================ 南棟: light concrete, three storeys
  {
    const b = site(YX, '營建材料檢測中心 南棟'), u0 = 37.4, in0 = 39.2, u1 = 50.4, v0 = 78, v1 = 104.4, H = 10.8, n = 6, d = (v1 - v0) / n, at = (i: number): number => v0 + (i + 0.5) * d;
    const plaster = parts.speckled('#c9c7be', 'rgba(70,70,66,0.18)'); plaster.polygonOffset = false; plaster.map!.repeat.set(0.35, 0.35);
    const lightC = std(0xd9d8d1), cap = std(0xa9a79d);
    b.box(in0, v0, u1, v1, 0, 3.6, M.roof, true); b.box(u0, v0, u1, v1, 3.6, H - 0.6, M.roof, true);
    b.box(u0 - 0.3, v0 - 0.3, in0, v1 + 0.3, 3.35, 3.72, lightC); b.box(u0 - 0.3, v0 - 0.3, in0, v1 + 0.3, 0, 0.12, fair, true);
    const up: Hole[] = [], ground: Hole[] = [{ p: at(0), w: 1.2, y0: 0, y1: 2.4, mat: tealSash, trim: M.white }, { p: at(1), w: 2.4, y0: 1, y1: 2.6, mat: office, trim: M.white }], back: Hole[] = [];
    for (let i = 0; i < n; i++) {
      for (const a of [4.5, 7.7]) { for (const k of [-0.85, 0.85]) up.push({ p: at(i) + k, w: 0.9, y0: a, y1: a + 1.9, mat: slim, trim: black }); }
      if (i > 1) ground.push({ p: at(i), w: 3.7, y0: 0, y1: 2.9, mat: shutter });
      for (const a of [0.9, 4.4]) for (const k of i === 0 ? [0] : [-1.05, 1.05]) back.push({ p: at(i) + k, w: 1.6, y0: i === 0 ? a + 0.8 : a, y1: a + 1.7, mat: steelSash, trim: black });
      back.push({ p: at(i), w: 1.7, y0: 7.9, y1: 9.4, mat: tealSash, trim: black });
    }
    wall(b, 'w', u0, v0, v1, H, up, lightC, { base: 3.6, D: 0.3, cap }); wall(b, 'w', in0, v0, v1, 3.5, ground, plaster, { D: 0.15, ext: 0, coping: false });
    wall(b, 'e', u1, v0, v1, H, back, plaster, { cap }); wall(b, 'n', v0, u0, u1, H, [42, 46.4].map((p): Hole => ({ p, w: 1.8, y0: 4.5, y1: 6.2, mat: slim, trim: black })), lightC, { cap, D: 0.3, base: 3.6 }); wall(b, 'n', v0, in0, u1, 3.6, [], plaster, { ext: 0, coping: false, D: 0.3 });
    wall(b, 's', v1, u0, u1, H, [{ p: 48.8, w: 1, y0: 3.85, y1: 6, mat: M.shutter }, { p: 41.4, w: 2.2, y0: 4.6, y1: 6.2, mat: office, trim: black }, { p: 41.4, w: 2.2, y0: 7.8, y1: 9.4, mat: office, trim: black }], lightC, { cap, D: 0.3, base: 3.6 }); wall(b, 's', v1, in0, u1, 3.6, [{ p: 42.2, w: 1.2, y0: 0, y1: 2.3, mat: M.shutter }], plaster, { ext: 0, coping: false, D: 0.3 });
    for (let i = 0; i <= n; i++) {
      const p = Math.min(v1, Math.max(v0, v0 + i * d));
      bar(b, 'w', u0, p - 0.18, p + 0.18, 3.7, H, 0.3, 0.62, lightC); bar(b, 'e', u1, p - 0.4, p + 0.4, 0, H, 0.38, 0.62, lightC);
      if (i < n) bar(b, 'w', u0, at(i) - 0.12, at(i) + 0.12, 3.7, H - 0.5, 0.3, 0.55, lightC);
      if (i) for (const k of [-0.42, 0.42]) { const v = Math.min(v1 - 0.2, p + k); b.add(new CylinderGeometry(0.16, 0.16, 3.25, 14), lightC, u0 - 0.05, 1.7, v); b.solid(u0 - 0.05, v, 0.3, 3.2, 0.3); }
    }
    for (const q of [3.75, 7.15]) bar(b, 'e', u1, v0, v1, q - 0.12, q + 0.12, 0.38, 0.55, lightC);
    for (const [i, q] of [[1, 3.95], [2, 3.95], [3, 3.95], [4, 3.95], [5, 7.3]] as const) cooler(b, 'e', u1, at(i), q);
    for (const [i, q] of [[1, 6.6], [3, 6.6]] as const) { cooler(b, 'w', u0, at(i) + 1.75, q, 0.3); bar(b, 'w', u0, at(i) + 1.7, at(i) + 1.78, 3.8, q, 0.3, 0.36, M.white); }
    // Porch at the south-west corner, its ramp; open stair on the south end.
    b.box(33, 98.6, u0, 103.4, 3.3, 3.7, lightC); for (const v of [99.7, 101, 102.3]) b.box(33.6, v - 0.42, u0 - 0.6, v + 0.42, 3.27, 3.31, M.dark); for (const v of [98.9, 103.1]) post(b, 33.3, v, 0.36, 0, 3.3, M.steel);
    b.box(33, 101.7, u0 - 0.3, 102, 0, 0.7, fair, true); b.railing([[33.2, 99.2], [u0 - 0.4, 99.2]]);
    b.box(46.6, v1 + 0.3, 50.7, v1 + 2.2, 3.55, 3.8, lightC, true); for (let i = 0; i < 20; i++) b.box(40.6 + i * 0.3, v1 + 0.4, 40.9 + i * 0.3, v1 + 2, Math.max(0, i * 0.19 - 0.25), (i + 1) * 0.19, lightC, true);
    rail(b, [46.7, v1 + 2.1], [50.6, v1 + 2.1], 3.8, M.steel); rail(b, [50.6, v1 + 0.3], [50.6, v1 + 2.1], 3.8, M.steel); for (const u of [47, 50.4]) post(b, u, v1 + 1.9, 0.26, 0, 3.55, lightC);
    b.add(new BoxGeometry(7.1, 0.06, 0.06).rotateZ(0.563), M.steel, 43.6, 2.95, v1 + 1.95); for (let i = 0; i < 20; i += 2) b.box(40.72 + i * 0.3, v1 + 1.92, 40.76 + i * 0.3, v1 + 1.96, (i + 1) * 0.19, (i + 1) * 0.19 + 0.95, M.steel);
    b.units(40, 84, 4, H - 0.6); b.units(40, 92, 3, H - 0.6); b.box(44.5, 79, 49.6, 82.6, H - 0.6, H + 1.6, lightC); b.solar(40, 49, 95, 103, H - 0.6);
    // Ramp in the gap to the laboratory.
    b.add(new BoxGeometry(4.6, 0.1, 1.9).rotateZ(0.08), fair, 39.6, 0.2, 76.3); b.railing([[37.4, 75.4], [41.8, 75.4]]); b.box(42, 75.4, 50.6, 77.2, 0, 0.36, fair, true);
  }
}
