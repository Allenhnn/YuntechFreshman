import {
  BoxGeometry, ConeGeometry, CylinderGeometry, DoubleSide, OctahedronGeometry, PlaneGeometry, type MeshStandardMaterial,
} from 'three';
import { RESTAURANTS, paintLogo } from '../buildings/restaurants';
import { poly, rnd, type P } from './groundMesh';
import type { quarterParts } from './quarterParts';
import type { StoneKit } from './stoneKit';

type Mat = MeshStandardMaterial;
type Site = ReturnType<StoneKit['site']>;

/** Open-branched pine: thin leaning trunk, flat tufts at the ends of the branches. */
export function pine(s: Site, trunk: Mat, leaf: Mat, u: number, v: number, H: number, seed: number, y0 = 0): void {
  s.add(new CylinderGeometry(0.03, 0.085, H, 7), trunk, u, y0 + H / 2, v);
  const n = Math.round(H * 4);
  for (let i = 0; i < n; i++) {
    const t = 0.32 + (0.66 * i) / n, y = y0 + H * t, a = i * 2.4 + seed, r = (1.08 - t) * H * 0.34 * (0.75 + rnd(i + seed) * 0.5), du = Math.cos(a), dv = Math.sin(a);
    s.add(new CylinderGeometry(0.014, 0.026, r, 5).rotateZ(-Math.PI / 2 + 0.16), trunk, u + (du * r) / 2, y + r * 0.08, v + (dv * r) / 2, -a, false);
    for (const k of [0.5, 0.78, 1.02]) s.add(new OctahedronGeometry(0.13 + rnd(i * 3 + seed + k) * 0.13, 1).scale(1.4, 0.6, 1.1), leaf, u + du * r * k, y + r * 0.16 * k + 0.05, v + dv * r * k, a, false);
  }
}

/**
 * 學生餐廳中間的穿廊（照 Google 街景 2024-07 在穿廊裡拍的環景）：方磚地、白色平頂和洗石子樑、圓筒吸頂燈，中央天井下是跟地面齊平的草圃（一棵松、一塊石頭）；
 * 東面深色格框玻璃門與木框海報，西面國際事務處的鏽紅招牌、霧玻璃格窗、白框凸窗和封住的樓梯；南口三格 X 桁架、整排台階和往西折返的坡道。
 * 只有外觀：擋人的部分寫在 plan-234786939.json 的 colliders，導航才看得到。南口外的坡道例外，碰撞在這裡做。
 */
export function buildPassage(kit: StoneKit, parts: ReturnType<typeof quarterParts>, b: Site, stone: Mat, slate: Mat): void {
  const { M, std, canvas } = kit, { words, shrubs } = parts;
  const F = 0.36, C = 3.3, U0 = 29.05, U1 = 37.6, V0 = 66.8, V1 = 84.5;
  const WELL = [31, 72.2, 35.36, 76.35] as const;
  /** Washed pebble finish, paler than the outside walls. */
  const wash = std(0xffffff, { roughness: 0.95, emissive: 0xfff2e0, emissiveIntensity: 0.05, map: canvas(512, 512, (q) => {
    q.fillStyle = '#bdb6a8'; q.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 15000; i++) { const k = rnd(i); q.fillStyle = k > 0.45 ? `rgba(236,230,216,${0.15 + k * 0.3})` : `rgba(92,82,68,${0.12 + k * 0.5})`; q.fillRect(rnd(i + 20000) * 512, rnd(i + 40000) * 512, 2 + k * 2, 2 + k * 2); }
  }, [1 / 2, 1 / 2]) });
  const plaster = std(0xe6e0d5, { emissive: 0xfff2e0, emissiveIntensity: 0.24 }), teak = std(0x56301f, { roughness: 0.7 }), frame = std(0x262b31, { roughness: 0.5 }), rust = std(0x6e3719), timber = std(0x8a5530);
  const frost = std(0xbfcaca, { roughness: 0.35, emissive: 0xbfcaca, emissiveIntensity: 0.12 }), dim = std(0x59656c, { roughness: 0.25, metalness: 0.2 }), lamp = std(0xfff3d6, { emissive: 0xfff0cc, emissiveIntensity: 0.7 });
  const paper = std(0xf2efe6), soil = std(0x4f7a2c, { roughness: 1 }), blade = std(0x6fa23a, { side: DoubleSide, roughness: 1 }), bark = std(0x6b4f3c), needle = std(0x4e7d3f, { roughness: 1, flatShading: true }), rock = std(0x85837c, { flatShading: true });
  const mesh = std(0xffffff, { roughness: 0.6, map: canvas(128, 128, (q) => {
    q.fillStyle = '#2b2b2c'; q.fillRect(0, 0, 128, 128); q.strokeStyle = '#6d675d'; q.lineWidth = 3;
    for (let k = -128; k <= 256; k += 32) { q.beginPath(); q.moveTo(k, 0); q.lineTo(k + 128, 128); q.moveTo(k + 128, 0); q.lineTo(k, 128); q.stroke(); }
  }, [1, 1]) });
  const paver = std(0xffffff, { roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, map: canvas(512, 512, (q) => {
    q.fillStyle = '#77756e'; q.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 256; i++) { const k = Math.round(rnd(i) * 22); q.fillStyle = `rgb(${156 + k},${153 + k},${145 + k})`; q.fillRect((i % 16) * 32 + 1, (i >> 4) * 32 + 1, 30, 30); }
  }, [1 / 2.4, 1 / 2.4]) });
  const band = std(0x6f7072, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  /** Sheet facing east (1) or west (−1) at u. */
  const face = (u: number, v: number, y: number, w: number, h: number, mat: Mat, out: 1 | -1): void => { b.add(new PlaneGeometry(w, h), mat, u, y, v, (out * Math.PI) / 2, false); };
  const flat = (u0: number, v0: number, u1: number, v1: number, y: number, mat: Mat): void => { b.add(poly([[u0, v0], [u0, v1], [u1, v1], [u1, v0]], y, 1), mat, 0, 0, 0, 0, false); };
  /** The four strips between an outer and an inner rectangle. */
  const around = ([a0, c0, a1, c1]: readonly [number, number, number, number], [i0, k0, i1, k1]: readonly [number, number, number, number], make: (u0: number, v0: number, u1: number, v1: number) => void): void => {
    make(a0, c0, a1, k0); make(a0, k1, a1, c1); make(a0, k0, i0, k1); make(i1, k0, a1, k1);
  };

  // ---------------------------------------------------------------- Floor, garden
  const BED = [31.1, 72.3, 35.3, 76.3] as const;
  around([U0, V0, U1, V1], BED, (u0, v0, u1, v1) => flat(u0, v0, u1, v1, F + 0.006, paver));
  around([30.55, 71.75, 35.85, 76.85], [30.8, 72, 35.6, 76.6], (u0, v0, u1, v1) => flat(u0, v0, u1, v1, F + 0.01, band));
  b.box(BED[0], BED[1], BED[2], BED[3], F, F + 0.05, soil);
  around([BED[0] - 0.08, BED[1] - 0.08, BED[2] + 0.08, BED[3] + 0.08], BED, (u0, v0, u1, v1) => b.box(u0, v0, u1, v1, F, F + 0.1, M.plinth));
  for (const [u0, v0, u1, v1, n] of [[31.25, 72.45, 35.15, 72.8, 16], [31.25, 75.8, 35.15, 76.15, 16], [31.25, 72.8, 31.6, 75.8, 12], [34.8, 72.8, 35.15, 75.8, 12]] as const) shrubs(b, u0, v0, u1, v1, n, F + 0.24, 0.25);
  for (let i = 0; i < 170; i++) b.add(new ConeGeometry(0.045, 0.22 + rnd(i) * 0.2, 3).rotateX((rnd(i + 9) - 0.5) * 0.7), blade, 31.7 + rnd(i * 3 + 1) * 3, F + 0.16, 72.9 + rnd(i * 5 + 2) * 2.8, i, false);
  b.add(new OctahedronGeometry(0.5, 1).scale(1, 0.85, 0.7), rock, 34.2, F + 0.22, 73.6, 0.6); b.add(new OctahedronGeometry(0.26, 1).scale(1.2, 0.7, 1), rock, 33.7, F + 0.12, 74.1, 2);
  pine(b, bark, needle, 33, 74.5, 5.6, 1.7, F);

  // ---------------------------------------------------------------- Ceiling, beams, lamps
  around([U0, V0, U1, V1], WELL, (u0, v0, u1, v1) => b.box(u0, v0, u1, v1, C - 0.07, C - 0.012, plaster));
  const LOW = 2.97, beam = (u0: number, v0: number, u1: number, v1: number): void => b.box(u0, v0, u1, v1, LOW, C - 0.06, wash);
  for (const [v0, v1] of [[V0, 67.15], [80.35, 80.7], [84.15, V1]] as const) beam(U0, v0, U1, v1);
  for (const [v0, v1] of [[71.85, 72.2], [76.35, 76.7]] as const) beam(U0, v0, U1, v1);
  beam(30.65, 72.2, 31, 76.35); beam(35.36, 72.2, 35.71, 76.35);
  for (const u of [30.2, 33.3, 36.4]) for (const v of [69.5, 74.3, 78.5, 82.4]) {
    if (v === 74.3 && u === 33.3) continue;
    b.add(new CylinderGeometry(0.1, 0.1, 0.24, 14), plaster, u, C - 0.19, v, 0, false); b.add(new CylinderGeometry(0.08, 0.08, 0.01, 14), lamp, u, C - 0.315, v, 0, false);
  }

  // ---------------------------------------------------------------- East wall: piers, glazed bays
  const E1 = 37.52, E0 = 37.22;
  for (const [v0, v1] of [[V0, 69.05], [70.1, 71], [73.6, 75.3], [77.9, 79.1], [81.7, V1]] as const) b.box(E0, v0, E1, v1, 0, C - 0.06, wash);
  for (const [v0, v1] of [[69.05, 70.1], [71, 73.6], [75.3, 77.9], [79.1, 81.7]] as const) b.box(E0, v0, E1, v1, 2.93, C - 0.06, wash);
  for (const [v0, v1] of [[V0, 69.05], [70.1, 71], [73.6, 75.3], [77.9, 79.1], [81.7, V1]] as const) b.box(E0 - 0.02, v0 + 0.01, E0, v1 - 0.01, F, F + 0.42, M.plinth);
  /** Dark framed bay: solid panel on top, diamond mesh, glass below. */
  const bay = (u: number, v0: number, v1: number, n: number): void => {
    b.box(u, v0, u + 0.04, v1, 2.62, 2.93, frame); b.box(u, v0, u + 0.04, v1, 1.95, 2.62, mesh); b.box(u, v0, u + 0.04, v1, F, 1.95, dim);
    for (let k = 0; k <= n; k++) { const v = Math.min(v1 - 0.08, Math.max(v0, v0 + ((v1 - v0) * k) / n - 0.04)); b.box(u - 0.06, v, u, v + 0.08, F, 2.93, frame); }
    for (const y of [F, 1.9, 2.58, 2.86]) b.box(u - 0.055, v0, u, v1, y, y + 0.08, frame);
  };
  bay(37.5, 75.4, 77.8, 3); bay(37.38, 69.05, 70.1, 2);
  for (const [v, y, w, h, m] of [[75.85, 1.35, 0.26, 0.36, paper], [76.55, 1.5, 0.3, 0.4, M.orange], [76.6, 1.12, 0.42, 0.28, paper], [77.35, 1.3, 0.36, 0.5, paper]] as const) face(37.49, v, y, w, h, m, -1);
    for (const [v, text] of [[74.45, '今日菜單'], [78.5, '營業時間'], [82.9, '公佈欄']] as const) {
    b.box(E0 - 0.05, v - 0.43, E0, v + 0.43, 0.95, 2.1, timber); face(E0 - 0.056, v, 1.525, 0.72, 1.01, words(0.72, 1.01, [[text, 0.1, 0.12], ['————', 0.05, 0.24], ['11:00 – 13:30', 0.07, 0.42], ['17:00 – 19:00', 0.07, 0.56]], '#50463c', '#f1eee5'), -1);
  }
  // 猴子食堂's banners on weighted poles, lettered like the sign over its counter.
  {
    const R = RESTAURANTS.monkey, cloth = std(0xffffff, { roughness: 0.8, map: canvas(256, 762, (q) => {
      q.fillStyle = R.color; q.fillRect(0, 0, 256, 762); q.fillStyle = R.accent; q.fillRect(0, 742, 256, 20); q.fillRect(0, 0, 256, 12);
      paintLogo(q, 'monkey', 128, 112, 176);
      q.fillStyle = R.ink; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = "900 118px 'PingFang TC', 'Noto Sans TC', system-ui, sans-serif";
      [...R.name].forEach((c, i) => q.fillText(c, 128, 272 + i * 126));
    }) });
    for (const [u, v] of [[36.85, 75], [36.85, 78.15]] as const) {
      b.add(new CylinderGeometry(0.19, 0.22, 0.09, 14), M.steel, u, F + 0.045, v); b.add(new CylinderGeometry(0.014, 0.014, 1.75, 6), M.white, u, F + 0.9, v);
      for (const out of [1, -1] as const) face(u + out * 0.008, v + 0.24, 1.42, 0.42, 1.25, cloth, out);
    }
  }
  // Shop sign hung at the south mouth, the i郵箱 parcel lockers at the north one.
  b.box(36.25, 83.86, 37.2, 83.98, 2.05, 2.9, std(0xa32a2c));
  const shops = words(0.95, 0.85, [['猩猩複合式餐飲', 0.13, 0.3], ['猴子食堂', 0.2, 0.62]], '#fff3dc', '#a32a2c');
  b.add(new PlaneGeometry(0.95, 0.85), shops, 36.725, 2.475, 83.985, 0, false); b.add(new PlaneGeometry(0.95, 0.85), shops, 36.725, 2.475, 83.855, Math.PI, false);
  {
    const u0 = 36.42, v0 = 67.3, v1 = 69.02, H = 2.4, W = v1 - v0, sans = "'Noto Sans TC','Microsoft JhengHei',sans-serif";
    const lit = (w: number, h: number, glow: number, paint: (q: CanvasRenderingContext2D) => void): Mat => { const map = canvas(w, h, paint); return std(0xffffff, { roughness: 0.45, map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow }); };
    const text = (q: CanvasRenderingContext2D, t: string, x: number, y: number, size: number, ink: string, weight = 700, max?: number): void => { q.fillStyle = ink; q.font = `${weight} ${size}px ${sans}`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(t, x, y, max); };
    /** The i郵箱 mark: slanted blue i, green characters with a white edge. */
    const mark = (q: CanvasRenderingContext2D, x: number, y: number, size: number): void => {
      q.save(); q.translate(x, y); q.transform(1, 0, -0.14, 1, 0, 0); q.textAlign = 'left'; q.textBaseline = 'middle'; q.lineJoin = 'round'; q.strokeStyle = '#ffffff'; q.lineWidth = size * 0.16;
      for (const pass of [0, 1]) for (const [t, dx, ink, s] of [['i', 0, '#1f86d8', 1.25], ['郵箱', size * 0.44, '#3fae3a', 1]] as const) { q.font = `900 ${size * s}px ${sans}`; q.fillStyle = ink; if (pass) q.fillText(t, dx, 0); else q.strokeText(t, dx, 0); }
      q.restore();
    };
    b.box(u0, v0, 37.22, v1, F + 0.08, H, paper); b.box(u0 + 0.05, v0 + 0.03, 37.2, v1 - 0.03, F, F + 0.08, frame);
    // Front: locker doors, control panel with two screens, directions, the green sweep with the mark.
    const front = lit(1024, 1166, 0.16, (q) => {
      q.fillStyle = '#eceef0'; q.fillRect(0, 0, 1024, 1166);
      q.fillStyle = '#7cc142'; q.beginPath(); q.moveTo(1024, 300); q.lineTo(1024, 1166); q.lineTo(742, 1166); q.closePath(); q.fill();
      q.fillStyle = 'rgba(255,255,255,0.35)'; q.beginPath(); q.moveTo(1024, 300); q.lineTo(1024, 420); q.lineTo(790, 1166); q.lineTo(742, 1166); q.closePath(); q.fill();
      q.strokeStyle = '#9ba1a6'; q.lineWidth = 3;
      const doors = (x0: number, x1: number, ys: readonly number[]): void => { ys.slice(1).forEach((y, i) => { q.strokeRect(x0, ys[i]!, x1 - x0, y - ys[i]!); q.fillStyle = '#8b9196'; q.fillRect(x1 - 18, (y + ys[i]!) / 2 - 7, 6, 14); }); };
      doors(4, 214, [4, 132, 260, 388, 516, 644, 772, 900, 1030, 1162]); doors(786, 1020, [4, 132, 260, 388, 516, 644, 772, 900, 1030, 1162]); doors(540, 786, [772, 900, 1030, 1162]); q.strokeRect(214, 4, 326, 1158); q.strokeRect(540, 4, 246, 768);
      // Control panel.
      q.fillStyle = '#2f8f3a'; q.fillRect(232, 18, 290, 52); text(q, '雲林科技大學 i郵箱', 377, 45, 29, '#ffffff', 700, 276);
      q.fillStyle = '#16202a'; q.fillRect(232, 82, 290, 176); q.fillStyle = '#3aa0e0'; q.fillRect(242, 92, 270, 156);
      q.fillStyle = '#f0c39a'; q.beginPath(); q.arc(318, 168, 34, 0, 7); q.fill(); q.fillStyle = '#2f8f3a'; q.fillRect(284, 120, 68, 24); q.fillRect(276, 202, 84, 46); text(q, '取件', 436, 146, 46, '#ffffff'); text(q, '寄件', 436, 204, 46, '#fff3a0');
      q.fillStyle = '#20262c'; q.fillRect(240, 286, 210, 176); q.fillStyle = '#d9f0ff'; q.fillRect(250, 296, 190, 156);
      for (let i = 0; i < 6; i++) { q.fillStyle = ['#7cc142', '#f6a623', '#4aa3df', '#e8594f', '#7cc142', '#4aa3df'][i]!; q.fillRect(260 + (i % 3) * 60, 310 + (i >> 1 >> 1 || (i > 2 ? 1 : 0)) * 70, 50, 56); }
      q.fillStyle = '#c9ced2'; q.fillRect(462, 300, 62, 150); q.fillStyle = '#3c4349'; q.fillRect(474, 318, 38, 60);
      for (const [x, y, w, h] of [[244, 500, 76, 76], [336, 500, 84, 76], [436, 500, 84, 76], [244, 618, 120, 66], [392, 618, 128, 66]] as const) { q.fillStyle = '#b6bcc1'; q.fillRect(x, y, w, h); q.fillStyle = '#272d32'; q.fillRect(x + 12, y + h / 2 - 7, w - 24, 14); q.fillStyle = '#2f8f3a'; q.fillRect(x, y + h, w, 12); }
      for (const [x, ink, t] of [[240, '#2f8f3a', '寄件'], [384, '#c9302c', '取件']] as const) { q.fillStyle = ink; q.fillRect(x, 772, 136, 250); q.fillStyle = '#ffffff'; q.fillRect(x + 12, 832, 112, 176); text(q, t, x + 68, 802, 40, '#ffffff'); q.fillStyle = ink; for (let i = 0; i < 5; i++) q.fillRect(x + 24, 850 + i * 31, 88 - (i % 2) * 24, 12); }
      // Notices, directions in green rounds.
      q.fillStyle = '#1f7a3a'; q.fillRect(566, 22, 90, 112); text(q, '雲科大', 611, 58, 27, '#ffffff'); text(q, 'i郵箱', 611, 98, 27, '#ffffff'); q.fillStyle = '#ffffff'; q.fillRect(668, 22, 106, 112); q.fillStyle = '#3a4046'; for (let i = 0; i < 7; i++) q.fillRect(678, 34 + i * 14, 84 - (i % 3) * 16, 5);
      for (let i = 0; i < 8; i++) { const x = 592 + (i % 4) * 116, y = 470 + (i >> 2) * 132; q.fillStyle = '#3fae3a'; q.beginPath(); q.arc(x, y, 46, 0, 7); q.fill(); q.fillStyle = '#ffffff'; q.beginPath(); q.arc(x, y, 38, 0, 7); q.fill(); text(q, ['掃碼', '輸入', '開門', '取件', '填單', '付款', '放入', '完成'][i]!, x, y, 29, '#1f7a3a'); }
      q.fillStyle = '#23292e'; q.fillRect(556, 676, 216, 78); text(q, '各箱門規格', 664, 696, 26, '#f6e27a'); q.fillStyle = '#f6e27a'; for (let i = 0; i < 2; i++) q.fillRect(572, 718 + i * 16, 184, 6);
      mark(q, 566, 330, 148);
    });
    face(u0 - 0.008, (v0 + v1) / 2, (F + 0.08 + H) / 2, W, H - F - 0.08, front, -1);
    // Hooded upper screen, tilted touch screen with the scanner beside it, door handles of the big drawers.
    const px = (x: number): number => v0 + (x * W) / 1024, py = (y: number): number => H - (y * (H - F - 0.08)) / 1166;
    b.box(u0 - 0.07, px(226), u0, px(528), py(80), py(72), M.plinth); b.box(u0 - 0.05, px(458), u0, px(528), py(456), py(296), M.plinth); b.box(u0 - 0.06, px(234), u0, px(456), py(474), py(464), frame);
    for (const x of [214, 540, 786]) b.box(u0 - 0.014, px(x) - 0.006, u0, px(x) + 0.006, F + 0.08, H, M.steel);
    // Light box over it.
    const sign = lit(1024, 256, 0.55, (q) => {
      q.fillStyle = '#f4f1fb'; q.fillRect(0, 0, 1024, 256); mark(q, 34, 130, 168);
      q.strokeStyle = '#e8559b'; q.lineWidth = 12; q.beginPath(); q.arc(566, 108, 74, 0.5, 5.9); q.stroke(); text(q, '24', 566, 92, 66, '#e8559b', 900); text(q, '小時', 566, 142, 36, '#e8559b');
      q.fillStyle = '#e0352f'; q.fillRect(470, 196, 192, 46); text(q, '60~70cm', 566, 220, 36, '#ffffff'); text(q, '全年無休', 842, 84, 84, '#2468c8', 900, 330);
      q.fillStyle = '#3fae3a'; q.fillRect(680, 150, 66, 66); q.fillRect(756, 150, 66, 66); text(q, '取', 713, 184, 50, '#ffffff'); text(q, '寄', 789, 184, 50, '#ffffff'); text(q, '郵件服務', 918, 184, 46, '#2f8f3a', 700, 180);
    });
    b.box(u0 - 0.2, v0 - 0.02, 37.22, v1 + 0.02, H, H + 0.47, M.white); face(u0 - 0.208, (v0 + v1) / 2, H + 0.235, W, 0.43, sign, -1);
    // Poster on the glass beside it, the red mat before the open door.
    face(37.3, 69.56, 1.5, 0.66, 0.9, lit(384, 524, 0.1, (q) => {
      q.fillStyle = '#eef8ff'; q.fillRect(0, 0, 384, 524); text(q, '網路購物', 192, 62, 72, '#e0352f', 900); text(q, '取貨新選擇', 192, 132, 50, '#2468c8'); mark(q, 62, 218, 96);
      q.fillStyle = '#f0c39a'; q.beginPath(); q.arc(262, 372, 62, 0, 7); q.fill(); q.fillStyle = '#2f8f3a'; q.fillRect(196, 290, 132, 44); q.fillRect(206, 430, 112, 94); q.fillStyle = '#20262c'; for (const x of [240, 284]) { q.beginPath(); q.arc(x, 370, 7, 0, 7); q.fill(); } q.fillStyle = '#c98a4b'; q.fillRect(50, 380, 120, 96); q.fillStyle = '#a86e35'; q.fillRect(104, 380, 12, 96);
    }), -1);
    flat(36.08, 71.4, 37.12, 73.2, F + 0.014, std(0x7a2b2b, { roughness: 1, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }));
  }

  // ---------------------------------------------------------------- West wall
  const X = U0 + 0.12, W = X + 0.2, /* the room wall behind ends at 29.20 */ west = (v0: number, v1: number, y0 = 0, y1 = C - 0.06): void => b.box(U0 - 0.02, v0, W, v1, y0, y1, wash);
  for (const [v0, v1] of [[V0, 72.6], [76.4, 77.1], [79.5, 80.88], [83.8, V1]] as const) west(v0, v1);
  west(72.6, 76.4, 0, 0.7); west(72.6, 76.4, 2.9); west(77.1, 79.5, 2.95); west(80.88, 83.8, 3.1);
  // Frosted window of 4 × 5 panes: pale above, dark below.
  b.box(X + 0.1, 72.6, X + 0.14, 76.4, 1.55, 2.9, frost); b.box(X + 0.1, 72.6, X + 0.14, 76.4, 0.7, 1.55, dim);
  for (let k = 0; k <= 4; k++) b.box(X + 0.13, 72.6 + k * 0.93, X + 0.19, 72.68 + k * 0.93, 0.7, 2.9, frame);
  for (let k = 0; k <= 5; k++) b.box(X + 0.13, 72.6, X + 0.19, 76.4, 0.7 + k * 0.428, 0.76 + k * 0.428, frame);
  // White box window standing out of the wall.
  for (const [v0, v1, y0, y1] of [[67.3, 71.4, 0.78, 0.96], [67.3, 71.4, 2.62, 2.8], [67.3, 67.46, 0.96, 2.62], [71.24, 71.4, 0.96, 2.62]] as const) b.box(W, v0, W + 0.36, v1, y0, y1, M.white);
  b.box(W, 67.46, W + 0.2, 71.24, 0.96, 2.62, M.glass); for (let k = 1; k < 4; k++) b.box(W + 0.2, 67.46 + k * 0.945 - 0.03, W + 0.25, 67.46 + k * 0.945 + 0.03, 0.96, 2.62, frame);
  // 國際事務處: rust-coloured board over dark double doors.
  b.box(X + 0.05, 77.1, W + 0.03, 79.5, 2.2, 2.95, rust); face(W + 0.036, 78.3, 2.575, 2.3, 0.72, words(2.3, 0.72, [['國際事務處', 0.4, 0.34], ['Office of International Affairs', 0.19, 0.76]], '#f4efe6', '#6e3719'), 1);
  b.box(X + 0.06, 77.1, X + 0.1, 79.5, F, 2.2, dim);
  for (const v of [77.1, 77.62, 78.26, 78.9, 79.42]) b.box(X + 0.1, v, X + 0.17, v + 0.08, F, 2.2, frame);
  for (const y of [F, 1.25, 2.12]) b.box(X + 0.1, 77.1, X + 0.165, 79.5, y, y + 0.08, frame);
  for (const v of [78.16, 78.4]) b.box(X + 0.18, v, X + 0.22, v + 0.03, 1.05, 1.5, M.steel);
  // ATM sign, direction board, the closed stair.
  const berry = '#a8327c', bot = (w: number, h: number, paint: (q: CanvasRenderingContext2D) => void): Mat => { const map = canvas(w, h, paint); return std(0xffffff, { roughness: 0.45, map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.3 }); };
  b.box(W, 80.55, W + 0.75, 80.7, 2.25, 2.85, M.white); { const atm = words(0.75, 0.6, [['臺灣銀行', 0.25, 0.26], ['ATM', 0.4, 0.66]], '#ffffff', berry); b.add(new PlaneGeometry(0.75, 0.6), atm, W + 0.375, 2.55, 80.706, 0, false); b.add(new PlaneGeometry(0.75, 0.6), atm, W + 0.375, 2.55, 80.544, Math.PI, false); }
  // 臺灣銀行's ATM built into the recess beside the stair: grey surround, magenta light boxes, dark blue machine.
  {
    const u = 28.95, v0 = 80.9, v1 = 81.95, c = (v0 + v1) / 2, w = v1 - v0, shellGrey = std(0xaeb2b6, { roughness: 0.45, metalness: 0.35 }), navy = std(0x1b2436, { roughness: 0.4 }), font = "'Noto Sans TC','Microsoft JhengHei',sans-serif";
    b.box(27.9, v0, u, v1, F, 2.8, shellGrey);
    b.box(u, v0 + 0.02, u + 0.09, v1 - 0.02, 2.42, 2.76, M.white);
    face(u + 0.096, c, 2.59, w - 0.08, 0.31, bot(1024, 328, (q) => {
      q.fillStyle = berry; q.fillRect(0, 0, 1024, 328); q.strokeStyle = '#ffffff'; q.lineWidth = 12; q.beginPath(); q.arc(128, 164, 78, 0, 7); q.stroke(); q.lineWidth = 9; q.beginPath(); q.ellipse(128, 164, 34, 78, 0, 0, 7); q.moveTo(50, 164); q.lineTo(206, 164); q.stroke();
      q.fillStyle = '#ffffff'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = `900 150px ${font}`; q.fillText('臺灣銀行', 620, 126, 720); q.font = `700 62px ${font}`; q.fillText('BANK OF TAIWAN', 620, 254, 720);
    }), 1);
    b.box(u, v0 + 0.1, u + 0.05, v1 - 0.1, 2, 2.36, navy);
    face(u + 0.056, c, 2.18, w - 0.26, 0.31, bot(1024, 402, (q) => {
      q.fillStyle = '#c04a95'; q.fillRect(0, 0, 1024, 402); q.fillStyle = '#ffffff'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = `900 104px ${font}`; q.fillText('自動櫃員機 ATM', 512, 76);
      q.font = `700 46px ${font}`; q.textAlign = 'left'; ['• 提款／存款', '• 轉帳', '• 餘額查詢', '• 繳費／繳稅'].forEach((t, i) => q.fillText(t, 70, 178 + i * 58)); ['Withdrawal / Deposit', 'Transfer', 'Balance Inquiry', 'Bill Payment'].forEach((t, i) => q.fillText(t, 480, 178 + i * 58));
    }), 1);
    // Machine: screen and slots upright, the keypad on a shelf under them.
    b.box(u, v0 + 0.16, u + 0.07, v1 - 0.16, 1.22, 1.94, navy);
    face(u + 0.076, c, 1.58, w - 0.34, 0.7, bot(710, 700, (q) => {
      q.fillStyle = '#1b2436'; q.fillRect(0, 0, 710, 700); q.fillStyle = '#0c1018'; q.fillRect(60, 40, 450, 380); q.fillStyle = '#bfe6ff'; q.fillRect(76, 56, 418, 348);
      q.fillStyle = berry; q.fillRect(76, 56, 418, 76); q.fillStyle = '#ffffff'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = `900 48px ${font}`; q.fillText('臺灣銀行', 285, 96); q.fillStyle = '#1b2a4a'; q.font = `700 46px ${font}`; q.fillText('請插入金融卡', 285, 190);
      for (let i = 0; i < 4; i++) { q.fillStyle = '#2f6fb0'; q.fillRect(96 + (i % 2) * 200, 240 + (i >> 1) * 76, 176, 58); q.fillStyle = '#ffffff'; q.font = `700 34px ${font}`; q.fillText(['提款', '轉帳', '存款', '查詢'][i]!, 184 + (i % 2) * 200, 270 + (i >> 1) * 76); }
      q.fillStyle = '#4d596e'; q.fillRect(550, 60, 120, 110); q.fillRect(550, 210, 120, 90); q.fillStyle = '#49e07a'; q.fillRect(566, 92, 88, 14); q.fillStyle = '#05070b'; q.fillRect(566, 122, 88, 16); q.fillRect(566, 250, 88, 14);
      q.fillStyle = '#8b94a3'; q.fillRect(80, 480, 430, 130); q.fillStyle = '#05070b'; q.fillRect(110, 530, 370, 30); q.fillStyle = '#4d596e'; q.fillRect(550, 480, 120, 130);
    }), 1);
    b.box(u, v0 + 0.16, u + 0.22, v1 - 0.16, 1.02, 1.2, navy);
    { const pad = new PlaneGeometry(0.34, 0.15).rotateX(-Math.PI / 2).rotateY(Math.PI / 2); b.add(pad, bot(340, 150, (q) => { q.fillStyle = '#3a4456'; q.fillRect(0, 0, 340, 150); for (let i = 0; i < 16; i++) { q.fillStyle = i % 4 === 3 ? ['#d6453a', '#e9b93a', '#3fae3a', '#cfd4da'][i >> 2]! : '#cfd4da'; q.fillRect(14 + (i % 4) * 82, 8 + (i >> 2) * 35, 68, 27); } }), u + 0.13, 1.204, c, 0, false); }
    b.box(u, v0 + 0.1, u + 0.02, v1 - 0.1, F + 0.08, 0.98, std(0x8f959b, { roughness: 0.5, metalness: 0.3 })); b.box(u + 0.02, v1 - 0.24, u + 0.03, v1 - 0.18, 0.7, 0.76, M.dark);
  }
  b.box(W - 0.05, 83.55, W + 0.1, 84.4, F, 2.55, rust); face(W + 0.106, 83.975, 1.5, 0.8, 2, words(0.8, 2, [['↖ 國際事務處', 0.055, 0.14], ['↑ 活動中心', 0.055, 0.25], ['→ 學生餐廳', 0.055, 0.36], ['← 廁所', 0.055, 0.5]], '#f4efe6', '#6e3719'), 1);
  for (let i = 0; i < 10; i++) b.box(28.55 - i * 0.3, 82, 28.85 - i * 0.3, 83.75, F, F + (i + 1) * 0.18, M.plinth);
  b.box(25.62, 80.65, 25.7, 84, F, C - 0.06, wash); b.box(25.7, 80.65, 29.03, 81.95, C - 0.5, C - 0.06, plaster);
  for (const h of [0.5, 0.9]) b.add(new BoxGeometry(3.45, 0.045, 0.045).rotateZ(-Math.atan2(1.62, 2.7)), M.steel, 27.3, F + 1 + h, 82.06, 0, false);
  for (let i = 0; i < 4; i++) b.box(28.5 - i * 0.9, 82, 28.54 - i * 0.9, 82.04, F + 0.18 + i * 0.54, F + 1.2 + i * 0.54, M.steel);
  for (const y of [0.55, 0.85]) b.box(29, 82.04, 29.03, 83.78, F + y, F + y + 0.035, M.orange);
  face(29.05, 82.9, F + 0.72, 0.9, 0.34, words(0.9, 0.34, [['禁止進入', 0.55, 0.5]], '#ffffff', '#b3242b'), 1);

  // Dark picnic tables; the one in the south half stands the other way round.
  for (const [u, v, long] of [[32.6, 69.3, true], [32.3, 79.2, false]] as const) {
    const plank = (a0: number, c0: number, a1: number, c1: number, y0: number, y1: number): void => { if (long) b.box(u + a0, v + c0, u + a1, v + c1, y0, y1, teak); else b.box(u + c0, v + a0, u + c1, v + a1, y0, y1, teak); };
    for (let k = 0; k < 4; k++) plank(-0.95, -0.37 + k * 0.19, 0.95, -0.2 + k * 0.19, F + 0.7, F + 0.75);
    for (const c of [-0.78, 0.54]) for (const k of [0, 0.125]) plank(-0.95, c + k, 0.95, c + k + 0.11, F + 0.41, F + 0.46);
    for (const a of [-0.68, 0.6]) {
      plank(a, -0.78, a + 0.08, 0.78, F + 0.33, F + 0.41); plank(a, -0.36, a + 0.08, 0.36, F + 0.62, F + 0.7);
      for (const d of [-1, 1]) { const leg = new BoxGeometry(0.08, 0.78, 0.09).rotateX(d * 0.5); b.add(long ? leg : leg.rotateY(Math.PI / 2), teak, long ? u + a + 0.04 : u - d * 0.42, F + 0.34, long ? v - d * 0.42 : v + a + 0.04); }
    }
  }

  // ---------------------------------------------------------------- North mouth: outside face of the closed corner
  b.box(35.5, 66.5, 37.24, 67.27, 0, C - 0.06, wash);
  b.box(24, 63.55, 35.4, 66.8, 3.6, 3.68, M.coping);

  // ---------------------------------------------------------------- South mouth: three-bay truss, full-width steps, ramp folding back to the west
  const T0 = 29.1, T1 = 37.7;
  for (const [y0, y1] of [[3.26, 3.66], [5.78, 6.12]] as const) b.box(T0, V1, T1, V1 + 0.34, y0, y1, stone);
  for (let k = 0; k <= 3; k++) { const u = T0 + 0.13 + (k * (T1 - T0 - 0.26)) / 3; b.box(u - 0.13, V1, u + 0.13, V1 + 0.3, 3.66, 5.78, M.white); }
  for (let k = 0; k < 3; k++) for (const d of [1, -1]) {
    const w = (T1 - T0 - 0.26) / 3, u = T0 + 0.13 + (k + 0.5) * w;
    b.add(new BoxGeometry(Math.hypot(w - 0.26, 2.1), 0.2, 0.14).rotateZ(d * Math.atan2(2.1, w - 0.26)), M.white, u, 4.72, V1 + 0.14 + d * 0.02);
  }
  const S1 = 38.6;
  for (const [v, h] of [[86.3, F], [87.1, 0.24], [87.9, 0.12]] as const) b.box(U0, V1, S1, v, 0, h, M.plinth);
  flat(U0, V1, S1, 86.28, F + 0.006, paver);
  /** White two-bar handrail following a slope. */
  const rail = (p: P, q: P, y0: number, y1: number, solid = true): void => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), turn = -Math.atan2(q[1] - p[1], q[0] - p[0]), n = Math.max(1, Math.round(l / 1.1));
    for (const h of [0.45, 0.92]) b.add(new BoxGeometry(Math.hypot(l, y1 - y0), 0.06, 0.06).rotateZ(Math.atan2(y1 - y0, l)), M.white, (p[0] + q[0]) / 2, (y0 + y1) / 2 + h, (p[1] + q[1]) / 2, turn);
    for (let i = 0; i <= n; i++) { const y = y0 + ((y1 - y0) * i) / n; b.box(p[0] + ((q[0] - p[0]) * i) / n - 0.03, p[1] + ((q[1] - p[1]) * i) / n - 0.03, p[0] + ((q[0] - p[0]) * i) / n + 0.03, p[1] + ((q[1] - p[1]) * i) / n + 0.03, y, y + 0.95, M.white); }
    if (solid) b.solid((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, l, 1, 0.07, Math.min(y0, y1), turn);
  };
  /** Sloping run along u with a kerb on its outer sides; stepped solids under it. */
  const run = (ua: number, ub: number, v0: number, v1: number, ya: number, yb: number): void => {
    const n = 12, L = ub - ua;
    for (let i = 0; i < n; i++) b.solid(ua + (L * (i + 0.5)) / n, (v0 + v1) / 2, Math.abs(L) / n, Math.max(0.02, ya + ((yb - ya) * (i + 0.5)) / n), v1 - v0);
    b.add(new BoxGeometry(Math.hypot(L, yb - ya), 0.4, v1 - v0).translate(0, -0.2, 0).rotateZ(Math.atan2(yb - ya, L) * 1), M.plinth, (ua + ub) / 2, (ya + yb) / 2, (v0 + v1) / 2);
  };
  b.box(27.6, 84.9, U0, 86.3, 0, F, M.plinth, true); b.box(21.2, 84.9, 22.6, 87.9, 0, 0.18, M.plinth, true);
  run(22.6, 27.6, 84.9, 86.3, 0.18, F); run(22.6, 27.4, 86.5, 87.9, 0.18, 0.02);
  rail([22.6, 86.4], [27.6, 86.4], 0.18, F); rail([27.6, 86.3], [29.05, 86.3], F, F); rail([21.25, 87.85], [27.4, 87.85], 0.18, 0.04); rail([21.25, 84.95], [21.25, 87.85], 0.18, 0.18);
  rail([38.52, 84.9], [38.52, 86.3], F, F); rail([38.52, 86.3], [38.52, 88.2], F, 0.06);
  b.box(37.75, V1 + 0.02, 38.66, V1 + 0.26, 0, 7.9, slate);
}
