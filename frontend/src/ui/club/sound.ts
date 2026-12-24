import { gameStore } from '../../state/store';

/**
 * Sound and time of the 社團博覽會 games: every instrument is made with Web Audio, the songs are our own. The game clock and the
 * music start together and pause together, so a rhythm game can judge a key against `clock.now()`.
 */
let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
const strings = new Map<number, AudioBuffer>();

/** Where game time 0 is on the audio clock (s) and on performance.now() (ms). */
let zeroAudio = 0, zeroPerf = 0, pausedAt: number | null = null;

export const clock = {
  /** From a click: browsers only let sound start there. */
  open(): void {
    try {
      if (!ctx) {
        ctx = new AudioContext();
        const lim = ctx.createDynamicsCompressor();
        lim.threshold.value = -10;
        lim.connect(ctx.destination);
        out = ctx.createGain();
        out.connect(lim);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const s = gameStore.getState().settings;
      out!.gain.value = s.masterVolume * s.sfxVolume * 1.1;
      void ctx.resume();
    } catch { ctx = null; }
  },
  /** Game time 0 is now; whatever was still scheduled is silenced. */
  start(): void {
    pausedAt = null;
    clock.silence();
    zeroPerf = performance.now();
    zeroAudio = ctx?.currentTime ?? 0;
  },
  /** Seconds into the game, as heard (the speakers' delay taken off). */
  now(): number {
    const lag = Math.min(0.25, ctx?.outputLatency || 0);
    return ((pausedAt ?? performance.now()) - zeroPerf) / 1000 - lag;
  },
  pause(): void {
    if (pausedAt !== null) return;
    pausedAt = performance.now();
    void ctx?.suspend();
  },
  resume(): void {
    if (pausedAt === null) return;
    const gone = performance.now() - pausedAt;
    const go = (): void => {
      if (pausedAt === null) return;
      const t = pausedAt - zeroPerf;
      pausedAt = null;
      zeroPerf = performance.now() - (ctx?.state === 'running' && gone > 0 ? (ctx.currentTime - zeroAudio) * 1000 : t);
    };
    if (!ctx) { go(); return; }
    void ctx.resume().then(go, go);
  },
  /** Cuts everything that sounds or is scheduled. */
  silence(): void {
    if (!ctx || !out) return;
    const next = ctx.createGain();
    next.gain.value = out.gain.value;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -10;
    next.connect(lim).connect(ctx.destination);
    out.disconnect();
    out = next;
  },
  close(): void {
    void ctx?.close();
    ctx = out = null;
    noiseBuf = null;
    strings.clear();
    pausedAt = null;
  },
};

/** Game time → audio time; no time = right now. */
const when = (t?: number): number => (t === undefined ? ctx!.currentTime : Math.max(ctx!.currentTime, zeroAudio + t));
export const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

function env(at: number, peak: number, secs: number, attack = 0.004): GainNode {
  const g = ctx!.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + secs);
  g.connect(out!);
  return g;
}
function tone(at: number, type: OscillatorType, f0: number, f1: number, secs: number, vol: number, glide = secs): void {
  const o = ctx!.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, at);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, at + glide);
  o.connect(env(at, vol, secs));
  o.start(at);
  o.stop(at + secs + 0.05);
}
function hiss(at: number, type: BiquadFilterType, f: number, secs: number, vol: number, q = 0.8, attack = 0.002): void {
  const s = ctx!.createBufferSource(), b = ctx!.createBiquadFilter();
  s.buffer = noiseBuf;
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  s.connect(b).connect(env(at, vol, secs, attack));
  s.start(at, Math.random());
  s.stop(at + secs + attack + 0.05);
}
/** A plucked string (Karplus–Strong), made once per note. */
function string(midi: number): AudioBuffer {
  let b = strings.get(midi);
  if (b) return b;
  const sr = ctx!.sampleRate, n = Math.round(sr / hz(midi)), len = Math.floor(sr * 1.7);
  b = ctx!.createBuffer(1, len, sr);
  const d = b.getChannelData(0), line = new Float32Array(n);
  let last = 0;
  for (let i = 0; i < n; i++) { last = last * 0.45 + (Math.random() * 2 - 1) * 0.55; line[i] = last; }
  for (let i = 0, k = 0; i < len; i++) {
    const a = line[k]!, c = line[(k + 1) % n]!;
    d[i] = a * Math.min(1, (len - i) / (sr * 0.2));
    line[k] = (a + c) * 0.498;
    k = (k + 1) % n;
  }
  strings.set(midi, b);
  return b;
}

type Hit = (t?: number, vol?: number) => void;
const safe = (f: (at: number, vol: number) => void): Hit => (t, vol = 1) => { if (ctx && out) f(when(t), vol); };

export const snd = {
  kick: safe((a, v) => tone(a, 'sine', 150, 46, 0.3, 0.85 * v, 0.09)),
  snare: safe((a, v) => { hiss(a, 'highpass', 1600, 0.16, 0.42 * v); tone(a, 'triangle', 230, 160, 0.1, 0.4 * v); }),
  tom: safe((a, v) => tone(a, 'sine', 240, 130, 0.3, 0.7 * v, 0.12)),
  floor: safe((a, v) => tone(a, 'sine', 140, 66, 0.42, 0.85 * v, 0.14)),
  crash: safe((a, v) => { hiss(a, 'highpass', 5200, 1.1, 0.32 * v); hiss(a, 'bandpass', 8200, 0.6, 0.2 * v, 3); }),
  hat: safe((a, v) => hiss(a, 'highpass', 8200, 0.045, 0.16 * v)),
  clap: safe((a, v) => { for (const d of [0, 0.012, 0.026]) hiss(a + d, 'bandpass', 1500, 0.09, 0.32 * v, 1.2); }),
  tick: safe((a, v) => tone(a, 'square', 1500, 1500, 0.03, 0.1 * v)),
  thump: safe((a, v) => { hiss(a, 'lowpass', 900, 0.09, 0.9 * v); tone(a, 'sine', 170, 60, 0.16, 0.8 * v); }),
  whoosh: safe((a, v) => hiss(a, 'bandpass', 700, 0.18, 0.35 * v, 1.4, 0.07)),
  bell: safe((a, v) => { for (const [f, g] of [[880, 0.3], [2217, 0.12], [3520, 0.06]] as const) tone(a, 'sine', f, f, 1.3, g * v); }),
  paddle: safe((a, v) => { tone(a, 'triangle', 1250, 900, 0.05, 0.5 * v); hiss(a, 'bandpass', 2400, 0.03, 0.3 * v); }),
  table: safe((a, v) => tone(a, 'triangle', 760, 620, 0.05, 0.36 * v)),
  net: safe((a, v) => hiss(a, 'lowpass', 600, 0.16, 0.45 * v)),
  card: safe((a, v) => hiss(a, 'highpass', 3200, 0.07, 0.24 * v, 0.7, 0.02)),
  chip: safe((a, v) => { for (const d of [0, 0.045, 0.085]) tone(a + d, 'triangle', 3100 + d * 6000, 2700, 0.045, 0.17 * v); }),
  bad: safe((a, v) => tone(a, 'sawtooth', 150, 95, 0.2, 0.18 * v)),
  mute: safe((a, v) => hiss(a, 'bandpass', 420, 0.06, 0.4 * v, 2)),
  good: safe((a, v) => { for (const [i, n] of [72, 76, 79, 84].entries()) tone(a + i * 0.075, 'triangle', hz(n), hz(n), 0.22, 0.24 * v); }),
  lose: safe((a, v) => { for (const [i, n] of [67, 64, 60].entries()) tone(a + i * 0.16, 'triangle', hz(n), hz(n), 0.26, 0.22 * v); }),
  cheer: safe((a, v) => { for (const f of [700, 1150, 1900]) hiss(a, 'bandpass', f, 1.1, 0.2 * v, 0.9, 0.25); for (let i = 0; i < 7; i++) hiss(a + 0.1 + Math.random() * 0.9, 'bandpass', 1400, 0.05, 0.22 * v, 1.2); }),
  pluck(midi: number, t?: number, vol = 1): void {
    if (!ctx || !out) return;
    const at = when(t), s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = string(midi);
    g.gain.value = 0.62 * vol;
    s.connect(g).connect(out);
    s.start(at);
  },
  strum(notes: readonly number[], t?: number, vol = 1): void { notes.forEach((n, i) => snd.pluck(n, t === undefined ? undefined : t + i * 0.014, vol * 0.42)); },
  bass(midi: number, t: number | undefined, secs: number, vol = 1): void {
    if (!ctx || !out) return;
    const at = when(t), o = ctx.createOscillator(), f = ctx.createBiquadFilter();
    o.type = 'sawtooth';
    o.frequency.value = hz(midi);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900, at);
    f.frequency.exponentialRampToValueAtTime(220, at + secs);
    o.connect(f).connect(env(at, 0.36 * vol, secs));
    o.start(at);
    o.stop(at + secs + 0.05);
  },
  stab(notes: readonly number[], t: number | undefined, secs: number, vol = 1): void {
    if (!ctx || !out) return;
    const at = when(t);
    for (const n of notes) tone(at, 'square', hz(n), hz(n), secs, 0.055 * vol);
  },
  note(midi: number, vol = 1): void { if (ctx && out) tone(when(), 'triangle', hz(midi), hz(midi), 0.16, 0.3 * vol); },
};

/** A song as timed events, handed to the audio a little ahead: call `tick` every frame. */
export function sequence(events: { t: number; play: (t: number) => void }[]): { tick(now: number): void } {
  const list = [...events].sort((a, b) => a.t - b.t);
  let i = 0;
  return { tick(now) { while (i < list.length && list[i]!.t < now + 0.5) { const e = list[i++]!; if (e.t > now - 0.1) e.play(e.t); } } };
}
