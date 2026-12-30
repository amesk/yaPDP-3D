import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  CRT_FX_IDLE_TIME,
  CRT_FLICKER_DEPTH,
  CRT_FLICKER_PERIOD,
  CRT_JITTER_PERIOD,
  CRT_JITTER_PX,
  CRT_JITTER_UV_AMPLITUDE,
  CRT_ROLL_BAND_HEIGHT,
  CRT_ROLL_PERIOD,
  PHOSPHOR_SHIMMER_DEPTH,
  PHOSPHOR_SHIMMER_PERIOD,
  SCANLINE_SHIMMER_DEPTH,
  SCANLINE_SHIMMER_EMISSIVE_WEIGHT,
  SCANLINE_SHIMMER_PERIOD,
  crtEmissiveFactor,
  crtFlickerFactor,
  crtFxFrame,
  crtJitterOffset,
  crtJitterUvOffset,
  crtRollParams,
  phosphorShimmerFactor,
  scanlineShimmerFactor,
} from '../src/scene/crtFx';

const EPS = 1e-9;
const approx = (actual: number, expected: number, eps = 1e-6): void => {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `expected ${expected} +- ${eps}, got ${actual}`,
  );
};

test('phosphor shimmer breathes between 1 and 0.97 over four seconds', () => {
  approx(phosphorShimmerFactor(0), 1);
  approx(phosphorShimmerFactor(PHOSPHOR_SHIMMER_PERIOD / 2), 1 - PHOSPHOR_SHIMMER_DEPTH);
  approx(phosphorShimmerFactor(PHOSPHOR_SHIMMER_PERIOD), 1);
  approx(phosphorShimmerFactor(PHOSPHOR_SHIMMER_PERIOD / 4), 1 - PHOSPHOR_SHIMMER_DEPTH / 2);
  // Ease-in-out: the quarter-period sample sits halfway, not linearly early.
  for (let t = 0; t <= PHOSPHOR_SHIMMER_PERIOD * 2; t += 0.01) {
    const v = phosphorShimmerFactor(t);
    assert.ok(v >= 1 - PHOSPHOR_SHIMMER_DEPTH - EPS && v <= 1 + EPS);
  }
});

test('high-voltage flicker snaps between 1 and 0.96 every half period', () => {
  const half = CRT_FLICKER_PERIOD / 2;
  approx(crtFlickerFactor(0), 1);
  approx(crtFlickerFactor(half - 1e-4), 1);
  approx(crtFlickerFactor(half), 1 - CRT_FLICKER_DEPTH);
  approx(crtFlickerFactor(CRT_FLICKER_PERIOD - 1e-4), 1 - CRT_FLICKER_DEPTH);
  approx(crtFlickerFactor(CRT_FLICKER_PERIOD), 1);
  // steps(2): only two discrete levels ever appear
  for (let t = 0; t < 0.5; t += 0.001) {
    const v = crtFlickerFactor(t);
    assert.ok(
      Math.abs(v - 1) < EPS || Math.abs(v - (1 - CRT_FLICKER_DEPTH)) < EPS,
      `unexpected flicker level ${v}`,
    );
  }
});

test('scanline shimmer snaps between 1 and 0.85 every half period', () => {
  const half = SCANLINE_SHIMMER_PERIOD / 2;
  approx(scanlineShimmerFactor(0), 1);
  approx(scanlineShimmerFactor(half), 1 - SCANLINE_SHIMMER_DEPTH);
  approx(scanlineShimmerFactor(SCANLINE_SHIMMER_PERIOD), 1);
  approx(scanlineShimmerFactor(SCANLINE_SHIMMER_PERIOD * 2.5), 1);
});

test('horizontal hold jitter jerks +1 px and -1 px inside the 8 s loop', () => {
  approx(crtJitterOffset(0), 0);
  approx(crtJitterOffset(CRT_JITTER_PERIOD * 0.5), 0);
  approx(crtJitterOffset(CRT_JITTER_PERIOD * 0.9), 0);
  // 91-92% => +1 px, 95-96% => -1 px (steps(1, end) keyframe slots)
  approx(crtJitterOffset(CRT_JITTER_PERIOD * 0.915), CRT_JITTER_PX);
  approx(crtJitterOffset(CRT_JITTER_PERIOD * 0.92), 0);
  approx(crtJitterOffset(CRT_JITTER_PERIOD * 0.955), -CRT_JITTER_PX);
  approx(crtJitterOffset(CRT_JITTER_PERIOD * 0.96), 0);
  // The UV offset is signed so a +1 px jerk really moves the raster right
  approx(crtJitterUvOffset(CRT_JITTER_PERIOD * 0.915), -CRT_JITTER_UV_AMPLITUDE);
  approx(crtJitterUvOffset(CRT_JITTER_PERIOD * 0.955), CRT_JITTER_UV_AMPLITUDE);
  approx(crtJitterUvOffset(0), 0);
  // Mostly still: the jerk only fires in two short slots per loop
  let moving = 0;
  const samples = 8000;
  for (let i = 0; i < samples; i += 1) {
    if (crtJitterOffset((i / samples) * CRT_JITTER_PERIOD) !== 0) moving += 1;
  }
  assert.ok(moving > 0 && moving < samples * 0.05, `unexpected jerk duty ${moving}/${samples}`);
});

test('roll band sweeps the tube linearly and is off-screen at the loop seam', () => {
  const at0 = crtRollParams(0);
  approx(at0.position, 1 + CRT_ROLL_BAND_HEIGHT / 2);
  approx(at0.intensity, 1);
  approx(crtRollParams(CRT_ROLL_PERIOD / 2).position, 0.5);
  approx(crtRollParams(CRT_ROLL_PERIOD).position, at0.position);

  // Top-to-bottom travel, linear: equal time steps give equal drops
  const a = crtRollParams(1).position;
  const b = crtRollParams(2).position;
  const c = crtRollParams(3).position;
  approx(a - b, b - c);
  assert.ok(a > b && b > c);

  // Band edges never straddle the raster while wrapping
  assert.ok(at0.position - CRT_ROLL_BAND_HEIGHT / 2 >= 1 - EPS);
  const beforeWrap = crtRollParams(CRT_ROLL_PERIOD - 1e-4).position;
  assert.ok(beforeWrap + CRT_ROLL_BAND_HEIGHT / 2 <= 0 + 1e-3);
  for (let t = 0; t <= CRT_ROLL_PERIOD; t += 0.01) {
    const v = crtRollParams(t).position;
    assert.ok(v >= -CRT_ROLL_BAND_HEIGHT / 2 - EPS && v <= 1 + CRT_ROLL_BAND_HEIGHT / 2 + EPS);
  }
});

test('combined emissive factor is nominal at idle and stays subtle', () => {
  approx(crtEmissiveFactor(CRT_FX_IDLE_TIME), 1);
  // Scanline shimmer is damped inside the emissive multiplier
  const atScanlineDip = crtEmissiveFactor(SCANLINE_SHIMMER_PERIOD / 2);
  approx(atScanlineDip, 1 - SCANLINE_SHIMMER_DEPTH * SCANLINE_SHIMMER_EMISSIVE_WEIGHT, 1e-3);
  assert.ok(atScanlineDip > 0.93 && atScanlineDip < 0.95);

  // Without the scanline fold it is just shimmer * flicker
  const noScan = crtEmissiveFactor(SCANLINE_SHIMMER_PERIOD / 2, { scanlineShimmer: false });
  approx(noScan, phosphorShimmerFactor(SCANLINE_SHIMMER_PERIOD / 2) * crtFlickerFactor(0), 1e-6);

  const floor =
    (1 - PHOSPHOR_SHIMMER_DEPTH) *
    (1 - CRT_FLICKER_DEPTH) *
    (1 - SCANLINE_SHIMMER_DEPTH * SCANLINE_SHIMMER_EMISSIVE_WEIGHT);
  for (let t = 0; t <= 20; t += 0.002) {
    const v = crtEmissiveFactor(t);
    assert.ok(v >= floor - 1e-6 && v <= 1 + EPS, `emissive factor ${v} out of range`);
  }
});

test('all effect functions are periodic, deterministic and safe for negative time', () => {
  for (const t of [0.37, 1.234, 5.5, 7.31, 11.9]) {
    approx(phosphorShimmerFactor(t), phosphorShimmerFactor(t + PHOSPHOR_SHIMMER_PERIOD), EPS);
    approx(crtFlickerFactor(t), crtFlickerFactor(t + CRT_FLICKER_PERIOD), EPS);
    approx(scanlineShimmerFactor(t), scanlineShimmerFactor(t + SCANLINE_SHIMMER_PERIOD), EPS);
    approx(crtJitterOffset(t), crtJitterOffset(t + CRT_JITTER_PERIOD), EPS);
    approx(crtRollParams(t).position, crtRollParams(t + CRT_ROLL_PERIOD).position, EPS);
    assert.deepEqual(crtFxFrame(t), crtFxFrame(t));
  }
  approx(phosphorShimmerFactor(-1), phosphorShimmerFactor(PHOSPHOR_SHIMMER_PERIOD - 1), EPS);
  approx(crtFlickerFactor(-0.045), crtFlickerFactor(CRT_FLICKER_PERIOD - 0.045), EPS);
  approx(crtRollParams(-3).position, crtRollParams(CRT_ROLL_PERIOD - 3).position, EPS);
});

test('crtFx frame bundles the three per-frame drivers', () => {
  const frame = crtFxFrame(CRT_ROLL_PERIOD / 2);
  approx(frame.emissiveFactor, crtEmissiveFactor(CRT_ROLL_PERIOD / 2));
  approx(frame.jitterUv, crtJitterUvOffset(CRT_ROLL_PERIOD / 2));
  approx(frame.roll.position, 0.5);
  approx(frame.roll.intensity, 1);
});

test('crtFx stays a pure module without THREE or DOM dependencies', () => {
  const source = readFileSync(new URL('../src/scene/crtFx.ts', import.meta.url), 'utf8');
  assert.ok(!/from\s+['"]three['"]/.test(source));
  assert.ok(!/\bdocument\.|\bwindow\./.test(source));
});
