/**
 * Live CRT phosphor effects ported from the 2D yaPDP terminal stylesheet
 * (phosphor-shimmer, crt-flicker, crt-jitter, crt-roll, crt-scanline-shimmer).
 *
 * Every factor is a pure, deterministic function of elapsed seconds, so the
 * device tick, the unit tests and the GLB export all agree on the same frame.
 * This module must stay free of THREE / DOM / WebGL imports.
 */

/** opacity 1 <-> 0.97, 4 s, ease-in-out */
export const PHOSPHOR_SHIMMER_PERIOD = 4;
export const PHOSPHOR_SHIMMER_DEPTH = 0.03;
/** brightness(1) <-> brightness(0.96), 0.09 s, steps(2) */
export const CRT_FLICKER_PERIOD = 0.09;
export const CRT_FLICKER_DEPTH = 0.04;
/** +-1 px horizontal micro-jerks inside an 8 s loop, steps(1, end) */
export const CRT_JITTER_PERIOD = 8;
export const CRT_JITTER_PX = 1;
/** 40% tall band sweeping the tube over 6 s, linear */
export const CRT_ROLL_PERIOD = 6;
export const CRT_ROLL_BAND_HEIGHT = 0.4;
export const CRT_ROLL_INTENSITY = 1;
/** scanline opacity 1 <-> 0.85, 0.18 s, steps(2) */
export const SCANLINE_SHIMMER_PERIOD = 0.18;
export const SCANLINE_SHIMMER_DEPTH = 0.15;
/**
 * Scanlines are baked into the phosphor canvas texture, so their shimmer is
 * folded into the whole-screen emissive multiplier: the raw 15% band is damped
 * so the raster breathes instead of strobing the text.
 */
export const SCANLINE_SHIMMER_EMISSIVE_WEIGHT = 0.4;
/**
 * Horizontal jitter amplitude in screen-UV units. The raster canvas is 1440 px
 * wide, so 0.0012 UV is about 1.7 canvas px - the same relative displacement
 * one CSS pixel of the 2D terminal has on a ~900 px wide terminal box.
 */
export const CRT_JITTER_UV_AMPLITUDE = 0.0012;
/** Elapsed time of the deterministic nominal frame used for GLB export. */
export const CRT_FX_IDLE_TIME = 0;

const TAU = Math.PI * 2;

const wrap = (t: number, period: number): number => {
  const rest = t % period;
  return rest < 0 ? rest + period : rest;
};

/** Phosphor shimmer multiplier in [1 - depth, 1]: cosine ease-in-out breath. */
export function phosphorShimmerFactor(t: number): number {
  const phase = wrap(t, PHOSPHOR_SHIMMER_PERIOD) / PHOSPHOR_SHIMMER_PERIOD;
  const breath = 0.5 - 0.5 * Math.cos(TAU * phase);
  return 1 - PHOSPHOR_SHIMMER_DEPTH * breath;
}

/** High-voltage flicker multiplier: 1 <-> 1 - depth on alternating half periods. */
export function crtFlickerFactor(t: number): number {
  const half = CRT_FLICKER_PERIOD / 2;
  const step = Math.floor(wrap(t, CRT_FLICKER_PERIOD) / half);
  return step === 0 ? 1 : 1 - CRT_FLICKER_DEPTH;
}

/** Scanline shimmer multiplier: 1 <-> 1 - depth on alternating half periods. */
export function scanlineShimmerFactor(t: number): number {
  const half = SCANLINE_SHIMMER_PERIOD / 2;
  const step = Math.floor(wrap(t, SCANLINE_SHIMMER_PERIOD) / half);
  return step === 0 ? 1 : 1 - SCANLINE_SHIMMER_DEPTH;
}

/**
 * Horizontal hold jerk in CSS-pixel units: 0 except the 91-92% (+1 px) and
 * 95-96% (-1 px) keyframe slots of the 8 s loop.
 */
export function crtJitterOffset(t: number): number {
  const phase = wrap(t, CRT_JITTER_PERIOD) / CRT_JITTER_PERIOD;
  if (phase >= 0.91 && phase < 0.92) return CRT_JITTER_PX;
  if (phase >= 0.95 && phase < 0.96) return -CRT_JITTER_PX;
  return 0;
}

/**
 * Raster texture UV offset matching the jerk, already signed for
 * `texture.offset.x`: a negative UV offset moves the sampled image to the right.
 */
export function crtJitterUvOffset(t: number): number {
  return -crtJitterOffset(t) * CRT_JITTER_UV_AMPLITUDE;
}

export interface CrtRollParams {
  /** Band centre in screen-UV v (0 = bottom edge of the raster, 1 = top edge). */
  position: number;
  /** Band strength multiplier; 0 turns the sweep off. */
  intensity: number;
}

/**
 * Vertical-hold roll band: a 40% tall band travels from just above the tube to
 * just below it (top to bottom, as in the 2D keyframes translateY(-100% -> 250%)).
 * Both ends of the loop sit fully outside the raster, so the wrap is invisible.
 */
export function crtRollParams(t: number): CrtRollParams {
  const phase = wrap(t, CRT_ROLL_PERIOD) / CRT_ROLL_PERIOD;
  const centreFromTop = -CRT_ROLL_BAND_HEIGHT / 2 + phase * (1 + CRT_ROLL_BAND_HEIGHT);
  return { position: 1 - centreFromTop, intensity: CRT_ROLL_INTENSITY };
}

export interface CrtEmissiveOptions {
  /** Fold the scanline shimmer into the emissive multiplier (default true). */
  scanlineShimmer?: boolean;
}

/**
 * Combined screen emissive multiplier: shimmer * flicker * damped scanline
 * shimmer. At CRT_FX_IDLE_TIME it is exactly 1 (nominal brightness).
 */
export function crtEmissiveFactor(t: number, options: CrtEmissiveOptions = {}): number {
  const base = phosphorShimmerFactor(t) * crtFlickerFactor(t);
  if (options.scanlineShimmer === false) return base;
  const scanlineDip = 1 - scanlineShimmerFactor(t);
  return base * (1 - scanlineDip * SCANLINE_SHIMMER_EMISSIVE_WEIGHT);
}

export interface CrtFxFrame {
  /** Multiplier applied to the screen material nominal emissiveIntensity. */
  emissiveFactor: number;
  /** Screen texture `offset.x` for the horizontal jerk. */
  jitterUv: number;
  /** Roll band placement/strength. */
  roll: CrtRollParams;
}

/** Complete deterministic CRT effect state for the given elapsed time. */
export function crtFxFrame(t: number): CrtFxFrame {
  return {
    emissiveFactor: crtEmissiveFactor(t),
    jitterUv: crtJitterUvOffset(t),
    roll: crtRollParams(t),
  };
}
