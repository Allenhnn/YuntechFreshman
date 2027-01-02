import {
  BoxGeometry,
  CanvasTexture,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  type Material,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { RESTAURANTS, paintLogo, type RestaurantId } from './restaurants';
import { ITEMS, STALL_MENUS } from '../state/items';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RAPIER } from '../physics/physics';
import { ResourceTracker } from '../core/resources';
import type { CampusMaterials } from '../campus/campusMaterials';
import type { MeshBuffers, Ring } from '../campus/campusTypes';
import { stampFacadeStyle } from '../campus/chunkBuilder';
import { toGeometry } from '../campus/campusWorld';
import { DEFAULT_CAMPUS_STYLE, type FacadeStyle } from '../campus/facadeTypes';
import type { BuildingSource, Stall, Vec2 } from './buildingTypes';
import { buildBuildingMeshes, DOOR_H, type BuildingMeshes, type BuildingPart, type ColliderBox, type StairPortal } from './buildingMesh';
import { OUTSIDE, rasterize, regionRects } from './floorGrid';
import { WALL_T } from './wallConst';
import { boxSolid, markNavPassable, type NavSolid } from '../game/navGrid';
import { finishSteps, type Steps } from '../core/steps';
import { frameWork, type FrameJob } from '../core/frameWork';
import { warmUp } from '../core/gpuWarmup';
import { createActivityBasementMaterials, createInteriorMaterials, type InteriorMaterials } from './interiorMaterials';
import { buildPlates, paintDirectory, paintEntranceSign } from './signs';
import { createFurnitureKit, instanceFurniture, type FurnitureKit } from './furnitureMeshes';

/** Classroom doors open and close with E within this distance of the doorway. */
/** Buildings whose outside windows are tinted (管理學院: from outside you see the facade, not the rooms). */
const TINTED_WINDOWS = new Set(['ma', 'mb']);
const DOOR_REACH = 1.7;
const SWING_SPEED = 1.6; // fraction of the swing per second
const SWING_ANGLE = 1.6; // rad (≈ 92°)
/** Mirrors reflect (render the scene again) only within this distance. */
const MIRROR_RANGE = 22;

const STALL_COLORS: Readonly<Record<string, string>> = { 自助餐: '#1f8f4a', 麵食: '#c0562b', 便當: '#2c6fd6', 飲料: '#d99a1f', 回收區: '#6c7a72' };

/** A restaurant storefront (員生餐廳): brand-coloured walls, logo signboard, counter, menu board with hours. */
function buildStorefront(st: Stall, brand: RestaurantId, tracker: ResourceTracker, dark: Material): Group {
  const R = RESTAURANTS[brand];
  const w = st.width;
  const out = new Group();
  const tex = (cw: number, ch: number, paint: (g: CanvasRenderingContext2D) => void): CanvasTexture => {
    const t = tracker.texture(paintedTexture(cw, ch, paint));
    t.colorSpace = SRGBColorSpace;
    return t;
  };
  const font = "'PingFang TC', 'Noto Sans TC', system-ui, sans-serif";
  // Signboard: logo, name, what they serve.
  const signTex = tex(1024, 192, (g) => {
    g.fillStyle = R.color; g.fillRect(0, 0, 1024, 192);
    g.fillStyle = R.accent; g.fillRect(0, 176, 1024, 16);
    paintLogo(g, brand, 110, 92, 160);
    g.fillStyle = R.ink; g.textBaseline = 'middle'; g.textAlign = 'left';
    g.font = '900 76px ' + font; g.fillText(R.name, 220, 74, 780);
    g.font = '500 34px ' + font; g.fillStyle = R.accent; g.fillText(R.sub + '・' + R.serves, 222, 140, 780);
  });
  // Menu board on the back wall: items with prices, opening hours.
  const items = STALL_MENUS[brand];
  const menuTex = tex(512, 512, (g) => {
    g.fillStyle = '#23201d'; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = R.accent; g.lineWidth = 10; g.strokeRect(10, 10, 492, 492);
    paintLogo(g, brand, 256, 78, 104);
    g.fillStyle = R.accent; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '900 40px ' + font; g.fillText('MENU 菜單', 256, 160);
    g.font = '600 32px ' + font;
    items.forEach((it, i) => {
      const y = 214 + i * 42;
      g.textAlign = 'left'; g.fillStyle = '#fffdf4'; g.fillText(ITEMS[it.id].name, 50, y);
      g.textAlign = 'right'; g.fillStyle = R.accent; g.fillText('$' + it.price, 462, y);
    });
    g.fillStyle = 'rgba(255,255,255,0.75)'; g.font = '500 22px ' + font; g.textAlign = 'center';
    g.fillText(R.serves, 256, 476, 470);
  });
  const brandMat = tracker.material(new MeshStandardMaterial({ color: R.color, roughness: 0.7 }));
  const wood = tracker.material(new MeshStandardMaterial({ color: 0xb98a55, roughness: 0.55 }));
  const top = tracker.material(new MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.3, metalness: 0.15 }));
  const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number, m: Material): void => {
    const mesh = new Mesh(tracker.geometry(new BoxGeometry(sx, sy, sz)), m);
    mesh.position.set(x, y, z);
    out.add(mesh);
  };
  box(w, 3.1, 0.14, 0, 1.55, -1.43, brandMat); // back wall
  box(0.16, 3.1, 2.3, -w / 2, 1.55, -0.35, brandMat);
  box(0.16, 3.1, 2.3, w / 2, 1.55, -0.35, brandMat);
  box(w - 0.4, 1.0, 0.7, 0, 0.5, 0.3, wood); // counter
  box(w - 0.3, 0.06, 0.82, 0, 1.03, 0.3, top);
  box(w + 0.2, 1.05, 0.1, 0, 2.75, 0.78, dark); // signboard backing
  const sign = new Mesh(tracker.geometry(new PlaneGeometry(w, 0.95)), tracker.material(new MeshStandardMaterial({ map: signTex, roughness: 0.5, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.35 })));
  sign.position.set(0, 2.75, 0.84);
  out.add(sign);
  // Menu boards on the back wall.
  for (const x of [-w / 4, w / 4]) {
    const board = new Mesh(tracker.geometry(new PlaneGeometry(1.4, 1.4)), tracker.material(new MeshStandardMaterial({ map: menuTex, roughness: 0.6, emissive: 0xffffff, emissiveMap: menuTex, emissiveIntensity: 0.25 })));
    board.position.set(x, 1.85, -1.35);
    out.add(board);
  }
  return out;
}

/** What a stall blocks: its counter and the space behind it, along the wall it backs onto. */
const stallBox = (st: Stall, base: number): ColliderBox => {
  const [fx, fz] = st.facing, side = Math.abs(fx) > Math.abs(fz);
  return { c: [st.at[0] - fx * 0.45, base + 0.6, st.at[1] - fz * 0.45], h: side ? [1.05, 0.6, st.width / 2] : [st.width / 2, 0.6, 1.05] };
};

/** One stall, local +z toward the customers, origin at the centre of its floor footprint. */
function buildStall(st: Stall, tracker: ResourceTracker, dark: Material): Group {
  if (st.brand) return buildStorefront(st, st.brand, tracker, dark);
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const g = c.getContext('2d');
  const colour = STALL_COLORS[st.name] ?? '#1f8f4a';
  if (g) {
    g.fillStyle = colour;
    g.fillRect(0, 0, 512, 96);
    g.fillStyle = '#fffdf6';
    g.font = "800 58px system-ui, 'PingFang TC', sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(st.name, 256, 50);
  }
  const tex = tracker.texture(new CanvasTexture(c));
  tex.colorSpace = SRGBColorSpace;
  const w = st.width;
  const out = new Group();
  const wall = tracker.material(new MeshStandardMaterial({ color: 0xece6d8, roughness: 0.8 }));
  const top = tracker.material(new MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.35, metalness: 0.2 }));
  const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number, m: Material): void => {
    const mesh = new Mesh(tracker.geometry(new BoxGeometry(sx, sy, sz)), m);
    mesh.position.set(x, y, z);
    out.add(mesh);
  };
  box(w, 2.7, 0.14, 0, 1.35, -1.43, wall); // back panel
  box(0.14, 2.7, 2.2, -w / 2, 1.35, -0.4, wall);
  box(0.14, 2.7, 2.2, w / 2, 1.35, -0.4, wall);
  box(w, 0.95, 0.7, 0, 0.475, 0.3, tracker.material(new MeshStandardMaterial({ color: colour, roughness: 0.7 }))); // counter
  box(w + 0.1, 0.06, 0.8, 0, 0.98, 0.3, top);
  box(w, 0.8, 0.08, 0, 2.95, 0.72, dark); // sign backing
  const sign = new Mesh(tracker.geometry(new PlaneGeometry(w - 0.2, 0.68)), tracker.material(new MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.15 })));
  sign.position.set(0, 2.95, 0.77);
  out.add(sign);
  return out;
}

function pointInRing(x: number, z: number, r: Ring): boolean {
  let inside = false;
  for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) {
    const xi = r[i * 2]!, zi = r[i * 2 + 1]!, xj = r[j * 2]!, zj = r[j * 2 + 1]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Interior (partitions, floors, ceilings, plates, colliders) streams in near the building. */
const INTERIOR_LOAD = 90;
const INTERIOR_UNLOAD = 120;
/** This close to the outline (a teleport, a save inside) the interior is built at once: its floor has to be there. */
const INTERIOR_NOW = 4;
const ELEVATOR_REACH = 2.6;

export interface Interactable {
  id: string;
  prompt: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

/** A chair to sit on or a bed to lie on (world space). */
export interface Seat {
  kind: 'chair' | 'bed';
  x: number;
  /** Seat top / mattress top. */
  y: number;
  z: number;
  /** Floor under it. */
  base: number;
  /** Chair: the way a sitter faces. Bed: the direction of the head end. */
  yaw: number;
  building: string;
  /** Code of the room it stands in (e.g. MA214), else its id. */
  room: string;
}

export interface HandBuiltBuilding {
  readonly source: BuildingSource;
  /** Chairs and beds (empty until the interior is loaded). */
  readonly seats: readonly Seat[];
  /** World-space footprint rings of the ground floor (no-tree zones). */
  readonly footprintRings: Ring[];
  readonly interactables: Interactable[];
  /** Stair curtain doorways; interactable `<id>:stairs:<index>` uses the entry at that index. */
  readonly stairPortals: StairPortal[];
  /** Opens or closes room door `<id>:door:<index>` (E); returns a message when it won't open. */
  /** Opens / shuts a door; `gate` may refuse opening one into a room (returns why). */
  toggleDoor(index: number, gate?: (room: string | undefined) => string | null): string | null;
  planToWorld(x: number, y: number): [number, number];
  worldToPlan(x: number, z: number): [number, number];
  /** Storeys, for navigation. */
  readonly navLevels: readonly { id: string; base: number }[];
  /** Everything solid on a storey (doors that open left out), loaded or not. */
  navSolids(level: string): NavSolid[];
  /** The interior paint / floor / … materials (hand-built extras match the generated walls). */
  readonly interiorMaterials: InteriorMaterials;
  /** True over the basement footprint, where the campus ground collider must be ignored. */
  isOverBasement(x: number, z: number): boolean;
  /** World box [x0, z0, x1, z1] that holds everything `isOverBasement` is true for; null: no basement. */
  readonly basementBox: readonly [number, number, number, number] | null;
  /** World rings where the visible campus ground is cut open. */
  readonly groundHoles: Ring[];
  /** Character facing (rotY) in world space for a plan direction. */
  planFacing(dir: Vec2): number;
  /**
   * Streams the interior in / out around (px, py, pz). `alt` is a second spot that also keeps the
   * interior loaded (the player's own position while the world streams around a load target), so a
   * load never pulls the floor out from under whoever is standing on it.
   */
  update(px: number, py: number, pz: number, alt?: { x: number; y: number; z: number } | null): void;
  interiorLoaded(): boolean;
  dispose(): void;
}

export async function loadBuildingSource(url: string): Promise<BuildingSource> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status} (run npm run buildings:build)`);
  return (await res.json()) as BuildingSource;
}

export { createPlanTransform } from './planTransform';
import { createPlanTransform } from './planTransform';
import { paintedTexture } from '../core/paintedTexture';

/** World rings of the plan rects where the campus ground plane is cut open. */
export function buildingGroundHoles(src: BuildingSource): Ring[] {
  const xf = createPlanTransform(src);
  return (src.groundOpenings ?? []).map(([a, b, c, d]) => [...xf.toWorld(a, b), ...xf.toWorld(c, b), ...xf.toWorld(c, d), ...xf.toWorld(a, d)]);
}

/** Ground-floor footprint in world space, computable before any mesh exists (tree exclusion). */
export function buildingFootprintRings(src: BuildingSource): Ring[] {
  const xf = createPlanTransform(src);
  const ground = src.levels.find((l) => l.elevation >= 0);
  const plan = ground ? src.floors[ground.id] : undefined;
  if (!plan) return [];
  return regionRects(rasterize(plan.spaces), (v) => v !== OUTSIDE).map(([a, b, c, d]) => [
    ...xf.toWorld(a, b), ...xf.toWorld(c, b), ...xf.toWorld(c, d), ...xf.toWorld(a, d),
  ]);
}

const NO_SEATS: Seat[] = [];
/** Furniture and stair-flight colliders of every loaded interior: they block the player but not the camera's spring arm. */
export const cameraTransparentHandles: ReadonlySet<number> & { add(h: number): unknown; delete(h: number): boolean } = new Set<number>();

export interface HandBuiltOptions {
  facadeStyle?: FacadeStyle;
  /**
   * Generated interiors inside an OSM shell: no exterior walls, roofs or signs of their own (the
   * campus extrusion with its entrance gap is the shell).
   */
  interiorOnly?: boolean;
  /** Closed to visitors: only the outside is built, its windows opaque and its doors shut. */
  closed?: boolean;
  /** Meshes built elsewhere (the interior worker) instead of on this thread. */
  meshes?: BuildingMeshes;
  /** Materials and furniture kit shared by all generated interiors. */
  shared?: { imats: InteriorMaterials; kit: FurnitureKit };
  /** World rings of the footprint: with them, the player's level comes from height alone (no plan grids). */
  footprints?: Ring[];
}

export function createHandBuiltBuilding(
  src: BuildingSource,
  scene: Scene,
  physics: RAPIER.World,
  renderer: WebGLRenderer,
  campus: CampusMaterials,
  sceneTracker: ResourceTracker,
  options: HandBuiltOptions = {},
): HandBuiltBuilding {
  const { facadeStyle = DEFAULT_CAMPUS_STYLE, interiorOnly = false, closed = false } = options;
  const xf = createPlanTransform(src);
  const built: BuildingMeshes = options.meshes ?? buildBuildingMeshes(src);
  const meshes: BuildingMeshes = closed ? { ...built, levels: [], portals: [] } : built;
  const imats: InteriorMaterials = options.shared?.imats ?? createInteriorMaterials(renderer, sceneTracker, src.style?.interior);
  /** Plain light-grey exterior concrete (plans' highWindows walls, 管理一館 1F). */
  const exteriorConcrete = sceneTracker.material(new MeshStandardMaterial({ color: 0xb9b8b2, roughness: 0.92 }));
  /** Opaque, slightly reflective dark pane on the outside of highWindows (no view into the rooms). */
  const exteriorDarkGlass = sceneTracker.material(new MeshStandardMaterial({ color: 0x252b31, roughness: 0.18, metalness: 0.6 }));
  const basementFinish = src.id==='activity-centre' ? createActivityBasementMaterials(renderer,sceneTracker) : undefined;
  const [ox, oz] = xf.toWorld(0, 0);
  const rot = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), xf.rotY);
  const rapierRot = { x: rot.x, y: rot.y, z: rot.z, w: rot.w };

  const placeGroup = (name: string): Group => {
    const g = new Group();
    g.name = name;
    g.position.set(ox, 0, oz);
    g.rotation.y = xf.rotY;
    scene.add(g);
    return g;
  };

  const tiltQ = new Quaternion();
  const axisX = new Vector3(1, 0, 0), axisZ = new Vector3(0, 0, 1);
  const colliderSteps = function* (boxes: readonly ColliderBox[], into: RAPIER.Collider[]): Steps<void> {
    for (const [i, b] of boxes.entries()) {
      if (i % 16 === 15) yield;
      const [wx, wz] = xf.toWorld(b.c[0], b.c[2]);
      let r = rapierRot;
      if (b.tilt) {
        tiltQ.setFromAxisAngle(b.tilt.axis === 'x' ? axisX : axisZ, b.tilt.angle).premultiply(rot);
        r = { x: tiltQ.x, y: tiltQ.y, z: tiltQ.z, w: tiltQ.w };
      }
      into.push(
        physics.createCollider(
          RAPIER.ColliderDesc.cuboid(Math.max(0.01, b.h[0]), Math.max(0.01, b.h[1]), Math.max(0.01, b.h[2]))
            .setTranslation(wx, b.c[1], wz)
            .setRotation(r),
        ),
      );
    }
  };

  const addColliders = (boxes: readonly ColliderBox[], into: RAPIER.Collider[]): void => finishSteps(colliderSteps(boxes, into));

  const partSteps = function* (part: BuildingPart, group: Group, tracker: ResourceTracker, castShadow: boolean, glass: Material = imats.glass, finish: Pick<InteriorMaterials, 'paint' | 'floor'> = imats): Steps<void> {
    const entries: [MeshBuffers | null, Material][] = [
      [part.facade, campus.facade],
      [part.paint, finish.paint],
      [part.standardPaint, imats.paint],
      [part.standardFloor, imats.floor],
      [part.roof, campus.roof],
      [part.floor, finish.floor],
      [part.ceiling, imats.ceiling],
      [part.glass, glass],
      [part.curtain, imats.curtain],
      [part.concrete, exteriorConcrete],
      [part.darkGlass, exteriorDarkGlass],
    ];
    if (part.facade) stampFacadeStyle(part.facade, facadeStyle);
    for (const [buf, mat] of entries) {
      if (!buf) continue;
      const mesh = new Mesh(tracker.geometry(toGeometry(buf)), mat);
      mesh.castShadow = castShadow && mat !== glass;
      mesh.receiveShadow = true;
      group.add(mesh);
      yield;
    }
  };

  // --- Exterior: always present (unless the campus shell stands in for it) --------------------
  const exteriorGroup = placeGroup(`${src.id}:exterior`);
  const exteriorColliders: RAPIER.Collider[] = [];
  // 管理學院: the outside windows read as tinted glass, not a clear view into the rooms behind.
  const outerGlass = closed ? exteriorDarkGlass : TINTED_WINDOWS.has(src.id)
    ? sceneTracker.material(new MeshStandardMaterial({ color: 0x3d4f5c, transparent: true, opacity: 0.86, roughness: 0.12, metalness: 0.55, side: DoubleSide })) // writes depth: the sky mirrored in the far windows must not show over the near ones
    : imats.glass;
  /**
   * Storeys whose rooms aren't drawn have nothing behind their windows, so you saw through the hollow building to the
   * panes and the sky on its far side (使用者：二樓建築物會透到天空). Their glass turns opaque until the storey is shown.
   */
  let paneLevels: Material[] | null = null;
  const solidGlass = sceneTracker.material(new MeshStandardMaterial({ color: 0x33424d, roughness: 0.12, metalness: 0.55, side: DoubleSide }));
  const splitGlass = (): void => {
    const pane = exteriorGroup.children.find((o): o is Mesh => o instanceof Mesh && o.material === outerGlass);
    const g = pane?.geometry, idx = g?.index, pos = g?.getAttribute('position');
    if (!pane || !g || !idx || !pos) return;
    const byLevel: number[][] = meshes.levels.map(() => []);
    for (let t = 0; t < idx.count; t += 3) {
      const tri = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
      const y = (pos.getY(tri[0]!) + pos.getY(tri[1]!) + pos.getY(tri[2]!)) / 3;
      let at = 0;
      meshes.levels.forEach((l, i) => { if (y >= l.base && l.base >= meshes.levels[at]!.base) at = i; });
      byLevel[at]!.push(...tri);
    }
    g.setIndex(byLevel.flat());
    let start = 0;
    byLevel.forEach((list, i) => { g.addGroup(start, list.length, i); start += list.length; });
    paneLevels = meshes.levels.map(() => solidGlass);
    pane.material = paneLevels;
  };
  if (!interiorOnly) {
    finishSteps(partSteps(meshes.exterior, exteriorGroup, sceneTracker, true, outerGlass));
    if (!closed && TINTED_WINDOWS.has(src.id)) splitGlass();
    addColliders(meshes.exterior.colliders, exteriorColliders);
  }
  // Closed: a dark glass panel in every doorway to the outside.
  if (closed && !interiorOnly) for (const level of src.levels) for (const o of src.floors[level.id]?.openings ?? []) {
    if (o.kind !== 'exit' && !o.automatic) continue;
    const dx = Math.abs(o.b[0] - o.a[0]), dz = Math.abs(o.b[1] - o.a[1]);
    const c: [number, number, number] = [(o.a[0] + o.b[0]) / 2, level.elevation + DOOR_H / 2, (o.a[1] + o.b[1]) / 2];
    const h: [number, number, number] = [Math.max(dx, WALL_T) / 2, DOOR_H / 2, Math.max(dz, WALL_T) / 2];
    const panel = new Mesh(sceneTracker.geometry(new BoxGeometry(h[0] * 2, h[1] * 2, h[2] * 2)), exteriorDarkGlass);
    panel.position.set(...c);
    exteriorGroup.add(panel);
    addColliders([{ c, h }], exteriorColliders);
  }
  for (const floor of interiorOnly ? [] : Object.values(src.floors)) {
    for (const sign of floor.signs) {
      if (sign.kind !== 'entrance') continue;
      const tex = paintEntranceSign(src.name.replace('暨專業大樓', ''), sceneTracker);
      const board = new Mesh(
        sceneTracker.geometry(new PlaneGeometry(7.2, 0.9)),
        sceneTracker.material(new MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.15, roughness: 0.6 })),
      );
      board.position.set(sign.at[0] + sign.facing[0] * 0.14, 3.6, sign.at[1] + sign.facing[1] * 0.14);
      board.rotation.y = Math.atan2(sign.facing[0], sign.facing[1]);
      exteriorGroup.add(board);
    }
  }

  // --- Interior: streamed, one group per level so floors away from the player can be hidden -------
  const kit = options.shared?.kit ?? createFurnitureKit(sceneTracker);
  // Classroom doors, numbered across all levels; open / closed survives interior reloads.
  const swingIndex = new Map<object, number>();
  const swingDoors = meshes.levels.flatMap((lvl) => lvl.doors.filter((d) => d.kind === 'swing'));
  swingDoors.forEach((d, i) => swingIndex.set(d, i));
  const doorOpen: boolean[] = swingDoors.map(() => false);
  interface LoadedInterior {
    root: Group;
    levels: { id: string; base: number; group: Group }[];
    tracker: ResourceTracker;
    colliders: RAPIER.Collider[];
    instanced: InstancedMesh[];
    swings: SwingDoor[];
    mirrors: { mesh: Reflector; x: number; y: number; base: number }[];
    /** Colliders the camera passes through: furniture, stair ramps, guards and landings (tight shafts). */
    seeThrough: Set<RAPIER.Collider>;
  }
  /** A hinged classroom door: one or two leaves turning about their hinge posts. */
  interface SwingDoor {
    /** Index into doorOpen / the `:door:` interactables. */
    index: number;
    collider: RAPIER.Collider;
    x: number;
    y: number;
    base: number;
    leaves: { pivot: Group; closed: number; sign: number }[];
    open: number;
  }
  let interior: LoadedInterior | null = null;
  /** The interior being built over the coming frames; `interior` once it is all there. */
  let loading: { it: LoadedInterior; job: FrameJob } | null = null;

  const loadInterior = (): void => {
    const root = placeGroup(`${src.id}:interior`);
    root.removeFromParent(); // shown when it is finished
    const it: LoadedInterior = { root, levels: [], tracker: new ResourceTracker(physics), colliders: [], instanced: [], swings: [], mirrors: [], seeThrough: new Set() };
    loading = { it, job: frameWork.add(buildInterior(it)) };
  };

  const buildInterior = function* (it: LoadedInterior): Steps<void> {
    const { root, tracker, colliders, instanced, swings, mirrors } = it;
    const seeThrough = (c: RAPIER.Collider): void => { it.seeThrough.add(c); cameraTransparentHandles.add(c.handle); };
    const darkLeaf = tracker.material(new MeshStandardMaterial({ color: 0x4a4038, roughness: 0.55, metalness: 0.3 }));
    const whiteLeaf = tracker.material(new MeshStandardMaterial({ color: 0xf3f5f5, roughness: 0.6 }));
    const steelHandle = tracker.material(new MeshStandardMaterial({ color: 0xb4b9bd, roughness: 0.3, metalness: 0.8 }));
    const frameMat = tracker.material(new MeshStandardMaterial({ color: 0x2b2f2c, roughness: 0.5, metalness: 0.3 }));

    const stairsGroup = new Group();
    stairsGroup.name = 'stairs';
    yield* partSteps(meshes.stairs, stairsGroup, tracker, false);
    const stairsFrom = colliders.length;
    yield* colliderSteps(meshes.stairs.colliders, colliders);
    for (let i = stairsFrom; i < colliders.length; i++) seeThrough(colliders[i]!);
    root.add(stairsGroup);

    for (const lvl of meshes.levels) {
      const group = new Group();
      group.name = `level ${lvl.id}`;
      yield* partSteps(lvl.part, group, tracker, false, imats.glass, lvl.id === 'B1' ? basementFinish : imats);
      yield* colliderSteps(lvl.part.colliders, colliders);
      const before = colliders.length;
      yield* colliderSteps(lvl.furnitureColliders, colliders);
      lvl.furnitureColliders.forEach(({ h }, i) => {
        // The activity centre also stores corridor partitions in its custom fixture list.
        const partition = src.id === 'activity-centre' && h[1] >= 1 && Math.min(h[0], h[2]) <= .15;
        // Behind a pillar up to the ceiling the camera would see nothing but the pillar.
        const pillar = h[1] >= 1.2 && Math.min(h[0], h[2]) >= 0.15;
        if (!partition && !pillar) seeThrough(colliders[before + i]!);
      });

      // Door leaves: closed doors (stairs not yet open) and elevator doors.
      for (const d of lvl.doors) {
        yield;
        const len = d.to - d.from;
        if (d.kind === 'swing') {
          // Leaves along the wall from each hinge; they turn toward the room side.
          const ux = d.axis === 'h' ? 1 : 0, uy = 1 - ux;
          const nx = d.axis === 'h' ? 0 : d.room ?? 1, ny = d.axis === 'h' ? d.room ?? 1 : 0;
          const hinge = (t: number): [number, number] => (d.axis === 'h' ? [t, d.at] : [d.at, t]);
          const parts: [number, number, number][] = d.pair || d.doubleLeaf ? [[d.from, 1, len / 2], [d.to, -1, len / 2]] : [[d.from, 1, len]]; // classroom doors are single leaves
          const cx = d.axis === 'h' ? (d.from + d.to) / 2 : d.at, cy = d.axis === 'h' ? d.at : (d.from + d.to) / 2;
          const [wx, wz] = xf.toWorld(cx, cy);
          // Closed, the leaf blocks the doorway.
          const collider = physics.createCollider(RAPIER.ColliderDesc.cuboid(d.axis === 'h' ? len / 2 : 0.06, 1.15, d.axis === 'h' ? 0.06 : len / 2)
            .setTranslation(wx, d.base + 1.15, wz).setRotation(rapierRot));
          colliders.push(collider);
          if (!d.locked) markNavPassable(collider);
          seeThrough(collider);
          const index = swingIndex.get(d)!;
          const door: SwingDoor = { index, collider, x: cx, y: cy, base: d.base, leaves: [], open: 0 };
          for (const [t, dir, w] of parts) {
            const dx = ux * dir, dy = uy * dir;
            const pivot = new Group();
            const [hx, hy] = hinge(t);
            pivot.position.set(hx, d.base, hy);
            const closed = Math.atan2(-dy, dx); // local +x along the closed leaf
            pivot.rotation.y = closed;
            // Nearly the wall's thickness, so the closed leaf sits flush in its lined reveal (使用者 2026-12-07).
            const leafH = DOOR_H - 0.02;
            const clear = d.leaf === 'glass';
            const depth = d.pair || clear ? 0.02 : d.leaf ? 0.06 : WALL_T - 0.04; // a pair is one thin sheet of glass in a slim frame
            const leaf = new Mesh(tracker.geometry(new BoxGeometry(w - (d.leaf === 'dark' ? 0.006 : 0.03), leafH, depth).translate(w / 2, leafH / 2, 0)), d.glazed || clear ? imats.glass : d.leaf === 'dark' ? darkLeaf : d.leaf ? whiteLeaf : imats.door);
            leaf.castShadow = !d.pair && !clear;
            const handle = new Mesh(tracker.geometry(clear ? new BoxGeometry(0.03, 1.1, 0.12).translate(w - 0.1, 1.15, 0) : new BoxGeometry(0.08, 0.12, d.pair || d.leaf ? 0.18 : WALL_T + 0.1).translate(w - 0.12, 1.0, 0)), clear ? steelHandle : frameMat);
            if (d.glazed) {
              for (const [x, y, width, height] of [[0.04, leafH / 2, 0.07, leafH], [w - 0.04, leafH / 2, 0.07, leafH],
                [w / 2, 0.045, w, 0.09], [w / 2, leafH - 0.045, w, 0.09], [w / 2, 0.89, w, 0.065]]) {
                const rail = new Mesh(tracker.geometry(new BoxGeometry(width!, height!, d.pair ? 0.05 : WALL_T - 0.02)), frameMat);
                rail.position.set(x!, y!, 0);
                pivot.add(rail);
              }
            }
            pivot.add(leaf, handle);
            group.add(pivot);
            door.leaves.push({ pivot, closed, sign: Math.sign(dy * nx - dx * ny) || 1 });
          }
          swings.push(door);
          continue;
        }
        // Fills the whole opening: as tall as it (the wall above starts at DOOR_H) and as thick as the wall — walls are two
        // faces with no end caps, so a thin leaf left a 10 cm slot over it and the hollow jambs showing beside it
        // (使用者 2026-12-03：宿舍戶廳大門沒有銜接好、還是有縫).
        const leaf = new Mesh(tracker.geometry(new BoxGeometry(d.axis === 'h' ? len : WALL_T, DOOR_H, d.axis === 'h' ? WALL_T : len)), d.kind === 'elevator' ? imats.elevatorDoor : imats.door);
        const mid = (d.from + d.to) / 2;
        leaf.position.set(d.axis === 'h' ? mid : d.at, d.base + DOOR_H / 2, d.axis === 'h' ? d.at : mid);
        group.add(leaf);
      }
      yield;
      const plates = buildPlates(lvl.plates, tracker);
      if (plates) group.add(plates);
      for (const im of instanceFurniture(lvl.furniture, kit)) {
        group.add(im);
        instanced.push(im);
        yield;
      }

      // Full-length wall mirrors: a live reflection (rendered only while the player is close).
      for (const f of src.floors[lvl.id]?.fixtures ?? []) {
        if (f.kind !== 'mirror') continue;
        const mh = f.height ?? 2.05;
        const ratio = f.width / mh;
        const mirror = new Reflector(new PlaneGeometry(f.width, mh), {
          textureWidth: Math.round(Math.min(2048, 512 * ratio)), textureHeight: 512, color: 0xc4ccd0, clipBias: 0.003,
        });
        const off = WALL_T / 2 + 0.03;
        mirror.position.set(f.at[0] + f.facing[0] * off, lvl.base + 0.12 + mh / 2, f.at[1] + f.facing[1] * off);
        mirror.rotation.y = Math.atan2(f.facing[0], f.facing[1]);
        mirror.visible = false;
        group.add(mirror);
        mirrors.push({ mesh: mirror, x: f.at[0], y: f.at[1], base: lvl.base });
      }

      // Cafeteria stalls: back panel, counter, name board.
      for (const st of src.floors[lvl.id]?.stalls ?? []) {
        yield;
        const stall = buildStall(st, tracker, frameMat);
        stall.position.set(st.at[0], lvl.base, st.at[1]);
        stall.rotation.y = Math.atan2(st.facing[0], st.facing[1]);
        group.add(stall);
        addColliders([stallBox(st, lvl.base)], colliders);
        seeThrough(colliders[colliders.length - 1]!);
      }

      // Free-standing directory boards.
      const floor = src.floors[lvl.id];
      const dirs = floor?.signs.filter((sg) => sg.kind === 'directory') ?? [];
      if (dirs.length) {
        yield;
        const tex = paintDirectory(src, lvl.id, tracker);
        const faceMat = tracker.material(new MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.2, roughness: 0.6 }));
        for (const sign of dirs) {
          const board = new Group();
          const frame = new Mesh(tracker.geometry(new BoxGeometry(1.3, 2.15, 0.08)), frameMat);
          frame.position.y = 1.4;
          const face = new Mesh(tracker.geometry(new PlaneGeometry(1.2, 2.0)), faceMat);
          face.position.set(0, 1.4, 0.045);
          const foot = new Mesh(tracker.geometry(new BoxGeometry(0.6, 0.3, 0.4)), frameMat);
          foot.position.y = 0.15;
          board.add(frame, face, foot);
          board.position.set(sign.at[0], lvl.base, sign.at[1]);
          board.rotation.y = Math.atan2(sign.facing[0], sign.facing[1]);
          group.add(board);
          const [wx, wz] = xf.toWorld(sign.at[0], sign.at[1]);
          colliders.push(physics.createCollider(RAPIER.ColliderDesc.cuboid(0.65, 1.2, 0.25).setTranslation(wx, lvl.base + 1.2, wz).setRotation(rapierRot)));
        }
      }
      root.add(group);
      it.levels.push({ id: lvl.id, base: lvl.base, group });
    }
    yield* warmUp(renderer, root, (o) => o instanceof Reflector);
    scene.add(root);
    interior = it;
    loading = null;
  };

  /** Gone from view at once; what it holds is let go over the coming frames. */
  const unloadInterior = (): void => {
    const it = interior ?? loading?.it;
    if (!it) return;
    loading?.job.cancel();
    it.root.removeFromParent();
    interior = loading = null;
    frameWork.add(releaseInterior(it));
  };
  const releaseInterior = function* (it: LoadedInterior): Steps<void> {
    for (const [i, c] of it.colliders.entries()) {
      if (it.seeThrough.has(c)) cameraTransparentHandles.delete(c.handle);
      physics.removeCollider(c, false);
      if (i % 8 === 7) yield;
    }
    for (const im of it.instanced) { im.dispose(); yield; } // each goes through every geometry three.js knows
    for (const m of it.mirrors) m.mesh.dispose();
    yield* it.tracker.disposeSteps();
  };

  /** Plan-space box round every storey's rooms. */
  const planBox: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const f of Object.values(src.floors)) for (const s of f.spaces) for (const [a, b, c, d] of s.rects) {
    planBox[0] = Math.min(planBox[0], a); planBox[1] = Math.min(planBox[1], b);
    planBox[2] = Math.max(planBox[2], c); planBox[3] = Math.max(planBox[3], d);
  }
  const atDoorstep = (p: { x: number; z: number }): boolean => {
    const [x, y] = xf.toPlan(p.x, p.z);
    return x > planBox[0] - INTERIOR_NOW && x < planBox[2] + INTERIOR_NOW && y > planBox[1] - INTERIOR_NOW && y < planBox[3] + INTERIOR_NOW;
  };

  /**
   * Inside: show the player's floor and its neighbours (voids look one floor up / down).
   * Outside: only the ground floor and basement (seen through doors and the stairwell).
   */
  const rings = options.footprints;
  const levelGrids = rings ? [] : meshes.levels.map((l) => ({ id: l.id, base: l.base, grid: rasterize(src.floors[l.id]!.spaces) }));
  // Stairwells open from storey to storey (Space.openShaft): near one you can see two floors up or down, so those stay drawn
  // (from 1F the sky showed at the top of 管一樓梯 B).
  const shafts = Object.values(src.floors).flatMap((f) => f.spaces.filter((s) => s.openShaft).flatMap((s) => s.rects))
    .map(([a, b, c, d]) => xf.toWorld((a + c) / 2, (b + d) / 2));
  const groundBase = Math.max(0, meshes.levels.find((l) => l.base >= 0)?.base ?? 0);
  const updateVisibility = (px: number, py: number, pz: number): void => {
    if (!interior) return;
    let current = -1;
    if (rings) {
      if (rings.some((r) => pointInRing(px, pz, r))) meshes.levels.forEach((l, i) => { if (py + 0.8 >= l.base) current = i; });
    } else {
      const [x, y] = xf.toPlan(px, pz);
      levelGrids.forEach((l, i) => {
        if (py + 0.8 >= l.base && cellOf(l.grid, x, y) !== OUTSIDE) current = i;
      });
    }
    // Outside the footprint but up in the air (the 2F sky bridge, a raised walkway): the floor at your height.
    if (current < 0 && py > 1.5) meshes.levels.forEach((l, i) => { if (py + 0.8 >= l.base) current = i; });
    const reach = shafts.some(([x, z]) => Math.hypot(px - x, pz - z) < 14) ? 2 : 1;
    interior.levels.forEach((l, i) => {
      l.group.visible = current < 0 ? l.base <= groundBase : Math.abs(i - current) <= reach;
    });
  };

  // --- Classroom doors swing open as the player comes near; mirrors render only close by ------------
  let lastDoorTime = performance.now();
  const animateDoors = (px: number, py: number, pz: number): void => {
    const now = performance.now(), dt = Math.min(0.1, (now - lastDoorTime) / 1000);
    lastDoorTime = now;
    if (!interior) return;
    const [x, y] = xf.toPlan(px, pz);
    for (const d of interior.swings) {
      const want = doorOpen[d.index] ?? false;
      const target = want ? 1 : 0;
      d.collider.setEnabled(!want && d.open < 0.05); // passable as soon as it starts to open
      if (d.open === target) continue;
      d.open = Math.max(0, Math.min(1, d.open + (target > d.open ? 1 : -1) * SWING_SPEED * dt));
      const e = d.open * d.open * (3 - 2 * d.open); // ease in and out
      for (const leaf of d.leaves) leaf.pivot.rotation.y = leaf.closed + leaf.sign * SWING_ANGLE * e;
    }
    for (const m of interior.mirrors) m.mesh.visible = Math.abs(py - m.base) < 2.5 && Math.hypot(x - m.x, y - m.y) < MIRROR_RANGE;
  };

  // --- Interactables -------------------------------------------------------------------------------
  const interactables: Interactable[] = [];
  for (const [levelId, floor] of Object.entries(src.floors)) {
    if (!floor.elevator) continue;
    const [x, z] = xf.toWorld(floor.elevator.landing[0], floor.elevator.landing[1]);
    const y = src.levels.find((l) => l.id === levelId)?.elevation ?? 0;
    interactables.push({ id: `${src.id}:elevator:${levelId}`, prompt: '按 E 搭乘電梯', x, y, z, radius: ELEVATOR_REACH });
  }

  const doorInteractables = swingDoors.map((d, i) => {
    const [x, z] = d.axis === 'h' ? xf.toWorld((d.from + d.to) / 2, d.at) : xf.toWorld(d.at, (d.from + d.to) / 2);
    const it: Interactable = { id: `${src.id}:door:${i}`, prompt: d.locked ? '按 E 開門（實驗室）' : '按 E 開門', x, y: d.base, z, radius: DOOR_REACH };
    interactables.push(it);
    return it;
  });

  meshes.portals.forEach((pt, i) => {
    const [x, z] = xf.toWorld(pt.at[0], pt.at[2]);
    interactables.push({ id: `${src.id}:stairs:${i}`, prompt: `按 E ${pt.up ? '上樓' : '下樓'}到 ${pt.level}`, x, y: pt.at[1], z, radius: 1.5 });
    // The same doorway, also from under the flights (no further: not through the wall beside them).
    for (const [px, py] of pt.also ?? []) { const [ax, az] = xf.toWorld(px, py); interactables.push({ id: `${src.id}:stairs:${i}`, prompt: `按 E ${pt.up ? '上樓' : '下樓'}到 ${pt.level}`, x: ax, y: pt.at[1], z: az, radius: 1 }); }
  });

  for (const [levelId, floor] of Object.entries(src.floors)) {
    const y = src.levels.find((l) => l.id === levelId)?.elevation ?? 0;
    (floor.stalls ?? []).forEach((st, i) => {
      if (!st.menu) return;
      const [x, z] = xf.toWorld(st.at[0] + st.facing[0] * 2.4, st.at[1] + st.facing[1] * 2.4);
      interactables.push({ id: `${src.id}:stall:${levelId}:${i}`, prompt: `按 E 買${st.name}`, x, y, z, radius: 2.4 });
    });
  }

  for (const [levelId, floor] of Object.entries(src.floors)) {
    const y = src.levels.find((l) => l.id === levelId)?.elevation ?? 0;
    (floor.fixtures ?? []).forEach((f, i) => {
      if (f.kind !== 'vending') return;
      const [x, z] = xf.toWorld(f.at[0] + f.facing[0] * 1.4, f.at[1] + f.facing[1] * 1.4);
      interactables.push({ id: `${src.id}:vending:${levelId}:${i}`, prompt: '按 E 用販賣機買飲料', x, y, z, radius: 1.3 });
    });
  }

  // Chairs (not taken by a student figure) and beds: lower bunk, loft top, single beds.
  const seats: Seat[] = [];
  for (const lvl of meshes.levels) {
    for (const it of lvl.furniture) {
      const [x, z] = xf.toWorld(it.x, it.z);
      const sp = src.floors[lvl.id]?.spaces.find((q) => q.rects.some(([a, b, c, d]) => it.x >= a && it.x <= c && it.z >= b && it.z <= d));
      const room = sp?.code ?? sp?.id ?? '';
      if (it.kind === 'chair' && !it.taken) {
        seats.push({ kind: 'chair', x, y: it.y + 0.42, z, base: it.y, yaw: planFacingOf(-Math.sin(it.ry), -Math.cos(it.ry)), building: src.name, room });
      } else if (it.kind === 'bunk' || it.kind === 'loft' || it.kind === 'bed') {
        const top = it.kind === 'bunk' ? 0.44 : it.kind === 'loft' ? 1.7 : 0.46;
        seats.push({ kind: 'bed', x, y: it.y + top, z, base: it.y, yaw: planFacingOf(Math.sin(it.ry), Math.cos(it.ry)), building: src.name, room });
      }
    }
  }
  function planFacingOf(dx: number, dy: number): number {
    const [x1, z1] = xf.toWorld(dx, dy);
    const [x0, z0] = xf.toWorld(0, 0);
    return Math.atan2(x1 - x0, z1 - z0);
  }

  const footprintRings: Ring[] = meshes.footprint.map(([a, b, c, d]) => [
    ...xf.toWorld(a, b), ...xf.toWorld(c, b), ...xf.toWorld(c, d), ...xf.toWorld(a, d),
  ]);
  const [cx, cz] = xf.toWorld(src.transform.planCentroid[0], src.transform.planCentroid[1]);
  const basementPlan = src.undergroundLevel && !closed ? src.floors[src.undergroundLevel] : undefined;
  const basementGrid = basementPlan ? rasterize(basementPlan.spaces) : null;

  return {
    source: src,
    get seats() { return interior ? seats : NO_SEATS; },
    footprintRings,
    interactables,
    stairPortals: meshes.portals,
    toggleDoor(i, gate) {
      if (i < 0 || i >= doorOpen.length) return null;
      if (swingDoors[i]!.locked) return '實驗室上鎖了，非相關人員不可進入';
      const refused = !doorOpen[i] && gate && !swingDoors[i]!.pair ? gate(swingDoors[i]!.roomId) : null; // corridor glass doors aren't a room
      if (refused) return refused;
      doorOpen[i] = !doorOpen[i];
      doorInteractables[i]!.prompt = doorOpen[i] ? '按 E 關門' : '按 E 開門';
      return null;
    },
    planToWorld: xf.toWorld,
    worldToPlan: xf.toPlan,
    navLevels: meshes.levels.map((l) => ({ id: l.id, base: l.base })),
    navSolids(level) {
      const lvl = meshes.levels.find((l) => l.id === level);
      if (!lvl) return [];
      const locked: ColliderBox[] = lvl.doors.filter((q) => q.kind !== 'swing' || q.locked).map((q) => {
        const mid = (q.from + q.to) / 2, half = (q.to - q.from) / 2;
        return q.axis === 'h' ? { c: [mid, q.base + 1.15, q.at], h: [half, 1.15, 0.06] } : { c: [q.at, q.base + 1.15, mid], h: [0.06, 1.15, half] };
      });
      const stalls: ColliderBox[] = (src.floors[level]?.stalls ?? []).map((st) => stallBox(st, lvl.base));
      return [...meshes.exterior.colliders, ...meshes.stairs.colliders, ...lvl.part.colliders, ...lvl.furnitureColliders, ...locked, ...stalls].map((b) => {
        const t = b.tilt, co = t ? Math.cos(t.angle) : 1, si = t ? Math.sin(t.angle) : 0;
        return boxSolid(b.h, (x, y, z) => {
          const [lx, ly, lz] = !t ? [x, y, z] : t.axis === 'x' ? [x, y * co - z * si, y * si + z * co] : [x * co - y * si, x * si + y * co, z];
          const [wx, wz] = xf.toWorld(b.c[0] + lx, b.c[2] + lz);
          return [wx, b.c[1] + ly, wz];
        }, !t);
      });
    },
    interiorMaterials: imats,
    groundHoles: buildingGroundHoles(src),
    basementBox: basementGrid && ((): [number, number, number, number] => {
      const { x0, y0, w, h } = basementGrid, x1 = x0 + w * 0.1, y1 = y0 + h * 0.1;
      const at = [xf.toWorld(x0, y0), xf.toWorld(x1, y0), xf.toWorld(x1, y1), xf.toWorld(x0, y1)];
      const xs = at.map((p) => p[0]), zs = at.map((p) => p[1]);
      return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
    })(),
    isOverBasement(x, z) {
      if (!basementGrid) return false;
      const [px, py] = xf.toPlan(x, z);
      const col = Math.floor((px - basementGrid.x0) / 0.1), row = Math.floor((py - basementGrid.y0) / 0.1);
      if (col < 0 || row < 0 || col >= basementGrid.w || row >= basementGrid.h) return false;
      return basementGrid.ids[row * basementGrid.w + col] !== OUTSIDE;
    },
    planFacing(dir) {
      const [x1, z1] = xf.toWorld(dir[0], dir[1]);
      const [x0, z0] = xf.toWorld(0, 0);
      return Math.atan2(x1 - x0, z1 - z0);
    },
    update(px, py, pz, alt) {
      const d = Math.min(Math.hypot(px - cx, pz - cz), alt ? Math.hypot(alt.x - cx, alt.z - cz) : Infinity);
      if (closed) return;
      if (!interior && !loading && d < INTERIOR_LOAD) loadInterior();
      else if ((interior || loading) && d > INTERIOR_UNLOAD) unloadInterior();
      if (loading && (atDoorstep({ x: px, z: pz }) || (alt && atDoorstep(alt)))) loading.job.finish();
      updateVisibility(px, py, pz);
      if (paneLevels) for (let i = 0; i < paneLevels.length; i++) paneLevels[i] = interior?.levels[i]?.group.visible ? outerGlass : solidGlass;
      animateDoors(px, py, pz);
    },
    interiorLoaded: () => interior !== null,
    dispose() {
      unloadInterior();
      for (const c of exteriorColliders) physics.removeCollider(c, false);
      exteriorGroup.removeFromParent();
    },
  };
}


function cellOf(g: { x0: number; y0: number; w: number; h: number; ids: Int16Array }, x: number, y: number): number {
  const col = Math.floor((x - g.x0) / 0.1), row = Math.floor((y - g.y0) / 0.1);
  if (col < 0 || row < 0 || col >= g.w || row >= g.h) return OUTSIDE;
  return g.ids[row * g.w + col]!;
}
