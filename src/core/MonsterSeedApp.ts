import * as THREE from 'three';
import { disposeAudio, playSfx, setMusicMode, setSoundEnabled, type MusicMode } from './audio';
import {
  applyTrainingAction,
  beginEncounter,
  buyFromShop,
  collectWorldPickup,
  endSummonerTurn,
  finalizeCombatOutcome,
  getArenaEncounter,
  incubateNewMonster,
  moveCombatCursor,
  performCombatOrder,
  performCombatTileAction,
  releaseMonster,
  renameMonster,
  sellToShop,
  stepCombatAiIfNeeded,
  toggleMonsterSquad,
  useWorldItem,
} from './GameActions';
import {
  createNewGameState,
  exportStateToSaveData,
  hydrateStateFromSaveData,
  type MonsterSeedGameState,
  type WorldEnemySpawn,
  type WorldGatherPickup,
  type WorldPoi,
} from './GameState';
import { hasSavedGame, loadGameFromStorage, saveGameToStorage, type QualityLevel } from './SaveManager';
import { createCombatScene3D } from '../combat/CombatScene3D';
import { getActiveUnit } from '../combat/TacticalCombatEngine';
import type { CombatEncounterConfig } from '../combat/types';
import { disposeObject3D, makeTwoSidedCardGeometry, TEXELS_PER_UNIT } from '../core/geometry';
import { makePaletteThreeColor, paletteHex, RAMPS, ROLES } from '../core/palette';
import {
  BUILDING_TARGET_MAX_DIM,
  getNormalizedCreatureScale,
  LPC_CARD_SIZE_U,
  LPC_GROUND_OFFSET_U,
  PICKUP_WORLD_SCALE,
  PROCEDURAL_CHAR_CARD_SIZE_U,
} from '../core/scales';
import { createCameraRig } from '../game/camera';
import { createInputHub } from '../game/input';
import { resolveFourWaySpriteFacing, resolveLookDirectionFacing } from '../game/rules';
import { isBlockedByVillageStructure, VILLAGE_LAYOUT } from '../game/villageLayout';
import {
  createCreatureCorral,
  createGymArenaPost,
  createLogBridge,
  createStoneWell,
  createTrainingRing,
  createWoodenBench,
} from '../gen/buildings';
import {
  createCreatureInstance3D,
  profileFromMonsterInstance,
  resolveCreatureRigId,
  type CreatureInstance3D,
} from '../creatures';
import {
  createIncubatorMachine3D,
  createSeedPickupMesh3D,
  createShopStall3D,
  createSolutionPickupMesh3D,
} from '../gen/monsterMeshes';
import { createParticleRig } from '../gen/particles';
import { generateProceduralIcons } from '../gen/props';
import { createSkyRig, evaluateTimeOfDay, type TimeOfDayLighting } from '../gen/sky';
import { loadLpcCharacterSheets, type LpcCharacterId } from '../gen/lpcSprites';
import { applySpriteFrameUVs, generateCharacterSpritesheet, generateNpcSpritesheet, type CharAnimName, type SpriteFrameUV } from '../gen/sprites';
import { CABIN_CENTER, CAMPFIRE_POS, generateTerrain } from '../gen/terrain';
import { createCabin, createVillageModel } from '../gen/buildings';
import { generateAllTextures } from '../gen/textures';
import { generateVegetation } from '../gen/vegetation';
import { createIncubatorStage3D } from '../incubation/IncubatorScene3D';
import { getMonsterSpecies } from '../monsters/MonsterDatabase';
import { determineZoneFromCoords } from '../progression/QuestSystem';
import { createRenderPipeline, type RenderPipelineConfig } from '../render/pipeline';
import { configurePixelSunLight, createToonMaterialFactory } from '../render/toon';
import { createWaterRig } from '../render/water';
import { createMainUI } from '../ui/MainUI';
import { DEFAULT_DEV_TOOLS_SETTINGS, type DevToolsSettings } from '../ui/DevToolsUI';

interface PickupNode {
  data: WorldGatherPickup;
  mesh: THREE.Group;
  hitProxy: THREE.Mesh;
}

interface WildEnemyNode {
  data: WorldEnemySpawn;
  encounter: CombatEncounterConfig;
  group: THREE.Group;
  creature: CreatureInstance3D;
  hitProxy: THREE.Mesh;
}

interface OverworldFollowerNode {
  monsterId: string;
  key: string;
  group: THREE.Group;
  creature: CreatureInstance3D;
  pos: THREE.Vector3;
  yaw: number;
  baseYaw: number;
  dustTimer: number;
}

function qualityToPipelineConfig(q: QualityLevel): RenderPipelineConfig {
  if (q === 'low') {
    return {
      halfWorldResolution: true,
      enableSunShadows: false,
      enableWaterReflection: false,
      enablePostProcess: false,
    };
  }
  if (q === 'high') {
    return {
      halfWorldResolution: false,
      enableSunShadows: true,
      enableWaterReflection: true,
      enablePostProcess: true,
    };
  }
  return {
    halfWorldResolution: false,
    enableSunShadows: true,
    enableWaterReflection: false,
    enablePostProcess: true,
  };
}

export function startMonsterSeedApp(container: HTMLElement): () => void {
  const params = new URLSearchParams(window.location.search);
  const autostart = params.get('autostart') === '1';

  const shell = document.createElement('div');
  shell.className = 'fawndell-shell';
  const frame = document.createElement('div');
  frame.className = 'fawndell-frame';
  shell.appendChild(frame);
  container.appendChild(shell);

  const canvasMount = document.createElement('div');
  canvasMount.className = 'absolute inset-0 w-full h-full';
  canvasMount.setAttribute('data-testid', 'monster-seed-canvas');
  frame.appendChild(canvasMount);

  let state: MonsterSeedGameState = createNewGameState(101);
  setSoundEnabled(state.soundEnabled);

  const icons = generateProceduralIcons();
  const charSheet = generateCharacterSpritesheet(state.seed);
  const genTex = generateAllTextures(state.seed);
  const toonMatFactory = createToonMaterialFactory(genTex.toonGradient);
  const pipeline = createRenderPipeline(canvasMount);
  let developerSettings: DevToolsSettings = { ...DEFAULT_DEV_TOOLS_SETTINGS };
  const getPipelineConfig = (): RenderPipelineConfig => {
    const qualityConfig = qualityToPipelineConfig(state.qualityLevel);
    return {
      ...qualityConfig,
      halfWorldResolution: developerSettings.halfWorldResolution ?? qualityConfig.halfWorldResolution,
      enableSunShadows: developerSettings.enableSunShadows ?? qualityConfig.enableSunShadows,
      enableWaterReflection: developerSettings.enableWaterReflection ?? qualityConfig.enableWaterReflection,
      enablePostProcess: developerSettings.enablePostProcess ?? qualityConfig.enablePostProcess,
    };
  };
  const resizePipeline = () => {
    pipeline.resize(
      canvasMount.clientWidth,
      canvasMount.clientHeight,
      getPipelineConfig().halfWorldResolution,
    );
  };

  const getAspect = () => (canvasMount.clientWidth || 800) / Math.max(1, canvasMount.clientHeight || 600);
  const cameraRig = createCameraRig(getAspect());

  // Separate 3D Scenes rendered through the single WebGL pipeline
  const worldScene = new THREE.Scene();
  const devAxes = new THREE.AxesHelper(5);
  devAxes.visible = false;
  const devGrid = new THREE.GridHelper(
    40,
    40,
    paletteHex(ROLES.uiDisabled),
    paletteHex(RAMPS.roca_lado[1]),
  );
  devGrid.position.y = 0.035;
  devGrid.visible = false;
  const devGridMaterial = devGrid.material as THREE.Material;
  devGridMaterial.transparent = true;
  devGridMaterial.opacity = 0.35;
  worldScene.add(devAxes, devGrid);
  const incubatorStage = createIncubatorStage3D(genTex, toonMatFactory, getAspect());
  const combatScene = createCombatScene3D(genTex, getAspect());

  // Forward declarations for helpers used in callbacks
  let playerPos = new THREE.Vector3(state.playerPos.x, 0.65, state.playerPos.z);
  let playerTarget = playerPos.clone();
  let dialogueClearTimer = 0;

  const WILD_SPAWNS: { spawn: WorldEnemySpawn; encounter: CombatEncounterConfig }[] = [
    {
      spawn: {
        id: 'wild_1',
        encounterId: 'wild_meadow_frog',
        name: 'Aquafin Salvaje',
        speciesId: 'aquafin',
        level: 2,
        x: 2.6,
        z: -8.6,
        zone: 'pradera_rio',
        defeated: false,
      },
      encounter: {
        encounterId: 'wild_meadow_frog',
        title: 'Encuentro en Pradera del Río',
        isArenaBattle: false,
        enemyMonsters: [{ speciesId: 'aquafin', name: 'Aquafin Salvaje', level: 2, gx: 6, gz: 3, order: 'attack' }],
        rewardCoins: 35,
        rewardXp: 55,
        rewardSeedId: 'seed_aqua_dew',
        rewardSolutionId: 'sol_agilidad',
      },
    },
    {
      spawn: {
        id: 'wild_2',
        encounterId: 'wild_south_fox',
        name: 'Thornbeast Errante',
        speciesId: 'thornbeast',
        level: 2,
        x: -2.4,
        z: 8.8,
        zone: 'pradera_rio',
        defeated: false,
      },
      encounter: {
        encounterId: 'wild_south_fox',
        title: 'Claro Sur · Thornbeast',
        isArenaBattle: false,
        enemyMonsters: [
          { speciesId: 'thornbeast', name: 'Thornbeast', level: 2, gx: 6, gz: 2, order: 'attack' },
          { speciesId: 'wispkin', name: 'Wispkin Silvestre', level: 1, gx: 7, gz: 4, order: 'hold' },
        ],
        rewardCoins: 45,
        rewardXp: 70,
        rewardSeedId: 'seed_ignis_solar',
        rewardSolutionId: 'sol_atk_fis',
      },
    },
    {
      spawn: {
        id: 'wild_3',
        encounterId: 'wild_forest_guardian',
        name: 'Stoneclaw del Bosque',
        speciesId: 'stoneclaw',
        level: 3,
        x: 16.0,
        z: 3.6,
        zone: 'senda_bosque',
        defeated: false,
      },
      encounter: {
        encounterId: 'wild_forest_guardian',
        title: 'Senda del Bosque · Guardián Mineral',
        isArenaBattle: false,
        enemyMonsters: [
          { speciesId: 'stoneclaw', name: 'Stoneclaw Antiguo', level: 3, gx: 6, gz: 3, order: 'defend' },
          { speciesId: 'wispkin', name: 'Wispkin del Claro', level: 2, gx: 7, gz: 1, order: 'focus_target' },
        ],
        rewardCoins: 80,
        rewardXp: 110,
        rewardSeedId: 'seed_sylva_ancient',
        rewardSolutionId: 'sol_mental',
      },
    },
  ];

  const PICKUP_SPAWNS: WorldGatherPickup[] = [
    { id: 'pk_1', kind: 'seed', itemId: 'seed_ignis_ember', name: 'Semilla Ascua Ignis', x: -6.8, z: 5.4, zone: 'pueblo_central', collected: false, respawnTimer: 0 },
    { id: 'pk_2', kind: 'solution', itemId: 'sol_def_fis', name: 'Solución Coraza Férrea', x: 4.6, z: -4.8, zone: 'pueblo_central', collected: false, respawnTimer: 0 },
    { id: 'pk_3', kind: 'seed', itemId: 'seed_aqua_dew', name: 'Semilla Rocío Aqua', x: 5.0, z: 6.4, zone: 'pradera_rio', collected: false, respawnTimer: 0 },
    { id: 'pk_4', kind: 'solution', itemId: 'sol_elemental', name: 'Solución Esencia Elemental', x: -8.6, z: 0.2, zone: 'pueblo_central', collected: false, respawnTimer: 0 },
    { id: 'pk_5', kind: 'solution', itemId: 'sol_vital', name: 'Solución Savia Vital', x: -0.8, z: 7.4, zone: 'pradera_rio', collected: false, respawnTimer: 0 },
    { id: 'pk_6', kind: 'seed', itemId: 'seed_sylva_ancient', name: 'Semilla Raíz Antigua', x: 15.2, z: 5.4, zone: 'senda_bosque', collected: false, respawnTimer: 0 },
  ];

  const syncWorldEnemyVisibility = () => {
    for (const wn of wildEnemyNodes) {
      const defeated = state.defeatedEnemies.includes(wn.data.encounterId);
      wn.group.visible = !defeated;
      wn.hitProxy.position.y = defeated ? -999 : terrain.getHeight(wn.data.x, wn.data.z) + 0.45;
    }
  };

  const resetPickups = () => {
    for (const pn of pickupNodes) {
      pn.data.collected = false;
      pn.data.respawnTimer = 0;
      pn.mesh.visible = true;
    }
  };

  const interactWithPoi = (poi: WorldPoi) => {
    playSfx('click');
    if (poi.type === 'incubator') {
      ui.incubatorUi.reset();
      state = { ...state, activeModal: 'incubator' };
    } else if (poi.type === 'shop') {
      state = { ...state, activeModal: 'shop' };
    } else if (poi.type === 'npc') {
      if (poi.id === 'npc_trainer') {
        state = { ...state, activeModal: 'monsters' };
      } else if (poi.id === 'npc_mentor') {
        state = {
          ...state,
          activeModal: 'dialog',
          dialogModal: {
            speaker: 'Maestro Incubador Aldrin',
            text: 'Combina semillas Ignis, Sylva o Aqua con temperatura 1-9 y soluciones químicas. ¡Las temperaturas óptimas mejoran el desarrollo, pero las extremas pueden despertar mutaciones raras!',
          },
        };
      } else if (poi.id === 'npc_merchant') {
        state = {
          ...state,
          activeModal: 'dialog',
          dialogModal: {
            speaker: 'Mercader Lyra',
            text: 'Si preparas un monstruo para la Arena, combina Solución Esencia Elemental con Hierba Vital antes de entrar. Puedes usar el puesto a mi izquierda para comprar o vender.',
          },
        };
      } else if (poi.id === 'npc_arena') {
        state = {
          ...state,
          activeModal: 'dialog',
          dialogModal: {
            speaker: 'Capitán Bramble',
            text:
              state.arenaWins >= 1
                ? '¡Buen combate en tu primera victoria! Mi escuadra de campeón ahora trae un Espino acorazado y tres monstruos en formación. ¿Aceptas la revancha en el poste de Arena?'
                : 'En la Arena mandan el orden de agilidad y las órdenes tácticas. Invoca junto a ti, ordena Defender o Priorizar objetivos y derrota mi escuadra para abrir la Senda del Bosque.',
          },
        };
      }
    } else if (poi.type === 'arena') {
      state = beginEncounter(state, getArenaEncounter(state.arenaWins));
    } else if (poi.type === 'wildEnemy') {
      const found = wildEnemyNodes.find((w) => w.data.id === poi.id);
      if (found) {
        state = beginEncounter(state, found.encounter);
      }
    } else if (poi.type === 'seedPickup' || poi.type === 'solutionPickup') {
      const pn = pickupNodes.find((p) => p.data.id === poi.id);
      if (pn && !pn.data.collected) {
        pn.data.collected = true;
        pn.data.respawnTimer = 30;
        pn.mesh.visible = false;
        playSfx('gather');
        state = collectWorldPickup(state, pn.data.kind, pn.data.itemId, pn.data.name);
        dialogueClearTimer = 3.2;
      }
    }
  };

  const ui = createMainUI(frame, icons, hasSavedGame(), {
    onNewGame: () => {
      playSfx('click');
      state = {
        ...createNewGameState(101),
        screen: 'playing',
        dialogue: '¡Bienvenido a Monster Seed: Reborn! Explora el pueblo o abre la Incubadora.',
      };
      dialogueClearTimer = 4.5;
      playerPos.set(state.playerPos.x, terrain.getHeight(state.playerPos.x, state.playerPos.z), state.playerPos.z);
      playerTarget.copy(playerPos);
      resetPickups();
      syncWorldEnemyVisibility();
      cameraRig.skipIntro();
      ui.incubatorUi.reset();
      ui.sync(state, true);
    },
    onContinueGame: () => {
      playSfx('click');
      const saved = loadGameFromStorage();
      if (!saved) return;
      state = hydrateStateFromSaveData(saved);
      setSoundEnabled(state.soundEnabled);
      resizePipeline();
      playerPos.set(state.playerPos.x, terrain.getHeight(state.playerPos.x, state.playerPos.z), state.playerPos.z);
      playerTarget.copy(playerPos);
      resetPickups();
      syncWorldEnemyVisibility();
      cameraRig.skipIntro();
      ui.incubatorUi.reset();
      ui.sync(state, true);
    },
    onSaveGame: () => {
      playSfx('craft');
      const toSave: MonsterSeedGameState = {
        ...state,
        playerPos: { x: Number(playerPos.x.toFixed(2)), z: Number(playerPos.z.toFixed(2)) },
      };
      const ok = saveGameToStorage(exportStateToSaveData(toSave));
      ui.setHasSave(ok);
      state = {
        ...toSave,
        dialogue: ok ? 'Partida guardada correctamente en este navegador.' : 'No se pudo guardar la partida.',
      };
      dialogueClearTimer = 3.5;
      ui.sync(state, true);
    },
    onLoadGame: () => {
      playSfx('click');
      const saved = loadGameFromStorage();
      if (!saved) return;
      state = hydrateStateFromSaveData(saved);
      setSoundEnabled(state.soundEnabled);
      resizePipeline();
      playerPos.set(state.playerPos.x, terrain.getHeight(state.playerPos.x, state.playerPos.z), state.playerPos.z);
      playerTarget.copy(playerPos);
      resetPickups();
      syncWorldEnemyVisibility();
      ui.incubatorUi.reset();
      ui.sync(state, true);
    },
    onOpenModal: (modal) => {
      playSfx('click');
      if (modal === 'incubator') {
        ui.incubatorUi.reset();
      }
      const nextModal = state.activeModal === modal ? 'none' : modal;
      const nextScreen = state.screen === 'paused' && nextModal === 'none' ? 'playing' : state.screen;
      state = { ...state, screen: nextScreen, activeModal: nextModal };
      ui.sync(state, true);
    },
    onTogglePause: () => {
      playSfx('click');
      if (state.screen === 'playing') {
        state = { ...state, screen: 'paused', activeModal: 'settings' };
      } else if (state.screen === 'paused') {
        state = { ...state, screen: 'playing', activeModal: 'none' };
      }
      ui.sync(state, true);
    },
    onTogglePermadeath: () => {
      playSfx('click');
      state = { ...state, permadeathEnabled: !state.permadeathEnabled };
      ui.sync(state, true);
    },
    onSetQuality: (q) => {
      playSfx('click');
      state = { ...state, qualityLevel: q };
      resizePipeline();
      ui.sync(state, true);
    },
    onToggleSound: () => {
      const next = !state.soundEnabled;
      setSoundEnabled(next);
      state = { ...state, soundEnabled: next };
      if (next) playSfx('click');
      ui.sync(state, true);
    },
    getDevToolsSettings: () => {
      const pipelineConfig = getPipelineConfig();
      return {
        ...developerSettings,
        enableSunShadows: pipelineConfig.enableSunShadows,
        enableWaterReflection: pipelineConfig.enableWaterReflection,
        enablePostProcess: pipelineConfig.enablePostProcess,
        halfWorldResolution: pipelineConfig.halfWorldResolution,
        cameraPitch: cameraRig.pitchDeg,
        cameraZoom: cameraRig.targetDistance,
        cameraYaw: THREE.MathUtils.radToDeg(cameraRig.targetYaw),
      };
    },
    onDevToolsChange: (patch) => {
      developerSettings = { ...developerSettings, ...patch };
      if (patch.cameraPitch !== undefined) cameraRig.pitchDeg = patch.cameraPitch;
      if (patch.cameraZoom !== undefined) cameraRig.targetDistance = patch.cameraZoom;
      if (patch.cameraYaw !== undefined) cameraRig.targetYaw = THREE.MathUtils.degToRad(patch.cameraYaw);
      pipeline.post.setDitherStrength(developerSettings.ditherStrength);
      if (patch.halfWorldResolution !== undefined) resizePipeline();
    },
    onDevToolsReset: () => {
      developerSettings = { ...DEFAULT_DEV_TOOLS_SETTINGS };
      cameraRig.pitchDeg = DEFAULT_DEV_TOOLS_SETTINGS.cameraPitch;
      cameraRig.targetDistance = DEFAULT_DEV_TOOLS_SETTINGS.cameraZoom;
      cameraRig.targetYaw = THREE.MathUtils.degToRad(DEFAULT_DEV_TOOLS_SETTINGS.cameraYaw);
      pipeline.post.setDitherStrength(DEFAULT_DEV_TOOLS_SETTINGS.ditherStrength);
      resizePipeline();
    },
    onInteractPoi: () => {
      const poi = state.nearbyPoi;
      if (!poi) return;
      interactWithPoi(poi);
      ui.sync(state, true);
    },
    onIncubate: (seedId, temperature, solutionIds, customName) => {
      const res = incubateNewMonster(state, seedId, temperature, solutionIds, customName);
      if (!res.error) {
        playSfx(res.mutated ? 'badge' : 'levelup');
        state = res.state;
        dialogueClearTimer = 4.0;
        ui.sync(state, true);
      }
      return { hatchedMonsterId: res.hatchedMonsterId, mutated: res.mutated, error: res.error };
    },
    onRenameMonster: (monsterId, newName) => {
      playSfx('click');
      state = renameMonster(state, monsterId, newName);
      ui.sync(state, true);
    },
    onToggleSquad: (monsterId) => {
      playSfx('click');
      state = toggleMonsterSquad(state, monsterId);
      ui.sync(state, true);
    },
    onReleaseMonster: (monsterId) => {
      playSfx('click');
      state = releaseMonster(state, monsterId);
      ui.sync(state, true);
    },
    onTrainStat: (monsterId, focus) => {
      playSfx('craft');
      state = applyTrainingAction(state, monsterId, { kind: 'stat', focus });
      ui.sync(state, true);
    },
    onUnlockSkill: (monsterId) => {
      playSfx('levelup');
      state = applyTrainingAction(state, monsterId, { kind: 'unlock_skill' });
      ui.sync(state, true);
    },
    onUpgradeCompetency: (monsterId, skillId) => {
      playSfx('craft');
      state = applyTrainingAction(state, monsterId, { kind: 'upgrade_skill', skillId });
      ui.sync(state, true);
    },
    onBuy: (entryId) => {
      playSfx('craft');
      state = buyFromShop(state, entryId);
      ui.sync(state, true);
    },
    onSell: (cat, id) => {
      playSfx('click');
      state = sellToShop(state, cat, id);
      ui.sync(state, true);
    },
    onUseWorldItem: (itemId, monsterId) => {
      playSfx('heal');
      state = useWorldItem(state, itemId, monsterId);
      ui.sync(state, true);
    },
    onCombatSetMode: (mode) => {
      playSfx('click');
      state = { ...state, combatUiMode: mode };
      ui.sync(state, true);
    },
    onCombatSelectSummonMonster: (monsterId) => {
      playSfx('click');
      state = { ...state, selectedSummonMonsterId: monsterId, combatUiMode: 'summon' };
      ui.sync(state, true);
    },
    onCombatSelectItem: (itemId) => {
      playSfx('click');
      state = { ...state, selectedItemId: itemId, combatUiMode: 'item' };
      ui.sync(state, true);
    },
    onCombatGiveOrder: (order) => {
      playSfx('craft');
      state = performCombatOrder(state, order);
      ui.sync(state, true);
    },
    onCombatTileAction: (gx, gz) => {
      playSfx('click');
      state = performCombatTileAction(state, gx, gz);
      ui.sync(state, true);
    },
    onCombatEndTurn: () => {
      playSfx('click');
      state = endSummonerTurn(state);
      ui.sync(state, true);
    },
    onCombatFinalize: () => {
      playSfx('badge');
      state = finalizeCombatOutcome(state);
      dialogueClearTimer = 4.2;
      syncWorldEnemyVisibility();
      ui.sync(state, true);
    },
  });

  ui.setLoadingProgress(25, 'Construyendo pueblo y terreno...');
  const terrain = generateTerrain(state.seed, genTex, toonMatFactory);
  worldScene.add(terrain.mesh, terrain.wallsMesh, terrain.bouldersMesh);

  const cabin = createCabin(state.seed + 5, genTex, toonMatFactory);
  cabin.group.position.set(CABIN_CENTER.x, terrain.getHeight(CABIN_CENTER.x, CABIN_CENTER.z), CABIN_CENTER.z);
  cabin.group.rotation.y = VILLAGE_LAYOUT.cabin.rotationY ?? 0;
  worldScene.add(cabin.group);

  const ba = terrain.bridgeAnchor;
  const bridge = createLogBridge(ba.span, genTex, toonMatFactory);
  bridge.position.set(ba.x, ba.deckY, ba.z);
  bridge.rotation.y = ba.angleY;
  worldScene.add(bridge);

  const WELL_POS = VILLAGE_LAYOUT.well;
  const well = createStoneWell(state.seed + 41, genTex, toonMatFactory);
  well.position.set(WELL_POS.x, terrain.getHeight(WELL_POS.x, WELL_POS.z), WELL_POS.z);
  worldScene.add(well);

  const BENCH_POS = VILLAGE_LAYOUT.bench;
  const bench = createWoodenBench(genTex, toonMatFactory);
  bench.position.set(BENCH_POS.x, terrain.getHeight(BENCH_POS.x, BENCH_POS.z), BENCH_POS.z);
  bench.rotation.y = BENCH_POS.rotationY;
  worldScene.add(bench);

  // Monster Seed POIs in Town Center (unified via VILLAGE_LAYOUT)
  const incubatorMachine = createIncubatorMachine3D(genTex, toonMatFactory);
  const INCUBATOR_POS = VILLAGE_LAYOUT.incubator;
  incubatorMachine.group.position.set(INCUBATOR_POS.x, terrain.getHeight(INCUBATOR_POS.x, INCUBATOR_POS.z), INCUBATOR_POS.z);
  worldScene.add(incubatorMachine.group);

  const shopStall = createShopStall3D(genTex, toonMatFactory);
  const SHOP_POS = VILLAGE_LAYOUT.shop;
  shopStall.position.set(SHOP_POS.x, terrain.getHeight(SHOP_POS.x, SHOP_POS.z), SHOP_POS.z);
  shopStall.rotation.y = SHOP_POS.rotationY ?? -0.5;
  worldScene.add(shopStall);

  const trainingRing = createTrainingRing(state.seed + 80, genTex, toonMatFactory);
  const TRAINING_POS = VILLAGE_LAYOUT.training;
  trainingRing.position.set(TRAINING_POS.x, terrain.getHeight(TRAINING_POS.x, TRAINING_POS.z), TRAINING_POS.z);
  worldScene.add(trainingRing);

  const CORRAL_POS = VILLAGE_LAYOUT.corral;
  const corral = createCreatureCorral(state.seed + 85, genTex, toonMatFactory);
  corral.position.set(CORRAL_POS.x, terrain.getHeight(CORRAL_POS.x, CORRAL_POS.z), CORRAL_POS.z);
  corral.rotation.y = CORRAL_POS.rotationY ?? 0.25;
  worldScene.add(corral);

  const arenaPost = createGymArenaPost(state.seed + 90, genTex, toonMatFactory);
  const ARENA_POS = VILLAGE_LAYOUT.arena;
  arenaPost.position.set(ARENA_POS.x, terrain.getHeight(ARENA_POS.x, ARENA_POS.z), ARENA_POS.z);
  arenaPost.rotation.y = ARENA_POS.rotationY ?? Math.PI * 0.4;
  worldScene.add(arenaPost);

  const villageBuildings: THREE.Group[] = [];
  for (const buildingDef of VILLAGE_LAYOUT.districtBuildings) {
    const footprint = buildingDef.footprint;
    const building = createVillageModel(buildingDef.modelPath, buildingDef.targetMaxDimension, genTex);
    building.name = buildingDef.id;
    building.position.set(
      footprint.x,
      terrain.getHeight(footprint.x, footprint.z),
      footprint.z,
    );
    building.rotation.y = footprint.rotationY ?? 0;
    worldScene.add(building);
    villageBuildings.push(building);
  }

  const lighthouseSite = VILLAGE_LAYOUT.coastalLighthouse;
  const lighthouse = createVillageModel(
    '/assets/building2/faro.glb',
    BUILDING_TARGET_MAX_DIM.coastalLighthouse,
    genTex,
  );
  lighthouse.name = 'coastal_lighthouse';
  lighthouse.position.set(
    lighthouseSite.x,
    terrain.getHeight(lighthouseSite.x, lighthouseSite.z),
    lighthouseSite.z,
  );
  lighthouse.rotation.y = lighthouseSite.rotationY ?? 0;
  worldScene.add(lighthouse);
  villageBuildings.push(lighthouse);

  ui.setLoadingProgress(60, 'Sembrando vegetación y agua...');
  const vegetation = generateVegetation(state.seed + 31, terrain, genTex, toonMatFactory);
  worldScene.add(vegetation.group);

  const water = createWaterRig(terrain, genTex);
  water.uniforms.uReflTex.value = pipeline.reflTarget.texture;
  worldScene.add(water.group);

  const sky = createSkyRig(state.seed + 77, genTex);
  worldScene.add(sky.group);

  const wf = terrain.waterfallSpots[0] ?? { x: 12, topY: 0.6, bottomY: -0.75, z: -10.5, width: 5 };
  const cabinY = terrain.getHeight(CABIN_CENTER.x, CABIN_CENTER.z);
  const particles = createParticleRig(
    state.seed + 99,
    genTex,
    { x: CAMPFIRE_POS.x, y: terrain.getHeight(CAMPFIRE_POS.x, CAMPFIRE_POS.z), z: CAMPFIRE_POS.z },
    { x: wf.x, y: wf.bottomY, z: wf.z, width: wf.width },
    { x: CABIN_CENTER.x + 1.25, y: cabinY + 5.1, z: CABIN_CENTER.z - 0.55 },
    terrain.steppingStones,
  );
  worldScene.add(particles.group);

  const hemiLight = new THREE.HemisphereLight(paletteHex(ROLES.hemiDaySky), paletteHex(ROLES.grassShadow), 0.85);
  worldScene.add(hemiLight);
  const sunLight = new THREE.DirectionalLight(paletteHex(ROLES.morningSun), 1.45);
  configurePixelSunLight(sunLight);
  worldScene.add(sunLight, sunLight.target);

  const fog = new THREE.FogExp2(paletteHex(ROLES.morningFog), 0.01);
  worldScene.fog = fog;
  worldScene.background = makePaletteThreeColor(ROLES.morningFog);

  // Player Summoner Sprite Billboard
  const spriteTex = charSheet.texture;
  const charFrameMap = new Map<string, SpriteFrameUV>();
  for (const f of charSheet.frames) {
    charFrameMap.set(`${f.anim}:${f.dir}:${f.frame}`, f);
  }
  const charGeo = makeTwoSidedCardGeometry(1.0, 1.0, { upwardBias: 0.35, offsetY: 0.5 });
  applySpriteFrameUVs(charGeo, charFrameMap.get('idle:S:0')!);
  const charMaterial = new THREE.MeshBasicMaterial({ map: spriteTex, alphaTest: 0.5 });
  const charMesh = new THREE.Mesh(charGeo, charMaterial);
  charMesh.scale.set(PROCEDURAL_CHAR_CARD_SIZE_U, PROCEDURAL_CHAR_CARD_SIZE_U, 1);
  charMesh.rotation.order = 'YXZ';
  charMesh.castShadow = true;
  worldScene.add(charMesh);

  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.36, 8),
    new THREE.MeshBasicMaterial({
      color: paletteHex(ROLES.grassShadow),
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  worldScene.add(shadowDisc);

  // Active Squad 3D Followers (up to 3 articulated creatures trailing the summoner)
  const followerMap = new Map<string, OverworldFollowerNode>();
  const followerShadowGeo = new THREE.CircleGeometry(0.42, 10);
  const followerShadowMat = new THREE.MeshBasicMaterial({
    color: paletteHex(ROLES.grassShadow),
    depthWrite: false,
    transparent: true,
    opacity: 0.62,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const makeCreatureShadow = () => {
    const disc = new THREE.Mesh(followerShadowGeo, followerShadowMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.025;
    return disc;
  };

  const getDesiredSquadFollowers = () => {
    const active = state.monsters.filter((m) => m.inActiveSquad && !m.isDead).slice(0, 3);
    if (active.length > 0) return active;
    const firstAlive = state.monsters.find((m) => !m.isDead);
    return firstAlive ? [firstAlive] : [];
  };

  const syncSquadFollowers = () => {
    const desired = getDesiredSquadFollowers();
    const desiredIds = new Set(desired.map((m) => m.id));

    for (const [id, node] of followerMap.entries()) {
      if (!desiredIds.has(id)) {
        worldScene.remove(node.group);
        node.creature.dispose();
        followerMap.delete(id);
      }
    }

    desired.forEach((mon, idx) => {
      const key = `${mon.id}:${mon.speciesId}:${mon.paletteColors.join(',')}:${mon.incubationHistory.mutation.variantName ?? 'std'}`;
      const existing = followerMap.get(mon.id);
      if (existing && existing.key === key) return;

      if (existing) {
        worldScene.remove(existing.group);
        existing.creature.dispose();
        followerMap.delete(mon.id);
      }

      const species = getMonsterSpecies(mon.speciesId);
      if (!species) return;

      const rigId = resolveCreatureRigId(mon.speciesId, species.archetype);
      const group = new THREE.Group();
      const creature = createCreatureInstance3D(
        profileFromMonsterInstance(mon, species, getNormalizedCreatureScale(rigId, 'overworldFollower')),
        genTex.toonGradient,
      );
      group.add(creature.group);
      group.add(makeCreatureShadow());

      const angle = (idx - 1) * 0.95 + Math.PI * 0.72;
      const dist = 1.45 + idx * 0.45;
      const fx = existing ? existing.pos.x : playerPos.x + Math.cos(angle) * dist;
      const fz = existing ? existing.pos.z : playerPos.z + Math.sin(angle) * dist;
      const fy = terrain.getHeight(fx, fz);
      group.position.set(fx, fy, fz);
      worldScene.add(group);

      followerMap.set(mon.id, {
        monsterId: mon.id,
        key,
        group,
        creature,
        pos: new THREE.Vector3(fx, fy, fz),
        yaw: 0,
        baseYaw: 0,
        dustTimer: 0,
      });
    });
  };
  syncSquadFollowers();

  // NPCs in Town Center (Mentor Aldrin, Merchant Lyra, Captain Bramble)
  const npcDefs: {
    id: 'npc_mentor' | 'npc_merchant' | 'npc_arena';
    archetype: 'herbalist' | 'ranger' | 'carpenter';
    seedOffset: number;
    x: number;
    z: number;
    defaultFacingYaw: number;
  }[] = [
    { id: 'npc_mentor', archetype: 'herbalist', seedOffset: 15, x: VILLAGE_LAYOUT.npcs.mentor.x, z: VILLAGE_LAYOUT.npcs.mentor.z, defaultFacingYaw: 0.35 },
    { id: 'npc_merchant', archetype: 'ranger', seedOffset: 22, x: VILLAGE_LAYOUT.npcs.merchant.x, z: VILLAGE_LAYOUT.npcs.merchant.z, defaultFacingYaw: -0.45 },
    { id: 'npc_arena', archetype: 'carpenter', seedOffset: 29, x: VILLAGE_LAYOUT.npcs.arena.x, z: VILLAGE_LAYOUT.npcs.arena.z, defaultFacingYaw: -Math.PI * 0.4 },
  ];
  const proxyGeo = new THREE.SphereGeometry(0.75, 6, 4);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const interactProxies: THREE.Mesh[] = [];

  const npcVisuals = npcDefs.map((n) => {
    const sheet = generateNpcSpritesheet(n.archetype, state.seed + n.seedOffset);
    const fMap = new Map<string, SpriteFrameUV>();
    for (const f of sheet.frames) fMap.set(`${f.anim}:${f.dir}:${f.frame}`, f);
    const geo = makeTwoSidedCardGeometry(1.0, 1.0, { upwardBias: 0.35, offsetY: 0.5 });
    applySpriteFrameUVs(geo, fMap.get('idle:S:0')!);
    const material = new THREE.MeshBasicMaterial({ map: sheet.texture, alphaTest: 0.5 });
    const mesh = new THREE.Mesh(geo, material);
    mesh.scale.set(PROCEDURAL_CHAR_CARD_SIZE_U, PROCEDURAL_CHAR_CARD_SIZE_U, 1);
    mesh.rotation.order = 'YXZ';
    worldScene.add(mesh);

    const npcProxy = new THREE.Mesh(proxyGeo, proxyMat);
    npcProxy.position.set(n.x, terrain.getHeight(n.x, n.z) + 0.5, n.z);
    npcProxy.userData = { targetX: n.x, targetZ: n.z + 0.65 };
    worldScene.add(npcProxy);
    interactProxies.push(npcProxy);

    return {
      ...n,
      geo,
      mesh,
      fMap,
      material,
      texture: sheet.texture,
      facingYaw: n.defaultFacingYaw,
      lastFrameKey: '',
    };
  });

  // World Pickups & Wild Enemies with clickable proxies

  const pickupNodes: PickupNode[] = PICKUP_SPAWNS.map((p) => {
    const gy = terrain.getHeight(p.x, p.z);
    const mesh =
      p.kind === 'seed'
        ? createSeedPickupMesh3D(
            p.itemId.includes('ignis') ? 'ignis' : p.itemId.includes('aqua') ? 'aqua' : 'sylva',
            genTex,
          )
        : createSolutionPickupMesh3D(ROLES.uiBlue, genTex);
    mesh.scale.setScalar(PICKUP_WORLD_SCALE);
    mesh.position.set(p.x, gy, p.z);
    mesh.userData.baseY = gy;
    worldScene.add(mesh);

    const hitProxy = new THREE.Mesh(proxyGeo, proxyMat);
    hitProxy.position.set(p.x, gy + 0.35, p.z);
    hitProxy.userData = { targetX: p.x, targetZ: p.z };
    worldScene.add(hitProxy);
    interactProxies.push(hitProxy);

    return { data: { ...p }, mesh, hitProxy };
  });

  const wildEnemyNodes: WildEnemyNode[] = WILD_SPAWNS.map((ws) => {
    const gy = terrain.getHeight(ws.spawn.x, ws.spawn.z);
    const species = getMonsterSpecies(ws.spawn.speciesId);
    const rigId = resolveCreatureRigId(ws.spawn.speciesId, species?.archetype);
    const creature = createCreatureInstance3D(
      {
        speciesId: ws.spawn.speciesId,
        rigId,
        element: species?.element ?? 'sylva',
        paletteColors: species?.paletteColors ?? [43, 44, 18],
        behavior: species?.defaultBehavior ?? {
          willToFight: 70,
          summonSpeed: 65,
          obedience: 65,
          aggressiveness: 72,
          defensiveness: 45,
        },
        agility: species?.baseStats.agility ?? 14,
        scale: getNormalizedCreatureScale(rigId, 'wildEnemy'),
      },
      genTex.toonGradient,
    );

    const group = new THREE.Group();
    group.add(creature.group);
    group.add(makeCreatureShadow());
    group.position.set(ws.spawn.x, gy, ws.spawn.z);
    worldScene.add(group);

    const hitProxy = new THREE.Mesh(proxyGeo, proxyMat);
    hitProxy.position.set(ws.spawn.x, gy + 0.45, ws.spawn.z);
    hitProxy.userData = { targetX: ws.spawn.x, targetZ: ws.spawn.z };
    worldScene.add(hitProxy);
    interactProxies.push(hitProxy);

    return { data: { ...ws.spawn }, encounter: ws.encounter, group, creature, hitProxy };
  });

  // Add POI hit proxies for Incubator, Shop, Arena, Training Ring
  const structurePois = [
    { x: INCUBATOR_POS.x, z: INCUBATOR_POS.z, approach: VILLAGE_LAYOUT.poiApproaches.incubator },
    { x: SHOP_POS.x, z: SHOP_POS.z, approach: VILLAGE_LAYOUT.poiApproaches.shop },
    { x: ARENA_POS.x, z: ARENA_POS.z, approach: VILLAGE_LAYOUT.poiApproaches.arena },
    { x: TRAINING_POS.x, z: TRAINING_POS.z, approach: VILLAGE_LAYOUT.poiApproaches.training },
  ];
  for (const sp of structurePois) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8, 1.8), proxyMat);
    p.position.set(sp.x, terrain.getHeight(sp.x, sp.z) + 0.8, sp.z);
    p.userData = { targetX: sp.approach.x, targetZ: sp.approach.z };
    worldScene.add(p);
    interactProxies.push(p);
  }

  const input = createInputHub(canvasMount);

  ui.setLoadingProgress(100, 'Listo');
  state = {
    ...state,
    screen: autostart ? 'playing' : 'title',
    dialogue: autostart ? '¡Explora el claro, incuba semillas y combate en la Arena!' : null,
  };
  if (autostart) {
    cameraRig.skipIntro();
    dialogueClearTimer = 4.5;
  }
  ui.sync(state, true);

  const ro = new ResizeObserver(() => {
    resizePipeline();
  });
  ro.observe(canvasMount);

  const _raycaster = new THREE.Raycaster();
  const _ndc = new THREE.Vector2();
  const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.65);
  const _hitPt = new THREE.Vector3();
  const _lighting: TimeOfDayLighting = {
    skyColor: new THREE.Color(),
    fogColor: new THREE.Color(),
    fogDensity: 0.01,
    sunColor: new THREE.Color(),
    sunIntensity: 1.2,
    sunPosition: new THREE.Vector3(10, 20, 10),
    hemiSky: new THREE.Color(),
    hemiGround: new THREE.Color(),
    hemiIntensity: 0.7,
    nightFactor: 0,
    warmGrading: 0.5,
  };

  let frameId = 0;
  let lastNow = performance.now();
  let lastHudPush = 0;
  let elapsedSec = 0;
  let currentAnim: CharAnimName = 'idle';
  let lastCharFrameKey = '';
  let lpcSpritesActive = false;
  let stepDustCooldown = 0;
  const temporaryLpcTextures: THREE.Texture[] = [];
  let fpsAccumFrames = 0;
  let fpsAccumMs = 0;
  let aiStepTimer = 0;
  let disposed = false;

  const npcSpriteIds: Record<'npc_mentor' | 'npc_merchant' | 'npc_arena', LpcCharacterId> = {
    npc_mentor: 'mentor',
    npc_merchant: 'merchant',
    npc_arena: 'arena',
  };
  void loadLpcCharacterSheets()
    .then((sheets) => {
      const loadedTextures = Object.values(sheets).map(({ texture }) => texture);
      if (disposed) {
        loadedTextures.forEach((texture) => texture.dispose());
        return;
      }

      temporaryLpcTextures.push(...loadedTextures);
      const replaceFrames = (target: Map<string, SpriteFrameUV>, source: Map<string, SpriteFrameUV>) => {
        target.clear();
        for (const [key, frame] of source) target.set(key, frame);
      };

      charMaterial.map = sheets.player.texture;
      charMaterial.needsUpdate = true;
      replaceFrames(charFrameMap, sheets.player.frames);
      charMesh.scale.set(LPC_CARD_SIZE_U, LPC_CARD_SIZE_U, 1);

      for (const npc of npcVisuals) {
        const sheet = sheets[npcSpriteIds[npc.id]];
        npc.material.map = sheet.texture;
        npc.material.needsUpdate = true;
        replaceFrames(npc.fMap, sheet.frames);
        npc.mesh.scale.set(LPC_CARD_SIZE_U, LPC_CARD_SIZE_U, 1);
        npc.lastFrameKey = '';
      }
      lpcSpritesActive = true;
      lastCharFrameKey = '';
    })
    .catch((error: unknown) => {
      console.error('Unable to load temporary LPC sprites; using the procedural character sprites.', error);
    });

  const snapBillboardPos = (wx: number, wy: number, wz: number, yaw: number, out: THREE.Vector3) => {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const rightProj = wx * cosY - wz * sinY;
    const fwdProj = wx * sinY + wz * cosY;
    const snappedRight = Math.round(rightProj * TEXELS_PER_UNIT) / TEXELS_PER_UNIT;
    const snappedFwd = Math.round(fwdProj * TEXELS_PER_UNIT) / TEXELS_PER_UNIT + 0.05;
    const snappedY = Math.round(wy * TEXELS_PER_UNIT) / TEXELS_PER_UNIT + 0.01;
    out.set(snappedRight * cosY + snappedFwd * sinY, snappedY, -snappedRight * sinY + snappedFwd * cosY);
  };

  const bridgeDeckHeightAt = (wx: number, wz: number): number | null => {
    const dx = wx - ba.x;
    const dz = wz - ba.z;
    const c = Math.cos(ba.angleY);
    const s = Math.sin(ba.angleY);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (Math.abs(lx) <= ba.span * 0.52 && Math.abs(lz) <= 0.85) {
      const t = Math.min(1, Math.abs(lx) / (ba.span * 0.5));
      return ba.deckY + 0.14 + (1 - t * t) * 0.26;
    }
    return null;
  };

  const isWorldWalkableForCreature = (nx: number, nz: number) => {
    if (terrain.isOcean(nx, nz)) return false;
    if (terrain.isRiver(nx, nz) && bridgeDeckHeightAt(nx, nz) === null) return false;
    if (isBlockedByVillageStructure(nx, nz)) return false;
    return Math.abs(nx) <= 32.5 && nz >= -18.5 && nz <= 52.5;
  };

  let lastPlayerMoveDirX = 0;
  let lastPlayerMoveDirZ = 1;

  const renderOnce = (dt: number) => {
    const aspect = getAspect();
    const pipeCfg = getPipelineConfig();

    if (state.screen === 'combat' && state.combatState) {
      combatScene.syncState(state.combatState, state.combatUiMode, elapsedSec, state.combatCursor, dt);
      pipeline.renderFrame(combatScene.scene, combatScene.camera, null, -5, 0.45, 0.06, pipeCfg);
      return;
    }

    if (state.activeModal === 'incubator') {
      const snap = ui.incubatorUi.getVisualSnapshot(state);
      incubatorStage.update({
        aspect,
        temperature: snap.temperature,
        phase: snap.phase,
        phaseProgress: snap.phaseProgress,
        hatchedMonster: snap.hatchedMonster,
        elapsedSec,
        dt,
      });
      pipeline.renderFrame(incubatorStage.scene, incubatorStage.camera, null, -5, 0.45, 0.1, pipeCfg);
      return;
    }

    // Overworld rendering — camera-reactive 4-way facing + grounded metric offset
    const charGroundY = playerPos.y + (lpcSpritesActive ? LPC_GROUND_OFFSET_U : 0);
    snapBillboardPos(playerPos.x, charGroundY, playerPos.z, cameraRig.yaw, charMesh.position);
    charMesh.rotation.set(-0.46, cameraRig.yaw, 0);
    shadowDisc.position.set(charMesh.position.x, playerPos.y + 0.02, charMesh.position.z);

    if (currentAnim === 'walk') {
      stepDustCooldown -= dt;
      if (stepDustCooldown <= 0) {
        stepDustCooldown = 0.24;
        particles.spawnStepDust(playerPos.x, playerPos.y, playerPos.z, 0.9);
      }
    } else {
      stepDustCooldown = Math.min(stepDustCooldown, 0.04);
    }

    const rawFacing = resolveFourWaySpriteFacing(lastPlayerMoveDirX, lastPlayerMoveDirZ, cameraRig.yaw);
    const hasNativeDir = charFrameMap.has(`${currentAnim}:${rawFacing.dir}:0`);
    const resolvedDir = hasNativeDir ? rawFacing.dir : rawFacing.dir === 'W' ? 'E' : rawFacing.dir;
    const resolvedFlipX = hasNativeDir ? rawFacing.flipX : rawFacing.dir === 'W';

    const frameCount = lpcSpritesActive
      ? currentAnim === 'idle'
        ? 3
        : currentAnim === 'walk' || currentAnim === 'run'
          ? 8
          : 3
      : currentAnim === 'idle'
        ? 2
        : 6;
    const animFps = currentAnim === 'idle' ? 2.5 : 9;
    const frameIdx = Math.floor(elapsedSec * animFps) % frameCount;
    const charKey = `${currentAnim}:${resolvedDir}:${frameIdx}:${resolvedFlipX ? 1 : 0}`;
    if (charKey !== lastCharFrameKey) {
      lastCharFrameKey = charKey;
      const meta = charFrameMap.get(`${currentAnim}:${resolvedDir}:${frameIdx}`);
      if (meta) applySpriteFrameUVs(charGeo, meta, resolvedFlipX);
    }

    // Active squad 3D creatures smoothly trail player with separation & collision avoidance
    syncSquadFollowers();
    const followers = Array.from(followerMap.values());
    const rightX = -lastPlayerMoveDirZ;
    const rightZ = lastPlayerMoveDirX;
    const slotOffsets: readonly [number, number][] = [
      [-1.35, -0.75],
      [-1.55, 0.85],
      [-2.35, 0.0],
    ];

    followers.forEach((f, idx) => {
      const [backDist, sideDist] = slotOffsets[idx % slotOffsets.length];
      const targetX = playerPos.x + lastPlayerMoveDirX * backDist + rightX * sideDist;
      const targetZ = playerPos.z + lastPlayerMoveDirZ * backDist + rightZ * sideDist;

      const distToPlayer = Math.hypot(playerPos.x - f.pos.x, playerPos.z - f.pos.z);
      if (distToPlayer > 11) {
        // Safe teleport catch-up after scene load or teleportTo
        const safeX = isWorldWalkableForCreature(targetX, targetZ) ? targetX : playerPos.x;
        const safeZ = isWorldWalkableForCreature(targetX, targetZ) ? targetZ : playerPos.z;
        f.pos.set(safeX, terrain.getHeight(safeX, safeZ), safeZ);
      }

      let steerX = targetX - f.pos.x;
      let steerZ = targetZ - f.pos.z;
      const slotDist = Math.hypot(steerX, steerZ);

      // Inter-creature separation so squad companions never overlap
      for (let j = 0; j < followers.length; j++) {
        if (j === idx) continue;
        const other = followers[j];
        const sx = f.pos.x - other.pos.x;
        const sz = f.pos.z - other.pos.z;
        const sd = Math.hypot(sx, sz);
        if (sd > 0.001 && sd < 1.1) {
          const push = (1.1 - sd) * 2.2;
          steerX += (sx / sd) * push;
          steerZ += (sz / sd) * push;
        }
      }

      // Soft repulsion from player center
      const px = f.pos.x - playerPos.x;
      const pz = f.pos.z - playerPos.z;
      const pd = Math.hypot(px, pz);
      if (pd > 0.001 && pd < 1.15) {
        const push = (1.15 - pd) * 2.5;
        steerX += (px / pd) * push;
        steerZ += (pz / pd) * push;
      }

      const steerMag = Math.hypot(steerX, steerZ);
      let moveSpeed = 0;
      if (slotDist > 0.35 || steerMag > 0.45) {
        const desiredSpeed = Math.min(5.2, Math.max(1.4, slotDist * 2.6));
        const vx = (steerX / Math.max(0.001, steerMag)) * desiredSpeed;
        const vz = (steerZ / Math.max(0.001, steerMag)) * desiredSpeed;
        const nx = f.pos.x + vx * dt;
        const nz = f.pos.z + vz * dt;

        if (isWorldWalkableForCreature(nx, nz)) {
          f.pos.x = nx;
          f.pos.z = nz;
          moveSpeed = desiredSpeed;
        } else if (isWorldWalkableForCreature(nx, f.pos.z)) {
          f.pos.x = nx;
          moveSpeed = Math.abs(vx);
        } else if (isWorldWalkableForCreature(f.pos.x, nz)) {
          f.pos.z = nz;
          moveSpeed = Math.abs(vz);
        }

        if (moveSpeed > 0.25) {
          const desiredYaw = Math.atan2(vx, vz);
          let dyaw = (desiredYaw - f.yaw) % (Math.PI * 2);
          if (dyaw > Math.PI) dyaw -= Math.PI * 2;
          if (dyaw < -Math.PI) dyaw += Math.PI * 2;
          f.yaw += dyaw * Math.min(1, dt * 10);
        }
      }

      const fBridgeY = bridgeDeckHeightAt(f.pos.x, f.pos.z);
      f.pos.y =
        fBridgeY !== null
          ? Math.max(terrain.getHeight(f.pos.x, f.pos.z), fBridgeY)
          : terrain.getHeight(f.pos.x, f.pos.z);

      f.group.position.copy(f.pos);
      f.group.rotation.y = f.yaw;
      f.creature.setLocomotion(moveSpeed > 3.1 ? 'run' : moveSpeed > 0.35 ? 'walk' : 'idle');
      if (moveSpeed > 1.8) {
        f.dustTimer -= dt;
        if (f.dustTimer <= 0) {
          f.dustTimer = 0.28;
          particles.spawnStepDust(f.pos.x, f.pos.y, f.pos.z, 0.72);
        }
      } else {
        f.dustTimer = Math.min(f.dustTimer, 0.05);
      }
      f.creature.update(dt);
    });

    // NPCs — dynamic 4-way facing toward player when close, camera-orbit reactive
    for (const n of npcVisuals) {
      const gy = terrain.getHeight(n.x, n.z);
      const npcY = gy + (lpcSpritesActive ? LPC_GROUND_OFFSET_U : 0);
      snapBillboardPos(n.x, npcY, n.z, cameraRig.yaw, n.mesh.position);
      n.mesh.rotation.set(-0.46, cameraRig.yaw, 0);

      const toPX = playerPos.x - n.x;
      const toPZ = playerPos.z - n.z;
      n.facingYaw = Math.hypot(toPX, toPZ) < 4.5 ? Math.atan2(toPX, toPZ) : n.defaultFacingYaw;

      const npcFacing = resolveLookDirectionFacing(n.facingYaw, cameraRig.yaw);
      const hasNpcDir = n.fMap.has(`idle:${npcFacing.dir}:0`);
      const npcDir = hasNpcDir ? npcFacing.dir : npcFacing.dir === 'W' ? 'E' : npcFacing.dir;
      const npcFlip = hasNpcDir ? npcFacing.flipX : npcFacing.dir === 'W';
      const rf = Math.floor(elapsedSec * 2) % (lpcSpritesActive ? 3 : 2);
      const npcKey = `idle:${npcDir}:${rf}:${npcFlip ? 1 : 0}`;
      if (npcKey !== n.lastFrameKey) {
        n.lastFrameKey = npcKey;
        const rm = n.fMap.get(`idle:${npcDir}:${rf}`);
        if (rm) applySpriteFrameUVs(n.geo, rm, npcFlip);
      }
    }

    // Gentle hover bob + rotation on pickups & live articulated idle on wild monsters
    pickupNodes.forEach((pn, idx) => {
      if (!pn.data.collected) {
        const baseY = (pn.mesh.userData.baseY as number | undefined) ?? terrain.getHeight(pn.data.x, pn.data.z);
        pn.mesh.position.y = baseY + Math.sin(elapsedSec * 2.6 + idx * 1.1) * 0.07;
        pn.mesh.rotation.y = elapsedSec * 1.4;
      }
    });
    for (const wn of wildEnemyNodes) {
      if (wn.group.visible) {
        const gy = terrain.getHeight(wn.data.x, wn.data.z);
        wn.group.position.y = gy;
        const toPlayerX = playerPos.x - wn.data.x;
        const toPlayerZ = playerPos.z - wn.data.z;
        const distP = Math.hypot(toPlayerX, toPlayerZ);
        if (distP < 6.0) {
          wn.group.rotation.y = Math.atan2(toPlayerX, toPlayerZ);
        } else {
          wn.group.rotation.y = Math.sin(elapsedSec * 0.65 + wn.data.z) * 0.65;
        }
        wn.creature.setLocomotion('idle');
        wn.creature.update(dt);
      }
    }

    incubatorMachine.glassMat.emissiveIntensity = 0.4 + Math.sin(elapsedSec * 3) * 0.15;

    evaluateTimeOfDay(developerSettings.lockTime ? developerSettings.timeOfDay : state.timeHours, _lighting);
    _lighting.sunIntensity *= developerSettings.sunIntensity;
    _lighting.hemiIntensity *= developerSettings.hemiIntensity;
    _lighting.fogDensity *= developerSettings.fogDensity;
    (worldScene.background as THREE.Color).copy(_lighting.skyColor);
    fog.color.copy(_lighting.fogColor);
    fog.density = _lighting.fogDensity;
    worldScene.fog = developerSettings.showFog ? fog : null;

    sunLight.color.copy(_lighting.sunColor);
    sunLight.intensity = _lighting.sunIntensity;
    sunLight.position.copy(_lighting.sunPosition);
    sunLight.target.position.set(0, 0, 0);
    hemiLight.color.copy(_lighting.hemiSky);
    hemiLight.groundColor.copy(_lighting.hemiGround);
    hemiLight.intensity = _lighting.hemiIntensity;

    cabin.setNightEmissive(_lighting.nightFactor);
    for (const vb of villageBuildings) {
      const accentLight = vb.userData.accentLight as THREE.PointLight | undefined;
      if (accentLight) {
        const baseIntensity = (vb.userData.accentBaseIntensity as number | undefined) ?? 1.2;
        accentLight.intensity = baseIntensity * (0.2 + _lighting.nightFactor * 1.15);
      }
    }
    vegetation.group.visible = developerSettings.showVegetation;
    vegetation.windUniforms.uTime.value = elapsedSec;
    vegetation.windUniforms.uGust.value =
      (0.85 + Math.sin(elapsedSec * 0.7) * 0.35) * developerSettings.windStrength;
    water.group.visible = developerSettings.showWater;
    water.update(
      elapsedSec * developerSettings.waterSpeed,
      _lighting.nightFactor,
      _lighting.skyColor,
      pipeCfg.enableWaterReflection && !pipeline.isSoftwareGl,
    );
    sky.group.visible = developerSettings.showSky;
    sky.update(elapsedSec, _lighting.nightFactor, playerPos.x, playerPos.z);
    particles.group.visible = developerSettings.showParticles;
    particles.update(dt, elapsedSec, 0.75, _lighting.nightFactor);
    devAxes.visible = developerSettings.showAxes;
    devGrid.visible = developerSettings.showGrid;

    cameraRig.update(dt, playerPos, aspect, state.screen === 'title');
    pipeline.renderFrame(
      worldScene,
      cameraRig.camera,
      water.group,
      -0.1,
      _lighting.warmGrading,
      _lighting.nightFactor,
      pipeCfg,
    );
  };

  // Minimal deterministic inspection handle
  (window as unknown as Record<string, unknown>).__monsterSeedApp = {
    getState: () => state,
    teleportTo: (x: number, z: number) => {
      playerPos.set(x, terrain.getHeight(x, z), z);
      playerTarget.copy(playerPos);
      state = { ...state, playerPos: { x, z } };
    },
  };

  const tick = (now = performance.now()) => {
    if (disposed) return;

    const rawDt = (now - lastNow) / 1000;
    lastNow = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    elapsedSec += dt;

    fpsAccumFrames++;
    fpsAccumMs += rawDt * 1000;
    if (fpsAccumMs >= 500) {
      const avgMs = fpsAccumMs / fpsAccumFrames;
      state.fps = Math.min(30, 1000 / Math.max(1, avgMs));
      state.frameMs = avgMs;
      fpsAccumFrames = 0;
      fpsAccumMs = 0;
    }

    const desiredMusic: MusicMode =
      state.screen === 'combat'
        ? 'combat'
        : state.activeModal === 'incubator'
          ? 'incubator'
          : state.screen === 'playing'
            ? 'overworld'
            : state.screen === 'title'
              ? 'title'
              : 'none';
    setMusicMode(desiredMusic);

    if (input.justPressedDevTools) {
      input.justPressedDevTools = false;
      if (state.screen === 'playing' || state.screen === 'paused') {
        const nextModal = state.activeModal === 'devtools' ? 'none' : 'devtools';
        const nextScreen = state.screen === 'paused' && nextModal === 'none' ? 'playing' : state.screen;
        state = { ...state, screen: nextScreen, activeModal: nextModal };
        ui.sync(state, true);
      }
    }

    if (input.justPressedStart) {
      input.justPressedStart = false;
      if (state.screen === 'title') {
        state = { ...createNewGameState(101), screen: 'playing', dialogue: '¡Bienvenido a Monster Seed: Reborn!' };
        dialogueClearTimer = 4.0;
        cameraRig.skipIntro();
        ui.sync(state, true);
      } else if (state.screen === 'combat' && state.combatState && !state.combatState.isOver) {
        const active = getActiveUnit(state.combatState);
        if (active && active.isSummoner) {
          playSfx('click');
          state = performCombatTileAction(state, state.combatCursor.gx, state.combatCursor.gz);
          ui.sync(state, true);
        }
      } else if (state.screen === 'playing' && state.activeModal === 'none' && state.nearbyPoi) {
        input.justPressedInteract = true;
      }
    }
    if (input.justPressedInteract) {
      input.justPressedInteract = false;
      if (state.screen === 'playing' && state.activeModal === 'none' && state.nearbyPoi) {
        interactWithPoi(state.nearbyPoi);
        ui.sync(state, true);
      }
    }
    if (input.justPressedPause) {
      input.justPressedPause = false;
      if (state.screen === 'combat' && state.combatUiMode !== 'idle') {
        state = { ...state, combatUiMode: 'idle' };
        ui.sync(state, true);
      } else if (state.screen === 'playing') {
        if (state.activeModal !== 'none') {
          state = { ...state, activeModal: 'none' };
        } else {
          state = { ...state, screen: 'paused', activeModal: 'settings' };
        }
        ui.sync(state, true);
      } else if (state.screen === 'paused') {
        state = { ...state, screen: 'playing', activeModal: 'none' };
        ui.sync(state, true);
      }
    }

    ui.updateTouchCircles(input.touchCircles);

    // Incubator animation progression
    if (state.activeModal === 'incubator') {
      const uiDt = Math.min(0.2, Math.max(0.001, rawDt));
      const changed = ui.incubatorUi.tick(uiDt, state);
      if (changed) {
        ui.sync(state, true);
      }
    }

    // Tactical Combat loop, keyboard grid cursor & pointer picking
    if (state.screen === 'combat' && state.combatState) {
      const { orbitYaw, zoom, tap } = input.consumeDeltas();
      combatScene.updateCamera(getAspect(), orbitYaw, zoom);

      if (input.justPressedGridStep) {
        const step = input.justPressedGridStep;
        input.justPressedGridStep = null;
        if (!state.combatState.isOver) {
          const active = getActiveUnit(state.combatState);
          if (active && active.isSummoner) {
            const nextCursor = moveCombatCursor(
              state.combatCursor,
              step.dx,
              step.dz,
              state.combatState.gridWidth,
              state.combatState.gridHeight,
            );
            if (nextCursor.gx !== state.combatCursor.gx || nextCursor.gz !== state.combatCursor.gz) {
              playSfx('click');
              state = { ...state, combatCursor: nextCursor };
              ui.sync(state, true);
            }
          }
        }
      }

      if (tap && state.combatState && !state.combatState.isOver) {
        const rect = canvasMount.getBoundingClientRect();
        const ndcX = ((tap.clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = -((tap.clientY - rect.top) / rect.height) * 2 + 1;
        const picked = combatScene.pickTileAtNdc(ndcX, ndcY);
        if (picked) {
          playSfx('click');
          state = performCombatTileAction(state, picked.gx, picked.gz);
          ui.sync(state, true);
        }
      }

      if (state.combatState && !state.combatState.isOver) {
        const active = getActiveUnit(state.combatState);
        if (active && !active.isSummoner) {
          aiStepTimer += dt;
          const threshold = pipeline.isSoftwareGl ? 0.12 : 0.42;
          if (aiStepTimer >= threshold) {
            aiStepTimer = 0;
            state = stepCombatAiIfNeeded(state);
            playSfx('hit');
            ui.sync(state, true);
          }
        } else {
          aiStepTimer = 0;
        }
      }
    } else {
      input.justPressedGridStep = null;
    }

    if (state.screen === 'playing' && state.activeModal === 'none') {
      input.updateMoveAxis();
      const { orbitYaw, zoom, tap } = input.consumeDeltas();
      cameraRig.targetYaw += orbitYaw;
      cameraRig.targetDistance += zoom;

      if (tap) {
        const rect = canvasMount.getBoundingClientRect();
        _ndc.x = ((tap.clientX - rect.left) / rect.width) * 2 - 1;
        _ndc.y = -((tap.clientY - rect.top) / rect.height) * 2 + 1;
        _raycaster.setFromCamera(_ndc, cameraRig.camera);

        const hits = _raycaster.intersectObjects(interactProxies, false);
        if (hits.length > 0) {
          const ud = hits[0].object.userData;
          if (typeof ud.targetX === 'number' && typeof ud.targetZ === 'number') {
            playerTarget.set(ud.targetX, terrain.getHeight(ud.targetX, ud.targetZ), ud.targetZ);
          }
        } else if (_raycaster.ray.intersectPlane(_groundPlane, _hitPt)) {
          if (
            !terrain.isOcean(_hitPt.x, _hitPt.z) &&
            (!terrain.isRiver(_hitPt.x, _hitPt.z) || bridgeDeckHeightAt(_hitPt.x, _hitPt.z) !== null)
          ) {
            playerTarget.set(
              THREE.MathUtils.clamp(_hitPt.x, -32, 32),
              terrain.getHeight(_hitPt.x, _hitPt.z),
              THREE.MathUtils.clamp(_hitPt.z, -18, 52),
            );
          }
        }
      }

      const sendaGateX = ba.x + ba.span * 0.42;
      const canWalkAt = (nx: number, nz: number) => {
        if (terrain.isOcean(nx, nz)) {
          return false;
        }
        if (nx > sendaGateX && !state.unlockedZones.includes('senda_bosque')) {
          return false;
        }
        if (terrain.isRiver(nx, nz) && bridgeDeckHeightAt(nx, nz) === null) {
          return false;
        }
        if (isBlockedByVillageStructure(nx, nz)) {
          return false;
        }
        return true;
      };

      let moveVx = 0;
      let moveVz = 0;
      if (Math.hypot(input.moveAxis.x, input.moveAxis.z) > 0.05) {
        const sinY = Math.sin(cameraRig.yaw);
        const cosY = Math.cos(cameraRig.yaw);
        moveVx = input.moveAxis.x * cosY + input.moveAxis.z * sinY;
        moveVz = -input.moveAxis.x * sinY + input.moveAxis.z * cosY;
        const nx = playerPos.x + moveVx * 4.5 * dt;
        const nz = playerPos.z + moveVz * 4.5 * dt;
        if (canWalkAt(nx, nz)) {
          playerPos.x = THREE.MathUtils.clamp(nx, -32, 32);
          playerPos.z = THREE.MathUtils.clamp(nz, -18, 52);
        } else if (nx > sendaGateX && !state.unlockedZones.includes('senda_bosque')) {
          state = { ...state, dialogue: 'Senda del Bosque cerrada: gana un combate en la Arena para desbloquearla.' };
          dialogueClearTimer = 3.0;
        }
        playerTarget.copy(playerPos);
      } else {
        const dx = playerTarget.x - playerPos.x;
        const dz = playerTarget.z - playerPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.25) {
          moveVx = dx / dist;
          moveVz = dz / dist;
          const nx = playerPos.x + moveVx * 4.2 * dt;
          const nz = playerPos.z + moveVz * 4.2 * dt;
          if (canWalkAt(nx, nz)) {
            playerPos.x = nx;
            playerPos.z = nz;
          } else {
            if (nx > sendaGateX && !state.unlockedZones.includes('senda_bosque')) {
              state = { ...state, dialogue: 'Senda del Bosque cerrada: gana un combate en la Arena para desbloquearla.' };
              dialogueClearTimer = 3.0;
            }
            playerTarget.copy(playerPos);
          }
        }
      }

      const bridgeY = bridgeDeckHeightAt(playerPos.x, playerPos.z);
      playerPos.y =
        bridgeY !== null
          ? Math.max(terrain.getHeight(playerPos.x, playerPos.z), bridgeY)
          : terrain.getHeight(playerPos.x, playerPos.z);
      state.playerPos.x = playerPos.x;
      state.playerPos.z = playerPos.z;
      state.currentZone = determineZoneFromCoords(playerPos.x, playerPos.z, state.unlockedZones);

      const moveMag = Math.hypot(moveVx, moveVz);
      if (moveMag > 0.05) {
        currentAnim = 'walk';
        lastPlayerMoveDirX = moveVx / moveMag;
        lastPlayerMoveDirZ = moveVz / moveMag;
      } else {
        currentAnim = 'idle';
      }

      // Auto-collect world pickups on close walkover + respawn timer
      for (const pn of pickupNodes) {
        if (pn.data.collected) {
          pn.data.respawnTimer -= dt;
          if (pn.data.respawnTimer <= 0) {
            pn.data.collected = false;
            pn.mesh.visible = true;
          }
          continue;
        }
        if (Math.hypot(playerPos.x - pn.data.x, playerPos.z - pn.data.z) < 1.05) {
          pn.data.collected = true;
          pn.data.respawnTimer = 30;
          pn.mesh.visible = false;
          playSfx('gather');
          state = collectWorldPickup(state, pn.data.kind, pn.data.itemId, pn.data.name);
          dialogueClearTimer = 3.2;
          ui.sync(state);
        }
      }

      if (state.dialogue) {
        dialogueClearTimer -= dt;
        if (dialogueClearTimer <= 0) {
          state = { ...state, dialogue: null };
        }
      }

      // Detect nearest POI for contextual prompt
      let closestPoi: WorldPoi | null = null;
      let closestDist = Infinity;

      const checkPoi = (px: number, pz: number, radius: number, poi: WorldPoi) => {
        const d = Math.hypot(playerPos.x - px, playerPos.z - pz);
        if (d < radius && d < closestDist) {
          closestDist = d;
          closestPoi = poi;
        }
      };

      checkPoi(INCUBATOR_POS.x, INCUBATOR_POS.z, 2.5, {
        type: 'incubator',
        id: 'incubator',
        title: 'Incubadora de Semillas',
        subtitle: 'Combina semilla, temperatura (1-9) y soluciones para gestar un monstruo.',
        actionLabel: 'Abrir Incubadora',
      });
      checkPoi(SHOP_POS.x, SHOP_POS.z, 2.4, {
        type: 'shop',
        id: 'shop',
        title: 'Tienda de Mercader Lyra',
        subtitle: 'Compra o vende objetos curativos, semillas y soluciones químicas.',
        actionLabel: 'Abrir Tienda',
      });
      checkPoi(ARENA_POS.x, ARENA_POS.z, 2.2, {
        type: 'arena',
        id: 'arena',
        title: state.arenaWins >= 1 ? 'Arena Táctica · Revancha de Campeón' : 'Arena Táctica · Capitán Bramble',
        subtitle:
          state.arenaWins >= 1
            ? 'Desafío de Nivel 2 (Espino Campeón y trío táctico · 110 oro).'
            : 'Gana aquí para desbloquear la Senda del Bosque al este del puente.',
        actionLabel: state.arenaWins >= 1 ? 'Iniciar Revancha en Arena' : 'Iniciar Combate en Arena',
      });
      checkPoi(TRAINING_POS.x, TRAINING_POS.z, 2.3, {
        type: 'npc',
        id: 'npc_trainer',
        title: 'Círculo de Entrenamiento',
        subtitle: 'Gestiona tu equipo activo (máx. 3), entrena atributos y desbloquea técnicas.',
        actionLabel: 'Abrir Plantel y Entrenar',
      });
      checkPoi(VILLAGE_LAYOUT.npcs.mentor.x, VILLAGE_LAYOUT.npcs.mentor.z, 1.9, {
        type: 'npc',
        id: 'npc_mentor',
        title: 'Maestro Incubador Aldrin',
        subtitle: 'Consejos sobre temperaturas compatibles y mutaciones.',
        actionLabel: 'Hablar con Aldrin',
      });
      checkPoi(VILLAGE_LAYOUT.npcs.merchant.x, VILLAGE_LAYOUT.npcs.merchant.z, 1.45, {
        type: 'npc',
        id: 'npc_merchant',
        title: 'Mercader Lyra',
        subtitle: 'Consejos sobre soluciones elementales y preparación.',
        actionLabel: 'Hablar con Lyra',
      });
      checkPoi(VILLAGE_LAYOUT.npcs.arena.x, VILLAGE_LAYOUT.npcs.arena.z, 1.45, {
        type: 'npc',
        id: 'npc_arena',
        title: 'Capitán Bramble',
        subtitle: state.arenaWins >= 1 ? 'Estrategia para la revancha de campeón.' : 'Reglas y tácticas de la Arena.',
        actionLabel: 'Hablar con Bramble',
      });

      for (const wn of wildEnemyNodes) {
        if (state.defeatedEnemies.includes(wn.data.encounterId)) continue;
        checkPoi(wn.data.x, wn.data.z, 2.2, {
          type: 'wildEnemy',
          id: wn.data.id,
          title: `${wn.data.name} (Nv.${wn.data.level})`,
          subtitle: 'Monstruo salvaje en patrulla. Inicia un combate táctico en rejilla.',
          actionLabel: 'Combatir',
        });
      }

      const nextPoi = closestPoi as WorldPoi | null;
      if (state.nearbyPoi?.id !== nextPoi?.id || state.nearbyPoi?.title !== nextPoi?.title) {
        state = { ...state, nearbyPoi: nextPoi };
        ui.sync(state);
      }
    }

    renderOnce(dt);

    if (now - lastHudPush > 250 && (state.screen === 'playing' || state.screen === 'paused')) {
      lastHudPush = now;
      ui.sync(state);
      if (state.activeModal === 'devtools') {
        ui.updateDevToolsStats({
          fps: state.fps,
          frameMs: state.frameMs,
          calls: pipeline.lastWorldCalls,
          triangles: pipeline.lastWorldTriangles,
          internalWidth: pipeline.internalWidth,
          internalHeight: pipeline.internalHeight,
          softwareGl: pipeline.isSoftwareGl,
        });
      }
    }

    if (pipeline.isSoftwareGl) {
      frameId = pipeline.afterDraw(() => tick(performance.now()));
    } else {
      frameId = window.setTimeout(() => requestAnimationFrame(tick), 24);
    }
  };

  tick(performance.now());

  return () => {
    disposed = true;
    disposeAudio();
    window.cancelAnimationFrame(frameId);
    window.clearTimeout(frameId);
    ro.disconnect();
    input.dispose();
    ui.dispose();
    combatScene.dispose();
    incubatorStage.dispose();
    for (const f of followerMap.values()) f.creature.dispose();
    followerMap.clear();
    for (const wn of wildEnemyNodes) wn.creature.dispose();
    followerShadowGeo.dispose();
    followerShadowMat.dispose();
    disposeObject3D(worldScene);
    worldScene.clear();
    charSheet.texture.dispose();
    for (const nv of npcVisuals) nv.texture.dispose();
    for (const texture of temporaryLpcTextures) texture.dispose();
    genTex.toonGradient.dispose();
    for (const tex of Object.values(genTex.textures)) {
      tex?.dispose();
    }
    pipeline.dispose();
    shell.remove();
  };
}
