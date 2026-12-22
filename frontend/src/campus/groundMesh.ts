import { BufferAttribute, BufferGeometry, Shape, ShapeGeometry, Vector2 } from 'three';

/** Flat ground pieces laid by hand (設計學院前道路、龍潭路口): bands between two lines, polygons, and the 60 cm slab texture. */
export type P = readonly [number, number];

/** Surface between two lines of equal length: `a` at height ya, `b` at yb. UVs are metres / `tile`, u across and v along. */
export function band(a: readonly P[], b: readonly P[], ya: number, yb: number, tile = 1): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let run = 0;
  a.forEach((p, i) => {
    const q = b[i]!;
    if (i) run += Math.hypot((p[0] + q[0] - a[i - 1]![0] - b[i - 1]![0]) / 2, (p[1] + q[1] - a[i - 1]![1] - b[i - 1]![1]) / 2);
    pos.push(p[0], ya, p[1], q[0], yb, q[1]);
    uv.push(0, run / tile, Math.max(0.01, Math.hypot(q[0] - p[0], q[1] - p[1])) / tile, run / tile);
    if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  });
  // Tops face up, whichever side the second line lies on.
  const n = pos.length, ux = pos[n - 6]! - pos[0]!, uz = pos[n - 4]! - pos[2]!, wx = pos[3]! - pos[0]!, wz = pos[5]! - pos[2]!;
  if (uz * wx - ux * wz > 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2]!, idx[i + 1]!];
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Flat polygon, UVs in world metres / `tile`. */
export function poly(ring: readonly P[], y: number, tile: number): BufferGeometry {
  const g = new ShapeGeometry(new Shape(ring.map(([x, z]) => new Vector2(x, -z)))).rotateX(-Math.PI / 2).translate(0, y, 0);
  const p = g.attributes.position!, uv = g.attributes.uv!;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / tile, p.getZ(i) / tile);
  return g;
}

/** Repeatable random number 0…1. */
export const rnd = (i: number): number => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
export function grain(g: CanvasRenderingContext2D, base: string, n: number): void {
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.10)' : 'rgba(60,56,48,0.10)'; g.fillRect(rnd(i) * 256, rnd(i + 5000) * 256, 2, 2); }
}
/** Grey 60 cm slabs, 2 × 2 per 256 px. */
export function slabPaint(g: CanvasRenderingContext2D): void {
  grain(g, '#a9aaa7', 1800);
  for (let i = 0; i < 4; i++) { g.fillStyle = `rgba(${i % 3 ? 255 : 40},${i % 3 ? 255 : 40},${i % 3 ? 250 : 40},${0.05 + i * 0.015})`; g.fillRect((i % 2) * 128, (i >> 1) * 128, 128, 128); }
  g.fillStyle = 'rgba(58,56,50,0.75)';
  for (const k of [0, 128]) { g.fillRect(k, 0, 3, 256); g.fillRect(0, k, 256, 3); }
}
