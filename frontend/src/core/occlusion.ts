import { InstancedMesh, Vector3, type BufferGeometry, type Line, type Mesh, type Points } from 'three';

/**
 * Leaves out what stands wholly behind a building (使用者 2026-12-30：手機、平板、電腦卡頓): with your back to a wall the
 * campus behind it was drawn all the same, some 800 calls to the graphics driver for nothing.
 *
 * The buildings are stood for by boxes that fit inside them and that nobody can see through: public/data/occluders.json,
 * made and checked by `tools/bakeOccluders.ts`. Bake them again after moving, lowering or opening up a building.
 * What is inside a box itself always stays: there are windows.
 */
/** x, z of the middle, half sizes along its own axes, turn (rad), top (m). It reaches down into the ground. */
export type Occluder = readonly [x: number, z: number, hx: number, hz: number, yaw: number, top: number];

/** A building's outline (x, z, x, z, …): while you are inside it, its boxes count for nothing. */
export interface OccluderGroup { ring: readonly number[]; boxes: readonly Occluder[] }

/** Boxes looked at per frame: those that cover most of the view. */
const MOST = 12;
/** Further boxes cover too little (m). */
const REACH = 260;
/** Things must be hidden by this much (m). */
const MARGIN = 0.3;
/** …and stand this far past the box (m): it is inside the building, whose far wall may show through the windows. */
export const BEHIND = 2.5;
const BOTTOM = -60;

export interface Bounds { x: number; y: number; z: number; hx: number; hy: number; hz: number }
interface Seen { box: Bounds | null; at: Float64Array; geometry: BufferGeometry; version: number }

interface Group { ring: readonly number[]; top: number; boxes: { o: Occluder; cos: number; sin: number }[] }
let groups: Group[] = [];
export function setOccluders(list: readonly OccluderGroup[]): void {
  groups = list.map(({ ring, boxes }) => ({ ring, top: Math.max(...boxes.map((o) => o[5])), boxes: boxes.map((o) => ({ o, cos: Math.cos(o[4]), sin: Math.sin(o[4]) })) }));
}

/** In the outline, or less than half a metre from it. */
export function within(x: number, z: number, r: readonly number[]): boolean {
  let on = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const ax = r[j]!, az = r[j + 1]!, dx = r[i]! - ax, dz = r[i + 1]! - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(x - ax - t * dx, z - az - t * dz) < 0.5) return true;
    if (r[i + 1]! > z !== az > z && x < ((ax - r[i]!) * (z - r[i + 1]!)) / (az - r[i + 1]!) + r[i]!) on = !on;
  }
  return on;
}

/** Per box: planes through the camera (relative to it) that a hidden thing is inside of, and the far sides it must be past one of. */
interface Shade { size: number; cone: number[]; back: number[] }
const shades: Shade[] = [];
const spare: Shade[] = [];

const FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
/** Each edge of a box: the two faces it is between. */
const EDGES: (readonly [number, number])[] = [];
for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) if (i >> 1 !== j >> 1) EDGES.push([i, j]);

/** Call every frame, before `isHidden`. */
export function castShades(cx: number, cy: number, cz: number): void {
  while (shades.length) spare.push(shades.pop()!);
  for (const { ring, top: roof, boxes } of groups) {
    if (Math.hypot(cx - boxes[0]!.o[0], cz - boxes[0]!.o[1]) > REACH + 80 || (cy < roof + 2 && within(cx, cz, ring))) continue;
    for (const b of boxes) shade(b, cx, cy, cz);
  }
  shades.sort((a, b) => b.size - a.size);
  while (shades.length > MOST) spare.push(shades.pop()!);
}

function shade({ o, cos, sin }: Group['boxes'][number], cx: number, cy: number, cz: number): void {
  const [ox, oz, hx, hz, , top] = o, dx = cx - ox, dz = cz - oz;
  const dist = Math.hypot(dx, dz);
  if (dist > REACH) return;
  // The camera in the box's own axes; the box is made upright and centred on the origin.
  const hy = (top - BOTTOM) / 2, oy = (top + BOTTOM) / 2;
  const px = dx * cos + dz * sin, pz = -dx * sin + dz * cos, py = cy - oy;
  if (Math.abs(px) < hx + 0.6 && Math.abs(pz) < hz + 0.6 && py < hy + 0.6) return;
  const gap = Math.max(1, Math.hypot(Math.max(0, Math.abs(px) - hx), Math.max(0, Math.abs(pz) - hz)));
  const s = spare.pop() ?? { size: 0, cone: [], back: [] };
  s.size = (Math.max(hx, hz) * (top + 2)) / (gap * gap);
  s.cone.length = s.back.length = 0;
  const h = [hx, hy, hz], p = [px, py, pz];
  const front = FACES.map((f, i) => f[i >> 1]! * p[i >> 1]! > h[i >> 1]!);
  const world = (x: number, z: number): [number, number] => [x * cos - z * sin, x * sin + z * cos];
  for (const [i, j] of EDGES) {
    if (front[i] === front[j]) continue;
    const a = i >> 1, b = j >> 1; // the edge runs along the third axis
    const e = [0, 0, 0];
    e[a] = FACES[i]![a]! * h[a]! - p[a]!;
    e[b] = FACES[j]![b]! * h[b]! - p[b]!;
    // normal = (camera → edge) × (edge's direction)
    const n = [0, 0, 0];
    n[a] = e[b]!;
    n[b] = -e[a]!;
    const len = Math.hypot(n[a]!, n[b]!) || 1;
    const inside = -(n[a]! * p[a]! + n[b]! * p[b]!) >= 0 ? 1 / len : -1 / len; // the box's middle is inside
    const [nx, nz] = world(n[0]! * inside, n[2]! * inside);
    s.cone.push(nx, n[1]! * inside, nz);
  }
  for (let i = 0; i < 6; i++) {
    if (front[i] || i === 3) continue;
    const a = i >> 1, f = FACES[i]!, [nx, nz] = world(f[0], f[2]);
    s.back.push(nx, f[1], nz, h[a]! - f[a]! * p[a]! + (i === 2 ? 0 : BEHIND));
  }
  shades.push(s);
}

/** Whether all of `b` is behind one of the boxes, seen from the camera given to `castShades`. */
export function isHidden(b: Bounds, cx: number, cy: number, cz: number): boolean {
  const x = b.x - cx, y = b.y - cy, z = b.z - cz;
  next: for (const { cone, back } of shades) {
    for (let i = 0; i < cone.length; i += 3) {
      const nx = cone[i]!, ny = cone[i + 1]!, nz = cone[i + 2]!;
      if (nx * x + ny * y + nz * z - Math.abs(nx) * b.hx - Math.abs(ny) * b.hy - Math.abs(nz) * b.hz < MARGIN) continue next;
    }
    for (let i = 0; i < back.length; i += 4) {
      const nx = back[i]!, ny = back[i + 1]!, nz = back[i + 2]!;
      if (nx * x + ny * y + nz * z - Math.abs(nx) * b.hx - Math.abs(ny) * b.hy - Math.abs(nz) * b.hz >= back[i + 3]!) return true;
    }
  }
  return false;
}

const known = new WeakMap<object, Seen>();
const v = new Vector3();

/** The box (in the world) around something that stands still; null while it moves, so it is always drawn. */
export function stillBounds(o: Mesh | Line | Points): Bounds | null {
  const g = o.geometry as BufferGeometry, position = g.getAttribute('position');
  if (!position || !o.frustumCulled) return null;
  const many = o instanceof InstancedMesh ? o : null;
  const version = many ? many.instanceMatrix.version * 1e4 + many.count : ('version' in position ? position.version : 0);
  const m = o.matrixWorld.elements;
  let s = known.get(o);
  if (!s) known.set(o, (s = { box: null, at: new Float64Array(16).fill(NaN), geometry: g, version: NaN }));
  let same = s.geometry === g && s.version === version;
  for (let i = 0; i < 16 && same; i++) if (s.at[i] !== m[i]) same = false;
  if (!same) {
    s.at.set(m);
    s.geometry = g;
    s.version = version;
    s.box = null;
    return null;
  }
  if (s.box) return s.box;
  if (many) many.computeBoundingBox(); else if (!g.boundingBox) g.computeBoundingBox();
  const bb = (many ? many.boundingBox : g.boundingBox)!;
  if (bb.isEmpty()) return null;
  const c = bb.getCenter(v).applyMatrix4(o.matrixWorld), hx = (bb.max.x - bb.min.x) / 2, hy = (bb.max.y - bb.min.y) / 2, hz = (bb.max.z - bb.min.z) / 2;
  return (s.box = {
    x: c.x, y: c.y, z: c.z,
    hx: Math.abs(m[0]!) * hx + Math.abs(m[4]!) * hy + Math.abs(m[8]!) * hz,
    hy: Math.abs(m[1]!) * hx + Math.abs(m[5]!) * hy + Math.abs(m[9]!) * hz,
    hz: Math.abs(m[2]!) * hx + Math.abs(m[6]!) * hy + Math.abs(m[10]!) * hz,
  });
}
