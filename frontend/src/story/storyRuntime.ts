import { isTouchDevice } from '../input/touchBridge';
import { createItemModel } from '../items/itemModels';
import { BoxGeometry, CanvasTexture, ConeGeometry, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SphereGeometry, SRGBColorSpace, type Object3D, type Scene } from 'three';
import { playerName, studentId } from '../state/playerName';
import { LEAVE_CLERK, LEAVE_ROOM, mayLeave } from './leaveStory';
import type { CampusData } from '../campus/campusTypes';
import type { ResourceTracker } from '../core/resources';
import { ITEMS, type ItemId } from '../state/items';
import { actions, gameStore } from '../state/store';
import { achievementById, sideById, storyActions, storyStore, type StoryProgress, type StoryScene } from '../state/story';
import {
  EXPLORER_NEED,
  ACTIVITY, LATE_VN, MAKEUP_VN, GATE_FOUNTAIN, LECTURE, RACE_ROUTE, TUTORIAL, CAFETERIA, DAYS, DIALOGS, DORM, FRIEND, PHOTO_SPOTS, ROOMMATE, STALL_IDS, TOUR_FACTS, TOUR_STOPS,
  STRONG_TITLE, allAchieved, type SceneId, type SportKind, type Step, CLUB_BOOTHS, type ClubId, CLASS_LIMIT, EXAM_PASS, WAKE_VN, TUTORIAL_DONE_VN, BIKE_VN, type VnLine, MY_BED, MY_ROOM, PROFESSOR, COURSE, ROOMMATE2, LUNCH_ALLOWANCE, DAY_END, LUNCH_EACH, MYSTERY, PROMO_LINES, MIXER, MIXER_TALKS, WIND_VN, MIXER_GOAL, type Line } from './storyData';
import { createCritters, type CritterSpec } from './critters';
import { CONTACTS, TOPICS, resolveAnswer, type ChatCtx, type ChatOption } from './chatData';
import { awakeView } from '../game/awakeView';
import { createBeacons, type Beacon } from './beacons';
import { B1_FLOOR, BOOTH_SPOTS, FAIR_CENTRE, createClubBooths } from './clubBooths';
import { createNpcs, type NpcSpec } from './npcs';
import { createCafeteria, type LunchStage } from './cafeteria';
import { insidePoint as insidePointOf } from '../campus/insidePoint';
import { gateGuardSpot } from '../campus/mainGate';
import type { RAPIER } from '../physics/physics';
import { FX, successFx } from '../ui/fx';
import { topTimer } from '../ui/topTimer';
import { WIND_KEYS, createWindGame, windName, type TraitId, type WindSeat } from './windGame';
import { pathAhead } from '../game/navGraph';

/**
 * Runs the first week: checks the current step's condition against what the player does, starts
 * the scenes (dialogs and mini-games in the story modal), keeps side quests and achievements, and
 * publishes the objective for the HUD tracker. Plain logic plus a few markers in the scene (race
 * checkpoints, the lost student card); everything else goes through the store and callbacks.
 */
export interface StoryDeps {
  scene: Scene;
  physics: RAPIER.World;
  tracker: ResourceTracker;
  campus: CampusData;
  /** Where a named place is (building centre, court, start line), or null. */
  placeOf(name: string): { x: number; y?: number; z: number } | null;
  /** Route between two points (flat x, z list): on the roads only and following them (the road race). */
  roadRoute(ax: number, az: number, bx: number, bz: number): number[];
  /** Sets the game clock (absolute minutes since day 1 00:00). */
  setClock(minutes: number): void;
  /** Fade to black, run `mid`, fade back. */
  fade(mid: () => void): void;
  /** Starts navigation without the usual 開始導航 toast when `quiet`. */
  navigate(x: number, z: number, name: string, quiet?: boolean, roads?: boolean, y?: number): void;
  openStoryModal(): void;
  closeStoryModal(): void;
  sound(name: 'coin' | 'open' | 'close' | 'click' | 'bell' | 'buzz' | 'thud'): void;
  /** Gets the player off a seat or out of bed (where they would step off). */
  standUp(): void;
  /** Code of the room the player stands in ('MA214'), or null. */
  roomAt(x: number, y: number, z: number): string | null;
  /** Sits the player on a free chair in `room` of `building` (false when none). */
  seatIn(building: string, room: string): boolean;
  /** Sits the player on the chair at (x, z), to step off it at (standX, standZ); beside it while there is none. */
  sitAt(x: number, z: number, standX: number, standZ: number): void;
  /** Sits the player on chair `i` of the 大風吹 circle, on a floor at height `y`. */
  sitWind(i: number, seat: WindSeat, y: number): void;
  /** Opens a 學生餐廳 restaurant's menu. */
  openStall(menu: 'monkey' | 'gorilla'): void;
  /** Fades and puts the player outside the dorm's front door (then `after`). */
  goOutsideDorm(after: () => void): void;
  /** The dorm's front door (world) and the outward unit normal, toward the courtyard; null if unknown. */
  dormDoor: { x: number; z: number; outX: number; outZ: number } | null;
  /** Walkable surface height at (x, z) (raised plazas, steps). */
  groundAt(x: number, z: number): number;
  /** Places nothing should be put (sunken courtyards). */
  blocked(x: number, z: number): boolean;
  /** 萊爾富 in 學生活動中心: where customers stand and where the clerk stands. */
  cooperativeClerk: {x:number;y:number;z:number} | null;
  hilife: { counter: { x: number; y: number; z: number }; clerk: { x: number; y: number; z: number } } | null;
  /** Puts the player lying in a bed of `place`; false while its interior is not loaded. */
  putInBed(place: string): boolean;
  /** Nearest point on a campus road or walkway. */
  snapToRoad(x: number, z: number, roadsOnly?: boolean): { x: number; z: number };
  /** Moves the player sideways by (dx, dz) (the race keeps you on its route). */
  shove(dx: number, dz: number): void;
  /** Pops the phone up on a chat thread (a message the story wants you to read now). */
  openPhone(from: string): void;
  /** Puts the player at (x, z) on the ground (the race start). */
  teleportTo(x: number, z: number): void;
  /** Puts the player back in the dorm room (寢室 4) where the game starts, next to the bed. */
  goHome(): void;
}

export interface StoryFrame {
  x: number;
  /** Height of the feet (floor level inside buildings). */
  y: number;
  z: number;
  /** Area title (building name, 操場, 大門) or null outdoors. */
  area: string | null;
  minutes: number;
  riding: boolean;
  sprinting: boolean;
  playing: boolean;
  /** Camera yaw (view direction = −(sin, cos)) for the tracker arrow. */
  viewYaw: number;
  /** Building whose chair you sit on, or null. */
  seatedIn: string | null;
  /** Jumps so far (the tutorial counts one). */
  jumps: number;
  /** Open window ('none', 'phone', 'inventory', …). */
  modal: string;
  lying: boolean;
  /** Code of the room whose chair you sit on (MA214), or null. */
  seatedRoom: string | null;
  /** Building and room of the bed you lie in ('學生宿舍C 寢室', '寢室 4'), or null. */
  bed: { building: string; room: string } | null;
}

export type SceneResult =
  | { kind: 'dialog' }
  | { kind: 'rollcall'; ok: boolean }
  | { kind: 'quiz'; score: number; cheated: boolean; caught: boolean }
  | { kind: 'mixer'; who: number; aff: number }
  /** 大風吹: ready with these traits; your call as the 鬼; whether the one caught most has to sing. */
  | { kind: 'windIntro'; traits: TraitId[] }
  | { kind: 'windCall'; id: TraitId; small: boolean }
  | { kind: 'windEnd'; sing: boolean }
  | { kind: 'wake'; ok: boolean }
  | { kind: 'clubFair' }
  | { kind: 'summary' }
  | { kind: 'stayAwake'; ok: boolean }
  | { kind: 'vn'; id: string }
  | { kind: 'night' }
  /** 休學: signed (the hidden ending was seen), or changed your mind. */
  | { kind: 'leave'; done: boolean }
  /** 4-2, enough booths played: home to bed, or play on. */
  | { kind: 'fairDone'; home: boolean }
  /** 撐住別睡著 abandoned to sneak out of class (翹課). */
  | { kind: 'sneakOut' }
  | { kind: 'wardrobe' }
  /** Lunch: who pays; whether you appealed and won the appeal. */
  | { kind: 'lunch'; payer: 'me' | 'kai' | 'fat'; appealWon: boolean }
  /** At the counter: the dish you chose. */
  | { kind: 'lunchOrder'; dish: string }
  /** Drums: levels cleared. */
  | { kind: 'drums'; level: number }
  /** Dance: points and how many rounds were all Perfect. */
  | { kind: 'dance'; score: number; perfect: number }
  /** A 社團博覽會 booth game (吉他、拳擊、德撲、桌球). */
  | { kind: 'club'; club: ClubId; score: number; win: boolean }
  | { kind: 'diploma' };

/** 路跑 guidance: the point to head for and the metres left to the next checkpoint along the course. */
export interface RaceAim { x: number; z: number; left: number }

export interface StoryRuntime {
  update(dt: number, f: StoryFrame): void;
  /** The E prompt the story offers here, or null. */
  prompt(f: StoryFrame): string | null;
  /** Where the person, animal or booth behind that prompt is; null when it is about the whole place. */
  talkSpot(f: StoryFrame): { x: number; z: number } | null;
  /** Handles E: 'done' when the story used it, 'hilife' to open the 萊爾富 shop, null when not. */
  interact(f: StoryFrame): 'done' | 'hilife' | null;
  /** Your room's wardrobe (E at it): the story's outfit scene, or just changing clothes. */
  openWardrobe(): void;
  /** Refusal for opening a door into `room` of `building` right now (Day 1: only the class's room), or null. */
  roomGate(building: string, room: string | undefined): string | null;
  /**
   * Why you may not get up right now, or null: the lecture holds you in your seat; on Day 1 you stay
   * in bed until the wake-up scene has been read ('' = no message). A story scene on screen too.
   */
  seatLock(): string | null;
  /** The race step is on (the campus clears its traffic, the runners take the course). */
  readonly racing: boolean;
  /** 新手教學 is on: you stay in the dorm courtyard, so its gates and the front door stay shut. */
  readonly confined: boolean;
  /** Says why a gate does not open while `confined` (at most every few seconds). */
  refuseLeave(): void;
  /** Sneaking out of class: the player can only crouch-walk. */
  readonly forceCrouch: boolean;
  /** Lunch time in 學生餐廳: you have to queue at its counters. */
  readonly mustQueue: boolean;
  /** Standing in a queue: which way to walk to keep your place, and the way it faces; null when not in one. */
  queueLead(x: number, z: number): { x: number; z: number; yaw: number } | null;
  /** Somebody in 學生餐廳 sits on the chair at (x, z). */
  seatTaken(x: number, z: number): boolean;
  /** Movement speed multiplier (race stamina). */
  readonly speedFactor: number;
  /** Game minutes per real second. */
  readonly clockRate: number;
  /** How much faster (0…1) or slower (0…−1) than usual you run: speed pads and drinks (ui/speedFx.ts). */
  readonly rush: number;
  /** The roads [x, z, …] a route to this goal keeps to (the current step's, when it is the step's place), or null. */
  courseTo(x: number, z: number): readonly number[] | null;
  /** 路跑: the stretch of the course [x, z, …] from the last checkpoint to this one, or null when it is not the next one. */
  raceLeg(x: number, z: number): readonly number[] | null;
  /** 路跑: a point a little ahead of (x, z) along the course, and how far it still is to the next checkpoint. */
  raceAim(x: number, z: number): RaceAim | null;
  /** Navigate to the current objective. */
  guide(): void;
  /** The 社團博覽會 booths (click to play). */
  readonly booths: Object3D;
  /** A click on a booth (raycast hit): plays its game when you stand close enough. */
  clickBooth(id: ClubId): void;
  /** New game: fresh story from Day 1. */
  /** You hold the 稱號「強者」. */
  readonly strong: boolean;
  /** 強者: knocks over the story character in reach in front of (x, y, z), facing (dx, dz); its name, or null. */
  punch(x: number, y: number, z: number, dx: number, dz: number, reach: number): string | null;
  restart(): void;
  /** A save is being loaded: forget what was going on on screen (perhaps another account's), the step starts from the saved progress. */
  resume(): void;
  // Admin (管理員模式).
  jump(day: number, step: number): void;
  completeStep(): void;
  dispose(): void;
}

/** Game events reported from elsewhere (session, main loop, UI). No-ops until the runtime exists. */
export const storyEvents = {
  toiletTreasure: (): void => undefined,
  lakeSenior: (): void => undefined,
  /** 學人宿舍的警衛 (campus/staffGuard.ts) says something. */
  staffGuard: (_lines: readonly Line[]): void => undefined,
  /** The license was shown and the guard's lines have been read: he opens the barrier (set by main). */
  staffGuardDone: (): void => undefined,
  /** Let into the 學人宿舍 with the teacher's license. */
  professor: (): void => undefined,
  buy: (_menu: string | undefined, _item?: ItemId): void => undefined,
  eat: (_item: ItemId): void => undefined,
  steal: (_item: ItemId): void => undefined,
  photo: (_area: string | null, _selfie?: boolean): void => undefined,
  bikeHit: (): void => undefined,
  /** Took a cyclist's bike. */
  robBike: (): void => undefined,
  /** Went into a pond (by name). */
  lake: (_name: string): void => undefined,
  bikeMoved: (_metres: number): void => undefined,
  sport: (_kind: string, _score: number): void => undefined,
  /** Sat down on a chair / lay down on a bed (building name), and got up again. */
  sit: (_kind: 'chair' | 'bed', _building: string): void => undefined,
  stand: (_kind: 'chair' | 'bed'): void => undefined,
  /** Tapped a quick reply in the chat app. */
  chat: (_to: string, _reply: string): void => undefined,
  /** Things you can bring up with a contact when the story has nothing waiting for an answer. */
  chatTopics: (_to: string): { id: string; text: string }[] => [],
  /** The contact is typing an answer. */
  chatTyping: (_to: string): boolean => false,
  /** Entered a code in the 點名系統 app; true when it signs you in. */
  rollcallCode: (_code: string): boolean => false,
  track: (_seconds: number): void => undefined,
  /** The story modal reports how a scene ended. */
  finishScene: (_r: SceneResult): void => undefined,
  /** 換天轉場: the eyes are shut, the next day begins (once per night, however often it is called). */
  nightPass: (): void => undefined,
  /** You are lying in your bed (or there is none to wait for): the eyes may open. */
  nightReady: (): boolean => true,
  /** 休學: the stamp comes down; whether you have left (and come back) before. */
  leaveStamp: (): void => undefined,
  leftBefore: (): boolean => false,
  /** Used a 路跑道具; false when it does nothing right now (kept). */
  raceItem: (_item: ItemId): boolean => false,
  /** 路跑: use the item in race slot `i` (0 or 1). */
  raceSlot: (_i: number): void => undefined,
  /** 期中小考：caught with the phone three times (the exam itself starts over in place). */
  examCaught: (): void => undefined,
  /** The player left a mini-game before it ended: nothing counts, it can be played again. */
  quitScene: (): void => undefined,
};

/** `Seat.building` of the 大風吹 chairs. */
export const WIND_SEATS = '大風吹';
const dayStart = (day: number, minuteOfDay: number): number => (day - 1) * 1440 + minuteOfDay;
/** Seconds of lecture before the stay-awake game starts. */
const LECTURE_INTRO = 6; // 使用者 2026-12-29：老師講話時間短一點
const LECTURE_LINE = 3;

export function createStoryRuntime(d: StoryDeps): StoryRuntime {
  const st = () => storyStore.getState();
  const prog = (): StoryProgress => st().progress;
  const on = (): boolean => st().enabled;
  const currentStep = (): Step | null => {
    const p = prog();
    return DAYS[p.day - 1]?.steps[p.step] ?? null;
  };
  const toast = (t: string): void => actions.toast(t);

  // --- Achievements ---------------------------------------------------------------------------
  const unlock = (id: string): void => {
    const a = achievementById.get(id);
    if (!a || a.unavailable || !st().achievementsOn || prog().achievements[id]) return;
    storyActions.update((p) => ({ ...p, achievements: { ...p.achievements, [id]: Date.now() } }));
    storyActions.unlocked(id);
    d.sound('coin');
  };
  const setFlags = (patch: StoryProgress['flags']): void => storyActions.update((p) => ({ ...p, flags: { ...p.flags, ...patch } }));

  // --- Steps ----------------------------------------------------------------------------------
  /** Effects when a step begins (clock, items, message); `quiet` on load. */
  const begin = (): void => {
    resetTransient();
    const p = prog();
    const step = currentStep();
    if (!step) return;
    if (step.at !== undefined) {
      const target = dayStart(p.day, step.at);
      if (gameStore.getState().gameMinutes < target || step.id.endsWith('-1')) d.setClock(target);
    }
    if (step.give && !actions.hasItem(step.give)) actions.giveItem(step.give);
    if (step.say) toast(step.say);
    if (step.wake) { wakeFor = 20; wakeTried = true; }
    for (const c of CONTACTS) storyActions.setReplies(c, []); // answers to the last step's message are stale
    if (step.msg) {
      const m = step.msg;
      const send = (): void => {
        if (st().scene) { window.setTimeout(send, 600); return; } // after the scene on screen
        storyActions.message(m.from, m.text, !!step.quietMsg); // quiet: a notification only (the tutorial asks for P)
        d.sound('open');
        if (m.replies?.length) offerChat(m.from, m.replies);
        if (!step.quietMsg) d.openPhone(m.from); // the phone pops up on the chat, not a message over the game
      };
      window.setTimeout(send, step.wake ? 1500 : 400);
    }
  };
  /**
   * Next step. Every finished step is marked with a short visual-novel scene (what was done, what comes
   * next, or the end of the day) unless `quiet` (the step already ended in a scene of its own).
   */
  const advance = (quiet = false): void => {
    const p = prog();
    const step = currentStep();
    if (!step) return;
    // 早起的鳥兒: the day's second objective done before 08:30.
    if (p.step === 1 && gameStore.getState().gameMinutes % 1440 < 8 * 60 + 30) unlock('earlyBird');
    const day = DAYS[p.day - 1]!;
    const last = p.step + 1 >= day.steps.length;
    storyActions.update((q) => ({ ...q, day: last ? q.day + 1 : q.day, step: last ? 0 : q.step + 1, flags: { ...q.flags, late: undefined, classLeft: undefined, tut: undefined, lunchQueue: undefined, windDone: undefined, fairStay: undefined } }));
    if (st().scene?.kind !== 'night') d.sound('coin'); // the night has its own sounds, and says which day it is
    if (!quiet && on()) {
      const next = last ? undefined : day.steps[p.step + 1];
      const lines: VnLine[] = [{ who: '', text: `「${step.text}」——完成！` }];
      if (last) {
        lines.push({ who: '', text: `Day ${p.day}「${day.title}」結束了。` });
        if (p.day < DAYS.length) lines.push({ who: '你', text: `明天是 Day ${p.day + 1}「${DAYS[p.day]!.title}」。` });
      } else if (next) lines.push({ who: '你', text: `接下來……${next.text}。` });
      // After the step's own effects (begin) so a message it sends waits for the scene.
      window.setTimeout(() => { if (!st().scene) open({ kind: 'vn', id: 'stepVn', lines }); }, 250);
    }
    if (gameStore.getState().nav) actions.setNav(null);
    if (step.doneAt !== undefined) {
      d.setClock(dayStart(p.day, step.doneAt));
      toast('🌆 打到天都黑了…');
    }
    begin();
  };

  /**
   * The day's last objective is done: after `delay` ms your eyes close (ui/night.tsx), you are back in C3214
   * and the next day begins with you waking up in your bed (Day 2, 3, 4 end this way: no walk home to sleep).
   */
  const endDayInBed = (say: string, delay: number): void => {
    if (endingDay) return;
    endingDay = true;
    const from = prog().day;
    const close = (): void => {
      if (!endingDay || prog().day !== from) return; // jumped away or started over meanwhile
      if (st().scene || gameStore.getState().phase !== 'playing') { window.setTimeout(close, 300); return; }
      open({ kind: 'night', from, say });
    };
    window.setTimeout(close, delay);
  };
  storyEvents.nightPass = () => {
    const s = st().scene;
    if (s?.kind !== 'night' || prog().day !== s.from) return;
    if (currentStep()?.cond.t !== 'sleep') d.goHome(); // else already in your own bed
    advance(true);
  };
  storyEvents.nightReady = () => wakeFor <= 0;

  // --- Transient state (not saved: a reload restarts the step) --------------------------------
  /** Roll call: `timed` counts down until you sit in the classroom; `late`: it ran out, sit down to make it up. */
  let cls: { phase: 'idle' | 'timed' | 'late' | 'done'; t: number; limit: number } = { phase: 'idle', t: 0, limit: 0 };
  /** Seconds left to find the dorm bed to wake up in (it streams in), 0 when not waking. */
  let wakeFor = 0;
  let wasLying = false;
  let wakeTried = false;
  let wrongRoomToast = false;
  /** Seconds lying in your own bed during a sleep step; the night is passing; told it's not your bed. */
  let sleepT = 0;
  /** 翹課: crouch-walking out of the lecture; `risk` 0–1 of the professor noticing. */
  let sneak: { risk: number; x: number; z: number; caught: boolean } | null = null;
  /** Chose to slip out of class (the button in 撐住別睡): the sneak starts once you are off the chair. */
  let slipping = false;
  let sleeping = false;
  let bedNag = false;
  /** Day 1: told once that the class is upstairs, on entering 管理一館 on the ground floor. */
  let floorHint = false;
  /** Day 1 wake-up visual novel: seconds lying in bed before it opens, and whether it has run. */
  let wakeVnT = 0;
  let wakeVnDone = false;
  /** The live countdown object, reused while it does not change (the store compares by identity). */
  let cdCache: { label: string; left: number; total: number; where: string } | null = null;
  const cdOf = (left: number, total: number, where: string): NonNullable<typeof cdCache> => {
    if (!cdCache || cdCache.left !== left || cdCache.total !== total || cdCache.where !== where) cdCache = { label: '點名倒數', left, total, where };
    return cdCache;
  };
  /** The digital roll call's code (in the chat), null when none is open. */
  let rcCode: string | null = null;
  /** The step the automatic navigation was started for. */
  let autoNavFor: string | null = null;
  /** 新手教學 progress: the task index and where it started. */
  /** Being taken to the courtyard; seconds until the next 「還不能離開」 message. */
  let tutMoving = false;
  let tutWarned = 0;
  const refuseLeave = (): void => {
    if (tutWarned > 0) return;
    tutWarned = 3;
    toast('🚧 還沒完成新手教學，不能離開這裡！');
  };
  let tut: { i: number; x: number; z: number; walked: number; ran: number; jumps: number; hold: number } | null = null;
  /** Seconds of lecture heard in the classroom (the class gets going before drowsiness sets in). */
  let lectureT = 0;
  let bellRung = false;
  let run: {
    points: { x: number; z: number }[];
    next: number;
    t: number;
    started: boolean;
    /** The whole course along the walkways (start, then every checkpoint): you may not leave it. */
    path: { x: number; z: number }[];
    /** The same course cut at the checkpoints: `legs[i]` [x, z, …] leads to `points[i]`. */
    legs: number[][];
    /** Speed pads: where, which way, and the seconds until each works again. */
    pads: { x: number; z: number; cool: number }[];
    /** Seconds of boost left. */
    boost: number;
    outWarned: number;
    /** Barricades across one side of the course (centre, along-course unit, half depth / half width). */
    blocks: { x: number; z: number; ux: number; uz: number; hd: number; hw: number }[];
    /** The other runners: distance along the course, offset across it, pace, their figure; boost seconds left. */
    runners: { s: number; off: number; pace: number; phase: number; g: Group; legs: Mesh[]; slow: number; boost: number }[];
    /** Where the speed pads are along the course (runners take them too). */
    padS: number[];
    /** Your distance along the course (for the standings). */
    ps: number;
    /** Course segments (for your distance along it). */
    segs: { a: { x: number; z: number }; b: { x: number; z: number }; at: number; len: number }[];
    /** ? boxes on the course: where, the spinning box, seconds until it is back. */
    boxes: { x: number; z: number; m: Object3D; cool: number }[];
    /** Course sampler: point and direction at a distance along it, and its length. */
    at: (s: number) => { x: number; z: number; ux: number; uz: number };
    length: number;
  } | null = null;
  let speedFactor = 1;
  /** Seconds since the last dialogue, before the race is set up. */
  let runWait = 0;
  /** 路跑: the two item slots (the ? boxes fill them), and the last standings sent to the HUD. */
  let raceSlots: ItemId[] = [];
  let raceLive: { place: number; field: number; slots: ItemId[]; lap: string } | null = null;
  /** Your distance along the course: the nearest point a little behind to well ahead of the last one. */
  const courseS = (r: NonNullable<typeof run>, x: number, z: number): number => {
    let best = r.ps, bd = Infinity;
    for (const g of r.segs) {
      if (g.at + g.len < r.ps - 25 || g.at > r.ps + 90) continue;
      const sx = g.b.x - g.a.x, sz = g.b.z - g.a.z;
      const t = Math.max(0, Math.min(1, ((x - g.a.x) * sx + (z - g.a.z) * sz) / (g.len * g.len)));
      const dd = Math.hypot(g.a.x + sx * t - x, g.a.z + sz * t - z);
      if (dd < bd) { bd = dd; best = g.at + g.len * t; }
    }
    return best;
  };
  /** Where to head now: AIM metres on along the stretch to the next checkpoint, never straight across to it. */
  const AIM = 25;
  const raceAim = (x: number, z: number): RaceAim | null => {
    const leg = run?.legs[run.next];
    if (!leg) return null;
    const ahead = pathAhead(leg, x, z);
    let left = 0, aim: { x: number; z: number } | null = null;
    for (let i = 0; i + 3 < ahead.length; i += 2) {
      const ax = ahead[i]!, az = ahead[i + 1]!, dx = ahead[i + 2]! - ax, dz = ahead[i + 3]! - az, len = Math.hypot(dx, dz);
      if (!aim && left + len >= AIM) { const t = (AIM - left) / len; aim = { x: ax + dx * t, z: az + dz * t }; }
      left += len;
    }
    return { ...(aim ?? { x: ahead[ahead.length - 2]!, z: ahead[ahead.length - 1]! }), left };
  };
  const placeNow = (r: NonNullable<typeof run>): number => 1 + r.runners.filter((o) => o.s > r.ps).length;
  /** A speed item's effect (×f for t more seconds), on top of the race pace. */
  let effect = { t: 0, f: 1 };
  let pendingScene: SceneId | null = null;
  /** The item to pick up (step `pickup`): where it lies. */
  let pickupAt: { x: number; y: number; z: number } | null = null;
  /** The day's last objective is done and your eyes are about to close on it. */
  let endingDay = false;
  const resetTransient = (): void => {
    endingDay = false;
    sleeping = false;
    sleepT = 0;
    cls = { phase: 'idle', t: 0, limit: 0 };
    wakeFor = 0;
    wrongRoomToast = false;
    floorHint = false;
    wakeVnT = 0;
    wakeVnDone = false;
    sneak = null;
    slipping = false;
    storyActions.setLive({ sneak: null });
    tut = null;
    tutMoving = false;
    lectureT = 0;
    bellRung = false;
    storyActions.setLive({ tutorial: null, lecture: null });
    wakeTried = false;
    wasLying = false;
    rcCode = null;
    storyActions.setRollcall(null);
    clearRun();
    speedFactor = 1;
    effect = { t: 0, f: 1 };
    pickupAt = null;
    pickupMesh.removeFromParent();
  };
  // Picked-up thing on the floor: the USB stick (the only pickup step), its own model, tilted towards you.
  const pickupMesh = new Group();
  const pickupModel = createItemModel('usbDrive');
  {
    pickupModel.group.scale.setScalar(0.5);
    pickupModel.group.rotation.x = -0.5;
    pickupMesh.add(pickupModel.group);
    const halo = new Mesh(new CylinderGeometry(0.7, 0.7, 0.02, 24), new MeshBasicMaterial({ color: 0x4fc3f7, transparent: true, opacity: 0.35 }));
    halo.position.y = -0.25;
    pickupMesh.add(halo);
  }

  // --- Race checkpoints -----------------------------------------------------------------------
  const ringMat = d.tracker.material(new MeshBasicMaterial({ color: 0xf2c230, transparent: true, opacity: 0.85 }));
  const nextMat = d.tracker.material(new MeshBasicMaterial({ color: 0x1f8f4a, transparent: true, opacity: 0.9 }));
  /**
   * Checkpoint gate (使用者：記錄點不要垂直對著人): two posts and a banner across the course, square to the
   * way you run in, so you run through it; green for the next one, yellow for the rest.
   */
  const GATE_W = 7.2;
  const gatePostGeo = d.tracker.geometry(new CylinderGeometry(0.16, 0.2, 3.6, 12).translate(0, 1.8, 0));
  const gateBannerGeo = d.tracker.geometry(new BoxGeometry(GATE_W + 0.5, 0.95, 0.12).translate(0, 3.45, 0));
  const gateLineGeo = d.tracker.geometry(new PlaneGeometry(GATE_W, 0.5).rotateX(-Math.PI / 2).translate(0, 0.05, 0));
  const gateLineMat = d.tracker.material(new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -3 }));
  const bannerMat = (n: number, name: string, next: boolean): MeshStandardMaterial => {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = next ? '#1f8f4a' : '#e0a800'; g.fillRect(0, 0, 512, 64);
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 34px "PingFang TC","Noto Sans TC",sans-serif';
    g.fillText(`檢查點 ${n}　${name.replace(/（.*）/, '')}`, 256, 34);
    const t = d.tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    return d.tracker.material(new MeshStandardMaterial({ map: t, roughness: 0.7 }));
  };
  const markers: Group[] = [];
  /**
   * Shows the gates still to come, except one standing where an earlier one still waits (the course
   * passes 檢終 twice: the finish gate appears once the first pass is done).
   */
  const gateVisibility = (next: number): void => {
    markers.forEach((g, i) => {
      g.visible = i >= next && !markers.some((o, j) => j >= next && j < i && Math.hypot(o.position.x - g.position.x, o.position.z - g.position.z) < 12);
    });
  };
  /** Recolours a gate as the next one to reach. */
  const markNext = (i: number): void => {
    gateVisibility(i);
    const g = markers[i];
    if (!g) return;
    for (const c of g.children) {
      const m = c as Mesh;
      if (m.userData.post) m.material = nextMat;
      if (m.userData.banner) m.material = bannerMat(i + 1, RACE_ROUTE[i + 1]?.name ?? '', true);
    }
  };
  /** Cones along the course edge and the speed pads (scene objects of this run). */
  const courseProps: Object3D[] = [];
  const clearRun = (): void => {
    topTimer.clear();
    if (st().live.race) storyActions.setLive({ race: null });
    raceLive = null;
    for (const m of markers) d.scene.remove(m);
    markers.length = 0;
    for (const o of courseProps) d.scene.remove(o);
    courseProps.length = 0;
    run = null;
  };
  /** How far from the course centre line you may run (m). */
  const COURSE_HALF = 10;
  // Barricade: a red-and-white striped plank on two legs, 1 m wide per unit of x scale.
  // Hurdles (跨欄): low enough to jump over (使用者：跨欄可以跳過去).
  const blockGeo = d.tracker.geometry(new BoxGeometry(1, 0.24, 0.1).translate(0, 0.58, 0));
  const blockMat = (() => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 32;
    const g = c.getContext('2d')!;
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#e53935'; g.beginPath(); g.moveTo(i * 16 - 8, 32); g.lineTo(i * 16 + 8, 0); g.lineTo(i * 16 + 24, 0); g.lineTo(i * 16 + 8, 32); g.fill(); }
    const t = d.tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    t.wrapS = RepeatWrapping;
    t.repeat.set(3, 1);
    return d.tracker.material(new MeshStandardMaterial({ map: t, roughness: 0.6 }));
  })();
  const postGeo = d.tracker.geometry(new BoxGeometry(0.07, 0.7, 0.07).translate(0, 0.35, 0));
  const postMat = d.tracker.material(new MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.7 }));
  /** The other runners in the race (the campus walkers and drivers are taken off for it). */
  const RUNNERS = 36;
  const runnerTorso = d.tracker.geometry(new CylinderGeometry(0.19, 0.22, 0.6, 10));
  const runnerHead = d.tracker.geometry(new SphereGeometry(0.17, 12, 10));
  const runnerLeg = d.tracker.geometry(new CylinderGeometry(0.07, 0.065, 0.8, 8).translate(0, -0.4, 0));
  const runnerBib = d.tracker.geometry(new PlaneGeometry(0.22, 0.18));
  const bibMat = d.tracker.material(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }));
  const runnerSkin = d.tracker.material(new MeshStandardMaterial({ color: 0xf1d2b0, roughness: 0.7 }));
  const runnerShirts = [0x2c6fd6, 0xd8353a, 0x2e9e3e, 0xf2c230, 0x7e57c2, 0xff7a1a, 0x26a69a, 0xf48fb1].map((c) => d.tracker.material(new MeshStandardMaterial({ color: c, roughness: 0.6 })));
  /** Puts every runner at its place on the course (legs swinging while running). */
  const placeRunners = (dt: number): void => {
    if (!run) return;
    for (const r of run.runners) {
      const moving = run.started && r.s < run.length;
      r.slow = Math.max(0, r.slow - dt);
      r.boost = Math.max(0, r.boost - dt);
      if (moving) {
        const before = r.s;
        // A little surge and fade around their pace, and the speed pads like everyone else.
        const surge = 1 + Math.sin(run.t * 0.37 + r.phase * 0.1) * 0.06;
        r.s += r.pace * surge * (r.slow > 0 ? 0.35 : 1) * (r.boost > 0 ? 1.55 : 1) * dt;
        if (run.padS.some((q) => before < q && r.s >= q) && Math.random() < 0.8) r.boost = 2.6;
      }
      const p = run.at(Math.max(0, r.s));
      const back = r.s < 0 ? -r.s : 0; // lined up behind the start
      const x = p.x - p.uz * r.off - p.ux * back, z = p.z + p.ux * r.off - p.uz * back;
      r.g.position.set(x, d.groundAt(x, z), z);
      r.g.rotation.y = Math.atan2(p.ux, p.uz);
      r.phase += dt * (moving ? r.pace * 2.2 : 0);
      const sw = moving ? Math.sin(r.phase) * 0.7 : 0;
      r.legs[0]!.rotation.x = sw;
      r.legs[1]!.rotation.x = -sw;
    }
  };
  const coneGeo = d.tracker.geometry(new ConeGeometry(0.22, 0.7, 10));
  coneGeo.translate(0, 0.35, 0);
  const coneMat = d.tracker.material(new MeshStandardMaterial({ color: 0xff6d00, roughness: 0.6 }));
  /**
   * 新手教學 area (使用者：宿舍門出來的院子，未完成不能離開大門): the 學生宿舍C courtyard, closed by the wings and
   * walls; its two gates stay shut meanwhile (dormYard.update). Corners (x, z): the gate walls' ends in
   * dormYard.ts BASE_GATES, and the C3 block behind the lobby door.
   */
  const TUT_YARD = [-46, 309, -44.9, 324, -41.4, 347.1, -41, 356, 2.7, 356, 16, 340, 11.4, 327.7, 9, 319.3, 9, 309];
  /**
   * Speed pads (使用者：加速帶要明顯很多，有時會顯示破碎): bright, opaque, larger, scrolling chevrons, and
   * laid on the ground point by point (a flat plane on a slope cut into it and showed in pieces).
   */
  const PAD_W = 3.4, PAD_L = 5.2;
  const padTex = (() => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#0b3d91'; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#ffe600'; g.lineWidth = 20; g.lineJoin = 'miter'; g.lineCap = 'butt';
    for (const y of [-16, 48, 112]) { g.beginPath(); g.moveTo(10, y + 40); g.lineTo(64, y); g.lineTo(118, y + 40); g.stroke(); }
    const t = d.tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(1, 2);
    return t;
  })();
  const padMat = d.tracker.material(new MeshBasicMaterial({ map: padTex, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  const padRimMat = d.tracker.material(new MeshBasicMaterial({ color: 0x00e5ff, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  /** A strip laid on the ground: (x, z) centre, (ux, uz) the running direction, w × l, lifted `lift`. */
  const groundStrip = (x: number, z: number, ux: number, uz: number, w: number, l: number, lift: number): PlaneGeometry => {
    const geo = new PlaneGeometry(w, l, 4, 8);
    const pos = geo.attributes.position!;
    for (let i = 0; i < pos.count; i++) {
      const a = pos.getX(i), b = pos.getY(i); // a across, b along (texture v runs along)
      const wx = x + ux * b - uz * a, wz = z + uz * b + ux * a;
      pos.setXYZ(i, wx, d.groundAt(wx, wz) + lift, wz);
    }
    geo.computeVertexNormals();
    return d.tracker.geometry(geo);
  };
  // ? box (道具箱): a glowing cube with a question mark on every face.
  const itemBoxGeo = d.tracker.geometry(new BoxGeometry(0.7, 0.7, 0.7));
  const itemBoxMat = (() => {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d')!;
    const grd = g.createLinearGradient(0, 0, 64, 64);
    grd.addColorStop(0, '#ffb300'); grd.addColorStop(1, '#ff6f00');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = '#fff3c4'; g.lineWidth = 4; g.strokeRect(3, 3, 58, 58);
    g.fillStyle = '#ffffff'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('?', 32, 35);
    const t = d.tracker.texture(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    return d.tracker.material(new MeshStandardMaterial({ map: t, emissive: 0xff8f00, emissiveIntensity: 0.35, roughness: 0.4 }));
  })();
  /** Nearest point of the course to (x, z) and how far it is. */
  const nearestOnCourse = (path: { x: number; z: number }[], x: number, z: number): { x: number; z: number; d: number } => {
    let best = { x: path[0]!.x, z: path[0]!.z, d: Infinity };
    for (let i = 0; i + 1 < path.length; i++) {
      const a = path[i]!, b = path[i + 1]!;
      const sx = b.x - a.x, sz = b.z - a.z, len2 = sx * sx + sz * sz || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * sx + (z - a.z) * sz) / len2));
      const px = a.x + sx * t, pz = a.z + sz * t, dd = Math.hypot(x - px, z - pz);
      if (dd < best.d) best = { x: px, z: pz, d: dd };
    }
    return best;
  };
  const startRun = (): void => {
    const start = d.placeOf('路跑起點');
    if (!start) return;
    // The fixed event route: an arch at every turn, each snapped onto a road (not a walkway).
    const points: { x: number; z: number }[] = [];
    let from = start;
    for (const s of RACE_ROUTE.slice(1)) {
      const end = d.snapToRoad(s.x, s.z, true);
      points.push(end);
      from = end;
    }
    void from;
    // The course: along the roads from the start through every checkpoint (not across the grass).
    const path: { x: number; z: number }[] = [{ x: start.x, z: start.z }];
    const legs: number[][] = [];
    let prev = { x: start.x, z: start.z };
    for (const p of points) {
      const from = path.length - 1;
      const r = d.roadRoute(prev.x, prev.z, p.x, p.z);
      for (let k = 2; k + 1 < r.length; k += 2) path.push({ x: r[k]!, z: r[k + 1]! });
      path.push(p);
      legs.push(path.slice(from).flatMap((q) => [q.x, q.z]));
      prev = p;
    }
    // Cones every 5 m on both edges, except where the other edge of the course (it crosses and
    // doubles back on itself) runs through them.
    const cones: { x: number; z: number }[] = [];
    for (let i = 0; i + 1 < path.length; i++) {
      const a = path[i]!, b = path[i + 1]!;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.5) continue;
      const ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
      for (let s = 0; s < len; s += 5) {
        for (const side of [-1, 1]) {
          const x = a.x + ux * s - uz * COURSE_HALF * side, z = a.z + uz * s + ux * COURSE_HALF * side;
          if (nearestOnCourse(path, x, z).d < COURSE_HALF - 0.8) continue;
          cones.push({ x, z });
        }
      }
    }
    const coneMesh = new InstancedMesh(coneGeo, coneMat, Math.max(1, cones.length));
    const mtx = new Matrix4();
    cones.forEach((c, i) => coneMesh.setMatrixAt(i, mtx.makeTranslation(c.x, d.groundAt(c.x, c.z), c.z)));
    coneMesh.count = cones.length;
    coneMesh.instanceMatrix.needsUpdate = true;
    coneMesh.frustumCulled = false;
    d.scene.add(coneMesh);
    courseProps.push(coneMesh);
    // Distance along the course.
    let total = 0;
    const segs: { a: { x: number; z: number }; b: { x: number; z: number }; at: number; len: number }[] = [];
    for (let i = 0; i + 1 < path.length; i++) {
      const len = Math.hypot(path[i + 1]!.x - path[i]!.x, path[i + 1]!.z - path[i]!.z);
      if (len < 0.01) continue;
      segs.push({ a: path[i]!, b: path[i + 1]!, at: total, len });
      total += len;
    }
    const at = (sAt: number): { x: number; z: number; ux: number; uz: number } => {
      const q = Math.max(0, Math.min(total, sAt));
      const sg = segs.find((g) => q >= g.at && q <= g.at + g.len) ?? segs[segs.length - 1]!;
      const t = (q - sg.at) / sg.len;
      return { x: sg.a.x + (sg.b.x - sg.a.x) * t, z: sg.a.z + (sg.b.z - sg.a.z) * t, ux: (sg.b.x - sg.a.x) / sg.len, uz: (sg.b.z - sg.a.z) / sg.len };
    };
    // Barricades (路障) every ~45 m, alternately closing the left or the right of the course: the middle lane stays open.
    const blocks: { x: number; z: number; ux: number; uz: number; hd: number; hw: number }[] = [];
    const blockAt: number[] = [];
    for (let sB = 70, k = 0; sB < total - 40; sB += 38 + Math.random() * 18, k++) {
      const p = at(sB);
      const side = k % 2 ? 1 : -1;
      const inner = 1.6, outer = COURSE_HALF - 0.3;
      const mid = side * (inner + outer) / 2, hw = (outer - inner) / 2;
      const x = p.x - p.uz * mid, z = p.z + p.ux * mid;
      blocks.push({ x, z, ux: p.ux, uz: p.uz, hd: 0.3, hw });
      blockAt.push(sB);
      const m = new Mesh(blockGeo, blockMat);
      m.scale.set(hw * 2, 1, 1);
      m.position.set(x, d.groundAt(x, z), z);
      m.rotation.y = Math.atan2(-p.ux, -p.uz); // local x (its width) across the course
      d.scene.add(m);
      courseProps.push(m);
      for (const e of [-1, 1]) {
        const px = x - p.uz * e * (hw - 0.15), pz = z + p.ux * e * (hw - 0.15);
        const post = new Mesh(postGeo, postMat);
        post.position.set(px, d.groundAt(px, pz), pz);
        d.scene.add(post);
        courseProps.push(post);
      }
    }
    // Speed pads (more, and stronger than before), in the open middle lane, clear of the barricades.
    const pads: { x: number; z: number; cool: number }[] = [];
    const padS: number[] = [];
    const count = Math.max(26, Math.round(total / 50)); // 使用者：新增更多加速帶
    for (let k = 0; k < count; k++) {
      let sP = 40 + ((k + 0.2 + Math.random() * 0.6) / count) * (total - 70);
      if (blockAt.some((q) => Math.abs(q - sP) < 7)) sP += 9;
      const p = at(sP);
      const off = (Math.random() - 0.5) * 2.2;
      const x = p.x - p.uz * off, z = p.z + p.ux * off;
      const rim = new Mesh(groundStrip(x, z, p.ux, p.uz, PAD_W + 0.5, PAD_L + 0.5, 0.07), padRimMat);
      const m = new Mesh(groundStrip(x, z, p.ux, p.uz, PAD_W, PAD_L, 0.1), padMat);
      m.renderOrder = 2;
      for (const o of [rim, m]) { o.frustumCulled = false; d.scene.add(o); courseProps.push(o); }
      pads.push({ x, z, cool: 0 });
      padS.push(sP);
    }
    // The field: everyone on the campus runs it, in the middle lane, at their own pace.
    const runners: { s: number; off: number; pace: number; phase: number; g: Group; legs: Mesh[]; slow: number; boost: number }[] = [];
    for (let k = 0; k < RUNNERS; k++) {
      const g = new Group();
      const shirt = runnerShirts[k % runnerShirts.length]!;
      const torso = new Mesh(runnerTorso, shirt); torso.position.y = 1.15; g.add(torso);
      const bib = new Mesh(runnerBib, bibMat); bib.position.set(0, 1.15, 0.2); g.add(bib);
      const head = new Mesh(runnerHead, runnerSkin); head.position.y = 1.62; g.add(head);
      const legs = [-0.1, 0.1].map((lx) => { const l = new Mesh(runnerLeg, runnerSkin); l.position.set(lx, 0.82, 0); g.add(l); return l; });
      for (const c of g.children) c.castShadow = true;
      d.scene.add(g);
      courseProps.push(g);
      // 使用者：對手要更強。A lead pack that holds close to your sprint (×1.3 race pace: 9.1 m/s),
      // a chasing group, and the rest; the speed pads lift them all.
      const pace = k < 5 ? 8.3 + Math.random() * 0.7 : k < 16 ? 6.9 + Math.random() * 1.3 : 4.6 + Math.random() * 2.2;
      runners.push({ s: -2 - (k % 6) * 1.1 - Math.floor(k / 6) * 1.3, off: ((k % 6) - 2.5) * 0.45, pace, phase: Math.random() * 6, g, legs, slow: 0, boost: 0 });
    }
    // ? boxes (道具箱) every ~120 m in the middle lane: run through one for a random 路跑道具.
    const boxes: { x: number; z: number; m: Object3D; cool: number }[] = [];
    for (let sQ = 90; sQ < total - 30; sQ += 100 + Math.random() * 40) {
      if (blockAt.some((q) => Math.abs(q - sQ) < 6)) sQ += 8;
      const p = at(sQ);
      for (const off of [-1.6, 1.6]) {
        const x = p.x - p.uz * off, z = p.z + p.ux * off;
        const m = new Mesh(itemBoxGeo, itemBoxMat);
        m.position.set(x, d.groundAt(x, z) + 1.0, z);
        m.castShadow = true;
        d.scene.add(m);
        courseProps.push(m);
        boxes.push({ x, z, m, cool: 0 });
      }
    }
    run = { points, next: 0, t: 0, started: false, path, legs, pads, boost: 0, outWarned: 0, blocks, runners, at, length: total, boxes, padS, ps: 0, segs };
    raceSlots = [];
    placeRunners(0);
    // Gates: square to the way the course arrives at each checkpoint.
    let pi = 0;
    points.forEach((p, i) => {
      let j = path.indexOf(p, pi);
      if (j < 0) j = pi;
      pi = j;
      // The last course point short of it (the route's own end lies on the checkpoint itself).
      let b = j - 1;
      while (b > 0 && Math.hypot(path[b]!.x - p.x, path[b]!.z - p.z) < 0.5) b--;
      const prevP = path[Math.max(0, b)] ?? start;
      let ux = p.x - prevP.x, uz = p.z - prevP.z;
      const L = Math.hypot(ux, uz);
      if (L < 0.5) { const nx = points[i + 1] ?? start; ux = nx.x - p.x; uz = nx.z - p.z; }
      const g = new Group();
      g.position.set(p.x, d.groundAt(p.x, p.z), p.z);
      g.rotation.y = Math.atan2(ux, uz); // local +z along the course: the banner (local x) spans across it
      for (const e of [-1, 1]) {
        const post = new Mesh(gatePostGeo, i === 0 ? nextMat : ringMat);
        post.position.x = e * GATE_W / 2;
        post.userData.post = true;
        post.castShadow = true;
        g.add(post);
      }
      for (const face of [0, Math.PI]) {
        const banner = new Mesh(gateBannerGeo, bannerMat(i + 1, RACE_ROUTE[i + 1]?.name ?? '', i === 0));
        banner.rotation.y = face;
        banner.userData.banner = true;
        g.add(banner);
      }
      g.add(new Mesh(gateLineGeo, gateLineMat));
      d.scene.add(g);
      markers.push(g);
    });
    gateVisibility(0);
    run.started = false;
    const r = run;
    actions.startCountdown(() => {
      r.started = true;
      toast('🏁 開跑！依序穿過檢查點（綠色是下一個）・跨欄按 Space 跳過・撞 ? 箱拿道具');
    });
    d.navigate(points[0]!.x, points[0]!.z, RACE_ROUTE[1]!.name, true, true);
  };
  /** Target time for 路跑之神: about four minutes, the whole course at 10.9 m/s. Measured 2026-12-31: following the course over
   *  most speed pads takes 3:09, a sprint without a single pad 4:47 (so at 8.3 m/s, 5:15, everybody got it). */
  const runTarget = (): number => (run ? Math.round(run.length / 10.9) : Infinity);

  // --- Beacons and characters -----------------------------------------------------------------
  const beacons = createBeacons(d.scene, d.tracker);
  const booths = createClubBooths(d.scene, d.tracker, d.physics);
  /** The fair is set up on Day 4 and stays (使用者 2026-12-29：Day4 之前先不要有社團博覽會). */
  const fairOpen = (): boolean => !on() || prog().day >= 4;
  const npcs = createNpcs(d.scene, d.tracker);
  const cafeteria = createCafeteria(d.scene, d.tracker);
  // --- 聯誼: 大風吹, then the one-on-one chats in the same circle of chairs ---------------------
  let windLoserMe = false;
  const PLAZA = d.placeOf('聯誼廣場') ?? { x: 0, y: 0, z: 0 };
  let plazaY = PLAZA.y ?? 0;
  const plazaFloor = (): number => plazaY;
  const wind = createWindGame(d.scene, d.tracker, PLAZA, plazaFloor, {
    sit: (i, seat) => d.sitWind(i, seat, plazaFloor()),
    stand: () => d.standUp(),
    sound: (n) => d.sound(n),
    choose: (options) => open({ kind: 'windCall', options }),
    caught: (_name, why) => { if (why !== 'slow') d.sound('buzz'); },
    safe: () => successFx('安全！', { color: FX.score, calm: true }),
    over: (tally, loser) => { windLoserMe = loser.me; open({ kind: 'windEnd', tally, loser }); },
    sung: () => windOver(),
    left: () => { toast('你離開了大風吹，回到圓圈可以重新開始'); d.sound('close'); wind.gather('wait'); },
  });
  const windOver = (): void => {
    d.sound('coin');
    open({ kind: 'vn', id: 'windVn', lines: WIND_VN });
  };
  /** The circle comes with step 2-3 and stays until you have walked away from it. */
  const syncWind = (): void => {
    const step = on() ? currentStep() : null, f = lastFrame;
    if (f && wind.distance(f.x, f.z) < 80) plazaY = d.groundAt(PLAZA.x, PLAZA.z); // its raised floor comes with the building
    if (step?.cond.t === 'talk' && step.cond.scene === 'mixer') {
      const want = prog().flags.windDone ? 'chat' : 'wait';
      if (want !== wind.shown) wind.gather(want);
    } else if (wind.shown && (wind.playing || !f || wind.distance(f.x, f.z) > 55)) wind.gather(null);
  };
  const leaveWind = (): void => { d.standUp(); wind.gather('wait'); };
  const windSeat = (f: StoryFrame): number => (f.seatedIn === WIND_SEATS ? Number(f.seatedRoom) : -1);
  const insideCache = new Map<string, { x: number; z: number } | null>();
  const insidePoint = (name: string): { x: number; z: number } | null => {
    if (!insideCache.has(name)) insideCache.set(name, insidePointOf(d.campus, name) ?? d.placeOf(name));
    return insideCache.get(name)!;
  };
  const LOOKS = {
    nurse: { shirt: 0xffffff, pants: 0xf8bbd0, hair: 0x2b211b, hat: 0xffffff },
    roommate: { shirt: 0x2c6fd6, pants: 0x34495e, hair: 0x1c1a19 },
    teacher: { shirt: 0x6d6d73, pants: 0x1f1f24, hair: 0x4a3a2a },
    principal: { shirt: 0x1f1f24, pants: 0x1f1f24, hair: 0x9ea4aa },
    clerk: { shirt: 0xd8553a, pants: 0x1f1f24, hair: 0x1c1a19, hat: 0x2c6fd6 },
    staff: { shirt: 0x26a69a, pants: 0x34495e, hair: 0x2b211b },
    guard: { shirt: 0x37474f, pants: 0x1f1f24, hair: 0x1c1a19, hat: 0x263238 },
  };
  const near = (p: { x: number; z: number } | null, dx: number, dz: number): { x: number; z: number } | null => (p ? { x: p.x + dx, z: p.z + dz } : null);
  /** The two 警衛室: at the main gate, and by 管理學院 across 龍潭路 (on the paving beside it). */
  const GUARD_SPOTS = [gateGuardSpot(), { x: -113.2, z: -54 }];
  /** 學生餐廳 at lunch: its people come with step 1-4 and stay until you have left the hall. */
  let lunchStage: LunchStage | null = null;
  const syncLunch = (): void => {
    const step = on() ? currentStep() : null, f = lastFrame;
    if (step?.cond.t === 'talk' && step.cond.scene === 'lunch') {
      const want: LunchStage = serving ? 'eat' : prog().flags.lunchQueue ? 'queue' : 'table';
      if (want !== lunchStage) { lunchStage = want; cafeteria.setLunch(true, want); }
    } else if (lunchStage && f && cafeteria.distance(f.x, f.z) > 55) {
      lunchStage = null;
      cafeteria.setLunch(false, 'table');
    }
  };
  /** The food is on its way to the table (the order is paid, the step not yet over). */
  let serving = false;
  /** Your turn has come and the menu was opened for it. */
  let served = 0;
  const queueUp = (id: 'monkey' | 'gorilla'): void => {
    const step = currentStep();
    if (id !== 'monkey' && on() && step?.cond.t === 'talk' && step.cond.scene === 'lunch' && prog().flags.lunchQueue) {
      toast('室友在猴子食堂排隊，先去找他們吧');
      d.sound('close');
      return;
    }
    served = 0;
    cafeteria.join(id);
    d.sound('click');
  };
  const updateQueue = (dt: number, f: StoryFrame): void => {
    const mine = cafeteria.mine;
    if (!mine) return;
    // Carried off (teleport, day change): the place is lost.
    const slot = cafeteria.mySlot()!;
    if (Math.hypot(slot.x - f.x, slot.z - f.z) > 12 || f.riding) { cafeteria.leave(); return; }
    if (!cafeteria.atCounter) return;
    if (served === 0) {
      if (st().scene || f.modal !== 'none') return;
      const step = on() ? currentStep() : null;
      if (step?.cond.t === 'talk' && step.cond.scene === 'lunch' && prog().flags.lunchQueue) {
        const payer = prog().flags.lunchPayer ?? 'me', coins = gameStore.getState().coins;
        if (payer === 'me' && coins < LUNCH_EACH * 3) {
          // 使用者 2026-12-24：輸了至少要有錢請客. The menu opens once the money is there.
          open({ kind: 'vn', id: 'lunchMoneyVn', lines: [
            { who: '你', text: `（翻開錢包）……只剩 NT$\u00a0${coins}？請三個人要 NT$\u00a0${LUNCH_EACH * 3} 耶！`, shake: true },
            { who: '媽媽', text: `這禮拜的生活費 NT$\u00a0${LUNCH_ALLOWANCE} 轉過去囉，記得要吃飽！`, phone: true, buzz: true },
            { who: '你', text: '得救了……謝謝媽！' },
          ] });
          return;
        }
        open({ kind: 'lunchOrder', payer });
      } else d.openStall(mine.id);
      served = 0.01;
    } else if (!st().scene && f.modal === 'none') {
      served += dt;
      if (served > 0.3 && !serving) cafeteria.leave(); // bought (or changed your mind): the next one's turn
    }
  };
  const npcSpecs = (): NpcSpec[] => {
    const out: NpcSpec[] = [];
    const add = (key: string, name: string, p: { x: number; z: number } | null, look: NpcSpec['look'], talk = false): void => {
      if (p && !d.blocked(p.x, p.z)) out.push({ key, name, x: p.x, z: p.z, y: d.groundAt(p.x, p.z), look, talk });
    };
    const step = on() ? currentStep() : null;
    const scene = step?.cond.t === 'talk' ? step.cond.scene : null;
    const dormYard = near(d.placeOf(DORM), 3, 2);
    if (scene === 'nurse') add('nurse', '健康中心護理師', near(insidePoint(ACTIVITY), -3, 0), LOOKS.nurse, true);
    if (scene === 'roommateD2' || scene === 'bibD3' || scene === 'summary') add('roommate', '室友阿凱', dormYard, LOOKS.roommate, true);
    if (scene === 'returnUsb') add('roommate', '室友阿凱', d.placeOf(GATE_FOUNTAIN), LOOKS.roommate, true); // 使用者：改到校門口前的噴泉
    if (scene === 'lunch') {
      syncLunch();
    }
    // The two roommates of 1-4 (and until you leave the hall afterwards): drawn by the cafeteria, tagged here.
    ([[ROOMMATE, 'roommate'], [ROOMMATE2, 'roommate2']] as const).forEach(([name, key], i) => {
      const m = cafeteria.mate(i as 0 | 1);
      if (m) out.push({ key, name, x: m.x, z: m.z, y: 0, look: LOOKS.roommate, talk: scene === 'lunch' && lunchStage !== 'eat' && !cafeteria.mine, follow: () => cafeteria.mate(i as 0 | 1) });
    });
    if (scene === 'drums') {
      const c = d.placeOf('聯誼廣場'); // 使用者：熱音社移到和聯誼一樣的位置（36 週年布條下的廣場）
      add('band', '🥁 熱音社', near(c, 0, 3), { shirt: 0x1f1f24, pants: 0x1f1f24, hair: 0x8a2be2 }, true);
      add('band2', '🎸 熱音社', near(c, 1.6, 3.4), { shirt: 0xd8353a, pants: 0x1f1f24, hair: 0x151515 });
    }
    add('promo', '📣 街宣學長', d.placeOf('街宣'), { shirt: 0xf2c230, pants: 0x2d3a5c, hair: 0x1c1a19, hat: 0xd8353a }, side('promo')?.state !== 'done');
    if (scene === 'assembly') add('principal', '校長', insidePoint('國際會議廳'), LOOKS.principal, true);
    if (scene === 'mixer') {
      syncWind();
    }
    // Drawn by windGame.ts, tagged here. 使用者：一對一，三個人分開坐，不要一次對三個人.
    if (wind.shown) {
      const done = prog().flags.mixerAff ?? {}, chat = wind.shown === 'chat';
      WIND_KEYS.forEach((key, i) => {
        const m = MIXER.find((q) => q.key === key), v = wind.view(i);
        const talk = scene === 'mixer' && !wind.playing && (chat ? done[key] === undefined : key === 'mx3');
        out.push({ key, name: m ? m.who : windName(i), x: v.x, z: v.z, y: plazaFloor(), look: LOOKS.roommate, talk, follow: () => wind.view(i) });
      });
    }
    // 社團博覽會 (活動中心 B1): each club's host behind its table, from Day 4.
    const clubsDone = prog().flags.clubs ?? [];
    if (fairOpen()) CLUB_BOOTHS.forEach((b, i) => {
      const sp = BOOTH_SPOTS[i]!;
      out.push({ key: `club:${b.id}`, name: `${b.icon} ${b.name}`, x: sp.host.x, z: sp.host.z, y: sp.y, look: b.look, talk: !clubsDone.includes(b.id) && step?.cond.t === 'clubs' });
    });
    if (scene === 'clubFair') {
      const c = insidePoint(ACTIVITY);
      add('cl1', '🎸 吉他社', near(c, -3, 3), { shirt: 0x8a5bd6, pants: 0x1f1f24, hair: 0x151515 }, true);
      add('cl2', '📷 攝影社', near(c, 0, 4), { shirt: 0x26a69a, pants: 0x34495e, hair: 0x2b211b }, true);
      add('cl3', '🏀 籃球社', near(c, 3, 3), { shirt: 0xf08a24, pants: 0x1f1f24, hair: 0x1c1a19 }, true);
    }
    if (step && step.cond.t === 'quiz') add('teacher', PROFESSOR, near(step.room ? d.placeOf(step.room) : insidePoint(step.place), 0, 0), LOOKS.teacher);
    // 隱藏劇情「休學」: only 陳家豪 meets the clerk, once near the office (name tags show through walls).
    const office = on() && mayLeave(playerName()) ? d.placeOf('資管系辦') : null;
    if (office && lastFrame && Math.abs(lastFrame.y - office.y!) < 1.5 && Math.hypot(office.x - lastFrame.x, office.z - lastFrame.z) < 30) {
      out.push({ key: 'leave', name: LEAVE_CLERK, x: office.x, y: office.y!, z: office.z, look: LOOKS.staff, talk: !prog().flags.left });
    }
    if (d.cooperativeClerk) out.push({ key: 'cooperative-clerk', name: '田大哥', ...d.cooperativeClerk, look: LOOKS.staff });
    if (d.hilife) out.push({ key: 'clerk', name: '萊爾富店員', ...d.hilife.clerk, look: LOOKS.clerk });
    if (side('lostFound')?.state === 'active' && actions.hasItem('lostCard')) {
      add('desk', '服務台人員', insidePoint('行政大樓'), LOOKS.staff, true);
      // Outside, where you can walk up to them (使用者：警衛伯伯無法進去完成支線 — the main gate's hut is solid and he stood in it).
      GUARD_SPOTS.forEach((p, i) => add(`guard${i}`, '警衛伯伯', p, LOOKS.guard, true));
    }
    return out;
  };
  /** Characters each conversation needs you to walk up to (scenes not listed happen at the place). */
  const SCENE_NPCS: Partial<Record<SceneId, string[]>> = {
    nurse: ['nurse'], roommateD2: ['roommate'], bibD3: ['roommate'], summary: ['roommate'], assembly: ['principal'],
    mixer: WIND_KEYS, clubFair: ['cl1', 'cl2', 'cl3'], lostFound: ['desk', 'guard0', 'guard1'],
    lunch: ['roommate', 'roommate2'], returnUsb: ['roommate'], drums: ['band'],
  };
  // 三位神秘人物 (and the 熱音社 drum kit while its step is on): animals and props.
  const critters = createCritters(d.scene, d.tracker);
  const critterSpecs = (): CritterSpec[] => {
    const out: CritterSpec[] = [];
    const myst = side('mystery');
    for (const m of MYSTERY) {
      const p = d.placeOf(m.place);
      if (p) out.push({ key: m.id, kind: m.id, name: m.name, x: p.x, z: p.z, y: d.groundAt(p.x, p.z), talk: !myst?.done.includes(m.id) });
    }
    const step = on() ? currentStep() : null;
    if (step?.cond.t === 'talk' && step.cond.scene === 'drums') {
      const c = near(d.placeOf('聯誼廣場'), -1.4, 3.6);
      if (c) out.push({ key: 'drumkit', kind: 'drumkit', name: '', x: c.x, z: c.z, y: d.groundAt(c.x, c.z) });
    }
    return out;
  };
  let lastCritters: CritterSpec[] = [];
  /** Who you can talk to here outside the main story: the animals, the booths, 街宣. */
  const freeSpot = (f: StoryFrame): { id: string; prompt: string; x: number; z: number } | null => {
    for (const c of lastCritters) {
      if (c.kind === 'drumkit' || Math.hypot(c.x - f.x, c.z - f.z) > 3 || Math.abs(c.y - f.y) > 1.5) continue;
      return { id: `mystery:${c.key}`, prompt: `按 E 和${c.name}說話`, x: c.x, z: c.z };
    }
    const booth = boothNear(f);
    if (booth) { const b = CLUB_BOOTHS.find((c) => c.id === booth)!, at = BOOTH_SPOTS.find((s) => s.id === booth)!.centre; return { x: at.x, z: at.z, id: `club:${booth}`, prompt: `按 E 挑戰${b.name}：${b.hint}` }; }
    for (const n of lastNpcs) {
      if (Math.hypot(n.x - f.x, n.z - f.z) > TALK_R || Math.abs((n.y ?? 0) - f.y) > 1.5) continue;
      if (n.key === 'leave') return { id: 'leave', prompt: '按 E 找系辦助理辦理休學', x: n.x, z: n.z };
      if (n.key === 'promo') return { id: 'promo', prompt: '按 E 和街宣學長聊聊', x: n.x, z: n.z };
    }
    return null;
  };
  /** The booth you stand at (in front of its table, on the B1 floor), or null. */
  const boothNear = (f: StoryFrame, r = 2.4): ClubId | null => {
    if (!fairOpen()) return null;
    let best: ClubId | null = null, bd = r;
    for (const sp of BOOTH_SPOTS) {
      if (Math.abs(sp.y - f.y) > 1.5) continue;
      const dd = Math.min(Math.hypot(sp.front.x - f.x, sp.front.z - f.z), Math.hypot(sp.centre.x - f.x, sp.centre.z - f.z) - 0.6);
      if (dd < bd) { bd = dd; best = sp.id; }
    }
    return best;
  };
  /** The booth whose game is on screen (its result counts for the 社團博覽會). */
  let boothPlaying: ClubId | null = null;
  const playBooth = (id: ClubId): void => {
    boothPlaying = id;
    pendingScene = `club:${id}` as SceneId;
    if (id === 'dance') open({ kind: 'dance' });
    else if (id === 'band') open({ kind: 'drums' });
    else open({ kind: 'club', club: id });
  };
  /** 4-2, enough booths played: home, or play on? Asked this many seconds after a booth (or on coming to the fair with them all played). */
  let fairAsk = 1.8;
  const fairEnough = (step: Step | null | undefined): boolean => step?.cond.t === 'clubs' && (prog().flags.clubs ?? []).length >= step.cond.need;
  /** A booth game ended: count it, pay the prize. */
  const boothDone = (id: ClubId, win: boolean, coins: number): void => {
    const b = CLUB_BOOTHS.find((c) => c.id === id)!;
    if (coins > 0) actions.addCoins(coins);
    toast(`${b.icon} ${b.name}：${win ? '挑戰成功！' : '挑戰結束'}${coins ? `　+NT$\u00a0${coins}` : ''}`);
    const done = prog().flags.clubs ?? [];
    if (!done.includes(id)) setFlags({ clubs: [...done, id] });
    const step = currentStep();
    if (on() && step?.cond.t === 'clubs') {
      const n = (prog().flags.clubs ?? []).length;
      if (n >= step.cond.need) { fairAsk = 1.8; setFlags({ fairStay: undefined }); } // asked again after every booth
      else if (!done.includes(id)) toast(`🎪 社團博覽會：${n}/${step.cond.need} 攤`);
    }
  };
  const playFree = (id: string): void => {
    if (id.startsWith('club:')) { playBooth(id.slice(5) as ClubId); return; }
    if (id === 'leave') { pendingScene = null; open({ kind: 'leave' }); return; }
    if (id === 'promo') { pendingScene = 'promo' as SceneId; open({ kind: 'dialog', id: 'promo', lines: PROMO_LINES }); return; }
    const m = MYSTERY.find((x) => `mystery:${x.id}` === id);
    if (m) { pendingScene = id as SceneId; open({ kind: 'dialog', id, lines: m.lines.map((text) => ({ who: m.name, text })) }); }
  };
  const TALK_R = 2.6;
  let lastNpcs: NpcSpec[] = [];
  const npcsFor = (scene: SceneId): NpcSpec[] => lastNpcs.filter((n) => SCENE_NPCS[scene]?.includes(n.key) && (scene !== 'mixer' || n.talk)); // (聯誼: whoever you have not talked to)
  /** 聯誼: the person you are standing next to (index into MIXER), if you have not talked yet. */
  const mixerPartner = (f: StoryFrame | null = lastFrame): number | null => {
    if (!f) return null;
    const done = prog().flags.mixerAff ?? {};
    let best: number | null = null, bd = TALK_R;
    for (const n of npcsFor('mixer')) {
      const i = MIXER.findIndex((m) => m.key === n.key), dd = Math.hypot(n.x - f.x, n.z - f.z);
      if (i >= 0 && done[n.key] === undefined && dd < bd) { best = i; bd = dd; }
    }
    return best;
  };
  /** Whether you are close enough to start `scene` (always, for scenes without a character). */
  const closeTo = (scene: SceneId, f: StoryFrame): boolean => {
    if (!SCENE_NPCS[scene]) return true;
    if (scene === 'mixer') return prog().flags.windDone ? mixerPartner(f) !== null : wind.distance(f.x, f.z) < 7;
    return npcsFor(scene).some((n) => Math.hypot(n.x - f.x, n.z - f.z) < TALK_R);
  };
  /** 聯誼, after 大風吹: talk to any three, so nobody in particular is pointed at. */
  const choosing = (step: Step): boolean => step.cond.t === 'talk' && step.cond.scene === 'mixer' && !!prog().flags.windDone;
  /** Where the step happens: the character to talk to if there is one, else the place. */
  const stepTarget = (step: Step): { x: number; y?: number; z: number } | null => {
    if (step.cond.t === 'sleep' || step.cond.t === 'outfit' || (step.cond.t === 'clubs' && prog().flags.fairStay)) { const b = d.placeOf(MY_BED); if (b) return b; } // up in your own room
    if (step.cond.t === 'talk' && !choosing(step)) {
      const n = npcsFor(step.cond.scene)[0];
      if (n) return { x: n.x, z: n.z, ...(n.y === undefined ? {} : { y: n.y }) };
    }
    if (step.cond.t === 'buy' && step.cond.shop === 'hilife' && d.hilife) return d.hilife.counter;
    if (step.cond.t === 'clubs') return { ...FAIR_CENTRE, y: B1_FLOOR };
    if (step.room) { const r = d.placeOf(step.room); if (r) return r; }
    return d.placeOf(step.place);
  };
  const navName = (step: Step): string => (step.cond.t === 'sleep' || step.cond.t === 'outfit' || (step.cond.t === 'clubs' && prog().flags.fairStay) ? `${MY_ROOM.number} 寢室` : step.room ? `${step.place} ${step.room}` : step.place);
  const ICON: Record<string, string> = { clubs: '🎪', pickup: '🔌', talk: '💬', buy: '🛒', eat: '🍱', sport: '🏀', class: '📚', sleep: '🛏️', run: '🏁', quiz: '📝', enter: '📍', scene: '📚', getUp: '⏰', phoneRollcall: '📱', outfit: '👕' };
  const beaconList = (f: StoryFrame): Beacon[] => {
    const out: Beacon[] = [];
    const add = (key: string, p: { x: number; z: number } | null, icon: string, color: number, main = false): void => {
      if (p) out.push({ key, x: p.x, z: p.z, icon, color, main });
    };
    const step = on() ? currentStep() : null;
    const nav = gameStore.getState().nav;
    if (nav) add('nav', { x: nav.x, z: nav.z }, '🏁', 0x2f6fd0, true);
    const tgt = step ? stepTarget(step) : null;
    const there = step && (step.cond.t === 'tutorial' || (choosing(step) ? wind.distance(f.x, f.z) < 7 : step.cond.t === 'talk' ? closeTo(step.cond.scene, f) && inPlace(f, step.place) : inPlace(f, step.place)));
    if (step && tgt && step.cond.t !== 'run' && !there && !(nav && Math.hypot(nav.x - tgt.x, nav.z - tgt.z) < 20)) add('main', tgt, ICON[step.cond.t === 'clubs' && prog().flags.fairStay ? 'sleep' : step.cond.t] ?? '📍', 0xf08a24, true);
    if (!on()) return out;
    if (cardAt) add('card', cardAt, '✨', 0x4fc3f7);
    const tour = side('tour');
    if (tour?.state === 'active') { const next = TOUR_STOPS.find((n) => !tour.done.includes(n)); if (next) add('tour', d.placeOf(next), '🚩', 0x1f8f4a); }
    const photo = side('photo');
    if (photo?.state === 'active') for (const n of PHOTO_SPOTS) if (!photo.done.includes(n)) add(`photo:${n}`, d.placeOf(n), '📸', 0x2c6fd6);
    if (side('lostFound')?.state === 'active' && actions.hasItem('lostCard')) {
      add('lost1', d.placeOf('行政大樓'), '🪪', 0x4fc3f7);
      GUARD_SPOTS.forEach((p, i) => add(`lost${i + 2}`, p, '🪪', 0x4fc3f7));
    }
    if (side('foodie')?.state === 'active') add('foodie', d.placeOf(CAFETERIA), '🍱', 0xf2c230);
    const promo = side('promo');
    if (promo?.state === 'active') add('promo', d.placeOf('街宣'), '📣', 0xf2c230);
    const myst = side('mystery');
    if (myst?.state === 'active') for (const m of MYSTERY) if (!myst.done.includes(m.id)) add(`myst:${m.id}`, d.placeOf(m.place), '❓', 0x8a5bd6);
    const ath = side('athlete');
    if (ath?.state === 'active') {
      if (!ath.done.includes('volleyball')) add('ath:v', d.placeOf('排球場'), '🏐', 0x8a5bd6);
      if (!ath.done.includes('soccer')) add('ath:s', d.placeOf('足球場'), '⚽', 0x8a5bd6);
      if (!ath.done.includes('track')) add('ath:t', d.placeOf('操場'), '🏃', 0x8a5bd6);
    }
    return out;
  };
  let visualsAt = -1;

  // --- Lost student card (side quest) ---------------------------------------------------------
  const cardMesh = new Mesh(d.tracker.geometry(new BoxGeometry(0.5, 0.04, 0.32)), d.tracker.material(new MeshStandardMaterial({ color: 0x4fc3f7, emissive: 0x1e88e5, emissiveIntensity: 0.9 })));
  const glow = new Mesh(d.tracker.geometry(new CylinderGeometry(1.0, 1.0, 0.02, 24)), d.tracker.material(new MeshBasicMaterial({ color: 0x4fc3f7, transparent: true, opacity: 0.35 })));
  cardMesh.add(glow);
  glow.position.y = -0.1;
  let cardAt: { x: number; z: number } | null = null;
  let cardY = 0;
  const walkPoints: number[] = [];
  for (const r of d.campus.roads) if (r.kind === 'walkway') for (let i = 0; i < r.points.length; i += 2) walkPoints.push(r.points[i]!, r.points[i + 1]!);
  const placeCard = (x: number, z: number): void => {
    for (let tries = 0; tries < 60; tries++) {
      const i = Math.floor(Math.random() * (walkPoints.length / 2));
      const cx = walkPoints[i * 2]!, cz = walkPoints[i * 2 + 1]!;
      const dd = Math.hypot(cx - x, cz - z);
      if (dd > 40 && dd < 140 && !d.blocked(cx, cz)) {
        cardAt = { x: cx, z: cz };
        cardY = d.groundAt(cx, cz);
        cardMesh.position.set(cx, cardY + 0.2, cz);
        d.scene.add(cardMesh);
        return;
      }
    }
  };

  // --- Side quests ----------------------------------------------------------------------------
  const side = (id: string) => prog().side[id];
  const startSide = (id: string): void => {
    if (!on() || side(id)) return;
    storyActions.update((p) => ({ ...p, side: { ...p.side, [id]: { state: 'active', done: [] } } }));
    toast(`📌 新支線：${sideById.get(id)?.title ?? id}`);
    d.sound('open');
  };
  const sideProgress = (id: string, item: string): void => {
    const s = side(id);
    const q = sideById.get(id);
    if (!on() || !s || s.state !== 'active' || !q || s.done.includes(item)) return;
    const done = [...s.done, item];
    const finished = done.length >= q.total;
    storyActions.update((p) => ({ ...p, side: { ...p.side, [id]: { ...s, done, state: finished ? 'done' : 'active' } } }));
    if (finished) {
      if (q.reward.coins) actions.addCoins(q.reward.coins);
      storyActions.celebrate(`支線完成：${q.title}`, [q.reward.coins ? `+NT$\u00a0${q.reward.coins}` : '', q.reward.title ? `獲得稱號「${q.reward.title}」` : ''].filter(Boolean).join('　'));
      toast(`🎉 支線完成：${q.title}${q.reward.coins ? `　+NT$\u00a0${q.reward.coins}` : ''}${q.reward.title ? `　獲得稱號「${q.reward.title}」` : ''}`);
      d.sound('coin');
    } else {
      toast(`📌 ${q.title}：${done.length}/${q.total}`);
    }
  };

  // --- Scenes ---------------------------------------------------------------------------------
  const open = (scene: StoryScene): void => {
    storyActions.openScene(scene);
    d.openStoryModal();
  };
  const playScene = (id: SceneId): void => {
    pendingScene = id;
    if (id === 'lunch') return open({ kind: 'lunch' });
    if (id === 'drums') return open({ kind: 'drums' });
    if (id === 'rollcall') return; // opened by the class flow
    if (id === 'mixer' && !prog().flags.windDone) return open({ kind: 'windIntro' });
    if (id === 'mixer') {
      const who = mixerPartner();
      if (who === null) { pendingScene = null; return; }
      return open({ kind: 'mixer', who });
    }
    if (id === 'assembly') return open({ kind: 'wake' });
    if (id === 'clubFair') return open({ kind: 'clubFair' });
    if (id === 'summary') return open({ kind: 'summary' });
    if (id === 'stayAwake') return open({ kind: 'stayAwake' });
    if (id === 'wardrobe') return open({ kind: 'wardrobe' });
    const lines = DIALOGS[id];
    if (lines) open({ kind: 'dialog', id, lines });
  };

  storyEvents.examCaught = () => {
    unlock('cheat');
    setFlags({ cheated: true, badRecord: (prog().flags.badRecord ?? 0) + 1 });
  };
  storyEvents.quitScene = () => {
    pendingScene = null;
    boothPlaying = null;
    storyActions.openScene(null);
    d.closeStoryModal();
    if (wind.playing) leaveWind();
    toast('已離開小遊戲，隨時可以再回來挑戰');
  };

  storyEvents.leaveStamp = () => d.sound('thud');
  storyEvents.leftBefore = () => !!prog().flags.left;
  storyEvents.finishScene = (r) => {
    const scene = st().scene;
    if (scene?.kind === 'dialog' && scene.id === 'lakeSenior') {
      storyActions.openScene(null);
      d.closeStoryModal();
      unlock('lakeSenior');
      return;
    }
    if (scene?.kind === 'dialog' && scene.id === 'staffGuard') {
      storyActions.openScene(null);
      d.closeStoryModal();
      storyEvents.staffGuardDone();
      return;
    }
    const id = pendingScene;
    pendingScene = null;
    storyActions.openScene(null);
    d.closeStoryModal();
    const step = currentStep();
    switch (r.kind) {
      case 'rollcall': {
        storyActions.update((p) => ({ ...p, rollcalls: { ok: p.rollcalls.ok + (r.ok ? 1 : 0), total: p.rollcalls.total + 1 }, flags: r.ok ? p.flags : { ...p.flags, absent: (p.flags.absent ?? 0) + 1 } }));
        const word = prog().flags.late ? '補點名' : '點名'; // `advance` clears the flag
        if (step?.cond.t === 'class') advance();
        toast(r.ok ? `✅ ${word}成功` : `❌ ${word}失敗，記一次缺席`);
        return;
      }
      case 'quiz': {
        setFlags({ quizScore: r.score, cheated: r.cheated || prog().flags.cheated, caught: r.caught });
        if (r.cheated) unlock('cheat');
        if (r.caught) {
          setFlags({ badRecord: (prog().flags.badRecord ?? 0) + 1 });
          window.setTimeout(() => playScene('office'), 300);
          return; // after the office dialog: sit the quiz again
        }
        if (r.score < EXAM_PASS) {
          // Below the pass mark: the professor hands out a fresh paper.
          toast(`📝 小考 ${r.score} 分，沒有及格（${EXAM_PASS} 分）…再考一次！`);
          d.sound('close');
          window.setTimeout(() => {
            if (currentStep()?.cond.t !== 'quiz' || st().scene) return;
            open({ kind: 'vn', id: 'retakeVn', lines: [
              { who: PROFESSOR, text: `${r.score} 分……不及格喔。` },
              { who: PROFESSOR, text: '給你一次機會，這份考卷重寫，及格才能離開。' },
            ] });
          }, 400);
          return;
        }
        toast(`📝 小考成績：${r.score} 分　及格！${r.cheated ? '（偷偷用手機查了…）' : ''}`);
        // No dorm chat: 郭教授 presents the 畢業證書 right here.
        window.setTimeout(() => { pendingScene = 'diploma'; open({ kind: 'diploma' }); }, 600);
        return;
      }
      case 'diploma': {
        unlock('graduateWeek');
        if (prog().rollcalls.total >= 1 && prog().rollcalls.ok === prog().rollcalls.total && !prog().flags.wasLate) unlock('perfectAttendance');
        actions.giveItem('diploma');
        if (step?.cond.t === 'quiz') advance(true);
        storyActions.celebrate('🎓 第一週畢業！', '自由探索模式開啟：支線和成就隨時都能繼續');
        toast('🎓 拿到畢業證書！之後可以自由探索校園，繼續完成支線和成就');
        return;
      }
      case 'club': {
        boothPlaying = null;
        const coins = r.win ? 60 : 15;
        boothDone(r.club, r.win, coins);
        return;
      }
      case 'fairDone':
        if (r.home) endDayInBed('玩夠了，回宿舍倒頭就睡…', 300);
        else { setFlags({ fairStay: true }); toast('🎪 繼續玩！想休息就回宿舍寢室的床上睡覺'); }
        return;
      case 'lunch': {
        setFlags({ lunchPayer: r.payer, lunchQueue: true });
        if (r.appealWon) unlock('appeal');
        window.setTimeout(() => open({ kind: 'vn', id: 'lunchQueueVn', lines: [
          { who: ROOMMATE, text: r.payer === 'me' ? '你請客！走，趁人還不多，一起去猴子食堂排隊。' : r.payer === 'fat' ? '小胖請客！走，一起去猴子食堂排隊買餐。' : '唉，我請客……走吧，一起去猴子食堂排隊買餐。' },
          { who: ROOMMATE2, text: '快點快點，我已經想好要吃什麼了！' },
        ] }), 300);
        return;
      }
      case 'lunchOrder': {
        const payer = prog().flags.lunchPayer ?? 'me';
        serving = true;
        if (payer === 'me') {
          const pay = LUNCH_EACH * 3; // you have it: see lunchMoneyVn
          actions.addCoins(-pay);
          toast(`💸 猜拳輸了，你請客！付了 NT$\u00a0${pay}`);
        } else {
          unlock('treated');
          toast(`🎉 ${payer === 'kai' ? ROOMMATE : ROOMMATE2} 請客！這餐免費`);
        }
        d.sound('coin');
        storyEvents.buy('monkey');
        d.fade(() => {
          cafeteria.leave();
          syncLunch(); // everybody at the table, with their food
          const s = cafeteria.mySeat;
          d.sitAt(s.x, s.z, s.standX, s.standZ);
        });
        window.setTimeout(() => open({ kind: 'vn', id: 'lunchVn', lines: [
          { who: '', text: `端著熱騰騰的${r.dish}回到座位，三個人一邊吃一邊聊早上的課。` },
          { who: ROOMMATE2, text: payer === 'me' ? '謝啦～下次換我請（大概）。' : payer === 'fat' ? '可惡……我的零用錢……' : '阿凱破費了！' },
          { who: ROOMMATE, text: '吃飽了，下午沒課，回宿舍睡個覺吧。' },
        ] }), 1500);
        return;
      }
      case 'drums': {
        setFlags({ drumLevel: Math.max(r.level, prog().flags.drumLevel ?? 0) });
        const coins = r.level * 15;
        if (coins) actions.addCoins(coins);
        if (r.level >= 5) unlock('drummer');
        if (boothPlaying === 'band') { boothPlaying = null; boothDone('band', r.level >= 3, 0); }
        else toast(`🥁 打鼓挑戰：過了 ${r.level} 關${coins ? `　+NT$\u00a0${coins}` : ''}`);
        if (step?.cond.t === 'talk' && step.cond.scene === 'drums') advance();
        return;
      }
      case 'dance': {
        setFlags({ danceBest: Math.max(r.score, prog().flags.danceBest ?? 0) });
        const coins = Math.floor(r.score / 100);
        if (coins) actions.addCoins(coins);
        if (r.perfect >= 5) unlock('dancer');
        if (boothPlaying === 'dance') { boothPlaying = null; boothDone('dance', r.score >= 2000, 0); }
        else toast(`🕺 熱舞社：${r.score} 分${coins ? `　+NT$\u00a0${coins}` : ''}`);
        return;
      }
      case 'stayAwake':
        if (r.ok) { advance(); toast('📚 撐過這堂課了！'); }
        else {
          toast('😴 睡著被教授抓包！重新挑戰這堂課');
          d.sound('close');
          window.setTimeout(() => { if (currentStep()?.cond.t === 'scene' && !st().scene) playScene('stayAwake'); }, 1400);
        }
        return;
      case 'sneakOut':
        // Off the chair, crouched: the sneak starts next frame.
        slipping = true;
        d.standUp();
        return;
      case 'vn':
        if (r.id === 'wakeVn' && step?.cond.t === 'getUp') { d.standUp(); advance(true); }
        if (r.id === 'lunchMoneyVn') {
          actions.addCoins(LUNCH_ALLOWANCE);
          toast(`💰 收到生活費 NT$\u00a0${LUNCH_ALLOWANCE}`);
          d.sound('coin');
        }
        if (r.id === 'lunchVn' && step?.cond.t === 'talk' && step.cond.scene === 'lunch') {
          d.setClock(gameStore.getState().gameMinutes + 50);
          advance();
          serving = false;
        }
        if (r.id === 'windVn' && step?.cond.t === 'talk' && step.cond.scene === 'mixer') {
          d.standUp();
          setFlags({ windDone: true });
          syncWind();
        }
        if (r.id === 'makeupVn' && step?.cond.t === 'class') {
          pendingScene = 'rollcall';
          open({ kind: 'rollcall', advanced: false, sudden: false, makeup: true });
        }
        if (r.id === 'skipVn' && step?.cond.t === 'scene') advance(true);
        if (r.id === 'retakeVn' && step?.cond.t === 'quiz') { pendingScene = 'quiz'; open({ kind: 'exam' }); }
        if (r.id === 'caughtVn' && step?.room) {
          sneak = null;
          storyActions.setLive({ sneak: null });
          if (!d.seatIn(step.place, step.room)) toast(`回到 ${step.room} 坐好`);
        }
        return;
      case 'leave':
        if (r.done) {
          setFlags({ left: (prog().flags.left ?? 0) + 1 });
          toast('🎒 復學手續完成，歡迎回來！進度都還在');
        }
        return;
      case 'wardrobe':
        if (step?.cond.t === 'outfit') { advance(); toast('😎 帥！出發去聯誼'); }
        return;
      case 'windIntro':
        wind.start(r.traits);
        return;
      case 'windCall':
        wind.call(r.id, r.small);
        return;
      case 'windEnd':
        if (r.sing) wind.sing(windLoserMe); else windOver();
        return;
      case 'mixer': {
        const m = MIXER[r.who]!;
        const aff = { ...(prog().flags.mixerAff ?? {}), [m.key]: r.aff };
        const friends = prog().flags.friends ?? [];
        const matched = r.aff >= MIXER_GOAL;
        setFlags({ mixerAff: aff, ...(matched && !friends.includes(m.name) ? { friends: [...friends, m.name] } : {}) });
        if (matched) {
          window.setTimeout(() => { storyActions.message(m.name, m.added); d.sound('open'); }, 1500);
          toast(`📱 和${m.name}交換了 LINE！之後可以在手機聊天室找${m.name}聊天`);
        }
        const left = MIXER_TALKS - MIXER.filter((x) => aff[x.key] !== undefined).length;
        if (left > 0) { toast(`再找 ${left} 個人聊聊，找誰都可以`); return; }
        const won = MIXER.filter((x) => (aff[x.key] ?? 0) >= MIXER_GOAL).length;
        setFlags({ mixer: won });
        if (won >= MIXER_TALKS) unlock('mixerStar');
        advance();
        return;
      }
      case 'wake':
        advance();
        toast(r.ok ? '撐過週會了，好險沒睡著' : '還是睡著了…被教官叫醒');
        return;
      case 'summary':
        unlock('graduateWeek');
        if (prog().rollcalls.total >= 1 && prog().rollcalls.ok === prog().rollcalls.total && !prog().flags.wasLate) unlock('perfectAttendance');
        advance();
        toast('🎓 第一週結束！之後可以自由探索校園，繼續完成支線和成就');
        return;
      default:
        break;
    }
    // Dialog endings.
    if (id === 'returnUsb') {
      actions.takeItem('usbDrive');
      actions.addCoins(100);
      toast('💰 阿凱給了跑腿費 +NT$ 100');
      d.sound('coin');
      // The day ends here: fade out, and Day 3 begins with you waking up in your dorm bed.
      const cur = currentStep();
      if (cur?.cond.t === 'talk' && cur.cond.scene === 'returnUsb') {
        endDayInBed('忙了一整天，回宿舍倒頭就睡…', 1200);
      }
      return;
    }
    const sid = id as string | null;
    if (sid === 'promo') startSide('promo');
    if (sid?.startsWith('mystery:')) {
      const who = sid.slice(8);
      startSide('mystery');
      const before = side('mystery')?.state;
      sideProgress('mystery', who);
      if (before === 'active' && side('mystery')?.state === 'done') {
        actions.giveItem('catFood');
        window.setTimeout(() => toast('🐟 三位神秘人物都見過了……拿到「貓飼料」（可以吃，但沒什麼用）'), 1500);
      }
      return;
    }
    if (id === 'lostFound') {
      actions.takeItem('lostCard');
      sideProgress('lostFound', 'returned');
      return;
    }
    if (id === 'nurse') {
      actions.takeItem('healthForm');
      if (!actions.hasItem('studentCard')) actions.giveItem('studentCard');
      const no = prog().studentNo;
      window.setTimeout(() => toast(`🪪 拿到學生證：${playerName()}・${studentId(no)}（背包裡可以拿出來看）`), 1800);
    }
    if (id === 'wakeD1') actions.giveItem('healthForm');
    if (id === 'study') d.setClock(gameStore.getState().gameMinutes + 30);
    if (id === 'office') {
      toast('📝 作弊被抓，這次 0 分……教授要你重考');
      window.setTimeout(() => { if (currentStep()?.cond.t === 'quiz' && !st().scene) { pendingScene = 'quiz'; open({ kind: 'exam' }); } }, 500);
      return;
    }
    if (id === 'rollcallOk') {
      cls.phase = 'done';
      storyActions.update((p) => ({ ...p, rollcalls: { ok: p.rollcalls.ok + 1, total: p.rollcalls.total + 1 } }));
      toast('✅ 點名成功');
      if (step?.cond.t === 'class') advance();
      return;
    }
    if (step?.cond.t === 'talk' && step.cond.scene === id) advance();
  };

  // --- Events ---------------------------------------------------------------------------------
  storyEvents.toiletTreasure = () => unlock('toiletTreasure');
  storyEvents.lakeSenior = () => {
    if (st().scene) return;
    open({ kind: 'dialog', id: 'lakeSenior', lines: [{ who: '學長', text: '咕嚕咕嚕咕嚕' }] });
  };
  storyEvents.staffGuard = (lines) => {
    if (!st().scene) open({ kind: 'dialog', id: 'staffGuard', lines: [...lines] });
  };
  storyEvents.professor = () => unlock('professor');
  storyEvents.buy = (menu, item) => {
    if (item === 'condom') unlock('responsibleAdult');
    const step = currentStep();
    if (on() && step?.cond.t === 'buy') {
      if ((step.cond.shop === 'hilife') === (menu === 'hilife')) advance();
    }
    if (menu && STALL_IDS.includes(menu)) {
      startSide('foodie');
      sideProgress('foodie', menu);
    }
  };
  storyEvents.eat = (item) => {
    const step = currentStep();
    if (on() && step?.cond.t === 'eat' && (!step.cond.item || step.cond.item === item)) advance();
    if (item === 'catFood') unlock('catFood');
  };
  storyEvents.steal = (item) => {
    if (!actions.giveItem(item)) { toast('背包滿了'); return; }
    unlock('steal');
    setFlags({ badRecord: (prog().flags.badRecord ?? 0) + 1 });
    toast(`🫣 偷偷拿走了 ${ITEMS[item].name}…店員：「同學！你還沒結帳！」`);
    d.sound('close');
  };
  storyEvents.photo = (area, selfie) => {
    if (selfie) unlock('selfie');
    // 街宣打卡: a photo in front of the promo stand.
    const stand = d.placeOf('街宣');
    if (stand && Math.hypot(stand.x - lastX, stand.z - lastZ) < 12 && side('promo')?.state !== 'done') {
      startSide('promo');
      if (actions.giveItem('keychain')) toast('📣 街宣學長：「打卡成功！這個鑰匙圈送你～」');
      sideProgress('promo', 'photo');
    }
    if (!area) return;
    startSide('photo');
    if (PHOTO_SPOTS.includes(area)) sideProgress('photo', area);
  };
  storyEvents.bikeHit = () => {
    unlock('bikeHit');
    setFlags({ safeMetres: 0 });
    toast('💥 撞到人了！路人：「欸！看路啦！」');
    d.sound('close');
  };
  storyEvents.lake = (name) => {
    const lake = name.startsWith('雲夢湖');
    if (lake) unlock('lake');
    toast(lake ? '🌊 噗通！跳進雲夢湖了，全身濕透…' : name === '溪流' ? '🌊 噗通！踩進溪裡了，鞋子濕透…' : '🪷 踩進荷花池了，小心別踩到荷花！');
  };
  storyEvents.robBike = () => {
    unlock('robBike');
    setFlags({ badRecord: (prog().flags.badRecord ?? 0) + 1 });
    const lines = ['騎士：「欸！我的車！」', '騎士：「搶劫啊！有人搶我腳踏車！」', '騎士：「那是我剛買的耶！」'];
    toast(`🦹 ${lines[Math.floor(Math.random() * lines.length)]}`);
  };
  storyEvents.bikeMoved = (metres) => {
    const m = (prog().flags.safeMetres ?? 0) + metres;
    if (Math.floor(m / 50) !== Math.floor((prog().flags.safeMetres ?? 0) / 50)) setFlags({ safeMetres: m });
    else storyStore.setState((s) => ({ progress: { ...s.progress, flags: { ...s.progress.flags, safeMetres: m } } }));
    if (m >= 1000) unlock('safeRider');
  };
  const sportDone = (kind: SportKind): void => {
    const step = currentStep();
    if (on() && step?.cond.t === 'sport' && step.cond.kind === kind) advance();
  };
  storyEvents.sport = (kind, score) => {
    if (kind === 'basketball') {
      if (score >= 15) unlock('sharpShooter');
      startSide('athlete');
    }
    if (kind === 'volleyball' && score >= 10) sideProgress('athlete', 'volleyball');
    if (kind === 'soccer' && score >= 3) sideProgress('athlete', 'soccer');
    sportDone(kind as SportKind);
  };
  storyEvents.track = () => { sideProgress('athlete', 'track'); sportDone('track'); };
  storyEvents.sit = () => undefined;
  storyEvents.stand = () => undefined;
  // --- Chat app: answers to the story's messages, follow-ups, and free topics -----------------------
  const chatOpts = new Map<string, ChatOption>();
  let chatSeq = 0;
  const typing = new Set<string>();
  const offerChat = (to: string, opts: readonly ChatOption[]): void => {
    storyActions.setReplies(to, opts.map((o) => {
      const id = `c${++chatSeq}`;
      chatOpts.set(id, o);
      return { id, text: o.text };
    }));
  };
  const chatCtx = (): ChatCtx => {
    const g = gameStore.getState();
    return { p: prog(), minute: g.gameMinutes % 1440, coins: g.coins, objective: on() ? currentStep()?.text ?? null : null };
  };
  storyEvents.chatTyping = (to) => typing.has(to);
  storyEvents.chatTopics = (to) => {
    if (typing.has(to)) return [];
    const c = chatCtx();
    return (TOPICS[to] ?? []).flatMap((o, i) => (!o.when || o.when(c) ? [{ id: `t${i}`, text: o.text }] : []));
  };
  storyEvents.chat = (to, reply) => {
    if (typing.has(to)) return;
    if (reply === 'askCode') {
      storyActions.sent(to, '下午點名碼多少？拜託 🙏');
      storyActions.setReplies(to, []);
      if (rcCode) window.setTimeout(() => { storyActions.message(to, `點名碼是 ${rcCode}，快去「點名系統」輸入！`); d.sound('open'); }, 1300);
      return;
    }
    const opt = reply.startsWith('t') ? TOPICS[to]?.[Number(reply.slice(1))] : chatOpts.get(reply);
    if (!opt) return;
    storyActions.sent(to, opt.text);
    storyActions.setReplies(to, []);
    chatOpts.clear();
    const text = resolveAnswer(opt.answer, chatCtx());
    typing.add(to);
    window.setTimeout(() => {
      typing.delete(to);
      storyActions.message(to, text);
      d.sound('open');
      if (opt.next) offerChat(to, opt.next);
    }, Math.min(2400, 800 + text.length * 30));
  };
  storyEvents.raceItem = (item) => {
    const boost = (f: number, t: number): boolean => {
      effect = { t, f };
      d.sound(f >= 1 ? 'coin' : 'close');
      return true;
    };
    if (item === 'energyDrink') return boost(2.0, 5);
    if (item === 'energyGel') return boost(1.45, 9);
    if (item === 'heavyShoes') return boost(0.6, 6);
    if (item === 'mysteryDrink') {
      return Math.random() < 0.55 ? boost(2.4, 4) : boost(0.55, 5);
    }
    if (item === 'bananaPeel') {
      if (!run || !run.started) { toast('🍌 香蕉皮要在路跑時丟才有用'); return false; }
      let n = 0;
      for (const r of run.runners) {
        const dx = r.g.position.x - (lastX ?? 0), dz = r.g.position.z - (lastZ ?? 0);
        if (Math.hypot(dx, dz) < 22) { r.slow = 6; n++; }
      }
      d.sound('close');
      toast(n ? `🍌 丟出香蕉皮！附近 ${n} 位跑者滑倒，慢了下來` : '🍌 丟出香蕉皮……但附近沒有人');
      return true;
    }
    return false;
  };
  storyEvents.raceSlot = (i) => {
    const item = raceSlots[i];
    if (!item || !run?.started) return;
    if (storyEvents.raceItem(item)) raceSlots = raceSlots.filter((_, k) => k !== i);
  };
  storyEvents.rollcallCode = (code) => {
    const step = currentStep();
    if (!on() || step?.cond.t !== 'phoneRollcall' || !rcCode || code !== rcCode) return false;
    rcCode = null;
    storyActions.setRollcall(null);
    storyActions.update((p) => ({ ...p, rollcalls: { ok: p.rollcalls.ok + 1, total: p.rollcalls.total + 1 } }));
    unlock('skip');
    window.setTimeout(advance, 900);
    return true;
  };

  // --- Per frame ------------------------------------------------------------------------------
  let lastArea: string | null = null;
  let lastX = 0, lastZ = 0;
  let tick = 0;
  const buildingNames = new Set(d.campus.buildings.map((b) => b.name).filter((n): n is string => !!n));
  /** Places that also count from around the building (the dorm's courtyard is where you spawn). */
  const NEAR: Record<string, number> = { 學生宿舍C: 45 };
  /** Footprints by name: hand-built buildings (管理二館…) are not reported by the area detector. */
  const rings = new Map<string, number[][]>();
  for (const b of d.campus.buildings) if (b.name) rings.set(b.name, [...(rings.get(b.name) ?? []), b.outer]);
  const inRing = (x: number, z: number, r: number[]): boolean => {
    let hit = false;
    for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) {
      const xi = r[i * 2]!, zi = r[i * 2 + 1]!, xj = r[j * 2]!, zj = r[j * 2 + 1]!;
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
    }
    return hit;
  };
  const sealed = new Set(d.campus.buildings.filter((b) => b.sealed && b.name).map((b) => b.name!)).add('觀雲閣'); // 觀雲閣 is an outside only: walking up to it is the visit
  const nearWalls = (f: StoryFrame, place: string, within: number): boolean =>
    (rings.get(place) ?? []).some((r) => {
      for (let i = 0, n = r.length / 2; i < n; i++) {
        const j = (i + 1) % n, ax = r[i * 2]!, az = r[i * 2 + 1]!, dx = r[j * 2]! - ax, dz = r[j * 2 + 1]! - az, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((f.x - ax) * dx + (f.z - az) * dz) / l2));
        if (Math.hypot(ax + dx * t - f.x, az + dz * t - f.z) < within) return true;
      }
      return false;
    });
  const inPlace = (f: StoryFrame, place: string): boolean => {
    if (f.area === place) return true;
    if (NEAR[place]) { const c = d.placeOf(place); return !!c && Math.hypot(c.x - f.x, c.z - f.z) < NEAR[place]!; }
    if (rings.get(place)?.some((r) => inRing(f.x, f.z, r))) return true;
    if (buildingNames.has(place)) return false;
    const p = d.placeOf(place);
    return !!p && Math.hypot(p.x - f.x, p.z - f.z) < 12;
  };

  let lastFrame: StoryFrame | null = null;
  const update = (dt: number, f: StoryFrame): void => {
    lastX = f.x; lastZ = f.z;
    lastFrame = f;
    if (!f.area) for (const [name, rs] of rings) if (rs.some((r) => inRing(f.x, f.z, r))) { f = { ...f, area: name }; break; }
    const now = performance.now() / 1000;
    beacons.update(now, f.x, f.z);
    cafeteria.update(dt, now, f.x, f.z);
    updateQueue(dt, f);
    wind.update(f.playing && !st().scene && f.modal === 'none' ? dt : 0, now, f.x, f.z, windSeat(f));
    npcs.update(dt, now, f.x, f.z);
    critters.update(dt, now, f.x, f.z);
    if (now - visualsAt > 0.5) {
      visualsAt = now;
      // Tour stops: walking in, or up to a closed (sealed) building's walls, counts as a visit.
      const tour = side('tour');
      if (f.playing && on() && tour?.state === 'active' && !st().scene) {
        const stop = TOUR_STOPS.find((n) => !tour.done.includes(n) && (inPlace(f, n) || (sealed.has(n) && nearWalls(f, n, 14))));
        if (stop) {
          const lines = TOUR_FACTS[stop];
          sideProgress('tour', stop);
          if (lines) { pendingScene = 'tourFact' as SceneId; open({ kind: 'dialog', id: 'tourFact', lines: lines.map((text) => ({ who: '導覽小雲', text })) }); }
        }
      }
      // 稱號「強者」: every achievement unlocked (after the last one's own scene and fanfare).
      if (f.playing && st().achievementsOn && !prog().flags.strong && !st().scene && !st().unlockQueue.length
        && Date.now() - (st().celebration?.at ?? 0) > 5000 && allAchieved(prog().achievements)) {
        setFlags({ strong: true });
        storyActions.celebrate(`獲得稱號「${STRONG_TITLE}」！`, '所有成就達成！現在可以按 F 出拳打人了');
        toast(`👊 你是${STRONG_TITLE}！按 F 出拳（快捷欄選空格時，左鍵也可以）`);
        d.sound('coin');
      }
      booths.setOpen(fairOpen());
      syncLunch();
      syncWind();
      lastNpcs = npcSpecs();
      // Story mode navigates by itself: once per step, toward its target (the race steers on its own).
      const cur = on() ? currentStep() : null;
      if (cur && f.playing && !st().scene && cur.id !== autoNavFor && cur.cond.t !== 'run' && cur.cond.t !== 'getUp' && cur.cond.t !== 'tutorial' && cur.cond.t !== 'phoneRollcall' && !f.lying) {
        const tgt = stepTarget(cur);
        autoNavFor = cur.id;
        const far = tgt && (Math.hypot(tgt.x - f.x, tgt.z - f.z) > 15 || Math.abs((tgt.y ?? 0) - f.y) > 2);
        if (tgt && far && (cur.room || tgt.y !== undefined || !inPlace(f, cur.place))) d.navigate(tgt.x, tgt.z, navName(cur), true, false, tgt.y);
      }
      const list = beaconList(f);
      beacons.set(awakeView.on || gameStore.getState().sport ? [] : list); // not in front of the net or the goal while you play
      storyActions.setPins(list.filter((b) => b.key !== 'nav' && b.key !== 'card'));
      npcs.set(lastNpcs);
      lastCritters = critterSpecs();
      critters.set(lastCritters);
      const ph = side('photo');
      // A closed building counts from outside, at its walls (or the 施工圍籬 round them).
      const spot = f.area && PHOTO_SPOTS.includes(f.area) ? f.area : PHOTO_SPOTS.find((n) => sealed.has(n) && nearWalls(f, n, 14));
      storyActions.setLive({ photoSpot: spot && !(ph?.done.includes(spot)) && ph?.state !== 'done' ? spot : null });
    }
    // 換天轉場: into bed behind closed eyes (they open once you lie there; no bed in time: see below).
    if (st().scene?.kind === 'night' && wakeFor > 0) wakeFor = d.putInBed(DORM) ? 0 : Math.max(0.01, wakeFor - dt);
    if (!f.playing) return;
    // Area changes: explorer, tour, lost card delivery.
    if (f.area !== lastArea) {
      lastArea = f.area;
      if (f.area && buildingNames.has(f.area) && !prog().visited.includes(f.area)) {
        storyActions.update((p) => ({ ...p, visited: [...p.visited, f.area!] }));
      }
      if (on() && prog().visited.length >= EXPLORER_NEED) unlock('explorer'); // saves from when it asked for more get it too
      if (f.area === '大門') startSide('tour');

    }
    // Lost card: appears once per session, picked up by walking over it.
    if (on() && !side('lostFound') && !cardAt && Math.random() < dt / 90) placeCard(f.x, f.z);
    if (cardAt) {
      cardMesh.rotation.y += dt * 2;
      cardMesh.position.y = cardY + 0.25 + Math.sin(performance.now() / 300) * 0.06;
      if (Math.hypot(cardAt.x - f.x, cardAt.z - f.z) < 1.6) {
        d.scene.remove(cardMesh);
        cardAt = null;
        if (actions.giveItem('lostCard')) startSide('lostFound');
      }
    }

    const step = on() ? currentStep() : null;
    // Waking up: lying in the dorm bed (once its interior has streamed in), then getting up.
    if (wakeFor > 0) {
      wakeFor -= dt;
      if (d.putInBed(DORM)) wakeFor = 0; // the next frame reports lying
      else if (wakeFor <= 0 && step?.cond.t === 'getUp') advance(); // no bed to wake up in: just carry on
    }
    if (step?.cond.t === 'getUp') {
      if (!wakeTried) { wakeTried = true; wakeFor = 20; } // loaded a save on this step: back into bed
      // Day 1 opens as a visual novel once you are lying in bed; it gets you up when it ends.
      if (step.id === '1-1' && !wakeVnDone) {
        if (f.lying && !st().scene) {
          wakeVnT += dt;
          if (wakeVnT > 1.2) { wakeVnDone = true; d.sound('buzz'); open({ kind: 'vn', id: 'wakeVn', lines: WAKE_VN }); }
        }
      } else if (f.lying) wasLying = true;
      else if (wasLying && wakeFor <= 0) { wasLying = false; advance(); }
    }
    // Sleep: only lying in your own bed (C3214) — a moment after you lie down, the night passes.
    // 4-2 with enough booths played: ask, once per booth, while you are at the fair.
    if (fairEnough(step) && !prog().flags.fairStay && !st().scene && !endingDay && Math.abs(f.y - B1_FLOOR) < 2 && Math.hypot(FAIR_CENTRE.x - f.x, FAIR_CENTRE.z - f.z) < 30) {
      fairAsk -= dt;
      if (fairAsk <= 0) { fairAsk = 1.8; open({ kind: 'fairDone', n: prog().flags.clubs!.length }); }
    }
    if (step && (step.cond.t === 'sleep' || fairEnough(step)) && !st().scene && !endingDay) {
      const mine = f.bed && f.bed.room === MY_ROOM.label && f.bed.building.startsWith(DORM);
      if (mine) {
        sleepT += dt;
        if (sleepT > 1.2 && !sleeping) {
          sleeping = true;
          const until = step.cond.t === 'sleep' ? step.cond.until : 'nextDay';
          const p = prog();
          if (until === 'nextDay') open({ kind: 'night', from: p.day, say: '忙了一整天，晚安…' });
          else {
            toast('😴 Zzz…');
            d.fade(() => { d.setClock(dayStart(p.day, until)); sleeping = false; advance(); });
          }
        }
      } else {
        if (f.bed && !bedNag) { bedNag = true; toast(`這不是你的床！你的寢室是 ${MY_ROOM.number}（${MY_ROOM.label}）`); }
        if (!f.bed) bedNag = false;
        sleepT = 0;
      }
    }
    // Roll call: be in your seat in the classroom (MA214) before the time is up.
    if (step?.cond.t === 'class' && !st().scene) {
      if (cls.phase === 'idle') {
        // Loaded a save made after the time ran out: still late.
        cls = { phase: prog().flags.late ? 'late' : 'timed', t: prog().flags.classLeft ?? CLASS_LIMIT, limit: CLASS_LIMIT };
        if (cls.phase === 'timed') toast(`老師在點名了！${cls.t < CLASS_LIMIT ? `剩 ${Math.floor(cls.t / 60)} 分 ${Math.floor(cls.t % 60)} 秒，快` : `${CLASS_LIMIT / 60} 分鐘內`}到 ${step.room ?? step.place} 坐下`);
      } else if (cls.phase === 'timed' || cls.phase === 'late') {
        const late = cls.phase === 'late';
        if (!late) {
          cls.t -= dt;
          // Saved as it runs: leaving and coming back does not wind the clock back up.
          const left = Math.max(5, Math.ceil(cls.t / 5) * 5);
          if (left < CLASS_LIMIT && left !== prog().flags.classLeft) setFlags({ classLeft: left });
        }
        if (!floorHint && step.room && inPlace(f, step.place) && f.y < 2) {
          floorHint = true;
          toast(`📍 上課教室是 ${step.room}，在 2 樓！搭電梯或走樓梯上 2F`);
        }
        const here = f.seatedIn === step.place;
        if (here && step.room && f.seatedRoom !== step.room) {
          if (!wrongRoomToast) { wrongRoomToast = true; toast(`這裡不是 ${step.room}！到管理一館 2F 的 ${step.room} 教室`); }
        } else if (here) {
          // In the right room: the professor calls the roll, raise your hand when it is your number.
          cls.phase = 'done';
          if (late) open({ kind: 'vn', id: 'makeupVn', lines: MAKEUP_VN }); // then the roll call, for you alone
          else {
            pendingScene = 'rollcall';
            open({ kind: 'rollcall', advanced: false, sudden: false });
          }
        }
        if (cls.phase === 'timed' && cls.t <= 0) {
          // Too late (使用者 2026-12-23): the class is not lost, the roll call is made up once you sit in it.
          cls.phase = 'late';
          setFlags({ late: true, wasLate: true });
          open({ kind: 'vn', id: 'lateVn', lines: LATE_VN });
        }
      }
    }
    // 新手教學: walk, run, jump, phone (open, close), bag — each checked off as you do it.
    if (step?.cond.t === 'tutorial') {
      // It happens in the courtyard outside the dorm's front door: taken there from anywhere else (the
      // room upstairs, a save, the map), and the gates and the front door stay shut until it is done.
      const away = !!d.dormDoor && (Math.abs(f.y) > 2 || !inRing(f.x, f.z, TUT_YARD));
      if (tutMoving) { /* fading to the courtyard */ }
      else if (away) {
        tutMoving = true;
        d.goOutsideDorm(() => { tutMoving = false; });
      } else {
        if (!tut) {
          tut = { i: Math.min(prog().flags.tut ?? 0, TUTORIAL.length - 1), x: f.x, z: f.z, walked: 0, ran: 0, jumps: f.jumps, hold: 0 };
          if (!isTouchDevice()) toast('📍 先在宿舍門口完成新手教學'); // phones: the quest card says it already
        }
        // Not back in through the lobby door either.
        if (d.dormDoor) {
          const o = d.dormDoor, depth = (f.x - o.x) * o.outX + (f.z - o.z) * o.outZ;
          if (depth < 0.3) { d.shove(o.outX * (0.3 - depth), o.outZ * (0.3 - depth)); refuseLeave(); }
        }
        tutWarned -= dt;
      }
    }
    if (step?.cond.t === 'tutorial' && tut && !tutMoving) {
      tut.walked += Math.min(1, Math.hypot(f.x - tut.x, f.z - tut.z)); // distance walked, any direction
      tut.x = f.x; tut.z = f.z;
      if (tut.hold > 0) {
        tut.hold -= dt;
        if (tut.hold <= 0) {
          tut.i++;
          tut.jumps = f.jumps; // a jump made earlier does not count for the jump step
          if (tut.i >= TUTORIAL.length) {
            // The step is over (and saved) before the scene: leaving during it does not bring the tutorial back.
            toast('🎉 新手教學完成！');
            advance(true);
            open({ kind: 'vn', id: 'tutorialDoneVn', lines: [...TUTORIAL_DONE_VN, ...BIKE_VN] }); // the clock waits
          } else {
            setFlags({ tut: tut.i });
            storyActions.setLive({ tutorial: { i: tut.i, done: false } });
          }
        }
      } else {
        const kind = TUTORIAL[tut.i]?.id;
        if (kind === 'run' && f.sprinting) tut.ran += dt;
        const done = kind === 'walk' ? tut.walked > 4
          : kind === 'run' ? tut.ran > 1.5
          : kind === 'jump' ? f.jumps > tut.jumps
          : kind === 'phone' ? f.modal === 'phone'
          : kind === 'close' ? f.modal !== 'phone'
          : f.modal === 'inventory';
        if (done) { tut.hold = 0.9; d.sound('coin'); }
        storyActions.setLive({ tutorial: { i: tut.i, done } });
      }
    }
    // 翹課: only from the 撐住別睡 game (使用者 2026-12-23；before it starts you stay in your seat, see seatLock), crouched. Moving fills the professor's
    // attention; out of the room unseen = skipped (the lecture step is over); seen = back to the seat.
    if (step?.cond.t === 'scene' && step.room && !st().scene) {
      const seated = f.seatedIn === step.place && f.seatedRoom === step.room;
      if (slipping && !seated && !sneak) {
        sneak = { risk: 0, x: f.x, z: f.z, caught: false };
        toast('🤫 偷偷溜出教室…只能蹲著走，別被郭教授發現！');
      }
      slipping = false;
      if (sneak && seated) { sneak = null; storyActions.setLive({ sneak: null }); }
      if (sneak && !sneak.caught) {
        const moved = Math.hypot(f.x - sneak.x, f.z - sneak.z);
        sneak.x = f.x; sneak.z = f.z;
        const inRoom = d.roomAt(f.x, f.y, f.z) === step.room;
        if (!inRoom) {
          // Out the door unseen.
          sneak = null;
          storyActions.setLive({ sneak: null, lecture: null });
          unlock('skip');
          setFlags({ skipped: (prog().flags.skipped ?? 0) + 1 });
          open({ kind: 'vn', id: 'skipVn', lines: [
            { who: '你', text: '（呼……成功溜出來了！）' },
            { who: '', text: `就這樣翹掉了${PROFESSOR}的${COURSE}。` },
            { who: '你', text: '下次點名會不會被抓到啊……算了，先去吃飯！' },
          ] });
        } else {
          // Each second moving: a chance the professor looks up. Standing still in the aisle is safer.
          sneak.risk = Math.min(1, sneak.risk + dt * (moved > 0.005 ? 0.11 : 0.025));
          if (Math.random() < dt * sneak.risk * 0.9) {
            sneak.caught = true;
            setFlags({ badRecord: (prog().flags.badRecord ?? 0) + 1 });
            open({ kind: 'vn', id: 'caughtVn', lines: [
              { who: PROFESSOR, text: '那位蹲在走道上的同學，你要去哪裡？', shake: true },
              { who: '你', text: '呃……我、我在找我的筆……' },
              { who: PROFESSOR, text: '回座位坐好。上課不要亂跑。' },
            ] });
          }
          storyActions.setLive({ sneak: { risk: sneak.risk } });
        }
      }
    }
    // 上課中: seated in the classroom the lecture runs (subtitles, the bell); drowsiness comes later.
    const inClass = (step?.cond.t === 'scene' || step?.cond.t === 'class') && f.seatedIn === step.place && (!step.room || f.seatedRoom === step.room);
    if (inClass && step?.cond.t === 'scene') {
      if (!bellRung) { bellRung = true; d.sound('bell'); }
      lectureT += dt;
      storyActions.setLive({ lecture: { line: Math.floor(lectureT / LECTURE_LINE) % LECTURE.length, t: Math.floor(lectureT), total: LECTURE_INTRO } });
    } else if (st().live.lecture && !st().scene) storyActions.setLive({ lecture: null });
    // A scene that starts by itself: the stay-awake game once the lecture has been going a while.
    if (step?.cond.t === 'scene' && !st().scene && inClass && lectureT >= LECTURE_INTRO) playScene(step.cond.scene);
    // Digital roll call: the code lives in the chat with your friend.
    if (step?.cond.t === 'phoneRollcall' && !rcCode) {
      rcCode = String(1000 + Math.floor(Math.random() * 9000));
      storyActions.setRollcall({ course: '下午的通識課' });
      storyActions.setReplies(FRIEND, [{ id: 'askCode', text: '下午點名碼多少？拜託 🙏' }]);
    }
    // Enter.
    if (step?.cond.t === 'enter' && inPlace(f, step.place)) advance();
    // Pick up: the item lies in the room (or place); walk over it.
    if (step?.cond.t === 'pickup') {
      if (!pickupAt) {
        const p = d.placeOf(step.room ?? step.place);
        if (p) {
          const y = d.groundAt(p.x, p.z);
          pickupAt = { x: p.x, y, z: p.z };
          pickupMesh.position.set(p.x, y + 0.35, p.z);
          d.scene.add(pickupMesh);
        }
      }
      if (pickupAt) {
        pickupMesh.rotation.y += dt * 2;
        pickupMesh.position.y = pickupAt.y + 0.35 + Math.sin(performance.now() / 300) * 0.05;
        if (Math.hypot(pickupAt.x - f.x, pickupAt.z - f.z) < 1.4 && Math.abs(pickupAt.y - f.y) < 1.5) {
          const item = step.cond.item;
          if (actions.giveItem(item)) {
            pickupMesh.removeFromParent();
            pickupAt = null;
            toast(`拿到了「${ITEMS[item].name}」！`);
            advance();
          } else if (tick % 120 === 0) toast('背包滿了，先整理一下');
        }
      }
    }
    // Race.
    // Not while 「集合完成」 is still being read out: the countdown ran, and then the clock, behind the dialogue.
    if (step?.cond.t !== 'run') runWait = 0;
    else if (!run) runWait = st().scene || st().unlockQueue.length ? 0 : runWait + dt;
    if (step?.cond.t === 'run' && !endingDay && (run || runWait > 0.8)) {
      if (!run) {
        // From the 操場 assembly to the start line.
        const s0 = d.placeOf('路跑起點');
        if (s0 && Math.hypot(s0.x - f.x, s0.z - f.z) > 12 && !f.riding) {
          toast('🏃 集合完畢！大家移動到起跑線（游泳館旁）');
          d.fade(() => d.teleportTo(s0.x, s0.z));
        }
        startRun();
      }
      if (run && run.started) {
        run.t += dt;
        // Speed pads: run over one for a few seconds of boost.
        run.boost = Math.max(0, run.boost - dt);
        for (const p of run.pads) {
          p.cool = Math.max(0, p.cool - dt);
          if (p.cool <= 0 && Math.hypot(p.x - f.x, p.z - f.z) < 1.8) {
            p.cool = 6;
            run.boost = 3.5;
            d.sound('coin'); // the rest is on the picture: `rush`
          }
        }
        // ? boxes: a random 路跑道具 into your bag.
        for (const b of run.boxes) {
          b.cool = Math.max(0, b.cool - dt);
          b.m.visible = b.cool <= 0;
          b.m.rotation.y += dt * 1.8;
          if (b.cool <= 0 && Math.hypot(b.x - f.x, b.z - f.z) < 1.4) {
            b.cool = 12;
            const r = Math.random();
            const item: ItemId = r < 0.3 ? 'energyDrink' : r < 0.52 ? 'energyGel' : r < 0.72 ? 'bananaPeel' : r < 0.9 ? 'mysteryDrink' : 'heavyShoes';
            if (raceSlots.length < 2) { raceSlots = [...raceSlots, item]; d.sound('coin'); successFx(`${ITEMS[item].icon} ${ITEMS[item].name}`, { color: FX.goal, calm: true }); toast(`🎁 拿到${ITEMS[item].icon} ${ITEMS[item].name}！按 ${raceSlots.length}（或左鍵用第 1 格）使用`); }
            else toast('🎒 兩格道具都滿了，先用掉一個');
          }
        }
        // Race day: everyone runs faster (×1.3), a speed pad doubles it.
        speedFactor = run.boost > 0 ? 2.1 : 1.3;
        // Barricades: you cannot run through them.
        const lift = f.y - d.groundAt(f.x, f.z);
        for (const bl of run.blocks) {
          if (lift > 0.45) break; // in the air: over the hurdle
          const dx = f.x - bl.x, dz = f.z - bl.z;
          const a = dx * bl.ux + dz * bl.uz, b = -dx * bl.uz + dz * bl.ux;
          const r = 0.45;
          if (Math.abs(a) < bl.hd + r && Math.abs(b) < bl.hw + r) {
            const pushA = (Math.sign(a) || -1) * (bl.hd + r) - a, pushB = (Math.sign(b) || 1) * (bl.hw + r) - b;
            if (Math.abs(pushA) <= Math.abs(pushB)) d.shove(bl.ux * pushA, bl.uz * pushA);
            else d.shove(-bl.uz * pushB, bl.ux * pushB);
          }
        }
        placeRunners(dt);
        padTex.offset.y = (padTex.offset.y - dt * 1.6) % 1;
        // Standings: where you are along the course against every runner.
        run.ps = Math.max(run.ps - 5, courseS(run, f.x, f.z));
        const place = placeNow(run);
        const lap = `檢查點 ${run.next}/${run.points.length}`;
        if (!raceLive || raceLive.place !== place || raceLive.slots !== raceSlots || raceLive.lap !== lap) {
          raceLive = { place, field: run.runners.length + 1, slots: raceSlots, lap };
          storyActions.setLive({ race: raceLive });
        }
        // The course is fenced off: step past the cones and you are put back on it.
        const near = nearestOnCourse(run.path, f.x, f.z);
        if (near.d > COURSE_HALF) {
          const k = (near.d - COURSE_HALF + 0.3) / near.d;
          d.shove((near.x - f.x) * k, (near.z - f.z) * k);
          run.outWarned -= dt;
          if (run.outWarned <= 0) { run.outWarned = 3; toast('🚧 路跑路線外禁止進入！沿著三角錐內跑'); }
        }
        const p = run.points[run.next];
        if (p && Math.hypot(p.x - f.x, p.z - f.z) < 9) {
          if (f.riding) {
            if (tick % 40 === 0) toast('🚩 工作人員：騎腳踏車不算喔！下車用跑的');
          } else {
            markers[run.next]?.removeFromParent();
            run.next++;
            const n = run.points[run.next];
            if (n) {
              markNext(run.next);
              successFx(`檢查點 ${run.next}/${run.points.length}`, { color: FX.score });
              toast(`🚩 ${RACE_ROUTE[run.next]?.name ?? '檢查點'}（${run.next}/${run.points.length}）`);
              d.sound('coin');
              d.navigate(n.x, n.z, RACE_ROUTE[run.next + 1]?.name ?? `檢查點 ${run.next + 1}`, true, true);
            } else {
              const t = run.t;
              const target = runTarget();
              const place = 1 + run.runners.filter((o) => o.s >= run!.length - 1).length;
              const prize = place === 1 ? 500 : place === 2 ? 300 : place === 3 ? 150 : 0;
              if (prize) actions.addCoins(prize);
              // The result: your time, place, prize and whether you beat the 路跑之神 target.
              const mmss = (q: number): string => `${Math.floor(q / 60)} 分 ${String(Math.floor(q % 60)).padStart(2, '0')} 秒`; // whole seconds, never 「60 秒」
              window.setTimeout(() => storyActions.celebrate(`路跑完賽！成績 ${mmss(t)}`,
                `第 ${place} 名・${prize ? `獎金 NT$\u00a0${prize}` : '前三名才有獎金'}・${t <= target ? '達成路跑之神目標！' : `目標 ${mmss(target)}`}`), 900);
              setFlags({ runTime: Math.round(t) });
              unlock('run2020');
              if (t <= target) unlock('runGod');
              clearRun();
              speedFactor = 1;
              successFx('完賽！', { color: FX.goal, big: true });
              endDayInBed('累死了，回宿舍睡到隔天早上…', 4500);
              toast(`🏅 完賽！時間 ${mmss(t)}（目標 ${mmss(target)}）`);
            }
          }
        }
      }
    }
    // Speed items: ×effect on top of whatever pace the race gives (or walking pace).
    if (effect.t > 0) effect.t = Math.max(0, effect.t - dt);
    speedFactor = (run && run.started ? (run.boost > 0 ? 2.1 : 1.3) : 1) * (effect.t > 0 ? effect.f : 1);
    tick++;

    // Tracker: distance and direction to the objective.
    // The race: along the course, not straight across to the checkpoint.
    const aim = step?.cond.t === 'run' ? raceAim(f.x, f.z) : null;
    const target = step ? aim ?? stepTarget(step) : null;
    if (target) {
      const dx = target.x - f.x, dz = target.z - f.z;
      const dist = aim ? aim.left : Math.hypot(dx, dz);
      const view = Math.atan2(-Math.sin(f.viewYaw), -Math.cos(f.viewYaw));
      const rel = Math.atan2(dx, dz) - view;
      const idx = ((Math.round(-rel / (Math.PI / 4)) % 8) + 8) % 8;
      const classTimer = cls.phase === 'timed' && step!.cond.t === 'class';
      // The race clock: a stopwatch at the top centre (how long you have run), the bar the checkpoints passed.
      if (run && run.started) {
        topTimer.set({ label: '校園路跑', left: run.t, total: 0, up: true, progress: run.next / run.points.length, where: `檢查點 ${run.next + 1}/${run.points.length}` });
      }
      const timer = null;
      storyActions.setLive({
        distance: step!.cond.t === 'tutorial' ? 0 : step!.cond.t !== 'run' && !prog().flags.fairStay && inPlace(f, step!.place) && (step!.cond.t !== 'talk' || closeTo(step!.cond.scene, f)) ? 0 : Math.round(dist),
        bearing: idx,
        timer,
        countdown: classTimer ? cdOf(Math.max(0, Math.ceil(cls.t)), cls.limit, `${step!.place} ${step!.room ?? ''}`.trim()) : null,
        stamina: null,
        note: null,
        place: run && step!.cond.t === 'run' ? `檢查點 ${run.next + 1}/${run.points.length}`
          : step!.cond.t === 'talk' && step!.cond.scene !== 'mixer' && !choosing(step!) && npcsFor(step!.cond.scene)[0] ? npcsFor(step!.cond.scene)[0]!.name : prog().flags.fairStay ? navName(step!) : step!.place,
      });
    } else {
      storyActions.setLive({ distance: null, bearing: null, timer: null, countdown: null, stamina: null, note: null, place: null });
    }
  };

  /** At the 萊爾富 counter (in front of it, on the ground floor). */
  const atCounter = (f: StoryFrame): boolean => !!d.hilife && Math.abs(f.y-d.hilife.counter.y)<1.4 && Math.hypot(d.hilife.counter.x - f.x, d.hilife.counter.z - f.z) < 2.2;
  const lostFoundReady = (f: StoryFrame): boolean =>
    on() && side('lostFound')?.state === 'active' && actions.hasItem('lostCard') && closeTo('lostFound', f);
  const prompt = (f: StoryFrame): string | null => {
    const step = on() ? currentStep() : null;
    const mine = cafeteria.mine;
    if (mine) return cafeteria.atCounter || st().scene ? null : !mine.free || mine.ahead === 0 ? '快輪到你了…' : `按 E 離開隊伍（前面還有 ${mine.ahead} 人）`;
    const line = Math.abs(f.y) < 1 ? cafeteria.lineNear(f.x, f.z) : null;
    if (line) return line === 'monkey' && prog().flags.lunchQueue ? '按 E 和室友一起排隊' : '按 E 排隊買餐';
    if (lostFoundReady(f)) return '按 E 把撿到的學生證交出去';
    if (wind.playing) return null;
    if (step && inPlace(f, step.place)) {
      if (step.cond.t === 'talk' && step.cond.scene === 'mixer' && prog().flags.windDone && closeTo('mixer', f)) return `按 E 和${MIXER[mixerPartner(f)!]!.name}一對一聊天`;
      if (step.cond.t === 'talk' && !prog().flags.lunchQueue && closeTo(step.cond.scene, f)) return step.cond.prompt;

      if (step.cond.t === 'quiz') return step.room && d.roomAt(f.x, f.y, f.z) !== step.room ? `考場在 ${step.room}，進教室再按 E` : '按 E 入座開始小考';
    }
    const free = freeSpot(f);
    if (free) return free.prompt;
    if (atCounter(f)) return '按 E 逛萊爾富';
    return null;
  };

  const nearestOf = (list: readonly NpcSpec[], f: StoryFrame): NpcSpec | null => {
    let best: NpcSpec | null = null, bd = Infinity;
    for (const n of list) { const q = Math.hypot(n.x - f.x, n.z - f.z); if (q < bd) { bd = q; best = n; } }
    return best;
  };
  const talkSpot = (f: StoryFrame): { x: number; z: number } | null => {
    if (wind.playing || cafeteria.mine || (Math.abs(f.y) < 1 && cafeteria.lineNear(f.x, f.z))) return null;
    const step = on() ? currentStep() : null;
    if (step?.cond.t === 'talk' && SCENE_NPCS[step.cond.scene] && inPlace(f, step.place) && !prog().flags.lunchQueue && closeTo(step.cond.scene, f)) {
      const n = nearestOf(npcsFor(step.cond.scene), f);
      if (n) return Math.abs((n.y ?? 0) - f.y) < 1.5 ? n : null;
    }
    if (lostFoundReady(f)) return nearestOf(npcsFor('lostFound'), f);
    return freeSpot(f) ?? (atCounter(f) ? d.hilife!.counter : null);
  };

  const interact = (f: StoryFrame): 'done' | 'hilife' | null => {
    if (wind.playing) return 'done';
    const step = on() ? currentStep() : null;
    const mine = cafeteria.mine;
    if (mine) {
      if (mine.free && mine.ahead > 0) { cafeteria.leave(); d.sound('close'); }
      return 'done';
    }
    const line = Math.abs(f.y) < 1 ? cafeteria.lineNear(f.x, f.z) : null;
    if (line) { queueUp(line); return 'done'; }
    if (lostFoundReady(f)) { playScene('lostFound'); return 'done'; }
    if (step && inPlace(f, step.place)) {
      if (step.cond.t === 'talk' && !prog().flags.lunchQueue && closeTo(step.cond.scene, f)) {
        playScene(step.cond.scene);
        return 'done';
      }
      if (step.cond.t === 'quiz' && (!step.room || d.roomAt(f.x, f.y, f.z) === step.room)) { pendingScene = 'quiz'; open({ kind: 'exam' }); return 'done'; }

    }
    const free = freeSpot(f);
    if (free) { playFree(free.id); return 'done'; }
    if (atCounter(f)) return 'hilife';
    return null;
  };

  if (import.meta.env.DEV) (window as unknown as { __story: unknown }).__story = () => ({ cls, run, pendingScene, tut, lectureT, step: currentStep()?.id, frame: lastFrame && { ...lastFrame }, card: cardAt });
  if (import.meta.env.DEV) (window as unknown as { __wind: unknown }).__wind = () => wind.taken();
  if (import.meta.env.DEV) (window as unknown as { __storyEvents: unknown }).__storyEvents = storyEvents;
  if (import.meta.env.DEV) (window as unknown as { __spawnCard: unknown }).__spawnCard = () => { if (!cardAt) placeCard(lastX, lastZ); return cardAt; };
  return {
    update,
    prompt,
    talkSpot,
    interact,
    get speedFactor() { return speedFactor; },
    /** The five real minutes to the roll call are half an hour of the morning, not five hours (the class was at one in the afternoon). */
    get clockRate() {
      const step = on() ? currentStep() : null;
      if (!step) return 1;
      // Held at the step's own hour: a slow walk round the campus made it lunch at midnight.
      if (gameStore.getState().gameMinutes >= dayStart(prog().day, step.until ?? DAY_END)) return 0;
      return step.cond.t === 'class' ? 0.1 : 1;
    },
    get rush() {
      const f = speedFactor / (run?.started ? 1.3 : 1);
      return f > 1.05 ? Math.min(1, (f - 1) / 0.6) : f < 0.95 ? -1 : 0;
    },
    /**
     * Day 1 遲到危機: only the class's own room may be entered (its doors open); any other classroom
     * door in the 管理學院 stays shut with a reminder. Returns the refusal, or null when allowed.
     */
    openWardrobe() {
      if (on() && prog().day < 2) { toast('衣櫃裡還空空的…（Day 2 開放換裝）'); return; }
      if (st().scene) return;
      if (currentStep()?.cond.t === 'outfit') playScene('wardrobe');
      else open({ kind: 'wardrobe' });
    },
    seatLock() {
      if (st().scene) return '';
      const held = wind.seatLock();
      if (held !== null) return held;
      const step = on() ? currentStep() : null;
      const f = lastFrame;
      if (!step || !f) return null;
      if (step.id === '1-1' && !wakeVnDone) return '';
      if (step.cond.t === 'scene' && step.room && f.seatedIn === step.place && f.seatedRoom === step.room) return '上課中，先坐好聽課';
      return null;
    },
    refuseLeave,
    courseTo(x, z) {
      const step = on() ? currentStep() : null, t = step?.course ? stepTarget(step) : null;
      return t && Math.hypot(t.x - x, t.z - z) < 40 ? step!.course! : null;
    },
    get strong() { return !!prog().flags.strong; },
    punch: (x, y, z, dx, dz, reach) => npcs.punch(x, y, z, dx, dz, reach),
    raceLeg(x, z) {
      const p = run?.points[run.next];
      return p && Math.hypot(p.x - x, p.z - z) < 1 ? run!.legs[run!.next] ?? null : null;
    },
    raceAim,
    get confined() { return on() && currentStep()?.cond.t === 'tutorial'; },
    get forceCrouch() { return sneak !== null; },
    get mustQueue() { return cafeteria.lunch; },
    queueLead: (x, z) => wind.lead(x, z) ?? cafeteria.lead(x, z),
    seatTaken: (x, z) => cafeteria.taken(x, z),
    get racing() { return on() && currentStep()?.cond.t === 'run'; },
    roomGate(building: string, room: string | undefined): string | null {
      const step = currentStep();
      if (!st().enabled || prog().day !== 1 || !step?.room || (step.cond.t !== 'class' && step.cond.t !== 'scene')) return null;
      if (building !== 'ma' && building !== 'mb') return null;
      if (!room || room === step.room || (room === LEAVE_ROOM && mayLeave(playerName()))) return null;
      return `🚫 ${prog().flags.late ? '已經遲到了' : '快遲到了'}，別亂跑！要上課的教室是 ${step.room}（管理一館 2 樓）`;
    },
    booths: booths.root,
    clickBooth(id) {
      const f = lastFrame;
      if (!fairOpen() || !f || st().scene || gameStore.getState().modal !== 'none') return;
      const sp = BOOTH_SPOTS.find((b) => b.id === id)!;
      if (Math.hypot(sp.centre.x - f.x, sp.centre.z - f.z) > 5 || Math.abs(sp.y - f.y) > 1.5) { toast('走近一點再點攤位'); return; }
      playBooth(id);
    },
    guide() {
      const step = currentStep();
      if (!step) { toast('目前沒有主線任務'); return; }
      if (step.cond.t === 'tutorial') { toast('📍 就在這裡：照著畫面下方的提示做'); return; }
      const t = run && step.cond.t === 'run' ? run.points[run.next] : stepTarget(step);
      if (t) d.navigate(t.x, t.z, navName(step), false, !!run && step.cond.t === 'run', (t as { y?: number }).y);
    },
    resume() {
      storyActions.openScene(null);
      autoNavFor = null;
      serving = false;
      resetTransient();
      if (cardAt) { d.scene.remove(cardMesh); cardAt = null; }
    },
    restart() {
      storyActions.reset();
      storyActions.resetPhone();
      autoNavFor = null;
      resetTransient();
      if (cardAt) { d.scene.remove(cardMesh); cardAt = null; }
      begin();
    },
    jump(day, step) {
      autoNavFor = null;
      serving = false;
      storyActions.update((p) => ({ ...p, day, step, flags: { ...p.flags, late: undefined, classLeft: undefined, tut: undefined, lunchQueue: undefined, windDone: undefined, fairStay: undefined, mixerAff: undefined } }));
      storyActions.openScene(null);
      begin();
    },
    completeStep() {
      const step = currentStep();
      if (!step) return;
      advance();
    },
    dispose() {
      beacons.dispose();
      booths.dispose();
      npcs.dispose();
      cafeteria.dispose();
      wind.dispose();
      critters.dispose();
      pickupMesh.removeFromParent();
      pickupModel.dispose();
      clearRun();
      d.scene.remove(cardMesh);
      for (const k of Object.keys(storyEvents) as (keyof typeof storyEvents)[]) (storyEvents as Record<string, unknown>)[k] = () => undefined;
    },
  };
}

