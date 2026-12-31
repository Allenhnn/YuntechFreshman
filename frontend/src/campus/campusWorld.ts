import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
  type Material,
  PlaneGeometry,
  PMREMGenerator,
  type WebGLRenderTarget,
  Path,
  Quaternion,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Vector3,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as Comlink from 'comlink';
import { RAPIER } from '../physics/physics';
import { LIGHT_VIEW, VIEW } from '../core/phoneView';
import type { ResourceTracker } from '../core/resources';
import type { ShadowQuality } from '../state/settings';
import skyVert from '../shaders/sky.vert.glsl';
import skyFrag from '../shaders/sky.frag.glsl';
import { createCampusMaterials, type CampusMaterials } from './campusMaterials';
import { CHUNK_SIZE, chunkKey, chunkOf, type CampusData, type ChunkBuild, type MeshBuffers, type Ring } from './campusTypes';
import type { CampusWorkerApi } from './campusWorker';
import { DEFAULT_CAMPUS_STYLE, DEFAULT_TOWN_STYLE, type FacadeData } from './facadeTypes';
import { markNavSkip } from '../game/navGrid';
import type { Entrance } from './entrances';

/** Visual streaming radius (m, to the nearest point of a chunk) and unload hysteresis. */
const LOAD_RADIUS = LIGHT_VIEW ? 340 : 600;
const UNLOAD_RADIUS = LIGHT_VIEW ? 460 : 760;
/** Building colliders only exist near the player. */
const PHYSICS_RADIUS = 60;
const PHYSICS_RELEASE = 120;
const MAX_IN_FLIGHT = 2;
/** Beyond this, chunk trees switch to a 20-triangle canopy, hide trunks and stop casting shadows. */
const TREE_LOD_DISTANCE = LIGHT_VIEW ? 60 : 220;
/** Beyond this, facade details (balconies, sunshades, rooftop clutter) are hidden: sub-pixel at that range. */
const DETAIL_LOD_DISTANCE = LIGHT_VIEW ? 120 : 260;

const SHADOW_EXTENT = 40;
const SHADOW_SIZE: Readonly<Record<Exclude<ShadowQuality, 'off'>, number>> = { low: 1024, high: 2048 };
const SUN_OFFSET = new Vector3(110, 170, 80);
const SKY_HORIZON = new Color(0xdbe9f2);

export interface CampusWorld {
  readonly data: CampusData;
  readonly materials: CampusMaterials;
  /** The grade-level ground collider (hand-built basements tell physics to ignore it). */
  readonly groundCollider: RAPIER.Collider;
  /** Inside the campus boundary (OSM relation); the player may not leave it. */
  insideCampus(x: number, z: number): boolean;
  /** Distance (m) to the campus boundary line. */
  distanceToBoundary(x: number, z: number): number;
  /** Invisible boundary walls: the camera spring arm should ignore them. */
  isBoundaryCollider(handle: number): boolean;
  /** Nearest point at least `margin` m inside the campus (unchanged if already that far inside). */
  clampInsideCampus(x: number, z: number, margin?: number): { x: number; z: number };
  /** Streams chunks around the player; call every frame. */
  update(x: number, z: number): void;
  /** Resolves once every chunk within the load radius of (x, z) is built. */
/** Collision meshes of the chunks loaded now (shells, steps, terraces), for navigation. */
  /** `trunks`: the chunk's trees, each x, z, radius, height. */
  groundMeshes(): { key: string; vertices: Float32Array; indices: Uint32Array; trunks: [number, number, number, number][] }[];
    loadAround(x: number, z: number, onProgress?: (fraction: number) => void): Promise<void>;
  followShadow(x: number, z: number): void;
  setShadowQuality(quality: ShadowQuality): void;
  /** Day/night: sky, sun or moon, ambient light, fog, lit windows. Returns night 0 (day) … 1 (night). */
  setTimeOfDay(minuteOfDay: number): number;
  stats(): { chunks: number; colliders: number };
  dispose(): void;
}

export interface CampusWorldOptions {
  /** Extra no-tree zones (world rings), e.g. hand-built building footprints. */
  treeExclusions?: readonly Ring[];
  /** Rings cut out of the visual ground plane (looking down into basements). */
  groundHoles?: readonly Ring[];
  /** Facade styles and photo atlases (public/data/facades.json). */
  facades?: FacadeData;
  /** Shell door gaps from the traced floor plans, by OSM id. */
  entrances?: Record<string, Entrance[]>;
}

interface ChunkRecord {
  cx: number;
  cz: number;
  state: 'loading' | 'ready';
  cancelled: boolean;
  group: Group | null;
  release: (() => void) | null;
  trees: { trunks: InstancedMesh; canopies: InstancedMesh; matrices: Float32Array; colors: Float32Array; far: InstancedMesh | null; x: number; z: number } | null;
  treesFar: boolean;
  details: Mesh | null;
  colliderData: ChunkBuild['collider'];
  collider: RAPIER.Collider | null;
}

export function createCampusWorld(
  scene: Scene,
  physics: RAPIER.World,
  renderer: WebGLRenderer,
  data: CampusData,
  tracker: ResourceTracker,
  options: CampusWorldOptions = {},
): CampusWorld {
  const { treeExclusions = [], groundHoles = [], facades, entrances = {} } = options;
  const root = new Group();
  root.name = 'campus';
  scene.add(root);
  const mats = createCampusMaterials(renderer, tracker);

  // --- Sky, fog, image-based ambient ----------------------------------------------------------
  const sky = new Mesh(
    tracker.geometry(new SphereGeometry(1, 32, 16)),
    tracker.material(
      new ShaderMaterial({
        vertexShader: skyVert,
        fragmentShader: skyFrag,
        side: BackSide,
        depthWrite: false,
        uniforms: {
          uZenith: { value: new Color(0x5a98d8) },
          uHorizon: { value: SKY_HORIZON.clone() },
          uGround: { value: new Color(0xa9b8a0) },
          uSunDir: { value: SUN_OFFSET.clone().normalize() },
          uNight: { value: 0 },
          uMoonDir: { value: new Vector3(-0.4, 0.6, -0.5).normalize() },
        },
      }),
    ),
  );
  sky.scale.setScalar(VIEW.sky);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  sky.onBeforeRender = (_r, _s, camera) => sky.position.copy(camera.position);
  root.add(sky);
  scene.fog = new Fog(SKY_HORIZON, VIEW.hazeFrom, VIEW.hazeTo);

  const makeEnvironment = (): WebGLRenderTarget => {
    const pmrem = new PMREMGenerator(renderer);
    const target = pmrem.fromScene(new RoomEnvironment(), 0.04);
    pmrem.dispose();
    scene.environment = target.texture;
    return target;
  };
  let envTarget = makeEnvironment();
  // A phone may take the GPU away while the game is in the background: this light was drawn on it, so draw it again.
  const relight = (): void => { envTarget = makeEnvironment(); };
  renderer.domElement.addEventListener('webglcontextrestored', relight);
  scene.environmentIntensity = 0.35;

  const hemi = new HemisphereLight(0xdcecff, 0x6f7a58, 0.9);
  root.add(hemi);
  const sun = new DirectionalLight(0xfff1dc, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_SIZE.high, SHADOW_SIZE.high);
  Object.assign(sun.shadow.camera, { left: -SHADOW_EXTENT, right: SHADOW_EXTENT, top: SHADOW_EXTENT, bottom: -SHADOW_EXTENT, near: 10, far: 420 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  root.add(sun, sun.target);
  const lightOffset = SUN_OFFSET.clone();
  let lastMinute = -1;
  let lastNight = 0;

  // --- Ground: one large plane (UVs in 4 m tiles), plus static collision ----------------------
  const span = 4000;
  const groundMat = mats.ground.clone();
  groundMat.map = mats.ground.map?.clone() ?? null;
  let groundGeo: BufferGeometry;
  if (groundHoles.length) {
    // Shape in (x, -z) so rotateX(-90°) maps it back onto the XZ plane; UVs are metres → 4 m tiles.
    const shape = new Shape();
    shape.moveTo(-span / 2, -span / 2).lineTo(span / 2, -span / 2).lineTo(span / 2, span / 2).lineTo(-span / 2, span / 2).closePath();
    for (const ring of groundHoles) {
      const hole = new Path();
      for (let i = 0; i < ring.length; i += 2) {
        if (i === 0) hole.moveTo(ring[i]!, -ring[i + 1]!);
        else hole.lineTo(ring[i]!, -ring[i + 1]!);
      }
      hole.closePath();
      shape.holes.push(hole);
    }
    groundGeo = tracker.geometry(new ShapeGeometry(shape).rotateX(-Math.PI / 2));
    if (groundMat.map) groundMat.map.repeat.set(0.25, 0.25);
  } else {
    groundGeo = tracker.geometry(new PlaneGeometry(span, span).rotateX(-Math.PI / 2));
    if (groundMat.map) groundMat.map.repeat.set(span / 4, span / 4);
  }
  tracker.material(groundMat);
  const ground = new Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  root.add(ground);

  const { minX, minZ, maxX, maxZ } = data.bounds;
  const pad = 120;
  const cxm = (minX + maxX) / 2, czm = (minZ + maxZ) / 2;
  const hx = (maxX - minX) / 2 + pad, hz = (maxZ - minZ) / 2 + pad;
  // Flat heightfield, not one huge cuboid: a km-scale cuboid loses enough precision in Rapier's
  // character-controller queries to let the capsule sink ~0.2 m. It also leaves a slot for real DEM heights.
  const cells = 64;
  const groundCollider = tracker.collider(
    physics.createCollider(
      RAPIER.ColliderDesc.heightfield(cells, cells, new Float32Array((cells + 1) * (cells + 1)), { x: hx * 2 + 20, y: 1, z: hz * 2 + 20 })
        .setTranslation(cxm, 0, czm),
    ),
  );
  for (const [x, z, sx, sz] of [[cxm - hx, czm, 0.5, hz], [cxm + hx, czm, 0.5, hz], [cxm, czm - hz, hx, 0.5], [cxm, czm + hz, hx, 0.5]] as const) {
    tracker.collider(physics.createCollider(RAPIER.ColliderDesc.cuboid(sx, 30, sz).setTranslation(x, 30, z)));
  }

  // --- Campus boundary: invisible walls along the OSM campus outline ------------------------
  const boundary = data.boundary;
  const boundaryHandles = new Set<number>();
  const segment = (i: number): [number, number, number, number] => {
    const n = boundary.length / 2, j = (i + 1) % n;
    return [boundary[i * 2]!, boundary[i * 2 + 1]!, boundary[j * 2]!, boundary[j * 2 + 1]!];
  };
  for (let i = 0; i < boundary.length / 2; i++) {
    const [ax, az, bx, bz] = segment(i);
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.01) continue;
    // Box along the segment, overlapping its neighbours a little so corners have no gaps.
    const yaw = -Math.atan2(bz - az, bx - ax);
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
    const c = tracker.collider(
      physics.createCollider(
        RAPIER.ColliderDesc.cuboid(len / 2 + 0.3, 25, 0.25)
          .setTranslation((ax + bx) / 2, 20, (az + bz) / 2)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
      ),
    );
    boundaryHandles.add(c.handle);
  }
  const insideCampus = (x: number, z: number): boolean => {
    let inside = false;
    for (let i = 0, n = boundary.length / 2, j = n - 1; i < n; j = i++) {
      const xi = boundary[i * 2]!, zi = boundary[i * 2 + 1]!, xj = boundary[j * 2]!, zj = boundary[j * 2 + 1]!;
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  };
  /** Nearest point on the boundary and the inward normal there. */
  const nearestOnBoundary = (x: number, z: number): { d: number; px: number; pz: number; nx: number; nz: number } => {
    let best = { d: Infinity, px: x, pz: z, nx: 0, nz: 0 };
    for (let i = 0; i < boundary.length / 2; i++) {
      const [ax, az, bx, bz] = segment(i);
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const px = ax + dx * t, pz = az + dz * t;
      const d = Math.hypot(x - px, z - pz);
      // The boundary ring is CCW in x/z, so (-dz, dx) points into the campus.
      const l = Math.sqrt(l2);
      if (d < best.d) best = { d, px, pz, nx: -dz / l, nz: dx / l };
    }
    return best;
  };

  // --- Shared tree geometry --------------------------------------------------------------------
  const { trunk: trunkSrc, canopy: canopySrc } = campusTreeGeometry();
  const trunkGeo = tracker.geometry(trunkSrc);
  const canopyGeo = tracker.geometry(canopySrc);
  const canopyFarGeo = tracker.geometry(new IcosahedronGeometry(2.1, 0).scale(1, 0.85, 1).translate(0, 4.1, 0));

  // --- Worker ----------------------------------------------------------------------------------
  const worker = new Worker(new URL('./campusWorker.ts', import.meta.url), { type: 'module' });
  const remote = Comlink.wrap<CampusWorkerApi>(worker);
  const initDone = remote.init(data, [...treeExclusions], facades ?? { styles: [DEFAULT_CAMPUS_STYLE, DEFAULT_TOWN_STYLE], building: {}, photos: {} }, entrances);

  // --- Photo facade atlases: one material per atlas, shared by chunks and released with the last one.
  const ktx2 = new KTX2Loader().detectSupport(renderer);
  const atlases = new Map<string, { material: MeshStandardMaterial; users: number }>();
  const acquireAtlas = (url: string): MeshStandardMaterial => {
    const hit = atlases.get(url);
    if (hit) {
      hit.users++;
      return hit.material;
    }
    // Untextured until the KTX2 arrives; the facade tint keeps it from flashing white.
    const material = new MeshStandardMaterial({ color: 0xd8d2c6, roughness: 0.8, metalness: 0, side: DoubleSide });
    atlases.set(url, { material, users: 1 });
    ktx2.loadAsync(`${import.meta.env.BASE_URL}${url}`).then(
      (tex) => {
        const entry = atlases.get(url);
        if (!entry || entry.material !== material) {
          tex.dispose();
          return;
        }
        tex.colorSpace = SRGBColorSpace;
        tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        material.map = tex;
        material.color.set(0xffffff);
        material.needsUpdate = true;
      },
      (err: unknown) => console.warn(`[campus] facade atlas ${url} failed`, err),
    );
    return material;
  };
  const releaseAtlas = (url: string): void => {
    const entry = atlases.get(url);
    if (!entry || --entry.users > 0) return;
    entry.material.map?.dispose();
    entry.material.dispose();
    atlases.delete(url);
  };

  const chunks = new Map<string, ChunkRecord>();
  const queue: { cx: number; cz: number; d: number }[] = [];
  let inFlight = 0;
  /** Finished builds waiting to be put into the scene. */
  const built: { rec: ChunkRecord; build: ChunkBuild }[] = [];
  let disposed = false;
  const rangeX = [chunkOf(minX), chunkOf(maxX)] as const;
  const rangeZ = [chunkOf(minZ), chunkOf(maxZ)] as const;

  const rectDist = (cx: number, cz: number, x: number, z: number): number => {
    const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
    const dx = Math.max(x0 - x, 0, x - (x0 + CHUNK_SIZE));
    const dz = Math.max(z0 - z, 0, z - (z0 + CHUNK_SIZE));
    return Math.hypot(dx, dz);
  };

  const pump = (): void => {
    queue.sort((a, b) => a.d - b.d);
    while (inFlight < MAX_IN_FLIGHT && queue.length) {
      const job = queue.shift()!;
      const rec = chunks.get(chunkKey(job.cx, job.cz));
      if (!rec || rec.cancelled) continue;
      inFlight++;
      void initDone
        .then(() => remote.build(job.cx, job.cz))
        .then((build) => {
          inFlight--;
          if (disposed) return;
          built.push({ rec, build });
          pump();
        })
        .catch((err: unknown) => {
          inFlight--;
          chunks.delete(chunkKey(job.cx, job.cz));
          console.error('[campus] chunk build failed', err);
        });
    }
  };

  const applyBuild = (rec: ChunkRecord, b: ChunkBuild): void => {
    const group = new Group();
    group.name = `chunk ${rec.cx},${rec.cz}`;
    const geos: BufferGeometry[] = [];
    const instanced: InstancedMesh[] = [];
    const add = (buf: MeshBuffers | null, mat: Material, cast: boolean): Mesh | null => {
      if (!buf) return null;
      const geo = toGeometry(buf);
      geos.push(geo);
      const mesh = new Mesh(geo, mat);
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    add(b.facade, mats.facade, true);
    const usedAtlases = b.photoWalls.map((p) => p.atlas);
    for (const p of b.photoWalls) add(p.mesh, acquireAtlas(p.atlas), true);
    add(b.roof, mats.roof, true);
    rec.details = add(b.details, mats.details, true);
    add(b.fields, mats.field, false);
    add(b.roads, mats.road, false);
    add(b.walkways, mats.walkway, false);
    add(b.glass, mats.glass, false);
    add(b.marks, mats.marking, false);

    if (b.trees) {
      const count = b.trees.matrices.length / 16;
      const matrices = new InstancedBufferAttribute(b.trees.matrices, 16); // one buffer for both: they stand in the same places
      const trunks = new InstancedMesh(trunkGeo, mats.trunk, 0);
      const canopies = new InstancedMesh(canopyGeo, mats.canopy, 0);
      trunks.count = canopies.count = count;
      trunks.instanceMatrix = canopies.instanceMatrix = matrices;
      canopies.instanceColor = new InstancedBufferAttribute(b.trees.colors, 3);
      for (const mesh of [trunks, canopies]) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        group.add(mesh);
        instanced.push(mesh);
      }
      // Phones: only the trees close by get the detailed crown; `far` holds the rest of the chunk's (`sortTrees`).
      let far: InstancedMesh | null = null;
      if (LIGHT_VIEW) {
        canopies.instanceMatrix = new InstancedBufferAttribute(b.trees.matrices.slice(), 16);
        canopies.instanceColor = new InstancedBufferAttribute(b.trees.colors.slice(), 3);
        far = new InstancedMesh(canopyFarGeo, mats.canopy, 0);
        far.instanceMatrix = new InstancedBufferAttribute(b.trees.matrices.slice(), 16);
        far.instanceColor = new InstancedBufferAttribute(b.trees.colors.slice(), 3);
        far.boundingSphere = canopies.boundingSphere;
        far.receiveShadow = true;
        far.visible = false;
        group.add(far);
        instanced.push(far);
      }
      rec.trees = { trunks, canopies, matrices: b.trees.matrices, colors: b.trees.colors, far, x: Infinity, z: Infinity };
      rec.treesFar = false;
    }

    root.add(group);
    rec.group = group;
    rec.colliderData = b.collider;
    rec.state = 'ready';
    rec.release = () => {
      group.removeFromParent();
      for (const g of geos) g.dispose();
      for (const im of instanced) im.dispose(); // shared trunk/canopy geometry stays alive
      for (const url of usedAtlases) releaseAtlas(url);
    };
  };

  /** Phones: shares a near chunk's trees out between the detailed crowns and the simple ones, as you walk. */
  const sortTrees = (t: NonNullable<ChunkRecord['trees']>, x: number, z: number): void => {
    if (!t.far || Math.hypot(x - t.x, z - t.z) < 6) return;
    t.x = x; t.z = z;
    const sets = [t.canopies, t.far];
    const n = [0, 0];
    for (let i = 0; i < t.matrices.length / 16; i++) {
      const to = Math.hypot(t.matrices[i * 16 + 12]! - x, t.matrices[i * 16 + 14]! - z) < TREE_LOD_DISTANCE ? 0 : 1;
      const k = n[to]!++;
      (sets[to]!.instanceMatrix.array as Float32Array).set(t.matrices.subarray(i * 16, i * 16 + 16), k * 16);
      (sets[to]!.instanceColor!.array as Float32Array).set(t.colors.subarray(i * 3, i * 3 + 3), k * 3);
    }
    sets.forEach((mesh, to) => {
      mesh.count = n[to]!;
      mesh.visible = n[to]! > 0;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
    });
  };

  // --- Tree trunks -------------------------------------------------------------------------------
  // Thousands of trees, but only the few beside you can be bumped into: a handful of posts that move along with you.
  // (You used to walk, ride and look right through the trunks.)
  const TRUNK_RADIUS = 0.22, TRUNK_HEIGHT = 3.2, TRUNK_REACH = 11, TRUNK_POSTS = 16;
  const trunksOf = (rec: ChunkRecord): [number, number, number, number][] => {
    const m = rec.trees?.matrices, out: [number, number, number, number][] = [];
    if (m) for (let i = 0; i < m.length; i += 16) { const s = Math.hypot(m[i]!, m[i + 2]!); out.push([m[i + 12]!, m[i + 14]!, TRUNK_RADIUS * s, TRUNK_HEIGHT * m[i + 5]!]); }
    return out;
  };
  const posts = Array.from({ length: TRUNK_POSTS }, () => {
    const c = physics.createCollider(RAPIER.ColliderDesc.cylinder(TRUNK_HEIGHT / 2, TRUNK_RADIUS));
    c.setEnabled(false);
    markNavSkip(c);
    return tracker.collider(c);
  });
  let postX = Infinity, postZ = Infinity, postChunks = -1;
  const placePosts = (x: number, z: number): void => {
    let ready = 0;
    for (const rec of chunks.values()) if (rec.trees) ready++;
    if (ready === postChunks && Math.hypot(x - postX, z - postZ) < 1.5) return;
    postX = x; postZ = z; postChunks = ready;
    const near: { d: number; m: Float32Array; i: number }[] = [];
    for (const rec of chunks.values()) {
      if (!rec.trees || rectDist(rec.cx, rec.cz, x, z) > TRUNK_REACH) continue;
      const m = rec.trees.matrices;
      for (let i = 0; i < m.length; i += 16) { const d = Math.hypot(m[i + 12]! - x, m[i + 14]! - z); if (d < TRUNK_REACH) near.push({ d, m, i }); }
    }
    near.sort((a, b) => a.d - b.d);
    posts.forEach((c, k) => {
      const t = near[k];
      if (c.isEnabled() !== !!t) c.setEnabled(!!t);
      if (!t) return;
      const s = Math.hypot(t.m[t.i]!, t.m[t.i + 2]!), h = TRUNK_HEIGHT * t.m[t.i + 5]!;
      c.setRadius(TRUNK_RADIUS * s);
      c.setHalfHeight(h / 2);
      c.setTranslation({ x: t.m[t.i + 12]!, y: t.m[t.i + 13]! + h / 2, z: t.m[t.i + 14]! });
    });
  };

  const dropCollider = (rec: ChunkRecord): void => {
    if (rec.collider) {
      physics.removeCollider(rec.collider, false);
      rec.collider = null;
    }
  };

  /** Puts finished chunks into the scene: one per frame, so several arriving together don't share a frame; `all` behind a loading screen. */
  const applyBuilt = (all: boolean): void => {
    while (built.length) {
      const { rec, build } = built.shift()!;
      if (rec.cancelled) { chunks.delete(chunkKey(rec.cx, rec.cz)); continue; }
      applyBuild(rec, build);
      if (!all) return;
    }
  };

  const update = (x: number, z: number, all = false): void => {
    applyBuilt(all);
    let collided = false;
    for (let cx = Math.max(rangeX[0], chunkOf(x - LOAD_RADIUS)); cx <= Math.min(rangeX[1], chunkOf(x + LOAD_RADIUS)); cx++) {
      for (let cz = Math.max(rangeZ[0], chunkOf(z - LOAD_RADIUS)); cz <= Math.min(rangeZ[1], chunkOf(z + LOAD_RADIUS)); cz++) {
        const d = rectDist(cx, cz, x, z);
        const key = chunkKey(cx, cz);
        const rec = chunks.get(key);
        if (d > LOAD_RADIUS) continue;
        if (!rec) {
          chunks.set(key, { cx, cz, state: 'loading', cancelled: false, group: null, release: null, trees: null, treesFar: false, details: null, colliderData: null, collider: null });
          queue.push({ cx, cz, d });
        } else if (rec.cancelled) {
          rec.cancelled = false; // came back into range while its build was still in flight
        }
      }
    }
    for (const [key, rec] of chunks) {
      const d = rectDist(rec.cx, rec.cz, x, z);
      if (d > UNLOAD_RADIUS) {
        dropCollider(rec);
        if (rec.state === 'ready') {
          rec.release?.();
          chunks.delete(key);
        } else {
          rec.cancelled = true;
        }
        continue;
      }
      if (rec.details) rec.details.visible = d < DETAIL_LOD_DISTANCE;
      if (rec.trees && (d > TREE_LOD_DISTANCE) !== rec.treesFar) {
        rec.treesFar = d > TREE_LOD_DISTANCE;
        rec.trees.canopies.geometry = rec.treesFar ? canopyFarGeo : canopyGeo;
        rec.trees.canopies.castShadow = !rec.treesFar;
        rec.trees.trunks.visible = !rec.treesFar;
        if (rec.trees.far && rec.treesFar) { // the whole chunk is far: one set of simple crowns
          const { canopies, far, matrices, colors } = rec.trees;
          (canopies.instanceMatrix.array as Float32Array).set(matrices);
          (canopies.instanceColor!.array as Float32Array).set(colors);
          canopies.instanceMatrix.needsUpdate = canopies.instanceColor!.needsUpdate = true;
          canopies.count = matrices.length / 16;
          canopies.visible = true;
          far.visible = false;
          rec.trees.x = Infinity;
        }
      }
      if (rec.trees && !rec.treesFar) sortTrees(rec.trees, x, z);
      if (rec.state !== 'ready' || !rec.colliderData) continue;
      // One collision mesh per frame as well, but never wait for the ground you are on.
      if (!rec.collider && d < PHYSICS_RADIUS && (all || !collided || d < 15)) {
        collided = true;
        rec.collider = physics.createCollider(RAPIER.ColliderDesc.trimesh(rec.colliderData.vertices, rec.colliderData.indices));
      } else if (rec.collider && d > PHYSICS_RELEASE) {
        dropCollider(rec);
      }
    }
    if (queue.length) pump();
    placePosts(x, z);
  };

  const snapStep = (): number => (2 * SHADOW_EXTENT) / sun.shadow.mapSize.x;

  return {
    data,
    materials: mats,
    groundCollider,
    insideCampus,
    distanceToBoundary: (x, z) => nearestOnBoundary(x, z).d,
    isBoundaryCollider: (handle) => boundaryHandles.has(handle),
    clampInsideCampus(x, z, margin = 3) {
      const b = nearestOnBoundary(x, z);
      if (insideCampus(x, z) && b.d >= margin) return { x, z };
      return { x: b.px + b.nx * margin, z: b.pz + b.nz * margin };
    },
    update: (x, z) => update(x, z),
    groundMeshes: () => [...chunks].flatMap(([key, rec]) => (rec.state === 'ready' && rec.colliderData ? [{ key, vertices: rec.colliderData.vertices, indices: rec.colliderData.indices, trunks: trunksOf(rec) }] : [])),
    loadAround(x, z, onProgress) {
      update(x, z, true);
      const total = Math.max(1, [...chunks.values()].length);
      return new Promise((resolve) => {
        const check = (): void => {
          update(x, z, true);
          const loading = [...chunks.values()].filter((c) => c.state !== 'ready').length;
          onProgress?.(1 - loading / total);
          if (loading === 0) resolve();
          else setTimeout(check, 30);
        };
        check();
      });
    },
    followShadow(x, z) {
      const s = snapStep();
      const sx = Math.round(x / s) * s;
      const sz = Math.round(z / s) * s;
      sun.target.position.set(sx, 0, sz);
      sun.position.set(sx + lightOffset.x, lightOffset.y, sz + lightOffset.z);
    },
    setTimeOfDay(minute) {
      const key = Math.round(minute);
      if (key === lastMinute) return lastNight;
      lastMinute = key;
      const t = ((minute % 1440) + 1440) % 1440 / 60; // hours
      // Sun: rises 06:00 in the east, sets 18:00 in the west.
      const a = ((t - 6) / 12) * Math.PI;
      const elev = Math.sin(a);
      const sunDir = new Vector3(Math.cos(a) * 0.8, elev, 0.35).normalize();
      const moonDir = new Vector3(-Math.cos(a) * 0.7, Math.max(0.25, -elev), -0.4).normalize();
      // 0 day … 1 night, with dusk / dawn in between.
      const night = Math.min(1, Math.max(0, (0.08 - elev) / 0.3));
      const dusk = Math.max(0, 1 - Math.abs(elev - 0.02) / 0.22) * (1 - night * 0.6);
      const mixC = (day: number, eve: number, nite: number): Color =>
        new Color(day).lerp(new Color(eve), dusk).lerp(new Color(nite), night);
      const u = (sky.material as ShaderMaterial).uniforms;
      u.uZenith!.value.copy(mixC(0x5a98d8, 0x45589a, 0x0a1430));
      const horizon = mixC(0xdbe9f2, 0xf3a874, 0x1a2747);
      u.uHorizon!.value.copy(horizon);
      u.uGround!.value.copy(mixC(0xa9b8a0, 0x8a7a70, 0x161d1a));
      (u.uSunDir!.value as Vector3).copy(sunDir);
      (u.uMoonDir!.value as Vector3).copy(moonDir);
      u.uNight!.value = night;
      (scene.fog as Fog).color.copy(horizon);
      // The shadow-casting light follows the sun by day and the moon by night.
      const fromSun = elev > -0.05;
      lightOffset.copy(fromSun ? sunDir : moonDir).multiplyScalar(220);
      lightOffset.y = Math.max(lightOffset.y, 60);
      sun.color.copy(fromSun ? mixC(0xfff1dc, 0xffb070, 0xffb070) : new Color(0xb4c4ec));
      sun.intensity = fromSun ? 2.6 * (1 - dusk * 0.45) * Math.min(1, Math.max(0.15, elev * 3 + 0.3)) : 0.45;
      hemi.color.copy(mixC(0xdcecff, 0xf0c7a8, 0x6a7898));
      hemi.groundColor.copy(mixC(0x6f7a58, 0x6a5848, 0x1c2228));
      hemi.intensity = 0.9 - night * 0.3;
      scene.environmentIntensity = 0.35 - night * 0.18;
      // Lit classroom windows after dark.
      mats.glass.emissive.setHex(0xffd49a);
      mats.glass.emissiveIntensity = night * 0.85;
      lastNight = night;
      return night;
    },
    setShadowQuality(quality) {
      sun.castShadow = quality !== 'off';
      if (quality === 'off') return;
      const px = SHADOW_SIZE[quality];
      if (sun.shadow.mapSize.x === px) return;
      sun.shadow.mapSize.set(px, px);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    },
    stats() {
      let colliders = 0;
      for (const c of chunks.values()) if (c.collider) colliders++;
      return { chunks: chunks.size, colliders };
    },
    dispose() {
      disposed = true;
      for (const rec of chunks.values()) {
        dropCollider(rec);
        rec.release?.();
      }
      chunks.clear();
      remote[Comlink.releaseProxy]();
      worker.terminate();
      ktx2.dispose();
      renderer.domElement.removeEventListener('webglcontextrestored', relight);
      envTarget.dispose();
      scene.environment = null;
      root.removeFromParent();
    },
  };
}

export function toGeometry(b: MeshBuffers): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(b.position, 3));
  g.setAttribute('normal', new BufferAttribute(b.normal, 3));
  g.setAttribute('uv', new BufferAttribute(b.uv, 2));
  if (b.color) g.setAttribute('color', new BufferAttribute(b.color, 3));
  for (const e of b.extra ?? []) g.setAttribute(e.name, new BufferAttribute(e.array, e.size));
  g.setIndex(new BufferAttribute(b.index, 1));
  g.computeBoundingSphere();
  return g;
}

/** The campus tree (ground at y = 0): trunk and canopy, for anything that plants its own (dorm plaza pits). */
export function campusTreeGeometry(): { trunk: BufferGeometry; canopy: BufferGeometry } {
  return { trunk: new CylinderGeometry(0.16, 0.28, 3.2, 7).translate(0, 1.6, 0), canopy: buildCanopyGeometry() };
}

/** Clustered, slightly lumpy canopy so instanced trees don't read as perfect spheres. */
function buildCanopyGeometry(): BufferGeometry {
  const blobs: [number, number, number, number][] = [
    [0, 4.4, 0, 1.9],
    [1.1, 3.8, 0.4, 1.4],
    [-1.0, 3.9, -0.5, 1.5],
    [0.2, 3.6, -1.1, 1.3],
  ];
  const parts = blobs.map(([x, y, z, r]) => {
    // Detail 1 (80 tris per blob, ~320 per tree): thousands of instances stay well under budget.
    const g = new IcosahedronGeometry(r, 1);
    const pos = g.attributes.position!;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
      const n = 1 + 0.12 * Math.sin(vx * 3.1 + vz * 2.3) * Math.cos(vy * 2.7 + vx);
      pos.setXYZ(i, vx * n + x, vy * n * 0.85 + y, vz * n + z);
    }
    g.deleteAttribute('uv');
    return g;
  });
  const merged = mergeGeometries(parts) ?? new IcosahedronGeometry(2, 1);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  // Planar UVs for the leaf grain texture.
  const pos = merged.attributes.position!;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) * 0.5 + pos.getZ(i) * 0.25;
    uv[i * 2 + 1] = pos.getY(i) * 0.5;
  }
  merged.setAttribute('uv', new BufferAttribute(uv, 2));
  return merged;
}
