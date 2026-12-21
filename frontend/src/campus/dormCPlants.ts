import { Color, CylinderGeometry, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Material, type Scene } from 'three';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import { mulberry32 } from '../core/math';
import { campusTreeGeometry } from './campusWorld';

/**
 * 學生宿舍C 中庭的樹與花（使用者 2026-12-03，在俯視圖上圈的位置）：藍圈種樹（小圈約 1～2 層樓高，C1 北側那個大圈大一點），
 * 紅圈種花（C3 門前右邊草地一圈、C3 與東翼轉角一小圈）。樹用校園同一款樹（campusTreeGeometry，原本約 6 m 高）。
 */
const TREES: readonly { x: number; z: number; s: number }[] = [
  { x: -42.1, z: 327.3, s: 0.8 },
  { x: -35.9, z: 326.6, s: 0.85 },
  { x: -31.4, z: 325.9, s: 0.8 },
  { x: -26.3, z: 324.2, s: 1.35 }, // 大圈
  { x: -40.1, z: 339.5, s: 0.9 },
  { x: -39.3, z: 344.2, s: 0.8 },
  { x: -32.4, z: 342.8, s: 0.85 },
  { x: -15.6, z: 340.6, s: 0.8 },
];
/** Flower beds: centre, half-size along x / z. */
const BEDS: readonly { x: number; z: number; rx: number; rz: number }[] = [
  { x: -8.1, z: 323.1, rx: 1.4, rz: 1.4 },
  { x: 6.8, z: 321.4, rx: 1.1, rz: 0.7 },
];

/** No campus scatter trees right next to the planted ones / beds. */
export function dormCPlantsClearings(): number[][] {
  return [...TREES.map((t) => [t.x, t.z, 2.5]), ...BEDS.map((b) => [b.x, b.z, Math.max(b.rx, b.rz) + 1])].map(([x, z, r]) => [x! - r!, z! - r!, x! + r!, z! - r!, x! + r!, z! + r!, x! - r!, z! + r!]);
}

export function createDormCPlants(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, trees: { trunk: Material; canopy: Material }): { dispose(): void } {
  const meshes: Mesh[] = [];
  const colliders: RAPIER.Collider[] = [];

  // --- Trees (instanced, tinted like the dorm plaza pits) ---
  const { trunk, canopy } = campusTreeGeometry();
  const trunks = new InstancedMesh(tracker.geometry(trunk), trees.trunk, TREES.length);
  const canopies = new InstancedMesh(tracker.geometry(canopy), trees.canopy, TREES.length);
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), tint = new Color();
  TREES.forEach((t, i) => {
    m.compose(new Vector3(t.x, 0, t.z), q.setFromAxisAngle(up, t.x * 1.7 + t.z), new Vector3(t.s, t.s, t.s));
    trunks.setMatrixAt(i, m);
    canopies.setMatrixAt(i, m);
    const k = (i % 4) / 4;
    canopies.setColorAt(i, tint.setRGB(0.17 + k * 0.07, 0.32 + k * 0.1, 0.1 + k * 0.04));
    const h = 1.6 * t.s;
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.cylinder(h, 0.28 * t.s).setTranslation(t.x, h, t.z)));
  });
  for (const mesh of [trunks, canopies]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
    meshes.push(mesh);
  }

  // --- Flower beds: low dark soil mound, leafy clumps, and a scatter of small red / yellow / pink / white blooms ---
  const soil = tracker.material(new MeshStandardMaterial({ color: 0x5a4632, roughness: 1 }));
  const leaf = tracker.material(new MeshStandardMaterial({ color: 0x3f6b2c, roughness: 0.9, flatShading: true }));
  const bloom = tracker.material(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, flatShading: true }));
  const mound = tracker.geometry(new CylinderGeometry(1, 1.06, 0.14, 24).translate(0, 0.07, 0));
  const clump = tracker.geometry(new IcosahedronGeometry(0.22, 0).scale(1, 0.7, 1));
  const flower = tracker.geometry(new IcosahedronGeometry(0.07, 0));
  const colours = [0xd8323a, 0xf2c230, 0xe86aa0, 0xf4f1ea, 0xe0582a].map((c) => new Color(c));
  const rnd = mulberry32(42);
  const clumps: Vector3[] = [], flowers: [Vector3, Color][] = [];
  for (const b of BEDS) {
    const base = new Mesh(mound, soil);
    base.scale.set(b.rx, 1, b.rz);
    base.position.set(b.x, 0, b.z);
    base.receiveShadow = true;
    scene.add(base);
    meshes.push(base);
    const n = Math.round(b.rx * b.rz * 14);
    for (let i = 0; i < n; i++) {
      // Uniform over the ellipse, kept a little inside the soil rim.
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.88;
      const x = b.x + Math.cos(a) * r * b.rx, z = b.z + Math.sin(a) * r * b.rz;
      clumps.push(new Vector3(x, 0.2, z));
      for (let k = 0; k < 3; k++) {
        flowers.push([new Vector3(x + (rnd() - 0.5) * 0.3, 0.3 + rnd() * 0.12, z + (rnd() - 0.5) * 0.3), colours[Math.floor(rnd() * colours.length)]!]);
      }
    }
  }
  const clumpMesh = new InstancedMesh(clump, leaf, clumps.length);
  clumps.forEach((p, i) => clumpMesh.setMatrixAt(i, m.compose(p, q.setFromAxisAngle(up, i), new Vector3(1, 1, 1))));
  const flowerMesh = new InstancedMesh(flower, bloom, flowers.length);
  flowers.forEach(([p, c], i) => {
    flowerMesh.setMatrixAt(i, m.compose(p, q.identity(), new Vector3(1, 1, 1)));
    flowerMesh.setColorAt(i, c);
  });
  for (const mesh of [clumpMesh, flowerMesh]) {
    mesh.castShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
    meshes.push(mesh);
  }

  return {
    dispose(): void {
      for (const mesh of meshes) scene.remove(mesh);
      for (const c of colliders) physics.removeCollider(c, false);
    },
  };
}
