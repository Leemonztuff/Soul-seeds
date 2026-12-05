import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  buildClosedPrismXY,
  computeInstancedBounds,
  createBoxSolid,
  makeTwoSidedCardGeometry,
  mergeCleanGeometries,
  toCleanNonIndexed,
} from '../core/geometry';
import { makePaletteThreeColor, paletteHex, RAMPS, ROLES } from '../core/palette';
import { mulberry32 } from '../core/rng';
import { computeGroundedModelTransform } from '../game/villageLayout';
import type { GeneratedTextures } from './textures';

export type CabinVariant = 'barrel' | 'gable' | 'turret';

export interface CabinRig {
  group: THREE.Group;
  variant: CabinVariant;
  windowMaterials: THREE.MeshStandardMaterial[];
  lanternMaterials: THREE.MeshStandardMaterial[];
  lanternLights: THREE.PointLight[];
  setNightEmissive: (nightFactor: number) => void;
}

export function createCabin(
  seed: number,
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
  variant: CabinVariant = 'barrel',
): CabinRig {
  void seed;
  void genTex;
  void toonMatFactory;
  const group = new THREE.Group();
  group.name = `cabin_${variant}`;

  const windowMaterials: THREE.MeshStandardMaterial[] = [];
  const lanternMaterials: THREE.MeshStandardMaterial[] = [];
  const lanternLights: THREE.PointLight[] = [];

  if (typeof window !== 'undefined') {
    const loader = new GLTFLoader();
    loader.load(
      '/assets/hause.glb',
      (gltf) => {
        const model = gltf.scene;
        model.position.set(0, 0, 0);
        model.rotation.set(0, 0, 0);
        model.scale.setScalar(1);
        model.updateMatrixWorld(true);

        // Compute unscaled world bounding box first, then derive exact scale and post-scale grounded offset
        const rawBox = new THREE.Box3().setFromObject(model);
        const transform = computeGroundedModelTransform(
          [rawBox.min.x, rawBox.min.y, rawBox.min.z],
          [rawBox.max.x, rawBox.max.y, rawBox.max.z],
          5.4,
        );

        model.scale.setScalar(transform.scale);
        model.position.set(transform.offset[0], transform.offset[1], transform.offset[2]);
        model.updateMatrixWorld(true);

        // Double-check exact grounding after matrix update in case child transforms introduce residual offset
        const groundedBox = new THREE.Box3().setFromObject(model);
        if (Math.abs(groundedBox.min.y) > 1e-3) {
          model.position.y -= groundedBox.min.y;
          model.updateMatrixWorld(true);
        }

        model.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            if (mesh.material) {
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              mats.forEach((mat: THREE.Material) => {
                if ('roughness' in mat) {
                  const std = mat as THREE.MeshStandardMaterial;
                  std.roughness = Math.max(std.roughness ?? 0.7, 0.68);
                  std.metalness = Math.min(std.metalness ?? 0, 0.12);
                }
                mat.needsUpdate = true;
              });
            }
          }
        });

        group.add(model);
      },
      undefined,
      (err) => {
        console.error('Failed to load /assets/hause.glb:', err);
        const fallback = new THREE.Mesh(
          new THREE.BoxGeometry(3.8, 3.0, 3.2),
          new THREE.MeshStandardMaterial({ color: paletteHex(RAMPS.madera_cabana[2]), roughness: 0.75, metalness: 0.05 }),
        );
        fallback.position.y = 1.5;
        fallback.castShadow = true;
        fallback.receiveShadow = true;
        group.add(fallback);
      },
    );
  } else {
    const dummyMesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial());
    dummyMesh.name = 'cabin_dummy';
    group.add(dummyMesh);
  }

  return {
    group,
    variant,
    windowMaterials,
    lanternMaterials,
    lanternLights,
    setNightEmissive: (nightFactor: number) => {
      void nightFactor;
    },
  };
}

export function createVillageModel(modelPath: string, targetMaxDimension: number): THREE.Group {
  const group = new THREE.Group();
  group.name = `village_model_${modelPath.split('/').filter(Boolean).at(-1) ?? 'building'}`;

  const loader = new GLTFLoader();
  loader.load(
    modelPath,
    (gltf) => {
      const model = gltf.scene;
      model.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(model);
      if (bounds.isEmpty()) {
        console.error(`Village model has no renderable bounds: ${modelPath}`);
        return;
      }

      const transform = computeGroundedModelTransform(
        [bounds.min.x, bounds.min.y, bounds.min.z],
        [bounds.max.x, bounds.max.y, bounds.max.z],
        targetMaxDimension,
      );
      model.scale.setScalar(transform.scale);
      model.position.set(...transform.offset);
      model.updateMatrixWorld(true);

      model.traverse((child) => {
        if (!(child as THREE.Mesh).isMesh) return;
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) {
          if ('roughness' in material) {
            const standard = material as THREE.MeshStandardMaterial;
            standard.roughness = Math.max(standard.roughness ?? 0.7, 0.68);
            standard.metalness = Math.min(standard.metalness ?? 0, 0.12);
          }
          material.needsUpdate = true;
        }
      });

      group.add(model);
    },
    undefined,
    (error) => console.error(`Failed to load village model ${modelPath}:`, error),
  );

  return group;
}

/**
 * Cobertizo compacto de madera con techo inclinado de pizarra.
 */
export function createShed(
  seed: number,
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
): THREE.Group {
  void seed;
  const g = new THREE.Group();
  g.name = 'structure_shed';

  const stoneMat = toonMatFactory({ map: genTex.textures.stoneWall, gradientMap: genTex.toonGradient });
  const woodMat = toonMatFactory({ map: genTex.textures.wood, gradientMap: genTex.toonGradient });
  const roofMat = toonMatFactory({ map: genTex.textures.slateRoof, gradientMap: genTex.toonGradient });
  const trimMat = toonMatFactory({ color: paletteHex(RAMPS.madera_cabana[1]), gradientMap: genTex.toonGradient });

  const plinth = createBoxSolid(2.5, 0.3, 2.1, 2, false);
  plinth.translate(0, 0.08, 0);
  const plinthMesh = new THREE.Mesh(plinth, stoneMat);
  plinthMesh.name = 'shed_plinth';
  plinthMesh.castShadow = true;
  plinthMesh.receiveShadow = true;
  g.add(plinthMesh);

  const body = createBoxSolid(2.2, 1.55, 1.8, 2, false);
  body.translate(0, 0.98, 0);
  const bodyMesh = new THREE.Mesh(body, woodMat);
  bodyMesh.name = 'shed_walls';
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  g.add(bodyMesh);

  const roof = createBoxSolid(2.6, 0.18, 2.25, 2, false);
  roof.rotateX(0.18);
  roof.translate(0, 1.86, 0);
  const roofMesh = new THREE.Mesh(roof, roofMat);
  roofMesh.name = 'shed_roof';
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  g.add(roofMesh);

  const door = createBoxSolid(0.76, 1.32, 0.12, 1, false);
  door.translate(0, 0.88, 0.9);
  const trimL = createBoxSolid(0.1, 1.36, 0.16, 1, false);
  trimL.translate(-0.42, 0.9, 0.92);
  const trimR = createBoxSolid(0.1, 1.36, 0.16, 1, false);
  trimR.translate(0.42, 0.9, 0.92);
  const trimMesh = new THREE.Mesh(mergeCleanGeometries([door, trimL, trimR]), trimMat);
  trimMesh.name = 'shed_door_trim';
  trimMesh.castShadow = true;
  g.add(trimMesh);

  return g;
}

/**
 * Pozo de piedra con postes de madera, techo a dos aguas y cubo colgante.
 */
export function createStoneWell(
  seed: number,
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
): THREE.Group {
  void seed;
  const g = new THREE.Group();
  g.name = 'structure_well';

  const stoneMat = toonMatFactory({ map: genTex.textures.stoneWall, gradientMap: genTex.toonGradient });
  const woodMat = toonMatFactory({ map: genTex.textures.bark, gradientMap: genTex.toonGradient });
  const roofMat = toonMatFactory({ map: genTex.textures.tiles, gradientMap: genTex.toonGradient });
  const waterMat = new THREE.MeshBasicMaterial({ color: paletteHex(RAMPS.agua[2]) });

  const stoneParts: THREE.BufferGeometry[] = [];
  const segs = 8;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const block = createBoxSolid(0.56, 0.86, 0.28, 1, false);
    block.rotateY(-a);
    block.translate(Math.sin(a) * 0.62, 0.36, Math.cos(a) * 0.62);
    stoneParts.push(block);
  }
  const baseSlab = toCleanNonIndexed(new THREE.CylinderGeometry(0.95, 1.02, 0.16, 8));
  baseSlab.translate(0, 0.02, 0);
  stoneParts.push(baseSlab);
  const wellBase = new THREE.Mesh(mergeCleanGeometries(stoneParts), stoneMat);
  wellBase.name = 'well_masonry';
  wellBase.castShadow = true;
  wellBase.receiveShadow = true;
  g.add(wellBase);

  const waterDisc = toCleanNonIndexed(new THREE.CylinderGeometry(0.5, 0.5, 0.08, 8));
  waterDisc.translate(0, 0.42, 0);
  const waterMesh = new THREE.Mesh(waterDisc, waterMat);
  waterMesh.name = 'well_water';
  g.add(waterMesh);

  const woodParts: THREE.BufferGeometry[] = [];
  for (const sx of [-0.7, 0.7]) {
    const post = createBoxSolid(0.14, 1.65, 0.14, 1, false);
    post.translate(sx, 1.25, 0);
    woodParts.push(post);
  }
  const axle = toCleanNonIndexed(new THREE.CylinderGeometry(0.06, 0.06, 1.65, 6));
  axle.rotateZ(Math.PI / 2);
  axle.translate(0, 1.48, 0);
  woodParts.push(axle);

  const rope = toCleanNonIndexed(new THREE.CylinderGeometry(0.025, 0.025, 0.52, 5));
  rope.translate(0, 1.2, 0);
  const bucket = toCleanNonIndexed(new THREE.CylinderGeometry(0.16, 0.13, 0.24, 6));
  bucket.translate(0, 0.9, 0);
  woodParts.push(rope, bucket);

  const frameMesh = new THREE.Mesh(mergeCleanGeometries(woodParts), woodMat);
  frameMesh.name = 'well_timber';
  frameMesh.castShadow = true;
  g.add(frameMesh);

  const roofPts: [number, number][] = [
    [-0.95, 0],
    [0.95, 0],
    [0, 0.65],
  ];
  const roofGeo = buildClosedPrismXY(roofPts, -0.78, 0.78, 2);
  roofGeo.translate(0, 1.98, 0);
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.name = 'well_roof';
  roofMesh.castShadow = true;
  g.add(roofMesh);

  return g;
}

/**
 * Leñero cubierto con techo de tejas, 4 postes y troncos apilados.
 */
export function createWoodshed(
  seed: number,
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
): THREE.Group {
  void seed;
  const g = new THREE.Group();
  g.name = 'structure_woodshed';

  const frameMat = toonMatFactory({ map: genTex.textures.wood, gradientMap: genTex.toonGradient });
  const roofMat = toonMatFactory({ map: genTex.textures.tiles, gradientMap: genTex.toonGradient });
  const barkMat = toonMatFactory({ map: genTex.textures.bark, gradientMap: genTex.toonGradient });

  const frameParts: THREE.BufferGeometry[] = [];
  const floor = createBoxSolid(2.5, 0.14, 1.4, 2, false);
  floor.translate(0, 0.02, 0);
  frameParts.push(floor);

  for (const px of [-1.1, 1.1]) {
    const frontPost = createBoxSolid(0.14, 1.5, 0.14, 1, false);
    frontPost.translate(px, 0.75, 0.56);
    const backPost = createBoxSolid(0.14, 1.25, 0.14, 1, false);
    backPost.translate(px, 0.62, -0.56);
    frameParts.push(frontPost, backPost);
  }
  const frameMesh = new THREE.Mesh(mergeCleanGeometries(frameParts), frameMat);
  frameMesh.name = 'woodshed_frame';
  frameMesh.castShadow = true;
  frameMesh.receiveShadow = true;
  g.add(frameMesh);

  const roof = createBoxSolid(2.8, 0.14, 1.75, 2, false);
  roof.rotateX(-0.2);
  roof.translate(0, 1.44, 0);
  const roofMesh = new THREE.Mesh(roof, roofMat);
  roofMesh.name = 'woodshed_roof';
  roofMesh.castShadow = true;
  g.add(roofMesh);

  const logs: THREE.BufferGeometry[] = [];
  for (let row = 0; row < 3; row++) {
    const count = 4 - (row % 2);
    for (let c = 0; c < count; c++) {
      const lx = -0.68 + c * 0.45 + (row % 2) * 0.22;
      const ly = 0.22 + row * 0.24;
      const log = toCleanNonIndexed(new THREE.CylinderGeometry(0.13, 0.13, 1.02, 6));
      log.rotateX(Math.PI / 2);
      log.translate(lx, ly, 0);
      logs.push(log);
    }
  }
  const logsMesh = new THREE.Mesh(mergeCleanGeometries(logs), barkMat);
  logsMesh.name = 'woodshed_logs';
  logsMesh.castShadow = true;
  g.add(logsMesh);

  return g;
}

/**
 * Puente rústico de troncos y tablones que cruza el río a lo largo del eje X local [-span/2, +span/2].
 */
export function createLogBridge(
  span: number,
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'structure_bridge';

  const barkMat = toonMatFactory({ map: genTex.textures.bark, gradientMap: genTex.toonGradient });
  const plankMat = toonMatFactory({ map: genTex.textures.wood, gradientMap: genTex.toonGradient });

  const barkParts: THREE.BufferGeometry[] = [];
  const plankParts: THREE.BufferGeometry[] = [];

  for (const lz of [-0.65, 0.65]) {
    const stringer = toCleanNonIndexed(new THREE.CylinderGeometry(0.16, 0.16, span + 0.4, 6));
    stringer.rotateZ(Math.PI / 2);
    stringer.translate(0, -0.1, lz);
    barkParts.push(stringer);
  }

  const plankCount = Math.max(8, Math.round(span / 0.42));
  const stepX = span / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const px = -span * 0.5 + (i + 0.5) * stepX;
    const t = Math.abs(px) / (span * 0.5);
    const archY = (1 - t * t) * 0.26;
    const plank = createBoxSolid(stepX * 0.86, 0.1, 1.75, 1, false);
    plank.translate(px, 0.08 + archY, 0);
    plankParts.push(plank);
  }

  for (const sx of [-span * 0.44, 0, span * 0.44]) {
    const t = Math.abs(sx) / (span * 0.5);
    const archY = (1 - t * t) * 0.26;
    for (const sz of [-0.82, 0.82]) {
      const post = createBoxSolid(0.14, 0.85, 0.14, 1, false);
      post.translate(sx, 0.4 + archY, sz);
      barkParts.push(post);
    }
  }
  for (const sz of [-0.82, 0.82]) {
    const rail = createBoxSolid(span * 0.92, 0.1, 0.1, 2, false);
    rail.translate(0, 0.9, sz);
    plankParts.push(rail);
  }

  const barkMesh = new THREE.Mesh(mergeCleanGeometries(barkParts), barkMat);
  barkMesh.name = 'bridge_logs_posts';
  barkMesh.castShadow = true;
  barkMesh.receiveShadow = true;

  const plankMesh = new THREE.Mesh(mergeCleanGeometries(plankParts), plankMat);
  plankMesh.name = 'bridge_planks_rails';
  plankMesh.castShadow = true;
  plankMesh.receiveShadow = true;

  g.add(barkMesh, plankMesh);
  return g;
}

/**
 * Banco rústico de madera junto a la fogata o el sendero.
 */
export function createWoodenBench(
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'structure_bench';

  const woodMat = toonMatFactory({ map: genTex.textures.wood, gradientMap: genTex.toonGradient });
  const barkMat = toonMatFactory({ map: genTex.textures.bark, gradientMap: genTex.toonGradient });

  const seat = createBoxSolid(1.65, 0.1, 0.52, 1, false);
  seat.translate(0, 0.42, 0);
  const backPlank = createBoxSolid(1.65, 0.22, 0.08, 1, false);
  backPlank.translate(0, 0.74, -0.22);

  const plankMesh = new THREE.Mesh(mergeCleanGeometries([seat, backPlank]), woodMat);
  plankMesh.name = 'bench_planks';
  plankMesh.castShadow = true;
  plankMesh.receiveShadow = true;
  g.add(plankMesh);

  const legs: THREE.BufferGeometry[] = [];
  for (const lx of [-0.62, 0.62]) {
    const legF = createBoxSolid(0.12, 0.44, 0.12, 1, false);
    legF.translate(lx, 0.18, 0.16);
    const legB = createBoxSolid(0.12, 0.88, 0.12, 1, false);
    legB.translate(lx, 0.4, -0.2);
    legs.push(legF, legB);
  }
  const legsMesh = new THREE.Mesh(mergeCleanGeometries(legs), barkMat);
  legsMesh.name = 'bench_legs';
  legsMesh.castShadow = true;
  g.add(legsMesh);

  return g;
}

/**
 * Puesto de entrenamiento: ring de madera con muñeco de paja para practicar técnicas.
 */
export function createTrainingRing(
  seed: number,
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
): THREE.Group {
  void seed;
  const g = new THREE.Group();
  g.name = 'structure_training_ring';

  const woodMat = toonMatFactory({ map: genTex.textures.wood, gradientMap: genTex.toonGradient });
  const barkMat = toonMatFactory({ map: genTex.textures.bark, gradientMap: genTex.toonGradient });
  const strawMat = toonMatFactory({ color: paletteHex(RAMPS.copa_amarilla[2]), gradientMap: genTex.toonGradient });

  const woodParts: THREE.BufferGeometry[] = [];
  const barkParts: THREE.BufferGeometry[] = [];
  const strawParts: THREE.BufferGeometry[] = [];

  const size = 3.2;
  const half = size * 0.5;
  const beamW = 0.22;
  const beamH = 0.14;

  const b1 = createBoxSolid(size, beamH, beamW, 1, false);
  b1.translate(0, 0.07, -half);
  const b2 = createBoxSolid(size, beamH, beamW, 1, false);
  b2.translate(0, 0.07, half);
  const b3 = createBoxSolid(beamW, beamH, size, 1, false);
  b3.translate(-half, 0.07, 0);
  const b4 = createBoxSolid(beamW, beamH, size, 1, false);
  b4.translate(half, 0.07, 0);
  woodParts.push(b1, b2, b3, b4);

  for (const cx of [-half, half]) {
    for (const cz of [-half, half]) {
      const post = createBoxSolid(0.2, 1.2, 0.2, 1, false);
      post.translate(cx, 0.6, cz);
      barkParts.push(post);
    }
  }

  const dummyBase = createBoxSolid(0.2, 0.8, 0.2, 1, false);
  dummyBase.translate(0, 0.4, 0);
  barkParts.push(dummyBase);

  const dummyBody = toCleanNonIndexed(new THREE.CylinderGeometry(0.32, 0.36, 0.9, 6));
  dummyBody.translate(0, 0.95, 0);
  strawParts.push(dummyBody);

  const dummyHead = toCleanNonIndexed(new THREE.SphereGeometry(0.26, 6, 5));
  dummyHead.translate(0, 1.55, 0);
  strawParts.push(dummyHead);

  const dummyArms = createBoxSolid(1.1, 0.12, 0.12, 1, false);
  dummyArms.translate(0, 1.15, 0);
  woodParts.push(dummyArms);

  const target = toCleanNonIndexed(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 6));
  target.rotateX(Math.PI / 2);
  target.translate(0, 1.0, 0.34);
  strawParts.push(target);

  const woodMesh = new THREE.Mesh(mergeCleanGeometries(woodParts), woodMat);
  woodMesh.castShadow = true;
  woodMesh.receiveShadow = true;
  const barkMesh = new THREE.Mesh(mergeCleanGeometries(barkParts), barkMat);
  barkMesh.castShadow = true;
  barkMesh.receiveShadow = true;
  const strawMesh = new THREE.Mesh(mergeCleanGeometries(strawParts), strawMat);
  strawMesh.castShadow = true;
  strawMesh.receiveShadow = true;

  g.add(woodMesh, barkMesh, strawMesh);
  return g;
}

/**
 * Corral de criaturas: lecho de paja, vallado bajo y comedero rústico donde descansan los compañeros.
 */
export function createCreatureCorral(
  seed: number,
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
): THREE.Group {
  void seed;
  const g = new THREE.Group();
  g.name = 'structure_creature_corral';

  const woodMat = toonMatFactory({ map: genTex.textures.wood, gradientMap: genTex.toonGradient });
  const barkMat = toonMatFactory({ map: genTex.textures.bark, gradientMap: genTex.toonGradient });
  const strawMat = toonMatFactory({ color: paletteHex(RAMPS.copa_amarilla[1]), gradientMap: genTex.toonGradient });

  const woodParts: THREE.BufferGeometry[] = [];
  const barkParts: THREE.BufferGeometry[] = [];
  const strawParts: THREE.BufferGeometry[] = [];

  const bed = createBoxSolid(2.6, 0.12, 2.2, 1, false);
  bed.translate(0, 0.06, 0);
  strawParts.push(bed);

  const postH = 0.75;
  const postR = 0.12;

  const railN = createBoxSolid(2.7, 0.08, 0.08, 1, false);
  railN.translate(0, 0.45, -1.15);
  woodParts.push(railN);

  const railS = createBoxSolid(2.7, 0.08, 0.08, 1, false);
  railS.translate(0, 0.45, 1.15);
  woodParts.push(railS);

  const railW = createBoxSolid(0.08, 0.08, 2.3, 1, false);
  railW.translate(-1.35, 0.45, 0);
  woodParts.push(railW);

  const corners: [number, number][] = [
    [-1.35, -1.15],
    [1.35, -1.15],
    [-1.35, 1.15],
    [1.35, 1.15],
    [-1.35, 0],
  ];
  corners.forEach(([cx, cz]) => {
    const post = createBoxSolid(postR, postH, postR, 1, false);
    post.translate(cx, postH * 0.5, cz);
    barkParts.push(post);
  });

  const troughOuter = createBoxSolid(0.8, 0.28, 0.45, 1, false);
  troughOuter.translate(0.8, 0.14, -0.65);
  barkParts.push(troughOuter);

  const troughFood = createBoxSolid(0.7, 0.08, 0.35, 1, false);
  troughFood.translate(0.8, 0.24, -0.65);
  strawParts.push(troughFood);

  const woodMesh = new THREE.Mesh(mergeCleanGeometries(woodParts), woodMat);
  woodMesh.castShadow = true;
  const barkMesh = new THREE.Mesh(mergeCleanGeometries(barkParts), barkMat);
  barkMesh.castShadow = true;
  const strawMesh = new THREE.Mesh(mergeCleanGeometries(strawParts), strawMat);
  strawMesh.castShadow = true;

  g.add(woodMesh, barkMesh, strawMesh);
  return g;
}

/**
 * Poste y podio del Torneo / Gimnasio: estandarte con emblema y antorcha de desafío.
 */
export function createGymArenaPost(
  seed: number,
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
): THREE.Group {
  void seed;
  const g = new THREE.Group();
  g.name = 'structure_gym_arena_post';

  const woodMat = toonMatFactory({ map: genTex.textures.wood, gradientMap: genTex.toonGradient });
  const stoneMat = toonMatFactory({ map: genTex.textures.stoneWall, gradientMap: genTex.toonGradient });
  const bannerMat = toonMatFactory({ color: paletteHex(RAMPS.tejas[1]), gradientMap: genTex.toonGradient });
  const crestMat = toonMatFactory({ color: paletteHex(RAMPS.copa_amarilla[3]), gradientMap: genTex.toonGradient });

  const stoneParts: THREE.BufferGeometry[] = [];
  const woodParts: THREE.BufferGeometry[] = [];
  const bannerParts: THREE.BufferGeometry[] = [];
  const crestParts: THREE.BufferGeometry[] = [];

  const plinth = createBoxSolid(0.9, 0.35, 0.9, 1, false);
  plinth.translate(0, 0.175, 0);
  stoneParts.push(plinth);

  const mast = createBoxSolid(0.18, 2.8, 0.18, 1, false);
  mast.translate(0, 1.6, 0);
  woodParts.push(mast);

  const cross = createBoxSolid(1.2, 0.12, 0.12, 1, false);
  cross.translate(0, 2.7, 0);
  woodParts.push(cross);

  const banner = createBoxSolid(0.9, 1.4, 0.05, 1, false);
  banner.translate(0, 1.95, 0.05);
  bannerParts.push(banner);

  const crest = createBoxSolid(0.35, 0.45, 0.08, 1, false);
  crest.translate(0, 2.1, 0.08);
  crestParts.push(crest);

  const stoneMesh = new THREE.Mesh(mergeCleanGeometries(stoneParts), stoneMat);
  stoneMesh.castShadow = true;
  const woodMesh = new THREE.Mesh(mergeCleanGeometries(woodParts), woodMat);
  woodMesh.castShadow = true;
  const bannerMesh = new THREE.Mesh(mergeCleanGeometries(bannerParts), bannerMat);
  bannerMesh.castShadow = true;
  const crestMesh = new THREE.Mesh(mergeCleanGeometries(crestParts), crestMat);
  crestMesh.castShadow = true;

  g.add(stoneMesh, woodMesh, bannerMesh, crestMesh);
  return g;
}
