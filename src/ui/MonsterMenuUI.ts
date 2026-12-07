import type { MonsterSeedGameState } from '../core/GameState';
import { getSolutionDef } from '../incubation/SolutionDatabase';
import { getMonsterSpecies, getSkillDef } from '../monsters/MonsterDatabase';
import { compareMonsters, computeSummonDelayTurns } from '../monsters/MonsterStats';
import { TRAINING_CONFIG, type TrainingFocus } from '../progression/TrainingSystem';
import { createBar, createBtn, el, getDamageTypeLabel, getElementMeta } from './uiHelpers';

export interface MonsterMenuCallbacks {
  onToggleSquad: (monsterId: string) => void;
  onRename: (monsterId: string, newName: string) => void;
  onRelease: (monsterId: string) => void;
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
      'pixel-panel w-full max-w-[760px] max-h-[88vh] p-3 flex flex-col gap-2.5 text-xs font-bold overflow-hidden pointer-events-auto',
    );
    panel.dataset.ui = 'monster-panel';

    // Header
    const header = el('div', 'flex items-center justify-between border-b border-[var(--c16)] pb-2 shrink-0');
    const titleWrap = el('div', 'flex flex-col');
    titleWrap.append(
      el('h2', 'text-sm md:text-base font-bold text-[var(--c15)]', 'Plantel y Entrenamiento'),
      el('span', 'text-[11px] text-[var(--c16)]', `Equipo activo: ${activeSquadCount}/3 · Total: ${state.monsters.length} · Oro: ${state.coins}`),
    );
    header.append(
      titleWrap,
      createBtn(
        'Cerrar',
        'px-2.5 py-1 bg-[var(--c55)] border-2 border-[var(--c1)] text-[var(--c15)] text-xs font-bold cursor-pointer',
        callbacks.onClose,
      ),
    );
    panel.appendChild(header);

    const split = el('div', 'flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-2.5 overflow-hidden');
    split.dataset.ui = 'monster-layout';
    panel.appendChild(split);

    // Left Roster Column
    const rosterCol = el('div', 'flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto pb-1 md:pr-1 shrink-0');
    rosterCol.dataset.ui = 'monster-roster';
    for (const m of state.monsters) {
      const isSel = m.id === selectedId;
      const elMeta = getElementMeta(m.element);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `min-w-[165px] md:min-w-0 p-2 text-left border-2 cursor-pointer flex flex-col gap-1 ${
        m.isDead
          ? 'bg-[var(--c30)] border-[var(--c48)] text-[var(--c4)] opacity-80'
          : isSel
            ? 'bg-[var(--c24)] border-[var(--c1)] text-[var(--c4)]'
            : 'bg-[var(--c55)] border-[var(--c16)] text-[var(--c15)]'
      }`;
      card.innerHTML = `
        <div class="flex items-center justify-between gap-1">
          <span class="truncate font-bold">${m.name}</span>
          <span class="text-[10px] px-1 ${elMeta.bgClass} ${elMeta.textClass}">${elMeta.label}</span>
        </div>
        <div class="flex items-center justify-between text-[10px] tabular-nums">
          <span>Nv.${m.level} · PV ${m.hp}/${m.maxHp}</span>
          <span>${m.isDead ? 'CAÍDO' : m.inActiveSquad ? '★ EQUIPO' : 'RESERVA'}</span>
        </div>
      `;
      card.addEventListener('click', () => {
        selectedId = m.id;
        render(container, state);
      });
      rosterCol.appendChild(card);
    }
    split.appendChild(rosterCol);

    // Right Detail Column
    const detailCol = el('div', 'flex-1 min-h-0 flex flex-col gap-2 overflow-hidden');
    detailCol.dataset.ui = 'monster-details';
    const selected = state.monsters.find((m) => m.id === selectedId);
    if (!selected) {
      detailCol.appendChild(el('div', 'p-4 text-center text-[var(--c16)]', 'No hay criaturas en el plantel.'));
      split.appendChild(detailCol);
      container.appendChild(panel);
      return;
    }

    // Tabs
    const tabRow = el('div', 'grid grid-cols-3 gap-1 shrink-0');
    const tabDefs: [typeof activeTab, string][] = [
      ['ficha', 'Características'],
      ['entrenar', 'Entrenamiento'],
      ['comparar', 'Comparar'],
    ];
    for (const [tId, tLabel] of tabDefs) {
      tabRow.appendChild(
        createBtn(
          tLabel,
          `py-1.5 border-2 text-xs font-bold cursor-pointer ${
            activeTab === tId
              ? 'bg-[var(--c24)] border-[var(--c1)] text-[var(--c4)]'
              : 'bg-[var(--c55)] border-[var(--c16)] text-[var(--c15)]'
          }`,
          () => {
            activeTab = tId;
            render(container, state);
          },
        ),
      );
    }
    detailCol.appendChild(tabRow);

    const scrollArea = el('div', 'flex-1 min-h-0 overflow-y-auto flex flex-col gap-2 pr-1');
    detailCol.appendChild(scrollArea);

    const species = getMonsterSpecies(selected.speciesId);

    if (activeTab === 'ficha') {
      // Top card with squad toggle
      const topCard = el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-2.5 flex flex-col gap-1.5');
      const row1 = el('div', 'flex items-center justify-between gap-2');
      row1.append(
        el('div', 'text-sm font-bold text-[var(--c15)]', `${selected.name} · ${species?.name ?? selected.speciesId} (Nv.${selected.level})`),
        createBtn(
          selected.isDead ? 'Caído en combate' : selected.inActiveSquad ? 'Quitar del Equipo' : 'Añadir al Equipo',
          `px-2 py-1 border-2 border-[var(--c1)] text-[11px] font-bold ${
            selected.isDead
              ? 'bg-[var(--c13)] text-[var(--c11)] cursor-not-allowed'
              : selected.inActiveSquad
                ? 'bg-[var(--c25)] text-[var(--c1)] cursor-pointer'
                : 'bg-[var(--c43)] text-[var(--c4)] cursor-pointer'
          }`,
          () => callbacks.onToggleSquad(selected.id),
          { disabled: selected.isDead },
        ),
      );
      topCard.appendChild(row1);

      const xpLine = el('div', 'flex items-center justify-between text-[10px] text-[var(--c16)] tabular-nums');
      xpLine.textContent = `EXP: ${selected.xp}/${selected.nextLevelXp} · Entrenamientos: ${selected.trainingCount}/${TRAINING_CONFIG.maxTrainingsPerMonster}`;
      topCard.append(xpLine, createBar(selected.xp, selected.nextLevelXp, 'var(--c57)', 'h-1.5'));
      scrollArea.appendChild(topCard);

      // 8 Stats
      const statGrid = el('div', 'bg-[var(--c0)] text-[var(--c4)] border-2 border-[var(--c1)] p-2 grid grid-cols-4 gap-1.5 text-[11px] tabular-nums');
      statGrid.dataset.ui = 'monster-stat-grid';
      statGrid.innerHTML = `
        <div>PV: ${selected.hp}/${selected.maxHp}</div>
        <div>PM: ${selected.mp}/${selected.maxMp}</div>
        <div>ATQ Fís: ${selected.physicalAttack}</div>
        <div>DEF Fís: ${selected.physicalDefense}</div>
        <div>DEF Men: ${selected.mentalDefense}</div>
        <div>Agilidad: ${selected.agility}</div>
        <div>Pod. Act: ${selected.actionPower}</div>
        <div>Pod. Elem: ${selected.elementalPower}</div>
      `;
      scrollArea.appendChild(statGrid);

      // 5 Behavior Params
      const behBox = el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-2 flex flex-col gap-1.5');
      const delay = computeSummonDelayTurns(selected.behavior.summonSpeed);
      behBox.appendChild(
        el(
          'div',
          'text-[11px] font-bold text-[var(--c15)]',
          `Comportamiento táctico (Materialización: ${delay === 0 ? 'Inmediata' : `${delay} ronda${delay > 1 ? 's' : ''}`})`,
        ),
      );
      const behItems: [string, number][] = [
        ['Voluntad de combate', selected.behavior.willToFight],
        ['Velocidad de invocación', selected.behavior.summonSpeed],
        ['Obediencia', selected.behavior.obedience],
        ['Agresividad', selected.behavior.aggressiveness],
        ['Tendencia defensiva', selected.behavior.defensiveness],
      ];
      for (const [bLabel, bVal] of behItems) {
        const line = el('div', 'grid grid-cols-[150px_1fr_30px] items-center gap-2 text-[10px]');
        line.append(
          el('span', 'truncate', bLabel),
          createBar(bVal, 100, 'var(--c24)', 'h-2'),
          el('span', 'text-right tabular-nums', String(bVal)),
        );
        behBox.appendChild(line);
      }
      scrollArea.appendChild(behBox);

      // Skills (Physical vs Magic vs Support)
      const skBox = el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-2 flex flex-col gap-1');
      skBox.appendChild(el('div', 'text-[11px] font-bold text-[var(--c15)]', 'Habilidades y Competencias'));
      for (const skId of selected.skills) {
        const sk = getSkillDef(skId);
        if (!sk) continue;
        const tag = getDamageTypeLabel(sk.damageType);
        const rank = selected.competencies[skId] ?? 1;
        const row = el('div', 'flex items-center justify-between bg-[var(--c4)] border border-[var(--c16)] p-1.5 gap-2');
        const left = el('div', 'min-w-0');
        left.innerHTML = `
          <div class="flex items-center gap-1.5">
            <span class="font-bold text-[11px] truncate">${sk.name}</span>
            <span class="px-1 text-[9px] ${tag.bgClass}">${tag.label}</span>
          </div>
          <div class="text-[10px] text-[var(--c16)] truncate">${sk.description} (PM ${sk.cost} · Alc ${sk.range})</div>
        `;
        row.append(left, el('span', 'text-[10px] font-bold px-1.5 py-0.5 bg-[var(--c55)] border border-[var(--c1)] shrink-0', `Comp. ${rank}/5`));
        skBox.appendChild(row);
      }
      scrollArea.appendChild(skBox);

      // Incubation History
      const hist = selected.incubationHistory;
      const histBox = el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-2 text-[10px] flex flex-col gap-0.5');
      const usedSolNames = hist.solutionsUsed.map((id) => getSolutionDef(id)?.name ?? id);
      histBox.append(
        el('div', 'text-[11px] font-bold text-[var(--c15)]', 'Historial de incubación'),
        el('div', '', `Semilla: ${hist.seedName} · Temp: ${hist.temperature} · Día ${hist.incubatedAtDay}`),
        el('div', '', `Soluciones: ${usedSolNames.length > 0 ? usedSolNames.join(', ') : 'Ninguna'}`),
        el('div', '', `Mutación: ${hist.mutation.occurred ? hist.mutation.variantName ?? 'Sí' : 'Ninguna'} (${hist.mutation.statBoostSummary})`),
      );
      scrollArea.appendChild(histBox);

      // Rename + Release
      const manageRow = el('div', 'flex gap-1.5 items-center');
      const renameIn = document.createElement('input');
      renameIn.type = 'text';
      renameIn.maxLength = 18;
      renameIn.value = selected.name;
      renameIn.setAttribute('aria-label', 'Editar nombre del monstruo');
      renameIn.className = 'flex-1 px-2 py-1 bg-[var(--c4)] border-2 border-[var(--c1)] text-[var(--c15)] text-xs font-bold';
      manageRow.append(
        renameIn,
        createBtn(
          'Renombrar',
          'px-2.5 py-1 bg-[var(--c25)] border-2 border-[var(--c1)] text-[var(--c1)] text-xs font-bold cursor-pointer',
          () => callbacks.onRename(selected.id, renameIn.value),
        ),
        createBtn(
          'Liberar',
          'px-2.5 py-1 bg-[var(--c48)] border-2 border-[var(--c1)] text-[var(--c4)] text-xs font-bold cursor-pointer',
          () => callbacks.onRelease(selected.id),
        ),
      );
      scrollArea.appendChild(manageRow);
    } else if (activeTab === 'entrenar') {
      const info = el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-2 flex justify-between items-center');
      info.append(
        el('span', '', `Sesiones: ${selected.trainingCount}/${TRAINING_CONFIG.maxTrainingsPerMonster}`),
        el('span', 'text-[var(--c24)]', `Oro: ${state.coins}`),
      );
      scrollArea.appendChild(info);

      const focuses: [TrainingFocus, string, string][] = [
        ['physical', 'Entrenamiento Físico', '+3 ATQ Fís, +2 DEF Fís, +1 ACT, +35 EXP'],
        ['mental', 'Entrenamiento Mental', '+3 Pod. Elem, +3 DEF Men, +1 ACT, +35 EXP'],
        ['agility', 'Entrenamiento de Agilidad', '+3 Agilidad, +2 ACT, +2 Obediencia, +35 EXP'],
        ['vitality', 'Entrenamiento de Vitalidad', '+6 PV Máx, +1 DEF Fís, +2 Voluntad, +35 EXP'],
      ];
      for (const [fKey, fLabel, fDesc] of focuses) {
        const canTrain =
          !selected.isDead &&
          selected.trainingCount < TRAINING_CONFIG.maxTrainingsPerMonster &&
          state.coins >= TRAINING_CONFIG.coinCost;
        const row = el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-2 flex items-center justify-between gap-2');
        const txt = el('div', 'min-w-0');
        txt.innerHTML = `<div class="text-xs font-bold">${fLabel}</div><div class="text-[10px] text-[var(--c16)]">${fDesc}</div>`;
        row.append(
          txt,
          createBtn(
            `Entrenar (${TRAINING_CONFIG.coinCost} oro)`,
            `px-2.5 py-1.5 border-2 border-[var(--c1)] text-[11px] font-bold shrink-0 ${
              canTrain ? 'bg-[var(--c24)] text-[var(--c4)] cursor-pointer' : 'bg-[var(--c13)] text-[var(--c11)] cursor-not-allowed'
            }`,
            () => callbacks.onTrainStat(selected.id, fKey),
            { disabled: !canTrain },
          ),
        );
        scrollArea.appendChild(row);
      }

      // Unlock next skill
      const nextSkillId = species?.unlockableSkills.find((sk) => !selected.skills.includes(sk));
      const nextSkillDef = nextSkillId ? getSkillDef(nextSkillId) : undefined;
      const canUnlock = !selected.isDead && Boolean(nextSkillDef) && state.coins >= TRAINING_CONFIG.unlockSkillCostCoins;
      const unlockCard = el('div', 'bg-[var(--c0)] text-[var(--c4)] border-2 border-[var(--c1)] p-2 flex items-center justify-between gap-2');
      unlockCard.append(
        el(
          'div',
          'text-[11px]',
          nextSkillDef ? `Siguiente técnica nativa: ${nextSkillDef.name}` : 'Todas las técnicas nativas aprendidas.',
        ),
        createBtn(
          nextSkillDef ? `Aprender (${TRAINING_CONFIG.unlockSkillCostCoins} oro)` : 'Completo',
          `px-2.5 py-1 border-2 border-[var(--c4)] text-[11px] font-bold shrink-0 ${
            canUnlock ? 'bg-[var(--c25)] text-[var(--c1)] cursor-pointer' : 'bg-[var(--c13)] text-[var(--c11)] cursor-not-allowed'
          }`,
          () => callbacks.onUnlockSkill(selected.id),
          { disabled: !canUnlock },
        ),
      );
      scrollArea.appendChild(unlockCard);

      // Upgrade skill competencies
      const compBox = el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-2 flex flex-col gap-1.5');
      compBox.appendChild(el('div', 'text-[11px] font-bold', `Mejorar competencia de habilidades (${TRAINING_CONFIG.competencyCostCoins} oro)`));
      for (const skId of selected.skills) {
        const sk = getSkillDef(skId);
        if (!sk) continue;
        const rank = selected.competencies[skId] ?? 1;
        const canUp = !selected.isDead && rank < TRAINING_CONFIG.maxSkillCompetency && state.coins >= TRAINING_CONFIG.competencyCostCoins;
        const row = el('div', 'flex items-center justify-between bg-[var(--c4)] border border-[var(--c16)] p-1.5');
        row.append(
          el('span', 'text-[11px]', `${sk.name} (Rango ${rank}/${TRAINING_CONFIG.maxSkillCompetency})`),
          createBtn(
            rank >= TRAINING_CONFIG.maxSkillCompetency ? 'Máx.' : '+1 Rango',
            `px-2 py-1 border border-[var(--c1)] text-[10px] font-bold ${
              canUp ? 'bg-[var(--c57)] text-[var(--c4)] cursor-pointer' : 'bg-[var(--c13)] text-[var(--c11)] cursor-not-allowed'
            }`,
            () => callbacks.onUpgradeCompetency(selected.id, skId),
            { disabled: !canUp },
          ),
        );
        compBox.appendChild(row);
      }
      scrollArea.appendChild(compBox);
    } else {
      // Comparar tab
      const others = state.monsters.filter((m) => m.id !== selected.id);
      if (others.length === 0) {
        scrollArea.appendChild(
          el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-3 text-center', 'Incuba un segundo monstruo para comparar estadísticas.'),
        );
      } else {
        const selWrap = el('div', 'flex items-center gap-2 bg-[var(--c55)] border border-[var(--c16)] p-2');
        selWrap.appendChild(el('label', 'text-[11px]', 'Comparar con:'));
        const selectEl = document.createElement('select');
        selectEl.className = 'flex-1 px-2 py-1 bg-[var(--c4)] border-2 border-[var(--c1)] text-xs font-bold';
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
        const table = el('div', 'bg-[var(--c0)] text-[var(--c4)] border-2 border-[var(--c1)] p-2 flex flex-col gap-1 text-[11px] tabular-nums');
        const head = el('div', 'grid grid-cols-4 font-bold text-[var(--c25)] border-b border-[var(--c16)] pb-1');
        head.innerHTML = `<div>Atributo</div><div class="text-right">${selected.name}</div><div class="text-right">${target.name}</div><div class="text-right">Dif.</div>`;
        table.appendChild(head);
        for (const [label, a, b, d] of rows) {
          const r = el('div', 'grid grid-cols-4');
          const dClass = d > 0 ? 'text-[var(--c42)]' : d < 0 ? 'text-[var(--c24)]' : 'text-[var(--c4)]';
          r.innerHTML = `<div>${label}</div><div class="text-right">${a}</div><div class="text-right">${b}</div><div class="text-right ${dClass}">${d > 0 ? `+${d}` : d}</div>`;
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
