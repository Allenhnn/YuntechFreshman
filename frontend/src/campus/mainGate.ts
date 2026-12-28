import { mergeStatic } from '../core/staticMerge';
import {
  BoxGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  InstancedMesh,
  Matrix4,
  Shape,
  ShapeGeometry,
  ExtrudeGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  CanvasTexture,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
  type Material,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { CampusData, CampusRoad } from './campusTypes';

/** OSM 警衛室 at the main gate on 大學路三段; the hand-built gate replaces its extrusion. */
export const MAIN_GATE_GUARDHOUSE = 167826283;

/**
 * 雲科大大門（大學路三段）。使用者 2026-12-28 要求依 Google 街景（2024-07）與俯視圖重做；尺寸由幾個街景拍攝點交會估出來，影像只用眼睛看。
 * 土黃色壓花鋪面的前庭、警衛室（弧形凸窗、LED 跑馬燈、兩側鋼架遮棚）、灰色矮牆與仙丹花台、校名牆、青綠色校名柱、
 * 警衛室旁的黃色減速線與網狀線、車辨柵欄機、分隔島樹列、木造候車亭，和大道底的噴水池。
 *
 * Local frame: +x (`a`) runs east along the road, +z (`n`) points from the road into campus;
 * the origin is the gate road's junction with 大學路三段.
 */
const ORIGIN: readonly [number, number] = [0, -429];
const ROAD_DIR: readonly [number, number] = [29, -6]; // 大學路三段 at the gate, heading east
const GUARD = { a: 1.6, n: 46.3 };
/** Where the boundary fence hands over to the gate's own walls and railings. */
const FENCE_W = -40, FENCE_E = 50;

/** Gate frame coordinates (a along the road, n into campus) of a world point. */
function toGate(x: number, z: number): [number, number] {
  const len = Math.hypot(ROAD_DIR[0], ROAD_DIR[1]);
  const ax = ROAD_DIR[0] / len, az = ROAD_DIR[1] / len;
  const dx = x - ORIGIN[0], dz = z - ORIGIN[1];
  return [dx * ax + dz * az, dx * -az + dz * ax];
}

/** The gate forecourt, where its own walls and barrier replace the boundary fence. */
export function inGateZone(x: number, z: number): boolean {
  const [a, n] = toGate(x, z);
  return a > FENCE_W && a < FENCE_E && n > -6 && n < 40;
}

/** No-tree zones (world rings) for the campus scatter: forecourt, boulevard median and the fountain. */
export function gateTreeExclusions(): number[][] {
  const len = Math.hypot(ROAD_DIR[0], ROAD_DIR[1]);
  const ax = ROAD_DIR[0] / len, az = ROAD_DIR[1] / len;
  const w = (a: number, n: number): [number, number] => [ORIGIN[0] + ax * a - az * n, ORIGIN[1] + az * a + ax * n];
  const rect = (a0: number, a1: number, n0: number, n1: number): number[] => [...w(a0, n0), ...w(a1, n0), ...w(a1, n1), ...w(a0, n1)];
  return [rect(-42, 52, 14, 48), rect(-37, 20, 46, 84), rect(20, 52, 46, 80), rect(-4, 8, 66, 110), rect(-10, 14, 117, 142)];
}

/** Where the map's 大門 entry lands: on the gate road just inside the boundary. */
export function gateSpot(): { x: number; z: number } {
  const len = Math.hypot(ROAD_DIR[0], ROAD_DIR[1]);
  const ax = ROAD_DIR[0] / len, az = ROAD_DIR[1] / len;
  const a = GUARD.a - 6, n = 32;
  return { x: ORIGIN[0] + ax * a - az * n, z: ORIGIN[1] + az * a + ax * n };
}

/** On the paved ring of the boulevard fountain, on the gate side of the pool (a story meeting spot). */
export function fountainSpot(): { x: number; z: number } {
  const len = Math.hypot(ROAD_DIR[0], ROAD_DIR[1]);
  const ax = ROAD_DIR[0] / len, az = ROAD_DIR[1] / len;
  const a = 2, n = 129 - 8.5; // the fountain's centre is (2, 129); pool half-width 6, ring radius 10.4
  return { x: ORIGIN[0] + ax * a - az * n, z: ORIGIN[1] + az * a + ax * n };
}

/** Where the guard stands: behind the guardhouse on the campus side (the hut itself is solid). */
export function gateGuardSpot(): { x: number; z: number } {
  const len = Math.hypot(ROAD_DIR[0], ROAD_DIR[1]);
  const ax = ROAD_DIR[0] / len, az = ROAD_DIR[1] / len;
  const a = GUARD.a, n = GUARD.n + 11.4; // behind the planted island at its back
  return { x: ORIGIN[0] + ax * a - az * n, z: ORIGIN[1] + az * a + ax * n };
}

/** The forecourt and guardhouse island, for the area banner. */
export function inGateArea(x: number, z: number): boolean {
  const [a, n] = toGate(x, z);
  return a > -38 && a < 46 && n > 4 && n < 56;
}

function canvasTexture(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, tracker: ResourceTracker): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) paint(g);
  const t = tracker.texture(new CanvasTexture(c));
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Stamped paving, 3.2 m per image: buff-orange slabs of mixed size with thin joints. */
function stamped(g: CanvasRenderingContext2D): void {
  g.fillStyle = '#b98a62';
  g.fillRect(0, 0, 256, 256);
  const shades = ['#dcab80', '#d7a478', '#e0b189', '#d3a077', '#dba67a'];
  let s = 11;
  const rand = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let row = 0; row < 8; row++) {
    for (let x = row % 2 ? -26 : -6, k = 0; x < 256; k++) {
      const w = 40 + ((row * 5 + k * 3) % 4) * 12;
      g.fillStyle = shades[(row * 7 + k * 3) % shades.length]!;
      g.fillRect(x + 1, row * 32 + 1, w - 2, 30);
      x += w;
    }
  }
  for (let i = 0; i < 2600; i++) { g.fillStyle = i % 2 ? 'rgba(255,240,215,0.10)' : 'rgba(90,55,30,0.09)'; g.fillRect(rand() * 256, rand() * 256, 3, 2); }
}

/**
 * 校徽（使用者 2026-12-28 給的圖）: six rhombs round a centre with a chevron between each pair. One quarter of it, right and
 * up from the centre, in units of 213 to the top edge; the rest is its mirror images.
 */
const EMBLEM: readonly (readonly (readonly [number, number])[])[] = [
  [[13, 0], [112.5, 58], [217.5, 20], [217.5, 1], [112.5, 38], [47, 0]], // rhomb to the side (upper half)
  [[6.5, 13], [6.5, 126], [93.5, 198], [124.5, 180], [105.5, 68]], // rhomb by the upright axis…
  [[23.5, 43], [23.5, 117], [108.5, 188], [90.5, 79]], // …and its opening
  [[0, 158], [65.5, 213], [81.5, 204], [0, 136]], // chevron on the axis (right half)
  [[134.5, 173], [151.5, 164], [135.5, 80], [217.5, 51], [217.5, 33], [117.5, 68]], // chevron between the rhombs
];
const EMBLEM_TEAL = '#00938b';

/** 校徽 centred on (x, y), `r` from the centre to its top. */
function emblem(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.fillStyle = EMBLEM_TEAL;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    g.beginPath();
    for (const part of EMBLEM) {
      part.forEach(([u, v], k) => { const px = x + (sx * u * r) / 213, py = y - (sy * v * r) / 213; if (k) g.lineTo(px, py); else g.moveTo(px, py); });
      g.closePath();
    }
    g.fill('evenodd');
  }
}

function flowers(g: CanvasRenderingContext2D): void {
  g.fillStyle = '#3f6e2e';
  g.fillRect(0, 0, 128, 128);
  const colors = ['#d8432a', '#e8572a', '#cf3a26', '#ee7a34', '#e0503a']; // 仙丹花
  let s = 7;
  const rand = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = i % 5 === 0 ? '#5d8f3a' : colors[i % colors.length]!;
    g.beginPath();
    g.arc(rand() * 128, rand() * 128, 2.5 + rand() * 3.5, 0, Math.PI * 2);
    g.fill();
  }
}

type Pt = readonly [number, number];

/**
 * The roads and footpaths at the gate, before the ground is built. The forecourt's paving is laid by hand, so what lies under
 * it is only routed over (`hidden`); the car-park lane leaves the exit lane behind the wall instead of cutting through it, and
 * the footpaths run along the lanes' kerbs rather than through the name wall and the pillar.
 */
export function relayGateRoads(campus: CampusData): void {
  const len = Math.hypot(ROAD_DIR[0], ROAD_DIR[1]), ax = ROAD_DIR[0] / len, az = ROAD_DIR[1] / len;
  const line = (pts: readonly Pt[]): number[] => pts.flatMap(([a, n]) => [ORIGIN[0] + ax * a - az * n, ORIGIN[1] + az * a + ax * n]);
  const near = (p: readonly number[], i: number, a: number, n: number): boolean => {
    const [pa, pn] = toGate(p[i]!, p[i + 1]!);
    return Math.hypot(pa - a, pn - n) < 0.4;
  };
  /** The road with a vertex at both spots. */
  const find = (kind: 'walkway' | 'lane', u: Pt, v: Pt): CampusRoad | undefined => {
    const r = campus.roads.find((q) => (q.kind === 'walkway') === (kind === 'walkway') && [u, v].every(([a, n]) => q.points.some((_, i) => i % 2 === 0 && near(q.points, i, a, n))));
    if (!r) console.warn('大門：找不到道路', kind, u, v);
    return r;
  };
  const swap = (r: CampusRoad | undefined, parts: readonly CampusRoad[]): void => {
    if (r) campus.roads.splice(campus.roads.indexOf(r), 1, ...parts);
  };
  const mouth = line([[-0.4, 12.4]]);
  const inLane = find('lane', [-0.4, 12.4], [-7.9, 109.9]);
  if (inLane) swap(inLane, [
    { ...inLane, hidden: true, points: line([[-0.4, 12.4], [-5.4, 25.1], [-6.1, 28.1], [-6.7, PAVED_N]]) },
    { ...inLane, points: [...line([[-6.7, PAVED_N]]), ...inLane.points.slice(6)] },
  ]);
  const outLane = find('lane', [11.9, 28.6], [-0.4, 12.4]);
  if (outLane) swap(outLane, [
    { ...outLane, points: [...outLane.points.slice(0, -4), ...line([[11.3, PAVED_N]])] },
    { ...outLane, hidden: true, points: line([[11.3, PAVED_N], [11.6, 44.5], [11.9, 28.6], [-0.4, 12.4]]) },
  ]);
  const lot = find('lane', [59.4, 40.9], [-0.4, 12.4]);
  if (lot) swap(lot, [
    { ...lot, points: line([[59.4, 40.9], [34.8, 41.2], [24, 42.4], [PAVED_E, 43.6]]) },
    { ...lot, hidden: true, points: line([[PAVED_E, 43.6], [11.6, 44.5]]) },
  ]);
  const opening = find('lane', [-0.4, 12.4], [0.2, 0.1]);
  if (opening) opening.noZebra = [...(opening.noZebra ?? []), ...mouth];
  const east = find('walkway', [12.8, 25.6], [13.8, 95.8]);
  if (east) swap(east, [
    { ...east, hidden: true, noBollards: true, points: line([[12.8, 25.6], [15.2, 40], [16.9, 49]]) },
    { ...east, noBollards: true, points: [...line([[16.9, 49], [16.3, 95.8], [16.2, 100.1]]), ...east.points.slice(8)] },
  ]);
  const west = find('walkway', [-18.7, 24.8], [-19.1, 87.9]);
  if (west) { west.noBollards = true; west.points = [...west.points.slice(0, -4), ...line([[-13, 85], [-12.1, 57], [-11.9, 40.5]])]; }
  const over = find('walkway', [-25.7, 25.1], [-24.9, -0.5]); // over 大學路 to the pillar
  if (over) swap(over, [
    { ...over, hidden: true, noBollards: true, points: line([[-25.7, 25.1], [-28.6, 22], [-25.5, 16.6]]) },
    { ...over, noBollards: true, points: [...line([[-25.5, 16.6]]), ...over.points.slice(2)] },
  ]);
}

/** The hand-laid ground reaches this far: into campus along the lanes, and east to the car-park lane. */
const PAVED_N = 57;
const PAVED_E = 15.8;

export interface MainGate {
  dispose(): void;
}

export function createMainGate(scene: Scene, physics: RAPIER.World, campus: CampusData, tracker: ResourceTracker): MainGate | null {
  if (!campus.buildings.some((b) => b.id === MAIN_GATE_GUARDHOUSE)) return null;
  const len = Math.hypot(ROAD_DIR[0], ROAD_DIR[1]);
  const ax = ROAD_DIR[0] / len, az = ROAD_DIR[1] / len; // local +x
  const nx = -az, nz = ax; // local +z, into campus
  const yaw = Math.atan2(nx, nz);
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
  const toWorld = (a: number, n: number): [number, number] => [ORIGIN[0] + ax * a + nx * n, ORIGIN[1] + az * a + nz * n];

  const root = new Group();
  root.name = 'main gate';
  root.position.set(ORIGIN[0], 0, ORIGIN[1]);
  root.rotation.y = yaw;
  scene.add(root);
  const colliders: RAPIER.Collider[] = [];

  const std = (color: number, roughness = 0.85, extra: Partial<MeshStandardMaterial> = {}): MeshStandardMaterial =>
    tracker.material(Object.assign(new MeshStandardMaterial({ color, roughness }), extra));
  const add = (geo: BufferGeometry, mat: Material, x: number, y: number, z: number, ry = 0): Mesh => {
    const m = new Mesh(tracker.geometry(geo), mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    return m;
  };
  /** Box resting on y0 (local a, n centre), optionally solid. */
  const box = (w: number, h: number, d: number, a: number, y0: number, n: number, mat: Material, solid = false): Mesh => {
    if (solid) {
      const [wx, wz] = toWorld(a, n);
      colliders.push(tracker.collider(physics.createCollider(
        RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(wx, y0 + h / 2, wz).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
      )));
    }
    return add(new BoxGeometry(w, h, d), mat, a, y0 + h / 2, n);
  };

  // Road markings on 大學路三段 and the campus lanes come from campus/roadMarkings.ts; these are the forecourt's own.
  const white = std(0xf4f2ea, 0.7, { polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7 });
  const mark = (w: number, d: number, a: number, n: number, mat: Material = white): void => {
    add(new PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat, a, 0.072, n).castShadow = false;
  };

  // --- Forecourt: buff stamped paving from the kerb (n 16.5) past the walls to the guardhouse and both lanes.
  const metal = (color: number, roughness = 0.45): MeshStandardMaterial => std(color, roughness, { metalness: 0.45 });
  const solid = (w: number, h: number, d: number, a: number, y0: number, n: number): void => {
    const [wx, wz] = toWorld(a, n);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(wx, y0 + h / 2, wz).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )));
  };
  const drum = (r: number, h: number, a: number, n: number): void => {
    const [wx, wz] = toWorld(a, n);
    colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.cylinder(h / 2, r).setTranslation(wx, h / 2, wz))));
  };
  const flat = (order: number): Partial<MeshStandardMaterial> => ({ polygonOffset: true, polygonOffsetFactor: -order, polygonOffsetUnits: -order });
  const tiled = (w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): CanvasTexture => {
    const t = canvasTexture(w, h, paint, tracker);
    t.wrapS = t.wrapT = RepeatWrapping;
    return t;
  };
  /** Flat paving polygon in local (a, n), UVs in `tile`-metre repeats. */
  const paving = (pts: readonly Pt[], mat: Material, tile: number, y = 0.065): void => {
    const g = new ShapeGeometry(new Shape(pts.map(([a, n]) => new Vector2(a, -n)))).rotateX(-Math.PI / 2);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tile, uv.getY(i) / tile);
    add(g, mat, 0, y, 0).castShadow = false;
  };
  const WALL_N = 33.2;
  const buff = std(0xffffff, 0.92, { map: tiled(256, 256, stamped), ...flat(5) });
  const W0 = -13.3; // west edge of the paving behind the name wall
  paving([[-33, 16.5], [42, 16.5], [40, WALL_N], [17.4, WALL_N], [PAVED_E, 36], [PAVED_E, 43.5], [W0, 43.5], [W0, WALL_N], [-33, WALL_N]], buff, 3.2);
  // Drain grating and the yellow edge along the kerb.
  box(75, 0.02, 0.3, 4.5, 0.06, 16.55, std(0x4a4a48, 0.8)).castShadow = false;
  const yellow = std(0xe6b92c, 0.75, flat(7));
  mark(37, 0.32, 21.5, 17.6, yellow);

  // Pale landing at the foot of the pillar, posts round its edge.
  const PILLAR = { a: -24, n: 26.8 };
  const PAD = { a: -20.5, n: 30.6, r: 8.4 };
  const landing: Pt[] = [];
  for (let k = 0; k <= 20; k++) { const t = -0.12 - ((Math.PI - 0.24) * k) / 20; landing.push([PAD.a + Math.cos(t) * PAD.r, PAD.n + Math.sin(t) * PAD.r * 0.86]); }
  paving([...landing, [PAD.a - PAD.r, WALL_N - 1.8], [PAD.a + PAD.r, WALL_N - 1.8]], std(0xc9ccca, 0.9, flat(6)), 3, 0.068);
  const amber = std(0xd9a323, 0.55), amberBand = std(0xf4ead0, 0.5);
  const post = (a: number, n: number): void => {
    add(new CylinderGeometry(0.055, 0.07, 0.78, 8), amber, a, 0.45, n);
    add(new CylinderGeometry(0.066, 0.066, 0.09, 8), amberBand, a, 0.66, n).castShadow = false;
    if (n > 24.5) drum(0.08, 0.8, a, n);
  };
  for (let k = 0; k < 14; k++) { const t = -0.05 - (2.1 * k) / 13; post(PAD.a + Math.cos(t) * (PAD.r + 0.35), PAD.n + Math.sin(t) * (PAD.r * 0.86 + 0.35)); }
  for (let k = 0; k < 11; k++) post(20.4 + k * 1.15, 30.3);
  for (let k = 0; k < 3; k++) post(18.2, 27.4 + k * 1.05);

  // Painted lanes: the way in on the west, three ways out on the east, 待轉區 boxes by the crossings.
  const arrow = (a: number, n: number, into: boolean, turn = 0, k = 1): void => {
    const sh = new Shape();
    if (turn) {
      const P: Pt[] = [[0.16, -1.6], [0.16, 0.7], [0.0, 1.05], [-0.75, 1.05], [-0.75, 1.5], [-1.6, 0.85], [-0.75, 0.2], [-0.75, 0.68], [-0.2, 0.68], [-0.16, 0.6], [-0.16, -1.6]];
      P.forEach(([x, y], i) => (i ? sh.lineTo(x * turn, y) : sh.moveTo(x * turn, y)));
    } else ([[-0.16, -1.6], [0.16, -1.6], [0.16, 0.3], [0.7, 0.3], [0, 1.7], [-0.7, 0.3], [-0.16, 0.3]] as const).forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y)));
    const g = new ShapeGeometry(sh).rotateX(-Math.PI / 2).scale(k, 1, k);
    if (into) g.rotateY(Math.PI);
    add(g, white, a, 0.073, n).castShadow = false;
  };
  const words = (text: string, a: number, n: number, size: number, colour: string, into: boolean): void => {
    const t = canvasTexture(128 * text.length, 128, (g) => {
      g.fillStyle = colour;
      g.font = "800 112px 'PingFang TC', 'Microsoft JhengHei', sans-serif";
      g.textAlign = 'center'; g.textBaseline = 'middle';
      [...text].forEach((c, i) => g.fillText(c, 64 + i * 128, 68));
    }, tracker);
    const m = add(new PlaneGeometry(size * text.length, size * 1.5).rotateX(-Math.PI / 2), std(0xffffff, 0.75, { map: t, alphaTest: 0.4, ...flat(8) }), a, 0.074, n, into ? Math.PI : 0);
    m.castShadow = false;
  };
  /** Painted line from one spot to another. */
  const stroke = ([a0, n0]: Pt, [a1, n1]: Pt, w = 0.14, mat: Material = white): void => {
    const l = Math.hypot(a1 - a0, n1 - n0);
    add(new PlaneGeometry(w, l).rotateX(-Math.PI / 2), mat, (a0 + a1) / 2, 0.072, (n0 + n1) / 2, Math.atan2(a1 - a0, n1 - n0)).castShadow = false;
  };
  arrow(-6, 28, true, 0, 1.15);
  stroke([-9, 37.6], [-3.4, 37.6], 0.16);
  stroke([6.8, 18.6], [21.6, 18.6], 0.4); // stop line
  stroke([9.4, 36], [6.8, 19]); stroke([12, 36], [11.8, 19]); stroke([14.4, 36], [16.8, 19]);
  arrow(9.4, 23.5, false, 1); arrow(14.2, 23.5, false, 1); arrow(19, 23.2, false, -1);
  const waiting = (a0: number, a1: number): void => {
    for (const n of [17.3, 20.3]) stroke([a0, n], [a1, n], 0.16);
    for (const a of [a0, a1]) stroke([a, 17.3], [a, 20.3], 0.16);
    words('待轉區', (a0 + a1) / 2, 18.8, 1.5, '#f4f2ea', false);
  };
  waiting(-21.5, -13); waiting(23, 30);
  arrow(33.6, 21.4, true);
  for (let n = 19; n < 28; n += 1.6) { mark(0.12, 0.9, 31.4, n); mark(0.12, 0.9, 35.8, n); }

  // Behind the forecourt: a yellow-hatched hump, then grey paving with a 網狀線 box on both lanes beside the guardhouse.
  const greyPave = tiled(256, 256, (g) => {
    g.fillStyle = '#8f9190'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      const v = 142 + ((i * 5 + j * 11) % 7) * 5;
      g.fillStyle = (i + j) % 2 ? `rgb(${v},${v + 1},${v - 1})` : `rgb(${v + 26},${v + 26},${v + 22})`;
      g.save(); g.translate(i * 32 + 16, j * 32 + 16); g.rotate(Math.PI / 4); g.fillRect(-10.5, -10.5, 21, 21); g.restore();
    }
  });
  paving([[W0, 43.5], [PAVED_E, 43.5], [PAVED_E, PAVED_N], [W0, PAVED_N]], std(0xffffff, 0.9, { map: greyPave, ...flat(5) }), 3.2);
  const stripes = tiled(128, 128, (g) => {
    g.strokeStyle = '#e8bd2e'; g.lineWidth = 26;
    for (const k of [-128, 0, 128]) { g.beginPath(); g.moveTo(k - 20, 148); g.lineTo(k + 148, -20); g.stroke(); }
  });
  const hatchMat = std(0xffffff, 0.8, { map: stripes, alphaTest: 0.5, ...flat(7) });
  const hump = (a0: number, a1: number, n0: number, n1: number): void => {
    paving([[a0, n0], [a1, n0], [a1, n1], [a0, n1]], std(0x55575a, 0.95, flat(6)), 1, 0.07);
    paving([[a0, n0], [a1, n0], [a1, n1], [a0, n1]], hatchMat, 1.1, 0.074);
    for (const n of [n0, n1]) stroke([a0, n], [a1, n], 0.2, yellow);
  };
  hump(-10.4, -3.0, 41.2, 43.6); hump(7.5, 15.4, 41.2, 43.6);
  const boxJunction = (a0: number, a1: number, n0: number, n1: number): void => {
    stroke([a0, n0], [a1, n0], 0.2, yellow); stroke([a0, n1], [a1, n1], 0.2, yellow); stroke([a0, n0], [a0, n1], 0.2, yellow); stroke([a1, n0], [a1, n1], 0.2, yellow);
    const w = a1 - a0, d = n1 - n0;
    for (let c = 2; c < w + d; c += 2) { // the diagonals a − a0 + n − n0 = c and their mirror images
      const s0 = Math.max(0, c - d), s1 = Math.min(w, c);
      stroke([a0 + s0, n0 + c - s0], [a0 + s1, n0 + c - s1], 0.11, yellow);
      stroke([a1 - s0, n0 + c - s0], [a1 - s1, n0 + c - s1], 0.11, yellow);
    }
  };
  boxJunction(-10.1, -3.2, 45.2, 54.8); boxJunction(8, 15, 45.2, 54.8);

  // --- Low walls with 仙丹花 planters, either side of the forecourt; black railings between and beyond them.
  const panels = (tone: string, w: number, h: number): CanvasTexture => tiled(256, 256, (g) => {
    g.fillStyle = tone; g.fillRect(0, 0, 256, 256);
    let s = 5; const rand = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 5200; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,250,0.10)' : 'rgba(50,48,44,0.09)'; g.fillRect(rand() * 256, rand() * 256, 2, 2); }
    for (let i = 0; i < 9; i++) { g.fillStyle = 'rgba(70,68,62,0.05)'; g.fillRect(rand() * 256, 0, 6 + rand() * 16, 256); }
    g.fillStyle = 'rgba(62,60,55,0.55)';
    for (let x = 0; x < 256; x += w) g.fillRect(x, 0, 2, 256);
    for (let y = 0; y < 256; y += h) g.fillRect(0, y, 256, 3);
  });
  /** Box whose texture repeats every `m` metres. */
  const clad = (w: number, h: number, d: number, a: number, y0: number, n: number, mat: Material, m = 2.4, isSolid = true): Mesh => {
    const b = box(w, h, d, a, y0, n, mat, isSolid), uv = b.geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) { const side = i >> 2; uv.setXY(i, (uv.getX(i) * (side < 2 ? d : w)) / m, (uv.getY(i) * (side === 2 || side === 3 ? d : h)) / m); }
    return b;
  };
  const wallMat = std(0xffffff, 0.9, { map: panels('#b9b8b2', 256, 128) });
  const stoneMat = std(0xffffff, 0.85, { map: panels('#b4afa3', 128, 64) });
  const granite = std(0x6f6e69, 0.85);
  const flowerMat = std(0xffffff, 0.95, { map: tiled(128, 128, flowers) });
  const leaf = std(0x6d9a35, 1), iron = std(0x202326, 0.5, { metalness: 0.4 });
  const wall = (a0: number, a1: number, h = 2.55): void => { clad(a1 - a0, h, 0.6, (a0 + a1) / 2, 0, WALL_N, wallMat); };
  const planter = (a0: number, a1: number): void => {
    const w = a1 - a0, mid = (a0 + a1) / 2;
    box(w, 0.55, 1.5, mid, 0, WALL_N - 1.05, granite, true);
    clad(w - 0.3, 0.42, 1.2, mid, 0.52, WALL_N - 1.05, flowerMat, 1.1, false);
  };
  const railing = (a0: number, n0: number, a1: number, n1: number): void => {
    const l = Math.hypot(a1 - a0, n1 - n0), turn = Math.atan2(-(n1 - n0), a1 - a0), k = Math.max(2, Math.round(l / 0.14));
    for (const y of [0.25, 1.75]) add(new BoxGeometry(l, 0.06, 0.05), iron, (a0 + a1) / 2, y, (n0 + n1) / 2, turn);
    const bars = Array.from({ length: k + 1 }, (_, i) => new BoxGeometry(0.025, 1.95, 0.025).translate((l * i) / k - l / 2, 0.98, 0));
    add(mergeGeometries(bars)!, iron, (a0 + a1) / 2, 0, (n0 + n1) / 2, turn);
    if (Math.abs(n1 - n0) < 0.01) solid(l, 2, 0.12, (a0 + a1) / 2, 0, n0); else solid(0.12, 2, l, a0, 0, (n0 + n1) / 2);
  };
  // West: the name wall, one either side of the pillar's back, then the railing to the boundary fence.
  wall(-19.5, -11); planter(-21, -10.8);
  wall(-29, -21.6); wall(-36, -30); planter(-36, -30);
  railing(-21.6, WALL_N, -19.5, WALL_N); railing(-30, WALL_N, -29, WALL_N); railing(FENCE_W, WALL_N, -36, WALL_N); railing(FENCE_W, 25.2, FENCE_W, WALL_N);
  // East: three walls, with the footpath's opening between the second and the third.
  wall(18, 28.6); planter(17.7, 28.9);
  wall(31, 37); wall(40.4, 46.4); planter(40.4, 46.4);
  railing(28.6, WALL_N, 31, WALL_N); railing(46.4, WALL_N, FENCE_E, WALL_N); railing(FENCE_E, 26.2, FENCE_E, WALL_N);
  // Folded railing gates and 禁行 signs at both ends of the drive.
  const signFace = canvasTexture(128, 128, (g) => {
    g.fillStyle = '#c62a26'; g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f5f3ee'; g.fillRect(22, 52, 84, 24);
  }, tracker);
  const noEntry = std(0xffffff, 0.5, { map: signFace });
  railing(16.2, WALL_N, 17.8, WALL_N); railing(-10.9, WALL_N, -10.2, WALL_N);
  for (const [a, y] of [[16.6, 2.3], [-10.4, 2.3]] as const) {
    box(0.06, y, 0.06, a, 0, WALL_N - 0.15, iron);
    add(new CircleGeometry(0.34, 24), noEntry, a, y, WALL_N - 0.2, Math.PI).castShadow = false;
  }

  // School name on the west wall, facing the road.
  const plateTex = canvasTexture(1280, 256, (g) => {
    g.fillStyle = '#b9b8b2';
    g.fillRect(0, 0, 1280, 256);
    emblem(g, 140, 128, 100);
    g.fillStyle = '#33474b';
    g.textBaseline = 'middle';
    g.font = "800 116px 'Songti TC', 'DFKai-SB', 'PingFang TC', serif";
    g.fillText('國立雲林科技大學', 290, 102, 950);
    g.font = "600 40px Georgia, serif";
    g.fillText('National Yunlin University of Science & Technology', 292, 200, 940);
  }, tracker);
  add(new PlaneGeometry(6.6, 1.32), std(0xffffff, 0.85, { map: plateTex }), -14.9, 1.78, WALL_N - 0.31, Math.PI).castShadow = false;

  // --- Name pillar: round steps, a fluted stone foot, a stone shaft, and glass tiers flaring one over another up to the ball.
  const P = PILLAR;
  const paleStone = std(0xffffff, 0.8, { map: panels('#c9c6bd', 128, 128) });
  [[2.75, 0.35], [2.3, 0.7], [1.95, 1.05]].forEach(([r, h]) => add(new CylinderGeometry(r!, r!, h!, 40), granite, P.a, h! / 2, P.n));
  drum(2.75, 0.4, P.a, P.n); drum(1.75, 17, P.a, P.n);
  /** Eight-sided drum from y0 to y1 with a flat face to the road. */
  const tier = (r0: number, r1: number, y0: number, y1: number, mat: Material): Mesh => add(new CylinderGeometry(r1, r0, y1 - y0, 8), mat, P.a, (y0 + y1) / 2, P.n, Math.PI / 8);
  tier(1.62, 1.52, 1.05, 4.9, paleStone);
  for (let k = 0; k < 16; k++) { const t = (k * Math.PI) / 8 + Math.PI / 16; box(0.12, 3.8, 0.12, P.a + Math.cos(t) * 1.55, 1.05, P.n + Math.sin(t) * 1.55, paleStone); }
  tier(1.42, 1.42, 4.9, 10.6, paleStone);
  for (const y of [6.3, 7.7, 9.1]) tier(1.435, 1.435, y, y + 0.04, granite);
  const jade = std(0x9dc0b1, 0.35, { metalness: 0.05 }), jadeEdge = std(0x6d9186, 0.45);
  ([[1.45, 1.72, 10.6, 12.4], [1.42, 1.66, 12.4, 14], [1.36, 1.55, 14, 15.5]] as const).forEach(([r0, r1, y0, y1]) => {
    tier(r0, r1, y0, y1, jade);
    tier(r1 + 0.04, r1 + 0.02, y1 - 0.1, y1, jadeEdge);
  });
  tier(1.3, 0.75, 15.5, 16.1, jade);
  tier(0.5, 0.5, 16.1, 16.4, jadeEdge);
  const silver = std(0xb9bbb5, 0.5, { metalness: 0.35 });
  add(new IcosahedronGeometry(0.82, 2), std(0x8d908b, 0.6, { metalness: 0.25 }), P.a, 17.25, P.n);
  for (let k = 0; k < 7; k++) {
    const m = add(new TorusGeometry(0.86, 0.13, 6, 24), silver, P.a, 17.25, P.n);
    m.rotation.set(k * 0.9, k * 1.4, k * 0.45);
  }
  // 校名 down the road side: white on a dark teal band, mosaic either side of it; 雲科大 on the face towards the drive.
  const bandTex = canvasTexture(128, 1024, (g) => {
    g.fillStyle = '#35606a';
    g.fillRect(0, 0, 128, 1024);
    g.strokeStyle = 'rgba(20,40,46,0.5)';
    for (let y = 128; y < 1024; y += 128) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
    g.fillStyle = '#f2f3ee';
    g.font = "800 98px 'DFKai-SB', 'BiauKai', 'Songti TC', serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    [...'國立雲林科技大學'].forEach((ch, i) => g.fillText(ch, 64, 62 + i * 118));
  }, tracker);
  box(1.2, 9.8, 0.42, P.a, 4.9, P.n - 1.5, std(0x35606a, 0.6));
  add(new PlaneGeometry(1.2, 9.8), std(0xffffff, 0.6, { map: bandTex }), P.a, 9.8, P.n - 1.715, Math.PI).castShadow = false;
  const mosaic = std(0xffffff, 0.45, { map: tiled(64, 256, (g) => {
    const c = ['#c9b458', '#7c8f6a', '#55708c', '#a8654e', '#8d8a80', '#3f5a62'];
    for (let i = 0; i < 64; i++) { g.fillStyle = c[(i * 7 + (i >> 2) * 3) % c.length]!; g.fillRect((i % 4) * 16, (i >> 2) * 16, 15, 15); }
  }) });
  for (const s of [-1, 1]) box(0.2, 4.6, 0.3, P.a + s * 0.74, 4.9, P.n - 1.42, mosaic);
  const smallTex = canvasTexture(256, 1024, (g) => {
    g.fillStyle = '#c9c6bd'; g.fillRect(0, 0, 256, 1024);
    emblem(g, 128, 140, 108);
    g.fillStyle = '#d5572f'; g.font = "800 200px 'DFKai-SB', 'Songti TC', serif"; g.textAlign = 'center'; g.textBaseline = 'middle';
    [...'雲科大'].forEach((ch, i) => g.fillText(ch, 128, 392 + i * 240));
  }, tracker);
  add(new PlaneGeometry(0.75, 3), std(0xffffff, 0.8, { map: smallTex }), P.a + 1.33, 6.8, P.n, Math.PI / 2).castShadow = false;

  // --- Guardhouse between the lanes: stone-clad block, a bowed window bay to the road under the LED board, a gateway on the
  // exit side, steel canopies over both lanes' booths, solar panels on the roof.
  const G = GUARD, FRONT = G.n - 5.3, BACK = G.n + 6.2, HALF = 3.45;
  const glass = std(0x2f3a40, 0.2, { metalness: 0.35 });
  clad(HALF * 2, 3.7, BACK - FRONT, G.a, 0, (FRONT + BACK) / 2, stoneMat);
  clad(HALF * 2, 1.2, 4.2, G.a, 3.7, FRONT + 2.1, stoneMat, 2.4, false); // taller at the front
  clad(HALF * 2 - 1.4, 0.75, BACK - FRONT - 5.4, G.a, 3.7, FRONT + 4.2 + (BACK - FRONT - 5.4) / 2, stoneMat, 2.4, false);
  /** Upright cylinder segment bulging to the road: chord `w` wide on the front wall, `d` deep. */
  const bow = (w: number, d: number): { R: number; cn: number; half: number } => { const R = (w * w / 4 + d * d) / (2 * d); return { R, cn: FRONT - d + R, half: Math.asin(w / 2 / R) }; };
  const segment = (w: number, d: number, y0: number, y1: number, mat: Material, m = 2.4): void => {
    const { R, cn, half } = bow(w, d), sh = new Shape();
    for (let k = 0; k <= 24; k++) { const t = -half + (2 * half * k) / 24, x = Math.sin(t) * R, y = Math.cos(t) * R - (cn - FRONT); if (k) sh.lineTo(x, y); else sh.moveTo(x, y); }
    sh.closePath();
    const g = new ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2), uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / m, uv.getY(i) / m);
    add(g, mat, G.a, y0, FRONT);
  };
  segment(5.7, 1.35, 0, 0.9, stoneMat);
  segment(5.3, 1.1, 0.9, 2.65, glass);
  segment(5.7, 1.35, 2.65, 3.85, stoneMat);
  solid(5.4, 3.8, 1.2, G.a, 0, FRONT - 0.6);
  const bay = bow(5.7, 1.35);
  for (const k of [-0.93, -0.36, 0.36, 0.93]) { const t = bay.half * k; const b = clad(0.42, 1.75, 0.34, G.a + Math.sin(t) * (bay.R - 0.2), 0.9, bay.cn - Math.cos(t) * (bay.R - 0.2), stoneMat, 2.4, false); b.rotation.y = -t; }
  const logoTex = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#b4afa3'; g.fillRect(0, 0, 256, 256);
    emblem(g, 128, 92, 82);
    g.fillStyle = '#4b4d48'; g.font = "600 56px Georgia, serif"; g.textAlign = 'center'; g.fillText('YunTech', 128, 236, 240);
  }, tracker);
  const arc = 1.1 / (bay.R + 0.02);
  add(new CylinderGeometry(bay.R + 0.02, bay.R + 0.02, 1.1, 12, 1, true, Math.PI - arc / 2, arc), std(0xffffff, 0.8, { map: logoTex }), G.a, 3.25, bay.cn).castShadow = false;
  segment(8.3, 2.7, 0, 0.55, granite);
  segment(7.8, 2.45, 0.5, 1.0, flowerMat, 1.1);
  solid(7.4, 0.9, 2.4, G.a, 0, FRONT - 1.2);
  // LED board on the parapet.
  box(7.2, 1.0, 0.35, G.a, 4.95, FRONT + 0.1, std(0x55534e, 0.6));
  const led = canvasTexture(1024, 128, (g) => {
    g.fillStyle = '#17140f'; g.fillRect(0, 0, 1024, 128);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#ffb02e'; g.font = "700 58px 'PingFang TC', 'Microsoft JhengHei', sans-serif"; g.fillText('歡迎蒞臨　國立雲林科技大學', 512, 42, 980);
    g.fillStyle = '#ff4b32'; g.font = '700 44px Consolas, monospace'; g.fillText('Welcome to YunTech', 512, 98);
    g.fillStyle = 'rgba(0,0,0,0.28)';
    for (let x = 0; x < 1024; x += 4) g.fillRect(x, 0, 1, 128);
    for (let y = 0; y < 128; y += 4) g.fillRect(0, y, 1024, 1);
  }, tracker);
  add(new PlaneGeometry(6.95, 0.84), tracker.material(new MeshStandardMaterial({ map: led, emissiveMap: led, emissive: 0xffffff, emissiveIntensity: 0.75, roughness: 0.5 })), G.a, 5.45, FRONT - 0.085, Math.PI).castShadow = false;
  // Gateway towards the exit lane, and the side wall with its iron door towards the way in.
  const E = G.a + HALF, WE = G.a - HALF;
  clad(0.7, 2.7, 0.8, E + 1.75, 0, FRONT + 0.6, stoneMat);
  clad(2.1, 0.5, 0.8, E + 1.05, 2.7, FRONT + 0.6, stoneMat, 2.4, false);
  clad(0.8, 3.2, 1.2, WE - 0.4, 0, FRONT + 1.2, stoneMat);
  box(0.06, 2.2, 1.0, WE - 0.8, 0, FRONT + 2.3, iron);
  // Doors and windows down both sides; the exit side has the ramp and its rails.
  for (const s of [-1, 1]) {
    const x = G.a + s * (HALF + 0.02);
    box(0.08, 2.35, 1.1, x, 0.35, FRONT + 3.2, iron);
    box(0.1, 1.95, 0.8, x, 0.55, FRONT + 3.2, glass);
    box(0.08, 1.7, 2, x, 1, FRONT + 5.6, glass);
    for (const k of [-1, 0, 1]) box(0.12, 1.7, 0.06, x, 1, FRONT + 5.6 + k, iron);
    box(0.08, 0.55, 5.4, x, 2.95, FRONT + 4.8, glass);
    if (s < 0) box(0.06, 0.6, 0.9, x, 2.1, BACK - 1.6, metal(0xd8d8d2)); // window unit
  }
  box(1.5, 0.35, 5.6, E + 0.75, 0, FRONT + 5.2, stoneMat, true);
  const rail = metal(0xb9bcbc, 0.3);
  for (const y of [0.72, 1.05, 1.35]) box(0.05, 0.05, 5.6, E + 1.45, y, FRONT + 5.2, rail).castShadow = false;
  for (let k = 0; k <= 5; k++) box(0.05, 1.05, 0.05, E + 1.45, 0.35, FRONT + 2.45 + k * 1.1, rail);
  solid(0.08, 1.1, 5.6, E + 1.45, 0.35, FRONT + 5.2);
  // Canopies: a tilted sheet on steel ribs, hung on rods from the parapet.
  const sheet = std(0x6b6e6d, 0.6, { metalness: 0.3 }), steel = metal(0xd9dbd8);
  for (const s of [-1, 1]) {
    const roof = add(new BoxGeometry(2.7, 0.07, 6.6), sheet, G.a + s * (HALF + 1.25), 3.55, FRONT + 4.8);
    roof.rotation.z = s * 0.1;
    for (let k = 0; k < 5; k++) {
      const n = FRONT + 1.8 + k * 1.5;
      add(new BoxGeometry(2.8, 0.12, 0.07), steel, G.a + s * (HALF + 1.25), 3.45, n).rotation.z = s * 0.1;
      const rod = add(new CylinderGeometry(0.03, 0.03, 2.55, 6), steel, G.a + s * (HALF + 1.05), 4.15, n);
      rod.rotation.z = s * 1.08;
    }
  }
  // Roof: solar panels on a frame, air conditioners, aerial.
  const solar = std(0x26324c, 0.25, { metalness: 0.4 });
  for (let k = 0; k < 3; k++) {
    const m = add(new BoxGeometry(4.9, 0.06, 1.7), solar, G.a, 5.0, FRONT + 5.6 + k * 1.9);
    m.rotation.x = 0.2;
    for (const s of [-1, 1]) box(0.06, 0.5, 0.06, G.a + s * 2.2, 4.45, FRONT + 5.6 + k * 1.9, steel);
  }
  for (const a of [-1.8, 1.9]) box(0.95, 0.75, 0.5, G.a + a, 4.9, FRONT + 3.2, metal(0xd8d8d2));
  add(new CylinderGeometry(0.02, 0.02, 1.6, 6), iron, G.a - 0.6, 6.5, FRONT + 0.6);
  // Parking board and the yellow notice pillar on the way in.
  const boardTex = canvasTexture(384, 144, (g) => {
    g.fillStyle = '#5b4a45'; g.fillRect(0, 0, 384, 144);
    g.fillStyle = '#e9e4da'; g.font = "700 17px 'PingFang TC', 'Microsoft JhengHei', sans-serif"; g.fillText('停車場管理規則', 12, 24);
    g.fillStyle = 'rgba(233,228,218,0.6)'; for (let y = 36; y < 134; y += 10) g.fillRect(12, y, 175 + ((y * 7) % 40), 3);
    g.fillStyle = '#f3efe6'; g.font = "800 30px 'PingFang TC', 'Microsoft JhengHei', sans-serif"; g.textAlign = 'center'; g.fillText('尚有車位', 308, 38);
    g.font = '600 15px sans-serif'; g.fillText('Available Space', 308, 60);
    g.fillStyle = '#2a0c0a'; g.fillRect(250, 72, 116, 60); g.fillStyle = '#ff3b2c'; g.font = '800 54px Consolas, monospace'; g.fillText('99', 308, 121);
  }, tracker);
  box(2.6, 0.95, 0.14, WE - 1.0, 2.25, FRONT - 0.35, std(0x4c3e3a, 0.6));
  add(new PlaneGeometry(2.56, 0.92), std(0xffffff, 0.6, { map: boardTex }), WE - 1.0, 2.725, FRONT - 0.43, Math.PI).castShadow = false;
  box(0.09, 2.4, 0.09, WE - 0.2, 0, FRONT - 0.35, iron);
  const noticeTex = canvasTexture(128, 384, (g) => {
    g.fillStyle = '#e9a821'; g.fillRect(0, 0, 128, 384);
    g.fillStyle = '#5a4210'; g.font = "800 20px 'PingFang TC', 'Microsoft JhengHei', sans-serif"; g.textAlign = 'center'; g.fillText('收費標準', 64, 44);
    for (let y = 70; y < 230; y += 13) g.fillRect(16, y, 60 + ((y * 11) % 36), 3);
  }, tracker);
  box(0.75, 2.2, 0.3, WE - 1.75, 0, FRONT - 0.5, std(0xe9a821, 0.6), true);
  add(new PlaneGeometry(0.73, 2.18), std(0xffffff, 0.6, { map: noticeTex }), WE - 1.75, 1.1, FRONT - 0.655, Math.PI).castShadow = false;
  // Planted island at its back.
  box(5.8, 0.2, 3.6, G.a, 0, BACK + 1.9, std(0xb9b7ae, 0.9));
  for (const [w, d, n] of [[5.2, 0.8, 3.1], [0.8, 2.4, 1.6]] as const) for (const s of w > 1 ? [0] : [-1, 1]) box(w, 0.95, d, G.a + s * 2.2, 0.1, BACK + n, leaf);
  solid(5.4, 1.1, 3.2, G.a, 0, BACK + 1.8);
  for (const [a, k] of [[-1, 1], [0.2, 1.25], [1.2, 0.9]] as const) add(new IcosahedronGeometry(0.75 * k, 1), leaf, G.a + a, 0.9 + 0.35 * k, BACK + 1.5);

  // --- Ticketless barriers on both lanes: a yellow kerb in the middle, cabinets, camera posts, arms up.
  const armTex = tiled(256, 32, (g) => { for (let k = 0; k < 8; k++) { g.fillStyle = k % 2 ? '#f4f2ea' : '#c8302a'; g.fillRect(k * 32, 0, 32, 32); } });
  const armMat = std(0xffffff, 0.6, { map: armTex });
  const cabinet = std(0x6f7a70, 0.6), cabinetDark = std(0x3c4247, 0.6);
  for (const a of [-6.85, 11.1]) {
    const n = 62.5;
    box(0.8, 0.18, 4.2, a, 0.03, n, yellow);
    box(0.5, 1.35, 0.55, a, 0.2, n - 1.2, cabinet);
    box(0.4, 0.95, 0.4, a, 0.2, n + 1.1, cabinetDark);
    solid(0.7, 1.5, 3.6, a, 0, n);
    for (const dn of [-1.9, 1.9]) {
      add(new CylinderGeometry(0.05, 0.05, 2.9, 8), amber, a, 1.5, n + dn);
      box(0.16, 0.14, 0.34, a, 2.9, n + dn, std(0xe8e8e4, 0.5));
    }
    for (const s of [-1, 1]) {
      const arm = add(new BoxGeometry(3.4, 0.1, 0.06), armMat, a + s * (0.3 + 0.35), 1.3 + 1.65, n - 1.2 + s * 0.12);
      arm.rotation.z = s * 1.37;
    }
  }
  words('慢', -8.9, 71, 1.5, '#e8bd2e', true); words('慢', -4.9, 71, 1.5, '#e8bd2e', true);
  hump(6.9, 14.5, 74, 76.4); hump(-11, -3.6, 80, 82.4);

  // Cones and bars along the campus line across the forecourt: the way out to 大學路 is closed in the game.
  const coneMat = std(0xe2571f, 0.7), coneBand = std(0xf2f0ea, 0.5);
  const barTex = tiled(256, 32, (g) => { for (let k = 0; k < 8; k++) { g.fillStyle = k % 2 ? '#26262a' : '#e9b81f'; g.fillRect(k * 32, 0, 32, 32); } });
  const barMat = std(0xffffff, 0.6, { map: barTex });
  const CONE_STEP = 2.9;
  for (const [a0, count] of [[-13.4, 18], [-38, 4]] as const) for (let k = 0; k < count; k++) {
    const a = a0 + k * CONE_STEP, n = 24.95 + (a + 25) * 0.013;
    add(new ConeGeometry(0.19, 0.78, 12), coneMat, a, 0.47, n);
    add(new CylinderGeometry(0.085, 0.13, 0.17, 12), coneBand, a, 0.56, n).castShadow = false;
    box(0.42, 0.05, 0.42, a, 0.06, n, std(0x2a2a2c, 0.9));
    if (k < count - 1) add(new BoxGeometry(CONE_STEP - 0.1, 0.045, 0.045), barMat, a + CONE_STEP / 2, 0.78, n + 0.02);
  }

  // --- Traffic signals at both corners, heads over the road.
  const poleMat = std(0x6f7377, 0.5, { metalness: 0.5 });
  const headMat = std(0x1c1d1f, 0.6);
  const lamp = (color: number): MeshStandardMaterial => tracker.material(new MeshStandardMaterial({ color, roughness: 0.4, emissive: color, emissiveIntensity: 0.6 }));
  for (const [a, armDir] of [[-37.2, 1], [41.8, -1]] as const) {
    const n = 17.2;
    add(new CylinderGeometry(0.11, 0.13, 6, 10), poleMat, a, 3, n);
    {
      const [wx, wz] = toWorld(a, n);
      colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.cylinder(3, 0.15).setTranslation(wx, 3, wz))));
    }
    // Arm reaches out over the near carriageway; the head faces oncoming traffic.
    box(0.12, 0.12, 6, a, 5.7, n - 3, poleMat);
    const hn = n - 5.4;
    box(0.3, 0.36, 1.0, a, 5.25, hn, headMat);
    [0xd8322a, 0xf2b31b, 0x2fb35a].forEach((c, i) => box(0.05, 0.24, 0.24, a - armDir * 0.17, 5.31, hn + (i - 1) * 0.3, lamp(c)));
  }

  // --- Boulevard to the fountain: median with a tree row, a wooden shelter on the exit side, woods outside both lanes.
  const grassMat = std(0x7a9a4a, 0.95, flat(5));
  box(8.4, 0.15, 40, 1.8, 0, 84.5, std(0xc9c6bd, 0.85));
  paving([[-2.2, 64.7], [5.8, 64.7], [5.8, 104.3], [-2.2, 104.3]], grassMat, 4, 0.16);
  const hedge = (a: number, n0: number, n1: number): void => {
    for (let n = n0; n < n1; n += 4) add(new BoxGeometry(0.9, 0.62, 3.9), leaf, a, 0.31, n + 2);
    solid(0.8, 0.7, n1 - n0, a, 0, (n0 + n1) / 2);
  };
  hedge(-14.3, 46, 82);
  hedge(18.9, 74, 94);
  const timber = std(0x4d3a2d, 0.9), timberPale = std(0x8a7358, 0.9), concrete = std(0xa9aaa3, 0.95);
  const S = { a: 19.2, n: 68 };
  for (const da of [-0.9, 0.9]) for (const dn of [-2, 0, 2]) { box(0.16, 2.5, 0.16, S.a + da, 0, S.n + dn, timber); if (da > 0) solid(0.2, 2.5, 0.2, S.a + da, 0, S.n + dn); }
  for (const da of [-0.9, 0.9]) box(0.14, 0.18, 5.4, S.a + da, 2.5, S.n, timber);
  for (let k = 0; k < 11; k++) box(3, 0.1, 0.14, S.a, 2.68, S.n - 2.6 + k * 0.52, k % 2 ? timberPale : timber);
  for (let k = 0; k < 14; k++) box(0.05, 1.9, 0.2, S.a + 0.98, 0.35, S.n - 1.9 + k * 0.29, timber);
  box(0.5, 0.09, 3.8, S.a + 0.55, 0.45, S.n, timberPale, true);
  for (const dn of [-1.5, 1.5]) box(0.4, 0.45, 0.12, S.a + 0.55, 0, S.n + dn, timber);
  for (let k = 0; k < 6; k++) { const n = S.n - 4 - k * 1.15; add(new CylinderGeometry(0.34, 0.36, 0.45, 18), concrete, S.a - 0.1, 0.225, n); drum(0.36, 0.45, S.a - 0.1, n); }

  const trees: [number, number, number][] = []; // a, n, scale
  for (let n = 68; n <= 102; n += 5) trees.push([1.8 + (n % 2 ? 1.3 : -1.3), n, 0.9]);
  for (let n = 49; n <= 84; n += 7) trees.push([-16.4, n, 1.35]);
  for (let n = 52; n <= 62; n += 7) trees.push([19.6, n, 1.3]);
  for (let n = 77; n <= 93; n += 7) trees.push([21, n, 1.3]);
  // Woods behind the walls: a loose grid, clear of the car-park lanes and the scooter lots.
  const jig = (i: number): number => { const v = Math.sin(i * 91.7) * 43758.5; return v - Math.floor(v); };
  let seed = 1;
  for (let a = -35; a < -18; a += 6) for (let n = 38; n < 82; n += 6.5) trees.push([a + jig(seed++) * 2.4, n + jig(seed++) * 2.4, 1.45 + jig(seed++) * 0.35]);
  for (let a = 25; a < 52; a += 6.2) for (let n = 50; n < 76; n += 6.5) trees.push([a + jig(seed++) * 2, n + jig(seed++) * 2, 1.45 + jig(seed++) * 0.35]);
  // Tree belt along the road on both sides of the gate, inside the boundary.
  for (let a = -100; a <= -42; a += 7) trees.push([a, 30, 1.4], [a + 3.5, 37, 1.35]);
  for (let a = 53; a <= 110; a += 7) { trees.push([a, 30.5, 1.4]); if (a > 62) trees.push([a + 3.5, 37, 1.35]); }
  const trunkGeo = tracker.geometry(new CylinderGeometry(0.17, 0.27, 3.4, 8).translate(0, 1.7, 0));
  const canopyGeo = tracker.geometry(mergeGeometries([
    new IcosahedronGeometry(2.3, 1).translate(0, 4.7, 0),
    new IcosahedronGeometry(1.8, 1).translate(1.4, 4.2, 0.6),
    new IcosahedronGeometry(1.7, 1).translate(-1.3, 4.4, -0.7),
    new IcosahedronGeometry(1.5, 1).translate(-0.4, 4.1, 1.4),
    new IcosahedronGeometry(1.6, 1).translate(0.3, 5.9, -0.3),
  ])!);
  const trunkMesh = new InstancedMesh(trunkGeo, std(0x5f4a38, 0.95), trees.length);
  const canopyMesh = new InstancedMesh(canopyGeo, std(0xffffff, 0.95, { flatShading: true }), trees.length);
  const tm = new Matrix4(), tq = new Quaternion(), tp = new Vector3(), ts = new Vector3(), tint = new Color();
  trees.forEach(([a, n, k], i) => {
    const jitter = Math.sin(a * 12.9898 + n * 78.233) * 0.5 + 0.5;
    tq.setFromAxisAngle(new Vector3(0, 1, 0), jitter * Math.PI * 2);
    const sc = k * (0.88 + jitter * 0.24);
    tm.compose(tp.set(a, 0, n), tq, ts.set(sc, sc, sc));
    trunkMesh.setMatrixAt(i, tm);
    canopyMesh.setMatrixAt(i, tm);
    // The median's young trees are a lighter, yellower green than the woods.
    canopyMesh.setColorAt(i, k < 1 ? tint.setHSL(0.235 + jitter * 0.02, 0.42, 0.34 + jitter * 0.05) : tint.setHSL(0.27 + jitter * 0.04, 0.4, 0.2 + jitter * 0.07));
    drum(0.26 * sc, 3.2 * sc, a, n);
  });
  for (const m of [trunkMesh, canopyMesh]) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.computeBoundingSphere();
    root.add(m);
  }

  // --- Fountain at the head of the boulevard: an eight-sided pool with a low stone rim in a paved circle, a dark
  // boulder in the middle of the water, small jets, and three tall flagpoles on the far side.
  const F = { a: 2, n: 129 };
  add(new CircleGeometry(10.4, 48).rotateX(-Math.PI / 2), std(0xd2cfc4, 0.88, flat(5)), F.a, 0.066, F.n).castShadow = false;
  const POOL = 6.4, CHAMFER = 3.2, RIM = 0.5, RIM_H = 0.6;
  const outline = (h: number, c: number): Shape => {
    const sh = new Shape();
    sh.moveTo(-h + c, -h);
    for (const [x, y] of [[h - c, -h], [h, -h + c], [h, h - c], [h - c, h], [-h + c, h], [-h, h - c], [-h, -h + c]] as const) sh.lineTo(x, y);
    sh.closePath();
    return sh;
  };
  const rimShape = outline(POOL, CHAMFER);
  rimShape.holes.push(outline(POOL - RIM, CHAMFER * 0.92));
  add(new ExtrudeGeometry(rimShape, { depth: RIM_H, bevelEnabled: false }).rotateX(-Math.PI / 2), std(0x9b9c95, 0.85), F.a, 0.04, F.n);
  add(new ShapeGeometry(outline(POOL - RIM, CHAMFER * 0.92)).rotateX(-Math.PI / 2), std(0x5c8f72, 0.12, { metalness: 0.2, emissive: new Color(0x16352a), emissiveIntensity: 0.25 }), F.a, RIM_H - 0.12, F.n).castShadow = false;
  const bronze = std(0x4a3d38, 0.55, { metalness: 0.35 });
  add(new CylinderGeometry(0.75, 0.95, 0.7, 20), std(0x7d7c76, 0.85), F.a, 0.8, F.n);
  add(new SphereGeometry(1.25, 24, 16).scale(1, 0.62, 1), bronze, F.a, 1.75, F.n);
  add(new TorusGeometry(0.6, 0.12, 8, 24).rotateX(Math.PI / 2), bronze, F.a, 2.46, F.n);
  const spray = std(0xffffff, 0.2, { transparent: true, opacity: 0.55, depthWrite: false });
  for (let k = 0; k < 8; k++) { const t = (k * Math.PI) / 4; add(new ConeGeometry(0.13, 1.1, 8, 1, true), spray, F.a + Math.cos(t) * 3.4, RIM_H + 0.45, F.n + Math.sin(t) * 3.4).castShadow = false; }
  solid(POOL * 2, RIM_H, (POOL - CHAMFER) * 2, F.a, 0, F.n);
  solid((POOL - CHAMFER) * 2, RIM_H, POOL * 2, F.a, 0, F.n);
  solid((POOL - 1.6) * 2, RIM_H, (POOL - 1.6) * 2, F.a, 0, F.n);
  drum(1.2, 2.5, F.a, F.n);
  const pole = std(0xeeeeec, 0.4, { metalness: 0.5 });
  for (const da of [-1.6, 0, 1.6]) {
    const h = da ? 12 : 13.5;
    add(new CylinderGeometry(0.06, 0.1, h, 10), pole, F.a + da, h / 2, F.n + POOL + 2.2);
    add(new SphereGeometry(0.13, 10, 8), std(0xd8b545, 0.4, { metalness: 0.6 }), F.a + da, h + 0.05, F.n + POOL + 2.2);
  }
  box(4.6, 0.35, 0.9, F.a, 0, F.n + POOL + 2.2, std(0xa9aaa5, 0.85), true);
  for (const [da, dn] of [[-8.6, -5], [8.6, -5], [-9.6, 2], [9.6, 2]] as const) { box(0.22, 0.7, 0.22, F.a + da, 0, F.n + dn, iron); box(0.26, 0.12, 0.26, F.a + da, 0.55, F.n + dn, coneBand); }

  mergeStatic(root, tracker);
  return {
    dispose() {
      for (const c of colliders) physics.removeCollider(c, false);
      root.removeFromParent();
    },
  };
}
