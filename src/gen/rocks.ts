import * as THREE from 'three';
import {
  mergeCleanGeometries,
  toCleanNonIndexed,
} from '../core/geometry';
import { fbm3 } from '../core/noise';
import { paletteHex, RAMPS } from '../core/palette';
import { mulberry32 } from '../core/rng';

export type RockFamily = 'penasco' | 'laja' | 'guijarros' | 'piedra_rio' | 'musgosa';

export const ROCK_FAMILIES: readonly RockFamily[] = [
  'penasco',
  'laja',
  'guijarros',
  'piedra_rio',
  'musgosa',
];

function paintRockByNormals(
  geo: THREE.BufferGeometry,
  seed: number,
  options: { mossy?: boolean; riverWorn?: boolean; slab?: boolean } = {},
): THREE.BufferGeometry {
  const rng = mulberry32(seed + 71);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const pos = geo.attributes.position;
  const normals = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i += 3) {
    const ny = (normals.getY(i) + normals.getY(i + 1) + normals.getY(i + 2)) / 3;
    const fy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    const fx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
    const fz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;

    if (ny > 0.48) {
      if (options.mossy && (ny > 0.62 || fbm3(fx * 2, fy * 2, fz * 2, seed + 13, 2) > 0.48)) {
        const mossIdx = rng() > 0.45 ? RAMPS.pasto[1] : RAMPS.pasto[2];
        c.set(paletteHex(mossIdx));
      } else if (options.riverWorn) {
        const riverIdx = rng() > 0.5 ? RAMPS.roca_lado[3] : RAMPS.roca_top[0];
        c.set(paletteHex(riverIdx));
      } else {
        const topIdx = Math.min(RAMPS.roca_top.length - 1, Math.floor(rng() * 3));
        c.set(paletteHex(RAMPS.roca_top[topIdx]));
      }
    } else {
      const sideRamp = options.slab ? RAMPS.campfireStone : RAMPS.roca_lado;
      const sideIdx = Math.min(
        sideRamp.length - 1,
        Math.max(1, Math.floor(rng() * 3) + (ny > 0.15 ? 1 : 0)),
      );
      c.set(paletteHex(sideRamp[sideIdx]));
    }

    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = c.r;
      colors[(i + k) * 3 + 1] = c.g;
      colors[(i + k) * 3 + 2] = c.b;
    }
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function displaceWeldedRock(
  raw: THREE.BufferGeometry,
  seed: number,
  radius: number,
  scaleFn: (x: number, y: number, z: number, rng: () => number) => [number, number, number],
  buryFactor = 0.04,
): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const geo = toCleanNonIndexed(raw);
  raw.dispose();

  const pos = geo.attributes.position;
  const dispMap = new Map<string, [number, number, number]>();
  let minY = Infinity;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const kx = Math.round(x * 1000) || 0;
    const ky = Math.round(y * 1000) || 0;
    const kz = Math.round(z * 1000) || 0;
    const key = `${kx},${ky},${kz}`;
    let d = dispMap.get(key);
    if (!d) {
      d = scaleFn(x, y, z, rng);
      dispMap.set(key, d);
    }
    if (d[1] < minY) minY = d[1];
    pos.setXYZ(i, d[0], d[1], d[2]);
  }

  const shiftY = -minY - buryFactor * radius;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, pos.getY(i) + shiftY);
  }
  return geo;
}

export function createRockFamilyGeometry(
  family: RockFamily,
  seed: number,
  radius = 1,
): THREE.BufferGeometry {
  const rng = mulberry32(seed);

  if (family === 'penasco') {
    const main = displaceWeldedRock(
      new THREE.DodecahedronGeometry(radius, 0),
      seed,
      radius,
      (x, y, z, r) => [
        x * (0.82 + r() * 0.34),
        y * ((y < 0 ? 0.55 : 1.15) + r() * 0.28),
        z * (0.8 + r() * 0.32),
      ],
    );
    const shoulder = displaceWeldedRock(
      new THREE.DodecahedronGeometry(radius * 0.55, 0),
      seed + 31,
      radius * 0.55,
      (x, y, z, r) => [x * (0.85 + r() * 0.25), y * (0.65 + r() * 0.2), z * (0.85 + r() * 0.25)],
    );
    const angle = rng() * Math.PI * 2;
    shoulder.translate(Math.cos(angle) * radius * 0.55, 0, Math.sin(angle) * radius * 0.55);
    return paintRockByNormals(mergeCleanGeometries([main, shoulder]), seed);
  }

  if (family === 'laja') {
    const tiers = 1 + (rng() > 0.4 ? 1 : 0);
    const parts: THREE.BufferGeometry[] = [];
    for (let t = 0; t < tiers; t++) {
      const tr = radius * (t === 0 ? 1.12 : 0.72);
      const slab = displaceWeldedRock(
        new THREE.CylinderGeometry(tr * 0.88, tr, radius * (0.34 - t * 0.06), 7),
        seed + t * 19,
        radius,
        (x, y, z, r) => [x * (0.88 + r() * 0.26), y, z * (0.76 + r() * 0.32)],
        t === 0 ? 0.04 : 0,
      );
      if (t > 0) {
        slab.rotateY(rng() * Math.PI);
        slab.translate((rng() - 0.5) * radius * 0.25, radius * 0.25, (rng() - 0.5) * radius * 0.25);
      }
      parts.push(slab);
    }
    return paintRockByNormals(mergeCleanGeometries(parts), seed, { slab: true });
  }

  if (family === 'guijarros') {
    const count = 3 + Math.floor(rng() * 3);
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < count; i++) {
      const pr = radius * (0.24 + rng() * 0.16);
      const peb = displaceWeldedRock(
        new THREE.IcosahedronGeometry(pr, 0),
        seed + i * 29,
        pr,
        (x, y, z, r) => [x * (0.9 + r() * 0.25), y * (0.52 + r() * 0.18), z * (0.88 + r() * 0.25)],
      );
      const a = (i / count) * Math.PI * 2 + rng() * 0.5;
      const dist = radius * (0.22 + rng() * 0.36);
      peb.translate(Math.cos(a) * dist, 0, Math.sin(a) * dist);
      parts.push(peb);
    }
    return paintRockByNormals(mergeCleanGeometries(parts), seed, { riverWorn: true });
  }

  if (family === 'piedra_rio') {
    const riverStone = displaceWeldedRock(
      new THREE.IcosahedronGeometry(radius * 0.92, 1),
      seed,
      radius,
      (x, y, z, r) => [
        x * (0.94 + r() * 0.18),
        y * ((y < 0 ? 0.42 : 0.62) + r() * 0.12),
        z * (0.92 + r() * 0.18),
      ],
    );
    return paintRockByNormals(riverStone, seed, { riverWorn: true });
  }

  // 'musgosa'
  const mossy = displaceWeldedRock(
    new THREE.DodecahedronGeometry(radius, 0),
    seed,
    radius,
    (x, y, z, r) => [
      x * (0.86 + r() * 0.3),
      y * ((y < 0 ? 0.48 : 0.8) + r() * 0.22),
      z * (0.86 + r() * 0.3),
    ],
  );
  return paintRockByNormals(mossy, seed, { mossy: true });
}

export interface RockCatalogEntry {
  family: RockFamily;
  variant: number;
  geometry: THREE.BufferGeometry;
}

export function generateRockCatalog(seed = 505, variantsPerFamily = 6): RockCatalogEntry[] {
  const list: RockCatalogEntry[] = [];
  ROCK_FAMILIES.forEach((family, fIdx) => {
    for (let v = 0; v < variantsPerFamily; v++) {
      list.push({
        family,
        variant: v,
        geometry: createRockFamilyGeometry(family, seed + fIdx * 131 + v * 17, 0.72),
      });
    }
  });
  return list;
}
