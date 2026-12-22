import { InstancedMesh, Matrix4, type BufferGeometry, type Camera, type Color, type Material, type Mesh, type Scene } from 'three';
import { isTouchDevice } from '../input/touchBridge';

/**
 * Parked scooters and bikes are the same small shape thousands of times over the whole campus. As one mesh they
 * are all drawn whenever any of them is in view: about 0.8 M of the 1.9 M triangles of a frame (measured
 * 2026-12-22, 使用者：手機卡頓). So they are drawn in cells, and only within PARKED_REACH.
 */

/** How far parked vehicles are drawn (m): from there one is some 5 pixels high. */
export const PARKED_REACH = isTouchDevice() ? 75 : 260;
/** How far fence bars and shed posts are drawn (m): on a phone they are thinner than a pixel from there. */
export const THIN_REACH = isTouchDevice() ? 130 : Infinity;
/** Side of a cell (m): small enough that what is behind you is skipped, few enough draw calls. */
const CELL = 60;

interface Watched { mesh: Mesh; reach: number; x: number; y: number; z: number; r: number }
const watched: Watched[] = [];

/** Hides `mesh` (which stays where it is) while all of it is further than `reach` from the camera. */
export function hideBeyond(mesh: Mesh, reach: number): void {
  mesh.updateWorldMatrix(true, false);
  if (mesh instanceof InstancedMesh) mesh.computeBoundingSphere(); else mesh.geometry.computeBoundingSphere();
  const s = (mesh instanceof InstancedMesh ? mesh.boundingSphere! : mesh.geometry.boundingSphere!).clone().applyMatrix4(mesh.matrixWorld);
  watched.push({ mesh, reach, x: s.center.x, y: s.center.y, z: s.center.z, r: s.radius });
}

/** Shares pieces spread over the campus out by cell, to be joined into one mesh each: as one they were all drawn always. */
export function byCell(pieces: readonly BufferGeometry[]): BufferGeometry[][] {
  const cells = new Map<string, BufferGeometry[]>();
  for (const g of pieces) {
    g.computeBoundingSphere();
    const c = g.boundingSphere!.center, key = `${Math.floor(c.x / CELL)},${Math.floor(c.z / CELL)}`;
    const cell = cells.get(key);
    if (cell) cell.push(g); else cells.set(key, [g]);
  }
  return [...cells.values()];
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
    const { mesh, reach, x, y, z, r } = watched[i]!;
    if (!mesh.parent) { watched.splice(i, 1); continue; } // taken down
    mesh.visible = Math.hypot(p.x - x, p.y - y, p.z - z) - r < reach;
  }
}
