import { BoxGeometry, CanvasTexture, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, RepeatWrapping, SphereGeometry, SRGBColorSpace, Vector3, type BufferGeometry, type Material, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import { campusTreeGeometry } from '../campus/campusWorld';

/**
 * 管理二館與管理一館之間、空橋底下那條入口步道（使用者 2026-12-05 街景照片＋遊戲截圖＋俯視提案圖確認）。
 * 原本這裡是墊高 1 m 的高台（兩座台階上去、有欄杆、北端一大座台階下中庭），使用者說很奇怪、刪掉；
 * 照片上其實是平的：
 *  - 中間一條灰色混凝土方磚步道（2.4 m），兩側各一條鐵製排水溝蓋、外面一道矮混凝土緣石；
 *  - 兩側是草地，管理二館牆腳前（南段）、管理一館牆腳前各一排矮灌木；
 *  - 北端（空橋北邊、接中庭前）兩側各一棵樹、右邊再一棵小的；左邊一支三顆白燈罩的路燈。
 * 空橋（skyBridge.ts）保留。世界座標：步道沿 x ≈ −168.85 往北（−z）。
 */
const CX = -168.85;
const PATH_HALF = 1.2;
const GRATE = 0.32;
const KERB = 0.16;
const KERB_H = 0.12;
const SOUTH = -130.3; // street plaza edge
const NORTH = -153.8; // courtyard edge
/** Planting: hedges along the building feet, trees north of the sky bridge, the lamp. */
const HEDGES: readonly [number, number, number, number][] = [
  [-175.4, -174.5, -142.6, -131.8], // 管理二館 牆腳
];
/**
 * 管理一館 east corner's side wall (plan x 80, y 0–11; 1F all solid): a low concrete planter along its foot with a few
 * small trees in it (使用者 2026-12-05 街景). Laid out in 管理一館's plan frame (local x = plan X, local z = plan Y).
 */
const MA_FRAME = { x: -83.07, z: -147.438, rotY: -Math.atan2(0.16989, -0.98547) };
const PLANTER = { x0: 80.1, x1: 81.4, y0: 0.6, y1: 10.4, h: 0.55, wall: 0.14 };
const PLANTER_TREES: readonly { y: number; s: number }[] = [{ y: 2.4, s: 0.55 }, { y: 5.4, s: 0.62 }, { y: 8.4, s: 0.5 }];
const TREES: readonly { x: number; z: number; s: number }[] = [
  { x: -172.7, z: -150.6, s: 0.9 },
  { x: -165.3, z: -150.9, s: 0.85 },
  { x: -163.4, z: -152.6, s: 0.6 },
];
const LAMP = { x: -171.0, z: -149.2, h: 3.0 };

function tex(tracker: ResourceTracker, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d')!);
  const t = tracker.texture(new CanvasTexture(c));
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

export function createMgmtPathSteps(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, trees: { trunk: Material; canopy: Material }): { dispose(): void } {
  const g = new Group();
  g.name = 'mgmt-entrance-path';
  // Grey concrete squares (≈ 0.4 m) with darker joints, a little mottled — 1.2 m per texture repeat.
  const pavers = tracker.material(new MeshStandardMaterial({ roughness: 0.9, map: tex(tracker, 192, 192, (x) => {
    x.fillStyle = '#6f6e6a'; x.fillRect(0, 0, 192, 192);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const v = 150 + ((i * 5 + j * 3) % 4) * 7 + Math.floor(Math.random() * 10);
      x.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
      x.fillRect(i * 64 + 2, j * 64 + 2, 60, 60);
      for (let k = 0; k < 40; k++) { x.fillStyle = `rgba(80,78,74,${Math.random() * 0.25})`; x.fillRect(i * 64 + 2 + Math.random() * 58, j * 64 + 2 + Math.random() * 58, 2, 2); }
    }
  }) }));
  // Steel trench grate: bars across, a frame each side.
  const grate = tracker.material(new MeshStandardMaterial({ roughness: 0.55, metalness: 0.5, map: tex(tracker, 64, 64, (x) => {
    x.fillStyle = '#25272a'; x.fillRect(0, 0, 64, 64);
    x.fillStyle = '#7b7f84';
    for (let i = 0; i < 64; i += 8) x.fillRect(0, i, 64, 3);
    x.fillRect(0, 0, 6, 64); x.fillRect(58, 0, 6, 64);
  }) }));
  const concrete = tracker.material(new MeshStandardMaterial({ color: 0xb9b8b1, roughness: 0.9 }));
  const hedge = tracker.material(new MeshStandardMaterial({ color: 0x4c7a34, roughness: 0.95, flatShading: true }));
  const steel = tracker.material(new MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.5, metalness: 0.6 }));
  const globe = tracker.material(new MeshStandardMaterial({ color: 0xf4f3ee, roughness: 0.3, emissive: 0xfff4d8, emissiveIntensity: 0.25 }));

  const parts = new Map<Material, BufferGeometry[]>();
  const colliders: RAPIER.Collider[] = [];
  /** A box; UVs scaled to metres / 1.2 so the pavers keep their size. */
  const box = (m: Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, solid = false): void => {
    const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), d = Math.abs(z1 - z0);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
    const geo = new BoxGeometry(w, h, d);
    const uv = geo.attributes.uv!, n = geo.attributes.normal!;
    for (let i = 0; i < uv.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
      const [a, b] = ax > 0.5 ? [d, h] : ay > 0.5 ? [w, d] : [w, h];
      uv.setXY(i, uv.getX(i) * a / 1.2, uv.getY(i) * b / 1.2);
    }
    geo.translate(cx, cy, cz);
    parts.set(m, [...(parts.get(m) ?? []), geo]);
    if (solid) colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(cx, cy, cz))));
  };

  // --- The path: pavers, a grate each side, a low kerb outside each grate. All flat at street level. ---
  const pL = CX - PATH_HALF, pR = CX + PATH_HALF;
  box(pavers, pL, pR, 0.0, 0.075, NORTH, SOUTH);
  box(grate, pL - GRATE, pL, 0.0, 0.07, NORTH, SOUTH);
  box(grate, pR, pR + GRATE, 0.0, 0.07, NORTH, SOUTH);
  box(concrete, pL - GRATE - KERB, pL - GRATE, 0.0, KERB_H, NORTH, SOUTH, true);
  box(concrete, pR + GRATE, pR + GRATE + KERB, 0.0, KERB_H, NORTH, SOUTH, true);

  // --- Hedges along the building feet. ---
  for (const [x0, x1, z0, z1] of HEDGES) box(hedge, x0, x1, 0, 0.75, z0, z1, true);

  // --- 管理一館 corner: the planter at the foot of its solid side wall (built in the plan frame). ---
  const pg = new Group();
  pg.name = 'ma-corner-planter';
  pg.position.set(MA_FRAME.x, 0, MA_FRAME.z);
  pg.rotation.y = MA_FRAME.rotY;
  const soil = tracker.material(new MeshStandardMaterial({ color: 0x3b2e22, roughness: 1 }));
  const { x0: qx0, x1: qx1, y0: qy0, y1: qy1, h: qh, wall: qw } = PLANTER;
  const pbox = (m: Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void => {
    const mesh = new Mesh(tracker.geometry(new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)), m);
    mesh.castShadow = mesh.receiveShadow = true;
    pg.add(mesh);
  };
  pbox(concrete, qx1 - qw, qx1, 0, qh, qy0, qy1); // outer rim, toward the walk
  pbox(concrete, qx0, qx1, 0, qh, qy0, qy0 + qw);
  pbox(concrete, qx0, qx1, 0, qh, qy1 - qw, qy1);
  pbox(soil, qx0, qx1 - qw, 0, qh - 0.1, qy0 + qw, qy1 - qw);
  pg.updateMatrixWorld(true);
  g.add(pg);
  const planterWorld = (x: number, y: number): Vector3 => new Vector3(x, 0, y).applyMatrix4(pg.matrixWorld);
  {
    const c = planterWorld((qx0 + qx1) / 2, (qy0 + qy1) / 2);
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), MA_FRAME.rotY);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid((qx1 - qx0) / 2, qh / 2, (qy1 - qy0) / 2).setTranslation(c.x, qh / 2, c.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )));
  }

  // --- Globe lamp: a dark pole, a short cross arm, three white globes. ---
  const { x: lx, z: lz, h: lh } = LAMP;
  box(steel, lx - 0.06, lx + 0.06, 0, lh, lz - 0.06, lz + 0.06, true);
  box(steel, lx - 0.42, lx + 0.42, lh - 0.05, lh, lz - 0.03, lz + 0.03);
  for (const [gx, gy] of [[-0.38, lh + 0.13], [0.38, lh + 0.13], [0, lh + 0.3]] as const) {
    parts.set(globe, [...(parts.get(globe) ?? []), new SphereGeometry(0.17, 14, 10).translate(lx + gx, gy, lz)]);
  }
  box(steel, lx - 0.03, lx + 0.03, lh, lh + 0.14, lz - 0.03, lz + 0.03);

  for (const [m, geos] of parts) {
    const mesh = new Mesh(mergeGeometries(geos, false)!, m);
    tracker.geometry(mesh.geometry);
    for (const ge of geos) ge.dispose();
    mesh.castShadow = m !== pavers && m !== grate;
    mesh.receiveShadow = true;
    g.add(mesh);
  }

  // --- Trees: the campus tree, north of the sky bridge. ---
  const { trunk, canopy } = campusTreeGeometry();
  const allTrees = [
    ...TREES.map((t) => ({ ...t, y: 0 })),
    ...PLANTER_TREES.map((t) => { const w = planterWorld((qx0 + qx1 - qw) / 2, t.y); return { x: w.x, z: w.z, s: t.s, y: qh - 0.1 }; }),
  ];
  const trunks = new InstancedMesh(tracker.geometry(trunk), trees.trunk, allTrees.length);
  const canopies = new InstancedMesh(tracker.geometry(canopy), trees.canopy, allTrees.length);
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), tint = new Color();
  allTrees.forEach((t, i) => {
    m.compose(new Vector3(t.x, t.y, t.z), q.setFromAxisAngle(up, t.x * 1.3 + t.z), new Vector3(t.s, t.s, t.s));
    trunks.setMatrixAt(i, m);
    canopies.setMatrixAt(i, m);
    canopies.setColorAt(i, tint.setRGB(0.2 + i * 0.03, 0.38 + i * 0.03, 0.12));
    const h = 1.6 * t.s;
    colliders.push(tracker.collider(physics.createCollider(RAPIER.ColliderDesc.cylinder(h, 0.28 * t.s).setTranslation(t.x, t.y + h, t.z))));
  });
  for (const mesh of [trunks, canopies]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    g.add(mesh);
  }

  scene.add(g);
  return {
    dispose() {
      scene.remove(g);
      for (const c of colliders) physics.removeCollider(c, false);
    },
  };
}
