import type { TraitId } from '../story/windGame';
import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import { ACHIEVEMENTS, DAYS, SIDE_QUESTS, type ClubId, type VnLine } from '../story/storyData';
import type { ItemId } from './items';
import { notifySaveChanged } from './saveGame';

/**
 * Story progress (main line, side quests, achievements) and the story UI state.
 * Progress is saved in this browser and mirrored to the account with the rest of the save
 * (net/cloudSave.ts); the on/off switches are per browser (管理員模式).
 */
export interface SideState {
  state: 'active' | 'done';
  /** Count towards `total`, or a list of what has been done (tour stops, photo spots, stalls). */
  done: string[];
}

export interface StoryProgress {
  v: 1;
  /** 1-based; DAYS.length + 1 = the week is over (free play). */
  day: number;
  step: number;
  /** Last three digits of the student number (roll call). */
  studentNo: string;
  rollcalls: { ok: number; total: number };
  flags: {
    skipped?: number;
    absent?: number;
    /** Late for the class of the current step: the roll call is over and waits to be made up. */
    late?: boolean;
    /** Was late for a roll call at some point (kept: the professor mentions it on graduation day). */
    wasLate?: boolean;
    /** Seconds left to reach the class of the current step (kept every few seconds). */
    classLeft?: number;
    /** 新手教學: tasks done so far (current step only). */
    tut?: number;
    cheated?: boolean;
    caught?: boolean;
    quizScore?: number;
    mixer?: number;
    /** 聯誼 one on one: each person's final 好感度 (by MIXER key). */
    mixerAff?: Record<string, number>;
    /** People you swapped contacts with (chat app contacts). */
    friends?: string[];
    badRecord?: number;
    runTime?: number;
    /** Who paid for the Day 1 lunch. */
    lunchPayer?: 'me' | 'kai' | 'fat';
    /** Day 1 lunch: 猜拳 is over, you are queueing for the food with the roommates (current step only). */
    lunchQueue?: boolean;
    /** 聯誼: the 大風吹 game is over, the one-on-one chats are open (current step only). */
    windDone?: boolean;
    /** 4-2: enough booths played and you chose to play on (current step only). */
    fairStay?: boolean;
    drumLevel?: number;
    danceBest?: number;
    /** 社團博覽會 booths whose game you have played. */
    clubs?: string[];
    /** Best score and stars at each booth game. */
    clubBest?: Record<string, { score: number; stars: number }>;
    /** Holds the 稱號「強者」 (all achievements): kept once earned. */
    strong?: boolean;
    /** Times the hidden 休學 ending was reached. */
    left?: number;
    /** Bike metres ridden since the last hit. */
    safeMetres?: number;
  };
  side: Record<string, SideState>;
  /** Achievement id → unlock time (ms). */
  achievements: Record<string, number>;
  /** Buildings walked into. */
  visited: string[];
  /** Wardrobe: what is worn on each of the six parts (item id; accessories: several, joined by commas), absent = nothing there. */
  outfit?: Partial<Record<OutfitPart, string>>;
}

export type OutfitPart = 'hat' | 'shirt' | 'accessory' | 'pants' | 'socks' | 'shoes';

export interface ChatMsg { me: boolean; text: string }
/** The phone's story side: chat threads, quick replies, the newest notification, the roll call app. */
export interface PhoneState {
  threads: Record<string, ChatMsg[]>;
  /** Quick replies the player can send in each thread. */
  replies: Record<string, { id: string; text: string }[]>;
  unread: Record<string, number>;
  note: { from: string; text: string; at: number } | null;
  /** A digital roll call open in the 點名系統 app. */
  rollcall: { course: string } | null;
  /** The thread the phone opens on when it pops up by itself. */
  focus: string | null;
}

export type StoryScene =
  | { kind: 'dialog'; id: string; lines: { who: string; text: string }[] }
  | { kind: 'rollcall'; advanced: boolean; sudden: boolean; makeup?: boolean }
  | { kind: 'quiz' }
  | { kind: 'mixer'; who: number }
  /** 聯誼大風吹 (story/windGame.ts): the rules, your turn to call, and who was caught most. */
  | { kind: 'windIntro' }
  | { kind: 'windCall'; options: TraitId[] }
  | { kind: 'windEnd'; tally: { name: string; n: number; me: boolean }[]; loser: { name: string; me: boolean } }
  | { kind: 'wake' }
  | { kind: 'clubFair' }
  | { kind: 'summary' }
  | { kind: 'stayAwake' }
  | { kind: 'wardrobe' }
  /** Day 1 lunch: rock-paper-scissors, the loser treats (one appeal). */
  | { kind: 'lunch' }
  /** …then at the counter: what you eat, and the bill. */
  | { kind: 'lunchOrder'; payer: 'me' | 'kai' | 'fat' }
  /** 熱音社: repeat the drum pattern (pads and rhythm), harder every level. */
  | { kind: 'drums' }
  /** MB109 小考: 10 questions, peek with Shift while the professor walks the rows. */
  | { kind: 'exam' }
  /** 熱舞社: arrow sequences against the clock. */
  | { kind: 'dance' }
  /** 社團博覽會 booth games (吉他、拳擊、德撲、桌球). */
  | { kind: 'club'; club: Exclude<ClubId, 'dance' | 'band'> }
  /** After the quiz: 郭教授 presents the 畢業證書. */
  | { kind: 'diploma' }
  /** 換天轉場: day `from` is over, eyes shut, and open on the next morning; `say` is the last thought. */
  | { kind: 'night'; from: number; say: string }
  /** 隱藏劇情：休學 at the 資管系辦 (the player called 陳家豪). */
  | { kind: 'leave' }
  /** 4-2: enough booths played (`n`); go home or play on? */
  | { kind: 'fairDone'; n: number }
  /** Visual-novel scene (full screen, click through); ends like a dialog with its id. */
  | { kind: 'vn'; id: string; lines: VnLine[] };

export interface StoryState {
  progress: StoryProgress;
  /** 管理員模式 switches. */
  enabled: boolean;
  achievementsOn: boolean;
  /** Open story scene (dialog / mini-game), shown in the story modal. */
  scene: StoryScene | null;
  /** Live objective details: distance (m) and direction to the target, timers. */
  live: { sneak?: { risk: number } | null; tutorial?: { i: number; done: boolean } | null; lecture?: { line: number; t: number; total: number } | null; countdown?: { label: string; left: number; total: number; where: string } | null; distance: number | null; bearing: number | null; timer: string | null; stamina: number | null; note: string | null; place: string | null; photoSpot?: string | null;
    /** 路跑: your place among the runners and the two item slots. */
    race?: { place: number; field: number; slots: ItemId[]; lap: string } | null };
  /** Achievements waiting for their popup (first = showing). */
  unlockQueue: string[];
  /** Quest targets for the minimap and full map (same as the beacons). */
  pins: { key: string; x: number; z: number; icon: string; color: number; main?: boolean }[];
  /** Big moments (side quest done, day over): confetti and a card. */
  celebration: { title: string; sub: string; at: number } | null;
  phone: PhoneState;
  /** Raising a hand at roll call (the seated pose lifts an arm). */
  handUp: boolean;
}

const KEY = 'yfm.story.v1';
const CFG_KEY = 'yfm.storyCfg.v1';

export function freshProgress(): StoryProgress {
  return {
    v: 1, day: 1, step: 0,
    studentNo: String(100 + Math.floor(Math.random() * 900)),
    rollcalls: { ok: 0, total: 0 },
    flags: {}, side: {}, achievements: {}, visited: [],
  };
}

function validProgress(p: unknown): StoryProgress | null {
  const d = p as Partial<StoryProgress> | null;
  if (!d || d.v !== 1 || typeof d.day !== 'number' || typeof d.step !== 'number' || typeof d.studentNo !== 'string') return null;
  // A save from past the end of a day that has since lost steps carries on with the next day.
  const days = DAYS[Math.floor(d.day) - 1];
  if (days && d.step >= days.steps.length) { d.day = Math.floor(d.day) + 1; d.step = 0; }
  let day = Math.max(1, Math.min(DAYS.length + 1, Math.floor(d.day)));
  let step = Math.max(0, Math.floor(d.step));
  // A save past the end of a day whose steps were cut (Day 2's old 回宿舍睡覺): on to the next day.
  if (day <= DAYS.length && step >= DAYS[day - 1]!.steps.length) { day += 1; step = 0; }
  return {
    ...freshProgress(), ...d,
    day, step,
    rollcalls: d.rollcalls ?? { ok: 0, total: 0 },
    flags: d.flags ?? {}, side: d.side ?? {}, achievements: d.achievements ?? {}, visited: d.visited ?? [],
  } as StoryProgress;
}

function load(): StoryProgress {
  try {
    return validProgress(JSON.parse(localStorage.getItem(KEY) ?? 'null')) ?? freshProgress();
  } catch {
    return freshProgress();
  }
}
function loadCfg(): { enabled: boolean; achievementsOn: boolean } {
  try {
    return { enabled: true, achievementsOn: true, ...(JSON.parse(localStorage.getItem(CFG_KEY) ?? '{}') as object) };
  } catch {
    return { enabled: true, achievementsOn: true };
  }
}

export const storyStore = createStore<StoryState>()(() => ({
  progress: load(),
  ...loadCfg(),
  scene: null,
  live: { distance: null, bearing: null, timer: null, stamina: null, note: null, place: null },
  unlockQueue: [],
  celebration: null,
  pins: [],
  phone: { threads: {}, replies: {}, unread: {}, note: null, rollcall: null, focus: null },
  handUp: false,
}));

export function useStory<T>(selector: (s: StoryState) => T): T {
  return useStore(storyStore, selector);
}

const set = storyStore.setState;
const get = storyStore.getState;

function persist(progress: StoryProgress, notify = true): void {
  try { localStorage.setItem(KEY, JSON.stringify(progress)); } catch { /* private mode */ }
  if (notify) notifySaveChanged();
}

export const storyActions = {
  update(fn: (p: StoryProgress) => StoryProgress): void {
    const progress = fn(get().progress);
    set({ progress });
    persist(progress);
  },
  /** Progress fetched from the account (or reset with a new game). */
  replace(p: unknown, notify = false): void {
    const progress = validProgress(p) ?? freshProgress();
    set({ progress, scene: null });
    persist(progress, notify);
  },
  reset(): void {
    const progress = freshProgress();
    set({ progress, scene: null });
    persist(progress);
  },
  setConfig(patch: Partial<{ enabled: boolean; achievementsOn: boolean }>): void {
    set(patch);
    const { enabled, achievementsOn } = get();
    try { localStorage.setItem(CFG_KEY, JSON.stringify({ enabled, achievementsOn })); } catch { /* private mode */ }
  },
  openScene(scene: StoryScene | null): void {
    set({ scene });
  },
  setLive(live: Partial<StoryState['live']>): void {
    const cur = get().live;
    if (Object.entries(live).every(([k, v]) => cur[k as keyof StoryState['live']] === v)) return;
    set({ live: { ...cur, ...live } });
  },
  unlocked(id: string): void {
    set({ unlockQueue: [...get().unlockQueue, id] });
  },
  setPins(pins: StoryState['pins']): void {
    const cur = get().pins;
    if (cur.length === pins.length && cur.every((p, i) => p.key === pins[i]!.key && Math.abs(p.x - pins[i]!.x) < 0.5 && Math.abs(p.z - pins[i]!.z) < 0.5)) return;
    set({ pins });
  },
  celebrate(title: string, sub: string): void {
    set({ celebration: { title, sub, at: Date.now() } });
  },
  /** A friend's message: into the thread, unread, and a notification banner. */
  message(from: string, text: string, banner = true): void {
    const ph = get().phone;
    set({ phone: { ...ph, threads: { ...ph.threads, [from]: [...(ph.threads[from] ?? []), { me: false, text }] }, unread: { ...ph.unread, [from]: (ph.unread[from] ?? 0) + 1 }, ...(banner ? { note: { from, text, at: Date.now() } } : {}) } });
  },
  focusThread(focus: string | null): void {
    set({ phone: { ...get().phone, focus } });
  },
  setHand(handUp: boolean): void {
    set({ handUp });
  },
  /** The player's own message in a thread. */
  sent(to: string, text: string): void {
    const ph = get().phone;
    set({ phone: { ...ph, threads: { ...ph.threads, [to]: [...(ph.threads[to] ?? []), { me: true, text }] } } });
  },
  setReplies(to: string, replies: { id: string; text: string }[]): void {
    const ph = get().phone;
    set({ phone: { ...ph, replies: { ...ph.replies, [to]: replies } } });
  },
  readThread(from: string): void {
    const ph = get().phone;
    if (!ph.unread[from]) return;
    set({ phone: { ...ph, unread: { ...ph.unread, [from]: 0 } } });
  },
  setRollcall(rollcall: PhoneState['rollcall']): void {
    set({ phone: { ...get().phone, rollcall } });
  },
  resetPhone(): void {
    set({ phone: { threads: {}, replies: {}, unread: {}, note: null, rollcall: null, focus: null }, handUp: false });
  },
  popUnlock(): void {
    set({ unlockQueue: get().unlockQueue.slice(1) });
  },
};

export const achievementById = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
export const sideById = new Map(SIDE_QUESTS.map((q) => [q.id, q]));
