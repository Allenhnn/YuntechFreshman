import { createBabble, type Babble } from './babble';
import { createFoley, type Foley } from './foley';

export type Sfx = 'click' | 'open' | 'close' | 'coin' | 'jump' | 'land' | 'robbed' | 'hit' | 'thud' | 'bell' | 'buzz';

/** Recorded sounds (public/sounds/): a random take of the list plays each time. */
const SAMPLES: Partial<Record<Sfx, readonly string[]>> = {
  robbed: ['robbed.m4a'],
  hit: ['hit1.m4a', 'hit2.m4a', 'hit3.m4a'],
};

/** Background music: its first and last moments are near silence, so it loops without a seam. */
const MUSIC = 'bgm.mp3';
/** The clip is mastered loud (-15 LUFS): this puts it under the footsteps and voices at the default volumes. */
const MUSIC_GAIN = 0.45;

export interface AudioBus {
  /** Creates / resumes the AudioContext; call from a user gesture. */
  unlock(): void;
  setVolumes(master: number, sfx: number, music: number): void;
  /** Background music on (looping for ever) or off; `hush` fades it out but keeps it running. Cheap to call often. */
  music(on: boolean, hush?: boolean): void;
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
  let volumes = { master: 0.8, sfx: 0.8, music: 0.5 };
  const music = { on: false, hush: false, loading: false, buffer: null as AudioBuffer | null, src: null as AudioBufferSourceNode | null, gain: null as GainNode | null };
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
    music.gain?.gain.setTargetAtTime(music.hush ? 0 : volumes.music * MUSIC_GAIN, ctx.currentTime, 0.02);
  };

  /** Brings the music in line with what is wanted; the file is fetched the first time it is needed. */
  const syncMusic = (): void => {
    if (!ctx || !master) return;
    if (!music.on) {
      if (!music.src || !music.gain) return;
      music.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
      music.src.stop(ctx.currentTime + 1.5);
      music.src = music.gain = null;
      return;
    }
    if (!music.buffer) {
      if (music.loading) return;
      music.loading = true;
      const c = ctx;
      void fetch(`${import.meta.env.BASE_URL}sounds/${MUSIC}`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((b) => c.decodeAudioData(b))
        .then((buf) => { music.buffer = buf; music.loading = false; syncMusic(); })
        .catch((err: unknown) => { music.loading = false; console.warn(`[audio] ${MUSIC}`, err); });
      return;
    }
    if (!music.src) {
      music.gain = ctx.createGain();
      music.gain.gain.value = 0;
      music.src = ctx.createBufferSource();
      music.src.buffer = music.buffer;
      music.src.loop = true;
      music.src.connect(music.gain).connect(master);
      music.src.start();
    }
    music.gain!.gain.setTargetAtTime(music.hush ? 0 : volumes.music * MUSIC_GAIN, ctx.currentTime, 0.4);
  };

  // Another tab or app in front: everything pauses, and goes on from the same spot on the way back.
  const onVisibility = (): void => {
    if (!ctx) return;
    void (document.hidden ? ctx.suspend() : ctx.resume());
  };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    get foley() { return ctx?.state === 'running' ? foley : null; },
    get babble() { return ctx?.state === 'running' ? babble : null; },
    unlock() {
      if (!ctx) {
        ctx = new AudioContext();
        master = ctx.createGain();
        sfxBus = ctx.createGain();
        sfxBus.connect(master).connect(ctx.destination);
        apply();
        foley = createFoley(ctx, sfxBus);
        babble = createBabble(ctx, sfxBus);
        load(ctx);
        syncMusic();
      }
      if (ctx.state === 'suspended') void ctx.resume();
    },
    setVolumes(m, s, mu) {
      volumes = { master: m, sfx: s, music: mu };
      apply();
    },
    music(on, hush = false) {
      if (on === music.on && hush === music.hush) return;
      music.on = on;
      music.hush = hush;
      syncMusic();
    },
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
      document.removeEventListener('visibilitychange', onVisibility);
      music.on = false;
      music.src = music.gain = null;
      void ctx?.close();
      ctx = null;
      foley = null;
      babble = null;
    },
  };
}
