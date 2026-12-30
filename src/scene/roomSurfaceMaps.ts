import * as THREE from 'three';

/**
 * Seamless low-contrast noise map used as a roughness map on the large flat
 * surfaces of the room. A single roughness value turns the whole floor into one
 * sheet of evenly glossy plastic; this map breaks the specular highlight into
 * worn patches so the surface reads as a real floor.
 *
 * The noise is sampled from a periodic random lattice with smoothstep
 * interpolation and wrapped indices, so it tiles without a seam. Anything with
 * a hard edge (a filled circle, a stamp) would print its own shape into the
 * specular highlight and read as a pattern of spots on the floor, so every
 * octave is continuous by construction.
 */
export function createRoughnessNoiseTexture(
  seed: number,
  cells: number,
  depth: number,
  size = 256,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(size, size);

  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };

  const lattice = (count: number): Float32Array => {
    const values = new Float32Array(count * count);
    for (let i = 0; i < values.length; i += 1) values[i] = rand();
    return values;
  };

  const sample = (grid: Float32Array, count: number, u: number, v: number): number => {
    const x = u * count;
    const y = v * count;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const tx = x - xi;
    const ty = y - yi;
    // Smoothstep keeps the gradient continuous across the lattice cells.
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const x0 = ((xi % count) + count) % count;
    const y0 = ((yi % count) + count) % count;
    const x1 = (x0 + 1) % count;
    const y1 = (y0 + 1) % count;
    const top = grid[y0 * count + x0] * (1 - sx) + grid[y0 * count + x1] * sx;
    const bottom = grid[y1 * count + x0] * (1 - sx) + grid[y1 * count + x1] * sx;
    return top * (1 - sy) + bottom * sy;
  };

  // Two octaves: broad wear patches plus a finer grain on top of them.
  const coarse = lattice(cells);
  const fine = lattice(cells * 2);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      const t = sample(coarse, cells, u, v) * 0.68 + sample(fine, cells * 2, u, v) * 0.32;
      // Near-white base: the map multiplies material roughness, so the average
      // stays close to one and the noise only pulls roughness down.
      const gray = Math.round(255 * (1 - depth * t));
      const offset = (y * size + x) * 4;
      image.data[offset] = gray;
      image.data[offset + 1] = gray;
      image.data[offset + 2] = gray;
      image.data[offset + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  // Roughness data is linear, never colour-managed.
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
