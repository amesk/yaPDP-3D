import assert from 'node:assert/strict';
import test from 'node:test';
import type * as THREE_TYPES from 'three';

/**
 * Regression tests for the procedural room details. The module builds canvas
 * textures, so a minimal 2D context stub is installed before the dynamic import
 * (same pattern as tests/ceilingGeometry.test.ts).
 */
function installCanvasStub(): void {
  const gradient = { addColorStop() {} };
  const context = {
    fillStyle: '',
    strokeStyle: '',
    font: '',
    textAlign: '',
    lineWidth: 1,
    lineCap: 'butt',
    fillRect() {},
    clearRect() {},
    strokeRect() {},
    fillText() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    stroke() {},
    fill() {},
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
  };
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => context }),
  };
}

installCanvasStub();
const THREE = await import('three');
const { createRoomProps, ROOM_PROP_GROUP_NAMES } = await import('../src/scene/roomProps');
const { DEFAULT_ROOM_PROPS, DESK_FOOTPRINT, DESK_HEIGHT, LAYOUT, ROOM_CEILING, ROOM_PROPS, ROOM_WALLS } =
  await import('../src/scene/roomLayout');
type RoomPropsState = import('../src/scene/roomLayout').RoomPropsState;
type Vec3Anchor = readonly [number, number, number];

const PROP_KEYS = Object.keys(ROOM_PROP_GROUP_NAMES) as Array<keyof RoomPropsState>;

function groupOf(props: { group: THREE_TYPES.Group }, key: keyof RoomPropsState): THREE_TYPES.Group {
  const found = props.group.children.find(
    (child) => child.name === ROOM_PROP_GROUP_NAMES[key],
  );
  assert.ok(found, `missing prop group ${ROOM_PROP_GROUP_NAMES[key]}`);
  return found as THREE_TYPES.Group;
}

/** Axis-aligned bounds of a prop group expressed in its anchor's local frame. */
function anchorLocalBox(
  root: THREE_TYPES.Object3D,
  position: Vec3Anchor,
  yaw: number,
): { box: THREE_TYPES.Box3; meshCount: number } {
  const anchorWorld = new THREE.Matrix4().compose(
    new THREE.Vector3(position[0], position[1], position[2]),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
    new THREE.Vector3(1, 1, 1),
  );
  const toLocal = anchorWorld.clone().invert();
  const box = new THREE.Box3();
  const corner = new THREE.Vector3();
  let meshCount = 0;

  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    meshCount += 1;
    const worldBox = new THREE.Box3().setFromObject(obj);
    for (let c = 0; c < 8; c += 1) {
      corner.set(
        c & 1 ? worldBox.max.x : worldBox.min.x,
        c & 2 ? worldBox.max.y : worldBox.min.y,
        c & 4 ? worldBox.max.z : worldBox.min.z,
      );
      corner.applyMatrix4(toLocal);
      box.expandByPoint(corner);
    }
  });
  return { box, meshCount };
}

/** World-space triangles of a mesh, with a bounding sphere for cheap rejection. */
function worldTriangles(mesh: THREE_TYPES.Mesh) {
  mesh.updateMatrixWorld(true);
  const position = mesh.geometry.getAttribute('position') as THREE_TYPES.BufferAttribute;
  const index = mesh.geometry.getIndex();
  const count = index ? index.count : position.count;
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const triangles: Array<{
    triangle: THREE_TYPES.Triangle;
    centre: THREE_TYPES.Vector3;
    radius: number;
  }> = [];
  for (let t = 0; t + 2 < count; t += 3) {
    for (let k = 0; k < 3; k += 1) {
      const i = index ? index.getX(t + k) : t + k;
      v[k].fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    }
    const triangle = new THREE.Triangle(v[0].clone(), v[1].clone(), v[2].clone());
    const centre = new THREE.Vector3()
      .add(v[0])
      .add(v[1])
      .add(v[2])
      .divideScalar(3);
    const radius = Math.max(
      centre.distanceTo(v[0]),
      centre.distanceTo(v[1]),
      centre.distanceTo(v[2]),
    );
    triangles.push({ triangle, centre, radius });
  }
  return triangles;
}

/** Exact surface-to-surface distance between two meshes (vertex to triangle). */
function minMeshDistance(a: THREE_TYPES.Mesh, b: THREE_TYPES.Mesh): number {
  a.updateMatrixWorld(true);
  const triangles = worldTriangles(b);
  const position = a.geometry.getAttribute('position') as THREE_TYPES.BufferAttribute;
  const point = new THREE.Vector3();
  const closest = new THREE.Vector3();
  let best = Infinity;
  for (let i = 0; i < position.count; i += 1) {
    point.fromBufferAttribute(position, i).applyMatrix4(a.matrixWorld);
    for (const entry of triangles) {
      if (point.distanceTo(entry.centre) - entry.radius > best) continue;
      entry.triangle.closestPointToPoint(point, closest);
      const distance = point.distanceTo(closest);
      if (distance < best) best = distance;
    }
  }
  return best;
}

test('room props expose one sub-group per detail', () => {
  const props = createRoomProps();
  assert.equal(props.group.name, 'RoomProps');
  assert.equal(props.group.children.length, PROP_KEYS.length);
  for (const key of PROP_KEYS) {
    const group = groupOf(props, key);
    assert.ok(group.children.length > 0, `${group.name} has no parts`);
  }
  props.dispose();
});

test('every prop mesh is finite and stays under the ceiling', () => {
  const props = createRoomProps();
  props.group.updateMatrixWorld(true);
  const box = new THREE.Box3();
  let meshCount = 0;
  props.group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    meshCount += 1;
    const pos = obj.geometry.getAttribute('position');
    assert.ok(pos, `${obj.name}: no positions`);
    for (let i = 0; i < pos.count * 3; i += 1) {
      assert.ok(Number.isFinite(pos.array[i]), `${obj.name}: non finite position ${i}`);
    }
    box.setFromObject(obj);
    assert.ok(
      box.max.y < ROOM_CEILING.level,
      `${obj.name} tops out at ${box.max.y}, above the ceiling`,
    );
    assert.ok(box.min.y > -1e-6, `${obj.name} sinks below the floor at ${box.min.y}`);
  });
  assert.ok(meshCount > 20, `expected a detailed prop set, got ${meshCount} meshes`);
  props.dispose();
});

test('setVisible toggles every detail family independently', () => {
  const props = createRoomProps();
  props.setVisible(DEFAULT_ROOM_PROPS);
  for (const key of PROP_KEYS) {
    assert.equal(groupOf(props, key).visible, true, `${key} must start visible`);
  }

  for (const hidden of PROP_KEYS) {
    const state: RoomPropsState = { ...DEFAULT_ROOM_PROPS };
    state[hidden] = false;
    props.setVisible(state);
    for (const key of PROP_KEYS) {
      assert.equal(
        groupOf(props, key).visible,
        key !== hidden,
        `${key} visibility when ${hidden} is off`,
      );
    }
  }

  assert.deepEqual(DEFAULT_ROOM_PROPS, {
    blinds: true,
    chairs: true,
    cabinets: true,
    extinguisher: true,
    tapeShelves: true,
    deskItems: true,
  });
  props.dispose();
});

test('desk dressing sits on the terminal desktops inside the desk footprint', () => {
  const props = createRoomProps();
  props.setVisible(DEFAULT_ROOM_PROPS);
  const items = groupOf(props, 'deskItems');

  for (const id of ['vt52', 'vt100', 'ie15'] as const) {
    const anchor = items.children.find((child) => child.name === `DeskItems_${id}`);
    assert.ok(anchor, `missing desk dressing for ${id}`);

    const placement = LAYOUT[id];
    const { box, meshCount } = anchorLocalBox(anchor, placement.position, placement.yaw);
    assert.ok(meshCount >= 6, `${id}: expected a mug, a clipboard and a pencil`);
    assert.ok(box.min.y >= DESK_HEIGHT - 0.001, `${id}: dressing sinks into the tabletop`);
    assert.ok(box.max.y < DESK_HEIGHT + 0.16, `${id}: dressing towers over the tabletop`);
    assert.ok(Math.abs(box.min.x) < DESK_FOOTPRINT.width / 2, `${id}: dressing hangs off the desk end`);
    assert.ok(Math.abs(box.max.x) < DESK_FOOTPRINT.width / 2, `${id}: dressing hangs off the desk end`);
    assert.ok(
      Math.abs(box.min.z) < DESK_FOOTPRINT.depth / 2,
      `${id}: dressing hangs off the desk front`,
    );
    assert.ok(
      Math.abs(box.max.z) < DESK_FOOTPRINT.depth / 2,
      `${id}: dressing hangs off the desk front`,
    );
  }

  props.dispose();
});

test('the desk mug handle forms a vertical grip loop attached to the body', () => {
  const props = createRoomProps();
  props.setVisible(DEFAULT_ROOM_PROPS);
  props.group.updateMatrixWorld(true);
  const items = groupOf(props, 'deskItems');

  // Narrowest wall of the 0.032 / 0.036 tapered cylinder.
  const WALL_RADIUS = 0.032;

  for (const id of ['vt52', 'vt100', 'ie15'] as const) {
    const anchor = items.children.find((child) => child.name === `DeskItems_${id}`);
    assert.ok(anchor, `missing desk dressing for ${id}`);
    const body = namedMeshes(anchor, `DeskMug_Body_${id}`)[0];
    const handle = namedMeshes(anchor, `DeskMug_Handle_${id}`)[0];
    assert.ok(body instanceof THREE.Mesh, `${id}: missing mug body`);
    assert.ok(handle instanceof THREE.Mesh, `${id}: missing mug handle`);

    // Horizontal direction from the mug axis to the handle centre.
    const bodyCentre = body.getWorldPosition(new THREE.Vector3());
    const handleCentre = handle.getWorldPosition(new THREE.Vector3());
    const radial = handleCentre.clone().sub(bodyCentre);
    radial.y = 0;
    radial.normalize();
    const tangent = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), radial).normalize();

    // The torus hole is the local Z axis: it has to stay horizontal and
    // tangential, otherwise the loop is yawed into the ceramic wall.
    const holeAxis = new THREE.Vector3(0, 0, 1).transformDirection(handle.matrixWorld);
    assert.ok(Math.abs(holeAxis.y) < 1e-6, `${id}: mug handle hole is tilted by ${holeAxis.y}`);
    assert.ok(
      Math.abs(holeAxis.dot(radial)) < 1e-6,
      `${id}: mug handle hole faces the body (${holeAxis.dot(radial).toFixed(3)}) instead of sideways`,
    );

    const position = handle.geometry.getAttribute('position') as THREE_TYPES.BufferAttribute;
    const vertex = new THREE.Vector3();
    let minTangential = Infinity;
    let maxTangential = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minReach = Infinity;
    let maxReach = -Infinity;
    for (let i = 0; i < position.count; i += 1) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(handle.matrixWorld);
      const tangential = vertex.dot(tangent);
      minTangential = Math.min(minTangential, tangential);
      maxTangential = Math.max(maxTangential, tangential);
      minY = Math.min(minY, vertex.y);
      maxY = Math.max(maxY, vertex.y);
      const reach = Math.hypot(vertex.x - bodyCentre.x, vertex.z - bodyCentre.z);
      minReach = Math.min(minReach, reach);
      maxReach = Math.max(maxReach, reach);
    }

    // A tall, thin loop: vertical grip, tube-thick across the hand.
    assert.ok(maxY - minY > 0.05, `${id}: mug handle loop is only ${(maxY - minY).toFixed(3)} m tall`);
    assert.ok(
      maxTangential - minTangential < 0.02,
      `${id}: mug handle spans ${(maxTangential - minTangential).toFixed(3)} m across the grip`,
    );

    // Attached: the near tube sinks into the ceramic wall, the far tube sticks out.
    assert.ok(
      minReach < WALL_RADIUS - 0.005,
      `${id}: mug handle floats ${minReach.toFixed(4)} m away from the body`,
    );
    assert.ok(
      maxReach > WALL_RADIUS + 0.02,
      `${id}: mug handle barely protrudes (${maxReach.toFixed(4)} m from the axis)`,
    );
  }

  props.dispose();
});

test('lighting mode retunes the self-lit glazing and blind stripes', () => {
  const props = createRoomProps();
  const materials = new Map<string, any>();
  props.group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of list) {
      if (mat.name) materials.set(mat.name, mat);
    }
  });

  const glazing = materials.get('Prop_Glazing_North');
  const slats = materials.get('Prop_Venetian_Linen');
  assert.ok(glazing, 'missing glazing material');
  assert.ok(slats, 'missing venetian blind material');
  assert.ok(slats.emissiveMap, 'blind stripes must drive an emissive map');

  props.applyLighting('night');
  const nightGlazing = glazing.emissiveIntensity;
  const nightSlats = slats.emissiveIntensity;
  props.applyLighting('studio');
  assert.ok(glazing.emissiveIntensity > nightGlazing, 'studio glazing must glow brighter');
  assert.ok(slats.emissiveIntensity > nightSlats, 'studio blind stripes must glow brighter');
  props.dispose();
});

/** Meshes of a subtree that carry the given name. */
function namedMeshes(root: THREE_TYPES.Object3D, name: string): THREE_TYPES.Mesh[] {
  const found: THREE_TYPES.Mesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.name === name) found.push(obj);
  });
  return found;
}

test('the chrome spine stays outside the chair backrest and seat', () => {
  const props = createRoomProps();
  props.group.updateMatrixWorld(true);
  const chairs = groupOf(props, 'chairs');

  // Minimum clearance the support tube (radius 0.017 m) must keep from the
  // upholstered panels; the spine is only allowed to enter the gunmetal seat
  // mechanism, which is not part of this check. The bent backrest shell now
  // wraps the spine, so it keeps millimetres of air instead of centimetres.
  const REQUIRED: ReadonlyArray<readonly [string, number]> = [
    ['ChairBackShell', 0.005],
    ['ChairBackCushion', 0.015],
    ['ChairSeatShell', 0.01],
    ['ChairSeatCushion', 0.01],
  ];
  // Ceiling for the shell-to-spine air gap: the backrest must hug its support
  // instead of floating a few centimetres away from it.
  const BACKREST_HUG = 0.02;

  let spines = 0;
  chairs.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || obj.name !== 'ChairBackSpine') return;
    const unit = obj.parent;
    assert.ok(unit, 'spine is not parented to a chair');
    spines += 1;
    for (const [part, minimum] of REQUIRED) {
      const panel = unit.getObjectByName(part);
      assert.ok(panel instanceof THREE.Mesh, `chair is missing ${part}`);
      const distance = minMeshDistance(obj, panel);
      assert.ok(
        distance > minimum,
        `${part} sits ${distance.toFixed(4)} m from the spine, expected more than ${minimum} m`,
      );
      if (part === 'ChairBackShell') {
        assert.ok(
          distance < BACKREST_HUG,
          `backrest floats ${distance.toFixed(4)} m away from the spine, expected less than ${BACKREST_HUG} m`,
        );
      }
    }
  });

  assert.ok(spines >= 2, `expected a spine on both chairs, found ${spines}`);
  props.dispose();
});

test('cabinets match the Night Shift filing columns and stay inside their anchors', () => {
  const props = createRoomProps();
  const cabinets = groupOf(props, 'cabinets');
  const units = cabinets.children.filter((child) => child.name === 'Cabinet');
  assert.equal(units.length, ROOM_PROPS.cabinets.length, 'one cabinet per anchor');

  const tol = 0.02;
  ROOM_PROPS.cabinets.forEach((anchor, index) => {
    const unit = units[index];
    const { box, meshCount } = anchorLocalBox(unit, anchor.position, anchor.yaw);

    // Footprint: no part pushes past the anchor or through the back wall.
    assert.ok(box.min.x >= -anchor.width / 2 - tol, `cabinet ${index} overshoots -X`);
    assert.ok(box.max.x <= anchor.width / 2 + tol, `cabinet ${index} overshoots +X`);
    assert.ok(box.min.z >= -anchor.depth / 2 - tol, `cabinet ${index} overshoots its back`);
    assert.ok(box.max.z <= anchor.depth / 2 + tol, `cabinet ${index} overshoots its front`);
    assert.ok(box.min.y >= -tol, `cabinet ${index} sinks below the floor`);
    assert.ok(box.max.y <= anchor.height + tol, `cabinet ${index} is taller than its anchor`);

    // Proportions: a full-height column with a flush back and front.
    assert.ok(box.max.x - box.min.x > anchor.width - 0.03, `cabinet ${index} is narrower than its anchor`);
    assert.ok(box.max.y - box.min.y > anchor.height - 0.01, `cabinet ${index} does not fill its height`);
    assert.ok(box.max.z - box.min.z > anchor.depth - 0.03, `cabinet ${index} is shallower than its anchor`);
    assert.ok(box.max.z > anchor.depth / 2 - 0.01, `cabinet ${index} front face is recessed`);

    // Night Shift structure: recessed plinth, carcass, stacked drawer fronts
    // with aluminium label rails, cards, nickel pulls and a vented top cap.
    const drawers = namedMeshes(unit, 'CabinetDrawerFront');
    const pulls = namedMeshes(unit, 'CabinetPull');
    const rails = namedMeshes(unit, 'CabinetLabelRail');
    const cards = namedMeshes(unit, 'CabinetLabelCard');
    assert.ok(drawers.length >= 4, `cabinet ${index} carries only ${drawers.length} drawer fronts`);
    assert.equal(pulls.length, drawers.length, `cabinet ${index} needs one pull per drawer`);
    assert.equal(rails.length, drawers.length, `cabinet ${index} needs one label rail per drawer`);
    assert.equal(cards.length, drawers.length, `cabinet ${index} needs one paper card per drawer`);
    assert.equal(namedMeshes(unit, 'CabinetPlinth').length, 1, `cabinet ${index} lost its plinth`);
    assert.equal(namedMeshes(unit, 'CabinetCarcass').length, 1, `cabinet ${index} lost its carcass`);
    assert.ok(namedMeshes(unit, 'CabinetVentLouvre').length >= 3, `cabinet ${index} needs a vented cap`);
    assert.ok(meshCount > 20, `cabinet ${index} is too plain: ${meshCount} meshes`);
  });

  props.dispose();
});

test('the cabinet gap plate stands proud of the carcass front and inside its flanks', () => {
  const props = createRoomProps();
  const unit = groupOf(props, 'cabinets').children.find((child) => child.name === 'Cabinet');
  assert.ok(unit, 'missing cabinet unit');

  // Both meshes are plain boxes parented straight to the unit, so the geometry
  // bounding box shifted by its position is the unit-local volume.
  const volumeOf = (name: string) => {
    const mesh = namedMeshes(unit, name)[0];
    assert.ok(mesh, `missing ${name}`);
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox;
    assert.ok(box, `${name} has no bounding box`);
    return {
      maxX: box.max.x + mesh.position.x,
      maxZ: box.max.z + mesh.position.z,
    };
  };

  // Flush-on-flush put the dark gap plate in the very same planes as the
  // carcass front and flanks, which flickered as olive steel inside the 12 mm
  // drawer gaps.
  const carcass = volumeOf('CabinetCarcass');
  const plate = volumeOf('CabinetGapPlate');
  assert.ok(
    plate.maxZ > carcass.maxZ + 0.0005,
    `gap plate front ${plate.maxZ.toFixed(4)} must stand proud of the carcass front ${carcass.maxZ.toFixed(4)}`,
  );
  assert.ok(
    Math.abs(plate.maxX) < Math.abs(carcass.maxX) - 0.0005,
    `gap plate flank ${plate.maxX.toFixed(4)} must stay inside the carcass flank ${carcass.maxX.toFixed(4)}`,
  );

  props.dispose();
});

test('tape shelves rebuild the three-bay Night Shift library inside their anchors', () => {
  const props = createRoomProps();
  const shelves = groupOf(props, 'tapeShelves');
  const runs = shelves.children.filter((child) => child.name === 'TapeShelf');
  assert.equal(runs.length, ROOM_PROPS.tapeShelves.length, 'one library run per anchor');

  const tol = 0.03;
  ROOM_PROPS.tapeShelves.forEach((anchor, index) => {
    const run = runs[index];
    const { box } = anchorLocalBox(run, anchor.position, anchor.yaw);

    assert.ok(box.min.x >= -anchor.length / 2 - tol, `run ${index} overshoots its length`);
    assert.ok(box.max.x <= anchor.length / 2 + tol, `run ${index} overshoots its length`);
    assert.ok(box.min.z >= -anchor.depth / 2 - tol, `run ${index} overshoots its back`);
    assert.ok(box.max.z <= anchor.depth / 2 + tol, `run ${index} overshoots its front`);
    assert.ok(box.min.y >= -tol, `run ${index} sinks below the floor`);
    assert.ok(box.max.y <= anchor.height + tol, `run ${index} is taller than its anchor`);
    assert.ok(box.max.y < ROOM_CEILING.level, `run ${index} reaches past the ceiling`);

    // Proportions of the measured 1.055 x 0.411 x 2.088 m Night Shift bay.
    assert.ok(box.max.x - box.min.x > anchor.length - 0.06, `run ${index} is shorter than its bays`);
    assert.ok(box.max.y - box.min.y > anchor.height - 0.02, `run ${index} is shorter than its bays`);
    assert.ok(box.max.z - box.min.z > anchor.depth - 0.04, `run ${index} is shallower than its bays`);

    const bays = run.children.filter((child) => child.name === 'TapeShelfBay');
    assert.equal(bays.length, 3, `run ${index} must be three bays wide`);

    let caseBays = 0;
    let openReelBays = 0;
    bays.forEach((bay, bayIndex) => {
      const bayBox = anchorLocalBox(bay, anchor.position, anchor.yaw).box;
      const bayWidth = bayBox.max.x - bayBox.min.x;
      assert.ok(
        Math.abs(bayWidth - anchor.length / 3) < 0.02,
        `bay ${bayIndex} is ${bayWidth.toFixed(3)} m wide, expected ${(anchor.length / 3).toFixed(3)} m`,
      );
      assert.ok(bayBox.max.y - bayBox.min.y > anchor.height - 0.02, `bay ${bayIndex} lost height`);
      assert.ok(bayBox.max.z - bayBox.min.z > anchor.depth - 0.04, `bay ${bayIndex} lost depth`);

      const cases = namedMeshes(bay, 'TapeReelCase');
      const openReels = namedMeshes(bay, 'OpenTapeReelOxide');
      if (openReels.length > 0) {
        openReelBays += 1;
        const oxide = openReels[0] as THREE_TYPES.InstancedMesh;
        const flanges = namedMeshes(bay, 'OpenTapeReelFlange')[0] as THREE_TYPES.InstancedMesh;
        const dividers = namedMeshes(bay, 'OpenTapeReelDivider')[0] as THREE_TYPES.InstancedMesh;
        assert.ok(oxide.count >= 50, `bay ${bayIndex} holds only ${oxide.count} open reels`);
        assert.equal(flanges.count, oxide.count * 2, `bay ${bayIndex} needs two flanges per open reel`);
        assert.ok(dividers.count >= oxide.count, `bay ${bayIndex} is missing wire dividers`);
      } else {
        caseBays += 1;
        const cobalt = cases.filter(
          (mesh) =>
            mesh.material instanceof THREE.MeshStandardMaterial &&
            mesh.material.color.getHex() === 0x285d8f,
        );
        assert.ok(cases.length >= 20, `bay ${bayIndex} carries only ${cases.length} reel cases`);
        assert.ok(
          cobalt.length >= cases.length / 2,
          `bay ${bayIndex} has ${cobalt.length}/${cases.length} cobalt reel cases`,
        );
        assert.ok(
          namedMeshes(bay, 'TapeReelLabel').length >= cases.length,
          `bay ${bayIndex} is missing printed label strips`,
        );
        assert.ok(namedMeshes(bay, 'TapeReelPull').length >= 6, `bay ${bayIndex} is missing every other pull`);
      }
      assert.equal(namedMeshes(bay, 'TapeShelfHeader').length, 1, `bay ${bayIndex} lost its header fascia`);
      assert.equal(namedMeshes(bay, 'TapeShelfNamePlate').length, 1, `bay ${bayIndex} lost its name plate`);
      assert.ok(namedMeshes(bay, 'TapeShelfBoard').length >= 4, `bay ${bayIndex} lost its shelves`);
      assert.ok(namedMeshes(bay, 'TapeShelfLip').length >= 4, `bay ${bayIndex} lost its shelf lips`);
      assert.equal(namedMeshes(bay, 'TapeShelfPlinth').length, 1, `bay ${bayIndex} lost its plinth`);
    });
    assert.equal(caseBays, 2, `run ${index} must keep two closed reel-case bays`);
    assert.equal(openReelBays, 1, `run ${index} must replace one bay with an open tape reel rack`);
  });

  // The library hugs the east wall without pushing through it.
  props.group.updateMatrixWorld(true);
  const worldBox = new THREE.Box3().setFromObject(shelves);
  assert.ok(worldBox.max.x <= ROOM_WALLS.sideX + 1e-3, 'tape library pushes through the east wall');
  assert.ok(worldBox.max.y < ROOM_CEILING.level, 'tape library reaches past the ceiling');

  props.dispose();
});

test('right north window shows the TV tower with raised blinds and night beacons', () => {
  const props = createRoomProps();
  const blinds = groupOf(props, 'blinds');
  const windows = blinds.children.filter((child) => child.name === 'BlindsWindow');
  assert.equal(windows.length, ROOM_PROPS.blinds.windows.length);

  const leftWin = windows[0];
  const towerWin = windows[1];
  const leftSlats = namedMeshes(leftWin, 'BlindsSlats')[0] as THREE_TYPES.InstancedMesh;
  const towerSlats = namedMeshes(towerWin, 'BlindsSlats')[0] as THREE_TYPES.InstancedMesh;
  assert.ok(towerSlats.count < leftSlats.count, 'tower window blinds must be raised open');

  const beaconGroup = towerWin.getObjectByName('TowerBeacons');
  assert.ok(beaconGroup, 'right north window must include TowerBeacons');
  assert.equal(leftWin.getObjectByName('TowerBeacons'), undefined, 'other windows must not show tower beacons');

  const glass = namedMeshes(towerWin, 'WindowGlazing')[0];
  assert.equal((glass.material as THREE_TYPES.MeshStandardMaterial).name, 'Prop_Glazing_Tower');

  props.applyLighting('studio');
  assert.equal(beaconGroup.visible, false, 'tower beacons stay off during the day');
  for (const win of windows) {
    assert.equal(win.getObjectByName('NightSkylineWindows')?.visible, false, 'night building windows stay off in day');
    assert.equal(win.getObjectByName('RooftopBeacons')?.visible, false, 'rooftop beacons stay off in day');
  }
  props.applyLighting('night');
  assert.equal(beaconGroup.visible, true, 'tower beacons shine at night');
  for (const win of windows) {
    assert.equal(win.getObjectByName('NightSkylineWindows')?.visible, true, 'night building windows glow at night');
    assert.equal(win.getObjectByName('RooftopBeacons')?.visible, true, 'rooftop beacons glow at night');
  }

  const core = namedMeshes(towerWin, 'TowerBeaconCore')[0];
  const mat = core.material as THREE_TYPES.MeshBasicMaterial;
  const initialOpacity = mat.opacity;
  props.step(1.1);
  assert.notEqual(mat.opacity, initialOpacity, 'tower beacon intensity must pulse over time');

  props.dispose();
});
