import { getReachableTiles, getTilesInRange, manhattanDist } from '../combat/CombatGrid';
import { countSideMonsters, getActiveUnit } from '../combat/TacticalCombatEngine';
import type { TacticalOrder } from '../combat/types';
import type { CombatUiMode, MonsterSeedGameState } from '../core/GameState';
import { getSeedDef } from '../incubation/SeedDatabase';
import { getSolutionDef } from '../incubation/SolutionDatabase';
import { computeSummonDelayTurns } from '../monsters/MonsterStats';
import { getAllItems, getItemDef } from '../progression/InventorySystem';
import { createBar, createBtn, el, getElementMeta } from './uiHelpers';

export interface CombatUiCallbacks {
  onSetMode: (mode: CombatUiMode) => void;
  onSelectSummonMonster: (monsterId: string) => void;
  onSelectItem: (itemId: string) => void;
  onGiveOrder: (order: TacticalOrder) => void;
  onTileAction: (gx: number, gz: number) => void;
  onEndTurn: () => void;
  onFinalizeCombat: () => void;
}

export interface CombatUiController {
  mount: (container: HTMLElement, state: MonsterSeedGameState) => void;
}

const ORDER_DEFS: { id: TacticalOrder; label: string; desc: string }[] = [
  { id: 'attack', label: 'Atacar', desc: 'Busca y golpea enemigos cercanos.' },
  { id: 'defend', label: 'Defender', desc: 'Protege al Invocador y usa escudos.' },
  { id: 'hold', label: 'Mantener', desc: 'No avanza; ataca si hay alcance.' },
  { id: 'advance', label: 'Avanzar', desc: 'Presiona hacia el frente enemigo.' },
  { id: 'focus_target', label: 'Priorizar', desc: 'Concentra fuego en enemigos débiles.' },
];

export function createCombatUI(callbacks: CombatUiCallbacks): CombatUiController {
  let ordersDrawerOpen = false;

  const mount = (container: HTMLElement, state: MonsterSeedGameState) => {
    container.innerHTML = '';
    const cs = state.combatState;
    if (!cs) return;

    const root = el('div', 'absolute inset-0 z-30 flex flex-col justify-between p-2 md:p-4 pointer-events-none text-xs font-bold');
    root.dataset.ui = 'combat-overlay';

    // TOP STRIP: Turn Queue + Encounter Title + Battle Log
    const topZone = el('div', 'flex flex-col md:flex-row md:items-start justify-between gap-2.5 w-full');
    topZone.dataset.ui = 'combat-top';

    const queueBox = el('div', 'pixel-panel px-3 py-2 flex flex-col gap-1.5 pointer-events-auto max-w-full md:max-w-[62%] bg-[var(--c0)] border-2 border-[var(--c1)] shadow-lg');
    queueBox.dataset.ui = 'turn-queue';
    const qHead = el('div', 'flex items-center justify-between gap-3 text-xs');
    const active = getActiveUnit(cs);
    qHead.append(
      el('span', 'text-[var(--c24)] font-bold truncate tracking-wide', `⚔️ ${cs.title} · Ronda ${cs.round}`),
      el(
        'span',
        'px-2 py-0.5 bg-[var(--c25)] text-[var(--c1)] border border-[var(--c1)] text-[11px] shrink-0 font-bold',
        active ? `Turno: ${active.name}` : 'Resolviendo...',
      ),
    );
    queueBox.appendChild(qHead);

    // Visual Turn Queue ordered by agility
    const qStrip = el('div', 'flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin');
    cs.turnQueue.slice(0, 8).forEach((uid, idx) => {
      const u = cs.units.find((unit) => unit.unitId === uid && unit.alive);
      if (!u) return;
      const isNow = idx === 0;
      const badge = createBtn(
        `${isNow ? '▶ ' : ''}${u.name} (${u.agility})`,
        `px-2 py-1 border-2 text-[10px] shrink-0 cursor-pointer transition-transform font-bold ${
          isNow
            ? 'bg-[var(--c24)] border-[var(--c1)] text-[var(--c4)] shadow-md scale-105'
            : u.team === 'player'
              ? 'bg-[var(--c57)] border-[var(--c1)] text-[var(--c4)]'
              : 'bg-[var(--c48)] border-[var(--c1)] text-[var(--c4)]'
        }`,
        () => callbacks.onTileAction(u.gx, u.gz),
        { title: `Inspeccionar a ${u.name}` },
      );
      qStrip.appendChild(badge);
    });
    queueBox.appendChild(qStrip);
    topZone.appendChild(queueBox);

    // Inspected Unit + Compact Log (Top-Right)
    const rightInfo = el('div', 'flex flex-col gap-2 md:w-[320px] pointer-events-auto');
    rightInfo.dataset.ui = 'combat-info';
    const inspected =
      cs.units.find((u) => u.unitId === state.inspectedUnitId && u.alive) ??
      active ??
      cs.units.find((u) => u.isSummoner);

    if (inspected) {
      const elMeta = getElementMeta(inspected.element);
      const card = el('div', 'pixel-panel px-3 py-2 flex flex-col gap-1.5 bg-[var(--c0)] border-2 border-[var(--c1)] shadow-lg');
      const r1 = el('div', 'flex items-center justify-between gap-1');
      r1.append(
        el('span', 'text-xs font-bold truncate text-[var(--c4)]', `${inspected.name} (${inspected.gx},${inspected.gz})`),
        el('span', `px-1.5 py-0.5 text-[10px] border border-[var(--c1)] ${elMeta.bgClass} ${elMeta.textClass}`, elMeta.label),
      );
      const r2 = el('div', 'grid grid-cols-2 gap-2 text-[10px] tabular-nums');
      const hpBox = el('div', 'flex flex-col gap-0.5');
      hpBox.append(el('span', 'text-[var(--c16)]', `PV ${inspected.hp}/${inspected.maxHp}`), createBar(inspected.hp, inspected.maxHp, 'var(--c18)', 'h-2'));
      const mpBox = el('div', 'flex flex-col gap-0.5');
      mpBox.append(el('span', 'text-[var(--c16)]', `PM ${inspected.mp}/${inspected.maxMp}`), createBar(inspected.mp, inspected.maxMp, 'var(--c57)', 'h-2'));
      r2.append(hpBox, mpBox);
      const extra = el(
        'div',
        'text-[10px] text-[var(--c16)] flex justify-between font-bold pt-0.5 border-t border-[var(--c16)]',
        undefined,
      );
      extra.innerHTML = `<span>${inspected.isSummoner ? 'Invocador' : `Orden: ${inspected.order}`}</span><span>ATQ ${inspected.physicalAttack} · AGI ${inspected.agility}</span>`;
      card.append(r1, r2, extra);
      rightInfo.appendChild(card);
    }

    const logBox = el('div', 'pixel-panel bg-[var(--c0)] text-[var(--c4)] border-2 border-[var(--c1)] px-3 py-2 max-h-[84px] overflow-y-auto text-[10px] leading-relaxed flex flex-col gap-1 shadow-md');
    logBox.dataset.ui = 'combat-log';
    for (const line of cs.log.slice(-3)) {
      logBox.appendChild(el('div', 'border-b border-[var(--c30)] pb-0.5 last:border-0', line));
    }
    rightInfo.appendChild(logBox);
    topZone.appendChild(rightInfo);
    root.appendChild(topZone);

    // VICTORY / DEFEAT OVERLAY
    if (cs.isOver) {
      const overlay = el('div', 'pointer-events-auto flex items-center justify-center my-auto inset-0 absolute bg-black/50 z-40');
      overlay.dataset.ui = 'combat-result';
      const modal = el('div', 'pixel-panel w-full max-w-[420px] p-5 flex flex-col gap-3 text-center bg-[var(--c0)] border-4 border-[var(--c1)] shadow-2xl');
      const win = cs.winner === 'player';
      modal.append(
        el(
          'div',
          `p-3 border-2 border-[var(--c1)] text-base font-bold tracking-wider ${win ? 'bg-[var(--c43)] text-[var(--c4)] shadow-lg' : 'bg-[var(--c48)] text-[var(--c4)]'}`,
          win ? '★ ¡VICTORIA TÁCTICA! ★' : '† DERROTA EN COMBATE †',
        ),
      );
      if (win) {
        const rewardLines = el('div', 'pixel-panel bg-[var(--c55)] border-2 border-[var(--c16)] p-3 flex flex-col gap-1.5 text-xs text-left');
        rewardLines.append(
          el('div', 'font-bold text-[var(--c1)]', `Recompensas: +${cs.rewardCoins} oro · +${cs.rewardXp} EXP`),
        );
        if (cs.rewardSeedId) {
          const sd = getSeedDef(cs.rewardSeedId);
          rewardLines.appendChild(el('div', 'text-[var(--c43)] font-bold', `+ Semilla obtenida: ${sd?.name ?? cs.rewardSeedId}`));
        }
        if (cs.rewardSolutionId) {
          const sol = getSolutionDef(cs.rewardSolutionId);
          rewardLines.appendChild(el('div', 'text-[var(--c57)] font-bold', `+ Solución obtenida: ${sol?.name ?? cs.rewardSolutionId}`));
        }
        if (cs.unlocksZone && !state.unlockedZones.includes(cs.unlocksZone)) {
          rewardLines.appendChild(el('div', 'text-[var(--c24)] font-bold animate-pulse', '✦ ¡Nueva zona desbloqueada: Senda del Bosque!'));
        }
        modal.appendChild(rewardLines);
      } else {
        modal.appendChild(el('div', 'text-xs text-[var(--c16)] py-2', 'El Invocador ha regresado al pueblo para reponerse de las heridas.'));
      }

      if (cs.deadPlayerMonsterIds.length > 0) {
        const names = cs.deadPlayerMonsterIds
          .map((id) => state.monsters.find((m) => m.id === id)?.name ?? id)
          .join(', ');
        modal.appendChild(
          el(
            'div',
            'p-2.5 bg-[var(--c30)] text-[var(--c4)] border-2 border-[var(--c48)] text-xs font-bold',
            cs.permadeathEnabled
              ? `⚠️ Muerte definitiva activada · Caídos: ${names}`
              : `Caídos en batalla (reanimados con 1 PV): ${names}`,
          ),
        );
      }

      modal.appendChild(
        createBtn(
          'Continuar aventura',
          'w-full py-3 bg-[var(--c24)] border-2 border-[var(--c1)] text-[var(--c4)] text-xs font-bold cursor-pointer hover:scale-[1.02] transition-transform shadow-md',
          callbacks.onFinalizeCombat,
        ),
      );
      overlay.appendChild(modal);
      root.appendChild(overlay);
      container.appendChild(root);
      return;
    }

    // BOTTOM BAR: Contextual Mode Drawers + Summoner Commands
    const bottomZone = el('div', 'flex flex-col gap-2 items-center w-full pointer-events-none');
    bottomZone.dataset.ui = 'combat-controls';
    const isSummonerTurn = Boolean(active && active.isSummoner);

    if (isSummonerTurn && active) {
      if (ordersDrawerOpen) {
        const ordDrawer = el('div', 'pointer-events-auto pixel-panel p-3.5 w-full max-w-[580px] flex flex-col gap-2 bg-[var(--c0)] border-4 border-[var(--c1)] shadow-2xl');
        const ordHead = el('div', 'flex justify-between items-center');
        ordHead.append(
          el('span', 'text-xs font-bold text-[var(--c1)]', `✦ Órdenes tácticas (Actual: ${ORDER_DEFS.find((o) => o.id === cs.selectedOrder)?.label ?? cs.selectedOrder})`),
          createBtn('Cerrar', 'px-2.5 py-1 bg-[var(--c55)] border-2 border-[var(--c1)] text-[11px] cursor-pointer font-bold', () => {
            ordersDrawerOpen = false;
            mount(container, state);
          }),
        );
        ordDrawer.appendChild(ordHead);
        const ordGrid = el('div', 'grid grid-cols-1 sm:grid-cols-5 gap-1.5');
        for (const od of ORDER_DEFS) {
          const cur = cs.selectedOrder === od.id;
          ordGrid.appendChild(
            createBtn(
              od.label,
              `p-2 border-2 text-[11px] font-bold cursor-pointer transition-transform ${
                cur ? 'bg-[var(--c24)] border-[var(--c1)] text-[var(--c4)] shadow-md scale-105' : 'bg-[var(--c55)] border-[var(--c16)] text-[var(--c15)] hover:border-[var(--c1)]'
              }`,
              () => {
                ordersDrawerOpen = false;
                callbacks.onGiveOrder(od.id);
              },
              { title: od.desc },
            ),
          );
        }
        ordDrawer.appendChild(ordGrid);
        bottomZone.appendChild(ordDrawer);
      } else if (state.combatUiMode === 'summon') {
        const sumDrawer = el('div', 'pointer-events-auto pixel-panel p-3.5 w-full max-w-[580px] flex flex-col gap-2 bg-[var(--c0)] border-4 border-[var(--c1)] shadow-2xl');
        const deployedCount = countSideMonsters(cs, 'player');
        const sHead = el('div', 'flex justify-between items-center');
        sHead.append(
          el('span', 'text-xs font-bold text-[var(--c1)]', `✦ Invocar criatura (${deployedCount}/${cs.summonLimitPerSide} en campo)`),
          createBtn('Cancelar', 'px-2.5 py-1 bg-[var(--c55)] border-2 border-[var(--c1)] text-[11px] cursor-pointer font-bold', () =>
            callbacks.onSetMode('idle'),
          ),
        );
        sumDrawer.appendChild(sHead);

        const aliveMonsters = state.monsters.filter((m) => !m.isDead);
        const ordered = [
          ...aliveMonsters.filter((m) => m.inActiveSquad),
          ...aliveMonsters.filter((m) => !m.inActiveSquad),
        ];

        const monRow = el('div', 'flex gap-2 overflow-x-auto pb-1.5 scrollbar-thin');
        for (const m of ordered) {
          const alreadyOut =
            cs.units.some((u) => u.alive && u.sourceMonsterId === m.id) ||
            cs.summonQueue.some((q) => q.monsterId === m.id);
          const delay = computeSummonDelayTurns(m.behavior.summonSpeed);
          const isSel = state.selectedSummonMonsterId === m.id;
          const b = createBtn(
            `${m.name} (${delay === 0 ? 'Inmed.' : `${delay}r`})`,
            `px-2.5 py-1.5 border-2 text-[11px] font-bold shrink-0 transition-transform ${
              alreadyOut
                ? 'bg-[var(--c13)] border-[var(--c11)] text-[var(--c11)] cursor-not-allowed opacity-60'
                : isSel
                  ? 'bg-[var(--c24)] border-[var(--c1)] text-[var(--c4)] cursor-pointer shadow-md scale-105'
                  : 'bg-[var(--c55)] border-[var(--c16)] text-[var(--c15)] cursor-pointer hover:border-[var(--c1)]'
            }`,
            () => callbacks.onSelectSummonMonster(m.id),
            { disabled: alreadyOut },
          );
          monRow.appendChild(b);
        }
        sumDrawer.appendChild(monRow);

        if (state.selectedSummonMonsterId) {
          const validSpots = getTilesInRange(cs.gridWidth, cs.gridHeight, active.gx, active.gz, 2).filter((p) => {
            const tile = cs.tiles[p.gz * cs.gridWidth + p.gx];
            const occ = cs.units.some((u) => u.alive && u.gx === p.gx && u.gz === p.gz);
            return Boolean(tile && tile.walkable && !occ);
          });
          const spotRow = el('div', 'flex flex-wrap items-center gap-1.5 text-[11px] pt-1 border-t border-[var(--c16)]');
          spotRow.appendChild(el('span', 'text-[var(--c16)] mr-1', 'Casilla de invocación:'));
          validSpots.slice(0, 6).forEach((p) => {
            spotRow.appendChild(
              createBtn(
                `(${p.gx},${p.gz})`,
                'px-2 py-1 bg-[var(--c57)] border-2 border-[var(--c1)] text-[var(--c4)] cursor-pointer font-bold hover:scale-105 transition-transform',
                () => callbacks.onTileAction(p.gx, p.gz),
              ),
            );
          });
          sumDrawer.appendChild(spotRow);
        }
        bottomZone.appendChild(sumDrawer);
      } else if (state.combatUiMode === 'move') {
        const reach = getReachableTiles(cs.tiles, cs.gridWidth, cs.gridHeight, cs.units, active);
        const mvDrawer = el('div', 'pointer-events-auto pixel-panel px-3.5 py-2.5 flex flex-wrap items-center gap-1.5 max-w-[580px] bg-[var(--c0)] border-2 border-[var(--c1)] shadow-xl');
        mvDrawer.appendChild(el('span', 'text-xs mr-2 font-bold text-[var(--c1)]', '✦ Selecciona casilla de destino:'));
        reach.slice(0, 6).forEach((p) => {
          mvDrawer.appendChild(
            createBtn(
              `(${p.gx},${p.gz})`,
              'px-2 py-1 bg-[var(--c57)] border-2 border-[var(--c1)] text-[var(--c4)] text-xs cursor-pointer font-bold hover:scale-105 transition-transform',
              () => callbacks.onTileAction(p.gx, p.gz),
            ),
          );
        });
        mvDrawer.appendChild(
          createBtn('Cancelar', 'px-2.5 py-1 bg-[var(--c55)] border-2 border-[var(--c1)] text-xs cursor-pointer font-bold', () =>
            callbacks.onSetMode('idle'),
          ),
        );
        bottomZone.appendChild(mvDrawer);
      } else if (state.combatUiMode === 'attack') {
        const enemiesAdj = cs.units.filter(
          (u) => u.alive && u.team === 'enemy' && manhattanDist(active.gx, active.gz, u.gx, u.gz) <= 1,
        );
        const atkDrawer = el('div', 'pointer-events-auto pixel-panel px-3.5 py-2.5 flex flex-wrap items-center gap-2 max-w-[580px] bg-[var(--c0)] border-2 border-[var(--c1)] shadow-xl');
        if (enemiesAdj.length === 0) {
          atkDrawer.appendChild(el('span', 'text-xs text-[var(--c24)] font-bold', '⚠️ Sin enemigos adyacentes a distancia 1.'));
        } else {
          atkDrawer.appendChild(el('span', 'text-xs font-bold text-[var(--c1)]', '✦ Objetivo cuerpo a cuerpo:'));
          enemiesAdj.forEach((en) => {
            atkDrawer.appendChild(
              createBtn(
                `${en.name} (${en.hp} PV)`,
                'px-2.5 py-1 bg-[var(--c48)] border-2 border-[var(--c1)] text-[var(--c4)] text-xs cursor-pointer font-bold hover:scale-105 transition-transform',
                () => callbacks.onTileAction(en.gx, en.gz),
              ),
            );
          });
        }
        atkDrawer.appendChild(
          createBtn('Cancelar', 'px-2.5 py-1 bg-[var(--c55)] border-2 border-[var(--c1)] text-xs cursor-pointer font-bold', () =>
            callbacks.onSetMode('idle'),
          ),
        );
        bottomZone.appendChild(atkDrawer);
      } else if (state.combatUiMode === 'item') {
        const itemDrawer = el('div', 'pointer-events-auto pixel-panel p-3.5 w-full max-w-[580px] flex flex-col gap-2 bg-[var(--c0)] border-4 border-[var(--c1)] shadow-2xl');
        const owned = getAllItems().filter((it) => (state.itemsInventory[it.id] ?? 0) > 0);
        const top = el('div', 'flex justify-between items-center');
        top.append(
          el('span', 'text-xs font-bold text-[var(--c1)]', '✦ Usar objeto consumible en combate'),
          createBtn('Cancelar', 'px-2.5 py-1 bg-[var(--c55)] border-2 border-[var(--c1)] text-[11px] cursor-pointer font-bold', () =>
            callbacks.onSetMode('idle'),
          ),
        );
        itemDrawer.appendChild(top);
        if (owned.length === 0) {
          itemDrawer.appendChild(el('div', 'text-xs text-[var(--c16)] py-1', 'No quedan objetos en la mochila.'));
        } else {
          const iRow = el('div', 'flex flex-wrap gap-1.5');
          for (const it of owned) {
            const isSel = state.selectedItemId === it.id;
            iRow.appendChild(
              createBtn(
                `${it.name} (x${state.itemsInventory[it.id]})`,
                `px-2.5 py-1.5 border-2 text-xs cursor-pointer font-bold ${
                  isSel ? 'bg-[var(--c24)] border-[var(--c1)] text-[var(--c4)] shadow-md' : 'bg-[var(--c55)] border-[var(--c16)] hover:border-[var(--c1)]'
                }`,
                () => callbacks.onSelectItem(it.id),
              ),
            );
          }
          itemDrawer.appendChild(iRow);
          if (state.selectedItemId) {
            const itDef = getItemDef(state.selectedItemId);
            const tRow = el('div', 'flex flex-wrap items-center gap-1.5 text-xs pt-1 border-t border-[var(--c16)]');
            tRow.appendChild(el('span', 'text-[var(--c16)] font-bold', `Aplicar ${itDef?.name ?? ''} sobre:`));
            for (const ally of cs.units.filter((u) => u.alive && u.team === 'player')) {
              tRow.appendChild(
                createBtn(
                  `${ally.name} (${ally.hp}/${ally.maxHp})`,
                  'px-2 py-1 bg-[var(--c43)] border-2 border-[var(--c1)] text-[var(--c4)] cursor-pointer font-bold hover:scale-105 transition-transform',
                  () => callbacks.onTileAction(ally.gx, ally.gz),
                ),
              );
            }
            itemDrawer.appendChild(tRow);
          }
        }
        bottomZone.appendChild(itemDrawer);
      } else if (state.combatUiMode === 'recover') {
        const recDrawer = el('div', 'pointer-events-auto pixel-panel px-3.5 py-2.5 flex flex-wrap items-center gap-2 max-w-[580px] bg-[var(--c0)] border-2 border-[var(--c1)] shadow-xl');
        const allies = cs.units.filter((u) => u.alive && u.team === 'player' && !u.isSummoner);
        if (allies.length === 0) {
          recDrawer.appendChild(el('span', 'text-xs text-[var(--c16)] font-bold', 'No hay monstruos aliados desplegados para retirar.'));
        } else {
          recDrawer.appendChild(el('span', 'text-xs font-bold text-[var(--c1)]', '✦ Retirar al bando a salvo:'));
          for (const a of allies) {
            recDrawer.appendChild(
              createBtn(
                `${a.name} (${a.hp}/${a.maxHp})`,
                'px-2.5 py-1 bg-[var(--c25)] border-2 border-[var(--c1)] text-[var(--c1)] text-xs cursor-pointer font-bold hover:scale-105 transition-transform',
                () => callbacks.onTileAction(a.gx, a.gz),
              ),
            );
          }
        }
        recDrawer.appendChild(
          createBtn('Cancelar', 'px-2.5 py-1 bg-[var(--c55)] border-2 border-[var(--c1)] text-xs cursor-pointer font-bold', () =>
            callbacks.onSetMode('idle'),
          ),
        );
        bottomZone.appendChild(recDrawer);
      }
    }

    // Main Command Bar (Ornate PS1 JRPG Tray)
    const cmdBar = el('div', 'pointer-events-auto pixel-panel px-4 py-2.5 flex flex-wrap items-center justify-center gap-2 max-w-full bg-[var(--c0)] border-4 border-[var(--c1)] shadow-2xl');
    cmdBar.dataset.ui = 'command-bar';
    if (!isSummonerTurn) {
      cmdBar.appendChild(
        el('span', 'px-4 py-1.5 text-xs font-bold text-[var(--c24)] tracking-wide animate-pulse', `⏳ Turno de IA: ${active?.name ?? 'criatura'}...`),
      );
    } else if (active) {
      const deployedCount = countSideMonsters(cs, 'player');
      const canMove = !active.hasMoved;
      const canAct = !active.hasActed;
      const canSummon = canAct && deployedCount < cs.summonLimitPerSide;

      const mkCmd = (label: string, modeActive: boolean, enabled: boolean, onClick: () => void) =>
        createBtn(
          label,
          `px-3 py-2 border-2 text-xs font-bold transition-transform ${
            !enabled
              ? 'bg-[var(--c13)] border-[var(--c11)] text-[var(--c11)] cursor-not-allowed opacity-50'
              : modeActive
                ? 'bg-[var(--c24)] border-[var(--c1)] text-[var(--c4)] cursor-pointer shadow-lg scale-105'
                : 'bg-[var(--c55)] border-[var(--c1)] text-[var(--c15)] cursor-pointer hover:bg-[var(--c57)] hover:text-[var(--c4)]'
          }`,
          onClick,
          { disabled: !enabled },
        );

      cmdBar.append(
        mkCmd('Mover', state.combatUiMode === 'move', canMove, () => {
          ordersDrawerOpen = false;
          callbacks.onSetMode(state.combatUiMode === 'move' ? 'idle' : 'move');
        }),
        mkCmd('Atacar', state.combatUiMode === 'attack', canAct, () => {
          ordersDrawerOpen = false;
          callbacks.onSetMode(state.combatUiMode === 'attack' ? 'idle' : 'attack');
        }),
        mkCmd(`Invocar (${deployedCount}/3)`, state.combatUiMode === 'summon', canSummon, () => {
          ordersDrawerOpen = false;
          callbacks.onSetMode(state.combatUiMode === 'summon' ? 'idle' : 'summon');
        }),
        mkCmd('Órdenes', ordersDrawerOpen, true, () => {
          ordersDrawerOpen = !ordersDrawerOpen;
          callbacks.onSetMode('idle');
          mount(container, state);
        }),
        mkCmd('Objeto', state.combatUiMode === 'item', canAct, () => {
          ordersDrawerOpen = false;
          callbacks.onSetMode(state.combatUiMode === 'item' ? 'idle' : 'item');
        }),
        mkCmd('Recuperar', state.combatUiMode === 'recover', canAct, () => {
          ordersDrawerOpen = false;
          callbacks.onSetMode(state.combatUiMode === 'recover' ? 'idle' : 'recover');
        }),
      );
      const finishTurnBtn = createBtn(
        'Finalizar Turno',
        'px-4 py-2 bg-[var(--c43)] border-2 border-[var(--c1)] text-[var(--c4)] text-xs font-bold cursor-pointer hover:scale-105 transition-transform shadow-md',
        () => {
          ordersDrawerOpen = false;
          callbacks.onEndTurn();
        },
      );
      finishTurnBtn.dataset.ui = 'finish-turn';
      cmdBar.appendChild(finishTurnBtn);
    }

    if (isSummonerTurn) {
      cmdBar.appendChild(
        el(
          'span',
          'px-2.5 py-1 bg-[var(--c55)] text-[var(--c25)] border border-[var(--c1)] text-[11px] font-bold tabular-nums',
          `Cursor (${state.combatCursor.gx},${state.combatCursor.gz})`,
        ),
      );
    }

    bottomZone.appendChild(cmdBar);
    root.appendChild(bottomZone);
    container.appendChild(root);
  };

  return { mount };
}
