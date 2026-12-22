/**
 * 考試偷看手機時的心跳聲（使用者 2026-12-22）: lub-dub, faster and harder the closer the teacher is to noticing.
 * Made on the spot, no file. The low thump alone is lost on phone and laptop speakers, so each beat also has a knock above it.
 */
export interface Heart {
  /** 0 calm … 1 about to be caught; null = no heartbeat. Cheap to call often. */
  set(tension: number | null): void;
}

const CALM = 0.68, PANIC = 0.36; // seconds between beats

export function createHeart(ctx: AudioContext, out: AudioNode): Heart {
  let tension: number | null = null;
  let timer = 0;
  let last = -Infinity;
  const thump = (at: number, from: number, to: number, gain: number, dur: number, type: OscillatorType): void => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + dur + 0.02);
  };
  const beat = (): void => {
    if (tension === null) { timer = 0; return; }
    const gap = CALM + (PANIC - CALM) * tension, hard = 0.75 + tension * 0.45, t = ctx.currentTime + 0.01;
    if (ctx.state === 'running') {
      last = t;
      for (const [at, k] of [[t, 1], [t + gap * 0.32, 0.7]] as const) {
        thump(at, 78, 42, 0.75 * hard * k, 0.17, 'sine');
        thump(at, 170, 85, 0.3 * hard * k, 0.09, 'triangle');
      }
    }
    timer = window.setTimeout(beat, gap * 1000);
  };
  return {
    set(v) {
      tension = v === null ? null : Math.max(0, Math.min(1, v));
      if (tension === null) { window.clearTimeout(timer); timer = 0; return; }
      // Tapping the key does not stack beats on top of each other.
      if (!timer) timer = window.setTimeout(beat, Math.max(0, last + PANIC - ctx.currentTime) * 1000);
    },
  };
}

/** 第三次被抓的驚嚇音效：a stab of clashing notes and a hiss over a low hit. Short, and held under full volume. */
export function playScare(ctx: AudioContext, out: AudioNode): void {
  const t = ctx.currentTime, bus = ctx.createGain(), limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -14;
  limit.ratio.value = 12;
  bus.gain.setValueAtTime(0.0001, t);
  bus.gain.exponentialRampToValueAtTime(0.6, t + 0.015);
  bus.gain.setValueAtTime(0.6, t + 0.55);
  bus.gain.exponentialRampToValueAtTime(0.0001, t + 1.35);
  bus.connect(limit).connect(out);
  for (const [hz, k] of [[587, 0.3], [622, 0.3], [932, 0.22], [1319, 0.16], [1397, 0.14]] as const) {
    const o = ctx.createOscillator(), g = ctx.createGain(), wob = ctx.createOscillator(), depth = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(hz * 0.8, t);
    o.frequency.exponentialRampToValueAtTime(hz * 1.12, t + 0.12);
    wob.frequency.value = 13;
    depth.gain.value = hz * 0.025;
    wob.connect(depth).connect(o.frequency);
    g.gain.value = k;
    o.connect(g).connect(bus);
    for (const n of [o, wob]) { n.start(t); n.stop(t + 1.4); }
  }
  const len = Math.floor(ctx.sampleRate * 0.5), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const hiss = ctx.createBufferSource(), hg = ctx.createGain();
  hiss.buffer = buf;
  hg.gain.value = 0.5;
  hiss.connect(hg).connect(bus);
  hiss.start(t);
  const low = ctx.createOscillator(), lg = ctx.createGain();
  low.frequency.setValueAtTime(130, t);
  low.frequency.exponentialRampToValueAtTime(38, t + 0.5);
  lg.gain.setValueAtTime(0.9, t);
  lg.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
  low.connect(lg).connect(bus);
  low.start(t);
  low.stop(t + 0.75);
}
