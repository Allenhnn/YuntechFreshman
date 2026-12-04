import { BoxGeometry, CanvasTexture, Group, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, type BufferGeometry, type Material, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';

/**
 * The path between 管理二館 and 管理一館, under the 2F sky bridge (user photos): it is a terrace a
 * metre above the street, not a slab on the lawn.
 *  - South end (by the bridge): two tiled flights side by side climb to it, a mosaic-clad planter
 *    between them and mosaic cheek walls either side, under the bridge's overhang.
 *  - The terrace: salmon floor tiles, mosaic side walls, steel railings along both edges.
 *  - North end: one wide flight down to the courtyard's arcade, dark anti-slip stripes on every
 *    tread, mosaic planter boxes stepping down either side, a drain grate across the foot.
 * World coordinates: the path runs north (−z) along x ≈ −168.85.
 */
const CX = -168.85;
const HALF = 2.45; // terrace half-width (clear of both buildings' walls)
const RISE = 0.15, RUN = 0.3, STEPS = 7;
const H = RISE * STEPS; // terrace height
const SOUTH_FOOT = -135.6; // first riser of the south flights
const SOUTH_TOP = SOUTH_FOOT - RUN * STEPS; // terrace starts
const NORTH_TOP = -151.2; // terrace ends, the wide flight starts down
const NORTH_FOOT = NORTH_TOP - RUN * STEPS;
const BASE = 0.02;

function tex(tracker: ResourceTracker, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, rx: number, ry: number): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d')!);
  const t = tracker.texture(new CanvasTexture(c));
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(rx, ry);
  return t;
}

export function createMgmtPathSteps(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker): { dispose(): void } {
  const g = new Group();
  g.name = 'mgmt-path-steps';
  // Grey-and-white granite mosaic (2 cm chips), the cladding of every wall here.
  const mosaic = tracker.material(new MeshStandardMaterial({ roughness: 0.85, map: tex(tracker, 128, 128, (x) => {
    x.fillStyle = '#9fa19e'; x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) {
      const v = 120 + ((i * 37 + j * 91) % 7) * 14 + (Math.random() * 30 - 15);
      x.fillStyle = `rgb(${v},${v + 2},${v})`;
      x.fillRect(i * 8 + 0.5, j * 8 + 0.5, 7, 7);
    }
  }, 1, 1) }));
  // Salmon square tiles with pale grout (treads and the terrace floor).
  const tile = (rx: number, ry: number): MeshStandardMaterial => tracker.material(new MeshStandardMaterial({ roughness: 0.75, map: tex(tracker, 128, 128, (x) => {
    x.fillStyle = '#e9e1d6'; x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      x.fillStyle = ['#d9a48f', '#d29c87', '#ddb09c'][(i + j * 2) % 3]!;
      x.fillRect(i * 32 + 2, j * 32 + 2, 28, 28);
    }
  }, rx, ry) }));
  const tread = tile(1, 1), floor = tile(1, 1);
  const riser = tracker.material(new MeshStandardMaterial({ color: 0xd8cfc2, roughness: 0.8 }));
  const stripe = tracker.material(new MeshStandardMaterial({ color: 0x3e3f42, roughness: 0.95 }));
  const steel = tracker.material(new MeshStandardMaterial({ color: 0xc9ccd0, roughness: 0.35, metalness: 0.6 }));
  const soil = tracker.material(new MeshStandardMaterial({ color: 0x5b4632, roughness: 1 }));
  const pebbles = tracker.material(new MeshStandardMaterial({ color: 0xcfc6b8, roughness: 1 }));
  const shrub = tracker.material(new MeshStandardMaterial({ color: 0x4f7d3a, roughness: 0.9 }));
  const grate = tracker.material(new MeshStandardMaterial({ roughness: 0.6, metalness: 0.4, map: tex(tracker, 64, 64, (x) => {
    x.fillStyle = '#2b2d30'; x.fillRect(0, 0, 64, 64);
    x.fillStyle = '#7d8186'; for (let i = 0; i < 64; i += 8) x.fillRect(i, 0, 3, 64);
    x.fillRect(0, 30, 64, 4);
  }, 18, 1) }));

  // Boxes by material, merged; solid ones get a collider.
  const parts = new Map<Material, BufferGeometry[]>();
  const colliders: RAPIER.Collider[] = [];
  const box = (m: Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, solid = true): void => {
    const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), d = Math.abs(z1 - z0);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
    const geo = new BoxGeometry(w, h, d);
    // World-scaled UVs so the tiles and mosaic keep their size on every box.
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
  const xL = CX - HALF, xR = CX + HALF, wall = 0.22;

  // --- Terrace: mosaic walls round a fill, tiled floor on top. ---
  box(mosaic, xL, xR, BASE, BASE + H - 0.03, NORTH_TOP, SOUTH_TOP);
  box(floor, xL, xR, BASE + H - 0.03, BASE + H, NORTH_TOP, SOUTH_TOP, false);
  // Railings along both long edges: posts every 1.5 m, a top rail and a mid rail.
  for (const x of [xL + 0.06, xR - 0.06]) {
    for (let z = SOUTH_TOP - 0.1; z > NORTH_TOP; z -= 1.5) box(steel, x - 0.025, x + 0.025, BASE + H, BASE + H + 0.95, z - 0.025, z + 0.025, false);
    box(steel, x - 0.03, x + 0.03, BASE + H + 0.92, BASE + H + 0.98, NORTH_TOP + 0.1, SOUTH_TOP - 0.1);
    box(steel, x - 0.015, x + 0.015, BASE + H + 0.45, BASE + H + 0.48, NORTH_TOP + 0.1, SOUTH_TOP - 0.1, false);
  }

  // --- South end: two flights with a mosaic planter between, cheek walls outside. ---
  const planterW = 0.9, planterX0 = CX - 0.15 - planterW / 2, planterX1 = CX - 0.15 + planterW / 2;
  const flights: [number, number][] = [[xL + wall, planterX0], [planterX1, xR - wall]];
  for (const [a, b] of flights) {
    for (let k = 0; k < STEPS; k++) {
      const z0 = SOUTH_FOOT - k * RUN, top = BASE + (k + 1) * RISE;
      box(riser, a, b, BASE, top - 0.025, z0 - RUN, z0);
      box(tread, a, b, top - 0.025, top, z0 - RUN, z0 + 0.02, false);
      box(stripe, a + 0.05, b - 0.05, top, top + 0.004, z0 - 0.09, z0 - 0.03, false);
    }
  }
  // Cheek walls: full height plus a 0.45 m upstand, running the flight and a little past it.
  for (const [a, b] of [[xL, xL + wall], [xR - wall, xR]] as [number, number][]) {
    box(mosaic, a, b, BASE, BASE + H + 0.45, SOUTH_TOP, SOUTH_FOOT + 0.3);
  }
  // The planter between the flights: mosaic box, soil and shrubs, stepping above the treads.
  box(mosaic, planterX0, planterX1, BASE, BASE + H + 0.45, SOUTH_TOP + 0.2, SOUTH_FOOT + 0.3);
  box(soil, planterX0 + 0.08, planterX1 - 0.08, BASE + H + 0.4, BASE + H + 0.43, SOUTH_TOP + 0.28, SOUTH_FOOT + 0.22, false);
  for (let z = SOUTH_FOOT; z > SOUTH_TOP + 0.3; z -= 0.6) box(shrub, CX - 0.15 - 0.28, CX - 0.15 + 0.28, BASE + H + 0.43, BASE + H + 0.85, z - 0.55, z - 0.05, false);

  // --- North end: the wide flight down with anti-slip stripes, planter boxes, the drain grate. ---
  const nA = xL + 0.75, nB = xR - 0.75; // planter boxes take 0.75 m each side
  for (let k = 0; k < STEPS; k++) {
    const z0 = NORTH_TOP - k * RUN, top = BASE + H - k * RISE;
    box(riser, nA, nB, BASE, top - 0.025, z0 - RUN, z0);
    box(tread, nA, nB, top - 0.025, top, z0 - RUN - 0.02, z0, false);
    // Two dark stripes near each nosing.
    for (const s of [0.04, 0.12]) box(stripe, nA + 0.08, nB - 0.08, top, top + 0.004, z0 - RUN + s, z0 - RUN + s + 0.05, false);
  }
  // Planter boxes either side, stepping down in three blocks, filled with pebbles and a shrub.
  for (const [a, b] of [[xL, nA], [nB, xR]] as [number, number][]) {
    for (let j = 0; j < 3; j++) {
      const z1 = NORTH_TOP - j * (RUN * STEPS / 3), z0 = z1 - RUN * STEPS / 3;
      const top = BASE + H + 0.4 - j * (H / 3);
      box(mosaic, a, b, BASE, top, z0, z1);
      box(j === 1 ? soil : pebbles, a + 0.08, b - 0.08, top, top + 0.02, z0 + 0.08, z1 - 0.08, false);
      if (j === 1) box(shrub, a + 0.12, b - 0.12, top + 0.02, top + 0.4, z0 + 0.15, z1 - 0.15, false);
    }
  }
  box(grate, xL, xR, BASE, BASE + 0.012, NORTH_FOOT - 0.45, NORTH_FOOT - 0.05, false);

  for (const [m, geos] of parts) {
    const mesh = new Mesh(mergeGeometries(geos, false)!, m);
    tracker.geometry(mesh.geometry);
    for (const ge of geos) ge.dispose();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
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
