/**
 * 走路、跑步、騎腳踏車、開關門的音效（使用者 2026-12-21）：filtered noise and short tones made on the spot, no files.
 * Every sound varies a little so a long walk does not sound like a machine.
 */
export type Surface = 'hard' | 'grass' | 'indoor';
export type DoorKind = 'slide' | 'swing' | 'gate';

export interface Foley {
  /** One footfall. */
  step(surface: Surface, how: 'walk' | 'run' | 'crouch'): void;
  door(kind: DoorKind, opening: boolean, volume?: number): void;
  /** Per frame: the bike under you (speed in m/s, 0 = none): the chain while you pedal, the freewheel while you coast. */
  bike(speed: number, pedalling: boolean): void;
  /** Per frame: the 嗶、嗶 of a scooter or car backing up. */
  reversing(on: boolean): void;
}

const CHAIN_LINKS = 22; // clicks per turn of the pedals
const CHAIN_TURNS = 3; // turns in the loop, so it does not repeat every second
const vary = (v: number, by = 0.12): number => v * (1 + (Math.random() * 2 - 1) * by);

export function createFoley(ctx: AudioContext, out: AudioNode): Foley {
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  /** Noise through one filter: attack, then a fade; `to` sweeps the filter. */
  const hiss = (type: BiquadFilterType, freq: number, q: number, gain: number, dur: number, at = 0, to = freq, attack = 0.004): void => {
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noise;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to !== freq) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 1.2);
    src.stop(t + dur + 0.02);
  };
  const tone = (type: OscillatorType, from: number, to: number, gain: number, dur: number, at = 0): void => {
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
  };

  /** A loop of small metal clicks, `count` of them over `secs`; `loud(i)` weighs each one. */
  const clicks = (count: number, secs: number, partials: readonly number[], decay: number, loud: (i: number) => number): AudioBuffer => {
    const rate = ctx.sampleRate, len = Math.round(secs * rate), buf = ctx.createBuffer(1, len, rate), d = buf.getChannelData(0);
    for (let i = 0; i < count; i++) {
      const at = Math.round(((i + Math.random() * 0.16) / count) * len), g = loud(i), fall = vary(decay, 0.25) * rate;
      const tones = partials.map((f) => (vary(f, 0.05) * 2 * Math.PI) / rate);
      for (let k = 0; k < fall * 6; k++) {
        const fade = Math.exp(-k / fall) * Math.min(1, k / 12);
        let v = (Math.random() * 2 - 1) * 0.5 * Math.exp(-k / (fall * 0.35));
        for (let n = 0; n < tones.length; n++) v += Math.sin(tones[n]! * k) / (n + 1.4);
        d[(at + k) % len]! += v * fade * g;
      }
    }
    return buf;
  };

  // The bike: running loops, silent while you are not riding.
  interface Loop { src: AudioBufferSourceNode; g: GainNode }
  let ride: { chain: Loop; wheel: Loop; tyre: Loop } | null = null;
  const loop = (buffer: AudioBuffer, type: BiquadFilterType, freq: number): Loop => {
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buffer;
    src.loop = true;
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = 0.6;
    g.gain.value = 0;
    src.connect(f).connect(g).connect(out);
    src.start();
    return { src, g };
  };
  const riding = (): NonNullable<typeof ride> => (ride ??= {
    // Links running onto the chainring: each push of a pedal pulls the chain tighter, and one stiff link knocks every turn.
    chain: loop(clicks(CHAIN_LINKS * CHAIN_TURNS, CHAIN_TURNS, [2350, 3900, 5600], 0.007, (i) => {
      const link = i % CHAIN_LINKS;
      return link === 5 ? 1.25 : vary(0.62 + 0.3 * Math.sin((link / CHAIN_LINKS) * 4 * Math.PI), 0.25);
    }), 'highpass', 1100),
    // The pawls of the freewheel: lighter, higher and even.
    wheel: loop(clicks(36, 2, [4300, 6700], 0.004, () => vary(0.8, 0.1)), 'highpass', 2200),
    tyre: loop(noise, 'bandpass', 520),
  });
  const ease = (p: AudioParam, to: number): void => { p.setTargetAtTime(to, ctx.currentTime, 0.07); };

  let nextBeep = 0;
  /** One even beep, without the fade of `tone`. */
  const beep = (): void => {
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = 1180;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.07, t + 0.01);
    g.gain.setValueAtTime(0.07, t + 0.24);
    g.gain.linearRampToValueAtTime(0, t + 0.27);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.3);
  };

  return {
    step(surface, how) {
      // Light rubber soles: mostly the brush of the shoe, hardly any thump (使用者：太重了，放輕一點).
      const v = vary(how === 'run' ? 2.2 : how === 'crouch' ? 0.7 : 1.75, 0.18), run = how === 'run';
      if (surface === 'grass') {
        hiss('lowpass', vary(1300), 0.5, 0.075 * v, run ? 0.09 : 0.12, 0, 900, 0.012);
        hiss('bandpass', vary(3600), 0.7, 0.026 * v, 0.1, 0.015);
        return;
      }
      const f = surface === 'indoor' ? 1500 : 2000;
      tone('sine', vary(run ? 165 : 150), 90, 0.03 * v, 0.05); // heel
      hiss('bandpass', vary(f), 0.8, 0.085 * v, run ? 0.05 : 0.06, 0, f * 0.8, 0.008);
      if (surface === 'indoor') tone('triangle', vary(430), 320, 0.01 * v, 0.045); // the floor rings a little
      if (!run) hiss('bandpass', vary(f * 1.25), 0.9, 0.035 * v, 0.045, vary(0.055), f, 0.008); // then the toes
    },
    door(kind, opening, volume = 1) {
      const v = volume;
      if (kind === 'slide') {
        // The motor and the leaf along its rail, then a soft stop.
        hiss('bandpass', opening ? 320 : 620, 1.2, 0.2 * v, 0.6, 0, opening ? 680 : 300, 0.09);
        tone('sine', opening ? 88 : 104, opening ? 104 : 84, 0.07 * v, 0.58);
        tone('triangle', 130, 62, (opening ? 0.12 : 0.24) * v, 0.1, 0.56);
        return;
      }
      if (kind === 'gate') {
        // Iron: rattling along, then a clank.
        for (let i = 0; i < 6; i++) hiss('bandpass', vary(1500, 0.25), 3, 0.11 * v, 0.05, i * 0.085);
        tone('square', 410, 380, 0.05 * v, 0.16, 0.55);
        tone('triangle', 640, 600, (opening ? 0.06 : 0.14) * v, 0.28, 0.55);
        return;
      }
      const click = (at: number, g: number): void => hiss('highpass', 2600, 0.8, g * v, 0.02, at);
      if (opening) {
        click(0, 0.17);
        click(0.07, 0.13);
        hiss('bandpass', 420, 0.8, 0.09 * v, 0.42, 0.08, 760, 0.08); // the air it moves
        for (let i = 0; i < 4; i++) tone('sawtooth', vary(205, 0.05) + i * 16, vary(225, 0.05) + i * 16, 0.014 * v, 0.07, 0.12 + i * 0.075); // hinges
      } else {
        hiss('bandpass', 700, 0.8, 0.08 * v, 0.28, 0, 380, 0.06);
        tone('sine', 135, 52, 0.5 * v, 0.17, 0.26); // into the frame
        hiss('lowpass', 900, 0.6, 0.32 * v, 0.08, 0.26);
        click(0.31, 0.14);
      }
    },
    reversing(on) {
      if (!on || ctx.currentTime < nextBeep) return;
      nextBeep = ctx.currentTime + 0.62;
      beep();
    },
    bike(speed, pedalling) {
      if (speed < 0.3) {
        if (ride) for (const l of [ride.chain, ride.wheel, ride.tyre]) ease(l.g.gain, 0);
        return;
      }
      const r = riding(), pace = Math.min(1, speed / 16);
      ease(r.chain.g.gain, pedalling ? 0.09 + 0.04 * pace : 0);
      ease(r.chain.src.playbackRate, 0.65 + 0.6 * pace);
      ease(r.wheel.g.gain, pedalling ? 0 : 0.09);
      ease(r.wheel.src.playbackRate, 0.45 + 0.75 * pace);
      ease(r.tyre.g.gain, 0.012 * pace);
    },
  };
}
