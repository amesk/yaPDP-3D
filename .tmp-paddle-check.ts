// Temporary verification helper (to be deleted): inspect the built paddle geometry.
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

const seen = new Set<any>();
const report: string[] = [];
panel.root.traverse((o: any) => {
  if (!o.isMesh) return;
  const g = o.geometry;
  if (seen.has(g)) return;
  if (!/paddle|Paddle|Switch/i.test(o.name)) return;
  seen.add(g);
  g.computeBoundingBox();
  const s = g.boundingBox.max.clone().sub(g.boundingBox.min);
  // Find the worst normal discontinuity around any shared vertex.
  const pos = g.attributes.position;
  const nrm = g.attributes.normal;
  const buckets = new Map<string, number[][]>();
  for (let i = 0; i < pos.count; i += 1) {
    const key = `${pos.getX(i).toFixed(5)}|${pos.getY(i).toFixed(5)}|${pos.getZ(i).toFixed(5)}`;
    const list = buckets.get(key) ?? [];
    list.push([nrm.getX(i), nrm.getY(i), nrm.getZ(i)]);
    buckets.set(key, list);
  }
  let worstDeg = 0;
  for (const list of buckets.values()) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const d = list[i][0] * list[j][0] + list[i][1] * list[j][1] + list[i][2] * list[j][2];
        const deg = (Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI;
        if (deg > worstDeg) worstDeg = deg;
      }
    }
  }
  report.push(
    `${o.name}: verts=${pos.count} indexed=${Boolean(g.index)} uv=${Boolean(g.attributes.uv)} ` +
      `size=${s.x.toFixed(4)}x${s.y.toFixed(4)}x${s.z.toFixed(4)} maxNormalGap=${worstDeg.toFixed(1)}deg ` +
      `sharedPositions=${buckets.size < pos.count}`,
  );
});
console.log(report.join('\n') || 'no paddle meshes found: ' + panel.root.children.length);
panel.dispose();
