import { BoxGeometry, CylinderGeometry, OctahedronGeometry, SphereGeometry, type BufferGeometry, type Material, type MeshStandardMaterial } from 'three';
import { rnd, type P } from './groundMesh';
import type { activityLakeBank } from './ponds';
import type { quarterParts } from './quarterParts';
import { world, type Frame, type StoneKit } from './stoneKit';

type Mat = MeshStandardMaterial;

/** Deck in front of the north wing's west corner: floor level, and its two parts [u0, v0, u1, v1]. */
const DECK = 0.36, WEST = [36.6, 48.2, 40.2, 52.6] as const, FRONT = [40.2, 49.2, 45, 50.46] as const;
/** Flight from the bridge's landing up to the deck. */
const FLIGHT = { v0: 50.4, v1: 52.4, n: 13, tread: 0.3 } as const;
/** Raised beds along the walls, kept by white glazed brick. */
const BED = [35.5, 52.75, 40.2, 58.85] as const, LOW = [32.5, 56.9, 35.5, 65.3] as const;

/** Routes go round the flight, the deck and the bed. */
export const cornerBlocker = [32.6, 48.2, 40.3, 59.3] as const;

/**
 * 學生餐廳西北角、橋頭旁邊的這一塊（照 Google 街景 2024-07 環景）：橋頭的水泥板地坪，往東上去的紅木樓梯和繞過北翼轉角的紅木平台，
 * 平台下的草坡；貼著外牆的白磚花台，裡面是爬滿藤的大樹、棕櫚和灌木，樹下鋪樹皮。
 */
export function buildCorner(
  kit: StoneKit, parts: ReturnType<typeof quarterParts>, g: ReturnType<StoneKit['site']>, f: Frame, bank: ReturnType<typeof activityLakeBank>,
  shared: { brick: Mat; float: Mat }, mats: { trunk: Material; canopy: Material }, tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): void {
  const { M, std, canvas } = kit, { brick, float } = shared;
  const planks = (ground: string): Mat => std(0xffffff, { roughness: 0.85, map: canvas(256, 256, (q) => {
    q.fillStyle = ground; q.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 8; i++) {
      q.fillStyle = `rgba(${rnd(i) > 0.5 ? '255,200,180' : '30,8,4'},${0.04 + rnd(i + 9) * 0.1})`; q.fillRect(i * 32, 0, 32, 256);
      q.fillStyle = 'rgba(28,10,6,0.75)'; q.fillRect(i * 32, 0, 3, 256);
      for (let k = 0; k < 9; k++) { q.fillStyle = 'rgba(40,14,8,0.14)'; q.fillRect(i * 32 + 4 + rnd(i * 9 + k) * 26, rnd(i + k * 7) * 200, 1, 40 + rnd(k) * 60); }
    }
  }, [1 / 1.1, 1 / 1.1]) });
  const floor = planks('#7c4a3e'), red = std(0x8a4a3e, { roughness: 0.8 }), dark = std(0x5c3029, { roughness: 0.9 }), cope = std(0xd9d5c9), yellow = std(0xd8a92c), ivy = std(0x3f6b2a, { flatShading: true, roughness: 1 });
  const mulch = std(0xffffff, { roughness: 1, map: canvas(256, 256, (q) => {
    q.fillStyle = '#5f4430'; q.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1500; i++) { const k = rnd(i); q.save(); q.translate(rnd(i + 2000) * 256, rnd(i + 4000) * 256); q.rotate(k * 6.3); q.fillStyle = `rgb(${78 + k * 70},${54 + k * 46},${36 + k * 30})`; q.fillRect(0, 0, 11, 3.5); q.restore(); }
  }, [1 / 1.6, 1 / 1.6]) });
  const L = bank.deckY, ground = (u: number, v: number): number => bank.shoreY(...world(f, u, v));

  // ---------------------------------------------------------------- Landing of the bridge
  g.box(29.86, 51, 32.7, 57, L - 0.32, L, float, true); g.box(24.6, 54.95, 29.86, 57, L - 0.32, L, float, true);
  g.box(26.5, 54.5, 29.9, 54.95, L - 0.3, L - 0.012, float); // closes the joint with the bridge, which stands a little askew
  for (const v of [53, 54.95]) g.box(29.9, v, 32.7, v + 0.03, L, L + 0.004, M.plinth);
  for (const u of [26.6, 29.84]) g.box(u, u > 29 ? 51 : 54.95, u + 0.03, 57, L, L + 0.004, M.plinth);
  g.box(32.7, 52.55, 32.95, 56.9, L - 0.3, L + 0.3, brick, true); g.box(32.67, 52.52, 32.98, 56.9, L + 0.3, L + 0.36, cope);
  { // bollard with its yellow glass, street lamp
    const u = 32.35, v = 53.3; g.add(new CylinderGeometry(0.11, 0.12, 0.95, 12), M.dark, u, L + 0.475, v); g.add(new CylinderGeometry(0.115, 0.115, 0.2, 12), yellow, u, L + 0.72, v, 0, false); g.solid(u, v, 0.24, 0.95, 0.24, L);
    const a = 30.2, c = 51.4; g.add(new CylinderGeometry(0.05, 0.08, 4.6, 10), M.steel, a, L + 2.3, c); g.add(new SphereGeometry(0.3, 14, 7, 0, 6.3, 0, 1.6).scale(1, 0.55, 1), M.steel, a, L + 4.6, c); g.add(new SphereGeometry(0.2, 12, 8).scale(1, 0.6, 1), M.white, a, L + 4.6, c, 0, false); g.solid(a, c, 0.18, 4.6, 0.18, L);
  }

  // ---------------------------------------------------------------- Red timber flight and deck
  /** Balustrade of close upright boards, level or following the flight. */
  const rail = (p: P, q: P, y0 = DECK, y1 = DECK): void => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), turn = -Math.atan2(q[1] - p[1], q[0] - p[0]), tilt = Math.atan2(y1 - y0, l), n = Math.round(l / 0.17), long = Math.hypot(l, y1 - y0), cu = (p[0] + q[0]) / 2, cv = (p[1] + q[1]) / 2, y = (y0 + y1) / 2;
    for (const [h, t, w] of [[0.98, 0.06, 0.15], [0.88, 0.1, 0.05], [0.12, 0.1, 0.05]] as const) g.add(new BoxGeometry(long, t, w).rotateZ(tilt), red, cu, y + h, cv, turn);
    for (let i = 0; i <= n; i++) { const k = i / n, post = i === 0 || i === n || i % 8 === 0; g.add(new BoxGeometry(post ? 0.1 : 0.095, post ? 1 : 0.8, post ? 0.1 : 0.03), red, p[0] + (q[0] - p[0]) * k, y0 + (y1 - y0) * k + 0.5, p[1] + (q[1] - p[1]) * k, turn); }
    const m = y0 === y1 ? 1 : 8;
    for (let i = 0; i < m; i++) { const k = (i + 0.5) / m, h = y0 + (y1 - y0) * k; g.solid(p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, l / m, 1.05, 0.1, h, turn); }
  };
  for (const [u0, v0, u1, v1] of [WEST, FRONT]) {
    g.box(u0, v0, u1, v1, DECK - 0.07, DECK, floor, true);
    for (const v of [v0 + 0.05, v1 - 0.12]) g.box(u0, v, u1, v + 0.07, DECK - 0.27, DECK - 0.07, dark);
    for (let u = u0 + 0.03; u < u1; u += 1.17) g.box(u, v0 + 0.05, u + 0.07, v1 - 0.05, DECK - 0.22, DECK - 0.07, dark);
  }
  for (const u of [36.7, 37.85, 39]) for (const v of [48.32, 50.4, 52.45]) g.box(u - 0.07, v - 0.07, u + 0.07, v + 0.07, ground(u, v) - 0.3, DECK - 0.07, red, true);
  {
    const [u0, v0, , v1] = WEST, [, n0, e, n1] = FRONT, { n, tread, v0: a, v1: c } = FLIGHT, foot = u0 - n * tread, rise = (DECK - L) / n;
    for (let i = 0; i < n; i++) { const u = foot + i * tread, y = L + (i + 1) * rise; g.box(u - 0.03, a, u + tread, c, y - 0.06, y, floor, true); g.box(u + 0.02, a, u + 0.05, c, y - rise, y - 0.06, dark); }
    const slope = Math.atan2(DECK - L, n * tread), long = Math.hypot(DECK - L, n * tread);
    for (const v of [a - 0.05, c + 0.05]) g.add(new BoxGeometry(long, 0.3, 0.08).rotateZ(slope), red, (foot + u0) / 2, (L + DECK) / 2 - 0.08, v);
    for (const v of [a + 0.05, c - 0.05]) g.box(34.85, v - 0.07, 34.99, v + 0.07, ground(34.9, v) - 0.3, L + 7 * rise, red, true);
    rail([foot, a - 0.05], [u0, a - 0.05], L, DECK); rail([foot, c + 0.05], [u0, c + 0.05], L, DECK);
    // Closed all round: only the flight leads up (使用者：通往湖邊步道的缺口用圍籬擋住).
    rail([u0, v0], [u0, a - 0.05]); rail([u0, v0], [40.15, v0]); rail([u0, v1], [40.15, v1]); rail([40.2, v0], [40.2, n0]); rail([40.25, n0], [e, n0]); rail([e, n0], [e, n1]);
  }

  // ---------------------------------------------------------------- Beds of white brick against the walls
  const bed = ([u0, v0, u1, v1]: readonly [number, number, number, number], top: number, low: number): void => {
    for (const [a, c, d, e] of [[u0, v0, u0 + 0.24, v1], [u0 + 0.24, v0, u1, v0 + 0.24]] as const) { g.box(a, c, d, e, low, top - 0.07, brick); g.box(a - 0.03, c - 0.03, d + 0.02, e + 0.02, top - 0.07, top, cope); }
    g.box(u0 + 0.24, v0 + 0.24, u1, v1, low, top - 0.1, mulch); g.solid((u0 + u1) / 2, (v0 + v1) / 2, u1 - u0, top - low, v1 - v0, low);
  };
  bed(BED, 0.44, -2.2); bed(LOW, 0.91, -2.2);
  g.box(LOW[0], LOW[3] - 0.24, LOW[2], LOW[3], -2.2, 0.84, brick); g.box(LOW[0] - 0.03, LOW[3] - 0.26, LOW[2], LOW[3] + 0.03, 0.84, 0.912, cope);
  // Tall trees, ivy up their trunks.
  for (const [u, v, y, k, h] of [[37.2, 54.6, 0.34, 1.2, 1.75], [38.5, 56.7, 0.34, 0.85, 2.3], [33.9, 58.4, 0.81, 1.05, 1.75], [33.8, 61.6, 0.81, 0.85, 1.8]] as const) {
    g.add(tree.trunk.clone(), mats.trunk, u, y - 0.05, v, u * 2).scale.set(k, k * h, k); g.add(tree.canopy.clone(), mats.canopy, u, y - 0.05, v, u * 2 + v).scale.set(k, k * h, k);
    g.solid(u, v, 0.45 * k, 3, 0.45 * k, y);
    for (let i = 0; i < 60; i++) { const t = rnd(i + u), a = i * 2.4, d = 0.15 * k * (1.15 - t * 0.3); g.add(new OctahedronGeometry(0.1 + rnd(i * 3) * 0.06, 1).scale(1, 1.3, 1), ivy, u + Math.cos(a) * d, y + 0.02 + t * t * 2.1, v + Math.sin(a) * d, a, false); }
  }
  // Fan palm, shrubs in the beds, green climbing at the foot of the walls.
  const palm = (u: number, v: number, y: number, s: number): void => { for (let i = 0; i < 15; i++) { const a = i * 2.4, t = 0.35 + rnd(i + u) * 0.7; g.add(new CylinderGeometry(0, 0.05 * s, 1.15 * s, 3).scale(1, 1, 0.35).translate(0, 0.57 * s, 0).rotateZ(-t), i % 3 ? M.frond : ivy, u, y, v, a, false); } };
  palm(36.5, 56.1, 0.34, 1); palm(33.4, 60, 0.81, 0.85); palm(36.4, 58.1, 0.34, 0.75);
  parts.shrubs(g, 36.1, 53.2, 39.8, 53.8, 9, 0.5, 0.3); parts.shrubs(g, 39.3, 54.4, 39.9, 58.3, 11, 0.55, 0.34); parts.shrubs(g, 36.2, 58.2, 39.4, 58.6, 8, 0.5, 0.3);
  parts.shrubs(g, 34.8, 57.4, 35.2, 63.2, 12, 1.02, 0.3); parts.shrubs(g, 32.95, 62.8, 34.6, 64.9, 8, 1, 0.3);
  for (let i = 0; i < 70; i++) { const k = rnd(i + 30) ** 2; g.add(new OctahedronGeometry(0.1 + rnd(i + 5) * 0.08, 1).scale(0.5, 1, 1), ivy, 40.18, 0.36 + k * 1.7, [53.2, 55.35, 58.5][i % 3]! + (rnd(i + 70) - 0.5) * 0.8 * (1.1 - k), 0, false); }
  // Under the deck and beside the flight: tufts on the grass slope, shrubs at the water.
  for (let i = 0; i < 70; i++) { const u = 33.1 + rnd(i) * 2.3, v = 52.7 + rnd(i + 90) * 4; for (let k = 0; k < 3; k++) g.add(new CylinderGeometry(0, 0.02, 0.24, 3).rotateZ((rnd(i + k) - 0.5) * 0.9), M.frond, u + k * 0.05, ground(u, v) + 0.1, v, k * 2, false); }
  for (let i = 0; i < 15; i++) { const u = 33.2 + i * 0.23, v = 49.1 + (rnd(i) - 0.5) * 0.7; g.add(new OctahedronGeometry(0.34 + rnd(i + 3) * 0.16, 1).scale(1.1, 0.9, 1), i % 4 ? M.hedge : M.frond, u, ground(u, v) + 0.2, v, i, false); }
}
