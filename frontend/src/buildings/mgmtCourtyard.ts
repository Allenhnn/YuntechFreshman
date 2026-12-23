import { mergeStatic } from '../core/staticMerge';
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  ClampToEdgeWrapping,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  Path,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  RingGeometry,
  SRGBColorSpace,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type Material,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { CampusBuilding, Ring } from '../campus/campusTypes';
import type { BuildingSource } from './buildingTypes';
import type { HandBuiltBuilding, Seat } from './buildingWorld';
import type { DoorSpec } from './autoDoors';
import { createPlanTransform } from './planTransform';

/**
 * 管理學院中庭: the courtyard between 管理一館, 二館 and 三館, laid out in 管理二館's plan frame
 * (plan +x runs south, plan +y runs west) after the handbook 1F plan and the site photos:
 *  - a white grid-tiled plaza in the crook of 二館's L, with a round emblem plaza, lawns,
 *    timber decks and planters;
 *  - a sunken moat (3.2 m deep) along its east edge under the plaza wall (dark glazed bays into the
 *    undercroft), lawns at brick level east of it, and the crossing in the site photo: granite steps
 *    down from the brick plaza to a landing over the moat, a red stair with red handrails up through
 *    the wall to the plaza, and granite stairs down to the moat floor either side of the landing;
 *  - a brick-paved plaza east of the garden with drainage grates and a manhole;
 *  - a free-standing concrete colonnade along the north edge, a glass-roofed pavilion at its west end
 *    and, beside it, a semicircular sunken court ringed by a curved blue glass canopy (空拍照
 *    2026-12-04).
 * The campus ground is cut open over the garden and the sunken court (see courtPit), and the ground
 * collider is ignored there so the player can walk down.
 */
const D = -3.2; // garden floor
// x0, y0, x1, y1: the moat. Its north end starts south of the deck along 雲鄉's south side (使用者照片 2026-12-16).
const PIT: readonly [number, number, number, number] = [11.9, -1, 38, 3]; // north end at 雲鄉's column line (使用者 2026-12-19)
/** Edge of the brick plaza; lawns run from here to the moat. */
const BRICK_Y = -6;
/**
 * The crossing (photo of the east side): granite steps down from the brick plaza (`approach` steps)
 * to a landing at height `h` over the moat (to plan y `landing`), a red stair up through the plaza
 * wall (half-width `stair`), granite stairs down to the moat floor either side.
 */
// The landing two steps (0.3 m) above the sunken statue court (COURT_LOW −1.4; 使用者照片 2026-12-17).
const BR = { x: 23, half: 2.6, stair: 2.3, h: -1.1, landing: 1.0, approach: 2 };
/**
 * The raised deck the red stair climbs to (site photo: the stair rises a full flight above the brick
 * plaza): a strip behind the moat wall, UP above the street, from plan y 3.3 to DECK_Y1, over the
 * moat's length; the red stair cuts into it up to RED_TOP; two flights lead down its north edge.
 */
// 使用者 2026-12-17: the raised deck was too high; it is level with the plaza now (no deck block, flights or rails; the
// moat's west wall is a plain parapet, the red stair climbs from the landing to the plaza).
const UP = 0;
const DECK_Y1 = 11;
// Six steps (使用者 2026-12-17: 樓梯會吃人): with the deck level with the plaza the stair has to reach the plaza before the
// moat ends (PIT[3]); past that the ground is not cut open and a longer stair sank below it.
const RED_N = 8, RED_TREAD = 0.25; // from the landing up to the plaza, reaching it at the moat's edge (y 3)
const RED_TOP = BR.landing + RED_N * RED_TREAD;
const DOWN_N = 9, DOWN_TREAD = 0.3;
/** The deck's two flights down its west edge to the plaza [x0, x1]. */
const DOWN_NORTH: readonly [number, number] = [20, 26];
const DOWN_WEST: readonly [number, number] = [13.4, 16.4];
/** The deck's north end: held back from the moat's end wall so the plaza in front of 雲鄉's glass front stays flat
 * (衛星圖＋街景 2026-12-16), up to the turf oval. */
const DECK_X0 = 13;
/** No trees anywhere in the courtyard [x0, y0, x1, y1]. */
const COURT: readonly [number, number, number, number] = [-11, -15, 40.5, 42];
/**
 * The walk east (使用者 2026-12-04): a colonnade deck from the top of 雲鄉's stair block (plan y WALK_START) east over
 * the brick plaza to 管理三館's west wall at plan y WALK_END, plan x EAST_X0..EAST_X1.
 */
const WALK_END = -30;
const WALK_START = -15.5;
const EAST_X0 = 4.3, EAST_X1 = 12.6;
const ARC_SEG = 24;

/**
 * 雲鄉, its stair block and the amphitheatre behind it (衛星圖＋街景 2026-12-16; 使用者街景照片 30 張). They line up with
 * 管理三館, about 11° off 管理二館's plan frame, so they are laid out north-up in world coordinates (x east, z south):
 *  - 雲鄉: a one-storey glazed study room, 17.7 × 7.5 m, its glass front and light-blue striped awning facing south
 *    over the plaza, a skylight of white panels over the middle of its roof, high windows at the back;
 *  - the stair block at its east end: a concrete frame in two bays, the flight in the west bay climbing north from the
 *    plaza to the deck the walk east starts from, a passage through the east bay;
 *  - the amphitheatre: a half-round of seating steps north of 雲鄉 down to a stage in front of 雲鄉's back wall (teal
 *    「管理學院」 hoarding), ringed by a canopy of concrete posts carrying blue glass; its west end opens at floor level
 *    into a sunken court in front of 管理三館's lower floor, with an undercroft under a curved deck on its west side.
 */
const YX = { x0: -195.2, x1: -177.5, z0: -196.8, z1: -189.3 };
/** The deck along 雲鄉's south side: from 雲鄉's south wall (YX.z1) to DECK_Z1, west face flush with 雲鄉's front,
 * east end at STAIR_X1 where it meets the walk east. */
const STAIR_X1 = -171.4;
const DECK_Z1 = -183.8;
const AMPH = { x: -189.1, z: YX.z0, r: 12.8, r0: 4.6, d: -2.7, steps: 12 };
const AMPH_R = AMPH.r + 0.3; // outer face of the rim wall
const CANOPY = { rIn: AMPH.r + 0.15, rOut: 15.2, hi: 4.4, lo: 4.0 };
/** The seating stops at this angle (a sloping granite cheek wall); west of it the floor runs on into the sunken court. */
const AMPH_W = 2.6;
/** The amphitheatre's east end (使用者街景 2026-12-17): the seating starts at PH0 (a cheek wall); between 雲鄉's east wall
 * and a round-window wall a stair well from the colonnade under the deck down to the floor, x0..x1, its head at z top. */
const PH0 = 0.5;
const WELL = { x0: YX.x1, x1: -173.0, top: -189.6 };
/**
 * The colonnade at 雲鄉's east end lies lower than the passage under the deck and the plaza (使用者照片 2026-12-17 圖二:
 * 走道上有一段往上的階梯): a pocket `y` deep from 雲鄉's east end (and its south wall) to rx1 north of the deck, with
 * steps up west into the passage (from sx0) and east under the bridge (to ex1), the ramp rising out of it northwards.
 */
const POCK = { y: -1.4, n: 9, tread: 0.32, rx1: -170.0 } as const;
const POCK_SX0 = YX.x1 - (POCK.n - 1) * POCK.tread, POCK_EX1 = POCK.rx1 + (POCK.n - 1) * POCK.tread;
/** The walk under the bridge on to 管一 lies at the pocket's level too, out to STRIP_X1 (管一 X 63.2; 使用者 2026-12-18:
 *  弄得跟雕像中庭一樣低), and on north of the bridge out to the lawn (使用者 2026-12-18: 通道一路低到草地). */
const STRIP_X1 = -158.3;
/** 管理一館 plan frame (X west, Y north): the low ground north of the court, east edge, lawn bank, west edge. */
export const LOW_N = { x0: 62.3, bank0: 72.4, bank1: 76.4, x1: 74.65, well: 64.62 } as const;
/** West of the court's south-west corner, 管一 plan frame: the court's floor runs on to 管二's wall here, with a flight
 *  up to the landing at 管二's door (使用者照片 2026-12-18 圖三、四、七). */
export const YARD = { x0: 93.0, x1: 104.7, y0: 15.25, y1: 23.5 } as const;
function inPocket(x: number, z: number): boolean {
  if (z < YX.z1) return x > YX.x1 && x < POCK.rx1 && z > AMPH.z;
  return z < DECK_Z1 && x > POCK_SX0 && x < STRIP_X1;
}
/**
 * The statue court (雕像中庭) between 管理一館, 管理二館's south wing, 雲鄉's deck and the moat lies a storey below
 * the plaza in front of 雲鄉 (使用者照片「管院外面中央紅樓梯上面廣場／下面空地」2026-12-17): its floor at COURT_LOW, level
 * with the pocket under 雲鄉's deck, which opens straight onto it; steps up to 管一's 穿廊 and out under the sky bridge;
 * the red stair's landing two steps above it.
 */
export const COURT_LOW = POCK.y;
type P2 = [number, number];
/** What runs along each edge of the court's floor outline: nothing (open, or something else stands there), a plain
 * skirt where a building stands on the edge, or a retaining wall with a rail where the ground beyond is at plaza level. */
export type CourtEdge = 'open' | 'skirt' | 'rail';
/**
 * The court's outline in world coordinates. `floor` is the floor itself (it leaves out the moat and the red stair's
 * approach); `hole` also takes in the moat, for cutting the ground. Each `floor` edge i (point i to i + 1) has `edges[i]`.
 */
export function courtOutline(yf: YxFrame, mbToWorld: (x: number, y: number) => P2, maToWorld: (x: number, y: number) => P2): { floor: P2[]; edges: CourtEdge[]; hole: P2[] } {
  const D = (x: number, z: number): P2 => yf.T(x, z), P = mbToWorld, A = maToWorld;
  const cheek0 = BR.x - BR.half - 0.3, cheek1 = BR.x + BR.half + 0.3;
  const tail: [P2, CourtEdge][] = [ // from the moat's south end round 管一 to the pocket's east corner
    // West of the court's south-west corner the court runs on to 管二's wall (YARD), the landing at its door built up there.
    [P(PIT[2], PIT[1]), 'skirt'], [A(YARD.x0, YARD.y1 - 0.1), 'skirt'], [A(YARD.x1, YARD.y1 + 0.1), 'open'], [A(YARD.x1 + 0.05, YARD.y0), 'skirt'],
    [A(YARD.x0 - 0.26, YARD.y0 - 0.05), 'skirt'], // its rail is gone (使用者 2026-12-19 圖五：飄起來的竿子刪掉)
    // The way under the sky bridge is down at the court's level too, between the planters at the two buildings' feet,
    // out to the lawn at its south end; a flight down from each door's walkway (使用者 2026-12-19 圖八～十).
    [A(92.7, 14), 'skirt'], [A(92.75, -2.6), 'open'], [A(81.4, -2.6), 'skirt'], [A(81.4, 11.8), 'open'], [A(80.05, 11.8), 'open'],
    [A(80.05, 14), 'skirt'], [A(64.5, 14), 'skirt'], [A(64.5, 18), 'skirt'],
    [A(61.5, 18), 'skirt'], [A(61.5, 21), 'skirt'], [A(54.5, 21), 'skirt'], [A(54.5, 24.5), 'skirt'], [A(41, 24.5), 'open'],
    // North side: 管一's north arcade (at 0) ends at Y 52.8; a bare edge, no wall or rail (使用者 2026-12-18). Then the
    // low ground under the bridge and north of it out to the lawn's bank, back round the ramp walk to the pocket.
    [A(41, 52.8), 'skirt'], [A(LOW_N.x0, 52.8), 'skirt'], [A(LOW_N.x0, LOW_N.bank1), 'open'], [A(LOW_N.x1, LOW_N.bank1), 'skirt'],
    [A(LOW_N.x1, LOW_N.well), 'open'], [D(POCK.rx1, AMPH.z), 'open'], [D(POCK.rx1, YX.z1), 'open'], [D(POCK_EX1, YX.z1), 'open'],
    [D(POCK_EX1, DECK_Z1), 'open'],
  ];
  const floor: [P2, CourtEdge][] = [ // east of the pocket a bare edge too (使用者 2026-12-18)
    // The wall along 雲鄉's column line, straight, on to the moat's end (使用者 2026-12-19 圖一、二).
    [D(POCK_SX0, DECK_Z1), 'skirt'], [D(POCK_SX0, DECK_Z1 - 0.3), 'skirt'], [P(PIT[0], PIT[1]), 'open'], [P(cheek0, PIT[1]), 'open'], [P(cheek0, BRICK_Y), 'open'],
    [P(cheek1, BRICK_Y), 'open'], [P(cheek1, PIT[1]), 'open'], ...tail,
  ];
  const hole: P2[] = [D(POCK_SX0, DECK_Z1), D(POCK_SX0, DECK_Z1 - 0.3), P(PIT[0], PIT[1]), P(PIT[0], PIT[3]), P(PIT[2], PIT[3]), ...tail.map(([p]) => p)];
  return { floor: floor.map(([p]) => p), edges: floor.map(([, e]) => e), hole };
}
/** The sunken court west of the amphitheatre, at its floor level: x0..x1, z0 (管理三館's south wall) .. z1 (the chord). */
const SUNK = { x0: -216.5, x1: AMPH.x + AMPH_R * Math.cos(AMPH_W), z0: -212.3, z1: YX.z0 };
/** West side of the sunken court: the undercroft's back wall, and the deck's curved front edge (bulging east mid-way). */
const UNDER = { back: SUNK.x0, front: -212.6, bulge: 1.6 };

function inMoat(px: number, py: number): boolean {
  if (px >= PIT[0] && px <= PIT[2] && py >= PIT[1] && py <= PIT[3]) return true;
  return Math.abs(px - BR.x) <= BR.half + 0.3 && py >= BRICK_Y && py <= PIT[1]; // the approach
}

/** World point on the amphitheatre's round side: phi 0 = east end, π/2 = north, π = west end. */
function amphPt(r: number, phi: number): [number, number] {
  return [AMPH.x + r * Math.cos(phi), AMPH.z - r * Math.sin(phi)];
}

/** World arc of the amphitheatre at radius r from phi `from` to `to`. */
function amphArc(r: number, to = Math.PI, from = 0): [number, number][] {
  const n = Math.max(2, Math.round(((to - from) / Math.PI) * ARC_SEG * 2));
  return Array.from({ length: n + 1 }, (_, i) => amphPt(r, from + ((to - from) * i) / n));
}

/** World outline of the whole opening: the seating half-round as far as AMPH_W, then the sunken court. */
function pitOutline(): [number, number][] {
  return [[AMPH.x + AMPH_R, AMPH.z], ...amphArc(AMPH_R, AMPH_W).slice(1), [SUNK.x1, SUNK.z0], [SUNK.x0, SUNK.z0], [SUNK.x0, SUNK.z1],
    [WELL.x0, AMPH.z], [WELL.x0, YX.z1], [POCK_SX0, YX.z1], [POCK_SX0, DECK_Z1], [POCK_EX1, DECK_Z1], [POCK_EX1, YX.z1],
    [POCK.rx1, YX.z1], [POCK.rx1, AMPH.z]];
}

function inPoly(x: number, z: number, poly: readonly (readonly [number, number])[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]!, [xj, zj] = poly[j]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

/** Plan outline of the moat with the approach notch. */
function moatOutline(): [number, number][] {
  return [[PIT[2], PIT[1]], [PIT[2], PIT[3]], [PIT[0], PIT[3]], [PIT[0], PIT[1]],
    [BR.x - BR.half - 0.3, PIT[1]], [BR.x - BR.half - 0.3, BRICK_Y], [BR.x + BR.half + 0.3, BRICK_Y], [BR.x + BR.half + 0.3, PIT[1]]];
}

/** Clip a polygon to the rectangle x0..x1, y0..y1 (Sutherland–Hodgman). */
function clipToRect(poly: [number, number][], x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const edges: ((p: [number, number]) => number)[] = [(p) => p[0] - x0, (p) => x1 - p[0], (p) => p[1] - y0, (p) => y1 - p[1]];
  let out = poly;
  for (const inside of edges) {
    const src = out;
    out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[i]!, b = src[(i + 1) % src.length]!, da = inside(a), db = inside(b);
      if (da >= 0) out.push(a);
      if (da >= 0 !== db >= 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    if (out.length < 3) return [];
  }
  return out;
}

/**
 * 雲鄉's frame. Everything from YX to SUNK is drawn north-up (x east, z south), then the whole group is turned about the
 * amphitheatre's centre into 管理二館's plan frame, so the deck along 雲鄉's south side meets the walk east square
 * (使用者 2026-12-16: 粉色那塊太斜，要接上橘色那塊). T maps a drawing point to the world, inv the other way.
 */
export interface YxFrame { th: number; T(x: number, z: number): [number, number]; inv(x: number, z: number): [number, number] }
export function yxFrame(src: BuildingSource): YxFrame {
  const xf = createPlanTransform(src);
  const [ax, az] = xf.toWorld(0, 0), [bx, bz] = xf.toWorld(0, -1); // plan −y = east in the drawing
  const th = Math.atan2(-(bz - az), bx - ax), c = Math.cos(th), s = Math.sin(th), px = AMPH.x, pz = AMPH.z;
  return {
    th,
    T: (x, z) => [px + (x - px) * c + (z - pz) * s, pz - (x - px) * s + (z - pz) * c],
    inv: (x, z) => [px + (x - px) * c - (z - pz) * s, pz + (x - px) * s + (z - pz) * c],
  };
}

/** World line of 管理三館's south wall: the sunken court's north wall, turned with the frame (two points). */
export function mgmt3SouthLine(src: BuildingSource): [number, number, number, number] {
  const f = yxFrame(src);
  return [...f.T(SUNK.x0, SUNK.z0 - 0.3), ...f.T(SUNK.x1, SUNK.z0 - 0.3)];
}

/** World-space openings for the campus ground, a point test for the ground collider, and the no-tree rings. */
export function courtPit(src: BuildingSource, maSrc?: BuildingSource): { rings: Ring[]; contains(x: number, z: number): boolean; treeFree: Ring; walkwayFree: Ring; yunxiangFree: Ring } {
  const xf = createPlanTransform(src);
  const f = yxFrame(src);
  const [x0, y0, x1, y1] = COURT;
  const R = CANOPY.rOut + 4; // the canopy and the ramp walk round it
  let pit = pitOutline().map(([x, z]) => f.T(x, z));
  const rings: Ring[] = [];
  if (maSrc) {
    // One opening for the amphitheatre, the pocket, the statue court and the moat: the court's outline goes in where the
    // pocket's south edge was (the two share it).
    const xa = createPlanTransform(maSrc);
    const { hole } = courtOutline(f, (x, y) => xf.toWorld(x, y), (x, y) => xa.toWorld(x, y));
    const drawn = pitOutline(), i = drawn.findIndex(([x, z]) => x === POCK_SX0 && z === DECK_Z1);
    pit = [...pit.slice(0, i + 1), ...hole.slice(1, -1), ...pit.slice(i + 1)];
  } else rings.push(moatOutline().flatMap(([x, y]) => xf.toWorld(x, y)));
  rings.push(pit.flat());
  return {
    rings,
    contains(x, z) {
      if (inPoly(x, z, pit)) return true;
      const [px, py] = xf.toPlan(x, z);
      return inMoat(px, py);
    },
    treeFree: [...xf.toWorld(x0, y0), ...xf.toWorld(x1, y0), ...xf.toWorld(x1, y1), ...xf.toWorld(x0, y1)],
    // The colonnade's run east to 管理三館.
    walkwayFree: [EAST_X0 - 1, WALK_END - 1, EAST_X1 + 1, WALK_END - 1, EAST_X1 + 1, WALK_START + 1, EAST_X0 - 1, WALK_START + 1].reduce<number[]>(
      (out, v, i, a) => (i % 2 ? out : [...out, ...xf.toWorld(v, a[i + 1]!)]), []),
    // 雲鄉, its stair block and the amphitheatre with its canopy.
    yunxiangFree: ([[SUNK.x0 - 1, AMPH.z - R], [STAIR_X1 + 2.5, AMPH.z - R], [STAIR_X1 + 2.5, DECK_Z1 + 1], [SUNK.x0 - 1, DECK_Z1 + 1]] as const)
      .flatMap(([x, z]) => f.T(x, z)),
  };
}

/** 雲鄉 (the glazed study room on the courtyard's north side) as a map-only campus building: named on the map,
 *  searchable and shown in the area banner, never extruded (it is drawn by this file). */
export const YUNXIANG = '雲鄉';
export function yunxiangMark(src: BuildingSource): CampusBuilding {
  const { x0, x1, z0, z1 } = YX;
  const f = yxFrame(src);
  // CCW in x/z like every other campus building (a rotation keeps the winding).
  const outer = ([[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as const).flatMap(([x, z]) => f.T(x, z));
  return { id: -4101, name: YUNXIANG, outer, holes: [], height: 3.5, levels: 1, inCampus: true, replacedBy: 'mb', sealed: true };
}

/** Triangle soup in group-local coordinates (x = plan x, y up, z = plan y), shared by meshes and trimesh colliders. */
export class Soup {
  readonly p: number[] = [];
  quad(a: number[], b: number[], c: number[], d: number[]): void {
    this.p.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  geometry(uvScale = 1): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.p, 3));
    const uv: number[] = [];
    for (let i = 0; i < this.p.length; i += 3) uv.push(this.p[i]! / uvScale, this.p[i + 2]! / uvScale);
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  }
}

export function canvasTex(tracker: ResourceTracker, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) paint(g);
  const t = tracker.texture(new CanvasTexture(c));
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

export function speckle(g: CanvasRenderingContext2D, w: number, h: number, n: number, colors: string[], seed: number): void {
  let s = seed;
  const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[i % colors.length]!;
    g.globalAlpha = 0.15 + r() * 0.3;
    g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
  g.globalAlpha = 1;
}

export function createMgmtCourtyard(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, mb: HandBuiltBuilding, maDoor?: [number, number], maToWorld?: (x: number, y: number) => [number, number]): { dispose(): void; seats: Seat[]; doors: DoorSpec[] } {
  const doors: DoorSpec[] = [];
  /** Chairs, stools and the bench in 雲鄉 (使用者 2026-12-17: 雲寶寶 can sit down there). */
  const seats: Seat[] = [];
  const [ox, oz] = mb.planToWorld(0, 0), [px1, pz1] = mb.planToWorld(1, 0);
  const yaw = -Math.atan2(pz1 - oz, px1 - ox);
  const g = new Group();
  g.name = 'MGMT courtyard';
  g.position.set(ox, 0, oz);
  g.rotation.y = yaw; // local +x = plan +X, local +z = plan +Y
  scene.add(g);
  const colliders: RAPIER.Collider[] = [];
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
  const rot = { x: q.x, y: q.y, z: q.z, w: q.w };
  /** Axis-aligned solid in plan coordinates: x range, y (height) range, plan-y range. */
  const solid = (x0: number, x1: number, h0: number, h1: number, y0: number, y1: number): void => {
    const [wx, wz] = mb.planToWorld((x0 + x1) / 2, (y0 + y1) / 2);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid((x1 - x0) / 2, (h1 - h0) / 2, (y1 - y0) / 2).setTranslation(wx, (h0 + h1) / 2, wz).setRotation(rot),
    )));
  };
  const trimesh = (soup: Soup): void => {
    const v = new Float32Array(soup.p.length);
    for (let i = 0; i < soup.p.length; i += 3) {
      const [wx, wz] = mb.planToWorld(soup.p[i]!, soup.p[i + 2]!);
      v[i] = wx;
      v[i + 1] = soup.p[i + 1]!;
      v[i + 2] = wz;
    }
    const idx = new Uint32Array(v.length / 3).map((_, i) => i);
    colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.trimesh(v, idx))));
  };

  // --- Materials ---------------------------------------------------------------------------------
  const std = (o: ConstructorParameters<typeof MeshStandardMaterial>[0]): MeshStandardMaterial => tracker.material(new MeshStandardMaterial({ side: DoubleSide, ...o }));
  const concreteTex = canvasTex(tracker, 128, 128, (c) => {
    c.fillStyle = '#b9b7b0';
    c.fillRect(0, 0, 128, 128);
    speckle(c, 128, 128, 900, ['#8d8b85', '#d3d0c8', '#77756f'], 7);
  });
  const concrete = std({ map: concreteTex, roughness: 0.9 });
  // White mosaic squares framed by grey bands, one 3 m bay per repeat.
  const tileTex = canvasTex(tracker, 256, 256, (c) => {
    c.fillStyle = '#8f9192';
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#e9e9e4';
    c.fillRect(14, 14, 228, 228);
    c.strokeStyle = 'rgba(150,150,145,0.55)';
    c.lineWidth = 1;
    for (let i = 14; i <= 242; i += 9.5) {
      c.beginPath(); c.moveTo(i, 14); c.lineTo(i, 242); c.stroke();
      c.beginPath(); c.moveTo(14, i); c.lineTo(242, i); c.stroke();
    }
    speckle(c, 256, 256, 600, ['#a9aaa6', '#ffffff', '#6f7172'], 11);
  });
  tileTex.repeat.set(1 / 3, 1 / 3);
  const tile = std({ map: tileTex, roughness: 0.7 });
  // Worn red-brown concrete pavers in a broken bond.
  const brickTex = canvasTex(tracker, 256, 256, (c) => {
    c.fillStyle = '#4a3a36';
    c.fillRect(0, 0, 256, 256);
    let s = 3;
    const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    const tones = ['#7b5a52', '#6a4b45', '#8a6a5f', '#5d4641', '#94786b', '#735950'];
    for (let row = 0; row < 16; row++) {
      for (let col = -1; col < 9; col++) {
        const x = col * 32 + (row % 2) * 16, y = row * 16;
        c.fillStyle = tones[Math.floor(r() * tones.length)]!;
        c.fillRect(x + 1, y + 1, 30, 14);
      }
    }
    speckle(c, 256, 256, 800, ['#2f2523', '#a08a80'], 5);
  });
  brickTex.repeat.set(1 / 4, 1 / 4);
  const brick = std({ map: brickTex, roughness: 0.95 });
  const grassTex = canvasTex(tracker, 128, 128, (c) => {
    c.fillStyle = '#4f8a3a';
    c.fillRect(0, 0, 128, 128);
    speckle(c, 128, 128, 1500, ['#3e7330', '#6aa84c', '#2f5f25', '#7dbb5a'], 13);
  });
  grassTex.repeat.set(1 / 2, 1 / 2);
  const grass = std({ map: grassTex, roughness: 1 });
  const woodTex = canvasTex(tracker, 128, 128, (c) => {
    c.fillStyle = '#b97a55';
    c.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 16) {
      c.fillStyle = 'rgba(70,40,25,0.55)';
      c.fillRect(0, y, 128, 2);
    }
    speckle(c, 128, 128, 500, ['#9c6243', '#d39a72'], 17);
  });
  woodTex.repeat.set(1 / 1.6, 1 / 1.6);
  const wood = std({ map: woodTex, roughness: 0.75 });
  const terracotta = std({ color: 0xc2604a, roughness: 0.8 });
  const nosing = std({ color: 0xe0a080, roughness: 0.8 });
  const redSteel = std({ color: 0xa83a48, roughness: 0.45, metalness: 0.4 });
  // Speckled granite (the approach and landing).
  const graniteTex = canvasTex(tracker, 128, 128, (c) => {
    c.fillStyle = '#c9c8c4';
    c.fillRect(0, 0, 128, 128);
    speckle(c, 128, 128, 2600, ['#3d3d3f', '#ffffff', '#86868a', '#e8e6e0'], 23);
  });
  const granite = std({ map: graniteTex, roughness: 0.85 });
  const graniteEdge = std({ map: graniteTex, color: 0xdedcd6, roughness: 0.7 });
  const steel = std({ color: 0xa6abaf, roughness: 0.35, metalness: 0.7 });
  const dark = std({ color: 0x15171a, roughness: 0.9 });
  const gratingTex = canvasTex(tracker, 64, 64, (c) => {
    c.fillStyle = '#2a2d30';
    c.fillRect(0, 0, 64, 64);
    c.fillStyle = '#8c9296';
    for (let i = 0; i < 64; i += 6) c.fillRect(i, 0, 2, 64);
    c.fillRect(0, 0, 64, 3);
    c.fillRect(0, 32, 64, 2);
  });
  gratingTex.repeat.set(1 / 0.6, 1 / 0.6);
  const grating = std({ map: gratingTex, roughness: 0.5, metalness: 0.5 });
  const shrub = std({ color: 0x3f7a33, roughness: 0.9, flatShading: true });
  const emblemTex = canvasTex(tracker, 512, 512, (c) => {
    c.fillStyle = '#c9c8c2';
    c.beginPath(); c.arc(256, 256, 256, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(120,120,115,0.6)'; // cobble ring
    for (let r = 214; r < 256; r += 10) { c.beginPath(); c.arc(256, 256, r, 0, Math.PI * 2); c.stroke(); }
    c.strokeStyle = '#6f706c'; c.lineWidth = 6;
    c.beginPath(); c.arc(256, 256, 212, 0, Math.PI * 2); c.stroke();
    c.fillStyle = '#e4e3dd';
    c.beginPath(); c.arc(256, 256, 208, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(160,160,155,0.5)'; c.lineWidth = 1;
    for (let i = 48; i < 470; i += 9) { c.beginPath(); c.moveTo(i, 40); c.lineTo(i, 472); c.stroke(); c.beginPath(); c.moveTo(40, i); c.lineTo(472, i); c.stroke(); }
    // The emblem: a red-brick band with a teal chevron across it.
    c.fillStyle = '#c47a5c';
    c.fillRect(120, 150, 272, 210);
    c.fillStyle = '#8fb3a4';
    c.beginPath(); c.moveTo(120, 300); c.lineTo(200, 220); c.lineTo(256, 270); c.lineTo(312, 220); c.lineTo(392, 300); c.lineTo(392, 360); c.lineTo(312, 280); c.lineTo(256, 330); c.lineTo(200, 280); c.lineTo(120, 360); c.closePath(); c.fill();
    c.fillStyle = '#ffffff';
    c.fillRect(150, 196, 120, 6);
    speckle(c, 512, 512, 2500, ['#8a8a85', '#ffffff', '#4d4d4a'], 19);
  });
  emblemTex.wrapS = emblemTex.wrapT = ClampToEdgeWrapping;
  const emblem = std({ map: emblemTex, roughness: 0.75 });

  // --- Merged boxes per material ----------------------------------------------------------------
  const boxes = new Map<Material, BufferGeometry[]>();
  /** Box from plan x0..x1, height h0..h1, plan y0..y1 (visual); `solidToo` adds a collider. */
  const box = (m: Material, x0: number, x1: number, h0: number, h1: number, y0: number, y1: number, solidToo = false): void => {
    const geo = new BoxGeometry(x1 - x0, h1 - h0, y1 - y0).translate((x0 + x1) / 2, (h0 + h1) / 2, (y0 + y1) / 2);
    // Planar UVs in metres for the tiled materials.
    const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal'), uv = geo.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i));
      const u = nx > 0.5 ? pos.getZ(i) : pos.getX(i), v = ny > 0.5 ? pos.getZ(i) : pos.getY(i);
      uv.setXY(i, u, v);
    }
    const list = boxes.get(m);
    if (list) list.push(geo);
    else boxes.set(m, [geo]);
    if (solidToo) solid(x0, x1, h0, h1, y0, y1);
  };
  const add = (geo: BufferGeometry, m: Material, shadow = true): Mesh => {
    const mesh = new Mesh(tracker.geometry(geo), m);
    mesh.receiveShadow = true;
    mesh.castShadow = shadow;
    g.add(mesh);
    return mesh;
  };
  /** Flat slab from a plan polygon at height h (shape in (x, -y) so rotateX(-90°) lands it on plan y). */
  const slab = (pts: readonly (readonly [number, number])[], h: number, m: Material, holes: (readonly (readonly [number, number])[])[] = []): void => {
    const s = new Shape();
    pts.forEach(([x, y], i) => (i ? s.lineTo(x, -y) : s.moveTo(x, -y)));
    s.closePath();
    for (const hole of holes) {
      const p = new Path();
      hole.forEach(([x, y], i) => (i ? p.lineTo(x, -y) : p.moveTo(x, -y)));
      p.closePath();
      s.holes.push(p);
    }
    add(new ShapeGeometry(s).rotateX(-Math.PI / 2).translate(0, h, 0), m, false);
  };

  const GX0_ = PIT[0];
  // --- Paving --------------------------------------------------------------------------------------
  // Both pavings are cut open over the amphitheatre (its outline in plan, clipped just inside each slab).
  const xf = createPlanTransform(mb.source);
  const yf = yxFrame(mb.source);
  const amphPlan = pitOutline().map(([x, z]) => xf.toPlan(...yf.T(x, z)));
  /**
   * A rectangular paving slab with the opening cut out. An opening inside the slab is a hole; one that reaches the slab's
   * edge (the stair well at 雲鄉's east end crosses the seam at plan y 3) is cut into the outline itself, so no sliver of
   * paving is left across it (使用者 2026-12-17: 樓梯上那條黑線).
   */
  const paveRect = (x0: number, y0: number, x1: number, y1: number, m: Material): void => {
    const cut = amphPlan;
    const rect: [number, number][] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const inner = clipToRect(cut, x0 + 0.02, y0 + 0.02, x1 - 0.02, y1 - 0.02);
    const h = clipToRect(cut, x0, y0, x1, y1);
    const e = 1e-4, W = x1 - x0, Hh = y1 - y0, P = 2 * (W + Hh);
    const onB = ([x, y]: readonly [number, number]): boolean => Math.abs(x - x0) < e || Math.abs(x - x1) < e || Math.abs(y - y0) < e || Math.abs(y - y1) < e;
    const n = h.length;
    const bEdge = (i: number): boolean => {
      const a = h[i]!, b = h[(i + 1) % n]!;
      return onB(a) && onB(b) && onB([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    };
    const touching = n >= 3 && h.some((_, i) => bEdge(i));
    if (!touching) { slab(rect, 0.03, m, inner.length ? [inner] : []); return; }
    // Perimeter parameter (counter-clockwise from (x0, y0)).
    const t = ([x, y]: readonly [number, number]): number =>
      Math.abs(y - y0) < e ? x - x0 : Math.abs(x - x1) < e ? W + (y - y0) : Math.abs(y - y1) < e ? W + Hh + (x1 - x) : 2 * W + Hh + (y1 - y);
    // The opening's outline alternates between runs inside the slab (A → … → B) and runs along its edge. Each inside
    // run cuts off one piece of paving: that run plus the slab's edge from B back round to A, the way the opening's
    // own edge run does not go.
    const s0 = h.findIndex((_, i) => bEdge((i + n - 1) % n) && !bEdge(i));
    if (s0 < 0) return; // the opening covers the whole slab
    const hr = [...h.slice(s0), ...h.slice(0, s0)];
    const isB = (i: number): boolean => bEdge((s0 + i) % n);
    for (let a = 0; a < n;) {
      let k = a + 1;
      while (k < n && !(onB(hr[k]!) && isB(k))) k++;
      if (k >= n) break;
      const A = hr[a]!, B = hr[k]!, tA = t(A), tB = t(B), tN = t(hr[(k + 1) % n]!);
      const fwd = ((tN - tB + P) % P) < P / 2; // the opening's edge run goes counter-clockwise from B
      const span = fwd ? (tB - tA + P) % P : (tA - tB + P) % P;
      const corners = rect.map((c) => ({ c, d: fwd ? (tB - t(c) + P) % P : (t(c) - tB + P) % P }))
        .filter(({ d }) => d > e && d < span - e)
        .sort((p, q) => p.d - q.d).map(({ c }) => c);
      slab([B, ...corners, A, ...hr.slice(a + 1, k)], 0.03, m);
      a = k;
      while (a < n && isB(a)) a++; // skip the edge run to the next inside run
    }
  };
  // Tiled plaza over the crook of the L (west of the garden).
  paveRect(-10, 3, 40.4, 41.8, tile);
  // Brick plaza: east of the garden up to the north-east corner (the amphitheatre only reaches its west part).
  // Its south edge is the court's north wall and the moat's end, along 雲鄉's column line (使用者 2026-12-18: 牆頂紅磚刪掉).
  paveRect(-9, -14, GX0_, 3, brick);
  slab([[40.4, -14], [GX0_, -14], [GX0_, BRICK_Y], [40.4, BRICK_Y]], COURT_LOW + 0.03, brick); // in the sunken statue court

  // --- Sunken garden: a moat along the plaza wall, crossed by the granite approach and red stair ----
  const GX0 = GX0_, GX1 = PIT[2];
  const BX0 = BR.x - BR.half, BX1 = BR.x + BR.half; // landing / approach
  const CH = 0.3; // cheek walls beside the approach
  box(concrete, GX0, GX1, D - 0.3, D, PIT[1], PIT[3], true); // floor
  slab([[GX0, PIT[1]], [GX1, PIT[1]], [GX1, 3], [GX0, 3]], D + 0.01, tile); // moat paving
  // West wall under the plaza (with parapet), open where the red stair climbs through.
  const SX0 = BR.x - BR.stair, SX1 = BR.x + BR.stair;
  box(concrete, GX0 - 0.3, DECK_X0, D, 0.95, 3, 3.3, true); // north of the deck: a moat-edge parapet like the rest
  box(concrete, DECK_X0, SX0 - 0.3, D, UP + 0.95, 3, 3.3, true);
  box(concrete, SX1 + 0.3, GX1 + 0.3, D, UP + 0.95, 3, 3.3, true);
  // Undercroft: dark glazed bays in the wall on both sides of the stair.
  for (const x of [15.5, 30.5, 34.5]) {
    const m = add(new BoxGeometry(3.2, 2.3, 0.02).translate(x, D + 1.25, 2.985), dark, false);
    m.receiveShadow = false;
    box(concrete, x - 1.75, x - 1.6, D, D + 2.55, 2.85, 3);
    box(concrete, x + 1.6, x + 1.75, D, D + 2.55, 2.85, 3);
    box(concrete, x - 1.75, x + 1.75, D + 2.4, D + 2.55, 2.85, 3);
    for (const dx of [-0.55, 0.55]) box(steel, x + dx - 0.03, x + dx + 0.03, D + 0.1, D + 2.4, 2.95, 2.99); // mullions
  }
  // South and north end walls, the east retaining wall (lawn above).
  box(concrete, GX1, GX1 + 0.3, D, 0.95, PIT[1] - 0.3, 3.3, true);
  // As thick as the stretch east of it, out to the colonnade tiles' edge so none show (使用者 2026-12-19 圖二).
  box(concrete, GX0 - 0.3, GX0 + 0.23, D, 0.95, PIT[1] - 0.3, 3, true);
  // The same parapet carried on east along the court's north wall over the lawn bays (使用者 2026-12-19 圖三 A、B), to
  // the head of the steps down under 雲鄉's bridge.
  // Thicker on its court side, out to the edge of the colonnade's tiles so none show past it (使用者 2026-12-19 圖二).
  box(concrete, GX0 - 0.3, GX0 + 0.23, COURT_LOW, 0.95, -9.1, PIT[1] - 0.3, true);
  // A low steel rail on its top (使用者 2026-12-19 圖四：A、B 牆加上欄杆): short posts, a tube along them.
  {
    const ya = -9.1 + 0.08, yb = PIT[1] - 0.3 - 0.08, xr = GX0 - 0.035, n = Math.max(1, Math.round((yb - ya) / 1.6));
    for (let k = 0; k <= n; k++) { const y = ya + ((yb - ya) * k) / n; box(steel, xr - 0.025, xr + 0.025, 0.95, 1.3, y - 0.025, y + 0.025); }
    box(steel, xr - 0.03, xr + 0.03, 1.28, 1.33, ya - 0.03, yb + 0.03);
  }
  const L = COURT_LOW; // the statue court's floor: the lawns, the approach's foot and the moat's east edge are down at it
  box(concrete, GX0, BX0 - CH, D, L + 0.12, PIT[1] - 0.3, PIT[1], true);
  box(concrete, BX1 + CH, GX1, D, L + 0.12, PIT[1] - 0.3, PIT[1], true);
  // Lawns at court level between the court and the moat, either side of the approach.
  for (const [x0, x1] of [[GX0, BX0 - CH], [BX1 + CH, GX1]] as const) {
    box(concrete, x0, x1, L, L + 0.1, BRICK_Y, PIT[1] - 0.3);
    box(grass, x0 + 0.12, x1 - 0.12, L + 0.1, L + 0.12, BRICK_Y + 0.12, PIT[1] - 0.42);
  }
  // No railing along the lawn edge: grass terraces step down from it into the moat (使用者照片 2026-12-18 圖八).

  // Granite approach from the brick plaza: broad steps down to the landing over the moat.
  const steps = new Soup();
  const flat = (xa: number, xb: number, ya: number, yb: number, h: number): void => steps.quad([xa, h, ya], [xa, h, yb], [xb, h, yb], [xb, h, ya]);
  const riser = (xa: number, xb: number, y: number, h0: number, h1: number): void => steps.quad([xa, h0, y], [xb, h0, y], [xb, h1, y], [xa, h1, y]);
  // Two broad steps up from the court, then flat to the landing (使用者照片：平台比中庭高兩階).
  const ARISE = (BR.h - COURT_LOW) / BR.approach, ATREAD = 0.35;
  {
    const ya = BRICK_Y + BR.approach * ATREAD;
    box(granite, BX0, BX1, D, BR.h, ya, PIT[1], false);
    flat(BX0, BX1, ya, PIT[1], BR.h);
  }
  for (let i = 0; i < BR.approach; i++) {
    const ya = BRICK_Y + i * ATREAD, h = COURT_LOW + (i + 1) * ARISE;
    box(granite, BX0, BX1, D, h, ya, ya + ATREAD, false);
    box(graniteEdge, BX0, BX1, h - 0.04, h + 0.003, ya, ya + 0.12);
    riser(BX0, BX1, ya, h + ARISE, h);
    flat(BX0, BX1, ya, ya + ATREAD, h);
  }
  for (const x of [BX0 - CH, BX1]) box(granite, x, x + CH, D, BR.h + 0.16, BRICK_Y, PIT[1], true); // cheek walls
  // The landing: a granite deck on a solid pier, stairs down to the moat on both sides.
  const LY1 = BR.landing;
  box(concrete, BX0, BX1, D, BR.h - 0.12, PIT[1], LY1, true);
  box(granite, BX0, BX1, BR.h - 0.12, BR.h, PIT[1], LY1);
  box(graniteEdge, BX0, BX1, BR.h - 0.12, BR.h + 0.003, LY1 - 0.12, LY1);
  flat(BX0, BX1, PIT[1], LY1, BR.h);
  // Beside the landing on both sides a red flight goes down from its edge straight on toward the undercroft, alongside
  // the grass terraces (使用者照片 2026-12-18 圖三: 下段紅樓梯往雨遮下走).
  const SIDE = { w: 1.4, n: 12, tread: 0.3 };
  const srise = (BR.h - D) / SIDE.n, SIDE_Y1 = PIT[1] + SIDE.n * SIDE.tread;
  for (const dir of [-1, 1] as const) {
    const xa = dir < 0 ? BX0 - SIDE.w : BX1, xb = xa + SIDE.w;
    for (let i = 0; i < SIDE.n; i++) {
      const ya = PIT[1] + i * SIDE.tread, h = BR.h - (i + 1) * srise;
      box(concrete, xa, xb, D, h - 0.06, ya, ya + SIDE.tread, true);
      box(terracotta, xa, xb, h - 0.06, h, ya, ya + SIDE.tread);
      box(nosing, xa, xb, h - 0.065, h + 0.004, ya, ya + 0.07);
    }
  }
  // Either side of the crossing the moat floor steps down from the lawn edge to the undercroft in grass terraces with
  // concrete edges, and the plaza reaches out over the undercroft's front on square columns and a deep edge beam
  // (使用者照片 2026-12-18 圖八: 紅樓梯右側；左側也一樣).
  {
    const TN = 4, TD = 0.8, TR = (L - D) / TN, ROOF0 = PIT[1] + TN * TD - 0.4;
    for (const dir of [-1, 1] as const) {
      // The pit on this side, beyond its red flight.
      const xa = dir < 0 ? GX0 : BX1 + SIDE.w, xb = dir < 0 ? BX0 - SIDE.w : GX1;
      for (let k = 0; k < TN - 1; k++) {
        const y0 = PIT[1] + k * TD, y1 = y0 + TD, h = L - (k + 1) * TR;
        box(concrete, xa, xb, D, h, y0, y1, true);
        box(grass, xa + 0.05, xb - 0.05, h, h + 0.02, y0, y1 - 0.15);
        box(concrete, xa, xb, h, h + 0.06, y1 - 0.15, y1); // the concrete edge at the drop
      }
      // The undercroft's front: columns and an edge beam under the plaza's overhang, its soffit dark.
      const cx0 = dir < 0 ? GX0 : SX1 + 0.3, cx1 = dir < 0 ? SX0 - 0.3 : GX1;
      box(concrete, cx0, cx1, -0.55, 0.02, ROOF0, 3, true);
      box(concrete, cx0, cx1, -0.85, -0.55, ROOF0, ROOF0 + 0.35);
      box(dark, cx0, cx1, -0.56, -0.55, ROOF0 + 0.35, 3);
      // Columns along the pit, clear of the red flight.
      const c0 = xa + 0.25, c1 = xb - 0.25, nc = Math.max(1, Math.round((c1 - c0) / 4));
      for (let i = 0; i <= nc; i++) {
        const x = c0 + ((c1 - c0) * i) / nc;
        box(concrete, x - 0.2, x + 0.2, D, -0.85, ROOF0, ROOF0 + 0.4, true);
      }
      // A low parapet with a steel rail along the overhang's edge.
      box(concrete, cx0, cx1, 0.02, 0.5, ROOF0, ROOF0 + 0.25, true);
      box(steel, cx0 + 0.05, cx1 - 0.05, 0.95, 1.0, ROOF0 + 0.1, ROOF0 + 0.15);
      for (let x = cx0 + 0.1; x <= cx1 - 0.05; x += 1.5) box(steel, x - 0.025, x + 0.025, 0.5, 0.97, ROOF0 + 0.1, ROOF0 + 0.15);
      solid(cx0, cx1, 0, 1.1, ROOF0, ROOF0 + 0.25);
    }
  }
  // Red stair from the landing up through the wall to the plaza, between planted cheek walls.
  const RN = RED_N, RTREAD = RED_TREAD, RRISE = (UP - BR.h) / RN;
  for (let i = 0; i < RN; i++) {
    const ya = LY1 + i * RTREAD, h = BR.h + (i + 1) * RRISE;
    box(concrete, SX0, SX1, D, h - 0.06, ya, ya + RTREAD);
    box(terracotta, SX0, SX1, h - 0.06, h, ya, ya + RTREAD);
    box(nosing, SX0, SX1, h - 0.065, h + 0.004, ya, ya + 0.07);
    riser(SX0, SX1, ya, h - RRISE, h);
    flat(SX0, SX1, ya, ya + RTREAD, h);
  }
  box(terracotta, SX0, SX1, UP - 0.06, UP + 0.03, RED_TOP, RED_TOP + 0.6); // top landing onto the deck
  box(concrete, SX0, SX1, D, UP - 0.06, RED_TOP, PIT[3]); // solid under it to the moat's edge
  solid(SX0, SX1, D, UP, RED_TOP, RED_TOP + 0.6);
  // Ring-topped lamp posts either side of the red stair's head on the plaza (照片 213336、213209).
  {
    const pole = std({ color: 0xa2a4a3, roughness: 0.5, metalness: 0.4 }), ringM = std({ color: 0xd9d9d4, roughness: 0.5 });
    for (const x of [SX0 - 1.2, SX1 + 1.2]) {
      const y = 4.4, Hp = 5.2;
      add(new CylinderGeometry(0.07, 0.1, Hp, 10).translate(x, Hp / 2, y), pole);
      add(new CylinderGeometry(0.14, 0.1, 0.35, 10).translate(x, Hp + 0.1, y), pole);
      add(new TorusGeometry(0.75, 0.07, 8, 32).rotateX(Math.PI / 2 + 0.12).translate(x, Hp + 0.3, y), ringM);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        add(new BoxGeometry(0.75, 0.04, 0.05).translate(0.37, 0, 0).rotateY(a).translate(x, Hp + 0.3, y), pole);
      }
      solid(x - 0.1, x + 0.1, 0, Hp, y - 0.1, y + 0.1);
    }
  }
  // Cheek walls: over the moat they stand a rail's height above the stair; in the deck they are its edge.
  for (const x of [SX0 - 0.3, SX1]) {
    box(concrete, x, x + 0.3, D, 0.95, LY1, 3.3, true);
    box(concrete, x, x + 0.3, 0, UP + 0.05, 3.3, RED_TOP, true);
  }
  for (const [x0, x1] of [[SX0 - 2.4, SX0 - 0.3], [SX1 + 0.3, SX1 + 2.4]] as const) {
    box(concrete, x0, x1, UP, UP + 0.7, 3.3, 4.6, true);
    box(grass, x0 + 0.12, x1 - 0.12, UP + 0.7, UP + 0.72, 3.42, 4.48);
  }

  // The deck: a solid concrete block (the undercroft's roof), tiled on top, open where the red stair
  // comes up, a railing along its north edge between the two flights down.
  const DX0 = DECK_X0, DX1 = GX1 + 0.3;
  if (UP > 0) {
  for (const [x0, x1, y0] of [[DX0, SX0 - 0.3, 3.3], [SX1 + 0.3, DX1, 3.3], [SX0 - 0.3, SX1 + 0.3, RED_TOP]] as const) {
    box(concrete, x0, x1, 0, UP, y0, DECK_Y1, true);
  }
  slab([[DX0, 3.3], [SX0 - 0.3, 3.3], [SX0 - 0.3, RED_TOP], [SX1 + 0.3, RED_TOP], [SX1 + 0.3, 3.3], [DX1, 3.3], [DX1, DECK_Y1], [DX0, DECK_Y1]], UP + 0.02, tile);
  const dRise = UP / DOWN_N;
  for (const [x0, x1] of [DOWN_NORTH, DOWN_WEST]) {
    for (let i = 0; i < DOWN_N; i++) {
      const ya = DECK_Y1 + i * DOWN_TREAD, h = UP - (i + 1) * dRise;
      box(granite, x0, x1, 0, h, ya, ya + DOWN_TREAD);
      box(graniteEdge, x0, x1, h - 0.04, h + 0.003, ya, ya + 0.1);
      steps.quad([x0, h + dRise, ya], [x1, h + dRise, ya], [x1, h, ya], [x0, h, ya]);
      steps.quad([x0, h, ya], [x0, h, ya + DOWN_TREAD], [x1, h, ya + DOWN_TREAD], [x1, h, ya]);
    }
  }
  // Railing posts and top rail along the deck's open west edge between the flights, and its two ends.
  const edges: [number, number][] = [[DX0, DOWN_WEST[0]], [DOWN_WEST[1], DOWN_NORTH[0]], [DOWN_NORTH[1], DX1]];
  const deckRail = (xa: number, ya: number, xb: number, yb: number): void => {
    const len = Math.hypot(xb - xa, yb - ya), n = Math.max(1, Math.round(len / 1.5));
    for (let i = 0; i <= n; i++) {
      const x = xa + ((xb - xa) * i) / n, y = ya + ((yb - ya) * i) / n;
      box(steel, x - 0.025, x + 0.025, UP, UP + 1.0, y - 0.025, y + 0.025);
    }
    box(steel, Math.min(xa, xb) - 0.03, Math.max(xa, xb) + 0.03, UP + 0.97, UP + 1.03, Math.min(ya, yb) - 0.03, Math.max(ya, yb) + 0.03);
    solid(Math.min(xa, xb) - 0.05, Math.max(xa, xb) + 0.05, UP, UP + 1.0, Math.min(ya, yb) - 0.05, Math.max(ya, yb) + 0.05);
  };
  for (const [x0, x1] of edges) if (x1 - x0 > 0.3) deckRail(x0 + 0.1, DECK_Y1 - 0.1, x1 - 0.1, DECK_Y1 - 0.1);
  deckRail(DX0 + 0.1, 3.4, DX0 + 0.1, DECK_Y1 - 0.1);
  deckRail(DX1 - 0.1, 3.4, DX1 - 0.1, DECK_Y1 - 0.1);
  }
  trimesh(steps);
  // Red handrails: both sides of the red stair, the landing's open edges and the side stairs.
  const rail = (xa: number, ya: number, ha: number, xb: number, yb: number, hb: number): void => {
    const len = Math.hypot(xb - xa, yb - ya), n = Math.max(1, Math.round(len / 1.2));
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = xa + (xb - xa) * t, y = ya + (yb - ya) * t, h = ha + (hb - ha) * t;
      box(redSteel, x - 0.03, x + 0.03, h, h + 0.95, y - 0.03, y + 0.03);
    }
    const run = Math.hypot(xb - xa, yb - ya), geo = new BoxGeometry(Math.hypot(run, hb - ha), 0.05, 0.05)
      .rotateZ(Math.atan2(hb - ha, run)).rotateY(-Math.atan2(yb - ya, xb - xa)).translate((xa + xb) / 2, (ha + hb) / 2 + 0.95, (ya + yb) / 2);
    add(geo, redSteel);
  };
  for (const x of [SX0 + 0.1, SX1 - 0.1]) rail(x, LY1, BR.h, x, RED_TOP, UP);
  for (const dir of [-1, 1] as const) {
    const x0 = dir < 0 ? BX0 : BX1, xo = x0 + dir * SIDE.w; // the landing's edge, the flight's outer side
    rail(x0, PIT[1] + 0.45, BR.h, x0, LY1 - 0.05, BR.h); // landing edge, open at its south end onto the flight
    solid(x0 - 0.03, x0 + 0.03, BR.h, BR.h + 1, PIT[1] + 0.45, LY1);
    rail(xo, PIT[1] + 0.05, BR.h, xo, SIDE_Y1, D); // the flight's outer side, above the terraces
    solid(xo - 0.03, xo + 0.03, D, BR.h + 1, PIT[1], SIDE_Y1);
  }

  /** Box along a plan segment (xa, ya) → (xb, yb), w wide, from h0 to h1; `collide` adds a matching collider. */
  const seg = (m: Material, xa: number, ya: number, xb: number, yb: number, w: number, h0: number, h1: number, collide = false): void => {
    const len = Math.hypot(xb - xa, yb - ya), ang = -Math.atan2(yb - ya, xb - xa);
    const geo = new BoxGeometry(len, h1 - h0, w).rotateY(ang).translate((xa + xb) / 2, (h0 + h1) / 2, (ya + yb) / 2);
    const list = boxes.get(m);
    if (list) list.push(geo);
    else boxes.set(m, [geo]);
    if (!collide) return;
    const [wx, wz] = mb.planToWorld((xa + xb) / 2, (ya + yb) / 2);
    const qs = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw + ang);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid(len / 2, (h1 - h0) / 2, w / 2).setTranslation(wx, (h0 + h1) / 2, wz).setRotation({ x: qs.x, y: qs.y, z: qs.z, w: qs.w }),
    )));
  };

  // --- On the plaza: the emblem circle in a pale ring where the satellite has it (衛星圖 2026-12-16, 6 m north of
  // the first guess), a broad lawn along 二館's south wing, a small lawn by the west wing, timber decks ------
  const EMB = { x: 15.7, y: 23.9, r: 9.1, ring: 10.5 };
  const disc = add(new CircleGeometry(EMB.r, 64).rotateX(-Math.PI / 2).translate(EMB.x, 0.05, EMB.y), emblem, false);
  disc.renderOrder = 1;
  const ring = add(new RingGeometry(EMB.r, EMB.ring, 64).rotateX(-Math.PI / 2).translate(EMB.x, 0.045, EMB.y), graniteEdge, false);
  ring.renderOrder = 1;
  for (const [x0, x1, y0, y1] of [[32.5, 40.2, DECK_Y1 + 0.6, 24], [14, 24, 37.5, 41.6]] as const) {
    box(concrete, x0, x1, 0, 0.12, y0, y1);
    box(grass, x0 + 0.15, x1 - 0.15, 0.12, 0.14, y0 + 0.15, y1 - 0.15);
  }
  // Timber decks (街景): two low squares stepped side by side north-east of the emblem, a long one west of 雲鄉's
  // front, and the two along 二館.
  for (const [x0, x1, y0, y1, h] of [[33, 40.2, 26, 36, 0.15], [26, 32, 36.5, 41, 0.3], [7, 10.2, 11.6, 14.6, 0.22], [10.2, 13.2, 11.3, 14.3, 0.32], [1.2, 4.6, 9.5, 16.5, 0.2]] as const) {
    box(wood, x0, x1, 0, h, y0, y1, true);
  }
  // Artificial-turf oval on the raised deck in front of 雲鄉 (衛星圖 2026-12-16), kerbed, clear of the red stair.
  {
    const ox = 17.4, oy = 7.15, ax = 2.9, ay = 3.5;
    const turf = std({ map: grassTex, color: 0x9ccf7a, roughness: 1 });
    const oval = new Shape();
    for (let i = 0; i <= 48; i++) { const t = (i / 48) * Math.PI * 2; const px = ox + ax * Math.cos(t), py = oy + ay * Math.sin(t); if (i) oval.lineTo(px, -py); else oval.moveTo(px, -py); }
    add(new ShapeGeometry(oval, 48).rotateX(-Math.PI / 2).translate(0, UP + 0.07, 0), turf, false);
    for (let i = 0; i < 48; i++) {
      const t0 = (i / 48) * Math.PI * 2, t1 = ((i + 1) / 48) * Math.PI * 2;
      seg(granite, ox + (ax + 0.08) * Math.cos(t0), oy + (ay + 0.08) * Math.sin(t0), ox + (ax + 0.08) * Math.cos(t1), oy + (ay + 0.08) * Math.sin(t1), 0.16, UP, UP + 0.09);
    }
  }
  // Planters with shrubs along the garden parapet (south end, as in the photos).
  const shrubGeo = new IcosahedronGeometry(0.55, 0);
  const shrubs: BufferGeometry[] = [];
  for (let x = 27.8; x < 37.5; x += 4.2) {
    box(concrete, x, x + 3.6, UP, UP + 0.7, 3.3, 4.6, true);
    box(grass, x + 0.12, x + 3.48, UP + 0.7, UP + 0.72, 3.42, 4.48);
    for (let k = 0; k < 3; k++) shrubs.push(shrubGeo.clone().scale(1.1, 0.8, 1).translate(x + 0.65 + k * 1.15, UP + 1.0, 3.95));
  }
  add(mergeGeometries(shrubs) ?? shrubGeo, shrub);

  // --- The sunken statue court (使用者照片 2026-12-17：整個中庭下沉): its floor and collider, a skirt along the buildings
  // that stand on its edge, a retaining wall with a granite cap and stainless rail where plaza-level ground meets it,
  // and broad steps up out of it under the sky bridge. The pocket under 雲鄉's deck opens onto it, level.
  if (maToWorld) {
    const co = courtOutline(yf, (x, y) => mb.planToWorld(x, y), maToWorld);
    const poly = co.floor.map(([x, z]) => xf.toPlan(x, z));
    slab(poly, COURT_LOW + 0.01, brick);
    {
      const sh = new Shape();
      poly.forEach(([x, y], i) => (i ? sh.lineTo(x, -y) : sh.moveTo(x, -y)));
      const geo = new ShapeGeometry(sh).rotateX(-Math.PI / 2);
      const pos = geo.getAttribute('position'), idx = geo.getIndex();
      const soup = new Soup(), n = idx ? idx.count : pos.count;
      for (let i = 0; i < n; i += 3) {
        const v = [0, 1, 2].map((k) => { const j = idx ? idx.getX(i + k) : i + k; return [pos.getX(j), COURT_LOW, pos.getZ(j)]; });
        soup.p.push(...v[0]!, ...v[1]!, ...v[2]!);
      }
      geo.dispose();
      trimesh(soup);
    }
    /** Plan-frame box along (xa, ya) → (xb, yb), `w` wide, pushed in from the line by `inset` towards the court. */
    const along = (m: Material | null, a: [number, number], b: [number, number], w: number, inset: number, h0: number, h1: number, collide: boolean): void => {
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      if (len < 0.05) return;
      let nx = -dy / len, ny = dx / len;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      if (!inPoly(mx + nx * 0.5, my + ny * 0.5, poly)) { nx = -nx; ny = -ny; }
      const cx = mx + nx * inset, cy = my + ny * inset, ang = -Math.atan2(dy, dx);
      if (m) add(new BoxGeometry(len, h1 - h0, w).rotateY(ang).translate(cx, (h0 + h1) / 2, cy), m);
      if (!collide) return;
      const qs = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw + ang);
      const [wx, wz] = mb.planToWorld(cx, cy);
      colliders.push(tracker.collider(physics.createCollider(
        RAPIER.ColliderDesc.cuboid(len / 2, (h1 - h0) / 2, w / 2).setTranslation(wx, (h0 + h1) / 2, wz).setRotation({ x: qs.x, y: qs.y, z: qs.z, w: qs.w }),
      )));
    };
    co.edges.forEach((kind, i) => {
      if (kind === 'open') return;
      const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
      if (kind === 'skirt') { along(concrete, a, b, 0.25, 0.125, COURT_LOW, 0.02, true); return; }
      along(concrete, a, b, 0.3, 0.15, COURT_LOW, 0.02, true);
      along(granite, a, b, 0.4, 0.15, 0.02, 0.1, false);
      along(null, a, b, 0.3, 0.15, 0.02, 1.15, true);
      along(steel, a, b, 0.05, 0.15, 1.02, 1.07, false); // the tube
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), nP = Math.max(1, Math.round(len / 1.5));
      for (let k = 0; k <= nP; k++) {
        const t = k / nP, p: [number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const q: [number, number] = [p[0] + (b[0] - a[0]) * 0.03 / len, p[1] + (b[1] - a[1]) * 0.03 / len];
        along(steel, p, q, 0.04, 0.15, 0.1, 1.02, false);
      }
    });
    // (The broad steps that came up out of the court here are gone: the way under the sky bridge is down too.)
  }

  // --- Drainage grates and a manhole on the brick plaza --------------------------------------------
  box(grating, GX0 + 0.3, GX1, COURT_LOW + 0.03, COURT_LOW + 0.045, BRICK_Y - 0.85, BRICK_Y - 0.3);
  for (const x of [14, 26]) box(grating, x, x + 1.2, COURT_LOW + 0.03, COURT_LOW + 0.045, -12.6, -11.4);
  add(new CircleGeometry(0.55, 24).rotateX(-Math.PI / 2).translate(20, COURT_LOW + 0.05, -10), grating, false);

  // --- The walk east (使用者 2026-12-04): a colonnade deck from the top of 雲鄉's stair block straight to 管理三館's west
  // wall, over the brick plaza and the moat, on two rows of square columns, a deep edge beam and railing each side.
  const H = 4.4, TOP = H + 0.25;
  // It starts where 雲鄉's deck ends (the deck's east end lies along plan x once the 雲鄉 frame is turned): plan y of that
  // end, and the plan x band the deck covers there.
  const deckEnd = [yf.T(STAIR_X1, YX.z1), yf.T(STAIR_X1, DECK_Z1)].map(([x, z]) => xf.toPlan(x, z));
  const walkStart = (deckEnd[0]![1] + deckEnd[1]![1]) / 2 + 0.2;
  const deckPx0 = Math.min(deckEnd[0]![0], deckEnd[1]![0]), deckPx1 = Math.max(deckEnd[0]![0], deckEnd[1]![0]);
  // From there a sloping bridge runs on to 管理一館's 2F door (maDoor, below with 雲鄉's deck); without 管理一館 a parapet
  // closes the deck's end.
  /** Steel railing from (xa, ya) to (xb, yb), its foot at ha → hb (plan frame). */
  const steelRail = (xa: number, ya: number, ha: number, xb: number, yb: number, hb: number, posts = 1.6): void => {
    const len = Math.hypot(xb - xa, yb - ya), n = Math.max(1, Math.round(len / posts));
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = xa + (xb - xa) * t, y = ya + (yb - ya) * t, h = ha + (hb - ha) * t;
      box(steel, x - 0.025, x + 0.025, h, h + 0.95, y - 0.025, y + 0.025);
    }
    add(new BoxGeometry(Math.hypot(len, hb - ha), 0.05, 0.05).rotateZ(Math.atan2(hb - ha, len)).rotateY(-Math.atan2(yb - ya, xb - xa))
      .translate((xa + xb) / 2, (ha + hb) / 2 + 0.95, (ya + yb) / 2), steel);
  };
  // Parapet with a steel rail across 雲鄉's deck where the walk east used to carry on.
  if (!maDoor) {
    box(concrete, deckPx0, deckPx1, H - 0.7, H + 0.9, walkStart - 0.5, walkStart - 0.2);
    solid(deckPx0, deckPx1, H - 0.7, TOP + 1.15, walkStart - 0.5, walkStart - 0.2);
    steelRail(deckPx0, walkStart - 0.35, H + 0.85, deckPx1, walkStart - 0.35, H + 0.85);
  }

  // --- 雲鄉, its stair block and the amphitheatre (衛星圖＋街景＋使用者照片 2026-12-16): drawn north-up ("drawing"
  // coordinates below), the group turned with yxFrame into 管理二館's plan frame; colliders are placed through yf.T.
  const wg = new Group();
  wg.name = 'MGMT 雲鄉';
  {
    const c = Math.cos(yf.th), s = Math.sin(yf.th);
    wg.rotation.y = yf.th;
    wg.position.set(AMPH.x - (AMPH.x * c + AMPH.z * s), 0, AMPH.z - (-AMPH.x * s + AMPH.z * c));
  }
  scene.add(wg);
  const wq = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yf.th);
  const wrot = { x: wq.x, y: wq.y, z: wq.z, w: wq.w };
  const wboxes = new Map<Material, BufferGeometry[]>();
  /** Solid in drawing coordinates: x range, height range, z range (turned with the frame). */
  const wsolid = (x0: number, x1: number, h0: number, h1: number, z0: number, z1: number): void => {
    const [wx, wz] = yf.T((x0 + x1) / 2, (z0 + z1) / 2);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid((x1 - x0) / 2, (h1 - h0) / 2, (z1 - z0) / 2).setTranslation(wx, (h0 + h1) / 2, wz).setRotation(wrot),
    )));
  };
  /** World box x0..x1, h0..h1, z0..z1 with planar UVs in metres; `solidToo` adds a collider. */
  const wbox = (m: Material, x0: number, x1: number, h0: number, h1: number, z0: number, z1: number, solidToo = false): void => {
    const geo = new BoxGeometry(x1 - x0, h1 - h0, z1 - z0).translate((x0 + x1) / 2, (h0 + h1) / 2, (z0 + z1) / 2);
    const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal'), uv = geo.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i));
      uv.setXY(i, nx > 0.5 ? pos.getZ(i) : pos.getX(i), ny > 0.5 ? pos.getZ(i) : pos.getY(i));
    }
    const list = wboxes.get(m);
    if (list) list.push(geo);
    else wboxes.set(m, [geo]);
    if (solidToo) wsolid(x0, x1, h0, h1, z0, z1);
  };
  const wadd = (geo: BufferGeometry, m: Material, shadow = true): Mesh => {
    const mesh = new Mesh(tracker.geometry(geo), m);
    mesh.receiveShadow = true;
    mesh.castShadow = shadow;
    wg.add(mesh);
    return mesh;
  };
  /** Box along a world segment (xa, za) → (xb, zb), w wide, h0..h1; `collide` adds a matching collider. */
  const wseg = (m: Material | null, xa: number, za: number, xb: number, zb: number, w: number, h0: number, h1: number, collide = false): void => {
    const len = Math.hypot(xb - xa, zb - za), ang = -Math.atan2(zb - za, xb - xa);
    if (m) { // null: collider only
      const geo = new BoxGeometry(len, h1 - h0, w).rotateY(ang).translate((xa + xb) / 2, (h0 + h1) / 2, (za + zb) / 2);
      const list = wboxes.get(m);
      if (list) list.push(geo);
      else wboxes.set(m, [geo]);
    }
    if (!collide) return;
    const qs = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yf.th + ang);
    const [wx, wz] = yf.T((xa + xb) / 2, (za + zb) / 2);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid(len / 2, (h1 - h0) / 2, w / 2).setTranslation(wx, (h0 + h1) / 2, wz).setRotation({ x: qs.x, y: qs.y, z: qs.z, w: qs.w }),
    )));
  };
  /** Sloping world beam from (xa, za, ha) to (xb, zb, hb), w × w. */
  const wbeam = (m: Material, xa: number, za: number, ha: number, xb: number, zb: number, hb: number, w = 0.06): void => {
    const run = Math.hypot(xb - xa, zb - za);
    wadd(new BoxGeometry(Math.hypot(run, hb - ha), w, w).rotateZ(Math.atan2(hb - ha, run)).rotateY(-Math.atan2(zb - za, xb - xa))
      .translate((xa + xb) / 2, (ha + hb) / 2, (za + zb) / 2), m);
  };
  /** World steel railing along x or z at height h. */
  const wrail = (xa: number, za: number, xb: number, zb: number, h: number, posts = 1.5): void => {
    const len = Math.hypot(xb - xa, zb - za), n = Math.max(1, Math.round(len / posts));
    for (let k = 0; k <= n; k++) {
      const x = xa + ((xb - xa) * k) / n, z = za + ((zb - za) * k) / n;
      wbox(steel, x - 0.025, x + 0.025, h, h + 1.0, z - 0.025, z + 0.025);
    }
    wseg(steel, xa, za, xb, zb, 0.05, h + 0.97, h + 1.03);
    wseg(steel, xa, za, xb, zb, 0.04, h + 0.55, h + 0.59); // second tube (使用者照片: two stainless tubes)
    wseg(null, xa, za, xb, zb, 0.06, h, h + 1.0, true); // collider only
  };

  const glass = std({ color: 0xbfd8e0, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.3, depthWrite: false });
  const frame = std({ color: 0x3d4145, roughness: 0.4, metalness: 0.6 });
  const paleFrame = std({ color: 0xe8e8e2, roughness: 0.5 });
  // Granite-faced posts with three dark grooves round them a third of the way up (使用者照片), and grey mosaic tile.
  const groove = std({ color: 0x3e3f40, roughness: 0.8 });
  const mosaicTex = canvasTex(tracker, 128, 128, (c) => {
    c.fillStyle = '#8f9090'; c.fillRect(0, 0, 128, 128);
    let s = 9;
    const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let y = 0; y < 128; y += 8) for (let x = 0; x < 128; x += 8) {
      const v = 150 + Math.floor(r() * 50);
      c.fillStyle = `rgb(${v},${v},${v - 4})`; c.fillRect(x + 1, y + 1, 7, 7);
    }
  });
  mosaicTex.repeat.set(1 / 0.8, 1 / 0.8);
  const mosaic = std({ map: mosaicTex, roughness: 0.6 });
  /** Square post x ± hw, z ± hw from h0 to h1 with three grooves. */
  const post = (m: Material, x: number, z: number, hw: number, h0: number, h1: number, solidToo = true): void => {
    wbox(m, x - hw, x + hw, h0, h1, z - hw, z + hw, solidToo);
    const g0 = h0 + Math.min(1.5, (h1 - h0) * 0.38);
    for (let k = 0; k < 3; k++) wbox(groove, x - hw - 0.01, x + hw + 0.01, g0 + k * 0.12, g0 + k * 0.12 + 0.03, z - hw - 0.01, z + hw + 0.01);
  };
  const stripes = (len: number): MeshStandardMaterial => {
    const t = canvasTex(tracker, 64, 8, (c) => {
      c.fillStyle = '#f4f8fa'; c.fillRect(0, 0, 64, 8); // light blue and white (使用者照片)
      c.fillStyle = '#7db6e2'; c.fillRect(0, 0, 40, 8);
    });
    t.repeat.set(len / 0.4, 1);
    return std({ map: t, roughness: 0.7 });
  };

  // 雲鄉 (使用者照片＋空拍＋雲端「雲鄉」內部 13 張、外部 43 張 2026-12-16). Outside: the glass front, door and light-blue
  // awning on the WEST end facing the plaza, a fascia of small grey mosaic over the glass; the back wall to the
  // amphitheatre plain; the south wall under the deck mosaic-faced with a band of windows; the east end windowed; on
  // the roof a grid of white domed skylights in a steel frame, air conditioners by the stair. Inside: terracotta tiles
  // laid on the diagonal with small patterned inserts, a white coffered ceiling with taupe recesses, ceiling fans and
  // downlights; a long green chalkboard in a wood frame (「YUNTECH 雲鄉」) on the back wall; a high counter with stools
  // along the front glass; a built-in bench with small round tables under the south windows; rectangular wood tables
  // with bentwood chairs in the middle; a sink cabinet, water dispenser and a white door at the east end; split air
  // conditioners high on the walls.
  {
    const { x0, x1, z0, z1 } = YX;
    const WALL = 3.2, ROOF = 3.5, PARA = 3.85, CEIL = 3.15;
    // --- Materials of the interior ---------------------------------------------------------------------------------
    const floorTex = canvasTex(tracker, 256, 256, (c) => {
      c.fillStyle = '#d9d2c4'; c.fillRect(0, 0, 256, 256); // grout
      c.save(); c.translate(128, 128); c.rotate(Math.PI / 4);
      const tones = ['#a8492c', '#b2542f', '#9d4428', '#ad4f2e'];
      let k = 0;
      for (let i = -3; i < 3; i++) for (let j = -3; j < 3; j++) {
        c.fillStyle = tones[(k++) % tones.length]!; c.fillRect(i * 64 + 2, j * 64 + 2, 60, 60);
      }
      c.restore();
      for (const [x, y] of [[128, 128], [128 - 90.5, 128 - 90.5], [128 + 90.5, 128 + 90.5], [128 - 90.5, 128 + 90.5], [128 + 90.5, 128 - 90.5], [0, 128], [256, 128], [128, 0], [128, 256], [0, 0], [256, 256], [0, 256], [256, 0]] as const) {
        c.fillStyle = '#f1efe9'; c.fillRect(x - 9, y - 9, 18, 18); // patterned insert
        c.strokeStyle = '#4f6f9a'; c.lineWidth = 2; c.strokeRect(x - 6, y - 6, 12, 12);
      }
    });
    floorTex.repeat.set(1 / 1.3, 1 / 1.3);
    const terracotta2 = std({ map: floorTex, roughness: 0.6 });
    // A little self-light: the room is lit by its glass and downlights, which the scene's sun cannot reach indoors.
    const whitePaint = std({ color: 0xf1eee8, emissive: 0x5a5852, roughness: 0.9 });
    const taupe = std({ color: 0xbcb2a2, emissive: 0x3e3a33, roughness: 0.95 });
    const board = std({ color: 0x1f3b30, roughness: 0.85 });
    const bamboo = std({ map: woodTex, color: 0xd59a5c, roughness: 0.6 });
    const blackLeg = std({ color: 0x1e1f20, roughness: 0.6, metalness: 0.3 });
    const counterTop = std({ color: 0xf3f1ec, roughness: 0.4 });
    // --- Shell -----------------------------------------------------------------------------------------------------
    wbox(terracotta2, x0 + 0.3, x1 - 0.3, 0, 0.08, z0 + 0.3, z1 - 0.3, true); // floor
    // 使用者 2026-12-17: coming in, the chalkboard and the door are on the right (south), the windows with the bench and
    // round tables, the air conditioners and the sink corner on the left (north).
    // Back (north) wall: the stage wall below the floor; above it a band of windows over the bench.
    const SW = { x0: x0 + 3.4, x1: x1 - 0.8 };
    {
      const n = 5, w = (SW.x1 - SW.x0) / n;
      wbox(concrete, x0, x1, AMPH.d, 0.9, z0, z0 + 0.3, true);
      wbox(concrete, x0, x1, 2.6, PARA, z0, z0 + 0.3, true);
      wbox(concrete, x0, SW.x0, 0.9, 2.6, z0, z0 + 0.3, true);
      wbox(concrete, SW.x1, x1, 0.9, 2.6, z0, z0 + 0.3, true);
      wbox(glass, SW.x0, SW.x1, 0.9, 2.6, z0 + 0.13, z0 + 0.17);
      for (let i = 0; i <= n; i++) { const x = SW.x0 + i * w; wbox(paleFrame, x - 0.05, x + 0.05, 0.9, 2.6, z0 - 0.02, z0 + 0.3); }
      wbox(paleFrame, SW.x0, SW.x1, 1.75, 1.8, z0 + 0.1, z0 + 0.2); // transom bar
      wsolid(SW.x0, SW.x1, 0.9, 2.6, z0, z0 + 0.3);
    }
    // South wall under the deck: solid, mosaic-faced outside, the chalkboard inside.
    wbox(concrete, x0 + 0.3, x1 - 0.3, 0, PARA, z1 - 0.3, z1, true);
    wbox(mosaic, x0 + 0.3, x1 - 0.3, 0, PARA, z1, z1 + 0.03);
    // East end: windows over the sink, a white door to the south.
    const EZ = { z0: z0 + 0.6, z1: z1 - 2.2 };
    wbox(concrete, x1 - 0.3, x1, 0, 0.9, z0 + 0.3, z1, true);
    wbox(concrete, x1 - 0.3, x1, 2.6, PARA, z0 + 0.3, z1, true);
    wbox(concrete, x1 - 0.3, x1, 0.9, 2.6, z0 + 0.3, EZ.z0, true);
    wbox(concrete, x1 - 0.3, x1, 0.9, 2.6, EZ.z1, z1, true);
    wbox(glass, x1 - 0.17, x1 - 0.13, 0.9, 2.6, EZ.z0, EZ.z1);
    for (let i = 0; i <= 3; i++) { const z = EZ.z0 + (i * (EZ.z1 - EZ.z0)) / 3; wbox(paleFrame, x1 - 0.3, x1 + 0.02, 0.9, 2.6, z - 0.05, z + 0.05); }
    wsolid(x1 - 0.3, x1, 0.9, 2.6, EZ.z0, EZ.z1);
    // White paint on the inner faces.
    wbox(whitePaint, x0 + 0.3, x1 - 0.3, 0.08, CEIL, z1 - 0.31, z1 - 0.3);
    wbox(whitePaint, x1 - 0.31, x1 - 0.3, 0.08, CEIL, EZ.z1, z1 - 0.3);
    wbox(whitePaint, x0 + 0.3, SW.x0, 0.08, CEIL, z0 + 0.3, z0 + 0.31);
    // Air conditioners on the roof's south edge by the stair (使用者照片: beside the stair well, from the deck).
    for (const x of [x0 + 1.0, x0 + 2.1]) {
      wbox(paleFrame, x - 0.45, x + 0.45, ROOF, ROOF + 0.75, z1 - 1.15, z1 - 0.4);
      wbox(frame, x - 0.35, x + 0.35, ROOF + 0.12, ROOF + 0.62, z1 - 0.4, z1 - 0.38);
    }
    // Roof slab, and on it the skylight: white domed panels, three across and eight along, in a steel frame on a
    // mosaic-faced kerb (外部 5945–5947, 5963–5964).
    wbox(concrete, x0 + 0.3, x1 - 0.3, ROOF - 0.3, ROOF, z0 + 0.3, z1 - 0.3, true);
    {
      const SK = { x0: x0 + 3.2, x1: x1 - 1.2, z0: z0 + 1.0, z1: z1 - 1.3 }, NX = 8, NZ = 3;
      const kerb = ROOF + 0.35;
      for (const [a, b, c, d] of [[SK.x0 - 0.2, SK.x1 + 0.2, SK.z0 - 0.2, SK.z0], [SK.x0 - 0.2, SK.x1 + 0.2, SK.z1, SK.z1 + 0.2], [SK.x0 - 0.2, SK.x0, SK.z0, SK.z1], [SK.x1, SK.x1 + 0.2, SK.z0, SK.z1]] as const) {
        wbox(mosaic, a, b, ROOF, kerb, c, d, true);
      }
      const dome = std({ color: 0xf7f8f8, emissive: 0x7d8486, roughness: 0.3, transparent: true, opacity: 0.92 });
      const dw = (SK.x1 - SK.x0) / NX, dd = (SK.z1 - SK.z0) / NZ;
      const domeGeo: BufferGeometry[] = [];
      for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
        const cx = SK.x0 + (i + 0.5) * dw, cz = SK.z0 + (j + 0.5) * dd;
        domeGeo.push(new SphereGeometry(0.5, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(dw - 0.12, 0.38, dd - 0.12).translate(cx, kerb, cz));
      }
      wadd(mergeGeometries(domeGeo) ?? domeGeo[0]!, dome);
      for (let i = 0; i <= NX; i++) { const x = SK.x0 + i * dw; wbox(steel, x - 0.04, x + 0.04, kerb - 0.02, kerb + 0.06, SK.z0, SK.z1); }
      for (let j = 0; j <= NZ; j++) { const z = SK.z0 + j * dd; wbox(steel, SK.x0, SK.x1, kerb - 0.02, kerb + 0.06, z - 0.04, z + 0.04); }
      wsolid(SK.x0, SK.x1, ROOF, kerb + 0.3, SK.z0, SK.z1);
    }
    // --- The glass front on the west end: three bays between corner posts, the doorway in the SOUTH bay (by the
    // chalkboard wall, 內部 6762/6763; on the right coming in), its leaves slid open; a fascia of small grey mosaic above
    // (外部 5939), the sign.
    const FZ0 = z0 + 0.4, FZ1 = z1 - 0.4, BW = (FZ1 - FZ0) / 3, DZ0 = FZ1 - BW, DZ1 = FZ1, DH = 2.3, FX = x0 + 0.15;
    wbox(mosaic, x0, x0 + 0.3, 0, PARA, z0, FZ0, true);
    wbox(mosaic, x0, x0 + 0.3, 0, PARA, FZ1, z1, true);
    wbox(mosaic, x0 - 0.02, x0 + 0.3, WALL, PARA, FZ0, FZ1, true);
    wbox(glass, FX - 0.02, FX + 0.02, 0.08, WALL, FZ0, DZ0);
    wbox(glass, FX - 0.02, FX + 0.02, DH, WALL, DZ0, DZ1); // transom over the door
    for (let i = 0; i <= 3; i++) { const z = FZ0 + i * BW; wbox(frame, FX - 0.05, FX + 0.05, 0.08, WALL, z - 0.04, z + 0.04); }
    wbox(frame, FX - 0.05, FX + 0.05, 0.08, 0.16, FZ0, DZ0);
    wbox(frame, FX - 0.05, FX + 0.05, DH, DH + 0.06, FZ0, FZ1);
    // The doorway's two leaves are drawn and moved by autoDoors.ts (main.ts adds this spec): a pair of hinged glass doors
    // that swing open as someone walks up and stay shut, with a collider, otherwise.
    {
      const [ax, az] = yf.T(FX, DZ0), [bx, bz] = yf.T(FX, DZ1), len = Math.hypot(bx - ax, bz - az);
      doors.push({ x: (ax + bx) / 2, z: (az + bz) / 2, ux: (bx - ax) / len, uz: (bz - az) / len, width: len, height: DH - 0.02, swing: -1 }); // hinged leaves swinging out onto the plaza (使用者 2026-12-19：改成推拉門)
    }
    wsolid(x0, x0 + 0.3, 0, WALL, FZ0, DZ0);
    wsolid(x0, x0 + 0.3, DH, WALL, DZ0, DZ1);
    const signTex = canvasTex(tracker, 512, 128, (c) => {
      c.fillStyle = '#f2f1ec'; c.fillRect(0, 0, 512, 128);
      c.fillStyle = '#23466e'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = 'bold 60px "PingFang TC","Noto Sans TC",sans-serif'; c.fillText('雲鄉', 256, 52);
      c.font = '26px "Helvetica Neue",Arial,sans-serif'; c.fillText('STUDY ROOM', 256, 104);
    });
    signTex.wrapS = signTex.wrapT = ClampToEdgeWrapping;
    wadd(new PlaneGeometry(1.6, 0.4).rotateY(-Math.PI / 2).translate(x0 - 0.03, (WALL + PARA) / 2 + 0.05, (DZ0 + DZ1) / 2), std({ map: signTex, roughness: 0.6 }), false);
    // Striped awning across the whole front, sloping out west over the plaza, with a hanging valance.
    {
      const run = 1.3, drop = 0.4, slope = Math.hypot(run, drop), len = z1 - z0;
      wadd(new BoxGeometry(len, 0.04, slope).rotateX(Math.atan2(drop, run)).rotateY(-Math.PI / 2).translate(x0 - run / 2, WALL - 0.05 - drop / 2, (z0 + z1) / 2), stripes(len));
      wadd(new BoxGeometry(len, 0.28, 0.02).rotateY(-Math.PI / 2).translate(x0 - run, WALL - 0.19 - drop, (z0 + z1) / 2), stripes(len));
    }
    // --- Coffered ceiling: white beams across every 2.9 m and one along the middle, white step frames, taupe recesses,
    // a ceiling fan in each bay and downlights in the beams (內部 6756, 6761, 6766–6768).
    {
      const ix0 = x0 + 0.3, ix1 = x1 - 0.3, iz0 = z0 + 0.3, iz1 = z1 - 0.3, NB = 6, bw = (ix1 - ix0) / NB, zm = (iz0 + iz1) / 2;
      wbox(taupe, ix0, ix1, CEIL, CEIL + 0.02, iz0, iz1);
      const B = 0.42, BD = 0.5; // beam width, depth below the recess
      for (let i = 0; i <= NB; i++) { const x = ix0 + i * bw; wbox(whitePaint, Math.max(ix0, x - B / 2), Math.min(ix1, x + B / 2), CEIL - BD, CEIL, iz0, iz1); }
      for (const z of [iz0 + B / 4, zm, iz1 - B / 4]) wbox(whitePaint, ix0, ix1, CEIL - BD, CEIL, z - B / 2, z + B / 2);
      const fanBlade = std({ color: 0xf4f4f2, roughness: 0.5 });
      for (let i = 0; i < NB; i++) for (const zc of [(iz0 + zm) / 2, (zm + iz1) / 2]) {
        const xc = ix0 + (i + 0.5) * bw;
        // step frame round the recess inside each coffer
        const hx = bw / 2 - B / 2, hz = (zm - iz0) / 2 - B / 2;
        for (const s of [-1, 1]) {
          wbox(whitePaint, xc - hx, xc + hx, CEIL - 0.2, CEIL, zc + s * hz - (s > 0 ? 0.22 : 0), zc + s * hz + (s < 0 ? 0.22 : 0));
          wbox(whitePaint, xc + s * hx - (s > 0 ? 0.22 : 0), xc + s * hx + (s < 0 ? 0.22 : 0), CEIL - 0.2, CEIL, zc - hz, zc + hz);
        }
        // fan
        wbox(fanBlade, xc - 0.02, xc + 0.02, CEIL - 0.55, CEIL, zc - 0.02, zc + 0.02);
        wadd(new CylinderGeometry(0.11, 0.09, 0.12, 14).translate(xc, CEIL - 0.6, zc), fanBlade, false);
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2 + i;
          wadd(new BoxGeometry(0.62, 0.015, 0.11).translate(0.42, 0, 0).rotateY(a).translate(xc, CEIL - 0.6, zc), fanBlade, false);
        }
      }
      const lightGeo: BufferGeometry[] = [];
      for (let i = 0; i <= NB; i++) for (const zc of [(iz0 + zm) / 2, (zm + iz1) / 2]) lightGeo.push(new CircleGeometry(0.07, 12).rotateX(Math.PI / 2).translate(ix0 + i * bw, CEIL - BD - 0.005, zc));
      wadd(mergeGeometries(lightGeo) ?? lightGeo[0]!, std({ color: 0xfff6dc, emissive: 0xffe2a0, emissiveIntensity: 0.9 }), false);
    }
    // --- Chalkboard on the south wall (on the right coming in): green board in a light-wood frame with 「YUNTECH 雲鄉」
    // chalked in its corner, wood panels either side (內部 6757, 6762).
    {
      const bx0 = x0 + 3.0, bx1 = x0 + 10.6, bz = z1 - 0.31;
      const boardTex = canvasTex(tracker, 1024, 256, (c) => {
        c.fillStyle = '#1f3b30'; c.fillRect(0, 0, 1024, 256);
        c.strokeStyle = 'rgba(230,236,232,0.85)'; c.fillStyle = 'rgba(230,236,232,0.9)'; c.lineWidth = 3;
        c.strokeRect(24, 22, 150, 34);
        c.font = 'bold 26px "Helvetica Neue",Arial,sans-serif'; c.fillText('YUNTECH', 42, 48);
        c.font = 'bold 70px "PingFang TC","Noto Sans TC",sans-serif'; c.fillText('雲鄉', 40, 135);
        c.lineWidth = 2;
        for (let k = 0; k < 4; k++) { c.beginPath(); c.arc(60 + k * 34, 170, 14, 0, Math.PI); c.stroke(); } // cloud scrolls
        c.globalAlpha = 0.08; c.fillStyle = '#ffffff';
        for (let k = 0; k < 400; k++) c.fillRect((k * 97) % 1024, (k * 53) % 256, 3, 1);
      });
      boardTex.wrapS = boardTex.wrapT = ClampToEdgeWrapping;
      // Faces north into the room: turned half round, so its left edge (the logo) is at the west end, by the door.
      wadd(new PlaneGeometry(bx1 - bx0, 1.9).rotateY(Math.PI).translate((bx0 + bx1) / 2, 1.85, bz - 0.035), std({ map: boardTex, roughness: 0.9 }), false);
      wbox(board, bx0, bx1, 0.9, 2.8, bz - 0.03, bz);
      for (const [a, b, c, d] of [[bx0 - 0.1, bx1 + 0.1, 0.8, 0.9], [bx0 - 0.1, bx1 + 0.1, 2.8, 2.9], [bx0 - 0.1, bx0, 0.9, 2.8], [bx1, bx1 + 0.1, 0.9, 2.8]] as const) {
        wbox(bamboo, a, b, c, d, bz - 0.06, bz);
      }
      wbox(bamboo, bx0 - 0.1, bx1 + 0.1, 0.8, 0.84, bz - 0.12, bz); // chalk ledge
      for (const [a, b] of [[bx0 - 1.0, bx0 - 0.1], [bx1 + 0.1, bx1 + 1.0]] as const) wbox(bamboo, a, b, 0.08, 2.9, bz - 0.04, bz);
    }
    // Seats (使用者 2026-12-17: 雲寶寶 can sit down in 雲鄉): drawing position, seat height, facing (drawing x, z).
    const seatsHere: { x: number; z: number; y: number; fx: number; fz: number }[] = [];
    // --- A high counter with stools along the front glass, north of the door (內部 6756, 6764; 外部 5939).
    {
      const cz0 = z0 + 0.5, cz1 = DZ0 - 0.5, cx = x0 + 0.32;
      wbox(counterTop, cx, cx + 0.45, 1.02, 1.07, cz0, cz1, true);
      for (const z of [cz0 + 0.1, (cz0 + cz1) / 2, cz1 - 0.1]) wbox(bamboo, cx + 0.15, cx + 0.25, 0.08, 1.02, z - 0.05, z + 0.05);
      for (let z = cz0 + 0.4; z < cz1 - 0.2; z += 0.75) { // wooden stools, facing the glass
        const sx = cx + 0.8;
        wbox(bamboo, sx - 0.18, sx + 0.18, 0.72, 0.76, z - 0.18, z + 0.18);
        for (const dx of [-0.13, 0.13]) for (const dz of [-0.13, 0.13]) wbox(bamboo, sx + dx - 0.02, sx + dx + 0.02, 0.08, 0.72, z + dz - 0.02, z + dz + 0.02);
        wbox(bamboo, sx - 0.15, sx + 0.15, 0.3, 0.33, z - 0.15, z - 0.12);
        seatsHere.push({ x: sx, z, y: 0.76, fx: -1, fz: 0 });
      }
    }
    // --- Built-in bench with small round tables under the north windows (on the left coming in; 內部 6760, 6767, 6768).
    {
      const bz0 = z0 + 0.3, bz1 = bz0 + 0.45;
      wbox(bamboo, SW.x0, SW.x1, 0.08, 0.45, bz0, bz1, true);
      wbox(bamboo, SW.x0, SW.x1, 0.45, 0.48, bz0, bz1 + 0.02);
      for (let x = SW.x0 + 1.0; x < SW.x1 - 0.5; x += 2.2) {
        wadd(new CylinderGeometry(0.32, 0.32, 0.03, 20).translate(x, 0.74, bz1 + 0.5), counterTop);
        wadd(new CylinderGeometry(0.03, 0.03, 0.66, 8).translate(x, 0.41, bz1 + 0.5), blackLeg);
        wadd(new CylinderGeometry(0.2, 0.22, 0.02, 16).translate(x, 0.09, bz1 + 0.5), blackLeg);
        wsolid(x - 0.3, x + 0.3, 0.08, 0.76, bz1 + 0.2, bz1 + 0.8);
      }
      for (let x = SW.x0 + 0.4; x < SW.x1 - 0.3; x += 0.75) seatsHere.push({ x, z: (bz0 + bz1) / 2, y: 0.48, fx: 0, fz: 1 });
    }
    // --- Wood tables with bentwood chairs in the middle (內部 6756, 6760, 6764, 6765, 6767).
    {
      const chair = (x: number, z: number, face: number): void => { // face: +1 = the chair faces +z
        wbox(bamboo, x - 0.21, x + 0.21, 0.44, 0.48, z - 0.2, z + 0.2);
        for (const dx of [-0.17, 0.17]) for (const dz of [-0.16, 0.16]) wbox(blackLeg, x + dx - 0.015, x + dx + 0.015, 0.08, 0.44, z + dz - 0.015, z + dz + 0.015);
        const bzc = z - face * 0.2;
        for (const dx of [-0.17, 0.17]) wbox(blackLeg, x + dx - 0.015, x + dx + 0.015, 0.48, 0.92, bzc - 0.015, bzc + 0.015);
        wbox(bamboo, x - 0.2, x + 0.2, 0.74, 0.92, bzc - 0.03, bzc + 0.03); // curved back rail
        seatsHere.push({ x, z, y: 0.48, fx: 0, fz: face });
      };
      for (const zc of [z1 - 2.55, z1 - 4.55]) {
        for (const xc of [x0 + 5.2, x0 + 8.6, x0 + 12.0]) {
          wbox(bamboo, xc - 0.85, xc + 0.85, 0.72, 0.77, zc - 0.42, zc + 0.42, true);
          for (const dx of [-0.75, 0.75]) for (const dz of [-0.34, 0.34]) wbox(blackLeg, xc + dx - 0.025, xc + dx + 0.025, 0.08, 0.72, zc + dz - 0.025, zc + dz + 0.025);
          for (const dx of [-0.5, 0, 0.5]) { chair(xc + dx, zc - 0.72, 1); chair(xc + dx, zc + 0.72, -1); }
        }
      }
    }
    // --- East end, north part: sink cabinet with a white top and a basin, black water dispenser; a white door to the
    // south (內部 6758, 6759, 6768).
    {
      const ex = x1 - 0.3;
      wbox(bamboo, ex - 0.6, ex, 0.08, 0.86, EZ.z1 - 1.8, EZ.z1 - 0.2, true);
      wbox(counterTop, ex - 0.62, ex, 0.86, 0.9, EZ.z1 - 1.82, EZ.z1 - 0.18);
      wadd(new CylinderGeometry(0.2, 0.17, 0.05, 18).translate(ex - 0.3, 0.885, EZ.z1 - 0.7), std({ color: 0xdcdcd8, roughness: 0.3 }), false);
      for (const z of [EZ.z1 - 1.05, EZ.z1 - 1.45]) wbox(paleFrame, ex - 0.61, ex - 0.6, 0.3, 0.8, z - 0.18, z + 0.18); // drawer fronts
      wbox(blackLeg, ex - 0.45, ex - 0.05, 0.08, 1.5, EZ.z1 - 2.4, EZ.z1 - 2.0, true); // water dispenser
      wbox(paleFrame, ex - 0.46, ex - 0.44, 1.1, 1.3, EZ.z1 - 2.3, EZ.z1 - 2.1);
      const dz1 = z1 - 0.8, dz0 = dz1 - 0.95;
      wbox(whitePaint, ex - 0.03, ex - 0.01, 0.08, 2.15, dz0, dz1);
      wbox(paleFrame, ex - 0.04, ex - 0.03, 0.2, 0.42, dz0 + 0.2, dz1 - 0.2);
      wbox(steel, ex - 0.09, ex - 0.04, 1.0, 1.03, dz0 + 0.05, dz0 + 0.15);
    }
    // --- Split air conditioners high on the north wall and the east end (內部 6759, 6760, 6767, 6768).
    for (const [x, z, alongX] of [[x0 + 6.0, z0 + 0.3, true], [x0 + 12.5, z0 + 0.3, true], [x1 - 0.3, z0 + 3.0, false]] as const) {
      if (alongX) wbox(paleFrame, x - 0.5, x + 0.5, 2.6, 2.92, z, z + 0.24);
      else wbox(paleFrame, x - 0.24, x, 2.6, 2.92, z - 0.5, z + 0.5);
    }
    // Hand the seats over in world coordinates (turned with the frame).
    const c = Math.cos(yf.th), s = Math.sin(yf.th);
    for (const st of seatsHere) {
      const [wx, wz] = yf.T(st.x, st.z);
      seats.push({ kind: 'chair', x: wx, y: st.y, z: wz, base: 0.08, yaw: Math.atan2(st.fx * c + st.fz * s, -st.fx * s + st.fz * c), building: YUNXIANG, room: YUNXIANG });
    }
  }

  /** Flat world polygon (x, z) at height h as a ShapeGeometry. */
  const wshape = (pts: readonly (readonly [number, number])[], h: number): BufferGeometry => {
    const s = new Shape();
    pts.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z)));
    s.closePath();
    return new ShapeGeometry(s, 1).rotateX(-Math.PI / 2).translate(0, h, 0);
  };
  /** Trimesh collider from an (indexed or not) world-space geometry. */
  const wtrimeshGeo = (geo: BufferGeometry): void => {
    const p = geo.getAttribute('position'), idx = geo.getIndex();
    const v = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const [wx, wz] = yf.T(p.getX(i), p.getZ(i));
      v[i * 3] = wx; v[i * 3 + 1] = p.getY(i); v[i * 3 + 2] = wz;
    }
    const ind = idx ? Uint32Array.from(idx.array as ArrayLike<number>) : new Uint32Array(p.count).map((_, i) => i);
    colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.trimesh(v, ind))));
  };

  // The stair block and the deck along 雲鄉's south side (使用者照片＋空拍): the flight, between grey mosaic walls, rises
  // east from the plaza beside 雲鄉's glass front up to the deck; the deck runs east along the study room's south wall
  // (its skylight to the north) to the walk east, on granite posts with three grooves, with granite-capped parapets and
  // steel rails; underneath it a passage at plaza level. The west face is flush with 雲鄉's front, a deep fascia over the
  // flight's foot and the passage.
  {
    const x0 = YX.x0, x1 = STAIR_X1, z0 = YX.z1, z1 = DECK_Z1;
    const SZ0 = z0 + 0.05, SZ1 = z0 + 2.55, MW = 0.3; // the flight against 雲鄉's south wall; the mosaic wall south of it
    // The foot (使用者照片 2026-12-17): the flight starts from a platform two steps up, the lower step wrapping round its
    // front and its passage side; beside the flight a low mosaic parapet with a stainless rail instead of a full wall,
    // open to the passage up to the deck.
    const N = 16, RISE = TOP / N, TREAD = 0.36, PLAT = 1.2, SX0 = x0 + 0.35;
    const FX0 = SX0 + 0.35 + PLAT, SX1 = FX0 + (N - 2) * TREAD; // flight from FX0 (third riser) to the top at SX1
    const ZR = SZ1 + MW; // the platform reaches over the parapet's line to here
    wbox(granite, SX0, FX0, 0, RISE, SZ0, ZR + 0.35, true); // lower step, front and side
    wbox(granite, SX0 + 0.35, FX0, RISE, 2 * RISE, SZ0, ZR, true); // the platform
    wbox(graniteEdge, SX0, SX0 + 0.06, RISE - 0.04, RISE + 0.003, SZ0, ZR + 0.35);
    wbox(graniteEdge, SX0, FX0, RISE - 0.04, RISE + 0.003, ZR + 0.29, ZR + 0.35);
    wbox(graniteEdge, SX0 + 0.35, SX0 + 0.41, 2 * RISE - 0.04, 2 * RISE + 0.003, SZ0, ZR);
    wbox(graniteEdge, SX0 + 0.35, FX0, 2 * RISE - 0.04, 2 * RISE + 0.003, ZR - 0.06, ZR);
    for (let k = 2; k < N; k++) {
      const xa = FX0 + (k - 2) * TREAD, h = (k + 1) * RISE;
      wbox(granite, xa, xa + TREAD, 0, h, SZ0, SZ1, true);
      wbox(graniteEdge, xa, xa + 0.06, h - 0.04, h + 0.003, SZ0, SZ1);
      wbox(mosaic, xa, xa + TREAD, 0, h + 0.85, SZ1, ZR, true); // the parapet, stepping up with the flight
    }
    wbeam(steel, FX0, SZ1 + MW / 2, 3 * RISE + 1.05, SX1, SZ1 + MW / 2, TOP + 1.05, 0.05);
    for (let k = 2; k < N; k += 3) {
      const x = FX0 + (k - 2) * TREAD + TREAD / 2, h = (k + 1) * RISE + 0.85;
      wbox(steel, x - 0.02, x + 0.02, h, h + 0.22, SZ1 + MW / 2 - 0.02, SZ1 + MW / 2 + 0.02);
    }
    wbox(granite, x0, SX0, 0, 0.06, SZ0, SZ1); // threshold
    // Mosaic walls: 雲鄉's south wall face beside the flight, and the wall between the flight and the passage.
    wbox(mosaic, x0 + 0.3, SX1, 0, 3.85, z0, z0 + 0.04);
    // East of the flight's top the passage's north side stands out flush with the beige mass by the pocket steps
    // (使用者 2026-12-17: 那塊空間的牆壁要凸出來對齊): a solid grey mosaic block from the passage floor to the deck.
    wbox(mosaic, SX1, POCK_SX0, 0, H, z0, SZ1 + MW, true);
    wbeam(steel, FX0, SZ0 + 0.08, 3 * RISE + 0.9, SX1, SZ0 + 0.08, TOP + 0.9, 0.05); // handrail on 雲鄉's side
    // Posts: a mosaic pier at the west face between flight and passage, granite posts along the south edge.
    post(mosaic, x0 + 0.35, SZ1 + MW / 2, 0.35, 0, H);
    const nP = Math.round((x1 - x0 - 0.7) / 3.8), stepP = (x1 - x0 - 0.7) / nP;
    for (let i = 0; i <= nP; i++) {
      const x = x0 + 0.35 + i * stepP, z = z1 - 0.35, [px, py] = xf.toPlan(...yf.T(x, z));
      post(granite, x, z, 0.3, inMoat(px, py) ? D : inPocket(x, z) ? POCK.y : 0, H);
    }
    // Deck slab (open over the flight), dark grey square tiles on top, an edge beam over 雲鄉's fascia on the north.
    const deckTile = std({ map: tileTex, color: 0x77797b, roughness: 0.9 });
    wbox(concrete, x0, SX1, H, TOP - 0.02, SZ1, z1, true);
    wbox(concrete, SX1, x1, H, TOP - 0.02, z0, z1, true);
    wbox(deckTile, x0 + 0.02, SX1, TOP - 0.02, TOP, SZ1 + 0.02, z1 - 0.02); // held in from the fascia's face
    wbox(deckTile, SX1, x1, TOP - 0.02, TOP, z0 + 0.02, z1 - 0.02);
    wbox(concrete, SX1, x1, 3.85, H, z0, z0 + 0.3);
    // The colonnade under it (使用者街景 2026-12-17): a white ceiling with a downstand beam over every post, square grid
    // lights between them.
    {
      const ceil = std({ color: 0xefebe2, emissive: 0x77736a, roughness: 0.8 }); // lit from below only: a little glow keeps it cream
      const CEIL = 3.5, za = SZ1 + MW, zb = z1 - 0.3, lamp = std({ color: 0xf2f4f5, emissive: 0xdfe6ea, emissiveIntensity: 0.5, roughness: 0.4 });
      wbox(ceil, SX0, SX1, CEIL - 0.02, CEIL, za, zb);
      wbox(ceil, SX1, x1, CEIL - 0.02, CEIL, z0 + 0.3, zb);
      for (let i = 0; i <= nP; i++) {
        const x = x0 + 0.35 + i * stepP;
        if (x > SX0) wbox(ceil, x - 0.2, x + 0.2, CEIL - 0.4, CEIL, x < SX1 ? za : z0 + 0.3, zb);
        if (i === nP) continue;
        const xm = x + stepP / 2, zm = (za + zb) / 2;
        if (xm < SX0) continue;
        wbox(steel, xm - 0.32, xm + 0.32, CEIL - 0.05, CEIL - 0.02, zm - 0.32, zm + 0.32);
        wbox(lamp, xm - 0.28, xm + 0.28, CEIL - 0.055, CEIL - 0.05, zm - 0.28, zm + 0.28);
      }
      // Its floor in small grey tiles, and where the moat drops away beyond the posts a granite sill wall with a
      // stainless rail, open above (使用者街景 2026-12-17).
      const greyTile = std({ map: tileTex, color: 0x9c9c98, roughness: 0.8 });
      const moatAt = (x: number, z: number): boolean => { const [px, py] = xf.toPlan(...yf.T(x, z)); return inMoat(px, py); };
      for (let i = 0; i < nP; i++) {
        const xa = x0 + 0.35 + i * stepP, xb = xa + stepP, xm = (xa + xb) / 2;
        const fa = Math.max(xa, SX0), fz0 = xa < SX1 ? za : z0;
        const fb = Math.min(xb, POCK_SX0); // the pocket has its own floor
        if (!moatAt(xm, (fz0 + z1) / 2) && fb > fa) wbox(greyTile, fa, fb, 0.02, 0.045, fz0, z1 - 0.05);
        if (!moatAt(xm, z1 + 0.5) || moatAt(xm, z1 - 0.6)) continue;
        wbox(granite, xa + 0.3, xb - 0.3, 0, 0.85, z1 - 0.6, z1 - 0.3, true);
        wbox(graniteEdge, xa + 0.3, xb - 0.3, 0.85, 0.9, z1 - 0.64, z1 - 0.26);
        wseg(steel, xa + 0.3, z1 - 0.45, xb - 0.3, z1 - 0.45, 0.05, 1.12, 1.17);
        for (const x of [xa + 0.6, xm, xb - 0.6]) wbox(steel, x - 0.02, x + 0.02, 0.9, 1.15, z1 - 0.47, z1 - 0.43);
        wsolid(xa + 0.3, xb - 0.3, 0.85, 1.2, z1 - 0.6, z1 - 0.3);
      }
    }
    // Parapets (使用者照片 5948–5958): concrete fascia below the deck, grey mosaic face above it, a granite-chip cap,
    // square mosaic piers every 3 m standing a little proud, a single stainless tube on short posts over the cap. The
    // west face (over the flight's foot and the passage), the south edge, the north edge east of the flight, and along
    // the stair well.
    const parapet = (ax: number, bx: number, az: number, bz: number, from = 3.3): void => {
      const CAP = TOP + 0.85;
      if (from < TOP) wbox(concrete, ax, bx, from, TOP, az, bz);
      wbox(mosaic, ax, bx, TOP, CAP, az, bz);
      wbox(granite, ax - 0.04, bx + 0.04, CAP, CAP + 0.08, az - 0.04, bz + 0.04);
      wsolid(ax, bx, TOP, TOP + 1.2, az, bz);
      const along = bx - ax > bz - az, len = along ? bx - ax : bz - az, n = Math.max(1, Math.round(len / 3));
      const at = (t: number): [number, number] => (along ? [ax + (bx - ax) * t, (az + bz) / 2] : [(ax + bx) / 2, az + (bz - az) * t]);
      for (let k = 0; k <= n; k++) { // piers
        const [px, pz] = at(k / n);
        wbox(mosaic, px - 0.24, px + 0.24, TOP, CAP + 0.12, pz - 0.24, pz + 0.24);
        wbox(granite, px - 0.27, px + 0.27, CAP + 0.12, CAP + 0.2, pz - 0.27, pz + 0.27);
      }
      const [ta, tb] = [at(0.02), at(0.98)], th = CAP + 0.38;
      wseg(steel, ta[0], ta[1], tb[0], tb[1], 0.06, th - 0.03, th + 0.03); // the tube
      for (let k = 0; k < n; k++) {
        const [px, pz] = at((k + 0.5) / n);
        wbox(steel, px - 0.025, px + 0.025, CAP + 0.08, th, pz - 0.025, pz + 0.025);
      }
    };
    parapet(x0, x0 + 0.35, z0, z1);
    parapet(x0 + 0.35, x1, z1 - 0.3, z1);
    parapet(SX1, x1, z0, z0 + 0.3, H);
    parapet(x0 + 0.35, SX1, SZ1, SZ1 + MW, TOP);
    // The well's north edge too, along 雲鄉's wall top over the flight (使用者 2026-12-19 圖七：加上擋牆和欄杆), carrying the
    // north edge's parapet on west to the corner pier.
    // Set back a little onto the wall so the flight's handrail on 雲鄉's side stays clear of it.
    parapet(x0 + 0.35, SX1, z0 - 0.2, z0 + 0.08, 3.85);
    // The bridge on to 管理一館 (使用者 2026-12-17 截圖紅線：雲鄉二樓的橋延伸接到管一 2F 的門): the same deck, parapets and
    // posts carried on from the deck's east end to the landing outside the door, falling evenly from the deck's height to
    // 管一's 2F floor (about 1 m over 13 m, walked without steps).
    if (maDoor) {
      const [xe, ze] = yf.inv(maDoor[0], maDoor[1]), yEnd = 3.6, L = xe - x1;
      const top = (x: number): number => TOP + ((yEnd - TOP) * (x - x1)) / L;
      /** Prism along the bridge, za..zb wide, from `lo` to `hi` above its sloping surface; UVs in metres like wbox. */
      const slope = (m: Material | null, xa: number, xb: number, lo: number, hi: number, za: number, zb: number, solidToo = false): void => {
        const geo = new BoxGeometry(xb - xa, hi - lo, zb - za).translate((xa + xb) / 2, (lo + hi) / 2, (za + zb) / 2);
        const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal'), uv = geo.getAttribute('uv');
        for (let i = 0; i < pos.count; i++) {
          uv.setXY(i, Math.abs(nor.getX(i)) > 0.5 ? pos.getZ(i) : pos.getX(i), Math.abs(nor.getY(i)) > 0.5 ? pos.getZ(i) : pos.getY(i));
          pos.setY(i, pos.getY(i) + top(pos.getX(i)));
        }
        geo.computeVertexNormals();
        if (solidToo) wtrimeshGeo(geo);
        if (!m) { geo.dispose(); return; }
        const list = wboxes.get(m);
        if (list) list.push(geo);
        else wboxes.set(m, [geo]);
      };
      const CAP = 0.85, TH = TOP - H;
      slope(concrete, x1, xe, -TH, -0.02, z0, z1, false);
      slope(deckTile, x1, xe, -0.02, 0, z0 + 0.02, z1 - 0.02, false);
      slope(null, x1 - 0.02, xe, -TH, 0, z0, z1, true);
      const nB = Math.max(1, Math.round(L / 3));
      for (const [za, zb] of [[z0, z0 + 0.3], [z1 - 0.3, z1]] as const) {
        const zm = (za + zb) / 2;
        slope(concrete, x1, xe, 3.3 - TOP, 0, za, zb);
        slope(mosaic, x1, xe, 0, CAP, za, zb);
        slope(granite, x1, xe, CAP, CAP + 0.08, za - 0.04, zb + 0.04);
        slope(null, x1, xe, 0, 1.2, za, zb, true);
        wbeam(steel, x1, zm, top(x1) + CAP + 0.38, xe, zm, top(xe) + CAP + 0.38, 0.06);
        for (let k = 0; k <= nB; k++) {
          const x = x1 + (L * k) / nB;
          if (k > 0) { // the deck's own parapet ends in a pier at k = 0
            const px = Math.min(x, xe - 0.24);
            wbox(mosaic, px - 0.24, px + 0.24, top(px) - 0.1, top(px) + CAP + 0.12, zm - 0.24, zm + 0.24);
            wbox(granite, px - 0.27, px + 0.27, top(px) + CAP + 0.12, top(px) + CAP + 0.2, zm - 0.27, zm + 0.27);
          }
          if (k < nB) wbox(steel, x + L / nB / 2 - 0.025, x + L / nB / 2 + 0.025, top(x + L / nB / 2) + CAP + 0.04, top(x + L / nB / 2) + CAP + 0.38, zm - 0.025, zm + 0.025);
        }
      }
      // Granite posts under both edges, clear of the door end (管一's own landing carries that).
      const nQ = Math.max(1, Math.round((L - 1.2) / 3.8));
      for (let k = 1; k <= nQ; k++) {
        const x = x1 + ((L - 1.2) * k) / nQ;
        for (const z of [z0 + 0.35, z1 - 0.35]) {
          const [px, py] = xf.toPlan(...yf.T(x, z));
          post(granite, x, z, 0.3, inMoat(px, py) ? D : inPocket(x, z) ? POCK.y : 0, top(x) - TH);
        }
      }
      // The bridge is wider than the landing: a short return on each side, the same distance from the door's axis, so the
      // door stands in the middle of the way through (使用者 2026-12-17：右邊內縮，讓門在走道中間).
      for (const [za, zb] of [[z0 + 0.3, ze - 1.65], [ze + 1.65, z1 - 0.3]] as const) {
        if (zb - za < 0.05) continue;
        wbox(mosaic, xe - 0.25, xe, yEnd - 0.3, yEnd + CAP, za, zb);
        wbox(granite, xe - 0.29, xe + 0.04, yEnd + CAP, yEnd + CAP + 0.08, za - 0.04, zb + 0.04);
        wsolid(xe - 0.25, xe, yEnd - 0.3, yEnd + 1.2, za, zb);
      }
    }
  }

  // The amphitheatre north of 雲鄉 (使用者照片): twelve rows of grey seating steps round to the AMPH_W cheek wall, down to
  // a floor 2.7 m below the plaza paved light with a brown edge, a low half-round stage in front of 雲鄉's back wall,
  // which is hung with the college's teal hoarding. West of the cheek wall the floor runs on into the sunken court.
  {
    const SN = Math.round(ARC_SEG * 3 * ((AMPH_W - PH0) / Math.PI)), SPAN = AMPH_W - PH0, sdr = (AMPH.r - AMPH.r0) / AMPH.steps, crise = -AMPH.d / AMPH.steps;
    const apt = (r: number, phi: number, h: number): number[] => { const [x, z] = amphPt(r, phi); return [x, h, z]; };
    // Floor of the whole opening (amphitheatre and sunken court), its own collider.
    const floor = wshape(pitOutline(), AMPH.d);
    wadd(floor, tile, false);
    wtrimeshGeo(floor);
    // The round floor: lighter paving inside a brown band at the foot of the seats.
    const pale = std({ color: 0xe6e3dc, roughness: 0.8 });
    const brownBand = std({ color: 0x8a5a44, roughness: 0.85 });
    wadd(wshape([[AMPH.x + AMPH.r0, AMPH.z], ...amphArc(AMPH.r0 - 0.25).slice(1, -1), [AMPH.x - AMPH.r0, AMPH.z]], AMPH.d + 0.01), pale, false);
    const band = new Soup();
    for (let k = 0; k < ARC_SEG * 2; k++) {
      const p0 = (k / (ARC_SEG * 2)) * Math.PI, p1 = ((k + 1) / (ARC_SEG * 2)) * Math.PI;
      band.quad(apt(AMPH.r0 - 0.25, p0, AMPH.d + 0.012), apt(AMPH.r0, p0, AMPH.d + 0.012), apt(AMPH.r0, p1, AMPH.d + 0.012), apt(AMPH.r0 - 0.25, p1, AMPH.d + 0.012));
    }
    wadd(band.geometry(1), brownBand, false);
    // Stage: a low half-round platform against the back wall.
    {
      const SR = 2.6, SH = 0.35, st = new Soup();
      const n = 32;
      for (let k = 0; k < n; k++) {
        const p0 = (k / n) * Math.PI, p1 = ((k + 1) / n) * Math.PI;
        st.quad(apt(0, p0, AMPH.d + SH), apt(SR, p0, AMPH.d + SH), apt(SR, p1, AMPH.d + SH), apt(0, p1, AMPH.d + SH));
        st.quad(apt(SR, p0, AMPH.d), apt(SR, p1, AMPH.d), apt(SR, p1, AMPH.d + SH), apt(SR, p0, AMPH.d + SH));
      }
      wadd(st.geometry(1), pale);
      wtrimeshGeo(st.geometry(1));
    }
    // Seating steps.
    const seats = new Soup();
    for (let k = 0; k < SN; k++) {
      const p0 = PH0 + (k / SN) * SPAN, p1 = PH0 + ((k + 1) / SN) * SPAN;
      for (let i = 0; i < AMPH.steps; i++) {
        const ra = AMPH.r0 + i * sdr, rb = ra + sdr, h = AMPH.d + (i + 1) * crise;
        seats.quad(apt(ra, p0, h - crise), apt(ra, p0, h), apt(ra, p1, h), apt(ra, p1, h - crise)); // riser
        seats.quad(apt(ra, p0, h), apt(rb, p0, h), apt(rb, p1, h), apt(ra, p1, h)); // tread
      }
    }
    wadd(seats.geometry(1), concrete);
    wtrimeshGeo(seats.geometry(1));
    for (let i = 0; i < AMPH.steps; i++) { // a dark joint at the back of every tread
      const r = AMPH.r0 + (i + 1) * sdr, h = AMPH.d + (i + 1) * crise + 0.004;
      const edge = new Soup();
      for (let k = 0; k < SN; k++) {
        const p0 = PH0 + (k / SN) * SPAN, p1 = PH0 + ((k + 1) / SN) * SPAN;
        edge.quad(apt(r - 0.05, p0, h), apt(r, p0, h), apt(r, p1, h), apt(r - 0.05, p1, h));
      }
      wadd(edge.geometry(1), groove, false);
    }
    // East end of the steps (behind the cheek wall at PH0).
    const endFace = new Soup();
    for (let i = 0; i < AMPH.steps; i++) {
      const ra = AMPH.r0 + i * sdr, rb = ra + sdr, h = AMPH.d + (i + 1) * crise;
      endFace.quad(apt(ra, PH0, AMPH.d), apt(rb, PH0, AMPH.d), apt(rb, PH0, h), apt(ra, PH0, h));
    }
    wadd(endFace.geometry(1), concrete, false);
    // Sloping granite cheek wall where the seating stops (使用者照片), its top falling with the steps.
    for (const phi of [AMPH_W, PH0]) {
      const T = 0.4, ux = Math.cos(phi), uz = -Math.sin(phi), nx = -uz, nz = ux; // along the ray / across it
      const r0 = AMPH.r0 - 0.2, r1 = AMPH_R, w = new Soup();
      const P = (r: number, side: number, h: number): number[] => [AMPH.x + ux * r + nx * side * T, h, AMPH.z + uz * r + nz * side * T];
      const t0 = AMPH.d + 1.0, t1 = 1.0;
      for (const s of [0, 1]) w.quad(P(r0, s, AMPH.d), P(r1, s, AMPH.d), P(r1, s, t1), P(r0, s, t0)); // sides
      w.quad(P(r0, 0, t0), P(r1, 0, t1), P(r1, 1, t1), P(r0, 1, t0)); // sloping top
      w.quad(P(r0, 0, AMPH.d), P(r0, 0, t0), P(r0, 1, t0), P(r0, 1, AMPH.d)); // inner end
      w.quad(P(r1, 0, AMPH.d), P(r1, 1, AMPH.d), P(r1, 1, t1), P(r1, 0, t1)); // outer end
      wadd(w.geometry(1), granite);
      wtrimeshGeo(w.geometry(1));
    }
    // The sunken court's east edge north of the cheek wall: a retaining wall up to the plaza, railing on top.
    {
      const [, za] = amphPt(AMPH_R, AMPH_W);
      wbox(concrete, SUNK.x1 - 0.3, SUNK.x1, AMPH.d, 0.1, SUNK.z0 + 1.5, za, true);
      wrail(SUNK.x1 - 0.15, SUNK.z0 + 1.6, SUNK.x1 - 0.15, za, 0.1);
    }
    // Rim wall behind the top row.
    for (let k = 0; k < SN; k++) {
      const p0 = (k / SN) * AMPH_W, p1 = ((k + 1) / SN) * AMPH_W;
      const [xa, za] = amphPt(AMPH.r + 0.15, p0), [xb, zb] = amphPt(AMPH.r + 0.15, p1);
      wseg(concrete, xa, za, xb, zb, 0.3, AMPH.d, 0.5, true);
    }
    // Chord: 雲鄉's back wall carries its middle; east of it the stair well (below), west of it a retaining wall
    // with a railing at plaza level, out to the sunken court's west end.
    wbox(concrete, SUNK.x0, YX.x0, AMPH.d, 0.1, YX.z0, YX.z0 + 0.3, true);
    wrail(SUNK.x0 + 0.1, YX.z0 + 0.15, YX.x0, YX.z0 + 0.15, 0.1);
    // The hoarding: teal panels with the college's orange mark and name, along the back wall and on west.
    {
      const W = 6;
      const hoardTex = canvasTex(tracker, 768, 256, (c) => {
        c.fillStyle = '#1f5f73'; c.fillRect(0, 0, 768, 256);
        c.fillStyle = '#16485a'; c.fillRect(0, 236, 768, 20);
        c.fillStyle = '#e57b2c'; c.fillRect(40, 40, 70, 110); // the orange mark
        c.fillStyle = '#1f5f73'; c.fillRect(62, 66, 26, 84);
        c.fillStyle = '#ffffff'; c.textBaseline = 'middle';
        c.font = 'bold 54px "PingFang TC","Noto Sans TC",sans-serif'; c.fillText('管理學院', 130, 78);
        c.font = '24px "Helvetica Neue",Arial,sans-serif'; c.fillText('College of Management', 134, 124);
        c.globalAlpha = 0.25; c.font = 'italic bold 64px "Helvetica Neue",Arial,sans-serif'; c.fillText('Management', 300, 205); c.globalAlpha = 1;
      });
      hoardTex.wrapS = hoardTex.wrapT = ClampToEdgeWrapping;
      const hoard = std({ map: hoardTex, roughness: 0.7 });
      const hx0 = AMPH.x - AMPH_R + 0.6, hx1 = YX.x1 - 0.3, HH = -AMPH.d + 0.3;
      for (let x = hx0; x < hx1 - 0.5; x += W) {
        const w = Math.min(W, hx1 - x);
        const geo = new PlaneGeometry(w, HH).rotateY(Math.PI).translate(x + w / 2, AMPH.d + HH / 2, YX.z0 - 0.02);
        const uv = geo.getAttribute('uv');
        for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (w / W));
        wadd(geo, hoard, false);
      }
    }
    // The canopy (使用者照片): granite-faced square posts round the rim joined by a deep ring beam, blue glass resting on
    // steel brackets that reach out over the walk behind; past the cheek wall the posts stand on the court floor.
    const blueGlass = std({ color: 0x8fc4d8, roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.5, depthWrite: false });
    const C0 = 0.1, C1 = Math.PI - 0.1, CN = 33;
    const canopy = new Soup();
    for (let k = 0; k <= CN; k++) {
      const p = C0 + ((C1 - C0) * k) / CN;
      const [xi, zi] = amphPt(CANOPY.rIn, p), [xo, zo] = amphPt(CANOPY.rOut, p);
      if (k < CN) {
        const q = C0 + ((C1 - C0) * (k + 1)) / CN;
        canopy.quad(apt(CANOPY.rIn, p, CANOPY.hi), apt(CANOPY.rOut, p, CANOPY.lo), apt(CANOPY.rOut, q, CANOPY.lo), apt(CANOPY.rIn, q, CANOPY.hi));
        const [xi2, zi2] = amphPt(CANOPY.rIn, q), [xo2, zo2] = amphPt(CANOPY.rOut, q);
        wseg(granite, xi, zi, xi2, zi2, 0.5, CANOPY.hi - 0.8, CANOPY.hi); // ring beam
        wseg(steel, xo, zo, xo2, zo2, 0.08, CANOPY.lo - 0.08, CANOPY.lo); // glass edge
      }
      wbeam(steel, xi, zi, CANOPY.hi - 0.05, xo, zo, CANOPY.lo - 0.04, 0.07); // bracket
      if (k % 3 === 0) post(granite, xi, zi, 0.3, p > AMPH_W ? AMPH.d : 0.5, CANOPY.hi - 0.8);
    }
    wadd(canopy.geometry(1), blueGlass, false);
    // Paving round the amphitheatre out past the canopy, where the courtyard slabs do not reach.
    // Its west end stops at the sunken court's edge (使用者 2026-12-19 圖八：多一角): the outer arc ran on past the line
    // from the bowl's rim to the court's corner, a wedge of paving hanging over the court.
    const RO = CANOPY.rOut + 0.6, pit = pitOutline();
    const outPt = (phi: number): boolean => !inPoly(...amphPt(RO, phi), pit);
    let lo = 0, hi = AMPH_W;
    if (!outPt(hi)) { // find where the arc enters the court
      while (hi - lo > 1e-4) { const m = (lo + hi) / 2; if (outPt(m)) lo = m; else hi = m; }
    } else lo = AMPH_W;
    const outer = amphArc(RO, lo), inner = amphArc(AMPH_R, AMPH_W);
    wadd(wshape([...outer, ...inner.reverse()], 0.02), tile, false);
  }

  // The amphitheatre's east end (使用者街景照片 75–97, 2026-12-17). From the colonnade under the deck two flights with
  // yellow nosings go down north beside 雲鄉's east wall (a dark grille low in it), split by a stepped planter of white
  // gravel, to the floor, which runs on past 雲鄉's corner into the bowl; the seating stops short at a granite cheek wall
  // with a curved planter of broad-leaved plants in front of it. East of the flights a beige mosaic wall with a round
  // window and dark bands round it; over it all a roof with an X of beams under it, square mosaic posts at its edge.
  {
    const d = AMPH.d, { x0, x1, top } = WELL, PY = POCK.y, N = 8, RISE = (PY - d) / N, TREAD = 0.3, zBot = top - (N - 1) * TREAD;
    const beigeTex = canvasTex(tracker, 128, 128, (c) => {
      c.fillStyle = '#8f8574'; c.fillRect(0, 0, 128, 128);
      let s = 17;
      const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let y = 0; y < 128; y += 8) for (let x = 0; x < 128; x += 8) {
        const v = Math.floor(r() * 40);
        c.fillStyle = `rgb(${178 + v},${165 + v},${140 + v})`; c.fillRect(x + 1, y + 1, 7, 7);
      }
    });
    beigeTex.repeat.set(1 / 0.8, 1 / 0.8);
    const beige = std({ map: beigeTex, roughness: 0.6 });
    const nosing = std({ color: 0xd2ae55, roughness: 0.7 });
    const gravel = std({ color: 0xdcdad3, roughness: 1 });
    const WALL0 = x1 - 0.3; // the round-window wall: WALL0..x1
    const FA: [number, number] = [x0, x0 + (x1 - 0.3 - x0 - 0.45) / 2], PL: [number, number] = [FA[1], FA[1] + 0.45], FB: [number, number] = [PL[1], WALL0];
    // Treads from the floor up, i = 0 lowest; the last riser meets the colonnade floor at z = top.
    for (let i = 0; i < N - 1; i++) {
      const za = zBot + i * TREAD, h = d + (i + 1) * RISE;
      for (const [xa, xb] of [FA, FB]) {
        wbox(granite, xa, xb, d, h, za, za + TREAD, true);
        wbox(nosing, xa, xb, h - 0.02, h + 0.004, za, za + 0.07);
      }
      wbox(beige, PL[0], PL[1], d, h + 0.55, za, za + TREAD, true); // planter, stepping down with the flights
      wbox(gravel, PL[0] + 0.06, PL[1] - 0.06, h + 0.55, h + 0.56, za, za + TREAD);
    }
    wbox(beige, PL[0], PL[1], PY, PY + 0.55, top, top + 0.9, true); // its head at colonnade level
    wbox(gravel, PL[0] + 0.06, PL[1] - 0.06, PY + 0.55, PY + 0.56, top, top + 0.84);
    for (const [xa, xb] of [FA, FB]) wbox(nosing, xa, xb, PY - 0.02, PY + 0.004, top, top + 0.3); // warning strip at the head
    // Handrails on 雲鄉's wall and the round-window wall.
    for (const x of [x0 + 0.08, WALL0 - 0.08]) {
      wbeam(steel, x, top, PY + 0.9, x, zBot, d + 0.9, 0.05);
      for (let k = 0; k <= 3; k++) {
        const z = top - ((top - zBot) * k) / 3, h = PY + ((d - PY) * k) / 3 + 0.9;
        const [ba, bb] = x < WALL0 - 1 ? [x0, x] : [x, WALL0]; // bracket from the wall to the rail
        wbox(steel, ba, bb, h - 0.08, h - 0.02, z - 0.015, z + 0.015);
      }
    }
    // 雲鄉's east wall below the colonnade, with a dark grille near the foot of the flights.
    wbox(concrete, x0 - 0.3, x0, d, 0, AMPH.z, top, true);
    const gz0 = AMPH.z + 0.6, gz1 = gz0 + 2.2;
    wbox(dark, x0, x0 + 0.02, d + 0.3, d + 2.1, gz0, gz1);
    for (let y = d + 0.36; y < d + 2.1; y += 0.12) wbox(steel, x0 + 0.02, x0 + 0.05, y, y + 0.03, gz0, gz1);
    // The round-window wall from the floor to the roof, three dark bands round it and one through the window. The
    // window is an open round hole (使用者街景 2026-12-17: 看得穿), framed in granite; the collider stays whole.
    const WZ = (AMPH.z + top) / 2 + 0.6, WY = 1.75, WR = 0.75;
    {
      const sh = new Shape([new Vector2(AMPH.z, d), new Vector2(top, d), new Vector2(top, H), new Vector2(AMPH.z, H)]);
      const hole = new Path();
      hole.absarc(WZ, WY, WR, 0, Math.PI * 2, true);
      sh.holes.push(hole);
      // Extruded along +z, then turned so the depth runs along x (WALL0..x1) and shape x becomes drawing z.
      wadd(new ExtrudeGeometry(sh, { depth: x1 - WALL0, bevelEnabled: false, curveSegments: 32 }).rotateY(-Math.PI / 2).translate(x1, 0, 0), beige);
      wsolid(WALL0, x1, d, H, AMPH.z, top);
    }
    for (const hy of [0.55, 0.75, 0.95]) wbox(groove, WALL0 - 0.02, x1 + 0.02, hy, hy + 0.05, AMPH.z, top);
    wbox(groove, WALL0 - 0.02, x1 + 0.02, WY - 0.03, WY + 0.02, AMPH.z, WZ - WR - 0.2);
    wbox(groove, WALL0 - 0.02, x1 + 0.02, WY - 0.03, WY + 0.02, WZ + WR + 0.2, top);
    for (const [x, rot] of [[WALL0 - 0.035, -Math.PI / 2], [x1 + 0.035, Math.PI / 2]] as const) {
      wadd(new RingGeometry(WR, WR + 0.18, 32).rotateY(rot).translate(x + (x < x1 ? -0.01 : 0.01), WY, WZ), graniteEdge, false);
    }
    // Retaining wall with a granite cap where the well meets the plaza north of it.
    wbox(concrete, AMPH.x + AMPH_R - 0.15, WALL0, d, 1.0, AMPH.z - 0.3, AMPH.z, true);
    wbox(granite, AMPH.x + AMPH_R - 0.19, WALL0, 1.0, 1.08, AMPH.z - 0.34, AMPH.z + 0.04);
    // Curved planter in front of the cheek wall.
    {
      const rA = AMPH.r0 + 0.8, rB = AMPH.r - 0.8, pA = PH0 - 0.16, PH = 0.6, n = 10;
      const ring: [number, number][] = [
        ...Array.from({ length: n + 1 }, (_, i) => amphPt(rB, PH0 - (0.16 * i) / n)),
        ...Array.from({ length: n + 1 }, (_, i) => amphPt(rA, pA + (0.16 * i) / n)),
      ];
      const sides = new Soup();
      for (let i = 0; i < ring.length; i++) {
        const [xa, za] = ring[i]!, [xb, zb] = ring[(i + 1) % ring.length]!;
        sides.quad([xa, d, za], [xb, d, zb], [xb, d + PH, zb], [xa, d + PH, za]);
      }
      wadd(sides.geometry(1), granite);
      wtrimeshGeo(sides.geometry(1));
      const lid = wshape(ring, d + PH - 0.08);
      wadd(lid, std({ color: 0x4a3a2c, roughness: 1 }), false);
      wtrimeshGeo(wshape(ring, d + PH));
      const leaves: BufferGeometry[] = [], leafGeo = new IcosahedronGeometry(0.5, 0);
      for (let k = 0; k < 6; k++) {
        const [x, z] = amphPt(rA + ((rB - rA) * (k + 0.5)) / 6, PH0 - 0.08);
        leaves.push(leafGeo.clone().scale(1.2, 0.8 + (k % 2) * 0.3, 1.2).translate(x, d + PH + 0.3, z));
      }
      wadd(mergeGeometries(leaves) ?? leafGeo, shrub);
    }
    // The roof: a slab level with the deck, a pale soffit with an X of downstand beams, an edge beam on the north and
    // square mosaic posts.
    const RX1 = STAIR_X1, RZ1 = YX.z1, soffit = std({ color: 0xefebe2, emissive: 0x77736a, roughness: 0.8 });
    wbox(concrete, x0, RX1, H, TOP, AMPH.z, RZ1, true);
    wbox(soffit, x0, RX1, H - 0.02, H, AMPH.z, RZ1);
    wbox(concrete, x0, RX1, 3.7, H, AMPH.z, AMPH.z + 0.35);
    wseg(soffit, x0, AMPH.z, RX1, RZ1, 0.35, 3.85, H);
    wseg(soffit, x0, RZ1, RX1, AMPH.z, 0.35, 3.85, H);
    post(mosaic, (PL[0] + PL[1]) / 2, zBot - 0.45, 0.25, d, 3.7);
    post(mosaic, x1 + 0.25, AMPH.z + 0.3, 0.25, PY, 3.7); // beside the wall, clear of the ramp
    // The pocket (圖二): its floor in grey tiles, the steps up west into the passage under the deck and east on under the
    // bridge, a retaining wall where the plaza stands above it, a sill wall with a stainless rail along the courtyard.
    {
      const RS = -PY / POCK.n, T = POCK.tread, Z0 = YX.z1, Z1 = DECK_Z1;
      for (const [xa, xb, za, zb] of [[x0, x1, top, Z0], [x1, POCK.rx1, AMPH.z, Z0], [x0, STRIP_X1, Z0, Z1]] as const) {
        wbox(concrete, xa, xb, d, PY - 0.03, za, zb, true);
        wbox(tile, xa, xb, PY - 0.03, PY, za, zb); // white tiles (使用者 2026-12-17)
      }
      // 使用者 2026-12-17 (圖二圈起來的牆): beside 雲鄉's south-east corner a beige mosaic mass from the pocket up to the
      // deck, a round window in its east face and the dark bands wrapping its corner; the west steps run beside it.
      const MZ = Z0 + 2.85; // flush with the west flight's parapet line (使用者 2026-12-17: 牆再凸出來一點)
      wbox(concrete, x0 - 0.3, x0, d, 0, top, Z0, true); // close 雲鄉's footing at its south-east corner
      wbox(beige, POCK_SX0, x0, d, H, Z0, MZ, true);
      {
        const WZ2 = (Z0 + MZ) / 2, WY2 = PY + 2.5, R2 = 0.7;
        wadd(new CircleGeometry(R2, 32).rotateY(Math.PI / 2).translate(x0 + 0.02, WY2, WZ2), std({ color: 0x5f7a6c, roughness: 0.15, metalness: 0.3 }), false);
        wadd(new RingGeometry(R2, R2 + 0.18, 32).rotateY(Math.PI / 2).translate(x0 + 0.03, WY2, WZ2), graniteEdge, false);
        for (const hy of [PY + 1.2, PY + 1.45, PY + 1.7]) {
          wbox(groove, x0 - 0.01, x0 + 0.02, hy, hy + 0.05, Z0, MZ); // east face
          wbox(groove, POCK_SX0, x0 + 0.02, hy, hy + 0.05, MZ - 0.01, MZ + 0.02); // round the corner along the steps
        }
      }
      for (let k = 0; k < POCK.n - 1; k++) { // west: up into the passage beside the mass; east: up under the bridge
        const h = PY + (k + 1) * RS;
        wbox(granite, x0 - (k + 1) * T, x0 - k * T, d, h, MZ, Z1 - 0.3, true);
        wbox(graniteEdge, x0 - k * T - 0.06, x0 - k * T, h - 0.04, h + 0.003, MZ, Z1 - 0.3);
      }
      wbox(tile, POCK_EX1 - 0.02, STRIP_X1 + 0.9, PY + 0.012, PY + 0.016, Z0, Z1); // under the bridge, over the court's brick
      wbox(mosaic, POCK_SX0, x0, d, 0, Z0, Z0 + 0.04); // 雲鄉's south wall face down to the pocket
      // Close the cut in the ground round the steps (使用者 2026-12-17: 破圖): the last riser up to the floor at each end,
      // and the side of the east steps where the lawn stands at plaza level.
      wbox(granite, POCK_SX0 - 0.06, POCK_SX0, d, 0.003, Z0, Z1 - 0.3, true);
      // East of the ramp the ground is down at this level too now (LOW_N): no retaining wall there.
      wbox(concrete, x1, AMPH.x + CANOPY.rOut + 1.4, d, 1.0, AMPH.z - 0.3, AMPH.z, true); // and under the plaza north of it
      // Along the courtyard it is open: the statue court is down at the pocket's level (COURT_LOW).
    }

    // The ramp walk (使用者街景 2026-12-17): from the colonnade north past the round-window wall, then round the
    // amphitheatre's east side outside the canopy, pale concrete between two stainless railings, the lawn beyond.
    {
      const RR0 = CANOPY.rOut + 1.4, RR1 = RR0 + 2.4, P1 = 1.25, n = 24;
      const pale = std({ color: 0xd6d3cb, roughness: 0.85 });
      const xa = AMPH.x + RR0, xb = AMPH.x + RR1;
      // Its straight part slopes from the pocket floor up to plaza level at the chord, on a solid with its sides showing.
      {
        const ramp = new Soup(), h = (z: number): number => POCK.y + ((0.055 - POCK.y) * (RZ1 - z)) / (RZ1 - AMPH.z);
        ramp.quad([xa, h(RZ1), RZ1], [xb, h(RZ1), RZ1], [xb, h(AMPH.z), AMPH.z], [xa, h(AMPH.z), AMPH.z]);
        const side = new Soup();
        for (const x of [xa, xb]) side.quad([x, d, RZ1], [x, h(RZ1), RZ1], [x, h(AMPH.z), AMPH.z], [x, d, AMPH.z]);
        wadd(ramp.geometry(1), pale, false);
        wadd(side.geometry(1), concrete, false);
        wtrimeshGeo(ramp.geometry(1));
        // Its sides are solid, and so is the bank under its head as far as 管一's skirt wall: without them you walked in
        // under the ramp and out below the campus ground, and fell off the map (使用者 2026-12-23).
        wtrimeshGeo(side.geometry(1));
        wbox(concrete, xa - 0.1, POCK.rx1 + 0.25, d, 0.02, AMPH.z - 0.3, AMPH.z, true);
        wbeam(steel, xa - 0.05, RZ1, h(RZ1) + 1.0, xa - 0.05, AMPH.z, h(AMPH.z) + 1.0, 0.05); // pocket-side rail
        wbeam(steel, xb + 0.05, RZ1, h(RZ1) + 1.0, xb + 0.05, AMPH.z, h(AMPH.z) + 1.0, 0.05); // lawn side
        for (let k = 0; k <= 5; k++) {
          const z = RZ1 + ((AMPH.z - RZ1) * k) / 5;
          for (const x of [xa - 0.05, xb + 0.05]) wbox(steel, x - 0.025, x + 0.025, h(z), h(z) + 1.0, z - 0.025, z + 0.025);
        }
        wseg(null, xa - 0.05, RZ1, xa - 0.05, AMPH.z, 0.06, -0.3, 1.2, true);
      }
      const arc = (r: number, a: number, b: number): [number, number][] =>
        Array.from({ length: n + 1 }, (_, i) => amphPt(r, a + ((b - a) * i) / n));
      wadd(wshape([...arc(RR1, 0, P1), ...arc(RR0, 0, P1).reverse()], 0.055), pale, false);
      // Between the rim and the ramp the walk is laid in the canopy ring's white tiles, over the brick and pavers that
      // otherwise show through there (使用者 2026-12-17: 綠框改白色地磚).
      wadd(wshape([...arc(RR0 - 0.05, 0, P1), ...arc(AMPH_R, 0, P1).reverse()], 0.065), tile, false);
      const railArc = (r: number, a: number, b: number): void => {
        const pts = arc(r, a, b);
        for (let i = 0; i < n; i += 2) {
          const [p, q] = [pts[i]!, pts[Math.min(n, i + 2)]!];
          wrail(p[0], p[1], q[0], q[1], 0);
        }
      };
      railArc(RR1 + 0.05, 0, P1);
      railArc(RR0 - 0.05, 0.15, P1); // the bowl side, open at its foot onto the walk under the canopy
    }
  }

  // The sunken court west of the amphitheatre (使用者照片), at its floor level: on the north 管理三館's lower floor
  // (granite posts with grooves, barred windows, air conditioners) with a stair along it up to ground level at the
  // east; on the west an undercroft under a deck whose front curves out, on round posts, with black-framed glass doors
  // in its back wall and planters along the deck's edge; the chord wall on the south with a pipe on it.
  {
    const d = AMPH.d;
    // 管理三館's lower floor.
    const fz = SUNK.z0;
    wbox(concrete, SUNK.x0, SUNK.x1, d, 0.1, fz - 0.3, fz, true);
    const bars = std({ color: 0x5a5e60, roughness: 0.5, metalness: 0.5 });
    for (let x = SUNK.x0 + 1.8; x < SUNK.x1 - 6.5; x += 3.6) {
      post(granite, x, fz + 0.15, 0.3, d, 0.1);
      const wx0 = x + 0.6, wx1 = x + 3.0;
      wbox(dark, wx0, wx1, d + 0.9, d + 2.3, fz + 0.01, fz + 0.03);
      for (let bx = wx0 + 0.15; bx < wx1; bx += 0.3) wbox(bars, bx - 0.015, bx + 0.015, d + 0.9, d + 2.3, fz + 0.04, fz + 0.07);
      for (const bh of [d + 1.3, d + 1.8]) wbox(bars, wx0, wx1, bh - 0.015, bh + 0.015, fz + 0.04, fz + 0.07);
      wbox(paleFrame, x + 1.2, x + 2.1, d + 0.1, d + 0.75, fz + 0.03, fz + 0.38); // air conditioner
    }
    // Stair along it up to ground level, rising east.
    {
      const N = 12, RISE = -d / N, X1 = SUNK.x1, TREAD = 0.48, SZ0 = fz, SZ1 = fz + 1.5;
      for (let k = 0; k < N; k++) {
        const xb = X1 - (N - 1 - k) * TREAD, h = d + (k + 1) * RISE;
        wbox(granite, xb - TREAD, xb, d, h, SZ0, SZ1, true);
        wbox(graniteEdge, xb - TREAD, xb - TREAD + 0.06, h - 0.04, h + 0.003, SZ0, SZ1);
      }
      const xs = X1 - N * TREAD;
      wbox(concrete, xs, X1, d, d + 0.2, SZ1, SZ1 + 0.2, true);
      wbeam(steel, xs + 0.2, SZ1 + 0.1, d + RISE + 0.9, X1, SZ1 + 0.1, 0.9, 0.05);
      for (let k = 0; k <= 4; k++) { const x = xs + 0.2 + ((X1 - xs - 0.2) * k) / 4, h = d + RISE + (k / 4) * (-d - RISE); wbox(steel, x - 0.025, x + 0.025, h, h + 0.9, SZ1 + 0.075, SZ1 + 0.125); }
      wsolid(xs, X1, d, 1.0, SZ1 + 0.05, SZ1 + 0.15);
    }
    // Pipe down the chord wall's face.
    wbox(steel, -210.4, -210.3, d + 0.5, 0.3, SUNK.z1 - 0.12, SUNK.z1 - 0.02);
    wbox(steel, -211.6, -210.3, d + 2.0, d + 2.1, SUNK.z1 - 0.12, SUNK.z1 - 0.02);
    // The undercroft.
    const zs = (t: number): number => SUNK.z0 + (SUNK.z1 - SUNK.z0) * t;
    const frontX = (t: number): number => UNDER.front + UNDER.bulge * Math.sin(Math.PI * t);
    const NF = 16, front = Array.from({ length: NF + 1 }, (_, i) => [frontX(i / NF), zs(i / NF)] as [number, number]);
    const deckPoly: [number, number][] = [[UNDER.back, SUNK.z0], ...front, [UNDER.back, SUNK.z1]];
    wbox(concrete, UNDER.back, UNDER.back + 0.3, d, 0.05, SUNK.z0, SUNK.z1, true); // back wall
    const top = wshape(deckPoly, 0.05);
    wadd(top, tile, false);
    wtrimeshGeo(top);
    wadd(wshape(deckPoly, -0.3), paleFrame, false); // soffit
    const edge = new Soup();
    for (let i = 0; i < NF; i++) {
      const [xa, za] = front[i]!, [xb, zb] = front[i + 1]!;
      edge.quad([xa, -0.3, za], [xb, -0.3, zb], [xb, 0.05, zb], [xa, 0.05, za]);
    }
    wadd(edge.geometry(1), concrete, false);
    // Round posts under the curved edge, grooved.
    for (const t of [0.14, 0.38, 0.62, 0.86]) {
      const x = frontX(t) - 0.5, z = zs(t);
      wadd(new CylinderGeometry(0.3, 0.3, 0.3 - d, 20).translate(x, (d - 0.3) / 2, z), granite);
      for (let k = 0; k < 3; k++) wadd(new CylinderGeometry(0.31, 0.31, 0.03, 20).translate(x, d + 1.0 + k * 0.12, z), groove, false);
      wsolid(x - 0.25, x + 0.25, d, -0.3, z - 0.25, z + 0.25);
    }
    // Black-framed glass double doors in the back wall.
    for (const t of [0.22, 0.48, 0.74]) {
      const z = zs(t), x = UNDER.back + 0.31;
      wbox(dark, x, x + 0.02, d, d + 2.3, z - 1.0, z + 1.0);
      for (const dz of [-1.0, 0, 1.0]) wbox(frame, x, x + 0.06, d, d + 2.3, z + dz - 0.05, z + dz + 0.05);
      wbox(frame, x, x + 0.06, d + 2.25, d + 2.35, z - 1.0, z + 1.0);
      for (const dz of [-0.12, 0.12]) wbox(steel, x + 0.06, x + 0.09, d + 0.9, d + 1.3, z + dz - 0.015, z + dz + 0.015);
    }
    // Planters with shrubs along the deck's edge, a rail behind them.
    const shrubGeo2 = new IcosahedronGeometry(0.45, 0);
    const bush: BufferGeometry[] = [];
    for (let i = 0; i < NF; i += 2) {
      const [xa, za] = front[i]!, [xb, zb] = front[Math.min(NF, i + 2)]!;
      const cx = (xa + xb) / 2 - 0.45, cz = (za + zb) / 2;
      wseg(concrete, xa - 0.45, za, xb - 0.45, zb, 0.8, 0.05, 0.65, true);
      bush.push(shrubGeo2.clone().scale(1.4, 0.7, 1.4).translate(cx, 0.85, cz));
    }
    wadd(mergeGeometries(bush) ?? shrubGeo2, shrub);
  }

  for (const [m, list] of wboxes) wadd(mergeGeometries(list) ?? list[0]!, m);

  for (const [m, list] of boxes) add(mergeGeometries(list) ?? list[0]!, m);

  mergeStatic(g, tracker);

  return {
    seats,
    doors,
    dispose() {
      for (const c of colliders) physics.removeCollider(c, false);
      g.removeFromParent();
      wg.removeFromParent();
    },
  };
}
