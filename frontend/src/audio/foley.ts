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
  /** Per frame: the bike under you (speed in m/s, 0 = none): tyres on the road, chain, freewheel ticking when you coast. */
  bike(speed: number, pedalling: boolean, dt: number): void;
}

const WHEEL_TURN = 2.1; // m per turn of the wheel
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

  // Tyres on the road: one running loop, silent while you are not riding.
  let roll: { f: BiquadFilterNode; g: GainNode } | null = null;
  let tick = 0;
  const rolling = (): { f: BiquadFilterNode; g: GainNode } => {
    if (roll) return roll;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noise;
    src.loop = true;
    f.type = 'bandpass';
    f.Q.value = 0.6;
    g.gain.value = 0;
    src.connect(f).connect(g).connect(out);
    src.start();
    return (roll = { f, g });
  };

  return {
    step(surface, how) {
      const v = vary(how === 'run' ? 1.4 : how === 'crouch' ? 0.35 : 1, 0.18), run = how === 'run';
      if (surface === 'grass') {
        hiss('lowpass', vary(1100), 0.5, 0.2 * v, run ? 0.09 : 0.12);
        hiss('bandpass', vary(3600), 0.7, 0.05 * v, 0.1, 0.015);
        tone('sine', vary(95), 55, 0.12 * v, 0.07);
        return;
      }
      const f = surface === 'indoor' ? 1500 : 2100;
      tone('sine', vary(run ? 140 : 120), 58, 0.2 * v, 0.07); // heel
      hiss('bandpass', vary(f), 0.9, 0.24 * v, run ? 0.045 : 0.055);
      if (surface === 'indoor') tone('triangle', vary(430), 300, 0.045 * v, 0.05); // the floor rings a little
      if (!run) hiss('bandpass', vary(f * 1.25), 1, 0.09 * v, 0.04, vary(0.055)); // then the toes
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
    bike(speed, pedalling, dt) {
      if (speed < 0.3) {
        if (roll) roll.g.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
        return;
      }
      const r = rolling();
      r.g.gain.setTargetAtTime(Math.min(0.1, 0.014 + speed * 0.0062), ctx.currentTime, 0.1);
      r.f.frequency.setTargetAtTime(380 + speed * 62, ctx.currentTime, 0.1);
      // Freewheel pawls while you coast, the chain while you pedal: so many clicks per turn of the wheel.
      tick += (speed / WHEEL_TURN) * (pedalling ? 5 : 13) * dt;
      let n = Math.min(3, Math.floor(tick));
      tick -= Math.floor(tick);
      while (n-- > 0) hiss('highpass', vary(pedalling ? 3000 : 4600), 1.2, pedalling ? 0.045 : 0.11, 0.012, Math.random() * 0.012);
    },
  };
}
