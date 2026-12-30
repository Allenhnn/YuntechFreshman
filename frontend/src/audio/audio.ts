import { LIGHT_VIEW } from '../core/phoneView';
import { createBabble, type Babble } from './babble';
import { playGroans } from './groan';
import { singSong } from './singing';
import { createFoley, type Foley } from './foley';
import { playYawn } from './yawn';
import { createHeart, playScare, type Heart } from './heart';
import { keepSound } from './keepSound';

export type Sfx = 'click' | 'open' | 'close' | 'coin' | 'jump' | 'land' | 'robbed' | 'hit' | 'thud' | 'bell' | 'buzz' | 'alarm';

/** Recorded sounds (public/sounds/): a random take of the list plays each time. */
const SAMPLES: Partial<Record<Sfx, readonly string[]>> = {
  robbed: ['robbed.m4a'],
  hit: ['hit1.m4a', 'hit2.m4a', 'hit3.m4a'],
};

/** `gain` evens out how loud the files are mastered and keeps them under footsteps and voices; `from`/`to`: the part that loops. */
interface Track { file: string; gain: number; fade: number; from?: number; to?: number; /** Goes on from where it was paused, after a breath. */ resumes?: boolean }
/** Phones: decoded at this rate (Hz), music takes half the memory (路跑's two minutes: 46 MB otherwise). */
const PHONE_RATE = 24000;
const musicDecoder = (c: AudioContext): BaseAudioContext => {
  try { return LIGHT_VIEW ? new OfflineAudioContext(2, 1, PHONE_RATE) : c; } catch { return c; } // older iPhones refuse the rate
};
/** Seconds before a paused track comes back: scenes often follow each other at once. */
const RESUME_AFTER = 0.7;
/** Milliseconds before a music file that did not arrive (switching apps cuts a download off) is fetched again. */
const RETRY_AFTER = 3000;
const TRACKS = {
  /** From the end of the tutorial on. Its first and last moments are near silence, so it loops without a seam. */
  bgm: { file: 'bgm.mp3', gain: 0.45, fade: 0.4, resumes: true },
  /** 路跑（使用者 2026-12-22）: 8 dB louder than bgm; the loop skips the silence at both ends of the file. */
  run: { file: 'run.mp3', gain: 0.2, fade: 0.08, from: 2.2, to: 120.45 },
  /** 期中小考（使用者 2026-12-22）: fades in and out by itself; the last 5 s of the file are silent, the loop leaves them out. */
  exam: { file: 'exam.mp3', gain: 0.27, fade: 0.2, from: 0.1, to: 24.95 },
} satisfies Record<string, Track>;
export type MusicTrack = keyof typeof TRACKS;
/** `ready`: loaded but silent: waiting to start at once, or paused. */
export type MusicWant = 'off' | 'ready' | 'on';
interface Deck { track: Track; want: MusicWant; loading: boolean; /** Not fetched again before this (performance.now()). */ retry: number; buffer: AudioBuffer | null; src: AudioBufferSourceNode | null; gain: GainNode | null; /** Where in the file it started, and when (AudioContext time). */ pos: number; at: number; /** Turned down under another sound, 1 = not. */ duck: number }

export interface AudioBus {
  /** Creates / resumes the AudioContext; call from a user gesture. */
  unlock(): void;
  setVolumes(master: number, sfx: number, music: number): void;
  /** A music track on (looping for ever), paused or off. Cheap to call often. */
  music(track: MusicTrack, want: MusicWant): void;
  /** Turns a track down under something else (1 = full, 0.2 = far away). */
  duck(track: MusicTrack, level: number): void;
  /** The heartbeat, 0 calm … 1 panic; null = none. */
  heart(tension: number | null): void;
  /** The jump scare's stab. */
  /** `who` sings a short tune; the returned function stops it. */
  sing(who: string): () => void;
  /** Five seconds of groaning in pain; the returned function stops it. */
  groan(): () => void;
  scare(): void;
  /** 打哈欠. */
  yawn(): void;
  play(sfx: Sfx, intensity?: number): void;
  /** Footsteps, doors and the bike; null until the first click lets sound start. */
  readonly foley: Foley | null;
  /** The characters' voices; null until sound starts, like `foley`. */
  readonly babble: Babble | null;
  dispose(): void;
}

interface Tone {
  type: OscillatorType;
  from: number;
  to: number;
  duration: number;
  gain: number;
  delay?: number;
}

/** Tiny procedural sound set so the volume settings are audible before real assets exist. */
const SOUNDS: Readonly<Record<Sfx, readonly Tone[]>> = {
  click: [{ type: 'triangle', from: 880, to: 660, duration: 0.05, gain: 0.25 }],
  open: [{ type: 'sine', from: 520, to: 880, duration: 0.09, gain: 0.25 }],
  close: [{ type: 'sine', from: 760, to: 440, duration: 0.09, gain: 0.22 }],
  coin: [
    { type: 'square', from: 988, to: 988, duration: 0.07, gain: 0.12 },
    { type: 'square', from: 1319, to: 1319, duration: 0.16, gain: 0.12, delay: 0.07 },
  ],
  jump: [{ type: 'sine', from: 300, to: 620, duration: 0.14, gain: 0.25 }],
  land: [{ type: 'triangle', from: 180, to: 70, duration: 0.12, gain: 0.35 }],
  robbed: [],
  hit: [],
  // School bell: ding-dong-ding-dong.
  bell: [
    { type: 'sine', from: 784, to: 784, duration: 0.55, gain: 0.22 },
    { type: 'sine', from: 659, to: 659, duration: 0.55, gain: 0.22, delay: 0.55 },
    { type: 'sine', from: 698, to: 698, duration: 0.55, gain: 0.22, delay: 1.1 },
    { type: 'sine', from: 523, to: 523, duration: 0.9, gain: 0.22, delay: 1.65 },
  ],
  // A phone vibrating on the desk: three low rattling pulses.
  buzz: [
    { type: 'square', from: 110, to: 104, duration: 0.32, gain: 0.16 },
    { type: 'square', from: 110, to: 104, duration: 0.32, gain: 0.16, delay: 0.5 },
    { type: 'square', from: 110, to: 104, duration: 0.32, gain: 0.16, delay: 1.0 },
  ],
  // 換天的鬧鐘: two rounds of four quick beeps.
  alarm: [0, 0.11, 0.22, 0.33, 0.62, 0.73, 0.84, 0.95].map((delay) => ({ type: 'square' as const, from: 1976, to: 1976, duration: 0.075, gain: 0.09, delay })),
  // A body hitting a car / the ground: a low knock with a short rattle.
  thud: [
    { type: 'triangle', from: 140, to: 45, duration: 0.22, gain: 0.5 },
    { type: 'square', from: 90, to: 60, duration: 0.08, gain: 0.12, delay: 0.03 },
  ],
};

/**
 * Master → SFX bus. Oscillator nodes are one-shot by Web Audio design (cheap, collected by the
 * audio thread), so they are created per sound rather than pooled.
 */
export function createAudioBus(): AudioBus {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let sfxBus: GainNode | null = null;
  let foley: Foley | null = null;
  let babble: Babble | null = null;
  let heart: Heart | null = null;
  let volumes = { master: 0.8, sfx: 0.8, music: 0.5 };
  const deck = (track: Track): Deck => ({ track, want: 'off', loading: false, retry: 0, buffer: null, src: null, gain: null, pos: 0, at: 0, duck: 1 });
  const decks: Record<MusicTrack, Deck> = { bgm: deck(TRACKS.bgm), run: deck(TRACKS.run), exam: deck(TRACKS.exam) };
  const buffers = new Map<string, AudioBuffer | null>();
  /** Last start per sound: a voice line does not restart over itself. */
  const playing = new Map<Sfx, number>();
  const load = (c: AudioContext): void => {
    for (const file of Object.values(SAMPLES).flat()) {
      if (buffers.has(file)) continue;
      buffers.set(file, null);
      void fetch(`${import.meta.env.BASE_URL}sounds/${file}`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((b) => c.decodeAudioData(b))
        .then((buf) => { buffers.set(file, buf); })
        .catch((err: unknown) => console.warn(`[audio] ${file}`, err));
    }
  };

  const apply = (): void => {
    if (!ctx || !master || !sfxBus) return;
    master.gain.setTargetAtTime(volumes.master, ctx.currentTime, 0.02);
    sfxBus.gain.setTargetAtTime(volumes.sfx, ctx.currentTime, 0.02);
    for (const d of Object.values(decks)) d.gain?.gain.setTargetAtTime(musicLevel(d), ctx.currentTime, 0.02);
  };

  const musicLevel = (d: Deck): number => volumes.music * d.track.gain * d.duck;
  /** Where in its file a playing track is now. */
  const heardTo = (d: Deck, now: number): number => {
    const { from = 0, to } = d.track, length = (to ?? d.src!.buffer!.duration) - from;
    return from + ((d.pos - from + Math.max(0, now - d.at)) % length);
  };
  /** Brings one track in line with what is wanted; its file is fetched the first time it is needed. */
  const syncDeck = (d: Deck): void => {
    if (!ctx || !master) return;
    if (d.want !== 'on' && d.src && d.gain) {
      if (d.at > ctx.currentTime) d.gain.gain.cancelScheduledValues(ctx.currentTime); // still in the breath before it comes back
      d.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
      d.src.stop(ctx.currentTime + 1.5);
      d.pos = d.track.resumes ? heardTo(d, ctx.currentTime) : 0;
      d.src = d.gain = null;
    }
    if (d.want === 'off') { d.buffer = null; d.pos = 0; return; } // minutes of decoded sound are tens of MB
    if (!d.buffer) {
      if (d.loading || performance.now() < d.retry) return;
      d.loading = true;
      const c = ctx;
      void fetch(`${import.meta.env.BASE_URL}sounds/${d.track.file}`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((b) => musicDecoder(c).decodeAudioData(b))
        .then((buf) => { d.buffer = buf; d.loading = false; syncDeck(d); })
        .catch((err: unknown) => { d.loading = false; d.retry = performance.now() + RETRY_AFTER; console.warn(`[audio] ${d.track.file}`, err); });
      return;
    }
    if (d.want !== 'on') return;
    if (!d.src) {
      const { from = 0, to = 0 } = d.track;
      d.gain = ctx.createGain();
      d.gain.gain.value = 0;
      d.src = ctx.createBufferSource();
      d.src.buffer = d.buffer;
      d.src.loop = true;
      d.src.loopStart = from;
      d.src.loopEnd = to; // 0 = the end of the file
      d.src.connect(d.gain).connect(master);
      d.at = ctx.currentTime + (d.pos > 0 ? RESUME_AFTER : 0);
      d.pos = Math.max(from, d.pos);
      d.src.start(d.at, d.pos);
    }
    d.gain!.gain.setTargetAtTime(musicLevel(d), Math.max(d.at, ctx.currentTime), d.track.fade);
  };

  const open = (): void => {
    ctx = new AudioContext();
    master = ctx.createGain();
    sfxBus = ctx.createGain();
    sfxBus.connect(master).connect(ctx.destination);
    apply();
    foley = createFoley(ctx, sfxBus);
    babble = createBabble(ctx, sfxBus);
    heart = createHeart(ctx, sfxBus);
    load(ctx);
    Object.values(decks).forEach(syncDeck);
  };
  /** The old context will not sound again: a new one, the music from where it was. */
  const rebuild = (): void => {
    const old = ctx;
    if (!old) return;
    for (const d of Object.values(decks)) {
      if (d.src) d.pos = heardTo(d, old.currentTime);
      d.src = d.gain = null;
    }
    heart?.set(null);
    playing.clear();
    if (old.state !== 'closed') void old.close().catch(() => undefined);
    open();
  };
  const keep = keepSound(() => ctx, rebuild, () => {
    for (const d of Object.values(decks)) if (d.want !== 'off' && !d.buffer) syncDeck(d);
  });

  return {
    get foley() { return ctx?.state === 'running' ? foley : null; },
    get babble() { return ctx?.state === 'running' ? babble : null; },
    unlock() {
      if (!ctx) open();
      keep.wake();
    },
    setVolumes(m, s, mu) {
      volumes = { master: m, sfx: s, music: mu };
      apply();
    },
    music(track, want) {
      const d = decks[track];
      if (want === d.want) return;
      d.want = want;
      syncDeck(d);
    },
    duck(track, level) {
      const d = decks[track];
      if (level === d.duck) return;
      d.duck = level;
      if (ctx) d.gain?.gain.setTargetAtTime(musicLevel(d), Math.max(d.at, ctx.currentTime), 0.15);
    },
    heart(tension) { heart?.set(tension); },
    yawn() { if (ctx?.state === 'running' && sfxBus) playYawn(ctx, sfxBus); },
    sing(who) { return ctx?.state === 'running' && sfxBus ? singSong(ctx, sfxBus, who) : () => undefined; },
    groan() { return ctx?.state === 'running' && sfxBus ? playGroans(ctx, sfxBus) : () => undefined; },
    scare() { if (ctx?.state === 'running' && sfxBus) playScare(ctx, sfxBus); },
    play(sfx, intensity = 1) {
      if (!ctx || !sfxBus || ctx.state !== 'running') return;
      const t0 = ctx.currentTime;
      const takes = SAMPLES[sfx];
      if (takes) {
        const ready = takes.map((f) => buffers.get(f)).filter((b): b is AudioBuffer => !!b);
        const buf = ready[Math.floor(Math.random() * ready.length)];
        if (!buf || t0 - (playing.get(sfx) ?? -Infinity) < buf.duration * 0.8) return;
        playing.set(sfx, t0);
        const src = ctx.createBufferSource();
        const env = ctx.createGain();
        src.buffer = buf;
        env.gain.value = Math.min(1.5, intensity);
        src.connect(env).connect(sfxBus);
        src.start(t0);
        return;
      }
      for (const tone of SOUNDS[sfx]) {
        const start = t0 + (tone.delay ?? 0);
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = tone.type;
        osc.frequency.setValueAtTime(tone.from, start);
        osc.frequency.exponentialRampToValueAtTime(tone.to, start + tone.duration);
        env.gain.setValueAtTime(0.0001, start);
        env.gain.exponentialRampToValueAtTime(tone.gain * intensity, start + 0.008);
        env.gain.exponentialRampToValueAtTime(0.0001, start + tone.duration);
        osc.connect(env).connect(sfxBus);
        osc.start(start);
        osc.stop(start + tone.duration + 0.02);
      }
    },
    dispose() {
      keep.dispose();
      for (const d of Object.values(decks)) { d.want = 'off'; d.src = d.gain = d.buffer = null; }
      void ctx?.close();
      ctx = null;
      foley = null;
      babble = null;
      heart?.set(null);
      heart = null;
    },
  };
}
