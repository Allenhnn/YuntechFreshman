import { type BufferGeometry, BufferAttribute, BufferGeometry as Geometry, CanvasTexture, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3, type Material, type Scene } from 'three';
import { mergeStatic } from '../core/staticMerge';
import type { ResourceTracker } from '../core/resources';
import { RAPIER } from '../physics/physics';
import { plot } from './activityComplex';
import type { CampusData, CampusRoad, Ring } from './campusTypes';
import { band, rnd, slabPaint, type P } from './groundMesh';

/**
 * 活動中心前那條路的南側（使用者 2026-12-25 照片）：紅磚廣場兩邊各四條帶，左右鏡射。從路緣往建築：
 * 1 灰石磚走道、2 草叢草地、3 紅石磚走道、4 行道樹。廣場兩側各一條斑馬線接到北側人行道。
 * Plan coordinates: `u` along the building (+ west), z out to the street; `off` = metres south of the road's kerb.
 */
const KERB_0 = 49.64, SLOPE = -0.01216;
export const kerbZ = (u: number): number => KERB_0 + SLOPE * u;
const at = (u: number, off: number): P => { const [x, z] = plot(u, kerbZ(u) - off); return [x!, z!]; };

/** The plaza's middle: everything lies `d` metres to both sides of it. */
const MID = 17.8, PLAZA = 17.7, PLAZA_Z = 48;
/** How far the strips run: west to 設計學院前道路's corner bricks, east to the 9 號停車場 crossing. */
const WEST_END = 109.7, EAST_END = -83;
const GREY = [0.15, 2.4], GRASS = [2.52, 5.48];
export const RED = { off: 6.7, width: 2.2, from: 118, slope: SLOPE } as const;
const TREE_OFF = 10.2;
/** The brick crossing of 10 號停車場's lane. */
const LANE = [98, 104] as const;
const ZEBRA_D = 16.2;

/** Trees every 8 m; none in front of the A6 / bookshop doors (d 44) or the auditorium steps (d 64), on either side. */
const TREES = [22, 30, 38, 54, 70, 78];
const treeSpots = (): number[] => TREES.flatMap((d) => [MID + d, MID - d]);
/** Globe lamps between the trees and the red walk, [u, z] in plan coordinates. */
export const walkLamps: readonly (readonly [number, number])[] = [
  ...[26, 50, 74].flatMap((d) => [MID + d, MID - d]).map((u) => [u, kerbZ(u) - 8.6] as const),
  [MID + 16.2, 40.5], [MID - 16.2, 40.5],
];

const flat = (...pts: P[]): number[] => pts.flatMap(([x, z]) => [x, z]);

/** The surveyed footpath south of this road moves to strip 1, strip 3 joins the network, and two crossings lead over the road. */
export function relayActivityWalks(campus: CampusData): void {
  const i = campus.roads.findIndex((r) => r.kind === 'walkway' && r.points.length === 4 && Math.hypot(r.points[0]! - 2.17, r.points[1]! - 143.62) < 0.05 && Math.hypot(r.points[2]! - 213.69, r.points[3]! - 107.01) < 0.05);
  if (i < 0) return;
  const old = campus.roads[i]!, [x, z, ex, ez] = old.points as [number, number, number, number];
  const base = { ...old, hidden: true, noBollards: true }, mid = (GREY[0]! + GREY[1]!) / 2;
  const crossings = [MID + ZEBRA_D, MID - ZEBRA_D].map((u): CampusRoad => ({ ...base, width: 3, crossing: true, points: flat(at(u, mid), at(u, -9.5)) }));
  campus.roads.splice(i, 1,
    { ...base, width: 2.25, points: [x, z, ...flat(at(WEST_END, mid), at(MID + ZEBRA_D, mid), at(MID - ZEBRA_D, mid), at(EAST_END, mid)), ex, ez] },
    { ...base, width: RED.width, points: flat(at(RED.from, RED.off), at(EAST_END - 4, RED.off)) },
    ...crossings);
}

/** No scattered trees on the strips: this file plants its own. */
export function activityWalkClearings(): Ring[] {
  return [[WEST_END + 1, MID + PLAZA], [MID - PLAZA, EAST_END - 8]].map(([a, b]) => flat(at(a!, 0), at(b!, 0), at(b!, 13), at(a!, 13)));
}

export function createActivityWalks(
  scene: Scene, physics: RAPIER.World, tracker: ResourceTracker,
  mats: { trunk: Material; canopy: MeshStandardMaterial }, tree: { trunk: BufferGeometry; canopy: BufferGeometry },
): { dispose(): void } {
  const root = new Group();
  root.name = '活動中心前走道';
  scene.add(root);
  const colliders: RAPIER.Collider[] = [];
  const std = (o: ConstructorParameters<typeof MeshStandardMaterial>[0]): MeshStandardMaterial => tracker.material(new MeshStandardMaterial({ roughness: 0.93, ...o }));
  const add = (geo: BufferGeometry, mat: Material): void => {
    const m = new Mesh(tracker.geometry(geo), mat);
    m.receiveShadow = true;
    root.add(m);
  };
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) slabPaint(ctx);
  const slabTex = tracker.texture(new CanvasTexture(canvas));
  slabTex.colorSpace = SRGBColorSpace;
  slabTex.anisotropy = 8;
  slabTex.wrapS = slabTex.wrapT = RepeatWrapping;
  const slab = std({ map: slabTex }), pale = std({ color: 0xc4c0b5, side: DoubleSide }), soil = std({ color: 0x5b4a38 }), turf = std({ color: 0x64803c });

  const Y = 0.075, TILE = 1.2;
  const strip = (a: number, b: number, o0: number, o1: number, y: number, mat: Material, tile = TILE): void => add(band([at(a, o0), at(b, o0)], [at(a, o1), at(b, o1)], y, y, tile), mat);
  /** Low kerb stone between paving and grass. */
  const edging = (a: number, b: number, off: number): void => {
    const o0 = off - 0.06, o1 = off + 0.06, top = 0.12;
    strip(a, b, o0, o1, top, pale);
    for (const o of [o0, o1]) add(band([at(a, o), at(b, o)], [at(a, o + 0.002), at(b, o + 0.002)], 0, top), pale);
  };
  const sides: readonly (readonly [number, number])[] = [[WEST_END, LANE[1]], [LANE[0], MID + PLAZA], [MID - PLAZA, EAST_END]];
  const redIn = RED.off + RED.width / 2, redOut = RED.off - RED.width / 2;
  for (const [a, b] of sides) {
    strip(a, b, GREY[0]!, GREY[1]!, Y, slab);
    strip(a, b, GRASS[0]!, GRASS[1]!, 0.03, turf);
    for (const o of [GREY[1]! + 0.06, redOut - 0.06, redIn + 0.06]) edging(a, b, o);
  }
  // In front of the plaza the slabs fill the ground between the kerb and the bricks.
  const plaza = (u: number): P => { const [x, z] = plot(u, PLAZA_Z); return [x!, z!]; };
  const [p0, p1] = [MID + PLAZA, MID - PLAZA];
  add(band([at(p0, GREY[0]!), at(p1, GREY[0]!)], [plaza(p0), plaza(p1)], Y, Y, TILE), slab);
  // Landings of the crossings: from the road's far edge to the north sidewalk, and over the lowered kerb.
  for (const u of [MID + ZEBRA_D, MID - ZEBRA_D]) {
    strip(u + 1.5, u - 1.5, -8, -9.6, 0.066, slab);
    strip(u + 1.6, u - 1.6, 0, GREY[0]!, Y, slab); // where the kerb is lowered
  }

  // --- 2 草叢: tufts of long grass, walk-through.
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  for (let k = 0; k < 9; k++) {
    const yaw = (k / 9) * Math.PI * 2 + rnd(k), lean = 0.14 + rnd(k + 9) * 0.2, h = 0.34 + rnd(k + 18) * 0.24, w = 0.028;
    const c = Math.cos(yaw), s = Math.sin(yaw), bx = c * 0.08, bz = s * 0.08;
    const L = (side: number, t: number): number[] => [bx + c * lean * t * t - s * w * side * (1 - t * 0.5), h * t, bz + s * lean * t * t + c * w * side * (1 - t * 0.5)];
    const quad = [L(-1, 0), L(1, 0), L(1, 0.6), L(-1, 0), L(1, 0.6), L(-1, 0.6), L(-1, 0.6), L(1, 0.6), [bx + c * lean, h, bz + s * lean]];
    for (const v of quad) { pos.push(...v); nor.push(0, 1, 0); const g = 0.45 + (v[1]! / h) * 0.5; col.push(g, g, g * 0.9); }
  }
  const tuft = new Geometry();
  tuft.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  tuft.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  tuft.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  const blades = std({ vertexColors: true, side: DoubleSide });
  const M = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), v = new Vector3(), scale = new Vector3(), tint = new Color();
  const tuftGeo = tracker.geometry(tuft);
  for (const [a, b] of sides) {
    const spots: P[] = [];
    const n = Math.round((a - b) / 0.42);
    for (let i = 0; i < n; i++) for (let j = 0; j < 7; j++) {
      const k = i * 7 + j;
      if (rnd(k + 400) < 0.12) continue;
      const u = Math.min(a - 0.2, Math.max(b + 0.2, a - (i + rnd(k)) * 0.42));
      if (Math.abs(u - 96.9) < 0.8 && j > 0 && j < 6) continue; // 10 號停車場's sign
      spots.push(at(u, GRASS[0]! + 0.22 + (j + rnd(k + 77) * 0.9) * 0.37));
    }
    const m = new InstancedMesh(tuftGeo, blades, spots.length);
    spots.forEach(([x, z], i) => {
      const s = 0.8 + rnd(i + 31) * 0.6;
      m.setMatrixAt(i, M.compose(v.set(x, 0.02, z), q.setFromAxisAngle(up, rnd(i + 5) * 6.28), scale.set(s, s * (0.8 + rnd(i + 60) * 0.5), s)));
      const h = rnd(i + 90);
      m.setColorAt(i, h > 0.86 ? tint.setRGB(0.4, 0.37, 0.16) : tint.setRGB(0.17 + h * 0.1, 0.33 + h * 0.1, 0.1 + h * 0.04));
    });
    m.receiveShadow = true;
    m.computeBoundingSphere();
    root.add(m);
  }

  // --- 4 行道樹, in a kerbed pit where the auditorium's forecourt is paved.
  const spots = treeSpots();
  for (const u of spots) strip(u + 0.75, u - 0.75, TREE_OFF - 0.75, TREE_OFF + 0.75, 0.07, soil);
  const inst = (geo: BufferGeometry, mat: Material, colour?: (i: number) => Color): void => {
    const m = new InstancedMesh(tracker.geometry(geo), mat, spots.length);
    spots.forEach((u, i) => {
      const [x, z] = at(u, TREE_OFF), pair = i >> 1, s = 1.1 + rnd(pair) * 0.25; // mirrored pairs are the same size
      m.setMatrixAt(i, M.compose(v.set(x, 0, z), q.setFromAxisAngle(up, rnd(i + 50) * 6.28), scale.setScalar(s)));
      if (colour) m.setColorAt(i, colour(pair));
    });
    m.castShadow = m.receiveShadow = true;
    m.computeBoundingSphere();
    root.add(m);
  };
  inst(tree.trunk, mats.trunk);
  inst(tree.canopy, tracker.material(mats.canopy.clone()), (i) => { const h = rnd(i + 90); return tint.setRGB(0.16 + h * 0.08, 0.3 + h * 0.12, 0.1 + h * 0.05); });
  for (const u of spots) { const [x, z] = at(u, TREE_OFF); colliders.push(physics.createCollider(RAPIER.ColliderDesc.cylinder(1.5, 0.3).setTranslation(x, 1.5, z))); }

  mergeStatic(root, tracker);
  return {
    dispose(): void {
      root.removeFromParent();
      for (const c of colliders) physics.removeCollider(c, false);
    },
  };
}
