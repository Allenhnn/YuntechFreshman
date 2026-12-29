import { createThroat, glottis } from './throat';

/**
 * 用完保險套之後的十秒哀嚎（使用者 2026-12-29：痛苦呻吟聲）: comic groans of pain, 「哎唷！……嗚嗚……嘶……啊！」, in the player's voice.
 * Falling, shaky and hoarse, with air sucked in through the teeth between them.
 */
const RATE = 24000, SECS = 10;
const A = [840, 1280, 2800, 3600, 4600], I = [320, 2300, 3000, 3700, 4700], O = [500, 880, 2600, 3400, 4500], U = [370, 820, 2450, 3300, 4400], M = [280, 1100, 2300, 3200, 4300];

/** One cry: starts at `at` s, pitch (Hz) and vowels moved through evenly, how loud, how hoarse and how shaky. `hiss`: only breath, through the teeth. */
interface Cry { at: number; dur: number; hz: readonly number[]; v: readonly (readonly number[])[]; loud: number; rough: number; shake: number; hiss?: boolean }
const CRIES: readonly Cry[] = [
  { at: 0.1, dur: 0.32, hz: [360, 470, 420], v: [A, I], loud: 1, rough: 0.3, shake: 0 }, // 哎—
  { at: 0.42, dur: 0.85, hz: [430, 380, 240], v: [I, O, O], loud: 1, rough: 0.35, shake: 0.03 }, // 唷！
  { at: 1.5, dur: 0.55, hz: [0], v: [I], loud: 0.5, rough: 0, shake: 0, hiss: true }, // 嘶——
  { at: 2.2, dur: 1.35, hz: [270, 300, 250, 200], v: [U, O, U], loud: 0.75, rough: 0.35, shake: 0.06 }, // 嗚……
  { at: 3.8, dur: 0.34, hz: [380, 520, 400], v: [A, A], loud: 1, rough: 0.5, shake: 0 }, // 啊！
  { at: 4.3, dur: 0.95, hz: [230, 215, 180], v: [M, M], loud: 0.75, rough: 0.6, shake: 0.03 }, // 嗯……
  { at: 5.4, dur: 0.5, hz: [0], v: [I], loud: 0.5, rough: 0, shake: 0, hiss: true },
  { at: 6.0, dur: 0.3, hz: [340, 440, 400], v: [A, I], loud: 0.95, rough: 0.35, shake: 0 },
  { at: 6.3, dur: 0.38, hz: [400, 330], v: [I, O], loud: 0.95, rough: 0.35, shake: 0 },
  { at: 6.72, dur: 0.8, hz: [390, 340, 225], v: [O, O, U], loud: 0.9, rough: 0.45, shake: 0.05 }, // 哎唷喂……
  { at: 7.8, dur: 1.9, hz: [255, 275, 235, 205, 170], v: [U, O, U, M], loud: 0.65, rough: 0.35, shake: 0.08 }, // 嗚嗚嗚……
];

/** The value `u` (0–1) of the way along a list of points. */
const along = (list: readonly number[], u: number): number => {
  const p = Math.min(1, Math.max(0, u)) * (list.length - 1), i = Math.min(list.length - 2, Math.floor(p));
  return i < 0 ? list[0]! : list[i]! + (list[i + 1]! - list[i]!) * (p - i);
};

export function renderGroans(): Float32Array<ArrayBuffer> {
  const out = new Float32Array(SECS * RATE);
  for (const cry of CRIES) {
    const throat = createThroat(RATE, cry.v[0]!, 1.08), len = Math.floor(cry.dur * RATE), from = Math.floor(cry.at * RATE);
    let phase = 0, prev = 0, tilt = 0, crack = 1, high = 0;
    for (let i = 0; i < len && from + i < out.length; i++) {
      const t = i / RATE, u = i / len, noise = Math.random() * 2 - 1;
      const env = Math.min(1, t / 0.03) * Math.min(1, (cry.dur - t) / Math.min(0.25, cry.dur * 0.45));
      if (cry.hiss) { // through the teeth: only the top of the noise
        high += (noise - high) * 0.55;
        out[from + i]! += (noise - high) * 0.16 * cry.loud * Math.sin(Math.PI * u);
        continue;
      }
      if (i % 24 === 0) throat.shape(cry.v[Math.min(cry.v.length - 1, Math.floor(u * cry.v.length))]!, 0.05);
      const hz = along(cry.hz, u) * (1 + cry.shake * Math.sin(2 * Math.PI * 7.3 * t));
      phase += hz / RATE;
      if (phase >= 1) { phase -= 1; crack = 1 - cry.rough * Math.random(); } // every cycle a different strength: hoarse
      const flow = glottis(phase), slope = (flow - prev) * (RATE / (2 * Math.PI * hz)) * crack;
      prev = flow;
      const x = throat.step((slope + noise * 0.14 * flow) * env * (1 - cry.shake * 4 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 7.3 * t))));
      out[from + i]! += (x - 0.3 * tilt) * cry.loud;
      tilt = x;
    }
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const k = 0.75 / (peak || 1);
  for (let i = 0; i < out.length; i++) out[i]! *= k;
  return out;
}

/** Ten seconds of it; the returned function stops it. */
export function playGroans(ctx: AudioContext, out: AudioNode): () => void {
  const data = renderGroans(), buf = ctx.createBuffer(1, data.length, RATE);
  buf.copyToChannel(data, 0);
  const src = ctx.createBufferSource(), gain = ctx.createGain();
  src.buffer = buf;
  gain.gain.value = 0.7;
  src.connect(gain).connect(out);
  src.start();
  src.onended = () => gain.disconnect();
  return () => { gain.gain.setTargetAtTime(0, ctx.currentTime, 0.04); src.stop(ctx.currentTime + 0.25); };
}
