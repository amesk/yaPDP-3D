import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface StaticBatchOptions {
  /** Subtrees whose nodes or descendants move, toggle, or animate. */
  dynamicRoots?: Iterable<THREE.Object3D>;
  /** Materials whose properties mutate after build (must never share state). */
  dynamicMaterials?: Iterable<THREE.Material>;
  /** Specific meshes that must stay separate (e.g. raycast hit targets). */
  skipMeshes?: Iterable<THREE.Object3D>;
  /** Predicate deciding whether a static mesh may be merged into a sibling batch. Defaults to unnamed meshes only. */
  canBatchMesh?: (mesh: THREE.Mesh) => boolean;
  /** Whether to freeze local matrixAutoUpdate on static nodes (excluding root and dynamicRoots). Defaults to true. */
  freezeMatrices?: boolean;
  /** Optional prefix used for batched mesh names. */
  batchNamePrefix?: string;
}

export interface StaticBatchResult {
  mergedGeometries: THREE.BufferGeometry[];
  mergedCount: number;
  removedMeshCount: number;
  dedupedMaterialCount: number;
}

function buildMaterialKey(
  mat: THREE.Material,
  dynamicMats: Set<THREE.Material>,
): string | null {
  if (dynamicMats.has(mat)) return null;
  if (mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return null;

  const base: Array<string | number> = [
    mat.type,
    mat.transparent ? 1 : 0,
    mat.opacity.toFixed(4),
    mat.depthWrite ? 1 : 0,
    mat.depthTest ? 1 : 0,
    mat.side,
    mat.blending,
    mat.alphaTest.toFixed(4),
    mat.polygonOffset ? 1 : 0,
    mat.polygonOffsetFactor,
    mat.polygonOffsetUnits,
    mat.vertexColors ? 1 : 0,
    mat.visible ? 1 : 0,
  ];

  if (mat instanceof THREE.MeshBasicMaterial) {
    base.push(
      mat.color.getHexString(),
      mat.map?.uuid ?? '',
      mat.alphaMap?.uuid ?? '',
      mat.toneMapped ? 1 : 0,
      mat.fog ? 1 : 0,
    );
    return base.join('|');
  }

  if (mat instanceof THREE.MeshStandardMaterial) {
    base.push(
      mat.color.getHexString(),
      mat.emissive.getHexString(),
      mat.emissiveIntensity.toFixed(4),
      mat.roughness.toFixed(4),
      mat.metalness.toFixed(4),
      mat.envMapIntensity.toFixed(4),
      mat.flatShading ? 1 : 0,
      mat.wireframe ? 1 : 0,
      mat.bumpScale.toFixed(4),
      mat.normalScale.x.toFixed(4),
      mat.normalScale.y.toFixed(4),
      mat.map?.uuid ?? '',
      mat.normalMap?.uuid ?? '',
      mat.roughnessMap?.uuid ?? '',
      mat.metalnessMap?.uuid ?? '',
      mat.bumpMap?.uuid ?? '',
      mat.emissiveMap?.uuid ?? '',
      mat.alphaMap?.uuid ?? '',
    );
    if (mat instanceof THREE.MeshPhysicalMaterial) {
      base.push(
        mat.clearcoat.toFixed(4),
        mat.clearcoatRoughness.toFixed(4),
        mat.transmission.toFixed(4),
        mat.ior.toFixed(4),
        mat.thickness.toFixed(4),
        mat.reflectivity.toFixed(4),
        mat.specularIntensity.toFixed(4),
        mat.specularColor.getHexString(),
        mat.attenuationColor.getHexString(),
        mat.attenuationDistance,
      );
    }
    return base.join('|');
  }

  return null;
}

/**
 * Safely optimizes a built 3D subtree with zero visual change:
 * 1) deduplicates identical static materials (never touching dynamicMaterials),
 * 2) merges static sibling meshes sharing identical material and render flags,
 * 3) freezes matrixAutoUpdate on static nodes (excluding root & dynamicRoots).
 */
export function batchStaticSubtree(
  root: THREE.Object3D,
  options: StaticBatchOptions = {},
): StaticBatchResult {
  const dynamicRoots = new Set<THREE.Object3D>(options.dynamicRoots ?? []);
  const dynamicMats = new Set<THREE.Material>(options.dynamicMaterials ?? []);
  const skipMeshes = new Set<THREE.Object3D>(options.skipMeshes ?? []);
  const canBatchMesh = options.canBatchMesh ?? ((m: THREE.Mesh) => m.name === '');
  const freezeMatrices = options.freezeMatrices ?? true;
  const batchNamePrefix = options.batchNamePrefix ?? '';

  const isInsideDynamic = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== root) {
      if (dynamicRoots.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  // 1) Deduplicate identical static materials.
  const canonicalMats = new Map<string, THREE.Material>();
  let dedupedMaterialCount = 0;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || Array.isArray(obj.material)) return;
    if (isInsideDynamic(obj)) return;
    const key = buildMaterialKey(obj.material, dynamicMats);
    if (!key) return;
    const existing = canonicalMats.get(key);
    if (existing) {
      if (obj.material !== existing) {
        obj.material = existing;
        dedupedMaterialCount += 1;
      }
    } else {
      canonicalMats.set(key, obj.material);
    }
  });

  // 2) Merge static sibling meshes inside the same parent group.
  const parents: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj.children.length > 1 && !isInsideDynamic(obj)) {
      parents.push(obj);
    }
  });

  const mergedGeometries: THREE.BufferGeometry[] = [];
  let mergedCount = 0;
  let removedMeshCount = 0;

  for (const parent of parents) {
    const buckets = new Map<string, THREE.Mesh[]>();
    for (const child of parent.children) {
      if (!(child instanceof THREE.Mesh)) continue;
      if (child instanceof THREE.InstancedMesh) continue;
      if (child.children.length > 0 || !child.visible) continue;
      if (skipMeshes.has(child) || isInsideDynamic(child)) continue;
      if (Array.isArray(child.material)) continue;
      if (!canBatchMesh(child)) continue;
      const attrSig = Object.keys(child.geometry.attributes).sort().join(',');
      if (!attrSig) continue;

      const key = [
        child.material.uuid,
        child.castShadow ? 1 : 0,
        child.receiveShadow ? 1 : 0,
        child.renderOrder,
        child.layers.mask,
        child.frustumCulled ? 1 : 0,
        attrSig,
      ].join('|');

      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(child);
    }

    for (const list of buckets.values()) {
      if (list.length < 2) continue;
      const sample = list[0];
      const prepared: THREE.BufferGeometry[] = [];
      for (const m of list) {
        m.updateMatrix();
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.applyMatrix4(m.matrix);
        prepared.push(g);
      }
      const merged = mergeGeometries(prepared, false);
      prepared.forEach((g) => g.dispose());
      if (!merged) continue;

      merged.computeBoundingSphere();
      mergedGeometries.push(merged);
      const batched = new THREE.Mesh(merged, sample.material);
      if (batchNamePrefix) {
        batched.name = `${batchNamePrefix}_${mergedCount}`;
      }
      batched.castShadow = sample.castShadow;
      batched.receiveShadow = sample.receiveShadow;
      batched.renderOrder = sample.renderOrder;
      batched.layers.mask = sample.layers.mask;
      batched.frustumCulled = sample.frustumCulled;

      list.forEach((m) => parent.remove(m));
      parent.add(batched);
      mergedCount += 1;
      removedMeshCount += list.length - 1;
    }
  }

  // 3) Freeze local matrices on static nodes.
  if (freezeMatrices) {
    root.traverse((obj) => {
      if (obj === root || isInsideDynamic(obj)) return;
      obj.updateMatrix();
      obj.matrixAutoUpdate = false;
    });
  }

  return { mergedGeometries, mergedCount, removedMeshCount, dedupedMaterialCount };
}
