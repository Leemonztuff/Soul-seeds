import type { MonsterSeedGameState } from './GameState';
import type { GameAction } from './gameActionTypes';
import {
  checkAndCompleteQuests,
  collectWorldPickup,
  incubateNewMonster,
  renameMonster,
  toggleMonsterSquad,
  releaseMonster,
  applyTrainingAction,
  buyFromShop,
  sellToShop,
  useWorldItem,
  beginEncounter,
  moveCombatCursor as moveCombatCursorUtil,
  stepCombatAiIfNeeded,
  performCombatTileAction,
  performCombatOrder,
  endSummonerTurn,
  finalizeCombatOutcome,
} from './GameActions';
import { loadGameFromStorage, saveGameToStorage, type SaveDataV2 } from './SaveManager';
import {
  createNewGameState,
  exportStateToSaveData,
  hydrateStateFromSaveData,
} from './GameState';
import type { DevToolsSettings } from '../ui/DevToolsUI';

/**
 * Reducer centralizado del juego.
 *
 * Es la única función que transforma el estado del juego. Recibe el estado
 * actual y una acción tipada, y devuelve el siguiente estado. No tiene
 * referencias a Three.js, DOM, canvas ni render: es lógica pura de dominio.
 *
 * Las funciones de GameActions.ts se reutilizan directamente; este reducer
 * las orquesta y añade las acciones de presentación (movimiento del jugador,
 * POIs, diálogo, tick de frame, configuración, devtools) que antes vivían
 * mezcladas en MonsterSeedApp.ts.
 */

export function gameReducer(
  state: MonsterSeedGameState,
  action: GameAction,
): MonsterSeedGameState {
  switch (action.type) {
    // --- Pantalla y modales ---

    case 'GAME/SET_SCREEN':
      return { ...state, screen: action.payload.screen };

    case 'GAME/SET_MODAL':
      return {
        ...state,
        activeModal: action.payload.modal,
        screen:
          state.screen === 'paused' && action.payload.modal === 'none'
            ? 'playing'
            : state.screen,
      };

    case 'GAME/SET_DIALOGUE':
      return { ...state, dialogue: action.payload.dialogue };

    case 'GAME/SET_DIALOG_MODAL':
      return { ...state, dialogModal: action.payload.dialogModal };

    case 'GAME/SET_NEARBY_POI':
      return { ...state, nearbyPoi: action.payload.poi };

    // --- Mundo: recogida ---

    case 'GAME/COLLECT_PICKUP':
      return collectWorldPickup(
        state,
        action.payload.kind,
        action.payload.itemId,
        action.payload.name,
      );

    // --- Incubación ---

    case 'GAME/INCUBATE': {
      const res = incubateNewMonster(
        state,
        action.payload.seedId,
        action.payload.temperature,
        action.payload.solutionIds,
        action.payload.customName,
      );
      return res.state;
    }

    // --- Monstruos y equipo ---

    case 'GAME/RENAME_MONSTER':
      return renameMonster(state, action.payload.monsterId, action.payload.newName);

    case 'GAME/TOGGLE_SQUAD':
      return toggleMonsterSquad(state, action.payload.monsterId);

    case 'GAME/RELEASE_MONSTER':
      return releaseMonster(state, action.payload.monsterId);

    case 'GAME/TRAIN_STAT':
      return applyTrainingAction(state, action.payload.monsterId, {
        kind: 'stat',
        focus: action.payload.focus,
      });

    case 'GAME/UNLOCK_SKILL':
      return applyTrainingAction(state, action.payload.monsterId, {
        kind: 'unlock_skill',
      });

    case 'GAME/UPGRADE_COMPETENCY':
      return applyTrainingAction(state, action.payload.monsterId, {
        kind: 'upgrade_skill',
        skillId: action.payload.skillId,
      });

    // --- Tienda e inventario ---

    case 'GAME/BUY':
      return buyFromShop(state, action.payload.entryId);

    case 'GAME/SELL':
      return sellToShop(state, action.payload.category, action.payload.id);

    case 'GAME/USE_ITEM':
      return useWorldItem(state, action.payload.itemId, action.payload.monsterId);

    // --- Combate ---

    case 'GAME/BEGIN_ENCOUNTER':
      return beginEncounter(state, action.payload.encounter);

    case 'GAME/COMBAT_SET_MODE':
      return { ...state, combatUiMode: action.payload.mode };

    case 'GAME/COMBAT_SELECT_SUMMON':
      return {
        ...state,
        selectedSummonMonsterId: action.payload.monsterId,
        combatUiMode: 'summon',
      };

    case 'GAME/COMBAT_SELECT_ITEM':
      return {
        ...state,
        selectedItemId: action.payload.itemId,
        combatUiMode: 'item',
      };

    case 'GAME/COMBAT_GIVE_ORDER':
      return performCombatOrder(state, action.payload.order);

    case 'GAME/COMBAT_TILE_ACTION':
      return performCombatTileAction(state, action.payload.gx, action.payload.gz);

    case 'GAME/COMBAT_END_TURN':
      return endSummonerTurn(state);

    case 'GAME/COMBAT_FINALIZE':
      return finalizeCombatOutcome(state);

    case 'GAME/COMBAT_AI_STEP': {
      const next = stepCombatAiIfNeeded(state);
      if (next !== state) return next;
      return state;
    }

    case 'GAME/MOVE_COMBAT_CURSOR': {
      const cs = state.combatState;
      if (!cs || cs.isOver) return state;
      const next = moveCombatCursorUtil(
        state.combatCursor,
        action.payload.dx,
        action.payload.dz,
        action.payload.width,
        action.payload.height,
      );
      if (next.gx !== state.combatCursor.gx || next.gz !== state.combatCursor.gz) {
        return { ...state, combatCursor: next };
      }
      return state;
    }

    // --- Movimiento del jugador en el mundo ---

    case 'GAME/SET_PLAYER_TARGET':
      return {
        ...state,
        playerPos: { ...state.playerPos, x: action.payload.x, z: action.payload.z },
      };

    case 'GAME/SET_PLAYER_POSITION':
      return {
        ...state,
        playerPos: { x: action.payload.x, z: action.payload.z },
      };

    // --- Configuración y sistema ---

    case 'GAME/TOGGLE_PAUSE':
      if (state.screen === 'playing') {
        return { ...state, screen: 'paused', activeModal: 'settings' };
      }
      if (state.screen === 'paused') {
        return { ...state, screen: 'playing', activeModal: 'none' };
      }
      return state;

    case 'GAME/TOGGLE_PERMADEATH':
      return { ...state, permadeathEnabled: !state.permadeathEnabled };

    case 'GAME/SET_QUALITY':
      return { ...state, qualityLevel: action.payload.q };

    case 'GAME/TOGGLE_SOUND':
      return { ...state, soundEnabled: !state.soundEnabled };

    case 'GAME/NEW_GAME':
      return {
        ...createNewGameState(action.payload?.seed ?? 101),
        screen: 'playing',
        dialogue: '¡Bienvenido a Monster Seed: Reborn! Explora el pueblo o abre la Incubadora.',
      };

    case 'GAME/LOAD_GAME': {
      const saved = loadGameFromStorage();
      if (!saved) return state;
      return {
        ...hydrateStateFromSaveData(saved),
        screen: 'playing',
      };
    }

    case 'GAME/SAVE_GAME': {
      const ok = saveGameToStorage(exportStateToSaveData(state));
      return {
        ...state,
        dialogue: ok
          ? 'Partida guardada correctamente en este navegador.'
          : 'No se pudo guardar la partida.',
      };
    }

    case 'GAME/TICK':
      // El reducer no modifica el estado por el mero paso del tiempo;
      // el tick se usa principalmente para efectos de render. Se conserva
      // por compatibilidad y para futuros sistemas de tiempo basados en estado.
      return state;

    case 'GAME/SET_FPS':
      return { ...state, fps: action.payload.fps, frameMs: action.payload.frameMs };

    // --- DevTools ---

    case 'GAME/DEV_TOOLS_CHANGE':
      return { ...state, ...action.payload };

    case 'GAME/DEV_TOOLS_RESET':
      return { ...state };

    default:
      return state;
  }
}
