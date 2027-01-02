/**
 * Hand-built building data (assets-src/floorplans/<name>/*.source.json → public/data/buildings/<id>.json).
 * Plan coordinates: metres, origin at the top-left of the drawing's dimension extents, +X right,
 * +Y down (as drawn). `transform` maps plan → world: world = R(angle) · (P − planCentroid) + worldCentroid.
 */
export type Rect = [number, number, number, number]; // [x0, y0, x1, y1]
export type Vec2 = [number, number];

export type SpaceKind = 'room' | 'lobby' | 'corridor' | 'toilet' | 'stair' | 'elevator' | 'void';
/** rail: a waist-high glass railing with a full-height invisible barrier (looking into a stairwell). */
export type OpeningKind = 'door' | 'open' | 'exit' | 'closed' | 'elevator' | 'rail';
export type FurnishKind =
  | 'stacks'
  | 'periodicals'
  | 'picturebooks'
  | 'reading'
  | 'office'
  | 'discussion'
  | 'carrel'
  | 'theater'
  | 'classroom'
  | 'exhibit'
  | 'dorm'
  | 'dormLoft'
  | 'restroom'
  /** 多功能教室 (MA214, from the photo): screen and lectern at the front, tiers of long wooden desks with microphones. */
  | 'conference'
  /** 休息區 (from the photo): wood-panelled walls and entrance frame, wooden floor, benches and low tables. */
  | 'lounge'
  | 'hallBench'
  | 'panelHall'
  | 'commons';

export interface Space {
  id: string;
  code?: string;
  name: string;
  kind: SpaceKind;
  /** Ceiling height above the floor (m). */
  ceiling: number;
  /** Area from the official space table (m²), used to validate the trace. */
  legendArea?: number;
  /** Plain walls all round: no clerestory glass toward corridors (store and tool rooms). */
  solidWalls?: boolean;
  /** panelHall only between these plan Y (no bench): 管一 1F 中央穿廊玻璃門到柱廊那段，照 2F 同位置做。 */
  panelSpan?: [number, number];
  /** A stairwell walked through (Stair.walk), below the top storey: no roof plane at the top of this storey, so the flights below show
   *  from the floor above (管一樓梯 B). */
  openShaft?: boolean;
  /** Open to the floor above (stair halls under a void): no ceiling quad or ceiling collider. */
  noCeiling?: boolean;
  /** Use the base building floor finish instead of a level-specific one. */
  standardFloor?: boolean;
  /** Spaces sharing a group are one room split only to vary the ceiling (no wall between them). */
  group?: string;
  /** Void only: its edges get no generated railing (a hand-built parapet stands there); rooms beside it get walls. */
  customEdge?: boolean;
  /**
   * Double-height space whose edge toward lower-ceilinged neighbours is hand-built (管理二館 lobby's mosaic wave):
   * no generated header wall over those openings, which would step through the smooth face.
   */
  customHeader?: boolean;
  /** A hinged glass leaf with a dark metal frame. */
  glazedDoor?: boolean;
  /** Corridor walled off with doors: its doors get hinged leaves like a room's (管理二館 1F 107 旁走道). */
  doorLeaves?: boolean;
  doubleLeaf?: boolean;
  /** Lay furniture out in the largest rect only (generated rooms whose edges follow a raster). */
  furnishMain?: boolean;
  /** Furniture layout to generate inside this space. */
  furnish?: FurnishKind;
  rects: Rect[];
}

export interface Opening {
  kind: OpeningKind;
  a: Vec2;
  b: Vec2;
  label?: string;
  /** Exit only: black-framed sliding leaves instead of aluminium. */
  frame?: 'dark';
  /** Exit only: another make of leaf (autoDoors.ts DoorSpec.leaves); push leaves are hinged and open outward. */
  leaves?: 'push' | 'glass';
  /** Sensor-operated exit on a raised entrance level. */
  automatic?: boolean;
  /** Room doors: a plain white leaf, or a frameless pane of clear glass with a long steel handle (管一 2F 資管系辦，使用者照片), or a pair of dark metal leaves in a wall clad 10 cm thicker on its lower side (管一 1F MA101 騎樓). */
  leaf?: 'white' | 'glass' | 'dark';
  /** Moving leaf height beneath a fixed transom. */
  leafHeight?: number;
}

export interface Sign {
  kind: 'directory' | 'entrance';
  at: Vec2;
  /** Direction the sign face points to (plan axes). */
  facing: Vec2;
}

/** A cafeteria stall: back against a wall, serving toward `facing`. */
export interface Stall {
  name: string;
  /** Centre of the stall's footprint (plan). */
  at: Vec2;
  facing: Vec2;
  width: number;
  /** Key into STALL_MENUS; absent for non-shop counters (tray return). */
  menu?: 'buffet' | 'noodles' | 'bento' | 'drinks' | 'gorilla' | 'monkey';
  /** A restaurant's storefront (logo sign, menu board, brand colours) instead of a plain stall. */
  brand?: 'gorilla' | 'monkey';
}

/** A hand-placed wall fitting: `at` is on the wall line, `facing` points into the room / corridor. */
export interface Fixture {
  /** `reserve`: nothing drawn here, only keeps auto-placed fittings (bins) clear of a hand-built prop, e.g. 管理二館 1F's drinking fountain. */
  kind: 'vending' | 'mirror' | 'reserve';
  at: Vec2;
  facing: Vec2;
  /** Along the wall (m). */
  width: number;
  /** Mirrors: glass height (m, default 2.05). */
  height?: number;
}

export interface FloorPlan {
  /** Height of this floor's exterior band (covers double-height halls and mezzanines). */
  bandTop: number;
  spaces: Space[];
  openings: Opening[];
  signs: Sign[];
  elevator?: { landing: Vec2; facing: Vec2 };
  stalls?: Stall[];
  fixtures?: Fixture[];
  /** Free-standing full-height walls within a continuous space. */
  partitions?: { axis: 'h' | 'v'; at: number; from: number; to: number }[];
  /** Wall stretches [a, b] that stay solid (no window band) even where the style glazes exterior walls. */
  blankWalls?: { a: Vec2; b: Vec2 }[];
  /** Exterior wall stretches [a, b] built as plain grey concrete: no glass and no windows painted on the facade (管理二館東側入口凹口). */
  plainWalls?: { a: Vec2; b: Vec2 }[];
  /** Wall stretches [a, b] glazed floor to ceiling in black frames (shopfront / entrance screens). */
  /** `top`: glazed only up to this height (m above the floor), plain wall above. */
  /** `handBuilt`: only its collision comes from the plan, what you see is built by hand (管理二館 lobby's front, mbLobby.ts). */
  glassWalls?: { a: Vec2; b: Vec2; top?: number; handBuilt?: boolean }[];
  /** Exterior walls with two window rows: a waist-high ribbon (0.9–2.1 m) and small high windows (2.65–3.15 m), grey
   * concrete outside (管理一館 2F 小木屋往樓梯的走廊, site photo). */
  twoRowWindows?: { a: Vec2; b: Vec2 }[];
  /** Exterior walls left open above a mosaic parapet with a steel rail, a beam under the ceiling (管一 2F 空橋走廊, site photo). */
  parapetWalls?: { a: Vec2; b: Vec2 }[];
  /** Exterior wall stretches [a, b] built as solid grey concrete with one row of small high windows
   *  (管理一館 1F south face, site photo) instead of the style's full window band. */
  highWindows?: { a: Vec2; b: Vec2 }[];
  /** Exterior wall stretches [a, b] whose ordinary window band is an opaque dark pane from outside
   *  (classrooms you shouldn't see into; clear from inside). */
  darkWindows?: { a: Vec2; b: Vec2 }[];
  /**
   * Hand-placed furniture and solids laid out by the source script (curved auditorium seating, a raised
   * stage): plan x / z, `y` above this floor's base. Colliders are axis-aligned boxes (centre, half size).
   */
  extras?: {
    items: { kind: 'hydrant' | 'toilet' | 'sink' | 'mirror' | 'table' | 'shelf' | 'chair' | 'stage' | 'riser' | 'stonebox' | 'bracket' | 'partition' | 'woodbox' | 'teakbox' | 'bench' | 'tree' | 'soil' | 'atm' | 'sign' | 'picnic' | 'gable' | 'awning' | 'mat' | 'lettering' | 'whitebar' | 'xtruss' | 'doorframe' | 'doorglass'; x: number; y: number; z: number; ry: number; rx?: number; sx: number; sy: number; sz: number; tint: number; label?: string }[];
    colliders: { c: [number, number, number]; h: [number, number, number] }[];
  };
}

export interface Level {
  id: string;
  elevation: number;
  /** Interior modelled and walkable. */
  built: boolean;
  /** Served by the elevator. */
  elevator?: boolean;
}

/** A straight flight of stairs. `low`/`high` are elevations; `up` is the direction the flight rises along `axis`. */
export interface Stair {
  id: string;
  name: string;
  rect: Rect;
  axis: 'x' | 'y';
  up: '+' | '-';
  low: number;
  high: number;
  /** Walked on (step colliders, no E doorway at its ends): 管一樓梯 B（使用者：自己走，不要按 E 上下樓）. */
  walk?: boolean;
}

export interface BuildingSource {
  id: string;
  name: string;
  osmReplaces: string[];
  /** Traced from the 總務處 plans: OSM building ids whose shells hold this interior. */
  osmIds?: number[];
  transform: { angleDeg: number; planCentroid: Vec2; worldCentroid: Vec2 };
  floorHeight: number;
  /** Interior finish and details (hand-traced buildings matched to photos). */
  style?: {
    /** Material set: 'default' (terrazzo, plain paint) or 'mosaic' (dark grey tile floor, grey mosaic dado, dark door frames). */
    interior?: 'default' | 'mosaic';
    /** High glazed strip (2.3–2.9 m) in walls between rooms and corridors. */
    clerestory?: boolean;
    /** Real glass in the exterior walls of rooms and corridors, at the facade's window band. */
    windows?: boolean;
  };
  /** Generated interiors: partitions that end at the plan edge reach this far further, to the shell wall (m). */
  wallReach?: number;
  levels: Level[];
  /** Exterior massing of floors without a modelled interior: rect unions per level id. */
  shell: Record<string, Rect[]>;
  floors: Record<string, FloorPlan>;
  stairs?: Stair[];
  /** Stair landings (walkable slabs inside stair cores). */
  landings?: { rect: Rect; elevation: number }[];
  /**
   * Hand-placed stair doorways in addition to the flight ends (e.g. at a railing beside the stairs):
   * plan x / elevation / plan y, as StairPortal.
   */
  stairDoors?: { at: [number, number, number]; to: [number, number, number]; facing: Vec2; up: boolean; level: string }[];
  /** Plan rects whose flight-end doorways are dropped (the landing is closed off, e.g. by an elevator). */
  hidePortals?: Rect[];
  /** Level whose footprint replaces the campus ground collider (so stairs can lead below grade). */
  undergroundLevel?: string;
  /** Plan rects where the campus ground plane is cut open (looking down into a basement). */
  groundOpenings?: Rect[];
  directory: { level: string; items: string[] }[];
}

/** public/data/buildings/traced.json: plan-traced interiors and where their shells get door gaps. */
export interface TracedIndex {
  buildings: { id: string; name: string; osmIds: number[]; file: string }[];
  /** OSM building id → entrances (outer-ring edge, metres along it) taken from the plans' exits. `shut`: looks like a door, never opens. */
  entrances: Record<string, { edge: number; along: number; shut?: boolean }[]>;
}
