import {
  BoxGeometry, ConeGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, OctahedronGeometry, PlaneGeometry, Shape, type MeshStandardMaterial,
} from 'three';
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
  const paper = std(0xf2efe6), lime = std(0x6fae2c), soil = std(0x4f7a2c, { roughness: 1 }), blade = std(0x6fa23a, { side: DoubleSide, roughness: 1 }), bark = std(0x6b4f3c), needle = std(0x4e7d3f, { roughness: 1, flatShading: true }), rock = std(0x85837c, { flatShading: true });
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
  face(37.37, 69.7, 1.5, 0.3, 0.42, paper, -1);
  for (const [v, text] of [[74.45, '今日菜單'], [78.5, '營業時間'], [82.9, '公佈欄']] as const) {
    b.box(E0 - 0.05, v - 0.43, E0, v + 0.43, 0.95, 2.1, timber); face(E0 - 0.056, v, 1.525, 0.72, 1.01, words(0.72, 1.01, [[text, 0.1, 0.12], ['————', 0.05, 0.24], ['11:00 – 13:30', 0.07, 0.42], ['17:00 – 19:00', 0.07, 0.56]], '#50463c', '#f1eee5'), -1);
  }
  // Pink banners on weighted poles.
  for (const [u, v] of [[36.85, 75], [36.85, 78.15], [35.95, 67]] as const) {
    b.add(new CylinderGeometry(0.19, 0.22, 0.09, 14), M.steel, u, F + 0.045, v); b.add(new CylinderGeometry(0.014, 0.014, 1.75, 6), M.white, u, F + 0.9, v);
    const cloth = words(0.42, 1.25, [...'幸福御弁當'].map((c, i) => [c, 0.15, 0.13 + i * 0.185] as const), '#6b2230', '#eab9c4');
    for (const out of [1, -1] as const) face(u + out * 0.008, v + 0.24, 1.42, 0.42, 1.25, cloth, out);
  }
  // Shop sign hung at the south mouth, the lunch-box machine (幸福御弁當) under its green awning at the north one.
  b.box(36.25, 83.86, 37.2, 83.98, 2.05, 2.9, std(0xa32a2c));
  const shops = words(0.95, 0.85, [['猩猩複合式餐飲', 0.13, 0.3], ['猴子食堂', 0.2, 0.62]], '#fff3dc', '#a32a2c');
  b.add(new PlaneGeometry(0.95, 0.85), shops, 36.725, 2.475, 83.985, 0, false); b.add(new PlaneGeometry(0.95, 0.85), shops, 36.725, 2.475, 83.855, Math.PI, false);
  {
    const u0 = 36.36, v0 = 67.32, v1 = 69, H = 2.2;
    b.box(u0, v0, 37.22, v1, F + 0.06, H, lime); b.box(u0 + 0.06, v0 + 0.06, 37.2, v1 - 0.06, F, F + 0.06, frame);
    // White front: pictures of the lunch boxes, a pay screen and the pick-up hatch.
    const menu = std(0xffffff, { roughness: 0.5, map: canvas(512, 768, (q) => {
      q.fillStyle = '#fbfaf5'; q.fillRect(0, 0, 512, 768); q.fillStyle = '#6fae2c'; q.fillRect(0, 0, 512, 92);
      q.fillStyle = '#ffffff'; q.font = "700 62px 'Noto Sans TC','Microsoft JhengHei',sans-serif"; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('幸福御弁當', 256, 50);
      for (let i = 0; i < 12; i++) {
        const x = 20 + (i % 3) * 164, y = 112 + Math.floor(i / 3) * 164;
        q.fillStyle = '#2f2622'; q.fillRect(x, y, 144, 96); q.fillStyle = '#f7f3e6'; q.fillRect(x + 7, y + 7, 70, 82); q.fillStyle = ['#c0562a', '#d98b33', '#8f3d22', '#e0a94a'][i % 4]!; q.fillRect(x + 20, y + 20, 48, 54);
        q.fillStyle = '#5f9a34'; q.fillRect(x + 83, y + 7, 54, 38); q.fillStyle = i % 2 ? '#e9c347' : '#cc3f2c'; q.fillRect(x + 83, y + 51, 54, 38);
        q.fillStyle = '#3a3029'; q.font = "700 30px 'Noto Sans TC','Microsoft JhengHei',sans-serif"; q.fillText(`$${[75, 80, 85, 90][i % 4]}`, x + 72, y + 122);
      }
    }) });
    b.box(u0 - 0.05, v0 + 0.08, u0, v1 - 0.08, F + 0.1, H - 0.06, paper); face(u0 - 0.056, v0 + 0.62, 1.4, 0.98, 1.47, menu, -1);
    b.box(u0 - 0.07, v1 - 0.5, u0 - 0.05, v1 - 0.16, 1.45, 1.95, frame); face(u0 - 0.076, v1 - 0.33, 1.7, 0.28, 0.42, words(0.28, 0.42, [['點餐', 0.28, 0.3], ['付款', 0.28, 0.68]], '#ffffff', '#2f6fb0'), -1);
    b.box(u0 - 0.07, v1 - 0.46, u0 - 0.05, v1 - 0.2, 1.12, 1.32, M.steel); b.box(u0 - 0.065, v1 - 0.56, u0 - 0.05, v1 - 0.12, 0.66, 0.96, frame);
    face(u0 - 0.056, v0 + 0.62, 0.57, 0.8, 0.14, words(0.8, 0.14, [['自助便當販賣機', 0.8, 0.5]], '#4b6f1f', '#ffffff'), -1);
    // Wedge-shaped awning, closed at its sides.
    const wedge = new Shape(); wedge.moveTo(37.22, 2.42); wedge.lineTo(37.22, 2.95); wedge.lineTo(35.82, 2.36); wedge.lineTo(35.82, 2.3); wedge.closePath();
    b.add(new ExtrudeGeometry(wedge, { depth: 1.84, bevelEnabled: false }), lime, 0, 0, 67.3);
    // Round sign on its stand, the red mat before the open door.
    b.add(new CylinderGeometry(0.17, 0.2, 0.05, 16), frame, 36.55, F + 0.03, 69.55); b.add(new CylinderGeometry(0.02, 0.02, 0.62, 8), frame, 36.55, F + 0.35, 69.55);
    b.add(new CylinderGeometry(0.28, 0.28, 0.06, 28).rotateZ(Math.PI / 2), frame, 36.55, F + 0.9, 69.55);
    for (const out of [1, -1] as const) face(36.55 + out * 0.032, 69.55, F + 0.9, 0.36, 0.36, words(0.36, 0.36, [['♥', 0.4, 0.3], ['歡迎光臨', 0.2, 0.7]], '#b3242b', '#f6f4ee'), out);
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
  b.box(W, 80.55, W + 0.75, 80.7, 2.25, 2.85, M.white); { const atm = words(0.75, 0.6, [['自動櫃員機', 0.24, 0.3], ['ATM', 0.34, 0.68]], '#7a2348', '#f3f1ec'); b.add(new PlaneGeometry(0.75, 0.6), atm, W + 0.375, 2.55, 80.706, 0, false); b.add(new PlaneGeometry(0.75, 0.6), atm, W + 0.375, 2.55, 80.544, Math.PI, false); }
  b.box(W - 0.05, 83.55, W + 0.1, 84.4, F, 2.55, rust); face(W + 0.106, 83.975, 1.5, 0.8, 2, words(0.8, 2, [['↖ 國際事務處', 0.055, 0.14], ['↑ 活動中心', 0.055, 0.25], ['→ 學生餐廳', 0.055, 0.36], ['← 廁所', 0.055, 0.5]], '#f4efe6', '#6e3719'), 1);
  for (let i = 0; i < 10; i++) b.box(28.55 - i * 0.3, 82, 28.85 - i * 0.3, 83.75, F, F + (i + 1) * 0.18, M.plinth);
  b.box(25.62, 80.65, 25.7, 84, F, C - 0.06, wash); b.box(25.7, 80.65, 29.03, 81.95, C - 0.5, C - 0.06, plaster);
  for (const h of [0.5, 0.9]) b.add(new BoxGeometry(3.45, 0.045, 0.045).rotateZ(-Math.atan2(1.62, 2.7)), M.steel, 27.3, F + 1 + h, 82.02, 0, false);
  for (let i = 0; i < 4; i++) b.box(28.5 - i * 0.9, 82, 28.54 - i * 0.9, 82.04, F + 0.18 + i * 0.54, F + 1.2 + i * 0.54, M.steel);
  for (const y of [0.55, 0.85]) b.box(29, 80.9, 29.03, 83.78, F + y, F + y + 0.035, M.orange);
  face(29.05, 82.3, F + 0.72, 0.9, 0.34, words(0.9, 0.34, [['禁止進入', 0.55, 0.5]], '#ffffff', '#b3242b'), 1);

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
