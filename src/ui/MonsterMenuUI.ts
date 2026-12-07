import type { MonsterSeedGameState } from '../core/GameState';
import { getSolutionDef } from '../incubation/SolutionDatabase';
import { canMonsterEvolve, getEvolutionTargetSpeciesId } from '../monsters/EvolutionSystem';
import { getMonsterSpecies, getSkillDef } from '../monsters/MonsterDatabase';
import { compareMonsters, computeSummonDelayTurns } from '../monsters/MonsterStats';
import { TRAINING_CONFIG, type TrainingFocus } from '../progression/TrainingSystem';
import {
  createArtDivider,
  createBar,
  createBtn,
  createElementBadge,
  createElementSigilSvg,
  el,
  getDamageTypeLabel,
} from './uiHelpers';

export interface MonsterMenuCallbacks {
  onToggleSquad: (monsterId: string) => void;
  onRename: (monsterId: string, newName: string) => void;
  onRelease: (monsterId: string) => void;
  onEvolve: (monsterId: string) => void;
  onTrainStat: (monsterId: string, focus: TrainingFocus) => void;
  onUnlockSkill: (monsterId: string) => void;
  onUpgradeCompetency: (monsterId: string, skillId: string) => void;
  onClose: () => void;
}

export interface MonsterMenuController {
  mount: (container: HTMLElement, state: MonsterSeedGameState) => void;
}

export function createMonsterMenuUI(callbacks: MonsterMenuCallbacks): MonsterMenuController {
  let selectedId = '';
  let compareId = '';
  let activeTab: 'ficha' | 'entrenar' | 'comparar' = 'ficha';

  const render = (container: HTMLElement, state: MonsterSeedGameState) => {
    container.innerHTML = '';

    if (!state.monsters.some((m) => m.id === selectedId)) {
      selectedId = state.monsters[0]?.id ?? '';
    }
    if (!state.monsters.some((m) => m.id === compareId && m.id !== selectedId)) {
      compareId = state.monsters.find((m) => m.id !== selectedId)?.id ?? '';
    }

    const activeSquadCount = state.monsters.filter((m) => m.inActiveSquad && !m.isDead).length;

    const panel = el(
      'div',
      'pixel-panel w-full max-w-[790px] max-h-[88vh] p-4 md:p-5 flex flex-col gap-3 text-xs overflow-hidden pointer-events-auto',
    );
    panel.dataset.ui = 'monster-panel';

    // Header
    const header = el('div', 'flex items-center justify-between border-b border-[var(--ui-border)] pb-2.5 shrink-0 gap-2');
    const titleWrap = el('div', 'flex flex-col gap-0.5 min-w-0');
    titleWrap.append(
      el('h2', 'text-base md:text-lg font-semibold text-[var(--ui-cream)] truncate', 'Plantel y Entrenamiento'),
      el(
        'span',
        'text-[11px] ms-mono text-[var(--ui-mist)]',
        `Equipo ${activeSquadCount}/3 · Total ${state.monsters.length} · ${state.coins} oro`,
      ),
    );
    header.append(
      titleWrap,
      createBtn(
        'Cerrar',
        'ms-btn-secondary px-3 py-1.5 text-xs font-semibold cursor-pointer shrink-0',
        callbacks.onClose,
      ),
    );
    panel.appendChild(header);

    const split = el('div', 'flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[232px_1fr] gap-3.5 overflow-hidden');
    split.dataset.ui = 'monster-layout';
    panel.appendChild(split);

    // Left Roster Column
    const rosterCol = el('div', 'flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto pb-1 md:pr-1 shrink-0');
    rosterCol.dataset.ui = 'monster-roster';
    for (const m of state.monsters) {
      const isSel = m.id === selectedId;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `min-w-[170px] md:min-w-0 px-3 py-2.5 text-left cursor-pointer flex flex-col gap-1 border ${
        m.isDead
          ? 'bg-[var(--ui-surface-inset)] border-[var(--ui-coral)]/45 text-[var(--ui-mist)] opacity-75'
          : isSel
            ? 'ms-btn-primary'
            : 'ms-card hover:border-[var(--ui-border-strong)]'
      }`;
      const top = el('div', 'flex items-center justify-between gap-1.5');
      const leftName = el('span', 'flex items-center gap-1.5 min-w-0');
      if (!isSel || m.isDead) leftName.appendChild(createElementSigilSvg(m.element, 'w-3.5 h-3.5 shrink-0'));
      leftName.appendChild(el('span', 'truncate font-semibold', m.name));
      top.append(leftName, el('span', `text-[10px] ms-mono shrink-0 ${isSel && !m.isDead ? 'opacity-80' : 'text-[var(--ui-amber)]'}`, `Nv.${m.level}`));

      const bot = el('div', `flex items-center justify-between text-[10px] ms-mono ${isSel && !m.isDead ? 'opacity-85' : 'text-[var(--ui-mist)]'}`);
      bot.append(
        el('span', '', `PV ${m.hp}/${m.maxHp}`),
        el('span', '', m.isDead ? 'Caído' : m.inActiveSquad ? 'Equipo' : 'Reserva'),
      );
      card.append(top, bot);
      card.addEventListener('click', () => {
        selectedId = m.id;
        render(container, state);
      });
      rosterCol.appendChild(card);
    }
    split.appendChild(rosterCol);

    // Right Detail Column
    const detailCol = el('div', 'flex-1 min-h-0 flex flex-col gap-3 overflow-hidden');
    detailCol.dataset.ui = 'monster-details';
    const selected = state.monsters.find((m) => m.id === selectedId);
    if (!selected) {
      detailCol.appendChild(el('div', 'p-6 text-center text-[var(--ui-mist)]', 'No hay criaturas en el plantel.'));
      split.appendChild(detailCol);
      container.appendChild(panel);
      return;
    }

    // Ghost Tabs
    const tabRow = el('div', 'ms-tab-bar shrink-0');
    const tabDefs: [typeof activeTab, string][] = [
      ['ficha', 'Características'],
      ['entrenar', 'Entrenamiento'],
      ['comparar', 'Comparar'],
    ];
    for (const [tId, tLabel] of tabDefs) {
      tabRow.appendChild(
        createBtn(
          tLabel,
          `ms-tab-btn text-xs cursor-pointer ${activeTab === tId ? 'is-active' : ''}`,
          () => {
            activeTab = tId;
            render(container, state);
          },
        ),
      );
    }
    detailCol.appendChild(tabRow);

    const scrollArea = el('div', 'flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 pr-1');
    detailCol.appendChild(scrollArea);

    const species = getMonsterSpecies(selected.speciesId);

    if (activeTab === 'ficha') {
      const topSummary = el('div', 'flex flex-col gap-2');
      const row1 = el('div', 'flex items-center justify-between gap-2 flex-wrap');
      const identity = el('div', 'flex items-center gap-2 flex-wrap min-w-0');
      identity.append(
        el('h3', 'ms-display text-base font-semibold text-[var(--ui-cream)]', selected.name),
        el('span', 'text-[11px] text-[var(--ui-mist)]', `${species?.name ?? selected.speciesId} · Nv.${selected.level}`),
        createElementBadge(selected.element),
      );
      row1.append(
        identity,
        createBtn(
          selected.isDead ? 'Caído en combate' : selected.inActiveSquad ? 'Quitar del equipo' : 'Añadir al equipo',
          `px-3 py-1.5 text-[11px] font-semibold ${
            selected.isDead
              ? 'ms-btn-secondary opacity-50 cursor-not-allowed'
              : selected.inActiveSquad
                ? 'ms-btn-secondary text-[var(--ui-amber)] cursor-pointer'
                : 'ms-btn-sage cursor-pointer'
          }`,
          () => callbacks.onToggleSquad(selected.id),
          { disabled: selected.isDead },
        ),
      );
      topSummary.appendChild(row1);

      const xpLine = el('div', 'flex items-center justify-between text-[11px] text-[var(--ui-mist)] ms-mono');
      xpLine.textContent = `EXP ${selected.xp}/${selected.nextLevelXp} · Entrenos ${selected.trainingCount}/${TRAINING_CONFIG.maxTrainingsPerMonster}`;
      topSummary.append(xpLine, createBar(selected.xp, selected.nextLevelXp, 'var(--ui-teal)', 'h-1.5'));
      scrollArea.appendChild(topSummary);

      // Evolution banner if eligible
      if (!selected.isDead && canMonsterEvolve(selected)) {
        const evoId = getEvolutionTargetSpeciesId(selected.speciesId);
        const evoSpecies = evoId ? getMonsterSpecies(evoId) : undefined;
        const evoBanner = el('div', 'ms-band py-2.5 px-3 flex items-center justify-between gap-2');
        const evoText = el('div', 'flex flex-col gap-0.5 min-w-0');
        evoText.append(
          el('span', 'ms-display text-xs font-semibold text-[var(--ui-amber-bright)]', 'Metamorfosis disponible'),
          el('span', 'text-[11px] text-[var(--ui-mist)] truncate', `Puede evolucionar en ${evoSpecies?.name ?? evoId ?? 'forma superior'}`),
        );
        evoBanner.append(
          evoText,
          createBtn(
            'Evolucionar',
            'ms-btn-primary px-3 py-1.5 text-[11px] font-bold cursor-pointer shrink-0',
            () => callbacks.onEvolve(selected.id),
          ),
        );
        scrollArea.appendChild(evoBanner);
      }

      // 8 Stats Ledger
      const statGrid = el('div', 'ms-stat-ledger p-3 grid grid-cols-4 gap-2 text-[11px] text-[var(--ui-cream)] ms-mono');
      statGrid.dataset.ui = 'monster-stat-grid';
      statGrid.innerHTML = `
        <div><span class="text-[var(--ui-sage)]">PV</span> ${selected.hp}/${selected.maxHp}</div>
        <div><span class="text-[var(--ui-teal)]">PM</span> ${selected.mp}/${selected.maxMp}</div>
        <div><span class="text-[var(--ui-mist)]">ATQ</span> ${selected.physicalAttack}</div>
        <div><span class="text-[var(--ui-mist)]">DEF</span> ${selected.physicalDefense}</div>
        <div><span class="text-[var(--ui-mist)]">D.MEN</span> ${selected.mentalDefense}</div>
        <div><span class="text-[var(--ui-amber)]">AGI</span> ${selected.agility}</div>
        <div><span class="text-[var(--ui-mist)]">ACT</span> ${selected.actionPower}</div>
        <div><span class="text-[var(--ui-coral)]">ELEM</span> ${selected.elementalPower}</div>
      `;
      scrollArea.appendChild(statGrid);

      // 5 Behavior Params
      const delay = computeSummonDelayTurns(selected.behavior.summonSpeed);
      scrollArea.appendChild(createArtDivider(`Temperamento · Invocación ${delay === 0 ? 'inmediata' : `${delay} ronda${delay > 1 ? 's' : ''}`}`));
      const behBox = el('div', 'flex flex-col gap-2');
      const behItems: [string, number][] = [
        ['Voluntad de combate', selected.behavior.willToFight],
        ['Velocidad de invocación', selected.behavior.summonSpeed],
        ['Obediencia', selected.behavior.obedience],
        ['Agresividad', selected.behavior.aggressiveness],
        ['Tendencia defensiva', selected.behavior.defensiveness],
      ];
      for (const [bLabel, bVal] of behItems) {
        const line = el('div', 'grid grid-cols-[150px_1fr_34px] items-center gap-2 text-[11px]');
        line.append(
          el('span', 'truncate text-[var(--ui-mist)]', bLabel),
          createBar(bVal, 100, 'var(--ui-amber)', 'h-1.5'),
          el('span', 'text-right ms-mono text-[var(--ui-cream)]', String(bVal)),
        );
        behBox.appendChild(line);
      }
      scrollArea.appendChild(behBox);

      // Skills (zero pill clutter)
      scrollArea.appendChild(createArtDivider('Habilidades y competencias'));
      const skList = el('div', 'flex flex-col divide-y divide-[var(--ui-border)]/40');
      for (const skId of selected.skills) {
        const sk = getSkillDef(skId);
        if (!sk) continue;
        const tag = getDamageTypeLabel(sk.damageType);
        const rank = selected.competencies[skId] ?? 1;
        const row = el('div', 'flex items-center justify-between py-2 gap-2');
        const left = el('div', 'min-w-0');
        const headLine = el('div', 'flex items-center gap-2');
        headLine.append(
          el('span', 'font-semibold text-xs text-[var(--ui-cream)] truncate', sk.name),
          el('span', `text-[10px] font-semibold uppercase tracking-wider ${tag.toneClass}`, tag.label),
        );
        left.append(
          headLine,
          el('div', 'text-[10px] text-[var(--ui-mist)] truncate mt-0.5', `${sk.description} · PM ${sk.cost} · Alcance ${sk.range}`),
        );
        row.append(
          left,
          el('span', 'text-[10px] ms-mono font-semibold text-[var(--ui-amber)] shrink-0', `Rango ${rank}/5`),
        );
        skList.appendChild(row);
      }
      scrollArea.appendChild(skList);

      // Incubation History
      scrollArea.appendChild(createArtDivider('Linaje de incubación'));
      const hist = selected.incubationHistory;
      const usedSolNames = hist.solutionsUsed.map((id) => getSolutionDef(id)?.name ?? id);
      const histBox = el('div', 'text-[11px] text-[var(--ui-mist)] flex flex-col gap-1 leading-relaxed');
      histBox.append(
        el('div', '', `Semilla: ${hist.seedName} · Temperatura ${hist.temperature} · Día ${hist.incubatedAtDay}`),
        el('div', '', `Soluciones: ${usedSolNames.length > 0 ? usedSolNames.join(', ') : 'Ninguna'}`),
        el('div', '', `Mutación: ${hist.mutation.occurred ? hist.mutation.variantName ?? 'Sí' : 'Forma estándar'} · ${hist.mutation.statBoostSummary}`),
      );
      scrollArea.appendChild(histBox);

      // Rename + Release
      const manageRow = el('div', 'flex gap-2 items-center pt-1');
      const renameIn = document.createElement('input');
      renameIn.type = 'text';
      renameIn.maxLength = 18;
      renameIn.value = selected.name;
      renameIn.setAttribute('aria-label', 'Editar nombre del monstruo');
      renameIn.className = 'flex-1 px-2.5 py-1.5 text-xs font-medium';
      manageRow.append(
        renameIn,
        createBtn(
          'Renombrar',
          'ms-btn-secondary px-3 py-1.5 text-xs font-semibold cursor-pointer',
          () => callbacks.onRename(selected.id, renameIn.value),
        ),
        createBtn(
          'Liberar',
          'ms-btn-coral px-3 py-1.5 text-xs font-semibold cursor-pointer',
          () => callbacks.onRelease(selected.id),
        ),
      );
      scrollArea.appendChild(manageRow);
    } else if (activeTab === 'entrenar') {
      const info = el('div', 'ms-stat-ledger px-3 py-2 flex justify-between items-center text-xs');
      info.append(
        el('span', 'text-[var(--ui-mist)] ms-mono', `Sesiones: ${selected.trainingCount}/${TRAINING_CONFIG.maxTrainingsPerMonster}`),
        el('span', 'text-[var(--ui-amber-bright)] ms-mono font-semibold', `${state.coins} oro`),
      );
      scrollArea.appendChild(info);

      const focuses: [TrainingFocus, string, string][] = [
        ['physical', 'Entrenamiento Físico', '+3 ATQ Fís · +2 DEF Fís · +1 ACT · +35 EXP'],
        ['mental', 'Entrenamiento Mental', '+3 Pod. Elem · +3 DEF Men · +1 ACT · +35 EXP'],
        ['agility', 'Entrenamiento de Agilidad', '+3 Agilidad · +2 ACT · +2 Obediencia · +35 EXP'],
        ['vitality', 'Entrenamiento de Vitalidad', '+6 PV Máx · +1 DEF Fís · +2 Voluntad · +35 EXP'],
      ];
      const trainList = el('div', 'flex flex-col divide-y divide-[var(--ui-border)]/45');
      for (const [fKey, fLabel, fDesc] of focuses) {
        const canTrain =
          !selected.isDead &&
          selected.trainingCount < TRAINING_CONFIG.maxTrainingsPerMonster &&
          state.coins >= TRAINING_CONFIG.coinCost;
        const row = el('div', 'py-2.5 flex items-center justify-between gap-2');
        const txt = el('div', 'min-w-0');
        txt.innerHTML = `<div class="text-xs font-semibold text-[var(--ui-cream)]">${fLabel}</div><div class="text-[10px] text-[var(--ui-mist)] mt-0.5">${fDesc}</div>`;
        row.append(
          txt,
          createBtn(
            `Entrenar · ${TRAINING_CONFIG.coinCost} oro`,
            `px-3 py-1.5 text-[11px] font-bold shrink-0 ${
              canTrain ? 'ms-btn-primary cursor-pointer' : 'ms-btn-secondary opacity-45 cursor-not-allowed'
            }`,
            () => callbacks.onTrainStat(selected.id, fKey),
            { disabled: !canTrain },
          ),
        );
        trainList.appendChild(row);
      }
      scrollArea.appendChild(trainList);

      // Unlock next skill
      scrollArea.appendChild(createArtDivider('Maestría técnica'));
      const nextSkillId = species?.unlockableSkills.find((sk) => !selected.skills.includes(sk));
      const nextSkillDef = nextSkillId ? getSkillDef(nextSkillId) : undefined;
      const canUnlock = !selected.isDead && Boolean(nextSkillDef) && state.coins >= TRAINING_CONFIG.unlockSkillCostCoins;
      const unlockRow = el('div', 'ms-band py-2.5 px-3 flex items-center justify-between gap-2');
      unlockRow.append(
        el(
          'div',
          'text-xs text-[var(--ui-cream)]',
          nextSkillDef ? `Siguiente técnica nativa: ${nextSkillDef.name}` : 'Todas las técnicas nativas aprendidas.',
        ),
        createBtn(
          nextSkillDef ? `Aprender · ${TRAINING_CONFIG.unlockSkillCostCoins} oro` : 'Completo',
          `px-3 py-1.5 text-[11px] font-bold shrink-0 ${
            canUnlock ? 'ms-btn-sage cursor-pointer' : 'ms-btn-secondary opacity-45 cursor-not-allowed'
          }`,
          () => callbacks.onUnlockSkill(selected.id),
          { disabled: !canUnlock },
        ),
      );
      scrollArea.appendChild(unlockRow);

      // Upgrade skill competencies
      const compHeader = el('div', 'text-[11px] font-semibold text-[var(--ui-mist)] pt-1', `Refinar competencia · ${TRAINING_CONFIG.competencyCostCoins} oro por rango`);
      scrollArea.appendChild(compHeader);
      const compList = el('div', 'flex flex-col divide-y divide-[var(--ui-border)]/45');
      for (const skId of selected.skills) {
        const sk = getSkillDef(skId);
        if (!sk) continue;
        const rank = selected.competencies[skId] ?? 1;
        const canUp = !selected.isDead && rank < TRAINING_CONFIG.maxSkillCompetency && state.coins >= TRAINING_CONFIG.competencyCostCoins;
        const row = el('div', 'flex items-center justify-between py-2 gap-2');
        row.append(
          el('span', 'text-xs text-[var(--ui-cream)]', `${sk.name} · Rango ${rank}/${TRAINING_CONFIG.maxSkillCompetency}`),
          createBtn(
            rank >= TRAINING_CONFIG.maxSkillCompetency ? 'Máx.' : '+1 Rango',
            `px-2.5 py-1 text-[11px] font-semibold shrink-0 ${
              canUp ? 'ms-btn-teal cursor-pointer' : 'ms-btn-secondary opacity-45 cursor-not-allowed'
            }`,
            () => callbacks.onUpgradeCompetency(selected.id, skId),
            { disabled: !canUp },
          ),
        );
        compList.appendChild(row);
      }
      scrollArea.appendChild(compList);
    } else {
      // Comparar tab
      const others = state.monsters.filter((m) => m.id !== selected.id);
      if (others.length === 0) {
        scrollArea.appendChild(
          el('div', 'py-8 text-center text-[var(--ui-mist)]', 'Incuba una segunda criatura para comparar atributos.'),
        );
      } else {
        const selWrap = el('div', 'flex items-center gap-2.5');
        selWrap.appendChild(el('label', 'text-xs text-[var(--ui-mist)] shrink-0', 'Comparar con'));
        const selectEl = document.createElement('select');
        selectEl.className = 'flex-1 px-2.5 py-1.5 text-xs font-medium';
        selectEl.setAttribute('aria-label', 'Elegir monstruo para comparar');
        for (const o of others) {
          const opt = document.createElement('option');
          opt.value = o.id;
          opt.textContent = `${o.name} (Nv.${o.level})`;
          if (o.id === compareId) opt.selected = true;
          selectEl.appendChild(opt);
        }
        selectEl.addEventListener('change', () => {
          compareId = selectEl.value;
          render(container, state);
        });
        selWrap.appendChild(selectEl);
        scrollArea.appendChild(selWrap);

        const target = others.find((m) => m.id === compareId) ?? others[0];
        const delta = compareMonsters(selected, target);
        const rows: [string, number, number, number][] = [
          ['PV Máx', selected.maxHp, target.maxHp, delta.hp],
          ['PM Máx', selected.maxMp, target.maxMp, delta.mp],
          ['Ataque Físico', selected.physicalAttack, target.physicalAttack, delta.physicalAttack],
          ['Defensa Física', selected.physicalDefense, target.physicalDefense, delta.physicalDefense],
          ['Defensa Mental', selected.mentalDefense, target.mentalDefense, delta.mentalDefense],
          ['Agilidad', selected.agility, target.agility, delta.agility],
          ['Poder Actuación', selected.actionPower, target.actionPower, delta.actionPower],
          ['Poder Elemental', selected.elementalPower, target.elementalPower, delta.elementalPower],
        ];
        const table = el('div', 'ms-stat-ledger p-3 flex flex-col gap-1.5 text-[11px] ms-mono');
        const head = el('div', 'grid grid-cols-4 font-semibold text-[var(--ui-amber)] border-b border-[var(--ui-border)] pb-1.5');
        head.innerHTML = `<div>Atributo</div><div class="text-right">${selected.name}</div><div class="text-right">${target.name}</div><div class="text-right">Dif.</div>`;
        table.appendChild(head);
        for (const [label, a, b, d] of rows) {
          const r = el('div', 'grid grid-cols-4 text-[var(--ui-cream)] py-0.5');
          const dClass = d > 0 ? 'text-[var(--ui-sage)]' : d < 0 ? 'text-[var(--ui-coral)]' : 'text-[var(--ui-mist)]';
          r.innerHTML = `<div>${label}</div><div class="text-right">${a}</div><div class="text-right text-[var(--ui-mist)]">${b}</div><div class="text-right ${dClass}">${d > 0 ? `+${d}` : d}</div>`;
          table.appendChild(r);
        }
        scrollArea.appendChild(table);
      }
    }

    split.appendChild(detailCol);
    container.appendChild(panel);
  };

  return { mount: render };
}
