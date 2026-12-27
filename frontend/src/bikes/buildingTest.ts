import type { CampusData, Ring } from '../campus/campusTypes';

export function pointInRing(x: number, z: number, r: Ring): boolean {
  let inside = false;
  for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) {
    const xi = r[i * 2]!, zi = r[i * 2 + 1]!, xj = r[j * 2]!, zj = r[j * 2 + 1]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Tests whether a point is inside any building footprint (bikes stay outdoors). */
export function createBuildingTest(campus: CampusData): (x: number, z: number) => boolean {
  const boxes = campus.buildings.map((b) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < b.outer.length; i += 2) {
      x0 = Math.min(x0, b.outer[i]!); x1 = Math.max(x1, b.outer[i]!);
      z0 = Math.min(z0, b.outer[i + 1]!); z1 = Math.max(z1, b.outer[i + 1]!);
    }
    return { x0, z0, x1, z1, ring: b.outer };
  });
  return (x, z) => {
    for (const b of boxes) {
      if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && pointInRing(x, z, b.ring)) return true;
    }
    return false;
  };
}
