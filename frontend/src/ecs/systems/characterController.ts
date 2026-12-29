import { query, type World } from 'bitecs';
import { RAPIER } from '../../physics/physics';
import { BIKE, CHARACTER, MAX_ENTITIES } from '../../config';
import { DEG2RAD, clamp, dampAngle } from '../../core/math';
import { Action, type Input } from '../../input/input';
import { CharacterMotor, PhysicsBody, Player, Transform, Velocity } from '../components';
import { bodies, colliders } from '../registry';

const C = CHARACTER;
/** Derived from jump height and time-to-apex: g = 2h/t², v0 = 2h/t. */
const GRAVITY = (2 * C.jumpHeight) / (C.timeToApex * C.timeToApex);
const JUMP_VELOCITY = (2 * C.jumpHeight) / C.timeToApex;
/** Capsule centre sits this far above the feet. */
export const CAPSULE_CENTER_OFFSET = C.capsuleHalfHeight + C.capsuleRadius;

/** What sticks out of the rider's capsule on a bike or scooter (m from the rider, along and across the heading). */
export interface VehicleBody {
  front: number;
  rear: number;
  /** Handlebar tips: this far ahead, this far to each side. */
  bar: number;
  barHalf: number;
}

/** Tester-mode movement modifiers (dev builds). */
export interface MoveModifiers {
  /** No gravity: Space rises, C descends. */
  fly: boolean;
  /** Ignore all collision (only meaningful while flying). */
  noclip: boolean;
  /** Multiplies walk / sprint / fly speed. */
  speed: number;
  /** Riding a bike: faster, steers along its heading, cannot jump. */
  bike?: boolean;
  /** On a vehicle: S brakes, then backs up with the nose where it is (使用者：倒車，不是直接掉頭往後騎). */
  reverse?: boolean;
  /** The ridden bike's own extent: its wheels and bars stay out of walls too. */
  body?: VehicleBody | null;
  /** Footprints the bike may not enter (door gaps would otherwise let it indoors). */
  blocked?: ((x: number, z: number) => boolean) | null;
  /** Water a vehicle stops at: tested this far ahead of the rider, the way it rolls. */
  wet?: ((x: number, z: number) => boolean) | null;
  wetReach?: number;
  /** Space is taken by a mini-game: no jumping. */
  noJump?: boolean;
  /** Walks this way by itself (world x / z, length 0…1) instead of following the keys: standing in a queue. */
  drive?: { x: number; z: number } | null;
}

const NORMAL: MoveModifiers = { fly: false, noclip: false, speed: 1 };
/** Base flying speed (m/s) before sprint and the tester multiplier. */
const FLY_SPEED = 8;
/** Heights above the ground where a bike is tested against walls: over the kerbs it can climb, and at the bars. */
const VEHICLE_PROBE_HEIGHTS = [0.5, 0.85] as const;
/** Gap kept between a bike and a wall's collider (m): wall bases, tiles and pilasters are drawn up to about 0.2 m proud of it. */
const VEHICLE_GAP = 0.22;

export interface CharacterControllerSystem {
  /**
   * `pressed` are the action bits pressed since the previous fixed step. `filter` can exclude
   * colliders per call (e.g. the campus ground while the player is over a basement).
   */
  update(world: World, dt: number, pressed: number, cameraYaw: number, filter?: (collider: RAPIER.Collider) => boolean, mods?: MoveModifiers): void;
  /** Whether a bike ridden from (x, feet y, z) facing `yaw` is clear of every wall. */
  vehicleFits(eid: number, x: number, y: number, z: number, yaw: number, body: VehicleBody, filter?: (collider: RAPIER.Collider) => boolean): boolean;
  dispose(): void;
}

export function createCharacterControllerSystem(physics: RAPIER.World, input: Input): CharacterControllerSystem {
  const kcc = physics.createCharacterController(C.skinOffset);
  kcc.setUp({ x: 0, y: 1, z: 0 });
  kcc.setMaxSlopeClimbAngle(C.maxSlopeClimbDeg * DEG2RAD);
  kcc.setMinSlopeSlideAngle(C.minSlopeSlideDeg * DEG2RAD);
  kcc.enableAutostep(C.autostepHeight, C.autostepMinWidth, false);
  kcc.enableSnapToGround(C.snapToGround);
  kcc.setSlideEnabled(true);
  kcc.setApplyImpulsesToDynamicBodies(true);

  // Rapier's sweep is a little imprecise: on a dead level floor it lifts or drops the capsule a few mm to 2 cm and halts
  // it for a frame now and then (使用者：活動中心地下室走路卡卡的，像在走樓梯). While the floor all round the feet is level the
  // height is therefore set from the floor itself. Anything in the way (step, wall, ramp) hands back to Rapier for HOLD
  // steps, so climbing is as before.
  const FLAT_R = 0.2, FLAT_TOL = 0.002, FLAT_FIX = 0.04, HOLD = 10;
  const flat = new Uint8Array(MAX_ENTITIES), hold = new Uint8Array(MAX_ENTITIES);
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  type Filter = ((collider: RAPIER.Collider) => boolean) | undefined;
  const floorUnder = (x: number, y: number, z: number, self: RAPIER.Collider, filter: Filter): number => {
    ray.origin.x = x; ray.origin.y = y; ray.origin.z = z;
    const hit = physics.castRay(ray, CAPSULE_CENTER_OFFSET + 0.3, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, self, undefined, filter);
    return hit ? y - hit.timeOfImpact : NaN;
  };
  /** Height of the floor under a capsule centred there, NaN unless it is level all round. */
  const levelFloor = (x: number, y: number, z: number, self: RAPIER.Collider, filter: Filter): number => {
    const f = floorUnder(x, y, z, self, filter);
    for (let k = 0; k < 4; k++) {
      const e = floorUnder(x + (k === 0 ? FLAT_R : k === 1 ? -FLAT_R : 0), y, z + (k === 2 ? FLAT_R : k === 3 ? -FLAT_R : 0), self, filter);
      if (!(Math.abs(e - f) <= FLAT_TOL)) return NaN;
    }
    return f;
  };

  const feeler = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  const push = { x: 0, z: 0 };
  /**
   * Feels from the rider out to the ends of the bike. False when nothing is in the way; otherwise `push` is the
   * shift that takes the deepest end back out of its wall. Ground the bike can ride up does not count.
   */
  const vehicleHits = (x: number, feet: number, z: number, yaw: number, b: VehicleBody, self: RAPIER.Collider, filter: Filter): boolean => {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const walkable = Math.cos(C.maxSlopeClimbDeg * DEG2RAD);
    let deepest = 0;
    /** From `along` ahead of the rider and `side` across, toward the unit direction (dx, dz). */
    const feel = (along: number, side: number, dx: number, dz: number, length: number): void => {
      const reach = length + VEHICLE_GAP;
      for (const h of VEHICLE_PROBE_HEIGHTS) {
        // On a ramp the feeler meets the slope itself: look again from higher up.
        for (let lift = 0; lift < 3; lift++) {
          feeler.origin.x = x + s * along + c * side; feeler.origin.y = feet + h + lift * 0.4; feeler.origin.z = z + c * along - s * side;
          feeler.dir.x = dx; feeler.dir.z = dz;
          const hit = physics.castRayAndGetNormal(feeler, reach, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, self, undefined, filter);
          if (!hit) break;
          if (Math.abs(hit.normal.y) > walkable) continue;
          const flat = Math.hypot(hit.normal.x, hit.normal.z);
          let nx = -dx, nz = -dz;
          if (flat > 1e-3) {
            const flip = hit.normal.x * dx + hit.normal.z * dz > 0 ? -1 : 1;
            nx = (hit.normal.x / flat) * flip; nz = (hit.normal.z / flat) * flip;
          }
          const depth = (reach - hit.timeOfImpact) * -(nx * dx + nz * dz);
          if (depth > deepest) { deepest = depth; push.x = nx * depth; push.z = nz * depth; }
          break;
        }
      }
    };
    for (const side of [0, -0.1, 0.1]) feel(0, side, s, c, b.front);
    for (const side of [-b.barHalf, b.barHalf]) feel(0, side, s, c, b.bar);
    feel(0, 0, -s, -c, b.rear);
    // Riding along a wall: the bar ends, sideways.
    for (const side of [1, -1]) feel(b.bar, 0, c * side, -s * side, b.barHalf);
    return deepest > 1e-3;
  };

  const desired = { x: 0, y: 0, z: 0 };
  const next = { x: 0, y: 0, z: 0 };

  return {
    update(world, dt, pressed, cameraYaw, filter, mods = NORMAL) {
      const held = input.held();
      for (const eid of query(world, [Player, Transform, Velocity, CharacterMotor, PhysicsBody])) {
        const body = bodies[eid];
        const collider = colliders[eid];
        if (!body || !collider) continue;

        Transform.prevX[eid] = Transform.x[eid]!;
        Transform.prevY[eid] = Transform.y[eid]!;
        Transform.prevZ[eid] = Transform.z[eid]!;
        Transform.prevRotY[eid] = Transform.rotY[eid]!;

        // Camera-relative move direction. Camera forward on XZ = (-sin yaw, -cos yaw).
        let ix = ((held & Action.Right) ? 1 : 0) - ((held & Action.Left) ? 1 : 0);
        let iz = ((held & Action.Forward) ? 1 : 0) - ((held & Action.Back) ? 1 : 0);
        const drive = mods.drive ?? null;
        const inputLen = drive ? Math.hypot(drive.x, drive.z) : Math.hypot(ix, iz);
        let dirX = drive?.x ?? 0;
        let dirZ = drive?.z ?? 0;
        if (!drive && inputLen > 0) {
          ix /= inputLen;
          iz /= inputLen;
          const sin = Math.sin(cameraYaw);
          const cos = Math.cos(cameraYaw);
          dirX = ix * cos - iz * sin;
          dirZ = -ix * sin - iz * cos;
        }

        // 倒車: S on its own brakes and then rolls back along the heading; left / right swing the tail that way.
        const backing = !!mods.bike && !!mods.reverse && !drive && inputLen > 0 && iz < 0;
        const rolling = backing ? Velocity.x[eid]! * Math.sin(Transform.rotY[eid]!) + Velocity.z[eid]! * Math.cos(Transform.rotY[eid]!) : 0;
        const braking = backing && rolling > 0.3;
        if (backing) {
          const heading = Transform.rotY[eid]! + Math.sign(ix) * BIKE.reverseTurn * clamp(-rolling / 1.5, 0, 1) * dt;
          Transform.rotY[eid] = heading;
          dirX = -Math.sin(heading);
          dirZ = -Math.cos(heading);
        }

        // A bike rolls along its heading, which swings toward the steering direction.
        if (mods.bike && !backing && inputLen > 0 && mods.speed > 0) { // held still (getting on): no turning either
          const heading = dampAngle(Transform.rotY[eid]!, Math.atan2(dirX, dirZ), BIKE.turnSharpness, dt);
          Transform.rotY[eid] = heading;
          dirX = Math.sin(heading);
          dirZ = Math.cos(heading);
        }

        const grounded = CharacterMotor.grounded[eid] === 1;
        const sprinting = !drive && !backing && inputLen > 0 && (held & Action.Sprint) !== 0;
        CharacterMotor.sprinting[eid] = sprinting ? 1 : 0;

        // Horizontal: move toward target velocity with separate accel / decel rates.
        const speed = (mods.bike ? (sprinting ? BIKE.sprintSpeed : BIKE.speed) : mods.fly ? FLY_SPEED * (sprinting ? 2 : 1) : sprinting ? C.sprintSpeed : C.walkSpeed) * mods.speed;
        const target = braking ? 0 : backing ? BIKE.reverseSpeed * mods.speed : speed;
        const targetVX = dirX * target;
        const targetVZ = dirZ * target;
        let rate = mods.bike
          ? speed / (braking ? BIKE.decelTime : backing ? BIKE.accelTime * 3 : inputLen > 0 ? BIKE.accelTime : BIKE.decelTime)
          : inputLen > 0 ? speed / C.accelTime : Math.max(speed, C.sprintSpeed) / C.decelTime;
        if (!grounded && !mods.fly) rate *= C.airControl;
        let vx = Velocity.x[eid]!;
        let vz = Velocity.z[eid]!;
        const ddx = targetVX - vx;
        const ddz = targetVZ - vz;
        const gap = Math.hypot(ddx, ddz);
        const maxStep = rate * dt;
        if (gap <= maxStep) {
          vx = targetVX;
          vz = targetVZ;
        } else {
          vx += (ddx / gap) * maxStep;
          vz += (ddz / gap) * maxStep;
        }

        // Vertical: coyote time, jump buffer, asymmetric gravity, variable jump height.
        let coyote = grounded ? C.coyoteTime : Math.max(0, CharacterMotor.coyote[eid]! - dt);
        let jumpBuffer = (pressed & Action.Jump) && !mods.bike && !mods.noJump ? C.jumpBufferTime : Math.max(0, CharacterMotor.jumpBuffer[eid]! - dt);
        let vy = Velocity.y[eid]!;
        if (mods.fly) {
          vy = (((held & Action.Jump) ? 1 : 0) - ((held & Action.Down) ? 1 : 0)) * FLY_SPEED * mods.speed * (sprinting ? 2 : 1);
          jumpBuffer = 0;
          coyote = C.coyoteTime; // the animation system then shows walk / run instead of a fall
        } else if (jumpBuffer > 0 && coyote > 0) {
          vy = JUMP_VELOCITY;
          jumpBuffer = 0;
          coyote = 0;
          CharacterMotor.jumpSeq[eid] = (CharacterMotor.jumpSeq[eid]! + 1) & 0xffff;
        } else if (grounded && vy <= 0) {
          vy = -1; // keep a slight downward bias so ground contact stays continuous
        } else {
          const mul = vy < 0 ? C.fallGravityMul : (held & Action.Jump) ? 1 : C.lowJumpGravityMul;
          vy = Math.max(vy - GRAVITY * mul * dt, -C.terminalVelocity);
        }

        desired.x = vx * dt;
        desired.y = vy * dt;
        desired.z = vz * dt;
        const cur = body.translation();
        let moved = desired;
        let nowGrounded = false;
        if (!mods.noclip) {
          // Auto-step only from the ground; mid-air it would silently add 0.35 m to the jump height.
          if (grounded && !mods.fly) kcc.enableAutostep(C.autostepHeight, C.autostepMinWidth, false);
          else kcc.disableAutostep();
          // Snapping would pull a hovering flyer back down onto the floor.
          if (mods.fly) kcc.disableSnapToGround();
          else kcc.enableSnapToGround(C.snapToGround);
          const want = Math.hypot(desired.x, desired.z);
          const level = flat[eid] === 1 && grounded && vy <= 0 && !mods.fly;
          flat[eid] = 0;
          if (level) desired.y = 0; // no pressing into the floor: that is what stops it for a frame
          kcc.computeColliderMovement(collider, desired, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, filter);
          moved = kcc.computedMovement();
          const blocked = Math.hypot(moved.x, moved.z) < want * (level ? 0.98 : 0.9);
          if (level) {
            desired.y = vy * dt;
            if (blocked) {
              kcc.computeColliderMovement(collider, desired, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, filter);
              moved = kcc.computedMovement();
            }
          }
          nowGrounded = kcc.computedGrounded();
          if (blocked) hold[eid] = HOLD;
          else if (hold[eid]) hold[eid]!--;
          if (nowGrounded && vy <= 0 && !hold[eid] && !mods.fly) {
            const at = levelFloor(cur.x + moved.x, cur.y + moved.y, cur.z + moved.z, collider, filter) + CAPSULE_CENTER_OFFSET + C.skinOffset;
            if (Math.abs(at - cur.y - moved.y) < FLAT_FIX) {
              moved = { x: moved.x, y: at - cur.y, z: moved.z };
              flat[eid] = 1;
            }
          }
        }
        next.x = cur.x + moved.x;
        next.y = cur.y + moved.y;
        next.z = cur.z + moved.z;
        if (mods.blocked?.(next.x, next.z) && !mods.blocked(cur.x, cur.z)) {
          next.x = cur.x;
          next.z = cur.z;
          vx = 0;
          vz = 0;
        }
        // The capsule is only the rider: push the bike's wheels and bars back out of walls as well. If there is no
        // room for that, neither the move nor the turn happens (unless the bike was already stuck: then let it out).
        if (mods.bike && mods.body && !mods.noclip) {
          const b = mods.body, up = CAPSULE_CENTER_OFFSET;
          const hits = (): boolean => vehicleHits(next.x, next.y - up, next.z, Transform.rotY[eid]!, b, collider, filter);
          let stuck = hits();
          for (let k = 0; k < 3 && stuck; k++) {
            desired.x = next.x - cur.x + push.x;
            desired.y = next.y - cur.y;
            desired.z = next.z - cur.z + push.z;
            kcc.computeColliderMovement(collider, desired, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, filter);
            const back = kcc.computedMovement();
            next.x = cur.x + back.x;
            next.z = cur.z + back.z;
            stuck = hits();
          }
          const entered = !!mods.blocked?.(next.x, next.z) && !mods.blocked(cur.x, cur.z);
          if (entered || (stuck && !vehicleHits(cur.x, cur.y - up, cur.z, Transform.prevRotY[eid]!, b, collider, filter))) {
            next.x = cur.x;
            next.z = cur.z;
            Transform.rotY[eid] = Transform.prevRotY[eid]!;
            vx = 0;
            vz = 0;
          }
        }
        // 車輛不能進水 (使用者 2026-12-29): it stops at the edge, and turns or backs away from there.
        // (Last: being pushed out of a steep bank counts as a move too.)
        if (mods.wet && !mods.noclip) {
          const mx = next.x - cur.x, mz = next.z - cur.z, m = Math.hypot(mx, mz), reach = mods.wetReach ?? 0;
          const into = (ax: number, az: number): boolean => {
            const l = Math.hypot(ax, az);
            return l > 1e-5 && (mods.wet!(cur.x + ax, cur.z + az) || mods.wet!(cur.x + ax + (ax / l) * reach, cur.z + az + (az / l) * reach));
          };
          if (m > 1e-5 && into(mx, mz) && !mods.wet(cur.x, cur.z)) {
            next.x = cur.x;
            next.z = cur.z;
            vx = 0;
            vz = 0;
          }
        }
        body.setNextKinematicTranslation(next);

        // Head bonk: upward motion blocked.
        if (vy > 0 && moved.y < desired.y - 1e-4) vy = 0;
        if (mods.fly) nowGrounded = false;
        if (nowGrounded && !grounded && vy < 0) {
          CharacterMotor.landingSpeed[eid] = -Velocity.y[eid]!;
          CharacterMotor.landingSeq[eid] = (CharacterMotor.landingSeq[eid]! + 1) & 0xffff;
        }

        Velocity.x[eid] = vx;
        Velocity.y[eid] = vy;
        Velocity.z[eid] = vz;
        CharacterMotor.grounded[eid] = nowGrounded ? 1 : 0;
        CharacterMotor.coyote[eid] = coyote;
        CharacterMotor.jumpBuffer[eid] = jumpBuffer;

        Transform.x[eid] = next.x;
        Transform.y[eid] = next.y - CAPSULE_CENTER_OFFSET;
        Transform.z[eid] = next.z;
        if (inputLen > 0 && !mods.bike) { // a bike's heading is already set above
          Transform.rotY[eid] = dampAngle(Transform.rotY[eid]!, Math.atan2(dirX, dirZ), C.turnSharpness, dt);
        }
      }
    },
    vehicleFits(eid, x, y, z, yaw, body, filter) {
      const collider = colliders[eid];
      return !collider || !vehicleHits(x, y, z, yaw, body, collider, filter);
    },
    dispose() {
      physics.removeCharacterController(kcc);
    },
  };
}
