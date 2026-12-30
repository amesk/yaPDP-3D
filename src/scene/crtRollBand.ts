import * as THREE from 'three';
import { CRT_ROLL_BAND_HEIGHT, CrtRollParams } from './crtFx';

const CRT_ROLL_BAND_VERTEX = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CRT_ROLL_BAND_FRAGMENT = /* glsl */ `
  uniform float uPosition;
  uniform float uIntensity;
  uniform float uBandHeight;
  varying vec2 vUv;

  // Piecewise linear stops of the 2D crt-roll gradient:
  // transparent 0%, 0.05 @45%, 0.12 @50%, 0.05 @55%, transparent 100%.
  float bandProfile(float u) {
    if (u <= 0.0 || u >= 1.0) return 0.0;
    if (u < 0.45) return 0.05 * (u / 0.45);
    if (u < 0.50) return mix(0.05, 0.12, (u - 0.45) / 0.05);
    if (u < 0.55) return mix(0.12, 0.05, (u - 0.50) / 0.05);
    return 0.05 * (1.0 - (u - 0.55) / 0.45);
  }

  void main() {
    // Local band coordinate: 0 at the leading edge, 1 at the trailing edge.
    float u = (vUv.y - (uPosition - uBandHeight * 0.5)) / uBandHeight;
    float alpha = bandProfile(u) * uIntensity;
    // Fade the band away from the tube sides, like the 2D mask-image.
    alpha *= smoothstep(0.0, 0.07, vUv.x) * smoothstep(0.0, 0.07, 1.0 - vUv.x);
    if (alpha <= 0.0) discard;
    // Screen blend: src + dst * (1 - src), matching mix-blend-mode: screen.
    gl_FragColor = vec4(vec3(alpha), 1.0);
  }
`;

/**
 * Translucent CRT "vertical hold roll" band drawn on a curved plane just in
 * front of the phosphor screen. Defaults to an idle state (intensity 0), so a
 * freshly built terminal renders the deterministic nominal frame.
 */
export function createCrtRollBandMaterial(name = 'CRT_Roll_Band'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name,
    vertexShader: CRT_ROLL_BAND_VERTEX,
    fragmentShader: CRT_ROLL_BAND_FRAGMENT,
    uniforms: {
      uPosition: { value: 1 + CRT_ROLL_BAND_HEIGHT * 0.5 },
      uIntensity: { value: 0 },
      uBandHeight: { value: CRT_ROLL_BAND_HEIGHT },
    },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcColorFactor,
    blendEquation: THREE.AddEquation,
  });
}

/** Pushes the deterministic roll-band params into the material uniforms. */
export function syncCrtRollBand(
  material: THREE.ShaderMaterial,
  params: CrtRollParams,
): void {
  const position = material.uniforms.uPosition;
  const intensity = material.uniforms.uIntensity;
  if (position) position.value = params.position;
  if (intensity) intensity.value = params.intensity;
}
