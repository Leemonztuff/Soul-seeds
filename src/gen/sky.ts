import * as THREE from 'three';
import { makeTwoSidedCardGeometry } from '../core/geometry';
import { makePaletteThreeColor, ROLES } from '../core/palette';
import { mulberry32 } from '../core/rng';
import type { GeneratedTextures } from './textures';

export interface TimeOfDayLighting {
  skyColor: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  sunPosition: THREE.Vector3;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  nightFactor: number;
  warmGrading: number;
}

const C_MORNING_SKY = makePaletteThreeColor(ROLES.morningFog).lerp(makePaletteThreeColor(59), 0.35);
const C_NOON_SKY = makePaletteThreeColor(58).lerp(makePaletteThreeColor(59), 0.55);
const C_GOLDEN_SKY = makePaletteThreeColor(49); // durazno
const C_NIGHT_SKY = makePaletteThreeColor(ROLES.nightSky);

const C_MORNING_SUN = makePaletteThreeColor(ROLES.morningSun);
const C_GOLDEN_SUN = makePaletteThreeColor(ROLES.campfireLight);
const C_NIGHT_MOON = makePaletteThreeColor(ROLES.moonLight);

const C_HEMI_DAY_SKY = makePaletteThreeColor(ROLES.hemiDaySky).lerp(makePaletteThreeColor(ROLES.morningFog), 0.35);
const C_HEMI_DAY_GND = makePaletteThreeColor(ROLES.hemiDayGround).lerp(makePaletteThreeColor(54), 0.36);
const C_HEMI_NIGHT_SKY = makePaletteThreeColor(ROLES.hemiNightSky);
const C_HEMI_NIGHT_GND = makePaletteThreeColor(ROLES.hemiNightGround);

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function evaluateTimeOfDay(hours: number, out: TimeOfDayLighting): TimeOfDayLighting {
  const h = ((hours % 24) + 24) % 24;

  const dawn = smoothstep(5.0, 7.8, h);
  const dusk = 1 - smoothstep(17.2, 20.2, h);
  const dayAmount = Math.min(dawn, dusk);
  const nightFactor = 1 - dayAmount;

  const morningMist = Math.exp(-Math.pow((h - 7.3) / 2.0, 2));
  const goldenHour = Math.exp(-Math.pow((h - 17.2) / 1.85, 2));

  if (nightFactor > 0.5) {
    out.skyColor.copy(C_NIGHT_SKY).lerp(C_GOLDEN_SKY, (1 - nightFactor) * 0.72);
  } else if (morningMist > 0.35) {
    out.skyColor.copy(C_NOON_SKY).lerp(C_MORNING_SKY, morningMist);
  } else {
    out.skyColor.copy(C_NOON_SKY).lerp(C_GOLDEN_SKY, goldenHour * 0.85);
  }

  out.fogColor.copy(out.skyColor);
  out.fogDensity = 0.0055 + morningMist * 0.009 + nightFactor * 0.0045;

  const sunAngle = ((h - 6) / 12) * Math.PI;
  const sunHeight = Math.max(8, Math.sin(sunAngle) * 26);
  const moonMix = smoothstep(0.42, 0.85, nightFactor);
  const lightY = sunHeight * (1 - moonMix) + 20 * moonMix;
  const sunX = -Math.cos(sunAngle) * 20 - 4;
  out.sunPosition.set(sunX, lightY, 16);

  out.sunColor.copy(C_MORNING_SUN).lerp(C_GOLDEN_SUN, goldenHour).lerp(C_NIGHT_MOON, nightFactor);
  out.sunIntensity = 0.65 * nightFactor + 2.05 * dayAmount;

  out.hemiSky.copy(C_HEMI_DAY_SKY).lerp(C_HEMI_NIGHT_SKY, nightFactor);
  out.hemiGround.copy(C_HEMI_DAY_GND).lerp(C_HEMI_NIGHT_GND, nightFactor);
  out.hemiIntensity = 0.74 * nightFactor + 1.32 * dayAmount;
  out.warmGrading = Math.min(1, 0.55 + goldenHour * 0.45);

  return out;
}

export interface SkyDomeRig {
  group: THREE.Group;
  starsMat: THREE.PointsMaterial;
  shootingStar: THREE.Mesh;
  update: (timeSec: number, nightFactor: number, centerX: number, centerZ: number) => void;
}

export function createSkyRig(seed: number, genTex: GeneratedTextures): SkyDomeRig {
  const group = new THREE.Group();
  const rng = mulberry32(seed);

  const starCount = 160;
  const positions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = 0.15 + rng() * (Math.PI * 0.38);
    const r = 68;
    positions[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
    positions[i * 3 + 1] = Math.sin(phi) * r + 8;
    positions[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const starsMat = new THREE.PointsMaterial({
    map: genTex.textures.star,
    size: 1.6,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
    sizeAttenuation: true,
  });
  const stars = new THREE.Points(geo, starsMat);
  group.add(stars);

  const streakGeo = makeTwoSidedCardGeometry(3.2, 0.28);
  const streakMat = new THREE.MeshBasicMaterial({
    color: makePaletteThreeColor(ROLES.starGlow),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const shootingStar = new THREE.Mesh(streakGeo, streakMat);
  shootingStar.rotation.z = -0.35;
  group.add(shootingStar);

  const nextShoot = 4;

  return {
    group,
    starsMat,
    shootingStar,
    update: (timeSec, nightFactor, centerX, centerZ) => {
      group.position.set(centerX, 0, centerZ);
      starsMat.opacity = Math.max(0, (nightFactor - 0.35) / 0.65);
      stars.rotation.y = timeSec * 0.005;

      if (nightFactor > 0.6) {
        const cycle = timeSec % 9.5;
        if (cycle > nextShoot && cycle < nextShoot + 0.9) {
          const p = (cycle - nextShoot) / 0.9;
          shootingStar.position.set(-28 + p * 56, 36 - p * 16, -42);
          streakMat.opacity = Math.sin(p * Math.PI) * 0.95;
          shootingStar.visible = true;
        } else {
          shootingStar.visible = false;
        }
      } else {
        shootingStar.visible = false;
      }
    },
  };
}
