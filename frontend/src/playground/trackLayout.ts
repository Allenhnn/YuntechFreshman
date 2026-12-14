import type { CampusData } from '../campus/campusTypes';

/**
 * The 田徑場 layout, shared by the track and pitch (playground.ts) and its surroundings (sportsArea.ts).
 *
 * 使用者 2026-12-14：階梯看台擴到圈起來的範圍，跑道加寬、道數變多。The OSM field (about 109 × 68 m)
 * is much smaller than the real stadium, so the oval is no longer fitted inside it: 8 lanes of 1.5 m
 * round a 36 m inner radius with 60 m straights (about 384 m a lap on the middle of the track), the
 * centre moved 6 m away from 司令台 so the west lanes and apron stay clear of its front steps.
 * Frame: +a along the long axis, +b across it, away from 司令台.
 */
export const TRACK = { lanes: 8, laneWidth: 1.5, innerR: 36, straight: 60, shiftB: 6 } as const;

export interface TrackLayout {
  cx: number;
  cz: number;
  /** Group rotation: local +x → (ax, az), local +z → (bx, bz). */
  theta: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** Straight length (between the curve centres). */
  S: number;
  innerR: number;
  outerR: number;
  lanes: number;
  laneWidth: number;
  /** The OSM field the layout was fitted to (the map draws the oval instead of it). */
  field: readonly number[];
  toWorld(a: number, b: number): [number, number];
  toLocal(x: number, z: number): [number, number];
}

/** World ring of the stadium outline at radius r round the curve centres (n points per bend). */
export function stadiumRing(L: TrackLayout, r: number, n = 20): number[] {
  const out: number[] = [];
  for (const end of [1, -1]) {
    for (let k = 0; k <= n; k++) {
      const t = -Math.PI / 2 + (Math.PI * k) / n;
      out.push(...L.toWorld(end * (L.S / 2 + r * Math.cos(t)), end * r * Math.sin(t)));
    }
  }
  return out;
}

export function trackLayout(campus: CampusData): TrackLayout | null {
  const stand = campus.buildings.find((b) => b.name === '司令台');
  const standX = stand ? stand.outer.filter((_, i) => i % 2 === 0).reduce((a, v) => a + v, 0) / (stand.outer.length / 2) : 0;
  const field = campus.fields
    .filter((f) => f.kind === 'soccer')
    .sort((p, q) => Math.abs(p.outer[0]! - standX) - Math.abs(q.outer[0]! - standX))[0];
  if (!field || field.outer.length !== 8) return null;
  const o = field.outer;
  const fx = (o[0]! + o[2]! + o[4]! + o[6]!) / 4, fz = (o[1]! + o[3]! + o[5]! + o[7]!) / 4;
  const edge = (i: number): [number, number, number] => {
    const j = (i + 1) % 4;
    const dx = o[j * 2]! - o[i * 2]!, dz = o[j * 2 + 1]! - o[i * 2 + 1]!;
    return [dx, dz, Math.hypot(dx, dz)];
  };
  const long = edge(0)[2] >= edge(1)[2] ? edge(0) : edge(1);
  let ax = long[0] / long[2], az = long[1] / long[2];
  let theta = Math.atan2(-az, ax);
  // Keep +b away from 司令台.
  if (stand && Math.sin(theta) * (standX - fx) > 0) {
    ax = -ax;
    az = -az;
    theta = Math.atan2(-az, ax);
  }
  const bx = Math.sin(theta), bz = Math.cos(theta);
  const cx = fx + bx * TRACK.shiftB, cz = fz + bz * TRACK.shiftB;
  const outerR = TRACK.innerR + TRACK.lanes * TRACK.laneWidth;
  return {
    cx, cz, theta, ax, az, bx, bz,
    S: TRACK.straight,
    innerR: TRACK.innerR,
    outerR,
    lanes: TRACK.lanes,
    laneWidth: TRACK.laneWidth,
    field: field.outer,
    toWorld: (a, b) => [cx + a * ax + b * bx, cz + a * az + b * bz],
    toLocal: (x, z) => [(x - cx) * ax + (z - cz) * az, (x - cx) * bx + (z - cz) * bz],
  };
}
