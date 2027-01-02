import { GeoBuilder } from '../campus/chunkBuilder';
import type { MeshBuffers } from '../campus/campusTypes';
import type { BuildingSource, FloorPlan, OpeningKind, Rect, Space, Stair } from './buildingTypes';
import { CELL, OUTSIDE, applyOpenings, boundarySegments, isWalkable, rasterize, rectsByRegion, regionRects, type FloorGrid, type Segment } from './floorGrid';
import { layoutFurniture, type FurnitureItem, type KeepOut } from './furniture';

/**
 * Builds render buffers and collider boxes for a hand-built building in plan-local coordinates
 * (x = plan X, y = up, z = plan Y). The caller places the result with the plan → world transform.
 *
 * Split in two so the interior can be streamed: `exterior` (facades, roofs, upper-floor shells,
 * above-grade exterior walls) is always present; `interior` (partitions, floors, ceilings, slabs,
 * railings, stairs, basement) only near the player.
 */
export { WALL_T } from './wallConst';
import { WALL_T } from './wallConst';
export const DOOR_H = 2.4;
const RAIL_H = 1.1;
const FLOOR_Y = 0.08; // above campus walkway ribbons (0.06)
const SLAB_T = 0.3;
const BAY = 3.6;
/** Clerestory strip, above the floor (m). */
const CLERESTORY: readonly [number, number] = [2.3, 2.9];
/** Real glazing in exterior walls (style.windows): where the facade shader paints its window band. */
const WINDOW: readonly [number, number] = [1.15, 2.66];
const MULLION = 0.12;
const PIER = 0.25; // solid wall kept at each end of a corridor clerestory strip
/** highWindows: the small high window row (m above the floor), pane pitch along the wall and post width. */
const HIGH_WIN: readonly [number, number] = [2.15, 2.8];
const HIGH_PITCH = 0.85;
const HIGH_POST = 0.16;

export interface ColliderBox {
  /** Centre and half extents in plan-local axes. */
  c: [number, number, number];
  h: [number, number, number];
  /** Optional tilt (ramps) about a local horizontal axis, applied before the building rotation. */
  tilt?: { axis: 'x' | 'z'; angle: number };
}

export interface DoorPanel {
  /** closed / elevator: a fixed leaf; swing: an animated hinged door (classrooms). */
  kind: 'closed' | 'elevator' | 'swing';
  axis: 'h' | 'v';
  at: number;
  from: number;
  to: number;
  base: number;
  label?: string;
  /** swing: the side (−1 / +1, as in sidePoint) the door opens into. */
  room?: -1 | 1;
  /** swing: a lab door that stays shut. */
  locked?: boolean;
  /** swing: id of the room it opens into (MA214). */
  roomId?: string;
  glazed?: boolean;
  /** swing: two leaves meeting in the middle, thin single glass (管一 2F 資管系辦前的雙開玻璃門). */
  pair?: boolean;
  doubleLeaf?: boolean;
  /** swing: finish of the leaf (Opening.leaf) instead of the building's usual door. */
  leaf?: 'white' | 'glass' | 'dark';
}

export interface PlateSpot {
  /** Plate centre (plan-local) and outward normal. */
  p: [number, number, number];
  n: [number, number];
  code?: string;
  text: string;
}

/** A doorway in a stair curtain: standing at `at`, the player can be moved to `to` on another floor. */
export interface StairPortal {
  /** Plan x, elevation, plan y. */
  at: [number, number, number];
  to: [number, number, number];
  /** Plan direction the player faces on arrival (away from the curtain). */
  facing: [number, number];
  up: boolean;
  /** Level arrived at. */
  level: string;
  /** More spots on the same floor it can be used from: under the flights, where one can walk in beside them. */
  also?: [number, number][];
}

export interface BuildingPart {
  facade: MeshBuffers | null;
  paint: MeshBuffers | null;
  standardPaint: MeshBuffers | null;
  standardFloor: MeshBuffers | null;
  roof: MeshBuffers | null;
  floor: MeshBuffers | null;
  ceiling: MeshBuffers | null;
  glass: MeshBuffers | null;
  /** Black stair curtains. */
  curtain: MeshBuffers | null;
  /** Plain light-grey exterior concrete (highWindows walls). */
  concrete: MeshBuffers | null;
  /** Opaque dark window pane seen from outside (highWindows: no view into the classrooms). */
  darkGlass: MeshBuffers | null;
  colliders: ColliderBox[];
}

export interface LevelMeshes {
  id: string;
  base: number;
  part: BuildingPart;
  doors: DoorPanel[];
  plates: PlateSpot[];
  furniture: FurnitureItem[];
  /** Kept apart from `part.colliders` so the camera can ignore furniture. */
  furnitureColliders: ColliderBox[];
}

export interface BuildingMeshes {
  exterior: BuildingPart;
  /** Interior per modelled level, so floors can be shown / hidden independently. */
  levels: LevelMeshes[];
  /** Stair curtains and floor landings (visible with the interior regardless of level). */
  stairs: BuildingPart;
  portals: StairPortal[];
  /** Plan-local footprint rects of the ground floor (tree exclusion, minimap). */
  footprint: Rect[];
}

class PartBuilder {
  readonly facade = new GeoBuilder();
  readonly paint = new GeoBuilder();
  readonly standardPaint = new GeoBuilder();
  readonly standardFloor = new GeoBuilder();
  readonly roof = new GeoBuilder();
  readonly floor = new GeoBuilder();
  readonly ceiling = new GeoBuilder();
  readonly glass = new GeoBuilder();
  readonly curtain = new GeoBuilder();
  readonly concrete = new GeoBuilder();
  readonly darkGlass = new GeoBuilder();
  readonly colliders: ColliderBox[] = [];

  build(): BuildingPart {
    return {
      facade: this.facade.build(),
      paint: this.paint.build(),
      standardPaint: this.standardPaint.build(),
      standardFloor: this.standardFloor.build(),
      roof: this.roof.build(),
      floor: this.floor.build(),
      ceiling: this.ceiling.build(),
      glass: this.glass.build(),
      curtain: this.curtain.build(),
      concrete: this.concrete.build(),
      darkGlass: this.darkGlass.build(),
      colliders: this.colliders,
    };
  }
}

type V3 = [number, number, number];
const TINT: V3 = [0.78, 0.7, 0.6]; // warm tile facade, linear

/** Quad with explicit corners; winding is fixed up so the face points along `n`. */
function quad(g: GeoBuilder, p: V3[], n: V3, uv: [number, number][], tint?: V3): void {
  const [a, b, c] = p as [V3, V3, V3];
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const cx = e1[1]! * e2[2]! - e1[2]! * e2[1]!, cy = e1[2]! * e2[0]! - e1[0]! * e2[2]!, cz = e1[0]! * e2[1]! - e1[1]! * e2[0]!;
  const flip = cx * n[0] + cy * n[1] + cz * n[2] < 0;
  const idx = p.map((v, i) => g.vertex(v[0], v[1], v[2], n[0], n[1], n[2], uv[i]![0], uv[i]![1], tint));
  const [i0, i1, i2, i3] = idx as [number, number, number, number];
  if (flip) {
    g.tri(i0, i2, i1);
    g.tri(i0, i3, i2);
  } else {
    g.tri(i0, i1, i2);
    g.tri(i0, i2, i3);
  }
}

function horizontal(g: GeoBuilder, [x0, z0, x1, z1]: Rect, y: number, up: boolean, uvScale: number): void {
  quad(g, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, up ? 1 : -1, 0], [[x0 / uvScale, z0 / uvScale], [x1 / uvScale, z0 / uvScale], [x1 / uvScale, z1 / uvScale], [x0 / uvScale, z1 / uvScale]]);
}

/** One face of a wall piece, offset from the boundary line toward `side` (−1 = a side, +1 = b side). */
function wallFace(g: GeoBuilder, s: Pick<Segment, 'axis' | 'at'>, from: number, to: number, y0: number, y1: number, side: -1 | 1, facade: boolean, floorH: number, vBase = 0): void {
  const off = (side * WALL_T) / 2;
  const len = to - from;
  const u0 = facade ? 0 : from / 2, u1 = facade ? Math.max(1, Math.round(len / BAY)) : to / 2;
  // Paint: 2 m per texture repeat, measured from this storey's floor so dados and skirtings line up on every level.
  const v0 = facade ? y0 / floorH : (y0 - vBase) / 2, v1 = facade ? y1 / floorH : (y1 - vBase) / 2;
  const uv: [number, number][] = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  const tint = facade ? TINT : undefined;
  if (s.axis === 'h') {
    const z = s.at + off;
    quad(g, [[from, y0, z], [to, y0, z], [to, y1, z], [from, y1, z]], [0, 0, side], uv, tint);
  } else {
    const x = s.at + off;
    quad(g, [[x, y0, from], [x, y0, to], [x, y1, to], [x, y1, from]], [side, 0, 0], uv, tint);
  }
}

function wallBox(s: Pick<Segment, 'axis' | 'at'>, from: number, to: number, y0: number, y1: number, t = WALL_T): ColliderBox {
  const mid = (from + to) / 2, half = (to - from) / 2;
  return s.axis === 'h'
    ? { c: [mid, (y0 + y1) / 2, s.at], h: [half, (y1 - y0) / 2, t / 2] }
    : { c: [s.at, (y0 + y1) / 2, mid], h: [t / 2, (y1 - y0) / 2, half] };
}

function slabBox([x0, z0, x1, z1]: Rect, top: number, t = SLAB_T): ColliderBox {
  return { c: [(x0 + x1) / 2, top - t / 2, (z0 + z1) / 2], h: [(x1 - x0) / 2, t / 2, (z1 - z0) / 2] };
}

/** Glass on the wall's centre line (no offset), facing `side`. */
function midPane(g: GeoBuilder, s: Segment, from: number, to: number, y0: number, y1: number, side: -1 | 1): void {
  const pts: V3[] = s.axis === 'h'
    ? [[from, y0, s.at], [to, y0, s.at], [to, y1, s.at], [from, y1, s.at]]
    : [[s.at, y0, from], [s.at, y0, to], [s.at, y1, to], [s.at, y1, from]];
  quad(g, pts, s.axis === 'h' ? [0, 0, side] : [side, 0, 0], [[from / 2, y0 / 2], [to / 2, y0 / 2], [to / 2, y1 / 2], [from / 2, y1 / 2]]);
}

/** A face across the wall's thickness at `along` (a door jamb or a glazed strip's end), facing `dir` along the wall. */
function jamb(g: GeoBuilder, s: Segment, along: number, dir: 1 | -1, y0: number, y1: number): void {
  const t = WALL_T / 2;
  const pts: V3[] = s.axis === 'h'
    ? [[along, y0, s.at - t], [along, y0, s.at + t], [along, y1, s.at + t], [along, y1, s.at - t]]
    : [[s.at - t, y0, along], [s.at + t, y0, along], [s.at + t, y1, along], [s.at - t, y1, along]];
  const n: V3 = s.axis === 'h' ? [dir, 0, 0] : [0, 0, dir];
  quad(g, pts, n, [[0, y0 / 2], [WALL_T / 2, y0 / 2], [WALL_T / 2, y1 / 2], [0, y1 / 2]]);
}

/** A solid box (all six faces) in plan coordinates: x0..x1, z0..z1, y0..y1. */
function solidBox(g: GeoBuilder, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number): void {
  const uv: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  quad(g, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], uv);
  quad(g, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], uv);
  quad(g, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], uv);
  quad(g, [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], uv);
  horizontal(g, [x0, z0, x1, z1], y1, true, 2);
  horizontal(g, [x0, z0, x1, z1], y0, false, 2);
}

function capTop(g: GeoBuilder, s: Segment, from: number, to: number, y: number): void {
  const t = WALL_T / 2;
  const r: Rect = s.axis === 'h' ? [from, s.at - t, to, s.at + t] : [s.at - t, from, s.at + t, to];
  horizontal(g, r, y, true, 2);
}

interface ModelledLevel {
  id: string;
  plan: FloorPlan;
  grid: FloorGrid;
  base: number;
}

const cellAt = (g: FloorGrid, x: number, y: number): number => {
  const c = Math.floor((x - g.x0) / CELL), r = Math.floor((y - g.y0) / CELL);
  return c < 0 || r < 0 || c >= g.w || r >= g.h ? OUTSIDE : g.ids[r * g.w + c]!;
};

/** Points 0.15 m to either side of a boundary line, for probing what lies across it on another level. */
function sidePoint(s: Segment, along: number, side: -1 | 1): [number, number] {
  return s.axis === 'h' ? [along, s.at + side * 0.15] : [s.at + side * 0.15, along];
}

function buildModelledFloor(
  lvl: ModelledLevel,
  below: ModelledLevel | undefined,
  above: ModelledLevel | undefined,
  ext: PartBuilder,
  int: PartBuilder,
  doors: DoorPanel[],
  plates: PlateSpot[],
  floorH: number,
  reach = 0,
  clerestory = false,
  windows = false,
  standardRoomPaint = false,
): void {
  const { plan, grid, base } = lvl;
  const underground = base < 0;
  const { pieces } = applyOpenings(boundarySegments(grid), plan.openings);
  const ends = new Set<string>();
  for (const p of pieces) ends.add(`${p.axis}:${p.at.toFixed(2)}:${p.from.toFixed(2)}`), ends.add(`${p.axis}:${p.at.toFixed(2)}:${p.to.toFixed(2)}e`);
  const space = (id: number): Space | undefined => (id === OUTSIDE ? undefined : plan.spaces[id]);
  /** True when [a, b] along piece p lies on one of the stretches in `list`. */
  const onStretch = (list: { a: [number, number]; b: [number, number] }[] | undefined, p: Segment, a: number, b: number): boolean => (list ?? []).some((w) => {
    const h = Math.abs(w.a[1] - w.b[1]) < 1e-3;
    if ((p.axis === 'h') !== h) return false;
    const at = h ? w.a[1] : w.a[0];
    const lo = h ? Math.min(w.a[0], w.b[0]) : Math.min(w.a[1], w.b[1]), hi = h ? Math.max(w.a[0], w.b[0]) : Math.max(w.a[1], w.b[1]);
    return Math.abs(at - p.at) < 0.06 && (a + b) / 2 > lo && (a + b) / 2 < hi;
  });
  const blank = (p: Segment, a: number, b: number): boolean => onStretch(plan.blankWalls, p, a, b);
  const glassWall = (p: Segment, a: number, b: number): boolean => onStretch(plan.glassWalls, p, a, b);
  const twoRowWall = (p: Segment, a: number, b: number): boolean => onStretch(plan.twoRowWindows, p, a, b);
  /** A glass screen marked with `top` is glazed only up to that height, plain wall above (管一 2F 資管系辦前的玻璃門). */
  const glassTop = (p: Segment, a: number, b: number): number | undefined =>
    (plan.glassWalls ?? []).find((w) => onStretch([w], p, a, b))?.top;
  const handBuiltGlass = (p: Segment): boolean => onStretch(plan.glassWalls?.filter((w) => w.handBuilt), p, p.from, p.to);
  const plainWall = (p: Segment, a: number, b: number): boolean => onStretch(plan.plainWalls, p, a, b);
  const highWall = (p: Segment, a: number, b: number): boolean => onStretch(plan.highWindows, p, a, b);
  const darkWall = (p: Segment, a: number, b: number): boolean => onStretch(plan.darkWindows, p, a, b);

  // What lies on the same line just past each piece end (wall or opening), for capping wall ends beside wide openings.
  const kindOf = (q: Segment & { opening?: OpeningKind }): OpeningKind | 'wall' => {
    const qa = space(q.a), qb = space(q.b);
    return q.opening ?? (qa?.group && qa.group === qb?.group && !glassWall(q, q.from, q.to) ? 'open' : 'wall');
  };
  const endKind = new Map<string, OpeningKind | 'wall'>();
  for (const q of pieces) {
    endKind.set(`${q.axis}:${q.at.toFixed(2)}:${q.to.toFixed(2)}e`, kindOf(q));
    endKind.set(`${q.axis}:${q.at.toFixed(2)}:${q.from.toFixed(2)}`, kindOf(q));
  }

  for (const p of pieces) {
    const A = space(p.a), B = space(p.b);
    // Spaces in one group are a single room split only to vary the ceiling: no wall, just the step above.
    // …unless the plan puts a glass screen there (管一 2F 資管系辦前：交誼區和空橋走廊之間的玻璃門).
    const sameGroup = !!A?.group && A.group === B?.group && !glassWall(p, p.from, p.to);
    const kind: OpeningKind | undefined = p.opening ?? (sameGroup ? 'open' : undefined);

    // A hand-built header (管理二館 lobby wave) replaces the generated one over this space's open edges (使用者 2026-12-07：白色柱子透出來).
    if (kind === 'open' && (A?.customHeader || B?.customHeader)) continue;

    // Mezzanine edge: the "outside" across the boundary is a double-height space on the floor below.
    if ((!A || !B) && below && !kind) {
      const outSide: -1 | 1 = !A ? -1 : 1;
      const [qx, qy] = sidePoint(p, (p.from + p.to) / 2, outSide);
      const under = below.plan.spaces[cellAt(below.grid, qx, qy)];
      if (under && below.base + under.ceiling > base + 0.5) {
        for (const side of [-1, 1] as const) wallFace(int.glass, p, p.from, p.to, base, base + RAIL_H, side, false, floorH);
        capTop(int.paint, p, p.from, p.to, base + RAIL_H);
        int.colliders.push(wallBox(p, p.from, p.to, base, base + RAIL_H));
        continue;
      }
    }

    const exterior = (!A || !B) && !underground;
    const part = exterior ? ext : int;
    const top = !A || !B ? plan.bandTop : Math.max(A?.ceiling ?? 0, B?.ceiling ?? 0);

    // A void with a hand-built parapet: nothing toward circulation, a plain wall toward rooms.
    const custom = (A?.kind === 'void' && A.customEdge) || (B?.kind === 'void' && B.customEdge);
    const other = A?.kind === 'void' ? B : A;
    if (custom && !kind && other && other.kind !== 'room' && other.kind !== 'toilet') continue;
    // Railing between a walkable space and a void.
    const voidEdge = !custom && ((A?.kind === 'void' && isWalkable(B)) || (B?.kind === 'void' && isWalkable(A)));
    if (voidEdge && !kind) {
      for (const side of [-1, 1] as const) wallFace(part.glass, p, p.from, p.to, base, base + RAIL_H, side, false, floorH);
      capTop(part.paint, p, p.from, p.to, base + RAIL_H);
      part.colliders.push(wallBox(p, p.from, p.to, base, base + RAIL_H));
      continue;
    }
    if (voidEdge && kind === 'open') continue; // stair landing into the void
    // Railing into a stairwell: glass to waist height, but nobody climbs over it. The 管理學院 buildings have no glass, so
    // nothing is drawn there (a cap alone hung in the air across the stairs); mgmtFeatures.ts builds 樓梯 B's low walls.
    if (kind === 'rail') {
      if (stairGlass) {
        for (const side of [-1, 1] as const) wallFace(part.glass, p, p.from, p.to, base, base + RAIL_H, side, false, floorH);
        capTop(part.paint, p, p.from, p.to, base + RAIL_H);
      }
      part.colliders.push(wallBox(p, p.from, p.to, base, base + top));
      continue;
    }

    // Extend plain walls by half a thickness at free ends so corners close without gaps.
    // Also where the line carries on as an open edge between two circulation spaces (管理一館 1F：教室牆角對著
    //迴廊與凸出的穿堂交界，牆端沒封、看得到教室裡面): reach over the corner and cap the end.
    let from = p.from, to = p.to;
    const caps: [number, -1 | 1][] = [];
    if (!kind) {
      const key = `${p.axis}:${p.at.toFixed(2)}:`;
      const fk = endKind.get(`${key}${p.from.toFixed(2)}e`), tk = endKind.get(`${key}${p.to.toFixed(2)}`);
      if (!fk || fk === 'open') from -= WALL_T / 2;
      if (!tk || tk === 'open') to += WALL_T / 2;
      if (fk === 'open') caps.push([from, -1]);
      if (tk === 'open') caps.push([to, 1]);
    }

    // Generated interiors stop short of the shell wall: partitions that end at the plan edge reach on to it.
    if (!kind && A && B && reach > 0) {
      const openEnd = (along: number): boolean => {
        const [ax, ay] = sidePoint(p, along, -1), [bx, by] = sidePoint(p, along, 1);
        return cellAt(grid, ax, ay) === OUTSIDE && cellAt(grid, bx, by) === OUTSIDE;
      };
      if (openEnd(p.from - 0.25)) from = p.from - reach;
      if (openEnd(p.to + 0.25)) to = p.to + reach;
    }

    let y0 = base;
    if (kind === 'open') y0 = base + Math.min(A?.ceiling ?? top, B?.ceiling ?? top);
    else if (kind === 'door' || kind === 'exit') y0 = base + DOOR_H;
    if (kind === 'closed' || kind === 'elevator') {
      doors.push({ kind, axis: p.axis, at: p.at, from: p.from, to: p.to, base, ...(p.label ? { label: p.label } : {}) });
      y0 = base + DOOR_H;
      part.colliders.push(wallBox(p, from, to, base, base + DOOR_H, 0.12)); // the door leaf itself blocks
    }
    // Door reveals: walls are two faces with no end caps, so a doorway showed the hollow inside the wall and the thin
    // leaf floated in a slot (使用者 2026-12-07 管理二館教室門跟牆不契合). Line both jambs and the head across the full
    // wall thickness so the opening reads as a solid, thick wall with the door set in it.
    // A door in a low glass screen is just more glass doors (no white jambs / head): 管一 2F 資管系辦前（使用者：單純一整面玻璃門）.
    if (handBuiltGlass(p)) {
      if (y0 < base + top) part.colliders.push(wallBox(p, from, to, y0, base + top));
      continue;
    }
    const glassDoor = kind === 'door' && glassWall(p, p.from, p.to) && glassTop(p, p.from, p.to) !== undefined;
    if ((kind === 'door' || kind === 'exit') && !glassDoor) {
      const t = WALL_T / 2, h1 = base + DOOR_H;
      for (const [at, dir] of [[p.from, 1], [p.to, -1]] as const) jamb(part.paint, p, at, dir, base, h1);
      const head: Rect = p.axis === 'h' ? [p.from, p.at - t, p.to, p.at + t] : [p.at - t, p.from, p.at + t, p.to];
      horizontal(part.paint, head, h1, false, 2);
    }
    // A wide opening ends against a wall on the same line: close that wall's end up to the opening's head, so a short
    // stretch left between two openings reads as a solid column (使用者 2026-12-07 管理二館穿堂：柱子少了一面).
    if (kind === 'open' && p.opening === 'open' && y0 > base + 0.5) {
      const key = `${p.axis}:${p.at.toFixed(2)}:`;
      if (endKind.get(`${key}${p.from.toFixed(2)}e`) === 'wall') jamb(part.paint, p, p.from, 1, base, y0);
      if (endKind.get(`${key}${p.to.toFixed(2)}`) === 'wall') jamb(part.paint, p, p.to, -1, base, y0);
    }
    // Every room door gets a hinged leaf (E opens it, swinging into the room); labs stay locked.
    const isRoom = (s?: Space): boolean => s?.kind === 'room' || !!s?.doorLeaves;
    if (kind === 'door' && (isRoom(A) || isRoom(B))) {
      const aIn = A?.kind === 'room' || (isRoom(A) && B?.kind !== 'room'); // a real room wins over a walled corridor
      const room = aIn ? A! : B!;
      doors.push({ kind: 'swing', glazed: !!room.glazedDoor, doubleLeaf: room.doubleLeaf || p.leaf === 'dark', axis: p.axis, at: p.at, from: p.from, to: p.to, base, room: aIn ? -1 : 1, roomId: room.code ?? room.id, ...(p.leaf ? { leaf: p.leaf } : {}), ...(room.name.includes('實驗室') ? { locked: true } : {}) });
    }

    // Walls stop under a mezzanine floor that passes over them (checked per ~1 m so partial overlaps split).
    const steps = Math.max(1, Math.ceil((to - from) / 1));
    for (let k = 0; k < steps; k++) {
      const a = from + ((to - from) * k) / steps, b = from + ((to - from) * (k + 1)) / steps;
      let y1 = base + top;
      // Beside a double-height space a wall only rises to the storey above (which has its own edge).
      if (((A?.ceiling ?? 0) > plan.bandTop + 0.05) !== ((B?.ceiling ?? 0) > plan.bandTop + 0.05)) y1 = Math.min(y1, base + plan.bandTop - 0.02);
      if (above && above.base < y1) {
        const mid = (a + b) / 2;
        const [ax, ay] = sidePoint(p, mid, -1), [bx, by] = sidePoint(p, mid, 1);
        if (cellAt(above.grid, ax, ay) !== OUTSIDE || cellAt(above.grid, bx, by) !== OUTSIDE) y1 = above.base - 0.02;
      }
      if (y1 - y0 <= 0.01) continue;
      for (const [at, dir] of caps) if ((dir < 0 && k === 0) || (dir > 0 && k === steps - 1)) jamb(part.paint, p, at, dir, y0, y1);
      // parapetWalls: open to the air over a mosaic parapet with a steel rail on top, a beam under the ceiling
      // (管一 2F 玻璃門外的走廊，使用者照片).
      if (exterior && !kind && y0 <= base + 0.01 && onStretch(plan.parapetWalls, p, a, b)) {
        const out: -1 | 1 = !A ? -1 : 1, ph = base + 0.95, beam = base + 2.9;
        wallFace(part.paint, p, a, b, y0, ph, (-out) as -1 | 1, false, floorH, base);
        wallFace(part.concrete, p, a, b, y0, ph, out, false, floorH, base);
        capTop(part.paint, p, a, b, ph);
        if (y1 > beam) {
          wallFace(part.paint, p, a, b, beam, y1, (-out) as -1 | 1, false, floorH, base);
          wallFace(part.concrete, p, a, b, beam, y1, out, false, floorH, base);
          horizontal(part.paint, p.axis === 'h' ? [a, p.at - WALL_T / 2, b, p.at + WALL_T / 2] : [p.at - WALL_T / 2, a, p.at + WALL_T / 2, b], beam, false, 2);
          capTop(part.roof, p, a, b, y1);
        }
        const rail = (s0: number, s1: number, r0: number, r1: number, d: number): void => {
          if (p.axis === 'h') solidBox(part.curtain, s0, p.at - d / 2, s1, p.at + d / 2, r0, r1);
          else solidBox(part.curtain, p.at - d / 2, s0, p.at + d / 2, s1, r0, r1);
        };
        rail(a, b, base + 1.08, base + 1.12, 0.05);
        rail((a + b) / 2 - 0.02, (a + b) / 2 + 0.02, ph, base + 1.08, 0.03);
        part.colliders.push(wallBox(p, a, b, y0, base + 1.3));
        if (y1 > beam) part.colliders.push(wallBox(p, a, b, beam, y1));
        continue;
      }
      // Clerestory: a high glazed strip where a room meets a corridor (the wall stays solid for collision).
      const corridorSide = (s?: Space): boolean => s?.kind === 'corridor' || s?.kind === 'lobby';
      const roomSide = (s?: Space): boolean => s?.kind === 'room' && !s.solidWalls;
      // blankWalls also keep an inside room/corridor wall solid (no clerestory) — 管理二館 MB105/MB106 toward the lobby corridor.
      // Short pieces (whole wall stretch under 1.2 m, e.g. between two classrooms' neighbouring doors) stay solid: no slit of glass (使用者 2026-12-07：小窗戶換成牆壁).
      const strip = clerestory && !kind && A && B && !blank(p, a, b) && ((roomSide(A) && corridorSide(B)) || (roomSide(B) && corridorSide(A)))
        && y0 <= base + 0.01 && y1 >= base + CLERESTORY[1] + 0.1 && to - from >= 1.2;
      // Windows: an exterior wall of a room or corridor is glazed where the facade paints its windows.
      const inside = A ?? B;
      const pane = windows && exterior && !kind && !blank(p, a, b) && !plainWall(p, a, b) && (roomSide(inside) || corridorSide(inside) || (!!inside && darkWall(p, a, b)))
        && y0 <= base + 0.01 && y1 >= base + WINDOW[1] + 0.1 && b - a > 0.5;
      // Floor-to-ceiling glazing in black frames: posts every ~1 m and a transom at door height.
      // An exit set in a glass screen keeps the screen above its head too (管理二館 南側入口: the doors sit in a two-storey glass front).
      const gTop = glassWall(p, a, b) ? glassTop(p, a, b) : undefined;
      if (((!kind && y0 <= base + 0.01) || kind === 'exit' || kind === 'door') && glassWall(p, a, b)) { // a door in a full-height glass screen keeps the glass above it
        // (exterior screens, or an inside wall glazed from the photos: 學生餐廳 國際事務處)
        // With `top`: glass doors only, black frames with a mid rail, plain wall above (管一 2F 資管系辦前，使用者照片).
        const g1 = gTop !== undefined ? Math.min(y1, base + gTop) : y1;
        if (gTop !== undefined) { // the doors themselves are built once per screen below (single pane, three double doors)
          for (const side of [-1, 1] as const) wallFace(part.paint, p, a, b, g1, y1, side, false, floorH, base);
          horizontal(part.paint, p.axis === 'h' ? [a, p.at - WALL_T / 2, b, p.at + WALL_T / 2] : [p.at - WALL_T / 2, a, p.at + WALL_T / 2, b], g1, false, 2);
          capTop(part.roof, p, a, b, y1);
          if (y1 > g1 + 0.01) part.colliders.push(wallBox(p, a, b, g1, y1));
          continue;
        }
        for (const side of [-1, 1] as const) wallFace(part.glass, p, a + 0.05, b - 0.05, y0, g1, side, false, floorH, base);
        for (const [m0, m1] of [[a, a + 0.05], [b - 0.05, b]] as const) {
          for (const side of [-1, 1] as const) wallFace(part.curtain, p, m0, m1, y0, g1, side, false, floorH, base);
        }
        const rails: [number, number][] = gTop !== undefined
          ? [[y0, y0 + 0.08], [base + 0.92, base + 1.0], [g1 - 0.08, g1]]
          : [[y0, y0 + 0.08], [base + 2.38, base + 2.48], [y1 - 0.08, y1]];
        for (const [t0, t1] of rails) {
          for (const side of [-1, 1] as const) wallFace(part.curtain, p, a, b, t0, t1, side, false, floorH, base);
        }
        if (g1 < y1 - 0.01) {
          for (const side of [-1, 1] as const) wallFace(part.paint, p, a, b, g1, y1, side, false, floorH, base);
          horizontal(part.paint, p.axis === 'h' ? [a, p.at - WALL_T / 2, b, p.at + WALL_T / 2] : [p.at - WALL_T / 2, a, p.at + WALL_T / 2, b], g1, false, 2);
          capTop(part.roof, p, a, b, y1);
        } else capTop(part.curtain, p, a, b, y1);
        part.colliders.push(wallBox(p, a, b, glassDoor ? g1 : y0, y1));
        continue;
      }
      // Solid grey concrete with a row of small high windows between chunky posts (管理一館 1F, site photo).
      const highPane = windows && exterior && !kind && highWall(p, a, b) && !!inside
        && y0 <= base + 0.01 && y1 >= base + HIGH_WIN[1] + 0.1;
      if (highPane) {
        const out: -1 | 1 = !A ? -1 : 1;
        const face = (from: number, to: number, f0: number, f1: number): void => {
          wallFace(part.concrete, p, from, to, f0, f1, out, false, floorH, base);
          wallFace(part.paint, p, from, to, f0, f1, (-out) as -1 | 1, false, floorH, base);
        };
        // Also blank: the same grey concrete, no window row at all (管理一館 east corner's side face).
        if (blank(p, a, b)) {
          face(a, b, y0, y1);
          capTop(part.roof, p, a, b, y1);
          part.colliders.push(wallBox(p, a, b, y0, y1));
          continue;
        }
        const h0 = base + HIGH_WIN[0], h1 = base + HIGH_WIN[1];
        face(a, b, y0, h0);
        face(a, b, h1, y1);
        const n = Math.max(1, Math.round((b - a) / HIGH_PITCH)), w = (b - a) / n, hp = HIGH_POST / 2;
        for (let i = 0; i < n; i++) {
          const s0 = a + i * w, s1 = s0 + w;
          face(s0, s0 + hp, h0, h1);
          face(s1 - hp, s1, h0, h1);
          // Outside: an opaque dark pane (you don't see into the classroom); inside: clear glass looking out.
          wallFace(part.darkGlass, p, s0 + hp, s1 - hp, h0, h1, out, false, floorH, base);
          wallFace(part.glass, p, s0 + hp, s1 - hp, h0, h1, (-out) as -1 | 1, false, floorH, base);
        }
        for (const yy of [h0, h1]) capTop(part.concrete, p, a, b, yy);
        capTop(part.roof, p, a, b, y1);
        part.colliders.push(wallBox(p, a, b, y0, y1));
        continue;
      }
      const cut = strip ? CLERESTORY : pane ? WINDOW : null;
      // twoRowWindows: a ribbon at waist height and a row of small high windows above it (管理一館 2F 走廊, site photo).
      const twoRow = pane && twoRowWall(p, a, b) && y1 >= base + 3.25;
      const bands: [number, number, boolean][] = twoRow
        ? [[y0, base + 0.9, false], [base + 0.9, base + 2.1, true], [base + 2.1, base + 2.65, false], [base + 2.65, base + 3.15, true], [base + 3.15, y1, false]]
        : cut
        ? [[y0, base + cut[0], false], [base + cut[0], base + cut[1], true], [base + cut[1], y1, false]]
        : [[y0, y1, false]];
      for (const [b0, b1, glazed] of bands) {
        if (glazed) {
          // An exterior pane sits between two slim posts so the wall reads as framed bays.
          const m = pane ? MULLION / 2 : 0;
          const darkOut = pane && darkWall(p, a, b) ? (!A ? -1 : 1) : 0;
          // A corridor clerestory keeps a solid pier at each end of its wall piece, so where two classrooms' partition
          // meets the corridor the glass stops at a ~0.5 m stretch of wall (使用者 2026-12-07：教室跟教室中間直接用牆壁連起來).
          const ia = !pane && Math.abs(a - from) < 1e-6 ? Math.min(PIER, (b - a) / 3) : 0;
          const ib = !pane && Math.abs(b - to) < 1e-6 ? Math.min(PIER, (b - a) / 3) : 0;
          const ga = a + ia, gb = b - ib;
          for (const [s0, s1] of [[a, ga], [gb, b]] as const) {
            if (s1 - s0 > 1e-6) for (const side of [-1, 1] as const) wallFace(part.paint, p, s0, s1, b0, b1, side, false, floorH, base);
          }
          if (pane) for (const side of [-1, 1] as const) wallFace(side === darkOut ? part.darkGlass : part.glass, p, a + m, b - m, b0, b1, side, false, floorH, base);
          // A corridor clerestory is one pane set in the middle of the wall, lined all round by the wall's thickness
          // (使用者 2026-12-07：玻璃跟牆分離 — two panes on the faces read as a glass box with a slot over it).
          else for (const side of [-1, 1] as const) midPane(part.glass, p, ga, gb, b0, b1, side);
          capTop(part.paint, p, ga, gb, b0); // sill
          horizontal(part.paint, p.axis === 'h' ? [ga, p.at - WALL_T / 2, gb, p.at + WALL_T / 2] : [p.at - WALL_T / 2, ga, p.at + WALL_T / 2, gb], b1, false, 2); // head, seen from below
          // Close the strip's ends too, so the glass meets the solid wall beside it (使用者 2026-12-07：玻璃跟牆分離).
          if (Math.abs(a - from) < 1e-6) jamb(part.paint, p, ga, 1, b0, b1);
          if (Math.abs(b - to) < 1e-6) jamb(part.paint, p, gb, -1, b0, b1);
          if (pane) {
            for (const [m0, m1] of [[a, a + m], [b - m, b]] as const) {
              for (const side of [-1, 1] as const) wallFace(side === darkOut ? part.concrete : part.paint, p, m0, m1, b0, b1, side, false, floorH, base);
            }
          }
          continue;
        }
        // darkWindows walls (classrooms, site photo): plain grey concrete outside instead of the brick facade.
        // plainWalls: no painted windows either — the brick facade texture paints them, so these are grey concrete
        // (使用者：管理二館東側入口門周圍的牆壁都是純牆壁).
        const grey = (pane && darkWall(p, a, b)) || (exterior && plainWall(p, a, b)) || twoRow;
        // A shared partition can have a corridor finish on one side and plain paint inside.
        for (const side of [-1, 1] as const) {
          const adjacent = side === -1 ? A : B;
          const outside = !adjacent && !underground;
          const paint = standardRoomPaint && adjacent?.kind === 'room' ? part.standardPaint : part.paint;
          wallFace(outside ? (grey ? part.concrete : part.facade) : paint, p, a, b, b0, b1, side, outside && !grey, floorH, base);
        }
      }
      capTop(part.roof, p, a, b, y1);
      part.colliders.push(wallBox(p, a, b, y0, y1));
    }

    // Door plates: on each side, name the space you would enter.
    if ((kind === 'door' && !glassDoor) || kind === 'exit' || kind === 'closed' || kind === 'elevator') {
      for (const side of [-1, 1] as const) {
        const here = side < 0 ? A : B;
        const there = side < 0 ? B : A;
        if (!here) continue; // no plates on the outside face
        const text = p.label ?? there?.name ?? (kind === 'exit' ? '出口' : '');
        if (!text) continue;
        const along = p.to + 0.45;
        const off = side * (WALL_T / 2 + 0.02 + (p.leaf === 'dark' && side < 0 ? 0.1 : 0)); // proud of the concrete cladding
        const pos: V3 = p.axis === 'h' ? [along, base + 1.75, p.at + off] : [p.at + off, base + 1.75, along];
        const n: [number, number] = p.axis === 'h' ? [0, side] : [side, 0];
        plates.push({ p: pos, n, ...(there?.code && !p.label ? { code: there.code } : {}), text: !there && kind === 'exit' ? '出口 EXIT' : text });
      }
    }
  }

  // Low glass screens (glassWalls with top): one pane on the wall's centre line in slim black frames — a fixed light at
  // each end and three pairs of double doors between, handles where the leaves meet (管一 2F 資管系辦前，使用者照片：
  // 三個雙開門、單層玻璃). The doors don't block; the fixed lights do.
  for (const w of plan.glassWalls ?? []) {
    if (w.top === undefined) continue;
    const h = Math.abs(w.a[1] - w.b[1]) < 1e-3;
    const at = h ? w.a[1] : w.a[0];
    const lo = h ? Math.min(w.a[0], w.b[0]) : Math.min(w.a[1], w.b[1]), hi = h ? Math.max(w.a[0], w.b[0]) : Math.max(w.a[1], w.b[1]);
    const y0 = base, y1 = base + w.top;
    const seg = { axis: h ? 'h' : 'v', at, from: lo, to: hi } as Segment;
    const frame = (s0: number, s1: number, f0: number, f1: number, d = 0.06): void => {
      if (h) solidBox(int.curtain, s0, at - d / 2, s1, at + d / 2, f0, f1);
      else solidBox(int.curtain, at - d / 2, s0, at + d / 2, s1, f0, f1);
    };
    const span = hi - lo, fixA = Math.min(1.0, span * 0.16), fixB = Math.min(1.15, span * 0.18);
    const d0 = lo + fixA, d1 = hi - fixB, pairW = (d1 - d0) / 3;
    // Fixed lights at the ends: one pane on the centre line, framed, with the mid rail; they block.
    for (const [s0, s1] of [[lo, d0], [d1, hi]] as const) {
      for (const side of [-1, 1] as const) midPane(int.glass, seg, s0, s1, y0, y1, side);
      frame(s0, s1, y0, y0 + 0.09);
      frame(s0, s1, base + 0.86, base + 0.92);
      int.colliders.push(wallBox(seg, s0, s1, y0, y1, 0.1));
    }
    for (const x of [lo, d0, d0 + pairW, d0 + 2 * pairW, d1, hi]) frame(Math.max(lo, x - 0.035), Math.min(hi, x + 0.035), y0, y1);
    frame(lo, hi, y1 - 0.07, y1); // head
    // Three pairs of glass double doors (E opens a pair; they swing into the far side, "推" from the hall).
    for (let i = 0; i < 3; i++) {
      const f = d0 + i * pairW + 0.035, t = d0 + (i + 1) * pairW - 0.035;
      doors.push({ kind: 'swing', glazed: true, pair: true, axis: seg.axis, at, from: f, to: t, base, room: 1, roomId: `glass-${at}-${i}` });
    }
  }

  for (const wall of plan.partitions ?? []) {
    const top = base + plan.bandTop;
    for (const side of [-1, 1] as const)
      wallFace(int.paint, wall, wall.from, wall.to, base, top, side, false, floorH, base);
    int.colliders.push(wallBox(wall, wall.from, wall.to, base, top));
  }

  // Floors, ceilings, slabs.
  const roomRects = rectsByRegion(grid, plan.spaces.length);
  plan.spaces.forEach((s, id) => {
    for (const r of roomRects[id]!) {
      const walkable = s.kind !== 'stair' && s.kind !== 'elevator' && s.kind !== 'void';
      // Stair and lift shafts on the lowest storey still get a floor finish (else the ground shows
      // under the flights); with a basement below, the shaft carries on down.
      if (walkable || (base === 0 && !below && s.kind !== 'void')) horizontal(s.standardFloor ? int.standardFloor : int.floor, r, base + FLOOR_Y, true, 0.6);
      if (walkable && base !== 0) int.colliders.push(slabBox(r, base)); // grade-level floors stand on the ground
      if (base > 0 && s.kind !== 'stair' && s.kind !== 'void') horizontal(int.ceiling, r, base - 0.02, false, 1.2); // underside seen from the hall below
      if (!s.noCeiling) {
        horizontal(int.ceiling, r, base + s.ceiling, false, 1.2);
        // Camera-only ceiling, kept just *below* the ceiling plane: a collider above it would poke
        // through the floor of the storey above (whose surface is at exactly that height).
        if (s.kind !== 'void') int.colliders.push({ c: [(r[0] + r[2]) / 2, base + s.ceiling - 0.15, (r[1] + r[3]) / 2], h: [(r[2] - r[0]) / 2, 0.1, (r[3] - r[1]) / 2] });
      }
      // A basement's top replaces the campus ground collider (except where it is open to the floor above).
      if (underground && !s.noCeiling) int.colliders.push(slabBox(r, base + plan.bandTop));
    }
  });
  // Roof over this storey, except over double-height spaces (they rise into the storey above).
  const tall = (v: number): boolean => v !== OUTSIDE && plan.spaces[v]!.ceiling > plan.bandTop + 0.05;
  // An open stairwell (Space.openShaft) has no roof where another storey sits on top: the plane covered the walked
  // flights like a slab (使用者：樓梯那裡灰色一片、三樓往二樓看也是).
  const shaft = (v: number): boolean => !!plan.spaces[v]!.openShaft; // set only below the top storey
  if (!underground) for (const r of regionRects(grid, (v) => v !== OUTSIDE && !tall(v) && !shaft(v))) horizontal(ext.roof, r, base + plan.bandTop, true, 4);
  // Exterior soffit where this storey overhangs open ground (管理二館東側入口內縮): the storey's own underside is
  // interior and hidden from outside, which left the sky showing through. Just under it, so they never z-fight.
  if (below && base > 0) {
    const bg = below.grid;
    const ids = grid.ids.map((v, i) => {
      if (v === OUTSIDE) return v;
      const x = grid.x0 + ((i % grid.w) + 0.5) * CELL, y = grid.y0 + (Math.floor(i / grid.w) + 0.5) * CELL;
      const c = Math.floor((x - bg.x0) / CELL), r = Math.floor((y - bg.y0) / CELL);
      const under = c >= 0 && r >= 0 && c < bg.w && r < bg.h ? bg.ids[r * bg.w + c]! : OUTSIDE;
      return under === OUTSIDE ? v : OUTSIDE;
    });
    // A slab with a painted underside and concrete edges (使用者：幫我修頭上的地方 — a bare dark plane left the sky
    // showing past its outer edge), its top just under the storey's floor.
    // Grown by half a wall so the storey's outer wall stands on it (no slit of sky under the wall's outer face).
    const T = 0.35, y0 = base - T, y1 = base, g = WALL_T / 2;
    for (const [rx0, rz0, rx1, rz1] of regionRects({ ...grid, ids }, (v) => v !== OUTSIDE)) {
      const x0 = rx0 - g, z0 = rz0 - g, x1 = rx1 + g, z1 = rz1 + g;
      horizontal(ext.paint, [x0, z0, x1, z1], y0, false, 2);
    }
    // Concrete edges only where the slab ends in the open: along the storey below they lay in the very plane of that
    // storey's wall and the two flickered (使用者 2026-12-17 破圖).
    const uv: [number, number][] = [[0, 0], [1, 0], [1, 0.2], [0, 0.2]];
    for (const s of boundarySegments({ ...grid, ids })) {
      const out: -1 | 1 = s.a === OUTSIDE ? -1 : 1, n = Math.max(1, Math.ceil((s.to - s.from) / 0.5));
      const open = (k: number): boolean => k >= 0 && k < n && cellAt(grid, ...sidePoint(s, s.from + ((s.to - s.from) * (k + 0.5)) / n, out)) === OUTSIDE;
      for (let k = 0; k < n; k++) {
        if (!open(k)) continue;
        const k0 = k;
        while (open(k + 1)) k++;
        const a = s.from + ((s.to - s.from) * k0) / n - g, b = s.from + ((s.to - s.from) * (k + 1)) / n + g, at = s.at + out * g;
        if (s.axis === 'h') quad(ext.concrete, [[a, y0, at], [b, y0, at], [b, y1, at], [a, y1, at]], [0, 0, out], uv);
        else quad(ext.concrete, [[at, y0, a], [at, y0, b], [at, y1, b], [at, y1, a]], [out, 0, 0], uv);
      }
    }
  }
}

function buildShellLevel(rects: Rect[], below: Rect[], base: number, height: number, ext: PartBuilder, floorH: number): void {
  const grid = rasterize([{ rects }]);
  for (const s of boundarySegments(grid)) {
    const outsideSide: -1 | 1 = s.a === OUTSIDE ? -1 : 1;
    const from = s.from - WALL_T / 2, to = s.to + WALL_T / 2;
    wallFace(ext.facade, s, from, to, base, base + height, outsideSide, true, floorH);
    ext.colliders.push(wallBox(s, from, to, base, base + height));
  }
  for (const r of regionRects(grid, (v) => v !== OUTSIDE)) horizontal(ext.roof, r, base + height, true, 4);
  // Soffits only where this level overhangs everything below (avoids z-fighting with ceilings).
  const covered = (x: number, y: number): boolean => below.some(([a, b, c, d]) => x >= a && x < c && y >= b && y < d);
  const overhang = rasterize([{ rects }]);
  for (let i = 0; i < overhang.ids.length; i++) {
    if (overhang.ids[i] === OUTSIDE) continue;
    const c = i % overhang.w, r = Math.floor(i / overhang.w);
    if (covered(overhang.x0 + (c + 0.5) * CELL, overhang.y0 + (r + 0.5) * CELL)) overhang.ids[i] = OUTSIDE;
  }
  for (const r of regionRects(overhang, (v) => v !== OUTSIDE)) horizontal(ext.roof, r, base - 0.02, false, 4);
}

/**
 * Stairs are seen but not walked: every flight is drawn (treads, risers, the slab underneath, a glass
 * balustrade), and every flight end that meets a floor is a doorway with an invisible barrier (no rail drawn across
 * it: 使用者 2026-12-17 樓梯口的欄杆是多餘的). Using it (E) moves the player to the matching end on the next floor up or down (see
 * StairPortal). The barrier spans the whole edge of the floor landing, so nobody steps into the shaft.
 */
function drawFlight(part: PartBuilder, st: Stair): void {
  const alongX = st.axis === 'x';
  const [x0, y0, x1, y1] = st.rect;
  const from = alongX ? x0 : y0, to = alongX ? x1 : y1, lat0 = alongX ? y0 : x0, lat1 = alongX ? y1 : x1;
  const n = Math.max(2, Math.round((st.high - st.low) / 0.16));
  const rise = (st.high - st.low) / n, run = (to - from) / n;
  const dir = st.up === '+' ? 1 : -1;
  const start = dir > 0 ? from : to;
  const P = (a: number, y: number, l: number): V3 => (alongX ? [a, y, l] : [l, y, a]);
  const back: V3 = alongX ? [-dir, 0, 0] : [0, 0, -dir];
  const w = lat1 - lat0;
  for (let i = 0; i < n; i++) {
    const a0 = start + dir * i * run, a1 = start + dir * (i + 1) * run;
    const yb = st.low + i * rise, yt = st.low + (i + 1) * rise;
    quad(part.floor, [P(a0, yb, lat0), P(a0, yb, lat1), P(a0, yt, lat1), P(a0, yt, lat0)], back, [[0, 0], [w, 0], [w, rise], [0, rise]]);
    quad(part.floor, [P(a0, yt, lat0), P(a1, yt, lat0), P(a1, yt, lat1), P(a0, yt, lat1)], [0, 1, 0], [[0, 0], [run, 0], [run, w], [0, w]]);
    // Walked flights: a dark anti-slip strip along every nosing, so the steps read from above instead of one grey
    // plane (使用者：樓梯那裡灰灰一片，像樓板沒打掉).
    if (st.walk) {
      const n0 = a0, n1 = a0 + dir * 0.06, y = yt + 0.004;
      quad(part.curtain, [P(n0, y, lat0), P(n1, y, lat0), P(n1, y, lat1), P(n0, y, lat1)], [0, 1, 0], [[0, 0], [0.06, 0], [0.06, w], [0, w]]);
      quad(part.curtain, [P(a0 - dir * 0.004, yt - 0.04, lat0), P(a0 - dir * 0.004, yt - 0.04, lat1), P(a0 - dir * 0.004, yt + 0.004, lat1), P(a0 - dir * 0.004, yt + 0.004, lat0)], back, [[0, 0], [w, 0], [w, 0.04], [0, 0.04]]);
    }
  }
  // The slab under the flight and its two side faces (a sawtooth edge is not worth it from afar).
  const end = start + dir * (to - from), T = 0.18;
  quad(part.ceiling, [P(start, st.low - T, lat0), P(end, st.high - T, lat0), P(end, st.high - T, lat1), P(start, st.low - T, lat1)], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  for (const [l, s] of [[lat0, -1], [lat1, 1]] as const) {
    const nrm: V3 = alongX ? [0, 0, s] : [s, 0, 0];
    quad(part.paint, [P(start, st.low - T, l), P(end, st.high - T, l), P(end, st.high + 0.02, l), P(start, st.low + 0.02, l)], nrm, [[0, 0], [1, 0], [1, 0.2], [0, 0.2]]);
    // Glass balustrade along both sides, following the slope (none in 管理學院: a bar without posts just floated there).
    if (stairGlass) quad(part.glass, [P(start, st.low, l), P(end, st.high, l), P(end, st.high + 0.95, l), P(start, st.low + 0.95, l)], nrm, [[0, 0], [1, 0], [1, 0.5], [0, 0.5]]);
  }
}

function buildStairCurtains(src: BuildingSource, levels: LevelMeshes[], part: PartBuilder): StairPortal[] {
  const all = src.stairs ?? [];
  for (const st of all) if (st.walk) drawFlight(part, st);
  const stairs = all.filter((st) => !st.walk); // walked flights get no curtain, no doorway
  const same = (p: number, q: number): boolean => Math.abs(p - q) < 0.01;
  const floorAt = (e: number): LevelMeshes | undefined => levels.find((l) => same(l.base, e));
  const elevations = src.levels.map((l) => l.elevation).sort((p, q) => p - q);
  interface End { st: Stair; e: number; c: number; into: 1 | -1; lat0: number; lat1: number }
  const endOf = (st: Stair, high: boolean): End => {
    const alongX = st.axis === 'x';
    const [x0, y0, x1, y1] = st.rect;
    const from = alongX ? x0 : y0, to = alongX ? x1 : y1;
    const lowAt = st.up === '+' ? from : to, highAt = st.up === '+' ? to : from;
    const dir: 1 | -1 = st.up === '+' ? 1 : -1;
    return { st, e: high ? st.high : st.low, c: high ? highAt : lowAt, into: high ? (-dir as 1 | -1) : dir, lat0: alongX ? y0 : x0, lat1: alongX ? y1 : x1 };
  };
  const centre = (st: Stair): [number, number] => [(st.rect[0] + st.rect[2]) / 2, (st.rect[1] + st.rect[3]) / 2];
  // Follow the flights of one stairwell up (or down) until they reach a modelled floor.
  const arrive = (st: Stair, up: boolean): End | null => {
    let f = st;
    for (let i = 0; i < 8; i++) {
      if (floorAt(up ? f.high : f.low)) return endOf(f, up);
      const [fx, fy] = centre(f);
      let next: Stair | undefined, best = 8;
      for (const g of stairs) {
        if (g === f || !same(up ? g.low : g.high, up ? f.high : f.low)) continue;
        const [gx, gy] = centre(g);
        const d = Math.hypot(gx - fx, gy - fy);
        if (d < best) best = d, next = g;
      }
      if (!next) return null;
      f = next;
    }
    return null;
  };
  // Plan point `back` metres in front of an end (on the landing), at the flight's centre line.
  const spot = (end: End, back: number): [number, number] => {
    const along = end.c - end.into * back, lat = (end.lat0 + end.lat1) / 2;
    return end.st.axis === 'x' ? [along, lat] : [lat, along];
  };

  /**
   * On the lowest floor one can walk in beside the first flight, under the next one and the half landing (使用者
   * 2027-01-02：走到樓梯後方就上不了樓): spots there, close enough together that one is always in reach.
   */
  const underStairs = (st: Stair): [number, number][] => {
    const near = ([x0, y0, x1, y1]: readonly number[]): boolean => x0! < st.rect[2] + 0.4 && x1! > st.rect[0] - 0.4 && y0! < st.rect[3] + 0.4 && y1! > st.rect[1] - 0.4;
    const over = [st.rect, ...stairs.filter((g) => g !== st && same(g.low, st.high)).map((g) => g.rect), ...(src.landings ?? []).filter((l) => same(l.elevation, st.high)).map((l) => l.rect)];
    return over.filter(near).flatMap(([x0, y0, x1, y1]) => {
      const nx = Math.max(1, Math.round((x1 - x0) / 1.4)), ny = Math.max(1, Math.round((y1 - y0) / 1.4)), out: [number, number][] = [];
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) out.push([x0 + ((x1 - x0) * (i + 0.5)) / nx, y0 + ((y1 - y0) * (j + 0.5)) / ny]);
      return out;
    });
  };
  const portals: StairPortal[] = [];
  const walls = new Set<string>();
  for (const st of stairs) drawFlight(part, st);
  // Half landings between floors (the floor-level ones are walkable slabs, built by the caller).
  for (const l of src.landings ?? []) {
    if (elevations.some((e) => same(e, l.elevation))) continue;
    horizontal(part.floor, l.rect, l.elevation + 0.01, true, 0.6);
    horizontal(part.ceiling, l.rect, l.elevation - 0.18, false, 1.2);
  }
  for (const st of stairs) {
    for (const high of [false, true]) {
      const end = endOf(st, high);
      const level = floorAt(end.e);
      if (!level) continue;
      const alongX = st.axis === 'x';
      // The curtain wall covers the landing edge this flight leaves from (or just the flight).
      let lat0 = end.lat0 - 0.06, lat1 = end.lat1 + 0.06;
      for (const l of src.landings ?? []) {
        if (!same(l.elevation, end.e)) continue;
        const [a0, b0, a1, b1] = l.rect;
        const edge = alongX ? (end.into > 0 ? a1 : a0) : (end.into > 0 ? b1 : b0);
        const l0 = alongX ? b0 : a0, l1 = alongX ? b1 : a1;
        if (Math.abs(edge - end.c) < 0.06 && l0 < end.lat1 && l1 > end.lat0) lat0 = Math.min(lat0, l0), lat1 = Math.max(lat1, l1);
      }
      const key = `${st.axis}:${end.c.toFixed(2)}:${end.e.toFixed(2)}:${lat0.toFixed(2)}`;
      if (!walls.has(key)) {
        walls.add(key);
        const top = elevations.find((e) => e > end.e + 0.5) ?? end.e + src.floorHeight;
        const mid = (lat0 + lat1) / 2, half = (lat1 - lat0) / 2, cy = (end.e + top) / 2, hy = (top - end.e) / 2, cc = end.c + end.into * 0.12;
        level.part.colliders.push({ c: alongX ? [cc, cy, mid] : [mid, cy, cc], h: alongX ? [0.1, hy, half] : [half, hy, 0.1] });
      }
      if (!high && end.e === elevations[0]) {
        // Its sides and its back are solid too: from beside or behind one walked right into the steps.
        const [x0, y0, x1, y1] = st.rect, cy = (st.low + st.high) / 2, hy = (st.high - st.low) / 2, T = 0.05, back = end.into > 0 ? 1 : 0;
        for (const x of alongX ? [back ? x1 - T : x0 + T] : [x0 + T, x1 - T]) level.part.colliders.push({ c: [x, cy, (y0 + y1) / 2], h: [T, hy, (y1 - y0) / 2] });
        for (const y of alongX ? [y0 + T, y1 - T] : [back ? y1 - T : y0 + T]) level.part.colliders.push({ c: [(x0 + x1) / 2, cy, y], h: [(x1 - x0) / 2, hy, T] });
      }
      const dest = arrive(st, !high);
      const destLevel = dest ? floorAt(dest.e) : undefined;
      if (!dest || !destLevel || same(dest.e, end.e)) continue;
      const [ax, ay] = spot(end, 0.7), [tx, ty] = spot(dest, 0.9);
      const closed = (x: number, y: number): boolean => (src.hidePortals ?? []).some(([a, b, c, d]) => x >= a && x <= c && y >= b && y <= d);
      if (closed(ax, ay)) continue;
      const out: [number, number] = dest.st.axis === 'x' ? [-dest.into, 0] : [0, -dest.into];
      portals.push({ at: [ax, end.e, ay], to: [tx, dest.e, ty], facing: out, up: !high, level: destLevel.id, ...(!high && end.e === elevations[0] ? { also: underStairs(st) } : {}) });
      // A sign on the curtain over each doorway.
      const [sx, sy] = spot(end, 0.02);
      const n: [number, number] = alongX ? [-end.into, 0] : [0, -end.into];
      level.furniture.push({ kind: 'sign', x: sx, y: end.e + 2.25, z: sy, ry: Math.atan2(n[0], n[1]), sx: Math.min(1.5, end.lat1 - end.lat0 - 0.3), sy: 0.34, sz: 1, tint: 0, label: `${high ? '▼ 下樓' : '▲ 上樓'} ${destLevel.id}` });
    }
  }
  return portals;
}

/** Stair railings get glass panels (off in the 管理學院 buildings, which have none). */
let stairGlass = true;

export function buildBuildingMeshes(src: BuildingSource): BuildingMeshes {
  stairGlass = !src.name.includes('管理');
  const ext = new PartBuilder();
  const stairsPart = new PartBuilder();
  const fh = src.floorHeight;

  const modelled: ModelledLevel[] = src.levels
    .filter((l) => src.floors[l.id])
    .map((l) => ({ id: l.id, plan: src.floors[l.id]!, grid: rasterize(src.floors[l.id]!.spaces), base: l.elevation }));
  const levels: LevelMeshes[] = modelled.map((lvl, i) => {
    const int = new PartBuilder();
    const doors: DoorPanel[] = [];
    const plates: PlateSpot[] = [];
    const below = modelled[i - 1];
    const above = modelled[i + 1];
    // Only floors that sit directly on top of each other interact (B1 under 1F, 1F under its mezzanine).
    buildModelledFloor(lvl, below && lvl.base - below.base <= fh + 0.01 && lvl.base > 0 ? below : undefined, above && above.base - lvl.base < lvl.plan.bandTop ? above : undefined, ext, int, doors, plates, fh, src.wallReach ?? 0, src.style?.clerestory ?? false, src.style?.windows ?? false,
      src.id === 'activity-centre' && lvl.id === 'B1');

    // Furniture keeps clear of elevator landings, signs, doorways and stair ends on this level.
    const keepOut: KeepOut[] = [];
    if (lvl.plan.elevator) keepOut.push({ x: lvl.plan.elevator.landing[0], y: lvl.plan.elevator.landing[1], r: 2.6 });
    for (const sg of lvl.plan.signs) keepOut.push({ x: sg.at[0], y: sg.at[1], r: 1.6 });
    // Stalls and the queue in front of them.
    for (const st of lvl.plan.stalls ?? []) keepOut.push({ x: st.at[0] + st.facing[0] * 1.5, y: st.at[1] + st.facing[1] * 1.5, r: st.width / 2 + 2 });
    for (const o of lvl.plan.openings) keepOut.push({ x: (o.a[0] + o.b[0]) / 2, y: (o.a[1] + o.b[1]) / 2, r: 1.3 });
    // Hand-placed fittings people walk up to (an ATM, a closed stair's sign, benches, a planted bed) keep generated tables away.
    for (const it of lvl.plan.extras?.items ?? []) {
      if (it.kind === 'atm' || it.kind === 'bench' || it.kind === 'soil' || it.kind === 'picnic') keepOut.push({ x: it.x, y: it.z, r: Math.max(it.sx, it.sz) / 2 + 1.4 });
      else if (it.kind === 'sign') keepOut.push({ x: it.x, y: it.z, r: 2.4 }); // e.g. the closed stair's 禁止上樓
    }
    for (const st of src.stairs ?? []) {
      if (st.low !== lvl.base && st.high !== lvl.base) continue;
      const [x0, y0, x1, y1] = st.rect;
      keepOut.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: Math.hypot(x1 - x0, y1 - y0) / 2 + 1.5 });
    }
    const { items, colliders } = layoutFurniture(lvl.plan, lvl.grid, lvl.base, keepOut);
    return { id: lvl.id, base: lvl.base, part: int.build(), doors, plates, furniture: items, furnitureColliders: colliders };
  });

  const ground = modelled.find((m) => m.base >= 0);
  const footprint = ground ? regionRects(ground.grid, (v) => v !== OUTSIDE) : [];
  let belowAll: Rect[] = modelled.filter((m) => m.base >= 0).flatMap((m) => regionRects(m.grid, (v) => v !== OUTSIDE));
  for (const level of src.levels) {
    const shell = src.shell[level.id];
    if (!shell || src.floors[level.id]) continue;
    buildShellLevel(shell, belowAll, level.elevation, fh, ext, fh);
    belowAll = belowAll.concat(shell);
  }
  const portals = buildStairCurtains(src, levels, stairsPart);
  // Walked flights (Stair.walk): a slab under every tread so the character steps up them (risers ~0.16 m, well under
  // its auto-step height), and their half landings become solid too.
  for (const st of src.stairs ?? []) {
    if (!st.walk) continue;
    const alongX = st.axis === 'x';
    const [x0, y0, x1, y1] = st.rect;
    const from = alongX ? x0 : y0, to = alongX ? x1 : y1, lat0 = alongX ? y0 : x0, lat1 = alongX ? y1 : x1;
    const n = Math.max(2, Math.round((st.high - st.low) / 0.16));
    const rise = (st.high - st.low) / n, run = (to - from) / n, dir = st.up === '+' ? 1 : -1, start = dir > 0 ? from : to;
    if (run < 0.2) {
      // Too steep to step up (管一樓梯 B's first flight: 1.8 m over 2 m, 角色卡在最下面一階): one sloping slab instead, from
      // just in front of the foot (RAMP_LEAD keeps it clear of the 45° climb limit) to the top edge.
      const RAMP_LEAD = 0.25, T = 0.2, L = to - from + RAMP_LEAD, H = st.high - st.low, ang = Math.atan2(H, L);
      const mid = start + dir * (L / 2 - RAMP_LEAD) + (dir * Math.sin(ang) * T) / 2, y = st.low + H / 2 - (Math.cos(ang) * T) / 2;
      const half = Math.hypot(L, H) / 2, lat = (lat0 + lat1) / 2, hw = (lat1 - lat0) / 2;
      stairsPart.colliders.push(alongX
        ? { c: [mid, y, lat], h: [half, T / 2, hw], tilt: { axis: 'z', angle: dir * ang } }
        : { c: [lat, y, mid], h: [hw, T / 2, half], tilt: { axis: 'x', angle: -dir * ang } });
      continue;
    }
    for (let i = 0; i < n; i++) {
      const a0 = start + dir * i * run, a1 = start + dir * (i + 1) * run, yt = st.low + (i + 1) * rise;
      const lo = Math.min(a0, a1), hi = Math.max(a0, a1), T = 0.3;
      stairsPart.colliders.push(alongX
        ? { c: [(lo + hi) / 2, yt - T / 2, (lat0 + lat1) / 2], h: [(hi - lo) / 2, T / 2, (lat1 - lat0) / 2] }
        : { c: [(lat0 + lat1) / 2, yt - T / 2, (lo + hi) / 2], h: [(lat1 - lat0) / 2, T / 2, (hi - lo) / 2] });
    }
  }
  for (const l of src.landings ?? []) {
    if (src.levels.some((lv) => Math.abs(lv.elevation - l.elevation) < 0.01)) continue;
    if (!(src.stairs ?? []).some((st) => st.walk && (Math.abs(st.low - l.elevation) < 0.01 || Math.abs(st.high - l.elevation) < 0.01))) continue;
    stairsPart.colliders.push(slabBox(l.rect, l.elevation, 0.25));
  }
  for (const d of src.stairDoors ?? []) {
    portals.push({ ...d });
    // A hanging sign over the doorway, facing the way the player stands to use it.
    const level = levels.find((l) => Math.abs(l.base - d.at[1]) < 0.01);
    level?.furniture.push({ kind: 'sign', x: d.at[0] - d.facing[0] * 0.55, y: d.at[1] + 2.25, z: d.at[2] - d.facing[1] * 0.55, ry: Math.atan2(d.facing[0], d.facing[1]), sx: 1.2, sy: 0.34, sz: 1, tint: 0, label: `${d.up ? '▲ 上樓' : '▼ 下樓'} ${d.level}` });
  }
  for (const l of src.landings ?? []) {
    if (!src.levels.some((lv) => Math.abs(lv.elevation - l.elevation) < 0.01)) continue; // half landings are behind the curtain
    horizontal(stairsPart.floor, l.rect, l.elevation + 0.02, true, 0.6);
    horizontal(stairsPart.ceiling, l.rect, l.elevation - 0.25, false, 1.2);
    stairsPart.colliders.push(slabBox(l.rect, l.elevation, 0.25));
  }
  return { exterior: ext.build(), levels, stairs: stairsPart.build(), portals, footprint };
}
