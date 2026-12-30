/**
 * Procedural Web Audio synthesizer for the iconic electromechanical Teletype Model 33 ASR:
 *  - Heavy typebox solenoid strike clatter
 *  - Spring-loaded carriage return zip & frame clank
 *  - Ratchet line-feed platen click
 *  - Authentic dual-harmonic brass mechanical BELL cup
 *  - Paper tape punch die ka-chunk & starwheel reader tick
 *  - Subtle 60Hz internal AC motor hum bed when powered
 */

let audioCtx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;
let motorGain: GainNode | null = null;
let motorOsc: OscillatorNode | null = null;
let motorOsc2: OscillatorNode | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const len = Math.floor(ctx.sampleRate * 0.4);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    ch[i] = Math.random() * 2 - 1;
  }
  noiseBuf = buf;
  return buf;
}

export function setMotorHum(active: boolean): void {
  const ctx = audioCtx;
  if (!active) {
    if (motorGain && ctx) {
      motorGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
    }
    return;
  }
  const c = getCtx();
  if (!c) return;
  if (!motorGain) {
    motorGain = c.createGain();
    motorGain.gain.value = 0.0001;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 210;

    motorOsc = c.createOscillator();
    motorOsc.type = 'sawtooth';
    motorOsc.frequency.value = 60;

    motorOsc2 = c.createOscillator();
    motorOsc2.type = 'triangle';
    motorOsc2.frequency.value = 120;

    motorOsc.connect(lp);
    motorOsc2.connect(lp);
    lp.connect(motorGain);
    motorGain.connect(c.destination);
    motorOsc.start();
    motorOsc2.start();
  }
  motorGain.gain.setTargetAtTime(0.018, c.currentTime, 0.14);
}

export function playTypeStrike(isSpace = false): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Sharp metallic hammer-on-platen transient
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(isSpace ? 950 : 1850 + Math.random() * 320, now);
  bp.Q.value = 1.4;
  const g = ctx.createGain();
  g.gain.setValueAtTime(isSpace ? 0.09 : 0.14, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + (isSpace ? 0.032 : 0.044));
  src.connect(bp);
  bp.connect(g);
  g.connect(ctx.destination);
  src.start(now, Math.random() * 0.2, 0.05);

  // Heavy cast-iron chassis thump
  const osc = ctx.createOscillator();
  const og = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(isSpace ? 135 : 210 + Math.random() * 35, now);
  osc.frequency.exponentialRampToValueAtTime(64, now + 0.036);
  og.gain.setValueAtTime(isSpace ? 0.08 : 0.11, now);
  og.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
  osc.connect(og);
  og.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.048);
}

export function playCarriageReturn(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Spring ratchet zip
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1400, now);
  bp.frequency.linearRampToValueAtTime(620, now + 0.14);
  bp.Q.value = 2.0;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.06, now);
  g.gain.linearRampToValueAtTime(0.11, now + 0.11);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
  src.connect(bp);
  bp.connect(g);
  g.connect(ctx.destination);
  src.start(now, 0.02, 0.2);

  // Heavy left-stop thud
  const thud = ctx.createOscillator();
  const tg = ctx.createGain();
  thud.type = 'square';
  thud.frequency.setValueAtTime(130, now + 0.11);
  thud.frequency.exponentialRampToValueAtTime(42, now + 0.19);
  tg.gain.setValueAtTime(0.0001, now);
  tg.gain.setValueAtTime(0.12, now + 0.11);
  tg.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 320;
  thud.connect(lp);
  lp.connect(tg);
  tg.connect(ctx.destination);
  thud.start(now);
  thud.stop(now + 0.22);
}

export function playLineFeed(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1100;
  bp.Q.value = 2.2;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.09, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
  src.connect(bp);
  bp.connect(g);
  g.connect(ctx.destination);
  src.start(now, 0.05, 0.06);
}

/** Authentic Teletype Model 33 dual-partial brass bell ring (CTRL+G / margin col 64) */
export function playTeletypeBell(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const partials = [
    { freq: 1790, gain: 0.14, decay: 0.95 },
    { freq: 3590, gain: 0.08, decay: 0.55 },
    { freq: 5210, gain: 0.04, decay: 0.28 },
  ];
  for (const p of partials) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(p.freq, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(p.gain, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + p.decay);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + p.decay + 0.02);
  }
}

export function playTapePunch(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const hp = ctx.createBiquadFilter();
  hp.type = 'bandpass';
  hp.frequency.value = 2650;
  hp.Q.value = 1.8;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.085, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
  src.connect(hp);
  hp.connect(g);
  g.connect(ctx.destination);
  src.start(now, 0.01, 0.035);
}

export function playSwitchClick(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(420, now);
  osc.frequency.exponentialRampToValueAtTime(140, now + 0.022);
  g.gain.setValueAtTime(0.08, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.028);
}
