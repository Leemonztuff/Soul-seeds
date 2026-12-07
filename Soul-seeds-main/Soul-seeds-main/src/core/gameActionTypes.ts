import type { MonsterSeedGameState } from './GameState';
import type { CombatEncounterConfig, TacticalOrder } from '../combat/types';
import type { TrainingFocus } from '../progression/TrainingSystem';
import type { QualityLevel } from './SaveManager';
import type { WorldPoi } from './GameState';
import type { DevToolsSettings } from '../ui/DevToolsUI';

/**
 * Tipos de acción discriminados para el reducer centralizado del juego.
 *
 * Cada acción describe una intención del jugador o del sistema. El reducer
 * es la única fuente de verdad para las transiciones de estado. No hay
 * referencias a Three.js ni a DOM aquí: es lógica pura de dominio.
 */

// Pantalla y modales
export type GameActionSetScreen = {
  type: 'GAME/SET_SCREEN';
  payload: { screen: MonsterSeedGameState['screen'] };
};

export type GameActionSetModal = {
  type: 'GAME/SET_MODAL';
  payload: { modal: MonsterSeedGameState['activeModal'] };
};

export type GameActionSetDialogue = {
  type: 'GAME/SET_DIALOGUE';
  payload: { dialogue: string | null };
};

export type GameActionSetDialogModal = {
  type: 'GAME/SET_DIALOG_MODAL';
  payload: { dialogModal: { speaker: string; text: string } | null };
};

export type GameActionSetNearbyPoi = {
  type: 'GAME/SET_NEARBY_POI';
  payload: { poi: WorldPoi | null };
};

// Mundo: recogida de objetos
export type GameActionCollectPickup = {
  type: 'GAME/COLLECT_PICKUP';
  payload: { kind: 'seed' | 'solution'; itemId: string; name: string };
};

// Incubación
export type GameActionIncubate = {
  type: 'GAME/INCUBATE';
  payload: {
    seedId: string;
    temperature: number;
    solutionIds: readonly string[];
    customName?: string;
  };
};

// Monstruos y equipo
export type GameActionRenameMonster = {
  type: 'GAME/RENAME_MONSTER';
  payload: { monsterId: string; newName: string };
};

export type GameActionToggleSquad = {
  type: 'GAME/TOGGLE_SQUAD';
  payload: { monsterId: string };
};

export type GameActionReleaseMonster = {
  type: 'GAME/RELEASE_MONSTER';
  payload: { monsterId: string };
};

export type GameActionTrainStat = {
  type: 'GAME/TRAIN_STAT';
  payload: { monsterId: string; focus: TrainingFocus };
};

export type GameActionUnlockSkill = {
  type: 'GAME/UNLOCK_SKILL';
  payload: { monsterId: string };
};

export type GameActionUpgradeCompetency = {
  type: 'GAME/UPGRADE_COMPETENCY';
  payload: { monsterId: string; skillId: string };
};

// Tienda e inventario
export type GameActionBuy = {
  type: 'GAME/BUY';
  payload: { entryId: string };
};

export type GameActionSell = {
  type: 'GAME/SELL';
  payload: { category: 'item' | 'seed' | 'solution'; id: string };
};

export type GameActionUseItem = {
  type: 'GAME/USE_ITEM';
  payload: { itemId: string; monsterId?: string };
};

// Combate
export type GameActionBeginEncounter = {
  type: 'GAME/BEGIN_ENCOUNTER';
  payload: { encounter: CombatEncounterConfig };
};

export type GameActionCombatSetMode = {
  type: 'GAME/COMBAT_SET_MODE';
  payload: { mode: MonsterSeedGameState['combatUiMode'] };
};

export type GameActionCombatSelectSummon = {
  type: 'GAME/COMBAT_SELECT_SUMMON';
  payload: { monsterId: string };
};

export type GameActionCombatSelectItem = {
  type: 'GAME/COMBAT_SELECT_ITEM';
  payload: { itemId: string };
};

export type GameActionCombatGiveOrder = {
  type: 'GAME/COMBAT_GIVE_ORDER';
  payload: { order: TacticalOrder };
};

export type GameActionCombatTileAction = {
  type: 'GAME/COMBAT_TILE_ACTION';
  payload: { gx: number; gz: number };
};

export type GameActionCombatEndTurn = {
  type: 'GAME/COMBAT_END_TURN';
};

export type GameActionCombatFinalize = {
  type: 'GAME/COMBAT_FINALIZE';
};

export type GameActionCombatAiStep = {
  type: 'GAME/COMBAT_AI_STEP';
};

export type GameActionMoveCombatCursor = {
  type: 'GAME/MOVE_COMBAT_CURSOR';
  payload: { dx: number; dz: number; width: number; height: number };
};

// Movimiento del jugador en el mundo
export type GameActionSetPlayerTarget = {
  type: 'GAME/SET_PLAYER_TARGET';
  payload: { x: number; z: number };
};

export type GameActionSetPlayerPosition = {
  type: 'GAME/SET_PLAYER_POSITION';
  payload: { x: number; z: number };
};

// Configuración y sistema
export type GameActionTogglePause = {
  type: 'GAME/TOGGLE_PAUSE';
};

export type GameActionTogglePermadeath = {
  type: 'GAME/TOGGLE_PERMADEATH';
};

export type GameActionSetQuality = {
  type: 'GAME/SET_QUALITY';
  payload: { q: QualityLevel };
};

export type GameActionToggleSound = {
  type: 'GAME/TOGGLE_SOUND';
};

export type GameActionNewGame = {
  type: 'GAME/NEW_GAME';
  payload?: { seed?: number };
};

export type GameActionLoadGame = {
  type: 'GAME/LOAD_GAME';
};

export type GameActionSaveGame = {
  type: 'GAME/SAVE_GAME';
};

export type GameActionTick = {
  type: 'GAME/TICK';
  payload: { dt: number };
};

export type GameActionSetFps = {
  type: 'GAME/SET_FPS';
  payload: { fps: number; frameMs: number };
};

export type GameActionDevToolsChange = {
  type: 'GAME/DEV_TOOLS_CHANGE';
  payload: Partial<DevToolsSettings>;
};

export type GameActionDevToolsReset = {
  type: 'GAME/DEV_TOOLS_RESET';
};

// Unión de todas las acciones
export type GameAction =
  | GameActionSetScreen
  | GameActionSetModal
  | GameActionSetDialogue
  | GameActionSetDialogModal
  | GameActionSetNearbyPoi
  | GameActionCollectPickup
  | GameActionIncubate
  | GameActionRenameMonster
  | GameActionToggleSquad
  | GameActionReleaseMonster
  | GameActionTrainStat
  | GameActionUnlockSkill
  | GameActionUpgradeCompetency
  | GameActionBuy
  | GameActionSell
  | GameActionUseItem
  | GameActionBeginEncounter
  | GameActionCombatSetMode
  | GameActionCombatSelectSummon
  | GameActionCombatSelectItem
  | GameActionCombatGiveOrder
  | GameActionCombatTileAction
  | GameActionCombatEndTurn
  | GameActionCombatFinalize
  | GameActionCombatAiStep
  | GameActionMoveCombatCursor
  | GameActionSetPlayerTarget
  | GameActionSetPlayerPosition
  | GameActionTogglePause
  | GameActionTogglePermadeath
  | GameActionSetQuality
  | GameActionToggleSound
  | GameActionNewGame
  | GameActionLoadGame
  | GameActionSaveGame
  | GameActionTick
  | GameActionSetFps
  | GameActionDevToolsChange
  | GameActionDevToolsReset;

export type GameActionType = GameAction['type'];
