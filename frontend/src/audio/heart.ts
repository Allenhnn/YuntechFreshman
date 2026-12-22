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
