import type { CampusData, CampusRoad, Ring } from './campusTypes';

/**
 * 設計學院前南北路（龍潭路口 → 雲夢湖橋；使用者 2026-12-22 確認的提案圖，照街景＋衛星圖）：平面尺寸和路網資料。
 * 地圖、導航、車流讀這裡改過的 campus.roads；看得到的路面由 designRoad.ts 手工鋪（那幾段標 hidden）。
 * `s` = metres along the OSM centre line from its vertex by 龍潭路, `o` = metres to the side (+ east).
 */
export type P = readonly [number, number];
const LINE: readonly P[] = [[-44.99, -59.72], [-27.3, 40.77], [-3.57, 139.42], [13.46, 210.25]];
const SEGS: { s0: number; len: number; a: P; u: P }[] = [];
for (let i = 0, s = 0; i + 1 < LINE.length; i++) {
  const a = LINE[i]!, b = LINE[i + 1]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  SEGS.push({ s0: s, len, a, u: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] });
  s += len;
}
/** Arc lengths of the two bends. */
export const BENDS: readonly number[] = [SEGS[1]!.s0, SEGS[2]!.s0];
const segAt = (s: number): (typeof SEGS)[number] => SEGS.find((q) => s < q.s0 + q.len) ?? SEGS[SEGS.length - 1]!;
/** World point `s` along and `o` east of the line; mitred at the bends, so strips keep their width. */
export function at(s: number, o: number): P {
  const g = segAt(s), t = s - g.s0;
  for (const [i, b] of BENDS.entries()) {
    if (Math.abs(s - b) > 1e-6) continue;
    const u = SEGS[i]!.u, v = SEGS[i + 1]!.u, k = o / (1 + u[0] * v[0] + u[1] * v[1]), c = LINE[i + 1]!;
    return [c[0] + (u[1] + v[1]) * k, c[1] - (u[0] + v[0]) * k];
  }
  return [g.a[0] + g.u[0] * t + g.u[1] * o, g.a[1] + g.u[1] * t - g.u[0] * o];
}
export const dirAt = (s: number): P => segAt(s).u;

/** The road to 活動中心: `t` metres from the junction, `n` metres north of its centre line. */
const SIDE: P = [0.9822, -0.1879];
export const side = (t: number, n: number): P => [LINE[2]![0] + SIDE[0] * t + SIDE[1] * n, LINE[2]![1] + SIDE[1] * t - SIDE[0] * n];

/** Laid by hand from START to END; the bay lane between LANE_0 and LANE_1. */
export const START = 14, END = 266, LANE_0 = 18, LANE_1 = 262;
export const EAST = 4, WEST = -2, LANE_W = -4.5;
/** Sidewalks (centre, half width): grey slabs west of the verge, red brick on the east kerb. */
export const WALK_W = { o: -8, h: 1.25, from: 6, to: 262 } as const;
export const WALK_E = { o: 5.25, h: 1.25, from: 26, to: 262 } as const;
/** The junction's gap in the east kerb, and how far out on the side road its round corners run. */
export const JUNCTION: readonly [number, number] = [194, 214];
export const MOUTH = 14;
export const ZEBRAS: readonly number[] = [43, 175];
export const SLOW: readonly number[] = [99, 162];
export const DRIVE: readonly [number, number] = [238, 248]; // to 未來學院
export const BAY = 6;
const RUNS: readonly (readonly [number, number])[] = [[18, 36], [48, 96], [104, 170], [182, 236], [250, 262]];
/** Bays from the north; the first two are for disabled drivers. */
export const BAYS: readonly { s: number; blue: boolean }[] = RUNS.flatMap(([a, b]) => Array.from({ length: Math.round((b - a) / BAY) }, (_, k) => ({ s: a + k * BAY, blue: a === 18 && k < 2 })));

/** Arc lengths from a to b with a stop at every bend (and at least every `step` metres). */
export function stops(a: number, b: number, step = 8): number[] {
  const n = Math.max(1, Math.ceil((b - a) / step));
  const out = [...Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n).filter((s) => BENDS.every((q) => Math.abs(q - s) > 0.4)), ...BENDS.filter((q) => q > a && q < b)];
  return out.sort((x, y) => x - y);
}
export const flat = (r: readonly P[]): number[] => r.flatMap(([x, z]) => [x, z]);
/** Closed ring between offsets o0 and o1. */
export const stripRing = (a: number, b: number, o0: number, o1: number): Ring => flat([...stops(a, b).map((s) => at(s, o0)), ...stops(a, b).reverse().map((s) => at(s, o1))]);

/** Rounded kerb of the junction's north (+1) or south (−1) corner, from the main road round to the side road; `back` metres behind it. */
export function cornerKerb(sg: 1 | -1, back = 0): P[] {
  const o = EAST + back, a = at(sg > 0 ? JUNCTION[0] : JUNCTION[1], o), b = side(MOUTH, sg * o);
  // Where the two kerb lines meet.
  const u = dirAt(sg > 0 ? JUNCTION[0] : JUNCTION[1]), v = SIDE, den = u[0] * v[1] - u[1] * v[0];
  const k = ((b[0] - a[0]) * v[1] - (b[1] - a[1]) * v[0]) / den, c: P = [a[0] + u[0] * k, a[1] + u[1] * k];
  return Array.from({ length: 15 }, (_, i) => {
    const t = i / 14, q = 1 - t;
    return [q * q * a[0] + 2 * q * t * c[0] + t * t * b[0], q * q * a[1] + 2 * q * t * c[1] + t * t * b[1]] as P;
  });
}

const hit = (r: CampusRoad, i: number, x: number, z: number): boolean => Math.hypot(r.points[i]! - x, r.points[i + 1]! - z) < 0.6;
const has = (r: CampusRoad, x: number, z: number): boolean => r.points.some((_, i) => i % 2 === 0 && hit(r, i, x, z));

/** Splits and moves the roads and footpaths here (after streetscapeFixes). The map, routes and traffic follow. */
export function relayDesignRoad(campus: CampusData): void {
  const roads = campus.roads;
  const main = roads.findIndex((r) => r.kind === 'service' && has(r, ...LINE[0]!) && has(r, ...LINE[3]!));
  const arm = roads.findIndex((r) => r.kind === 'service' && r.points.length === 4 && hit(r, 2, ...LINE[2]!));
  const west = roads.findIndex((r) => r.kind === 'walkway' && has(r, -51.44, -60.16) && has(r, -23.37, 117.3));
  const east = roads.findIndex((r) => r.kind === 'walkway' && hit(r, 0, -37.12, -61.53) && has(r, -2.12, 134.08));
  const south = roads.findIndex((r) => r.kind === 'walkway' && hit(r, 0, 2.17, 143.62) && has(r, 18.11, 205.1));
  if ([main, arm, west, east, south].some((i) => i < 0)) return;
  const road = roads[main]!, branch = roads[arm]!, wPath = roads[west]!, ePath = roads[east]!, sPath = roads[south]!;
  const mid = (WEST + EAST) / 2, wide = EAST - WEST; // the carriageway's own middle: the bays are outside it
  const i0 = road.points.findIndex((_, i) => i % 2 === 0 && hit(road, i, ...LINE[0]!));
  const node = at(BENDS[1]!, mid), hide = { hidden: true } as const;
  const vehicle: CampusRoad[] = [
    { ...road, points: [...road.points.slice(0, i0 + 2), ...at(START, 0)], runsOn: true },
    { ...road, ...hide, width: wide, points: flat([at(START, 0), at(LANE_0, mid), at(BENDS[0]!, mid), node, at(LANE_1, mid), at(END, 0)]) },
    { ...road, points: flat([at(END, 0), LINE[3]!]) },
    { ...branch, points: [branch.points[0]!, branch.points[1]!, ...side(MOUTH, 0)] },
    { ...branch, ...hide, points: flat([side(MOUTH, 0), node]) },
  ];

  // West: the old path's side paths move onto the new line with it.
  const onWalk = (s: number): P => at(s, WALK_W.o);
  const moved: readonly [number, number, number][] = [[-36.05, 42.87, 102], [-23.37, 117.3, 175], [-13.52, 167.82, 231], [-7.08, 182.46, 245], [-6.75, 183.18, 245]];
  const wPts = wPath.points, w = { kind: 'walkway', width: WALK_W.h * 2, noBollards: true } as const;
  const head = wPts.slice(0, wPts.findIndex((_, i) => i % 2 === 0 && hit(wPath, i, -6.75, 183.18)));
  const cross = (s: number): CampusRoad => ({ ...w, ...hide, points: flat([onWalk(s), at(s, WALK_E.o)]) });
  const turnN = cornerKerb(1, WALK_E.h), turnS = cornerKerb(-1, WALK_E.h);
  const ex = ePath.points[4]!, ez = ePath.points[5]!, ea = side(MOUTH, 5.05), sa: P = [2.17, 143.62];
  const walks: CampusRoad[] = [
    { ...wPath, ...w, points: [...head, ...onWalk(WALK_W.to)] },
    { ...w, ...hide, points: flat([WALK_W.to, 245, 231, BENDS[1]!, 175, BENDS[0]!, 43, WALK_W.from].map(onWalk)) },
    { ...wPath, ...w, points: [...onWalk(WALK_W.from), -51.44, -60.16] },
    { ...ePath, ...w, points: [-37.12, -61.53, ...at(WALK_E.from, WALK_E.o)] },
    { ...w, ...hide, points: flat([...[WALK_E.from, 43, BENDS[0]!, 175].map((s) => at(s, WALK_E.o)), ...turnN.filter((_, i) => i % 7 === 0).slice(0, -1), ea]) },
    { ...ePath, ...w, points: [...ea, ex, ez] },
    { ...w, ...hide, points: flat([sa, turnS[7]!, at(JUNCTION[1], WALK_E.o), at(WALK_E.to, WALK_E.o)]) },
    { ...sPath, ...w, points: [...at(WALK_E.to, WALK_E.o), 18.9, 211.2] },
    ...ZEBRAS.map(cross),
  ];
  const old = new Set<CampusRoad>([road, branch, wPath, ePath, sPath]);
  for (const r of roads) {
    if (r.kind !== 'walkway' || old.has(r)) continue;
    let end = false;
    for (let i = 0; i < r.points.length; i += 2) {
      const m = moved.find(([x, z]) => hit(r, i, x, z));
      if (m) { [r.points[i], r.points[i + 1]] = onWalk(m[2]); end = true; }
    }
    // Footpaths that ran on over the verge to the middle of the road stop at the sidewalk.
    const n = r.points.length;
    if (end && n > 4 && LINE.some((q) => hit(r, n - 2, ...q))) r.points.length = n - 2;
    if (end || hit(r, 0, ...sa)) r.noBollards = true;
  }
  campus.roads = [...roads.filter((r) => !old.has(r)), ...vehicle, ...walks];
  campus.bays = { lane: stripRing(LANE_0, LANE_1, LANE_W, WEST), bays: BAYS.map((b) => ({ ring: stripRing(b.s, b.s + BAY, LANE_W, WEST), blue: b.blue })) };
}

/** Street lamps on the west verge, arm over the road: [x, z, yaw]. */
export const designRoadLamps = (): [number, number, number][] => [30, 62, 90, 122, 150, 186, 214, 256].map((s) => { const [x, z] = at(s, -5.1), u = dirAt(s); return [x, z, Math.atan2(u[0], u[1])]; });

/** No scattered trees, hedges or lamps along here: designRoad.ts plants its own (also the pits in 人科一館轉角's bricks). */
export function designRoadClearings(): Ring[] {
  return [stripRing(13, 266, -12.2, 0), stripRing(-3, BENDS[1]!, 0, 10), stripRing(BENDS[1]!, 266, 0, 10), flat([at(190, 0), side(MOUTH + 1, 10), side(MOUTH + 1, -10), at(218, 0)])];
}
