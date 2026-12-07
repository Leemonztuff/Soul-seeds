import type { MonsterSeedGameState } from './GameState';
import type { GameAction } from './gameActionTypes';
import type { SaveDataV2, QualityLevel } from './SaveManager';
import type { TrainingFocus } from '../progression/TrainingSystem';
import type {
  CombatEncounterConfig,
  TacticalOrder,
} from '../combat/types';
import type { TerrainData } from '../gen/terrain';
import type { WorldPoi } from './GameState';
import type { DevToolsSettings } from '../ui/DevToolsUI';

import { createNewGameState } from './GameState';
import { gameReducer } from './gameReducer';
import { loadGameFromStorage, saveGameToStorage } from './SaveManager';
import {
  exportStateToSaveData,
  hydrateStateFromSaveData,
} from './GameState';
import { determineZoneFromCoords } from '../progression/QuestSystem';
import {
  VILLAGE_LAYOUT,
  isBlockedByVillageStructure,
} from '../game/villageLayout';

/**
 * GameEngine — motor de juego puro, sin referencias a Three.js, DOM o canvas.
 *
 * Expone el estado del juego, acepta acciones tipadas y notifica a los
 * suscriptores (UI, render) cada vez que el estado cambia. Es la única
 * fuente de verdad para las transiciones de estado.
 *
 * La capa de presentación (MonsterSeedApp, MainUI, etc.) nunca modifica el
 * estado directamente: solo lee del engine y despacha acciones.
 */
export class GameEngine {
  private state: MonsterSeedGameState;
  private subscribers: Set<(state: MonsterSeedGameState) => void> = new Set();

  constructor(initialState?: MonsterSeedGameState) {
    this.state = initialState ?? createNewGameState(101);
  }

  /** Devuelve el estado actual del juego (inmutable para el llamador). */
  getState(): MonsterSeedGameState {
    return this.state;
  }

  /** Se suscribe a cambios de estado. Devuelve una función para cancelar la suscripción. */
  subscribe(listener: (state: MonsterSeedGameState) => void): () => void {
    this.subscribers.add(listener);
    return () => {
      this.subscribers.delete(listener);
    };
  }

  /** Despacha una acción tipada y notifica a los suscriptores. */
  dispatch(action: GameAction): MonsterSeedGameState {
    this.state = gameReducer(this.state, action);
    this.subscribers.forEach((listener) => listener(this.state));
    return this.state;
  }

  // ========================================================================
  // Acciones de conveniencia (opcionales, para mejorar la legibilidad del
  // código de presentación sin exponer la estructura interna de GameAction)
  // ========================================================================

  setScreen(screen: MonsterSeedGameState['screen']): void {
    this.dispatch({ type: 'GAME/SET_SCREEN', payload: { screen } });
  }

  setModal(modal: MonsterSeedGameState['activeModal']): void {
    this.dispatch({ type: 'GAME/SET_MODAL', payload: { modal } });
  }

  setDialogue(dialogue: string | null): void {
    this.dispatch({ type: 'GAME/SET_DIALOGUE', payload: { dialogue } });
  }

  setDialogModal(dialogModal: { speaker: string; text: string } | null): void {
    this.dispatch({ type: 'GAME/SET_DIALOG_MODAL', payload: { dialogModal } });
  }

  setNearbyPoi(poi: WorldPoi | null): void {
    this.dispatch({ type: 'GAME/SET_NEARBY_POI', payload: { poi } });
  }

  collectPickup(kind: 'seed' | 'solution', itemId: string, name: string): void {
    this.dispatch({ type: 'GAME/COLLECT_PICKUP', payload: { kind, itemId, name } });
  }

  incubate(
    seedId: string,
    temperature: number,
    solutionIds: readonly string[],
    customName?: string,
  ): void {
    this.dispatch({
      type: 'GAME/INCUBATE',
      payload: { seedId, temperature, solutionIds, customName },
    });
  }

  renameMonster(monsterId: string, newName: string): void {
    this.dispatch({ type: 'GAME/RENAME_MONSTER', payload: { monsterId, newName } });
  }

  toggleSquad(monsterId: string): void {
    this.dispatch({ type: 'GAME/TOGGLE_SQUAD', payload: { monsterId } });
  }

  releaseMonster(monsterId: string): void {
    this.dispatch({ type: 'GAME/RELEASE_MONSTER', payload: { monsterId } });
  }

  trainStat(monsterId: string, focus: TrainingFocus): void {
    this.dispatch({ type: 'GAME/TRAIN_STAT', payload: { monsterId, focus } });
  }

  unlockSkill(monsterId: string): void {
    this.dispatch({ type: 'GAME/UNLOCK_SKILL', payload: { monsterId } });
  }

  upgradeCompetency(monsterId: string, skillId: string): void {
    this.dispatch({ type: 'GAME/UPGRADE_COMPETENCY', payload: { monsterId, skillId } });
  }

  buy(entryId: string): void {
    this.dispatch({ type: 'GAME/BUY', payload: { entryId } });
  }

  sell(category: 'item' | 'seed' | 'solution', id: string): void {
    this.dispatch({ type: 'GAME/SELL', payload: { category, id } });
  }

  useItem(itemId: string, monsterId?: string): void {
    this.dispatch({ type: 'GAME/USE_ITEM', payload: { itemId, monsterId } });
  }

  beginEncounter(encounter: CombatEncounterConfig): void {
    this.dispatch({ type: 'GAME/BEGIN_ENCOUNTER', payload: { encounter } });
  }

  setCombatMode(mode: MonsterSeedGameState['combatUiMode']): void {
    this.dispatch({ type: 'GAME/COMBAT_SET_MODE', payload: { mode } });
  }

  selectSummonMonster(monsterId: string): void {
    this.dispatch({ type: 'GAME/COMBAT_SELECT_SUMMON', payload: { monsterId } });
  }

  selectItem(itemId: string): void {
    this.dispatch({ type: 'GAME/COMBAT_SELECT_ITEM', payload: { itemId } });
  }

  giveCombatOrder(order: TacticalOrder): void {
    this.dispatch({ type: 'GAME/COMBAT_GIVE_ORDER', payload: { order } });
  }

  combatTileAction(gx: number, gz: number): void {
    this.dispatch({ type: 'GAME/COMBAT_TILE_ACTION', payload: { gx, gz } });
  }

  endCombatTurn(): void {
    this.dispatch({ type: 'GAME/COMBAT_END_TURN' });
  }

  finalizeCombat(): void {
    this.dispatch({ type: 'GAME/COMBAT_FINALIZE' });
  }

  moveCombatCursor(dx: number, dz: number, width: number, height: number): void {
    this.dispatch({
      type: 'GAME/MOVE_COMBAT_CURSOR',
      payload: { dx, dz, width, height },
    });
  }

  setPlayerTarget(x: number, z: number): void {
    this.dispatch({ type: 'GAME/SET_PLAYER_TARGET', payload: { x, z } });
  }

  setPlayerPosition(x: number, z: number): void {
    this.dispatch({ type: 'GAME/SET_PLAYER_POSITION', payload: { x, z } });
  }

  togglePause(): void {
    this.dispatch({ type: 'GAME/TOGGLE_PAUSE' });
  }

  togglePermadeath(): void {
    this.dispatch({ type: 'GAME/TOGGLE_PERMADEATH' });
  }

  setQuality(q: QualityLevel): void {
    this.dispatch({ type: 'GAME/SET_QUALITY', payload: { q } });
  }

  toggleSound(): void {
    this.dispatch({ type: 'GAME/TOGGLE_SOUND' });
  }

  newGame(seed?: number): void {
    this.dispatch({ type: 'GAME/NEW_GAME', payload: { seed } });
  }

  loadGame(): void {
    this.dispatch({ type: 'GAME/LOAD_GAME' });
  }

  saveGame(): void {
    this.dispatch({ type: 'GAME/SAVE_GAME' });
  }

  setFps(fps: number, frameMs: number): void {
    this.dispatch({ type: 'GAME/SET_FPS', payload: { fps, frameMs } });
  }

  devToolsChange(patch: Partial<DevToolsSettings>): void {
    this.dispatch({ type: 'GAME/DEV_TOOLS_CHANGE', payload: patch });
  }

  devToolsReset(): void {
    this.dispatch({ type: 'GAME/DEV_TOOLS_RESET' });
  }

  // ========================================================================
  // Persistencia directa (útil para guardar/cargar sin pasar por acciones)
  // ========================================================================

  exportSave(): SaveDataV2 | null {
    return exportStateToSaveData(this.state);
  }

  hasSavedGame(): boolean {
    try {
      if (typeof localStorage === 'undefined') return false;
      return localStorage.getItem('monster_seed_reborn_save_v1') !== null;
    } catch {
      return false;
    }
  }
}

// ========================================================================
// Funciones puras para la capa de presentación
// ========================================================================
//
// Estas funciones no modifican el estado. La capa de render las usa para
// calcular qué hacer basándose en el estado actual, y luego despacha las
// acciones correspondientes a través del GameEngine.
// ========================================================================

/**
 * Calcula el punto de destino del jugador tras un intento de movimiento,
 * respetando los límites transitables del mundo. Devuelve null si el
 * movimiento está bloqueado por una puerta de zona cerrada.
 *
 * Retorna { x, z, blockedByZoneGate?: true }.
 */
export function computePlayerMovement(
  state: MonsterSeedGameState,
  terrain: TerrainData,
  currentX: number,
  currentZ: number,
  moveX: number,
  moveZ: number,
  speed: number,
  dt: number,
  bridgeDeckHeightAt: (wx: number, wz: number) => number | null,
  sendaGateX: number,
): { x: number; z: number; blockedByZoneGate?: boolean } | null {
  const nx = currentX + moveX * speed * dt;
  const nz = currentZ + moveZ * speed * dt;

  const canWalkAt = (x: number, z: number): boolean => {
    if (terrain.isOcean(x, z)) return false;
    if (x > sendaGateX && !state.unlockedZones.includes('senda_bosque')) return false;
    if (terrain.isRiver(x, z) && bridgeDeckHeightAt(x, z) === null) return false;
    if (isBlockedByVillageStructure(x, z)) return false;
    return true;
  };

  if (canWalkAt(nx, nz)) {
    return {
      x: Math.max(-32, Math.min(32, nx)),
      z: Math.max(-18, Math.min(52, nz)),
    };
  }

  if (nx > sendaGateX && !state.unlockedZones.includes('senda_bosque')) {
    return { x: currentX, z: currentZ, blockedByZoneGate: true };
  }

  return null;
}

/**
 * Encuentra el POI más cercano al jugador dentro de un radio dado.
 * Devuelve el POI y su distancia, o null si no hay ninguno cercano.
 */
export function findNearbyPoi(
  state: MonsterSeedGameState,
  playerX: number,
  playerZ: number,
  arenaWins: number,
  incubatorPos: { x: number; z: number },
  shopPos: { x: number; z: number },
  arenaPos: { x: number; z: number },
  trainingPos: { x: number; z: number },
  npcs: {
    mentor: { x: number; z: number };
    merchant: { x: number; z: number };
    arena: { x: number; z: number };
  },
  wildEnemies: Array<{
    id: string;
    name: string;
    level: number;
    x: number;
    z: number;
    encounterId: string;
  }>,
): { poi: WorldPoi; dist: number } | null {
  let closest: WorldPoi | null = null;
  let closestDist = Infinity;

  const checkPoi = (px: number, pz: number, radius: number, poi: WorldPoi) => {
    const d = Math.hypot(playerX - px, playerZ - pz);
    if (d < radius && d < closestDist) {
      closestDist = d;
      closest = poi;
    }
  };

  checkPoi(incubatorPos.x, incubatorPos.z, 2.5, {
    type: 'incubator',
    id: 'incubator',
    title: 'Incubadora de Semillas',
    subtitle: 'Combina semilla, temperatura (1-9) y soluciones para gestar un monstruo.',
    actionLabel: 'Abrir Incubadora',
  });
  checkPoi(shopPos.x, shopPos.z, 2.4, {
    type: 'shop',
    id: 'shop',
    title: 'Tienda de Mercader Lyra',
    subtitle: 'Compra o vende objetos curativos, semillas y soluciones químicas.',
    actionLabel: 'Abrir Tienda',
  });
  checkPoi(arenaPos.x, arenaPos.z, 2.2, {
    type: 'arena',
    id: 'arena',
    title: arenaWins >= 1 ? 'Arena Táctica · Revancha de Campeón' : 'Arena Táctica · Capitán Bramble',
    subtitle:
      arenaWins >= 1
        ? 'Desafío de Nivel 2 (Espino Campeón y trío táctico · 110 oro).'
        : 'Gana aquí para desbloquear la Senda del Bosque al este del puente.',
    actionLabel: arenaWins >= 1 ? 'Iniciar Revancha en Arena' : 'Iniciar Combate en Arena',
  });
  checkPoi(trainingPos.x, trainingPos.z, 2.3, {
    type: 'npc',
    id: 'npc_trainer',
    title: 'Círculo de Entrenamiento',
    subtitle: 'Gestiona tu equipo activo (máx. 3), entrena atributos y desbloquea técnicas.',
    actionLabel: 'Abrir Plantel y Entrenar',
  });
  checkPoi(npcs.mentor.x, npcs.mentor.z, 1.9, {
    type: 'npc',
    id: 'npc_mentor',
    title: 'Maestro Incubador Aldrin',
    subtitle: 'Consejos sobre temperaturas compatibles y mutaciones.',
    actionLabel: 'Hablar con Aldrin',
  });
  checkPoi(npcs.merchant.x, npcs.merchant.z, 1.45, {
    type: 'npc',
    id: 'npc_merchant',
    title: 'Mercader Lyra',
    subtitle: 'Consejos sobre soluciones elementales y preparación.',
    actionLabel: 'Hablar con Lyra',
  });
  checkPoi(npcs.arena.x, npcs.arena.z, 1.45, {
    type: 'npc',
    id: 'npc_arena',
    title: 'Capitán Bramble',
    subtitle: arenaWins >= 1 ? 'Estrategia para la revancha de campeón.' : 'Reglas y tácticas de la Arena.',
    actionLabel: 'Hablar con Bramble',
  });

  for (const w of wildEnemies) {
    if (state.defeatedEnemies.includes(w.encounterId)) continue;
    checkPoi(w.x, w.z, 2.2, {
      type: 'wildEnemy',
      id: w.id,
      title: `${w.name} (Nv.${w.level})`,
      subtitle: 'Monstruo salvaje en patrulla. Inicia un combate táctico en rejilla.',
      actionLabel: 'Combatir',
    });
  }

  return closest ? { poi: closest, dist: closestDist } : null;
}
