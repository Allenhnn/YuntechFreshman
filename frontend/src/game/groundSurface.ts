import type { Surface } from '../audio/foley';
import type { CampusData } from '../campus/campusTypes';
import { SIDEWALK_W, isLongtanMain } from '../campus/longtanConst';

/** Grid cell (m) the roads and buildings are sorted into, so a footstep looks at the nearest few only. */
const CELL = 24;
/** Paving round a building that the map does not know about: steps, forecourts, arcades. */
const FORECOURT = 5;
/** The dorm yard is paved throughout (campus/dormPaving.ts). */
const DORM_YARD = { x0: -62, x1: 62, z0: 286, z1: 372 };

/** What is underfoot outdoors at ground level: 'grass' only where the lawn is certain, else 'hard'. */
export function createGroundSurface(campus: CampusData): (x: number, z: number) => Surface {
  type Seg = readonly [number, number, number, number, number]; // a, b, reach
  const grid = new Map<string, Seg[]>();
  const put = (ax: number, az: number, bx: number, bz: number, reach: number): void => {
    const s: Seg = [ax, az, bx, bz, reach];
    const x0 = Math.floor((Math.min(ax, bx) - reach) / CELL), x1 = Math.floor((Math.max(ax, bx) + reach) / CELL);
    const z0 = Math.floor((Math.min(az, bz) - reach) / CELL), z1 = Math.floor((Math.max(az, bz) + reach) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const k = `${i},${j}`, list = grid.get(k);
      if (list) list.push(s); else grid.set(k, [s]);
    }
  };
  const ring = (r: readonly number[], reach: number): void => {
    for (let i = 0, n = r.length / 2; i < n; i++) { const j = (i + 1) % n; put(r[i * 2]!, r[i * 2 + 1]!, r[j * 2]!, r[j * 2 + 1]!, reach); }
  };
  for (const r of campus.roads) {
    const reach = r.width / 2 + (isLongtanMain(r) ? SIDEWALK_W : r.kind === 'walkway' ? 0.1 : 0.4);
    for (let i = 0; i + 3 < r.points.length; i += 2) put(r.points[i]!, r.points[i + 1]!, r.points[i + 2]!, r.points[i + 3]!, reach);
  }
  for (const b of campus.buildings) ring(b.outer, FORECOURT);
  const inside = (x: number, z: number, r: readonly number[]): boolean => {
    let hit = false;
    for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) {
      const xi = r[i * 2]!, zi = r[i * 2 + 1]!, xj = r[j * 2]!, zj = r[j * 2 + 1]!;
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
    }
    return hit;
  };
  const courts = [...campus.fields.filter((f) => f.kind === 'court').map((f) => f.outer), ...(campus.bays ? [campus.bays.lane] : [])];
  return (x, z) => {
    if (x > DORM_YARD.x0 && x < DORM_YARD.x1 && z > DORM_YARD.z0 && z < DORM_YARD.z1) return 'hard';
    for (const [ax, az, bx, bz, reach] of grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
      const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(ax + dx * t - x, az + dz * t - z) < reach) return 'hard';
    }
    return courts.some((r) => inside(x, z, r)) ? 'hard' : 'grass';
  };
}
