/**
 * Procedural Web Audio API sound synthesizer for the historical DEC LP11 line printer.
 * Zero external audio files — synthesizes mechanical pushbutton clicks, impact hammer bursts,
 * single-step tractor line feeds, and continuous rapid form-feed slew.
 */

let audioCtx: AudioContext | null = null;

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

/** Crisp heavy 1970s bezel pushbutton click. */
export function playPanelButtonClick(): void {
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const bufLen = Math.floor(ctx.sampleRate * 0.022);
  const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < bufLen; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.2));
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buf;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1480;
  filter.Q.value = 1.4;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.12, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  noise.start(now);

  const osc = ctx.createOscillator();
  const oscGain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(190, now);
  osc.frequency.exponentialRampToValueAtTime(68, now + 0.032);
  oscGain.gain.setValueAtTime(0.09, now);
  oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.034);
  osc.connect(oscGain);
  oscGain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.036);
}

/** Authentic muffled impact drum hammer burst + single line feed advance. */
export function playPrintLineSound(charCount = 40): void {
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const density = Math.min(1, Math.max(0.15, charCount / 60));

  // Rapid burst of 4-5 muffled drum hammer impacts
  const hits = 4 + Math.round(density * 3);
  for (let i = 0; i < hits; i++) {
    const t = now + i * 0.017 + Math.random() * 0.004;
    const len = Math.floor(ctx.sampleRate * 0.012);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let j = 0; j < len; j++) {
      data[j] = (Math.random() * 2 - 1) * Math.exp(-j / (len * 0.25));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 950 + Math.random() * 750;
    bp.Q.value = 2.0;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.08 * (0.65 + 0.35 * density), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.012);

    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(t);
  }

  // Acoustic hood damped low mechanical thud
  const osc = ctx.createOscillator();
  const og = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(118, now);
  osc.frequency.exponentialRampToValueAtTime(54, now + 0.09);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 240;

  og.gain.setValueAtTime(0.075, now);
  og.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

  osc.connect(lp);
  lp.connect(og);
  og.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.12);

  // Follow-up crisp tractor feed ratchet tick
  playLineFeedSound(0.09);
}

/** Crisp single-line tractor feed ratchet advance. */
export function playLineFeedSound(delaySec = 0): void {
  const ctx = getCtx();
  if (!ctx) return;

  const t = ctx.currentTime + delaySec;
  const dur = 0.065;
  const bufLen = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < bufLen; i++) {
    const env = Math.sin((i / bufLen) * Math.PI);
    const mod = 0.55 + 0.45 * Math.sin((i / ctx.sampleRate) * 2 * Math.PI * 110);
    data[i] = (Math.random() * 2 - 1) * env * mod;
  }

  const src = ctx.createBufferSource();
  src.buffer = buf;

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1850;
  bp.Q.value = 1.8;

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.055, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);

  src.connect(bp);
  bp.connect(g);
  g.connect(ctx.destination);
  src.start(t);
}

/** Continuous high-speed tractor form feed slew sound with paper flutter. */
export function playFormFeedSound(linesAdvanced = 30): void {
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const dur = Math.min(0.68, Math.max(0.28, linesAdvanced * 0.011));
  const bufLen = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < bufLen; i++) {
    const frac = i / bufLen;
    const env = Math.min(1, frac * 12) * Math.min(1, (1 - frac) * 7);
    const flutter = 0.5 + 0.5 * Math.sin((i / ctx.sampleRate) * 2 * Math.PI * 48);
    data[i] = (Math.random() * 2 - 1) * env * flutter;
  }

  const src = ctx.createBufferSource();
  src.buffer = buf;

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1400, now);
  bp.frequency.exponentialRampToValueAtTime(2200, now + dur * 0.25);
  bp.frequency.exponentialRampToValueAtTime(1250, now + dur);
  bp.Q.value = 1.4;

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.095, now);
  g.gain.exponentialRampToValueAtTime(0.002, now + dur);

  src.connect(bp);
  bp.connect(g);
  g.connect(ctx.destination);
  src.start(now);

  // Subtle motor slew whine
  const osc = ctx.createOscillator();
  const og = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(150, now);
  osc.frequency.exponentialRampToValueAtTime(340, now + dur * 0.2);
  osc.frequency.setValueAtTime(340, now + dur * 0.78);
  osc.frequency.exponentialRampToValueAtTime(120, now + dur);

  og.gain.setValueAtTime(0.001, now);
  og.gain.linearRampToValueAtTime(0.032, now + dur * 0.15);
  og.gain.exponentialRampToValueAtTime(0.001, now + dur);

  osc.connect(og);
  og.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}
