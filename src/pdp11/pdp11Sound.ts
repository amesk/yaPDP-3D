let audioCtx: AudioContext | null = null;
let humGain: GainNode | null = null;
let humOscA: OscillatorNode | null = null;
let humOscB: OscillatorNode | null = null;
let humNoise: AudioBufferSourceNode | null = null;

function ensureCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/** Heavy DEC plastic paddle toggle switch snap (crisp mechanical click) */
export function playToggleSnap(up: boolean): void {
  const ctx = ensureCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Filtered noise burst for plastic-on-metal micro-switch transient
  const len = Math.floor(ctx.sampleRate * 0.022);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.0045));
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = up ? 2450 : 1920;
  filter.Q.value = 1.9;

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.32, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.022);

  src.connect(filter).connect(g).connect(ctx.destination);
  src.start(now);

  // Subtle chassis thump resonance
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(up ? 230 : 175, now);
  osc.frequency.exponentialRampToValueAtTime(70, now + 0.028);

  const og = ctx.createGain();
  og.gain.setValueAtTime(0.14, now);
  og.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
  osc.connect(og).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.032);
}

/** Heavy rotary knob detent clunk (ADDR SELECT / DATA SELECT) */
export function playRotaryDetent(): void {
  const ctx = ensureCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  osc.type = 'square';
  osc.frequency.setValueAtTime(420, now);
  osc.frequency.exponentialRampToValueAtTime(115, now + 0.035);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1100;

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.18, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.042);

  osc.connect(lp).connect(g).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.045);
}

/** Brass cylinder keylock rotation click */
export function playKeylockTurn(): void {
  const ctx = ensureCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  [0, 0.055].forEach((offset, i) => {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(i === 0 ? 1180 : 1640, now + offset);
    osc.frequency.exponentialRampToValueAtTime(i === 0 ? 440 : 620, now + offset + 0.04);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, now + offset);
    g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.045);

    osc.connect(g).connect(ctx.destination);
    osc.start(now + offset);
    osc.stop(now + offset + 0.048);
  });
}

/** Subtle PDP-11/70 H960 cooling fan & 60 Hz transformer ambient room hum */
export function setCabinetHum(active: boolean): void {
  if (!active) {
    if (humGain && audioCtx) {
      try {
        humGain.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.18);
      } catch {
        // Ignore teardown race
      }
    }
    return;
  }

  const ctx = ensureCtx();
  if (!ctx) return;

  if (!humGain) {
    humGain = ctx.createGain();
    humGain.gain.value = 0.0001;
    humGain.connect(ctx.destination);

    // 60Hz & 120Hz power supply hum
    humOscA = ctx.createOscillator();
    humOscA.type = 'sine';
    humOscA.frequency.value = 60;
    const gA = ctx.createGain();
    gA.gain.value = 0.24;
    humOscA.connect(gA).connect(humGain);
    humOscA.start();

    humOscB = ctx.createOscillator();
    humOscB.type = 'triangle';
    humOscB.frequency.value = 120;
    const gB = ctx.createGain();
    gB.gain.value = 0.07;
    humOscB.connect(gB).connect(humGain);
    humOscB.start();

    // Soft filtered air-flow fan hiss
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = Math.random() * 2 - 1;
    }
    humNoise = ctx.createBufferSource();
    humNoise.buffer = buf;
    humNoise.loop = true;

    const lp = ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.value = 340;
    lp.Q.value = 0.7;

    const gN = ctx.createGain();
    gN.gain.value = 0.42;
    humNoise.connect(lp).connect(gN).connect(humGain);
    humNoise.start();
  }

  humGain.gain.setTargetAtTime(0.055, ctx.currentTime, 0.35);
}

/** Mechanical latch sound when detaching or docking the front panel */
export function playPanelDetachSound(detaching: boolean): void {
  const ctx = ensureCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(detaching ? 160 : 95, now);
  osc.frequency.exponentialRampToValueAtTime(detaching ? 90 : 210, now + 0.14);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 480;

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.11, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

  osc.connect(lp).connect(g).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.18);
}
