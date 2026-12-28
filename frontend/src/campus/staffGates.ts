import { BoxGeometry, CylinderGeometry, Group, Mesh, PlaneGeometry, type BufferGeometry, type Material, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { keepSeparate } from '../core/staticMerge';
import type { ResourceTracker } from '../core/resources';
import { markNavPassable } from '../game/navGrid';
import { RAPIER } from '../physics/physics';
import { quarterParts } from './quarterParts';
import { HOMES } from './staffHomes';
import { createStoneKit, world } from './stoneKit';

/**
 * 學人宿舍靠環校道路的兩個出入口（使用者 2026-12-27）：北邊的車道是鐵柵欄推拉門，小警衛亭旁是柵欄機。平常關著，只出不進——
 * 從宿舍裡走近會自動打開，外面的人（玩家、路人、腳踏車）都進不去；只有向警衛出示教師執照（staffGuard.ts），柵欄機才會讓玩家進去。
 *
 * All in the HOMES frame: u grows toward the ring road, v toward the south. The way through a gate is u0 → u1, between v0 and v1.
 */
interface Gate { kind: 'slide' | 'boom'; u0: number; u1: number; v0: number; v1: number }
const GATES: readonly Gate[] = [
  { kind: 'slide', u0: 87.5, u1: 88.15, v0: 98.6, v1: 108.8 },
  { kind: 'boom', u0: 87.9, u1: 89.6, v0: 227.1, v1: 233.75 }, // from the fence out to the arm, so nobody steps round its post
];
const toUV = (x: number, z: number): [number, number] => { const dx = x - HOMES.o[0], dz = z - HOMES.o[1]; return [dx * HOMES.c - dz * HOMES.s, dx * HOMES.s + dz * HOMES.c]; };

/** The houses' side of the iron fence, as far as the walls round it. */
export function insideStaff(x: number, z: number): boolean {
  const [u, v] = toUV(x, z);
  return u < 88 && u > -120 && v > -24 && v < 298.4 - 0.083 * u;
}
/** The guard is holding the barrier open for the player. */
let admitted = false;
/** Where a walk from (x, z) to `goal` has to end when it would lead in from outside: in front of the nearer gate. */
export function staffDetour<T extends { x: number; z: number }>(x: number, z: number, goal: T): T {
  if (admitted || insideStaff(x, z) || !insideStaff(goal.x, goal.z)) return goal;
  const [u, v] = toUV(x, z);
  const g = GATES.reduce((a, b) => (Math.hypot(b.u1 - u, (b.v0 + b.v1) / 2 - v) < Math.hypot(a.u1 - u, (a.v0 + a.v1) / 2 - v) ? b : a));
  const [gx, gz] = world(HOMES, g.u1 + 1.5, (g.v0 + g.v1) / 2);
  return { ...goal, x: gx, z: gz };
}

/** `turnedAway`: at the barrier beside the guard; `blocked`: at the sliding gate; `entered`: let in and through. */
export type StaffGateEvent = 'opened' | 'blocked' | 'turnedAway' | 'entered';
export interface StaffGates {
  /** `leaving(x, z)`: someone is on their way out through the gate there. */
  update(dt: number, time: number, px: number, pz: number, leaving: (x: number, z: number) => boolean): StaffGateEvent | null;
  /** The barrier stays up until the player is through, or has gone away. */
  admit(): void;
  dispose(): void;
}

const NEAR = 6, GIVE_UP = 45, SLIDE = 4.75, LIFT = 1.4;

export function createStaffGates(scene: Scene, physics: RAPIER.World, tracker: ResourceTracker): StaffGates {
  const kit = createStoneKit(scene, physics, tracker), { M, std } = kit, { words } = quarterParts(kit), s = kit.site(HOMES, '學人宿舍出口閘門');
  const iron = std(0x1f2224, { roughness: 0.55 }), rail = std(0x6d7072, { roughness: 0.5, metalness: 0.4 });
  const plate = words(1.5, 0.62, [['只出不進', 0.46, 0.36], ['EXIT ONLY', 0.24, 0.77]], '#ffffff', '#b3201a'), small = words(1.2, 0.36, [['禁止進入', 0.62, 0.52]], '#ffffff', '#b3201a');
  const into = (group: Group, geo: BufferGeometry, mat: Material, u = 0, y = 0, v = 0, turn = 0): void => {
    const m = new Mesh(tracker.geometry(geo), mat); m.position.set(u, y, v); m.rotation.y = turn; m.castShadow = true; m.receiveShadow = true; group.add(m);
  };
  const moving = (): Group => { const g = keepSeparate(new Group()); s.root.add(g); return g; };

  const gates = GATES.map((g) => {
    const mid = (g.v0 + g.v1) / 2;
    let pose: (t: number) => void;
    if (g.kind === 'slide') {
      // Two leaves in the pattern of the fence, on a rail just inside it; they slide apart behind the fence.
      const U = 87.6, L = mid - g.v0 - 0.02, leaves = ([-1, 1] as const).map((k) => {
        const leaf = moving(), bars: BufferGeometry[] = [], c = (k * L) / 2;
        for (let v = 0.12; v < L - 0.05; v += 0.15) bars.push(new BoxGeometry(0.022, 1.42, 0.022).translate(0, 0.92, k * v));
        for (const y of [0.2, 0.34, 1.52, 1.66]) bars.push(new BoxGeometry(0.05, 0.05, L).translate(0, y, c));
        for (const v of [0.04, L / 2, L - 0.04]) bars.push(new BoxGeometry(0.06, 1.62, 0.07).translate(0, 0.94, k * v));
        for (const v of [0.5, L - 0.5]) bars.push(new CylinderGeometry(0.08, 0.08, 0.05, 14).rotateZ(Math.PI / 2).translate(0, 0.12, k * v));
        const geo = mergeGeometries(bars); for (const b of bars) b.dispose();
        if (geo) into(leaf, geo, iron);
        into(leaf, new BoxGeometry(0.02, 0.66, 1.54), M.white, 0.035, 1.02, c); into(leaf, new PlaneGeometry(1.5, 0.62), plate, 0.05, 1.02, c, Math.PI / 2);
        leaf.position.set(U, 0, mid);
        return { leaf, k };
      });
      s.add(new BoxGeometry(0.07, 0.03, g.v1 - g.v0 + 2 * SLIDE), rail, U, 0.06, mid, 0, false);
      pose = (t) => { for (const { leaf, k } of leaves) leaf.position.z = mid + k * SLIDE * t; };
    } else {
      // The arm of the yellow barrier post (staffQuarter.ts), down across the lane.
      const arm = moving(), n = 10, len = 6.1 / n;
      arm.position.set(89.4, 0.98, 233.5);
      for (let i = 0; i < n; i++) into(arm, new BoxGeometry(0.09, 0.11, len), i % 2 ? M.white : M.orange, 0, 0, -(i + 0.5) * len);
      for (const [u, turn] of [[0.02, Math.PI / 2], [-0.02, -Math.PI / 2]] as const) into(arm, new PlaneGeometry(1.2, 0.36), small, u, -0.25, -3.1, turn);
      pose = (t) => { arm.rotation.x = LIFT * t; };
    }
    const [x, z] = world(HOMES, (g.u0 + g.u1) / 2, mid), a = Math.atan2(HOMES.s, HOMES.c) / 2;
    // Routes may lead out this way; the ones leading in are cut short by `staffDetour`.
    const block = markNavPassable(physics.createCollider(RAPIER.ColliderDesc.cuboid((g.u1 - g.u0) / 2, 1.2, (g.v1 - g.v0) / 2).setTranslation(x, 1.2, z).setRotation({ x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) })));
    return { g, x, z, block, pose, t: 0, free: false };
  });
  const built = kit.finish();

  const move = (q: (typeof gates)[number], dt: number, want: number): void => {
    const step = dt / 1.6;
    if (q.t !== want) { q.t += Math.max(-step, Math.min(step, want - q.t)); q.pose(q.t * q.t * (3 - 2 * q.t)); }
  };
  let told = -Infinity, entered = false;
  admitted = false;
  return {
    admit() { admitted = true; entered = false; },
    update(dt, time, px, pz, leaving) {
      let event: StaffGateEvent | null = null;
      const [u, v] = toUV(px, pz);
      for (const q of gates) {
        const { g } = q, beside = Math.max(0, g.v0 - v, v - g.v1), inner = u < g.u1 + 0.1;
        const close = beside < 1.5 && u > g.u0 - NEAR && u < g.u1 + 1.2;
        // It lets go of the way only for someone coming from the houses, until they are clear of it.
        if (admitted && g.kind === 'boom') {
          if (!q.free) { q.free = true; q.block.setEnabled(false); event = 'opened'; }
          if (!entered && beside < 1.5 && u < g.u0 - 1.5 && u > g.u0 - NEAR - 4) { entered = true; event = 'entered'; }
          if ((entered && !close) || Math.hypot(px - q.x, pz - q.z) > GIVE_UP) admitted = false;
          else { move(q, dt, 1); continue; }
        }
        if (!q.free && inner && close) { q.free = true; q.block.setEnabled(false); event = 'opened'; }
        else if (q.free && !close) { q.free = false; q.block.setEnabled(true); }
        if (!q.free && !inner && beside < 0.5 && u < g.u1 + 1.6 && time - told > 5) { told = time; event = g.kind === 'boom' ? 'turnedAway' : 'blocked'; }
        move(q, dt, q.free || leaving(q.x, q.z) ? 1 : 0);
      }
      return event;
    },
    dispose() { for (const q of gates) physics.removeCollider(q.block, false); built.dispose(); },
  };
}
