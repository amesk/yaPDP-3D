import * as THREE from 'three';

const CRT_GLASS_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const CRT_GLASS_FRAGMENT = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    vec3 R = reflect(-V, N);

    // Silicate CRT glass Schlick Fresnel (IOR ~1.52): clear straight-on, reflective on curved edges.
    float fresnel = 0.04 + 0.56 * pow(1.0 - ndv, 2.4);

    // Soft overhead fluorescent ceiling strip sweeping across the upper curve of the dome.
    float ceilBand = smoothstep(0.18, 0.72, R.y) * 0.22;
    float tubeStrip =
      exp(-pow((R.y - 0.58) / 0.12, 2.0)) *
      smoothstep(0.82, 0.18, abs(R.x + 0.12)) *
      0.32;

    // Gentle side window sheen for depth when viewing the tube at an angle.
    float sideSheen =
      exp(-pow((R.x - 0.54) / 0.22, 2.0)) *
      exp(-pow((R.y - 0.26) / 0.30, 2.0)) *
      0.22;

    // Crisp off-axis overhead glint anchored to the upper-left curved shoulder (never over center text).
    vec3 glintDir = normalize(vec3(-0.34, 0.72, 0.60));
    float glint = pow(max(dot(R, glintDir), 0.0), 46.0) * 0.36;

    vec3 coolTint = vec3(0.70, 0.80, 0.84);
    vec3 warmTint = vec3(1.0, 0.96, 0.88);
    float warmMix = clamp(tubeStrip * 2.4 + glint * 2.0 + ceilBand, 0.0, 1.0);
    vec3 reflColor = mix(coolTint, warmTint, warmMix);

    float alpha = clamp(
      fresnel * 0.95 +
      ceilBand * fresnel * 1.1 +
      tubeStrip * (0.28 + fresnel * 1.2) +
      sideSheen * (0.24 + fresnel * 0.9) +
      glint,
      0.0,
      0.44
    );

    gl_FragColor = vec4(reflColor, alpha);
  }
`;

/**
 * Curved CRT faceplate glass overlay using view-dependent Fresnel and off-axis
 * overhead reflections. Gives unmistakable glossy tube depth without projecting
 * a flat RectAreaLight rectangle straight across the middle of the screen text.
 */
export function createCrtGlassMaterial(name = 'CRT_Glass_Overlay'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name,
    vertexShader: CRT_GLASS_VERTEX,
    fragmentShader: CRT_GLASS_FRAGMENT,
    transparent: true,
    depthWrite: false,
    toneMapped: true,
  });
}
