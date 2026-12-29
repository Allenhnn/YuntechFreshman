import { isTouchDevice } from '../input/touchBridge';
import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  type Material,
  type Object3D,
  type WebGLRenderer,
} from 'three';
import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import { CAMERA } from '../config';
import { gameStore } from '../state/store';

/**
 * Day 5 小考 as a first-person scene (使用者：視角鎖定在椅子上作答，滑鼠轉頭看老師；老師會走動、有視野和盲區；
 * 按住空白鍵拿手機查答案，查的時候畫面鎖在手機上；被發現扣一滴血，共三滴).
 *
 * It is a small scene of its own: while it runs, main.ts skips the campus update and render and unloads
 * the streamed interiors (使用者：這個模式不要載入其他建築的建模), and loads them back afterwards.
 */

export interface ExamQuestion { q: string; options: string[]; answer: number }

/** Your own character, lent to the exam scene by main.ts (使用者：手和身體是角色自己的). */
export interface ExamBody {
  root: Object3D;
  /** Hidden while it is lent: the camera sits inside it. */
  head: Object3D;
  /** Seated pose; `phone` 0..1 brings both hands up to the phone in the lap. */
  pose(clock: number, phone: number): void;
}

export interface ExamHud {
  hearts: number;
  /** 0 = phone in the pocket, 1 = held up in front of the eyes. */
  phone: number;
  /** Search progress on the current question, 0..1. */
  search: number;
  /** How close the teacher is to noticing the phone, 0..1. */
  suspicion: number;
  /** How near the teacher is, 0 across the room … 1 beside you or already suspicious (the heartbeat follows it). */
  danger: number;
  /** performance.now() of the last time the teacher caught you (red flash). */
  caughtAt: number;
  /** The mouse is captured (else: click the view to look around). */
  locked: boolean;
  /** Between the countdown and handing in. */
  live: boolean;
}

const HUD0: ExamHud = { hearts: 3, phone: 0, search: 0, suspicion: 0, danger: 0, caughtAt: 0, locked: false, live: false };
export const examHud = createStore<ExamHud>()(() => ({ ...HUD0 }));
export function useExamHud<T>(sel: (s: ExamHud) => T): T {
  return useStore(examHud, sel);
}

// ---- Room layout (metres). The board is at z = 0, the room runs to z = ROOM_D; you face -z. ----
const ROOM_W = 10.4;
const ROOM_D = 13;
const ROOM_H = 3.3;
const COLS = [-4, -2, 0, 2, 4];
const ROWS = [3.2, 5.0, 6.8, 8.6, 10.4];
const AISLES = [-3, -1, 1, 3];
const FRONT = 1.9;
const BACK = 11.7;
const BOARD = { x: 0.4, z: 1.0 };
/** A sitter is this far behind their desk. */
const SEAT_BACK = 0.45;
const ME = { col: 3, row: 2 };
const MY = { x: COLS[ME.col]!, z: ROWS[ME.row]! + SEAT_BACK };
const EYE = 1.17;
/** The tall classmate right in front of you: hiding behind him is the main blind spot. */
const TALL = { x: COLS[ME.col]!, z: ROWS[ME.row - 1]! + SEAT_BACK };

const VIEW_HALF = (38 * Math.PI) / 180;
const VIEW_RANGE = 12;
const NEAR_SENSE = 1.1;
const WALK = 1.6;
/** Seconds of being watched with the phone out before you are caught (shorter up close). */
const NOTICE = 0.45;
const SEARCH_TIME = 1.8;
const LOCKOUT = 2.4;
const YAW_LIMIT = 1.95;
const PITCH_MIN = -1.15;
const PITCH_MAX = 0.6;
/** Where the phone is held: in your lap, just under the desk edge. */
const PHONE_HELD = { x: 0.0, y: 0.68, z: -0.13 };
const PHONE_POCKET = { x: 0.22, y: 0.5, z: 0.0 };
/** Sudden turns (使用者：老師會突然轉頭或突然轉身): one every few seconds. */
const SNAP_EVERY = [2.5, 6] as const;
const UP = new Vector3(0, 1, 0);
/** The answer sheet's size, and where the pencil lies on your desk. */
const SHEET = { w: 0.3, h: 0.246 };
/** Your right elbow while writing: beside you, over the desk edge. */
const ELBOW = new Vector3(MY.x + 0.34, 0.79, MY.z + 0.04);
const PEN_REST = { p: new Vector3(MY.x + 0.13, 0.776, MY.z - SEAT_BACK + 0.2) };

type Task =
  | { k: 'go'; x: number; z: number }
  | { k: 'look'; t: number; base: number }
  | { k: 'write'; t: number };

interface Room {
  scene: Scene;
  camera: PerspectiveCamera;
  disposables: { dispose(): void }[];
  teacher: { scare: Group; glasses: Object3D; root: Group; legL: Group; legR: Group; armL: Group; armR: Group; head: Group; bubble: Sprite };
  cone: Mesh;
  coneMat: MeshBasicMaterial;
  students: { head: Object3D; seed: number }[];
  occluders: { x: number; z: number; r: number }[];
  phone: Group;
  phoneScreen: { canvas: HTMLCanvasElement; tex: CanvasTexture };
  sheet: { canvas: HTMLCanvasElement; tex: CanvasTexture };
  sheetMesh: Mesh;
  pencil: Group;
  /** Your writing hand and forearm (the character's own arm is too big this close to the paper). */
  hand: { root: Group; arm: Group };
}

let room: Room | null = null;
let questions: ExamQuestion[] = [];
let qi = 0;
let progress: number[] = [];
let answers: (number | null)[] = [];
let paused = false;
let holding = false;
let lockedUntil = 0;
/** Seconds into the jump scare after the third catch, -1 = none. */
let scareT = -1;
const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
let look = { yaw: 0, pitch: -0.32 };
let phone = 0;
let suspicion = 0;
let hearts = 3;
let caughtAt = 0;
const t = { x: BOARD.x, z: FRONT, yaw: 0, headYaw: 0, walkPhase: 0, tasks: [] as Task[], cur: null as Task | null, timer: 0, writing: false, stare: 0, snap: 0, snapKind: 'body' as 'body' | 'head', snapYaw: 0, snapIn: 4 };
let body: ExamBody | null = null;
const headPos = new Vector3();
const eye = new Vector3();
let time = 0;
let screenKey = '';
let hudKey = '';
let overlay: HTMLElement | null = null;
/** The answer being written on the sheet: question, option, seconds so far; null when the pencil lies down. */
let writing: { i: number; a: number; t: number; at: number } | null = null;
/** How far your eyes are on the sheet, 0..1. */
let glance = 0;
/** The mouse was captured at some point in this exam. */
let hadLock = false;
/** Taking the mouse back after a window: one run at a time, stopped by the next `releaseMouse`. */
let regainRun = 0;
let regainedAt = -Infinity;
let escAt = -Infinity;
let escHeld = false;
/** A window is over the exam: the mouse is a cursor until it closes. */
let released = false;
const holdsMouse = (): boolean => overlay !== null && document.pointerLockElement === overlay;
const pauseFor = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));
const penAt = new Vector3(), penGoal = new Vector3(), penRestQ = new Quaternion(), penWriteQ = new Quaternion(), grip = new Vector3();

/** Writing an answer (seconds): the pencil goes to the box, writes the letter, and is put down again. */
const PEN_TO = 0.38, PEN_WRITE = 0.7, PEN_BACK = 0.44;
/** Your hand alone: reaching the pencil before it moves, and leaving it after. */
const HAND_ALONE = 0.14;
/** Until the letter stands on the sheet: the card shows right or wrong after that. */
export const WRITE_MS = (PEN_TO + PEN_WRITE) * 1000;
/** The letters as pencil strokes in a unit box (x right, y down). */
const STROKES: readonly (readonly (readonly [number, number])[])[][] = [
  [[[0.02, 1], [0.5, 0]], [[0.5, 0], [0.98, 1]], [[0.2, 0.64], [0.82, 0.62]]],
  [[[0.12, 0], [0.12, 1]], [[0.12, 0.02], [0.55, 0.02], [0.78, 0.13], [0.76, 0.34], [0.52, 0.46], [0.12, 0.48]], [[0.12, 0.48], [0.62, 0.5], [0.88, 0.66], [0.84, 0.88], [0.58, 1], [0.12, 1]]],
  [[[0.92, 0.18], [0.72, 0.02], [0.42, 0], [0.16, 0.18], [0.05, 0.5], [0.16, 0.82], [0.42, 1], [0.72, 0.98], [0.94, 0.8]]],
  [[[0.12, 0], [0.12, 1]], [[0.12, 0.01], [0.52, 0.03], [0.82, 0.22], [0.92, 0.5], [0.82, 0.78], [0.52, 0.97], [0.12, 1]]],
];
const LETTER = { w: 32, h: 42 };
/** Question k's box on the sheet canvas (px). */
const sheetBox = (k: number): { x: number; y: number; w: number; h: number } => ({ x: 30 + (k % 5) * 90.4, y: 120 + Math.floor(k / 5) * 106, w: 90.4, h: 88 });
/** Draws the letter up to `part` (0..1) of its length and returns where the pencil is. */
function drawLetter(g: CanvasRenderingContext2D | null, k: number, a: number, part: number): { x: number; y: number; down: boolean } {
  const b = sheetBox(k), ox = b.x + b.w / 2 - LETTER.w / 2, oy = b.y + b.h / 2 - LETTER.h / 2 + 7;
  const strokes = STROKES[a] ?? STROKES[0]!;
  const len = (p: readonly [number, number], q: readonly [number, number]): number => Math.hypot((q[0] - p[0]) * LETTER.w, (q[1] - p[1]) * LETTER.h);
  let total = 0;
  for (const s of strokes) for (let i = 1; i < s.length; i++) total += len(s[i - 1]!, s[i]!);
  let left = total * part;
  let at = { x: ox + strokes[0]![0]![0] * LETTER.w, y: oy + strokes[0]![0]![1] * LETTER.h, down: false };
  if (g) { g.strokeStyle = '#26313d'; g.lineWidth = 5; g.lineCap = g.lineJoin = 'round'; }
  for (const s of strokes) {
    if (left <= 0) break;
    g?.beginPath();
    g?.moveTo(ox + s[0]![0] * LETTER.w, oy + s[0]![1] * LETTER.h);
    for (let i = 1; i < s.length && left > 0; i++) {
      const p = s[i - 1]!, q = s[i]!, l = len(p, q), f = Math.min(1, left / l);
      at = { x: ox + (p[0] + (q[0] - p[0]) * f) * LETTER.w, y: oy + (p[1] + (q[1] - p[1]) * f) * LETTER.h, down: true };
      g?.lineTo(at.x, at.y);
      left -= l;
    }
    g?.stroke();
  }
  return at;
}
const size = new Vector2();

const listeners: (() => void)[] = [];


/** Turns the head by a mouse or finger movement (px); the view stays on the phone while you search. */
function turnHead(dx: number, dy: number): void {
  if (phone > 0.15 || paused) return;
  const s = gameStore.getState().settings;
  const k = CAMERA.sensitivity * s.mouseSensitivity;
  look.yaw = clamp(look.yaw - dx * k, -YAW_LIMIT, YAW_LIMIT);
  look.pitch = clamp(look.pitch - dy * k * (s.invertY ? -1 : 1), PITCH_MIN, PITCH_MAX);
}

export const examRoom = {
  /** Set by main.ts: unload / reload the campus interiors around the exam. */
  hooks: {
    enter: (): void => undefined,
    exit: (): void => undefined,
    borrowBody: (): ExamBody | null => null,
    returnBody: (): void => undefined,
  },
  onCaught: (_heartsLeft: number): void => undefined,
  onFound: (_i: number): void => undefined,
  onSearch: (): void => undefined,
  get active(): boolean {
    return room !== null;
  },
  /** Tester peek: where the teacher is and what they are doing. */
  debug: () => ({ x: t.x, z: t.z, yaw: t.yaw, cur: t.cur, writing: t.writing, sees: room ? teacherSees(room) : false, phone, suspicion, hearts }),
  enter(qs: ExamQuestion[]): void {
    if (room) this.exit();
    questions = qs;
    room = buildRoom();
    this.restart();
    this.hooks.enter();
    body = this.hooks.borrowBody();
    if (body) {
      room.scene.add(body.root);
      body.root.position.set(MY.x, 0, MY.z + 0.12); // sat back a little: the round body clears the desk edge
      body.root.rotation.set(0, Math.PI, 0); // facing the board (-z)
      body.root.scale.setScalar(1);
      body.root.visible = true;
      body.head.visible = false;
    }
    const onMove = (e: MouseEvent): void => {
      if (!room || paused) return;
      const captured = document.pointerLockElement !== null && document.pointerLockElement === overlay;
      if (!captured && (e.buttons & 1) === 0) return;
      if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
      turnHead(e.movementX, e.movementY);
    };
    hadLock = false;
    let letGo = true; // the last known state was "free"
    const onLock = (): void => {
      const locked = holdsMouse();
      const lost = !locked && !letGo;
      letGo = !locked;
      if (locked) hadLock = true;
      examHud.setState({ locked });
      if (!lost || paused || released) return;
      // Lost straight after taking it back: still the Esc that closed the window, so try again.
      if (performance.now() - regainedAt < 350) { regainedAt = -Infinity; this.lockAgain(); } else this.onMouseLost();
    };
    const onEsc = (e: KeyboardEvent): void => {
      if (e.code !== 'Escape') return;
      escHeld = e.type === 'keydown';
      if (escHeld) escAt = performance.now();
    };
    released = false;
    escHeld = false;
    window.addEventListener('keydown', onEsc, true);
    window.addEventListener('keyup', onEsc, true);
    listeners.push(() => { regainRun++; window.removeEventListener('keydown', onEsc, true); window.removeEventListener('keyup', onEsc, true); });
    document.addEventListener('mousemove', onMove);
    document.addEventListener('pointerlockchange', onLock);
    listeners.push(() => document.removeEventListener('mousemove', onMove), () => document.removeEventListener('pointerlockchange', onLock));
  },
  /** A fresh paper: everything back to how the exam starts, waiting for `begin`. */
  restart(): void {
    qi = 0;
    progress = questions.map(() => 0);
    answers = questions.map(() => null);
    paused = true; // until the countdown ends (begin)
    holding = false;
    scareT = -1;
    lockedUntil = 0;
    look = { yaw: 0, pitch: -0.32 };
    phone = 0;
    suspicion = 0;
    hearts = 3;
    caughtAt = 0;
    Object.assign(t, { x: -1, z: FRONT, yaw: 0, headYaw: 0, walkPhase: 0, tasks: [], cur: null, timer: 0, writing: false, stare: 0, snap: 0, snapIn: 3 + Math.random() * 3 });
    time = 0;
    screenKey = '';
    hudKey = '';
    writing = null;
    glance = 0;
    examHud.setState({ ...HUD0, locked: holdsMouse() });
    drawSheet();
  },
  /** The third catch: the teacher's face is suddenly right in front of yours. */
  scare(): void {
    paused = true;
    holding = false;
    phone = 0;
    scareT = 0;
    examHud.setState({ hearts, suspicion: 0, live: false, phone: 0 });
  },
  exit(): void {
    if (!room) return;
    for (const off of listeners.splice(0)) off();
    if (overlay && document.pointerLockElement === overlay) document.exitPointerLock();
    if (body) {
      body.head.visible = true;
      this.hooks.returnBody();
      body = null;
    }
    for (const d of room.disposables) d.dispose();
    room = null;
    overlay = null;
    examHud.setState({ ...HUD0 });
    this.hooks.exit();
  },
  /** Phones and tablets: a finger drag on the exam overlay turns the head (pixels, like mouse movement). */
  addLook(dx: number, dy: number): void {
    if (room) turnHead(dx, dy);
  },
  /** The HUD element that captures the mouse (click it to look around). */
  setOverlay(el: HTMLElement | null): void {
    overlay = el;
  },
  /** The browser took the mouse away (Esc outside fullscreen, another window): the exam asks whether to leave. */
  onMouseLost: (): void => undefined,
  /** Lets the mouse go for a window over the exam. In fullscreen the game keeps Esc, so the browser does not do it. */
  releaseMouse(): void {
    regainRun++;
    released = true;
    if (holdsMouse()) document.exitPointerLock();
  },
  lockMouse(): void {
    if (!overlay || paused || released || holdsMouse()) return;
    void overlay.requestPointerLock?.()?.catch?.(() => undefined);
  },
  /** Takes the mouse back if it was captured before. The browser may refuse for a second after an Esc: a few tries. */
  lockAgain(): void {
    released = false;
    if (!hadLock) return;
    const run = ++regainRun;
    void (async () => {
      for (const wait of [0, 120, 300, 600, 900]) {
        await pauseFor(wait);
        while (escHeld && performance.now() - escAt < 1500) await pauseFor(40); // a lock taken while Esc is down is dropped
        if (run !== regainRun || !room || paused || holdsMouse()) return;
        this.lockMouse();
        await pauseFor(60);
        if (run === regainRun && holdsMouse()) { regainedAt = performance.now(); return; }
      }
    })();
  },
  setQuestion(i: number): void {
    qi = i;
  },
  setAnswers(a: (number | null)[]): void {
    answers = a.slice();
    drawSheet();
  },
  /** Writes option `a` in question `i`'s box with the pencil. */
  write(i: number, a: number): void {
    writing = { i, a, t: 0, at: performance.now() };
  },
  holdPhone(on: boolean): void {
    holding = on;
  },
  /** The countdown is over: the teacher starts walking and the phone works. */
  begin(): void {
    paused = false;
    examHud.setState({ live: true });
  },
  /** Exam over: the teacher stops, the phone goes away and the mouse is let go. */
  finish(): void {
    paused = true;
    examHud.setState({ live: false });
    holding = false;
    if (overlay && document.pointerLockElement === overlay) document.exitPointerLock();
  },
  frame(renderer: WebGLRenderer, dt: number): void {
    if (!room) return;
    update(room, dt);
    renderer.getSize(size);
    const aspect = size.x / Math.max(1, size.y);
    if (Math.abs(room.camera.aspect - aspect) > 1e-3) {
      room.camera.aspect = aspect;
      room.camera.updateProjectionMatrix();
    }
    renderer.render(room.scene, room.camera);
  },
};

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const ease = (x: number): number => x * x * (3 - 2 * x);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

// ---------------------------------------------------------------- simulation

function update(r: Room, dt: number): void {
  time += dt;
  const now = performance.now();
  // Phone: up while Space is held (unless the teacher just took it off you).
  const want = holding && !paused && now > lockedUntil ? 1 : 0;
  phone += (want - phone) * Math.min(1, dt * 9);
  if (Math.abs(want - phone) < 0.002) phone = want;
  if (phone > 0.9 && !paused && progress[qi]! < 1) {
    const before = progress[qi]!;
    progress[qi] = Math.min(1, before + dt / SEARCH_TIME);
    if (before === 0) examRoom.onSearch();
    if (progress[qi]! >= 1) examRoom.onFound(qi);
  }

  if (!paused) teacherStep(r, dt);
  poseTeacher(r, dt);

  // Being watched with the phone out fills the suspicion meter; caught when it is full.
  const sees = !paused && teacherSees(r);
  const dist = Math.hypot(MY.x - t.x, MY.z - t.z);
  if (sees && phone > 0.5) suspicion += (dt / NOTICE) * (dist < 4 ? 1.7 : 1);
  else suspicion = Math.max(0, suspicion - dt * 0.45);
  if (suspicion >= 1) {
    suspicion = 0;
    hearts = Math.max(0, hearts - 1);
    caughtAt = now;
    lockedUntil = now + LOCKOUT * 1000;
    holding = false;
    t.stare = 2.4;
    t.tasks = [];
    t.cur = null;
    t.writing = false;
    examRoom.onCaught(hearts);
  }

  // Cone on the floor: hidden while the teacher writes on the board, darker when it covers you.
  r.cone.visible = !t.writing && !paused;
  r.cone.position.set(t.x, 0.02, t.z);
  r.cone.rotation.y = t.yaw + t.headYaw;
  r.coneMat.opacity = sees ? 0.32 : 0.16;
  r.teacher.bubble.visible = t.stare > 0;

  for (const s of r.students) {
    s.head.rotation.y = Math.sin(time * 0.4 + s.seed) * 0.25;
    s.head.rotation.x = 0.25 + Math.sin(time * 0.7 + s.seed * 2) * 0.08; // heads down over the paper
  }

  // Your character, seated; both hands come up to the phone while you search.
  const p = ease(phone);
  if (body) {
    body.pose(time, p);
    body.root.updateMatrixWorld(true);
    body.head.getWorldPosition(headPos);
    eye.set(MY.x, headPos.y + 0.1, MY.z - 0.12); // the front of the big round head
  } else eye.set(MY.x, EYE, MY.z);
  r.teacher.scare.visible = scareT >= 0;
  r.teacher.glasses.visible = scareT < 0;
  if (scareT >= 0) { scareStep(r, dt); return; }
  // The phone: from the pocket to the lap, screen turned up to your eyes.
  r.phone.visible = phone > 0.01;
  r.phone.position.set(
    MY.x + PHONE_POCKET.x + (PHONE_HELD.x - PHONE_POCKET.x) * p,
    PHONE_POCKET.y + (PHONE_HELD.y - PHONE_POCKET.y) * p,
    MY.z + PHONE_POCKET.z + (PHONE_HELD.z - PHONE_POCKET.z) * p,
  );
  r.phone.lookAt(eye);
  writeStep(r, dt, p);
  // Camera: your look, blended into "eyes on the phone" (and zoomed in on it) while you search.
  const dx = r.phone.position.x - eye.x, dy = r.phone.position.y - eye.y, dz = r.phone.position.z - eye.z;
  const phoneYaw = Math.atan2(-dx, -dz);
  const phonePitch = Math.atan2(dy, Math.hypot(dx, dz));
  // While you write, a look down at the answer sheet (your own view comes back after).
  const w = ease(glance) * (1 - p);
  r.sheetMesh.getWorldPosition(grip);
  const sx = grip.x - eye.x, sy = grip.y - eye.y, sz = grip.z - eye.z;
  const lookYaw = look.yaw + wrap(Math.atan2(-sx, -sz) - look.yaw) * w;
  const lookPitch = look.pitch + (Math.atan2(sy, Math.hypot(sx, sz)) - 0.06 - look.pitch) * w;
  const yaw = lookYaw + wrap(phoneYaw - lookYaw) * p;
  const pitch = lookPitch + (phonePitch - lookPitch) * p;
  r.camera.position.copy(eye);
  r.camera.rotation.set(pitch, yaw, 0, 'YXZ');
  const fov = 70 - 12 * p - 10 * w;
  if (Math.abs(r.camera.fov - fov) > 0.05) { r.camera.fov = fov; r.camera.updateProjectionMatrix(); }
  drawPhone(r);

  const hud: ExamHud = { hearts, phone: round(phone), search: round(progress[qi] ?? 0), suspicion: round(suspicion), danger: suspicion > 0 ? 1 : Math.round(clamp((7.5 - dist) / 5.5, 0, 1) * 10) / 10, caughtAt, locked: examHud.getState().locked, live: !paused };
  const key = `${hud.hearts}|${hud.phone}|${hud.search}|${hud.suspicion}|${hud.danger}|${hud.caughtAt}`;
  if (key !== hudKey) {
    hudKey = key;
    examHud.setState(hud);
  }
}

/** The face lunges from arm's length to filling the view in a tenth of a second, and trembles there. */
function scareStep(r: Room, dt: number): void {
  scareT += dt;
  const T = r.teacher, k = Math.min(1, scareT / 0.11), still = calm?.matches;
  const shake = still ? 0 : 0.007 * Math.max(0.25, 1 - scareT / 1.4);
  const d = 0.95 - 0.68 * k * k - Math.min(0.03, scareT * 0.02);
  T.root.position.set(eye.x + Math.sin(time * 71) * shake, eye.y - 1.66 + 0.012 + Math.sin(time * 83) * shake, eye.z - d);
  T.root.rotation.y = 0;
  T.head.rotation.set(0, 0, still ? 0 : Math.sin(time * 47) * 0.05);
  T.bubble.visible = false;
  r.cone.visible = false;
  r.phone.visible = false;
  r.camera.position.copy(eye);
  r.camera.rotation.set(0, 0, 0, 'YXZ');
  if (r.camera.fov !== 70) { r.camera.fov = 70; r.camera.updateProjectionMatrix(); }
}

const round = (v: number): number => Math.round(v * 50) / 50;

/** Is the player inside the teacher's view: in the cone and not hidden behind a classmate? */
function teacherSees(r: Room): boolean {
  if (t.writing) return false;
  const dx = MY.x - t.x, dz = MY.z - t.z;
  const d = Math.hypot(dx, dz);
  if (d < NEAR_SENSE) return true; // right next to you: no hiding
  if (d > VIEW_RANGE) return false;
  const ang = Math.abs(wrap(Math.atan2(dx, dz) - t.yaw - t.headYaw));
  if (ang > VIEW_HALF) return false;
  for (const o of r.occluders) {
    const ox = o.x - t.x, oz = o.z - t.z;
    const s = (ox * dx + oz * dz) / (d * d);
    if (s <= 0.05 || s >= 0.95) continue;
    if (Math.hypot(ox - dx * s, oz - dz * s) < o.r) return false;
  }
  return true;
}

/** The next stretch of the teacher's patrol: down an aisle and back up another, a look round, or a spell at the board. */
function plan(): void {
  const q: Task[] = [];
  let cx = t.x, cz = t.z;
  const go = (x: number, z: number): void => {
    if (cz === BOARD.z) { // stepping away from the board first
      const a = nearestAisle(cx);
      q.push({ k: 'go', x: a, z: FRONT });
      cx = a; cz = FRONT;
    }
    if (z === BOARD.z) {
      if (cz !== FRONT) { q.push({ k: 'go', x: cx, z: FRONT }); cz = FRONT; }
      q.push({ k: 'go', x, z });
      cx = x; cz = z;
      return;
    }
    if (cz !== z && cx !== x) { q.push({ k: 'go', x: cx, z }); cz = z; }
    q.push({ k: 'go', x, z });
    cx = x; cz = z;
  };
  const pick = (not?: number): number => {
    let a;
    do a = AISLES[Math.floor(Math.random() * AISLES.length)]!; while (a === not);
    return a;
  };
  const r = Math.random();
  if (r < 0.28) {
    go(BOARD.x, BOARD.z);
    q.push({ k: 'write', t: 3.5 + Math.random() * 3.5 });
  } else if (r < 0.48) {
    go(pick() > 0 ? 1 : -1, FRONT);
    q.push({ k: 'look', t: 2.2 + Math.random() * 2, base: 0 });
  } else {
    const a = pick();
    go(a, FRONT);
    go(a, BACK);
    q.push({ k: 'look', t: 1.4 + Math.random() * 1.8, base: Math.PI });
    const b = pick(a);
    go(b, BACK);
    go(b, FRONT);
  }
  t.tasks = q;
}

const nearestAisle = (x: number): number => AISLES.reduce((best, a) => (Math.abs(a - x) < Math.abs(best - x) ? a : best), AISLES[0]!);

function teacherStep(r: Room, dt: number): void {
  void r;
  // Every few seconds the teacher whips round (the whole body, or only the head) toward the class.
  if (t.stare <= 0 && t.snap <= 0) {
    t.snapIn -= dt;
    if (t.snapIn <= 0) {
      t.snapIn = SNAP_EVERY[0] + Math.random() * (SNAP_EVERY[1] - SNAP_EVERY[0]);
      t.snap = 0.8 + Math.random() * 0.9;
      t.snapKind = Math.random() < 0.5 ? 'head' : 'body';
      t.snapYaw = Math.atan2(MY.x - t.x, MY.z - t.z) + (Math.random() - 0.5) * 0.5;
      t.writing = false;
    }
  }
  if (t.snap > 0) {
    t.snap -= dt;
    if (t.snapKind === 'body') {
      turnTo(t.snapYaw, dt, 22);
      t.walkPhase = 0;
      t.headYaw += (0 - t.headYaw) * Math.min(1, dt * 10);
      return;
    }
    // Head only: a glance over the shoulder while walking on.
    const want = clamp(wrap(t.snapYaw - t.yaw), -1.4, 1.4);
    t.headYaw += (want - t.headYaw) * Math.min(1, dt * 22);
    t.writing = false;
  } else t.headYaw += (0 - t.headYaw) * Math.min(1, dt * 6);
  if (t.stare > 0) {
    // Caught you: turn and glare.
    t.stare -= dt;
    turnTo(Math.atan2(MY.x - t.x, MY.z - t.z), dt, 6);
    t.walkPhase = 0;
    return;
  }
  if (!t.cur) {
    if (t.tasks.length === 0) {
      // After a glare the teacher may be off the grid: walk back to the nearest aisle first.
      if (!AISLES.includes(t.x) && t.z !== BOARD.z) {
        const nz = Math.abs(t.z - FRONT) < Math.abs(t.z - BACK) ? FRONT : BACK;
        t.tasks = [{ k: 'go', x: t.x, z: nz }, { k: 'go', x: nearestAisle(t.x), z: nz }];
      } else plan();
    }
    t.cur = t.tasks.shift() ?? null;
    t.timer = 0;
    t.writing = false;
  }
  const c = t.cur;
  if (!c) return;
  if (c.k === 'go') {
    const dx = c.x - t.x, dz = c.z - t.z;
    const d = Math.hypot(dx, dz);
    const step = WALK * dt;
    if (d <= step) { t.x = c.x; t.z = c.z; t.cur = null; return; }
    t.x += (dx / d) * step;
    t.z += (dz / d) * step;
    t.walkPhase += dt * 7.5;
    turnTo(Math.atan2(dx, dz), dt, 8);
  } else if (c.k === 'look') {
    t.timer += dt;
    t.walkPhase = 0;
    turnTo(c.base + Math.sin(t.timer * 1.4) * 0.85, dt, 4);
    if (t.timer >= c.t) t.cur = null;
  } else {
    t.timer += dt;
    t.walkPhase = 0;
    t.writing = t.snap <= 0;
    turnTo(Math.PI, dt, 6);
    if (t.timer >= c.t) { t.cur = null; t.writing = false; }
  }
}

function turnTo(target: number, dt: number, rate: number): void {
  t.yaw += wrap(target - t.yaw) * Math.min(1, dt * rate);
}

function poseTeacher(r: Room, dt: number): void {
  void dt;
  const T = r.teacher;
  T.root.position.set(t.x, 0, t.z);
  T.root.rotation.y = t.yaw;
  const sw = Math.sin(t.walkPhase) * (t.walkPhase > 0 ? 0.55 : 0);
  T.legL.rotation.x = sw;
  T.legR.rotation.x = -sw;
  T.armL.rotation.x = -sw * 0.7;
  if (t.writing) {
    T.armR.rotation.set(-2.5 + Math.sin(time * 9) * 0.12, 0, Math.sin(time * 5) * 0.2);
  } else if (t.stare > 0) {
    T.armR.rotation.set(-1.5, 0, 0); // pointing at you
  } else {
    T.armR.rotation.set(sw * 0.7, 0, 0);
  }
  const lookCur = t.cur?.k === 'look';
  T.head.rotation.z = 0;
  T.head.rotation.y = t.headYaw + (lookCur ? Math.sin(time * 2.1) * 0.35 : 0);
}

// ---------------------------------------------------------------- drawing

/** 雲寶寶's face, the chat's avatar: `r` is the badge's radius. */
function cloudFace(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.fillStyle = '#7fcf9a';
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff';
  g.beginPath(); g.ellipse(x, y + r * 0.1, r * 0.74, r * 0.66, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#1d2b3a';
  for (const s of [-1, 1]) { g.beginPath(); g.arc(x + s * r * 0.28, y, r * 0.11, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = '#1d2b3a';
  g.lineWidth = Math.max(1.5, r * 0.1);
  g.beginPath(); g.arc(x, y + r * 0.12, r * 0.2, 0.2, Math.PI - 0.2); g.stroke();
}

function drawPhone(r: Room): void {
  if (phone < 0.01) return;
  const q = questions[qi];
  if (!q) return;
  const prog = progress[qi] ?? 0;
  const done = prog >= 1;
  const key = `${qi}|${done ? 'done' : Math.floor(prog * 20)}`;
  if (key === screenKey) return;
  screenKey = key;
  const { canvas, tex } = r.phoneScreen;
  const g = canvas.getContext('2d');
  if (!g) return;
  const W = canvas.width, H = canvas.height;
  // 雲寶GPT (使用者 2026-12-29：雲搜改成雲寶GPT): the question sent as your message, its answer in a bubble.
  const FONT = 'system-ui, "PingFang TC", sans-serif';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#f2f8f3';
  g.fillRect(0, 0, W, 54);
  g.fillStyle = '#d5e5d9';
  g.fillRect(0, 53, W, 2);
  cloudFace(g, 30, 27, 17);
  g.fillStyle = '#1d2b3a';
  g.font = 'bold 25px "Cubic 11", system-ui, sans-serif';
  g.fillText('雲寶GPT', 56, 28);
  // Your message.
  g.fillStyle = '#2f8f55';
  g.beginPath(); g.roundRect(34, 68, W - 44, 100, [16, 16, 4, 16]); g.fill();
  g.fillStyle = '#fff';
  g.font = `19px ${FONT}`;
  wrapText(g, q.q, 46, 90, W - 68, 27, 3);
  // Its answer.
  cloudFace(g, 24, 202, 14);
  g.fillStyle = '#eef1f4';
  g.beginPath(); g.roundRect(44, 184, W - 54, done ? 158 : 82, [4, 16, 16, 16]); g.fill();
  if (!done) {
    g.fillStyle = '#56657a';
    g.font = `21px ${FONT}`;
    g.fillText('思考中' + '.'.repeat(1 + (Math.floor(prog * 20) % 3)), 58, 210);
    g.fillStyle = '#d5dde8';
    g.beginPath(); g.roundRect(58, 236, W - 82, 14, 7); g.fill();
    g.fillStyle = '#3cb36a';
    g.beginPath(); g.roundRect(58, 236, Math.max(14, (W - 82) * prog), 14, 7); g.fill();
  } else {
    g.fillStyle = '#1d2b3a';
    g.font = `19px ${FONT}`;
    g.fillText('這題的答案是', 58, 208);
    g.fillStyle = '#1f8f4a';
    g.font = `bold 50px ${FONT}`;
    g.fillText('ABCD'[q.answer]!, 58, 251);
    g.fillStyle = '#1d2b3a';
    g.font = `19px ${FONT}`;
    wrapText(g, q.options[q.answer] ?? '', 58, 294, W - 82, 25, 2);
    g.fillStyle = '#7a8799';
    g.font = `16px ${FONT}`;
    wrapText(g, isTouchDevice() ? '放開「查手機」，點選項作答' : '放開空白鍵，按對應數字作答', 16, 362, W - 32, 22, 2);
  }
  // The message box.
  g.strokeStyle = '#c9d3df';
  g.lineWidth = 2;
  g.beginPath(); g.roundRect(12, H - 92, W - 24, 38, 19); g.stroke();
  g.fillStyle = '#9aa7b6';
  g.font = `16px ${FONT}`;
  g.fillText('問問雲寶GPT', 28, H - 72);
  g.fillStyle = '#2f8f55';
  g.beginPath(); g.arc(W - 32, H - 73, 14, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#fff';
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(W - 32, H - 66); g.lineTo(W - 32, H - 80); g.moveTo(W - 38, H - 74); g.lineTo(W - 32, H - 80); g.lineTo(W - 26, H - 74); g.stroke();
  // Nav bar.
  g.fillStyle = '#c9d3df';
  g.fillRect(0, H - 46, W, 46);
  g.fillStyle = '#5b6b80';
  g.fillRect(W * 0.25 - 10, H - 33, 20, 20);
  g.beginPath(); g.arc(W * 0.5, H - 23, 11, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(W * 0.75 + 10, H - 34); g.lineTo(W * 0.75 - 8, H - 23); g.lineTo(W * 0.75 + 10, H - 12); g.fill();
  tex.needsUpdate = true;
}

/** The pencil: to the box, along the letter's strokes, back to its place; your right hand goes with it. */
function writeStep(r: Room, dt: number, p: number): void {
  if (writing) writing.t = (performance.now() - writing.at) / 1000; // real time: the card's verdict waits the same
  const T = writing?.t ?? 0;
  if (writing && T >= PEN_TO + PEN_WRITE + PEN_BACK) { writing = null; drawSheet(); }
  // Eyes on the sheet a little ahead of the pencil, and up again as it is put down.
  const on = writing !== null && T < PEN_TO + PEN_WRITE + 0.1;
  glance = clamp(glance + (on ? dt / 0.22 : -dt / 0.3), 0, 1);
  if (!writing) {
    r.pencil.position.copy(PEN_REST.p);
    r.pencil.quaternion.copy(penRestQ);
    r.hand.root.visible = false;
    return;
  }
  const part = clamp((T - PEN_TO) / PEN_WRITE, 0, 1);
  if (T >= PEN_TO && T <= PEN_TO + PEN_WRITE + 0.1) drawSheet();
  const at = drawLetter(null, writing.i, writing.a, part);
  const { width: W, height: H } = r.sheet.canvas;
  penGoal.set((at.x / W - 0.5) * SHEET.w, (0.5 - at.y / H) * SHEET.h, 0.002);
  r.sheetMesh.updateMatrixWorld(true);
  r.sheetMesh.localToWorld(penGoal);
  // 0 lying on the desk .. 1 at the paper, over a small arc.
  const m = ease(clamp(T < PEN_TO ? (T - HAND_ALONE) / (PEN_TO - HAND_ALONE) : 1 - (T - PEN_TO - PEN_WRITE) / (PEN_BACK - HAND_ALONE), 0, 1));
  const reach = ease(clamp(Math.min(T, PEN_TO + PEN_WRITE + PEN_BACK - T) / HAND_ALONE, 0, 1));
  penAt.copy(PEN_REST.p).lerp(penGoal, m);
  penAt.y += Math.sin(m * Math.PI) * 0.05;
  r.pencil.position.copy(penAt);
  r.pencil.quaternion.copy(penRestQ).slerp(penWriteQ, m);
  // The hand comes over the desk edge, holds the pencil a little above its point, and goes back.
  grip.set(0, 0.05, 0).applyQuaternion(r.pencil.quaternion).add(penAt);
  r.hand.root.visible = reach > 0.05 && p < 0.3;
  r.hand.root.position.copy(ELBOW).lerp(grip, reach);
  grip.copy(ELBOW).sub(r.hand.root.position);
  if (grip.lengthSq() > 1e-6) r.hand.arm.quaternion.setFromUnitVectors(UP, grip.normalize());
}

function wrapText(g: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, lh: number, max: number): void {
  let line = '';
  let n = 0;
  for (const ch of text) {
    if (g.measureText(line + ch).width > w) {
      if (n === max - 1) { g.fillText(line.slice(0, -1) + '…', x, y + n * lh); return; }
      g.fillText(line, x, y + n * lh);
      n++;
      line = '';
    }
    line += ch;
  }
  g.fillText(line, x, y + n * lh);
}

/** The answer sheet on the desk: one box per question, your letter in it once answered. */
function drawSheet(): void {
  if (!room) return;
  const { canvas, tex } = room.sheet;
  const g = canvas.getContext('2d');
  if (!g) return;
  const W = canvas.width, H = canvas.height;
  g.fillStyle = '#f7f9fc';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#1d2b3a';
  g.font = 'bold 34px "Cubic 11", system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText('答 案 卷', W / 2, 52);
  g.font = '18px system-ui, "PingFang TC", sans-serif';
  g.textAlign = 'left';
  g.fillText('科目：物件導向　座號：27', 30, 92);
  const n = questions.length;
  g.strokeStyle = '#2f7fd6';
  g.lineWidth = 3;
  for (let k = 0; k < n; k++) {
    const { x, y, w: bw, h: bh } = sheetBox(k);
    g.strokeRect(x, y, bw, bh);
    g.fillStyle = '#2f7fd6';
    g.font = '16px system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillText(String(k + 1), x + 6, y + 18);
    const a = answers[k];
    g.textAlign = 'center';
    if (a === null || a === undefined) {
      g.fillStyle = '#1d2b3a';
      g.fillRect(x + bw / 2 - 10, y + bh / 2 + 4, 20, 4);
    } else {
      drawLetter(g, k, a, writing?.i === k ? clamp((writing.t - PEN_TO) / PEN_WRITE, 0, 1) : 1);
      g.strokeStyle = '#2f7fd6';
      g.lineWidth = 3;
    }
  }
  g.textAlign = 'left';
  tex.needsUpdate = true;
}

function canvasTex(w: number, h: number, track: { dispose(): void }[]): { canvas: HTMLCanvasElement; tex: CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  track.push(tex);
  return { canvas, tex };
}

function buildRoom(): Room {
  const scene = new Scene();
  scene.background = new Color(0xdce6ea);
  const disposables: { dispose(): void }[] = [];
  const mats = new Map<number, MeshStandardMaterial>();
  const mat = (c: number, rough = 0.85): MeshStandardMaterial => {
    let m = mats.get(c);
    if (!m) { m = new MeshStandardMaterial({ color: c, roughness: rough }); mats.set(c, m); disposables.push(m); }
    return m;
  };
  const geo = <G extends BufferGeometry>(g: G): G => { disposables.push(g); return g; };
  const box = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, parent: Object3D = scene): Mesh => {
    const m = new Mesh(geo(new BoxGeometry(w, h, d)), mat(color));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  scene.add(new HemisphereLight(0xf4f7ff, 0x9a8f7c, 1.35));
  const sun = new DirectionalLight(0xfff3dd, 1.5);
  sun.position.set(8, 9, 4);
  scene.add(sun);

  // Shell: floor, ceiling, walls, windows on the right, door at the back left.
  box(ROOM_W, 0.1, ROOM_D, 0xc9bfa9, 0, -0.05, ROOM_D / 2);
  box(ROOM_W, 0.1, ROOM_D, 0xf2f1ec, 0, ROOM_H + 0.05, ROOM_D / 2);
  box(ROOM_W, ROOM_H, 0.1, 0xeae6da, 0, ROOM_H / 2, -0.05);
  box(ROOM_W, ROOM_H, 0.1, 0xeae6da, 0, ROOM_H / 2, ROOM_D + 0.05);
  box(0.1, ROOM_H, ROOM_D, 0xeae6da, -ROOM_W / 2 - 0.05, ROOM_H / 2, ROOM_D / 2);
  box(0.1, ROOM_H, ROOM_D, 0xeae6da, ROOM_W / 2 + 0.05, ROOM_H / 2, ROOM_D / 2);
  box(0.12, 0.25, ROOM_D, 0x8c7b63, ROOM_W / 2 - 0.02, 0.12, ROOM_D / 2); // skirting
  box(0.12, 0.25, ROOM_D, 0x8c7b63, -ROOM_W / 2 + 0.02, 0.12, ROOM_D / 2);
  const glass = new MeshBasicMaterial({ color: 0xbfe3f5 });
  disposables.push(glass);
  for (let k = 0; k < 4; k++) {
    const w = new Mesh(geo(new PlaneGeometry(2.2, 1.5)), glass);
    w.position.set(ROOM_W / 2 - 0.01, 1.85, 2.2 + k * 2.9);
    w.rotation.y = -Math.PI / 2;
    scene.add(w);
    box(0.08, 1.6, 0.1, 0x6f7f86, ROOM_W / 2 - 0.03, 1.85, 2.2 + k * 2.9 + 1.12);
    box(0.08, 1.6, 0.1, 0x6f7f86, ROOM_W / 2 - 0.03, 1.85, 2.2 + k * 2.9 - 1.12);
  }
  box(0.06, 2.1, 1.0, 0x8a6a48, -ROOM_W / 2 + 0.02, 1.05, ROOM_D - 1.2); // door
  for (let k = 0; k < 3; k++) {
    const lamp = new Mesh(geo(new PlaneGeometry(1.2, 0.3)), new MeshBasicMaterial({ color: 0xffffff }));
    disposables.push(lamp.material as Material);
    lamp.rotation.x = Math.PI / 2;
    for (const x of [-2.5, 2.5]) {
      const l = lamp.clone();
      l.position.set(x, ROOM_H - 0.01, 3 + k * 3.5);
      scene.add(l);
    }
  }

  // Blackboard with today's notice.
  const boardTex = canvasTex(1024, 270, disposables);
  {
    const g = boardTex.canvas.getContext('2d');
    if (g) {
      g.fillStyle = '#2f5a45';
      g.fillRect(0, 0, 1024, 270);
      g.fillStyle = '#f2f5ef';
      g.font = 'bold 64px "Cubic 11", system-ui, "PingFang TC", sans-serif';
      g.fillText('期中小考　物件導向', 60, 100);
      g.font = '44px "Cubic 11", system-ui, "PingFang TC", sans-serif';
      g.fillStyle = '#f6e7a6';
      g.fillText('考試中禁止使用手機！', 60, 180);
      g.fillStyle = '#f2f5ef';
      g.font = '34px system-ui, "PingFang TC", sans-serif';
      g.fillText('範圍：Ch1 – Ch4　　作答時間 4 分鐘', 60, 238);
    }
  }
  box(5.4, 1.45, 0.08, 0x5a4632, 0, 1.68, 0.02);
  const board = new Mesh(geo(new PlaneGeometry(5.2, 1.3)), new MeshBasicMaterial({ map: boardTex.tex }));
  disposables.push(board.material as Material);
  board.position.set(0, 1.68, 0.07);
  scene.add(board);
  box(5.2, 0.04, 0.12, 0x5a4632, 0, 0.98, 0.1);
  // Clock.
  const clock = new Mesh(geo(new CylinderGeometry(0.22, 0.22, 0.04, 24)), mat(0xffffff));
  clock.rotation.x = Math.PI / 2;
  clock.position.set(3.6, 2.6, 0.04);
  scene.add(clock);
  box(0.02, 0.14, 0.01, 0x222222, 3.6, 2.64, 0.07);
  box(0.1, 0.02, 0.01, 0x222222, 3.64, 2.6, 0.07);
  // Teacher's desk.
  box(1.4, 0.8, 0.6, 0x8a6a48, -3.2, 0.4, 1.0);
  box(1.5, 0.05, 0.7, 0x6d5238, -3.2, 0.82, 1.0);

  // Desks, chairs and classmates.
  const students: Room['students'] = [];
  const occluders: Room['occluders'] = [];
  const SHIRTS = [0x4f7cac, 0xd9774b, 0x6aa36f, 0xe0c35a, 0x9b6fb5, 0xeeeeee, 0x3e3e48, 0xc85a6a, 0x5aaeb3];
  const HAIR = [0x2a2018, 0x3b2a1e, 0x111111, 0x6b4a2b, 0x1d1d24];
  const skin = mat(0xf1c9a5, 0.8);
  const torsoGeo = geo(new CapsuleGeometry(0.17, 0.3, 3, 8).scale(1.1, 1, 0.75));
  const headGeo = geo(new SphereGeometry(0.12, 14, 10));
  const hairGeo = geo(new SphereGeometry(0.128, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.55));
  const armGeo = geo(new CapsuleGeometry(0.05, 0.34, 2, 6).translate(0, -0.2, 0));
  const empty = new Set(['0,0', '4,1', '1,4', '4,4']);
  ROWS.forEach((z, ri) => COLS.forEach((x, ci) => {
    // Desk (top 0.75) with a pencil tray, chair behind it.
    box(0.62, 0.035, 0.46, 0xc8a27a, x, 0.75, z);
    for (const [lx, lz] of [[-0.27, -0.19], [0.27, -0.19], [-0.27, 0.19], [0.27, 0.19]] as const) box(0.035, 0.74, 0.035, 0x707a80, x + lx, 0.37, z + lz);
    box(0.58, 0.02, 0.36, 0x8b8f93, x, 0.6, z - 0.02); // shelf under the top
    const cz = z + SEAT_BACK;
    box(0.42, 0.04, 0.4, 0x4f6d8a, x, 0.45, cz);
    box(0.42, 0.42, 0.04, 0x4f6d8a, x, 0.68, cz + 0.2);
    for (const [lx, lz] of [[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.17], [0.18, 0.17]] as const) box(0.03, 0.44, 0.03, 0x707a80, x + lx, 0.22, cz + lz);
    if (ci === ME.col && ri === ME.row) return;
    if (empty.has(`${ci},${ri}`)) return;
    const tall = ci === ME.col && ri === ME.row - 1;
    const body = new Group();
    body.position.set(x, 0.47, cz - 0.04);
    if (tall) body.scale.setScalar(1.14);
    const shirt = mat(SHIRTS[(ci * 7 + ri * 3) % SHIRTS.length]!);
    const torso = new Mesh(torsoGeo, shirt);
    torso.position.y = 0.36;
    const head = new Group();
    head.position.y = 0.8;
    const hm = new Mesh(headGeo, skin);
    const hair = new Mesh(hairGeo, mat(HAIR[(ci + ri * 2) % HAIR.length]!));
    hair.position.set(0, 0.0, -0.01);
    hair.rotation.x = -0.75; // covers the back of the head (you see them from behind)
    head.add(hm, hair);
    for (const side of [-1, 1]) {
      const arm = new Mesh(armGeo, shirt);
      arm.position.set(side * 0.21, 0.56, 0);
      arm.rotation.x = -1.15; // forearms on the desk
      body.add(arm);
    }
    body.add(torso, head);
    body.rotation.y = Math.PI; // facing the board (-z)
    scene.add(body);
    students.push({ head, seed: ci * 1.7 + ri * 2.3 });
    const nearMe = Math.hypot(x - MY.x, cz - MY.z) < 1.0;
    if (!nearMe || tall) occluders.push({ x, z: cz, r: tall ? 0.44 : 0.2 });
  }));
  void TALL;

  // Your desk: the question paper on the left, the answer sheet on the right, a pencil.
  const myDeskZ = ROWS[ME.row]!;
  const paperTex = canvasTex(384, 512, disposables);
  {
    const g = paperTex.canvas.getContext('2d');
    if (g) {
      g.fillStyle = '#f4f7fb';
      g.fillRect(0, 0, 384, 512);
      g.fillStyle = '#1d2b3a';
      g.font = 'bold 30px "Cubic 11", system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText('期 中 小 考', 192, 46);
      g.textAlign = 'left';
      for (let k = 0; k < 10; k++) {
        const y = 82 + k * 42;
        g.fillStyle = '#56606c';
        g.font = '16px system-ui, sans-serif';
        g.fillText(`${k + 1}.`, 18, y + 6);
        g.fillRect(44, y, 240 - (k % 3) * 30, 7);
        g.fillRect(44, y + 16, 110, 5);
        g.fillRect(170, y + 16, 110, 5);
      }
    }
  }
  const paper = new Mesh(geo(new PlaneGeometry(0.24, 0.32)), new MeshBasicMaterial({ map: paperTex.tex }));
  disposables.push(paper.material as Material);
  paper.rotation.set(-Math.PI / 2, 0, 0.12);
  paper.position.set(MY.x - 0.15, 0.77, myDeskZ + 0.02);
  scene.add(paper);
  const sheet = canvasTex(512, 420, disposables);
  const sheetMesh = new Mesh(geo(new PlaneGeometry(SHEET.w, SHEET.h)), new MeshBasicMaterial({ map: sheet.tex }));
  disposables.push(sheetMesh.material as Material);
  sheetMesh.rotation.set(-Math.PI / 2, 0, -0.08);
  sheetMesh.position.set(MY.x + 0.13, 0.771, myDeskZ + 0.06);
  scene.add(sheetMesh);
  // The pencil's origin is its tip, its body along +y.
  const pencil = new Group();
  const pencilPart = (g: BufferGeometry, c: number, y: number): void => { const m = new Mesh(geo(g), mat(c)); m.position.y = y; pencil.add(m); };
  pencilPart(new ConeGeometry(0.0022, 0.007, 6).rotateX(Math.PI), 0x2b2b2b, 0.0035);
  pencilPart(new CylinderGeometry(0.005, 0.0022, 0.014, 6), 0xe8c58f, 0.014);
  pencilPart(new CylinderGeometry(0.005, 0.005, 0.145, 6), 0xd23b3b, 0.0935);
  pencilPart(new CylinderGeometry(0.0052, 0.0052, 0.01, 8), 0xf2b8c0, 0.171);
  penRestQ.setFromUnitVectors(UP, new Vector3(0.88, 0, -0.48).normalize());
  penWriteQ.setFromUnitVectors(UP, new Vector3(0.42, 0.78, 0.46).normalize()); // leaning back toward your hand
  pencil.position.copy(PEN_REST.p);
  pencil.quaternion.copy(penRestQ);
  scene.add(pencil);
  // A white mitten and forearm with the character's dark outline (back faces, a little larger).
  const handRoot = new Group(), arm = new Group();
  const mitten = mat(0xf1eee8, 0.9), ink = new MeshBasicMaterial({ color: 0x251d18, side: BackSide });
  disposables.push(ink);
  const outlined = (g: BufferGeometry, o: BufferGeometry, parent: Object3D): void => { parent.add(new Mesh(geo(g), mitten), new Mesh(geo(o), ink)); };
  outlined(new SphereGeometry(0.02, 16, 12), new SphereGeometry(0.0228, 16, 12), handRoot);
  outlined(new CapsuleGeometry(0.0135, 0.4, 4, 12).translate(0, 0.21, 0), new CapsuleGeometry(0.0163, 0.4, 4, 12).translate(0, 0.21, 0), arm);
  handRoot.add(arm);
  handRoot.visible = false;
  scene.add(handRoot);

  // 郭教授: walks the aisles; her colours as on campus (storyRuntime LOOKS.teacher), long hair, glasses.
  const tRoot = new Group();
  const tMat = { shirt: mat(0x6d6d73), pants: mat(0x1f1f24), hair: mat(0x4a3a2a) };
  const legGeo = geo(new CapsuleGeometry(0.075, 0.72, 2, 6).translate(0, -0.42, 0));
  const legL = new Group(); legL.position.set(-0.1, 0.9, 0);
  const legR = new Group(); legR.position.set(0.1, 0.9, 0);
  legL.add(new Mesh(legGeo, tMat.pants));
  legR.add(new Mesh(legGeo, tMat.pants));
  const torso = new Mesh(geo(new CapsuleGeometry(0.2, 0.42, 3, 10).scale(1.1, 1, 0.75)), tMat.shirt);
  torso.position.y = 1.24;
  const head = new Group();
  head.position.y = 1.66;
  head.add(new Mesh(geo(new SphereGeometry(0.135, 16, 12)), skin));
  const tHair = new Mesh(geo(new SphereGeometry(0.142, 16, 6, 0, Math.PI * 2, 0, Math.PI * 0.5)), tMat.hair);
  tHair.position.set(0, 0.02, -0.015);
  head.add(tHair);
  const longHair = new Mesh(geo(new CapsuleGeometry(0.13, 0.22, 3, 10).scale(1.05, 1, 0.55)), tMat.hair);
  longHair.position.set(0, -0.12, -0.08);
  head.add(longHair);
  const glasses = new Mesh(geo(new BoxGeometry(0.22, 0.035, 0.02)), mat(0x15181c));
  glasses.position.set(0, 0.01, 0.13);
  head.add(glasses);
  // The face you see from a hand's width away when the third heart goes (hidden until then).
  const scare = new Group();
  scare.visible = false;
  head.add(scare);
  {
    const white = mat(0xffffff), dark = mat(0x140b0b), red = mat(0xa3242c), brow = mat(0x2c211a);
    const part = (g: BufferGeometry, m: Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): Mesh => {
      const o = new Mesh(geo(g), m);
      o.position.set(x, y, z);
      o.scale.set(sx, sy, sz);
      scare.add(o);
      return o;
    };
    for (const side of [-1, 1]) {
      part(new SphereGeometry(0.036, 28, 20), white, side * 0.05, 0.03, 0.111);
      part(new SphereGeometry(0.0065, 16, 12), dark, side * 0.047, 0.03, 0.144);
      part(new TorusGeometry(0.043, 0.005, 8, 28), dark, side * 0.051, 0.03, 0.128);
      part(new BoxGeometry(0.062, 0.013, 0.014), brow, side * 0.049, 0.085, 0.118).rotation.z = side * 0.45;
    }
    part(new BoxGeometry(0.018, 0.006, 0.006), dark, 0, 0.034, 0.14);
    part(new SphereGeometry(0.05, 20, 14), dark, 0, -0.066, 0.092, 0.92, 0.98, 0.8);
    part(new SphereGeometry(0.03, 16, 10), red, 0, -0.092, 0.107, 1, 0.55, 0.8);
    part(new BoxGeometry(0.05, 0.012, 0.012), white, 0, -0.049, 0.131);
  }
  const tArmGeo = geo(new CapsuleGeometry(0.055, 0.52, 2, 6).translate(0, -0.3, 0));
  const armL = new Group(); armL.position.set(-0.28, 1.48, 0);
  const armR = new Group(); armR.position.set(0.28, 1.48, 0);
  armL.add(new Mesh(tArmGeo, tMat.shirt));
  armR.add(new Mesh(tArmGeo, tMat.shirt));
  const bubbleTex = canvasTex(512, 128, disposables);
  {
    const g = bubbleTex.canvas.getContext('2d');
    if (g) {
      g.fillStyle = '#fffdf6';
      g.beginPath(); g.roundRect(8, 8, 496, 100, 26); g.fill();
      g.strokeStyle = '#c0392b'; g.lineWidth = 6; g.stroke();
      g.fillStyle = '#c0392b';
      g.font = 'bold 44px "Cubic 11", system-ui, "PingFang TC", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('那位同學！手機收起來！', 256, 60);
    }
  }
  const bubbleMat = new SpriteMaterial({ map: bubbleTex.tex, depthTest: false, transparent: true });
  disposables.push(bubbleMat);
  const bubble = new Sprite(bubbleMat);
  bubble.scale.set(1.9, 0.48, 1);
  bubble.position.y = 2.25;
  bubble.renderOrder = 10;
  tRoot.add(legL, legR, torso, head, armL, armR, bubble);
  scene.add(tRoot);

  // The teacher's view on the floor: a red fan (see `teacherSees`).
  const fan = new BufferGeometry();
  const pts: number[] = [0, 0, 0];
  const N = 24, R = 7;
  for (let k = 0; k <= N; k++) {
    const a = -VIEW_HALF + (2 * VIEW_HALF * k) / N;
    pts.push(Math.sin(a) * R, 0, Math.cos(a) * R);
  }
  const idx: number[] = [];
  for (let k = 1; k <= N; k++) idx.push(0, k, k + 1);
  fan.setAttribute('position', new Float32BufferAttribute(pts, 3));
  fan.setIndex(idx);
  disposables.push(fan);
  const coneMat = new MeshBasicMaterial({ color: 0xe0443a, transparent: true, opacity: 0.16, depthWrite: false, side: DoubleSide });
  disposables.push(coneMat);
  const cone = new Mesh(fan, coneMat);
  cone.renderOrder = 2;
  scene.add(cone);

  // Your phone (held by your character's own hands, see ExamBody).
  const camera = new PerspectiveCamera(70, 16 / 9, 0.03, 60);
  scene.add(camera);
  const phoneG = new Group();
  const bodyM = new Mesh(geo(new BoxGeometry(0.075, 0.15, 0.009)), mat(0x1f2530, 0.4));
  const screen = canvasTex(256, 480, disposables);
  const scr = new Mesh(geo(new PlaneGeometry(0.068, 0.136)), new MeshBasicMaterial({ map: screen.tex }));
  disposables.push(scr.material as Material);
  scr.position.z = 0.0048;
  phoneG.add(bodyM, scr);
  phoneG.visible = false;
  scene.add(phoneG);

  return {
    scene,
    camera,
    disposables,
    teacher: { scare, glasses, root: tRoot, legL, legR, armL, armR, head, bubble },
    cone,
    coneMat,
    students,
    occluders,
    phone: phoneG,
    phoneScreen: screen,
    sheet,
    sheetMesh,
    pencil,
    hand: { root: handRoot, arm },
  };
}

