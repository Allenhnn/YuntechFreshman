import { type Steps } from '../core/steps';
import { RAPIER } from '../physics/physics';

/**
 * Walkable grids for navigation, rasterised from the collision geometry itself, so a route only goes where
 * the player can. Each cell holds the height of the surface you stand on there (NaN: nothing to stand on);
 * two neighbouring cells connect when the step between them is one the character climbs. A wall is simply
 * a cell whose surface is too high to step onto.
 */

/** Colliders of doors and gates that open for you: routes go through them although they are shut now. */
const passable = new WeakSet<RAPIER.Collider>();
export function markNavPassable<T extends RAPIER.Collider>(c: T): T {
  passable.add(c);
  return c;
}

/** Colliders that move about with the player (the tree trunks beside you): the grids know those trees from elsewhere. */
const skipped = new WeakSet<RAPIER.Collider>();
export function markNavSkip(c: RAPIER.Collider): RAPIER.Collider {
  skipped.add(c);
  return c;
}

/** A round post standing on the ground, e.g. a tree trunk. */
export const postSolid = (x: number, z: number, r: number, h: number): NavSolid =>
  ({ poly: null, cx: x, cz: z, r, x0: x - r, z0: z - r, x1: x + r, z1: z + r, y0: 0, y1: h, tris: null, door: false });

/** One solid: its footprint (convex polygon, or a circle) and its height over any point of it. */
export interface NavSolid {
  /** Footprint corners [x, z, …] (counter- or clockwise), or null for a circle. */
  poly: number[] | null;
  cx: number;
  cz: number;
  r: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Overall bottom and top. */
  y0: number;
  y1: number;
  /** Sloped solids: triangles [ax, ay, az, bx, …] whose heights give the bottom / top at a point. */
  tris: number[] | null;
  /** A door that opens (see markNavPassable). */
  door: boolean;
}

const solidOf = (poly: number[], y0: number, y1: number, tris: number[] | null): NavSolid => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < poly.length; i += 2) { x0 = Math.min(x0, poly[i]!); x1 = Math.max(x1, poly[i]!); z0 = Math.min(z0, poly[i + 1]!); z1 = Math.max(z1, poly[i + 1]!); }
  return { poly, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, r: 0, x0, z0, x1, z1, y0, y1, tris, door: false };
};

/** Convex hull (monotone chain) of points [x, z]. */
function hull(p: [number, number][]): number[] {
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const chain = (pts: [number, number][]): [number, number][] => {
    const h: [number, number][] = [];
    for (const q of pts) {
      while (h.length > 1) {
        const a = h[h.length - 2]!, b = h[h.length - 1]!;
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 1e-9) break;
        h.pop();
      }
      h.push(q);
    }
    h.pop();
    return h;
  };
  const out = [...chain(p), ...chain([...p].reverse())];
  return (out.length ? out : p.slice(0, 1)).flat();
}

const BOX_FACES = [0, 1, 3, 0, 3, 2, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 3, 7, 1, 7, 5];

/** A convex solid from its corners [x, y, z, …] and triangle indices. */
export function convexSolid(v: ArrayLike<number>, idx: ArrayLike<number>): NavSolid {
  let y0 = Infinity, y1 = -Infinity;
  const p: [number, number][] = [];
  for (let i = 0; i < v.length; i += 3) { p.push([v[i]!, v[i + 2]!]); y0 = Math.min(y0, v[i + 1]!); y1 = Math.max(y1, v[i + 1]!); }
  const tris: number[] = [];
  for (let i = 0; i < idx.length; i++) { const k = idx[i]! * 3; tris.push(v[k]!, v[k + 1]!, v[k + 2]!); }
  return solidOf(hull(p), y0, y1, tris);
}

/** A box: centre, half extents, and its rotation as a point transform. */
export function boxSolid(half: readonly [number, number, number], place: (x: number, y: number, z: number) => [number, number, number], upright: boolean): NavSolid {
  const v: number[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) v.push(...place(sx * half[0], sy * half[1], sz * half[2]));
  const s = convexSolid(v, BOX_FACES);
  if (upright) s.tris = null;
  return s;
}

/** The triangles of a mesh, each as a solid of its own, that pass `keep`. */
export function meshSolids(v: ArrayLike<number>, idx: ArrayLike<number>, keep: (s: NavSolid) => boolean): NavSolid[] {
  const out: NavSolid[] = [];
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const a = idx[i]! * 3, b = idx[i + 1]! * 3, d = idx[i + 2]! * 3;
    const y0 = Math.min(v[a + 1]!, v[b + 1]!, v[d + 1]!);
    if (y0 > 40) continue;
    const tri = [v[a]!, v[a + 1]!, v[a + 2]!, v[b]!, v[b + 1]!, v[b + 2]!, v[d]!, v[d + 1]!, v[d + 2]!];
    const s = solidOf([tri[0]!, tri[2]!, tri[3]!, tri[5]!, tri[6]!, tri[8]!], y0, Math.max(tri[1]!, tri[4]!, tri[7]!), tri);
    if (keep(s)) out.push(s);
  }
  return out;
}

/** Every static solid in the physics world that overlaps the given window. */
export function solidsFromPhysics(world: RAPIER.World, win?: { x0: number; z0: number; x1: number; z1: number; y0: number; y1: number }, only?: (c: RAPIER.Collider) => boolean): NavSolid[] {
  const out: NavSolid[] = [];
  const T = RAPIER.ShapeType;
  const hit = (s: NavSolid): boolean => !win || (s.x1 >= win.x0 && s.x0 <= win.x1 && s.z1 >= win.z0 && s.z0 <= win.z1 && s.y1 >= win.y0 && s.y0 <= win.y1);
  world.forEachCollider((c) => {
    if (c.parent() || c.isSensor() || skipped.has(c) || (only && !only(c))) return;
    const t = c.translation(), type = c.shapeType();
    if (type === T.HeightField) return; // the flat campus ground: the grids' base height
    const q = c.rotation();
    const place = (x: number, y: number, z: number): [number, number, number] => {
      const ix = q.w * x + q.y * z - q.z * y, iy = q.w * y + q.z * x - q.x * z, iz = q.w * z + q.x * y - q.y * x, iw = -q.x * x - q.y * y - q.z * z;
      return [ix * q.w - iw * q.x - iy * q.z + iz * q.y + t.x, iy * q.w - iw * q.y - iz * q.x + ix * q.z + t.y, iz * q.w - iw * q.z - ix * q.y + iy * q.x + t.z];
    };
    if (type === T.Cuboid) {
      const h = c.halfExtents();
      if (!h) return;
      const reach = Math.hypot(h.x, h.y, h.z);
      if (win && (t.x + reach < win.x0 || t.x - reach > win.x1 || t.z + reach < win.z0 || t.z - reach > win.z1)) return;
      const s = boxSolid([h.x, h.y, h.z], place, Math.abs(q.x) + Math.abs(q.z) < 1e-4);
      s.door = passable.has(c);
      if (hit(s)) out.push(s);
      return;
    }
    if (type === T.Cylinder || type === T.Ball || type === T.Capsule || type === T.Cone) {
      const r = c.radius() ?? 0, hh = (type === T.Ball ? 0 : c.halfHeight() ?? 0) + (type === T.Ball || type === T.Capsule ? r : 0);
      if (Math.abs(q.x) + Math.abs(q.z) < 1e-3) {
        const s: NavSolid = { poly: null, cx: t.x, cz: t.z, r, x0: t.x - r, z0: t.z - r, x1: t.x + r, z1: t.z + r, y0: t.y - hh, y1: t.y + hh, tris: null, door: false };
        if (hit(s)) out.push(s);
      } else {
        const s = boxSolid([r, hh, r], place, false);
        if (hit(s)) out.push(s);
      }
      return;
    }
    const shape = c.shape as unknown as { vertices?: Float32Array; indices?: Uint32Array | null };
    if (!shape.vertices) return;
    const v = new Float32Array(shape.vertices.length);
    for (let i = 0; i < v.length; i += 3) { const p = place(shape.vertices[i]!, shape.vertices[i + 1]!, shape.vertices[i + 2]!); v[i] = p[0]; v[i + 1] = p[1]; v[i + 2] = p[2]; }
    if (type === T.TriMesh && shape.indices) {
      out.push(...meshSolids(v, shape.indices, hit));
      return;
    }
    // Convex hulls without stored faces: their whole height over the footprint.
    const s = shape.indices ? convexSolid(v, shape.indices) : convexSolid(v, []);
    if (!shape.indices) s.tris = null;
    if (hit(s)) out.push(s);
  });
  return out;
}

/** Biggest step between neighbouring cells of the campus grid (the character's autostep is 0.35 m; two treads can fall into one cell). */
const STEP = 0.38;
/** …and of a storey's fine grid: what the character climbs and no more, or routes lead over benches (0.36 m) and tables. */
export const INDOOR_STEP = 0.35;
/** How much more a step costs away from the course a walk should follow. */
const OFF_COURSE = 2.5;
/** What a step costs on each kind of ground (`NavGrid.ground`): roads first, then footpaths, then the rest. */
export const GROUND_COST = [1, 1.35, 2.2] as const;
/** Clear height needed above the floor. */
const HEADROOM = 1.25;

/** Anything whose top is under this is down in the basement. */
const BELOW = -0.5;

export class NavGrid {
  readonly w: number;
  readonly h: number;
  /** Height of the surface stood on, per cell; NaN: no floor. */
  readonly y: Float32Array;
  /**
   * Kind of ground per cell, an index into GROUND_COST: 0 road, 1 footpath, 2 anything else (lawns, plazas). Without it every
   * cell costs the same. Walks keep to the roads, cutting across the grass only where that saves a lot
   * (使用者 2026-12-22：導航以馬路主幹道為主，草地、步道為輔).
   */
  ground: Uint8Array | null = null;
  /** 1 beside a wall or a drop (walkable, but routes keep off it where they can). */
  private near: Uint8Array;
  /** Arrays of the last search with a goal, and the cells it wrote to. */
  private scratch: { g: Float32Array; prev: Int32Array; closed: Uint8Array; used: number[] } | null = null;
  /**
   * Cells in water, with the height of its surface (always below 0). What lies under it is no floor: nobody is
   * led through a pond, and a bridge is not taken for a ceiling over the bed (使用者 2026-12-24).
   */
  readonly water = new Map<number, number>();
  /**
   * Cells over a basement hall with a ceiling: what lies down there is no floor of this grid (basements have grids of their
   * own), the slab on top is (使用者 2026-12-29：聯誼的廣場導到地下室去).
   */
  readonly roofed = new Set<number>();
  /** Columns and rows changed by `stack` since `finish`: [c0, r0, c1, r1]. */
  private touched: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];

  constructor(readonly x0: number, readonly z0: number, x1: number, z1: number, readonly cell: number, base: number, readonly step = STEP) {
    this.w = Math.max(1, Math.ceil((x1 - x0) / cell));
    this.h = Math.max(1, Math.ceil((z1 - z0) / cell));
    this.y = new Float32Array(this.w * this.h).fill(base);
    this.near = new Uint8Array(0);
  }

  x(i: number): number { return this.x0 + ((i % this.w) + 0.5) * this.cell; }
  z(i: number): number { return this.z0 + (Math.floor(i / this.w) + 0.5) * this.cell; }
  at(x: number, z: number): number {
    const c = Math.floor((x - this.x0) / this.cell), r = Math.floor((z - this.z0) / this.cell);
    return c < 0 || r < 0 || c >= this.w || r >= this.h ? -1 : r * this.w + c;
  }
  /** Sets every cell whose centre is in the ring. */
  fillRing(ring: readonly number[], v: number, into: Float32Array | Uint8Array = this.y): void {
    const n = ring.length / 2;
    let z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) { z0 = Math.min(z0, ring[i * 2 + 1]!); z1 = Math.max(z1, ring[i * 2 + 1]!); }
    const xs: number[] = [];
    for (let r = Math.max(0, Math.floor((z0 - this.z0) / this.cell)); r < this.h; r++) {
      const z = this.z0 + (r + 0.5) * this.cell;
      if (z > z1) break;
      xs.length = 0;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const zi = ring[i * 2 + 1]!, zj = ring[j * 2 + 1]!;
        if (zi > z !== zj > z) xs.push(((ring[j * 2]! - ring[i * 2]!) * (z - zi)) / (zj - zi) + ring[i * 2]!);
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const a = Math.max(0, Math.ceil((xs[k]! - this.x0) / this.cell - 0.5)), b = Math.min(this.w - 1, Math.floor((xs[k + 1]! - this.x0) / this.cell - 0.5));
        for (let c = a; c <= b; c++) into[r * this.w + c] = v;
      }
    }
  }

  /** Sets every cell within `pad` of the ring's outline. */
  fillEdge(ring: readonly number[], pad: number, v: number): void {
    const n = ring.length / 2, k = this.cell;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const seg = [ring[j * 2]!, ring[j * 2 + 1]!, ring[i * 2]!, ring[i * 2 + 1]!] as const;
      const c0 = Math.max(0, Math.floor((Math.min(seg[0], seg[2]) - pad - this.x0) / k)), c1 = Math.min(this.w - 1, Math.floor((Math.max(seg[0], seg[2]) + pad - this.x0) / k));
      const r0 = Math.max(0, Math.floor((Math.min(seg[1], seg[3]) - pad - this.z0) / k)), r1 = Math.min(this.h - 1, Math.floor((Math.max(seg[1], seg[3]) + pad - this.z0) / k));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const q = r * this.w + c;
        if (nearestIn(seg, this.x(q), this.z(q))[2] <= pad) this.y[q] = v;
      }
    }
  }

  /** Stacks the solids onto the floor, lowest first; `pad` (about the body's radius) keeps routes off walls. */
  *stack(solids: readonly NavSolid[], pad: number, shut?: Uint8Array): Steps<void> {
    const { cell, w, h, y, touched: t } = this;
    let work = 0;
    for (const s of [...solids].filter((q) => !q.door).sort((a, b) => a.y0 - b.y0)) {
      const c0 = Math.max(0, Math.ceil((s.x0 - pad - this.x0) / cell - 0.5)), c1 = Math.min(w - 1, Math.floor((s.x1 + pad - this.x0) / cell - 0.5));
      const r0 = Math.max(0, Math.ceil((s.z0 - pad - this.z0) / cell - 0.5)), r1 = Math.min(h - 1, Math.floor((s.z1 + pad - this.z0) / cell - 0.5));
      if (c1 < c0 || r1 < r0) continue;
      work += 20 + (r1 - r0 + 1) * (c1 - c0 + 1);
      if (work > 3000) { work = 0; yield; }
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        if (shut?.[r * w + c]) continue;
        let x = this.x0 + (c + 0.5) * cell, z = this.z0 + (r + 0.5) * cell;
        if (!s.poly) {
          if (Math.hypot(x - s.cx, z - s.cz) > s.r + pad) continue;
        } else {
          const p = nearestIn(s.poly, x, z);
          if (p[2] > pad) continue;
          x = p[0]; z = p[1];
        }
        let lo = s.y0, hi = s.y1;
        if (s.tris) {
          const span = heightsAt(s.tris, x, z);
          if (span) [lo, hi] = span;
        }
        const i = r * w + c, cur = y[i]!;
        if (hi < 0 && hi < (this.water.get(i) ?? -Infinity)) continue;
        if (hi < BELOW && this.roofed.has(i)) continue;
        if (!Number.isNaN(cur) && !(lo <= cur + HEADROOM && hi > cur)) continue;
        y[i] = hi;
        if (c < t[0]) t[0] = c;
        if (r < t[1]) t[1] = r;
        if (c > t[2]) t[2] = c;
        if (r > t[3]) t[3] = r;
      }
    }
  }

  /** 1 on every cell more than `reach` metres from the line [x, z, …]: where a walk that should follow it costs more. */
  offCourse(line: readonly number[], reach: number): Uint8Array {
    const { w, h, cell } = this, out = new Uint8Array(w * h).fill(1);
    for (let i = 0; i + 3 < line.length; i += 2) {
      const seg = [line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!] as const;
      const c0 = Math.max(0, Math.floor((Math.min(seg[0], seg[2]) - reach - this.x0) / cell)), c1 = Math.min(w - 1, Math.floor((Math.max(seg[0], seg[2]) + reach - this.x0) / cell));
      const r0 = Math.max(0, Math.floor((Math.min(seg[1], seg[3]) - reach - this.z0) / cell)), r1 = Math.min(h - 1, Math.floor((Math.max(seg[1], seg[3]) + reach - this.z0) / cell));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const q = r * w + c;
        if (out[q] && nearestIn(seg, this.x(q), this.z(q))[2] <= reach) out[q] = 0;
      }
    }
    return out;
  }

  /** Whether `stack` changed any height since `finish`. */
  get changed(): boolean { return this.touched[2] >= 0; }

  /** Opens a way through each door that opens by itself or with E (a coarse grid may have closed its gap). */
  carve(doors: readonly NavSolid[], depth: number): void {
    for (const s of doors) {
      const p = s.poly;
      if (!s.door || !p || p.length !== 8) continue;
      let [ax, az, bx, bz, cx, cz] = p as [number, number, number, number, number, number];
      if (Math.hypot(bx - ax, bz - az) < Math.hypot(cx - bx, cz - bz)) [ax, az, bx, bz, cx, cz] = [bx, bz, cx, cz, p[6]!, p[7]!];
      const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
      const half = Math.max(0.25, len / 2 - 0.5);
      const n = Math.ceil((half * 2) / (this.cell / 2)), m = Math.ceil((depth * 2) / (this.cell / 2));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
        const a = -half + (2 * half * i) / n, b = -depth + (2 * depth * j) / m;
        const k = this.at(s.cx + ux * a - uz * b, s.cz + uz * a + ux * b);
        if (k >= 0) this.y[k] = s.y0;
      }
    }
  }

  /** Call once the heights are final (again after more `stack`s: only the part they touched is redone). */
  *finish(): Steps<void> {
    const { w, h, y, step } = this;
    const first = !this.near.length;
    if (first) this.near = new Uint8Array(w * h);
    const [x0, z0, x1, z1] = this.touched;
    this.touched = [Infinity, Infinity, -Infinity, -Infinity];
    const rs = first ? 0 : Math.max(0, z0 - 1), re = first ? h - 1 : Math.min(h - 1, z1 + 1);
    const cs = first ? 0 : Math.max(0, x0 - 1), ce = first ? w - 1 : Math.min(w - 1, x1 + 1);
    let work = 0;
    for (let r = rs; r <= re; r++) for (let c = cs; c <= ce; c++) {
      if (++work % 8192 === 0) yield;
      const i = r * w + c;
      this.near[i] = 0;
      if (Number.isNaN(y[i]!)) continue;
      for (let dr = -1; dr <= 1 && !this.near[i]; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= h || cc >= w) continue;
        if (!(Math.abs(y[rr * w + cc]! - y[i]!) <= step)) { this.near[i] = 1; break; }
      }
    }
  }

  /** Numbers the joined-up pieces of floor (0: no floor), walking straight steps only, and says which is the biggest. */
  *parts(): Steps<{ of: Uint16Array<ArrayBuffer>; main: number }> {
    const { w, h, y, step } = this, out = new Uint16Array(w * h), queue = new Int32Array(w * h);
    let n = 0, main = 0, most = 0, work = 0;
    for (let s = 0; s < out.length; s++) {
      if (s % 65536 === 0) yield;
      if (out[s] || Number.isNaN(y[s]!)) continue;
      n = Math.min(n + 1, 65535);
      let head = 0, tail = 0;
      queue[tail++] = s; out[s] = n;
      while (head < tail) {
        if (++work % 8192 === 0) yield;
        const i = queue[head++]!, c = i % w;
        const yi = y[i]!;
        for (let k = 0; k < 4; k++) {
          const j = k === 0 ? (c > 0 ? i - 1 : -1) : k === 1 ? (c < w - 1 ? i + 1 : -1) : k === 2 ? i - w : i + w;
          if (j < 0 || j >= out.length || out[j] || !(Math.abs(y[j]! - yi) <= step)) continue;
          out[j] = n; queue[tail++] = j;
        }
      }
      if (tail > most) { most = tail; main = n; }
    }
    return { of: out, main };
  }

  open(i: number, j: number): boolean { return Math.abs(this.y[i]! - this.y[j]!) <= this.step; }

  /** Cells within `reach` metres whose floor is within `dy` of height `y`, nearest first. */
  around(x: number, y: number, z: number, reach: number, dy: number): number[] {
    const out: [number, number][] = [];
    const n = Math.ceil(reach / this.cell);
    const c0 = Math.floor((x - this.x0) / this.cell), r0 = Math.floor((z - this.z0) / this.cell);
    for (let r = Math.max(0, r0 - n); r <= Math.min(this.h - 1, r0 + n); r++) for (let c = Math.max(0, c0 - n); c <= Math.min(this.w - 1, c0 + n); c++) {
      const i = r * this.w + c;
      if (!(Math.abs(this.y[i]! - y) <= dy)) continue;
      const d = Math.hypot(this.x(i) - x, this.z(i) - z);
      if (d <= reach) out.push([i, d]);
    }
    return out.sort((a, b) => a[1] - b[1]).map((p) => p[0]);
  }

  /**
   * Shortest walk from cell `from`: to cell `to` (A*), or over everything reachable when `to` is −1.
   * Cells where `stop` says so are reached but not walked on from. The field of a search with a goal is only
   * good until the next one on this grid (they share their arrays: the campus has millions of cells).
   * `off` (from `offCourse`): cells that cost more to walk.
   */
  *search(from: number, to: number, stop?: (i: number) => boolean, off?: Uint8Array | null): Steps<NavField> {
    const { w, h, y, near, cell, ground, step } = this;
    let m = to < 0 ? null : this.scratch;
    if (!m) {
      m = { g: new Float32Array(w * h).fill(Infinity), prev: new Int32Array(w * h).fill(-1), closed: new Uint8Array(w * h), used: [] };
      if (to >= 0) this.scratch = m;
      yield;
    }
    const { g, prev, closed } = m;
    // Clear up after the last search, only where it went.
    const used = m.used;
    for (const i of used) { g[i] = Infinity; prev[i] = -1; closed[i] = 0; }
    used.length = 0;
    const heap = new Heap();
    const tc = to % w, tr = Math.floor(to / w);
    const est = (i: number): number => {
      if (to < 0) return 0;
      const dx = Math.abs((i % w) - tc), dz = Math.abs(Math.floor(i / w) - tr);
      return (Math.max(dx, dz) + 0.4142 * Math.min(dx, dz)) * cell * 1.1; // a little eager: much faster, hardly longer
    };
    g[from] = 0;
    used.push(from);
    heap.push(est(from), from);
    let count = 0, best = from, bestD = Infinity;
    while (heap.size) {
      const i = heap.pop();
      if (closed[i]) continue;
      closed[i] = 1;
      if (++count % 1024 === 0) yield;
      if (to >= 0) { const d = est(i); if (d < bestD) { bestD = d; best = i; } }
      if (i === to) break;
      if (stop?.(i)) continue;
      const c = i % w, r = (i - c) / w, yi = y[i]!;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const cc = c + dc, rr = r + dr;
        if (cc < 0 || rr < 0 || cc >= w || rr >= h) continue;
        const j = rr * w + cc;
        if (closed[j] || !(Math.abs(y[j]! - yi) <= step)) continue;
        // No cutting a corner diagonally.
        if (dr && dc && (!(Math.abs(y[r * w + cc]! - yi) <= step) || !(Math.abs(y[rr * w + c]! - yi) <= step))) continue;
        const ng = g[i]! + (dr && dc ? 1.4142 : 1) * cell * (near[j] ? 2 : 1) * (off?.[j] ? OFF_COURSE : 1) * (ground ? GROUND_COST[ground[j]! as 0 | 1 | 2] : 1);
        if (ng < g[j]!) { if (g[j] === Infinity) used.push(j); g[j] = ng; prev[j] = i; heap.push(ng + est(j), j); }
      }
    }
    return { g, prev, best, count };
  }

  /** The walk found by `search` to cell `to`, corners pulled tight: [x, y, z, …]. */
  path(f: NavField, to: number, off?: Uint8Array | null): number[] {
    const cells: number[] = [];
    for (let i = to; i >= 0; i = f.prev[i]!) cells.push(i);
    cells.reverse();
    // Cells beside a wall passed so far: a straight cut may not hug walls more than the walk it replaces.
    const beside = [0];
    for (const c of cells) beside.push(beside[beside.length - 1]! + this.near[c]!);
    // Likewise no straight cut off the course the walk keeps to.
    const strays = [0];
    if (off) for (const c of cells) strays.push(strays[strays.length - 1]! + off[c]!);
    // …nor onto rougher ground than the walk went over (across the grass instead of round by the road).
    const ground = this.ground, rough: number[][] = [[0], [0]];
    if (ground) for (const c of cells) for (const k of [0, 1]) rough[k]!.push(rough[k]![rough[k]!.length - 1]! + (ground[c]! > k ? 1 : 0));
    const worst = (a: number, b: number): number => (rough[1]![b + 1]! - rough[1]![a]! > 0 ? 2 : rough[0]![b + 1]! - rough[0]![a]! > 0 ? 1 : 0);
    const cut = (a: number, b: number): boolean => this.sight(cells[a]!, cells[b]!) <= beside[b + 1]! - beside[a]!
      && (!off || strays[b + 1]! - strays[a]! > 0 || this.keeps(cells[a]!, cells[b]!, off))
      && (!ground || this.smooth(cells[a]!, cells[b]!, worst(a, b)));
    const pts = [cells[0]!];
    for (let i = 0; i < cells.length - 1;) {
      // Doubling, then backing off: the longest straight cut from i that stays clear.
      let ok = i + 1, step = 1;
      while (ok + step < cells.length && cut(i, ok + step)) { ok += step; step *= 2; }
      for (; step >= 1; step = Math.floor(step / 2)) if (ok + step < cells.length && cut(i, ok + step)) ok += step;
      pts.push(cells[ok]!);
      i = ok;
    }
    const out: number[] = [this.x(pts[0]!), this.y[pts[0]!]!, this.z(pts[0]!)];
    for (let k = 1; k < pts.length; k++) {
      // Points in between wherever the floor rises or falls (steps, ramps).
      const a = pts[k - 1]!, b = pts[k]!, ax = this.x(a), az = this.z(a), dx = this.x(b) - ax, dz = this.z(b) - az;
      const n = Math.ceil(Math.hypot(dx, dz) / this.cell);
      let last = this.y[a]!;
      for (let s = 1; s < n; s++) {
        const i = this.at(ax + (dx * s) / n, az + (dz * s) / n), yy = i >= 0 ? this.y[i]! : last;
        if (Math.abs(yy - last) > 0.02) {
          out.push(ax + (dx * (s - 1)) / n, last, az + (dz * (s - 1)) / n, ax + (dx * s) / n, yy, az + (dz * s) / n);
          last = yy;
        }
      }
      out.push(this.x(b), this.y[b]!, this.z(b));
    }
    return out;
  }

  /** Whether one can walk straight from cell a to the spot (x, z). */
  clear(a: number, x: number, z: number): boolean {
    const b = this.at(x, z);
    return b >= 0 && this.sight(a, b) < Infinity;
  }

  /** Whether a line [x, y, z, …] still stands on this grid's floor all along (parts off the grid or its floor are skipped). */
  holds(p: readonly number[]): boolean {
    for (let i = 0; i + 5 < p.length; i += 3) {
      const dx = p[i + 3]! - p[i]!, dz = p[i + 5]! - p[i + 2]!, n = Math.ceil(Math.hypot(dx, dz) / this.cell);
      for (let s = 0; s <= n; s++) {
        const t = n ? s / n : 0, k = this.at(p[i]! + dx * t, p[i + 2]! + dz * t);
        if (k >= 0 && Math.abs(this.y[k]! - (p[i + 1]! + (p[i + 4]! - p[i + 1]!) * t)) > 0.6) return false;
      }
    }
    return true;
  }

  /** Whether the straight line from cell a to cell b stays on ground no rougher than `level`. */
  private smooth(a: number, b: number, level: number): boolean {
    const g = this.ground;
    if (!g || level >= 2) return true;
    const ax = this.x(a), az = this.z(a), dx = this.x(b) - ax, dz = this.z(b) - az, n = Math.ceil(Math.hypot(dx, dz) / this.cell);
    for (let s = 1; s < n; s++) if (g[this.at(ax + (dx * s) / n, az + (dz * s) / n)]! > level) return false;
    return true;
  }

  /** Sets `into` to at most `v` on every cell within `reach` metres of the line [x, z, …]. */
  lowerAlong(line: readonly number[], reach: number, into: Uint8Array, v: number): void {
    const { w, h, cell } = this;
    for (let i = 0; i + 3 < line.length; i += 2) {
      const seg = [line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!] as const;
      const c0 = Math.max(0, Math.floor((Math.min(seg[0], seg[2]) - reach - this.x0) / cell)), c1 = Math.min(w - 1, Math.floor((Math.max(seg[0], seg[2]) + reach - this.x0) / cell));
      const r0 = Math.max(0, Math.floor((Math.min(seg[1], seg[3]) - reach - this.z0) / cell)), r1 = Math.min(h - 1, Math.floor((Math.max(seg[1], seg[3]) + reach - this.z0) / cell));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const q = r * w + c;
        if (into[q]! > v && nearestIn(seg, this.x(q), this.z(q))[2] <= reach) into[q] = v;
      }
    }
  }

  /** Whether the straight line from cell a to cell b stays on course. */
  private keeps(a: number, b: number, off: Uint8Array): boolean {
    const ax = this.x(a), az = this.z(a), dx = this.x(b) - ax, dz = this.z(b) - az, n = Math.ceil(Math.hypot(dx, dz) / this.cell);
    for (let s = 1; s < n; s++) if (off[this.at(ax + (dx * s) / n, az + (dz * s) / n)]) return false;
    return true;
  }

  /** Straight walk from cell a to cell b: how many cells beside a wall it passes, or Infinity when blocked. */
  private sight(a: number, b: number): number {
    const ax = this.x(a), az = this.z(a), dx = this.x(b) - ax, dz = this.z(b) - az;
    const n = Math.ceil(Math.hypot(dx, dz) / (this.cell * 0.4));
    let cur = a, beside = this.near[a]!;
    for (let s = 1; s <= n; s++) {
      const i = this.at(ax + (dx * s) / n, az + (dz * s) / n);
      if (i === cur) continue;
      if (i < 0 || !this.open(cur, i)) return Infinity;
      beside += this.near[i]!;
      cur = i;
    }
    return beside;
  }
}

export interface NavField {
  g: Float32Array;
  prev: Int32Array;
  /** The cell that came closest to the goal. */
  best: number;
  /** How many cells were reached. */
  count: number;
}

/** Nearest point of a convex polygon to (x, z) and its distance (0 inside). */
function nearestIn(p: readonly number[], x: number, z: number): [number, number, number] {
  const n = p.length / 2;
  let inside = n > 2, sign = 0, bx = x, bz = z, bd = Infinity;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = p[j * 2]!, az = p[j * 2 + 1]!, dx = p[i * 2]! - ax, dz = p[i * 2 + 1]! - az;
    const cr = dx * (z - az) - dz * (x - ax);
    if (Math.abs(cr) > 1e-9) { if (sign && Math.sign(cr) !== sign) inside = false; sign ||= Math.sign(cr); }
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < bd) { bd = d; bx = ax + dx * t; bz = az + dz * t; }
  }
  return inside && sign ? [x, z, 0] : [bx, bz, bd];
}

/** Lowest and highest point of the triangles over (x, z), or null off all of them. */
function heightsAt(t: readonly number[], x: number, z: number): [number, number] | null {
  let lo = Infinity, hi = -Infinity;
  const e = 1e-3;
  for (let i = 0; i < t.length; i += 9) {
    const ax = t[i]!, ay = t[i + 1]!, az = t[i + 2]!, bx = t[i + 3]!, by = t[i + 4]!, bz = t[i + 5]!, cx = t[i + 6]!, cy = t[i + 7]!, cz = t[i + 8]!;
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(det) < 1e-7) {
      // Edge-on (a wall): counts with its whole height when the point is on its line.
      if (x < Math.min(ax, bx, cx) - e || x > Math.max(ax, bx, cx) + e || z < Math.min(az, bz, cz) - e || z > Math.max(az, bz, cz) + e) continue;
      lo = Math.min(lo, ay, by, cy); hi = Math.max(hi, ay, by, cy);
      continue;
    }
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, w = 1 - u - v;
    if (u < -e || v < -e || w < -e) continue;
    const y = u * ay + v * by + w * cy;
    lo = Math.min(lo, y); hi = Math.max(hi, y);
  }
  return hi === -Infinity ? null : [lo, hi];
}

class Heap {
  private k: number[] = [];
  private v: number[] = [];
  get size(): number { return this.k.length; }
  push(key: number, val: number): void {
    const { k, v } = this;
    let i = k.length;
    k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p]! <= key) break;
      k[i] = k[p]!; v[i] = v[p]!;
      i = p;
    }
    k[i] = key; v[i] = val;
  }
  pop(): number {
    const { k, v } = this;
    const top = v[0]!, key = k.pop()!, val = v.pop()!, n = k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1]! < k[c]!) c++;
        if (k[c]! >= key) break;
        k[i] = k[c]!; v[i] = v[c]!;
        i = c;
      }
      k[i] = key; v[i] = val;
    }
    return top;
  }
}
