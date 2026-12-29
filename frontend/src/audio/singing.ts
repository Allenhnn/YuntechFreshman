import { voiceOf, type Voice } from './babble';

/**
 * 聯誼大風吹的懲罰唱歌（使用者 2026-12-29：改成人聲）: a short 「啦～啦啦～」 sung by the one who was the 鬼 most often.
 * Made on the spot like the talking voices (babble.ts), but sung: held vowels that slide from note to note, with
 * vibrato, breaths between the phrases and a pitch that never quite lands.
 */
const RATE = 24000;
/** Seconds per beat; the whole tune fits in the time the singer stands in the middle (windGame.ts). */
const BEAT = 0.33, LEAD = 0.25;
/** The player's own voice: they never speak, but here they sing. */
const YOU: Voice = { f0: 285, tract: 1.14, breath: 0.12 };

type Vowel = 'a' | 'o' | 'u';
/** Resonances of the open throat (Hz), and their widths. */
const VOWELS: Record<Vowel | 'l', readonly number[]> = {
  a: [840, 1280, 2800, 3600, 4600], o: [520, 920, 2650, 3400, 4500], u: [380, 860, 2500, 3300, 4400], l: [360, 1250, 2700, 3400, 4500],
};
const WIDTHS = [150, 130, 130, 180, 260];

/** Semitones above the singer's own note, beats, vowel; `rest` beats of breath after it. */
const TUNE: readonly { n: number; beats: number; v: Vowel; rest?: number }[] = [
  { n: 0, beats: 1, v: 'a' }, { n: 4, beats: 1, v: 'a' }, { n: 7, beats: 1.8, v: 'a' }, { n: 5, beats: 0.6, v: 'a' }, { n: 4, beats: 1.6, v: 'o', rest: 0.5 },
  { n: 2, beats: 0.8, v: 'a' }, { n: 4, beats: 0.8, v: 'a' }, { n: 5, beats: 0.8, v: 'a' }, { n: 9, beats: 1.8, v: 'a' }, { n: 7, beats: 1, v: 'a', rest: 0.4 },
  { n: 7, beats: 3.6, v: 'a' },
];

export function renderSong(voice: Voice): Float32Array<ArrayBuffer> {
  const total = TUNE.reduce((s, t) => s + t.beats + (t.rest ?? 0), 0) * BEAT + LEAD + 0.5;
  const out = new Float32Array(Math.ceil(total * RATE));
  const base = Math.min(400, Math.max(165, voice.f0 * 1.12)), tract = 1 + (voice.tract - 1) * 0.6;
  const F = VOWELS.l.map((f) => f * tract), a = F.map(() => 0), b = F.map(() => 0), g = F.map(() => 0), y1 = F.map(() => 0), y2 = F.map(() => 0);
  let phase = 0, prev = 0, pitch = base, wander = 0, wanderTo = 0, loud = 0, tilt = 0, start = LEAD;
  TUNE.forEach((note, k) => {
    const dur = note.beats * BEAT, rest = (note.rest ?? 0) * BEAT, last = k === TUNE.length - 1, ends = last || rest > 0;
    // Amateur: each note a little off, the high ones flat.
    const cents = (Math.random() - 0.5) * 0.5 - (note.n >= 9 ? 0.4 : 0), goal = base * 2 ** ((note.n + cents) / 12);
    const from = Math.floor(start * RATE), len = Math.floor((dur + rest + (last ? 0.4 : 0)) * RATE);
    for (let i = 0; i < len && from + i < out.length; i++) {
      const t = i / RATE;
      if (i % 24 === 0) {
        const to = t < 0.045 ? VOWELS.l : VOWELS[note.v], slide = t < 0.045 ? 0.12 : 0.045;
        for (let j = 0; j < F.length; j++) {
          F[j]! += (to[j]! * tract - F[j]!) * slide;
          const r = Math.exp((-Math.PI * WIDTHS[j]!) / RATE);
          a[j] = 2 * r * Math.cos((2 * Math.PI * Math.min(F[j]!, RATE * 0.46)) / RATE); b[j] = -r * r; g[j] = 1 - a[j]! - b[j]!;
        }
        if (i % 960 === 0) wanderTo = (Math.random() - 0.5) * 0.014;
        wander += (wanderTo - wander) * 0.03;
      }
      pitch += (goal - pitch) * (1 / (0.028 * RATE)); // slides into the note
      const sway = Math.min(1, Math.max(0, (t - 0.22) / 0.25)) * 0.021 * Math.sin(2 * Math.PI * 5.4 * t);
      phase += (pitch * (1 + sway + wander)) / RATE;
      if (phase >= 1) phase -= 1;
      // Glottal flow: opens slowly, shuts fast; what the throat hears is its slope.
      const flow = phase < 0.44 ? 0.5 * (1 - Math.cos((Math.PI * phase) / 0.44)) : phase < 0.62 ? Math.cos((Math.PI * (phase - 0.44)) / 0.36) : 0;
      const slope = (flow - prev) * (RATE / (2 * Math.PI * pitch)); prev = flow;
      const noise = Math.random() * 2 - 1;
      const sung = t < dur, want = !sung ? 0 : t < 0.045 ? 0.4 : ends && t > dur - 0.12 ? Math.max(0, (dur - t) / 0.12) : 1;
      loud += (want - loud) * (1 / (0.014 * RATE));
      let x = (slope + noise * (0.05 + voice.breath * 0.35) * flow) * loud;
      // A quick breath in before the next phrase.
      if (!sung && !last && rest > 0) x += noise * 0.05 * Math.sin(Math.PI * Math.min(1, (t - dur) / rest));
      for (let j = 0; j < F.length; j++) { const z = x * g[j]! + a[j]! * y1[j]! + b[j]! * y2[j]!; y2[j] = y1[j]!; y1[j] = z; x = z; }
      const crisp = x - 0.3 * tilt; tilt = x;
      out[from + i]! += crisp;
    }
    start += dur + rest;
  });
  // The arcade around the plaza answers a little.
  for (const [secs, k] of [[0.061, 0.16], [0.097, 0.12], [0.143, 0.08]] as const) {
    const d = Math.floor(secs * RATE);
    for (let i = d; i < out.length; i++) out[i]! += out[i - d]! * k;
  }
  let sum = 0, peak = 0;
  for (const v of out) { sum += v * v; peak = Math.max(peak, Math.abs(v)); }
  const k = Math.min(0.15 / (Math.sqrt(sum / out.length) || 1), 0.85 / (peak || 1));
  for (let i = 0; i < out.length; i++) out[i]! *= k;
  return out;
}

/** Sings with `who`'s voice (「你」: the player's); the returned function stops it. */
export function singSong(ctx: AudioContext, out: AudioNode, who: string): () => void {
  const data = renderSong(voiceOf(who) ?? YOU), buf = ctx.createBuffer(1, data.length, RATE);
  buf.copyToChannel(data, 0);
  const src = ctx.createBufferSource(), gain = ctx.createGain();
  src.buffer = buf;
  gain.gain.value = 0.75;
  src.connect(gain).connect(out);
  src.start();
  src.onended = () => gain.disconnect();
  return () => { gain.gain.setTargetAtTime(0, ctx.currentTime, 0.04); src.stop(ctx.currentTime + 0.25); };
}
