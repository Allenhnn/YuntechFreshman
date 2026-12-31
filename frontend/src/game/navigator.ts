import { RAPIER } from '../physics/physics';
import type { CampusData, Ring } from '../campus/campusTypes';
import type { HandBuiltBuilding } from '../buildings/buildingWorld';
import { finishSteps, type Steps } from '../core/steps';
import { MOUND_BOX, moundAt } from '../campus/mound';
import { SIDEWALK_W, isLongtanMain } from '../campus/longtanConst';
import { INDOOR_STEP, NavGrid, postSolid, meshSolids, solidsFromPhysics, type NavField, type NavSolid } from './navGrid';

/**
 * Navigation for the player, outdoors and inside buildings: one grid for the campus and one per storey
 * of each building, all taken from the collision geometry (navGrid.ts), so no route crosses a wall. Storeys
 * are joined by what you use to change floor — stair curtains, lifts, the dorm's doors (`NavLink`) — and the
 * ground floor meets the campus wherever you can walk out of it.
 */
export interface Spot { x: number; y: number; z: number }

/** Something that moves you when used: from one spot to another, told as `via` (「上樓到 2F」). */
export interface NavLink { from: Spot; to: Spot; via: string; cost: number }

export interface NavRoute {
  /** The stretch to walk now [x, y, z, …]: to the goal, or to the stairs / lift / door named by `via`. */
  leg: number[];
  via: string | null;
  /** The whole way on the map [x, z, …]. */
  path: number[];
  /** The stretches after that one, each from where its predecessor's stairs / lift / door puts you. */
  rest: { pts: number[]; via: string | null }[];
  /** Goal in a building whose inside is not loaded yet: the route ends at its door for now. */
  partial: boolean;
}

export interface Navigator {
  /**
   * Works for about `ms` on the campus grid, ahead of the first route (done in the menu: it held up the loading screen).
   * True once it is there. A route asked for sooner goes on from where this got to.
   */
  prepare(ms: number): boolean;
  /** Takes in campus ground that has loaded since; false when it stands in the way of this leg. */
  holds(leg: readonly number[]): boolean;
  route(from: Spot, to: { x: number; y?: number; z: number }, course?: readonly number[] | null): NavRoute | null;
  /**
   * Starts working out a route bit by bit, in place of the one being worked out before. `course` [x, z, …]: roads
   * the walk across the campus keeps to as far as it can, though there are shorter ways.
   */
  begin(from: Spot, to: { x: number; y?: number; z: number }, course?: readonly number[] | null): void;
  /** Works on it for about `ms`; undefined: not there yet. */
  advance(ms: number): NavRoute | null | undefined;
  /** Whether this spot is inside a building whose floor plan is known. */
  indoors(p: { x: number; y?: number; z: number }): boolean;
}

interface Deps {
  physics: RAPIER.World;
  campus: CampusData;
  buildings(): readonly HandBuiltBuilding[];
  /** Building outlines (closed to the campus grid), each with the spot outside its entrance. */
  blocks: readonly { ring: Ring; door: { x: number; z: number } | null }[];
  /** Buildings that are always there with their whole floor plan (instead of an outline in `blocks`). */
  planned: readonly HandBuiltBuilding[];
  /** Where the flat ground is cut open (sunken courts, the lake bank). */
  isPit(x: number, z: number): boolean;
  /** Height of the water over a spot in a pit, NaN on dry land: its bed is no way to walk, a deck above it is. */
  water(x: number, z: number): number;
  /** World boxes [x0, z0, x1, z1] that hold every pit between them. */
  pitBoxes: readonly (readonly [number, number, number, number])[];
  /** Water and other ground never to walk on. */
  closed: readonly Ring[];
  links(): readonly NavLink[];
  /** Collision meshes of the campus chunks loaded so far: shells, steps, terraces. They stream in as you walk. */
  groundMeshes(): readonly { key: string; vertices: Float32Array; indices: Uint32Array; trunks: readonly (readonly [number, number, number, number])[] }[];
}

/** A storey of a building; null stands for the campus outdoors. */
interface Zone { b: HandBuiltBuilding; level: string; base: number }

const OUT_CELL = 0.5, IN_CELL = 0.2, PAD = 0.3;
/** Rooms reach this far past their outline: the walls between them, and so the doorways, belong to the storey. */
const EDGE = 0.5;

const inRing = (x: number, z: number, r: readonly number[]): boolean => {
  let hit = false;
  for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) {
    const xi = r[i * 2]!, zi = r[i * 2 + 1]!, xj = r[j * 2]!, zj = r[j * 2 + 1]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};

/** A route from its stretches, the one to walk now first. */
export function routeOf(legs: NavRoute['rest'], partial: boolean): NavRoute {
  const path: number[] = [];
  for (const l of legs) for (let i = 0; i < l.pts.length; i += 3) {
    const x = l.pts[i]!, z = l.pts[i + 2]!;
    if (path.length < 2 || Math.hypot(path[path.length - 2]! - x, path[path.length - 1]! - z) > 0.05) path.push(x, z);
  }
  if (path.length === 2) path.push(path[0]!, path[1]!);
  return { leg: legs[0]!.pts, via: legs[0]!.via, rest: legs.slice(1), path, partial };
}

export function createNavigator(d: Deps): Navigator {
  // --- Campus grid (built on first use) -----------------------------------------------------------
  let outGrid: NavGrid | null = null;
  /** Which joined-up piece of ground each cell is part of, and the biggest piece: the open campus. */
  let parts = new Uint16Array(0), mainPart = 0;
  /** Cells closed for good: in buildings, water, the building site. */
  let shut = new Uint8Array(0);
  /** Cells where the flat ground is cut open. */
  let pit = new Uint8Array(0);
  let doors: NavSolid[] = [];
  let stale = false;
  const settle = function* (g: NavGrid): Steps<void> {
    yield* g.finish();
    const p = yield* g.parts();
    parts = p.of;
    mainPart = p.main;
    stale = false;
  };
  /** The goal's end of the last trip: rerouting on the way there only works out the rest. */
  let lastGoal: { key: string; end: End } | null = null;
  const taken = new Set<string>();
  /** Chunk geometry beside the planned buildings, for their storeys. */
  const beside: NavSolid[] = [];
  const bounds = new WeakMap<HandBuiltBuilding, [number, number, number, number]>();
  const boundsOf = (b: HandBuiltBuilding): [number, number, number, number] => {
    let r = bounds.get(b);
    if (!r) {
      r = [Infinity, Infinity, -Infinity, -Infinity];
      for (const ring of b.footprintRings) for (let i = 0; i < ring.length; i += 2) r = [Math.min(r[0], ring[i]!), Math.min(r[1], ring[i + 1]!), Math.max(r[2], ring[i]!), Math.max(r[3], ring[i + 1]!)];
      bounds.set(b, r);
    }
    return r;
  };
  /** Colliders the campus grid has; more are built as you come near (lakeside decks, shop fittings). */
  const seen = new WeakSet<RAPIER.Collider>();
  let colliderCount = -1;
  const fresh = (): NavSolid[] => {
    const n = d.physics.colliders.len();
    if (n === colliderCount) return [];
    colliderCount = n;
    return solidsFromPhysics(d.physics, campusWindow(), (c) => {
      // Chunk meshes come through groundMeshes.
      if (seen.has(c) || (outGrid && c.shapeType() === RAPIER.ShapeType.TriMesh)) return false;
      seen.add(c);
      return true;
    });
  };
  const campusWindow = (): { x0: number; z0: number; x1: number; z1: number; y0: number; y1: number } => {
    const r = d.campus.boundary;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]!); x1 = Math.max(x1, r[i]!); z0 = Math.min(z0, r[i + 1]!); z1 = Math.max(z1, r[i + 1]!); }
    return { x0, z0, x1, z1, y0: -6, y1: 6 };
  };
  const takeGround = function* (g: NavGrid): Steps<void> {
    const added = outGrid ? fresh() : [];
    if (added.length) {
      yield;
      yield* g.stack(added, PAD, shut);
      const more = added.filter((s) => s.door && s.y0 > -4 && s.y0 < 1.5);
      doors.push(...more);
      if (more.length) stale = true;
    }
    for (const m of d.groundMeshes()) {
      if (taken.has(m.key)) continue;
      yield;
      taken.add(m.key);
      const by = new Set<HandBuiltBuilding>(), got: NavSolid[] = [];
      const low = meshSolids(m.vertices, m.indices, (s) => {
        for (const b of d.planned) {
          const r = boundsOf(b);
          if (s.x1 > r[0] - 2 && s.x0 < r[2] + 2 && s.z1 > r[1] - 2 && s.z0 < r[3] + 2) { by.add(b); got.push(s); break; }
        }
        return s.y0 < 3;
      });
      yield;
      yield* g.stack(low, PAD, shut);
      yield* g.stack(m.trunks.map(([x, z, radius, height]) => postSolid(x, z, radius, height)), PAD, shut);
      beside.push(...got);
      for (const b of by) storeys.delete(b);
      if (by.size) lastGoal = null;
    }
    // Most of what loads changes nothing for a walker: then the pieces of ground need no counting again.
    if (g.changed) stale = true;
    if (stale) g.carve(doors, 1);
  };
  /**
   * Taking in new ground, when a route that was dropped halfway left it unfinished: the next one goes on with
   * it, since ground is only ever taken in once.
   */
  let upkeep: Steps<void> | null = null;
  /** Brings the campus grid up to date. Once per route: it must not change under one being worked out. */
  const refresh = function* (): Steps<void> {
    if (!outGrid) { while (!outdoorStep()) yield; return; }
    const g = outGrid;
    const go = function* (): Steps<void> { while (upkeep && !upkeep.next().done) yield; upkeep = null; };
    yield* go();
    upkeep = (function* () { yield* takeGround(g); if (stale) yield* settle(g); })();
    yield* go();
  };
  /** Over a basement room or hall that has a ceiling (not an open court or atrium). */
  const underRoof = (b: HandBuiltBuilding, x: number, z: number): boolean => {
    const [px, py] = b.worldToPlan(x, z);
    let roof = false;
    for (const l of b.navLevels) {
      if (l.base > -1 || l.base < -6) continue;
      for (const s of b.source.floors[l.id]?.spaces ?? []) {
        if (!s.rects.some(([x0, y0, x1, y1]) => px >= x0 && px <= x1 && py >= y0 && py <= y1)) continue;
        if (s.noCeiling) return false;
        roof = true;
      }
    }
    return roof;
  };
  let laying: Steps<void> | null = null;
  /** One bit more of the campus grid; true when it is done. */
  const outdoorStep = (): boolean => {
    if (outGrid) return true;
    laying ??= layOut();
    if (!laying.next().done) return false;
    laying = null;
    return true;
  };
  const outdoor = (): NavGrid => {
    while (!outGrid) outdoorStep();
    return outGrid;
  };
  const layOut = function* (): Steps<void> {
    const { x0, z0, x1, z1 } = campusWindow();
    const g = new NavGrid(x0 - 2, z0 - 2, x1 + 2, z1 + 2, OUT_CELL, 0);
    // No ground over pits and basements: there the solids below make the floor.
    pit = new Uint8Array(g.y.length);
    // Only the cells around them are looked at: the campus is millions of cells.
    const within = function* ([bx0, bz0, bx1, bz1]: readonly [number, number, number, number], each: (i: number) => void): Steps<void> {
      const c0 = Math.max(0, Math.floor((bx0 - g.x0) / g.cell) - 1), c1 = Math.min(g.w - 1, Math.ceil((bx1 - g.x0) / g.cell) + 1);
      const r0 = Math.max(0, Math.floor((bz0 - g.z0) / g.cell) - 1), r1 = Math.min(g.h - 1, Math.ceil((bz1 - g.z0) / g.cell) + 1);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) each(r * g.w + c);
        if (r % 8 === 0) yield;
      }
    };
    yield* within([MOUND_BOX.x0, MOUND_BOX.z0, MOUND_BOX.x1, MOUND_BOX.z1], (i) => { g.y[i] = moundAt(g.x(i), g.z(i)); });
    for (const box of d.pitBoxes) yield* within(box, (i) => {
      if (pit[i] || !d.isPit(g.x(i), g.z(i))) return;
      pit[i] = 1; g.y[i] = NaN;
      const top = d.water(g.x(i), g.z(i));
      if (!Number.isNaN(top)) g.water.set(i, top);
    });
    for (const b of d.planned) if (b.basementBox) yield* within(b.basementBox, (i) => {
      if (!b.isOverBasement(g.x(i), g.z(i))) return;
      g.y[i] = NaN;
      if (underRoof(b, g.x(i), g.z(i))) g.roofed.add(i);
    });
    const solids = fresh();
    yield;
    // Steps and walls of the planned buildings too: the physics world only has them while you are near.
    const own = d.planned.flatMap((b) => b.navLevels.filter((l) => l.base > -6 && l.base < 2).flatMap((l) => b.navSolids(l.id)));
    yield;
    yield* g.stack([...solids, ...own.filter((q) => q.y1 > -6 && q.y0 < 6)], PAD);
    const SHUT = 1e6;
    for (const b of d.blocks) {
      g.fillRing(b.ring, SHUT);
      g.fillEdge(b.ring, PAD + 0.15, SHUT); // room for the body beside the wall
      yield;
    }
    // Buildings with a floor plan: only their rooms are closed (those have grids of their own), so porches
    // and covered walks inside the outline stay open.
    for (const b of d.planned) for (const l of b.navLevels) {
      if (l.base < -0.5 || l.base > 2) continue;
      for (const ring of outlines({ b, level: l.id, base: l.base })) g.fillRing(ring, SHUT);
    }
    for (const c of d.closed) g.fillRing(c, SHUT);
    shut = new Uint8Array(g.y.length);
    for (let i = 0; i < shut.length; i++) if (g.y[i] === SHUT) { shut[i] = 1; g.y[i] = NaN; }
    doors = solids.filter((s) => s.door && s.y0 > -4 && s.y0 < 1.5);
    g.carve(doors, 1);
    // Kinds of ground: the roads (with 龍潭路's sidewalks), then the footpaths, over the rest.
    const ground = new Uint8Array(g.y.length).fill(2);
    for (const r of d.campus.roads) {
      const walk = r.kind === 'walkway';
      g.lowerAlong(r.points, r.width / 2 + (isLongtanMain(r) ? SIDEWALK_W : walk ? 0.25 : 0.5), ground, walk ? 1 : 0);
      yield;
    }
    g.ground = ground;
    yield* takeGround(g);
    yield* settle(g);
    outGrid = g;
  };

  // --- Storeys --------------------------------------------------------------------------------------
  const spacesAt = (z: Zone): readonly (readonly [number, number, number, number])[] => {
    let s = spaceCache.get(z.b);
    if (!s) spaceCache.set(z.b, (s = new Map()));
    let r = s.get(z.level);
    if (!r) s.set(z.level, (r = (z.b.source.floors[z.level]?.spaces ?? []).flatMap((q) => q.rects)));
    return r;
  };
  /** The storey's rooms as world rings, with the walls around them. */
  const outlines = (z: Zone): number[][] => spacesAt(z).map(([a, p, c, q]) => [[a - EDGE, p - EDGE], [c + EDGE, p - EDGE], [c + EDGE, q + EDGE], [a - EDGE, q + EDGE]].flatMap(([x, y]) => z.b.planToWorld(x!, y!)));
  const spaceCache = new WeakMap<HandBuiltBuilding, Map<string, readonly (readonly [number, number, number, number])[]>>();
  const inside = (z: Zone, x: number, w: number): boolean => {
    const [px, py] = z.b.worldToPlan(x, w);
    return spacesAt(z).some(([a, b, c, e]) => px >= a - EDGE && px <= c + EDGE && py >= b - EDGE && py <= e + EDGE);
  };
  /** The storey (x, y, z) is on, or null outdoors. */
  const zoneOf = (p: { x: number; y?: number; z: number }): Zone | null => {
    const y = p.y ?? moundAt(p.x, p.z);
    let best: Zone | null = null, bestD = 1.9;
    for (const b of d.buildings()) for (const l of b.navLevels) {
      const dy = Math.abs(y - l.base);
      if (dy >= bestD) continue;
      const z = { b, level: l.id, base: l.base };
      if (inside(z, p.x, p.z)) { best = z; bestD = dy; }
    }
    return best;
  };
  /** Storeys at a link's two ends (worked out once; null: outdoors). */
  const linkZones = new WeakMap<NavLink, [Zone | null, Zone | null]>();
  const zonesOf = (l: NavLink): [Zone | null, Zone | null] => {
    let z = linkZones.get(l);
    if (!z) linkZones.set(l, (z = [zoneOf(l.from), zoneOf(l.to)]));
    return z;
  };
  const same = (a: Zone | null, b: Zone | null): boolean => a === b || (!!a && !!b && a.b === b.b && a.level === b.level);

  interface Storey { grid: NavGrid; in: Uint8Array }
  const storeys = new WeakMap<HandBuiltBuilding, Map<string, Storey>>();
  /** A storey worked out before (`survey` it first). */
  const storey = (z: Zone): Storey => storeys.get(z.b)!.get(z.level)!;
  const survey = function* (z: Zone): Steps<Storey> {
    let m = storeys.get(z.b);
    if (!m) storeys.set(z.b, (m = new Map()));
    const have = m.get(z.level);
    if (have) return have;
    yield;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [a, b, c, e] of spacesAt(z)) for (const [px, py] of [[a, b], [c, b], [c, e], [a, e]] as const) {
      const [wx, wz] = z.b.planToWorld(px, py);
      x0 = Math.min(x0, wx); x1 = Math.max(x1, wx); z0 = Math.min(z0, wz); z1 = Math.max(z1, wz);
    }
    const onGround = Math.abs(z.base - moundAt((x0 + x1) / 2, (z0 + z1) / 2)) < 0.05;
    const g = new NavGrid(x0 - 1.5, z0 - 1.5, x1 + 1.5, z1 + 1.5, IN_CELL, onGround ? 0 : NaN, INDOOR_STEP);
    const og = outdoor();
    if (onGround) for (let i = 0; i < g.y.length; i++) g.y[i] = pit[og.at(g.x(i), g.z(i))] ? NaN : moundAt(g.x(i), g.z(i));
    const win = { x0: x0 - 2, z0: z0 - 2, x1: x1 + 2, z1: z1 + 2, y0: z.base - 0.7, y1: z.base + 2.2 };
    const near = (s: NavSolid): boolean => s.y0 < win.y1 && s.y1 > win.y0;
    const solids = solidsFromPhysics(d.physics, win);
    yield;
    for (const s of beside) if (s.x1 > win.x0 && s.x0 < win.x1 && s.z1 > win.z0 && s.z0 < win.z1) solids.push(s);
    solids.push(...z.b.navSolids(z.level));
    yield;
    yield* g.stack(solids.filter(near), PAD);
    yield* g.finish();
    const within = new Uint8Array(g.y.length);
    for (const ring of outlines(z)) g.fillRing(ring, 1, within);
    const s = { grid: g, in: within };
    m.set(z.level, s);
    return s;
  };

  // --- One end of the trip: from a spot inside a building out to the campus -------------------------
  interface Node {
    zone: Zone;
    cell: number;
    cost: number;
    field: NavField;
    parent: Node | null;
    /** The link between this storey and the parent's, and the parent's cell it is used at. */
    link: NavLink | null;
    parentCell: number;
  }
  interface Exit { x: number; y: number; z: number; cost: number; node: Node; cell: number; link: NavLink | null }
  interface End { nodes: Node[]; exits: Exit[] }

  /** The cell nearest a spot that the field reached. */
  const reach = (s: Storey, f: NavField, p: Spot, r: number): number => {
    return s.grid.around(p.x, p.y, p.z, r, 0.9).find((i) => f.g[i]! < Infinity) ?? -1;
  };
  /** `back`: the spot is the goal, so links are followed from where they arrive to where they start. */
  const explore = function* (p: Spot, zone: Zone, links: readonly NavLink[], back: boolean): Steps<End> {
    const done: Node[] = [], exits: Exit[] = [];
    const field = function* (z: Zone, at: Spot): Steps<{ cell: number; field: NavField } | null> {
      const s = yield* survey(z);
      let best: { cell: number; field: NavField } | null = null;
      const tried = new Set<number>();
      let n = 0;
      for (const c of s.grid.around(at.x, at.y, at.z, 3, 0.9)) {
        if (!s.in[c] || tried.has(c)) continue;
        const f = yield* s.grid.search(c, -1, (i) => !s.in[i]);
        // Nearest first, so a further one has to be a good deal bigger: the room next door (through the wall) is about as big as this one.
        if (!best || f.count > best.field.count * 3) best = { cell: c, field: f };
        // A spot boxed in by furniture: try the next bit of floor beside it.
        if (f.count > 400 || ++n >= 5) break;
        for (let i = 0; i < f.g.length; i++) if (f.g[i]! < Infinity) tried.add(i);
      }
      return best;
    };
    const open: Omit<Node, 'field' | 'cell'>[] & { at?: Spot }[] = [];
    const push = (zone2: Zone, at: Spot, cost: number, parent: Node | null, link: NavLink | null, parentCell: number): void => {
      open.push({ zone: zone2, cost, parent, link, parentCell, at } as (typeof open)[number]);
    };
    push(zone, p, 0, null, null, -1);
    while (open.length && done.length < 30) {
      open.sort((a, b) => a.cost - b.cost);
      const o = open.shift()! as Omit<Node, 'field' | 'cell'> & { at: Spot };
      // Far past the nearest way out: no better one to come.
      if (exits.length && o.cost > Math.min(...exits.map((e) => e.cost)) + 150) break;
      // This part of the storey is known already (another stairwell may lead to a part shut off from it).
      if (done.some((q) => same(q.zone, o.zone) && reach(storey(q.zone), q.field, o.at, 1.6) >= 0)) continue;
      const f = yield* field(o.zone, o.at);
      if (!f) continue;
      const node: Node = { zone: o.zone, cost: o.cost, parent: o.parent, link: o.link, parentCell: o.parentCell, ...f };
      done.push(node);
      const s = storey(o.zone), og = outdoor();
      // Ways out on foot: the first cells past the walls, one per doorway.
      const outs: number[] = [];
      for (let i = 0; i < s.in.length; i++) if (!s.in[i] && f.field.g[i]! < Infinity) outs.push(i);
      outs.sort((a, b) => f.field.g[a]! - f.field.g[b]!);
      const mine: Exit[] = [];
      let looked = 0;
      for (const i of outs) {
        if (looked % 16 === 0) yield;
        const x = s.grid.x(i), z = s.grid.z(i);
        if (mine.length >= 8) break;
        if (mine.some((e) => Math.hypot(e.x - x, e.z - z) < 3) || ++looked > 400) continue;
        // Where the campus grid takes over: in a straight walk from here, with no railing in between.
        const meet = og.around(x, s.grid.y[i]!, z, 1.6, 0.5).filter((k) => s.grid.clear(i, og.x(k), og.z(k)));
        const k = meet.find((q) => parts[q] === mainPart) ?? meet[0];
        if (k === undefined) continue;
        mine.push({ x: og.x(k), y: og.y[k]!, z: og.z(k), cost: node.cost + f.field.g[i]!, node, cell: i, link: null });
      }
      exits.push(...mine);
      for (const l of links) {
        const here = back ? l.to : l.from, there = back ? l.from : l.to;
        const [zf, zt] = zonesOf(l);
        if (!same(back ? zt : zf, o.zone)) continue;
        const i = reach(s, f.field, here, 1.6);
        yield;
        if (i < 0) continue;
        const cost = node.cost + f.field.g[i]! + l.cost, next = back ? zf : zt;
        if (next) push(next, there, cost, node, l, i);
        else exits.push({ ...there, cost, node, cell: i, link: l });
      }
    }
    return { nodes: done, exits };
  };

  interface Piece { pts: number[]; via: string | null }
  const flip = (p: number[]): number[] => {
    const out: number[] = [];
    for (let i = p.length - 3; i >= 0; i -= 3) out.push(p[i]!, p[i + 1]!, p[i + 2]!);
    return out;
  };
  const walk = (n: Node, cell: number): number[] => storey(n.zone).grid.path(n.field, cell);
  /** Start end: from the start to `cell` on node `n`'s storey. */
  const leaving = (n: Node, cell: number, via: string | null): Piece[] =>
    [...(n.parent ? leaving(n.parent, n.parentCell, n.link!.via) : []), { pts: walk(n, cell), via }];
  /** Goal end: from `cell` on node `n`'s storey to the goal. */
  const arriving = (n: Node, cell: number): Piece[] =>
    [{ pts: flip(walk(n, cell)), via: n.link?.via ?? null }, ...(n.parent ? arriving(n.parent, n.parentCell) : [])];

  /** How an end of the campus walk is reached: on foot at that very cell, put there by a link, or anywhere near. */
  type Way = 'foot' | 'link' | null;
  const wayOf = (e: Exit | null): Way => (!e ? null : e.link ? 'link' : 'foot');
  /** The course the route being worked out keeps to, as cells off it (kept: reroutes follow the same one). */
  let course: { line: readonly number[]; off: Uint8Array } | null = null;
  let off: Uint8Array | null = null;
  const COURSE_REACH = 4;
  // --- Across the campus ------------------------------------------------------------------------------
  /** `aDoor` / `bDoor`: that end is a way out of a building, so it has to be met exactly; elsewhere the nearest spot will do. */
  const across = function* (a: Spot, b: Spot, aDoor: Way, bDoor: Way): Steps<{ pts: number[]; cost: number } | null> {
    const g = outdoor();
    const near = (p: Spot, exact: Way, reach: number): number[] => {
      const c = g.around(p.x, p.y, p.z, exact === 'foot' ? 0.1 : 1.8, 0.6);
      return c.length || exact ? c : g.around(p.x, p.y, p.z, reach, 4.5);
    };
    // Both ends on ground that is joined up (the open campus rather than some closed-off corner).
    const pick = (p: Spot, exact: Way, reach: number): number[] => {
      const c = near(p, exact, reach), open = c.find((i) => parts[i] === mainPart);
      return open !== undefined ? [open] : c;
    };
    const froms = pick(a, aDoor, 15);
    let goals = pick(b, bDoor, 15);
    const joined = (): [number, number] | null => {
      for (const f of froms) for (const t of goals) if (parts[f] === parts[t]) return [f, t];
      return null;
    };
    let ends = joined();
    // A building that stays shut: the nearest ground outside its walls.
    if (!ends && !bDoor) { goals = pick(b, bDoor, 70); ends = joined(); }
    if (!ends) return null;
    const f = yield* g.search(ends[0], ends[1], undefined, off);
    yield;
    return { pts: g.path(f, ends[1], off), cost: f.g[ends[1]]! };
  };

  const build = (pieces: Piece[], partial: boolean): NavRoute => {
    // Stretches walked without using anything are one.
    const legs: Piece[] = [];
    for (const p of pieces) {
      const last = legs[legs.length - 1];
      if (last && last.via === null) { last.pts.push(...p.pts); last.via = p.via; } else legs.push({ pts: [...p.pts], via: p.via });
    }
    // Standing right at the stairs / door already: still a line, so its marker shows.
    for (const l of legs) if (l.pts.length === 3) l.pts.push(...l.pts);
    return routeOf(legs, partial);
  };

  /** Stand-ins for goals in rooms one cannot get into. */
  const instead = new Map<string, Spot>();
  const solve = function* (from: Spot, goal: Spot, zg: Zone | null, A: End | null, links: readonly NavLink[]): Steps<Piece[] | null> {
    const key = `${goal.x},${goal.y},${goal.z},${links.length}`;
    const B = !zg ? null : lastGoal?.key === key ? lastGoal.end : yield* explore(goal, zg, links, true);
    if (B) lastGoal = { key, end: B };
    let best: { cost: number; pieces: () => Piece[] } | null = null;
    // Without leaving the building.
    if (A && zg) for (const n of A.nodes) {
      if (!same(n.zone, zg)) continue;
      const i = reach(storey(zg), n.field, goal, 1.5);
      if (i >= 0) { const cost = n.cost + n.field.g[i]!; if (!best || cost < best.cost) best = { cost, pieces: () => leaving(n, i, null) }; }
    }
    // Over the campus: the best pair of doors, tried in order of how short they could be.
    type Door = { p: Spot; cost: number; exit: Exit | null };
    const doors = (e: End | null, p: Spot): Door[] => (e ? e.exits.map((x) => ({ p: x, cost: x.cost, exit: x })) : [{ p, cost: 0, exit: null }]);
    const pairs = doors(A, from).flatMap((a) => doors(B, goal).map((b) => ({ a, b, bound: a.cost + b.cost + Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z) })));
    pairs.sort((p, q) => p.bound - q.bound);
    let walked = 0;
    for (const { a, b, bound } of pairs.slice(0, 40)) {
      if (best && bound >= best.cost) break;
      const mid = yield* across(a.p, b.p, wayOf(a.exit), wayOf(b.exit));
      if (!mid) continue;
      if (++walked > 4) break;
      const cost = a.cost + b.cost + mid.cost;
      if (best && cost >= best.cost) continue;
      best = {
        cost,
        pieces: () => [
          ...(a.exit ? leaving(a.exit.node, a.exit.cell, a.exit.link?.via ?? null) : []),
          { pts: mid.pts, via: b.exit?.link?.via ?? null },
          ...(b.exit ? arriving(b.exit.node, b.exit.cell) : []),
        ],
      };
    }
    yield;
    return best ? best.pieces() : null;
  };
  const routeSteps = function* (from: Spot, to: { x: number; y?: number; z: number }, line?: readonly number[] | null): Steps<NavRoute | null> {
    yield* refresh();
    if (line && course?.line !== line) course = { line, off: outdoor().offCourse(line, COURSE_REACH) };
    off = line ? course!.off : null;
    const links = d.links();
    let goal: Spot = { x: to.x, y: to.y ?? moundAt(to.x, to.z), z: to.z };
    const zs = zoneOf(from), zg = zoneOf(goal);
    let partial = false;
    if (zg && to.y === undefined) goal.y = zg.base; // a ground floor up a few steps
    if (!zg && goal.y < 2) {
      const block = d.blocks.find((b) => inRing(goal.x, goal.z, b.ring));
      if (block) { partial = true; if (block.door) goal = { x: block.door.x, y: moundAt(block.door.x, block.door.z), z: block.door.z }; }
    }
    const A = zs ? yield* explore(from, zs, links, false) : null;
    const id = `${goal.x},${goal.y},${goal.z}`;
    const pieces = yield* solve(from, instead.get(id) ?? goal, zg, A, links);
    if (pieces || !zg) return pieces && build(pieces, partial);
    // A room that is locked or shut off: the nearest floor you can get to.
    const s = yield* survey(zg), seen = new Set<number>();
    let tries = 0;
    for (const c of s.grid.around(goal.x, goal.y, goal.z, 30, 0.9)) {
      if (!s.in[c] || seen.has(c)) continue;
      const f = yield* s.grid.search(c, -1, (k) => !s.in[k]);
      for (let k = 0; k < f.g.length; k++) if (f.g[k]! < Infinity) seen.add(k);
      if (f.count < 60) continue;
      const spot = { x: s.grid.x(c), y: s.grid.y[c]!, z: s.grid.z(c) };
      const p = yield* solve(from, spot, zg, A, links);
      if (p) { instead.set(id, spot); return build(p, partial); }
      if (++tries >= 8) break;
    }
    // No way onto that storey at all: as far as the building.
    const p = yield* solve(from, { x: goal.x, y: moundAt(goal.x, goal.z), z: goal.z }, null, A, links);
    return p && build(p, partial);
  };
  let job: Steps<NavRoute | null> | null = null;
  return {
    indoors: (p) => zoneOf(p) !== null,
    prepare(ms) {
      const end = performance.now() + ms;
      while (!outdoorStep()) if (performance.now() >= end) return false;
      return true;
    },
    holds(leg) {
      if (upkeep || job) return true; // a new route is on its way
      const had = taken.size, count = colliderCount;
      if (outGrid) finishSteps(takeGround(outGrid));
      return !outGrid || (had === taken.size && count === colliderCount) || outGrid.holds(leg);
    },
    route(from, to, line) {
      job = null; // the two would share their search arrays
      return finishSteps(routeSteps(from, to, line));
    },
    begin(from, to, line) { job = routeSteps(from, to, line); },
    advance(ms) {
      if (!job) return null;
      const end = performance.now() + ms;
      do {
        const r = job.next();
        if (r.done) { job = null; return r.value; }
      } while (performance.now() < end);
      return undefined;
    },
  };
}
