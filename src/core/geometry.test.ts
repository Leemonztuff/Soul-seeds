import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  buildBarrelRoofShell,
  buildClosedPrismXY,
  buildWallWithOpenings,
  createBoxSolid,
  makeCrossedCardGeometry,
  makeTwoSidedCardGeometry,
} from './geometry';
import { validateGeometry, validateObject3D } from './validateGeometry';
import {
  createNormalColoredRockGeometry,
  createCampfire,
  createGatherableProp,
  createCrateMesh,
  createLanternMesh,
  createPropMesh,
  type PropKind,
} from '../gen/props';
import { generateRockCatalog, ROCK_FAMILIES } from '../gen/rocks';
import { buildLpcSpriteFrameMap, LPC_DIRECTION_ROWS } from '../gen/lpcSprites';
import {
  configureDirectGlbTextureLoader,
  createCabin,
  createLogBridge,
  createShed,
  createStoneWell,
  createWoodenBench,
  createWoodshed,
  type CabinVariant,
} from '../gen/buildings';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { buildOceanGeometry, buildRiverRibbonGeometry } from '../render/water';
import { createSailboatRig3D, createWoodenPier3D } from '../gen/voyage';
import type { GeneratedTextures } from '../gen/textures';

function makeDummyGeneratedTextures(): GeneratedTextures {
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  tex.needsUpdate = true;
  const dummyTextures = new Proxy({} as GeneratedTextures['textures'], {
    get: () => tex,
  });
  return {
    toonGradient: tex,
    atlasPc: null as unknown as GeneratedTextures['atlasPc'],
    atlasSize: 512,
    atlasCanvas: null as unknown as HTMLCanvasElement,
    atlasTexture: tex as unknown as THREE.CanvasTexture,
    regions: {} as GeneratedTextures['regions'],
    tiles: {} as GeneratedTextures['tiles'],
    textures: dummyTextures,
  };
}

const dummyToonFactory = (params: THREE.MeshToonMaterialParameters) => new THREE.MeshToonMaterial(params);

test('closed manifold architectural solids pass strict closed/positive-volume checks', () => {
  const barrel = buildBarrelRoofShell(7.65, 2.7, 0.18, 10, 0.63, 2);
  const resBarrel = validateGeometry(barrel, {
    name: 'barrelRoof',
    requireClosed: true,
    requirePositiveVolume: true,
    checkUVRange: false,
  });
  assert.deepEqual(resBarrel.errors, []);
  assert.equal(resBarrel.stats.openEdges, 0);
  assert.ok(resBarrel.stats.signedVolume > 0);

  const gable = buildClosedPrismXY(
    [[-2.5, 0], [0, 1.7], [2.5, 0]],
    -0.12,
    0.12,
    2,
  );
  const resGable = validateGeometry(gable, {
    name: 'gablePrism',
    requireClosed: true,
    requirePositiveVolume: true,
    checkUVRange: false,
  });
  assert.deepEqual(resGable.errors, []);
  assert.equal(resGable.stats.openEdges, 0);
  assert.ok(resGable.stats.signedVolume > 0);

  const wall = buildWallWithOpenings(
    7.0,
    2.4,
    0.28,
    [
      { cx: 0, cy: 0.85, w: 0.9, h: 1.7 },
      { cx: -2.05, cy: 1.25, w: 0.8, h: 0.9 },
      { cx: 2.05, cy: 1.25, w: 0.8, h: 0.9 },
    ],
    2,
  );
  const resWall = validateGeometry(wall, {
    name: 'frontWallWithOpenings',
    requireClosed: true,
    requirePositiveVolume: true,
    checkUVRange: false,
  });
  assert.deepEqual(resWall.errors, []);
  assert.equal(resWall.stats.openEdges, 0);
  assert.ok(resWall.stats.signedVolume > 0);

  const box = createBoxSolid(1, 1, 1, 1, true);
  const resBox = validateGeometry(box, {
    name: 'boxSolid',
    requireClosed: true,
    requirePositiveVolume: true,
    checkUVRange: true,
  });
  assert.deepEqual(resBox.errors, []);
  assert.equal(resBox.stats.uvOutOfRange, 0);
});

test('two-sided and crossed cards have zero inverted normals, zero degenerate tris, and UVs in [0,1]', () => {
  const card = makeTwoSidedCardGeometry(1.0, 1.2);
  const resCard = validateGeometry(card, {
    name: 'twoSidedCard',
    requireClosed: false,
    checkUVRange: true,
    checkNormals: true,
  });
  assert.deepEqual(resCard.errors, []);
  assert.equal(resCard.stats.uvOutOfRange, 0);

  const crossed = makeCrossedCardGeometry(1.15, 1.7, 2);
  const resCrossed = validateGeometry(crossed, {
    name: 'crossedCard',
    requireClosed: false,
    checkUVRange: true,
    checkNormals: true,
  });
  assert.deepEqual(resCrossed.errors, []);
  assert.equal(resCrossed.stats.uvOutOfRange, 0);
});

test('temporary LPC sprite frames map all 4 canonical directions (N=0,W=1,S=2,E=3) in combined idle and walk atlas', () => {
  assert.deepEqual(LPC_DIRECTION_ROWS, { N: 0, W: 1, S: 2, E: 3 });

  const frames = buildLpcSpriteFrameMap();
  for (const dir of ['S', 'N', 'E', 'W'] as const) {
    assert.ok(frames.has(`idle:${dir}:2`), `Missing idle:${dir}:2`);
    assert.ok(frames.has(`walk:${dir}:7`), `Missing walk:${dir}:7`);
    assert.equal(frames.has(`walk:${dir}:8`), false);
  }

  const idleN = frames.get('idle:N:0')!;
  const idleW = frames.get('idle:W:0')!;
  const idleS = frames.get('idle:S:0')!;
  const idleE = frames.get('idle:E:0')!;
  // Row 0 (N) sits at top of texture (highest V), descending toward Row 3 (E) at bottom
  assert.ok(idleN.v0 > idleW.v0 && idleW.v0 > idleS.v0 && idleS.v0 > idleE.v0);

  const idleEnd = frames.get('idle:S:2')!;
  const walkStart = frames.get('walk:S:0')!;
  assert.ok(walkStart.u0 > idleEnd.u1);

  for (const frame of frames.values()) {
    assert.ok(frame.u0 >= 0 && frame.u1 <= 1);
    assert.ok(frame.v0 >= 0 && frame.v1 <= 1);
    assert.ok(frame.u0 < frame.u1 && frame.v0 < frame.v1);
  }
});

test('50-seed rock geometry & 5 rock families x 6 variants pass closed manifold and base pivot checks', () => {
  for (let s = 1; s <= 50; s++) {
    const rock = createNormalColoredRockGeometry(100 + s * 17, 0.85);
    const res = validateGeometry(rock, {
      name: `rock_seed_${s}`,
      requireClosed: true,
      requirePositiveVolume: true,
      checkPivotBase: true,
      minYRange: [-0.15, 0.02],
      checkUVRange: true,
    });
    assert.deepEqual(res.errors, [], `Seed ${s} failed: ${res.errors.join('; ')}`);
    assert.equal(res.stats.openEdges, 0);
    assert.ok(res.stats.signedVolume > 0);
    rock.dispose();
  }

  const catalog = generateRockCatalog(101, 6);
  assert.equal(ROCK_FAMILIES.length, 5);
  assert.equal(catalog.length, 30);
  for (const item of catalog) {
    const res = validateGeometry(item.geometry, {
      name: `rock_${item.family}_${item.variant}`,
      requireClosed: true,
      requirePositiveVolume: true,
      checkPivotBase: true,
      minYRange: [-0.2, 0.05],
      checkUVRange: true,
    });
    assert.deepEqual(res.errors, [], `${item.family}#${item.variant}: ${res.errors.join('; ')}`);
    item.geometry.dispose();
  }
});

test('3 cabin variants, 5 outdoor structures, and 13 props pass Object3D validation with zero DoubleSide', () => {
  const genTex = makeDummyGeneratedTextures();

  const crate = createCrateMesh(genTex);
  const lantern = createLanternMesh(genTex).group;
  for (const obj of [crate, lantern]) {
    const results = validateObject3D(obj, { forbidDoubleSide: true, checkNormals: true, checkUVRange: false });
    assert.ok(results.length > 0);
    for (const r of results) {
      assert.deepEqual(r.errors, [], `${r.name} errors: ${r.errors.join('; ')}`);
      assert.equal(r.stats.doubleSideMaterial, false);
    }
  }

  const allPropKinds: PropKind[] = [
    'branch', 'stone', 'mushroom', 'stump', 'crate', 'lantern',
    'torch', 'barrel', 'bucket', 'sack', 'woodpile', 'workbench', 'axeInStump',
  ];
  for (const kind of allPropKinds) {
    const g = createPropMesh(kind, 404, genTex);
    const box = new THREE.Box3().setFromObject(g);
    assert.ok(box.min.y >= -0.15 && box.min.y <= 0.1, `${kind} group minY=${box.min.y.toFixed(3)} out of range`);
    const results = validateObject3D(g, {
      forbidDoubleSide: true,
      checkNormals: true,
      checkUVRange: false,
    });
    assert.ok(results.length > 0);
    for (const r of results) {
      assert.deepEqual(r.errors, [], `${kind}/${r.name}: ${r.errors.join('; ')}`);
      assert.equal(r.stats.doubleSideMaterial, false);
    }
  }

  // Validate all 3 cabin variants
  for (const variant of ['barrel', 'gable', 'turret'] as CabinVariant[]) {
    const cabin = createCabin(106, genTex, dummyToonFactory, variant);
    const cabinResults = validateObject3D(cabin.group, {
      forbidDoubleSide: true,
      checkNormals: true,
      checkUVRange: false,
    });
    assert.ok(cabinResults.length >= 6 && cabinResults.length <= 16, `Unexpected ${variant} cabin mesh count ${cabinResults.length}`);
    for (const r of cabinResults) {
      assert.deepEqual(r.errors, [], `cabin(${variant})/${r.name}: ${r.errors.join('; ')}`);
      assert.equal(r.stats.doubleSideMaterial, false);
    }
    const closedNames = new Set([
      'cabin_stone_plinth_steps',
      'cabin_wood_walls_gables',
      'cabin_roof_tiles',
      'cabin_trim_chimney_dormer',
      'cabin_window_frames',
      'cabin_windows_glass',
      'cabin_arch_blocks',
    ]);
    cabin.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !closedNames.has(obj.name)) return;
      const res = validateGeometry(mesh.geometry, {
        name: `${variant}_${obj.name}`,
        requireClosed: true,
        requirePositiveVolume: true,
        checkNormals: true,
        checkUVRange: false,
        material: mesh.material,
      });
      assert.deepEqual(res.errors, [], `${variant}/${obj.name}: ${res.errors.join('; ')}`);
      assert.equal(res.stats.openEdges, 0);
    });
  }

  // Validate 5 modular outdoor structures
  const structures = [
    createShed(101, genTex, dummyToonFactory),
    createStoneWell(102, genTex, dummyToonFactory),
    createWoodshed(103, genTex, dummyToonFactory),
    createLogBridge(7.6, genTex, dummyToonFactory),
    createWoodenBench(genTex, dummyToonFactory),
  ];
  for (const st of structures) {
    const resList = validateObject3D(st, {
      forbidDoubleSide: true,
      requireClosed: true,
      requirePositiveVolume: true,
      checkNormals: true,
      checkUVRange: false,
    });
    assert.ok(resList.length > 0);
    for (const r of resList) {
      assert.deepEqual(r.errors, [], `${st.name}/${r.name}: ${r.errors.join('; ')}`);
      assert.equal(r.stats.openEdges, 0);
    }
  }

  assert.ok(typeof createGatherableProp === 'function');
  assert.ok(typeof createCampfire === 'function');

  // Validate wooden pier and sailboat rig meshes
  const pier = createWoodenPier3D(10.2, 2.9, 0.22, genTex, dummyToonFactory);
  const boat = createSailboatRig3D(genTex, dummyToonFactory);
  for (const obj of [pier.group, boat.group]) {
    const resList = validateObject3D(obj, {
      forbidDoubleSide: true,
      checkNormals: true,
      checkUVRange: false,
    });
    assert.ok(resList.length > 0);
    for (const r of resList) {
      assert.deepEqual(r.errors, [], `${obj.name}/${r.name}: ${r.errors.join('; ')}`);
      assert.equal(r.stats.doubleSideMaterial, false);
    }
  }
});

test('river ribbon geometry has upward +Y outward normals and zero inverted triangles', () => {
  const samples = [
    { x: 8, z: -10, halfWidth: 2.5, waterY: -0.75 },
    { x: 8.4, z: -5, halfWidth: 2.6, waterY: -0.75 },
    { x: 8.1, z: 0, halfWidth: 2.5, waterY: -0.75 },
    { x: 7.8, z: 5, halfWidth: 2.7, waterY: -0.75 },
  ];
  const riverGeo = buildRiverRibbonGeometry(samples, 0, samples.length - 1, -0.75);
  const res = validateGeometry(riverGeo, {
    name: 'riverRibbon',
    requireClosed: false,
    checkNormals: true,
    checkUVRange: false,
  });
  assert.deepEqual(res.errors, []);
  const norm = riverGeo.attributes.normal;
  for (let i = 0; i < norm.count; i++) {
    assert.ok(norm.getY(i) > 0.99, `Expected +Y normal on river vertex ${i}, got ${norm.getY(i)}`);
  }
});

test('ocean surface geometry faces upward and spans the southern horizon', () => {
  const oceanGeo = buildOceanGeometry();
  const positions = oceanGeo.attributes.position;
  const normals = oceanGeo.attributes.normal;
  assert.ok(oceanGeo.index);
  assert.equal(oceanGeo.index.count, 48 * 32 * 6);

  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < positions.count; i++) {
    minZ = Math.min(minZ, positions.getZ(i));
    maxZ = Math.max(maxZ, positions.getZ(i));
    assert.ok(normals.getY(i) > 0.99, `Expected upward ocean normal at vertex ${i}`);
  }
  assert.equal(minZ, 37);
  assert.equal(maxZ, 72);
  oceanGeo.dispose();
});

test('zero THREE.DoubleSide material hacks remain anywhere in src/', () => {
  const root = path.join(process.cwd(), 'src');
  const violations: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
        const rel = path.relative(process.cwd(), full);
        if (rel === path.join('src', 'core', 'validateGeometry.ts')) continue;
        const raw = fs.readFileSync(full, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        const lines = raw.split(/\r?\n/);
        lines.forEach((line, i) => {
          const code = line.replace(/\/\/.*$/, '');
          if (/THREE\.DoubleSide\b/.test(code)) {
            violations.push(`${rel}:${i + 1}: ${line.trim()}`);
          }
        });
      }
    }
  };
  walk(root);
  assert.deepEqual(violations, [], `DoubleSide hacks found:\n${violations.join('\n')}`);
});

test('GLB loader decodes embedded EXT_texture_webp bufferViews directly without blob URLs or fetch', async () => {
  const glbBytes = fs.readFileSync(path.join(process.cwd(), 'public/assets/hause.glb'));
  const arrayBuffer = glbBytes.buffer.slice(glbBytes.byteOffset, glbBytes.byteOffset + glbBytes.byteLength);

  const origCreateObjectURL = URL.createObjectURL;
  const origFetch = globalThis.fetch;
  const origCreateImageBitmap = globalThis.createImageBitmap;
  let createObjectUrlCalls = 0;
  let fetchCalls = 0;
  let decodedMimeTypes: string[] = [];

  URL.createObjectURL = () => {
    createObjectUrlCalls += 1;
    throw new Error('Unexpected URL.createObjectURL call');
  };
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error('Unexpected fetch call');
  };
  globalThis.createImageBitmap = (async (source: ImageBitmapSource) => {
    assert.ok(source instanceof Blob);
    decodedMimeTypes.push(source.type);
    return {
      width: 4,
      height: 4,
      close() {},
    } as ImageBitmap;
  }) as typeof createImageBitmap;

  try {
    const loader = configureDirectGlbTextureLoader(new GLTFLoader());
    const gltf = await loader.parseAsync(arrayBuffer, '/assets/');

    assert.equal(createObjectUrlCalls, 0);
    assert.equal(fetchCalls, 0);
    assert.deepEqual(decodedMimeTypes, ['image/webp', 'image/webp', 'image/webp']);

    let foundMap = false;
    gltf.scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mat = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
        if (mat.map) {
          foundMap = true;
          assert.equal(mat.map.flipY, false);
          assert.equal(mat.map.userData.mimeType, 'image/webp');
        }
      }
    });
    assert.ok(foundMap, 'Expected decoded baseColorTexture map on hause.glb mesh');
  } finally {
    URL.createObjectURL = origCreateObjectURL;
    globalThis.fetch = origFetch;
    globalThis.createImageBitmap = origCreateImageBitmap;
  }
});
