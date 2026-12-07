import type { TouchCircleVisual } from '../game/input';
import type { CombatUiMode, ModalKind, MonsterSeedGameState, WorldPoi } from '../core/GameState';
import type { ContinentId, QualityLevel } from '../core/SaveManager';
import type { TacticalOrder } from '../combat/types';
import { generateHudPixelArt } from '../gen/hudArt';
import type { ProceduralIconName } from '../gen/props';
import { getDayPhaseInfo, type DayPhase } from '../game/dayNight';
import { formatHour } from '../game/rules';
import { getZoneDisplayName } from '../progression/QuestSystem';
import type { TrainingFocus } from '../progression/TrainingSystem';
import { createCombatUI } from './CombatUI';
import { createEncyclopediaUI } from './EncyclopediaUI';
import { createIncubatorUI, type IncubatorUiController } from './IncubatorUI';
import { createMonsterMenuUI } from './MonsterMenuUI';
import { createShopAndInventoryUI } from './ShopAndInventoryUI';
import {
  createDevToolsUI,
  type DevToolsCallbacks,
  type DevToolsSettings,
  type DevToolsStats,
} from './DevToolsUI';
import {
  createArtDivider,
  createBar,
  createBtn,
  createElementSigilSvg,
  createMonsterSeedLogoSvg,
  el,
} from './uiHelpers';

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
  onDevToolsTeleport?: (x: number, z: number, label: string, continent?: ContinentId) => void;
  onInteractPoi: () => void;
  onIncubate: (seedId: string, temperature: number, solutionIds: string[], customName?: string) => {
    hatchedMonsterId: string | null;
    mutated: boolean;
    error?: string;
  };
  onRenameMonster: (monsterId: string, newName: string) => void;
  onToggleSquad: (monsterId: string) => void;
  onReleaseMonster: (monsterId: string) => void;
  onEvolveMonster: (monsterId: string) => void;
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

function createUiSvg(paths: string, className = 'w-4 h-4 shrink-0'): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', className);
  svg.innerHTML = paths;
  return svg;
}

function getPoiIconPaths(poi: WorldPoi): string {
  if (poi.type === 'npc') {
    return poi.id === 'npc_trainer'
      ? '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>'
      : '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>';
  }
  if (poi.type === 'incubator') {
    return '<path d="M12 3c2.5 3 5 6.2 5 9.8a5 5 0 1 1-10 0C7 9.2 9.5 6 12 3z"/>';
  }
  if (poi.type === 'shop') {
    return '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>';
  }
  if (poi.type === 'arena' || poi.type === 'wildEnemy') {
    return '<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/><path d="M19 21l2-2"/>';
  }
  if (poi.type === 'boat') {
    return '<path d="M2 20c2.5-1.5 4.5-1.5 7 0 2.5-1.5 4.5-1.5 7 0 2.5-1.5 4.5-1.5 6 0"/><path d="M4 17l2-7h12l2 7"/><path d="M12 3v7"/><path d="M12 3l5 4h-5"/>';
  }
  if (poi.type === 'rest') {
    return '<path d="M12 3c2.4 2.8 4 5.2 4 8a4 4 0 1 1-8 0c0-1.5.5-2.9 1.5-4.2.5 1.1 1.3 1.7 2.2 1.7-.4-1.8.1-3.7.3-5.5Z"/><path d="M5 20h14"/>';
  }
  return '<circle cx="12" cy="12" r="7"/><path d="M12 8v8"/><path d="M8 12h8"/>';
}

function getPhaseIconPaths(phase: DayPhase): string {
  if (phase === 'night') {
    return '<path d="M18 14.5A6.5 6.5 0 0 1 9.5 6a6.5 6.5 0 1 0 8.5 8.5Z"/>';
  }
  if (phase === 'dawn' || phase === 'dusk') {
    return '<path d="M4 17h16"/><path d="M12 6v3"/><path d="M5.6 10.6 7.7 12.7"/><path d="M18.4 10.6 16.3 12.7"/><path d="M8 17a4 4 0 0 1 8 0"/>';
  }
  return '<circle cx="12" cy="12" r="4"/><path d="M12 3v2"/><path d="M12 19v2"/><path d="M3 12h2"/><path d="M19 12h2"/><path d="M5.6 5.6 7 7"/><path d="M17 17l1.4 1.4"/><path d="M18.4 5.6 17 7"/><path d="M7 17l-1.4 1.4"/>';
}

function getCompactPoiLabel(poi: WorldPoi): string {
  if (poi.id === 'npc_mentor') return 'Hablar · Aldrin';
  if (poi.id === 'npc_merchant') return 'Hablar · Lyra';
  if (poi.id === 'npc_arena') return 'Hablar · Bramble';
  if (poi.id === 'npc_sailor') return 'Hablar · Marlo';
  if (poi.id === 'npc_captain2') return 'Hablar · Nerea';
  if (poi.id === 'npc_healer2') return 'Curar Equipo';
  if (poi.id === 'npc_merchant2') return 'Tienda Puerto';
  if (poi.id === 'npc_alchemist2') return 'Hablar · Zafir';
  if (poi.id === 'npc_champion2') return 'Hablar · Solis';
  if (poi.id === 'npc_trainer') return 'Entrenar';
  if (poi.type === 'boat') return poi.id === 'boat_to_solsticio' ? 'Zarpar · Solsticio' : 'Volver · Valle';
  if (poi.type === 'incubator') return 'Incubadora';
  if (poi.type === 'shop') return 'Tienda';
  if (poi.type === 'arena') return poi.actionLabel.includes('Revancha') ? 'Revancha Arena' : poi.id === 'arena_solsticio' ? 'Arena del Sol' : 'Arena';
  if (poi.type === 'rest') return poi.actionLabel;
  if (poi.type === 'wildEnemy') return 'Combatir';
  return poi.actionLabel;
}

function createDockNavButton(
  label: string,
  iconPaths: string,
  onClick: () => void,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className =
    'hud-pill px-2.5 py-1.5 md:px-3.5 md:py-2 flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-2 text-[11px] md:text-xs font-semibold text-[var(--ui-cream)] cursor-pointer whitespace-nowrap min-w-0';
  btn.append(createUiSvg(iconPaths, 'w-4 h-4 shrink-0 text-[var(--ui-amber)]'), el('span', 'truncate max-w-full', label));
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return btn;
}

function createToolButton(
  label: string,
  shortLabel: string,
  iconPaths: string,
  ariaLabel: string,
  onClick: () => void,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute('aria-label', ariaLabel);
  btn.title = ariaLabel;
  btn.className =
    'hud-pill px-2 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs font-semibold text-[var(--ui-cream)] hover:border-[var(--ui-border-strong)] flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap cursor-pointer min-w-0';
  btn.append(
    createUiSvg(iconPaths, 'w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 text-[var(--ui-amber)]'),
    el('span', 'sm:hidden', shortLabel),
    el('span', 'hidden sm:inline', label),
  );
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return btn;
}

export function createMainUI(
  frameEl: HTMLElement,
  icons: Record<ProceduralIconName, string>,
  hasInitialSave: boolean,
  callbacks: MainUiCallbacks,
): MainUiController {
  void icons;
  const hudArt = generateHudPixelArt();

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
    img.className = 'pixelated absolute -translate-x-1/2 -translate-y-1/2 hidden pointer-events-none opacity-80';
    touchLayer.appendChild(img);
    return img;
  });
  root.appendChild(touchLayer);

  // 1. Loading Screen (Atmósfera Crepuscular)
  const loadingEl = el(
    'div',
    'absolute inset-0 z-50 flex flex-col items-center justify-center p-6 pointer-events-auto',
  );
  loadingEl.dataset.ui = 'loading-screen';
  loadingEl.innerHTML = `
    <div class="mb-6">${createMonsterSeedLogoSvg(false)}</div>
    <div class="ms-bar-track w-64 h-1.5">
      <div id="ms-load-bar" class="ms-bar-fill" style="width: 15%; background-color: var(--ui-amber);"></div>
    </div>
    <div id="ms-load-txt" class="mt-3.5 text-xs text-[var(--ui-mist)] tracking-wide">Despertando el claro e incubadora...</div>
  `;
  root.appendChild(loadingEl);
  const loadBar = loadingEl.querySelector('#ms-load-bar') as HTMLDivElement;
  const loadTxt = loadingEl.querySelector('#ms-load-txt') as HTMLDivElement;

  // 2. Title Screen (Escenario Editorial Abierto sobre Diorama Vivo)
  const titleEl = el(
    'div',
    'absolute inset-0 z-40 flex flex-col items-center justify-between px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pointer-events-auto hidden',
  );
  titleEl.dataset.ui = 'title-screen';

  const topSpacer = el('div', 'h-2 sm:h-6 shrink-0');
  const titleCard = el('div', 'flex flex-col items-center gap-4 text-center max-w-md w-full my-auto');
  const logoWrap = el('div', 'flex flex-col items-center gap-2');
  logoWrap.innerHTML = `${createMonsterSeedLogoSvg(false)}`;
  logoWrap.appendChild(
    el(
      'p',
      'text-xs sm:text-sm text-[var(--ui-cream)]/90 tracking-wide max-w-xs leading-relaxed',
      'Alquimia botánica, semillas vivas y combate táctico junto al mar',
    ),
  );
  titleCard.appendChild(logoWrap);

  const titleActions = el('div', 'mt-2 flex flex-col items-center gap-2.5 w-[248px]');
  const newGameBtn = createBtn(
    'Nueva Partida',
    'ms-btn-primary w-full py-3 text-sm font-bold tracking-wide cursor-pointer',
    callbacks.onNewGame,
  );
  newGameBtn.dataset.start = 'true';

  const continueBtn = createBtn(
    'Continuar Partida',
    'ms-btn-secondary w-full py-2.5 text-sm font-semibold cursor-pointer',
    callbacks.onContinueGame,
  );
  titleActions.append(newGameBtn, continueBtn);
  titleCard.appendChild(titleActions);

  const controlsHint = el(
    'p',
    'text-[11px] text-[var(--ui-mist)]/85 text-center leading-relaxed max-w-md tracking-wide',
    'Explora con WASD o tocando el claro · F interactuar · Q/E o arrastra para girar',
  );
  titleEl.append(topSpacer, titleCard, controlsHint);
  root.appendChild(titleEl);

  // 3. Overworld HUD
  const hudWrap = el('div', 'relative w-full h-full flex flex-col justify-between p-2.5 md:p-4 pointer-events-none hidden');
  hudWrap.dataset.ui = 'world-hud';
  root.appendChild(hudWrap);

  const topRow = el('div', 'flex justify-between items-start gap-2 w-full');
  topRow.dataset.ui = 'world-top';
  hudWrap.appendChild(topRow);

  // Top-Left Summoner Crest (cero colisiones PV/PM, jerarquía clara)
  const topLeft = el('div', 'flex flex-col items-start pointer-events-auto min-w-0 shrink');
  topLeft.dataset.ui = 'world-status';
  const statsPill = el('div', 'hud-pill px-2.5 py-1.5 sm:px-3 sm:py-2 flex flex-col gap-1 sm:gap-1.5 min-w-0 sm:min-w-[238px] max-w-full');

  const statsHeader = el('div', 'flex items-center justify-between gap-2.5 text-xs leading-tight');
  const zoneLabelEl = el('span', 'ms-display text-[12px] sm:text-[13px] font-semibold text-[var(--ui-cream)] truncate min-w-0', 'Pueblo Central');
  const coinsWrap = el('span', 'ms-mono text-[11px] font-semibold text-[var(--ui-amber-bright)] whitespace-nowrap shrink-0 flex items-center gap-1');
  const coinGem = createUiSvg('<polygon points="12,3 20,12 12,21 4,12" fill="currentColor" fill-opacity="0.25"/>', 'w-3 h-3 shrink-0 text-[var(--ui-amber)]');
  const coinsEl = el('span', '', '90 oro');
  coinsWrap.append(coinGem, coinsEl);
  statsHeader.append(zoneLabelEl, coinsWrap);

  const timeRow = el('div', 'flex items-center justify-between gap-2 text-[10px] leading-tight ms-mono text-[var(--ui-mist)] whitespace-nowrap');
  const timeLeft = el('div', 'flex items-center gap-1.5 min-w-0');
  const timeIconWrap = el('span', 'text-[var(--ui-amber)] flex items-center shrink-0');
  timeIconWrap.appendChild(createUiSvg(getPhaseIconPaths('day'), 'w-3 h-3 shrink-0'));
  const timeLabelEl = el('span', 'text-[var(--ui-mist)] font-medium truncate', 'D1 · 14:30 · Día');
  timeLeft.append(timeIconWrap, timeLabelEl);
  const sumLvlEl = el('span', 'font-semibold text-[var(--ui-amber)] whitespace-nowrap shrink-0', 'Nv.1');
  timeRow.append(timeLeft, sumLvlEl);

  const vitalsDivider = el('div', 'ms-hairline');

  const vitalsRow = el('div', 'grid grid-cols-2 gap-2.5 text-[10px] leading-tight ms-mono');
  const hpBox = el('div', 'flex flex-col gap-1 min-w-0');
  const hpHead = el('div', 'flex items-center justify-between gap-1');
  const hpLabel = el('span', 'text-[var(--ui-sage)] font-semibold', 'PV');
  const hpText = el('span', 'whitespace-nowrap text-[var(--ui-cream)] font-medium', '95/95');
  hpHead.append(hpLabel, hpText);
  const hpBarHolder = el('div', 'w-full');
  hpBox.append(hpHead, hpBarHolder);

  const mpBox = el('div', 'flex flex-col gap-1 min-w-0');
  const mpHead = el('div', 'flex items-center justify-between gap-1');
  const mpLabel = el('span', 'text-[var(--ui-teal)] font-semibold', 'PM');
  const mpText = el('span', 'whitespace-nowrap text-[var(--ui-cream)]/90 font-medium', '24/24');
  mpHead.append(mpLabel, mpText);
  const mpBarHolder = el('div', 'w-full');
  mpBox.append(mpHead, mpBarHolder);

  vitalsRow.append(hpBox, mpBox);
  statsPill.append(statsHeader, timeRow, vitalsDivider, vitalsRow);
  topLeft.append(statsPill);
  topRow.appendChild(topLeft);

  // Top-Right Utility Grid (simétrica en móvil, fila única elegante en escritorio)
  const topRight = el('div', 'grid grid-cols-[auto_auto] sm:flex sm:items-center gap-1.5 pointer-events-auto shrink-0');
  topRight.dataset.ui = 'world-tools';
  const encyclopediaBtn = createToolButton(
    'Enciclopedia',
    'Atlas',
    '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="M8 7h8"/><path d="M8 11h6"/>',
    'Enciclopedia de Campo',
    () => callbacks.onOpenModal('encyclopedia'),
  );
  const questsBtn = createToolButton(
    'Encargos',
    'Encargos',
    '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6"/><path d="M9 16h4"/>',
    'Encargos y Zonas',
    () => callbacks.onOpenModal('quests'),
  );
  const saveQuickBtn = createToolButton(
    'Guardar',
    'Guardar',
    '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/>',
    'Guardar Partida',
    callbacks.onSaveGame,
  );
  const pauseBtn = document.createElement('button');
  pauseBtn.type = 'button';
  pauseBtn.setAttribute('aria-label', 'Pausa y Opciones');
  pauseBtn.title = 'Pausa y Opciones';
  pauseBtn.className = 'hud-circle-btn w-10 h-10 sm:w-10 sm:h-10 flex items-center justify-center shrink-0 justify-self-end text-[var(--ui-cream)]';
  pauseBtn.appendChild(
    createUiSvg('<rect x="7.5" y="5.5" width="3" height="13" rx="1" fill="currentColor" stroke="none"/><rect x="13.5" y="5.5" width="3" height="13" rx="1" fill="currentColor" stroke="none"/>', 'w-4 h-4'),
  );
  pauseBtn.addEventListener('click', callbacks.onTogglePause);
  topRight.append(encyclopediaBtn, questsBtn, saveQuickBtn, pauseBtn);
  topRow.appendChild(topRight);

  // Bottom-anchored non-obstructive Zone (slim toast + contextual POI medallion)
  const midZone = el('div', 'mt-auto mb-2 flex flex-col items-center justify-end gap-2 w-full pointer-events-none');
  midZone.dataset.ui = 'world-center';
  const dialogueBox = el(
    'div',
    'hud-pill px-4 py-1.5 text-xs font-medium text-[var(--ui-cream)] max-w-[min(92vw,410px)] text-center leading-snug hidden',
  );
  dialogueBox.dataset.ui = 'world-toast';
  const poiCard = el(
    'div',
    'pointer-events-auto flex items-center justify-center hidden',
  );
  midZone.append(dialogueBox, poiCard);
  hudWrap.appendChild(midZone);

  // Bottom Row: Active Squad Strip + 4-Tab Botanical Dock
  const bottomRow = el('div', 'flex flex-col md:flex-row items-start md:items-end justify-between gap-2 w-full');
  bottomRow.dataset.ui = 'world-bottom';
  const squadStrip = el('div', 'pointer-events-auto hud-pill px-2.5 py-1.5 flex items-center gap-2 w-fit max-w-full overflow-x-auto');
  squadStrip.dataset.ui = 'world-squad';
  const actionButtons = el('div', 'pointer-events-auto grid grid-cols-4 md:flex items-center gap-1.5 w-full md:w-auto');
  actionButtons.dataset.ui = 'world-actions';
  actionButtons.append(
    createDockNavButton(
      'Monstruos',
      '<path d="M12 3a6 6 0 0 0-6 6c0 4 2 7 6 12 4-5 6-8 6-12a6 6 0 0 0-6-6Z"/><circle cx="10" cy="9" r="1"/><circle cx="14" cy="9" r="1"/>',
      () => callbacks.onOpenModal('monsters'),
    ),
    createDockNavButton(
      'Incubadora',
      '<path d="M12 2c2.8 3.2 5.5 6.5 5.5 10.5a5.5 5.5 0 1 1-11 0C6.5 8.5 9.2 5.2 12 2Z"/>',
      () => callbacks.onOpenModal('incubator'),
    ),
    createDockNavButton(
      'Tienda',
      '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
      () => callbacks.onOpenModal('shop'),
    ),
    createDockNavButton(
      'Mochila',
      '<path d="M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/><path d="M9 6V4a3 3 0 0 1 6 0v2"/><path d="M8 14h8"/>',
      () => callbacks.onOpenModal('inventory'),
    ),
  );
  bottomRow.append(squadStrip, actionButtons);
  hudWrap.appendChild(bottomRow);

  // 4. Modal Host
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
    onEvolve: callbacks.onEvolveMonster,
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
  const encyclopediaUi = createEncyclopediaUI({
    onClose: () => callbacks.onOpenModal('none'),
  });

  const devToolsUi = createDevToolsUI();
  const devToolsCallbacks: DevToolsCallbacks = {
    onChange: callbacks.onDevToolsChange,
    onReset: callbacks.onDevToolsReset,
    onClose: () => callbacks.onOpenModal('none'),
    getSettings: callbacks.getDevToolsSettings,
    onTeleport: callbacks.onDevToolsTeleport,
  };

  const renderSystemModal = (state: MonsterSeedGameState) => {
    modalBackdrop.innerHTML = '';
    if (state.activeModal === 'dialog' && state.dialogModal) {
      modalBackdrop.className =
        'absolute inset-0 z-40 flex items-end justify-center px-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:p-5 pointer-events-none';
      const box = el(
        'div',
        'pixel-panel w-full max-w-[500px] px-4 py-3.5 flex items-center justify-between gap-3.5 pointer-events-auto cursor-pointer',
      );
      box.dataset.ui = 'dialog-sheet';
      const copyCol = el('div', 'flex flex-col gap-1 min-w-0');
      copyCol.append(
        el('div', 'ms-display text-sm font-semibold text-[var(--ui-amber-bright)] truncate', state.dialogModal.speaker),
        el('div', 'text-xs text-[var(--ui-cream)]/95 leading-relaxed', state.dialogModal.text),
      );
      const closeDialogBtn = createBtn(
        'Continuar',
        'ms-btn-primary px-3.5 py-2 min-h-[40px] text-xs font-bold shrink-0 cursor-pointer',
        () => callbacks.onOpenModal('none'),
        { ariaLabel: 'Cerrar diálogo' },
      );
      box.addEventListener('click', () => callbacks.onOpenModal('none'));
      box.append(copyCol, closeDialogBtn);
      modalBackdrop.appendChild(box);
      return;
    }

    // Pause / Save / Settings modal — Single-elevation clean Grimoire layout
    modalBackdrop.className = 'absolute inset-0 z-40 flex items-center justify-center p-4 pointer-events-auto';
    const panel = el('div', 'pixel-panel w-full max-w-[410px] p-4 sm:p-5 flex flex-col gap-3.5 text-xs');
    const head = el('div', 'flex items-center justify-between border-b border-[var(--ui-border)] pb-3');
    head.append(
      el('h2', 'text-lg font-semibold text-[var(--ui-cream)]', 'Pausa y Ajustes'),
      createBtn(
        'Reanudar',
        'ms-btn-sage px-3.5 py-1.5 text-xs font-bold cursor-pointer',
        callbacks.onTogglePause,
      ),
    );
    panel.appendChild(head);

    const saveRow = el('div', 'grid grid-cols-2 gap-2');
    saveRow.append(
      createBtn(
        'Guardar Partida',
        'ms-btn-primary py-2.5 text-xs font-bold cursor-pointer',
        callbacks.onSaveGame,
      ),
      createBtn(
        'Cargar Partida',
        `ms-btn-secondary py-2.5 text-xs font-semibold ${hasSaveFlag ? 'cursor-pointer' : 'opacity-45 cursor-not-allowed'}`,
        callbacks.onLoadGame,
        { disabled: !hasSaveFlag },
      ),
    );
    panel.appendChild(saveRow);
    panel.appendChild(createArtDivider('Preferencias'));

    const optList = el('div', 'flex flex-col gap-2.5');
    const pdRow = el('div', 'flex items-center justify-between gap-2 py-0.5');
    pdRow.append(
      el('span', 'text-[var(--ui-cream)] font-medium', 'Muerte definitiva en combate'),
      createBtn(
        state.permadeathEnabled ? 'Activada' : 'Desactivada',
        `px-3 py-1 text-[11px] font-bold cursor-pointer ${
          state.permadeathEnabled ? 'ms-btn-coral' : 'ms-btn-sage'
        }`,
        callbacks.onTogglePermadeath,
      ),
    );

    const sndRow = el('div', 'flex items-center justify-between gap-2 py-0.5');
    sndRow.append(
      el('span', 'text-[var(--ui-cream)] font-medium', 'Efectos y música'),
      createBtn(
        state.soundEnabled ? 'Activos' : 'Silencio',
        `px-3 py-1 text-[11px] font-bold cursor-pointer ${
          state.soundEnabled ? 'ms-btn-sage' : 'ms-btn-secondary text-[var(--ui-mist)]'
        }`,
        callbacks.onToggleSound,
      ),
    );

    const qRow = el('div', 'flex items-center justify-between gap-2 py-0.5');
    qRow.appendChild(el('span', 'text-[var(--ui-cream)] font-medium', 'Calidad gráfica'));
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
          `px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
            state.qualityLevel === qVal ? 'ms-btn-primary' : 'ms-btn-secondary text-[var(--ui-mist)]'
          }`,
          () => callbacks.onSetQuality(qVal),
        ),
      );
    }
    qRow.appendChild(qBtns);
    optList.append(pdRow, sndRow, qRow);
    panel.appendChild(optList);

    panel.appendChild(createArtDivider());

    const toolsRow = el('div', 'grid grid-cols-2 gap-2');
    toolsRow.append(
      createBtn(
        'Enciclopedia',
        'ms-btn-secondary min-h-10 py-2 text-xs font-semibold text-[var(--ui-cream)] cursor-pointer',
        () => callbacks.onOpenModal('encyclopedia'),
      ),
      createBtn(
        'Consola · F3',
        'ms-btn-secondary min-h-10 py-2 text-xs font-semibold text-[var(--ui-mist)] cursor-pointer',
        () => callbacks.onOpenModal('devtools'),
      ),
    );
    panel.appendChild(toolsRow);

    modalBackdrop.appendChild(panel);
  };

  let lastModalSig = '';
  let lastCombatSig = '';
  let lastMountedModalKind: ModalKind = 'none';
  let lastClockPhase: DayPhase = 'day';

  const sync = (state: MonsterSeedGameState, forceModalRebuild = false) => {
    document.body.dataset.state = state.screen;
    loadingEl.classList.toggle('hidden', state.screen !== 'loading');
    titleEl.classList.toggle('hidden', state.screen !== 'title');
    hudWrap.classList.toggle(
      'hidden',
      (state.screen !== 'playing' && state.screen !== 'paused') || state.activeModal === 'incubator',
    );
    combatHost.classList.toggle('hidden', state.screen !== 'combat');

    continueBtn.classList.toggle('hidden', !hasSaveFlag);
    continueBtn.disabled = !hasSaveFlag;

    if (state.screen === 'playing' || state.screen === 'paused') {
      const modalOpen = state.activeModal !== 'none';
      topRight.classList.toggle('hidden', modalOpen);
      bottomRow.classList.toggle('hidden', modalOpen);

      const phaseInfo = getDayPhaseInfo(state.timeHours);
      if (phaseInfo.phase !== lastClockPhase) {
        lastClockPhase = phaseInfo.phase;
        timeIconWrap.innerHTML = '';
        timeIconWrap.appendChild(createUiSvg(getPhaseIconPaths(phaseInfo.phase), 'w-3 h-3 shrink-0'));
      }
      zoneLabelEl.textContent = getZoneDisplayName(state.currentZone);
      timeLabelEl.textContent = `D${state.day} · ${formatHour(state.timeHours)} · ${phaseInfo.label}`;
      sumLvlEl.textContent = `Nv.${state.summonerLevel}`;
      coinsEl.textContent = `${state.coins} oro`;
      hpText.textContent = `${state.summonerHp}/${state.summonerMaxHp}`;
      hpBarHolder.innerHTML = '';
      hpBarHolder.appendChild(createBar(state.summonerHp, state.summonerMaxHp, 'var(--ui-sage)', 'h-1.5'));
      mpText.textContent = `${state.summonerMp}/${state.summonerMaxMp}`;
      mpBarHolder.innerHTML = '';
      mpBarHolder.appendChild(createBar(state.summonerMp, state.summonerMaxMp, 'var(--ui-teal)', 'h-1.5'));

      // Active squad companion strip with custom elemental sigils
      squadStrip.innerHTML = '';
      const activeSquad = state.monsters.filter((m) => m.inActiveSquad && !m.isDead);
      if (activeSquad.length === 0) {
        squadStrip.appendChild(el('span', 'text-[11px] text-[var(--ui-amber)] font-medium whitespace-nowrap px-1', 'Sin equipo activo'));
      } else {
        activeSquad.forEach((m, idx) => {
          const itemBtn = document.createElement('button');
          itemBtn.type = 'button';
          itemBtn.setAttribute('aria-label', `${m.name} Nivel ${m.level} (${m.hp}/${m.maxHp} PV)`);
          itemBtn.className =
            'flex items-center gap-1.5 px-2 py-1 min-h-[30px] rounded-md hover:bg-[var(--ui-surface-elevated)] text-[11px] font-medium text-[var(--ui-cream)] whitespace-nowrap shrink-0 cursor-pointer';
          itemBtn.append(
            createElementSigilSvg(m.element, 'w-3.5 h-3.5 shrink-0'),
            el('span', 'font-semibold', m.name),
            el('span', 'ms-mono text-[10px] text-[var(--ui-mist)]', `${m.hp}/${m.maxHp}`),
          );
          itemBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            callbacks.onOpenModal('monsters');
          });
          squadStrip.appendChild(itemBtn);
          if (idx < activeSquad.length - 1) {
            squadStrip.appendChild(el('span', 'text-[var(--ui-border-strong)] text-[10px] select-none', '·'));
          }
        });
      }

      // Slim non-obstructive toast
      if (state.dialogue && state.activeModal === 'none') {
        dialogueBox.classList.remove('hidden');
        dialogueBox.textContent = state.dialogue;
      } else {
        dialogueBox.classList.add('hidden');
      }

      // Contextual POI Medallion
      if (state.nearbyPoi && state.activeModal === 'none' && state.screen === 'playing') {
        const poi = state.nearbyPoi;
        poiCard.classList.remove('hidden');
        poiCard.innerHTML = '';
        const poiBtn = document.createElement('button');
        poiBtn.type = 'button';
        poiBtn.dataset.ui = 'poi-chip';
        poiBtn.setAttribute('aria-label', `${poi.title}: ${poi.actionLabel}`);
        poiBtn.title = poi.subtitle;
        poiBtn.className =
          'hud-pill px-4 py-2 min-h-[44px] flex items-center gap-2.5 text-xs font-semibold text-[var(--ui-cream)] cursor-pointer whitespace-nowrap';
        const iconSpan = el('span', 'text-[var(--ui-amber-bright)] flex items-center justify-center');
        iconSpan.appendChild(createUiSvg(getPoiIconPaths(poi), 'w-4 h-4'));
        const labelSpan = el('span', 'whitespace-nowrap tracking-wide', getCompactPoiLabel(poi));
        const keyHint = el(
          'span',
          'hidden md:inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] ms-mono rounded bg-[var(--ui-surface-inset)] text-[var(--ui-amber)] border border-[var(--ui-border-strong)]',
          'F',
        );
        poiBtn.append(iconSpan, labelSpan, keyHint);
        poiBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          callbacks.onInteractPoi();
        });
        poiCard.appendChild(poiBtn);
      } else {
        poiCard.classList.add('hidden');
      }
    }

    // Modal mounting
    modalBackdrop.dataset.modal = state.activeModal;
    const isModalHidden =
      state.activeModal === 'none' || state.screen === 'combat' || state.screen === 'title' || state.screen === 'loading';
    const nextMountedKind: ModalKind = isModalHidden ? 'none' : state.activeModal;
    if (lastMountedModalKind === 'devtools' && nextMountedKind !== 'devtools') {
      devToolsUi.dispose();
    }
    if (lastMountedModalKind === 'encyclopedia' && nextMountedKind !== 'encyclopedia') {
      encyclopediaUi.dispose();
    }
    lastMountedModalKind = nextMountedKind;

    if (isModalHidden) {
      modalBackdrop.classList.add('hidden');
      lastModalSig = 'none';
    } else {
      modalBackdrop.classList.remove('hidden');
      const enc = state.encyclopedia;
      const sig =
        state.activeModal === 'devtools'
          ? 'devtools'
          : state.activeModal === 'encyclopedia'
            ? `encyclopedia_${enc.seenSpecies.length}_${enc.obtainedSpecies.length}_${enc.discoveredSeeds.length}_${enc.discoveredSolutions.length}_${enc.discoveredItems.length}_${enc.discoveredSkills.length}_${enc.discoveredRecipes.length}_${enc.discoveredZones.length}_${enc.milestones.length}`
            : `${state.activeModal}_${state.dialogModal?.speaker ?? ''}_${state.dialogModal?.text ?? ''}_${state.coins}_${state.monsters.length}_${state.monsters.map((m) => `${m.id}:${m.speciesId}:${m.level}:${m.hp}:${m.xp}:${m.trainingCount}:${m.inActiveSquad}:${m.name}`).join(',')}_${JSON.stringify(state.seedsInventory)}_${JSON.stringify(state.solutionsInventory)}_${JSON.stringify(state.itemsInventory)}_${state.permadeathEnabled}_${state.qualityLevel}_${state.soundEnabled}_${hasSaveFlag}`;
      if (forceModalRebuild || sig !== lastModalSig) {
        lastModalSig = sig;
        if (state.activeModal === 'incubator') {
          modalBackdrop.className =
            'absolute inset-0 z-40 flex items-end justify-end md:items-stretch p-2 md:p-4 pointer-events-none';
          const dock = el('div', 'w-full h-[54%] md:h-full md:w-[428px] pointer-events-none');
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
        } else if (state.activeModal === 'encyclopedia') {
          modalBackdrop.className =
            'absolute inset-0 z-40 flex items-center justify-center p-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] md:p-4 pointer-events-auto';
          encyclopediaUi.mount(modalBackdrop, state);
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
      devToolsUi.dispose();
      encyclopediaUi.dispose();
      root.remove();
    },
  };
}
