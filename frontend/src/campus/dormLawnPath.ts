import { BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DoubleSide, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, RepeatWrapping, SRGBColorSpace, SphereGeometry, Vector3, type Material, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import { mulberry32 } from '../core/math';
import type { CampusData, Ring } from './campusTypes';

/**
 * 學生宿舍C 與 G 之間草地上的小徑（使用者 2026-12-16 街景）：1.5 m 寬的素面水泥小徑平順地彎過去，兩邊的草長得比路面高、
 * 壓在路緣上；草地上一排排高高的扇葉棕櫚，幾棵矮樹、圓灌木，路邊黑色的燈桿。
 */
const WIDTH = 1.5;
const CONTROL: readonly (readonly [number, number])[] = [
  [-55.5, 291.5], [-53.2, 297], [-49, 300.4], [-44.2, 301.2], [-38.6, 299.2], [-31.5, 295.3], [-24.5, 292.2], [-17, 291.4], [-10.6, 289.6], [-5, 286.4], [1, 284.6], [6.4, 282.8], [10, 280], [12.85, 277.93],
];
const LINE: readonly (readonly [number, number])[] = new CatmullRomCurve3(CONTROL.map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal').getSpacedPoints(90).map((p) => [p.x, p.z] as const);
/** The lawn between the two buildings (x, z). */
const LAWN: Ring = [12, 281, 11, 294.5, 2, 295.6, -5, 296.8, -29.5, 301, -34, 302.8, -46, 304.6, -56, 301, -54, 288.5, -44, 286.2, -20, 281.8, -4, 279, 4, 278];
const PALMS: readonly (readonly [number, number, number])[] = [ // x, z, height
  [1.2, 291.6, 8.2], [-5.4, 293, 8.8], [-11.8, 294.2, 7.9], [-18.6, 295.6, 9], [-25.2, 297.2, 8.3],
  [-9.6, 283.4, 7.6], [-18.8, 285.6, 8.6], [-26.4, 287, 8], [-34.4, 289.2, 9.1], [-41.6, 291.6, 7.8], [-47.4, 294.6, 8.5],
];
const TREES: readonly (readonly [number, number, number])[] = [[7.6, 290, 0.6], [-38.6, 293.8, 0.75], [-51.6, 304.4, 0.85]]; // x, z, scale
const SHRUBS: readonly (readonly [number, number, number])[] = [[-14.6, 287.6, 1], [-29.4, 291, 1.15], [-36, 301.6, 0.9], [4.4, 279.6, 0.7]];
const LAMPS: readonly (readonly [number, number])[] = [[2.2, 286.6], [-15.4, 293], [-33.4, 298], [-47, 303]];

const inRing = (x: number, z: number, r: Ring): boolean => {
  let hit = false;
  for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) {
    const xi = r[i * 2]!, zi = r[i * 2 + 1]!, xj = r[j * 2]!, zj = r[j * 2 + 1]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};
const offPath = (x: number, z: number): number => Math.min(...LINE.map(([a, b]) => Math.hypot(a - x, b - z)));

/** The campus road entry of this walkway takes the new line (map, navigation, walkers); this module draws it. */
export function reshapeDormLawnPath(campus: CampusData): void {
  const r = campus.roads.find((q) => q.kind === 'walkway' && Math.hypot(q.points[0]! - CONTROL[0]![0], q.points[1]! - CONTROL[0]![1]) < 0.2 && q.points[q.points.length - 2]! > 10);
  if (!r) return;
  r.points = LINE.flatMap(([x, z]) => [Math.round(x * 100) / 100, Math.round(z * 100) / 100]);
  r.width = WIDTH;
  r.hidden = true;
}

/** No scattered campus trees in this lawn: it has its own. */
export function dormLawnPathClearings(): Ring[] { return [LAWN]; }

export function createDormLawnPath(scene: Scene, physics: RAPIER.World, campus: CampusData, tracker: ResourceTracker, trees: { trunk: Material; canopy: Material }, tree: { trunk: BufferGeometry; canopy: BufferGeometry }, keepOff: readonly Ring[]): { dispose(): void } {
  const meshes: Mesh[] = [];
  const colliders: RAPIER.Collider[] = [];
  const std = (color: number, roughness = 0.9, extra = {}): MeshStandardMaterial => tracker.material(new MeshStandardMaterial({ color, roughness, ...extra }));
  const show = (m: Mesh, shadow = true): void => { m.castShadow = shadow; m.receiveShadow = true; scene.add(m); meshes.push(m); };
  const post = (x: number, z: number, h: number, r: number): void => { colliders.push(physics.createCollider(RAPIER.ColliderDesc.cylinder(h / 2, r).setTranslation(x, h / 2, z))); };
  const rnd = mulberry32(114);

  // --- The path: plain pale concrete with a joint every 3 m. ---
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#aba9a4'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2400; i++) { g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(40,40,44,0.09)'; g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2); }
    for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(70,74,66,${0.05 + rnd() * 0.06})`; g.beginPath(); g.ellipse(rnd() * 256, rnd() * 256, 16 + rnd() * 40, 10 + rnd() * 22, rnd() * 3, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(60,60,58,0.7)'; g.fillRect(0, 0, 256, 3);
  }
  const tex = tracker.texture(new CanvasTexture(c));
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.anisotropy = 8;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let s = 0;
  LINE.forEach(([x, z], i) => {
    const a = LINE[Math.max(0, i - 1)]!, b = LINE[Math.min(LINE.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
    if (i) s += Math.hypot(x - LINE[i - 1]![0], z - LINE[i - 1]![1]);
    const h = WIDTH / 2 + Math.sin(i * 1.7) * 0.04; // edges the grass eats into
    pos.push(x + nx * h, 0.06, z + nz * h, x - nx * h, 0.06, z - nz * h);
    uv.push(0, s / 3, 1, s / 3);
    if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
  });
  const path = new BufferGeometry();
  path.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  path.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  path.setIndex(idx);
  path.computeVertexNormals();
  const concrete = tracker.material(new MeshStandardMaterial({ map: tex, roughness: 0.95, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
  show(new Mesh(tracker.geometry(path), concrete), false);

  // --- Long grass: tufts of seven blades, split into patches so those out of view are not drawn. ---
  const blades: number[] = [], shade: number[] = [];
  const low = new Color(0x3d6b27), high = new Color(0x74a043);
  for (let k = 0; k < 7; k++) {
    const a = k * 2.4 + 0.4, r = k ? 0.06 + (k % 3) * 0.055 : 0, x = Math.cos(a) * r, z = Math.sin(a) * r, w = 0.02, lean = 0.05 + (k % 2) * 0.05, tx = x + Math.cos(a) * lean, tz = z + Math.sin(a) * lean, h = 1 - (k % 4) * 0.16;
    const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
    blades.push(x - px, 0, z - pz, x + px, 0, z + pz, tx, h, tz);
    shade.push(low.r, low.g, low.b, low.r, low.g, low.b, high.r, high.g, high.b);
  }
  const tuft = tracker.geometry(new BufferGeometry());
  tuft.setAttribute('position', new BufferAttribute(new Float32Array(blades), 3));
  tuft.setAttribute('color', new BufferAttribute(new Float32Array(shade), 3));
  tuft.setAttribute('normal', new BufferAttribute(new Float32Array(blades.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); // lit like the ground
  const grassMat = tracker.material(new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide }));
  const walls = campus.buildings.filter((b) => b.outer.some((v, i) => i % 2 === 0 && v > -60 && v < 20 && b.outer[i + 1]! > 265 && b.outer[i + 1]! < 315)).map((b) => b.outer);
  const patches = new Map<string, Matrix4[]>();
  const up = new Vector3(0, 1, 0), q = new Quaternion(), v = new Vector3(), k = new Vector3();
  const STEP = 0.3;
  for (let x0 = -56; x0 < 12; x0 += STEP) for (let z0 = 278; z0 < 305; z0 += STEP) {
    const x = x0 + (rnd() - 0.5) * STEP * 1.6, z = z0 + (rnd() - 0.5) * STEP * 1.6, size = rnd();
    if (!inRing(x, z, LAWN)) continue;
    const d = offPath(x, z);
    if (d < WIDTH / 2 + 0.02 || keepOff.some((r) => inRing(x, z, r)) || walls.some((r) => inRing(x, z, r))) continue;
    const h = (0.14 + size * 0.12) * (d < WIDTH / 2 + 0.5 ? 0.85 : 1);
    const key = `${Math.floor(x / 14)},${Math.floor(z / 14)}`;
    let list = patches.get(key);
    if (!list) patches.set(key, (list = []));
    list.push(new Matrix4().compose(v.set(x, 0, z), q.setFromAxisAngle(up, size * 40), k.set(1.2, h, 1.2)));
  }
  const instance = (geo: BufferGeometry, mat: Material, list: readonly Matrix4[], shadow = true): InstancedMesh => {
    const im = new InstancedMesh(geo, mat, list.length);
    list.forEach((t, i) => im.setMatrixAt(i, t));
    im.computeBoundingSphere();
    show(im, shadow);
    return im;
  };
  for (const list of patches.values()) instance(tuft, grassMat, list, false);

  // --- Fan palms: a thin ringed trunk, a skirt of dead leaves and a round head of fronds. ---
  const trunk = tracker.geometry(new CylinderGeometry(0.13, 0.22, 1, 8).translate(0, 0.5, 0));
  const skirt = new ConeGeometry(0.62, 1.1, 8, 1, true).translate(0, -0.45, 0);
  const fronds: BufferGeometry[] = [];
  for (let i = 0; i < 18; i++) {
    const ring = i % 3, a = i * 2.4;
    fronds.push(new ConeGeometry(0.62, 1.9, 5, 1).scale(1, 1, 0.1).rotateX(Math.PI).translate(0, 0.95, 0).rotateZ(-[0.45, 1.15, 1.85][ring]!).rotateY(a));
  }
  const head = tracker.geometry(mergeGeometries(fronds)!);
  const at = (x: number, y: number, z: number, sx: number, sy: number, turn: number): Matrix4 => new Matrix4().compose(v.set(x, y, z), q.setFromAxisAngle(up, turn), k.set(sx, sy, sx));
  instance(trunk, std(0x9a9184), PALMS.map(([x, z, h]) => at(x, 0, z, 1, h, x)));
  instance(tracker.geometry(skirt), std(0x8d7a52, 0.95, { side: DoubleSide }), PALMS.map(([x, z, h]) => at(x, h, z, 1, 1, z)));
  instance(head, std(0x4d7d33, 0.85, { flatShading: true, side: DoubleSide }), PALMS.map(([x, z, h]) => at(x, h, z, 1, 1, x * 3)));
  for (const [x, z] of PALMS) post(x, z, 3, 0.22);

  // --- Small trees, round shrubs, black lamp posts. ---
  const spots = TREES.map(([x, z, t]) => at(x, 0, z, t, t, x + z));
  instance(tracker.geometry(tree.trunk), trees.trunk, spots);
  const crowns = instance(tracker.geometry(tree.canopy), trees.canopy, spots);
  TREES.forEach((_, i) => crowns.setColorAt(i, new Color(0.18 + i * 0.03, 0.34 + i * 0.04, 0.12)));
  for (const [x, z, t] of TREES) post(x, z, 3 * t, 0.28 * t);
  instance(tracker.geometry(new IcosahedronGeometry(0.85, 2).scale(1, 0.85, 1).translate(0, 0.6, 0)), std(0x2f5726, 0.95, { flatShading: true }), SHRUBS.map(([x, z, t]) => at(x, 0, z, t, t, x)));
  const pole = mergeGeometries([
    new CylinderGeometry(0.05, 0.07, 4, 8).translate(0, 2, 0), new CylinderGeometry(0.14, 0.16, 0.16, 8).translate(0, 0.08, 0),
    new CylinderGeometry(0.2, 0.12, 0.1, 8).translate(0, 4.02, 0), new ConeGeometry(0.26, 0.18, 8).translate(0, 4.5, 0),
  ])!;
  const lamps = LAMPS.map(([x, z]) => at(x, 0, z, 1, 1, 0));
  instance(tracker.geometry(pole), std(0x1f2226, 0.5, { metalness: 0.5 }), lamps);
  instance(tracker.geometry(new SphereGeometry(0.17, 10, 8).translate(0, 4.24, 0)), std(0xffffff, 0.5, { emissive: 0xfff0d0, emissiveIntensity: 0.8 }), lamps, false);
  for (const [x, z] of LAMPS) post(x, z, 3, 0.1);

  return {
    dispose() {
      for (const o of meshes) o.removeFromParent();
      for (const o of colliders) physics.removeCollider(o, false);
    },
  };
}
