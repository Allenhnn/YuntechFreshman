import {
  CanvasTexture, CircleGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, SRGBColorSpace, Vector3,
  type PerspectiveCamera, type Scene,
} from 'three';

/**
 * 上課撐住別睡 (使用者 2026-12-22 選 A「眼皮」): the lesson through your own eyes. The React side
 * (`ui/awake.tsx`) runs the game and writes here; main.ts draws the room from the seat every frame:
 * the head nods, the professor of the room turns from the board to stare, a wall clock runs to the bell.
 */
export const awakeView = {
  on: false,
  /** 0 upright … 1 the head has dropped. */
  nod: 0,
  /** Slow roll while yawning, −1…1. */
  sway: 0,
  /** The jolt when the chalk hits, −1…1. */
  jolt: 0,
  /** The professor looks at you. */
  stare: false,
  /** Lesson done, 0…1: the clock on the wall. */
  progress: 0,
  /** The bell is ringing: the clock shakes. */
  ringing: false,
  /** Where the professor's head is on screen (0…1 across and down), written every frame. */
  headX: 0.5,
  headY: 0.3,
};

const FOV = 58;
const EYE = 1.5; // above the floor under the chair: over the round heads in front

interface Found { mesh: InstancedMesh; index: number; rest: Matrix4 }

export interface AwakeCamera {
  /** Draws the frame from the seat. `yaw` is the way the sitter faces. */
  frame(dt: number, x: number, floor: number, z: number, yaw: number): void;
  /** Everything in the room back as it was. */
  exit(): void;
  readonly active: boolean;
}

export function createAwakeCamera(scene: Scene, camera: PerspectiveCamera): AwakeCamera {
  let active = false;
  let body: Found | null = null, head: Found | null = null;
  let turn = 0, drawnTurn = NaN, time = 0;
  /** How far the professor turns to face the player / to face the screen (local to the room's mesh). */
  let toPlayer = 0;
  const toBoard = 1.9;
  const eye = new Vector3(), aim = new Vector3(), headAt = new Vector3(), pivot = new Vector3(), v = new Vector3(), m = new Matrix4(), r = new Matrix4();

  const clock = new Group();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  clock.add(new Mesh(new CircleGeometry(0.4, 40), new MeshBasicMaterial({ map: tex, transparent: true })));
  let drawnClock = -1;
  const drawClock = (p: number): void => {
    const step = Math.floor(p * 240);
    if (step === drawnClock) return;
    drawnClock = step;
    const g = canvas.getContext('2d');
    if (!g) return;
    const a = p * Math.PI * 2 - Math.PI / 2;
    g.clearRect(0, 0, 256, 256);
    g.fillStyle = '#2c3a32';
    g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill();
    g.fillStyle = '#fffdf6';
    g.beginPath(); g.arc(128, 128, 108, 0, 7); g.fill();
    g.fillStyle = '#9fd0ae';
    g.beginPath(); g.moveTo(128, 128); g.arc(128, 128, 98, -Math.PI / 2, a); g.fill();
    g.strokeStyle = '#2c3a32';
    g.lineWidth = 7;
    for (let i = 0; i < 12; i++) {
      const b = (i * Math.PI) / 6;
      g.beginPath(); g.moveTo(128 + Math.cos(b) * 92, 128 + Math.sin(b) * 92); g.lineTo(128 + Math.cos(b) * 104, 128 + Math.sin(b) * 104); g.stroke();
    }
    g.strokeStyle = '#c0392b';
    g.lineWidth = 13;
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a) * 80, 128 + Math.sin(a) * 80); g.stroke();
    tex.needsUpdate = true;
  };

  /** The instance of a kind of furniture nearest to a point (world), within reach and on the same floor. */
  const nearest = (kind: string, x: number, y: number, z: number, reach: number): Found | null => {
    let best: Found | null = null, bestD = reach;
    scene.traverseVisible((o) => {
      if (!(o instanceof InstancedMesh) || o.name !== `furniture:${kind}`) return;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        v.setFromMatrixPosition(m).applyMatrix4(o.matrixWorld);
        if (Math.abs(v.y - y) > 1.6) continue;
        const d = Math.hypot(v.x - x, v.z - z);
        if (d < bestD) { bestD = d; best = { mesh: o, index: i, rest: m.clone() }; }
      }
    });
    return best;
  };
  const place = (f: Found | null, angle: number): void => {
    if (!f) return;
    m.makeTranslation(pivot.x, 0, pivot.z).multiply(r.makeRotationY(angle)).multiply(r.makeTranslation(-pivot.x, 0, -pivot.z)).multiply(f.rest);
    f.mesh.setMatrixAt(f.index, m);
    f.mesh.instanceMatrix.needsUpdate = true;
  };

  const enter = (x: number, floor: number, z: number): void => {
    active = true;
    turn = 0;
    drawnTurn = NaN;
    body = nearest('teacher', x, floor, z, 16);
    head = null;
    if (!body) return;
    const world = body.mesh.matrixWorld;
    pivot.setFromMatrixPosition(body.rest);
    headAt.copy(pivot).applyMatrix4(world);
    head = nearest('head', headAt.x, headAt.y + 1.2, headAt.z, 0.3);
    headAt.y += 1.35;
    // Furniture faces −z of its own matrix.
    const front = v.set(0, 0, -1).transformDirection(body.rest);
    const yawFront = Math.atan2(front.x, front.z);
    const me = v.set(x, floor, z).applyMatrix4(m.copy(world).invert());
    const d = Math.atan2(me.x - pivot.x, me.z - pivot.z) - yawFront;
    toPlayer = Math.atan2(Math.sin(d), Math.cos(d));
    // The clock hangs on the front wall, beside the screen on the professor's side.
    const screen = nearest('screen', headAt.x, headAt.y - 0.6, headAt.z, 6);
    if (screen) {
      const at = new Vector3().setFromMatrixPosition(screen.rest).applyMatrix4(screen.mesh.matrixWorld);
      const across = new Vector3(1, 0, 0).transformDirection(screen.rest).transformDirection(screen.mesh.matrixWorld);
      const half = v.setFromMatrixColumn(screen.rest, 0).length() / 2;
      const side = Math.sign((headAt.x - at.x) * across.x + (headAt.z - at.z) * across.z) || 1;
      clock.position.copy(at).addScaledVector(across, side * (half + 0.5));
      clock.position.y = headAt.y - 1.53 + 2.6; // from the room's own floor: the back rows stand on tiers
      const out = new Vector3(-across.z, 0, across.x); // off the wall, toward the class
      if (out.x * (headAt.x - at.x) + out.z * (headAt.z - at.z) < 0) out.negate();
      clock.position.addScaledVector(out, 0.06);
      clock.rotation.set(0, Math.atan2(out.x, out.z), 0);
      scene.add(clock);
    }
  };

  return {
    get active() { return active; },
    frame(dt, x, floor, z, yaw) {
      if (!active) enter(x, floor, z);
      time += dt;
      const a = awakeView;
      drawClock(a.progress);
      clock.rotation.z = a.ringing ? Math.sin(time * 40) * 0.12 : 0;
      // The professor: at the screen, glancing about while talking; round to you in a moment for the stare.
      const want = a.stare ? toPlayer : toBoard + Math.sin(time * 0.9) * 0.35;
      turn += (want - turn) * Math.min(1, dt * (a.stare ? 11 : 3));
      if (body && !(Math.abs(turn - drawnTurn) < 0.004)) {
        drawnTurn = turn;
        place(body, turn);
        place(head, turn);
      }
      const hx = Math.sin(yaw), hz = Math.cos(yaw);
      eye.set(x + hx * 0.12, floor + EYE - a.nod * 0.16, z + hz * 0.12);
      if (body) {
        // Between straight ahead and the professor, toward the clock: board, professor and clock all in view.
        aim.copy(headAt);
        if (clock.parent) aim.lerp(clock.position, 0.2);
        const far = Math.hypot(aim.x - x, aim.z - z);
        aim.lerp(v.set(x + hx * far, aim.y, z + hz * far), 0.12);
        aim.y -= 0.15;
      } else aim.set(x + hx * 5, floor + EYE, z + hz * 5);
      camera.position.copy(eye);
      camera.lookAt(aim);
      camera.rotateX(-a.nod * 0.34 + a.jolt * 0.03);
      camera.rotateZ(a.nod * 0.1 + a.sway * 0.03);
      camera.rotateY(a.jolt * 0.02);
      const fov = FOV + (camera.aspect < 1 ? (1 - camera.aspect) * 36 : 0);
      if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
      camera.updateMatrixWorld();
      v.copy(headAt).project(camera);
      a.headX = v.x / 2 + 0.5;
      a.headY = 0.5 - v.y / 2;
    },
    exit() {
      if (!active) return;
      active = false;
      for (const f of [body, head]) if (f) { f.mesh.setMatrixAt(f.index, f.rest); f.mesh.instanceMatrix.needsUpdate = true; }
      body = head = null;
      clock.removeFromParent();
    },
  };
}
