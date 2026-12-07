import type { MonsterSeedGameState } from '../core/GameState';
import {
  MAX_TEMPERATURE,
  MIN_TEMPERATURE,
  TEMPERATURE_LABELS,
  previewIncubation,
} from '../incubation/IncubationSystem';
import { getAllSeeds, getSeedDef } from '../incubation/SeedDatabase';
import { getAllSolutions, getSolutionDef } from '../incubation/SolutionDatabase';
import {
  computePersonalityPosture,
  resolveMutationVisuals,
  resolveSpeciesRarity,
} from '../creatures';
import { getMonsterSpecies, getSkillDef } from '../monsters/MonsterDatabase';
import type { MonsterInstance } from '../monsters/types';
import {
  createArtDivider,
  createBtn,
  createElementBadge,
  el,
  getDamageTypeLabel,
} from './uiHelpers';

export type IncubatorPhase = 'setup' | 'incubating' | 'hatching' | 'done';

export interface IncubatorVisualSnapshot {
  temperature: number;
  phase: IncubatorPhase;
  phaseProgress: number;
  hatchedMonster: MonsterInstance | null;
}

export interface IncubatorUiCallbacks {
  onIncubate: (seedId: string, temperature: number, solutionIds: string[], customName?: string) => {
    hatchedMonsterId: string | null;
    mutated: boolean;
    error?: string;
  };
  onRenameMonster: (monsterId: string, newName: string) => void;
  onClose: () => void;
}

export interface IncubatorUiController {
  mount: (container: HTMLElement, state: MonsterSeedGameState) => void;
  tick: (dt: number, state: MonsterSeedGameState) => boolean;
  getVisualSnapshot: (state: MonsterSeedGameState) => IncubatorVisualSnapshot;
  reset: () => void;
}

export function createIncubatorUI(callbacks: IncubatorUiCallbacks): IncubatorUiController {
  let selectedSeedId = '';
  let selectedSolutions: string[] = [];
  let temperature = 5;
  let customName = '';
  let phase: IncubatorPhase = 'setup';
  let phaseTimer = 0;
  let hatchedMonsterId: string | null = null;
  let hatchedMutated = false;
  let errorMsg = '';
  let progressFillEl: HTMLDivElement | null = null;

  const INCUBATING_DURATION = 1.35;
  const HATCHING_DURATION = 1.2;

  const ensureValidSelection = (state: MonsterSeedGameState) => {
    const ownedSeeds = getAllSeeds().filter((s) => (state.seedsInventory[s.id] ?? 0) > 0);
    if (!ownedSeeds.some((s) => s.id === selectedSeedId)) {
      selectedSeedId = ownedSeeds[0]?.id ?? '';
    }
    const counts: Record<string, number> = {};
    selectedSolutions = selectedSolutions.filter((id) => {
      const used = (counts[id] ?? 0) + 1;
      const owned = state.solutionsInventory[id] ?? 0;
      if (used <= owned) {
        counts[id] = used;
        return true;
      }
      return false;
    });
  };

  const render = (container: HTMLElement, state: MonsterSeedGameState) => {
    ensureValidSelection(state);
    container.innerHTML = '';
    container.dataset.phase = phase;

    const isCutscene = phase === 'incubating' || phase === 'hatching';
    const wrap = el(
      'div',
      `pixel-panel w-full ${
        isCutscene ? 'h-auto' : 'h-full'
      } flex flex-col gap-3 p-3.5 md:p-4 overflow-hidden text-xs pointer-events-auto`,
    );
    wrap.dataset.ui = 'incubator-panel';
    wrap.dataset.phase = phase;

    // Header
    const header = el('div', 'flex items-center justify-between border-b border-[var(--ui-border)] pb-2.5 shrink-0 gap-2');
    const titleBox = el('div', 'flex flex-col gap-0.5 min-w-0');
    titleBox.append(
      el('h2', 'text-sm md:text-lg font-semibold text-[var(--ui-cream)] truncate', 'Cámara de Incubación'),
      el('span', 'text-[11px] ms-mono text-[var(--ui-mist)]', `${state.coins} oro · Plantel ${state.monsters.length}`),
    );
    const closeBtn = createBtn(
      'Cerrar',
      'ms-btn-secondary px-3 py-1.5 text-xs font-semibold cursor-pointer shrink-0',
      () => {
        phase = 'setup';
        hatchedMonsterId = null;
        errorMsg = '';
        callbacks.onClose();
      },
    );
    header.append(titleBox, closeBtn);
    wrap.appendChild(header);

    const body = el('div', `${isCutscene ? '' : 'flex-1 overflow-y-auto '}flex flex-col gap-3 pr-0.5`);
    body.dataset.ui = 'incubator-scroll';
    wrap.appendChild(body);

    if (isCutscene) {
      const progressPct =
        phase === 'incubating'
          ? Math.min(100, Math.round((phaseTimer / INCUBATING_DURATION) * 100))
          : Math.min(100, Math.round((phaseTimer / HATCHING_DURATION) * 100));
      const box = el('div', 'py-2 flex flex-col gap-2 text-center');
      const statusRow = el('div', 'flex items-center justify-between gap-2 text-left');
      statusRow.append(
        el(
          'div',
          'ms-display text-sm font-semibold text-[var(--ui-amber-bright)] truncate',
          phase === 'incubating' ? 'Infusionando semilla...' : 'Eclosionando cápsula...',
        ),
        el('div', 'text-[11px] ms-mono text-[var(--ui-mist)] shrink-0', `Temp ${temperature}`),
      );
      const track = el('div', 'ms-bar-track w-full h-2');
      const fill = el('div', 'ms-bar-fill');
      fill.style.width = `${progressPct}%`;
      fill.style.backgroundColor = 'var(--ui-amber)';
      progressFillEl = fill;
      track.appendChild(fill);
      box.append(statusRow, track);
      body.appendChild(box);
      container.appendChild(wrap);
      return;
    }
    progressFillEl = null;

    if (phase === 'done' && hatchedMonsterId) {
      const monster = state.monsters.find((m) => m.id === hatchedMonsterId);
      if (monster) {
        const species = getMonsterSpecies(monster.speciesId);
        const rarity = resolveSpeciesRarity(monster.speciesId, hatchedMutated);
        const posture = computePersonalityPosture(monster.behavior, monster.agility);
        const mutVisuals = resolveMutationVisuals(monster.incubationHistory.mutation);

        const banner = el(
          'div',
          `ms-band py-2.5 px-3 flex flex-col gap-0.5 ${
            hatchedMutated ? 'border-[var(--ui-plum)]/60' : 'border-[var(--ui-sage)]/50'
          }`,
        );
        banner.append(
          el(
            'div',
            'ms-display text-sm font-semibold text-[var(--ui-amber-bright)]',
            hatchedMutated
              ? `Mutación excepcional · ${monster.incubationHistory.mutation.variantName}`
              : `Ha nacido ${monster.name}`,
          ),
          el(
            'div',
            'text-[11px] text-[var(--ui-mist)]',
            hatchedMutated
              ? `${monster.incubationHistory.mutation.statBoostSummary} · ${mutVisuals.visualSummary}`
              : `${species?.name ?? monster.speciesId} · Enviado a ${monster.inActiveSquad ? 'Equipo activo' : 'Reserva'}`,
          ),
        );
        body.appendChild(banner);

        const topRow = el('div', 'flex items-center justify-between gap-2 flex-wrap');
        topRow.append(
          el('span', 'ms-display text-sm font-semibold text-[var(--ui-cream)]', `${monster.name} · ${species?.name ?? monster.speciesId} Nv.${monster.level}`),
          createElementBadge(monster.element),
        );
        body.appendChild(topRow);

        body.appendChild(
          el(
            'div',
            'text-[11px] text-[var(--ui-mist)]',
            `Rareza ${rarity} · Actitud ${posture.label} · ${mutVisuals.hasMutation ? `Variante ${monster.incubationHistory.mutation.variantName}` : 'Forma estándar'}`,
          ),
        );

        const statGrid = el('div', 'ms-stat-ledger grid grid-cols-4 gap-1.5 p-2.5 text-[11px] text-[var(--ui-cream)] ms-mono');
        statGrid.innerHTML = `
          <div>PV ${monster.maxHp}</div>
          <div>PM ${monster.maxMp}</div>
          <div>ATQ ${monster.physicalAttack}</div>
          <div>DEF ${monster.physicalDefense}</div>
          <div>D.MEN ${monster.mentalDefense}</div>
          <div>AGI ${monster.agility}</div>
          <div>ACT ${monster.actionPower}</div>
          <div>ELEM ${monster.elementalPower}</div>
        `;
        body.appendChild(statGrid);

        const behRow = el('div', 'grid grid-cols-3 gap-1.5 text-[10px] text-[var(--ui-mist)] ms-mono');
        behRow.innerHTML = `
          <div>Voluntad ${monster.behavior.willToFight}</div>
          <div>Vel.Inv ${monster.behavior.summonSpeed}</div>
          <div>Obed. ${monster.behavior.obedience}</div>
        `;
        body.appendChild(behRow);

        const skList = el('div', 'flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]');
        for (const skId of monster.skills) {
          const sk = getSkillDef(skId);
          if (!sk) continue;
          const tag = getDamageTypeLabel(sk.damageType);
          skList.appendChild(
            el('span', `font-semibold ${tag.toneClass}`, `${sk.name} · ${tag.label}`),
          );
        }
        body.appendChild(skList);

        const renameRow = el('div', 'flex gap-2 mt-1');
        const renameInput = document.createElement('input');
        renameInput.type = 'text';
        renameInput.maxLength = 18;
        renameInput.value = monster.name;
        renameInput.setAttribute('aria-label', 'Nuevo nombre del monstruo');
        renameInput.className = 'flex-1 px-2.5 py-1.5 text-xs font-medium';
        const saveNameBtn = createBtn(
          'Renombrar',
          'ms-btn-secondary px-3 py-1.5 text-xs font-semibold cursor-pointer shrink-0',
          () => callbacks.onRenameMonster(monster.id, renameInput.value),
        );
        renameRow.append(renameInput, saveNameBtn);
        body.appendChild(renameRow);

        const actions = el('div', 'flex gap-2 pt-1');
        actions.append(
          createBtn(
            'Incubar otra semilla',
            'ms-btn-primary flex-1 py-2.5 text-xs font-bold cursor-pointer',
            () => {
              phase = 'setup';
              hatchedMonsterId = null;
              customName = '';
              selectedSolutions = [];
              render(container, state);
            },
          ),
          createBtn(
            'Volver al mundo',
            'ms-btn-secondary flex-1 py-2.5 text-xs font-semibold cursor-pointer',
            () => {
              phase = 'setup';
              hatchedMonsterId = null;
              callbacks.onClose();
            },
          ),
        );
        body.appendChild(actions);
        container.appendChild(wrap);
        return;
      }
    }

    // SETUP PHASE
    const ownedSeeds = getAllSeeds().filter((s) => (state.seedsInventory[s.id] ?? 0) > 0);
    if (ownedSeeds.length === 0) {
      const emptyBox = el('div', 'py-4 flex flex-col gap-1.5');
      emptyBox.append(
        el('div', 'text-sm font-semibold text-[var(--ui-amber)]', 'No tienes semillas en la mochila'),
        el('div', 'text-xs text-[var(--ui-mist)] leading-relaxed', 'Recoge semillas brillantes en la pradera o cómpralas en la tienda del pueblo.'),
      );
      body.appendChild(emptyBox);
      container.appendChild(wrap);
      return;
    }

    // 1. Seed Selector
    const seedSec = el('div', 'flex flex-col gap-2');
    seedSec.appendChild(el('div', 'text-xs font-semibold text-[var(--ui-mist)]', '1. Elige una semilla'));
    const seedGrid = el('div', 'grid grid-cols-1 sm:grid-cols-2 gap-1.5');
    seedGrid.dataset.ui = 'seed-grid';
    for (const seed of ownedSeeds) {
      const qty = state.seedsInventory[seed.id] ?? 0;
      const isSel = seed.id === selectedSeedId;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `p-2.5 text-left cursor-pointer flex flex-col gap-0.5 ${
        isSel ? 'ms-btn-primary' : 'ms-card hover:border-[var(--ui-border-strong)]'
      }`;
      b.innerHTML = `
        <div class="flex justify-between items-center gap-2">
          <span class="font-semibold truncate">${seed.name}</span>
          <span class="text-[11px] ms-mono shrink-0">x${qty}</span>
        </div>
        <div class="text-[10px] ${isSel ? 'opacity-85' : 'text-[var(--ui-mist)]'}">${seed.familyLabel} · Temp ${seed.compatibleTemps[0]}–${seed.compatibleTemps[seed.compatibleTemps.length - 1]} · ${seed.incubationCost} oro</div>
      `;
      b.addEventListener('click', () => {
        selectedSeedId = seed.id;
        errorMsg = '';
        render(container, state);
      });
      seedGrid.appendChild(b);
    }
    seedSec.appendChild(seedGrid);
    body.appendChild(seedSec);

    // 2. Temperature Selector
    const tempSec = el('div', 'flex flex-col gap-1.5');
    const curSeed = getSeedDef(selectedSeedId);
    const isCompat = curSeed ? curSeed.compatibleTemps.includes(temperature) : false;
    const tempTop = el('div', 'flex items-center justify-between gap-2');
    tempTop.append(
      el('span', 'text-xs font-semibold text-[var(--ui-mist)]', '2. Temperatura de cámara'),
      el(
        'span',
        `text-[11px] font-semibold ${isCompat ? 'text-[var(--ui-sage)]' : 'text-[var(--ui-amber)]'}`,
        isCompat ? 'Rango óptimo' : 'Experimental',
      ),
    );
    tempSec.appendChild(tempTop);

    const tempBtns = el('div', 'grid grid-cols-9 gap-1');
    tempBtns.dataset.ui = 'temperature-row';
    for (let t = MIN_TEMPERATURE; t <= MAX_TEMPERATURE; t++) {
      const active = t === temperature;
      const compat = curSeed?.compatibleTemps.includes(t);
      const tb = createBtn(
        String(t),
        `py-2 text-xs font-semibold cursor-pointer ms-mono ${
          active
            ? 'ms-btn-primary'
            : compat
              ? 'ms-card text-[var(--ui-cream)] border-[var(--ui-sage)]/60 hover:border-[var(--ui-sage)]'
              : 'ms-card-inset text-[var(--ui-muted)] hover:text-[var(--ui-mist)]'
        }`,
        () => {
          temperature = t;
          render(container, state);
        },
        { ariaLabel: TEMPERATURE_LABELS[t] },
      );
      tempBtns.appendChild(tb);
    }
    tempSec.append(tempBtns, el('div', 'text-[11px] text-[var(--ui-mist)]', TEMPERATURE_LABELS[temperature] ?? ''));
    body.appendChild(tempSec);

    // 3. Solutions Multi-select
    const solSec = el('div', 'flex flex-col gap-1.5');
    solSec.appendChild(
      el('div', 'text-xs font-semibold text-[var(--ui-mist)]', `3. Soluciones alquímicas (${selectedSolutions.length}/3)`),
    );
    const ownedSols = getAllSolutions().filter((s) => (state.solutionsInventory[s.id] ?? 0) > 0);
    if (ownedSols.length === 0) {
      solSec.appendChild(el('div', 'text-[11px] text-[var(--ui-muted)] py-1', 'Sin soluciones disponibles (opcional).'));
    } else {
      const solGrid = el('div', 'grid grid-cols-2 gap-1.5');
      solGrid.dataset.ui = 'solution-grid';
      for (const sol of ownedSols) {
        const ownedQty = state.solutionsInventory[sol.id] ?? 0;
        const usedQty = selectedSolutions.filter((x) => x === sol.id).length;
        const canAdd = usedQty < ownedQty && selectedSolutions.length < 3;
        const row = el('div', 'ms-card p-2 flex items-center justify-between gap-2');
        const info = el('div', 'min-w-0');
        info.innerHTML = `<div class="text-xs font-semibold text-[var(--ui-cream)] truncate">${sol.name}</div><div class="text-[10px] text-[var(--ui-mist)] truncate">${sol.categoryLabel} · ${usedQty}/${ownedQty}</div>`;
        const btns = el('div', 'flex gap-1 shrink-0');
        if (usedQty > 0) {
          btns.appendChild(
            createBtn(
              '-',
              'ms-btn-coral min-w-[32px] min-h-[32px] px-2 text-xs font-bold cursor-pointer',
              () => {
                const idx = selectedSolutions.lastIndexOf(sol.id);
                if (idx >= 0) selectedSolutions.splice(idx, 1);
                render(container, state);
              },
              { ariaLabel: `Quitar ${sol.name}` },
            ),
          );
        }
        btns.appendChild(
          createBtn(
            '+',
            `min-w-[32px] min-h-[32px] px-2 text-xs font-bold ${
              canAdd ? 'ms-btn-sage cursor-pointer' : 'ms-btn-secondary opacity-40 cursor-not-allowed'
            }`,
            () => {
              if (!canAdd) return;
              selectedSolutions.push(sol.id);
              render(container, state);
            },
            { disabled: !canAdd, ariaLabel: `Añadir ${sol.name}` },
          ),
        );
        row.append(info, btns);
        solGrid.appendChild(row);
      }
      solSec.appendChild(solGrid);
    }
    body.appendChild(solSec);

    // 4. Preview Ledger
    const preview = previewIncubation(selectedSeedId, temperature, selectedSolutions);
    if (preview) {
      body.appendChild(createArtDivider('Previsión alquímica'));
      const prevBox = el('div', 'ms-stat-ledger p-3 flex flex-col gap-2');
      const prevRarity = resolveSpeciesRarity(preview.targetSpeciesId, false);
      const prevHead = el('div', 'flex justify-between items-center text-xs gap-2');
      prevHead.append(
        el('span', 'ms-display text-[var(--ui-amber-bright)] font-semibold truncate', `${preview.targetSpeciesName} · ${prevRarity}`),
        el('span', 'ms-mono text-[11px] text-[var(--ui-cream)] shrink-0', `${preview.totalCost} oro`),
      );
      prevBox.appendChild(prevHead);

      const fmtDelta = (before: number, after: number) => {
        const diff = after - before;
        if (diff === 0) return `${after}`;
        return `${before}→<span class="${diff > 0 ? 'text-[var(--ui-sage)]' : 'text-[var(--ui-coral)]'}">${after}</span>`;
      };

      const statsCompare = el('div', 'grid grid-cols-4 gap-1.5 text-[10px] text-[var(--ui-mist)] ms-mono');
      statsCompare.dataset.ui = 'incubation-preview-stats';
      statsCompare.innerHTML = `
        <div>PV ${fmtDelta(preview.beforeStats.hp, preview.afterStats.hp)}</div>
        <div>ATQ ${fmtDelta(preview.beforeStats.physicalAttack, preview.afterStats.physicalAttack)}</div>
        <div>DEF ${fmtDelta(preview.beforeStats.physicalDefense, preview.afterStats.physicalDefense)}</div>
        <div>AGI ${fmtDelta(preview.beforeStats.agility, preview.afterStats.agility)}</div>
        <div>D.MEN ${fmtDelta(preview.beforeStats.mentalDefense, preview.afterStats.mentalDefense)}</div>
        <div>ELEM ${fmtDelta(preview.beforeStats.elementalPower, preview.afterStats.elementalPower)}</div>
        <div>ACT ${fmtDelta(preview.beforeStats.actionPower, preview.afterStats.actionPower)}</div>
        <div>OBED ${fmtDelta(preview.beforeBehavior.obedience, preview.afterBehavior.obedience)}</div>
      `;
      prevBox.appendChild(statsCompare);
      body.appendChild(prevBox);
    }

    // 5. Name + Confirm
    const footer = el('div', 'flex flex-col gap-2 pt-2 border-t border-[var(--ui-border)] shrink-0');
    if (errorMsg) {
      footer.appendChild(el('div', 'text-xs text-[var(--ui-coral)] font-semibold', errorMsg));
    }

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.maxLength = 18;
    nameInput.placeholder = 'Nombre personalizado (opcional)';
    nameInput.value = customName;
    nameInput.setAttribute('aria-label', 'Nombre personalizado del monstruo');
    nameInput.className = 'w-full px-3 py-2 text-xs font-medium';
    nameInput.addEventListener('input', () => {
      customName = nameInput.value;
    });

    const canAfford = preview ? state.coins >= preview.totalCost : false;
    const startBtn = createBtn(
      preview ? `Incubar semilla · ${preview.totalCost} oro` : 'Incubar semilla',
      `w-full py-2.5 text-xs font-bold ${
        canAfford ? 'ms-btn-primary cursor-pointer' : 'ms-btn-secondary opacity-45 cursor-not-allowed'
      }`,
      () => {
        if (!selectedSeedId) return;
        errorMsg = '';
        phase = 'incubating';
        phaseTimer = 0;
        const res = callbacks.onIncubate(selectedSeedId, temperature, selectedSolutions, customName);
        if (res.error || !res.hatchedMonsterId) {
          phase = 'setup';
          errorMsg = res.error ?? 'No se pudo incubar.';
          render(container, state);
          return;
        }
        hatchedMonsterId = res.hatchedMonsterId;
        hatchedMutated = res.mutated;
      },
      { disabled: !canAfford || !selectedSeedId },
    );

    footer.append(nameInput, startBtn);
    wrap.appendChild(footer);
    container.appendChild(wrap);

    void getSolutionDef;
  };

  return {
    mount: (container, state) => render(container, state),
    tick: (dt, state) => {
      if (phase === 'incubating') {
        phaseTimer += dt;
        if (progressFillEl) {
          progressFillEl.style.width = `${Math.min(100, Math.round((phaseTimer / INCUBATING_DURATION) * 100))}%`;
        }
        if (phaseTimer >= INCUBATING_DURATION) {
          phase = 'hatching';
          phaseTimer = 0;
          return true;
        }
        return false;
      }
      if (phase === 'hatching') {
        phaseTimer += dt;
        if (progressFillEl) {
          progressFillEl.style.width = `${Math.min(100, Math.round((phaseTimer / HATCHING_DURATION) * 100))}%`;
        }
        if (phaseTimer >= HATCHING_DURATION) {
          phase = 'done';
          phaseTimer = 0;
          return true;
        }
        return false;
      }
      void state;
      return false;
    },
    getVisualSnapshot: (state) => {
      const phaseProgress =
        phase === 'incubating'
          ? Math.min(1, phaseTimer / INCUBATING_DURATION)
          : phase === 'hatching'
            ? Math.min(1, phaseTimer / HATCHING_DURATION)
            : 1;
      const hatchedMonster = hatchedMonsterId
        ? state.monsters.find((m) => m.id === hatchedMonsterId) ?? null
        : null;
      return {
        temperature,
        phase,
        phaseProgress,
        hatchedMonster,
      };
    },
    reset: () => {
      phase = 'setup';
      phaseTimer = 0;
      hatchedMonsterId = null;
      errorMsg = '';
    },
  };
}
