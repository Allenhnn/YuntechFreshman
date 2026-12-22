import { InstancedMesh, Matrix4, type BufferGeometry, type Camera, type Color, type Material, type Scene } from 'three';
import { isTouchDevice } from '../input/touchBridge';

/**
 * Parked scooters and bikes are the same small shape thousands of times over the whole campus. As one mesh they
 * are all drawn whenever any of them is in view: about 0.8 M of the 1.9 M triangles of a frame (measured
 * 2026-12-22, 使用者：手機卡頓). So they are drawn in cells, and only within PARKED_REACH.
 */

/** How far parked vehicles are drawn (m): from there one is 3–5 pixels high. */
export const PARKED_REACH = isTouchDevice() ? 110 : 260;
/** Side of a cell (m): small enough that what is behind you is skipped, few enough draw calls. */
const CELL = 60;

interface Watched { mesh: InstancedMesh; reach: number }
const watched: Watched[] = [];

/** Hides `mesh` (which stays where it is) while all of it is further than `reach` from the camera. */
export function hideBeyond(mesh: InstancedMesh, reach: number): void {
  mesh.computeBoundingSphere();
  watched.push({ mesh, reach });
}

/** One instanced mesh per cell for things that never move, each hidden when far away. */
export function instancedCells(scene: Scene, geometry: BufferGeometry, material: Material, matrices: readonly Matrix4[], colours: readonly Color[] | null, reach: number): InstancedMesh[] {
  const cells = new Map<string, number[]>();
  matrices.forEach((m, i) => {
    const key = `${Math.floor(m.elements[12]! / CELL)},${Math.floor(m.elements[14]! / CELL)}`;
    const cell = cells.get(key);
    if (cell) cell.push(i); else cells.set(key, [i]);
  });
  return [...cells.values()].map((items) => {
    const mesh = new InstancedMesh(geometry, material, items.length);
    items.forEach((i, k) => {
      mesh.setMatrixAt(k, matrices[i]!);
      if (colours) mesh.setColorAt(k, colours[i]!);
    });
    hideBeyond(mesh, reach);
    scene.add(mesh);
    return mesh;
  });
}

/** Every few frames is enough. */
export function hideFarInstances(camera: Camera): void {
  const p = camera.position;
  for (let i = watched.length - 1; i >= 0; i--) {
    const { mesh, reach } = watched[i]!;
    if (!mesh.parent) { watched.splice(i, 1); continue; } // taken down
    const s = mesh.boundingSphere!;
    mesh.visible = p.distanceTo(s.center) - s.radius < reach;
  }
}
