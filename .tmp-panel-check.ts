// Temporary verification helper (to be deleted): inspect the built PDP-11 panel.
export {};
const gradient = { addColorStop() {} };
const ctx: Record<string, unknown> = new Proxy(
  {},
  {
    get(target, prop) {
      if (prop in target) return (target as Record<string, unknown>)[prop as string];
      return () => gradient;
    },
    set(target, prop, value) {
      (target as Record<string, unknown>)[prop as string] = value;
      return true;
    },
  },
);
(globalThis as unknown as { document: unknown }).document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => ctx }),
};

const { buildPDP11FrontPanel } = await import('./src/pdp11/panelGeometry.ts');

const panel = buildPDP11FrontPanel(4);
const names: string[] = [];
const meshes: Array<{ name: string; geometry: any; visible: boolean; position: any }> = [];
panel.root.traverse((o: any) => {
  if (o.isMesh) {
    meshes.push(o);
    names.push(o.name);
  }
});

const halos = meshes.filter((m) => m.name === 'LED_Halo');
const lamps = meshes.filter((m) => /^LED_(ADDR|DATA|STATUS)_/.test(m.name));
const visibleHalos = halos.filter((m) => m.visible).length;

console.log('meshes', meshes.length);
console.log('lamps', lamps.length, 'halos', halos.length, 'visibleHalosInitially', visibleHalos);
console.log('lamp radius', lamps[0].geometry.parameters?.radius);

const paddle = meshes.find((m) => /SR_Bit|paddle/i.test(m.name)) ?? null;
const anyPaddleGeo = meshes
  .map((m) => m.geometry)
  .find((g) => g.attributes?.position && g.index && g.attributes.uv && g.boundingBox === null);
void paddle;
void anyPaddleGeo;

// Paddle smoothness: compare neighbouring face normals of the first indexed pill geometry.
const smoothReport: string[] = [];
for (const mesh of meshes) {
  const g = mesh.geometry;
  if (!g.index) continue;
  const pos = g.attributes.position;
  const nrm = g.attributes.normal;
  if (!pos || !nrm) continue;
  if (pos.count < 40 || pos.count > 4000) continue;
  g.computeBoundingBox();
  const size = g.boundingBox.max.clone().sub(g.boundingBox.min);
  if (size.z < 0.03 || size.z > 0.06) continue;
  smoothReport.push(
    `${mesh.name}: verts=${pos.count} tris=${g.index.count / 3} bounds=${size.x.toFixed(4)}x${size.y.toFixed(
      4,
    )}x${size.z.toFixed(4)}`,
  );
  break;
}
console.log('paddle sample:', smoothReport.join(' | ') || 'none found');
panel.dispose();
