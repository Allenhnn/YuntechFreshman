import { mergeStatic } from '../core/staticMerge';
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Vector3,
  type Material,
  type MeshStandardMaterialParameters,
  type Scene,
} from 'three';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { BuildingSource } from './buildingTypes';
import { createPlanTransform } from './planTransform';
import frame from './yuntayFrame.json';

/**
 * 雲泰表演廳 outside（使用者 2026-12-26：照 Google 街景與俯視圖重做；the campus extrusion only gives a 7.2 m box）:
 *  - the curved front: a wide terrace up five steps with globe lamps along its edge, a deep colonnade of square piers with
 *    glass doors behind, under a tall dark blue-grey band;
 *  - above it a recessed row of small windows, then the auditorium drum's overhanging band of pale panels with dark joints and cap,
 *    solar panels on its roof, and the stage fly tower behind it;
 *  - the A門 portal on the east: a deep grey frame with 「雲泰表演廳 Yun Tay Performance Hall」, and the dark sign pylon near it.
 * The straight walls (south portal, bank and café side, east side) and the ground round it: campus/libraryQuarter.ts.
 * Laid out in the plan frame of the traced interior (scripts/floorplan/handbuilt/yuntay.py writes
 * yuntayFrame.json), so it stays in register with the rooms inside.
 *
 * Reading order: constants → geometry helpers → context (group, colliders, materials) → one
 * `add…` function per part → `createYuntayExterior`, which just calls them.
 */

// ---------------------------------------------------------------- frame (from yuntayFrame.json)
type Pt = [number, number];
/** x0, y0, x1, y1 in plan metres. */
type Rect = [number, number, number, number];

const PLAN = createPlanTransform({ transform: frame.transform as BuildingSource['transform'] });
const [CX, CY, R] = frame.outer as [number, number, number]; // the curved facade is this circle (plan)
const [ARC_X0, ARC_X1] = frame.arcX as Pt; // its extent along plan x
const FLY_TOWER = frame.flyTower as Rect;
const PORTAL_RECT = frame.portal as Rect;
const [PYLON_X, PYLON_Y] = frame.pylon as Pt;
/** Angle on the facade circle at plan x (0 = straight "up" the plan, +y towards the plan's top). */
const arcAngle = (x: number): number => Math.asin((x - CX) / R);
const ARC_T0 = arcAngle(ARC_X0), ARC_T1 = arcAngle(ARC_X1);

// ---------------------------------------------------------------- dimensions (m)
const SHELL = frame.shellHeight; // top of the two-storey wings
const DRUM_TOP = 13.2;
const FLY_TOP = 17.5;
/** Plan y of the drum's straight back wall (the same wall yuntay.py ends the rear gallery at). */
const DRUM_BACK_Y = 120.5;
/** Recessed storey with the small windows, then the overhanging band of panels up to the drum's top. */
const RECESS = { out: 0.02, top: 9.4, window: 0.95, sill: 8, pitch: 2.4 };
const BAND = { out: 1.2, joint: 4.8, cap: 0.55 };
const CAP = { overhang: 0.3, height: 0.5, lift: 0.05 }; // fly tower's dark cap

const ARC_MARGIN = 0.002; // the colonnade stops this far (rad) short of the facade's ends
const WALK = 6.4; // colonnade under the canopy, depth outward from the facade
const TERRACE = 14; // the open terrace in front of it reaches this far out …
const TERRACE_T0 = 0.56; // … from this angle on; nearer the library the steps come straight down from the colonnade
const STEP = 0.38; // tread depth of the steps down to the plaza
const RISE = 0.15; // riser height
const FLOOR = 0.75; // walk surface height
/** Floor out to `depth` and the four steps below it: depth range from the facade and surface height. */
const tiers = (depth: number): { from: number; to: number; top: number }[] =>
  [0, 1, 2, 3, 4].map((k) => ({ from: k ? depth + (k - 1) * STEP : 0, to: depth + k * STEP, top: FLOOR - k * RISE }));
const STEPS_OUT = 4 * STEP;
const CANOPY = { under: 4.75, top: 7.4, lip: 0.22 };
const PIER = { width: 1, depth: 1.3, spacing: 5.2, offset: 5.7, inset: 0.008 }; // offset: depth from the facade
const FIN = { width: 0.5, depth: 1.8 }; // half-piers on the wall behind each pier
const DOOR = { w: 2.7, h: 3.1, surround: 0.4 };
const LAMP = { inset: 0.8, base: 0.62, baseH: 0.4, poleH: 2.4, poleTop: 0.15, poleBottom: 0.19, globeR: 0.27, globeRest: 0.22, colliderH: 3.2 };
const PORTAL = { post: 0.8, out: 2.6, top: 6.8, lintelBottom: 5.0 };
const PYLON = { w: 1.1, h: 4.6, d: 0.45, colliderPad: 0.005 };

// ---------------------------------------------------------------- tessellation
const DRUM_SEGMENTS = 72;
const COLONNADE_SEGMENTS = 96;
const COLLIDER_SEGMENTS = 64;

// ---------------------------------------------------------------- colours
const COLOUR = { dark: 0x565c65, wall: 0x858d97, panel: 0xb4b6b8, recess: 0x464b53, glass: 0x222b32, brick: 0x8f5248, pier: 0xbcbec0, paving: 0xffffff, stair: 0xc2bfb8, roof: 0xa9aaa6, canopyUnder: 0x8d9196, solar: 0x27324a, sheet: 0xd8d3c6, frame: 0x6b6f72, pylon: 0x5a5754 };
const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;

const NAME_ZH = '雲泰表演廳';
const NAME_EN = ['Yun Tay', 'Performance Hall'];

// ---------------------------------------------------------------- geometry helpers
/** Point on the facade circle grown by `d` metres, at angle `t` (plan x, plan y). */
const onArc = (t: number, d = 0): Pt => [CX + (R + d) * Math.sin(t), CY - (R + d) * Math.cos(t)];

/** The same in world x, z (campus/sunkenGrounds.ts carries the terrace steps down to the lawn). */
export const yuntayArcPoint = (t: number, d: number): Pt => { const [x, y] = onArc(t, d), w = PLAN.toWorld(x, y); return [w[0], w[1]]; };

const arcPts = (t0: number, t1: number, d: number, n: number): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => onArc(t0 + ((t1 - t0) * i) / n, d));

function canvasTexture(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, tracker: ResourceTracker): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) paint(g);
  const t = tracker.texture(new CanvasTexture(c));
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Indexed geometry from flat position / uv / index lists, with normals. */
function meshData(pos: number[], uv: number[], idx: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Vertical ribbon along a plan polyline from y0 to y1; u and v run in metres. */
function ribbon(pts: Pt[], y0: number, y1: number): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let u = 0;
  pts.forEach(([x, z], i) => {
    if (i > 0) u += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
    pos.push(x, y0, z, x, y1, z);
    uv.push(u, 0, u, y1 - y0);
    if (i > 0) {
      const a = (i - 1) * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  });
  return meshData(pos, uv, idx);
}

/** Horizontal strip between the facade circle grown by d0 and by d1, at height y. */
function annulus(t0: number, t1: number, d0: number, d1: number, y: number, n: number): BufferGeometry { // uv: metres along the arc / 5, metres outward / 5
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = t0 + ((t1 - t0) * i) / n;
    const [ax, az] = onArc(t, d0), [bx, bz] = onArc(t, d1);
    pos.push(ax, y, az, bx, y, bz);
    uv.push((t * R) / 5, d0 / 5, (t * R) / 5, d1 / 5);
    if (i > 0) {
      const a = (i - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  return meshData(pos, uv, idx);
}

// ---------------------------------------------------------------- tree-free zones
const TREE_FREE = { landward: -0.5, seaward: 17.5, segments: 48, portalSide: 3, portalFront: 4, pylonHalf: 2.5 };

/** World rings kept free of campus trees: the colonnade walk and steps, the portal and the pylon. */
export function yuntayTreeFree(): number[][] {
  const { landward, seaward, segments, portalSide, portalFront, pylonHalf } = TREE_FREE;
  const band = [...arcPts(ARC_T0, ARC_T1, landward, segments), ...arcPts(ARC_T0, ARC_T1, seaward, segments).reverse()];
  const [x0, y0, x1, y1] = PORTAL_RECT;
  const rect = (a: number, b: number, c: number, d: number): Pt[] => [[a, b], [c, b], [c, d], [a, d]];
  return [
    band,
    rect(x0 - portalSide, y0, x1 + portalSide, y1 + portalFront),
    rect(PYLON_X - pylonHalf, PYLON_Y - pylonHalf, PYLON_X + pylonHalf, PYLON_Y + pylonHalf),
  ].map((ring) => ring.flatMap(([x, y]) => PLAN.toWorld(x, y)));
}

// ---------------------------------------------------------------- context
/** An axis-aligned box resting on `y0` (default ground), turned by `yaw` about its centre. */
interface SolidBox {
  y0?: number;
  height: number;
  /** Half extents along / across the box's local x / z. */
  hw: number;
  hd: number;
  yaw?: number;
}

interface Ctx {
  group: Group;
  tracker: ResourceTracker;
  /** A tracked mesh in the exterior's group; it receives shadows and casts them unless `cast` is false. */
  add(geo: BufferGeometry, mat: Material | Material[], cast?: boolean): Mesh;
  /** A mesh of an already tracked geometry (repeated piers and lamp parts); always casts. */
  put(geo: BufferGeometry, mat: Material, receive?: boolean): Mesh;
  mat(color: number, extra?: MeshStandardMaterialParameters): MeshStandardMaterial;
  /** Collider at plan point (x, z). */
  solid(x: number, z: number, box: SolidBox): void;
  palette: Record<keyof typeof COLOUR, MeshStandardMaterial> & { glow: MeshStandardMaterial };
  dispose(): void;
}

function createContext(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker): Ctx {
  const [ox, oz] = PLAN.toWorld(0, 0), [px, pz] = PLAN.toWorld(1, 0);
  const groupYaw = -Math.atan2(pz - oz, px - ox);
  const group = new Group();
  group.name = `${NAME_ZH} exterior`;
  group.position.set(ox, 0, oz);
  group.rotation.y = groupYaw; // local +x = plan X, local +z = plan Y
  scene.add(group);

  const colliders: RAPIER.Collider[] = [];
  const mat = (color: number, extra: MeshStandardMaterialParameters = {}): MeshStandardMaterial =>
    tracker.material(new MeshStandardMaterial({ color, roughness: 0.85, side: DoubleSide, ...extra }));
  const put = (geo: BufferGeometry, material: Material, receive = true): Mesh => {
    const m = new Mesh(geo, material);
    m.castShadow = true;
    m.receiveShadow = receive;
    group.add(m);
    return m;
  };
  const add = (geo: BufferGeometry, material: Material | Material[], cast = true): Mesh => {
    const m = new Mesh(tracker.geometry(geo), material);
    m.castShadow = cast;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  // Terrace: large pale blocks between grey bands, 5 × 5 m a repeat.
  const pavingTexture = canvasTexture(256, 256, (c) => {
    c.fillStyle = '#9a9994';
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#d3cfc6';
    c.fillRect(34, 0, 222, 256);
    c.fillStyle = 'rgba(90,88,82,0.35)';
    for (let k = 0; k < 256; k += 64) { c.fillRect(0, k, 256, 2); c.fillRect(34 + k, 0, 2, 256); }
  }, tracker);

  return {
    group,
    tracker,
    add,
    put,
    mat,
    solid(x, z, { y0 = 0, height, hw, hd, yaw = 0 }) {
      const [wx, wz] = PLAN.toWorld(x, z);
      const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), groupYaw + yaw);
      colliders.push(tracker.collider(physics.createCollider(
        RAPIER.ColliderDesc.cuboid(hw, height / 2, hd).setTranslation(wx, y0 + height / 2, wz).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
      )));
    },
    palette: {
      dark: mat(COLOUR.dark),
      pier: mat(COLOUR.pier),
      paving: mat(COLOUR.paving, { map: pavingTexture, roughness: 0.95 }),
      stair: mat(COLOUR.stair, { roughness: 0.95 }),
      wall: mat(COLOUR.wall),
      panel: mat(COLOUR.panel),
      recess: mat(COLOUR.recess),
      glass: mat(COLOUR.glass, { roughness: 0.2, metalness: 0.4 }),
      brick: mat(COLOUR.brick),
      solar: mat(COLOUR.solar, { roughness: 0.3, metalness: 0.3 }),
      sheet: mat(COLOUR.sheet),
      roof: mat(COLOUR.roof, { roughness: 0.95 }),
      canopyUnder: mat(COLOUR.canopyUnder),
      frame: mat(COLOUR.frame),
      pylon: mat(COLOUR.pylon),
      glow: mat(0xffffff, { emissive: 0xfff6e0, emissiveIntensity: 0.6, roughness: 0.3 }),
    },
    dispose() {
      for (const c of colliders) physics.removeCollider(c, false);
      group.removeFromParent();
    },
  };
}

// ---------------------------------------------------------------- parts
/** Drum over the auditorium side: recessed window storey, overhanging band of panels, roof with its solar panels. */
function addDrum({ tracker, add, put, palette }: Ctx): void {
  const front = arcPts(ARC_T0, ARC_T1, BAND.out, DRUM_SEGMENTS);
  const [ax0, ay0] = front[0], [ax1, ay1] = front[DRUM_SEGMENTS];
  add(ribbon([[ax1, ay1], [ax1, DRUM_BACK_Y], [ax0, DRUM_BACK_Y], [ax0, ay0]], SHELL, DRUM_TOP), palette.wall);
  add(ribbon(arcPts(ARC_T0, ARC_T1, RECESS.out, DRUM_SEGMENTS), SHELL, RECESS.top), palette.recess);
  add(annulus(ARC_T0, ARC_T1, 0, BAND.out, RECESS.top, DRUM_SEGMENTS), palette.canopyUnder, false);
  add(ribbon(front, RECESS.top, DRUM_TOP), palette.panel);
  add(ribbon(arcPts(ARC_T0, ARC_T1, BAND.out + 0.1, DRUM_SEGMENTS), DRUM_TOP - BAND.cap, DRUM_TOP + 0.15), palette.dark);
  const spread = (pitch: number, d: number): number[] => {
    const n = Math.round(((ARC_T1 - ARC_T0) * (R + d)) / pitch);
    return Array.from({ length: n - 1 }, (_, i) => ARC_T0 + ((ARC_T1 - ARC_T0) * (i + 1)) / n);
  };
  const joint = tracker.geometry(new BoxGeometry(0.26, DRUM_TOP - BAND.cap - RECESS.top, 0.08));
  for (const t of spread(BAND.joint, BAND.out)) {
    const [x, z] = onArc(t, BAND.out + 0.02), m = put(joint, palette.dark);
    m.position.set(x, (DRUM_TOP - BAND.cap + RECESS.top) / 2, z);
    m.rotation.y = -t;
  }
  const surround = tracker.geometry(new BoxGeometry(RECESS.window + 0.25, RECESS.window + 0.25, 0.1)), pane = tracker.geometry(new BoxGeometry(RECESS.window, RECESS.window, 0.16));
  for (const t of spread(RECESS.pitch, 0)) for (const [geo, mat] of [[surround, palette.panel], [pane, palette.glass]] as const) {
    const [x, z] = onArc(t, 0.06), m = put(geo, mat);
    m.position.set(x, RECESS.sill + RECESS.window / 2, z);
    m.rotation.y = -t;
  }
  const flat = (pts: readonly Pt[], y: number, mat: Material): void => {
    const s = new Shape();
    pts.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z)));
    add(new ShapeGeometry(s).rotateX(-Math.PI / 2).translate(0, y, 0), mat, false);
  };
  flat([...front, [ax1, DRUM_BACK_Y], [ax0, DRUM_BACK_Y]], DRUM_TOP - 0.2, palette.roof);
  flat([[78, 82], [84, 84], [89, 107], [78, 119]], DRUM_TOP - 0.1, palette.sheet); // pale metal sheeting at the library end
  for (let y = 80; y < DRUM_BACK_Y - 2; y += 2.9) {
    const x0 = y < 107 ? 90.5 : 80, x1 = CX + Math.sqrt((R - 13) ** 2 - (CY - y) ** 2);
    if (x1 - x0 > 3) add(new BoxGeometry(x1 - x0, 0.08, 2.1).rotateX(0.14), palette.solar).position.set((x0 + x1) / 2, DRUM_TOP + 0.35, y);
  }
}

/** Fly tower over the stage. */
function addFlyTower({ add, palette }: Ctx): void {
  const [x0, y0, x1, y1] = FLY_TOWER;
  const w = x1 - x0, d = y1 - y0, h = FLY_TOP - SHELL;
  const cx = (x0 + x1) / 2, cz = (y0 + y1) / 2;
  add(new BoxGeometry(w, h, d), palette.wall).position.set(cx, SHELL + h / 2, cz);
  add(new BoxGeometry(w + CAP.overhang, CAP.height, d + CAP.overhang), palette.dark).position.set(cx, FLY_TOP + CAP.lift, cz);
}

/** Raised floor out to `depth` and the steps below it, with their colliders. */
function addWalk({ add, solid, palette }: Ctx, t0: number, t1: number, depth: number): void {
  const steps = tiers(depth), n = Math.ceil(((t1 - t0) / (ARC_T1 - ARC_T0)) * COLONNADE_SEGMENTS);
  steps.forEach(({ from, to, top }, k) => {
    add(annulus(t0, t1, from, to, top, n), k ? palette.stair : palette.paving, false);
    add(ribbon(arcPts(t0, t1, to, n), steps[k + 1]?.top ?? 0, top), palette.stair, false); // the last riser runs down to the ground
  });
  for (const t of [t0, t1]) add(ribbon([onArc(t, 0), onArc(t, depth + STEPS_OUT)], 0, FLOOR), palette.stair, false);
  // Tangent boxes along the arc.
  const boxes = Math.ceil(((t1 - t0) / (ARC_T1 - ARC_T0)) * COLLIDER_SEGMENTS);
  for (let i = 0; i < boxes; i++) {
    const t = t0 + ((t1 - t0) * (i + 0.5)) / boxes;
    for (const { from, to, top } of steps) {
      const [x, z] = onArc(t, (from + to) / 2);
      solid(x, z, { height: top, hw: (((t1 - t0) / boxes) * (R + to)) / 2 + 0.03, hd: (to - from) / 2, yaw: -t });
    }
  }
}

/** Canopy over the colonnade: underside, top, the tall dark band with a pale lip, and the solid walls that close its two ends. */
function addCanopy({ add, solid, palette }: Ctx, t0: number, t1: number): void {
  add(annulus(t0, t1, 0, WALK, CANOPY.under, COLONNADE_SEGMENTS), palette.canopyUnder, false);
  add(annulus(t0, t1, 0, WALK, CANOPY.top - 0.15, COLONNADE_SEGMENTS), palette.roof, false);
  add(ribbon(arcPts(t0, t1, WALK, COLONNADE_SEGMENTS), CANOPY.under, CANOPY.top), palette.dark);
  add(ribbon(arcPts(t0, t1, WALK + 0.06, COLONNADE_SEGMENTS), CANOPY.under, CANOPY.under + CANOPY.lip), palette.pier);
  for (const t of [t0, t1]) {
    const [x, z] = onArc(t, WALK / 2);
    const wall = add(new BoxGeometry(0.5, CANOPY.top, WALK), palette.wall);
    wall.position.set(x, CANOPY.top / 2, z);
    wall.rotation.y = -t;
    solid(x, z, { height: CANOPY.top, hw: 0.25, hd: WALK / 2, yaw: -t });
  }
}

/** Square piers with a half-pier on the wall behind each, shut glass doors between, and the globe lamps along the terrace's edge. */
function addPiersAndLamps({ tracker, put, solid, palette }: Ctx, t0: number, t1: number): void {
  const pierH = CANOPY.under - FLOOR;
  const box = (w: number, h: number, d: number): BufferGeometry => tracker.geometry(new BoxGeometry(w, h, d));
  const pierGeo = box(PIER.width, pierH, PIER.depth), finGeo = box(FIN.width, pierH, FIN.depth), wallGeo = box(PIER.spacing + 0.6, pierH, 0.1);
  const surroundGeo = box(DOOR.w + 2 * DOOR.surround, DOOR.h + DOOR.surround, 0.2), paneGeo = box(DOOR.w, DOOR.h, 0.24);
  const barGeo = box(0.08, DOOR.h, 0.3), railGeo = box(DOOR.w, 0.08, 0.3), lightGeo = box(0.16, 0.42, 0.14);
  const baseGeo = box(LAMP.base, LAMP.baseH, LAMP.base);
  const poleGeo = tracker.geometry(new CylinderGeometry(LAMP.poleTop, LAMP.poleBottom, LAMP.poleH, 12));
  const globeGeo = tracker.geometry(new SphereGeometry(LAMP.globeR, 16, 12));
  /** On the arc at `t`, `d` out from the facade and `along` sideways, resting on the floor + y. */
  const place = (geo: BufferGeometry, mat: Material, t: number, d: number, y: number, h: number, along = 0): void => {
    const [x, z] = onArc(t, d), m = put(geo, mat);
    m.position.set(x + along * Math.cos(t), FLOOR + y + h / 2, z + along * Math.sin(t));
    m.rotation.y = -t;
  };
  const count = Math.round(((t1 - t0) * (R + PIER.offset)) / PIER.spacing), pitch = (t1 - t0 - 2 * PIER.inset) / count;
  for (let i = 0; i <= count; i++) {
    const t = t0 + PIER.inset + pitch * i;
    place(pierGeo, palette.pier, t, PIER.offset, 0, pierH);
    place(finGeo, palette.wall, t, FIN.depth / 2, 0, pierH);
    for (const [d, w, depth] of [[PIER.offset, PIER.width, PIER.depth], [FIN.depth / 2, FIN.width, FIN.depth]] as const) {
      const [x, z] = onArc(t, d);
      solid(x, z, { y0: FLOOR, height: pierH, hw: w / 2, hd: depth / 2, yaw: -t });
    }
    if (i < count) {
      const mid = t + pitch / 2;
      place(wallGeo, palette.wall, mid, 0.05, 0, pierH);
      place(surroundGeo, palette.dark, mid, 0.06, 0, DOOR.h + DOOR.surround);
      place(paneGeo, palette.glass, mid, 0.07, 0, DOOR.h);
      for (const k of [-0.5, -0.25, 0, 0.25, 0.5]) place(barGeo, palette.recess, mid, 0.08, 0, DOOR.h, k * (DOOR.w - 0.08));
      for (const y of [2.2, DOOR.h - 0.08]) place(railGeo, palette.recess, mid, 0.08, y, 0.08);
      for (const k of [-1, 1]) place(lightGeo, palette.recess, mid, 0.17, 2, 0.42, k * (DOOR.w / 2 + 0.62));
    }
    if (t < TERRACE_T0 + 0.01) continue;
    const [lx, lz] = onArc(t, TERRACE - LAMP.inset);
    place(baseGeo, palette.pier, t, TERRACE - LAMP.inset, 0, LAMP.baseH);
    place(poleGeo, palette.pier, t, TERRACE - LAMP.inset, LAMP.baseH, LAMP.poleH);
    place(globeGeo, palette.glow, t, TERRACE - LAMP.inset, LAMP.baseH + LAMP.poleH + LAMP.globeRest, 0);
    solid(lx, lz, { y0: FLOOR, height: LAMP.colliderH, hw: LAMP.base / 2, hd: LAMP.base / 2, yaw: -t });
  }
}

/** Colonnade, terrace and steps along the curved front. */
function addColonnade(ctx: Ctx): void {
  const t0 = ARC_T0 + ARC_MARGIN, t1 = ARC_T1 - ARC_MARGIN;
  addWalk(ctx, t0, TERRACE_T0, WALK + 0.5);
  addWalk(ctx, TERRACE_T0, t1, TERRACE);
  addCanopy(ctx, t0, t1);
  addPiersAndLamps(ctx, t0, t1);
  // A brick line between the piers and the dark drain in front of them.
  ctx.add(annulus(t0, t1, 4.3, 4.8, FLOOR + 0.012, COLONNADE_SEGMENTS), ctx.palette.brick, false);
  ctx.add(annulus(t0, t1, 6.5, 6.8, FLOOR + 0.012, COLONNADE_SEGMENTS), ctx.palette.recess, false);
}

/** A門 portal with the name. */
function addPortal({ tracker, add, solid, palette }: Ctx): void {
  const [x0, y0, x1, y1] = PORTAL_RECT;
  const { post, out, top, lintelBottom } = PORTAL;
  const depth = y1 - y0 + out;
  const cz = y0 + depth / 2;
  for (const x of [x0 - post / 2, x1 + post / 2]) {
    add(new BoxGeometry(post, top, depth), palette.frame).position.set(x, top / 2, cz);
    solid(x, cz, { height: top, hw: post / 2, hd: depth / 2 });
  }
  const plate = canvasTexture(2048, 320, (c) => {
    c.fillStyle = css(COLOUR.frame);
    c.fillRect(0, 0, 2048, 320);
    c.fillStyle = '#3b3f43';
    c.textBaseline = 'middle';
    c.font = '700 150px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
    c.textAlign = 'right';
    c.fillText([...NAME_ZH].join(' '), 1250, 165);
    c.textAlign = 'left';
    c.font = '700 66px system-ui, sans-serif';
    c.fillText(NAME_EN[0], 1320, 120);
    c.fillText(NAME_EN[1], 1320, 205);
  }, tracker);
  const plateMat = tracker.material(new MeshStandardMaterial({ map: plate, roughness: 0.8 }));
  const lintel = add(new BoxGeometry(x1 - x0 + 2 * post, top - lintelBottom, depth), [palette.frame, palette.frame, palette.frame, palette.frame, plateMat, palette.frame]);
  lintel.position.set((x0 + x1) / 2, (top + lintelBottom) / 2, cz);
}

/** Sign pylon by the south walk. */
function addPylon({ tracker, add, solid, palette }: Ctx): void {
  const face = canvasTexture(256, 1024, (c) => {
    c.fillStyle = css(COLOUR.pylon);
    c.fillRect(0, 0, 256, 1024);
    c.fillStyle = '#d9dadb';
    c.textAlign = 'center';
    c.font = '700 120px "Noto Sans TC", "PingFang TC", sans-serif';
    [...NAME_ZH].forEach((ch, i) => c.fillText(ch, 165, 175 + i * 150));
    c.save();
    c.translate(70, 120);
    c.rotate(Math.PI / 2);
    c.font = '600 46px system-ui, sans-serif';
    c.fillText(NAME_EN.join(' '), 330, 0);
    c.restore();
    c.fillStyle = '#4a4744';
    for (let i = 0; i < 3; i++) c.fillRect(100 + i * 24, 900, 12, 90);
  }, tracker);
  const faceMat = tracker.material(new MeshStandardMaterial({ map: face, roughness: 0.7 }));
  const { w, h, d, colliderPad } = PYLON;
  add(new BoxGeometry(w, h, d), [palette.pylon, palette.pylon, palette.pylon, palette.pylon, faceMat, faceMat]).position.set(PYLON_X, h / 2, PYLON_Y);
  solid(PYLON_X, PYLON_Y, { height: h, hw: w / 2, hd: d / 2 + colliderPad });
}

export function createYuntayExterior(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker): { dispose(): void } {
  const ctx = createContext(scene, physics, tracker);
  addDrum(ctx);
  addFlyTower(ctx);
  addColonnade(ctx);
  addPortal(ctx);
  addPylon(ctx);
  mergeStatic(ctx.group, tracker);
  return { dispose: ctx.dispose };
}
