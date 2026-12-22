/**
 * 打哈欠：a breath drawn in, then a small "haa–aah" that rises, sinks and closes to an "oh".
 * Synthesised (a buzzing voice and breath noise through two moving vowel resonances), about 1.7 s.
 */
export function playYawn(ctx: BaseAudioContext, out: AudioNode): void {
  const t = ctx.currentTime, end = t + 1.75, vary = 0.94 + Math.random() * 0.12;
  const bus = ctx.createGain();
  bus.gain.value = 2.2;
  bus.connect(out);

  const len = Math.floor(ctx.sampleRate * 1.75), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const air = ctx.createBufferSource(), airGain = ctx.createGain();
  air.buffer = buf;
  airGain.gain.setValueAtTime(0.0001, t);
  airGain.gain.linearRampToValueAtTime(0.16, t + 0.3); // in
  airGain.gain.linearRampToValueAtTime(0.03, t + 0.48);
  airGain.gain.linearRampToValueAtTime(0.09, t + 0.75); // out, with the voice
  airGain.gain.linearRampToValueAtTime(0.0001, end);
  air.connect(airGain);

  const voice = ctx.createOscillator(), voiceGain = ctx.createGain(), wob = ctx.createOscillator(), depth = ctx.createGain();
  voice.type = 'sawtooth';
  voice.frequency.setValueAtTime(330 * vary, t + 0.42);
  voice.frequency.linearRampToValueAtTime(470 * vary, t + 0.72);
  voice.frequency.exponentialRampToValueAtTime(215 * vary, end);
  wob.frequency.value = 5.5;
  depth.gain.value = 7;
  wob.connect(depth).connect(voice.frequency);
  voiceGain.gain.setValueAtTime(0.0001, t + 0.42);
  voiceGain.gain.linearRampToValueAtTime(0.3, t + 0.68);
  voiceGain.gain.linearRampToValueAtTime(0.2, t + 1.15);
  voiceGain.gain.linearRampToValueAtTime(0.0001, end);
  voice.connect(voiceGain);

  // The mouth opens wide (ah), then closes (oh).
  for (const [closed, open, last, gain] of [[500, 1050, 480, 1], [1200, 1650, 900, 0.6]] as const) {
    const f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'bandpass';
    f.Q.value = 3.5;
    f.frequency.setValueAtTime(closed, t);
    f.frequency.linearRampToValueAtTime(open, t + 0.8);
    f.frequency.linearRampToValueAtTime(last, end);
    g.gain.value = gain;
    airGain.connect(f);
    voiceGain.connect(f);
    f.connect(g).connect(bus);
  }
  air.start(t);
  air.stop(end);
  for (const o of [voice, wob]) { o.start(t + 0.42); o.stop(end); }
}
