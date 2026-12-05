import * as THREE from 'three';
import { createBoxSolid, makeTwoSidedCardGeometry } from '../core/geometry';
import { makePaletteThreeColor, RAMPS, ROLES } from '../core/palette';
import { mulberry32 } from '../core/rng';
import type { GeneratedTextures } from './textures';

interface ParticleSlot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  scale: number;
}

export interface ParticleRig {
  group: THREE.Group;
  spawnStepDust: (x: number, y: number, z: number, scale?: number) => void;
  update: (dt: number, timeSec: number, fuelRatio: number, nightFactor?: number) => void;
}

export function createParticleRig(
  seed: number,
  genTex: GeneratedTextures,
  campfirePos: { x: number; y: number; z: number },
  waterfallPos: { x: number; y: number; z: number; width: number },
  chimneyPos: { x: number; y: number; z: number } = { x: -5.55, y: 6.1, z: -3.95 },
  steppingStones: { x: number; y: number; z: number }[] = [],
): ParticleRig {
  const rng = mulberry32(seed);
  const group = new THREE.Group();
  group.name = 'particles';

  // 1. Campfire sparks
  const sparkCount = 16;
  const sparkPool: ParticleSlot[] = [];
  const sparkGeo = makeTwoSidedCardGeometry(0.16, 0.16, { upwardBias: 0.4 });
  const sparkMat = new THREE.MeshBasicMaterial({ map: genTex.textures.spark, alphaTest: 0.5 });
  const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, sparkCount);
  sparkMesh.name = 'particles_sparks';
  sparkMesh.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(campfirePos.x, campfirePos.y + 1.2, campfirePos.z),
    3.5,
  );
  for (let i = 0; i < sparkCount; i++) {
    sparkPool.push({
      x: campfirePos.x + (rng() - 0.5) * 0.4,
      y: campfirePos.y + rng() * 1.4,
      z: campfirePos.z + (rng() - 0.5) * 0.4,
      vx: (rng() - 0.5) * 0.35,
      vy: 0.9 + rng() * 0.8,
      vz: (rng() - 0.5) * 0.35,
      age: rng() * 1.5,
      life: 1.2 + rng() * 0.9,
      scale: 0.7 + rng() * 0.6,
    });
  }
  group.add(sparkMesh);

  // 2. Chimney smoke puffs (solid low-poly cubes, zero DoubleSide)
  const smokeCount = 12;
  const smokePool: ParticleSlot[] = [];
  const smokeGeo = createBoxSolid(0.32, 0.28, 0.32, 0.32, true);
  const smokeMat = new THREE.MeshBasicMaterial({
    color: makePaletteThreeColor(ROLES.uiCreamDark),
  });
  const smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, smokeCount);
  smokeMesh.name = 'particles_smoke';
  smokeMesh.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(chimneyPos.x + 1.2, chimneyPos.y + 2.5, chimneyPos.z),
    6.0,
  );
  for (let i = 0; i < smokeCount; i++) {
    smokePool.push({
      x: chimneyPos.x + (rng() - 0.5) * 0.2,
      y: chimneyPos.y + rng() * 2.5,
      z: chimneyPos.z + (rng() - 0.5) * 0.2,
      vx: 0.28 + rng() * 0.15,
      vy: 0.65 + rng() * 0.25,
      vz: (rng() - 0.5) * 0.12,
      age: rng() * 3.0,
      life: 3.0,
      scale: 0.6 + rng() * 0.6,
    });
  }
  group.add(smokeMesh);

  // 3. Drifting autumn leaves across 3 palette hues (orange, yellow, pink)
  const leafGroups: { mesh: THREE.InstancedMesh; pool: ParticleSlot[] }[] = [];
  const leafGeo = makeTwoSidedCardGeometry(0.28, 0.28, { upwardBias: 0.5 });
  const leafTextures = [
    genTex.textures.fallenLeaf,
    genTex.textures.fallenLeafYellow,
    genTex.textures.fallenLeafPink,
  ];
  const leavesPerGroup = 12;
  leafTextures.forEach((tex, gIdx) => {
    const mat = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5 });
    const mesh = new THREE.InstancedMesh(leafGeo, mat, leavesPerGroup);
    mesh.name = `particles_leaves_${gIdx}`;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 0), 36);
    const pool: ParticleSlot[] = [];
    for (let i = 0; i < leavesPerGroup; i++) {
      pool.push({
        x: (rng() - 0.5) * 32,
        y: 1.5 + rng() * 7,
        z: (rng() - 0.5) * 32,
        vx: 0.45 + rng() * 0.55,
        vy: -(0.22 + rng() * 0.25),
        vz: (rng() - 0.5) * 0.35,
        age: rng() * 10,
        life: 10,
        scale: 0.65 + rng() * 0.65,
      });
    }
    group.add(mesh);
    leafGroups.push({ mesh, pool });
  });

  // 4. Waterfall mist cubes
  const mistCount = 18;
  const mistPool: ParticleSlot[] = [];
  const mistGeo = createBoxSolid(0.26, 0.26, 0.26, 0.26, true);
  const mistMat = new THREE.MeshBasicMaterial({ color: makePaletteThreeColor(ROLES.mist) });
  const mistMesh = new THREE.InstancedMesh(mistGeo, mistMat, mistCount);
  mistMesh.name = 'particles_mist';
  mistMesh.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(waterfallPos.x, waterfallPos.y + 0.8, waterfallPos.z + 0.8),
    waterfallPos.width + 3,
  );
  for (let i = 0; i < mistCount; i++) {
    mistPool.push({
      x: waterfallPos.x + (rng() - 0.5) * waterfallPos.width * 0.8,
      y: waterfallPos.y + rng() * 0.6,
      z: waterfallPos.z + 0.5 + rng() * 0.8,
      vx: (rng() - 0.5) * 0.25,
      vy: 0.5 + rng() * 0.5,
      vz: 0.6 + rng() * 0.5,
      age: rng() * 0.9,
      life: 0.85,
      scale: 0.6 + rng() * 0.7,
    });
  }
  group.add(mistMesh);

  // 5. Night fireflies
  const fireflyCount = 20;
  const fireflyPool: ParticleSlot[] = [];
  const fireflyGeo = createBoxSolid(0.11, 0.11, 0.11, 0.11, true);
  const fireflyMat = new THREE.MeshBasicMaterial({ color: makePaletteThreeColor(RAMPS.copa_lima[3]) });
  const fireflyMesh = new THREE.InstancedMesh(fireflyGeo, fireflyMat, fireflyCount);
  fireflyMesh.name = 'particles_fireflies';
  fireflyMesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, 0), 30);
  for (let i = 0; i < fireflyCount; i++) {
    fireflyPool.push({
      x: -10 + rng() * 26,
      y: 1.0 + rng() * 2.2,
      z: -14 + rng() * 28,
      vx: (rng() - 0.5) * 0.6,
      vy: (rng() - 0.5) * 0.25,
      vz: (rng() - 0.5) * 0.6,
      age: rng() * 4,
      life: 4,
      scale: 0.8 + rng() * 0.5,
    });
  }
  group.add(fireflyMesh);

  // 6. Daytime golden pollen motes
  const pollenCount = 22;
  const pollenPool: ParticleSlot[] = [];
  const pollenGeo = createBoxSolid(0.08, 0.08, 0.08, 0.08, true);
  const pollenMat = new THREE.MeshBasicMaterial({ color: makePaletteThreeColor(ROLES.goldenSun) });
  const pollenMesh = new THREE.InstancedMesh(pollenGeo, pollenMat, pollenCount);
  pollenMesh.name = 'particles_pollen';
  pollenMesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(-1, 2, 1), 24);
  for (let i = 0; i < pollenCount; i++) {
    pollenPool.push({
      x: -14 + rng() * 24,
      y: 0.9 + rng() * 3.0,
      z: -12 + rng() * 24,
      vx: 0.18 + rng() * 0.18,
      vy: (rng() - 0.5) * 0.1,
      vz: (rng() - 0.5) * 0.18,
      age: rng() * 6,
      life: 6,
      scale: 0.8 + rng() * 0.4,
    });
  }
  group.add(pollenMesh);

  // 7. River water wake ripples around waterfall & stepping stones
  const rippleOrigins = [
    { x: waterfallPos.x, y: waterfallPos.y + 0.04, z: waterfallPos.z + 1.5 },
    ...steppingStones.map((s) => ({ x: s.x, y: -0.71, z: s.z + 0.2 })),
  ];
  const rippleCount = Math.max(4, rippleOrigins.length * 2);
  const rippleGeo = createBoxSolid(0.95, 0.03, 0.95, 1, true);
  const rippleMat = new THREE.MeshBasicMaterial({ color: makePaletteThreeColor(RAMPS.espuma[1]) });
  const rippleMesh = new THREE.InstancedMesh(rippleGeo, rippleMat, rippleCount);
  rippleMesh.name = 'particles_ripples';
  rippleMesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(8, 0, 0), 36);
  group.add(rippleMesh);

  // 8. Pooled overworld footstep dust puffs
  const stepDustCount = 24;
  const stepDustPool: ParticleSlot[] = [];
  const stepDustGeo = createBoxSolid(0.18, 0.11, 0.18, 1, true);
  const stepDustMat = new THREE.MeshBasicMaterial({ color: makePaletteThreeColor(RAMPS.tierra[3]) });
  const stepDustMesh = new THREE.InstancedMesh(stepDustGeo, stepDustMat, stepDustCount);
  stepDustMesh.name = 'particles_step_dust';
  stepDustMesh.frustumCulled = false;
  for (let i = 0; i < stepDustCount; i++) {
    stepDustPool.push({ x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, age: 1, life: 0.45, scale: 0 });
  }
  group.add(stepDustMesh);
  let stepDustCursor = 0;

  const _dummy = new THREE.Object3D();

  return {
    group,
    spawnStepDust: (x, y, z, scale = 1) => {
      const slot = stepDustPool[stepDustCursor % stepDustCount];
      stepDustCursor = (stepDustCursor + 1) % stepDustCount;
      const jitter = ((stepDustCursor * 37) % 11) / 11 - 0.5;
      slot.x = x + jitter * 0.22;
      slot.y = y + 0.06;
      slot.z = z - jitter * 0.18;
      slot.vx = jitter * 0.45;
      slot.vy = 0.55 + Math.abs(jitter) * 0.4;
      slot.vz = -jitter * 0.35;
      slot.age = 0;
      slot.life = 0.42;
      slot.scale = scale;
    },
    update: (dt, timeSec, fuelRatio, nightFactor = 0) => {
      // Sparks
      for (let i = 0; i < sparkCount; i++) {
        const s = sparkPool[i];
        s.age += dt;
        if (s.age >= s.life) {
          s.age = 0;
          s.x = campfirePos.x + Math.sin(timeSec * 3.1 + i) * 0.28;
          s.y = campfirePos.y + 0.35;
          s.z = campfirePos.z + Math.cos(timeSec * 2.7 + i) * 0.28;
        }
        s.x += (s.vx + Math.sin(timeSec * 4 + i) * 0.2) * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        const t = s.age / s.life;
        const sc = fuelRatio > 0.02 ? s.scale * (1 - t) : 0;
        _dummy.position.set(s.x, s.y, s.z);
        _dummy.rotation.set(0, timeSec * 2 + i, 0);
        _dummy.scale.set(sc, sc, sc);
        _dummy.updateMatrix();
        sparkMesh.setMatrixAt(i, _dummy.matrix);
      }
      sparkMesh.instanceMatrix.needsUpdate = true;

      // Chimney smoke
      for (let i = 0; i < smokeCount; i++) {
        const s = smokePool[i];
        s.age += dt;
        if (s.age >= s.life) {
          s.age = 0;
          s.x = chimneyPos.x + Math.sin(timeSec + i) * 0.1;
          s.y = chimneyPos.y;
          s.z = chimneyPos.z + Math.cos(timeSec + i) * 0.1;
        }
        s.x += (s.vx + Math.sin(timeSec * 1.4 + i) * 0.12) * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        const t = s.age / s.life;
        const sc = s.scale * Math.sin(t * Math.PI);
        _dummy.position.set(s.x, s.y, s.z);
        _dummy.rotation.set(0, timeSec * 0.4 + i, 0);
        _dummy.scale.set(sc, sc, sc);
        _dummy.updateMatrix();
        smokeMesh.setMatrixAt(i, _dummy.matrix);
      }
      smokeMesh.instanceMatrix.needsUpdate = true;

      // Autumn leaves (3 hue groups)
      leafGroups.forEach(({ mesh, pool }, gIdx) => {
        for (let i = 0; i < pool.length; i++) {
          const l = pool[i];
          l.x += (l.vx + Math.sin(timeSec * 1.4 + i + gIdx) * 0.35) * dt;
          l.y += l.vy * dt;
          l.z += (l.vz + Math.cos(timeSec * 1.1 + i + gIdx) * 0.2) * dt;
          if (l.y < 0.6) {
            l.y = 7.5;
            l.x = -16 + (((i + gIdx * 11) * 7.3) % 32);
          }
          if (l.x > 18) l.x = -18;
          _dummy.position.set(l.x, l.y, l.z);
          _dummy.rotation.set(timeSec + i, timeSec * 1.5 + i, 0);
          _dummy.scale.set(l.scale, l.scale, l.scale);
          _dummy.updateMatrix();
          mesh.setMatrixAt(i, _dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
      });

      // Waterfall mist
      for (let i = 0; i < mistCount; i++) {
        const m = mistPool[i];
        m.age += dt;
        if (m.age >= m.life) {
          m.age = 0;
          m.x = waterfallPos.x + Math.sin(i * 1.7 + timeSec) * waterfallPos.width * 0.4;
          m.y = waterfallPos.y + 0.05;
          m.z = waterfallPos.z + 0.45;
        }
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.z += m.vz * dt;
        const sc = m.scale * Math.sin((m.age / m.life) * Math.PI);
        _dummy.position.set(m.x, m.y, m.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(sc, sc, sc);
        _dummy.updateMatrix();
        mistMesh.setMatrixAt(i, _dummy.matrix);
      }
      mistMesh.instanceMatrix.needsUpdate = true;

      // Night fireflies
      const showFireflies = nightFactor > 0.25;
      fireflyMesh.visible = showFireflies;
      if (showFireflies) {
        for (let i = 0; i < fireflyCount; i++) {
          const f = fireflyPool[i];
          const px = f.x + Math.sin(timeSec * 1.1 + i * 1.9) * 0.9;
          const py = f.y + Math.sin(timeSec * 2.2 + i) * 0.35;
          const pz = f.z + Math.cos(timeSec * 1.3 + i * 1.7) * 0.9;
          const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.5 + i * 2.3);
          const sc = pulse > 0.25 ? f.scale * nightFactor : 0;
          _dummy.position.set(px, py, pz);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(sc, sc, sc);
          _dummy.updateMatrix();
          fireflyMesh.setMatrixAt(i, _dummy.matrix);
        }
        fireflyMesh.instanceMatrix.needsUpdate = true;
      }

      // Daytime pollen
      const showPollen = nightFactor < 0.65;
      pollenMesh.visible = showPollen;
      if (showPollen) {
        for (let i = 0; i < pollenCount; i++) {
          const p = pollenPool[i];
          p.x += (p.vx + Math.sin(timeSec + i) * 0.1) * dt;
          if (p.x > 10) p.x = -14;
          const py = p.y + Math.sin(timeSec * 1.5 + i) * 0.25;
          const sc = p.scale * (1 - nightFactor);
          _dummy.position.set(p.x, py, p.z);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(sc, sc, sc);
          _dummy.updateMatrix();
          pollenMesh.setMatrixAt(i, _dummy.matrix);
        }
        pollenMesh.instanceMatrix.needsUpdate = true;
      }

      // Water wake ripples
      for (let i = 0; i < rippleCount; i++) {
        const origin = rippleOrigins[i % rippleOrigins.length];
        const phase = (timeSec * 0.65 + (i / rippleCount) * 1.5) % 1;
        const sc = 0.4 + phase * 0.95;
        const pulse = phase < 0.85 ? sc : 0;
        _dummy.position.set(origin.x, origin.y, origin.z + phase * 0.35);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(pulse, 1, pulse);
        _dummy.updateMatrix();
        rippleMesh.setMatrixAt(i, _dummy.matrix);
      }
      rippleMesh.instanceMatrix.needsUpdate = true;

      // Overworld footstep dust
      for (let i = 0; i < stepDustCount; i++) {
        const d = stepDustPool[i];
        if (d.age < d.life) {
          d.age += dt;
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          d.z += d.vz * dt;
          const t = Math.min(1, d.age / d.life);
          const sc = d.scale * (1 - t);
          _dummy.position.set(d.x, d.y, d.z);
          _dummy.rotation.set(0, d.age * 4, 0);
          _dummy.scale.set(sc, sc, sc);
        } else {
          _dummy.position.set(0, -999, 0);
          _dummy.scale.set(0, 0, 0);
        }
        _dummy.updateMatrix();
        stepDustMesh.setMatrixAt(i, _dummy.matrix);
      }
      stepDustMesh.instanceMatrix.needsUpdate = true;
    },
  };
}
