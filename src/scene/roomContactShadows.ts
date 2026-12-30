import * as THREE from 'three';
import { createContactShadowTexture } from '../pdp11/panelTextures';
import { getContactShadowPlacements } from './roomLayout';

/**
 * Floor contact shadows of the computer room: one soft radial decal per
 * equipment footprint and per floor-standing prop. The scene is lit by a single
 * shadow-casting key light and has no screen-space ambient occlusion, so the
 * joint between an object and the floor would otherwise stay as bright as open
 * floor and every rack would look like it floats. The decals restore that
 * occlusion for a dozen extra transparent quads.
 */
export const CONTACT_SHADOW_GROUP_NAME = 'RoomContactShadows';

/** Decals sit just above the floor plane to win the depth test without z-fighting. */
const DECAL_Y = 0.002;

export interface RoomContactShadowsApi {
  group: THREE.Group;
  dispose: () => void;
}

export function createRoomContactShadows(): RoomContactShadowsApi {
  const group = new THREE.Group();
  group.name = CONTACT_SHADOW_GROUP_NAME;

  const texture = createContactShadowTexture();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  for (const placement of getContactShadowPlacements()) {
    const geometry = new THREE.PlaneGeometry(placement.width, placement.depth);
    geometries.push(geometry);

    // The texture is a black radial gradient with an alpha falloff, so the
    // material only has to supply the alpha; tone mapping is skipped to keep
    // the decal dark instead of being lifted by the filmic curve.
    const material = new THREE.MeshBasicMaterial({
      name: `ContactShadow_${placement.id}`,
      map: texture,
      transparent: true,
      opacity: placement.opacity,
      depthWrite: false,
      toneMapped: false,
    });
    materials.push(material);

    const decal = new THREE.Mesh(geometry, material);
    decal.name = `ContactShadow_${placement.id}`;
    decal.position.set(placement.position[0], DECAL_Y, placement.position[2]);
    // Rz turns the ellipse in the plane of the floor, then Rx lays it flat.
    decal.rotation.set(-Math.PI / 2, 0, placement.yaw);
    decal.renderOrder = 1;
    group.add(decal);
  }

  const dispose = () => {
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    texture.dispose();
  };

  return { group, dispose };
}
