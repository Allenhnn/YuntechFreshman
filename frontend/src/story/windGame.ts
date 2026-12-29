import {
  BoxGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, Group, InstancedMesh, Matrix4, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, TorusGeometry,
  type BufferGeometry, type Material, type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import type { ResourceTracker } from '../core/resources';
import { topTimer } from '../ui/topTimer';
import { MIXER } from './storyData';

/**
 * 聯誼的大風吹 (使用者 2026-12-24): ten chairs in a circle under the 36 週年 banner, ten people and you, so
 * there is always one without a chair: the 鬼, who stands in the middle. They call 「大風吹！」, everybody
 * asks 「吹什麼？」, and whoever fits the answer has to change to another chair while the 鬼 grabs one too
 * (「小風吹」: whoever does NOT fit). Left standing, or moved when you should not have (or the other way
 * round): you are the next 鬼. After `ROUNDS` rounds, whoever was caught most sings.
 *
 * You walk and sit in the real world: main.ts moves you, this decides. The ten others are instanced meshes.
 */

export const CHAIRS = 10;
export const ROUNDS = 6;
/** Seconds to change chairs. */
const GO_TIME = 9;
const RADIUS = 4.2;
/** Where you step off a chair, metres in front of it. */
const FRONT = 0.75;
/** This near a free chair you sit down on it. */
const SIT_R = 0.8;
/** Walking off this far from the middle ends the game. */
const LEAVE_R = 9.5;
/** Drawn only this near. */
const NEAR = 60;
const SING_TIME = 6;

/** `call` completes 「吹…的人」. `fact`: not to be seen, you say yourself whether it is true. */
export const TRAITS = [
  { id: 'glasses', call: '有戴眼鏡', short: '戴眼鏡' },
  { id: 'hat', call: '有戴帽子', short: '戴帽子' },
  { id: 'sneakers', call: '穿運動鞋', short: '穿運動鞋' },
  { id: 'blue', call: '身上有藍色', short: '身上有藍色' },
  { id: 'bus', call: '今天搭公車來', short: '今天搭公車', fact: true },
  { id: 'pet', call: '有養寵物', short: '有養寵物', fact: true },
  { id: 'music', call: '喜歡聽音樂', short: '喜歡聽音樂', fact: true },
  { id: 'night', call: '「我曾經熬夜到天亮」', short: '曾經熬夜到天亮', fact: true },
  { id: 'stage', call: '「我曾經上台表演過」', short: '曾經上台表演', fact: true },
] as const satisfies readonly { id: string; call: string; short: string; fact?: boolean }[];
export type TraitId = (typeof TRAITS)[number]['id'];
const traitOf = (id: TraitId): (typeof TRAITS)[number] => TRAITS.find((t) => t.id === id)!;
export const windText = (id: TraitId, small: boolean): string => `${small ? '小風吹，' : ''}吹${traitOf(id).call}的人！`;

interface Look { shirt: number; pants: number; hair: number; skin: number; long?: boolean }
interface Guest { key: string; name: string; look: Look; traits: readonly TraitId[] }
const mx = (i: number, skin = 0xf1c9a5): Look => ({ ...MIXER[i]!.look, skin, long: MIXER[i]!.long });
/** In MIXER's order: you may talk to any of them afterwards. What can be seen on them is in `traits`, and drawn from it. */
const GUESTS: readonly Guest[] = [
  { key: 'mx1', name: MIXER[0]!.name, look: mx(0), traits: ['sneakers', 'pet', 'music', 'stage'] },
  { key: 'mx2', name: MIXER[1]!.name, look: mx(1), traits: ['glasses', 'bus', 'night', 'music'] },
  { key: 'mx3', name: MIXER[2]!.name, look: mx(2), traits: ['sneakers', 'bus', 'stage'] },
  { key: 'wg4', name: MIXER[3]!.name, look: mx(3, 0xf6d7bb), traits: ['blue', 'glasses', 'pet', 'night'] },
  { key: 'wg5', name: MIXER[4]!.name, look: mx(4, 0xe8b98f), traits: ['hat', 'sneakers', 'music', 'night'] },
  { key: 'wg6', name: MIXER[5]!.name, look: mx(5, 0xf1c9a5), traits: ['hat', 'pet', 'bus', 'stage'] },
  { key: 'wg7', name: MIXER[6]!.name, look: mx(6, 0xe8b98f), traits: ['blue', 'sneakers', 'glasses', 'music'] },
  { key: 'wg8', name: MIXER[7]!.name, look: mx(7, 0xf1c9a5), traits: ['hat', 'bus', 'night'] },
  { key: 'wg9', name: MIXER[8]!.name, look: mx(8, 0xf6d7bb), traits: ['glasses', 'pet', 'stage'] },
  { key: 'wg10', name: MIXER[9]!.name, look: mx(9, 0xf1c9a5), traits: ['blue', 'sneakers', 'hat', 'music'] },
];
/** 小安 starts as the 鬼; your chair is the free one. */
const HOST = 2;
const MY_CHAIR = 0;
export const WIND_KEYS = GUESTS.map((g) => g.key);
export const windName = (i: number): string => GUESTS[i]!.name;

type Phase = 'ready' | 'shout' | 'ask' | 'go' | 'result' | 'call';
type Who = number | 'me';
export type WindWhy = 'slow' | 'moved' | 'stayed';

// ---------- The HUD's side -----------------------------------------------------------------------
export interface WindHud {
  /** The game is being played (the normal HUD steps aside). */
  on: boolean;
  phase: Phase | 'sing';
  round: number;
  small: boolean;
  /** What is being said, and who says it. */
  say: { who: string; text: string; n: number } | null;
  /** The condition, once called. */
  trait: TraitId | null;
  oni: string;
  /** What you have to do while chairs change (使用者 2026-12-29：直觀一點): run for a chair, stay put, or you have one. */
  task: 'grab' | 'stay' | 'safe' | null;
  /** You: what you match, how often you were caught, whether you are the 鬼. */
  traits: TraitId[];
  tally: { name: string; n: number; me: boolean }[];
  meOni: boolean;
}
const HUD0: WindHud = { on: false, phase: 'ready', round: 1, small: false, say: null, trait: null, task: null, oni: '', traits: [], tally: [], meOni: false };
export const windHud = createStore<WindHud>()(() => ({ ...HUD0 }));
export const useWind = <T,>(sel: (s: WindHud) => T): T => useStore(windHud, sel);

// ---------- The game -----------------------------------------------------------------------------
export interface WindSeat { x: number; z: number; yaw: number; standX: number; standZ: number }
export interface WindDeps {
  /** Sits you on chair `i`; gets you off the one you are on. */
  sit(i: number, seat: WindSeat): void;
  stand(): void;
  sound(name: 'coin' | 'open' | 'click' | 'buzz' | 'thud' | 'bell'): void;
  /** You are the 鬼: pick what to call (answered with `call`). */
  choose(options: TraitId[]): void;
  caught(name: string, why: WindWhy): void;
  safe(): void;
  /** All rounds played. `loser` was the 鬼 most often. */
  over(tally: { name: string; n: number; me: boolean }[], loser: { name: string; me: boolean }): void;
  sung(): void;
  /** You walked away in the middle of it. */
  left(): void;
}
export interface WindGame {
  /** Shows the circle with everyone in it (you have the free chair), or takes it away. `chat`: they all sit. */
  gather(mode: 'wait' | 'chat' | null): void;
  readonly shown: 'wait' | 'chat' | null;
  readonly playing: boolean;
  start(traits: TraitId[]): void;
  call(id: TraitId, small: boolean): void;
  /** The one who was caught most sings in the middle. */
  sing(me: boolean): void;
  stop(): void;
  /** `seated`: the chair you sit on, or -1. `dt` 0 while the game is held up (a scene on screen). */
  update(dt: number, time: number, x: number, z: number, seated: number): void;
  /** Which way you are walked (to the middle as the 鬼), or null: free. */
  lead(x: number, z: number): { x: number; z: number; yaw: number } | null;
  /** Why you may not get up now ('' = no message), or null. */
  seatLock(): string | null;
  view(i: number): { x: number; z: number; sitting: boolean };
  distance(x: number, z: number): number;
  /** Chairs with somebody on them (checks). */
  taken(): number[];
  dispose(): void;
}

interface Person {
  g: Guest; x: number; z: number; yaw: number;
  chair: number; from: number; target: number;
  /** Seconds until they react; they have to change chairs. */
  react: number; moving: boolean;
  speed: number; gait: number; stride: number; seed: number;
}

export function createWindGame(scene: Scene, tracker: ResourceTracker, centre: { x: number; z: number }, floor: () => number, d: WindDeps): WindGame {
  const root = new Group();
  root.name = 'wind-game';
  root.visible = false;
  scene.add(root);

  const seats: WindSeat[] = Array.from({ length: CHAIRS }, (_, i) => {
    const a = (i / CHAIRS) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
    return { x: centre.x + s * RADIUS, z: centre.z + c * RADIUS, yaw: a + Math.PI, standX: centre.x + s * (RADIUS - FRONT), standZ: centre.z + c * (RADIUS - FRONT) };
  });

  // --- Meshes ---------------------------------------------------------------------------------
  const plain = tracker.material(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }));
  const meshes: InstancedMesh[] = [];
  const inst = (geo: BufferGeometry, n: number, shadow = false, mat: Material = plain): InstancedMesh => {
    const m = new InstancedMesh(tracker.geometry(geo), mat, n);
    m.frustumCulled = false;
    m.castShadow = shadow;
    meshes.push(m);
    root.add(m);
    return m;
  };
  const merged = (list: BufferGeometry[]): BufferGeometry => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)))!;
  const N = GUESTS.length;
  const torsoM = inst(new CapsuleGeometry(0.17, 0.32, 3, 8).scale(1.1, 1, 0.7).translate(0, 0.3, 0), N, true);
  const headM = inst(new SphereGeometry(0.12, 12, 10).translate(0, 0.74, 0), N);
  const hairM = inst(new SphereGeometry(0.128, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.55).translate(0, 0.76, -0.01), N);
  const longM = inst(new CapsuleGeometry(0.1, 0.16, 3, 8).scale(1.15, 1, 0.55).translate(0, 0.62, -0.09), N);
  const eyesM = inst(merged([-0.045, 0.045].map((x) => new SphereGeometry(0.014, 6, 5).translate(x, 0.745, 0.113))), N);
  const glassesM = inst(merged([
    ...[-0.05, 0.05].map((x) => new TorusGeometry(0.037, 0.008, 6, 14).translate(x, 0.747, 0.122)),
    new BoxGeometry(0.03, 0.009, 0.009).translate(0, 0.752, 0.126),
    ...[-0.1, 0.1].map((x) => new BoxGeometry(0.009, 0.011, 0.12).translate(x, 0.752, 0.07)),
  ]), N);
  const capM = inst(merged([
    new SphereGeometry(0.14, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.46).translate(0, 0.775, 0),
    new CylinderGeometry(0.1, 0.1, 0.018, 14).scale(1, 1, 0.9).translate(0, 0.79, 0.12),
  ]), N);
  const thighM = inst(new CapsuleGeometry(0.075, 0.28, 2, 6).translate(0, -0.2, 0), N * 2);
  const shinM = inst(new CapsuleGeometry(0.065, 0.29, 2, 6).translate(0, -0.2, 0), N * 2);
  const shoeM = inst(new CapsuleGeometry(0.06, 0.12, 2, 8).rotateX(Math.PI / 2).translate(0, -0.385, 0.045), N * 2);
  const armM = inst(new CapsuleGeometry(0.05, 0.44, 2, 6).translate(0, -0.25, 0), N * 2);
  const chairM = inst(merged([
    new BoxGeometry(0.46, 0.05, 0.44).translate(0, 0.4, 0.02),
    new BoxGeometry(0.46, 0.36, 0.04).translate(0, 0.72, -0.2),
    ...[-0.2, 0.2].flatMap((x) => [new BoxGeometry(0.035, 0.9, 0.035).translate(x, 0.45, -0.2), new BoxGeometry(0.035, 0.4, 0.035).translate(x, 0.2, 0.2)]),
  ]), CHAIRS, true);
  // The 鬼's two little horns, over whoever it is (yours too).
  const hornM = inst(merged([-0.07, 0.07].map((x) => new ConeGeometry(0.035, 0.12, 8).rotateZ(-x * 4).translate(x, 0, 0))), 1);

  // A bobbing arrow over every chair you may take, and a ring round it.
  const freeM = inst(new ConeGeometry(0.17, 0.32, 4).rotateX(Math.PI).translate(0, 1.45, 0), CHAIRS, false, tracker.material(new MeshBasicMaterial({ color: 0xffd23f })));
  const ringM = inst(new TorusGeometry(0.5, 0.045, 6, 28).rotateX(Math.PI / 2).translate(0, 0.05, 0), CHAIRS, false, tracker.material(new MeshBasicMaterial({ color: 0xffd23f })));

  const tint = new Color();
  const paint = (m: InstancedMesh, k: number, c: number): void => { m.setColorAt(k, tint.setHex(c)); };
  GUESTS.forEach((g, i) => {
    paint(torsoM, i, g.look.shirt);
    paint(headM, i, g.look.skin);
    paint(hairM, i, g.look.hair);
    paint(longM, i, g.look.hair);
    paint(eyesM, i, 0x1b1b1f);
    paint(glassesM, i, 0x1b1b1f);
    paint(capM, i, MIXER[i]!.cap ?? 0xc62f35);
    for (const k of [i * 2, i * 2 + 1]) {
      paint(thighM, k, g.look.pants);
      paint(shinM, k, g.look.pants);
      paint(shoeM, k, g.traits.includes('sneakers') ? 0xf7f7f3 : 0x2a211c);
      paint(armM, k, g.look.shirt);
    }
  });
  paint(hornM, 0, 0xd8353a);

  // --- State ----------------------------------------------------------------------------------
  const people: Person[] = GUESTS.map((g) => ({ g, x: 0, z: 0, yaw: 0, chair: -1, from: -1, target: -1, react: 0, moving: false, speed: 2.7, gait: 0, stride: 0, seed: Math.random() * 20 }));
  /** Who sits on each chair. */
  const occ: (Who | null)[] = Array.from({ length: CHAIRS }, () => null);
  let shown: 'wait' | 'chat' | null = null;
  let mode: 'idle' | 'play' | 'sing' = 'idle';
  let phase: Phase = 'ready';
  let t = 0, round = 1, small = false, sayN = 0;
  let trait: TraitId | null = null;
  let oni: Who = HOST;
  let mine: TraitId[] = [];
  let recent: TraitId[] = [];
  const count = new Map<Who, number>();
  /** Your part in this change of chairs. */
  let me: { must: boolean; from: number; up: boolean; out: WindWhy | null; sat: boolean } = { must: false, from: -1, up: false, out: null, sat: false };
  let singer: Who = 'me';
  let px = 0, pz = 0, noOwn = 0;

  const nameOf = (w: Who): string => (w === 'me' ? '你' : people[w]!.g.name);
  const has = (w: Who, id: TraitId): boolean => (w === 'me' ? mine : (people[w]!.g.traits as readonly TraitId[])).includes(id);
  const seated = (): Who[] => occ.filter((w): w is Who => w !== null);
  const movers = (id: TraitId, sm: boolean): Who[] => seated().filter((w) => has(w, id) !== sm);
  const tally = (): { name: string; n: number; me: boolean }[] =>
    [...count].map(([w, n]) => ({ name: nameOf(w), n, me: w === 'me' })).sort((a, b) => b.n - a.n || Number(b.me) - Number(a.me));
  const say = (who: string, text: string): { who: string; text: string; n: number } => ({ who, text, n: ++sayN });
  const task = (): WindHud['task'] => (mode !== 'play' || phase !== 'go' || me.out ? null : me.sat ? 'safe' : me.must ? 'grab' : 'stay');
  const hud = (patch: Partial<WindHud>): void => windHud.setState({ on: true, task: task(), phase, round, small, trait, oni: nameOf(oni), meOni: oni === 'me', traits: mine, tally: tally(), ...patch });

  const place = (p: Person, chair: number): void => {
    const s = seats[chair]!;
    Object.assign(p, { x: s.x, z: s.z, yaw: s.yaw, chair, from: -1, target: -1, moving: false, gait: 0 });
    occ[chair] = people.indexOf(p);
  };
  /** Everybody back to where they begin. */
  const reset = (chat: boolean): void => {
    occ.fill(null);
    // 小美、阿哲、小安 spread round the circle, so you walk up to one at a time.
    const order = [2, 5, MY_CHAIR, 1, 3, 4, 6, 7, 9, 8]; // (小安 has your chair once it is over)
    people.forEach((p, i) => {
      if (i === HOST && !chat) Object.assign(p, { x: centre.x, z: centre.z, yaw: seats[MY_CHAIR]!.yaw + Math.PI, chair: -1, from: -1, target: -1, moving: false, gait: 0 });
      else place(p, order[i]!);
    });
  };

  const turn = (p: Person, yaw: number, dt: number): void => {
    p.yaw += Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw)) * Math.min(1, dt * 10);
  };
  const step = (p: Person, x: number, z: number, dt: number, speed = p.speed): boolean => {
    const dx = x - p.x, dz = z - p.z, dist = Math.hypot(dx, dz), s = speed * dt;
    if (dist <= s || dist < 0.03) { p.x = x; p.z = z; return true; }
    p.x += (dx / dist) * s;
    p.z += (dz / dist) * s;
    p.stride += dt * speed * 4.2;
    p.gait = Math.min(1, p.gait + dt * 8);
    turn(p, Math.atan2(dx, dz), dt);
    return false;
  };

  const to = (next: Phase): void => { phase = next; t = 0; };
  const beginRound = (): void => {
    trait = null;
    small = false;
    if (oni === 'me') {
      to('call');
      hud({ say: null });
      const pool = TRAITS.map((x) => ({ id: x.id as TraitId, big: movers(x.id, false).length, small: movers(x.id, true).length })).filter((o) => o.big > 1 && o.small > 1);
      d.choose(pool.sort(() => Math.random() - 0.5).slice(0, 4).map((o) => o.id));
      return;
    }
    // The first call is one that fits you, so you learn to change chairs; 小風吹 comes in later.
    small = round === 3 || round === 5;
    const fits = (id: TraitId): boolean => { const n = movers(id, small).length; return n >= 3 && n <= 7; };
    let list = TRAITS.map((x) => x.id as TraitId).filter((id) => fits(id) && !recent.includes(id));
    if (!list.length) list = TRAITS.map((x) => x.id as TraitId).filter(fits);
    const want = round === 1 || Math.random() < 0.62;
    const mineToo = list.filter((id) => (has('me', id) !== small) === want);
    if (mineToo.length) list = mineToo;
    trait = list[Math.floor(Math.random() * list.length)] ?? 'music';
    shout();
  };
  const shout = (): void => {
    recent = [trait!, ...recent].slice(0, 4);
    to('shout');
    hud({ trait: null, say: say(nameOf(oni), small ? '小風吹！' : '大風吹！') });
  };
  const go = (): void => {
    to('go');
    const mv = movers(trait!, small);
    me = { must: mv.includes('me') || oni === 'me', from: occ.indexOf('me'), up: oni === 'me', out: null, sat: false };
    for (const w of [...mv, oni]) {
      if (w === 'me') continue;
      const p = people[w]!;
      Object.assign(p, { moving: true, from: p.chair, target: -1, react: w === oni ? 0.7 + Math.random() * 0.4 : 0.9 + Math.random() * 1.1, speed: 2.3 + Math.random() * 0.7 });
    }
    hud({ say: say(nameOf(oni), windText(trait!, small)) });
  };
  const finish = (loser: Who, why: WindWhy): void => {
    oni = loser;
    count.set(loser, (count.get(loser) ?? 0) + 1);
    for (const p of people) p.moving = false;
    topTimer.clear();
    to('result');
    const text = loser === 'me'
      ? { slow: '你沒搶到椅子，換你當鬼！', moved: '你聽錯了，不用動的！換你當鬼！', stayed: '你也要換位子才對！換你當鬼！' }[why]
      : `${nameOf(loser)}沒搶到椅子，換${nameOf(loser)}當鬼！`;
    hud({ say: say('大家', text) });
    d.caught(nameOf(loser), why);
    if (loser !== 'me' && me.sat) d.safe();
  };

  /** One person on the way to another chair. */
  const run = (p: Person, dt: number): void => {
    p.react -= dt;
    if (p.react > 0) return;
    const i = people.indexOf(p);
    if (p.chair >= 0) { occ[p.chair] = null; p.chair = -1; }
    // (Late in the round anything goes, or two people could be left each with only their own old chair.)
    const free = (c: number): boolean => occ[c] === null && (c !== p.from || t > 6);
    if (p.target < 0 || !free(p.target)) {
      let best = -1, bd = Infinity;
      for (let c = 0; c < CHAIRS; c++) {
        if (!free(c)) continue;
        const claimed = people.some((q) => q !== p && q.moving && q.target === c);
        const dist = Math.hypot(seats[c]!.x - p.x, seats[c]!.z - p.z) + (claimed ? 2.5 : 0) + Math.random();
        if (dist < bd) { bd = dist; best = c; }
      }
      p.target = best;
    }
    if (p.target < 0) { p.gait = Math.max(0, p.gait - dt * 6); return; }
    // To the front of the chair, then onto it.
    const s = seats[p.target]!, near = Math.hypot(s.x - p.x, s.z - p.z) < FRONT + 0.1;
    if (!step(p, near ? s.x : s.standX, near ? s.z : s.standZ, dt) || !near) return;
    place(p, p.target);
    occ[p.chair] = i;
    d.sound('click');
  };

  const playGo = (dt: number, x: number, z: number, on: number): void => {
    // You.
    if (!me.up && on < 0) {
      me.up = true;
      if (me.from >= 0) occ[me.from] = null;
      if (!me.must) { me.out = 'moved'; d.sound('buzz'); hud({}); }
    }
    if (me.up && !me.sat && !me.out && on < 0) {
      for (let c = 0; c < CHAIRS; c++) {
        const s = seats[c]!;
        if (occ[c] !== null || Math.hypot(s.x - x, s.z - z) > SIT_R) continue;
        if (c === me.from) { if (t - noOwn > 2 || noOwn > t) { noOwn = t; hud({ say: say('大家', '不能坐回自己原本的位子！') }); } continue; }
        occ[c] = 'me';
        me.sat = true;
        hud({});
        d.sit(c, s);
        d.sound('coin');
        break;
      }
    }
    for (const p of people) if (p.moving) run(p, dt);
    // Everyone who has to change has got up, and every chair is taken again.
    const waiting = people.some((p) => p.moving && p.chair >= 0);
    const full = !waiting && occ.every((w) => w !== null);
    const late = t >= GO_TIME;
    const left = people.findIndex((p) => p.moving && p.chair < 0);
    // Still on your chair although you had to move: it is given to the one left over.
    if (me.must && !me.up && ((full && left >= 0) || late)) {
      me.out = 'stayed';
      me.up = true;
      occ[me.from] = null;
      d.stand();
    } else if (late && me.up && !me.sat && !me.out) me.out = 'slow';
    if (!waiting && occ.every((w) => w !== null)) {
      if (me.up && !me.sat) finish('me', me.out ?? 'slow');
      else if (left >= 0) finish(left, 'slow');
    }
    if (phase === 'go') topTimer.set({ label: '搶椅子', left: Math.max(0, GO_TIME - t), total: GO_TIME });
  };

  const next = (): void => {
    if (round < ROUNDS) { round++; beginRound(); return; }
    mode = 'idle';
    const list = tally();
    d.over(list, { name: list[0]!.name, me: list[0]!.me });
  };

  // --- Drawing --------------------------------------------------------------------------------
  const base = new Matrix4(), part = new Matrix4(), hold = new Matrix4(), NONE = new Matrix4().makeScale(0, 0, 0);
  const at = (m: InstancedMesh, k: number, x: number, y: number, z: number, rx = 0, rz = 0, ry = 0): void => {
    part.makeRotationX(rx);
    if (rz) part.multiply(hold.makeRotationZ(rz));
    if (ry) part.multiply(hold.makeRotationY(ry));
    part.setPosition(x, y, z);
    m.setMatrixAt(k, part.premultiply(base));
  };
  seats.forEach((s, i) => {
    base.makeRotationY(s.yaw);
    base.setPosition(s.x, 0, s.z);
    at(chairM, i, 0, 0, 0);
    paint(chairM, i, i % 2 ? 0x3f8f55 : 0xf08a24);
  });
  const draw = (time: number): void => {
    people.forEach((p, i) => {
      const sit = p.chair >= 0, k0 = time + p.seed, singing = mode === 'sing' && singer === i, clap = mode === 'sing' && !singing;
      const calling = mode === 'play' && oni === i && (phase === 'shout' || (phase === 'go' && t < 0.9));
      const asking = mode === 'play' && phase === 'ask' && oni !== i;
      const hip = sit ? 0.5 : 0.82 + Math.abs(Math.sin(p.stride)) * 0.03 * p.gait + (singing ? Math.abs(Math.sin(time * 5)) * 0.04 : 0);
      base.makeRotationY(p.yaw);
      base.setPosition(p.x, 0, p.z);
      const y = hip + Math.sin(k0 * 2) * 0.012, lean = 0.12 * p.gait;
      const look = sit && mode === 'idle' ? Math.sin(k0 * 0.8) * 0.5 : 0;
      at(torsoM, i, 0, y, 0, lean);
      for (const m of [headM, eyesM]) at(m, i, 0, y, 0, lean, 0, look);
      if (has(i, 'hat')) hairM.setMatrixAt(i, NONE); else at(hairM, i, 0, y, 0, lean, 0, look); // the cap covers it
      if (p.g.look.long) at(longM, i, 0, y, 0, lean, 0, look); else longM.setMatrixAt(i, NONE);
      if (has(i, 'glasses')) at(glassesM, i, 0, y, 0, lean, 0, look); else glassesM.setMatrixAt(i, NONE);
      if (has(i, 'hat')) at(capM, i, 0, y, 0, lean, 0, look); else capM.setMatrixAt(i, NONE);
      const swing = Math.sin(p.stride) * 0.75 * p.gait;
      for (const s of [-1, 1] as const) {
        const k = i * 2 + (s > 0 ? 1 : 0), a = sit ? -Math.PI / 2 : swing * s;
        const knee = sit ? 0 : a + Math.max(0, swing * s) * 0.9, ky = hip - Math.cos(a) * 0.4, kz = -Math.sin(a) * 0.4;
        at(thighM, k, s * 0.1, hip, 0, a);
        at(shinM, k, s * 0.1, ky, kz, knee);
        at(shoeM, k, s * 0.1, ky, kz, knee);
        let rx = -swing * s * 0.9, rz = s * 0.08;
        if (calling) { rx = -2.6; rz = -s * 0.35; } // hands round the mouth
        else if (asking) { rx = s > 0 ? -2.7 + Math.sin(k0 * 9) * 0.15 : -0.8; rz = -s * 0.1; }
        else if (clap) { rx = -1.25; rz = -s * (0.18 + Math.max(0, Math.sin(time * 10 + i * 0.4)) * 0.28); }
        else if (singing) { rx = s > 0 ? -2.2 : -0.6 + Math.sin(time * 5) * 0.4; rz = -s * 0.25; } // the "microphone"
        else if (sit) { rx = -0.8; rz = -s * 0.15; }
        at(armM, k, s * 0.23, hip + 0.54, lean * 0.5, rx, rz);
      }
    });
    if (mode === 'play') {
      const p = oni === 'me' ? null : people[oni]!;
      base.makeRotationY(p ? p.yaw : time);
      base.setPosition(p ? p.x : px, 0, p ? p.z : pz);
      at(hornM, 0, 0, p ? (p.chair >= 0 ? 0.5 : 0.82) + (has(oni, 'hat') ? 0.96 : 0.93) : 2.05 + Math.sin(time * 4) * 0.04, 0);
    } else hornM.setMatrixAt(0, NONE);
    const grab = task() === 'grab';
    seats.forEach((s, i) => {
      if (!grab || occ[i] !== null || i === me.from) { freeM.setMatrixAt(i, NONE); ringM.setMatrixAt(i, NONE); return; }
      base.makeRotationY(time * 2);
      base.setPosition(s.x, 0, s.z);
      at(freeM, i, 0, Math.abs(Math.sin(time * 5)) * 0.16, 0);
      at(ringM, i, 0, 0, 0);
    });
    for (const m of meshes) if (m !== chairM) m.instanceMatrix.needsUpdate = true;
  };

  const distance = (x: number, z: number): number => Math.hypot(x - centre.x, z - centre.z);
  const stop = (): void => {
    mode = 'idle';
    topTimer.clear();
    windHud.setState({ ...HUD0 });
  };

  return {
    gather(m) {
      if (mode !== 'idle' || windHud.getState().on) stop();
      shown = m;
      if (m) reset(m === 'chat');
    },
    get shown() { return shown; },
    get playing() { return mode !== 'idle' || windHud.getState().on; },
    start(traits) {
      shown = 'wait';
      reset(false);
      mine = traits;
      recent = [];
      round = 1;
      small = false;
      trait = null;
      oni = HOST;
      count.clear();
      mode = 'play';
      occ[MY_CHAIR] = 'me';
      d.sit(MY_CHAIR, seats[MY_CHAIR]!);
      to('ready');
      hud({ say: say(nameOf(HOST), '大家坐好囉！第一輪我先當鬼') });
    },
    call(id, sm) {
      trait = id;
      small = sm;
      shout();
    },
    sing(isMe) {
      const old = oni;
      singer = isMe ? 'me' : tally()[0] ? people.findIndex((p) => p.g.name === tally()[0]!.name) : HOST;
      mode = 'sing';
      t = 0;
      if (singer !== old) {
        // The last 鬼 takes the singer's chair.
        const c = occ.indexOf(singer);
        if (singer === 'me') d.stand(); else people[singer]!.chair = -1;
        if (c >= 0) {
          occ[c] = null;
          if (old === 'me') { occ[c] = 'me'; d.sit(c, seats[c]!); }
          else Object.assign(people[old]!, { moving: true, from: -1, target: c, react: 0, speed: 2.6 });
        }
      }
      oni = singer;
      hud({ phase: 'sing', trait: null, say: say(nameOf(singer), '啦～啦啦～啦～～♪') });
    },
    stop,
    update(dt, time, x, z, on) {
      px = x;
      pz = z;
      root.visible = !!shown && distance(x, z) < NEAR;
      if (!root.visible) return;
      root.position.y = floor();
      if (dt > 0 && mode !== 'idle') {
        if (distance(x, z) > LEAVE_R) { stop(); d.left(); return; }
        t += dt;
        // Whoever is the 鬼 (or sings) goes to the middle.
        if (oni !== 'me' && !people[oni]!.moving && phase !== 'go') {
          const p = people[oni]!;
          if (step(p, centre.x, centre.z, dt, 2.2)) {
            p.gait = Math.max(0, p.gait - dt * 6);
            turn(p, mode === 'sing' ? Math.atan2(x - p.x, z - p.z) : p.yaw + (phase === 'shout' ? dt * 6 : 0), dt); // looks round at everybody
          }
        }
        if (mode === 'sing') {
          for (const p of people) if (p.moving) run(p, dt);
          if (t > SING_TIME) { mode = 'idle'; d.sung(); }
        } else if (phase === 'ready' && t > 2.4) beginRound();
        else if (phase === 'shout' && t > 1.5) { to('ask'); hud({ trait: null, say: say('大家', '吹什麼？') }); }
        else if (phase === 'ask' && t > 1.3) go();
        else if (phase === 'go') playGo(dt, x, z, on);
        else if (phase === 'result' && t > 2.6 && (oni === 'me' ? distance(x, z) < 0.5 || t > 5 : distance(people[oni]!.x, people[oni]!.z) < 0.1)) next();
      }
      draw(time);
    },
    lead(x, z) {
      const drive = (mode === 'play' && (phase === 'go' ? me.out !== null : oni === 'me')) || (mode === 'sing' && singer === 'me');
      if (!drive) return null;
      const dx = centre.x - x, dz = centre.z - z, dist = Math.hypot(dx, dz), k = dist < 0.15 ? 0 : Math.min(1, dist / 0.5) / dist;
      return { x: dx * k, z: dz * k, yaw: seats[MY_CHAIR]!.yaw };
    },
    seatLock() {
      if (mode === 'idle') return null;
      if (mode === 'play' && phase === 'go' && !me.sat) return t < 0.35 ? '' : null;
      return mode === 'play' && (phase === 'shout' || phase === 'ask') ? '先聽清楚要吹什麼' : '';
    },
    view(i) { const p = people[i]!; return { x: p.x, z: p.z, sitting: p.chair >= 0 }; },
    distance,
    taken: () => occ.flatMap((w, i) => (w === null ? [] : [i])),
    dispose() {
      stop();
      for (const m of meshes) m.dispose();
      root.removeFromParent();
    },
  };
}
