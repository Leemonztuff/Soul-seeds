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
import { createBtn, el, getDamageTypeLabel, getElementMeta } from './uiHelpers';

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

  const INCUBATING_DURATION = 1.25;
  const HATCHING_DURATION = 1.05;

  const ensureValidSelection = (state: MonsterSeedGameState) => {
    const ownedSeeds = getAllSeeds().filter((s) => (state.seedsInventory[s.id] ?? 0) > 0);
    if (!ownedSeeds.some((s) => s.id === selectedSeedId)) {
      selectedSeedId = ownedSeeds[0]?.id ?? '';
    }
    // Trim selected solutions if user no longer owns enough copies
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

    const wrap = el(
      'div',
      'pixel-panel w-full h-full flex flex-col gap-2.5 p-3 overflow-hidden text-xs font-bold pointer-events-auto',
    );
    wrap.dataset.ui = 'incubator-panel';

    // Header
    const header = el('div', 'flex items-center justify-between border-b border-[var(--c16)] pb-2 shrink-0');
    const titleBox = el('div', 'flex flex-col');
    titleBox.append(
      el('h2', 'text-sm md:text-base font-bold text-[var(--c15)]', 'Cámara de Incubación'),
      el('span', 'text-[11px] text-[var(--c16)]', `Oro disponible: ${state.coins} · Plantel: ${state.monsters.length}`),
    );
    const closeBtn = createBtn(
      'Cerrar',
      'px-2.5 py-1 bg-[var(--c55)] border-2 border-[var(--c1)] text-[var(--c15)] text-xs font-bold cursor-pointer',
      () => {
        phase = 'setup';
        hatchedMonsterId = null;
        errorMsg = '';
        callbacks.onClose();
      },
    );
    header.append(titleBox, closeBtn);
    wrap.appendChild(header);

    const body = el('div', 'flex-1 overflow-y-auto flex flex-col gap-2.5 pr-1');
    body.dataset.ui = 'incubator-scroll';
    wrap.appendChild(body);

    if (phase === 'incubating' || phase === 'hatching') {
      const progressPct =
        phase === 'incubating'
          ? Math.min(100, Math.round((phaseTimer / INCUBATING_DURATION) * 100))
          : Math.min(100, Math.round((phaseTimer / HATCHING_DURATION) * 100));
      const box = el('div', 'bg-[var(--c0)] border-2 border-[var(--c1)] p-4 flex flex-col items-center gap-3 text-center my-auto');
      box.append(
        el(
          'div',
          'text-sm font-bold text-[var(--c25)]',
          phase === 'incubating' ? 'Infusionando semilla y soluciones...' : '¡La cápsula está eclosionando!',
        ),
        el('div', 'text-xs text-[var(--c4)]', TEMPERATURE_LABELS[temperature] ?? `Temp. ${temperature}`),
      );
      const track = el('div', 'w-full h-4 bg-[var(--c30)] border border-[var(--c4)] p-0.5');
      const fill = el('div', 'h-full bg-[var(--c25)]');
      fill.style.width = `${progressPct}%`;
      progressFillEl = fill;
      track.appendChild(fill);
      box.appendChild(track);
      body.appendChild(box);
      container.appendChild(wrap);
      return;
    }
    progressFillEl = null;

    if (phase === 'done' && hatchedMonsterId) {
      const monster = state.monsters.find((m) => m.id === hatchedMonsterId);
      if (monster) {
        const elMeta = getElementMeta(monster.element);
        const species = getMonsterSpecies(monster.speciesId);
        const rarity = resolveSpeciesRarity(monster.speciesId, hatchedMutated);
        const posture = computePersonalityPosture(monster.behavior, monster.agility);
        const mutVisuals = resolveMutationVisuals(monster.incubationHistory.mutation);

        const banner = el(
          'div',
          `p-2.5 border-2 border-[var(--c1)] ${hatchedMutated ? 'bg-[var(--c24)] text-[var(--c4)]' : 'bg-[var(--c43)] text-[var(--c4)]'}`,
        );
        banner.append(
          el(
            'div',
            'text-sm font-bold',
            hatchedMutated
              ? `¡MUTACIÓN EXCEPCIONAL: ${monster.incubationHistory.mutation.variantName}!`
              : `¡Nació ${monster.name}!`,
          ),
          el(
            'div',
            'text-[11px] opacity-95',
            hatchedMutated
              ? `${monster.incubationHistory.mutation.statBoostSummary} · ${mutVisuals.visualSummary}`
              : `${species?.name ?? monster.speciesId} · Registrado en ${monster.inActiveSquad ? 'Equipo Activo' : 'Reserva'}.`,
          ),
        );
        body.appendChild(banner);

        const summary = el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-2.5 flex flex-col gap-2');
        const topRow = el('div', 'flex items-center justify-between gap-1 flex-wrap');
        topRow.append(
          el('span', 'text-sm font-bold text-[var(--c15)]', `${monster.name} (${species?.name ?? monster.speciesId} · Nv.${monster.level})`),
          el('span', `px-1.5 py-0.5 text-[10px] font-bold ${elMeta.bgClass} ${elMeta.textClass}`, elMeta.label),
        );
        summary.appendChild(topRow);

        const metaRow = el('div', 'flex flex-wrap gap-1 text-[10px]');
        metaRow.append(
          el('span', 'px-1.5 py-0.5 bg-[var(--c3)] text-[var(--c1)] border border-[var(--c1)]', `Rareza: ${rarity}`),
          el('span', 'px-1.5 py-0.5 bg-[var(--c4)] text-[var(--c15)] border border-[var(--c16)]', `Actitud: ${posture.label}`),
          el(
            'span',
            `px-1.5 py-0.5 border border-[var(--c1)] ${mutVisuals.hasMutation ? 'bg-[var(--c24)] text-[var(--c4)]' : 'bg-[var(--c55)] text-[var(--c16)]'}`,
            mutVisuals.hasMutation ? `Mutación: ${monster.incubationHistory.mutation.variantName}` : 'Forma Estándar',
          ),
        );
        summary.appendChild(metaRow);

        const statGrid = el('div', 'grid grid-cols-4 gap-1 text-[10px] bg-[var(--c0)] text-[var(--c4)] p-1.5 text-center tabular-nums');
        statGrid.innerHTML = `
          <div>PV: ${monster.maxHp}</div>
          <div>PM: ${monster.maxMp}</div>
          <div>ATQ: ${monster.physicalAttack}</div>
          <div>DEF: ${monster.physicalDefense}</div>
          <div>D.MEN: ${monster.mentalDefense}</div>
          <div>AGI: ${monster.agility}</div>
          <div>ACT: ${monster.actionPower}</div>
          <div>ELEM: ${monster.elementalPower}</div>
        `;
        summary.appendChild(statGrid);

        const behRow = el('div', 'grid grid-cols-3 gap-1 text-[10px] text-[var(--c15)] tabular-nums');
        behRow.innerHTML = `
          <div>Voluntad: ${monster.behavior.willToFight}</div>
          <div>Vel.Inv: ${monster.behavior.summonSpeed}</div>
          <div>Obediencia: ${monster.behavior.obedience}</div>
        `;
        summary.appendChild(behRow);

        const skList = el('div', 'flex flex-wrap gap-1');
        for (const skId of monster.skills) {
          const sk = getSkillDef(skId);
          if (!sk) continue;
          const tag = getDamageTypeLabel(sk.damageType);
          skList.appendChild(
            el('span', `px-1.5 py-0.5 text-[10px] border border-[var(--c1)] ${tag.bgClass}`, `${sk.name} · ${tag.label}`),
          );
        }
        summary.appendChild(skList);

        // Rename form
        const renameRow = el('div', 'flex gap-1.5 mt-1');
        const renameInput = document.createElement('input');
        renameInput.type = 'text';
        renameInput.maxLength = 18;
        renameInput.value = monster.name;
        renameInput.setAttribute('aria-label', 'Nuevo nombre del monstruo');
        renameInput.className = 'flex-1 px-2 py-1 bg-[var(--c4)] border-2 border-[var(--c1)] text-[var(--c15)] text-xs font-bold';
        const saveNameBtn = createBtn(
          'Renombrar',
          'px-2.5 py-1 bg-[var(--c25)] border-2 border-[var(--c1)] text-[var(--c1)] text-xs font-bold cursor-pointer',
          () => {
            callbacks.onRenameMonster(monster.id, renameInput.value);
          },
        );
        renameRow.append(renameInput, saveNameBtn);
        summary.appendChild(renameRow);
        body.appendChild(summary);

        const actions = el('div', 'flex gap-2 mt-1');
        actions.append(
          createBtn(
            'Incubar otra semilla',
            'flex-1 py-2 bg-[var(--c24)] border-2 border-[var(--c1)] text-[var(--c4)] text-xs font-bold cursor-pointer',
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
            'flex-1 py-2 bg-[var(--c55)] border-2 border-[var(--c1)] text-[var(--c15)] text-xs font-bold cursor-pointer',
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
      const emptyBox = el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-3 flex flex-col gap-1.5');
      emptyBox.append(
        el('div', 'text-sm font-bold text-[var(--c24)]', 'No tienes semillas en la mochila'),
        el('div', 'text-[11px] text-[var(--c16)]', 'Recoge semillas brillantes en la pradera o cómpralas en la Tienda del pueblo.'),
      );
      body.appendChild(emptyBox);
      container.appendChild(wrap);
      return;
    }

    // 1. Seed Selector
    const seedSec = el('div', 'flex flex-col gap-1');
    seedSec.appendChild(el('div', 'text-[11px] uppercase tracking-wide text-[var(--c16)]', '1. Elige una semilla'));
    const seedGrid = el('div', 'grid grid-cols-1 sm:grid-cols-2 gap-1.5');
    seedGrid.dataset.ui = 'seed-grid';
    for (const seed of ownedSeeds) {
      const qty = state.seedsInventory[seed.id] ?? 0;
      const isSel = seed.id === selectedSeedId;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `p-2 text-left border-2 cursor-pointer flex flex-col gap-0.5 ${
        isSel ? 'bg-[var(--c24)] border-[var(--c1)] text-[var(--c4)]' : 'bg-[var(--c55)] border-[var(--c16)] text-[var(--c15)]'
      }`;
      b.innerHTML = `
        <div class="flex justify-between items-center">
          <span class="font-bold truncate">${seed.name}</span>
          <span class="text-[10px] tabular-nums">x${qty}</span>
        </div>
        <div class="text-[10px] opacity-90">${seed.familyLabel} · Temps ${seed.compatibleTemps[0]}-${seed.compatibleTemps[seed.compatibleTemps.length - 1]} · ${seed.incubationCost} oro</div>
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

    // 2. Temperature Selector (1..9 discrete steps)
    const tempSec = el('div', 'flex flex-col gap-1');
    const curSeed = getSeedDef(selectedSeedId);
    const isCompat = curSeed ? curSeed.compatibleTemps.includes(temperature) : false;
    const tempTop = el('div', 'flex items-center justify-between');
    tempTop.append(
      el('span', 'text-[11px] uppercase tracking-wide text-[var(--c16)]', '2. Temperatura (1-9)'),
      el(
        'span',
        `px-1.5 py-0.5 text-[10px] font-bold border border-[var(--c1)] ${
          isCompat ? 'bg-[var(--c43)] text-[var(--c4)]' : 'bg-[var(--c25)] text-[var(--c1)]'
        }`,
        isCompat ? 'Temperatura Óptima' : 'Experimental',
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
        `py-1.5 border-2 text-xs font-bold cursor-pointer tabular-nums ${
          active
            ? 'bg-[var(--c24)] border-[var(--c1)] text-[var(--c4)]'
            : compat
              ? 'bg-[var(--c55)] border-[var(--c43)] text-[var(--c15)]'
              : 'bg-[var(--c55)] border-[var(--c16)] text-[var(--c16)]'
        }`,
        () => {
          temperature = t;
          render(container, state);
        },
        { ariaLabel: TEMPERATURE_LABELS[t] },
      );
      tempBtns.appendChild(tb);
    }
    tempSec.append(tempBtns, el('div', 'text-[10px] text-[var(--c16)]', TEMPERATURE_LABELS[temperature] ?? ''));
    body.appendChild(tempSec);

    // 3. Solutions Multi-select
    const solSec = el('div', 'flex flex-col gap-1');
    solSec.appendChild(
      el('div', 'text-[11px] uppercase tracking-wide text-[var(--c16)]', `3. Soluciones (${selectedSolutions.length}/3)`),
    );
    const ownedSols = getAllSolutions().filter((s) => (state.solutionsInventory[s.id] ?? 0) > 0);
    if (ownedSols.length === 0) {
      solSec.appendChild(el('div', 'text-[11px] text-[var(--c16)] bg-[var(--c55)] p-2 border border-[var(--c16)]', 'Sin soluciones en inventario (opcional).'));
    } else {
      const solGrid = el('div', 'grid grid-cols-2 gap-1');
      solGrid.dataset.ui = 'solution-grid';
      for (const sol of ownedSols) {
        const ownedQty = state.solutionsInventory[sol.id] ?? 0;
        const usedQty = selectedSolutions.filter((x) => x === sol.id).length;
        const canAdd = usedQty < ownedQty && selectedSolutions.length < 3;
        const row = el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-1.5 flex items-center justify-between gap-1');
        const info = el('div', 'min-w-0');
        info.innerHTML = `<div class="text-[11px] font-bold truncate">${sol.name}</div><div class="text-[9px] text-[var(--c16)] truncate">${sol.categoryLabel} (${usedQty}/${ownedQty})</div>`;
        const btns = el('div', 'flex gap-1 shrink-0');
        if (usedQty > 0) {
          btns.appendChild(
            createBtn(
              '-',
              'w-5 h-5 bg-[var(--c48)] text-[var(--c4)] border border-[var(--c1)] text-[11px] font-bold cursor-pointer',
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
            `w-5 h-5 border border-[var(--c1)] text-[11px] font-bold ${
              canAdd ? 'bg-[var(--c43)] text-[var(--c4)] cursor-pointer' : 'bg-[var(--c13)] text-[var(--c11)] cursor-not-allowed'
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

    // 4. Before / After Preview Table
    const preview = previewIncubation(selectedSeedId, temperature, selectedSolutions);
    if (preview) {
      const prevBox = el('div', 'bg-[var(--c0)] text-[var(--c4)] border-2 border-[var(--c1)] p-2 flex flex-col gap-1.5');
      prevBox.appendChild(
        el(
          'div',
          'flex justify-between items-center text-[11px]',
          undefined,
        ),
      );
      const prevRarity = resolveSpeciesRarity(preview.targetSpeciesId, false);
      const prevHead = el('div', 'flex justify-between items-center text-[11px]');
      prevHead.append(
        el('span', 'text-[var(--c25)] font-bold', `Previsión: ${preview.targetSpeciesName} (${prevRarity})`),
        el('span', 'text-[10px] text-[var(--c4)]', `Coste: ${preview.totalCost} oro`),
      );
      prevBox.appendChild(prevHead);

      const fmtDelta = (before: number, after: number) => {
        const diff = after - before;
        if (diff === 0) return `${after}`;
        return `${before} → <span class="${diff > 0 ? 'text-[var(--c42)]' : 'text-[var(--c24)]'}">${after} (${diff > 0 ? '+' : ''}${diff})</span>`;
      };

      const statsCompare = el('div', 'grid grid-cols-4 gap-1 text-[10px] tabular-nums');
      statsCompare.dataset.ui = 'incubation-preview-stats';
      statsCompare.innerHTML = `
        <div>PV: ${fmtDelta(preview.beforeStats.hp, preview.afterStats.hp)}</div>
        <div>ATQ: ${fmtDelta(preview.beforeStats.physicalAttack, preview.afterStats.physicalAttack)}</div>
        <div>DEF: ${fmtDelta(preview.beforeStats.physicalDefense, preview.afterStats.physicalDefense)}</div>
        <div>AGI: ${fmtDelta(preview.beforeStats.agility, preview.afterStats.agility)}</div>
        <div>D.MEN: ${fmtDelta(preview.beforeStats.mentalDefense, preview.afterStats.mentalDefense)}</div>
        <div>ELEM: ${fmtDelta(preview.beforeStats.elementalPower, preview.afterStats.elementalPower)}</div>
        <div>ACT: ${fmtDelta(preview.beforeStats.actionPower, preview.afterStats.actionPower)}</div>
        <div>OBED: ${fmtDelta(preview.beforeBehavior.obedience, preview.afterBehavior.obedience)}</div>
      `;
      prevBox.appendChild(statsCompare);
      body.appendChild(prevBox);
    }

    // 5. Name + Confirm
    const footer = el('div', 'flex flex-col gap-1.5 pt-1 border-t border-[var(--c16)] shrink-0');
    if (errorMsg) {
      footer.appendChild(el('div', 'text-[11px] text-[var(--c24)] font-bold', errorMsg));
    }

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.maxLength = 18;
    nameInput.placeholder = 'Nombre personalizado (opcional)';
    nameInput.value = customName;
    nameInput.setAttribute('aria-label', 'Nombre personalizado del monstruo');
    nameInput.className = 'w-full px-2 py-1 bg-[var(--c4)] border-2 border-[var(--c1)] text-[var(--c15)] text-xs font-bold';
    nameInput.addEventListener('input', () => {
      customName = nameInput.value;
    });

    const canAfford = preview ? state.coins >= preview.totalCost : false;
    const startBtn = createBtn(
      preview ? `Incubar semilla (${preview.totalCost} oro)` : 'Incubar semilla',
      `w-full py-2 border-2 border-[var(--c1)] text-xs font-bold ${
        canAfford
          ? 'bg-[var(--c24)] text-[var(--c4)] cursor-pointer'
          : 'bg-[var(--c13)] text-[var(--c11)] cursor-not-allowed'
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

    // Ensure getSolutionDef stays referenced if needed for tooltip expansion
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
