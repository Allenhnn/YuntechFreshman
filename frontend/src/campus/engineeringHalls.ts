import { BoxGeometry, CylinderGeometry, PlaneGeometry, type MeshStandardMaterial } from 'three';
import { poly, rnd, type P } from './groundMesh';
import type { quarterParts } from './quarterParts';
import { span, type Frame, type Opening, type StoneKit } from './stoneKit';

/**
 * 工程一館～六館的外觀（使用者 2026-12-27：照 Google 街景與俯視圖重做）。四周環境、路線在 engineeringQuarter.ts。
 *  - 共同語彙：底層磚紅小口磚（四、六館是珊瑚色塗料）、上部灰色洗石子；每跨一扇大窗，窗上一條「方孔—圓孔—方孔」的氣窗帶，
 *    窗間柱在那一帶是磚紅色；山牆整面實牆、只有磚紅水平帶。
 *
 * ENG: 工程一館's south-west corner, u along its south front (east), v toward the south. All six stand square to it. Metres.
 */
export const ENG: Frame = { o: [170.7, -268.2], c: 0.9837, s: 0.18 };

export const HALLS: readonly { id: number; height: number; levels: number; pts: readonly P[] }[] = [
  { id: 296668599, height: 12.6, levels: 3, pts: [[0, 0], [0, -58.9], [83.5, -58.9], [83.5, -36.1], [27.4, -36.1], [27.4, -20], [73.2, -20], [73.2, -21.9], [84.2, -21.9], [84.2, 0]] },
  { id: 292500604, height: 15.4, levels: 4, pts: [[1.7, 112.9], [1.7, 33], [55, 33], [55, 56], [19.6, 56], [19.6, 69.3], [23.4, 69.3], [23.4, 90], [25.6, 90], [25.6, 101.3], [19.6, 101.3], [19.6, 112.9]] },
  { id: 292500313, height: 37, levels: 10, pts: [[29.6, 104.5], [29.6, 84.5], [68, 84.5], [68, 82.6], [75.6, 82.6], [75.6, 81.5], [80.6, 81.5], [80.6, 84.5], [101.2, 84.5], [101.2, 106.7], [38.3, 106.7], [38.3, 104.5]] },
  { id: 296668603, height: 19.2, levels: 5, pts: [[107, 107.4], [107, 90.8], [119, 90.8], [119, 55.9], [104, 55.9], [104, 35.8], [142.9, 35.8], [142.9, 107.4]] },
  { id: 296668601, height: 19, levels: 5, pts: [
    [101, -5.9], [101, -22], [121, -22], [121, -38.4], [91.5, -38.4], [91.5, -58.3], [144, -58.3], [144, -38.4], [132.6, -38.4], [132.6, -21.4],
    [138.5, -20], [143.2, -15.3], [145.5, -9.1], [144.7, -2.4], [141.5, 3.8], [136.6, 7.2], [129.8, 8.8], [122.7, 7.8], [116.6, 5.2], [112.2, 0.3], [111.1, -5.8]] },
  { id: 296668602, height: 18.6, levels: 5, pts: [[107.4, 27], [107.4, 13.6], [110.8, 10.2], [131, 10.2], [131, 9.6], [139.5, 9.6], [139.5, 17.6], [133, 17.6], [133, 27]] },
];

/** 四館's east front: closed bays standing out of it, v of their north side. */
export const TEETH = [42, 55, 68, 81, 94] as const;
/** Yellow louvres at the west end of 五館's south block. */
export const LOUVRE_BOX = [95.6, -16.6, 101, -6] as const;
/** Paved terrace two steps up at 四館's west door. */
export const FOUR_STEPS = [113, 60, 119, 84] as const;
/** Glazed bridge from 一館 to 二館: u from/to; the way under it runs between these v. */
export const BRIDGE = { u0: 10.8, u1: 15.2, gap: [11, 22] } as const;

type Mat = MeshStandardMaterial;
interface Look { low: Mat; up: Mat; stripe: Mat; band: Mat }
interface Front {
  /** Storeys over the ground floor, their height, and the height of the ground floor (0: the wall starts at `base`). */
  n: number; fh?: number; G?: number; base?: number;
  /** Stretches of plain wall: metres from the start. */
  solid?: readonly (readonly [number, number])[];
  /** Ground-floor openings; left out: a window in every bay. */
  low?: readonly Opening[];
  extra?: readonly Opening[];
  /** Height over the last storey, and of the wall if set. */
  top?: number; ext?: number; teal?: boolean; pitch?: number; ac?: number;
}

export function createEngineeringHalls(kit: StoneKit, parts: ReturnType<typeof quarterParts>): void {
  const { site, M, std, canvas, T, PANE } = kit;
  const { words, pane, lattice, each, white, concrete, doors, stepsEast } = parts;
  const b = site(ENG, '工程學院外觀');

  // ---------------------------------------------------------------- Materials
  const brick = std(0xffffff, { roughness: 0.8, map: canvas(256, 256, (g) => { // 1.2 m: 20 × 7.5 cm tiles, stacked
    g.fillStyle = '#5f3626'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 96; i++) { const k = rnd(i + 4); g.fillStyle = `rgb(${166 + k * 26},${88 + k * 20},${56 + k * 16})`; g.fillRect((i % 6) * 42.7 + 1, Math.floor(i / 6) * 16 + 1, 40.7, 14); }
  }, [1 / 1.2, 1 / 1.2]) });
  const washed = (ground: string, joint: string): Mat => std(0xffffff, { roughness: 0.92, map: canvas(512, 512, (g) => {
    g.fillStyle = ground; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.09)' : 'rgba(30,34,40,0.10)'; g.fillRect(rnd(i) * 512, rnd(i + 9000) * 512, 2, 2); }
    for (let i = 0; i < 16; i++) { g.fillStyle = 'rgba(40,42,46,0.035)'; g.fillRect(rnd(i + 5) * 500, 0, 5 + rnd(i) * 30, 512); }
    g.fillStyle = joint; g.fillRect(0, 0, 512, 2.5); g.fillRect(0, 0, 2.5, 512);
  }, [1 / 3.9, 1 / 3.9]) });
  const conc = washed('#969a9d', 'rgba(60,64,68,0.4)'), lav = washed('#969eae', 'rgba(70,76,90,0.32)'), faded = washed('#c39a90', 'rgba(110,70,62,0.4)');
  const coral = washed('#c0604f', 'rgba(110,50,42,0.4)');
  const teal = std(0x4f9a90, { roughness: 0.2, metalness: 0.25 }), ochre = std(0xc79d3a, { roughness: 0.6 }), panelGrey = std(0xc3cdd4, { roughness: 0.5, metalness: 0.25 });
  const red = std(0xc22f33, { roughness: 0.55 }), sky = std(0x55656f, { roughness: 0.15, metalness: 0.4 }), terrace = std(0x9a6a52), planks = std(0x3d342e);
  /** One bay of the vent band: brick at the piers, a square hole, a round one, a square one. */
  const vents = (wall: string, pier: string): Mat => std(0xffffff, { map: canvas(256, 64, (g) => {
    g.fillStyle = wall; g.fillRect(0, 0, 256, 64);
    g.fillStyle = pier; g.fillRect(0, 0, 32, 64); g.fillRect(224, 0, 32, 64);
    g.fillStyle = '#23272a'; g.fillRect(42, 10, 56, 44); g.fillRect(158, 10, 56, 44);
    g.beginPath(); g.arc(128, 32, 14, 0, 7); g.fill();
  }) });
  const A: Look = { low: brick, up: conc, stripe: brick, band: vents('#969a9d', '#b3623f') };
  const B: Look = { low: coral, up: lav, stripe: coral, band: vents('#969eae', '#c0604f') };
  const C: Look = { low: faded, up: lav, stripe: faded, band: vents('#969eae', '#c39a90') };

  // ---------------------------------------------------------------- Helpers
  /** Flat piece on the wall a → c, `s0`–`s1` along it, its middle `out` metres in front. */
  const panel = (a: P, c: P, s0: number, s1: number, y0: number, y1: number, out: number, d: number, mat: Mat, cast = false): void => {
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]), du = (c[0] - a[0]) / len, dv = (c[1] - a[1]) / len, s = (s0 + s1) / 2, w = s1 - s0, h = y1 - y0;
    const geo = new BoxGeometry(w, h, d);
    if (mat.map) { const uv = geo.attributes.uv!; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h); }
    b.add(geo, mat, a[0] + du * s + dv * out, (y0 + y1) / 2, a[1] + dv * s - du * out, Math.atan2(dv, -du), cast);
  };
  /** One wall in the college's manner, seen from outside running a → c (outside on the left). */
  const front = (a: P, c: P, look: Look, { n, fh = 3.8, G = 4.1, base = G, solid = [], low, extra = [], top = 0.6, ext = T, teal: green = false, pitch = 3.5, ac = 0.4 }: Front): void => {
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]), H = base + n * fh + top;
    const live: [number, number][] = [];
    let from = 0.7;
    for (const [s0, s1] of [...solid].sort((p, q) => p[0] - q[0])) { if (s0 - from > 2.2) live.push([from, s0]); from = Math.max(from, s1); }
    if (len - 0.7 - from > 2.2) live.push([from, len - 0.7]);
    const holes: Opening[] = [], ground: Opening[] = [];
    for (const [s0, s1] of live) {
      const k = Math.max(1, Math.round((s1 - s0) / pitch)), p = (s1 - s0) / k, w = p - 1;
      for (let f = 0; f < n; f++) {
        const y = base + f * fh;
        for (let i = 0; i < k; i++) {
          const s = s0 + (i + 0.5) * p;
          holes.push(pane(w, y + 0.75, y + 2.35)(s));
          if (green) panel(a, c, s - w / 2, s + w / 2, y + 0.75, y + 2.35, PANE + 0.04, 0.03, teal);
          if (rnd(s * 7 + f * 13 + a[0] + a[1]) < ac) {
            const q = s + (rnd(s + f) - 0.5) * (w - 1);
            panel(a, c, q - 0.42, q + 0.42, y + 0.1, y + 0.7, T + 0.2, 0.34, white); panel(a, c, q - 0.3, q + 0.12, y + 0.18, y + 0.62, T + 0.38, 0.02, M.dark);
          }
        }
        const strip = new PlaneGeometry(s1 - s0, 0.68), uv = strip.attributes.uv!;
        for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * k);
        const du = (c[0] - a[0]) / len, dv = (c[1] - a[1]) / len, m = (s0 + s1) / 2, o = T + 0.015;
        b.add(strip, look.band, a[0] + du * m + dv * o, y + 2.86, a[1] + dv * m - du * o, Math.atan2(dv, -du), false);
      }
      if (!low) for (let i = 0; i < k; i++) { const s = s0 + (i + 0.5) * p; ground.push(pane(w, 0.85, 3.1)(s)); if (rnd(s * 3 + a[1]) < ac) panel(a, c, s - 0.45, s + 0.45, 0.15, 0.8, T + 0.2, 0.34, white); }
    }
    for (const [s0, s1] of solid) for (let f = 0; f < n; f++) panel(a, c, Math.max(0, s0), Math.min(len + ext, s1), base + f * fh + 2.52, base + f * fh + 3.2, T, 0.05, look.stripe);
    b.skin(a, c, H, [...holes, ...extra], ext, true, T, { mat: look.up, base });
    if (G > 0) b.skin(a, c, G, low ?? ground, ext, false, T, { mat: look.low });
  };
  const mass = (u0: number, v0: number, u1: number, v1: number, y0: number, y1: number): void => b.box(u0, v0, u1, v1, y0, y1, M.roof, true);
  /** A plain block on a roof. */
  const head = (u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, mat: Mat, stripe?: Mat): void => {
    b.box(u0, v0, u1, v1, y0, y1, mat, true); b.box(u0 - 0.08, v0 - 0.08, u1 + 0.08, v1 + 0.08, y1, y1 + 0.14, M.coping);
    if (stripe) b.box(u0 - 0.03, v0 - 0.03, u1 + 0.03, v1 + 0.03, y1 - 1.5, y1 - 0.9, stripe);
  };
  const cols = (us: readonly number[], v: number, y1: number, mat: Mat, w = 0.85): void => { for (const u of us) b.box(u - w / 2, v - w / 2, u + w / 2, v + w / 2, 0, y1, mat, true); };
  const row = (from: number, to: number, pitch: number): number[] => { const n = Math.max(1, Math.round((to - from) / pitch)); return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n); };
  const sign = (text: string, w: number, h: number, u: number, y: number, v: number, turn: number, ink = '#a98a3c'): void => { b.add(new PlaneGeometry(w, h), words(w, h, [[text, 0.74, 0.53]], ink), u, y, v, turn, false); };
  /** Name written downward beside a door. */
  const tall = (text: string, w: number, h: number, u: number, y: number, v: number, turn: number, ink: string): void => {
    b.add(new PlaneGeometry(w, h), words(w, h, [...text].map((q, i) => [q, 0.19, (i + 0.55) / text.length] as const), ink), u, y, v, turn, false);
  };
  const slit = (s: number, y0: number, y1: number, w = 0.9): Opening => ({ s, w, y0, y1, rails: Math.round((y1 - y0) / 1.3), fill: [[y0, y1, 'glass']] });

  // ---------------------------------------------------------------- 工程一館：三層，兩翼夾一條東向開口的林蔭中庭；西南角底層架空
  {
    const H = 12.3, R = H - 0.6;
    mass(0, -58.9, 83.5, -36.1, 0, R); mass(0, -36.1, 27.4, -20, 0, R);
    mass(5, -20, 84.2, -6.6, 0, R); mass(0, -20, 5, -6.6, 4.1, R); mass(26, -6.6, 84.2, 0, 0, R); mass(0, -6.6, 26, 0, 4.1, R);
    mass(73.2, -21.9, 84.2, -20, 0, R);
    const o: Front = { n: 2 };
    // West: closed gables, brick up to the first floor on the north wing, the entrance between them.
    front([0, 0], [0, -20], A, { ...o, solid: [[0, 20]], G: 0, base: 4.1 });
    front([0, -20], [0, -58.9], A, { ...o, solid: [[24, 39]], ext: T });
    front([0, -58.9], [83.5, -58.9], A, { ...o, solid: [[0, 5], [78, 84]], low: span(3, 80, 3.5, (s) => each([s - 0.75, s + 0.75], pane(1.05, 0.8, 3.1))) });
    front([83.5, -58.9], [83.5, -36.1], A, { ...o, solid: [[0, 23]], low: [], extra: [slit(8, 5, 6.4, 3.6), slit(8, 9, 10.2, 3.6)] });
    front([83.5, -36.1], [27.4, -36.1], A, { ...o, solid: [[0, 6]], ext: 0 });
    front([27.4, -36.1], [27.4, -20], A, { ...o, ext: 0 });
    front([27.4, -20], [73.2, -20], A, { ...o, ext: 0 });
    front([84.2, -21.9], [84.2, 0], A, { ...o, solid: [[0, 22]], low: [], extra: [slit(15, 9.1, 10.2, 5), slit(15, 5.2, 6.3, 5)] });
    // South: the ground floor starts at u 26, brown sunshades in the middle.
    front([84.2, 0], [0, 0], A, { ...o, G: 0, base: 4.1, solid: [[0, 12]] });
    b.skin([84.2, 0], [26, 0], 4.1, span(12, 57, 3.5, pane(2.5, 0.75, 3.1)), 0, false, T, { mat: brick });
    b.box(26 - T, -6.6, 26, 0, 0, 4.1, brick, true);
    for (const u of span(28, 70, 3.5, pane(1, 0, 1)).map((q) => q.s)) if (rnd(u) < 0.6) b.box(u - 0.45, T, u + 0.45, T + 0.36, 0.1, 0.72, white);
    for (let u = 36; u < 56; u += 3.5) b.add(new BoxGeometry(3.1, 0.08, 1).rotateX(0.18), M.coping, u, 4.35, T + 0.5, 0);
    // Arcade under the south-west corner: brick piers, glass doors behind.
    b.skin([5, -6.6], [5, -20], 4.1, [pane(2.8, 0.7, 3.2, 2)(2.6), { s: 7.4, w: 4.4, y0: 0, y1: 3.2, rails: 1, fill: [[0, 3.2, 'glass']] }], 0, false, T, { mat: brick }); b.skin([5, -20], [0, -20], 4.1, [], 0, false, T, { mat: brick });
    b.skin([26, -6.6], [5, -6.6], 4.1, [...each([3.5, 7.5], pane(2.8, 0.7, 3.2, 2)), { s: 13.5, w: 5.6, y0: 0, y1: 3.2, rails: 1, fill: [[0, 3.2, 'glass']] }, pane(2.8, 0.7, 3.2, 2)(18.4)], T, false, T, { mat: brick });
    b.box(-T, -6.6, 26, T, 3.95, 4.1, M.soffit); b.box(-T, -20 + T, 5, -6.6, 3.95, 4.1, M.soffit); b.box(0, -6.1, 26, 0.3, 0, 0.12, M.plinth, true); b.box(0, -19.5, 4.5, -6.1, 0, 0.12, M.plinth, true);
    cols(row(0.05, 25.4, 4.25), 0.05, 4, brick); for (const v of [-4.2, -8.8, -13.4, -18]) cols([0.05], v, 4, brick);
    sign('工程一館', 4.6, 1.05, 12.5, 3.6, -6.6 + T + 0.03, 0);
    // Stair tower at the south wing's east end with its long slit.
    head(73.2 - T, -21.9 - T, 84.2 + T, -13, R, 16.4, conc, brick);
    front([73.2, -21.9], [84.2, -21.9], A, { ...o, solid: [[0, 11]], low: [], extra: [slit(2.2, 4.8, 11.4)] });
    front([73.2, -20], [73.2, -21.9], A, { ...o, solid: [[0, 2]], low: [], ext: T });
    // Roofs: rows of solar panels, stair heads, the pale sheds over the court.
    for (const [u0, u1, v0, v1] of [[4, 70, -56, -49], [6, 42, -46, -38], [4, 24, -34, -23], [5, 70, -8, -1.5], [30, 68, -13, -9]] as const) for (let u = u0; u + 13 <= u1; u += 14) b.solar(u, u + 13, v0, v1, R);
    head(46, -47, 54, -38.4, R, R + 3, conc); head(2, -20, 9, -13, R, R + 3, conc);
    for (const u of [28, 40, 52, 63]) b.box(u, -19.4, u + 10, -14, R, R + 1.9, white);
    b.units(60, -45, 6, R); b.units(60, -42.6, 6, R);
  }

  // ---------------------------------------------------------------- 一館—二館空橋：底層架空，二樓整排鋁窗
  {
    const { u0, u1, gap } = BRIDGE, v0 = T, v1 = 33 - T;
    b.box(u0, v0, u1, v1, 3.75, 3.95, white, true); b.box(u0 + 0.1, v0, u1 - 0.1, v1, 3.95, 8.1, sky, true); b.box(u0 - 0.12, v0, u1 + 0.12, v1, 8.1, 8.5, panelGrey);
    for (const u of [u0 - 0.06, u1 - 0.06]) {
      b.box(u, v0, u + 0.12, v1, 3.7, 5.35, panelGrey); b.box(u, v0, u + 0.12, v1, 7.5, 8.1, panelGrey);
      for (const y of [6.2, 7.45]) b.box(u, v0, u + 0.12, v1, y, y + 0.07, white);
      for (const v of row(v0, v1, 1.45)) b.box(u, v - 0.04, u + 0.12, v + 0.04, 5.35, 7.5, white);
    }
    b.box(u0 - 0.14, 6, u0 - 0.05, 22, 7.5, 8.1, M.dark); // the long black name board on the road side
    for (const v of [2.2, 6.6, gap[0], gap[1], 26.4, 30.8]) { cols([u0 + 0.5, u1 - 0.5], v, 3.75, brick, 0.9); b.box(u0, v - 0.2, u1, v + 0.2, 3.35, 3.75, white); }
  }

  // ---------------------------------------------------------------- 工程二館：四層，北棟底層架空；西翼沿路，南端低兩層
  {
    const H = 15.7, R = H - 0.6, o: Front = { n: 3, fh: 3.65 };
    mass(1.7, 33, 51, 37.2, 4.1, R); mass(51, 33, 55, 56, 4.1, R); mass(1.7, 37.2, 51, 56, 0, R); mass(1.7, 56, 19.6, 101.3, 0, R); mass(19.6, 90, 25.6, 101.3, 0, R); mass(1.7, 101.3, 19.6, 112.9, 0, 7.6);
    front([1.7, 33], [55, 33], A, { ...o, G: 0, base: 4.1, solid: [[0, 5], [46, 54]] });
    front([55, 33], [55, 56], A, { ...o, G: 0, base: 4.1, solid: [[0, 8], [14, 23.5]] });
    front([55, 56], [19.6, 56], A, { ...o, ext: 0 });
    front([1.7, 101.3], [1.7, 33], A, { ...o, solid: [[0, 6], [62, 69]] });
    front([19.6, 56], [19.6, 90], A, { ...o, ext: 0 });
    front([19.6, 90], [25.6, 90], A, { ...o, solid: [[0, 6.2]], low: [] });
    front([25.6, 90], [25.6, 101.3], A, { ...o, solid: [[0, 4], [8, 12]] });
    front([25.6, 101.3], [1.7, 101.3], A, { ...o, G: 0, base: 4.1, solid: [[0, 5], [20, 24.5]] });
    b.skin([25.6, 101.3], [19.6, 101.3], 4.1, [pane(2, 0.9, 3)(3)], 0, false, T, { mat: brick });
    // Low south end: brick below, blank grey above.
    for (const [a, c] of [[[19.6, 101.3], [19.6, 112.9]], [[19.6, 112.9], [1.7, 112.9]], [[1.7, 112.9], [1.7, 101.3]]] as [P, P][]) { b.skin(a, c, 5.2, [], T, false, T, { mat: brick }); b.skin(a, c, 8.2, [], T, true, T, { mat: conc, base: 5.2 }); }
    // Covered ground floor: piers along the north and east.
    b.skin([1.7, 37.2], [51, 37.2], 4.1, [...span(1, 20, 3.8, pane(2.8, 0.7, 3.2, 2)), { s: 24.6, w: 6, y0: 0, y1: 3.2, rails: 1, fill: [[0, 3.2, 'glass']] }, ...span(29, 48.6, 3.8, pane(2.8, 0.7, 3.2, 2))], T, false, T, { mat: brick });
    b.skin([51, 37.2], [51, 56], 4.1, span(1, 18, 4, pane(2.8, 0.7, 3.2, 2)), 0, false, T, { mat: brick });
    b.box(1.7 - T, 33 - T, 55 + T, 37.2, 3.95, 4.1, M.soffit); b.box(51, 37.2, 55 + T, 56, 3.95, 4.1, M.soffit);
    b.box(1.7, 33, 55, 36.7, 0, 0.12, M.plinth, true); b.box(51.5, 36.7, 55, 56, 0, 0.12, M.plinth, true);
    cols(row(2.1, 54.6, 4.4), 33.1, 4, brick); for (const v of row(37.6, 55.6, 4.5)) cols([54.6], v, 4, brick);
    b.box(1.7 - T, 33, 1.7, 37.2, 0, 0.6, brick, true);
    sign('工程二館', 4.6, 1.05, 26.3, 3.62, 37.2 - T - 0.03, Math.PI);
    // One-storey terrace on the court, reddish tiles on top.
    b.box(19.6, 69.3, 23.4, 90, 0, 4.2, M.roof, true); b.box(20, 69.7, 23, 89.6, 4.2, 4.28, terrace);
    b.skin([19.6, 69.3], [23.4, 69.3], 4.9, [], T, true, T, { mat: brick }); b.skin([23.4, 69.3], [23.4, 90], 4.9, span(1, 19.7, 3.4, pane(2.3, 0.8, 3.1)), 0, true, T, { mat: brick });
    head(17.6, 50, 25.4, 58.4, R, R + 3.4, conc, brick); head(5, 92, 13, 99, R, R + 3, conc);
    b.solar(6, 16, 62, 70, R); b.units(5, 78, 5, R); b.units(5, 84, 5, R); b.units(30, 40, 6, R);
    for (let u = 8; u < 54; u += 7.4) b.box(u, 33.6, u + 0.1, 55.6, R, R + 0.09, M.coping); // the slab joints seen from above
  }

  // ---------------------------------------------------------------- 工程三館：十層板樓，北面一座凸出的實牆塔與玻璃梯間；南面底兩層磚柱深凹
  {
    const G = 4.2, fh = 3.55, H = G + 9 * fh + 0.8, R = H - 0.6, o: Front = { n: 9, fh, G, top: 0.8, ac: 0.45 };
    mass(38.3, 88.6, 101.2, 104.6, 0, R); mass(38.3, 84.5, 101.2, 88.6, G, R); mass(38.3, 104.6, 101.2, 106.7, G + fh, R);
    front([38.3, 84.5], [68, 84.5], A, { ...o, G: 0, base: G, solid: [], ext: 0 });
    front([80.6, 84.5], [101.2, 84.5], A, { ...o, low: [], ext: T });
    b.skin([38.3, 88.6], [68, 88.6], G, span(1, 28.5, 4.2, pane(3.2, 0.6, 3.3, 2)), 0, false, T, { mat: brick });
    b.box(38.3 - T, 84.5 - T, 68, 88.6, G - 0.15, G, M.soffit); b.box(68, 84.5, 101.2, 88.6, 0, G, M.roof, true);
    cols(row(39, 67, 4.67), 84.6, G, brick);
    // Gables: closed, brick bands.
    front([101.2, 84.5], [101.2, 106.7], A, { ...o, solid: [[0, 23]], low: [], extra: span(4.2 + fh, 34, fh, (y) => slit(11, y - 1, y + 0.4, 1.4)) });
    front([38.3, 106.7], [38.3, 84.5], A, { ...o, solid: [[0, 23]], low: [], G: 0, base: G });
    // South front above the deep brick bays.
    front([101.2, 106.7], [38.3, 106.7], A, { ...o, n: 8, G: 0, base: G + fh });
    b.skin([101.2, 104.6], [38.3, 104.6], G + fh, span(0.8, 62, 3.4, (s) => [pane(2.2, 0.8, 3)(s), pane(2.2, 4.7, 6.7)(s)]), 0, false, T, { mat: brick });
    for (const u of row(38.9, 100.6, 5.15)) b.box(u - 0.55, 104.6, u + 0.55, 106.9, 0, G + fh, brick, true);
    b.box(38.3, 104.8, 101.2, 106.7, G + fh - 0.15, G + fh, M.soffit);
    for (let u = 41.5; u < 99; u += 5.15) { b.box(u - 0.9, 105.1, u - 0.1, 105.5, 2.95, 3.55, white); if (rnd(u) < 0.6) b.box(u + 0.4, 105.1, u + 1.2, 105.5, 6.8, 7.4, white); b.railing([[u - 2, 106.5], [u + 2, 106.5]]); }
    // Tower with the university's name, glass stair beside it.
    const S = 41.4;
    b.box(75.6, 81.5, 80.6, 84.9, 0, S, conc, true); b.box(75.5, 81.4, 80.7, 85, S, S + 0.16, M.coping); b.box(75.56, 81.46, 80.64, 84.9, 0, G, brick);
    for (let f = 0; f < 9; f++) b.box(75.56, 81.46, 80.64, 84.5, G + f * fh + 2.5, G + f * fh + 3.1, brick);
    b.add(new PlaneGeometry(3.6, 3.4), words(3.6, 3.4, [['✿', 0.55, 0.32], ['雲科大', 0.27, 0.8]], '#2f8f6b'), 78.1, S - 2.2, 81.4, Math.PI, false);
    b.box(68, 82.7, 75.6, 84.9, 0, H + 0.5, sky, true); b.box(67.9, 82.6, 75.7, 85, H + 0.5, H + 0.8, M.coping);
    for (const u of row(68, 75.6, 1.27)) b.box(u - 0.05, 82.6, u + 0.05, 82.72, G, H + 0.5, M.frame);
    for (let y = G; y < H; y += fh / 3) b.box(68, 82.6, 75.6, 82.72, y, y + 0.07, M.frame);
    for (let f = 0; f < 9; f++) b.add(new BoxGeometry(7, 0.3, 0.05).rotateZ(f % 2 ? 0.24 : -0.24), M.coping, 71.8, G + (f + 0.5) * fh, 82.66, 0, false); // the flights showing through
    b.box(68, 82.4, 75.6, 82.7, G - 0.7, G, conc); b.box(68.3, 82.5, 75.3, 82.68, 0, G - 0.7, M.glass);
    doors(b, 75.6, 82.6, 82.61, 0, 0.1);
    for (const u of row(68.3, 75.3, 1.75)) b.box(u - 0.05, 82.42, u + 0.05, 82.52, 0, G - 0.7, M.steel);
    sign('工程三館', 4.4, 1, 71.8, G - 0.2, 82.36, Math.PI);
    // Low two-storey end toward 二館.
    mass(29.6, 84.5, 38.3, 104.5, 0, 7.4);
    front([29.6, 104.5], [29.6, 84.5], A, { n: 1, solid: [[0, 6]] }); front([29.6, 84.5], [38.3, 84.5], A, { n: 1, ext: 0 }); front([38.3, 104.5], [29.6, 104.5], A, { n: 1 });
    // Roof: plant in rows down the middle, stair heads.
    head(92, 86, 100.6, 95, R, R + 4.2, conc, brick); head(40, 86, 47, 94, R, R + 3.6, conc, brick); head(60, 87, 66, 92, R, R + 3, conc);
    for (const v of [96, 98.6, 101.2]) for (const u of [44, 58, 72, 86]) b.units(u, v, 5, R);
    b.add(new CylinderGeometry(1.5, 1.5, 2.6, 20), M.steel, 70, R + 1.5, 91); b.add(new CylinderGeometry(1.5, 1.5, 2.6, 20), M.steel, 74, R + 1.5, 91);
  }

  // ---------------------------------------------------------------- 工程四館：珊瑚色底、灰紫上部；五層長樓＋北側三層、西南低樓
  {
    const o: Front = { n: 4, fh: 3.65, G: 4.1 }, H = 4.1 + 4 * 3.65 + 0.6, R = H - 0.6;
    mass(119, 35.8, 142.9, 107.4, 0, R); mass(104, 35.8, 119, 55.9, 0, 11.7); mass(107, 90.8, 119, 107.4, 0, 11.7);
    front([104, 35.8], [119, 35.8], B, { n: 2, solid: [[6, 11]], ext: 0 });
    front([119, 35.8], [142.9, 35.8], B, { ...o, solid: [[0, 5], [17, 24.5]] });
    front([104, 55.9], [104, 35.8], B, { n: 2, solid: [[0, 2.5], [17, 21]] });
    front([119, 55.9], [104, 55.9], B, { n: 2, ext: 0 });
    // West front over the court: glazed doors, the gallery over them, rows of windows.
    front([119, 90.8], [119, 55.9], B, { ...o, ext: 0, low: [pane(2.6, 0.8, 3.2, 3)(3.4), pane(2.6, 0.8, 3.2, 3)(8), { s: 14, w: 5.4, y0: 0, y1: 3.4, rails: 1, fill: [[0, 3.4, 'glass']] }, { s: 21, w: 5.4, y0: 0, y1: 3.4, rails: 1, fill: [[0, 3.4, 'glass']] }, pane(2.6, 0.8, 3.2, 3)(27), pane(2.6, 0.8, 3.2, 3)(31.6)] });
    b.box(117.6, 57, 119, 90, 4.1, 4.3, lav); b.railing([[117.7, 57.4], [117.7, 73.5], [117.7, 89.6]], 4.3);
    for (const v of [60.5, 66.5, 73.4, 80.4, 86.6]) b.box(118.1, v - 0.55, 118.6, v + 0.55, 0, 4.1, coral, true);
    b.box(117.5, 70.6, 118.1, 76.2, 3.3, 4.3, lav); sign('工程四館', 4.4, 0.95, 117.47, 3.8, 73.4, -Math.PI / 2, '#5a4726');
    const [s0, t0, s1, t1] = FOUR_STEPS;
    b.box(s0 + 0.8, t0, s1, t1, 0, 0.45, M.slab, true); b.box(s0 + 0.4, t0, s1, t1, 0, 0.3, M.plinth, true); b.box(s0, t0, s1, t1, 0, 0.15, M.plinth, true);
    // South-west: high blank coral wall on the passage and the road, grey above.
    // The long block above the lower ones.
    front([119, 55.9], [119, 35.8], B, { n: 2, fh: 3.65, G: 0, base: 11.4, ext: 0 }); front([119, 107.4], [119, 90.8], B, { n: 2, fh: 3.65, G: 0, base: 11.4, solid: [[0, 6]], ext: 0 });
    front([107, 107.4], [107, 90.8], B, { n: 2, solid: [[0, 17]], low: [] }); front([107, 90.8], [119, 90.8], B, { n: 2, solid: [[0, 3]], ext: 0 });
    b.skin([142.9, 107.4], [107, 107.4], 8.6, [], T, false, T, { mat: coral });
    b.skin([142.9, 107.4], [119, 107.4], H, [slit(3.6, 9.2, 17.4, 1.7)], 0, true, T, { mat: lav, base: 8.6 }); b.skin([119, 107.4], [107, 107.4], 12.3, [], T, true, T, { mat: lav, base: 8.6 });
    panel([142.9, 107.4], [107, 107.4], 2.7, 4.5, 4.6, 8.6, T + 0.02, 0.05, M.glass);
    for (const s of [2.7, 4.44]) panel([142.9, 107.4], [107, 107.4], s, s + 0.07, 4.6, 8.6, T + 0.06, 0.06, M.frame);
    for (const u of [112, 117.5, 123, 128.5, 134]) b.add(new BoxGeometry(0.45, 8.4, 0.9), coral, u, 4.2, 107.9, 0);
    // East: closed bays standing out like teeth, windows in between; the paint is washed out here.
    front([142.9, 35.8], [142.9, 107.4], C, { ...o, ac: 0.6 });
    for (const v of TEETH) {
      b.box(142.9, v, 146, v + 4.6, 0, H + 1.2, lav, true); b.box(142.9, v - 0.05, 146.08, v + 4.65, 0, 4.1, faded); b.box(142.8, v - 0.1, 146.1, v + 4.7, H + 1.2, H + 1.34, M.coping);
      for (let f = 0; f < 4; f++) { b.box(142.9, v - 0.04, 146.04, v + 4.64, 4.1 + f * 3.65 + 2.6, 4.1 + f * 3.65 + 3.1, faded); b.box(146, v + 1.6, 146.06, v + 3, 4.1 + f * 3.65 + 0.8, 4.1 + f * 3.65 + 2.3, M.glass); }
    }
    b.box(143.4, 60.4, 143.46, 67.4, 8, H - 1, std(0x3f8f7c, { transparent: true, opacity: 0.55 })); // green netting
    // Link to 三館 over the passage: white bridge, the red truss on top.
    b.box(101.2 + T, 101, 107 - T, 104, 4.3, 7.6, white, true); b.box(101.2 + T, 100.9, 107 - T, 101, 5.3, 6.8, M.glass); b.box(101.2 + T, 104, 107 - T, 104.1, 5.3, 6.8, M.glass);
    for (const v of [100, 105]) { for (const y of [10.4, 12.2]) b.box(101.2, v - 0.12, 119, v + 0.12, y, y + 0.24, red); for (let u = 101.6; u < 118.5; u += 2.1) b.add(new BoxGeometry(0.14, 2.6, 0.14).rotateZ(Math.round((u - 101.6) / 2.1) % 2 ? 0.8 : -0.8), red, u + 1.05, 11.4, v); }
    for (let u = 101.8; u < 119; u += 2.1) b.box(u - 0.08, 100, u + 0.08, 105, 12.4, 12.54, red);
    for (let v = 45; v < 100; v += 9) b.solar(120.5, 126, v, v + 6.2, R);
    head(131, 38, 141, 46, R, R + 3.4, lav, coral); head(128, 97, 140, 105.8, R, R + 3.6, lav, coral); head(105.5, 44, 111, 52, 11.7, 14.4, lav); b.units(130, 60, 6, R); b.units(130, 72, 6, R);
    b.solar(111.8, 117.8, 46, 54, 11.7);
  }

  // ---------------------------------------------------------------- 工程六館：學院大門面向廣場，西北角藍綠玻璃圓梯；東側高塔與格柵雨遮
  {
    const G = 4.1, H = 12.3, R = 11.7;
    mass(110, 10.2, 133, 27, 0, R); mass(107.4, 13.6, 110, 27, 0, R); mass(131, 9.6, 139.5, 17.6, 0, 18);
    front([107.4, 27], [107.4, 13.6], B, { n: 2, teal: true, ac: 0, pitch: 2.9, low: [pane(1.5, 0.9, 3, 4)(1.8), pane(1.5, 0.9, 3, 4)(4.2), { s: 7.2, w: 3.6, y0: 0, y1: 3.1, rails: 1, fill: [[0, 3.1, 'glass']] }, pane(1.5, 0.9, 3, 4)(10.4)] });
    b.box(105.2, 15.2, 107, 26.4, 3.35, 3.5, M.steel); for (const v of row(15.2, 26.4, 1.4)) b.box(105.2, v - 0.05, 107, v + 0.05, 3.5, 3.62, M.white); // canopy
    sign('工 程 學 院', 7, 1.15, 107.4 - T - 0.03, 4.75, 20.6, -Math.PI / 2, '#b39448');
    b.box(106.3, 13.2, 107, 14, 0, 17.4, coral, true); // fin beside the stair
    b.add(new CylinderGeometry(3, 3, 12.4, 32), teal, 110, G + 6.2, 12.6); b.add(new CylinderGeometry(3.06, 3.06, G, 32), coral, 110, G / 2, 12.6); b.solid(110, 12.6, 5, 16.5, 5);
    for (let y = G; y < 16.6; y += 1.55) b.add(new CylinderGeometry(3.1, 3.1, 0.22, 32), y > 15 ? coral : lav, 110, y, 12.6, 0, false);
    for (let i = 0; i < 16; i++) b.box(110 + Math.cos(i * 0.3927) * 3.04 - 0.05, 12.6 + Math.sin(i * 0.3927) * 3.04 - 0.05, 110 + Math.cos(i * 0.3927) * 3.04 + 0.05, 12.6 + Math.sin(i * 0.3927) * 3.04 + 0.05, G, 16.4, M.steel);
    b.add(new CylinderGeometry(3.1, 3.1, 0.3, 32), coral, 110, 16.7, 12.6);
    front([110.8, 10.2], [131, 10.2], B, { n: 2, ac: 0.3, solid: [[0, 3]], ext: 0 });
    front([133, 27], [107.4, 27], B, { n: 2, teal: true, ac: 0.1, low: span(1.2, 24.6, 3, pane(1.7, 0.9, 3, 4)) });
    front([133, 17.6], [133, 27], B, { n: 2, solid: [[5.6, 10]], ac: 0, low: [{ s: 3, w: 4, y0: 0, y1: 3.4, rails: 1, fill: [[0, 3.4, 'glass']] }, pane(1.4, 0.9, 2.8, 4)(6.8)] });
    tall('工程六館', 0.8, 3.5, 133 + T + 0.03, 4.9, 26.3, Math.PI / 2, '#8f9a86');
    // Pergola beams round the roof terrace.
    for (const [u0, v0, u1, v1] of [[113.6, 26.6, 133.4, 27.1], [107, 13.4, 107.5, 27.1], [120, 12, 120.4, 27]] as const) b.box(u0, v0, u1, v1, 13.8, 14.2, coral);
    for (const u of [107.25, 113.8, 120.2, 126.6, 133]) b.box(u - 0.2, 26.6, u + 0.2, 27, H, 13.8, coral);
    b.solar(121.5, 130, 12, 18, R); b.box(121.6, 19, 131.6, 25.6, R, R + 0.12, red);
    // East tower: coral ledges at every floor, corner windows.
    for (const [a, c, k] of [[[131, 9.6], [139.5, 9.6], 0], [[139.5, 9.6], [139.5, 17.6], 1], [[139.5, 17.6], [133, 17.6], 2]] as [P, P, number][]) {
      b.skin(a, c, 18.6, k === 2 ? span(4.1, 18, 3.6, (y) => [slit(3.6, y - 1, y + 0.5, 2.4)]) : span(4.1, 18, 3.6, (y) => [slit(6.2, y - 1, y + 1, 1.2)]), T, true, T, { mat: lav, base: G });
      b.skin(a, c, G, [], T, false, T, { mat: k === 2 ? coral : lav });
      for (const y of [4.1, 7.7, 11.3, 14.9, 18.2]) panel(a, c, 0, Math.hypot(c[0] - a[0], c[1] - a[1]) + T + 0.3, y, y + 0.35, T + 0.1, 0.4, coral);
    }
    b.box(131, 10.2, 131.2, 17.6, 12.2, 18.5, lav);
    b.add(new BoxGeometry(6.6, 0.2, 7).rotateZ(0.16), M.dark, 136.8, 5, 21.2); for (let i = 0; i < 6; i++) b.add(new BoxGeometry(6.6, 0.1, 0.1).rotateZ(0.16), white, 136.8, 4.86, 18.4 + i * 1.12, 0, false);
    b.box(133.4, 18, 139.4, 24.6, 0, 0.3, M.slab, true); b.railing([[139.3, 18.2], [139.3, 21.2]], 0.3);
    for (const u of [114, 119.5, 125]) { b.box(u - 2.2, 27.5, u + 2.2, 28.7, 0, 0.55, coral, true); b.box(u - 2.1, 27.6, u + 2.1, 28.6, 0.55, 1.25, M.hedge); }
    // High walkway across to 四館.
    b.box(113.4, 27 + T, 116.8, 35.8 - T, 8.2, 8.55, coral, true); for (const u of [113.4, 116.6]) { b.box(u, 27 + T, u + 0.2, 35.8 - T, 8.55, 8.95, coral); b.box(u, 27 + T, u + 0.2, 35.8 - T, 9.4, 9.6, coral); for (const v of row(27.8, 35, 1.8)) b.box(u, v - 0.1, u + 0.2, v + 0.1, 8.9, 9.4, coral); }
  }

  // ---------------------------------------------------------------- 工程五館：北棟五層（挑高門廊）、連接棟、南棟四層，東南是兩層的弧形玻璃量體
  {
    const o: Front = { n: 4, fh: 3.55 }, R = 18.3;
    mass(91.5, -58.3, 98.6, -38.4, 0, R); mass(98.6, -50.4, 110, -38.4, 0, R); mass(98.6, -58.3, 110, -50.4, 11.2, R); mass(110, -58.3, 144, -38.4, 0, R);
    front([91.5, -38.4], [91.5, -58.3], A, { ...o, solid: [[0, 3.5], [16.5, 20.5]] });
    front([91.5, -58.3], [98.6, -58.3], A, { ...o, ext: 0 });
    front([98.6, -58.3], [110, -58.3], A, { n: 2, fh: 3.55, G: 0, base: 11.2, ext: 0 });
    front([110, -58.3], [144, -58.3], A, { ...o, solid: [[29, 35]] });
    front([144, -58.3], [144, -38.4], A, { ...o, solid: [[0, 3.5], [16, 21]] });
    front([121, -38.4], [91.5, -38.4], A, { ...o, solid: [[25, 30]] }); front([132.6, -38.4], [121, -38.4], A, { n: 2, fh: 3.55, G: 0, base: 11.2, ext: 0 }); front([144, -38.4], [132.6, -38.4], A, { ...o, ext: 0 });
    // Porch three storeys high: white ceiling with a dark field, grey walls with orange diamonds, glass at the back.
    b.box(98.6, -58.3, 110, -50.4, 11, 11.2, white); b.box(100.4, -57, 108.2, -51.6, 10.94, 11, planks);
    b.box(98.6 - T, -58.8, 98.95, -50.4, 0, 11.2, conc, true); b.box(109.65, -58.8, 110 + T, -50.4, 0, 11.2, conc, true); b.box(98.6 - T, -58.9, 110 + T, -58.3, 10.4, 11.6, brick);
    for (const u of [98.35, 109.95]) b.box(u, -58.92, u + 0.4, -58.7, 0, 10.4, brick);
    for (const [v, y] of [[-55.6, 2.6], [-54.2, 4.2], [-55.6, 5.8], [-54.2, 7.4]] as const) for (const u of [98.98, 109.62]) { b.add(new BoxGeometry(0.05, 1.5, 1.5).rotateX(Math.PI / 4), brick, u, y, v, 0, false); b.add(new BoxGeometry(0.07, 0.6, 0.6).rotateX(Math.PI / 4), conc, u, y, v, 0, false); }
    b.box(98.95, -50.75, 109.65, -50.4, 0, 11, sky, true); for (const u of row(99, 109.6, 1.77)) b.box(u - 0.06, -50.87, u + 0.06, -50.73, 0, 11, white); for (let y = 0.6; y < 11; y += 1.35) b.box(98.95, -50.87, 109.65, -50.73, y, y + 0.09, white);
    b.box(98.9, -60.2, 109.7, -50.7, 0, 0.6, M.slab, true); for (let i = 1; i < 4; i++) b.box(98.9, -60.2 - i * 0.36, 106, -60.2, 0, 0.6 - i * 0.15, M.plinth, true);
    b.railing([[106.2, -60.1], [109.6, -60.1]], 0.6);
    // Link block: the west door, glass to both sides, three small windows over it.
    mass(121, -38.4, 132.6, -22, 0, 11.5);
    const grid = (s: number, w: number): Opening[] => [pane(w, 0.7, 3.3, 2)(s), pane(w, 4.6, 7.2, 1)(s), pane(w, 8.4, 10.8, 1)(s)];
    b.skin([121, -22], [121, -38.4], 12.1, [...grid(3, 4), ...grid(13.6, 4), { s: 8.2, w: 4.2, y0: 0, y1: 3.4, rails: 1, fill: [[0, 3.4, 'glass']] }, ...each([6.8, 8.2, 9.6], lattice(0.6, 5.2, 7, 'louvre')), pane(4, 8.4, 10.8)(8.2)], 0, true, T, { mat: conc });
    panel([121, -22], [121, -38.4], 5.6, 6.1, 0, 4.7, T + 0.03, 0.12, brick); panel([121, -22], [121, -38.4], 10.3, 10.8, 0, 4.7, T + 0.03, 0.12, brick); panel([121, -22], [121, -38.4], 5.6, 10.8, 3.5, 4.7, T + 0.03, 0.12, brick);
    sign('工程五館', 3.4, 0.8, 121 - T - 0.12, 4.1, -30.2, -Math.PI / 2, '#5a4726');
    b.skin([132.6, -38.4], [132.6, -21.4], 12.1, [...grid(3.4, 3.4), ...grid(8.2, 3.4), ...grid(13, 3.4)], 0, true, T, { mat: conc });
    // South block.
    mass(101, -22, 127, -5.9, 0, 15);
    const p: Front = { n: 3, fh: 3.6 };
    front([101, -5.9], [101, -22], A, { ...p, solid: [[0, 3], [13, 17]] }); front([101, -22], [121, -22], A, { ...p, ext: 0 });
    b.skin([111.1, -5.9], [101, -5.9], 15.5, [pane(4, 0.8, 7.4, 4)(2.8), pane(4, 0.8, 7.4, 4)(7.4), pane(4, 9, 11)(2.8), pane(4, 9, 11)(7.4), pane(4, 12.4, 14.2)(2.8), pane(4, 12.4, 14.2)(7.4)], T, true, T, { mat: conc });
    for (const s of [0.5, 5.1, 9.7]) panel([111.1, -5.9], [101, -5.9], s - 0.35, s + 0.35, 0, 8, T + 0.05, 0.16, brick); panel([111.1, -5.9], [101, -5.9], 0, 10.1, 7.6, 8.2, T + 0.05, 0.16, brick);
    b.box(111.1, -6.2, 127.3, -5.6, 8.2, 15.5, conc); b.box(126.7, -22.3, 127.3, -5.9, 8.2, 15.5, conc); b.box(126.6, -22.4, 127.4, -5.5, 15.5, 15.62, M.coping); b.box(121, -22.3, 127, -22, 11, 15.5, conc); b.box(111, -6.2, 126.6, -5.5, 15.5, 15.62, M.coping);
    for (const y of [10, 13]) { b.box(112, -5.62, 126, -5.55, y, y + 1.6, M.glass); for (let u = 112; u <= 126; u += 2) b.box(u - 0.05, -5.6, u + 0.05, -5.5, y, y + 1.6, white); b.box(127.3, -20, 127.36, -8, y, y + 1.6, M.glass); for (let v = -20; v <= -8; v += 2) b.box(127.3, v - 0.05, 127.4, v + 0.05, y, y + 1.6, white); b.box(127.3, -22.3, 127.34, -5.6, y + 1.75, y + 2.2, brick); }
    for (const v of [-20.6, -15.4, -10.2]) b.solar(103, 119.5, v, v + 4.6, 15);
    head(120.4, -21, 126.4, -12, 15, 17.8, conc);
    // Curved roof and upright yellow louvres at its west end.
    const [l0, m0, l1, m1] = LOUVRE_BOX;
    b.box(l0 + 0.6, m0 + 0.4, l1 - T, m1 - 0.4, 0, 0.15, M.slab, true); for (const v of [m0 + 0.5, m1 - 0.5]) b.box(l0 + 0.4, v - 0.35, l0 + 1.1, v + 0.35, 0, 11.4, conc, true);
    for (const y of [4.1, 7.7]) { b.box(l0 + 0.5, m0 + 0.4, l1 - T, m1 - 0.4, y, y + 0.3, conc, true); b.box(l0 + 0.5, m0 + 0.4, l0 + 0.65, m1 - 0.4, y + 0.3, y + 1.2, conc); }
    for (const v of row(m0 + 1.2, m1 - 1.2, 0.55)) b.box(l0 - 0.1, v - 0.05, l0 + 0.25, v + 0.05, 3.2, 11.3, ochre);
    for (const y of [4.3, 7.6, 10.9]) b.box(l0 + 0.2, m0 + 1, l0 + 0.32, m1 - 1, y, y + 0.12, M.steel);
    for (let i = 0; i < 6; i++) { const x = l0 - 0.7 + i * 1.12; b.add(new BoxGeometry(1.24, 0.16, m1 - m0 + 1.6).rotateZ(0.5 - i * 0.13), M.dark, x + 0.5, 11.3 + Math.sin((i + 0.5) * 0.27) * 2.1, (m0 + m1) / 2); }
    // The round hall: brick frames with teal glass on the plaza side, tall fins toward the trees.
    const pts = HALLS.find((q) => q.id === 296668601)!.pts, arc = pts.slice(9), D = 8.7;
    b.add(poly([...arc, [111.1, -14], [121, -14], [121, -21.4]], D - 0.6, 3), M.roof);
    for (let i = 0; i + 1 < arc.length; i++) {
      const a = arc[i]!, c = arc[i + 1]!, l = Math.hypot(c[0] - a[0], c[1] - a[1]), south = i >= 6;
      b.skin(a, c, D, l > 3 ? [{ s: l / 2, w: l - 0.8, y0: 0.9, y1: 7.6, rails: 4, fill: [[0.9, 7.6, 'glass']] }] : [], 0.2, true, T, { mat: south ? brick : conc });
      if (l <= 3) continue;
      if (south) panel(a, c, 0.4, l - 0.4, 0.9, 7.6, PANE + 0.04, 0.03, teal);
      else { panel(a, c, 0, l, 0, 0.9, T + 0.02, 0.05, brick); for (const s of row(0.5, l - 0.5, 0.95)) panel(a, c, s - 0.06, s + 0.06, 0.9, 7.9, T + 0.1, 0.45, M.plinth); }
    }
    b.solid(128, -7, 26, D - 0.6, 14); b.solid(128, 1, 18, D - 0.6, 10); b.solid(130, -16, 14, D - 0.6, 8);
    for (const u of [127.6, 130.6]) for (let i = 0; i < 6; i++) b.box(u, -4 + i * 1.8, u + 1.9, -2.7 + i * 1.8, D - 0.5, D + 0.9, white);
    for (const v of [-56, -51.4, -46.8, -42.2]) for (const u of [112, 126]) b.solar(u, u + 13, v, v + 3, R);
    head(92.5, -48, 98.4, -39.4, R, R + 3.4, conc, brick); head(133, -45, 142, -39.4, R, R + 3.4, conc, brick);
    stepsEast(b, 121 - T - 2.2, -31.9, -28.5, 0.15, 2, concrete);
  }
}
