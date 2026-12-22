import RAPIER from '@dimforge/rapier3d-compat';
import { FIXED_DT } from '../config';

export { RAPIER };

export async function initPhysics(): Promise<RAPIER.World> {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = FIXED_DT;
  // After each step Rapier 0.21 goes through every collider twice in JS, looking for ones made or removed inside the
  // engine. Only torn soft bodies do that and we have none; with thousands of colliders it was a quarter of a
  // phone's frame (measured 2026-12-22).
  world.mapNewSoftBodies = () => {};
  return world;
}
