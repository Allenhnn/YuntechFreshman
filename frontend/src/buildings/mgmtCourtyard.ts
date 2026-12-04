import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  ClampToEdgeWrapping,
  DoubleSide,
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
  Vector3,
  type Material,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { CampusBuilding, Ring } from '../campus/campusTypes';
import type { BuildingSource } from './buildingTypes';
import type { HandBuiltBuilding } from './buildingWorld';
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
const PIT: readonly [number, number, number, number] = [7, -1, 38, 3]; // x0, y0, x1, y1: the moat
/** Edge of the brick plaza; lawns run from here to the moat. */
const BRICK_Y = -6;
/**
 * The crossing (photo of the east side): granite steps down from the brick plaza (`approach` steps)
 * to a landing at height `h` over the moat (to plan y `landing`), a red stair up through the plaza
 * wall (half-width `stair`), granite stairs down to the moat floor either side.
 */
const BR = { x: 23, half: 2.6, stair: 2.3, h: -0.9, landing: 1.0, approach: 5 };
/**
 * The raised deck the red stair climbs to (site photo: the stair rises a full flight above the brick
 * plaza): a strip behind the moat wall, UP above the street, from plan y 3.3 to DECK_Y1, over the
 * moat's length; the red stair cuts into it up to RED_TOP; two flights lead down its north edge.
 */
const UP = 1.5;
const DECK_Y1 = 11;
const RED_N = 14, RED_TREAD = 0.3;
const RED_TOP = BR.landing + RED_N * RED_TREAD;
const DOWN_N = 9, DOWN_TREAD = 0.3;
/** The deck's flight down its north edge to the plaza [x0, x1], and one down its west end [y0, y1]
 * (between the colonnade's columns). */
const DOWN_NORTH: readonly [number, number] = [20, 26];
const DOWN_WEST: readonly [number, number] = [4.6, 7.6];
const WEST_TREAD = 0.25;
/**
 * Semicircular sunken court west of the pavilion (空拍照 2026-12-04): centre (x, y), its flat side on
 * plan x = SUN.x facing the plaza, the round side bulging north; seating steps from r0 out to the rim
 * wall at r (outer face r + 0.3), floor at d.
 */
const SUN = { x: 3, y: 29, r: 6, d: -1.8, steps: 9, r0: 2 };
const SUN_R = SUN.r + 0.3;
/** No trees anywhere in the courtyard [x0, y0, x1, y1]. */
const COURT: readonly [number, number, number, number] = [-11, -15, 40.5, 42];
/**
 * The colonnade, its stair wing and the kiosk stand SX south of the courtyard's north edge (使用者
 * 2026-12-04), and the colonnade deck runs east over the amphitheatre and the brick plaza to 管理三館's
 * west wall at plan y WALK_END.
 */
const SX = 10.7;
const WALK_END = -30;
/** Footbridge from the colonnade deck's north edge to 管理三館's entrance block (街景 2026-12-04). */
const BRIDGE = { x0: -12.3, y0: 10.4, y1: 13.6, block: [-16.5, -12.3, 8, 16] as const };
const ARC_SEG = 24;

function inPit(px: number, py: number): boolean {
  if (px >= PIT[0] && px <= PIT[2] && py >= PIT[1] && py <= PIT[3]) return true;
  if (Math.abs(px - BR.x) <= BR.half + 0.3 && py >= BRICK_Y && py <= PIT[1]) return true; // the approach
  return px <= SUN.x && Math.hypot(px - SUN.x, py - SUN.y) <= SUN_R;
}

/** Point on the sunken court's round side: phi 0 = east end, π/2 = north, π = west end. */
function sunPt(r: number, phi: number): [number, number] {
  return [SUN.x - r * Math.sin(phi), SUN.y - r * Math.cos(phi)];
}

/** Plan outlines of the openings: the moat with the approach notch, and the sunken court. */
function pitOutlines(): [number, number][][] {
  const moat: [number, number][] = [[PIT[2], PIT[1]], [PIT[2], PIT[3]], [PIT[0], PIT[3]], [PIT[0], PIT[1]],
    [BR.x - BR.half - 0.3, PIT[1]], [BR.x - BR.half - 0.3, BRICK_Y], [BR.x + BR.half + 0.3, BRICK_Y], [BR.x + BR.half + 0.3, PIT[1]]];
  const sun = Array.from({ length: ARC_SEG * 2 + 1 }, (_, i) => sunPt(SUN_R, (i / (ARC_SEG * 2)) * Math.PI));
  return [moat, sun];
}

/** World-space opening for the campus ground, a point test for the ground collider, and the no-tree ring. */
export function courtPit(src: BuildingSource): { rings: Ring[]; contains(x: number, z: number): boolean; treeFree: Ring; walkwayFree: Ring; bridgeFree: Ring } {
  const xf = createPlanTransform(src);
  const [x0, y0, x1, y1] = COURT;
  return {
    rings: pitOutlines().map((o) => o.flatMap(([x, y]) => xf.toWorld(x, y))),
    contains(x, z) {
      const [px, py] = xf.toPlan(x, z);
      return inPit(px, py);
    },
    treeFree: [...xf.toWorld(x0, y0), ...xf.toWorld(x1, y0), ...xf.toWorld(x1, y1), ...xf.toWorld(x0, y1)],
    // The colonnade's run beyond the courtyard to 管理三館.
    walkwayFree: [-13 + SX, WALK_END - 1, -5.4 + SX, WALK_END - 1, -5.4 + SX, y0 + 1, -13 + SX, y0 + 1].reduce<number[]>(
      (out, v, i, a) => (i % 2 ? out : [...out, ...xf.toWorld(v, a[i + 1]!)]), []),
    // The footbridge to 管理三館 and its entrance block.
    bridgeFree: [BRIDGE.block[0] - 0.5, BRIDGE.block[2] - 1, -12 + SX, BRIDGE.block[2] - 1, -12 + SX, BRIDGE.block[3] + 1, BRIDGE.block[0] - 0.5, BRIDGE.block[3] + 1]
      .reduce<number[]>((out, v, i, a) => (i % 2 ? out : [...out, ...xf.toWorld(v, a[i + 1]!)]), []),
  };
}

/** 雲鄉 (the glazed study room at the colonnade's west end) as a map-only campus building: named on the map,
 *  searchable and shown in the area banner, never extruded (it is drawn by this file). */
export const YUNXIANG = '雲鄉';
export function yunxiangMark(src: BuildingSource): CampusBuilding {
  const xf = createPlanTransform(src);
  const K0 = -6.4 + SX, K1 = -0.5 + SX, Y0 = 15.5, Y1 = 22.3;
  const outer = ([[K0, Y0], [K1, Y0], [K1, Y1], [K0, Y1]] as const).flatMap(([x, y]) => xf.toWorld(x, y));
  let a = 0;
  for (let i = 0, n = outer.length / 2; i < n; i++) {
    const j = (i + 1) % n;
    a += outer[i * 2]! * outer[j * 2 + 1]! - outer[j * 2]! * outer[i * 2 + 1]!;
  }
  if (a < 0) { // keep the ring CCW in x/z like every other campus building
    const pts: number[] = [];
    for (let i = outer.length - 2; i >= 0; i -= 2) pts.push(outer[i]!, outer[i + 1]!);
    outer.splice(0, outer.length, ...pts);
  }
  return { id: -4101, name: YUNXIANG, outer, holes: [], height: 3, levels: 1, inCampus: true, replacedBy: 'mb', sealed: true };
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

export function createMgmtCourtyard(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, mb: HandBuiltBuilding): { dispose(): void } {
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
  const sunRim = (r: number, from = 0, to = Math.PI, n = ARC_SEG * 2): [number, number][] =>
    Array.from({ length: n + 1 }, (_, i) => sunPt(r, from + ((to - from) * i) / n));
  // Tiled plaza over the crook of the L (west of the garden), open over the sunken court.
  slab([[-10, 3], [40.4, 3], [40.4, 41.8], [-10, 41.8]], 0.03, tile, [sunRim(SUN_R)]);
  // Brick plaza: east of the garden up to the north-east corner.
  slab([[40.4, -14], [-9, -14], [-9, 3], [GX0_, 3], [GX0_, BRICK_Y], [40.4, BRICK_Y]], 0.03, brick);

  // --- Sunken garden: a moat along the plaza wall, crossed by the granite approach and red stair ----
  const GX0 = GX0_, GX1 = PIT[2];
  const BX0 = BR.x - BR.half, BX1 = BR.x + BR.half; // landing / approach
  const CH = 0.3; // cheek walls beside the approach
  box(concrete, GX0, GX1, D - 0.3, D, PIT[1], PIT[3], true); // floor
  slab([[GX0, PIT[1]], [GX1, PIT[1]], [GX1, 3], [GX0, 3]], D + 0.01, tile); // moat paving
  // West wall under the plaza (with parapet), open where the red stair climbs through.
  const SX0 = BR.x - BR.stair, SX1 = BR.x + BR.stair;
  box(concrete, GX0 - 0.3, SX0 - 0.3, D, UP + 0.95, 3, 3.3, true);
  box(concrete, SX1 + 0.3, GX1 + 0.3, D, UP + 0.95, 3, 3.3, true);
  // Undercroft: dark glazed bays in the wall on both sides of the stair.
  for (const x of [11.5, 15.5, 30.5, 34.5]) {
    const m = add(new BoxGeometry(3.2, 2.3, 0.02).translate(x, D + 1.25, 2.985), dark, false);
    m.receiveShadow = false;
    box(concrete, x - 1.75, x - 1.6, D, D + 2.55, 2.85, 3);
    box(concrete, x + 1.6, x + 1.75, D, D + 2.55, 2.85, 3);
    box(concrete, x - 1.75, x + 1.75, D + 2.4, D + 2.55, 2.85, 3);
    for (const dx of [-0.55, 0.55]) box(steel, x + dx - 0.03, x + dx + 0.03, D + 0.1, D + 2.4, 2.95, 2.99); // mullions
  }
  // South and north end walls, the east retaining wall (lawn above).
  box(concrete, GX1, GX1 + 0.3, D, 0.95, PIT[1] - 0.3, 3.3, true);
  box(concrete, GX0 - 0.3, GX0, D, 0.95, PIT[1] - 0.3, 3, true);
  box(concrete, GX0, BX0 - CH, D, 0.12, PIT[1] - 0.3, PIT[1], true);
  box(concrete, BX1 + CH, GX1, D, 0.12, PIT[1] - 0.3, PIT[1], true);
  // Lawns at brick level between the brick plaza and the moat, either side of the approach.
  for (const [x0, x1] of [[GX0, BX0 - CH], [BX1 + CH, GX1]] as const) {
    box(concrete, x0, x1, 0, 0.1, BRICK_Y, PIT[1] - 0.3);
    box(grass, x0 + 0.12, x1 - 0.12, 0.1, 0.12, BRICK_Y + 0.12, PIT[1] - 0.42);
  }
  // Steel railing along the lawn edge above the moat.
  for (const [x0, x1] of [[GX0, BX0 - CH], [BX1 + CH, GX1]] as const) {
    for (let x = x0 + 0.1; x <= x1 - 0.05; x += 1.5) box(steel, x - 0.025, x + 0.025, 0.12, 1.05, PIT[1] - 0.2, PIT[1] - 0.15);
    box(steel, x0 + 0.1, x1 - 0.1, 1.0, 1.05, PIT[1] - 0.21, PIT[1] - 0.14);
  }

  // Granite approach from the brick plaza: broad steps down to the landing over the moat.
  const steps = new Soup();
  const flat = (xa: number, xb: number, ya: number, yb: number, h: number): void => steps.quad([xa, h, ya], [xa, h, yb], [xb, h, yb], [xb, h, ya]);
  const riser = (xa: number, xb: number, y: number, h0: number, h1: number): void => steps.quad([xa, h0, y], [xb, h0, y], [xb, h1, y], [xa, h1, y]);
  const ARISE = -BR.h / BR.approach, ATREAD = (PIT[1] - BRICK_Y) / BR.approach;
  for (let i = 0; i < BR.approach; i++) {
    const ya = BRICK_Y + i * ATREAD, h = -(i + 1) * ARISE;
    box(granite, BX0, BX1, D, h, ya, ya + ATREAD, false);
    box(graniteEdge, BX0, BX1, h - 0.04, h + 0.003, ya, ya + 0.12);
    riser(BX0, BX1, ya, h + ARISE, h);
    flat(BX0, BX1, ya, ya + ATREAD, h);
  }
  for (const x of [BX0 - CH, BX1]) box(granite, x, x + CH, D, 0.16, BRICK_Y, PIT[1], true); // cheek walls
  // The landing: a granite deck on a solid pier, stairs down to the moat on both sides.
  const LY1 = BR.landing;
  box(concrete, BX0, BX1, D, BR.h - 0.12, PIT[1], LY1, true);
  box(granite, BX0, BX1, BR.h - 0.12, BR.h, PIT[1], LY1);
  box(graniteEdge, BX0, BX1, BR.h - 0.12, BR.h + 0.003, LY1 - 0.12, LY1);
  flat(BX0, BX1, PIT[1], LY1, BR.h);
  const SIDE = { y1: PIT[1] + 1.25, n: 13, tread: 0.32 };
  const srise = (BR.h - D) / SIDE.n;
  for (const dir of [-1, 1] as const) {
    const x0 = dir < 0 ? BX0 : BX1;
    for (let i = 0; i < SIDE.n; i++) {
      const xa = x0 + dir * i * SIDE.tread, xb = xa + dir * SIDE.tread, h = BR.h - (i + 1) * srise;
      box(granite, Math.min(xa, xb), Math.max(xa, xb), D, h, PIT[1], SIDE.y1);
      steps.quad([xa, h + srise, PIT[1]], [xa, h + srise, SIDE.y1], [xa, h, SIDE.y1], [xa, h, PIT[1]]);
      steps.quad([xa, h, PIT[1]], [xa, h, SIDE.y1], [xb, h, SIDE.y1], [xb, h, PIT[1]]);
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
  const DX0 = GX0 - 0.3, DX1 = GX1 + 0.3;
  for (const [x0, x1, y0] of [[DX0, SX0 - 0.3, 3.3], [SX1 + 0.3, DX1, 3.3], [SX0 - 0.3, SX1 + 0.3, RED_TOP]] as const) {
    box(concrete, x0, x1, 0, UP, y0, DECK_Y1, true);
  }
  slab([[DX0, 3.3], [SX0 - 0.3, 3.3], [SX0 - 0.3, RED_TOP], [SX1 + 0.3, RED_TOP], [SX1 + 0.3, 3.3], [DX1, 3.3], [DX1, DECK_Y1], [DX0, DECK_Y1]], UP + 0.02, tile);
  const dRise = UP / DOWN_N;
  {
    const [x0, x1] = DOWN_NORTH;
    for (let i = 0; i < DOWN_N; i++) {
      const ya = DECK_Y1 + i * DOWN_TREAD, h = UP - (i + 1) * dRise;
      box(granite, x0, x1, 0, h, ya, ya + DOWN_TREAD);
      box(graniteEdge, x0, x1, h - 0.04, h + 0.003, ya, ya + 0.1);
      steps.quad([x0, h + dRise, ya], [x1, h + dRise, ya], [x1, h, ya], [x0, h, ya]);
      steps.quad([x0, h, ya], [x0, h, ya + DOWN_TREAD], [x1, h, ya + DOWN_TREAD], [x1, h, ya]);
    }
  }
  {
    const [y0, y1] = DOWN_WEST;
    for (let i = 0; i < DOWN_N; i++) {
      const xb = DX0 - i * WEST_TREAD, xa = xb - WEST_TREAD, h = UP - (i + 1) * dRise;
      box(granite, xa, xb, 0, h, y0, y1);
      box(graniteEdge, xb - 0.1, xb, h - 0.04, h + 0.003, y0, y1);
      steps.quad([xb, h + dRise, y0], [xb, h + dRise, y1], [xb, h, y1], [xb, h, y0]);
      steps.quad([xa, h, y0], [xa, h, y1], [xb, h, y1], [xb, h, y0]);
    }
  }
  // Railing posts and top rail along the deck's open north edge and its west end, beside the flights.
  const edges: [number, number][] = [[DX0, DOWN_NORTH[0]], [DOWN_NORTH[1], DX1]];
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
  deckRail(DX0 + 0.1, 3.4, DX0 + 0.1, DOWN_WEST[0]);
  deckRail(DX0 + 0.1, DOWN_WEST[1], DX0 + 0.1, DECK_Y1 - 0.1);
  deckRail(DX1 - 0.1, 3.4, DX1 - 0.1, DECK_Y1 - 0.1);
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
    const x0 = dir < 0 ? BX0 : BX1, x1 = x0 + dir * SIDE.n * SIDE.tread;
    rail(x0, LY1 - 0.05, BR.h, x0, SIDE.y1, BR.h); // landing edge beyond the side stair
    rail(x0, SIDE.y1, BR.h, x1, SIDE.y1, D); // open side of the side stair
    solid(Math.min(x0, x1), Math.max(x0, x1), D, BR.h + 1, SIDE.y1, SIDE.y1 + 0.05);
    solid(x0 - 0.03, x0 + 0.03, BR.h, BR.h + 1, SIDE.y1, LY1);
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
  /** Sloping beam from (xa, ya, ha) to (xb, yb, hb), w × w. */
  const beam = (m: Material, xa: number, ya: number, ha: number, xb: number, yb: number, hb: number, w = 0.06): void => {
    const run = Math.hypot(xb - xa, yb - ya);
    add(new BoxGeometry(Math.hypot(run, hb - ha), w, w).rotateZ(Math.atan2(hb - ha, run)).rotateY(-Math.atan2(yb - ya, xb - xa))
      .translate((xa + xb) / 2, (ha + hb) / 2, (ya + yb) / 2), m);
  };

  // --- Sunken court west of the pavilion (空拍照 2026-12-04): seating steps round a small floor, its flat
  // side a planted retaining wall towards the plaza, a low rim wall round the curve (open at both ends,
  // where the top step meets the plaza) and a curved blue glass canopy over the walk outside the rim. ---
  const SN = ARC_SEG * 2, sdr = (SUN.r - SUN.r0) / SUN.steps, crise = -SUN.d / SUN.steps;
  const spt = (r: number, phi: number, h: number): number[] => { const [x, y] = sunPt(r, phi); return [x, h, y]; };
  const court = new Soup();
  for (let k = 0; k < SN; k++) {
    const p0 = (k / SN) * Math.PI, p1 = ((k + 1) / SN) * Math.PI;
    court.quad(spt(0, p0, SUN.d), spt(SUN.r0, p0, SUN.d), spt(SUN.r0, p1, SUN.d), spt(0, p1, SUN.d)); // floor
    for (let i = 0; i < SUN.steps; i++) {
      const ra = SUN.r0 + i * sdr, rb = ra + sdr, h = SUN.d + (i + 1) * crise;
      court.quad(spt(ra, p0, h - crise), spt(ra, p1, h - crise), spt(ra, p1, h), spt(ra, p0, h)); // riser
      court.quad(spt(ra, p0, h), spt(ra, p1, h), spt(rb, p1, h), spt(rb, p0, h)); // tread
    }
  }
  add(court.geometry(1), concrete);
  trimesh(court);
  for (let i = 1; i < SUN.steps; i += 2) { // lighter bench edges on every other tread
    const r = SUN.r0 + (i + 1) * sdr - 0.04, h = SUN.d + (i + 1) * crise + 0.005;
    const edge = new Soup();
    for (let k = 0; k < SN; k++) {
      const p0 = (k / SN) * Math.PI, p1 = ((k + 1) / SN) * Math.PI;
      edge.quad(spt(r - 0.14, p0, h), spt(r - 0.14, p1, h), spt(r, p1, h), spt(r, p0, h));
    }
    add(edge.geometry(1), tile, false);
  }
  // Flat side: retaining wall from the court floor with a long planter on the plaza side.
  const SY0_ = SUN.y - SUN_R, SY1_ = SUN.y + SUN_R;
  box(concrete, SUN.x, SUN.x + 0.3, SUN.d, 0.75, SY0_, SY1_, true);
  box(concrete, SUN.x + 0.3, SUN.x + 1.5, 0, 0.6, SY0_ + 1, SY1_ - 2.6, true); // clear of 二館's west-wing bay
  box(grass, SUN.x + 0.42, SUN.x + 1.38, 0.6, 0.62, SY0_ + 1.12, SY1_ - 2.72);
  // Rim wall round the curve; at the two entries it only comes up to the plaza.
  const ENTRY_E = 0.42, ENTRY_W = Math.PI - 0.32;
  for (let k = 0; k < SN; k++) {
    const p0 = (k / SN) * Math.PI, p1 = ((k + 1) / SN) * Math.PI, pm = (p0 + p1) / 2;
    const top = pm < ENTRY_E || pm > ENTRY_W ? 0.02 : 0.9;
    const [xa, ya] = sunPt(SUN.r + 0.15, p0), [xb, yb] = sunPt(SUN.r + 0.15, p1);
    seg(concrete, xa, ya, xb, yb, 0.3, SUN.d, top, true);
  }
  // The canopy: blue glass sloping out from posts on the rim, a steel rib at every post.
  const blueGlass = std({ color: 0x5aa6c8, roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.55, depthWrite: false });
  const C_IN = SUN.r + 0.15, C_OUT = SUN.r + 2.6, C_HI = 3.3, C_LO = 2.85, C0 = 0.62, C1 = Math.PI - 0.06, CN = 22;
  const canopy = new Soup();
  for (let k = 0; k <= CN; k++) {
    const p = C0 + ((C1 - C0) * k) / CN;
    const [xi, yi] = sunPt(C_IN, p), [xo, yo] = sunPt(C_OUT, p);
    if (k < CN) {
      const q = C0 + ((C1 - C0) * (k + 1)) / CN;
      canopy.quad(spt(C_IN, p, C_HI), spt(C_IN, q, C_HI), spt(C_OUT, q, C_LO), spt(C_OUT, p, C_LO));
      const [xi2, yi2] = sunPt(C_IN, q), [xo2, yo2] = sunPt(C_OUT, q);
      beam(steel, xi, yi, C_HI + 0.04, xi2, yi2, C_HI + 0.04, 0.1); // head beam on the posts
      beam(steel, xo, yo, C_LO, xo2, yo2, C_LO, 0.08); // gutter
    }
    beam(steel, xi, yi, C_HI, xo, yo, C_LO, 0.07); // rib
    if (k % 2 === 0) {
      const base = p < ENTRY_E || p > ENTRY_W ? 0 : 0.9;
      box(steel, xi - 0.06, xi + 0.06, base, C_HI, yi - 0.06, yi + 0.06);
      beam(steel, xi, yi, C_HI - 0.6, ...sunPt(C_IN + 0.9, p), C_HI - 0.05, 0.05); // knee brace
    }
  }
  add(canopy.geometry(1), blueGlass, false);

  // --- On the plaza (空拍照): a bigger emblem circle in a pale ring, a broad lawn along 二館's south wing,
  // a timber deck band beside it, a small lawn by the west wing, timber decks, planters -------------
  const disc = add(new CircleGeometry(8.5, 64).rotateX(-Math.PI / 2).translate(22, 0.05, 25), emblem, false);
  disc.renderOrder = 1;
  const ring = add(new RingGeometry(8.5, 9.8, 64).rotateX(-Math.PI / 2).translate(22, 0.045, 25), graniteEdge, false);
  ring.renderOrder = 1;
  for (const [x0, x1, y0, y1] of [[32.5, 40.2, DECK_Y1 + 0.6, 24], [14, 24, 37.5, 41.6]] as const) {
    box(concrete, x0, x1, 0, 0.12, y0, y1);
    box(grass, x0 + 0.15, x1 - 0.15, 0.12, 0.14, y0 + 0.15, y1 - 0.15);
  }
  for (const [x0, x1, y0, y1, h] of [[33, 40.2, 26, 36, 0.15], [26, 32, 36.5, 41, 0.3], [13, 16, 12.2, 15, 0.2]] as const) {
    box(wood, x0, x1, 0, h, y0, y1, true);
  }
  // Timber decks on the raised deck.
  for (const [x0, x1, y0, y1, h] of [[10.5, 15.5, 4.8, 8.8, 0.3], [15.5, 17.8, 4.8, 7.6, 0.18]] as const) {
    box(wood, x0, x1, UP, UP + h, y0, y1, true);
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

  // --- Drainage grates and a manhole on the brick plaza --------------------------------------------
  box(grating, GX0 + 0.3, GX1, 0.03, 0.045, BRICK_Y - 0.85, BRICK_Y - 0.3);
  for (const x of [14, 26]) box(grating, x, x + 1.2, 0.03, 0.045, -12.6, -11.4);
  add(new CircleGeometry(0.55, 24).rotateX(-Math.PI / 2).translate(20, 0.05, -10), grating, false);

  // --- West end of the colonnade (街景 2026-12-04): a glazed study room (雲鄉) under a blue-and-white striped
  // awning, and beside it a tall concrete stair block with the flight seen through a big opening and a
  // passage through to the colonnade at ground level. -----------------------------------------------
  const glass = std({ color: 0xbfd8e0, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.3, depthWrite: false });
  const frame = std({ color: 0x3d4145, roughness: 0.4, metalness: 0.6 });
  const stripes = (len: number): MeshStandardMaterial => {
    const t = canvasTex(tracker, 64, 8, (c) => {
      c.fillStyle = '#f4f4f0'; c.fillRect(0, 0, 64, 8);
      c.fillStyle = '#2e6fc2'; c.fillRect(0, 0, 32, 8);
    });
    t.repeat.set(len / 0.9, 1);
    return std({ map: t, roughness: 0.7 });
  };
  {
    // Kiosk.
    const K0 = -6.4 + SX, K1 = -0.8 + SX, KY0 = 15.5, KY1 = 22, KH = 3.0;
    box(concrete, K0, K0 + 0.25, 0, 4.4 - 0.7, KY0, KY1, true); // back wall, up to the colonnade's edge beam
    // Above the shop front a deep concrete frame up to the deck parapet, closed by a skylight of white
    // glass panels in a 4 × 5 grid (空拍照 2026-12-04).
    const RH = 4.4 + 0.9, GL = 4.4 + 0.5;
    box(concrete, K1, K1 + 0.3, 0, RH, KY0, KY1 + 0.3, true); // south wall, shared with the stair block
    box(concrete, K0 + 0.25, K1, KH, RH, KY1, KY1 + 0.3, true);
    box(concrete, K0, K0 + 0.25, 4.4 - 0.7, RH, 21 - 0.3, KY1 + 0.3, true); // past the colonnade's west end
    box(concrete, K0 + 0.25, K1, KH - 0.05, KH + 0.25, KY0, KY0 + 0.3);
    const skylight = std({ color: 0xf6f8f8, emissive: 0x8a9496, roughness: 0.25, transparent: true, opacity: 0.88 });
    box(skylight, K0 + 0.25, K1, GL - 0.02, GL, KY0 + 0.3, KY1);
    for (let i = 0; i <= 4; i++) { const x = K0 + 0.25 + ((K1 - K0 - 0.25) * i) / 4; box(concrete, x - 0.07, x + 0.07, GL - 0.12, GL + 0.06, KY0 + 0.3, KY1); }
    for (let i = 0; i <= 5; i++) { const y = KY0 + 0.3 + ((KY1 - KY0 - 0.3) * i) / 5; box(concrete, K0 + 0.25, K1, GL - 0.12, GL + 0.06, y - 0.07, y + 0.07); }
    solid(K0, K1 + 0.3, GL - 0.12, GL, KY0, KY1 + 0.3);
    // Glazed front facing west over the plaza, with a doorway in its middle bay: the two glass leaves slid
    // open behind the fixed panes (使用者 2026-12-04: 有門口可以進入；門口面向中庭西側).
    const BW = (K1 - K0 - 0.25) / 4, DX0 = K0 + 0.25 + 2 * BW, DX1 = DX0 + BW, DH = 2.2;
    box(glass, K0 + 0.25, DX0, 0, KH, KY1 - 0.02, KY1);
    box(glass, DX1, K1, 0, KH, KY1 - 0.02, KY1);
    box(glass, DX0, DX1, DH, KH, KY1 - 0.02, KY1); // transom over the door
    for (let x = K0 + 0.25; x <= K1 + 1e-6; x += BW) box(frame, x - 0.04, x + 0.04, 0, KH, KY1 - 0.05, KY1 + 0.03);
    box(frame, K0 + 0.25, DX0, 0.05, 0.11, KY1 - 0.05, KY1 + 0.03);
    box(frame, DX1, K1, 0.05, 0.11, KY1 - 0.05, KY1 + 0.03);
    box(frame, K0 + 0.25, K1, DH, DH + 0.06, KY1 - 0.05, KY1 + 0.03);
    for (const [x0, x1] of [[DX0 - BW / 2 - 0.02, DX0 + 0.02], [DX1 - 0.02, DX1 + BW / 2 + 0.02]] as const) { // open leaves
      box(glass, x0, x1, 0.02, DH - 0.02, KY1 - 0.12, KY1 - 0.1);
      box(frame, x0, x0 + 0.05, 0.02, DH - 0.02, KY1 - 0.13, KY1 - 0.09);
      box(frame, x1 - 0.05, x1, 0.02, DH - 0.02, KY1 - 0.13, KY1 - 0.09);
      box(steel, x0 + 0.08, x0 + 0.11, 0.9, 1.2, KY1 - 0.2, KY1 - 0.17); // pull handle
    }
    solid(K0 + 0.25, DX0, 0, KH, KY1 - 0.05, KY1 + 0.03);
    solid(DX1, K1, 0, KH, KY1 - 0.05, KY1 + 0.03);
    solid(DX0, DX1, DH, KH, KY1 - 0.05, KY1 + 0.03);
    // Sign on the frame over the door.
    const signTex = canvasTex(tracker, 512, 128, (c) => {
      c.fillStyle = '#f2f1ec'; c.fillRect(0, 0, 512, 128);
      c.fillStyle = '#23466e'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = 'bold 60px "PingFang TC","Noto Sans TC",sans-serif'; c.fillText('雲鄉', 256, 52);
      c.font = '26px "Helvetica Neue",Arial,sans-serif'; c.fillText('STUDY ROOM', 256, 104);
    });
    signTex.wrapS = signTex.wrapT = ClampToEdgeWrapping;
    add(new PlaneGeometry(2.4, 0.6).translate((DX0 + DX1) / 2, KH + 0.75, KY1 + 0.31), std({ map: signTex, roughness: 0.6 }), false);
    // Inside: a long study table with chairs and desk lamps, a counter of single desks along the west
    // glass, bookshelves on the back wall.
    const TX0 = SX - 3.9, TX1 = SX - 2.9, TY0 = 16.3, TY1 = 20.4;
    box(wood, TX0, TX1, 0.72, 0.78, TY0, TY1, true);
    for (const y of [TY0 + 0.3, TY1 - 0.3]) box(steel, (TX0 + TX1) / 2 - 0.05, (TX0 + TX1) / 2 + 0.05, 0, 0.72, y - 0.3, y + 0.3);
    box(wood, (TX0 + TX1) / 2 - 0.02, (TX0 + TX1) / 2 + 0.02, 0.78, 1.08, TY0 + 0.1, TY1 - 0.1); // low divider
    const chair = (x: number, y: number, back: number): void => {
      box(frame, x - 0.2, x + 0.2, 0.44, 0.48, y - 0.2, y + 0.2);
      for (const dx of [-0.17, 0.17]) for (const dy of [-0.17, 0.17]) box(steel, x + dx - 0.015, x + dx + 0.015, 0, 0.44, y + dy - 0.015, y + dy + 0.015);
      box(frame, x + back * 0.18, x + back * 0.22, 0.48, 0.9, y - 0.2, y + 0.2);
    };
    const lamp = (x: number, y: number): void => {
      box(steel, x - 0.08, x + 0.08, 0.78, 0.8, y - 0.08, y + 0.08);
      box(steel, x - 0.01, x + 0.01, 0.8, 1.15, y - 0.01, y + 0.01);
      box(frame, x - 0.1, x + 0.1, 1.12, 1.18, y - 0.06, y + 0.12);
    };
    for (let y = TY0 + 0.55; y < TY1 - 0.3; y += 1.0) {
      chair(TX0 - 0.4, y, -1); chair(TX1 + 0.4, y, 1);
      lamp(TX0 + 0.2, y + 0.3); lamp(TX1 - 0.2, y - 0.3);
    }
    for (const [x0, x1] of [[K0 + 0.6, DX0 - 0.3], [DX1 + 0.3, K1 - 0.3]] as const) { // counter desks along the west glass
      box(wood, x0, x1, 0.72, 0.78, KY1 - 0.65, KY1 - 0.1, true);
      for (let x = x0 + 0.5; x < x1 - 0.2; x += 1.1) { chair(x, KY1 - 1.0, 0); box(frame, x - 0.2, x + 0.2, 0.48, 0.9, KY1 - 1.22, KY1 - 1.18); }
    }
    for (let y = KY0 + 0.2; y < KY1 - 1.6; y += 1.15) { // bookshelves
      box(wood, K0 + 0.25, K0 + 0.6, 0, 2.0, y, y + 1.05, true);
      const spines = [terracotta, steel, redSteel, frame, nosing];
      for (const [k, h] of [0.45, 0.9, 1.35, 1.8].entries()) { // rows of book spines on the open front
        box(wood, K0 + 0.25, K0 + 0.64, h - 0.04, h, y, y + 1.05);
        for (let j = 0; j < 5; j++) box(spines[(j + k) % 5]!, K0 + 0.6, K0 + 0.63, h - 0.36 + (j % 2) * 0.04, h - 0.05, y + 0.07 + j * 0.18, y + 0.22 + j * 0.18);
      }
    }
    // Striped awning over the glazed front, with a hanging valance.
    const run = 1.3, drop = 0.45, th = Math.atan2(drop, run), slope = Math.hypot(run, drop);
    const side = K1 - K0 + 0.3;
    add(new BoxGeometry(side, 0.04, slope).rotateX(th).translate((K0 + K1 + 0.3) / 2, KH - 0.15 - drop / 2, KY1 + run / 2), stripes(side));
    add(new BoxGeometry(side, 0.3, 0.02).translate((K0 + K1 + 0.3) / 2, KH - 0.3 - drop, KY1 + run), stripes(side));
  }

  // --- Colonnade: two rows of square columns under a deep slab with a railing, from the plaza east over
  // the amphitheatre to 管理三館 (SX, WALK_END). Its west end (街景
  // 2026-12-04) widens into a wing over the plaza; the stair block beside the kiosk climbs east onto it, and the
  // deck is walkable all along.
  const CX0 = -12 + SX, CX1 = -6.4 + SX, CY0 = WALK_END, CY1 = 21, H = 4.4, TOP = H + 0.25;
  const WX1 = -0.5 + SX, WY0 = 9.5, WY1 = 15.5; // wing: plan x CX1..WX1, y WY0..WY1
  // Stair block south of 雲鄉 (使用者 2026-12-04: 門口和樓梯面向中庭西側): the flight's foot faces west beside the
  // study room's glazed front and climbs east to a landing that widens the wing.
  const LX1 = WX1 + 2.4, N = 26, RISE = TOP / N, TREAD = 0.28, FY = 22.3, HEAD = FY - N * TREAD;
  const FX0 = WX1 + 0.02, FX1 = LX1 - 0.3;
  for (let y = CY0 + 0.3; y <= CY1 - 0.3 + 1e-6; y += (CY1 - CY0 - 0.6) / 12) {
    for (const x of [CX0 + 0.3, CX1 - 0.3]) box(concrete, x - 0.28, x + 0.28, inPit(x, y) ? D - 0.1 : 0, H, y - 0.28, y + 0.28, true);
  }
  for (const x of [SX - 0.78, SX - 3.6]) for (const y of [WY0 + 0.28, 12.8]) box(concrete, x - 0.28, x + 0.28, 0, H, y - 0.28, y + 0.28, true);
  for (const y of [WY0 + 0.28, HEAD - 0.3]) box(concrete, LX1 - 0.5, LX1 - 0.06, 0, H, y - 0.22, y + 0.22, true);
  const deck = (x0: number, x1: number, y0: number, y1: number): void => box(concrete, x0, x1, H, TOP, y0, y1, true);
  deck(CX0, CX1, CY0, CY1); deck(CX1, WX1, WY0, WY1); deck(WX1, LX1, WY0, HEAD);
  /** Steel railing from (xa, ya) to (xb, yb), its foot at ha → hb; a collider to hip height. */
  const steelRail = (xa: number, ya: number, ha: number, xb: number, yb: number, hb: number, posts = 1.6): void => {
    const len = Math.hypot(xb - xa, yb - ya), n = Math.max(1, Math.round(len / posts));
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = xa + (xb - xa) * t, y = ya + (yb - ya) * t, h = ha + (hb - ha) * t;
      box(steel, x - 0.025, x + 0.025, h, h + 0.95, y - 0.025, y + 0.025);
    }
    add(new BoxGeometry(Math.hypot(len, hb - ha), 0.05, 0.05).rotateZ(Math.atan2(hb - ha, len)).rotateY(-Math.atan2(yb - ya, xb - xa))
      .translate((xa + xb) / 2, (ha + hb) / 2 + 0.95, (ya + yb) / 2), steel);
  };
  /** Deep edge beam rising into an upstand, with a railing on top. */
  const parapet = (x0: number, x1: number, y0: number, y1: number): void => {
    box(concrete, x0, x1, H - 0.7, H + 0.9, y0, y1);
    solid(x0, x1, H - 0.7, TOP + 1.15, y0, y1);
    const along = x1 - x0 > y1 - y0, xm = (x0 + x1) / 2, ym = (y0 + y1) / 2;
    if (along) steelRail(x0, ym, H + 0.85, x1, ym, H + 0.85); else steelRail(xm, y0, H + 0.85, xm, y1, H + 0.85);
  };
  parapet(CX0, CX0 + 0.3, CY0, BRIDGE.y0); // north, open to the footbridge
  parapet(CX0, CX0 + 0.3, BRIDGE.y1, CY1);
  parapet(CX0 + 0.3, CX1, CY0, CY0 + 0.3); // east end
  parapet(CX0 + 0.3, CX1, CY1 - 0.3, CY1); // west end
  parapet(CX1 - 0.3, CX1, CY0 + 0.3, WY0); // south, either side of the wing
  parapet(CX1 - 0.3, CX1, WY1, CY1 - 0.3);
  parapet(LX1 - 0.3, LX1, WY0, HEAD); // landing front
  parapet(CX1, LX1 - 0.3, WY0, WY0 + 0.3); // wing east
  box(concrete, CX1, WX1, 0, H + 0.9, WY1 - 0.3, WY1, true); // kiosk's east wall, a guard over its roof
  steelRail(CX1, WY1 - 0.15, TOP + 0.6, WX1, WY1 - 0.15, TOP + 0.6);
  // The flight, one solid per tread, granite-edged, between the kiosk's south wall and the block's own
  // side wall; a deep lintel over the big opening at its foot.
  for (let k = 0; k < N; k++) {
    const ya = FY - (k + 1) * TREAD, yb = FY - k * TREAD, h = (k + 1) * RISE;
    box(concrete, FX0, FX1, 0, h, ya, yb, true);
    box(tile, FX0, FX1, h - 0.005, h + 0.002, yb - 0.05, yb);
  }
  box(concrete, LX1 - 0.3, LX1, 0, TOP + 0.9, HEAD, FY, true); // south side wall
  box(concrete, WX1, LX1, 3.4, TOP + 0.9, FY - 0.3, FY); // lintel over the opening
  box(concrete, -0.8 + SX, WX1, 5.3, TOP + 0.9, 15.5, FY); // the kiosk's south wall topped up to parapet height
  solid(-0.8 + SX, WX1, 0, TOP + 1.15, 15.5, FY);
  for (const x of [FX0 + 0.06, FX1 - 0.06]) steelRail(x, FY - 0.1, 0, x, HEAD, TOP, 99); // handrails

  // --- Footbridge north to 管理三館 (街景 2026-12-04): a narrow deck between granite-clad parapets with a
  // stainless handrail, square granite piers at its mouth, landing at a glazed double door in a three-storey
  // entrance block with a curved parapet. ---------------------------------------------------------------
  {
    const { x0: BX0, y0: BY0, y1: BY1 } = BRIDGE, BX1 = CX0, PW = 0.3;
    box(concrete, BX0, BX1, H, TOP, BY0, BY1, true);
    box(concrete, BX0, BX1, H - 0.6, H, BY0, BY0 + 0.35); // edge beams
    box(concrete, BX0, BX1, H - 0.6, H, BY1 - 0.35, BY1);
    for (const x of [BX0 + 4, BX1 - 4]) for (const y of [BY0 + 0.25, BY1 - 0.25]) box(concrete, x - 0.22, x + 0.22, 0, H - 0.6, y - 0.22, y + 0.22, true);
    for (const [y0, y1] of [[BY0, BY0 + PW], [BY1 - PW, BY1]] as const) {
      box(granite, BX0, BX1, TOP, TOP + 0.85, y0, y1);
      box(graniteEdge, BX0, BX1, TOP + 0.85, TOP + 0.9, y0 - 0.02, y1 + 0.02);
      solid(BX0, BX1, TOP, TOP + 1.15, y0, y1);
      for (let x = BX0 + 2.2; x < BX1 - 1; x += 2.75) box(granite, x - 0.25, x + 0.25, TOP, TOP + 1.0, y0 - 0.06, y1 + 0.06); // pilasters
      steelRail(BX1 - 0.4, (y0 + y1) / 2, TOP + 0.15, BX0 + 0.2, (y0 + y1) / 2, TOP + 0.15, 2.75);
      box(granite, BX1 - 0.6, BX1, TOP, TOP + 1.25, y0 - 0.15, y1 + 0.15, true); // piers at the mouth
      box(graniteEdge, BX1 - 0.65, BX1 + 0.05, TOP + 1.25, TOP + 1.32, y0 - 0.2, y1 + 0.2);
    }
    // Entrance block of 管理三館.
    const [EX0, EX1, EY0, EY1] = BRIDGE.block, EH = 10.6, ARC = 0.9;
    box(concrete, EX0, EX1, 0, EH, EY0, EY1, true);
    const AN = 10;
    for (let i = 0; i < AN; i++) { // curved parapet: higher at the middle
      const ya = EY0 + ((EY1 - EY0) * i) / AN, yb = EY0 + ((EY1 - EY0) * (i + 1)) / AN;
      const u = ((ya + yb) / 2 - (EY0 + EY1) / 2) / ((EY1 - EY0) / 2), h = EH + ARC * (1 - u * u);
      box(concrete, EX1 - 0.4, EX1 + 0.05, EH - 0.2, h, ya, yb);
    }
    box(graniteEdge, EX1, EX1 + 0.08, EH - 0.25, EH - 0.15, EY0, EY1);
    // Double glass door at deck level under a dark transom.
    const DY0 = (BY0 + BY1) / 2 - 1.0, DY1 = DY0 + 2.0;
    box(dark, EX1, EX1 + 0.04, TOP, TOP + 3.0, DY0 - 0.08, DY1 + 0.08);
    box(glass, EX1 + 0.04, EX1 + 0.06, TOP + 0.05, TOP + 2.3, DY0, DY1);
    box(frame, EX1 + 0.04, EX1 + 0.09, TOP + 2.3, TOP + 2.38, DY0, DY1);
    for (const y of [DY0, (DY0 + DY1) / 2, DY1]) box(frame, EX1 + 0.04, EX1 + 0.09, TOP, TOP + 3.0, y - 0.04, y + 0.04);
    for (const y of [DY0 + 0.75, DY1 - 0.75]) box(steel, EX1 + 0.09, EX1 + 0.12, TOP + 0.9, TOP + 1.3, y - 0.02, y + 0.02);
    // Windows: white-framed on the top floor, a row beside the door, curtained ones on the ground floor.
    const win = (y: number, h0: number, h1: number, w: number, pane = dark): void => {
      box(pane, EX1, EX1 + 0.03, h0, h1, y - w / 2, y + w / 2);
      box(graniteEdge, EX1, EX1 + 0.06, h0 - 0.08, h0, y - w / 2 - 0.05, y + w / 2 + 0.05);
      box(graniteEdge, EX1, EX1 + 0.05, h0, h1, y - 0.03, y + 0.03);
    };
    for (let k = 0; k < 4; k++) win(EY0 + 1.2 + k * ((EY1 - EY0 - 2.4) / 3), 8.1, 9.5, 1.1);
    for (const y of [EY0 + 1.0, EY1 - 1.0]) win(y, 5.3, 6.6, 1.0);
    const curtain = std({ color: 0xc9a248, roughness: 0.8, emissive: 0x3a2a08 });
    for (const y of [EY0 + 1.5, EY0 + 3.2]) win(y, 0.9, 2.7, 1.5, curtain);
    for (const y of [EY1 - 0.8, EY1 - 2.0]) box(steel, EX1, EX1 + 0.5, 2.9, 3.5, y - 0.4, y + 0.4); // AC units
  }

  for (const [m, list] of boxes) add(mergeGeometries(list) ?? list[0]!, m);

  return {
    dispose() {
      for (const c of colliders) physics.removeCollider(c, false);
      g.removeFromParent();
    },
  };
}
