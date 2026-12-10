/**
 * 管理學院轉正（使用者 2026-12-10）：the whole college (管理一館、二館、三館 and everything laid out with them) turned
 * 2° counter-clockwise on the map about 管理二館's south-west corner, so its south faces run parallel to 北環路.
 * Roads stay put. ma.json / mb.json carry the turn in their transforms already; this is for what is placed in
 * world coordinates (the OSM outlines, hard-coded spots).
 */
import type { CampusData } from '../campus/campusTypes';

/** 管理二館 plan (63.9, 55.7), its south-west corner (= its transform's world centroid). */
export const MGMT_PIVOT: readonly [number, number] = [-231.1, -122.6];
/** World-angle change in degrees (negative = counter-clockwise seen from above with north up). */
export const MGMT_TURN_DEG = -2;

const T = (MGMT_TURN_DEG * Math.PI) / 180, C = Math.cos(T), S = Math.sin(T);

/** A world point that belonged to the college before the turn → where it is now. */
export function mgmtTurn(x: number, z: number): [number, number] {
  const dx = x - MGMT_PIVOT[0], dz = z - MGMT_PIVOT[1];
  return [MGMT_PIVOT[0] + dx * C - dz * S, MGMT_PIVOT[1] + dx * S + dz * C];
}

const NAMES = ['管理一館', '管理二館', '管理三館'];

/** Turn the OSM outlines of the three buildings with the college (map, minimap, 管理三館's extruded shell). */
export function turnMgmtCollege(campus: CampusData): void {
  const turnFlat = (ring: number[]): number[] => {
    const out: number[] = [];
    for (let i = 0; i < ring.length; i += 2) out.push(...mgmtTurn(ring[i]!, ring[i + 1]!));
    return out;
  };
  for (const b of campus.buildings) {
    if (!b.name || !NAMES.includes(b.name)) continue;
    b.outer = turnFlat(b.outer as number[]) as typeof b.outer;
    if (b.holes) b.holes = b.holes.map((h) => turnFlat(h as number[]) as typeof h);
  }
}
