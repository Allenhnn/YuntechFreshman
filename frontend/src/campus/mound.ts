import type { ChunkBuild, MeshBuffers } from './campusTypes';

/**
 * 產學研大樓、應用科技大樓、棒球場這一區整塊地形隆起（使用者 2026-12-27，照街景：西側、北側是草坡，中間是平台）。
 *
 * The rest of the campus is flat at y = 0. Here the ground is a plateau MOUND_H high with straight slopes down to the four
 * roads round the block: height = min(planes of the slopes, MOUND_H), never below 0. Everything is modelled at y = 0 and
 * lifted afterwards: chunk meshes in the worker (`liftChunk`), scenery and colliders by moundScene.ts, generated interiors by
 * their storeys' heights. Triangles are cut along the creases, so paving laid on the lawn stays exactly on it.
 * No three.js here: the workers use it too.
 */
export const MOUND_H = 1.2;
/** Box round the whole block. */
export const MOUND_BOX = { x0: 226, z0: 198, x1: 444, z1: 420 } as const;

type Plane = readonly [a: number, b: number, c: number];
/** Slope along p → q (block on the right-hand side seen from above): starts `off` metres from the line, `w` metres wide. */
const slope = (px: number, pz: number, qx: number, qz: number, off: number, w: number): Plane => {
  const l = Math.hypot(qx - px, qz - pz), nx = -(qz - pz) / l, nz = (qx - px) / l, k = MOUND_H / w;
  return [nx * k, nz * k, -(nx * px + nz * pz + off) * k];
};
/** Road centrelines (the campus boundary on the east), clockwise. */
const PLANES: readonly Plane[] = [
  slope(230.32, 242.44, 428.95, 202.13, 4.6, 7.5),
  slope(428.95, 202.13, 437.17, 410.95, 0.8, 6.5),
  slope(450, 385.17, 269.72, 412.52, 4.6, 7),
  slope(262.3, 375, 230.5, 242.44, 4.3, 2.6), // the bank by the dorms is steep
];
const N = PLANES.length;
const at = (i: number, x: number, z: number): number => (i === N ? MOUND_H : PLANES[i]![0] * x + PLANES[i]![1] * z + PLANES[i]![2]);
/** The slope (or N: the plateau) that decides the height at a point. */
const facet = (x: number, z: number): number => {
  let k = N, h = MOUND_H;
  for (let i = 0; i < N; i++) { const p = at(i, x, z); if (p < h) { h = p; k = i; } }
  return k;
};

/** Height of the ground at (x, z): 0 outside the block. */
export function moundAt(x: number, z: number): number {
  if (x < MOUND_BOX.x0 || x > MOUND_BOX.x1 || z < MOUND_BOX.z0 || z > MOUND_BOX.z1) return 0;
  return Math.max(0, at(facet(x, z), x, z));
}

/** Where a convex set of points lies: wholly outside, wholly on the plateau, or neither. */
export function moundSide(pts: readonly (readonly [number, number])[]): 'out' | 'top' | 'mixed' {
  for (let i = 0; i < N; i++) if (pts.every(([x, z]) => at(i, x, z) <= 0)) return 'out';
  return pts.every(([x, z]) => facet(x, z) === N) ? 'top' : 'mixed';
}

type Numbers = Float32Array | Uint8Array | Uint8ClampedArray | Uint16Array | Int8Array | Int16Array | Uint32Array | Int32Array;
export interface LiftAttribute { array: Numbers; size: number }
export interface LiftResult { attributes: Map<string, LiftAttribute>; index: Uint32Array }

/**
 * Raises a triangle mesh onto the mound, cutting triangles where the ground bends. `m`: column-major 4 × 4 local → world
 * (upright, as everything here is); null for world coordinates. Null: nothing of it is on the mound.
 */
export function liftMesh(attributes: ReadonlyMap<string, LiftAttribute>, index: ArrayLike<number> | null, m: ArrayLike<number> | null = null): LiftResult | null {
  const pos = attributes.get('position')!, count = pos.array.length / pos.size;
  const wx = new Float64Array(count), wz = new Float64Array(count), of = new Uint8Array(count);
  let any = false;
  for (let i = 0; i < count; i++) {
    const x = pos.array[i * pos.size]!, y = pos.array[i * pos.size + 1]!, z = pos.array[i * pos.size + 2]!;
    wx[i] = m ? m[0]! * x + m[4]! * y + m[8]! * z + m[12]! : x;
    wz[i] = m ? m[2]! * x + m[6]! * y + m[10]! * z + m[14]! : z;
    of[i] = facet(wx[i]!, wz[i]!);
  }
  const n = index?.length ?? count, idx = (i: number): number => (index ? index[i]! : i);
  const names = [...attributes.keys()], src = names.map((k) => attributes.get(k)!);
  /** New vertices: weights on a triangle's corners, and the facet they are on (−1: flat ground). */
  const extra: { t: readonly [number, number, number]; w: readonly [number, number, number]; f: number }[] = [];
  const out: number[] = [];
  type W = readonly [number, number, number];
  for (let i = 0; i + 2 < n; i += 3) {
    const t = [idx(i), idx(i + 1), idx(i + 2)] as const, [a, b, c] = t;
    const P = (k: number): W => [at(k, wx[a]!, wz[a]!), at(k, wx[b]!, wz[b]!), at(k, wx[c]!, wz[c]!)];
    const same = of[a] === of[b] && of[b] === of[c];
    let whole = same && of[a] === N;
    if (!whole) for (let k = 0; k < N && !whole; k++) { const p = P(k); whole = (p[0] <= 0 && p[1] <= 0 && p[2] <= 0) || (same && of[a] === k && p[0] >= 0 && p[1] >= 0 && p[2] >= 0); }
    if (whole) { out.push(a, b, c); if (!any) any = t.some((v) => at(of[v]!, wx[v]!, wz[v]!) > 0); continue; }
    any = true;
    const all = Array.from({ length: N + 1 }, (_, k) => P(k));
    const val = (w: W, p: W): number => w[0] * p[0] + w[1] * p[1] + w[2] * p[2];
    const clip = (poly: readonly W[], keep: (w: W) => number): W[] => {
      const r: W[] = [];
      poly.forEach((p, j) => {
        const q = poly[(j + 1) % poly.length]!, d = keep(p), e = keep(q);
        if (d >= 0) r.push(p);
        if ((d > 1e-9 && e < -1e-9) || (d < -1e-9 && e > 1e-9)) { const s = d / (d - e); r.push([p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s, p[2] + (q[2] - p[2]) * s]); }
      });
      return r;
    };
    const emit = (poly: readonly W[], f: number): void => {
      if (poly.length < 3) return;
      const base = count + extra.length;
      for (const w of poly) extra.push({ t, w, f });
      for (let j = 2; j < poly.length; j++) out.push(base, base + j - 1, base + j);
    };
    for (let k = 0; k <= N; k++) {
      let poly: W[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      for (let j = 0; j <= N && poly.length; j++) if (j !== k) poly = clip(poly, (w) => val(w, all[j]!) - val(w, all[k]!));
      if (poly.length < 3) continue;
      if (k === N) { emit(poly, N); continue; }
      emit(clip(poly, (w) => val(w, all[k]!)), k);
      emit(clip(poly, (w) => -val(w, all[k]!)), -1);
    }
  }
  if (!any) return null;
  const total = count + extra.length, result = new Map<string, LiftAttribute>();
  names.forEach((name, k) => {
    const { array, size } = src[k]!, to = new (array.constructor as new (n: number) => Numbers)(total * size);
    to.set(array);
    extra.forEach(({ t, w }, e) => { for (let q = 0; q < size; q++) to[(count + e) * size + q] = array[t[0] * size + q]! * w[0] + array[t[1] * size + q]! * w[1] + array[t[2] * size + q]! * w[2]; });
    result.set(name, { array: to, size });
  });
  // Up by the ground's height; normals lean with the slope.
  const p = result.get('position')!, nrm = result.get('normal');
  const scale2 = m ? m[4]! ** 2 + m[5]! ** 2 + m[6]! ** 2 : 1; // squared length of the local up axis
  for (let i = 0; i < total; i++) {
    const e = i < count ? null : extra[i - count]!;
    const x = e ? wx[e.t[0]]! * e.w[0] + wx[e.t[1]]! * e.w[1] + wx[e.t[2]]! * e.w[2] : wx[i]!;
    const z = e ? wz[e.t[0]]! * e.w[0] + wz[e.t[1]]! * e.w[1] + wz[e.t[2]]! * e.w[2] : wz[i]!;
    const f = e ? e.f : of[i]!, h = f < 0 ? 0 : Math.max(0, at(f, x, z));
    if (h <= 0 && (f < 0 || !e)) continue;
    if (m) for (let q = 0; q < 3; q++) p.array[i * p.size + q]! += (h * [m[1]!, m[5]!, m[9]!][q]!) / scale2;
    else p.array[i * p.size + 1]! += h;
    if (!nrm || f === N || !(nrm.array instanceof Float32Array)) continue;
    const [ga, gb] = PLANES[f]!, o = i * nrm.size, v = nrm.array;
    const l = [v[o]!, v[o + 1]!, v[o + 2]!] as const;
    const g = m ? [0, 1, 2].map((r) => m[r]! * l[0] + m[r + 4]! * l[1] + m[r + 8]! * l[2]) : [...l];
    g[0] = g[0]! - ga * g[1]!; g[2] = g[2]! - gb * g[1]!;
    const s = m ? [0, 1, 2].map((r) => m[r * 4]! * g[0]! + m[r * 4 + 1]! * g[1]! + m[r * 4 + 2]! * g[2]!) : g;
    const len = Math.hypot(s[0]!, s[1]!, s[2]!) || 1;
    v[o] = s[0]! / len; v[o + 1] = s[1]! / len; v[o + 2] = s[2]! / len;
  }
  return { attributes: result, index: Uint32Array.from(out) };
}

function liftBuffers(b: MeshBuffers | null): void {
  if (!b) return;
  const list = new Map<string, LiftAttribute>([['position', { array: b.position, size: 3 }], ['normal', { array: b.normal, size: 3 }], ['uv', { array: b.uv, size: 2 }]]);
  if (b.color) list.set('color', { array: b.color, size: 3 });
  for (const e of b.extra ?? []) list.set(`extra:${e.name}`, { array: e.array, size: e.size });
  const r = liftMesh(list, b.index);
  if (!r) return;
  const get = (k: string): never => r.attributes.get(k)!.array as never;
  b.position = get('position'); b.normal = get('normal'); b.uv = get('uv'); b.index = r.index as never;
  if (b.color) b.color = get('color');
  for (const e of b.extra ?? []) e.array = get(`extra:${e.name}`);
}

/** Puts a finished campus chunk onto the mound (in place). `size`: edge of a chunk. */
export function liftChunk(c: ChunkBuild, size: number): ChunkBuild {
  const x = c.cx * size, z = c.cz * size, PAD = 60; // buildings reach over the chunk's edge
  if (x - PAD > MOUND_BOX.x1 || x + size + PAD < MOUND_BOX.x0 || z - PAD > MOUND_BOX.z1 || z + size + PAD < MOUND_BOX.z0) return c;
  for (const b of [c.facade, ...c.photoWalls.map((p) => p.mesh), c.roof, c.details, c.roads, c.walkways, c.fields, c.marks, c.glass]) liftBuffers(b);
  if (c.trees) { const t = c.trees.matrices; for (let i = 0; i < t.length; i += 16) t[i + 13]! += moundAt(t[i + 12]!, t[i + 14]!); }
  if (c.collider) {
    const r = liftMesh(new Map([['position', { array: c.collider.vertices, size: 3 }]]), c.collider.indices);
    if (r) c.collider = { vertices: r.attributes.get('position')!.array as Float32Array<ArrayBuffer>, indices: r.index as Uint32Array<ArrayBuffer> };
  }
  return c;
}
