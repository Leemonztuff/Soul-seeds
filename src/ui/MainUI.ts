import type { TouchCircleVisual } from '../game/input';
import type { CombatUiMode, ModalKind, MonsterSeedGameState } from '../core/GameState';
import type { QualityLevel } from '../core/SaveManager';
import type { TacticalOrder } from '../combat/types';
import { generateHudPixelArt } from '../gen/hudArt';
import type { ProceduralIconName } from '../gen/props';
import { getZoneDisplayName } from '../progression/QuestSystem';
import type { TrainingFocus } from '../progression/TrainingSystem';
import { createCombatUI } from './CombatUI';
import { createIncubatorUI, type IncubatorUiController } from './IncubatorUI';
import { createMonsterMenuUI } from './MonsterMenuUI';
import { createShopAndInventoryUI } from './ShopAndInventoryUI';
import {
  createDevToolsUI,
  type DevToolsCallbacks,
  type DevToolsSettings,
  type DevToolsStats,
} from './DevToolsUI';
import { createBar, createBtn, createMonsterSeedLogoSvg, el } from './uiHelpers';

export interface MainUiCallbacks {
  onNewGame: () => void;
  onContinueGame: () => void;
  onSaveGame: () => void;
  onLoadGame: () => void;
  onOpenModal: (modal: ModalKind) => void;
  onTogglePause: () => void;
  onTogglePermadeath: () => void;
  onSetQuality: (q: QualityLevel) => void;
  onToggleSound: () => void;
  getDevToolsSettings: () => DevToolsSettings;
  onDevToolsChange: (patch: Partial<DevToolsSettings>) => void;
  onDevToolsReset: () => void;
  onInteractPoi: () => void;
  onIncubate: (seedId: string, temperature: number, solutionIds: string[], customName?: string) => {
    hatchedMonsterId: string | null;
    mutated: boolean;
    error?: string;
  };
  onRenameMonster: (monsterId: string, newName: string) => void;
  onToggleSquad: (monsterId: string) => void;
  onReleaseMonster: (monsterId: string) => void;
  onTrainStat: (monsterId: string, focus: TrainingFocus) => void;
  onUnlockSkill: (monsterId: string) => void;
  onUpgradeCompetency: (monsterId: string, skillId: string) => void;
  onBuy: (entryId: string) => void;
  onSell: (category: 'item' | 'seed' | 'solution', id: string) => void;
  onUseWorldItem: (itemId: string, monsterId?: string) => void;
  onCombatSetMode: (mode: CombatUiMode) => void;
  onCombatSelectSummonMonster: (monsterId: string) => void;
  onCombatSelectItem: (itemId: string) => void;
  onCombatGiveOrder: (order: TacticalOrder) => void;
  onCombatTileAction: (gx: number, gz: number) => void;
  onCombatEndTurn: () => void;
  onCombatFinalize: () => void;
}

export interface MainUiController {
  incubatorUi: IncubatorUiController;
  setLoadingProgress: (pct: number, label: string) => void;
  setHasSave: (hasSave: boolean) => void;
  sync: (state: MonsterSeedGameState, forceModalRebuild?: boolean) => void;
  updateTouchCircles: (circles: [TouchCircleVisual, TouchCircleVisual]) => void;
  updateDevToolsStats: (stats: DevToolsStats) => void;
  dispose: () => void;
}

export function createMainUI(
  frameEl: HTMLElement,
  icons: Record<ProceduralIconName, string>,
  hasInitialSave: boolean,
  callbacks: MainUiCallbacks,
): MainUiController {
  const hudArt = generateHudPixelArt();
  frameEl.style.setProperty('--fd-pill-9', `url("${hudArt.pill9SliceUrl}")`);
  frameEl.style.setProperty('--fd-panel-9', `url("${hudArt.panel9SliceUrl}")`);
  frameEl.style.setProperty('--fd-circle-9', `url("${hudArt.circleBtn9SliceUrl}")`);
  frameEl.style.setProperty('--fd-circle-active-9', `url("${hudArt.circleBtnActive9SliceUrl}")`);

  let hasSaveFlag = hasInitialSave;

  const root = el('div', 'absolute inset-0 pointer-events-none z-20 flex flex-col justify-between');
  root.classList.add('ms-ui-layer');
  root.dataset.ui = 'layer';
  frameEl.appendChild(root);

  // Touch rotation circles
  const touchLayer = el('div', 'absolute inset-0 pointer-events-none z-10');
  const tcEls = [0, 1].map(() => {
    const img = document.createElement('img');
    img.src = hudArt.touchCircleUrl;
    img.alt = '';
    img.width = 64;
    img.height = 64;
    img.className = 'pixelated absolute -translate-x-1/2 -translate-y-1/2 hidden pointer-events-none';
    touchLayer.appendChild(img);
    return img;
  });
  root.appendChild(touchLayer);

  // 1. Loading Screen
  const loadingEl = el(
    'div',
    'absolute inset-0 z-50 bg-[var(--c0)] flex flex-col items-center justify-center p-6 pointer-events-auto',
  );
  loadingEl.innerHTML = `
    <div class="mb-4">${createMonsterSeedLogoSvg(false)}</div>
    <div class="w-60 h-5 bg-[var(--c30)] border-2 border-[var(--c4)] p-0.5 overflow-hidden">
      <div id="ms-load-bar" class="h-full bg-[var(--c25)]" style="width: 15%"></div>
    </div>
    <div id="ms-load-txt" class="mt-2 text-xs text-[var(--c4)] tracking-wider">Preparando el claro e incubadora...</div>
  `;
  root.appendChild(loadingEl);
  const loadBar = loadingEl.querySelector('#ms-load-bar') as HTMLDivElement;
  const loadTxt = loadingEl.querySelector('#ms-load-txt') as HTMLDivElement;

  // 2. Title Screen
  const titleEl = el(
    'div',
    'absolute inset-0 z-40 flex flex-col items-center justify-center p-6 pointer-events-auto hidden',
  );
  titleEl.dataset.ui = 'title-screen';
  const titleCard = el('div', 'flex flex-col items-center gap-4');
  const logoWrap = el('div', 'flex flex-col items-center gap-1.5');
  logoWrap.innerHTML = `${createMonsterSeedLogoSvg(false)}`;
  logoWrap.appendChild(
    el('div', 'px-3 py-0.5 hud-pill text-xs font-bold tracking-wide', 'JRPG Táctico de Incubación y Combate'),
  );
  titleCard.appendChild(logoWrap);

  const titleActions = el('div', 'mt-4 flex flex-col items-center gap-2.5 w-60');
  const newGameBtn = createBtn(
    'Nueva Partida',
    'w-full py-2.5 bg-[var(--c24)] text-[var(--c4)] text-base font-bold border-2 border-[var(--c1)] cursor-pointer',
    callbacks.onNewGame,
  );
  const continueBtn = createBtn(
    'Continuar Partida',
    'w-full py-2 bg-[var(--c43)] text-[var(--c4)] text-sm font-bold border-2 border-[var(--c1)] cursor-pointer',
    callbacks.onContinueGame,
  );
  titleActions.append(newGameBtn, continueBtn);
  titleCard.appendChild(titleActions);

  const controlsHint = el(
    'div',
    'mt-6 px-3 py-1 bg-[var(--c0)] border-2 border-[var(--c1)] text-[11px] text-[var(--c4)] text-center',
    'WASD / Toca para explorar · F interactuar · Q/E o arrastra para rotar · Enter para iniciar',
  );
  titleEl.append(titleCard, controlsHint);
  root.appendChild(titleEl);

  // 3. Overworld HUD
  const hudWrap = el('div', 'relative w-full h-full flex flex-col justify-between p-2.5 md:p-3 pointer-events-none hidden');
  hudWrap.dataset.ui = 'world-hud';
  root.appendChild(hudWrap);

  const topRow = el('div', 'flex justify-between items-start gap-2 w-full');
  topRow.dataset.ui = 'world-top';
  hudWrap.appendChild(topRow);

  // Top-Left Summoner & Zone summary
  const topLeft = el('div', 'flex flex-col gap-1 items-start pointer-events-auto');
  topLeft.dataset.ui = 'world-status';
  const zonePill = el('div', 'hud-pill px-2.5 py-0.5 text-xs font-bold text-[var(--c15)]');
  const statsPill = el('div', 'hud-pill px-2.5 py-1 flex flex-col gap-1 min-w-[168px]');
  const statsHeader = el('div', 'flex items-center justify-between text-[11px] font-bold gap-2');
  const sumLvlEl = el('span', 'text-[var(--c24)]', 'Invocador Nv.1');
  const coinsEl = el('span', 'tabular-nums text-[var(--c15)]', '90 oro');
  statsHeader.append(sumLvlEl, coinsEl);
  const hpTrackWrap = el('div', 'flex items-center gap-1.5 text-[10px] tabular-nums');
  const hpText = el('span', 'w-14 shrink-0', 'PV 75/75');
  const hpBarHolder = el('div', 'flex-1');
  hpTrackWrap.append(hpText, hpBarHolder);
  const mpTrackWrap = el('div', 'flex items-center gap-1.5 text-[10px] tabular-nums');
  const mpText = el('span', 'w-14 shrink-0', 'PM 24/24');
  const mpBarHolder = el('div', 'flex-1');
  mpTrackWrap.append(mpText, mpBarHolder);
  statsPill.append(statsHeader, hpTrackWrap, mpTrackWrap);
  topLeft.append(zonePill, statsPill);
  topRow.appendChild(topLeft);

  // Top-Right quick system actions
  const topRight = el('div', 'flex items-center gap-1.5 pointer-events-auto');
  topRight.dataset.ui = 'world-tools';
  const questsBtn = createBtn(
    'Encargos',
    'hud-pill px-2.5 py-1 text-xs font-bold cursor-pointer',
    () => callbacks.onOpenModal('quests'),
  );
  const saveQuickBtn = createBtn(
    'Guardar',
    'hud-pill px-2.5 py-1 text-xs font-bold cursor-pointer',
    callbacks.onSaveGame,
  );
  const pauseBtn = document.createElement('button');
  pauseBtn.type = 'button';
  pauseBtn.setAttribute('aria-label', 'Pausa y Opciones');
  pauseBtn.className = 'hud-circle-btn w-9 h-9 flex items-center justify-center';
  const pauseImg = document.createElement('img');
  pauseImg.src = icons.pause;
  pauseImg.alt = 'Pausa';
  pauseImg.width = 16;
  pauseImg.height = 16;
  pauseImg.className = 'pixelated block';
  pauseBtn.appendChild(pauseImg);
  pauseBtn.addEventListener('click', callbacks.onTogglePause);
  topRight.append(questsBtn, saveQuickBtn, pauseBtn);
  topRow.appendChild(topRight);

  // Center Dialogue Toast + Contextual POI Card
  const midZone = el('div', 'flex flex-col items-center justify-end gap-2 my-auto pointer-events-none');
  midZone.dataset.ui = 'world-center';
  const dialogueBox = el(
    'div',
    'bg-[var(--c0)] text-[var(--c4)] border-2 border-[var(--c4)] px-3 py-1.5 text-xs font-bold max-w-[360px] text-center hidden',
  );
  const poiCard = el(
    'div',
    'pointer-events-auto hud-pill p-2.5 w-full max-w-[340px] flex flex-col gap-1.5 border-2 border-[var(--c24)] hidden',
  );
  midZone.append(dialogueBox, poiCard);
  hudWrap.appendChild(midZone);

  // Bottom Row: Active Squad Strip + Action Buttons
  const bottomRow = el('div', 'flex items-end justify-between gap-2 w-full');
  bottomRow.dataset.ui = 'world-bottom';
  const squadStrip = el('div', 'pointer-events-auto hud-pill px-2 py-1 flex items-center gap-1.5 max-w-[60%] overflow-x-auto');
  squadStrip.dataset.ui = 'world-squad';
  const actionButtons = el('div', 'pointer-events-auto flex flex-wrap justify-end gap-1.5');
  actionButtons.dataset.ui = 'world-actions';
  actionButtons.append(
    createBtn(
      'Monstruos',
      'px-2.5 py-1.5 bg-[var(--c24)] border-2 border-[var(--c1)] text-[var(--c4)] text-xs font-bold cursor-pointer',
      () => callbacks.onOpenModal('monsters'),
    ),
    createBtn(
      'Incubadora',
      'px-2.5 py-1.5 bg-[var(--c43)] border-2 border-[var(--c1)] text-[var(--c4)] text-xs font-bold cursor-pointer',
      () => callbacks.onOpenModal('incubator'),
    ),
    createBtn(
      'Tienda',
      'px-2.5 py-1.5 bg-[var(--c25)] border-2 border-[var(--c1)] text-[var(--c1)] text-xs font-bold cursor-pointer',
      () => callbacks.onOpenModal('shop'),
    ),
    createBtn(
      'Mochila',
      'px-2.5 py-1.5 bg-[var(--c55)] border-2 border-[var(--c1)] text-[var(--c15)] text-xs font-bold cursor-pointer',
      () => callbacks.onOpenModal('inventory'),
    ),
  );
  bottomRow.append(squadStrip, actionButtons);
  hudWrap.appendChild(bottomRow);

  // 4. Modal Host (also hosts side/bottom dock for Incubator so 3D chamber remains visible!)
  const modalBackdrop = el(
    'div',
    'absolute inset-0 z-40 flex items-center justify-center p-2 md:p-4 pointer-events-none hidden',
  );
  modalBackdrop.dataset.ui = 'modal-backdrop';
  root.appendChild(modalBackdrop);

  // 5. Combat UI Layer
  const combatHost = el('div', 'absolute inset-0 z-30 pointer-events-none hidden');
  combatHost.dataset.ui = 'combat-host';
  root.appendChild(combatHost);

  // Sub-controllers
  const incubatorUi = createIncubatorUI({
    onIncubate: callbacks.onIncubate,
    onRenameMonster: callbacks.onRenameMonster,
    onClose: () => callbacks.onOpenModal('none'),
  });

  const monsterMenuUi = createMonsterMenuUI({
    onToggleSquad: callbacks.onToggleSquad,
    onRename: callbacks.onRenameMonster,
    onRelease: callbacks.onReleaseMonster,
    onTrainStat: callbacks.onTrainStat,
    onUnlockSkill: callbacks.onUnlockSkill,
    onUpgradeCompetency: callbacks.onUpgradeCompetency,
    onClose: () => callbacks.onOpenModal('none'),
  });

  const shopInvUi = createShopAndInventoryUI({
    onBuy: callbacks.onBuy,
    onSell: callbacks.onSell,
    onUseWorldItem: callbacks.onUseWorldItem,
    onClose: () => callbacks.onOpenModal('none'),
  });

  const combatUi = createCombatUI({
    onSetMode: callbacks.onCombatSetMode,
    onSelectSummonMonster: callbacks.onCombatSelectSummonMonster,
    onSelectItem: callbacks.onCombatSelectItem,
    onGiveOrder: callbacks.onCombatGiveOrder,
    onTileAction: callbacks.onCombatTileAction,
    onEndTurn: callbacks.onCombatEndTurn,
    onFinalizeCombat: callbacks.onCombatFinalize,
  });
  const devToolsUi = createDevToolsUI();
  const devToolsCallbacks: DevToolsCallbacks = {
    onChange: callbacks.onDevToolsChange,
    onReset: callbacks.onDevToolsReset,
    onClose: () => callbacks.onOpenModal('none'),
    getSettings: callbacks.getDevToolsSettings,
  };

  const renderSystemModal = (state: MonsterSeedGameState) => {
    modalBackdrop.innerHTML = '';
    if (state.activeModal === 'dialog' && state.dialogModal) {
      modalBackdrop.className = 'absolute inset-0 z-40 flex items-end justify-center p-4 pointer-events-none';
      const box = el('div', 'pixel-panel w-full max-w-[460px] p-3 flex flex-col gap-2 pointer-events-auto');
      box.append(
        el('div', 'text-sm font-bold text-[var(--c24)]', state.dialogModal.speaker),
        el('div', 'text-xs text-[var(--c15)]', state.dialogModal.text),
        createBtn(
          'Entendido',
          'self-end px-3 py-1 bg-[var(--c24)] border-2 border-[var(--c1)] text-[var(--c4)] text-xs font-bold cursor-pointer',
          () => callbacks.onOpenModal('none'),
        ),
      );
      modalBackdrop.appendChild(box);
      return;
    }

    // Pause / Save / Settings modal
    modalBackdrop.className = 'absolute inset-0 z-40 flex items-center justify-center p-4 pointer-events-auto';
    const panel = el('div', 'pixel-panel w-full max-w-[380px] p-3.5 flex flex-col gap-2.5 text-xs font-bold');
    const head = el('div', 'flex items-center justify-between border-b border-[var(--c16)] pb-2');
    head.append(
      el('h2', 'text-base font-bold text-[var(--c15)]', 'Pausa y Ajustes'),
      createBtn(
        'Reanudar',
        'px-2.5 py-1 bg-[var(--c43)] border-2 border-[var(--c1)] text-[var(--c4)] text-xs font-bold cursor-pointer',
        callbacks.onTogglePause,
      ),
    );
    panel.appendChild(head);

    panel.append(
      createBtn(
        'Guardar Partida Ahora',
        'w-full py-2 bg-[var(--c24)] border-2 border-[var(--c1)] text-[var(--c4)] text-xs font-bold cursor-pointer',
        callbacks.onSaveGame,
      ),
      createBtn(
        'Cargar Partida Guardada',
        `w-full py-2 border-2 border-[var(--c1)] text-xs font-bold ${
          hasSaveFlag ? 'bg-[var(--c57)] text-[var(--c4)] cursor-pointer' : 'bg-[var(--c13)] text-[var(--c11)] cursor-not-allowed'
        }`,
        callbacks.onLoadGame,
        { disabled: !hasSaveFlag },
      ),
    );

    const optBox = el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-2.5 flex flex-col gap-2');
    // Permadeath toggle
    const pdRow = el('div', 'flex items-center justify-between');
    pdRow.append(
      el('span', '', 'Muerte definitiva en combate'),
      createBtn(
        state.permadeathEnabled ? 'ACTIVADA' : 'DESACTIVADA',
        `px-2 py-0.5 border border-[var(--c1)] text-[10px] font-bold cursor-pointer ${
          state.permadeathEnabled ? 'bg-[var(--c48)] text-[var(--c4)]' : 'bg-[var(--c43)] text-[var(--c4)]'
        }`,
        callbacks.onTogglePermadeath,
      ),
    );
    optBox.appendChild(pdRow);

    // Sound toggle
    const sndRow = el('div', 'flex items-center justify-between');
    sndRow.append(
      el('span', '', 'Efectos de sonido'),
      createBtn(
        state.soundEnabled ? 'ACTIVOS' : 'SILENCIO',
        `px-2 py-0.5 border border-[var(--c1)] text-[10px] font-bold cursor-pointer ${
          state.soundEnabled ? 'bg-[var(--c43)] text-[var(--c4)]' : 'bg-[var(--c30)] text-[var(--c4)]'
        }`,
        callbacks.onToggleSound,
      ),
    );
    optBox.appendChild(sndRow);

    // Quality selector
    const qRow = el('div', 'flex items-center justify-between gap-2');
    qRow.appendChild(el('span', '', 'Calidad gráfica'));
    const qBtns = el('div', 'flex gap-1');
    const qDefs: [QualityLevel, string][] = [
      ['low', 'Baja'],
      ['medium', 'Media'],
      ['high', 'Alta'],
    ];
    for (const [qVal, qLabel] of qDefs) {
      qBtns.appendChild(
        createBtn(
          qLabel,
          `px-2 py-0.5 border text-[10px] font-bold cursor-pointer ${
            state.qualityLevel === qVal
              ? 'bg-[var(--c24)] border-[var(--c1)] text-[var(--c4)]'
              : 'bg-[var(--c4)] border-[var(--c16)] text-[var(--c15)]'
          }`,
          () => callbacks.onSetQuality(qVal),
        ),
      );
    }
    qRow.appendChild(qBtns);
    optBox.appendChild(qRow);
    panel.appendChild(optBox);

    panel.appendChild(
      createBtn(
        'Herramientas del motor · F3',
        'w-full min-h-11 py-2 bg-[var(--c55)] border-2 border-[var(--c16)] text-[var(--c15)] text-xs font-bold cursor-pointer',
        () => callbacks.onOpenModal('devtools'),
      ),
    );

    modalBackdrop.appendChild(panel);
  };

  let lastModalSig = '';
  let lastCombatSig = '';

  const sync = (state: MonsterSeedGameState, forceModalRebuild = false) => {
    document.body.dataset.state = state.screen;
    loadingEl.classList.toggle('hidden', state.screen !== 'loading');
    titleEl.classList.toggle('hidden', state.screen !== 'title');
    hudWrap.classList.toggle('hidden', state.screen !== 'playing' && state.screen !== 'paused');
    combatHost.classList.toggle('hidden', state.screen !== 'combat');

    continueBtn.disabled = !hasSaveFlag;
    continueBtn.className = hasSaveFlag
      ? 'w-full py-2 bg-[var(--c43)] text-[var(--c4)] text-sm font-bold border-2 border-[var(--c1)] cursor-pointer'
      : 'w-full py-2 bg-[var(--c13)] text-[var(--c11)] text-sm font-bold border-2 border-[var(--c11)] cursor-not-allowed';

    if (state.screen === 'playing' || state.screen === 'paused') {
      const modalOpen = state.activeModal !== 'none';
      topRight.classList.toggle('hidden', modalOpen);
      bottomRow.classList.toggle('hidden', modalOpen);

      zonePill.textContent = `${getZoneDisplayName(state.currentZone)} · Día ${state.day}`;
      sumLvlEl.textContent = `Invocador Nv.${state.summonerLevel}`;
      coinsEl.textContent = `${state.coins} oro`;
      hpText.textContent = `PV ${state.summonerHp}/${state.summonerMaxHp}`;
      hpBarHolder.innerHTML = '';
      hpBarHolder.appendChild(createBar(state.summonerHp, state.summonerMaxHp, 'var(--c18)', 'h-2'));
      mpText.textContent = `PM ${state.summonerMp}/${state.summonerMaxMp}`;
      mpBarHolder.innerHTML = '';
      mpBarHolder.appendChild(createBar(state.summonerMp, state.summonerMaxMp, 'var(--c57)', 'h-2'));

      // Active squad strip
      squadStrip.innerHTML = '';
      const activeSquad = state.monsters.filter((m) => m.inActiveSquad && !m.isDead);
      if (activeSquad.length === 0) {
        squadStrip.appendChild(el('span', 'text-[10px] text-[var(--c24)] font-bold', 'Equipo vacío'));
      } else {
        for (const m of activeSquad) {
          squadStrip.appendChild(
            createBtn(
              `${m.name} Nv.${m.level} (${m.hp}/${m.maxHp})`,
              'px-2 py-0.5 bg-[var(--c55)] border border-[var(--c16)] text-[10px] font-bold shrink-0 cursor-pointer',
              () => callbacks.onOpenModal('monsters'),
            ),
          );
        }
      }

      // Dialogue toast
      if (state.dialogue && state.activeModal === 'none') {
        dialogueBox.classList.remove('hidden');
        dialogueBox.textContent = state.dialogue;
      } else {
        dialogueBox.classList.add('hidden');
      }

      // Contextual POI card
      if (state.nearbyPoi && state.activeModal === 'none' && state.screen === 'playing') {
        poiCard.classList.remove('hidden');
        poiCard.innerHTML = '';
        poiCard.append(
          el('div', 'text-xs font-bold text-[var(--c24)] truncate', state.nearbyPoi.title),
          el('div', 'text-[11px] text-[var(--c16)]', state.nearbyPoi.subtitle),
          createBtn(
            state.nearbyPoi.actionLabel,
            'w-full py-1.5 bg-[var(--c24)] border-2 border-[var(--c1)] text-[var(--c4)] text-xs font-bold cursor-pointer',
            callbacks.onInteractPoi,
          ),
        );
      } else {
        poiCard.classList.add('hidden');
      }
    }

    // Modal mounting
    if (state.activeModal === 'none' || state.screen === 'combat' || state.screen === 'title' || state.screen === 'loading') {
      modalBackdrop.classList.add('hidden');
      lastModalSig = 'none';
    } else {
      modalBackdrop.classList.remove('hidden');
      const sig = `${state.activeModal}_${state.coins}_${state.monsters.length}_${state.monsters.map((m) => `${m.id}:${m.hp}:${m.xp}:${m.trainingCount}:${m.inActiveSquad}:${m.name}`).join(',')}_${JSON.stringify(state.seedsInventory)}_${JSON.stringify(state.solutionsInventory)}_${JSON.stringify(state.itemsInventory)}_${state.permadeathEnabled}_${state.qualityLevel}_${state.soundEnabled}_${hasSaveFlag}`;
      if (forceModalRebuild || sig !== lastModalSig) {
        lastModalSig = sig;
        if (state.activeModal === 'incubator') {
          // Dock to right/bottom so 3D Incubator chamber stays visible in top/left!
          modalBackdrop.className =
            'absolute inset-0 z-40 flex items-end justify-end md:items-stretch p-2 md:p-4 pointer-events-none';
          const dock = el('div', 'w-full h-[58%] md:h-full md:w-[430px] pointer-events-none');
          dock.dataset.ui = 'incubator-dock';
          modalBackdrop.innerHTML = '';
          modalBackdrop.appendChild(dock);
          incubatorUi.mount(dock, state);
        } else if (state.activeModal === 'monsters') {
          modalBackdrop.className = 'absolute inset-0 z-40 flex items-center justify-center p-2 md:p-4 pointer-events-auto';
          monsterMenuUi.mount(modalBackdrop, state);
        } else if (state.activeModal === 'shop') {
          modalBackdrop.className = 'absolute inset-0 z-40 flex items-center justify-center p-2 md:p-4 pointer-events-auto';
          shopInvUi.mountShop(modalBackdrop, state);
        } else if (state.activeModal === 'inventory') {
          modalBackdrop.className = 'absolute inset-0 z-40 flex items-center justify-center p-2 md:p-4 pointer-events-auto';
          shopInvUi.mountInventory(modalBackdrop, state);
        } else if (state.activeModal === 'quests') {
          modalBackdrop.className = 'absolute inset-0 z-40 flex items-center justify-center p-2 md:p-4 pointer-events-auto';
          shopInvUi.mountQuests(modalBackdrop, state);
        } else if (state.activeModal === 'devtools') {
          modalBackdrop.className =
            'absolute inset-0 z-50 flex items-center justify-center p-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] md:p-4 pointer-events-auto';
          devToolsUi.mount(modalBackdrop, callbacks.getDevToolsSettings(), devToolsCallbacks);
        } else {
          renderSystemModal(state);
        }
      }
    }

    // Combat UI sync
    if (state.screen === 'combat' && state.combatState) {
      const cs = state.combatState;
      const cSig = `${cs.round}_${cs.activeUnitId}_${cs.isOver}_${cs.winner}_${cs.log.length}_${state.combatUiMode}_${state.selectedSummonMonsterId}_${state.selectedItemId}_${state.inspectedUnitId}_${state.combatCursor.gx},${state.combatCursor.gz}_${cs.selectedOrder}_${cs.units.map((u) => `${u.unitId}:${u.gx},${u.gz}:${u.hp}:${u.mp}:${u.hasMoved}:${u.hasActed}`).join(';')}`;
      if (forceModalRebuild || cSig !== lastCombatSig) {
        lastCombatSig = cSig;
        combatUi.mount(combatHost, state);
      }
    } else {
      lastCombatSig = '';
    }
  };

  return {
    incubatorUi,
    setLoadingProgress: (pct, label) => {
      loadBar.style.width = `${Math.max(4, Math.min(100, pct))}%`;
      loadTxt.textContent = label;
    },
    setHasSave: (hasSave) => {
      hasSaveFlag = hasSave;
    },
    sync,
    updateTouchCircles: (circles) => {
      circles.forEach((c, idx) => {
        const elImg = tcEls[idx];
        if (c.visible) {
          elImg.classList.remove('hidden');
          elImg.style.left = `${c.x}px`;
          elImg.style.top = `${c.y}px`;
        } else {
          elImg.classList.add('hidden');
        }
      });
    },
    updateDevToolsStats: devToolsUi.updateStats,
    dispose: () => {
      root.remove();
    },
  };
}
