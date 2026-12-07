import * as THREE from 'three';
import {
  buildClosedPrismXY,
  createBoxSolid,
  mergeCleanGeometries,
  toCleanNonIndexed,
} from '../core/geometry';
import { makePaletteThreeColor, paletteHex, RAMPS, ROLES } from '../core/palette';
import type { GeneratedTextures } from './textures';

export interface PierRig3D {
  group: THREE.Group;
  lanternLight: THREE.PointLight;
  lanternGlowMat: THREE.MeshStandardMaterial;
}

export interface SailboatRig3D {
  group: THREE.Group;
  cabinWindowMat: THREE.MeshStandardMaterial;
  lanternGlowMat: THREE.MeshStandardMaterial;
  lanternLight: THREE.PointLight;
  update: (elapsedSec: number, speedFactor?: number) => void;
}

/**
 * Muelle de madera sobre pilotes con bitas de amarre, tablones individuales y farol portuario.
 * Geometría cerrada y libre de DoubleSide.
 */
export function createWoodenPier3D(
  length: number,
  width: number,
  deckY: number,
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
): PierRig3D {
  const group = new THREE.Group();
  group.name = 'wooden_harbor_pier';

  const woodMat = toonMatFactory({ map: genTex.textures.wood, gradientMap: genTex.toonGradient });
  const darkWoodMat = toonMatFactory({ map: genTex.textures.bark, gradientMap: genTex.toonGradient });
  const ropeMat = toonMatFactory({ color: paletteHex(RAMPS.roca_top[2]), gradientMap: genTex.toonGradient });
  const ironMat = toonMatFactory({ color: paletteHex(RAMPS.roca_lado[1]), gradientMap: genTex.toonGradient });

  const deckParts: THREE.BufferGeometry[] = [];
  const timberParts: THREE.BufferGeometry[] = [];
  const ironParts: THREE.BufferGeometry[] = [];
  const ropeParts: THREE.BufferGeometry[] = [];

  // Two side longitudinal stringers
  const sideBeamL = createBoxSolid(0.18, 0.2, length, 1, false);
  sideBeamL.translate(-width * 0.45, deckY - 0.14, length * 0.5);
  timberParts.push(sideBeamL);

  const sideBeamR = createBoxSolid(0.18, 0.2, length, 1, false);
  sideBeamR.translate(width * 0.45, deckY - 0.14, length * 0.5);
  timberParts.push(sideBeamR);

  // Curb rails along both edges
  const curbL = createBoxSolid(0.16, 0.12, length - 0.2, 1, false);
  curbL.translate(-width * 0.46, deckY + 0.06, length * 0.5);
  timberParts.push(curbL);

  const curbR = createBoxSolid(0.16, 0.12, length - 0.2, 1, false);
  curbR.translate(width * 0.46, deckY + 0.06, length * 0.5);
  timberParts.push(curbR);

  // Transverse planks with slight alternating bevel look
  const plankStep = 0.52;
  const plankCount = Math.max(4, Math.floor(length / plankStep));
  for (let i = 0; i < plankCount; i++) {
    const pz = (i + 0.5) * (length / plankCount);
    const pw = width - (i % 3 === 0 ? 0.06 : 0);
    const plank = createBoxSolid(pw, 0.1, plankStep * 0.84, 1, false);
    plank.translate(0, deckY - 0.04, pz);
    deckParts.push(plank);
  }

  // Entry shore ramp apron so player transitions smoothly from sand to pier deck
  const entryRamp = createBoxSolid(width * 0.94, 0.16, 0.95, 1, false);
  entryRamp.rotateX(0.14);
  entryRamp.translate(0, deckY - 0.11, -0.2);
  deckParts.push(entryRamp);

  // Support pilings extending deep below sea floor
  const pairCount = Math.max(3, Math.round(length / 2.3) + 1);
  for (let i = 0; i < pairCount; i++) {
    const pz = 0.7 + (i / Math.max(1, pairCount - 1)) * (length - 1.1);
    const isEndBollard = i === pairCount - 1 || i === Math.floor(pairCount * 0.65);
    const topY = isEndBollard ? deckY + 0.72 : deckY + 0.34;
    const botY = -2.45;
    const h = topY - botY;
    for (const sx of [-width * 0.48, width * 0.48]) {
      const piling = toCleanNonIndexed(new THREE.CylinderGeometry(0.14, 0.17, h, 6));
      piling.translate(sx, botY + h * 0.5, pz);
      timberParts.push(piling);

      if (isEndBollard) {
        const cap = createBoxSolid(0.32, 0.08, 0.32, 1, false);
        cap.translate(sx, topY + 0.02, pz);
        ironParts.push(cap);

        const coil = toCleanNonIndexed(new THREE.TorusGeometry(0.17, 0.045, 5, 10));
        coil.rotateX(Math.PI / 2);
        coil.translate(sx, deckY + 0.24, pz);
        ropeParts.push(coil);
      }
    }
  }

  // Harbor Lantern Post on the right side near the pier end
  const postX = width * 0.42;
  const postZ = length - 1.3;
  const lanternPost = createBoxSolid(0.14, 2.35, 0.14, 1, false);
  lanternPost.translate(postX, deckY + 1.18, postZ);
  timberParts.push(lanternPost);

  const arm = createBoxSolid(0.55, 0.11, 0.11, 1, false);
  arm.translate(postX - 0.22, deckY + 2.25, postZ);
  timberParts.push(arm);

  const lanternHood = createBoxSolid(0.34, 0.12, 0.34, 1, false);
  lanternHood.translate(postX - 0.42, deckY + 2.08, postZ);
  ironParts.push(lanternHood);

  const deckMesh = new THREE.Mesh(mergeCleanGeometries(deckParts), woodMat);
  deckMesh.name = 'pier_deck';
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;

  const timberMesh = new THREE.Mesh(mergeCleanGeometries(timberParts), darkWoodMat);
  timberMesh.name = 'pier_pilings';
  timberMesh.castShadow = true;
  timberMesh.receiveShadow = true;

  const ironMesh = new THREE.Mesh(mergeCleanGeometries(ironParts), ironMat);
  ironMesh.name = 'pier_iron';
  ironMesh.castShadow = true;

  const ropeMesh = new THREE.Mesh(mergeCleanGeometries(ropeParts), ropeMat);
  ropeMesh.name = 'pier_ropes';
  ropeMesh.castShadow = true;

  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: paletteHex(ROLES.lanternLight),
    emissive: makePaletteThreeColor(ROLES.lanternLight),
    emissiveIntensity: 0.9,
    roughness: 0.4,
  });
  const lanternGlass = new THREE.Mesh(createBoxSolid(0.22, 0.28, 0.22, 1, false), lanternGlowMat);
  lanternGlass.name = 'pier_lantern_glass';
  lanternGlass.position.set(postX - 0.42, deckY + 1.88, postZ);

  const lanternLight = new THREE.PointLight(paletteHex(ROLES.lanternLight), 1.4, 10, 2);
  lanternLight.position.set(postX - 0.42, deckY + 1.85, postZ);

  group.add(deckMesh, timberMesh, ironMesh, ropeMesh, lanternGlass, lanternLight);
  return { group, lanternLight, lanternGlowMat };
}

/**
 * Velero costero de múltiples piezas con casco cerrado, cabina, mástil, velas sólidas y farol de proa.
 */
export function createSailboatRig3D(
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
): SailboatRig3D {
  const group = new THREE.Group();
  group.name = 'voyage_sailboat';

  const hullMat = toonMatFactory({ map: genTex.textures.bark, gradientMap: genTex.toonGradient });
  const deckMat = toonMatFactory({ map: genTex.textures.wood, gradientMap: genTex.toonGradient });
  const trimMat = toonMatFactory({ color: paletteHex(RAMPS.tejas[1]), gradientMap: genTex.toonGradient });
  const sailMat = toonMatFactory({ color: paletteHex(ROLES.uiCream), gradientMap: genTex.toonGradient });
  const pennantMat = toonMatFactory({ color: paletteHex(RAMPS.tejas[2]), gradientMap: genTex.toonGradient });

  const hullParts: THREE.BufferGeometry[] = [];
  const deckParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [];
  const sailParts: THREE.BufferGeometry[] = [];

  // Keel & Lower Hull
  const lowerHull = createBoxSolid(2.1, 0.85, 5.2, 2, false);
  lowerHull.translate(0, 0.15, 0);
  hullParts.push(lowerHull);

  // Mid flared hull body
  const midHull = createBoxSolid(2.55, 0.65, 5.8, 2, false);
  midHull.translate(0, 0.68, 0.1);
  hullParts.push(midHull);

  // Tapered bow prism (+Z forward)
  const bow = buildClosedPrismXY(
    [[-1.15, -0.35], [1.15, -0.35], [0, 1.35]],
    -0.55,
    0.55,
    1,
  );
  bow.rotateX(Math.PI / 2);
  bow.translate(0, 0.55, 3.0);
  hullParts.push(bow);

  // Raised gunwale rim & bowsprit
  const bowsprit = toCleanNonIndexed(new THREE.CylinderGeometry(0.06, 0.1, 1.9, 6));
  bowsprit.rotateX(Math.PI * 0.42);
  bowsprit.translate(0, 1.32, 3.7);
  hullParts.push(bowsprit);

  // Planked main deck
  const deck = createBoxSolid(2.25, 0.14, 5.35, 1, false);
  deck.translate(0, 0.98, 0.05);
  deckParts.push(deck);

  // Aft deckhouse cabin
  const cabin = createBoxSolid(1.55, 0.95, 1.85, 1, false);
  cabin.translate(0, 1.48, -1.35);
  deckParts.push(cabin);

  const cabinRoof = createBoxSolid(1.75, 0.16, 2.05, 1, false);
  cabinRoof.translate(0, 1.98, -1.35);
  trimParts.push(cabinRoof);

  // Hull waterline crimson stripe & rudder
  const stripeL = createBoxSolid(0.12, 0.22, 5.65, 1, false);
  stripeL.translate(-1.28, 0.82, 0.1);
  trimParts.push(stripeL);

  const stripeR = createBoxSolid(0.12, 0.22, 5.65, 1, false);
  stripeR.translate(1.28, 0.82, 0.1);
  trimParts.push(stripeR);

  const rudder = createBoxSolid(0.14, 0.9, 0.65, 1, false);
  rudder.translate(0, 0.15, -2.95);
  trimParts.push(rudder);

  // Main mast & yardarm
  const mast = toCleanNonIndexed(new THREE.CylinderGeometry(0.09, 0.14, 5.4, 7));
  mast.translate(0, 3.65, 0.45);
  hullParts.push(mast);

  const boom = toCleanNonIndexed(new THREE.CylinderGeometry(0.05, 0.07, 3.0, 6));
  boom.rotateX(Math.PI / 2);
  boom.translate(0, 2.05, -0.95);
  hullParts.push(boom);

  const upperYard = toCleanNonIndexed(new THREE.CylinderGeometry(0.05, 0.06, 2.6, 6));
  upperYard.rotateY(Math.PI / 2);
  upperYard.rotateZ(0.08);
  upperYard.translate(0, 5.15, 0.65);
  hullParts.push(upperYard);

  // Closed 3D billowing main sail & foresail (solid extruded/curved boxes — zero DoubleSide)
  const mainSailLower = createBoxSolid(0.08, 1.6, 2.75, 1, false);
  mainSailLower.rotateZ(-0.14);
  mainSailLower.translate(0.12, 2.95, -0.9);
  sailParts.push(mainSailLower);

  const mainSailUpper = createBoxSolid(0.08, 1.55, 2.45, 1, false);
  mainSailUpper.rotateZ(0.12);
  mainSailUpper.translate(0.12, 4.35, -0.75);
  sailParts.push(mainSailUpper);

  const jibSail = buildClosedPrismXY(
    [[0, 0], [0, 3.1], [2.45, 0]],
    -0.04,
    0.04,
    1,
  );
  jibSail.rotateY(-Math.PI / 2);
  jibSail.translate(0.03, 1.55, 1.0);
  sailParts.push(jibSail);

  const hullMesh = new THREE.Mesh(mergeCleanGeometries(hullParts), hullMat);
  hullMesh.name = 'boat_hull';
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;

  const deckMesh = new THREE.Mesh(mergeCleanGeometries(deckParts), deckMat);
  deckMesh.name = 'boat_deck';
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;

  const trimMesh = new THREE.Mesh(mergeCleanGeometries(trimParts), trimMat);
  trimMesh.name = 'boat_trim';
  trimMesh.castShadow = true;

  const sailMesh = new THREE.Mesh(mergeCleanGeometries(sailParts), sailMat);
  sailMesh.name = 'boat_sails';
  sailMesh.castShadow = true;

  const pennantGeo = createBoxSolid(0.04, 0.34, 0.95, 1, false);
  pennantGeo.translate(0, 6.22, -0.05);
  const pennantMesh = new THREE.Mesh(pennantGeo, pennantMat);
  pennantMesh.name = 'boat_pennant';

  const cabinWindowMat = new THREE.MeshStandardMaterial({
    color: paletteHex(ROLES.windowLit),
    emissive: makePaletteThreeColor(ROLES.windowGlow),
    emissiveIntensity: 0.7,
    roughness: 0.4,
  });
  const portholeL = new THREE.Mesh(createBoxSolid(0.08, 0.26, 0.42, 1, false), cabinWindowMat);
  portholeL.position.set(-0.79, 1.52, -1.35);
  const portholeR = new THREE.Mesh(createBoxSolid(0.08, 0.26, 0.42, 1, false), cabinWindowMat);
  portholeR.position.set(0.79, 1.52, -1.35);

  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: paletteHex(ROLES.lanternLight),
    emissive: makePaletteThreeColor(ROLES.lanternLight),
    emissiveIntensity: 1.0,
    roughness: 0.35,
  });
  const bowLantern = new THREE.Mesh(createBoxSolid(0.18, 0.24, 0.18, 1, false), lanternGlowMat);
  bowLantern.position.set(0, 1.6, 4.4);

  const lanternLight = new THREE.PointLight(paletteHex(ROLES.lanternLight), 1.2, 8, 2);
  lanternLight.position.set(0, 1.75, 4.35);

  group.add(
    hullMesh,
    deckMesh,
    trimMesh,
    sailMesh,
    pennantMesh,
    portholeL,
    portholeR,
    bowLantern,
    lanternLight,
  );

  const basePos = new THREE.Vector3();
  let initializedBase = false;

  return {
    group,
    cabinWindowMat,
    lanternGlowMat,
    lanternLight,
    update: (elapsedSec, speedFactor = 0) => {
      if (!initializedBase) {
        basePos.copy(group.position);
        initializedBase = true;
      }
      const bobAmp = 0.08 + speedFactor * 0.08;
      const rollAmp = 0.035 + speedFactor * 0.04;
      group.position.y = basePos.y + Math.sin(elapsedSec * 1.9) * bobAmp;
      group.rotation.z = Math.sin(elapsedSec * 1.35) * rollAmp;
      group.rotation.x = Math.cos(elapsedSec * 1.6) * (0.02 + speedFactor * 0.035);
      pennantMesh.rotation.y = Math.sin(elapsedSec * 4.5) * 0.16;
    },
  };
}
