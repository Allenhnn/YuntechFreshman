/**
 * NPC 說話聲（使用者 2026-12-22：模仿人聲、加速＋模糊，參考動物森友會）: every line becomes quick, muffled
 * nonsense syllables, one for every other character, in step with the typewriter. Made on the spot from a buzz through
 * three vowel resonances (no recordings). A character always gets the same syllable, a speaker always the same voice.
 */

/** Milliseconds per character: the visual novel types at this speed, and the voice keeps to it. */
export const TYPE_MS = 38;
/** Short lines (喵。/ 陳怡君？) say every character, slower. */
const SHORT = 5, SHORT_MS = 105;
const RATE = 24000;
/** Under the music and the footsteps' level, not over them. */
const LEVEL = 0.6;
/** 0 muffled … 0.95 thin and sharp. */
const PRESENCE = 0.9;

type Animal = 'cat' | 'dog' | 'bird';
export interface Voice {
  /** Pitch, Hz. */
  f0: number;
  /** Size of the mouth: over 1 is smaller, brighter (vowel resonances times this). */
  tract: number;
  /** 0 clear … 1 breathy. */
  breath: number;
  animal?: Animal;
}

/** 使用者 2026-12-22：可愛一點、音頻再高一點. Everyone's pitch and mouth size, times these; the cast keeps its differences. */
const CUTE = { f0: 1.45, tract: 1.16 }, CUTE_ANIMAL = { f0: 1.2, tract: 1.1 };

/** First match on the speaker's name wins; anyone else gets a voice worked out from the name. */
const CAST: readonly (readonly [RegExp, Voice])[] = [
  [/貓/, { f0: 520, tract: 1.5, breath: 0.1, animal: 'cat' }],
  [/狗/, { f0: 190, tract: 0.95, breath: 0.35, animal: 'dog' }],
  [/鳥/, { f0: 430, tract: 1.25, breath: 0.5, animal: 'bird' }],
  [/教授|老師/, { f0: 225, tract: 1.08, breath: 0.12 }],
  [/小胖/, { f0: 150, tract: 0.92, breath: 0.2 }],
  [/阿凱|室友/, { f0: 200, tract: 1.02, breath: 0.12 }],
  [/阿哲/, { f0: 178, tract: 0.98, breath: 0.22 }],
  [/小美/, { f0: 345, tract: 1.24, breath: 0.2 }],
  [/小安/, { f0: 300, tract: 1.18, breath: 0.1 }],
  [/小芸/, { f0: 320, tract: 1.2, breath: 0.24 }],
  [/小雅/, { f0: 290, tract: 1.14, breath: 0.16 }],
  [/小晴/, { f0: 360, tract: 1.26, breath: 0.06 }],
  [/大熊/, { f0: 155, tract: 0.9, breath: 0.16 }],
  [/阿翔/, { f0: 205, tract: 1.03, breath: 0.1 }],
  [/阿杰/, { f0: 168, tract: 0.96, breath: 0.26 }],
  [/阿宏/, { f0: 220, tract: 1.05, breath: 0.08 }],
  [/小雲/, { f0: 375, tract: 1.3, breath: 0.12 }],
  [/護理師/, { f0: 285, tract: 1.17, breath: 0.25 }],
  [/學長/, { f0: 215, tract: 1.0, breath: 0.08 }],
];
/** Nobody speaks these: your own lines, the narrator, the tutorial. */
const SILENT = /^(|你|教學)$/;

const hash = (s: string): number => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0; return h; };

export function voiceOf(who: string): Voice | null {
  if (SILENT.test(who)) return null;
  const known = CAST.find(([re]) => re.test(who));
  if (known) return known[1];
  const h = hash(who);
  return { f0: 170 + (h % 170), tract: 0.96 + ((h >>> 9) % 28) / 100, breath: 0.08 + ((h >>> 17) % 20) / 100 };
}

/** Vowel resonances (Hz): a, i, u, e, o, ei. */
const VOWELS: readonly (readonly [number, number, number])[] = [[820, 1250, 2700], [310, 2250, 3000], [350, 800, 2400], [520, 1450, 2500], [500, 900, 2500], [450, 1950, 2650]];
type Onset = 'none' | 'stop' | 'nasal' | 'hiss' | 'glide';
const ONSETS: readonly Onset[] = ['none', 'stop', 'nasal', 'hiss', 'glide', 'stop', 'nasal', 'glide'];

interface Syllable { at: number; dur: number; h: number; bend: number; loud: number }

const SPOKEN = /[\p{L}\p{N}]/u;
/** When each syllable falls. What is in （brackets） is thought or described, not said. */
export function syllables(text: string, pace = 1): { list: Syllable[]; secs: number } {
  const chars = [...text];
  let depth = 0;
  const said = chars.map((c) => {
    if (c === '（' || c === '(') depth++;
    const ok = depth === 0 && SPOKEN.test(c);
    if (c === '）' || c === ')') depth = Math.max(0, depth - 1);
    return ok;
  });
  const n = said.filter(Boolean).length;
  const short = n <= SHORT, step = ((short ? SHORT_MS : TYPE_MS) * pace) / 1000, every = short ? 1 : 2;
  const list: Syllable[] = [];
  let run = 0; // characters since the last pause
  chars.forEach((c, i) => {
    if (!said[i]) { run = 0; return; }
    if (run++ % every) return;
    // The sentence's end colours its last syllables: up for a question, louder for a shout.
    let end = i;
    while (end < chars.length && said[end]) end++;
    const mark = chars[end] ?? '', near = end - i <= 3;
    const ask = near && /[？?]/.test(mark), shout = /[！!]/.test(mark);
    const h = hash(c);
    list.push({ at: i * step, dur: step * every * (near && end - i <= every ? 1.5 : 1.08), h, bend: ask ? 0.32 : near ? -0.12 : ((h >>> 5) % 5 - 2) * 0.05, loud: shout ? 1.25 : 1 });
  });
  const last = list[list.length - 1];
  return { list, secs: last ? last.at + last.dur + 0.06 : 0 };
}

/** One line as samples at RATE (null: nothing to say). */
export function renderLine(voice: Voice, text: string, pace = 1): Float32Array<ArrayBuffer> | null {
  const { list, secs } = syllables(text, pace);
  if (!list.length) return null;
  const long = voice.animal ? 0.45 : 0;
  const out = new Float32Array(Math.ceil((secs + long) * RATE));
  for (const s of list) {
    const animal = voice.animal;
    const dur = animal === 'cat' ? 0.42 : animal === 'dog' ? 0.13 : animal === 'bird' ? 0.2 : s.dur;
    const len = Math.floor(dur * RATE), start = Math.floor(s.at * RATE);
    const vowel = VOWELS[animal ? 0 : s.h % VOWELS.length]!, from = VOWELS[animal === 'cat' ? 1 : animal ? 4 : (s.h >>> 8) % VOWELS.length]!;
    const onset: Onset = animal === 'dog' ? 'stop' : animal === 'cat' ? 'nasal' : animal ? 'none' : ONSETS[(s.h >>> 13) % ONSETS.length]!;
    const cute = animal ? CUTE_ANIMAL : CUTE, tract = voice.tract * cute.tract;
    const pitch = voice.f0 * cute.f0 * (1 + ((s.h >>> 3) % 7 - 3) * 0.05) * (0.97 + Math.random() * 0.06);
    const y = [0, 0, 0], y1 = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0], g = [0, 0, 0];
    let phase = Math.random(), soft = 0, prev = 0, last = 0;
    for (let i = 0; i < len && start + i < out.length; i++) {
      const u = i / len, t = i / RATE;
      if (i % 24 === 0) {
        // The mouth slides from the onset into the vowel over the first third.
        const m = Math.min(1, u / (onset === 'glide' ? 0.45 : 0.2));
        for (let k = 0; k < 3; k++) {
          const f = Math.min(RATE * 0.45, (from[k]! + (vowel[k]! - from[k]!) * m) * tract);
          const r = Math.exp((-Math.PI * (70 + k * 35)) / RATE), w = Math.cos((2 * Math.PI * f) / RATE);
          a[k] = 2 * r * w; b[k] = -r * r; g[k] = (1 - r) * [1, 2.4, 2.6][k]! * 2.6;
        }
      }
      const bend = animal === 'cat' ? Math.sin(Math.PI * Math.min(1, u * 1.15)) * 0.45 - 0.1 : animal === 'dog' ? 0.5 - u : s.bend * u + 0.09 * Math.sin(Math.PI * u); // a small hop in every syllable
      const rough = animal === 'bird' ? 1 + 0.18 * Math.sin(2 * Math.PI * 58 * t) : 1;
      phase += (pitch * (1 + bend) * rough) / RATE;
      if (phase >= 1) phase -= 1;
      // A rounded pulse, like vocal cords: opens slowly, shuts fast.
      const pulse = phase < 0.62 ? Math.sin((Math.PI * phase) / 0.62) ** 2 : 0;
      const buzz = (pulse - prev) * 7; prev = pulse;
      const noise = Math.random() * 2 - 1;
      let x = buzz * (1 - voice.breath * 0.5) + noise * voice.breath * 0.35 * pulse;
      let amp = Math.min(1, t / 0.008) * Math.min(1, (dur - t) / 0.022);
      let air = 0;
      if (onset === 'stop') { if (t < 0.012) amp = 0; else { amp *= Math.min(1, (t - 0.012) / 0.006); if (t < 0.02) air = noise * 0.28; } }
      else if (onset === 'hiss' && t < 0.03) { amp *= 0.15; air = noise * 0.34 * Math.sin((Math.PI * t) / 0.03); }
      else if (onset === 'nasal' && t < 0.028) amp *= 0.45;
      x += air;
      let v = 0;
      for (let k = 0; k < 3; k++) { const z = x * g[k]! + a[k]! * y[k]! + b[k]! * y1[k]!; y1[k] = y[k]!; y[k] = z; v += k === 1 ? -z : z; }
      // Lifts the upper resonances, which carry the vowel: without it the voice sounds like it is behind a door.
      const crisp = (v - PRESENCE * last) * 1.6; last = v;
      soft += (crisp * amp + air * 0.25 - soft) * 0.78; // the muffle: a gentle low-pass, a second one follows in the player
      out[start + i]! += soft * s.loud;
    }
  }
  // Even loudness between voices.
  let sum = 0, n = 0, peak = 0;
  for (const v of out) { if (Math.abs(v) > 1e-4) { sum += v * v; n++; } peak = Math.max(peak, Math.abs(v)); }
  const k = Math.min(0.14 / Math.sqrt(sum / Math.max(1, n) || 1), 0.8 / (peak || 1));
  for (let i = 0; i < out.length; i++) out[i]! *= k;
  return out;
}

export interface Babble {
  /** Speaks a line, cutting off the one before. */
  say(who: string, text: string, volume?: number, /** 2 = half as fast. */ pace?: number): void;
  hush(): void;
}

export function createBabble(ctx: AudioContext, out: AudioNode): Babble {
  const muffle = ctx.createBiquadFilter();
  muffle.type = 'lowpass';
  muffle.frequency.value = 5200; // 使用者 2026-12-22：再清晰一點 (was 2900)
  muffle.Q.value = 0.4;
  muffle.connect(out);
  let now: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  const hush = (): void => {
    if (!now) return;
    now.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.012);
    now.src.stop(ctx.currentTime + 0.08);
    now = null;
  };
  return {
    say(who, text, volume = 1, pace = 1) {
      hush();
      const voice = voiceOf(who);
      const data = voice && renderLine(voice, text, pace);
      if (!data) return;
      const buf = ctx.createBuffer(1, data.length, RATE);
      buf.copyToChannel(data, 0);
      const src = ctx.createBufferSource(), gain = ctx.createGain();
      src.buffer = buf;
      gain.gain.value = volume * LEVEL;
      src.connect(gain).connect(muffle);
      src.start();
      const mine = { src, gain };
      now = mine;
      src.onended = () => { gain.disconnect(); if (now === mine) now = null; };
    },
    hush,
  };
}
