import { Vector3, type PerspectiveCamera } from 'three';
import { RAPIER } from '../physics/physics';
import { CAMERA, CHARACTER } from '../config';
import { clamp, damp, dampAngle } from '../core/math';

export interface CameraFocus {
  x: number;
  y: number;
  z: number;
  sprinting: boolean;
  /** Increments on every landing; a change triggers the dip. */
  landingSeq: number;
  landingSpeed: number;
  /** How far the character's body sits above `y` (lying on a bed `y` is dropped 0.6 m into the mattress);
   *  the ceiling probe starts from the body so it never begins inside the bed. */
  bodyLift?: number;
}

export interface ThirdPersonCamera {
  /** Smoothed yaw; the character controller moves relative to this. */
  readonly yaw: number;
  /** Current spring-arm length (m); short when a wall is close behind the character. */
  readonly distance: number;
  /** Smoothed pitch (positive: camera above, looking down). */
  readonly pitch: number;
  /** First person: the camera sits at the eyes and looks along yaw / pitch (ball games). */
  readonly firstPerson: boolean;
  /** Faster (0…1) or slower (0…−1) than usual: the view opens up or draws in. */
  rush: number;
  setFirstPerson(on: boolean): void;
  rotate(dxPixels: number, dyPixels: number): void;
  /** Swings the view round by this much (rad): it goes with a vehicle that turns while backing up. */
  turn(angle: number): void;
  /** Ease toward this yaw (and pitch) — scripted views such as the wardrobe. */
  aim(yaw: number, pitch?: number): void;
  update(dt: number, focus: CameraFocus, ignore: RAPIER.Collider | undefined, filter?: (collider: RAPIER.Collider) => boolean): void;
  /** Jump straight to the target state (spawn / teleport), optionally with a new yaw. */
  snap(focus: CameraFocus, yaw?: number): void;
}

const IDENTITY_ROT = { x: 0, y: 0, z: 0, w: 1 };

/**
 * Orbit camera on a spring arm: mouse sets target yaw/pitch, the rig damps toward them,
 * a sphere cast pulls the camera in front of walls instantly and eases it back out.
 */
export function createThirdPersonCamera(camera: PerspectiveCamera, physics: RAPIER.World): ThirdPersonCamera {
  let targetYaw = 0;
  let targetPitch: number = CAMERA.defaultPitch;
  let yaw = 0;
  let pitch: number = CAMERA.defaultPitch;
  let distance: number = CAMERA.distance;
  let fov: number = CAMERA.baseFov;
  let dip = 0;
  let lastLandingSeq = 0;
  let fp = false;
  let rush = 0;
  const pivot = new Vector3();
  const probe = new RAPIER.Ball(CAMERA.probeRadius);
  /** Lying in a loft bed there is only ~0.65 m between mattress and ceiling slab: a smaller probe (still past the
   *  near plane's corners) fits, so the arm can reach out over the room instead of staying pinned at minDistance. */
  const LYING_PROBE = 0.15;
  const lyingProbe = new RAPIER.Ball(LYING_PROBE);
  /** Lying: keep the arm about level so it stays under the slab and looks across at the bed. */
  const LYING_PITCH_MAX = 0.06;
  const dir = { x: 0, y: 0, z: 0 };
  let lastIgnore: RAPIER.Collider | undefined;
  let lastFilter: ((collider: RAPIER.Collider) => boolean) | undefined;
  const upRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  /** Pivot height above the feet, kept under a low ceiling (lying in a loft bed under the dorm ceiling):
   *  above it the spring arm starts outside the room and the view breaks up. */
  const pivotHeightAt = (focus: CameraFocus): number => {
    const lift = focus.bodyLift ?? 0;
    const from = 0.2 + lift, want = CAMERA.pivotHeight, margin = CAMERA.probeRadius + 0.02;
    if (from >= want) return want;
    upRay.origin = { x: focus.x, y: focus.y + from, z: focus.z };
    const hit = physics.castRay(upRay, want - from + margin, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, lastIgnore, undefined, lastFilter);
    if (!hit) return want;
    // Lying (the body is `lift` above y): halfway between the body and the slab, where the small probe fits.
    if (lift > 0) return Math.min(want, (lift + from + hit.timeOfImpact) / 2);
    return Math.max(from, Math.min(want, from + hit.timeOfImpact - margin));
  };

  const place = (): void => {
    const cp = Math.cos(pitch);
    dir.x = Math.sin(yaw) * cp;
    dir.y = Math.sin(pitch);
    dir.z = Math.cos(yaw) * cp;
    if (fp) {
      camera.position.set(pivot.x, pivot.y - 0.05, pivot.z);
      camera.lookAt(pivot.x - dir.x, pivot.y - 0.05 - dir.y, pivot.z - dir.z);
      return;
    }
    camera.position.set(pivot.x + dir.x * distance, pivot.y + dir.y * distance, pivot.z + dir.z * distance);
    camera.lookAt(pivot);
  };

  return {
    get rush() { return rush; },
    set rush(v) { rush = v; },
    get yaw() {
      return yaw;
    },
    get distance() {
      return fp ? 0 : distance;
    },
    get pitch() {
      return pitch;
    },
    get firstPerson() {
      return fp;
    },
    setFirstPerson(on) {
      if (on === fp) return;
      fp = on;
      targetPitch = on ? -0.16 : CAMERA.defaultPitch; // first person: look slightly up (hoop, goal)
      pitch = targetPitch;
    },
    rotate(dx, dy) {
      targetYaw -= dx * CAMERA.sensitivity;
      targetPitch = clamp(targetPitch + dy * CAMERA.sensitivity, fp ? -1.1 : CAMERA.pitchMin, fp ? 1.0 : CAMERA.pitchMax);
    },
    turn(angle) { targetYaw += angle; },
    aim(newYaw, newPitch) {
      targetYaw = newYaw;
      if (newPitch !== undefined) targetPitch = clamp(newPitch, CAMERA.pitchMin, CAMERA.pitchMax);
    },
    snap(focus, newYaw) {
      if (newYaw !== undefined) targetYaw = newYaw;
      yaw = targetYaw;
      pitch = targetPitch;
      pivot.set(focus.x, focus.y + pivotHeightAt(focus), focus.z);
      lastLandingSeq = focus.landingSeq;
      place();
    },
    update(dt, focus, ignore, filter) {
      lastIgnore = ignore;
      lastFilter = filter;
      yaw = dampAngle(yaw, targetYaw, CAMERA.rotationSharpness, dt);
      pitch = damp(pitch, targetPitch, CAMERA.rotationSharpness, dt);

      if (focus.landingSeq !== lastLandingSeq) {
        lastLandingSeq = focus.landingSeq;
        if (focus.landingSpeed > CHARACTER.hardLandingSpeed) {
          dip = -Math.min(CAMERA.landingDipMax, (focus.landingSpeed - CHARACTER.hardLandingSpeed) * CAMERA.landingDipPerMs + 0.05);
        }
      }
      dip = damp(dip, 0, CAMERA.landingDipRecovery, dt);

      pivot.x = damp(pivot.x, focus.x, CAMERA.followSharpnessXZ, dt);
      pivot.z = damp(pivot.z, focus.z, CAMERA.followSharpnessXZ, dt);
      const ph = pivotHeightAt(focus);
      pivot.y = damp(pivot.y, focus.y + ph, CAMERA.followSharpnessY, dt);
      if (ph < CAMERA.pivotHeight) pivot.y = Math.min(pivot.y, focus.y + ph); // never rise through the ceiling
      const pivotY = pivot.y;
      pivot.y += dip;

      if (fp) { place(); pivot.y = pivotY; return; }
      const lying = (focus.bodyLift ?? 0) > 0;
      if (lying && pitch > LYING_PITCH_MAX) pitch = LYING_PITCH_MAX;
      // Spring arm collision.
      const cp = Math.cos(pitch);
      dir.x = Math.sin(yaw) * cp;
      dir.y = Math.sin(pitch);
      dir.z = Math.cos(yaw) * cp;
      const hit = physics.castShape(
        pivot, IDENTITY_ROT, dir, lying ? lyingProbe : probe, 0, CAMERA.distance, false,
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, ignore, undefined, filter,
      );
      // Never push the near plane past a close hit just to maintain an orbit radius.
      const allowed = hit ? Math.max(.001, hit.time_of_impact - .01) : CAMERA.distance;
      distance = allowed < distance ? allowed : damp(distance, allowed, CAMERA.recoverSharpness, dt);

      place();
      pivot.y = pivotY;

      // An upright phone or tablet sees a narrow strip: a wider angle gives back some of the sides.
      const upright = camera.aspect < 1 ? (1 - camera.aspect) * 36 : 0;
      const targetFov = (focus.sprinting ? CAMERA.sprintFov : CAMERA.baseFov) + upright + (rush > 0 ? rush * 16 : rush * 9);
      fov = damp(fov, targetFov, CAMERA.fovSharpness, dt);
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    },
  };
}
