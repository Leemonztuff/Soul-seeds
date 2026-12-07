import * as THREE from 'three';
import { disposeObject3D } from '../core/geometry';
import { makePaletteThreeColor, paletteHex, ROLES } from '../core/palette';
import { getNormalizedCreatureScale } from '../core/scales';
import {
  createCreatureInstance3D,
  profileFromMonsterInstance,
  resolveCreatureRigId,
  type CreatureInstance3D,
} from '../creatures';
import { createIncubatorMachine3D } from '../gen/monsterMeshes';
import type { GeneratedTextures } from '../gen/textures';
import { getMonsterSpecies } from '../monsters/MonsterDatabase';
import type { MonsterInstance } from '../monsters/types';

export interface IncubatorStageController {
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  update: (opts: {
    aspect: number;
    temperature: number;
    phase: 'setup' | 'incubating' | 'hatching' | 'done';
    phaseProgress: number;
    hatchedMonster: MonsterInstance | null;
    elapsedSec: number;
    dt?: number;
  }) => void;
  dispose: () => void;
}

const TEMP_COLOR_INDICES = [5, 58, 57, 40, 44, 3, 25, 24, 7] as const;

export function createIncubatorStage3D(
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
  aspect: number,
): IncubatorStageController {
  const scene = new THREE.Scene();
  scene.background = makePaletteThreeColor(ROLES.nightSky);

  const halfH = 2.55;
  const camera = new THREE.OrthographicCamera(-halfH * aspect, halfH * aspect, halfH, -halfH, -20, 40);
  camera.position.set(3.4, 2.4, 3.9);
  camera.lookAt(0, 1.05, 0);

  const hemi = new THREE.HemisphereLight(paletteHex(ROLES.hemiDaySky), paletteHex(ROLES.grassShadow), 1.15);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(paletteHex(ROLES.morningSun), 1.9);
  keyLight.position.set(4.5, 7.5, 6);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(paletteHex(ROLES.uiBlue), 0.98);
  rimLight.position.set(-4.5, 4.5, -4);
  scene.add(rimLight);

  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(2.4, 2.6, 0.25, 12),
    toonMatFactory({ map: genTex.textures.stoneWall, gradientMap: genTex.toonGradient }),
  );
  floor.position.y = -0.12;
  scene.add(floor);

  const machine = createIncubatorMachine3D(genTex, toonMatFactory);
  scene.add(machine.group);

  // Open illuminated birth showcase pedestal (unobstructed 360° silhouette on hatch/done)
  const birthPedestal = new THREE.Group();
  const pedBase = new THREE.Mesh(
    new THREE.CylinderGeometry(1.06, 1.24, 0.36, 10),
    toonMatFactory({ map: genTex.textures.stoneWall, gradientMap: genTex.toonGradient }),
  );
  pedBase.position.y = 0.18;
  birthPedestal.add(pedBase);
  const pedTrim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.92, 0.98, 0.14, 10),
    toonMatFactory({ color: paletteHex(ROLES.uiGold), gradientMap: genTex.toonGradient }),
  );
  pedTrim.position.y = 0.43;
  birthPedestal.add(pedTrim);
  const pedGlowRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.96, 0.045, 6, 18),
    new THREE.MeshToonMaterial({
      color: paletteHex(ROLES.uiGold),
      emissive: paletteHex(ROLES.uiGold),
      emissiveIntensity: 0.65,
      gradientMap: genTex.toonGradient,
    }),
  );
  pedGlowRing.rotation.x = Math.PI * 0.5;
  pedGlowRing.position.y = 0.5;
  birthPedestal.add(pedGlowRing);
  birthPedestal.visible = false;
  scene.add(birthPedestal);

  // Seed core floating inside chamber
  const seedOrb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.26, 0),
    new THREE.MeshToonMaterial({ color: paletteHex(ROLES.uiGold), gradientMap: genTex.toonGradient }),
  );
  seedOrb.position.set(0, 1.12, 0);
  scene.add(seedOrb);

  const monsterMount = new THREE.Group();
  monsterMount.position.set(0, 0.5, 0);
  scene.add(monsterMount);

  let renderedMonsterId = '';
  let activeCreature: CreatureInstance3D | null = null;
  let lastPhase: 'setup' | 'incubating' | 'hatching' | 'done' = 'setup';
  let celebrationTimer = 0;

  const clearCreature = () => {
    if (activeCreature) {
      monsterMount.remove(activeCreature.group);
      activeCreature.dispose();
      activeCreature = null;
    }
    renderedMonsterId = '';
  };

  return {
    scene,
    camera,
    update: ({ aspect: nextAspect, temperature, phase, phaseProgress, hatchedMonster, elapsedSec, dt }) => {
      const safeDt = Math.max(0.001, Math.min(0.1, dt ?? 1 / 60));
      const isPortrait = nextAspect < 1.0;
      const isCutscene = phase === 'incubating' || phase === 'hatching';
      const effectiveHalfH = isPortrait
        ? Math.max(halfH * 1.18, 1.75 / Math.max(0.38, nextAspect))
        : phase === 'done'
          ? halfH * 0.94
          : halfH;
      const effectiveHalfW = effectiveHalfH * nextAspect;
      const xShift = isPortrait ? 0 : effectiveHalfW * 0.22;
      const yShift = isPortrait
        ? -effectiveHalfH * (isCutscene ? 0.18 : 0.5)
        : 0;
      camera.left = -effectiveHalfW + xShift;
      camera.right = effectiveHalfW + xShift;
      camera.top = effectiveHalfH + yShift;
      camera.bottom = -effectiveHalfH + yShift;
      camera.updateProjectionMatrix();

      const tempIdx = Math.max(0, Math.min(8, Math.round(temperature) - 1));
      const colorStr = paletteHex(TEMP_COLOR_INDICES[tempIdx]);
      machine.glassMat.color.set(colorStr);
      machine.glassMat.emissive.set(colorStr);
      machine.coreLight.color.set(colorStr);
      (pedGlowRing.material as THREE.MeshToonMaterial).emissive.set(colorStr);

      if (phase === 'incubating') {
        machine.group.visible = true;
        birthPedestal.visible = false;
        const shake = Math.sin(elapsedSec * 28) * 0.04;
        machine.group.position.set(shake, 0, 0);
        machine.glassMat.opacity = 0.68;
        machine.glassMat.emissiveIntensity = 0.72 + Math.sin(elapsedSec * 12) * 0.25;
        seedOrb.visible = true;
        seedOrb.scale.setScalar(1 + Math.sin(elapsedSec * 10) * 0.14);
        seedOrb.rotation.y = elapsedSec * 4;
        monsterMount.visible = false;
      } else if (phase === 'hatching' || phase === 'done') {
        // Lift the incubator capsule smoothly upward during hatching and reveal unobstructed pedestal
        birthPedestal.visible = true;
        if (phase === 'hatching') {
          const lift = Math.min(1, Math.max(0, phaseProgress));
          machine.group.visible = lift < 0.92;
          machine.group.position.set(0, lift * 3.6, 0);
          machine.glassMat.opacity = Math.max(0.05, 0.68 * (1 - lift));
        } else {
          machine.group.visible = false;
          machine.group.position.set(0, 0, 0);
        }
        seedOrb.visible = false;
        monsterMount.visible = true;

        if (hatchedMonster && renderedMonsterId !== hatchedMonster.id) {
          clearCreature();
          renderedMonsterId = hatchedMonster.id;
          const species = getMonsterSpecies(hatchedMonster.speciesId);
          if (species) {
            const rigId = resolveCreatureRigId(species.id, species.archetype);
            const showcaseScale = getNormalizedCreatureScale(rigId, 'incubatorShowcase');
            activeCreature = createCreatureInstance3D(
              profileFromMonsterInstance(hatchedMonster, species, showcaseScale),
              genTex.toonGradient,
            );
            activeCreature.triggerAction('summon', true);
            activeCreature.triggerBurst('summon_aura', 12);
            monsterMount.add(activeCreature.group);
          }
          celebrationTimer = 2.4;
        }

        if (activeCreature) {
          if (phase === 'done' && lastPhase !== 'done') {
            activeCreature.setLocomotion('victory');
            activeCreature.triggerBurst('magic', 9);
            celebrationTimer = 2.4;
          } else if (phase === 'done' && celebrationTimer > 0) {
            celebrationTimer -= safeDt;
            if (celebrationTimer <= 0) {
              activeCreature.setLocomotion('idle');
            }
          }
          activeCreature.update(safeDt);
        }

        monsterMount.scale.setScalar(1);
        monsterMount.position.y = 0.5;
        monsterMount.rotation.y = elapsedSec * 0.62;
        pedGlowRing.rotation.z = elapsedSec * 0.8;
      } else {
        if (activeCreature) clearCreature();
        machine.group.visible = true;
        birthPedestal.visible = false;
        machine.group.position.set(0, 0, 0);
        machine.glassMat.opacity = 0.68;
        machine.glassMat.emissiveIntensity = 0.45;
        seedOrb.visible = true;
        seedOrb.scale.setScalar(1);
        seedOrb.rotation.y = elapsedSec * 1.4;
        seedOrb.position.y = 1.12 + Math.sin(elapsedSec * 2.2) * 0.06;
        monsterMount.visible = false;
      }

      lastPhase = phase;
    },
    dispose: () => {
      clearCreature();
      disposeObject3D(scene);
      scene.clear();
    },
  };
}

