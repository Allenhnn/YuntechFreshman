import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Material, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAPIER } from '../physics/physics';
import type { ResourceTracker } from '../core/resources';
import type { CampusMaterials } from '../campus/campusMaterials';
import type { Ring } from '../campus/campusTypes';
import type { BuildingSource } from './buildingTypes';
import type { HandBuiltBuilding } from './buildingWorld';
import { createPlanTransform } from './planTransform';

/**
 * In front of 管理二館's lobby (使用者 2027-01-02 外觀照): broad steps the width of the porch, at their right a ramp that
 * turns back on itself along the building, stainless rails, and a paved way out to the sidewalk between two of its trees.
 *
 * The lobby's floor is level with the campus, so the ground is let down by LOW before the steps and comes up again to the
 * sidewalk and at both sides. The campus ground is cut open over `mbForecourtRing` (main.ts, with the other sunken grounds).
 * Plan frame of mb.json: +X runs east along the front, +Y out towards 北環路.
 */
const LOW = -0.75;
const RISERS = 5, TREAD = 0.36;
/** The building's face: the porch's edge, and the wing east of it, which stands further out. */
const FACE = 54.5, WING = 55.7, WING_X = 52.1;
const PIT = { x0: 36, x1: 63, y1: 65.6, bank: 3, foot: 59 } as const;
const STEPS = { x0: 41.5, x1: 50.6 } as const;
const PATH = { x0: 41.7, x1: 48.3, end: 67.9 } as const;
/** Ramp: from the landing beside the steps east along the wing (upper run), round, and back (lower run). */
const RAMP = { top: 52.5, turn: 57.2, end: 58.7, y0: 55.85, y1: 57.1, y2: 57.25, y3: 58.5, mid: LOW / 2 } as const;
const RAIL = 0.95;

/** What is cut out of the campus ground, a little in under the building. */
export function mbForecourtRing(src: Pick<BuildingSource, 'transform'>): Ring {
  const xf = createPlanTransform(src);
  return [[PIT.x0, FACE - 0.1], [WING_X - 0.1, FACE - 0.1], [WING_X - 0.1, WING - 0.1], [PIT.x1, WING - 0.1], [PIT.x1, PIT.y1], [PIT.x0, PIT.y1]].flatMap(([x, y]) => xf.toWorld(x!, y!));
}

const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const ground = (x: number, y: number): number =>
  LOW * clamp((PIT.y1 - y) / (PIT.y1 - PIT.foot)) * clamp((x - PIT.x0) / PIT.bank) * clamp((PIT.x1 - x) / PIT.bank);

export function createMbForecourt(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker, mb: HandBuiltBuilding, mats: CampusMaterials): { dispose(): void } {
  const [ox, oz] = mb.planToWorld(0, 0), [px, pz] = mb.planToWorld(1, 0);
  const yaw = -Math.atan2(pz - oz, px - ox);
  const g = new Group();
  g.name = 'MB forecourt';
  g.position.set(ox, 0, oz);
  g.rotation.y = yaw;
  scene.add(g);
  const colliders: RAPIER.Collider[] = [];
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);

  const concrete = tracker.material(new MeshStandardMaterial({ color: 0x9c9d9a, roughness: 0.9 }));
  const tread = tracker.material(new MeshStandardMaterial({ color: 0x6f706e, roughness: 0.9 }));
  const nosing = tracker.material(new MeshStandardMaterial({ color: 0x8f908d, roughness: 0.85 }));
  const steel = tracker.material(new MeshStandardMaterial({ color: 0xc3c7cb, roughness: 0.28, metalness: 0.8 }));
  // The lawn's own material, its picture laid in world metres as the campus ground has it (mound.ts does the same).
  const grass = tracker.material(mats.ground.clone()) as MeshStandardMaterial;
  if (grass.map) { grass.map = tracker.texture(grass.map.clone()); grass.map.repeat.set(1, 1); }

  const parts = new Map<Material, BufferGeometry[]>();
  const put = (m: Material, geo: BufferGeometry): void => { const l = parts.get(m); if (l) l.push(geo); else parts.set(m, [geo]); };
  /** Box between two plan corners from y0 up to y1. */
  const box = (m: Material, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, solid = true): void => {
    const c: [number, number, number] = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    put(m, new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate(...c));
    if (solid) hit(c, [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2]);
  };
  const hit = (c: readonly [number, number, number], h: readonly [number, number, number]): void => {
    const [wx, wz] = mb.planToWorld(c[0], c[2]);
    colliders.push(tracker.collider(physics.createCollider(
      RAPIER.ColliderDesc.cuboid(h[0], h[1], h[2]).setTranslation(wx, c[1], wz).setRotation({ x: turn.x, y: turn.y, z: turn.z, w: turn.w }))));
  };

  // --- Ground: everything sloping you walk on is one mesh for the physics too. ---
  type V = [x: number, h: number, y: number];
  const walk: number[] = [];
  const quads = new Map<Material, { pos: number[]; uv: number[] }>();
  /** Corners anticlockwise seen from above: (x0, y0), (x0, y1), (x1, y1), (x1, y0). */
  const quad = (m: Material, metres: number, a: V, b: V, c: V, d: V): void => {
    const q = quads.get(m) ?? { pos: [], uv: [] };
    quads.set(m, q);
    for (const v of [a, b, c, a, c, d]) {
      const [wx, wz] = mb.planToWorld(v[0], v[2]);
      q.pos.push(...v);
      q.uv.push(wx / metres, (m === grass ? -wz : wz) / metres);
      walk.push(wx, v[1], wz);
    }
  };
  const xs = [PIT.x0, PIT.x0 + PIT.bank, STEPS.x0, PATH.x0, PATH.x1, WING_X - 0.1, RAMP.top, PIT.x1 - PIT.bank, PIT.x1];
  const ys = [FACE - 0.1, WING - 0.1, PIT.foot, PIT.y1];
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < ys.length - 1; j++) {
      const x0 = xs[i]!, x1 = xs[i + 1]!, y0 = ys[j]!, y1 = ys[j + 1]!;
      if (j === 0 && x0 > WING_X - 0.2) continue; // under the wing
      const paved = y1 <= PIT.foot ? x0 >= STEPS.x0 && x1 <= RAMP.top : x0 >= PATH.x0 && x1 <= PATH.x1;
      const at = (x: number, y: number): V => [x, ground(x, y), y];
      quad(paved ? mats.walkway : grass, paved ? 2 : 4, at(x0, y0), at(x0, y1), at(x1, y1), at(x1, y0));
    }
  }
  // Level from there to the sidewalk, over the campus lawn.
  quad(mats.walkway, 2, [PATH.x0, 0.015, PIT.y1], [PATH.x0, 0.015, PATH.end], [PATH.x1, 0.015, PATH.end], [PATH.x1, 0.015, PIT.y1]);

  // The porch's floor, for when the building's inside (which has its own, a little higher) is not loaded.
  quad(concrete, 1, [STEPS.x0, 0.008, 52.8], [STEPS.x0, 0.008, FACE], [WING_X, 0.008, FACE], [WING_X, 0.008, 52.8]);

  // --- What the building stands on, where the ground has gone from its foot. ---
  box(concrete, PIT.x0, FACE - 0.3, WING_X, FACE - 0.01, LOW - 0.1, -0.005);
  box(concrete, WING_X - 0.1, WING - 0.3, PIT.x1, WING + 0.09, LOW - 0.1, 0.01);

  // --- Steps. ---
  const rise = -LOW / RISERS;
  for (let k = 0; k < RISERS - 1; k++) {
    const y = FACE + k * TREAD, top = -(k + 1) * rise;
    box(tread, STEPS.x0, y, STEPS.x1, y + TREAD, LOW - 0.1, top);
    box(nosing, STEPS.x0, y + TREAD - 0.05, STEPS.x1, y + TREAD + 0.006, top - 0.03, top + 0.006, false);
  }
  box(nosing, STEPS.x0, FACE - 0.06, STEPS.x1, FACE + 0.006, -0.03, 0.006, false);

  // --- Ramp. ---
  box(concrete, STEPS.x1, FACE, WING_X, RAMP.y1, LOW - 0.1, 0);
  box(concrete, WING_X, WING + 0.09, RAMP.top, RAMP.y1, LOW - 0.1, 0);
  box(concrete, RAMP.turn, RAMP.y0, RAMP.end, RAMP.y3, LOW - 0.1, RAMP.mid);
  /** A run from height h0 at x0 to h1 at x1, solid down to the ground. */
  const run = (x0: number, h0: number, x1: number, h1: number, y0: number, y1: number): void => {
    const f = LOW - 0.1;
    quad(concrete, 1, [x0, h0, y0], [x0, h0, y1], [x1, h1, y1], [x1, h1, y0]);
    quad(concrete, 1, [x0, f, y1], [x1, f, y1], [x1, h1, y1], [x0, h0, y1]);
    quad(concrete, 1, [x1, f, y0], [x0, f, y0], [x0, h0, y0], [x1, h1, y0]);
  };
  run(RAMP.top, 0, RAMP.turn, RAMP.mid, WING + 0.09, RAMP.y1);
  run(RAMP.top, LOW, RAMP.turn, RAMP.mid, RAMP.y2, RAMP.y3);
  box(concrete, RAMP.top, RAMP.y1, RAMP.turn, RAMP.y2, LOW - 0.1, RAMP.mid, false); // the gap between the runs

  // --- Stainless rails: a hand rail and two below it on round posts. ---
  const bar = (a: Vector3, b: Vector3, r: number): void => {
    const d = b.clone().sub(a), len = d.length();
    put(steel, new CylinderGeometry(r, r, len, 8).applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2));
  };
  const rail = (...line: V[]): void => {
    for (let i = 0; i < line.length - 1; i++) {
      const a = new Vector3(...line[i]!), b = new Vector3(...line[i + 1]!);
      for (const [h, r] of [[RAIL, 0.028], [0.6, 0.016], [0.28, 0.016]] as const) bar(a.clone().setY(a.y + h), b.clone().setY(b.y + h), r);
      const n = Math.max(1, Math.round(a.distanceTo(b) / 1.15));
      for (let k = i ? 1 : 0; k <= n; k++) { const p = a.clone().lerp(b, k / n); bar(p, p.clone().setY(p.y + RAIL), 0.024); }
      const lo = Math.min(a.y, b.y), hi = Math.max(a.y, b.y) + RAIL;
      hit([(a.x + b.x) / 2, (lo + hi) / 2, (a.z + b.z) / 2], [Math.max(0.03, Math.abs(b.x - a.x) / 2), (hi - lo) / 2, Math.max(0.03, Math.abs(b.z - a.z) / 2)]);
    }
  };
  const between = (RAMP.y1 + RAMP.y2) / 2, foot = FACE + (RISERS - 1) * TREAD;
  rail([STEPS.x1 + 0.08, 0, FACE + 0.1], [STEPS.x1 + 0.08, 0, RAMP.y1 - 0.06], [RAMP.top, 0, RAMP.y1 - 0.06], [RAMP.turn, RAMP.mid, between]);
  rail([RAMP.top, LOW, RAMP.y3 - 0.06], [RAMP.turn, RAMP.mid, RAMP.y3 - 0.06], [RAMP.end - 0.06, RAMP.mid, RAMP.y3 - 0.06], [RAMP.end - 0.06, RAMP.mid, WING + 0.2]);
  rail([STEPS.x0 + 0.08, 0, FACE + 0.1], [STEPS.x0 + 0.08, LOW, foot + 0.25]);

  const show = (geo: BufferGeometry, m: Material, cast: boolean): void => {
    const mesh = new Mesh(tracker.geometry(geo), m);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    g.add(mesh);
  };
  for (const [m, { pos, uv }] of quads) {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    show(geo, m, m === concrete);
  }
  for (const [m, list] of parts) show(mergeGeometries(list)!, m, true);
  colliders.push(tracker.collider(physics.createCollider(
    RAPIER.ColliderDesc.trimesh(new Float32Array(walk), Uint32Array.from({ length: walk.length / 3 }, (_, i) => i)))));

  return {
    dispose() {
      for (const c of colliders) physics.removeCollider(c, false);
      g.removeFromParent();
    },
  };
}
