import * as THREE from 'three';
import { createBoxSolid, disposeObject3D } from '../core/geometry';
import { makePaletteThreeColor, paletteHex, RAMPS, ROLES } from '../core/palette';
import { COMBAT_GRID_METRICS, getNormalizedCreatureScale } from '../core/scales';
import {
  createCreatureInstance3D,
  resolveCreatureRigId,
  resolveSkillVfxKind,
  type CreatureInstance3D,
} from '../creatures';
import type { GeneratedTextures } from '../gen/textures';
import { getReachableTiles, getTilesInRange, manhattanDist } from './CombatGrid';
import { getActiveUnit } from './TacticalCombatEngine';
import type { CombatUiMode } from '../core/GameState';
import type { CombatUnit, TacticalCombatState } from './types';

export interface CombatScene3DController {
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  syncState: (
    state: TacticalCombatState,
    uiMode: CombatUiMode,
    elapsedSec: number,
    cursorTile?: { gx: number; gz: number },
    dt?: number,
  ) => void;
  updateCamera: (aspect: number, yawDelta: number, zoomDelta: number) => void;
  setTimeMood: (skyColor: THREE.Color, nightFactor: number) => void;
  pickTileAtNdc: (ndcX: number, ndcY: number) => { gx: number; gz: number } | null;
  dispose: () => void;
}

interface CombatUnitVisual {
  unitId: string;
  team: 'player' | 'enemy';
  group: THREE.Group;
  creature: CreatureInstance3D;
  ring: THREE.Mesh;
  shadow: THREE.Mesh;
  worldPos: THREE.Vector3;
  facingYaw: number;
  targetYaw: number;
  combatFocusTimer: number;
}

const TILE_STEP = COMBAT_GRID_METRICS.tileStep;
const ELEV_STEP = COMBAT_GRID_METRICS.elevStep;

function shortestAngleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createCombatScene3D(genTex: GeneratedTextures, aspect: number): CombatScene3DController {
  const scene = new THREE.Scene();
  scene.background = makePaletteThreeColor(ROLES.nightSky);
  scene.fog = new THREE.FogExp2(paletteHex(ROLES.nightSky), 0.012);

  let frustumHalfH = 7.6;
  let yaw = Math.PI * 0.25;
  const camera = new THREE.OrthographicCamera(
    -frustumHalfH * aspect,
    frustumHalfH * aspect,
    frustumHalfH,
    -frustumHalfH,
    -40,
    120,
  );

  const hemi = new THREE.HemisphereLight(paletteHex(ROLES.hemiDaySky), paletteHex(ROLES.grassShadow), 1.15);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(paletteHex(ROLES.goldenSun), 1.8);
  sun.position.set(14, 22, 16);
  sun.castShadow = true;
  sun.shadow.mapSize.width = 1024;
  sun.shadow.mapSize.height = 1024;
  scene.add(sun);

  const rimLight = new THREE.DirectionalLight(paletteHex(ROLES.uiBlue), 0.72);
  rimLight.position.set(-14, 14, -14);
  scene.add(rimLight);
  const baseCombatBg = makePaletteThreeColor(ROLES.nightSky);
  const dayCombatBg = makePaletteThreeColor(ROLES.hemiNightSky);

  const arenaGroup = new THREE.Group();
  scene.add(arenaGroup);

  const decorGroup = new THREE.Group();
  scene.add(decorGroup);

  const unitsGroup = new THREE.Group();
  scene.add(unitsGroup);

  const fxGroup = new THREE.Group();
  scene.add(fxGroup);

  // Majestic floating ancient stone plinth foundation (PS1 FFT / Ogre Battle aesthetic)
  const plinthGeo = createBoxSolid(10 * TILE_STEP + 1.8, 1.6, 8 * TILE_STEP + 1.8, 3, false);
  const plinthMat = new THREE.MeshToonMaterial({
    map: genTex.textures.stoneWall,
    gradientMap: genTex.toonGradient,
  });
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.set(0, -1.0, 0);
  plinth.receiveShadow = true;
  scene.add(plinth);

  const tileMeshes: THREE.Mesh[] = [];
  const highlightMeshes: THREE.Mesh[] = [];
  const unitMeshCache = new Map<string, CombatUnitVisual>();
  const dyingUnits = new Map<string, { visual: CombatUnitVisual; remainingSec: number }>();
  const beaconCache = new Map<string, THREE.Mesh>();
  const beaconGeo = new THREE.CylinderGeometry(0.32, 0.48, 1.5, 8);
  const beaconMat = new THREE.MeshBasicMaterial({ color: paletteHex(ROLES.uiGold), transparent: true, opacity: 0.75 });

  const highlightGeo = createBoxSolid(TILE_STEP * 0.9, 0.06, TILE_STEP * 0.9, 1, true);
  const obstacleGeo = createBoxSolid(TILE_STEP * 0.78, 1.35, TILE_STEP * 0.78, 1, false);
  const obstacleMat = new THREE.MeshToonMaterial({
    map: genTex.textures.rockSide ?? genTex.textures.stoneWall,
    gradientMap: genTex.toonGradient,
  });

  const matTileGrassA = new THREE.MeshToonMaterial({ map: genTex.textures.grass0, gradientMap: genTex.toonGradient });
  const matTileGrassB = new THREE.MeshToonMaterial({ color: paletteHex(RAMPS.roca_top[0]), map: genTex.textures.grass2, gradientMap: genTex.toonGradient });
  const matTileStone = new THREE.MeshToonMaterial({ map: genTex.textures.stoneWall, gradientMap: genTex.toonGradient });
  const matTileBlocked = new THREE.MeshToonMaterial({ color: paletteHex(RAMPS.roca_lado[1]), map: genTex.textures.stoneWall, gradientMap: genTex.toonGradient });

  const matMoveHL = new THREE.MeshBasicMaterial({ color: paletteHex(ROLES.uiBlue), transparent: true, opacity: 0.85 });
  const matAtkHL = new THREE.MeshBasicMaterial({ color: paletteHex(ROLES.uiTerracotta), transparent: true, opacity: 0.85 });
  const matActiveHL = new THREE.MeshBasicMaterial({ color: paletteHex(ROLES.uiGold), transparent: true, opacity: 0.9 });

  const cursorGeo = new THREE.RingGeometry(TILE_STEP * 0.36, TILE_STEP * 0.48, 4);
  const cursorMat = new THREE.MeshBasicMaterial({ color: paletteHex(ROLES.uiIvory), transparent: true, opacity: 0.9 });
  const cursorMarker = new THREE.Mesh(cursorGeo, cursorMat);
  cursorMarker.rotation.x = -Math.PI / 2;
  cursorMarker.rotation.z = Math.PI * 0.25;
  cursorMarker.visible = false;
  scene.add(cursorMarker);

  let builtKey = '';
  let lastProcessedEventSeq = 0;

  const gridToWorld = (gx: number, gz: number, width: number, height: number, elev: number) => ({
    x: (gx - (width - 1) * 0.5) * TILE_STEP,
    y: elev * ELEV_STEP,
    z: (gz - (height - 1) * 0.5) * TILE_STEP,
  });

  const disposeUnitVisual = (v: CombatUnitVisual) => {
    unitsGroup.remove(v.group);
    v.creature.dispose();
    v.ring.geometry.dispose();
    (v.ring.material as THREE.Material).dispose();
    v.shadow.geometry.dispose();
    (v.shadow.material as THREE.Material).dispose();
  };

  const spawnUnitVisual = (u: CombatUnit, state: TacticalCombatState, isSummonEntry: boolean): CombatUnitVisual => {
    const holder = new THREE.Group();
    const rigId = resolveCreatureRigId(u.speciesId, u.archetype);
    const unitScale = getNormalizedCreatureScale(rigId, 'combat');
    const creature = createCreatureInstance3D(
      {
        speciesId: u.speciesId,
        rigId,
        element: u.element,
        paletteColors: u.paletteColors,
        behavior: u.behavior,
        agility: u.agility,
        mutation: u.mutation,
        scale: unitScale,
      },
      genTex.toonGradient,
    );
    holder.add(creature.group);

    if (isSummonEntry) {
      creature.triggerAction('summon', true);
      creature.triggerBurst('summon_aura', 10);
    }

    const ringScale = Math.max(0.88, Math.min(1.22, unitScale * 0.92));
    const ringColor = u.team === 'player' ? ROLES.uiBlue : ROLES.uiTerracotta;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.45 * ringScale, 0.59 * ringScale, 16),
      new THREE.MeshBasicMaterial({ color: paletteHex(ringColor), transparent: true, opacity: 0.9 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    holder.add(ring);

    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.45 * ringScale, 12),
      new THREE.MeshBasicMaterial({ color: paletteHex(ROLES.grassShadow), transparent: true, opacity: 0.68 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    holder.add(shadow);

    const tile = state.tiles[u.gz * state.gridWidth + u.gx];
    const wp = gridToWorld(u.gx, u.gz, state.gridWidth, state.gridHeight, tile?.elevation ?? 0);
    const baseYaw = u.team === 'player' ? Math.PI * 0.5 : -Math.PI * 0.5;
    holder.position.set(wp.x, wp.y, wp.z);
    holder.rotation.y = baseYaw;

    unitsGroup.add(holder);
    return {
      unitId: u.unitId,
      team: u.team,
      group: holder,
      creature,
      ring,
      shadow,
      worldPos: new THREE.Vector3(wp.x, wp.y, wp.z),
      facingYaw: baseYaw,
      targetYaw: baseYaw,
      combatFocusTimer: 0,
    };
  };

  const buildGridIfNeeded = (state: TacticalCombatState) => {
    const key = `${state.encounterId}_${state.gridWidth}_${state.gridHeight}_${state.round === 1 && (state.lastEvent?.seq ?? 0) === 0 ? 'fresh' : 'active'}`;
    const baseKey = `${state.encounterId}_${state.gridWidth}_${state.gridHeight}`;
    if (baseKey === builtKey && key !== `${baseKey}_fresh`) return;
    if (baseKey === builtKey && unitMeshCache.size > 0 && state.round > 1) return;

    const isFreshEncounter = baseKey !== builtKey || ((state.lastEvent?.seq ?? 0) === 0 && lastProcessedEventSeq > 0);
    if (!isFreshEncounter) return;

    builtKey = baseKey;
    lastProcessedEventSeq = 0;

    // Clear previous battle visuals cleanly
    for (const v of unitMeshCache.values()) disposeUnitVisual(v);
    unitMeshCache.clear();
    for (const d of dyingUnits.values()) disposeUnitVisual(d.visual);
    dyingUnits.clear();

    for (const tm of tileMeshes) {
      tm.geometry.dispose();
    }
    while (arenaGroup.children.length > 0) {
      arenaGroup.remove(arenaGroup.children[0]);
    }
    while (decorGroup.children.length > 0) {
      decorGroup.remove(decorGroup.children[0]);
    }
    tileMeshes.length = 0;
    highlightMeshes.length = 0;

    for (const tile of state.tiles) {
      const h = 0.4 + tile.elevation * ELEV_STEP;
      const geo = createBoxSolid(TILE_STEP * 0.96, h, TILE_STEP * 0.96, 2, false);
      let mat = matTileGrassA;
      if (!tile.walkable) mat = matTileBlocked;
      else if (tile.elevation > 0) mat = matTileStone;
      else if ((tile.gx + tile.gz) % 2 === 1) mat = matTileGrassB;

      const mesh = new THREE.Mesh(geo, mat);
      const wp = gridToWorld(tile.gx, tile.gz, state.gridWidth, state.gridHeight, tile.elevation);
      mesh.position.set(wp.x, h * 0.5 - 0.4, wp.z);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      mesh.userData = { gx: tile.gx, gz: tile.gz };
      arenaGroup.add(mesh);
      tileMeshes.push(mesh);

      if (!tile.walkable) {
        const obs = new THREE.Mesh(obstacleGeo, obstacleMat);
        obs.position.set(wp.x, wp.y + 0.6, wp.z);
        obs.castShadow = true;
        obs.receiveShadow = true;
        arenaGroup.add(obs);
      }

      // Deterministic border ruins / shards
      const detHash = ((tile.gx * 73 + tile.gz * 137) % 19) / 19;
      if ((tile.gx === 0 || tile.gx === state.gridWidth - 1 || tile.gz === 0 || tile.gz === state.gridHeight - 1) && tile.walkable && detHash < 0.28) {
        const propGeo = tile.gx % 2 === 0 ? new THREE.CylinderGeometry(0.18, 0.22, 1.1, 5) : new THREE.OctahedronGeometry(0.35);
        const propMat = new THREE.MeshToonMaterial({ color: paletteHex(tile.gx % 2 === 0 ? ROLES.grassShadow : ROLES.uiGold), gradientMap: genTex.toonGradient });
        const prop = new THREE.Mesh(propGeo, propMat);
        prop.position.set(wp.x + (detHash - 0.14) * 1.4, wp.y + 0.55, wp.z + (detHash - 0.14) * 1.4);
        prop.castShadow = true;
        decorGroup.add(prop);
      }

      const hl = new THREE.Mesh(highlightGeo, matMoveHL);
      hl.position.set(wp.x, wp.y + 0.04, wp.z);
      hl.visible = false;
      hl.userData = { gx: tile.gx, gz: tile.gz };
      arenaGroup.add(hl);
      highlightMeshes.push(hl);
    }
  };

  const raycaster = new THREE.Raycaster();
  const ndcVec = new THREE.Vector2();

  const updateCamera = (nextAspect: number, yawDelta: number, zoomDelta: number) => {
    yaw += yawDelta;
    frustumHalfH = THREE.MathUtils.clamp(frustumHalfH + zoomDelta * 0.4, 4.8, 11.2);
    const effectiveHalfH = nextAspect < 1.0 ? frustumHalfH / Math.max(0.54, nextAspect * 0.92) : frustumHalfH;
    camera.left = -effectiveHalfH * nextAspect;
    camera.right = effectiveHalfH * nextAspect;
    camera.top = effectiveHalfH;
    camera.bottom = -effectiveHalfH;
    camera.updateProjectionMatrix();

    const dist = 26;
    const pitch = THREE.MathUtils.degToRad(42);
    const horiz = Math.cos(pitch) * dist;
    const vert = Math.sin(pitch) * dist;
    camera.position.set(Math.sin(yaw) * horiz, vert, Math.cos(yaw) * horiz);
    camera.lookAt(0, 0.4, 0);
  };

  updateCamera(aspect, 0, 0);

  return {
    scene,
    camera,
    updateCamera,
    syncState: (state, uiMode, elapsedSec, cursorTile, dt) => {
      const safeDt = Math.max(0.001, Math.min(0.1, dt ?? 1 / 60));
      buildGridIfNeeded(state);

      if (cursorTile && !state.isOver) {
        const cTile = state.tiles[cursorTile.gz * state.gridWidth + cursorTile.gx];
        if (cTile) {
          const wp = gridToWorld(cTile.gx, cTile.gz, state.gridWidth, state.gridHeight, cTile.elevation);
          cursorMarker.position.set(wp.x, wp.y + 0.07, wp.z);
          cursorMarker.scale.setScalar(1 + Math.sin(elapsedSec * 6) * 0.06);
          cursorMarker.visible = true;
        } else {
          cursorMarker.visible = false;
        }
      } else {
        cursorMarker.visible = false;
      }

      const active = getActiveUnit(state);
      const moveSet = new Set<string>();
      const actionSet = new Set<string>();

      if (active && active.isSummoner && !state.isOver) {
        if (uiMode === 'move') {
          for (const t of getReachableTiles(state.tiles, state.gridWidth, state.gridHeight, state.units, active)) {
            moveSet.add(`${t.gx},${t.gz}`);
          }
        } else if (uiMode === 'attack') {
          for (const t of getTilesInRange(state.gridWidth, state.gridHeight, active.gx, active.gz, 1)) {
            actionSet.add(`${t.gx},${t.gz}`);
          }
        } else if (uiMode === 'summon') {
          for (const t of getTilesInRange(state.gridWidth, state.gridHeight, active.gx, active.gz, 2)) {
            const tile = state.tiles[t.gz * state.gridWidth + t.gx];
            const occupied = state.units.some((u) => u.alive && u.gx === t.gx && u.gz === t.gz);
            if (tile && tile.walkable && !occupied) {
              moveSet.add(`${t.gx},${t.gz}`);
            }
          }
        } else if (uiMode === 'item' || uiMode === 'recover') {
          for (const u of state.units) {
            if (u.alive && u.team === 'player') {
              if (uiMode === 'recover' && u.isSummoner) continue;
              if (manhattanDist(active.gx, active.gz, u.gx, u.gz) <= 9) {
                actionSet.add(`${u.gx},${u.gz}`);
              }
            }
          }
        }
      }

      for (const hl of highlightMeshes) {
        const gx = hl.userData.gx as number;
        const gz = hl.userData.gz as number;
        const key = `${gx},${gz}`;
        if (active && active.gx === gx && active.gz === gz) {
          hl.material = matActiveHL;
          hl.visible = true;
        } else if (actionSet.has(key)) {
          hl.material = matAtkHL;
          hl.visible = true;
        } else if (moveSet.has(key)) {
          hl.material = matMoveHL;
          hl.visible = true;
        } else {
          hl.visible = false;
        }
      }

      // 1. Spawn newly alive units first so events can reference them
      const aliveIds = new Set(state.units.filter((u) => u.alive).map((u) => u.unitId));
      const initialSpawn = unitMeshCache.size === 0;
      for (const u of state.units) {
        if (!u.alive) continue;
        if (!unitMeshCache.has(u.unitId)) {
          const isSummonedMidBattle = !initialSpawn && !u.isSummoner;
          const visual = spawnUnitVisual(u, state, isSummonedMidBattle);
          unitMeshCache.set(u.unitId, visual);
        }
      }

      // 2. Move newly defeated units into dyingUnits so they play defeat animation before removal
      for (const [id, visual] of unitMeshCache.entries()) {
        if (!aliveIds.has(id)) {
          const unitData = state.units.find((u) => u.unitId === id);
          const wasDefeated = unitData && !unitData.alive;
          unitMeshCache.delete(id);
          if (wasDefeated) {
            visual.creature.triggerAction('defeat', true);
            visual.creature.triggerBurst('impact', 10);
            visual.ring.visible = false;
            dyingUnits.set(id, { visual, remainingSec: 1.15 });
          } else {
            // Recovered safely by summoner
            disposeUnitVisual(visual);
          }
        }
      }

      // 3. Process latest combat visual event once
      const ev = state.lastEvent;
      if (ev && ev.seq !== lastProcessedEventSeq) {
        lastProcessedEventSeq = ev.seq;
        const actorVis = unitMeshCache.get(ev.actorUnitId);
        const targetVis =
          (ev.targetUnitId ? unitMeshCache.get(ev.targetUnitId) : undefined) ??
          (ev.targetUnitId ? dyingUnits.get(ev.targetUnitId)?.visual : undefined);

        if (actorVis && targetVis && actorVis.unitId !== targetVis.unitId) {
          const dx = targetVis.worldPos.x - actorVis.worldPos.x;
          const dz = targetVis.worldPos.z - actorVis.worldPos.z;
          if (Math.hypot(dx, dz) > 0.05) {
            actorVis.targetYaw = Math.atan2(dx, dz);
            actorVis.combatFocusTimer = 1.15;
          }
        }

        if (ev.kind === 'summon' && actorVis) {
          actorVis.creature.triggerAction('summon', true);
          actorVis.creature.triggerBurst('summon_aura', 10);
        } else if (ev.kind === 'move' && actorVis) {
          actorVis.creature.triggerBurst('dust', 6);
        } else if (ev.kind === 'attack') {
          if (actorVis) {
            actorVis.creature.triggerAction('attack');
            actorVis.creature.triggerBurst('dust', 4);
          }
          if (targetVis && ev.defeatedUnitId !== targetVis.unitId) {
            targetVis.creature.triggerAction('hit');
            targetVis.creature.triggerBurst('impact', 8);
          }
        } else if (ev.kind === 'special') {
          if (actorVis) {
            actorVis.creature.triggerAction('special');
            const vfxKind = resolveSkillVfxKind(ev.element ?? actorVis.creature.profile.element, actorVis.creature.profile.rigId);
            actorVis.creature.triggerBurst(vfxKind, 10);
          }
          if (targetVis && ev.defeatedUnitId !== targetVis.unitId) {
            targetVis.creature.triggerAction('hit');
            targetVis.creature.triggerBurst('impact', 9);
          }
        } else if (ev.kind === 'heal' || ev.kind === 'shield') {
          if (actorVis) {
            actorVis.creature.triggerAction('special');
            actorVis.creature.triggerBurst('magic', 8);
          }
          if (targetVis && targetVis !== actorVis) {
            targetVis.creature.triggerBurst('magic', 8);
          }
        }
      }

      // 4. Smoothly interpolate movement, orientation, locomotion, victory & animations for alive units
      for (const u of state.units) {
        if (!u.alive) continue;
        const vis = unitMeshCache.get(u.unitId);
        if (!vis) continue;

        const tile = state.tiles[u.gz * state.gridWidth + u.gx];
        const wp = gridToWorld(u.gx, u.gz, state.gridWidth, state.gridHeight, tile?.elevation ?? 0);

        const dx = wp.x - vis.worldPos.x;
        const dy = wp.y - vis.worldPos.y;
        const dz = wp.z - vis.worldPos.z;
        const horizDist = Math.hypot(dx, dz);

        if (horizDist > 0.04) {
          const moveSpeed = 7.8;
          const step = Math.min(horizDist, moveSpeed * safeDt);
          vis.worldPos.x += (dx / horizDist) * step;
          vis.worldPos.z += (dz / horizDist) * step;
          vis.worldPos.y = THREE.MathUtils.lerp(vis.worldPos.y, wp.y, Math.min(1, safeDt * 12));
          vis.targetYaw = Math.atan2(dx, dz);
          vis.creature.setLocomotion(horizDist > 1.2 ? 'run' : 'walk');
        } else {
          vis.worldPos.set(wp.x, wp.y, wp.z);
          if (state.isOver && state.winner === u.team) {
            vis.creature.setLocomotion('victory');
          } else {
            vis.creature.setLocomotion('idle');
          }
          if (vis.combatFocusTimer > 0) {
            vis.combatFocusTimer -= safeDt;
          } else {
            vis.targetYaw = u.team === 'player' ? Math.PI * 0.5 : -Math.PI * 0.5;
          }
        }

        vis.facingYaw += shortestAngleDelta(vis.facingYaw, vis.targetYaw) * Math.min(1, safeDt * 11);
        vis.group.position.copy(vis.worldPos);
        vis.group.rotation.y = vis.facingYaw;
        vis.ring.scale.setScalar(u.unitId === state.activeUnitId ? 1.22 + Math.sin(elapsedSec * 7) * 0.1 : 1.0);
        vis.creature.update(safeDt);
      }

      // 5. Step dying units so defeat collapse plays visibly before cleanup
      for (const [id, dying] of dyingUnits.entries()) {
        dying.remainingSec -= safeDt;
        dying.visual.creature.update(safeDt);
        if (dying.remainingSec <= 0) {
          disposeUnitVisual(dying.visual);
          dyingUnits.delete(id);
        }
      }

      // 6. Summon queue beacons
      const activeBeaconKeys = new Set<string>();
      for (const q of state.summonQueue) {
        const key = `${q.monsterId}_${q.targetGx}_${q.targetGz}`;
        activeBeaconKeys.add(key);
        let beacon = beaconCache.get(key);
        if (!beacon) {
          beacon = new THREE.Mesh(beaconGeo, beaconMat);
          fxGroup.add(beacon);
          beaconCache.set(key, beacon);
        }
        const tile = state.tiles[q.targetGz * state.gridWidth + q.targetGx];
        const wp = gridToWorld(q.targetGx, q.targetGz, state.gridWidth, state.gridHeight, tile?.elevation ?? 0);
        const scaleY = 1 + Math.sin(elapsedSec * 9) * 0.16;
        beacon.scale.set(1, scaleY, 1);
        beacon.position.set(wp.x, wp.y + 0.7 * scaleY, wp.z);
      }
      for (const [key, beacon] of beaconCache.entries()) {
        if (!activeBeaconKeys.has(key)) {
          fxGroup.remove(beacon);
          beaconCache.delete(key);
        }
      }
    },
    setTimeMood: (skyColor, nightFactor) => {
      const n = Math.max(0, Math.min(1, nightFactor));
      const bg = scene.background as THREE.Color;
      bg.copy(dayCombatBg).lerp(skyColor, 0.35).lerp(baseCombatBg, 0.35 + n * 0.55);
      (scene.fog as THREE.FogExp2).color.copy(bg);
      sun.intensity = 1.85 - n * 0.42;
      hemi.intensity = 1.18 - n * 0.22;
      rimLight.intensity = 0.65 + n * 0.35;
    },
    pickTileAtNdc: (ndcX, ndcY) => {
      ndcVec.set(ndcX, ndcY);
      raycaster.setFromCamera(ndcVec, camera);
      const hits = raycaster.intersectObjects(tileMeshes, false);
      if (hits.length === 0) return null;
      const ud = hits[0].object.userData;
      if (typeof ud.gx === 'number' && typeof ud.gz === 'number') {
        return { gx: ud.gx, gz: ud.gz };
      }
      return null;
    },
    dispose: () => {
      for (const v of unitMeshCache.values()) disposeUnitVisual(v);
      unitMeshCache.clear();
      for (const d of dyingUnits.values()) disposeUnitVisual(d.visual);
      dyingUnits.clear();
      beaconCache.clear();
      disposeObject3D(arenaGroup);
      arenaGroup.clear();
      decorGroup.clear();
      unitsGroup.clear();
      fxGroup.clear();
      plinthGeo.dispose();
      plinthMat.dispose();
      highlightGeo.dispose();
      obstacleGeo.dispose();
      obstacleMat.dispose();
      beaconGeo.dispose();
      beaconMat.dispose();
      matTileGrassA.dispose();
      matTileGrassB.dispose();
      matTileStone.dispose();
      matTileBlocked.dispose();
      matMoveHL.dispose();
      matAtkHL.dispose();
      matActiveHL.dispose();
      cursorGeo.dispose();
      cursorMat.dispose();
    },
  };
}


