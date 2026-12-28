/**
 * Compact campus dataset (public/data/campus.json), generated offline from OpenStreetMap by
 * scripts/fetch-campus.ts. Coordinates are local metres: origin at the campus centre,
 * +X = east, +Z = south (so north is -Z, matching the minimap's "north up").
 */
export type Ring = number[]; // flat [x0, z0, x1, z1, ...], not closed (last != first)

export interface CampusBuilding {
  id: number;
  name?: string;
  /** Outer ring CCW (positive signed area in x/z), holes CW. */
  outer: Ring;
  holes: Ring[];
  height: number;
  levels: number;
  inCampus: boolean;
  /** Set when a hand-built building (src/buildings) replaces this OSM extrusion. */
  replacedBy?: string;
  /** Closed to visitors: exterior unchanged (doors drawn shut), no interior, no way in. */
  sealed?: boolean;
  /** With `sealed`: not even shut doors or an entrance canopy on the outside (使用者：這棟沒有門). */
  doorless?: boolean;
  /** On the map: another wording than `name`, or another place than the outline's middle. */
  mapLabel?: { text?: string; at?: readonly [number, number] };
}

export type RoadKind = 'major' | 'minor' | 'service' | 'walkway';

export interface CampusRoad {
  kind: RoadKind;
  width: number;
  points: number[]; // flat polyline [x0, z0, x1, z1, ...]
  name?: string;
  /** 路邊停車格 (white bays, 2.5 × 6 m) along this kerb: +1/−1 along roadMarkings' +off normal. Drawn even when `plain`. */
  parkingSide?: 1 | -1;
  /** Divided road: width (m) of the planted median down the middle; each carriageway runs one way. */
  median?: number;
  /** 龍潭路 west of the 技職大樓 junction: no centre line, yellow no-parking kerb on the north (campus) side, box junctions. */
  longtanWest?: boolean;
  /** Extra 網狀線 centres [x0, z0, …] where an alley OSM leaves out meets the road. */
  boxAt?: number[];
  /** No 斑馬線 within 6 m of these spots [x0, z0, …]. */
  noZebra?: number[];
  /** 減速標線 (white transverse bar sets) centres [x0, z0, …]. */
  slowAt?: number[];
  /** Kerb line colour on a campus road; red (no stopping) unless the dorm roads' yellow (Street View). */
  kerb?: 'yellow' | 'none';
  /** Footpath: no concrete posts where it meets a road (streetscape.ts). */
  noBollards?: boolean;
  /** No markings at all (narrow residential lane). */
  plain?: boolean;
  /** A lane surfaced with pavers instead of asphalt, no markings (dorm area, Street View). */
  paved?: boolean;
  /** Paver colour where it is not the default grey (Street View: red brick). */
  brick?: 'red';
  /** A footpath generated along a road's kerb (not from OSM). */
  sidewalk?: boolean;
  /** Its end runs on into the next road: the asphalt is drawn 0.7 m further, over the wedge their bend would leave open. */
  runsOn?: boolean;
  /** Surface not drawn by the chunks: a hand-laid paving (dormPaving.ts) covers it. Still a road for the map and routing. */
  hidden?: boolean;
  /** For routing only (across a sports field): not on the map either. */
  offMap?: boolean;
  /** A footpath over the road at a 斑馬線: the kerb is lowered there, even where the path itself is `hidden`. */
  crossing?: boolean;
}

export type FieldKind = 'soccer' | 'court' | 'track' | 'park';

export interface CampusField {
  kind: FieldKind;
  outer: Ring;
  /** Shown on the map and in its search (set at load time, e.g. 籃球場 / 排球場 / 棒球場). */
  name?: string;
}

export interface CampusData {
  /** Attribution that must be shown wherever this data is displayed. */
  attribution: string;
  generatedAt: string;
  origin: { lat: number; lon: number };
  bounds: { minX: number; minZ: number; maxX: number; maxZ: number };
  boundary: Ring;
  spawn: { x: number; z: number; facing: number; label: string };
  buildings: CampusBuilding[];
  roads: CampusRoad[];
  fields: CampusField[];
  trees: number[]; // flat [x, z, ...] from natural=tree nodes
  /** Scooter parks (added at load time, campus/scooterLots.ts) for the map. */
  parking?: { name: string; ring: Ring }[];
  /** 路邊停車格 laid by hand (campus/designRoad.ts): the lane and each bay, for the map and footsteps. */
  bays?: { lane: Ring; bays: { ring: Ring; blue: boolean }[] };
  /** Ponds (added at load time, campus/ponds.ts) for the map. */
  water?: { name: string; ring: Ring }[];
}

/** Chunk size for streaming (m). The campus + margin is roughly 6 x 6 chunks. */
export const CHUNK_SIZE = 256;

export const chunkKey = (cx: number, cz: number): string => `${cx},${cz}`;
export const chunkOf = (v: number): number => Math.floor(v / CHUNK_SIZE);

/** Geometry ready to upload: one interleaving-free set of attribute arrays per material. */
export interface MeshBuffers {
  position: Float32Array<ArrayBuffer>;
  normal: Float32Array<ArrayBuffer>;
  uv: Float32Array<ArrayBuffer>;
  color: Float32Array<ArrayBuffer> | null;
  index: Uint32Array<ArrayBuffer>;
  /** Extra per-vertex attributes (facade style). */
  extra?: { name: string; size: number; array: Float32Array<ArrayBuffer> }[];
}

export interface ChunkBuild {
  cx: number;
  cz: number;
  facade: MeshBuffers | null;
  /** Walls covered by rectified photos, one mesh per photographed building (uv into its atlas). */
  photoWalls: { building: number; atlas: string; mesh: MeshBuffers }[];
  roof: MeshBuffers | null;
  /** Balconies, sunshades, pilasters, canopies, parapets, rooftop clutter (visual only). */
  details: MeshBuffers | null;
  roads: MeshBuffers | null;
  walkways: MeshBuffers | null;
  fields: MeshBuffers | null;
  /** Painted road markings (colour per vertex). */
  marks: MeshBuffers | null;
  /** Classroom window panes cut into teaching-building walls (transparent; solid for collision). */
  glass: MeshBuffers | null;
  /** Tree instances, ready to upload: a 4 × 4 matrix and a canopy colour per tree; null without trees. */
  trees: { matrices: Float32Array<ArrayBuffer>; colors: Float32Array<ArrayBuffer> } | null;
  /** Static collision for building walls + roofs (B2: trees, cars and kerbs are not collidable). */
  collider: { vertices: Float32Array<ArrayBuffer>; indices: Uint32Array<ArrayBuffer> } | null;
}
