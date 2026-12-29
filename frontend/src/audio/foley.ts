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
  /** Per frame: the engine of the YAMAHA R3 under you: idling at speed 0 (m/s), up and down through the gears. `level` 0 = running but unheard. */
  engine(running: boolean, level: number, speed: number, throttle: boolean): void;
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
  const ease = (p: AudioParam, to: number, time = 0.07): void => { p.setTargetAtTime(to, ctx.currentTime, time); };

  // The R3 (使用者 2026-12-29：雙缸跑車聲): a parallel twin with a 180° crank. In the two turns of a cycle the second cylinder
  // fires half a turn after the first and then there is a gap of one and a half: the uneven beat of these engines.
  const CYCLES = 48;
  /** A run of cycles as heard at `rpm`; played faster or slower for other revs. `ring`: the pipe's note (Hz), `fall`: how fast each beat dies (s). */
  const twin = (rpm: number, ring: number, fall: number): AudioBuffer => {
    const rate = ctx.sampleRate, cycle = (120 / rpm) * rate, len = Math.round(CYCLES * cycle), buf = ctx.createBuffer(1, len, rate), d = buf.getChannelData(0);
    for (let i = 0; i < CYCLES; i++) for (const [turn, power] of [[0, 1], [0.25, 0.86]] as const) {
      const at = Math.round((i + turn + (Math.random() - 0.5) * 0.008) * cycle) + len, loud = vary(power, 0.07), w = (vary(ring, 0.015) * 2 * Math.PI) / rate;
      let puff = 0;
      for (let k = 0; k < rate * fall * 6; k++) {
        const t = k / rate;
        puff += (Math.random() * 2 - 1 - puff) * 0.35;
        d[(at + k) % len]! += loud * Math.min(1, t / 0.0006) * (Math.exp(-t / fall) * (0.7 * Math.sin(w * k) + 0.32 * Math.sin(w * 2.03 * k + 0.6) + 0.16 * Math.sin(w * 3.9 * k)) + 0.4 * puff * Math.exp(-t / (fall * 0.45)));
      }
    }
    let top = 0;
    for (const v of d) top = Math.max(top, Math.abs(v));
    for (let k = 0; k < len; k++) d[k]! /= top;
    return buf;
  };
  const LOW_RPM = 2400, HIGH_RPM = 7500, IDLE = 1400, REDLINE = 11500;
  /** Speed (m/s) at the red line in each of the six gears. */
  const GEARS = [6.5, 10.5, 15, 19.5, 24, 28.5];
  interface Twin { low: Loop; high: Loop; tone: BiquadFilterNode; pipe: GainNode; intake: Loop; intakeTone: BiquadFilterNode; valves: Loop }
  let r3: Twin | null = null;
  const twinParts = (): Twin => {
    if (r3) return r3;
    const pipe = ctx.createGain(), tone = ctx.createBiquadFilter(), body = ctx.createBiquadFilter(), rasp = ctx.createWaveShaper();
    pipe.gain.value = 0;
    tone.type = 'lowpass'; tone.frequency.value = 700; tone.Q.value = 0.7;
    body.type = 'peaking'; body.frequency.value = 210; body.Q.value = 0.9; body.gain.value = 5; // the silencer's own note stays put as the revs climb
    const curve = new Float32Array(513);
    for (let i = 0; i < 513; i++) { const x = i / 256 - 1; curve[i] = Math.tanh(2.4 * x + 0.25) - Math.tanh(0.25); }
    rasp.curve = curve;
    rasp.connect(body).connect(tone).connect(pipe).connect(out);
    const layer = (buffer: AudioBuffer): Loop => {
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buffer; src.loop = true; g.gain.value = 0;
      src.connect(g).connect(rasp); src.start();
      return { src, g };
    };
    const lowRun = twin(LOW_RPM, 118, 0.011);
    const intakeSrc = ctx.createBufferSource(), intakeTone = ctx.createBiquadFilter(), intakeGain = ctx.createGain();
    intakeSrc.buffer = noise; intakeSrc.loop = true; intakeTone.type = 'bandpass'; intakeTone.frequency.value = 500; intakeTone.Q.value = 1.1; intakeGain.gain.value = 0;
    intakeSrc.connect(intakeTone).connect(intakeGain).connect(out); intakeSrc.start();
    return (r3 = { low: layer(lowRun), high: layer(twin(HIGH_RPM, 265, 0.0042)), tone, pipe, intake: { src: intakeSrc, g: intakeGain }, intakeTone, valves: loop(lowRun, 'highpass', 3200) });
  };
  let engineOn = false, catches = 0, gear = 0, shifted = 0, revsNow = IDLE, lastFrame = 0, wasOpen = false, steady = 0;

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
    engine(running, level, speed, throttle) {
      const now = ctx.currentTime;
      if (!running) {
        if (!engineOn) return;
        engineOn = false;
        const e = twinParts();
        for (const g of [e.pipe.gain, e.intake.g.gain, e.valves.g.gain]) ease(g, 0, 0.1);
        for (const l of [e.low, e.high]) ease(l.src.playbackRate, 0.12, 0.14); // running down
        return;
      }
      const e = twinParts();
      if (!engineOn) { // the electric starter spins it over, then it catches with a blip
        engineOn = true;
        catches = now + 0.5; gear = 0; shifted = now; revsNow = 3300; lastFrame = now; wasOpen = false; steady = 0;
        hiss('bandpass', 1500, 3, 0.05 * level, 0.5, 0, 1900, 0.03);
        for (let i = 0; i < 6; i++) tone('sawtooth', vary(210, 0.03), 175, 0.028 * level, 0.075, i * 0.08);
      }
      const dt = Math.min(0.1, Math.max(0, now - lastFrame));
      lastFrame = now;
      if (now < catches) return;
      // One gear at a time: up near the red line, or once the speed settles; down when it bogs.
      const inGear = (g: number): number => (speed / GEARS[g]!) * REDLINE;
      steady = throttle && Math.abs(inGear(gear) - revsNow) < 500 ? steady + dt : 0;
      if (now - shifted > 0.3) {
        const up = gear < GEARS.length - 1 && (inGear(gear) > REDLINE * 0.9 || (steady > 0.9 && inGear(gear + 1) > 4800));
        const down = gear > 0 && inGear(gear) < (throttle ? 4600 : 3400);
        if (up || down) { gear += up ? 1 : -1; shifted = now; steady = 0; if (down && speed > 3) revsNow += 900; }
      }
      const cut = now - shifted < 0.075 && speed > 3; // the ignition drops out for the change
      const wanted = Math.min(REDLINE, Math.max(inGear(gear), throttle ? 4300 : IDLE)); // the clutch slips when pulling away
      revsNow += (wanted - revsNow) * (1 - Math.exp(-dt / (wanted > revsNow ? 0.09 : 0.16)));
      const revs = revsNow * (1 + Math.sin(now * 9) * (revsNow < 1800 ? 0.012 : 0.002)), high = Math.min(1, Math.max(0, (revs - 2600) / 2800)), pace = revs / REDLINE;
      ease(e.low.src.playbackRate, revs / LOW_RPM, 0.02);
      ease(e.high.src.playbackRate, revs / HIGH_RPM, 0.02);
      ease(e.valves.src.playbackRate, revs / LOW_RPM, 0.02);
      ease(e.low.g.gain, 0.75 * Math.cos((high * Math.PI) / 2), 0.03);
      ease(e.high.g.gain, 0.8 * Math.sin((high * Math.PI) / 2), 0.03);
      ease(e.tone.frequency, 520 + 2300 * pace + (throttle ? 1100 : 0), 0.05);
      ease(e.pipe.gain, cut ? 0.05 * level : level * (throttle ? 0.105 + 0.07 * pace : 0.125), cut ? 0.012 : 0.035);
      ease(e.intakeTone.frequency, 380 + 1100 * pace, 0.05);
      ease(e.intake.g.gain, throttle && !cut ? level * (0.02 + 0.07 * pace) : 0, 0.05);
      ease(e.valves.g.gain, level * 0.03, 0.08);
      // Shutting the throttle at high revs: a few pops in the pipe.
      if (wasOpen && !throttle && revsNow > 6000) for (let i = 0; i < 3; i++) hiss('bandpass', vary(420, 0.25), 1.2, vary(0.16, 0.3) * level, 0.06, 0.08 + i * vary(0.11, 0.35), 180, 0.002);
      wasOpen = throttle;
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
