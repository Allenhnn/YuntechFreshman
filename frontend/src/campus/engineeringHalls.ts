import { BoxGeometry, CylinderGeometry, OctahedronGeometry, PlaneGeometry, Shape, ShapeGeometry, SphereGeometry, TorusGeometry, Vector2, type MeshStandardMaterial } from 'three';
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
  { id: 296668599, height: 12.6, levels: 3, pts: [[0, 0], [0, -58.9], [83.5, -58.9], [83.5, -36.1], [27.4, -36.1], [27.4, -20], [44, -20], [44, -21.9], [84.2, -21.9], [84.2, 0]] },
  { id: 292500604, height: 15.4, levels: 4, pts: [[4.7, 112.9], [2.6, 112], [1.7, 109.9], [1.7, 33], [55, 33], [55, 56], [19.6, 56], [19.6, 69.3], [23.4, 69.3], [23.4, 90], [25.6, 90], [25.6, 101.3], [19.6, 101.3], [19.6, 112.9]] },
  { id: 292500313, height: 37, levels: 10, pts: [[29.6, 104.5], [29.6, 84.5], [68, 84.5], [68, 82.6], [75.6, 82.6], [75.6, 81.5], [80.6, 81.5], [80.6, 84.5], [101.2, 84.5], [101.2, 106.7], [38.3, 106.7], [38.3, 104.5]] },
  { id: 296668603, height: 19.2, levels: 5, pts: [[107, 107.4], [107, 90.8], [119, 90.8], [119, 55.9], [104, 55.9], [104, 35.8], [131, 35.8], [131, 34.7], [142.9, 34.7], [142.9, 107.4]] },
  { id: 296668601, height: 19, levels: 5, pts: [
    [101, -5.9], [101, -22], [121, -22], [121, -38.4], [91.5, -38.4], [91.5, -58.3], [144, -58.3], [144, -38.4], [132.6, -38.4], [132.6, -21.4],
    [138.5, -20], [143.2, -15.3], [145.5, -9.1], [144.7, -2.4], [141.5, 3.2], [136.6, 6], [129.8, 7.1], [122.7, 6.5], [116.6, 4.6], [112.2, 0.3], [111.1, -5.8]] },
  { id: 296668602, height: 19.2, levels: 5, pts: [[107.4, 27], [107.4, 13.9], [108.1, 12.4], [109.6, 11.75], [113.5, 11.75], [113.5, 10.2], [131, 10.2], [131, 9.6], [139.5, 9.6], [139.5, 17.6], [133, 17.6], [133, 27]] },
];

/** 校徽（使用者 2026-12-27 給的圖）：六片中空菱形花瓣，兩兩之間一道 V 形。r: half its height in metres. */
function emblem(r: number): ShapeGeometry {
  const petal: readonly P[] = [[-217, -23], [-112, -57], [-12.5, 0], [-112, 57], [-217, 23], [-217, 0.5], [-112, 39], [-47, 0], [-112, -39], [-217, -0.5]];
  const vee: readonly P[] = [[-65.5, -213], [0, -158], [65.5, -213], [81.5, -204], [0, -136], [-81.5, -204]];
  const k = r / 213;
  return new ShapeGeometry(Array.from({ length: 6 }, (_, i) => i * (Math.PI / 3)).flatMap((a) => [petal, vee].map((pts) =>
    new Shape(pts.map(([x, y]) => new Vector2((x * Math.cos(a) - y * Math.sin(a)) * k, (x * Math.sin(a) + y * Math.cos(a)) * k))))));
}

/** Winding stair behind yellow posts and the galleries at the west end of 五館's south block; the steps of its north-west porch; the terrace at its south door. */
export const LOUVRE_BOX = [94.8, -17.4, 101, -5.7] as const, FIVE_PORCH = [89.7, -57.4, 91.5, -49.8] as const, FIVE_TERRACE = [96.7, -5.5, 110.6, -2.2] as const;
/** 四館's court, three steps up from the lawn side and the south (the outermost step); its slatted shed; the way through under the north wing. */
export const FOUR_COURT = [103.4, 55.9, 119, 80] as const, FOUR_SHED = [142.9, 97.6, 145.6, 101.8] as const, FOUR_WAY = { u0: 112.5, u1: 119, v0: 35.8, v1: 55.9, y: 0.45 } as const;
/** Open ground floor through 一館's south wing, from the forecourt into its court; the stair in it. */
export const PASSAGE = { u0: 28, u1: 44, stair: [36.4, -13.4, 44, -8.8] } as const;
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
  /** Part of a plain stretch without the brick stripes. */
  cut?: readonly [number, number];
  top?: number; ext?: number; teal?: boolean; pitch?: number; ac?: number;
  /** No air-conditioners on the first floor over the ground floor. */
  bare?: boolean;
}

export function createEngineeringHalls(kit: StoneKit, parts: ReturnType<typeof quarterParts>): void {
  const { site, M, std, canvas, T, PANE } = kit;
  const { words, pane, lattice, each, white } = parts;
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
  const red = std(0xc22f33, { roughness: 0.55 }), sky = std(0x55656f, { roughness: 0.15, metalness: 0.4 }), terrace = std(0x9a6a52), planks = std(0x3d342e), terraceTop = std(0xb9b48f);
  const pale = washed('#b9bcbc', 'rgba(70,74,78,0.35)');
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
  const front = (a: P, c: P, look: Look, { n, fh = 3.8, G = 4.1, base = G, solid = [], low, extra = [], top = 0.6, ext = T, teal: green = false, pitch = 3.5, ac = 0.4, cut, bare }: Front): void => {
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
          if (!(bare && !f) && rnd(s * 7 + f * 13 + a[0] + a[1]) < ac) {
            const q = s + (rnd(s + f) - 0.5) * (w - 1);
            panel(a, c, q - 0.42, q + 0.42, y + 0.1, y + 0.7, T + 0.2, 0.34, white); panel(a, c, q - 0.3, q + 0.12, y + 0.18, y + 0.62, T + 0.38, 0.02, M.dark);
          }
        }
        const strip = new PlaneGeometry(s1 - s0, 0.68), uv = strip.attributes.uv!;
        for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * k);
        const du = (c[0] - a[0]) / len, dv = (c[1] - a[1]) / len, m = (s0 + s1) / 2, o = T + 0.015;
        b.add(strip, look.band, a[0] + du * m + dv * o, y + 2.86, a[1] + dv * m - du * o, Math.atan2(dv, -du), false);
      }
      if (!low && G > 0) for (let i = 0; i < k; i++) { const s = s0 + (i + 0.5) * p; ground.push(pane(w, 0.85, 3.1)(s)); if (rnd(s * 3 + a[1]) < ac) panel(a, c, s - 0.45, s + 0.45, 0.15, 0.8, T + 0.2, 0.34, white); }
    }
    for (const [s0, s1] of solid) for (let f = 0; f < n; f++) panel(a, c, Math.max(0, s0), Math.min(len + ext, cut && cut[0] > s0 && cut[0] < s1 ? cut[0] : s1), base + f * fh + 2.52, base + f * fh + 3.2, T, 0.05, look.stripe);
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
  const slit = (s: number, y0: number, y1: number, w = 0.9): Opening => ({ s, w, y0, y1, rails: Math.round((y1 - y0) / 1.3), fill: [[y0, y1, 'glass']] });

  // ---------------------------------------------------------------- 工程一館：三層，兩翼夾一條東向開口的林蔭中庭；南翼西半底層架空，有通道直通中庭
  {
    const H = 12.3, R = H - 0.6, { u0: P0, u1: P1 } = PASSAGE, E = 81, o: Front = { n: 2 };
    const pairs = (from: number, to: number): Opening[] => span(from, to, 3.7, (s) => each([s - 0.82, s + 0.82], pane(1.25, 0.75, 3.3)));
    /** Outdoor units and the concrete sills under a row of paired windows. */
    const sills = (a: P, c: P, from: number, to: number): void => { for (const q of span(from, to, 3.7, pane(1, 0, 1))) { panel(a, c, q.s - 1.5, q.s + 1.5, 0, 0.72, T, 0.06, M.plinth); for (const k of [-0.82, 0.82]) if (rnd(q.s * 3 + k) < 0.6) { panel(a, c, q.s + k - 0.42, q.s + k + 0.42, 0.12, 0.76, T + 0.24, 0.34, white); panel(a, c, q.s + k - 0.28, q.s + k + 0.16, 0.2, 0.68, T + 0.42, 0.02, M.dark); } } };
    /** The stair window reads as one strip from the brick up, across the stripes. */
    const tallSlit = (a: P, c: P, s: number): void => { panel(a, c, s - 0.45, s + 0.45, 1.3, 11.3, T + 0.04, 0.03, M.glass); for (let y = 1.3; y <= 11.4; y += 1) panel(a, c, s - 0.45, s + 0.45, y - 0.03, y + 0.03, T + 0.06, 0.04, M.frame); for (const k of [-0.45, 0, 0.45]) panel(a, c, s + k - 0.03, s + k + 0.03, 1.3, 11.3, T + 0.06, 0.04, M.frame); };
    // Solid cores: north wing with a nook in its east end, link, terrace, south wing with the open ground floor.
    mass(0, -58.9, E, -36.1, 0, R); mass(E, -58.9, 83.5, -50, 0, R); mass(E, -46.4, 83.5, -36.1, 0, R);
    mass(14.5, -36.1, 27.4, -20, 0, R); mass(0, -36.1, 14.5, -20, 0, 4.1);
    mass(0, -20, P1, 0, 4.1, R); mass(5, -20, P0, -6.6, 0, 4.1); mass(P1, -21.9, 84.2, 0, 0, R);

    // West: closed gable over the open corner, a terrace behind a high brick wall, the north wing with a side door.
    front([0, 0], [0, -20], A, { ...o, solid: [[0, 20]], G: 0, base: 4.1 });
    b.box(-0.36, -36.1, 0, -20, 0, 7.9, brick, true); b.box(-0.44, -36.1, 0.08, -20.4, 7.9, 8.04, M.coping);
    b.box(-0.42, -35.7, -0.3, -34.5, 2.6, 7.4, M.dark); for (let y = 2.9; y < 7.4; y += 0.45) b.box(-0.46, -35.7, -0.4, -34.5, y, y + 0.06, M.steel);
    front([0, -20], [14.5, -20], A, { ...o, G: 0, base: 4.1, ext: 0 }); front([14.5, -20], [14.5, -36.1], A, { ...o, G: 0, base: 4.1, ext: 0 }); front([14.5, -36.1], [0, -36.1], A, { ...o, G: 0, base: 4.1, ext: 0 });
    front([0, -36.1], [0, -58.9], A, { ...o, solid: [[0, 4.5], [15, 23]], low: [pane(2, 0.8, 3.1)(4), { s: 9.6, w: 2.2, y0: 0, y1: 3, rails: 1, fill: [[0, 3, 'glass']] }, pane(2, 0.8, 3.1)(13.6)] });
    b.box(-1.7, -47.2, -T, -44.2, 3.15, 3.33, M.soffit, true);

    // North: a plain bay with the back door, its canopy carrying a small balcony.
    const N0: P = [0, -58.9], N1: P = [83.5, -58.9];
    front(N0, N1, A, { ...o, solid: [[0, 4.2], [14.4, 22], [78, 84]], low: [...pairs(4.2, 14.4), { s: 18.2, w: 3, y0: 0, y1: 3, rails: 1, fill: [[0, 3, 'glass']] }, ...pairs(22, 78)], extra: [{ s: 18.2, w: 2.6, y0: 4.6, y1: 6.5, rails: 1, fill: [[4.6, 6.5, 'glass']] }] });
    sills(N0, N1, 4.2, 14.4); sills(N0, N1, 22, 78);
    b.box(15.2, -61.2, 21.4, -58.9, 3.4, 3.75, M.plinth, true);
    for (const [u0, v0, u1, v1] of [[15.2, -61.2, 21.4, -61.05], [15.2, -61.2, 15.35, -59.3], [21.25, -61.2, 21.4, -59.3]] as const) b.box(u0, v0, u1, v1, 3.75, 4.5, conc);
    for (const u of [16.2, 20.4]) { b.box(u - 0.2, -61, u + 0.2, -60.6, 0, 3.4, conc, true); b.box(u - 0.45, -60.6, u + 0.45, -60.2, 3.8, 5, white); b.box(u - 0.3, -60.64, u + 0.3, -60.6, 4.2, 4.8, M.dark); }
    b.box(15.6, -61.4, 21, -58.9, 0, 0.12, M.plinth, true);
    for (const u of [2.2, 24.2, 45, 66]) b.box(u, -58.9 - T - 0.1, u + 0.1, -58.9 - T, 0, H - 0.3, white); // rain pipes

    // East end of the north wing: gable, a deep nook with the service door, the stair tower.
    front([83.5, -58.9], [83.5, -50], A, { ...o, solid: [[0, 9]], low: [] });
    front([83.5, -50], [E, -50], A, { ...o, solid: [[0, 3]], low: [], ext: 0 }); front([E, -46.4], [83.5, -46.4], A, { ...o, solid: [[0, 3]], low: [], ext: 0 });
    front([E, -50], [E, -46.4], A, { ...o, solid: [[0, 4]], low: [{ s: 1.8, w: 1.5, y0: 0, y1: 2.6, rails: 1, fill: [[0, 2.6, 'glass']] }], ext: 0 });
    for (const y of [6.2, 10]) b.box(82, -47.3, 82.8, -46.9, y, y + 0.65, white);
    front([83.5, -46.4], [83.5, -36.1], A, { ...o, solid: [[0, 11]], low: [], extra: [] });
    front([83.5, -36.1], [73.5, -36.1], A, { ...o, solid: [[0, 10]], low: [slit(5, 1.3, 3.7)], extra: [slit(5, 4.5, 11.3)], ext: 0 });
    tallSlit([83.5, -36.1], [73.5, -36.1], 5);
    head(73.5, -46.4, 83.5 + T, -36.1 + T, R, 15.8, conc, brick);

    // Court, north side: the workshops, then the tall glazing that goes on round the west side.
    front([73.5, -36.1], [42, -36.1], A, { ...o, low: pairs(0.7, 30.8), ext: 0 }); sills([73.5, -36.1], [42, -36.1], 0.7, 30.8);
    const glazed = (a: P, c: P, k: number): void => {
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]), p = (len - 0.8) / k, at = Array.from({ length: k }, (_, i) => 0.4 + (i + 0.5) * p), w = p - 0.75;
      b.skin(a, c, H, at.flatMap((s) => [{ s, w, y0: 4.55, y1: 7.7, rails: 4, fill: [[4.55, 7.7, 'glass']] } as Opening, pane(w, 8.9, 10.7, 1)(s)]), 0, true, T, { mat: pale, base: 4.1 });
      b.skin(a, c, 4.1, at.map((s): Opening => ({ s, w, y0: 0, y1: 3.55, rails: 3, fill: [[0, 3.55, 'glass']] })), 0, false, T, { mat: brick });
      for (let i = 0; i <= k; i++) { const s = 0.4 + i * p; panel(a, c, Math.max(0, s - 0.3), Math.min(len, s + 0.3), 7.75, 8.5, T, 0.05, brick); panel(a, c, Math.max(0, s - 0.3), Math.min(len, s + 0.3), 10.95, 11.6, T, 0.05, brick); }
      for (const s of at) for (const x of [-w / 6, w / 6]) panel(a, c, s + x - 0.04, s + x + 0.04, 4.55, 7.7, PANE + 0.08, 0.06, white);
    };
    glazed([42, -36.1], [27.4, -36.1], 4); glazed([27.4, -36.1], [27.4, -20], 5);

    // Court, south side: open under the first floor as far as u 44, then the wing steps out.
    front([27.4, -20], [P1, -20], A, { ...o, G: 0, base: 4.1, ext: 0 });
    front([P1, -20], [P1, -21.9], A, { ...o, solid: [[0, 2]], low: [], ext: T });
    front([P1, -21.9], [73.2, -21.9], A, { ...o, low: pairs(0.7, 28.5), ext: 0 }); sills([P1, -21.9], [73.2, -21.9], 0.7, 28.5);
    front([73.2, -21.9], [84.2, -21.9], A, { ...o, solid: [[0, 11]], low: [slit(2.2, 1.3, 3.7)], extra: [slit(2.2, 4.5, 11.3)] }); tallSlit([73.2, -21.9], [84.2, -21.9], 2.2);
    front([84.2, -21.9], [84.2, 0], A, { ...o, solid: [[0, 22]], low: [], extra: [slit(15, 9.1, 10.2, 5), slit(15, 5.2, 6.3, 5)] });

    // South: plain end with three ribbon windows, paired windows in brick, sunshades, then the arcade.
    const S0: P = [84.2, 0], S1: P = [0, 0], ribbon = (y: number): Opening => ({ s: 9.9, w: 3.6, y0: y, y1: y + 0.55, fill: [[y, y + 0.55, 'glass']] });
    front(S0, S1, A, { ...o, G: 0, base: 4.1, solid: [[0, 12]], cut: [7.9, 12], extra: [ribbon(6.7), ribbon(10.5)] });
    b.skin(S0, [P1, 0], 4.1, [ribbon(3.2), ...pairs(12.4, 39.6)], 0, false, T, { mat: brick }); sills(S0, S1, 12.4, 39.6);
    for (let u = 48; u < 68; u += 3.5) { b.add(new BoxGeometry(3.3, 0.07, 1).rotateX(0.2), white, u, 7.62, T + 0.5, 0); for (const k of [-1.5, 0, 1.5]) b.box(u + k - 0.04, T, u + k + 0.04, T + 0.95, 7.36, 7.46, M.steel); }
    for (const u of [46, 57.4, 71.8]) b.box(u, T, u + 0.1, T + 0.1, 0, H - 0.3, white);

    // Arcade and passage: piers of brick, washed stone and brick again, beams, globe lamps; dark glazed rooms behind.
    const pier = (u: number, v: number): void => { b.box(u - 0.42, v - 0.42, u + 0.42, v + 0.42, 0, 2.5, brick, true); b.box(u - 0.4, v - 0.4, u + 0.4, v + 0.4, 2.5, 3.5, conc); b.box(u - 0.42, v - 0.42, u + 0.42, v + 0.42, 3.5, 3.95, brick); };
    for (const u of [0.05, 5.3, 10.5, 16, 21.5, 27, 32.4, 38.2]) pier(u, 0.05);
    for (const v of [-4.9, -9.8, -14.7]) pier(0.05, v);
    for (const u of [32.4, 38.2]) pier(u, -19.6);
    for (const [u, v] of [[34.6, -10.2], [34.6, -14.6], [31, -10.2]] as const) { b.add(new CylinderGeometry(0.3, 0.3, 3.95, 14), conc, u, 1.98, v); b.solid(u, v, 0.55, 3.95, 0.55); }
    b.box(-T, -6.6, P0, T, 3.95, 4.1, M.soffit); b.box(-T, -20 + T, 5, -6.6, 3.95, 4.1, M.soffit); b.box(P0, -20 - T, P1, T, 3.95, 4.1, M.soffit);
    for (const u of [2.6, 7.9, 13.2, 18.7, 24.2]) b.box(u - 0.15, -6.1, u + 0.15, 0, 3.68, 3.95, M.soffit);
    for (let u = P0 + 2.4; u < P1; u += 2.8) b.box(u - 0.15, -19.8, u + 0.15, 0, 3.68, 3.95, M.soffit);
    for (const v of [-6.6, -13.2]) b.box(P0, v - 0.2, P1, v + 0.2, 3.6, 3.95, M.soffit);
    for (const u of [10.5, 21.5, 32.4]) { b.box(u - 0.04, -0.75, u + 0.04, -0.37, 2.5, 2.58, M.dark); b.add(new SphereGeometry(0.2, 12, 8), white, u, 2.78, -0.72, 0, false); }
    // One step up all along the front.
    b.box(-0.4, -20, 5, 0.9, 0, 0.14, M.plinth, true); b.box(5, -6.6, P0, 0.9, 0, 0.14, M.plinth, true); b.box(P0, -20.4, P1, 0.9, 0, 0.14, M.plinth, true);
    b.skin([5, -6.6], [5, -20], 4.1, [pane(2.8, 0.7, 3.2, 2)(2.6), { s: 7.4, w: 4.4, y0: 0, y1: 3.2, rails: 1, fill: [[0, 3.2, 'glass']] }], 0, false, T, { mat: brick }); b.skin([5, -20], [0, -20], 4.1, [], 0, false, T, { mat: brick });
    b.skin([P0, -6.6], [5, -6.6], 4.1, [pane(3.4, 0.5, 3.3, 2)(3), pane(3.4, 0.5, 3.3, 2)(7.4), { s: 14.5, w: 5.6, y0: 0, y1: 3.2, rails: 1, fill: [[0, 3.2, 'glass']] }, pane(2.8, 0.7, 3.2, 2)(20.4)], T, false, T, { mat: brick });
    b.skin([P0, -20], [P0, -6.6], 4.1, [pane(3, 0.7, 3.2, 2)(3.2), { s: 9, w: 3, y0: 0, y1: 3, rails: 1, fill: [[0, 3, 'glass']] }], T, false, T, { mat: brick });
    b.skin([P1, 0], [P1, -20], 2.5, [], 0, false, T, { mat: brick }); b.box(P1 - T, -20, P1, 0, 2.5, 3.5, conc); b.box(P1 - T - 0.02, -20, P1, 0, 3.5, 3.95, brick);
    sign('工程一館', 4.6, 1.05, 13.5, 3.62, -6.6 + T + 0.03, 0);
    { // The stair: up toward the east, back above itself, brick parapets.
      const [s0, w0, s1, w1] = PASSAGE.stair, mid = (w0 + w1) / 2, n = 12, land = s1 - T - 1.4, run = (land - s0) / n, rise = 3.95 / (2 * n);
      for (let i = 0; i < n; i++) {
        b.box(s0 + i * run, mid + 0.12, s0 + (i + 1) * run, w1 - 0.12, Math.max(0.1, (i - 1.5) * rise), 0.14 + (i + 1) * rise, M.plinth);
        b.box(land - (i + 1) * run, w0 + 0.12, land - i * run, mid - 0.12, (n + i - 1.5) * rise, 0.1 + (n + i + 1) * rise, M.plinth);
      }
      b.box(land, w0, s1 - T, w1, n * rise - 0.2, n * rise + 0.14, M.plinth);
      const tilt = Math.atan2(n * rise, land - s0), L = Math.hypot(n * rise, land - s0), cx = (s0 + land) / 2;
      const rail = (v: number, y: number, a: number): void => { const q = new BoxGeometry(L, 1.45, 0.14).translate(0, -0.2, 0), uv = q.attributes.uv!; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L, uv.getY(i) * 1.45); b.add(q.rotateZ(a), brick, cx, y, v); b.add(new BoxGeometry(L, 0.06, 0.06).translate(0, 0.72, 0).rotateZ(a), M.dark, cx, y, v, 0, false); };
      rail(w1 - 0.06, n * rise * 0.5 + 0.45, tilt); rail(mid + 0.06, n * rise * 0.5 + 0.45, tilt); rail(w0 + 0.06, n * rise * 1.5 + 0.3, -tilt); rail(mid - 0.08, n * rise * 1.5 + 0.3, -tilt);
      b.box(land, w1 - 0.14, s1 - T, w1, n * rise - 0.2, n * rise + 1.1, brick);
      b.solid((s0 + s1) / 2, (w0 + w1) / 2, s1 - s0, 3.9, w1 - w0);
    }

    // South wing's stair tower.
    head(73.2 - T, -21.9 - T, 84.2 + T, -13, R, 16.4, conc, brick);
    // Roofs as in the aerial view: long rows of panels, two stair heads, the white sheds over the court.
    const panels = (u0: number, u1: number, v0: number, v1: number): void => { const k = Math.max(1, Math.round((u1 - u0) / 12)), p = (u1 - u0) / k; for (let i = 0; i < k; i++) b.solar(u0 + i * p, u0 + (i + 1) * p - 0.25, v0, v1, R); };
    for (const [u0, u1, v0, v1] of [
      [33, 77, -57.8, -54.6], [33, 77, -53, -49.8], [33, 72, -48.4, -45.2], [50, 72, -42.6, -39.4], [4, 17, -52.6, -49.4], [7, 18, -47.6, -44.4], [10, 26, -42.4, -39.2],
      [17.5, 26, -35.4, -32.6], [17.5, 26, -31.4, -28.6], [17.5, 26, -27.4, -24.6],
      [4, 15, -18, -15], [4, 50, -13.4, -10.2], [35, 77, -8.2, -5], [4, 17, -8.2, -5],
    ] as const) panels(u0, u1, v0, v1);
    head(23, -51, 30, -45.4, R, R + 2.8, conc); head(17.5, -21.6, 23.6, -16, R, R + 2.8, conc);
    for (const [u0, v0, u1, v1, h] of [[54, -16, 72, -11.8, 1.7], [62, -20.4, 72, -16.1, 2.2]] as const) { b.box(u0, v0, u1, v1, R, R + h, white); b.box(u0 - 0.2, v0 - 0.2, u1 + 0.2, v1 + 0.2, R + h, R + h + 0.1, panelGrey); }
    b.box(47, -21, 52, -18, R, R + 1.6, terraceTop);
    b.units(30, -39, 3, R); b.units(44, -17.6, 2, R);
    for (const [u, v] of [[29, -20.6], [60, -44], [79, -3]] as const) { b.add(new CylinderGeometry(0.75, 0.75, 1.5, 14), M.steel, u, R + 1, v); }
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

  // ---------------------------------------------------------------- 工程二館：西北角與南端四層，東半與沿路中段三層；北、東兩面底層是磚柱廊；中庭側紅瓦門廊；南端圓角矮樓
  {
    const fh = 3.65, H4 = 16.05, R4 = H4 - 0.6, H3 = 12.8, R3 = H3 - 0.6, X = 33;
    const four: Front = { n: 3, fh, top: 1, ac: 0.55 }, three: Front = { n: 2, fh, top: 1.4, ac: 0.55 };
    /** The fourth storey where it stands over a three-storey roof. */
    const over: Front = { n: 1, fh, G: 0, base: 11.4, top: 1, ext: 0 };
    /** Brick carried up to the first-floor sills, the grey columns running down through it. */
    const apron = (a: P, c: P, s0: number, s1: number): void => { const k = Math.max(1, Math.round((s1 - s0) / 3.5)), p = (s1 - s0) / k; for (let i = 0; i < k; i++) panel(a, c, s0 + i * p + 0.34, s0 + (i + 1) * p - 0.34, 4.08, 4.83, T, 0.05, brick); };
    mass(1.7, 33, X, 37.2, 4.1, R4); mass(X, 33, 51, 37.2, 4.1, R3); mass(51, 33, 55, 56, 4.1, R3); mass(1.7, 37.2, X, 56, 0, R4); mass(X, 37.2, 51, 56, 0, R3);
    mass(1.7, 56, 19.6, 90, 0, R3); mass(1.7, 90, 25.6, 101.3, 0, R4);

    // North, over the arcade; the fourth storey ends at u 33.
    front([1.7, 33], [X, 33], A, { ...four, G: 0, base: 4.1, solid: [[0, 5.4]], ext: 0 }); front([X, 33], [55, 33], A, { ...three, G: 0, base: 4.1, solid: [[14.4, 22]] });
    apron([1.7, 33], [X, 33], 5.4, 30.6); apron([X, 33], [55, 33], 0.7, 14.4);
    front([X, 33], [X, 56], A, { ...over, solid: [[0, 23]], ext: T });
    // East gable, the court side.
    front([55, 33], [55, 56], A, { ...three, G: 0, base: 4.1, solid: [[0, 9], [15.4, 23.5]] });
    front([55, 56], [51, 56], A, { ...three, G: 0, base: 4.1, solid: [[0, 4]], ext: 0 }); front([51, 56], [X, 56], A, { ...three, ext: 0 }); front([X, 56], [19.6, 56], A, { ...four, ext: 0 }); front([19.6, 56], [1.7, 56], A, { ...over, solid: [[0, 18]], ext: T });
    apron([51, 56], [X, 56], 0.7, 17.3);
    // West, along the cycle sheds.
    front([1.7, 101.3], [1.7, 90], A, { ...four, solid: [[7.6, 11.3]], low: [{ s: 2.2, w: 2, y0: 0, y1: 2.9, rails: 1, fill: [[0, 2.9, 'glass']] }, pane(2.4, 0.85, 3.1)(5.6)], ext: 0 });
    front([1.7, 90], [1.7, 56], A, { ...three, ext: 0 }); apron([1.7, 90], [1.7, 56], 0.7, 33.3);
    front([1.7, 56], [1.7, 33], A, { ...four, solid: [[16.6, 23]], low: [...span(0.7, 14, 3.5, pane(2.4, 0.85, 3.1)), { s: 15.8, w: 1.8, y0: 0, y1: 2.9, rails: 1, fill: [[0, 2.9, 'glass']] }] }); apron([1.7, 56], [1.7, 33], 0.7, 16.6);
    front([1.7, 90], [19.6, 90], A, { ...over, solid: [[0, 18]] });
    // South block.
    front([19.6, 90], [25.6, 90], A, { ...four, solid: [[0, 6.2]], low: [] });
    front([25.6, 90], [25.6, 101.3], A, { ...four, solid: [[8, 12]] });
    front([25.6, 101.3], [1.7, 101.3], A, { ...four, G: 0, base: 4.1, pitch: 3.75, ac: 0.3 });
    b.skin([25.6, 101.3], [19.6, 101.3], 4.1, [pane(2, 0.9, 3)(3)], 0, false, T, { mat: brick });
    for (const [u, v] of [[1.7 - T - 0.1, 57], [1.7 - T - 0.1, 79], [25.6 + T, 97]] as const) b.box(u, v, u + 0.1, v + 0.1, 0, R3, white);

    // Low rounded hall at the south end: brick, a blank washed-stone parapet, a rail on it.
    {
      const y1 = 4.2, top = 6.6, rad = 3, cu = 4.7, cv = 109.9;
      mass(1.7, 101.3, 19.6, cv, 0, top - 0.06); mass(cu, cv, 19.6, 112.9, 0, top - 0.06); b.solid(cu, cv, 4.6, top, 4.6);
      for (const [a, c, ext, holes] of [[[19.6, 101.3], [19.6, 112.9], T, []], [[19.6, 112.9], [cu, 112.9], 0, []], [[1.7, cv], [1.7, 101.3], 0, [pane(1.8, 1.9, 3.3, 3)(4)]]] as [P, P, number, Opening[]][]) { b.skin(a, c, y1, holes, ext, false, T, { mat: brick }); b.skin(a, c, top, [], ext, true, T, { mat: conc, base: y1 }); }
      const drum = (rr: number, y0: number, y2: number, mat: Mat): void => { const q = new CylinderGeometry(rr, rr, y2 - y0, 40), uv = q.attributes.uv!; if (mat.map) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rr * 6.283, uv.getY(i) * (y2 - y0)); b.add(q, mat, cu, (y0 + y2) / 2, cv); };
      drum(rad + T, 0, y1, brick); drum(rad + T, y1, top, conc); drum(rad + T + 0.06, top, top + 0.1, M.coping);
      b.railing([[19.8, 101.9], [19.8, 113.1], [cu, 113.1], [2.5, 112.1], [1.5, cv], [1.5, 101.9]], top + 0.08);
      b.box(3, 102.4, 18.8, 111, top - 0.06, top - 0.02, M.slab);
    }

    // Ground floor in the north: slim piers in the west, then a brick wall of broad piers with pairs of tall openings.
    b.skin([1.7, 37.2], [51, 37.2], 4.1, [...span(1, 20, 3.8, pane(3, 0.3, 3.4, 2)), { s: 25.2, w: 6, y0: 0, y1: 3.2, rails: 1, fill: [[0, 3.2, 'glass']] }, ...span(31, 48.6, 3.5, pane(2.6, 0.8, 3.2, 2))], T, false, T, { mat: brick });
    b.skin([51, 37.2], [51, 56], 4.1, span(1, 18, 4, pane(2.8, 0.7, 3.2, 2)), 0, false, T, { mat: brick });
    b.box(1.7 - T, 33 - T, 55 + T, 37.2, 3.95, 4.1, M.soffit); b.box(51, 37.2, 55 + T, 56, 3.95, 4.1, M.soffit);
    b.box(1.7, 32.4, 55.4, 36.7, 0, 0.14, M.plinth, true); b.box(51.5, 36.7, 55.4, 56, 0, 0.14, M.plinth, true);
    cols([2.1, 6.2, 10.2, 15.8, 19.9, 24, 28.1], 33.1, 4, brick, 0.8);
    for (let k = 0; k < 4; k++) { const u = 32.2 + k * 4.83; b.box(u - 0.9, 32.62, u + 0.9, 33.4, 0, 4, brick, true); b.box(u + 2.15, 32.75, u + 2.63, 33.3, 0, 4, brick, true); }
    b.box(50.62, 32.62, 51.9, 33.4, 0, 4, brick, true); b.box(31.3, 32.7, 51.9, 33.35, 3.45, 4.02, brick);
    for (const v of row(33.1, 55.6, 3.7)) cols([54.6], v, 4, brick, 0.8);
    for (let u = 4.2; u < 50; u += 4.1) b.box(u - 0.14, 33.4, u + 0.14, 36.8, 3.7, 3.95, M.soffit);
    b.box(1.7 - T, 33, 1.7, 37.2, 0, 0.6, brick, true);
    sign('工程二館', 4.6, 1.05, 26.9, 3.62, 37.2 - T - 0.03, Math.PI);

    // Court: the entrance porch — three steps, brick piers, a lean-to of red tiles — and the windows over it.
    {
      const v0 = 69.3, v1 = 90, a: P = [19.6, v0], c: P = [19.6, v1], len = v1 - v0;
      front([19.6, 56], a, A, { ...three, ext: 0 }); apron([19.6, 56], a, 0.7, 12.6);
      b.skin(a, c, 4.1, [pane(3, 0.6, 3.1, 2)(2.6), { s: 7.4, w: 3.4, y0: 0.42, y1: 3.2, rails: 1, fill: [[0.42, 3.2, 'glass']] }, pane(3, 0.6, 3.1, 2)(12.2), { s: 16.8, w: 3.4, y0: 0.42, y1: 3.2, rails: 1, fill: [[0.42, 3.2, 'glass']] }], 0, false, T, { mat: brick });
      b.skin(a, c, H3, span(0.8, len - 0.8, 3.8, (s) => [pane(2.9, 6.3, 7.1)(s), pane(2.6, 9, 11, 3)(s)]), 0, true, T, { mat: conc, base: 4.1 });
      b.box(19.6, v0, 21.2, v1, 7.5, 8.3, conc); b.box(19.6, v0 + 0.2, 21.05, v1 - 0.2, 8.3, 8.36, terrace);
      for (let i = 0; i < 240; i++) { const v = v0 + 0.4 + rnd(i) * (len - 0.8), k = rnd(i + 40); b.add(new OctahedronGeometry(0.2 + rnd(i + 90) * 0.12, 0), M.hedge, 21.2 + (k < 0.5 ? 0.06 : -0.15), k < 0.5 ? 8.2 - k * 1.1 : 8.42, v, i, false); }
      b.box(19.6, v0, 24, v1, 0, 0.42, M.plinth, true); b.box(24, v0 + 0.8, 24.5, v1 - 1, 0, 0.28, M.plinth, true); b.box(24.5, v0 + 1.6, 25, v1 - 2, 0, 0.14, M.plinth, true);
      for (const v of [v0 + 0.5, v0 + 7, v0 + 13.6, v1 - 0.6]) b.box(23, v - 0.45, 23.9, v + 0.45, 0.42, 3.55, brick, true);
      b.box(19.6, v0 - 0.2, 24.7, v1, 3.5, 4.02, conc);
      const rise = 1.75, run = 4.3, slope = Math.hypot(rise, run);
      const tile = std(0xffffff, { roughness: 0.85, map: canvas(128, 128, (g) => { g.fillStyle = '#6e3a30'; g.fillRect(0, 0, 128, 128); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const k = rnd(x * 9 + y * 31); g.fillStyle = `rgb(${138 + k * 26},${74 + k * 16},${60 + k * 14})`; g.fillRect(x * 16 + 1, y * 16 + 1, 14, 14); } }, [1 / 1.6, 1 / 1.6]) });
      const q = new BoxGeometry(slope, 0.12, len), uv = q.attributes.uv!;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * slope, uv.getY(i) * len);
      b.add(q.rotateZ(-Math.atan2(rise, run)), tile, 20.1 + run / 2, 4.05 + rise / 2, (v0 + v1) / 2);
      b.box(19.6, v0, 20.2, v1, 4, 5.75, conc); b.solid(22, (v0 + v1) / 2, 5, 0.6, len, 3.5);
    }

    // Roofs.
    for (const v of [58.4, 66.2, 70, 74]) b.solar(6, 13.4, v, v + 3, R3);
    b.add(new CylinderGeometry(0.8, 0.8, 1.5, 14), M.steel, 8.6, R3 + 1, 82);
    b.box(4.6, 91, 10, 96, R4, R4 + 2.6, pale); b.box(4.5, 90.9, 10.1, 96.1, R4 + 2.6, R4 + 2.72, M.coping); b.box(10, 91, 18.4, 94, R4, R4 + 1.8, conc);
    b.units(36, 40, 5, R3); b.units(5, 40, 4, R4); head(20, 46, 27, 52, R4, R4 + 2.8, conc, brick);
    for (let u = 8; u < 54; u += 7.4) { const y = u < X ? R4 : R3; b.box(u, 33.6, u + 0.1, 55.6, y, y + 0.09, M.coping); } // the slab joints seen from above
    for (const v of [38.6, 44.4, 50.2]) { b.box(2.2, v, X, v + 0.1, R4, R4 + 0.09, M.coping); b.box(X + 0.5, v, 54.5, v + 0.1, R3, R3 + 0.09, M.coping); }
  }

  // ---------------------------------------------------------------- 工程三館：十層板樓，底兩層磚紅；北面校名塔＋玻璃梯間，梯間下是內凹大門，西側柱廊上有垂滿藤蔓的花台與內凹陽台；南面磚柱深凹
  {
    const G = 4.2, fh = 3.55, B = G + fh, H = G + 9 * fh + 0.8, R = H - 0.6, W = 29.6, up: Front = { n: 8, fh, G: 0, base: B, top: 0.8, ac: 0.5 };
    /** One small opening per storey up a closed wall. */
    const dots = (s: number, w: number, h: number, from = 0): Opening[] => Array.from({ length: 8 - from }, (_, f) => pane(w, B + (f + from) * fh + 1.1, B + (f + from) * fh + 1.1 + h)(s));
    /** Air-conditioners on the sills of the two brick storeys. */
    const unit = (a: P, c: P, s: number, y: number): void => { panel(a, c, s - 0.42, s + 0.42, y, y + 0.62, T + 0.2, 0.34, white); panel(a, c, s - 0.3, s + 0.12, y + 0.08, y + 0.54, T + 0.38, 0.02, M.dark); };
    mass(W, 86, 38.3, 104.5, 0, R); mass(38.3, 86, 101.2, 104.6, 0, R); mass(W, 84.5, 101.2, 86, B, R); mass(W, 84.5, 38.3, 86, 0, B); mass(75.6, 84.5, 101.2, 86, 0, B);
    mass(38.3, 104.6, 94, 106.7, B, R); mass(94, 104.6, 101.2, 106.7, 0, R);

    // West gable and the closed corner beside it; a stair window up the inner corner.
    const w0: P = [W, 104.5], w1: P = [W, 84.5];
    front(w0, w1, A, { ...up, solid: [[0, 20]], extra: [...dots(5.2, 0.7, 0.7), ...dots(13, 1.6, 1.2)] });
    b.skin(w0, w1, B, [pane(0.7, 2, 2.7)(5.2), pane(0.7, 5.4, 6.1)(5.2), { s: 16.6, w: 1.5, y0: 0, y1: 2.6, rails: 1, fill: [[0, 2.6, 'glass']] }], T, false, T, { mat: brick });
    front([38.3, 104.5], w0, A, { ...up, solid: [[0, 9]] }); b.skin([38.3, 104.5], w0, B, [], T, false, T, { mat: brick });
    front([38.3, 106.7], [38.3, 104.5], A, { ...up, solid: [[0, 2.4]], ext: 0 }); b.skin([38.3, 106.7], [38.3, 104.5], B, [], 0, false, T, { mat: brick });
    b.box(38.3 - T - 0.05, 104.98, 38.3 - T + 0.02, 105.86, 5, R - 1, M.glass); for (let y = 5; y < R - 1; y += 0.9) b.box(38.3 - T - 0.09, 104.98, 38.3 - T, 105.86, y, y + 0.07, M.frame);
    b.box(32.6, 104.5 + T, 34.4, 104.5 + T + 0.05, 1.5, 2.3, std(0x2f7a58));

    // North, upper storeys, west of the stair and east of the tower.
    front([W, 84.5], [68, 84.5], A, { ...up, solid: [[0, 3]], ext: 0 }); front([80.6, 84.5], [101.2, 84.5], A, up);
    b.skin([W, 84.5], [38.3, 84.5], B, [...each([3, 6.4], pane(2.2, 0.8, 3.1), pane(2.2, 5, 6.8))], 0, false, T, { mat: brick }); b.box(38.3 - 0.3, 84.5 - T, 38.3, 86, 0, B, brick);
    { // two brick storeys east of the tower
      const a: P = [80.6, 84.5], c: P = [101.2, 84.5], bays = span(0.8, 16.8, 4, (s) => [pane(2.8, 0.8, 3.2, 2)(s), pane(2.8, 4.95, 6.7, 1)(s)]);
      b.skin(a, c, B, bays, T, false, T, { mat: brick });
      for (const q of bays) if (rnd(q.s + q.y0) < 0.7) unit(a, c, q.s + 0.6, q.y0 > 4 ? 4.3 : 0.15);
      for (const q of bays) if (q.y0 > 4) panel(a, c, q.s - 1.4, q.s + 1.4, 6.85, 7.5, T, 0.04, conc);
    }

    // The arcade in front: steps, brick piers, glazing set back; over it the planter with its curtain of creepers and a deep balcony.
    {
      const a = 38.3, c = 68, us = row(39.2, 67.4, 5.64);
      b.skin([a, 86], [75.6, 86], G, [...us.slice(0, -1).flatMap((u, i): Opening[] => (i < 3 ? [pane(4.4, 1.5, 3.4, 2)(u + 2.82 - a)] : [{ s: u + 2.82 - a, w: 4.4, y0: 0.6, y1: 3.4, rails: 3, fill: [[0.6, 3.4, 'glass']] }])), { s: 33.7, w: 5.4, y0: 0.6, y1: 3.3, rails: 1, fill: [[0.6, 3.3, 'glass']] }], 0, false, T, { mat: brick });
      for (const u of us.slice(0, 3)) for (let y = 0.7; y < 1.45; y += 0.13) b.box(u + 0.62, 86 - T - 0.06, u + 5.02, 86 - T, y, y + 0.07, M.steel); // roller shutters half down
      b.skin([a, 86], [c, 86], B, us.slice(0, -1).map((u) => ({ s: u + 2.82 - a, w: 4.5, y0: G + 0.3, y1: 7.1, rails: 3, fill: [[G + 0.3, 7.1, 'glass']] } as Opening)), 0, false, T, { mat: brick, base: G });
      for (const u of us) { b.box(u - 0.45, 82.6, u + 0.45, 83.5, 0, 3.6, brick, true); b.box(u - 0.45, 84.3, u + 0.45, 85.3, G, B, brick); }
      b.box(a, 81.9, c, 86, 3.5, G, M.soffit); b.box(a - 0.1, 81.6, c, 81.9, 3.5, 4.75, conc); b.box(a - 0.1, 82.5, c, 82.7, G, 4.75, conc); b.box(a - 0.1, 81.6, a + 0.2, 84.6, 3.5, 4.75, conc); b.box(a + 0.2, 81.9, c, 82.5, G, 4.6, terrace);
      for (let i = 0; i < 900; i++) {
        const u = a + 0.3 + rnd(i) * (c - a - 0.6), k = rnd(i + 700), fall = k * k * 1.5 * (0.6 + 0.4 * Math.sin(u * 1.7));
        const q = new OctahedronGeometry(0.2 + rnd(i + 300) * 0.16, 0); if (i % 2) q.scale(0.5, 1.5, 0.5);
        b.add(q, i % 5 ? M.hedge : M.frond, u, i % 2 ? 4.7 - fall : 4.8 + rnd(i + 90) * 0.35, i % 2 ? 81.52 - rnd(i + 40) * 0.12 : 81.8 + rnd(i + 60) * 0.7, i, false);
      }
      // The slab the upper storeys rest on, running out past them.
      b.box(a - 0.4, 82.9, c, 84.5 - T, B - 0.15, B + 0.75, conc); b.box(a - 0.45, 82.8, c, 83, B + 0.75, B + 0.85, M.coping); b.box(a, 83, c, 86, B - 0.3, B - 0.1, M.soffit);
      for (const u of row(a + 1, c - 1, 2.8)) b.box(u - 0.12, 83, u + 0.12, 85.5, B - 0.5, B - 0.3, M.soffit);
      for (const [u, v] of [[66.8, 83.4], [65.9, 83.3], [40.6, 83.4]] as const) for (let k = 0; k < 4; k++) b.add(new OctahedronGeometry(0.36 + rnd(k) * 0.2, 1), M.hedge, u + (rnd(k + u) - 0.5) * 0.6, B + 1 + k * 0.4, v, k, false);
      // Four steps along the whole front, a rail and a small stair at the west end.
      for (let i = 0; i < 4; i++) b.box(a, 80.7 + i * 0.36, 76.4, 86, i * 0.15, (i + 1) * 0.15, M.plinth, true);
      b.railing([[a + 0.1, 81.9], [a + 0.1, 85.4]], 0.6); b.railing([[a + 0.1, 82.1], [46, 82.1]], 0.6);
    }

    // Tower with the university's name, the glass stair beside it over the recessed entrance.
    const S = 41.4;
    b.box(75.6, 81.5, 80.6, 86, 0, S, conc, true); b.box(75.5, 81.4, 80.7, 86, S, S + 0.16, M.coping); b.box(75.55, 81.45, 80.65, 84.5, 0, 7.1, brick); b.box(75.5, 81.4, 80.7, 84.5, 3.75, 3.95, conc);
    for (let f = 1; f < 9; f++) b.box(75.55, 81.45, 80.65, 84.5, G + f * fh + 2.5, G + f * fh + 3.1, brick);
    b.add(new PlaneGeometry(3.6, 3.4), words(3.6, 3.4, [['雲科大', 0.27, 0.8]], '#2f8f6b'), 78.1, S - 2.2, 81.38, Math.PI, false);
    b.add(emblem(0.98), std(0x00938b, { roughness: 0.6 }), 78.1, S - 1.5, 81.36, Math.PI, false);
    b.box(68, 82.7, 75.6, 84.6, 6.7, H + 0.5, sky, true); b.box(67.9, 82.6, 75.7, 84.8, H + 0.5, H + 0.8, M.coping);
    b.box(68, 82.45, 75.6, 86, 3.6, 6.7, conc); b.box(71.6, 82.45, 75.6, 82.7, 6.7, 7.2, conc); b.box(68, 82.7, 75.6, 86, 3.45, 3.6, M.soffit);
    for (const u of row(68, 75.6, 0.95)) b.box(u - 0.04, 82.58, u + 0.04, 82.72, 6.7, H + 0.5, M.frame);
    for (let y = 6.7; y < H; y += fh / 4) b.box(68, 82.58, 75.6, 82.72, y, y + 0.06, M.frame);
    for (const v of row(82.7, 84.6, 0.95)) b.box(67.88, v - 0.04, 68, v + 0.04, B + 0.8, H + 0.5, M.frame);
    for (let y = B + 0.8; y < H; y += fh / 4) b.box(67.88, 82.6, 68, 84.6, y, y + 0.06, M.frame);
    for (let f = 1; f < 9; f++) { b.add(new BoxGeometry(6.4, 0.24, 0.04).rotateZ(f % 2 ? 0.28 : -0.28), M.coping, 71.8, G + (f + 0.5) * fh + 0.4, 82.68, 0, false); b.box(68.2, 82.66, 75.4, 82.7, G + (f + 1) * fh - 0.1, G + (f + 1) * fh + 0.1, M.coping); } // flights and landings showing through
    b.box(67.6, 82.45, 68.4, 83.4, 0, 6.7, brick, true);
    b.box(74.2, 84.4, 75.2, 85.2, 0.6, 2.5, white, true); b.box(74.28, 84.36, 75.12, 84.4, 1.1, 2.35, teal); // drinks machine
    sign('工程三館', 4.4, 1, 71.6, 4.7, 82.42, Math.PI);

    // East gable: a pair of windows and a vent in every stripe; the plant room with its grilles at the foot.
    const e0: P = [101.2, 84.5], e1: P = [101.2, 106.7];
    front(e0, e1, A, { ...up, solid: [[0, 23]], ext: T });
    for (let f = 0; f < 8; f++) { const y = B + f * fh + 2.35; panel(e0, e1, 3, 5.6, y, y + 1, T + 0.05, 0.05, M.glass); panel(e0, e1, 7.4, 10.2, y, y + 1, T + 0.05, 0.05, f % 3 ? M.glass : M.steel); panel(e0, e1, 1.6, 2, y + 0.3, y + 0.7, T + 0.05, 0.05, M.dark); }
    b.skin(e0, e1, B, [pane(2.6, 6.2, 7.1)(4.3), pane(2.8, 6.2, 7.1, 6)(8.8), pane(2.4, 0.9, 3)(15.5)], T, false, T, { mat: brick });
    b.box(101.2 + T, 85.4, 102.7, 95.4, 3, 3.75, conc, true); b.box(101.2 + T, 85.5, 102.3, 95.3, 0, 3, M.dark, true);
    for (const v of [85.4, 87.3, 91.2, 94.6]) b.box(101.2 + T, v, 102.66, v + 0.8, 0, 3, brick, true);
    b.box(101.2 + T, 85.5, 102.5, 95.3, 0, 0.55, brick);
    for (let y = 0.7; y < 3; y += 0.21) b.box(102.42, 85.6, 102.48, 95.2, y, y + 0.04, M.steel); for (let v = 85.7; v < 95.2; v += 0.21) b.box(102.42, v, 102.48, v + 0.04, 0.55, 3, M.steel);

    // South: upper storeys on broad brick piers, two deep storeys of windows between them; the east end closed.
    front([101.2, 106.7], [38.3, 106.7], A, { ...up, solid: [[0, 7.6], [60.4, 63]] }); b.skin([101.2, 106.7], [94, 106.7], B, [], 0, false, T, { mat: brick });
    {
      const us = row(39.4, 94, 4.2), a: P = [94, 104.6], c: P = [38.3, 104.6];
      b.skin(a, c, B, us.slice(0, -1).flatMap((u) => { const s = 94 - u - 2.1; return [pane(2.3, 0.95, 3.1, 2)(s), pane(2.3, 4.9, 7, 2)(s)]; }), 0, false, 0.3, { mat: brick });
      for (const u of us) b.box(u - 0.65, 104.6, u + 0.65, 106.7 + T, 0, B, brick, true);
      for (const u of us.slice(0, -1)) {
        b.box(u + 0.65, 104.9, u + 3.55, 106.5, 0, 0.35, M.plinth, true); b.railing([[u + 0.7, 106.4], [u + 3.5, 106.4]], 0.35);
        if (rnd(u) < 0.75) { b.box(u + 1.1, 105, u + 1.95, 105.35, 0.4, 1, white); b.box(u + 1.2, 105.35, u + 1.65, 105.37, 0.48, 0.92, M.dark); }
        if (rnd(u + 9) < 0.75) { b.box(u + 2.2, 105, u + 3.05, 105.35, 6.3, 6.9, white); b.box(u + 2.3, 105.35, u + 2.75, 105.37, 6.38, 6.82, M.dark); }
        b.box(u + 0.65, 104.85, u + 3.55, 105.05, 3.7, 4.1, conc);
      }
      b.box(38.3, 104.6, 94, 106.7, B - 0.15, B, M.soffit); b.box(38.3, 106.7, 94, 106.7 + T + 0.06, B - 0.1, B + 0.12, M.coping);
    }

    // Roof as in the aerial view: a line of plant down the middle, stair head at the south-east, tanks.
    head(92.4, 97, 101.2 + T, 106.7 + T, R, R + 4, conc, brick); head(59.4, 88, 62.4, 95, R, R + 2.4, pale); head(32, 96, 38, 104, R, R + 2.2, conc); b.box(30.6, 97, 31.9, 102, R, R + 2.8, white);
    for (const u of [42, 48.4, 54.8, 61.2, 67.6]) { b.units(u, 98, 3, R); b.units(u + 0.4, 99.6, 2, R); }
    for (const [u, v, n] of [[74, 99, 2], [82, 98.6, 3], [87, 94, 3], [88, 99, 2], [78, 104, 3], [85.4, 104, 3]] as const) b.units(u, v, n, R);
    for (const u of [82, 85.4]) b.add(new CylinderGeometry(1.2, 1.2, 2.2, 20), M.steel, u, R + 1.2, 89.6);
    b.box(38, 97.2, 91, 97.32, R, R + 0.35, M.steel); for (const v of [90.4, 102.6]) b.box(W + 0.4, v, 92, v + 0.1, R, R + 0.09, M.coping); for (let u = 36; u < 92; u += 7) b.box(u, 85, u + 0.1, 106, R, R + 0.09, M.coping);
  }

  // ---------------------------------------------------------------- 工程四館：珊瑚色底、灰紫上部。五層長樓面向中庭（柱廊、二樓外廊、化材系大門），東面扶壁柱七公尺一跨；北翼三層、底下是通往中庭的通道；西南兩層低樓
  {
    const fh = 3.65, G = 4.1, G2 = G + fh, H = G2 + 3 * fh + 0.6, R = H - 0.6, Y = FOUR_WAY.y, o: Front = { n: 3, fh, G: G2, low: [] };
    const unit = (a: P, c: P, s: number, y: number): void => { panel(a, c, s - 0.42, s + 0.42, y, y + 0.62, T + 0.2, 0.34, white); panel(a, c, s - 0.3, s + 0.12, y + 0.08, y + 0.54, T + 0.38, 0.02, M.dark); };
    /** Big glazing in small panes, laid on the wall. */
    const grid = (a: P, c: P, s0: number, s1: number, y0: number, y1: number, nx: number, ny: number): void => {
      panel(a, c, s0, s1, y0, y1, T + 0.02, 0.03, M.glass);
      for (let i = 0; i <= nx; i++) { const s = s0 + ((s1 - s0) * i) / nx; panel(a, c, s - 0.035, s + 0.035, y0, y1, T + 0.05, 0.06, M.frame); }
      for (let i = 0; i <= ny; i++) { const y = y0 + ((y1 - y0) * i) / ny; panel(a, c, s0, s1, y - 0.035, y + 0.035, T + 0.05, 0.06, M.frame); }
    };

    // ---- North wing: three storeys, open at the foot between the long block and its closed west part.
    const { u0: W0, u1: W1, v0: N0, v1: N1 } = FOUR_WAY;
    mass(104, N0, W0, N1, 0, 11.7); mass(W0, N0, W1, 49, G, 11.7); mass(W0, 49, W1, N1, G2, 11.7);
    b.box(W0, N0, W1, N1, 3.7, G + 0.02, M.soffit); b.box(W0, N0 - T, W1, N0, 3.6, G, coral); b.box(W0, N1, W1, N1 + T, 3.6, G + 0.35, lav);
    b.box(W0, N0, W0 + 0.12, N1, 0, 3.7, coral, true); b.box(W0 - 0.7, N1 - 0.2, W0 + 0.12, N1 + T, 0, G2, coral);
    front([104, N0], [W1, N0], B, { n: 2, fh, G: 0, base: G, solid: [[8.4, 13.4]], ext: 0 }); b.skin([104, N0], [W0, N0], G, [lattice(2.2, 1, 2.8)(2.4), pane(2.2, 1, 2.8, 2)(6)], 0, false, T, { mat: coral });
    { // west side: tall ground-floor windows under grilles, the closed bay at the corner, pipes
      const a: P = [104, N1], c: P = [104, N0], low = span(0.7, 16.4, 3.92, pane(2.95, 0.55, 3.45, 3));
      front(a, c, B, { n: 2, fh, solid: [[16.4, 20.1]], low, ac: 0.75 });
      for (const q of low) { for (let k = -1; k <= 1; k++) panel(a, c, q.s + k - 0.02, q.s + k + 0.02, 0.4, 3.5, T + 0.08, 0.03, M.dark); unit(a, c, q.s + 1.7, 2.3); }
      unit(a, c, 18.6, 2.5); panel(a, c, 16.2, 16.36, 3.4, 11.6, T + 0.1, 0.16, lav); panel(a, c, 5, 16.3, 3.5, 3.62, T + 0.1, 0.12, coral);
    }
    front([W0, N1], [104, N1], B, { n: 2, fh, solid: [[0, 9]], low: [] }); front([W1, N1], [W0, N1], B, { n: 1, fh, G: 0, base: G2, solid: [[2.9, 6.5]], ext: 0 });
    // The open first-floor hall over the way through: beams, a glazed back wall, the rail of the gallery.
    b.box(W0, 48.9, W1, 49, G, G2, lav); grid([W1, 49.05], [W0, 49.05], 0.3, 6.2, G + 0.3, G2 - 0.6, 6, 3); b.box(W0, 49, W0 + 0.1, N1, G, G2, lav); b.box(W0, 49, W1, N1, G2 - 0.1, G2, M.soffit);
    for (const v of [50.4, 52.2, 54]) b.box(W0, v - 0.15, W1, v + 0.15, G2 - 0.55, G2 - 0.1, pale);
    b.railing([[W0 + 0.1, N1 - 0.05], [117.2, N1 - 0.05]], G + 0.05);
    // Floor of the way through and its steps in the north.
    b.box(W0, N0, W1, N1, 0, Y, M.slab, true); for (const [k, y] of [[1, 0.3], [2, 0.15]] as const) b.box(W0, N0 - 0.38 * k, W1, N0, 0, y, M.plinth, true);
    b.box(W1 - 0.1, N0, W1, N1, 0, 3.7, coral, true); grid([W1 - 0.1 + T, N1], [W1 - 0.1 + T, N0], 2, 7.4, Y + 0.05, 3.4, 5, 3); grid([W1 - 0.1 + T, N1], [W1 - 0.1 + T, N0], 11, 14, 1.3, 3.2, 3, 2);

    // ---- The long block
    mass(119, 35.8, 139.9, 107.4, 0, R); mass(131, 34.7, 142.9, 43, 0, R); mass(139.9, 97, 142.9, 107.4, 0, R); mass(139.9, 43, 141.9, 97, 0, 8.1);
    front([119, 35.8], [131, 35.8], C, { ...o, solid: [[0, 12]], ext: 0 }); front([131, 34.7], [142.9, 34.7], C, { ...o, solid: [[0, 12]] }); front([131, 35.8], [131, 34.7], C, { ...o, solid: [[0, 1.1]] });
    b.box(119.4, 34.9, 131 - T, 35.8 - T, 0, 1, faded, true);
    { // west front: 3.35 m bays; the gallery on broad coral piers, the department's door behind it
      const a: P = [119, 90.8], c: P = [119, N1], piers = [90.1, 83.4, 76.7, 70, 63.3, 56.6];
      front(a, c, B, { n: 4, fh, G, ext: 0, ac: 0.55, bare: true, low: [pane(2.4, 1, 3, 2)(4), { s: 10.75, w: 5.5, y0: Y, y1: 3.5, rails: 1, fill: [[Y, 3.5, 'glass']] }, { s: 17.45, w: 5.5, y0: Y, y1: 3.5, rails: 1, fill: [[Y, 3.5, 'glass']] }, { s: 24.15, w: 5.5, y0: Y, y1: 3.5, rails: 1, fill: [[Y, 3.5, 'glass']] }, pane(2.4, 1, 3, 2)(30.8)] });
      for (const s of [7.7, 14.4]) { panel(a, c, s, s + 6.1, G + 0.2, 7.5, T + 0.005, 0.03, lav); grid(a, c, s + 0.2, s + 5.9, G + 0.3, 7.3, 8, 4); }
      for (const s of [8, 14.7, 21.4]) { for (const y of [1.45, 2.45]) panel(a, c, s, s + 5.5, y, y + 0.07, T, 0.08, M.frame); for (let k = 0; k <= 7; k++) panel(a, c, s + k * 0.786 - 0.035, s + k * 0.786 + 0.035, Y, 3.5, T, 0.08, M.frame); }
      for (const s of [9.6, 16.3]) for (let k = 0; k < 4; k++) { panel(a, c, s + k * 0.79 + (k % 2 ? 0.06 : 0.62), s + k * 0.79 + (k % 2 ? 0.11 : 0.67), 1.1, 1.8, T + 0.1, 0.05, M.steel); panel(a, c, s + k * 0.79 + 0.1, s + k * 0.79 + 0.6, 1.35, 1.5, T + 0.06, 0.02, std(0x3f86c4)); }
      b.add(new BoxGeometry(0.12, 0.35, 6.2).rotateX(0.42), pale, 118.94, 2.3, 66.6, 0, false); // the stair going up behind the glass
      b.box(117, 55.9, 119, 90.8, G - 0.45, G, lav); b.box(117, 55.9, 119, 90.8, G - 0.5, G - 0.44, M.soffit); b.box(116.9, 55.9, 117.1, 90.8, G - 0.45, G + 0.12, lav);
      for (let k = 0; k < 6; k++) b.railing([[117.1, 56.1 + k * 5.55], [117.1, 56.1 + (k + 1) * 5.55]], G + 0.1);
      for (const v of piers) { b.box(117.05, v - 0.45, 118.5, v + 0.45, 0, G - 0.45, coral, true); if (v > 57 && v < 90) { b.box(119 - T - 0.16, v - 0.09, 119 - T, v + 0.09, G, R - 0.4, lav); b.box(116.86, v - 0.07, 117, v + 0.07, 2.6, G - 0.1, lav); } }
      sign('化　材　系', 5.4, 1, 116.87, G - 0.17, 73.35, -Math.PI / 2, '#8a6a24');
      for (const [v, y] of [[68.6, G + 0.2], [70.3, G + 0.2]] as const) for (let k = 0; k < 4; k++) b.add(new OctahedronGeometry(0.16 + rnd(k + v) * 0.1, 0), M.frond, 117.3, y + 0.2 + k * 0.2, v + (rnd(k) - 0.5) * 0.4, k, false);
    }
    front([119, N1], [119, 35.8], B, { n: 2, fh, G: 0, base: 11.4, ext: 0 }); front([119, 107.4], [119, 90.8], B, { n: 3, fh, G: 0, base: G2, ext: 0 });
    // The court, three steps up.
    { const [s0, t0, s1, t1] = FOUR_COURT; for (let i = 0; i < 3; i++) b.box(s0 + i * 0.38, t0, s1, t1 - i * 0.38, 0, (i + 1) * 0.15, i === 2 ? M.slab : M.plinth, true); }

    // East: paired windows between buttresses that rise over the roof; the two lower storeys come forward and are washed-out pink.
    const vents2 = std(0xffffff, { map: canvas(256, 40, (g) => {
      g.fillStyle = '#a5abb2'; g.fillRect(0, 0, 256, 40); g.fillStyle = '#23272a'; g.fillRect(16, 6, 52, 28); g.fillRect(188, 6, 52, 28);
      for (const x of [98, 158]) { g.beginPath(); g.arc(x, 20, 10, 0, 7); g.fill(); }
    }) });
    const butt = [55.5, 62.6, 69.7, 76.8, 83.9, 91], half = 1.35, shaft = washed('#b0a2a3', 'rgba(84,72,76,0.4)'), net = std(0x2f9a80, { transparent: true, opacity: 0.6, roughness: 0.9 });
    const bays: P[] = [[43, 48.5], [48.5, butt[0]! - half], ...butt.slice(0, -1).map((v, i): P => [v + half, butt[i + 1]! - half]), [butt[5]! + half, 97]];
    for (const [v0, v1] of bays) {
      const w = v1 - v0, ww = Math.min(1.95, w * 0.41), at = [w * 0.27, w * 0.73], la: P = [141.9, v0], lc: P = [141.9, v1], ua: P = [139.9, v0], uc: P = [139.9, v1];
      const strip = (u: number, y: number): void => { b.add(new PlaneGeometry(w - 0.3, 0.62), vents2, u + T + 0.015, y, (v0 + v1) / 2, Math.PI / 2, false); };
      b.skin(la, lc, 8.7, at.flatMap((s) => [pane(ww, 0.8, 3.3, 2)(s), pane(ww, G + 0.8, G + 2.35)(s)]), 0, true, T, { mat: faded }); strip(141.9, G + 2.85);
      b.skin(ua, uc, H, at.flatMap((s) => [0, 1, 2].map((f) => pane(ww, G2 + f * fh + 0.9, G2 + f * fh + 2.4)(s))), 0, true, T, { mat: lav, base: 8.1 });
      for (let f = 0; f < 3; f++) strip(139.9, G2 + f * fh + 2.88);
      for (const s of at) { if (rnd(s + v0) < 0.75) unit(la, lc, s, G - 0.05); if (rnd(s + v1) < 0.3) unit(la, lc, s, 0.12); for (let f = 0; f < 3; f++) if (rnd(s * 3 + v0 + f) < 0.5) unit(ua, uc, s, G2 + f * fh + (f ? 0.2 : 1)); }
      const f = Math.floor(rnd(v0 * 3) * 3); // netting stretched over the ledge, on some storeys
      if (rnd(v0) < 0.8) b.add(new BoxGeometry(2, 0.04, w - 0.1).rotateZ(-0.18), net, 140.95, 9.9, (v0 + v1) / 2, 0, false);
      if (f) b.box(141.2, v0 + 0.05, 141.24, v1 - 0.05, G2 + f * fh, G2 + f * fh + 1.5, net);
      b.box(139.9, v0, 141.9, v1, 8.1, 8.16, M.coping);
    }
    b.box(141.9, 48.2, 142.2, 48.8, 0, 8.6, faded, true); b.box(139.9, 48.2, 140.3, 48.8, 8.6, H, lav);
    for (const v of butt) {
      b.box(139.9, v - half, 142.9, v + half, 0, 8.7, faded, true); b.box(139.9, v - half, 142.7, v + half, 8.7, H, shaft); b.box(139.9, v - half, 141.1, v + half, H, H + 1.25, shaft);
      b.add(new BoxGeometry(3.4, 0.2, half * 2 + 0.1).rotateZ(-0.58), shaft, 141.35, H + 0.95, v); for (const s of [-half - 0.08, half + 0.08]) b.box(142.4, v + s - 0.05, 142.5, v + s + 0.05, 0, H - 1, M.steel);
    }
    front([142.9, 34.7], [142.9, 43], C, { ...o, solid: [[0, 8.3]], ext: 0 }); front([142.9, 43], [139.9, 43], C, { ...o, solid: [[0, 3]], ext: 0 }); front([139.9, 97], [142.9, 97], C, { ...o, solid: [[0, 3]], ext: 0 });
    front([142.9, 97], [142.9, 107.4], C, { ...o, solid: [[3.6, 10.4]], ac: 0.2, low: [pane(1.9, G + 0.7, G + 2.3)(2.15)] });
    panel([142.9, 97], [142.9, 107.4], 4.3, 4.42, 0.5, R, T + 0.08, 0.12, M.steel);
    { // slatted shed against the corner
      const [s0, t0, s1, t1] = FOUR_SHED, slat = std(0x7a5136, { roughness: 0.9 });
      b.box(s0 + T, t0 + 0.1, s1 - 0.12, t1 - 0.1, 0, 2.5, planks, true);
      for (let y = 0.15; y < 2.6; y += 0.2) b.box(s0 + T, t0, s1, t1, y, y + 0.11, slat);
      for (const [u, v] of [[s1, t0], [s1, (t0 + t1) / 2], [s1, t1]] as const) b.box(u - 0.06, v - 0.06, u + 0.06, v + 0.06, 0, 2.7, pale);
      b.add(new BoxGeometry(s1 - s0 + 0.4, 0.07, t1 - t0 + 0.5).rotateZ(-0.08), std(0x5f7f6c, { metalness: 0.3, roughness: 0.5 }), (s0 + s1) / 2 + 0.1, 2.8, (t0 + t1) / 2);
    }

    // South: high closed walls, a stair in a slot with the back door at its foot; slim ribs on the low wing.
    front([142.9, 107.4], [119, 107.4], B, { ...o, solid: [[0, 11.2], [13.5, 23.9]], ext: 0, ac: 0, low: [{ s: 12.35, w: 1.5, y0: 0, y1: 2.6, rails: 1, fill: [[0, 2.6, 'glass']] }, pane(1.5, G + 0.7, G2 - 0.4, 2)(12.35)] });
    b.box(129.3, 107.4 + T, 131.8, 108.5, G - 0.5, G - 0.3, coral); b.box(129.3, 108.4, 131.8, 108.5, G - 0.5, G + 0.6, coral); for (const u of [129.2, 131.75]) b.box(u, 107.4 + T, u + 0.12, 108.1, 0, H, u < 130 ? lav : coral);
    b.box(129.4, 107.4 + T, 131.7, 108.7, 0, 0.12, M.plinth, true); b.box(138, 107.4 + T, 138.9, 107.4 + T + 0.04, 0.5, 1.1, M.dark);
    // ---- South-west wing: two storeys, glass between coral piers toward the court, a terrace over it.
    mass(107, 90.8, 119, 107.4, 0, 8.35);
    const w = { mat: lav, base: G2 };
    b.skin([119, 107.4], [107, 107.4], G2, [], T, false, T, { mat: coral }); b.skin([119, 107.4], [107, 107.4], 8.95, [], T, true, T, w); for (const u of [108.4, 110.8, 113.2, 115.6, 118]) b.box(u - 0.2, 107.4 + T, u + 0.2, 107.4 + T + 0.3, 0, 7.4, coral);
    b.skin([107, 107.4], [107, 90.8], G, [{ s: 12.8, w: 5, y0: 0.4, y1: 3.4, rails: 2, fill: [[0.4, 3.4, 'glass']] }], T, false, T, { mat: coral }); b.skin([107, 107.4], [107, 90.8], 8.95, [pane(3, 5.1, 7)(3)], T, true, T, { mat: lav, base: G }); panel([107, 107.4], [107, 90.8], 0, 16.6, 7.2, 7.8, T, 0.05, coral);
    b.skin([107, 90.8], [119, 90.8], G, [], 0, false, T, { mat: coral }); b.skin([107, 90.8], [119, 90.8], 8.95, [{ s: 3.2, w: 5.2, y0: 5, y1: 7.1, rails: 1, fill: [[5, 7.1, 'glass']] }], 0, true, T, { mat: lav, base: G });
    grid([107, 90.8], [119, 90.8], 0.9, 5.4, 0.2, 3.4, 7, 4); grid([107, 90.8], [119, 90.8], 6.5, 10.9, 0.05, 3.4, 7, 4); grid([107, 90.8], [119, 90.8], 6.6, 11.6, G + 0.2, 7.2, 5, 3);
    b.box(113, 89.2, 119, 90.8, G - 0.45, G, lav); b.railing([[113.1, 90.7], [113.1, 89.3], [117.1, 89.3]], G); b.box(112.7, 89.4, 113.4, 90.8, 0, G - 0.45, coral, true);
    // ---- Across to 三館: the grey bridge on the first floor, two red trusses over it.
    b.box(101.2 + T, 98.6, 107 - T, 104, G + 0.2, 5.3, lav, true); b.box(101.2 + T, 98.6, 107 - T, 104, 7, 7.9, lav); b.box(101.2 + T, 98.7, 107 - T, 103.9, 5.3, 7, M.glass); for (const v of [98.55, 103.95]) b.box(101.2 + T, v, 107 - T, v + 0.1, 7.1, 7.5, coral);
    for (const u of [102.8, 105.2]) b.box(u - 0.1, 98.5, u + 0.1, 104.1, 5.3, 7, lav);
    for (const y of [10.1, 13.5]) {
      b.box(101.2 + T, 99, 119 - T, 103.4, y, y + 0.12, std(0xb9bcb8));
      for (const v of [99, 103.4]) {
        for (const q of [y - 0.95, y - 0.1]) b.box(101.2 + T, v - 0.1, 119 - T, v + 0.1, q, q + 0.2, red);
        for (let k = 0; k < 10; k++) b.add(new BoxGeometry(0.11, 1.92, 0.11).rotateZ(k % 2 ? 1.12 : -1.12), red, 102.3 + k * 1.75, y - 0.42, v);
        for (const q of [0.65, 1.15]) b.box(101.2 + T, v - 0.03, 119 - T, v + 0.03, y + q, y + q + 0.05, red);
        for (let u = 101.6; u < 119; u += 0.58) b.box(u - 0.025, v - 0.025, u + 0.025, v + 0.025, y + 0.1, y + 1.15, red);
      }
      for (let u = 102; u < 119; u += 1.75) b.box(u - 0.06, 99, u + 0.06, 103.4, y - 0.9, y - 0.78, red);
    }
    // Roof as in the aerial view: panels in one long row, small ducts beside them, stair heads at the south end.
    for (let v = 45.5; v < 92; v += 4.65) { b.solar(120.6, 126.2, v, v + 3.5, R); b.box(128, v + 1, 129, v + 2.6, R, R + 0.9, pale); }
    b.solar(121.4, 123.6, 38, 41.6, R); b.solar(126, 129.6, 37.4, 40.6, R); b.solar(132.6, 139, 38.6, 42, R);
    head(121, 98.6, 127, 106.6, R, R + 2.6, lav, coral); head(130, 97.4, 142, 106.6, R, R + 2.2, lav); for (const v of [50, 62, 74, 86]) b.units(135, v, 3, R);
    head(105.4, 37, 108.6, 51, 11.7, 13, pale); b.units(111, 45, 4, 11.7); head(109.6, 97, 118, 106, 8.35, 9.3, pale);
  }

  // ---------------------------------------------------------------- 工程六館：西面學院大門（斜玻璃雨遮、工程學院金字）與三層露台，西北角半圓梯塔、磚鰭與直立格柵；東半四層、東側高塔、黑格柵雨遮下的大門與坡道
  {
    const LOW = 5.2, MID = 11.8, R4 = 15.5, TOP = 16.1, TW = 19.2, WY = [6, 9.55], WH = 1.6, cream = std(0xe6dcc0, { roughness: 0.85 }), sand = std(0xcbbd9d, { roughness: 0.95 }), silver = std(0xb9bfc0, { roughness: 0.5, metalness: 0.2 }), rosy = washed('#cf9384', 'rgba(120,70,60,0.35)');
    const rose = std(0xffffff, { roughness: 0.75, map: canvas(256, 256, (g) => { // 1.2 m: small square tiles
      g.fillStyle = '#9a6450'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 144; i++) { const k = rnd(i + 21); g.fillStyle = `rgb(${206 + k * 20},${128 + k * 16},${102 + k * 14})`; g.fillRect((i % 12) * 21.33 + 1, Math.floor(i / 12) * 21.33 + 1, 19.6, 19.6); }
    }, [1 / 1.2, 1 / 1.2]) });
    const net = std(0x2f9a80, { transparent: true, opacity: 0.5, roughness: 0.9 }), glassy = std(0xb9cdd0, { transparent: true, opacity: 0.6, roughness: 0.2 });
    const fin = (a: P, c: P, s: number, w: number, y0: number, y1: number, mat: Mat, d = 0.2): void => panel(a, c, s - w / 2, s + w / 2, y0, y1, T + d / 2, d, mat, true);
    const course = (a: P, c: P, s0: number, s1: number, ys: readonly number[], h = 0.14): void => { for (const y of ys) panel(a, c, s0, s1, y, y + h, T + 0.05, 0.12, coral); };
    /** White iron grille over a window. */
    const grille = (a: P, c: P, s: number, w: number, y0: number, y1: number): void => {
      const nx = Math.max(2, Math.round(w / 0.24)), ny = Math.round((y1 - y0) / 0.3);
      for (let i = 0; i <= nx; i++) { const q = s - w / 2 + 0.03 + ((w - 0.06) * i) / nx; panel(a, c, q - 0.02, q + 0.02, y0, y1, T - 0.1, 0.04, white); }
      for (let i = 0; i <= ny; i++) { const y = y0 + 0.03 + ((y1 - y0 - 0.06) * i) / ny; panel(a, c, s - w / 2, s + w / 2, y - 0.02, y + 0.02, T - 0.1, 0.04, white); }
    };
    const unit = (a: P, c: P, s: number, y: number, out = T): void => { panel(a, c, s - 0.42, s + 0.42, y, y + 0.62, out + 0.18, 0.34, white); panel(a, c, s - 0.3, s + 0.12, y + 0.08, y + 0.54, out + 0.36, 0.02, M.dark); };
    /** Middles of windows of the widths `ws`, `gap` apart, from `s0` on. */
    const along = (s0: number, ws: readonly number[], gap: number): [number, number][] => { let s = s0; return ws.map((w) => { const q: [number, number] = [s + w / 2, w]; s += w + gap; return q; }); };
    const panes = (list: readonly [number, number][], y0: number, y1: number, rails = 1): Opening[] => list.map(([s, w]) => pane(w, y0, y1, rails)(s));
    /** Deep windows between concrete fins over one sill, most of them behind green netting. */
    const deep = (a: P, c: P, list: readonly [number, number][], y: number, gap: number, nets: number, ac: number): void => {
      const f = list[0]!, l = list[list.length - 1]!, s0 = f[0] - f[1] / 2, s1 = l[0] + l[1] / 2;
      panel(a, c, s0 - 0.1, s1 + 0.1, y - 0.16, y, T + 0.09, 0.18, conc); panel(a, c, s0 - 0.1, s1 + 0.1, y + WH, y + WH + 0.12, T + 0.06, 0.12, conc);
      list.forEach(([s, w], i) => {
        if (i) fin(a, c, s - w / 2 - gap / 2, gap, y, y + WH, conc, 0.16);
        const k = rnd(s * 7 + y + a[1]);
        if (w > 1 && k < ac) unit(a, c, s, y + 0.85, 0.02); if (rnd(s * 3 + y * 5 + a[0]) < nets) panel(a, c, s - w / 2, s + w / 2, y, y + WH, T - 0.02, 0.02, net);
      });
    };
    /** Coral parapet with white balusters under a top rail. */
    const parapet = (a: P, c: P, s0: number, s1: number, y: number): void => {
      panel(a, c, s0, s1, y, y + 0.65, T / 2, T, rosy, true); panel(a, c, s0, s1, y + 1.2, y + 1.38, T / 2, T, rosy, true);
      for (const s of row(s0 + 0.18, s1 - 0.18, 2.4)) panel(a, c, s - 0.18, s + 0.18, y + 0.65, y + 1.2, T / 2, T - 0.02, rosy);
      for (let s = s0 + 0.45; s < s1 - 0.3; s += 0.2) panel(a, c, s - 0.02, s + 0.02, y + 0.65, y + 1.2, T / 2, 0.04, white);
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]), k = (s0 + s1) / 2 / len; b.solid(a[0] + (c[0] - a[0]) * k, a[1] + (c[1] - a[1]) * k, s1 - s0, 1.4, 0.3, y, Math.atan2(c[1] - a[1], a[0] - c[0]));
    };
    mass(107.4, 16, 120.4, 27, 0, 11.7); mass(109.6, 11.75, 113.5, 16, 0, 13.8); mass(113.5, 10.2, 131, 16, 0, R4); mass(120.4, 16, 133, 27, 0, R4); mass(131, 9.6, 139.5, 17.6, 0, TW - 0.6);

    { // west: four bays between the corner pier and the fin, the college's door in the third
      const a: P = [107.4, 27], c: P = [107.4, 16.6], at = along(1.4, [1.75, 1.75, 1.75, 1.75], 0.35), door = at[2]![0];
      b.skin(a, c, LOW, at.map(([s]) => (s === door ? { s, w: 1.75, y0: 0, y1: 4, rails: 2, fill: [[0.6, 4, 'glass']] } : pane(1.75, 0.75, 4, 1)(s))), T, false, T, { mat: rose });
      b.skin(a, c, MID, WY.flatMap((y) => panes(at, y, y + WH)), T, false, T, { mat: lav, base: LOW });
      for (const [s] of at) if (s !== door) grille(a, c, s, 1.75, 0.75, 4);
      for (const k of [2.45 + 0.875, 5.425, 7.525]) fin(a, c, k, 0.35, 0, 4.25, conc, 0.3);
      for (const y of WY) deep(a, c, at, y, 0.35, 1, 0);
      for (let i = 0; i < 3; i++) panel(a, c, door - 0.87, door + 0.87, 0, 0.6 - i * 0.2, T / 2 + 0.15 + i * 0.3, T + 0.3 + i * 0.6, M.slab, true);
      for (const s of [door - 0.12, door + 0.12]) panel(a, c, s - 0.02, s + 0.02, 1.4, 2.4, PANE + 0.14, 0.04, M.steel); panel(a, c, door - 0.87, door + 0.87, 3.05, 3.15, PANE + 0.06, 0.1, white);
      for (const s of [0, 0.02]) panel(a, c, 1.5 + s, 9.9, 5.3, 5.95, T + 0.012, 0.02, conc);
      [...'工程學院'].forEach((q, i) => sign(q, 1.15, 1.15, 107.4 - T - 0.05, 5.6, 25.1 - 2.3 * (3 - i) + 0.1, -Math.PI / 2, '#86621a'));
      parapet(a, c, 0.9, 10.4, MID); panel(a, c, -T - 0.02, 0.9, MID, 13.6, T / 2, T + 0.06, lav, true); panel(a, c, -T - 0.06, 0.94, 13.6, 13.72, T / 2, T + 0.14, M.coping);
      // Sloping glass canopy on steel brackets.
      const tilt = 0.24, len = 9.9, mid = 21.7;
      b.add(new BoxGeometry(2.3, 0.05, len).rotateZ(tilt), glassy, 105.85, 4.66, mid); for (const v of row(mid - len / 2 + 0.03, mid + len / 2 - 0.03, 1.1)) b.add(new BoxGeometry(2.3, 0.09, 0.06).rotateZ(tilt), silver, 105.85, 4.61, v, 0, false);
      for (const k of [-1.12, 0, 1.12]) b.box(105.85 + k - 0.04, mid - len / 2, 105.85 + k + 0.04, mid + len / 2, 4.55 + k * 0.24, 4.65 + k * 0.24, silver);
      for (const v of row(mid - len / 2 + 0.1, mid + len / 2 - 0.1, 3.2)) b.add(new BoxGeometry(1.75, 0.06, 0.06).rotateZ(-0.12), silver, 106.1, 4.35, v, 0, false);
    }
    { // north-west corner: the tall fin, the half-round stair in green netting, upright ribs before the landing
      const cu = 109.6, cv = 13.9, r = 2.15, half = (q: number, y0: number, y1: number, mat: Mat, cast = false): void => { b.add(new CylinderGeometry(q, q, y1 - y0, 24, 1, false, Math.PI, Math.PI), mat, cu, (y0 + y1) / 2, cv, 0, cast); };
      const block = (u0: number, y0: number, y1: number, mat: Mat, k = 0): void => b.box(u0, cv - r - k, 113.5, cv + r, y0, y1, mat);
      b.box(105.9, 16.05, 107.45, 16.6, 0, 16.9, rose, true); b.box(107.4, 16.05, 109.6, 16.6, 11.7, 16.9, rose);
      b.box(108.25, 15.5, 109.62, 16.06, 0, 13.8, lav); // closes the wedge between drum and fin
      half(r + 0.2, 0, 0.85, rose, true); half(r, 0.85, 13.8, lav, true); half(r + 0.03, 2.65, 3.15, rose); b.solid(cu - 0.6, cv, 2.9, 13.8, 4);
      for (const y of [4.3, 7.45, 10.6, 13.55]) half(r + 0.3, y, y + 0.5, conc); for (const y of [6, 9.15, 12.3]) half(r + 0.03, y, y + 0.4, coral);
      half(r + 0.33, 4.8, 13.55, net);
      const q = 2 * Math.PI - 0.62; for (const [y, h, w] of [[0.95, 1.9, 0.8], [3.3, 0.8, 0.7], [5.1, 1.5, 0.8], [8.25, 1.5, 0.8], [11.4, 1.5, 0.8]] as const) { b.add(new BoxGeometry(w, h, 0.1), white, cu + Math.sin(q) * r, y + h / 2, cv + Math.cos(q) * r, q, false); for (const k of [-0.25, 0.25]) b.add(new BoxGeometry(w / 2 - 0.08, h - 0.14, 0.12).translate(k * w, 0, 0), M.glass, cu + Math.sin(q) * r, y + h / 2, cv + Math.cos(q) * r, q, false); }
      // Open crown: a post and ring beam over the last landing.
      b.add(new CylinderGeometry(r + 0.05, r + 0.05, 0.55, 24, 1, true, Math.PI, Math.PI), conc, cu, 15.95, cv); b.add(new CylinderGeometry(r - 0.35, r - 0.35, 0.55, 24, 1, true, Math.PI, Math.PI), std(0x969a9d, { side: 1 }), cu, 15.95, cv);
      b.add(new TorusGeometry(r - 0.15, 0.22, 4, 24, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), coral, cu, 16.25, cv); b.box(cu, cv - r - 0.05, 113.5, cv - r + 0.35, 15.68, 16.4, coral);
      b.add(new CylinderGeometry(0.17, 0.17, 2, 12), conc, cu - 1.7, 14.8, cv); b.box(cu + 0.1, cv - r, cu + 0.4, cv - r + 0.3, 13.8, 15.7, conc); block(cu, 13.8, 13.95, M.coping);
      // Ribs on the north side of the landing.
      b.box(cu, cv - r - 0.03, 113.1, cv - r, 0.85, 13.4, M.dark); b.box(cu, cv - r - 0.5, 113.05, cv - r, 0, 0.85, rose, true);
      for (const u of row(cu + 0.2, 112.9, 0.56)) b.box(u - 0.12, cv - r - 0.5, u + 0.12, cv - r, 0.85, 15.7, rose); for (const y of [4.4, 7.5, 10.65, 13.6]) b.box(cu, cv - r - 0.2, 113.1, cv - r - 0.02, y, y + 0.35, conc);
      b.box(cu, cv - r - 0.24, 113.1, cv - r - 0.21, 4.8, 13.6, net);
    }
    { // north: roll-up gate, tiled foot with small grilles, slim coral courses between the windows
      const a: P = [113.5, 10.2], c: P = [131, 10.2], ys = [5.9, 9.5, 13.1], at = along(1.6, [1.3, 1.1, 1.1, 1.3, 1.1, 1.1, 1.3, 1.1], 0.95), lines = [4.35, 5.7, 7.6, 9.3, 11.2, 12.9, 14.8], low = [7.4, 9.6, 13.2, 15.4];
      b.skin(a, c, TOP, ys.flatMap((y) => panes(at, y, y + 1.5)), T, true, T, { mat: lav, base: 4.1 });
      b.skin(a, c, 4.1, [{ s: 3.2, w: 3.8, y0: 0, y1: 3.5, fill: [[0, 1.9, 'shutter'], [1.9, 3.5, 'grille']] }, ...low.map(pane(1.1, 2, 3.2))], T, false, T, { mat: lav });
      for (const [s0, s1, y0, y1] of [[0.9, 1.28, 0, 3.9], [5.12, 5.5, 0, 3.9], [1.28, 5.12, 3.52, 3.9], [5.5, 17.4, 0, 0.35], [6.2, 10.8, 0.5, 1.85], [12, 16.6, 0.5, 1.85]] as const) panel(a, c, s0, s1, y0, y1, T + 0.02, 0.06, rose);
      for (const s of low) grille(a, c, s, 1.1, 2, 3.2); course(a, c, -T, 17.4, lines);
      const w0: P = [113.5, 16], w1: P = [113.5, 10.2]; b.skin(w0, w1, TOP, [], 0, true, T, { mat: lav }); course(w0, w1, 4.7, 5.8 + T, [2.1, ...lines]);
      for (const f of ys) for (const [s] of at) if (rnd(s * 5 + f) < 0.4) unit(a, c, s + 0.2, f - 0.72);
      for (const s of [6, 8.5, 11.4, 14.3]) { b.add(new TorusGeometry(0.16, 0.035, 6, 10, Math.PI).rotateY(Math.PI / 2), white, 113.5 + s, 3.75, 10.2 - T - 0.14, 0, false); panel(a, c, s - 0.14, s + 0.14, 3.95, 4.15, T + 0.14, 0.24, silver); }
      panel(a, c, 11.1, 11.22, 0, TOP - 0.3, T + 0.1, 0.12, silver);
    }
    { // south: tiled ground floor under white grilles, deep windows, a roll-up gate; the east half carries a fourth storey of green glass
      const a: P = [133, 27], c: P = [107.4, 27], m: P = [120.4, 27], e1 = along(0.75, [0.55, 1.3, 1.3, 1.3], 0.27), e2 = along(6.55, [1.3, 1.3, 1.3, 0.55], 0.27), w1 = along(18.6, [1.35, 1.35, 1.35, 1.35], 0.3), w2 = along(13.5, [1.35, 1.35, 1.35, 1.35, 1.35, 1.35], 0.55);
      b.skin(a, c, LOW, [...[e1, e2, w1].flatMap((l) => panes(l, 0.9, 3.55)), { s: 15.7, w: 4, y0: 0, y1: 3.6, fill: [[0, 2, 'shutter'], [2, 3.6, 'grille']] }], T, false, T, { mat: rose });
      b.skin(a, c, MID, WY.flatMap((y) => [e1, e2, w2].flatMap((l) => panes(l, y, y + WH))), T, false, T, { mat: lav, base: LOW });
      [e1, e2, w1].forEach((l, i) => {
        const g = i === 2 ? 0.3 : 0.27, s0 = l[0]![0] - l[0]![1] / 2, s1 = l[3]![0] + l[3]![1] / 2;
        panel(a, c, s0 - 0.12, s1 + 0.12, 3.55, 3.85, T + 0.04, 0.08, conc); panel(a, c, s0 - 0.12, s1 + 0.12, 0.6, 0.9, T + 0.04, 0.08, conc);
        l.forEach(([s, w], k) => { grille(a, c, s, w, 0.9, 3.55); if (k) { fin(a, c, s - w / 2 - g / 2, g, 0.6, 3.75, conc, 0.24); if (k % 2) b.add(new TorusGeometry(0.2, 0.04, 6, 10, Math.PI).rotateY(Math.PI / 2), white, 133 - s + w / 2, 4, 27 + T + 0.18, 0, false); } if (w > 1 && rnd(s * 9) < 0.5) unit(a, c, s, 2.6, -0.06); });
      });
      for (const y of WY) { deep(a, c, e1, y, 0.27, 0.6, 0.45); deep(a, c, e2, y, 0.27, 0.6, 0.45); deep(a, c, w2, y, 0.55, 0.6, 0.3); }
      for (const s of [2.4, 5.9, 9.3, 16, 20.6]) panel(a, c, s - 0.015, s + 0.015, LOW, 5.84, T + 0.004, 0.01, M.dark); // panel joints
      fin(a, c, 12.6, 0.5, 0, TOP + 0.1, rose, 0.34); fin(a, c, 0.16, 0.5, 0, TOP, rose, 0.2);
      const wide = along(0.75, [2.5, 2.5, 2.5, 2.5], 0.32);
      b.skin(a, m, TOP, panes(wide, 12.75, 15.1, 0), T, true, T, { mat: rosy, base: MID });
      for (const [s, w] of wide) { panel(a, m, s - w / 2, s + w / 2, 12.75, 15.1, PANE + 0.05, 0.03, teal); for (const k of [-0.5, -0.17, 0.17, 0.5]) panel(a, m, s + k * (w - 0.08) - 0.04, s + k * (w - 0.08) + 0.04, 12.75, 15.1, PANE + 0.1, 0.07, white); for (const y of [13.1, 13.4, 13.7]) panel(a, m, s - w / 2, s + w / 2, y, y + 0.05, T - 0.06, 0.05, white); }
      parapet(a, c, 12.86, 16.2, MID); parapet(a, c, 19.6, 25.6, MID);
      // Fourth storey toward the terrace.
      b.skin(m, [120.4, 16], TOP, [...span(1, 7, 3, pane(1.8, 13, 14.7)), { s: 8.8, w: 1.5, y0: 11.85, y1: 14.2, rails: 1, fill: [[11.85, 14.2, 'glass']] }], 0, true, T, { mat: lav, base: MID - 0.1 });
      b.skin([120.4, 16], [113.5, 16], TOP, span(0.7, 6.3, 2.8, pane(1.5, 13, 14.7)), 0, true, T, { mat: lav, base: MID - 0.1 });
    }
    { // east end: grey between slim coral lines, a balcony on top, the hall's name down the corner pier
      const a: P = [133, 17.6], c: P = [133, 27];
      b.skin(a, c, LOW, [pane(1.5, 1, 3.1)(3.6)], 0, false, T, { mat: rose }); grille(a, c, 3.6, 1.5, 1, 3.1); for (const s of [2.7, 4.5]) fin(a, c, s, 0.24, 0.8, 3.3, conc, 0.24);
      b.skin(a, c, MID, WY.map((y) => pane(1.45, y, y + 1.75)(3.7)), 0, false, T, { mat: lav, base: LOW });
      for (const y of WY) { for (const s of [2.85, 4.55]) fin(a, c, s, 0.2, y - 0.15, y + 1.9, conc, 0.2); course(a, c, 0.9, 7.5, [y - 0.28, y + 1.9]); }
      b.skin(a, c, TOP, [{ s: 4, w: 4.6, y0: 12.6, y1: 14.7, fill: [[12.6, 14.7, 'louvre']] }], 0, true, T, { mat: rosy, base: MID });
      panel(a, c, 1.7, 6.3, 12.6, 12.75, T - 0.05, 0.1, white); panel(a, c, 1.7, 6.3, 13.4, 13.5, T - 0.05, 0.1, white); for (let s = 1.8; s < 6.3; s += 0.18) panel(a, c, s - 0.025, s + 0.025, 12.7, 13.45, T - 0.05, 0.05, white);
      fin(a, c, 0.45, 0.9, 0, TOP + 0.4, rose, 0.25); panel(a, c, 7.6, 9.4 + T + 0.03, LOW, TOP + 0.02, T + 0.06, 0.12, lav); panel(a, c, 7.6, 9.4 + T + 0.03, 0, LOW, T + 0.06, 0.12, rose);
      [...'工程六館'].forEach((q, i) => { const y = 6.15 - i * 0.82; b.box(133 + T + 0.12, 25.6, 133 + T + 0.17, 26.26, y - 0.33, y + 0.33, std(0x9aa79c)); sign(q, 0.62, 0.62, 133 + T + 0.18, y, 25.93, Math.PI / 2, '#4c5a50'); });
    }
    { // tower: coral ledges at every floor; stacked windows in the south, tall slits in the east, tile toward the north
      const n0: P = [131, 9.6], n1: P = [139.5, 9.6], x: P = [139.5, 12.4], s0: P = [139.5, 17.6], s1: P = [133, 17.6], F = [4.1, 7.9, 11.7];
      b.skin([131, 10.2], n0, TW, [], 0, true, T, { mat: lav }); b.skin(n0, n1, TW, [], T, true, T, { mat: rose }); b.skin(n1, x, TW, [pane(0.8, 1.4, 2.8)(1.5), ...F.map((y) => pane(0.8, y + 1.3, y + 2.6)(1.5))], T, true, T, { mat: rose });
      for (const s of [0.35, 1.25]) fin(n0, n1, s, 0.45, 0, TW - 0.2, conc, 0.22); for (const y of [...F, R4]) { panel(n0, n1, 1.5, 8.5 + T, y, y + 0.4, T + 0.03, 0.08, conc); panel(n1, x, -T, 2.8, y, y + 0.4, T + 0.03, 0.08, conc); }
      b.skin(x, s0, TW, F.map((y) => pane(0.75, y + 0.8, y + 3.2, 3)(1.9)), 0, true, T, { mat: lav }); fin(x, s0, 0.4, 0.8, 0, TW - 0.1, conc, 0.35);
      b.skin(s0, s1, TW, [{ s: 4.1, w: 3.5, y0: 0, y1: 3.45, rails: 0, fill: [[0, 3.45, 'glass']] }, ...F.flatMap((y) => [pane(1.6, y + 0.65, y + 1.65, 0)(1.75), pane(1.6, y + 2.15, y + 3.15, 0)(1.75)])], T, true, T, { mat: lav });
      for (const y of F) { panel(s0, s1, 0.85, 2.65, y + 1.72, y + 2.08, T + 0.14, 0.28, conc); for (const s of [0.88, 2.62]) fin(s0, s1, s, 0.12, y + 0.55, y + 3.25, conc, 0.14); }
      for (const y of [...F, R4, TW - 0.42]) { b.box(133 + T, 17.6, 140.25, 18.32, y, y + 0.42, coral); b.box(139.5, 13.2, 140.25, 17.6, y, y + 0.42, coral); }
      b.skin([131, 17.6], n0, TW, [], T, true, T, { mat: lav, base: R4 }); b.skin(s1, [131, 17.6], TW, [], 0, true, T, { mat: lav, base: R4 });
      unit(x, s0, 1.9, 2.6); unit(x, s0, 1.9, 3.35); for (const s of [2.85, 3.25]) panel(x, s0, s - 0.02, s + 0.02, 0.4, 4, T + 0.12, 0.04, white); for (let y = 0.6; y < 4; y += 0.32) panel(x, s0, 2.85, 3.25, y, y + 0.04, T + 0.12, 0.04, white);
      // The door: cream surround, white bars, the red running-text board; black lattice canopy, blade column, platform and ramp.
      for (const [p, q, y0, y1] of [[2, 2.35, 0, 3.95], [5.85, 6.04, 0, 3.95], [2.35, 5.85, 3.45, 3.95]] as const) panel(s0, s1, p, q, y0, y1, T + 0.03, 0.06, cream);
      for (const s of [2.4, 2.85, 3.25, 4.1, 4.95, 5.35, 5.8]) panel(s0, s1, s - 0.04, s + 0.04, 0.3, 3.45, PANE + 0.12, 0.08, white); for (const y of [0.34, 2.55, 3.4]) panel(s0, s1, 2.4, 5.8, y - 0.04, y + 0.04, PANE + 0.12, 0.08, white);
      for (const y of [0.95, 1.5, 2.05]) for (const [p, q] of [[2.4, 3.25], [4.95, 5.8]] as const) panel(s0, s1, p, q, y - 0.03, y + 0.03, PANE + 0.12, 0.08, white);
      panel(s0, s1, 3.2, 5, 2.75, 3.2, PANE + 0.2, 0.1, M.dark); panel(s0, s1, 3.35, 4.85, 2.88, 3.07, PANE + 0.26, 0.02, std(0xd5322c, { emissive: 0x8a1a16 }));
      const cv = 20.8, at = (u: number, w: number, d: number, dv: number, h: number, dy: number, mat: Mat): void => { b.add(new BoxGeometry(w, h, d).translate(0, dy, dv).rotateX(-0.1), mat, u, 4.75, cv, 0, false); };
      at(136.8, 6.5, 5.2, 0, 0.04, 0.12, glassy); for (const u of row(133.6, 140, 0.8)) at(u, 0.09, 5.2, 0, 0.16, 0, M.dark); for (const v of row(-2.55, 2.55, 0.73)) at(136.8, 6.5, 0.09, v, 0.16, 0.005, M.dark);
      b.add(new BoxGeometry(0.06, 0.06, 3).rotateX(-0.42), silver, 138.6, 5.7, 19.7, 0, false);
      b.box(138.5, 18.06, 139, 19.7, 0, 4.45, conc, true); b.box(138.44, 18.06, 139.06, 19.76, 4.1, 4.5, conc);
      b.box(133 + T, 17.6 + T, 140.7, 24.8, 0, 0.3, pale, true); b.box(133 + T, 24.8, 140.7, 25.15, 0, 0.15, M.slab, true);
      b.add(new CylinderGeometry(1.35, 1.35, 0.012, 32), std(0x36539a), 136.4, 0.307, 22.4, 0, false); b.add(new CylinderGeometry(1.05, 1.05, 0.012, 32).scale(1, 1, 0.62), white, 136.55, 0.314, 22.2, 0, false); b.add(new CylinderGeometry(0.5, 0.5, 0.012, 24).scale(1.3, 1, 0.5), std(0x5a86c4), 136.7, 0.32, 22.3, 0, false);
      b.add(new BoxGeometry(1.5, 0.12, 6.6).rotateX(0.045 * -1), pale, 141.0 - 0.05, 0.1, 15); b.solid(140.95, 15, 1.5, 0.12, 6.6);
      b.railing([[140.62, 24.6], [140.62, 18.6]], 0.3); b.railing([[141.62, 18.3], [141.62, 12]], 0.1);
    }
    // Planters under the south windows; hydrant by the lane.
    for (const [u0, u1] of [[107.6, 114.6], [120.7, 126.5], [126.9, 133.3]] as const) { b.box(u0, 27 + T, u1, 28.7, 0, 0.6, rose, true); b.box(u0 - 0.03, 28.62, u1 + 0.03, 28.78, 0.6, 0.68, M.slab); b.box(u0 + 0.1, 27.7, u1 - 0.1, 28.58, 0.6, 1.12, M.hedge); parts.shrubs(b, u0 + 0.2, 27.75, u1 - 0.2, 28.5, 26, 1.08, 0.27); }
    b.add(new CylinderGeometry(0.08, 0.08, 0.75, 10), red, 112.4, 0.37, 10.8); b.add(new CylinderGeometry(0.07, 0.07, 0.6, 10).rotateZ(Math.PI / 2), red, 112.4, 0.7, 10.8);
    // Roofs as in the aerial view: a bare sand-coloured terrace, panels in the north, two red-brown fields, coolers.
    b.box(107.4, 16.6, 120.4 - T, 27, 11.7, 11.74, sand); b.solar(115, 123.6, 11, 14.8, R4); b.units(125, 11.6, 3, R4); b.units(125, 13.6, 2, R4);
    for (const v of [17.8, 22.2]) { b.box(121.6, v, 131.4, v + 3.6, R4, R4 + 0.12, terrace); b.box(121.4, v - 0.12, 131.6, v, R4, R4 + 0.4, pale); } b.box(131.8, 10.4, 138.6, 16.8, TW - 0.6, TW - 0.55, std(0x5b5f63, { roughness: 0.95 }));
    // High walkway across to 四館's roof: coral beams, cream panels under the deck, balusters.
    const u0 = 113.4, u1 = 116.8, v0 = 27 + T, v1 = 35.8 - T;
    b.box(u0, 27, u1, v1, 11.25, 11.72, conc, true); b.box(u0 + 0.3, v0, u1 - 0.3, v1, 11.18, 11.25, cream); for (const v of row(v0 + 0.15, v1 - 0.15, 2.6)) b.box(u0 + 0.2, v - 0.15, u1 - 0.2, v + 0.15, 10.85, 11.26, rosy);
    for (const u of [u0 - 0.06, u1 - 0.24]) {
      b.box(u, 27, u + 0.3, v1, 10.8, 12.35, rosy, true); b.box(u, 27, u + 0.3, v1, 12.95, 13.15, rosy); for (const v of row(27.2, v1 - 0.2, 2.1)) b.box(u + 0.01, v - 0.17, u + 0.29, v + 0.17, 12.35, 12.95, rosy);
      for (let v = 27.5; v < v1 - 0.3; v += 0.2) b.box(u + 0.13, v - 0.02, u + 0.17, v + 0.02, 12.35, 12.95, white);
    }
  }

  // ---------------------------------------------------------------- 工程五館：北棟五層、西北角兩層高門廊；連接棟（營建工程系）三層；南棟三層（資訊工程系），西端旋轉梯與黃色立柱；東南兩層圓弧大廳
  {
    const R = 18.3, H = 18.9, LV = [4.1, 7.65, 11.2, 14.75], cream = std(0xe3d5b0, { roughness: 0.85 }), slate = std(0x474b52, { roughness: 0.75 }), silver = '#dfe4e6';
    const fin = (a: P, c: P, s: number, w: number, y1: number, d = 0.5, y0 = 0): void => panel(a, c, s - w / 2, s + w / 2, y0, y1, T + d / 2, d, conc, true);
    /** White glazing bars over an opening. */
    const bars = (a: P, c: P, s0: number, s1: number, y0: number, y1: number, nx: number, ny: number, out = PANE + 0.12): void => {
      for (let i = 0; i <= nx; i++) { const s = s0 + 0.04 + ((s1 - s0 - 0.08) * i) / nx; panel(a, c, s - 0.04, s + 0.04, y0, y1, out, 0.08, white); }
      for (let i = 0; i <= ny; i++) { const y = y0 + 0.04 + ((y1 - y0 - 0.08) * i) / ny; panel(a, c, s0, s1, y - 0.04, y + 0.04, out, 0.08, white); }
    };
    /** Window in a concrete box standing out of the wall. */
    const boxed = (a: P, c: P, s: number, y: number, w: number, h: number, d = 0.5): void => {
      panel(a, c, s - w / 2, s + w / 2, y, y + h, T + d / 2, d, conc, true); panel(a, c, s - w / 2 + 0.12, s + w / 2 - 0.12, y + 0.12, y + h - 0.12, T + d + 0.01, 0.03, white);
      const q = (w - 0.24) / 2, m = y + h * 0.66;
      for (const k of [-1, 1]) for (const [y0, y1] of [[y + 0.18, m - 0.03], [m + 0.03, y + h - 0.18]] as const) panel(a, c, s + (k * q) / 2 - q / 2 + 0.05, s + (k * q) / 2 + q / 2 - 0.05, y0, y1, T + d + 0.03, 0.03, M.glass);
    };
    /** Slatted screen over an air-conditioner. */
    const slats = (a: P, c: P, s: number, y: number, w = 1.4): void => { for (let i = 0; i < 4; i++) panel(a, c, s - w / 2, s + w / 2, y + i * 0.19, y + i * 0.19 + 0.1, T + 0.52, 0.05, white); };
    const cooler = (a: P, c: P, s: number, y: number, out = T): void => { panel(a, c, s - 0.42, s + 0.42, y, y + 0.62, out + 0.2, 0.36, white); panel(a, c, s - 0.32, s + 0.12, y + 0.08, y + 0.54, out + 0.39, 0.02, M.dark); };
    /** Smooth blue-grey fields between brick bands, storey over storey. */
    const fields = (a: P, c: P, s0: number, s1: number, levels: readonly number[], fh: number): void => { for (const y of levels) panel(a, c, s0, s1, y + 0.3, y + fh - 0.38, T + 0.01, 0.04, lav); };
    const bands = (a: P, c: P, s0: number, s1: number, ys: readonly number[]): void => { for (const y of ys) panel(a, c, s0, s1, y - 0.38, y + 0.3, T + 0.14, 0.3, brick); };

    // ---- North block; the porch takes its north-west corner out of the two lower storeys.
    mass(100, -58.3, 144, -38.4, 0, R); mass(91.5, -49.6, 100, -38.4, 0, R); mass(91.5, -58.3, 100, -49.6, 7.65, R);
    { // west front, south to north: a dark recess between two fins, a plain field with a tall window, the porch
      const a: P = [91.5, -38.4], c: P = [91.5, -49.6], d: P = [91.5, -58.3];
      const tallW = [pane(1.7, 0.7, 3.6)(8.5), ...LV.map((y) => pane(1.7, y + 0.4, y + 3)(8.5)), ...LV.map((y) => pane(1.1, y + 0.6, y + 2.6)(1.4))];
      b.skin(a, c, H, tallW, T, true, T, { mat: conc });
      panel(a, c, 2.7, 7.6, 0, 3.72, T + 0.02, 0.05, brick); panel(a, c, 7.6, 9.45, 0, 0.62, T + 0.02, 0.05, brick); panel(a, c, 0.7, 2.1, 0, 3.72, T + 0.02, 0.05, brick); panel(a, c, 0.95, 1.85, 1.5, 2.9, T + 0.05, 0.03, M.glass);
      fields(a, c, 2.7, 7.6, LV, 3.55); bands(a, c, 0.7, 9.45, [...LV, R]);
      for (const y of [0.7, ...LV.map((q) => q + 0.4)]) bars(a, c, 7.65, 9.35, y, y + (y < 1 ? 2.9 : 2.6), 3, 5);
      fin(a, c, 0.3, 0.75, H, 0.6); fin(a, c, 2.4, 0.7, H, 0.6); fin(a, c, 10, 1.1, H, 0.3); panel(a, c, 10.6, 11.2, 0, 7.65, T + 0.1, 0.24, brick);
      // Over the porch: brick with three narrow windows in stepped concrete frames.
      const slit = [2.2, 4.35, 6.5];
      b.skin(c, d, H, [...slit.map(pane(0.75, 9, 11)), ...[2.5, 6.2].flatMap((s) => LV.slice(2).map((y) => pane(2.6, y + 0.75, y + 2.6)(s)))], 0, true, T, { mat: conc, base: 7.65 });
      panel(c, d, 0, 8.7 + T, 7.65, 8.65, T + 0.02, 0.05, brick);
      for (const [s0, s1] of [[0, 1.65], [2.75, 3.8], [4.9, 5.95], [7.05, 8.7]] as const) panel(c, d, s0, s1, 8.65, 9.7, T + 0.02, 0.05, brick);
      for (const s of slit) { for (const k of [-0.47, 0.47]) panel(c, d, s + k - 0.09, s + k + 0.09, 8.6, 11.3, T + 0.15, 0.3, conc); for (const y of [8.6, 11.12]) panel(c, d, s - 0.56, s + 0.56, y, y + 0.18, T + 0.15, 0.3, conc); }
      bands(c, d, 0, 8.7, [14.75, R]);
    }
    { // porch: white ceiling with a dark slatted field, grey east wall with orange diamonds, glass doors at the back
      b.box(91.04, -58.76, 92.3, -57.6, 0, 7.65, conc, true); b.box(91.1, -57.6, 91.9, -57.1, 0, 7, brick, true); b.box(91.1, -50, 91.9, -49.6, 0, 7, brick, true);
      b.box(91, -57.6, 91.7, -49.6, 6.95, 7.75, brick); b.box(92.3, -58.82, 100, -58.1, 6.95, 7.75, brick); b.box(99.3, -58.82, 100, -58.1, 0, 6.95, brick, true);
      b.box(91.5, -58.3, 100, -49.6, 7.3, 7.64, white); b.box(92.9, -57, 98.7, -50.8, 7.26, 7.3, planks); for (const u of row(93.2, 98.4, 0.4)) b.box(u - 0.04, -57, u + 0.04, -50.8, 7.2, 7.26, M.dark);
      for (const u of [94.2, 95.8, 97.4]) for (const v of [-55.4, -52.4]) b.add(new CylinderGeometry(0.13, 0.13, 0.05, 12), white, u, 7.18, v, 0, false);
      b.box(99.62, -58.1, 100, -49.6, 0, 7.3, conc);
      for (const [v, y] of [[-50.9, 1.7], [-52, 3.4], [-50.9, 5.1], [-52, 6.5], [-57.2, 1.4], [-57.2, 6.6]] as const) b.add(new BoxGeometry(0.05, 1.5, 1.5).rotateX(Math.PI / 4), brick, 99.6, y, v, 0, false);
      b.box(91.9, -49.72, 99.6, -49.6, 0.6, 7.3, conc); b.box(92.7, -49.78, 98.7, -49.7, 0.6, 6.7, M.glass);
      for (const u of row(92.7, 98.7, 1)) b.box(u - 0.05, -49.86, u + 0.05, -49.76, 0.6, 6.7, white); for (const y of [0.65, 2.9, 4.2, 5.4, 6.65]) b.box(92.7, -49.86, 98.7, -49.76, y - 0.05, y + 0.05, white);
      for (const u of [94.6, 94.8, 96.6, 96.8]) b.box(u - 0.02, -49.95, u + 0.02, -49.88, 1.3, 2.1, M.steel);
      b.box(91.04, -58.76, 100, -49.6, 0, 0.6, M.slab, true); for (let i = 1; i < 4; i++) b.box(91.04 - i * 0.42, -57.2, 91.04, -50, 0, 0.6 - i * 0.15, M.slab, true);
      for (const v of [-57.1, -50.1]) b.railing([[91, v], [89.9, v]], 0.3);
      b.railing([[92.4, -58.5], [99.2, -58.5]], 0.6);
      b.box(98.5, -55.4, 99.2, -53.2, 1.25, 1.34, M.dark, true); for (const v of [-55, -53.6]) b.box(98.6, v - 0.06, 99.1, v + 0.06, 0.6, 1.25, M.dark); // table by the wall
    }
    { // north and east
      const a: P = [100, -58.3], c: P = [144, -58.3];
      front([91.5, -58.3], a, A, { n: 3, fh: 3.55, G: 0, base: 7.65, ac: 0.2 });
      front(a, c, A, { n: 4, fh: 3.55, solid: [[0, 1], [20.6, 23.4], [39.5, 44]], ext: 0, ac: 0.5 });
      for (const s of [1, 7.53, 14.07, 20.6, 23.4, 29.84, 36.28, 39.5]) fin(a, c, s, 0.6, H, 0.35);
      front(c, [144, -38.4], A, { n: 4, fh: 3.55, solid: [[0, 5], [14.5, 19.9]] });
      front([144, -38.4], [132.6, -38.4], A, { n: 4, fh: 3.55 }); front([132.6, -38.4], [121, -38.4], A, { n: 2, fh: 3.55, G: 0, base: 11.2, ext: 0 });
    }
    { // toward the court: windows in concrete boxes with vents between, plain fields and a recess at the west end
      const a: P = [121, -38.4], c: P = [91.5, -38.4], slim = LV.map((y) => pane(0.6, y + 1, y + 2.4)(22.8)), nook = LV.map((y) => pane(1.6, y + 0.7, y + 2.5)(27.35));
      b.skin(a, c, H, [...slim, ...nook], 0, true, T, { mat: conc, base: 4.1 }); b.skin(a, c, 4.1, [pane(0.6, 1.4, 2.7)(22.8), pane(1.6, 1.5, 2.9)(27.35)], 0, false, T, { mat: brick });
      for (let i = 0; i < 8; i++) {
        const s = 1.6 + i * 2.35, edge = i === 7 || i === 3;
        boxed(a, c, s, 0.75, 1.6, 2.5); if (i % 3 === 0) slats(a, c, s, 0.05); if (i % 2) cooler(a, c, s, 3.35);
        for (const y of LV) {
          boxed(a, c, s, y + 0.85, 1.5, 1.75); const k = rnd(i * 5 + y);
          if (k < 0.35) slats(a, c, s, y + 0.02); else if (k < 0.6) cooler(a, c, s, y + 0.15);
          if (!edge) for (const q of [0.95, 1.4]) panel(a, c, s + q - 0.17, s + q + 0.17, y + 2.25, y + 2.65, T + 0.02, 0.03, M.dark);
        }
      }
      panel(a, c, 0, 19.5, 3.8, 4.4, T + 0.02, 0.05, brick); panel(a, c, 0, 19.5, 7.3, 7.75, T + 0.02, 0.05, brick);
      for (const s of [9.83, 19.9]) fin(a, c, s, 0.75, H); fin(a, c, 25.7, 0.7, H); fin(a, c, 29.2, 0.75, H, 0.6);
      for (const [s0, s1] of [[20.3, 22.42], [23.18, 25.3]] as const) fields(a, c, s0, s1, LV, 3.55); bands(a, c, 20.3, 25.3, [...LV, R]); bands(a, c, 26.1, 28.8, LV);
    }

    // ---- Link block: the same front to the court and to the car park. 「營建工程系」 on a brick portal.
    mass(121, -38.4, 132.6, -22, 0, 11.5);
    for (const [a, c, u, out] of [[[121, -22], [121, -38.4], 121, -1], [[132.6, -38.4], [132.6, -21.4], 132.6, 1]] as const) {
      const wide = [2.95, 13.45], slits = [6.8, 8.2, 9.6];
      b.skin(a, c, 12.1, [...each(wide, pane(4.5, 0.7, 3.5, 0), pane(4.5, 4.7, 7.3, 0), pane(4.5, 8.4, 10.9, 0)), pane(4.2, 0.15, 3.5, 0)(8.2), ...slits.map(pane(0.72, 5.1, 7.3)), pane(4.3, 8.4, 10.9, 0)(8.2)], 0, true, T, { mat: conc });
      for (const s of wide) {
        bars(a, c, s - 2.25, s + 2.25, 0.7, 3.5, 6, 3);
        for (const y of [4.7, 8.4]) { bars(a, c, s - 2.25, s + 2.25, y, y + 0.75, 6, 2); bars(a, c, s - 2.25, s + 2.25, y + 0.75, y + (y < 5 ? 2.6 : 2.5), 6, 1); }
        for (const y of [3.65, 7.45]) panel(a, c, s - 2.3, s + 2.3, y, y + 0.8, T + 0.02, 0.05, brick);
        panel(a, c, s - 2.3, s + 2.3, 0, 0.55, T + 0.02, 0.05, brick); for (const y of [4.55, 8.25]) panel(a, c, s - 2.35, s + 2.35, y, y + 0.14, T + 0.12, 0.3, conc);
      }
      bars(a, c, 6.05, 10.35, 8.4, 10.9, 5, 2); bars(a, c, 6.1, 10.3, 0.15, 2.45, 4, 1); bars(a, c, 6.1, 10.3, 2.45, 3.5, 6, 1);
      for (const s of [7.02, 7.2, 9.2, 9.38]) panel(a, c, s - 0.02, s + 0.02, 0.9, 1.7, PANE + 0.22, 0.04, M.steel);
      for (const s of [7.5, 8.9]) panel(a, c, s - 0.3, s + 0.3, 4.85, 5.6, T + 0.01, 0.03, M.dark); // the notches between the narrow windows
      const w0 = u + out * T, w1 = w0 + out * 1.1, lo = Math.min(w0, w1), hi = Math.max(w0, w1);
      for (const v of [-32.9, -28.1]) b.box(lo, v, hi, v + 0.6, 0, 3.55, brick, true); b.box(lo, -32.9, hi, -27.5, 3.55, 4.8, brick); b.box(lo, -32.3, hi, -28.1, 3.47, 3.55, white);
      b.box(Math.min(w0, w0 + out * 3.4), -33.2, Math.max(w0, w0 + out * 3.4), -27.2, 0, 0.15, M.slab, true);
      sign('營 建 工 程 系', 4, 0.8, w1 + out * 0.02, 4.2, -30.2, (out * Math.PI) / 2, silver);
    }

    // ---- South block, three storeys.
    const TOP = 12.8, SV = [4.1, 7.7];
    mass(101, -22, 127, -5.9, 0, 12.2);
    { // north, to the court: two wide bays between piers, windows set back behind the beams
      const a: P = [101, -22], c: P = [121, -22], bays = [0.8, 10.4];
      b.skin(a, c, TOP, bays.flatMap((s) => SV.flatMap((y) => [pane(4.4, y + 1.15, y + 2.6, 0)(s + 4.4), pane(1.2, y + 1.15, y + 2.6)(s + 1.1), pane(1.2, y + 1.15, y + 2.6)(s + 7.7)])), T, true, T, { mat: conc, base: 4.1 });
      b.skin(a, c, 4.1, bays.flatMap((s) => [pane(1.1, 1.1, 3.3)(s + 1.1), pane(1.5, 1.1, 3.3)(s + 4.4), pane(1.1, 1.1, 3.3)(s + 7.7)]), T, false, T, { mat: brick });
      for (const s of [0.2, 10, 19.6]) fin(a, c, s, 0.85, TOP); for (const [y0, y1] of [[3.75, 4.25], [7.35, 7.85], [11, TOP]] as const) panel(a, c, 0, 20, y0, y1, T + 0.24, 0.48, conc, true);
      for (const s of bays) {
        for (const k of [1.1, 4.4, 7.7]) bars(a, c, s + k - (k === 4.4 ? 0.75 : 0.55), s + k + (k === 4.4 ? 0.75 : 0.55), 1.1, 3.3, 2, 1);
        for (const y of SV) { bars(a, c, s + 2.2, s + 6.6, y + 1.15, y + 2.6, 6, 1); for (const k of [2.05, 6.75]) fin(a, c, s + k, 0.18, y + 3.3, 0.42, y); for (const k of [1.1, 7.7]) { slats(a, c, s + k, y + 0.25, 1.6); if (rnd(s + k + y) < 0.6) cooler(a, c, s + k, y + 0.95, T - 0.06); } panel(a, c, s + 2.1, s + 6.7, y + 0.1, y + 1.05, T + 0.34, 0.08, lav); }
        for (const k of [1.1, 7.7]) slats(a, c, s + k, 0.12, 1.6); cooler(a, c, s + 6.4, 0.3); panel(a, c, s + 3.7, s + 5.1, 0.25, 0.8, T + 0.02, 0.03, M.dark);
      }
    }
    { // west end: fields between brick bands; doors on to the galleries
      const a: P = [101, -5.9], c: P = [101, -22];
      b.skin(a, c, TOP, SV.map((y) => pane(1.9, y + 0.1, y + 2.5)(2.6)), T, true, T, { mat: conc });
      panel(a, c, 11.9, 15.4, 0.35, 3.72, T + 0.02, 0.05, brick); fields(a, c, 11.9, 15.4, SV, 3.6); bands(a, c, 11.9, 15.4, [4.1, 7.7, 11.3]); fin(a, c, 15.75, 0.75, TOP, 0.6); fin(a, c, 11.5, 0.7, TOP, 0.6);
    }
    { // south front: 「資訊工程系」 on a brick portal, three boxed windows over it
      const a: P = [111.1, -5.9], c: P = [101, -5.9];
      b.skin(a, c, TOP, [pane(3.6, 0.5, 3.9, 0)(5.1), ...[1.6, 3.9, 6.2, 8.5].map(pane(0.75, 9.3, 10.9))], 0, true, T, { mat: conc });
      for (const [s0, s1, y0, y1] of [[0, 3.25, 0, 7], [6.95, 9.4, 0, 7], [3.25, 6.95, 3.95, 7]] as const) panel(a, c, s0, s1, y0, y1, T + 0.02, 0.05, brick);
      for (const s of [2.9, 5.1, 7.3]) boxed(a, c, s, 5.35, 1.25, 2.6, 0.55);
      bars(a, c, 3.3, 6.9, 0.5, 2.7, 4, 1); bars(a, c, 3.3, 6.9, 2.7, 3.9, 4, 2); for (const s of [4.95, 5.25]) panel(a, c, s - 0.02, s + 0.02, 1.2, 2, PANE + 0.22, 0.04, M.steel);
      fin(a, c, 9.8, 0.7, TOP, 0.35);
      for (const u of [103.6, 107.8]) b.box(u, -5.44, u + 0.6, -4.3, 0, 3.95, brick, true); b.box(103.6, -5.44, 108.4, -4.3, 3.95, 5.1, brick); b.box(104.2, -5.44, 107.8, -4.3, 3.88, 3.95, white);
      sign('資 訊 工 程 系', 3.9, 0.8, 106, 4.5, -4.28, 0, '#33241d');
      b.box(96.7, -5.5, 110.6, -3, 0, 0.45, M.slab, true); for (let i = 1; i < 3; i++) b.box(103, -3, 110.6, -3 + i * 0.4, 0, 0.45 - i * 0.15, M.slab, true);
      b.railing([[96.8, -3.1], [102.8, -3.1]], 0.45);
    }
    // Its upper storeys behind the round hall.
    b.box(111.1, -6.2, 127.3, -5.6, 8.2, TOP, conc); b.box(126.7, -22.3, 127.3, -5.9, 8.2, TOP, conc); b.box(121, -22.3, 127, -22, 11, TOP, conc);
    b.box(126.6, -22.4, 127.4, -5.5, TOP, TOP + 0.12, M.coping); b.box(111, -6.3, 126.6, -5.5, TOP, TOP + 0.12, M.coping); b.box(121, -22.4, 126.6, -21.9, TOP, TOP + 0.12, M.coping);
    b.box(112, -5.62, 126, -5.55, 9.6, 11.1, M.glass); for (let u = 112; u <= 126; u += 2) b.box(u - 0.05, -5.6, u + 0.05, -5.5, 9.6, 11.1, white); b.box(127.3, -20, 127.36, -8, 9.6, 11.1, M.glass); for (let v = -20; v <= -8; v += 2) b.box(127.3, v - 0.05, 127.4, v + 0.05, 9.6, 11.1, white);
    b.box(127.3, -22.3, 127.34, -5.6, 11.3, 11.8, brick); b.box(111.1, -5.62, 127.3, -5.56, 11.3, 11.8, brick);
    for (const v of [-21, -17.2, -13.4, -9.6]) b.solar(102.5, 119.5, v, v + 3, 12.2);
    head(120.4, -21, 126.4, -12, 12.2, 14.4, conc);

    // ---- Winding stair at the west end: a cream drum, half landings, five yellow posts, a dark round roof; open galleries beside it.
    {
      const cu = 98.4, cv = -13.2, rail = 3.05, [l0, m0] = LOUVRE_BOX;
      b.add(new CylinderGeometry(1.9, 1.9, 12.3, 28), cream, cu, 6.15, cv); b.box(cu, cv - 1.6, 101, cv + 1.6, 0, 12.3, cream, true); b.solid(cu - 0.5, cv, 2.6, 12, 3);
      for (const [y0, rise] of [[2.05, 2.05], [5.9, 1.8]] as const) {
        for (let i = 0; i < 12; i++) {
          const q = (Math.PI * (i + 0.5)) / 12, du = -Math.sin(q), dv = -Math.cos(q), turn = Math.atan2(Math.cos(q), -Math.sin(q)), y = y0 + (rise * (i + 1)) / 12;
          b.add(new BoxGeometry(1.35, 0.17, 0.82), conc, cu + du * 2.45, y - 0.085, cv + dv * 2.45, turn); b.add(new BoxGeometry(1.3, 0.3, 0.8), cream, cu + du * 2.42, y - 0.32, cv + dv * 2.42, turn);
          b.add(new CylinderGeometry(0.022, 0.022, 0.95, 6), M.steel, cu + du * rail, y + 0.47, cv + dv * rail, 0, false);
          for (const k of [0.5, 0.95]) b.add(new BoxGeometry(0.06, 0.06, 0.84).rotateX(Math.atan(rise / (Math.PI * rail))), M.steel, cu + du * rail, y + k, cv + dv * rail, turn, false);
        }
        b.add(new CylinderGeometry(1.6, 1.25, 0.5, 24), cream, cu, y0 - 0.4, cv - 2.5); b.add(new CylinderGeometry(1.62, 1.62, 0.16, 24), conc, cu, y0 - 0.08, cv - 2.5);
        for (const k of [0.5, 0.95]) b.add(new TorusGeometry(1.5, 0.03, 6, 20, Math.PI).rotateX(-Math.PI / 2), M.steel, cu, y0 + k, cv - 2.5, 0, false);
        for (let i = 0; i <= 8; i++) { const q = (Math.PI * i) / 8; b.add(new CylinderGeometry(0.02, 0.02, 0.95, 6), M.steel, cu + Math.cos(q) * 1.5, y0 + 0.47, cv - 2.5 - Math.sin(q) * 1.5, 0, false); }
      }
      b.box(l0 + 0.2, cv - 2.8, l0 + 0.75, cv + 2.8, 0, 0.5, conc, true); for (const v of row(cv - 2.2, cv + 2.2, 1.1)) b.box(l0 + 0.38, v - 0.09, l0 + 0.58, v + 0.09, 0.5, 12.4, ochre);
      b.add(new CylinderGeometry(3.95, 4.25, 0.4, 28, 1, false, Math.PI, Math.PI), slate, cu, 12.55, cv); b.box(cu, cv - 4.2, 101 - T, cv + 4.2, 12.35, 12.75, slate);
      const g0 = 95.9, v0 = -10.6, v1 = -5.7;
      b.box(g0, v0, 101, v1, 0, 0.45, M.slab, true); for (let i = 1; i < 3; i++) b.box(g0 - i * 0.4, v0, g0, v1, 0, 0.45 - i * 0.15, M.slab, true);
      b.box(g0, -6.6, g0 + 0.85, v1, 0, 11.2, conc, true); b.box(g0 + 2.5, v0 - 0.3, 101, v0 + 0.1, 0, 11.2, cream, true);
      for (const y of SV) {
        b.box(g0 + 0.06, v0 + 0.02, 101, v1 - 0.06, y - 0.3, y, cream, true); b.box(g0 + 0.85, v1 - 0.25, 101, v1, y - 0.6, y + 0.15, brick); b.box(g0, v0, g0 + 0.25, -6.6, y - 0.6, y + 0.15, brick);
        b.railing([[g0 + 0.9, v1 - 0.12], [100.5, v1 - 0.12]], y + 0.1); b.railing([[g0 + 0.12, v0 + 0.1], [g0 + 0.12, -6.7]], y + 0.1);
      }
      b.box(g0 - 0.15, v0, 101, v1 + 0.2, 11.2, 11.85, conc); b.box(g0 + 0.2, v0 + 0.2, 100.5, v1 - 0.2, 11.16, 11.2, cream);
      b.box(l0 + 0.75, cv - 3.4, 101 - T, m0 + 0.4, 0, 0.12, M.slab);
    }

    // ---- The round hall: brick pilasters, concrete grids of upright fins with orange tile below; white frames and green nets by the south door.
    const pts = HALLS.find((q) => q.id === 296668601)!.pts, arc = pts.slice(9), D = 8.7;
    b.add(poly([...arc, [111.1, -14], [121, -14], [121, -21.4]], D - 0.6, 3), M.roof);
    for (let i = 0; i + 1 < arc.length; i++) {
      const a = arc[i]!, c = arc[i + 1]!, l = Math.hypot(c[0] - a[0], c[1] - a[1]), door = i >= 8, w = l - 1.5;
      b.skin(a, c, D, [{ s: l / 2, w, y0: 2.05, y1: 4.5, rails: 0, fill: [[2.05, 4.5, 'glass']] }, { s: l / 2, w, y0: 4.75, y1: 7.6, rails: 0, fill: [[4.75, 7.6, 'glass']] }], 0.2, true, T, { mat: conc });
      panel(a, c, 0.6, l - 0.6, 0.12, 1.95, T + 0.02, 0.05, brick);
      for (const s of [0.3, l - 0.3]) panel(a, c, s - 0.32, s + 0.32, 0, 7.7, T + 0.1, 0.24, brick);
      if (door) {
        bars(a, c, l / 2 - w / 2, l / 2 + w / 2, 2.05, 4.5, 4, 2); bars(a, c, l / 2 - w / 2, l / 2 + w / 2, 4.75, 7.6, 4, 2);
        if (i !== 10) panel(a, c, 0.75, l - 0.75, 2, 7.6, PANE + 0.2, 0.03, teal);
      } else {
        const ss = row(0.7, l - 0.7, 0.95);
        for (const s of ss) panel(a, c, s - 0.07, s + 0.07, 0, 7.7, T + 0.3, 0.6, conc, true);
        for (const y of [1.95, 4.55, 7.55]) panel(a, c, 0.63, l - 0.63, y, y + 0.15, T + 0.28, 0.56, conc);
        ss.slice(1).forEach((s, k) => { if ((k + i) % 3) panel(a, c, ss[k]!, s, 4.7, 7.55, PANE + 0.06, 0.04, conc); else panel(a, c, ss[k]!, s, 2.1, 2.7, PANE + 0.06, 0.04, conc); });
        if (i >= 6) panel(a, c, 0.7, l - 0.7, 2.1, 7.6, T + 0.5, 0.02, teal);
        panel(a, c, -0.1, l + 0.1, 7.7, 8.55, T + 0.3, 0.6, slate, true);
      }
      if (i % 2 === 1 || i === 8) { panel(a, c, -0.45, 0.45, 2.1, 3.5, T + 0.5, 0.42, white); for (const y of [2.47, 3.12]) panel(a, c, -0.33, 0.13, y - 0.25, y + 0.25, T + 0.72, 0.02, M.dark); }
    }
    b.solid(128, -7, 26, D - 0.6, 14); b.solid(128, 1, 18, D - 0.6, 10); b.solid(130, -16, 14, D - 0.6, 8);
    for (const u of [127.6, 130.6]) for (let i = 0; i < 6; i++) b.box(u, -4 + i * 1.8, u + 1.9, -2.7 + i * 1.8, D - 0.5, D + 0.9, white);
    for (const [u, v] of [[136.5, -18.4], [140.6, -15.4], [143, -10.6], [143.4, 0.4]] as const) b.box(u - 0.5, v - 0.4, u + 0.5, v + 0.4, D - 0.6, D + 0.6, white); // coolers along the rim
    for (const v of [-56, -51.4, -46.8, -42.2]) for (const u of [112, 126]) b.solar(u, u + 13, v, v + 3, R);
    head(92.5, -48, 98.4, -39.4, R, R + 3.4, conc, brick); head(133, -45, 142, -39.4, R, R + 3.4, conc, brick);
  }
}
