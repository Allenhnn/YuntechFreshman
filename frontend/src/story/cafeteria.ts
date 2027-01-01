import {
  BoxGeometry, BufferAttribute, CapsuleGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, MeshStandardMaterial, SphereGeometry, TorusGeometry,
  type BufferGeometry, type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ResourceTracker } from '../core/resources';
import { createPlanTransform } from '../buildings/planTransform';

/**
 * 學生餐廳 at lunch (使用者 2026-12-24): clerks behind both counters, always there, dressed up as the
 * restaurants' animals (gorillas at 猩猩複合式餐飲, monkeys at 猴子食堂); and while
 * the Day 1 lunch is on, students eating at the tables and queueing at the two restaurants, the two
 * roommates, and the queue you have to stand in yourself. A student who has been served carries the
 * tray to a free seat and eats; one who has finished goes to queue again.
 *
 * Everything is in the plan's own metres (plan-234786939.json), inside a group turned onto the campus.
 * All the people are drawn as a dozen instanced meshes.
 */

const TRANSFORM = { angleDeg: 349, planCentroid: [49.025, 71.866] as [number, number], worldCentroid: [156.385, 219.218] as [number, number] };
const XF = createPlanTransform({ transform: TRANSFORM });
/** The middle of the hall; people are drawn and move only while you are this near. */
const HALL = XF.toWorld(53, 69);
const NEAR = 48;

type XZ = readonly [number, number];
export type LineId = 'monkey' | 'gorilla';
interface LineSpec { front: XZ; step: XZ; yaw: number }
/** The queue at each counter: where the first in line stands, and the way it grows. */
const LINES: Readonly<Record<LineId, LineSpec>> = {
  monkey: { front: [53.35, 54.25], step: [0, 0.95], yaw: Math.PI },
  gorilla: { front: [66.8, 76.1], step: [-0.95, 0], yaw: Math.PI / 2 },
};
const LINE_IDS = ['monkey', 'gorilla'] as const;
const slotOf = (l: LineSpec, i: number): XZ => [l.front[0] + l.step[0] * i, l.front[1] + l.step[1] * i];

const CLERKS: readonly { at: XZ; yaw: number }[] = [
  { at: [53.35, 52.15], yaw: 0 }, { at: [48.6, 52.15], yaw: 0 }, { at: [58.1, 52.15], yaw: 0 },
  { at: [68.87, 76.1], yaw: -Math.PI / 2 }, { at: [68.87, 79.4], yaw: -Math.PI / 2 },
];

/** A chair by its table's centre and corner: 0/1 on the north side (left/right), 2/3 on the south side. */
interface Place { x: number; z: number; yaw: number; tz: number; tx: number }
const place = (tx: number, tz: number, corner: number): Place => {
  const south = corner > 1;
  return { x: tx + (corner % 2 ? 0.4 : -0.4), z: tz + (south ? 0.52 : -0.52), yaw: south ? Math.PI : 0, tx, tz };
};
const places = (list: readonly [number, number, readonly number[]][]): Place[] => list.flatMap(([x, z, cs]) => cs.map((c) => place(x, z, c)));
/** Students who sit and eat the whole time. */
const EATERS = places([
  [45.8, 67.7, [0, 1, 3]], [48.8, 70.5, [0, 2]], [45.8, 73.3, [1, 3]], [48.8, 76.1, [0, 1, 2, 3]], [45.8, 78.9, [2]], [48.8, 81.7, [0, 3]],
  [57.8, 67.7, [0, 2]], [57.8, 70.5, [1]], [57.8, 81.7, [0, 1, 2]], [60.8, 67.7, [1, 3]], [39.8, 67.7, [0, 2]],
]);
/** Seats used by those who queue (columns with no pillar in the aisles behind their chairs). */
const POOL: Readonly<Record<LineId, Place[]>> = {
  monkey: places([[42.8, 64.9, [0]], [51.8, 67.7, [0, 3]], [54.8, 67.7, [1]], [42.8, 70.5, [2]], [51.8, 70.5, [1]], [54.8, 70.5, [2]]]),
  gorilla: places([[51.8, 73.3, [0, 3]], [54.8, 73.3, [1]], [51.8, 76.1, [2]], [51.8, 78.9, [1]], [54.8, 78.9, [0]], [42.8, 76.1, [3]]]),
};
/** The roommates' table: 阿凱 and 小胖 side by side, you opposite. */
const MATE_SEATS = [place(54.8, 76.1, 0), place(54.8, 76.1, 1)] as const;
const MY_SEAT = place(54.8, 76.1, 2);
/** Where the roommates wait with their trays while you order. */
const ASIDE: readonly XZ[] = [[55, 54.6], [55.95, 54.75]];
const QUEUE_LEN = 3;
/** Seconds at the counter: normally, and while you are in the line. */
const SERVE = 10, SERVE_QUICK = 2.2, SERVE_MATE = 1.2;
const WALK = 1.45, MATE_WALK = 2.3;

const SHIRTS = [0xd8553a, 0x2c6fd6, 0xf2c230, 0x26a69a, 0x8a5bd6, 0xe8e4da, 0x34495e, 0xf08a24, 0x5b8c5a, 0xff8fb1];
const PANTS = [0x34495e, 0x1f1f24, 0x5c6b7a, 0x6b5a45];
const HAIRS = [0x1c1a19, 0x2b211b, 0x3d2b20, 0x151515, 0x5a3b26];
const SKINS = [0xf1c9a5, 0xe8b98f, 0xf6d7bb];
const FOODS = [0xe9c46a, 0xd98f4e, 0xf3ead2, 0xb5562b, 0x8fae5d];

type Mode = 'sit' | 'walk' | 'line' | 'stand';
interface Person {
  x: number; z: number; yaw: number;
  mode: Mode;
  path: XZ[];
  /** Called when the path has been walked. */
  then: (() => void) | null;
  seat: Place | null;
  tray: boolean;
  /** Walking right now (0…1), and how far through the stride. */
  gait: number; stride: number;
  seed: number;
  /** Seconds in the seat. */
  sat: number;
  clerk: boolean;
  /** Only the tray is drawn (your own, on the table in front of you). */
  ghost: boolean;
  look: { shirt: number; pants: number; hair: number; skin: number; food: number };
}
interface Line { id: LineId; spec: LineSpec; who: (Person | 'me')[]; t: number }

/** A roommate as the name tags and the talk radius need it (world). */
export interface MateView { x: number; z: number; sitting: boolean }
export type LunchStage = 'table' | 'queue' | 'eat';

export interface Cafeteria {
  update(dt: number, time: number, px: number, pz: number): void;
  /** Lunch time in the hall: brings the students and roommates in (or sends them away). */
  setLunch(on: boolean, stage: LunchStage): void;
  readonly lunch: boolean;
  /** Metres from the middle of the hall. */
  distance(px: number, pz: number): number;
  /** The roommates (阿凱, 小胖), or null when they are not here. */
  mate(i: 0 | 1): MateView | null;
  /** The queue you could join from here, or null. */
  lineNear(px: number, pz: number): LineId | null;
  /** You line up; behind the roommates when they are in this line. */
  join(id: LineId): void;
  leave(): void;
  /** Your place: the line, how many are ahead, and whether you may still walk off (not once a roommate has ordered). */
  readonly mine: { id: LineId; ahead: number; free: boolean } | null;
  /** It is your turn (you stand at the counter). */
  readonly atCounter: boolean;
  /** Which way to walk to your place in the line (length 0…1), and the way it faces; null when not in one. */
  lead(px: number, pz: number): { x: number; z: number; yaw: number } | null;
  /** World point of your place in the line. */
  mySlot(): { x: number; z: number } | null;
  /** Your chair at the roommates' table, and where you step off it (world). */
  readonly mySeat: { x: number; z: number; standX: number; standZ: number };
  /** Somebody sits on the chair there (world). */
  taken(x: number, z: number): boolean;
  dispose(): void;
}

export function createCafeteria(scene: Scene, tracker: ResourceTracker): Cafeteria {
  const root = new Group();
  root.name = 'cafeteria-people';
  root.rotation.y = XF.rotY;
  const [ox, oz] = XF.toWorld(0, 0);
  root.position.set(ox, 0, oz);
  root.visible = false;
  scene.add(root);

  // --- Meshes ---------------------------------------------------------------------------------
  const CAP = CLERKS.length + EATERS.length + 2 * (QUEUE_LEN + 5) + 3;
  const plain = tracker.material(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }));
  const meshes: InstancedMesh[] = [];
  const inst = (geo: BufferGeometry, per = 1, shadow = false, mat = plain): InstancedMesh => {
    const m = new InstancedMesh(tracker.geometry(geo), mat, CAP * per);
    m.frustumCulled = false; // spread over the hall, and only drawn near it
    m.castShadow = shadow;
    m.count = 0;
    meshes.push(m);
    root.add(m);
    return m;
  };
  const merged = (list: BufferGeometry[]): BufferGeometry => mergeGeometries(list.map((g) => g.toNonIndexed()))!;
  const torsoM = inst(new CapsuleGeometry(0.17, 0.32, 3, 8).scale(1.1, 1, 0.7).translate(0, 0.3, 0), 1, true);
  const headM = inst(new SphereGeometry(0.12, 12, 10).translate(0, 0.74, 0));
  const hairM = inst(new SphereGeometry(0.128, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.55).translate(0, 0.76, -0.01));
  const eyesM = inst(merged([-0.045, 0.045].map((x) => new SphereGeometry(0.014, 6, 5).translate(x, 0.745, 0.113))));
  const thighM = inst(new CapsuleGeometry(0.075, 0.28, 2, 6).translate(0, -0.2, 0), 2);
  const shinM = inst(new CapsuleGeometry(0.065, 0.29, 2, 6).translate(0, -0.2, 0), 2);
  const armM = inst(new CapsuleGeometry(0.05, 0.44, 2, 6).translate(0, -0.25, 0), 2);
  // Animal suits: a hood with the animal's face over the wearer's own, and what goes on the body; the apron's bib and skirt.
  const suit = tracker.material(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, vertexColors: true, side: DoubleSide }));
  const painted = (list: readonly (readonly [geo: BufferGeometry, color: number])[]): BufferGeometry => merged(list.map(([geo, color]) => {
    const c = new Color(color), n = geo.attributes.position!.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    geo.setAttribute('color', new BufferAttribute(a, 3));
    return geo;
  }));
  const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): BufferGeometry => new SphereGeometry(r, 14, 10).scale(sx, sy, sz).translate(x, y, z);
  /** Hood open in front for the wearer's face, closed over the forehead. */
  const hood = (r: number, y: number): BufferGeometry[] => [
    new SphereGeometry(r, 18, 12, Math.PI / 2 + 0.82, Math.PI * 2 - 1.64, 0, Math.PI * 0.86).translate(0, y, -0.015), new SphereGeometry(r, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.34).translate(0, y, -0.015),
  ];
  const both = [-1, 1] as const;
  const FUR = { gorilla: 0x35302e, monkey: 0x8a5630 }, SKIN = { gorilla: 0xa58a74, monkey: 0xf2c79d }, INK = 0x17130f;
  const gorillaHeadM = inst(painted([
    ...hood(0.185, 0.755).map((h) => [h, FUR.gorilla] as const),
    [ball(0.15, 0, 0.94, -0.03, 1.02, 0.95, 1), FUR.gorilla], [ball(0.07, 0, 1.06, -0.05, 0.8, 1, 1.5), 0x282422], // crest
    [ball(0.105, 0, 0.935, 0.075, 1.05, 0.72, 0.62), SKIN.gorilla], [ball(0.085, 0, 0.885, 0.125, 1.15, 0.62, 0.75), SKIN.gorilla], // face and muzzle
    [ball(0.05, 0, 0.985, 0.13, 2.1, 0.5, 0.7), 0x282422], // brow
    ...both.flatMap((s) => [[ball(0.017, s * 0.045, 0.951, 0.142), INK], [ball(0.013, s * 0.022, 0.905, 0.184, 1.2, 0.8, 0.6), INK], [ball(0.042, s * 0.165, 0.93, -0.02, 0.5, 1, 1), SKIN.gorilla]] as const),
  ]), 1, false, suit);
  const monkeyHeadM = inst(painted([
    ...hood(0.18, 0.755).map((h) => [h, FUR.monkey] as const),
    [ball(0.145, 0, 0.935, -0.03, 1, 0.95, 1), FUR.monkey], [ball(0.03, 0, 1.085, -0.02, 0.7, 1.5, 0.7), FUR.monkey],
    ...both.flatMap((s) => [
      [ball(0.075, s * 0.19, 0.94, -0.02, 0.9, 1, 0.45), FUR.monkey], [ball(0.05, s * 0.195, 0.94, 0.006, 0.9, 1, 0.45), SKIN.monkey],
      [ball(0.058, s * 0.045, 0.965, 0.068, 1, 1.1, 0.7), SKIN.monkey], [ball(0.018, s * 0.045, 0.968, 0.108), INK], [ball(0.009, s * 0.014, 0.91, 0.16), INK],
    ] as const),
    [ball(0.085, 0, 0.895, 0.085, 1.15, 0.72, 0.85), SKIN.monkey], [new TorusGeometry(0.032, 0.006, 5, 12, Math.PI).rotateZ(Math.PI).translate(0, 0.893, 0.156), 0x8f3d22],
  ]), 1, false, suit);
  const gorillaBodyM = inst(painted([
    [ball(0.2, 0, 0.44, -0.01, 1.4, 0.8, 0.85), FUR.gorilla], [ball(0.15, 0, 0.3, -0.07, 1.1, 1.3, 0.7), 0x8d8a88], [ball(0.1, 0, 0.5, 0.125, 1.4, 0.55, 0.35), SKIN.gorilla], // shoulders, silver back, chest
  ]), 1, true, suit);
  const monkeyBodyM = inst(painted([
    [ball(0.14, 0, 0.4, 0.05, 1, 1.1, 0.65), SKIN.monkey], [new TorusGeometry(0.17, 0.026, 7, 20, Math.PI * 1.45).rotateY(Math.PI / 2).translate(0, 0.2, -0.26), FUR.monkey], // belly, curled tail
  ]), 1, true, suit);
  const SUITS = [gorillaHeadM, monkeyHeadM, gorillaBodyM, monkeyBodyM];
  const isGorilla = (p: Person): boolean => p.x > 60; // behind the east counter
  const apronM = inst(merged([new BoxGeometry(0.26, 0.3, 0.03).translate(0, 0.36, 0.125), new BoxGeometry(0.36, 0.34, 0.03).translate(0, 0.04, 0.125)]));
  const trayM = inst(new BoxGeometry(0.4, 0.02, 0.28));
  const bowlM = inst(new CylinderGeometry(0.095, 0.06, 0.07, 14).translate(-0.05, 0.045, 0));
  const foodM = inst(new SphereGeometry(0.088, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.45, 1).translate(-0.05, 0.075, 0));

  // --- People ---------------------------------------------------------------------------------
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
  const person = (x: number, z: number, yaw: number, mode: Mode, over: Partial<Person['look']> = {}): Person => ({
    x, z, yaw, mode, path: [], then: null, seat: null, tray: false, gait: 0, stride: Math.random() * 6, seed: Math.random() * 20, sat: Math.random() * 14, clerk: false, ghost: false,
    look: { shirt: pick(SHIRTS), pants: pick(PANTS), hair: pick(HAIRS), skin: pick(SKINS), food: pick(FOODS), ...over },
  });
  const clerks = CLERKS.map((c) => {
    const p = person(c.at[0], c.at[1], c.yaw, 'stand', c.at[0] > 60 ? { shirt: FUR.gorilla, pants: FUR.gorilla } : { shirt: FUR.monkey, pants: FUR.monkey });
    p.clerk = true;
    return p;
  });
  let eaters: Person[] = [];
  let pool: Record<LineId, Person[]> = { monkey: [], gorilla: [] };
  let mates: [Person, Person] | null = null;
  let myTray: Person | null = null;
  let lunch = false;
  let all: Person[] = [...clerks];
  const lines: Record<LineId, Line> = {
    monkey: { id: 'monkey', spec: LINES.monkey, who: [], t: 0 },
    gorilla: { id: 'gorilla', spec: LINES.gorilla, who: [], t: 0 },
  };
  let myLine: Line | null = null;
  let ordered = 0; // roommates served while you queue with them
  let atCounter = false;
  /** The roommates queue with you: they go first, and nobody is served past them until you have come too. */
  let trio = false;

  const tint = new Color();
  const dress = (): void => {
    for (const m of meshes) m.count = 0;
    all.forEach((p, i) => {
      const put = (m: InstancedMesh, k: number, c: number): void => { m.setColorAt(k, tint.setHex(c)); };
      put(torsoM, i, p.look.shirt);
      put(headM, i, p.look.skin);
      put(hairM, i, p.look.hair);
      put(eyesM, i, 0x1b1b1f);
      put(apronM, i, isGorilla(p) ? 0x2f4a3a : 0xb5562b); // each restaurant's colour
      put(trayM, i, 0xc97b3a);
      put(bowlM, i, 0xf4f1ea);
      put(foodM, i, p.look.food);
      for (const k of [i * 2, i * 2 + 1]) { put(thighM, k, p.look.pants); put(shinM, k, p.look.pants); put(armM, k, p.look.shirt); }
    });
    for (const m of meshes) {
      m.count = all.length * (m === thighM || m === shinM || m === armM ? 2 : 1);
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  };
  dress();

  const sitDown = (p: Person, s: Place): void => {
    Object.assign(p, { x: s.x, z: s.z, yaw: s.yaw, mode: 'sit', seat: s, tray: true, path: [], then: null, gait: 0, sat: 0 });
  };
  /** The free floor behind a chair, then the aisle at the end of its table (the side without the pillars). */
  const aisle = (s: Place): [XZ, XZ] => {
    const z = s.tz + (s.z > s.tz ? 1.4 : -1.4), v = s.tx + (s.tx === 51.8 ? -1.5 : 1.5);
    return [[s.x, z], [v, z]];
  };
  /** Between a table's aisle and the queue of `id`, clear of the tables and pillars. */
  const link = (id: LineId, v: number): XZ[] => (id === 'monkey' ? [[v, 62.3]] : [[v, 77.5], [62.4, 77.5]]);
  const walk = (p: Person, path: readonly XZ[], then: () => void): void => {
    p.mode = 'walk';
    p.path = [...path];
    p.then = then;
    p.seat = null;
  };
  /** Up from the table and to the end of the line. */
  const goQueue = (p: Person, id: LineId): void => {
    const s = p.seat!, [a, b] = aisle(s), line = lines[id];
    p.tray = false;
    const end = slotOf(line.spec, line.who.length + 1);
    walk(p, [a, b, ...link(id, b[0]), end], () => { p.mode = 'line'; line.who.push(p); });
  };
  /** From the counter to seat `s` with the tray. */
  const goSit = (p: Person, id: LineId, s: Place): void => {
    const [a, b] = aisle(s), side: XZ[] = id === 'monkey' ? [[54.7, 54.8], [54.7, 62.3]] : [[66.2, 77.5]];
    p.tray = true;
    walk(p, [...side, ...link(id, b[0]).reverse(), b, a, [s.x, s.z]], () => sitDown(p, s));
    p.seat = s; // kept for them
  };

  const setLunch = (on: boolean, stage: LunchStage): void => {
    myLine = null;
    ordered = 0;
    atCounter = false;
    trio = on && stage === 'queue';
    eaters = [];
    pool = { monkey: [], gorilla: [] };
    mates = null;
    myTray = null;
    for (const id of LINE_IDS) { lines[id].who = []; lines[id].t = 0; }
    if (on) {
      eaters = EATERS.map((s) => { const p = person(s.x, s.z, s.yaw, 'sit'); sitDown(p, s); return p; });
      for (const id of LINE_IDS) {
        const line = lines[id];
        for (let i = 0; i < QUEUE_LEN; i++) {
          const [x, z] = slotOf(line.spec, i), p = person(x, z, line.spec.yaw, 'line');
          line.who.push(p);
          pool[id].push(p);
        }
        for (const s of POOL[id].slice(0, 5)) { const p = person(s.x, s.z, s.yaw, 'sit'); sitDown(p, s); p.sat = Math.random() * 14; pool[id].push(p); }
      }
      mates = [
        person(0, 0, 0, 'sit', { shirt: 0x2c6fd6, pants: 0x34495e, hair: 0x1c1a19, skin: SKINS[0]! }),
        person(0, 0, 0, 'sit', { shirt: 0xf08a24, pants: 0x34495e, hair: 0x1c1a19, skin: SKINS[0]! }),
      ];
      mates.forEach((m, i) => {
        sitDown(m, MATE_SEATS[i]!);
        m.tray = stage === 'eat';
        if (stage === 'queue') {
          const line = lines.monkey, [x, z] = slotOf(line.spec, line.who.length);
          Object.assign(m, { x, z, yaw: line.spec.yaw, mode: 'line', seat: null });
          line.who.push(m);
        }
      });
      if (stage === 'eat') {
        myTray = person(0, 0, 0, 'sit');
        sitDown(myTray, MY_SEAT);
        myTray.ghost = true;
      }
    }
    lunch = on;
    all = [...clerks, ...eaters, ...pool.monkey, ...pool.gorilla, ...(mates ?? []), ...(myTray ? [myTray] : [])];
    dress();
  };

  const isMate = (p: Person | 'me' | undefined): boolean => !!mates && p !== undefined && p !== 'me' && mates.includes(p);
  /** The roommates stand in this line (or are on the way) and wait for you to come too. */
  const waiting = (line: Line): boolean => trio && line.id === 'monkey' && myLine !== line && ordered === 0 && line.who.some(isMate);

  const turn = (p: Person, yaw: number, dt: number): void => {
    const d = Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw));
    p.yaw += d * Math.min(1, dt * 9);
  };
  /** One step toward (x, z); true once there. */
  const step = (p: Person, x: number, z: number, dt: number): boolean => {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), s = (isMate(p) ? MATE_WALK : WALK) * dt;
    if (d <= s || d < 0.02) { p.x = x; p.z = z; return true; }
    p.x += (dx / d) * s;
    p.z += (dz / d) * s;
    p.stride += dt * 7.5;
    p.gait = Math.min(1, p.gait + dt * 6);
    turn(p, Math.atan2(dx, dz), dt);
    return false;
  };

  const runLine = (line: Line, dt: number, px: number, pz: number): void => {
    line.who.forEach((p, i) => {
      if (p === 'me') return;
      const [x, z] = slotOf(line.spec, i);
      if (step(p, x, z, dt)) { p.gait = Math.max(0, p.gait - dt * 6); turn(p, line.spec.yaw, dt); }
    });
    const mine = myLine === line;
    const front = line.who[0];
    if (front === 'me') {
      if ((!trio || ordered === 2) && Math.hypot(px - line.spec.front[0], pz - line.spec.front[1]) < 0.4) atCounter = true;
    } else if (front && !waiting(line) && Math.hypot(front.x - line.spec.front[0], front.z - line.spec.front[1]) < 0.05) {
      line.t += dt;
      const mate = isMate(front);
      if (line.t > (mate ? SERVE_MATE : mine ? SERVE_QUICK : SERVE)) {
        const seat = mate ? null : POOL[line.id].find((s) => !pool[line.id].some((p) => p.seat === s));
        if (mate) {
          const at = ASIDE[mates!.indexOf(front)]!;
          line.who.shift();
          ordered++;
          front.tray = true;
          walk(front, [[54.6, 54.4], at], () => { front.mode = 'stand'; });
          line.t = 0;
        } else if (seat) {
          line.who.shift();
          goSit(front, line.id, seat);
          line.t = 0;
        }
      }
    }
    // Somebody who has finished eating joins, so the line stays about as long.
    const students = pool[line.id].filter((p) => p.mode === 'line' || (p.mode === 'walk' && !p.tray)).length;
    if (students < QUEUE_LEN + 1 && !waiting(line)) {
      const next = pool[line.id].filter((p) => p.mode === 'sit' && p.sat > 9).sort((a, b) => b.sat - a.sat)[0];
      if (next) goQueue(next, line.id);
    }
  };

  // --- Drawing --------------------------------------------------------------------------------
  const base = new Matrix4(), part = new Matrix4(), hold = new Matrix4(), NONE = new Matrix4().makeScale(0, 0, 0);
  /** Part at (x, y, z) in the person's frame, turned about x (and z). */
  const at = (m: InstancedMesh, k: number, x: number, y: number, z: number, rx = 0, rz = 0, ry = 0): void => {
    part.makeRotationX(rx);
    if (rz) part.multiply(hold.makeRotationZ(rz));
    if (ry) part.multiply(hold.makeRotationY(ry));
    part.setPosition(x, y, z);
    m.setMatrixAt(k, part.premultiply(base));
  };
  const draw = (time: number): void => {
    all.forEach((p, i) => {
      const sit = p.mode === 'sit', t = time + p.seed;
      if (p.ghost) {
        base.makeRotationY(p.yaw);
        base.setPosition(p.x, 0, p.z);
        for (const m of meshes) for (const k of m.count > all.length ? [i * 2, i * 2 + 1] : [i]) m.setMatrixAt(k, NONE);
        for (const m of [trayM, bowlM, foodM]) at(m, i, 0, 0.775, 0.37);
        return;
      }
      const hip = sit ? 0.5 : 0.82 + Math.abs(Math.sin(p.stride)) * 0.02 * p.gait;
      base.makeRotationY(p.yaw);
      base.setPosition(p.x, 0, p.z);
      const breathe = Math.sin(t * 2) * 0.012;
      // Eating: bent a little over the bowl, looking up at the others now and then.
      const chat = sit ? Math.max(0, Math.sin(t * 0.45)) : 0;
      const lean = sit && p.tray ? 0.12 : p.clerk ? 0.06 : 0;
      at(torsoM, i, 0, hip + breathe, 0, lean);
      const hy = hip + breathe, hr = lean + (sit && p.tray ? 0.1 * (1 - chat) : 0), hturn = chat * Math.sin(t * 0.8) * 0.6;
      for (const m of [headM, hairM, eyesM]) at(m, i, 0, hy, 0, hr, 0, hturn);
      for (const m of SUITS) m.setMatrixAt(i, NONE);
      if (p.clerk) {
        at(isGorilla(p) ? gorillaHeadM : monkeyHeadM, i, 0, hy, 0, hr, 0, hturn);
        at(isGorilla(p) ? gorillaBodyM : monkeyBodyM, i, 0, hy, 0, lean);
        at(apronM, i, 0, hy - 0.02, isGorilla(p) ? 0.035 : 0.02, lean);
      } else apronM.setMatrixAt(i, NONE);
      const swing = Math.sin(p.stride) * 0.55 * p.gait;
      for (const s of [-1, 1] as const) {
        const k = i * 2 + (s > 0 ? 1 : 0), a = sit ? -Math.PI / 2 : swing * s;
        at(thighM, k, s * 0.1, hip, 0, a);
        // The knee gives as the leg comes forward.
        at(shinM, k, s * 0.1, hip - Math.cos(a) * 0.4, -Math.sin(a) * 0.4, sit ? 0 : a + Math.max(0, swing * s) * 0.7);
        let rx = -swing * s * 0.8, rz = s * 0.08;
        if (p.clerk) { rx = -0.95 - Math.sin(t * 3.2 + s) * 0.16; rz = -s * 0.12; } // busy at the counter
        else if (sit && p.tray) {
          const bite = s > 0 ? Math.max(0, Math.sin(t * 1.5)) ** 2 : 0;
          rx = -0.95 - bite * 1.15; rz = -s * (0.18 + bite * 0.22);
        } else if (sit) { rx = -0.8; rz = -s * 0.15; }
        else if (p.tray) { rx = -1.15; rz = -s * 0.1; }
        at(armM, k, s * 0.23, hip + 0.54, lean * 0.5, rx, rz);
      }
      if (!p.tray) for (const m of [trayM, bowlM, foodM]) m.setMatrixAt(i, NONE);
      else for (const m of [trayM, bowlM, foodM]) at(m, i, 0, sit ? 0.775 : hip + 0.32, sit ? 0.37 : 0.47);
    });
    for (const m of meshes) m.instanceMatrix.needsUpdate = true;
  };

  const toLocal = (px: number, pz: number): [number, number] => XF.toPlan(px, pz);
  const [seatX, seatZ] = XF.toWorld(MY_SEAT.x, MY_SEAT.z), [standX, standZ] = XF.toWorld(MY_SEAT.x, MY_SEAT.tz + 1.4);
  const distance = (px: number, pz: number): number => Math.hypot(px - HALL[0], pz - HALL[1]);
  const seatsTaken = (): Person[] => (lunch ? all.filter((p) => p.mode === 'sit' && !p.ghost) : []);
  const myIndex = (): number => myLine?.who.indexOf('me') ?? -1;

  return {
    setLunch(on, stage) {
      // The roommates get up from the table and walk to the queue; anything else starts afresh.
      if (on && lunch && mates && stage === 'queue' && mates.every((m) => m.mode === 'sit' && !m.tray)) {
        trio = true;
        mates.forEach((m, i) => {
          const line = lines.monkey;
          walk(m, [[m.x, 74.7], [53.3, 74.7 - i * 0.6], [53.3, 62.3]], () => {
            m.mode = 'line';
            const me = line.who.indexOf('me'); // you were quicker: they are in front of you all the same
            if (me >= 0) line.who.splice(me, 0, m);
            else line.who.push(m);
          });
        });
        return;
      }
      setLunch(on, stage);
    },
    get lunch() { return lunch; },
    distance,
    mate(i) {
      const m = mates?.[i];
      if (!m) return null;
      const [x, z] = XF.toWorld(m.x, m.z);
      return { x, z, sitting: m.mode === 'sit' };
    },
    lineNear(px, pz) {
      if (!lunch) return null;
      const [x, z] = toLocal(px, pz);
      let best: LineId | null = null, bd = 2.4;
      for (const id of LINE_IDS) for (let i = 0; i <= lines[id].who.length; i++) {
        const [sx, sz] = slotOf(lines[id].spec, i), dd = Math.hypot(sx - x, sz - z);
        if (dd < bd) { bd = dd; best = id; }
      }
      return best;
    },
    join(id) {
      if (myLine) return;
      const line = lines[id];
      let k = line.who.length;
      line.who.forEach((p, i) => { if (isMate(p)) k = i + 1; });
      line.who.splice(k, 0, 'me');
      myLine = line;
      atCounter = false;
    },
    leave() {
      if (!myLine) return;
      myLine.who = myLine.who.filter((p) => p !== 'me');
      myLine.t = 0;
      myLine = null;
      atCounter = false;
    },
    get mine() { return myLine ? { id: myLine.id, ahead: myIndex(), free: ordered === 0 } : null; },
    get atCounter() { return atCounter; },
    lead(px, pz) {
      if (!myLine) return null;
      const [x, z] = toLocal(px, pz), [sx, sz] = slotOf(myLine.spec, myIndex());
      const dx = sx - x, dz = sz - z, d = Math.hypot(dx, dz), k = d < 0.12 ? 0 : Math.min(1, d / 0.6) / d;
      const [wx, wz] = XF.toWorld(dx * k, dz * k);
      return { x: wx - ox, z: wz - oz, yaw: myLine.spec.yaw + XF.rotY };
    },
    mySlot() {
      if (!myLine) return null;
      const [x, z] = XF.toWorld(...slotOf(myLine.spec, myIndex()));
      return { x, z };
    },
    mySeat: { x: seatX, z: seatZ, standX, standZ },
    taken(x, z) {
      const [lx, lz] = toLocal(x, z);
      return seatsTaken().some((p) => Math.hypot(p.x - lx, p.z - lz) < 0.3);
    },
    update(dt, time, px, pz) {
      root.visible = distance(px, pz) < NEAR;
      if (!root.visible) return;
      if (lunch) {
        const [x, z] = toLocal(px, pz);
        for (const p of all) {
          if (p.mode === 'sit') p.sat += dt;
          else if (p.mode === 'stand' && !p.clerk) p.gait = Math.max(0, p.gait - dt * 6);
          if (p.mode !== 'walk') continue;
          const to = p.path[0];
          if (to && !step(p, to[0], to[1], dt)) continue;
          p.path.shift();
          if (!p.path.length) { const f = p.then; p.then = null; f?.(); }
        }
        for (const id of LINE_IDS) runLine(lines[id], dt, x, z);
      }
      draw(time);
    },
    dispose() {
      for (const m of meshes) m.dispose();
      root.removeFromParent();
    },
  };
}
