import { getReachableTiles, getTilesInRange, manhattanDist } from '../combat/CombatGrid';
import { countSideMonsters, getActiveUnit } from '../combat/TacticalCombatEngine';
import type { TacticalOrder } from '../combat/types';
import type { CombatUiMode, MonsterSeedGameState } from '../core/GameState';
import { getSeedDef } from '../incubation/SeedDatabase';
import { getSolutionDef } from '../incubation/SolutionDatabase';
import { computeSummonDelayTurns } from '../monsters/MonsterStats';
import { getAllItems, getItemDef } from '../progression/InventorySystem';
import {
  createArtDivider,
  createBar,
  createBtn,
  createElementBadge,
  createElementSigilSvg,
  el,
} from './uiHelpers';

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

const ORDER_DEFS: { id: TacticalOrder; label: string; desc: string; icon: string }[] = [
  { id: 'attack', label: 'Atacar', desc: 'Busca objetivos cercanos', icon: '<path d="m14.5 17.5-6-6"/><path d="m13 19 6-6"/><path d="M16 16l4 4"/><path d="M19 21l2-2"/>' },
  { id: 'defend', label: 'Defender', desc: 'Protege al Invocador', icon: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>' },
  { id: 'hold', label: 'Mantener', desc: 'Conserva posición', icon: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>' },
  { id: 'advance', label: 'Avanzar', desc: 'Presiona el frente', icon: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>' },
  { id: 'focus_target', label: 'Priorizar', desc: 'Foco al más débil', icon: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>' },
];

const ORDER_SHORT: Record<TacticalOrder, string> = {
  attack: 'Atq.',
  defend: 'Def.',
  hold: 'Fijo',
  advance: 'Avz.',
  focus_target: 'Foco',
};

function createCombatSvg(paths: string, className = 'w-4 h-4 shrink-0'): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.85');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', className);
  svg.innerHTML = paths;
  return svg;
}

export function createCombatUI(callbacks: CombatUiCallbacks): CombatUiController {
  let ordersDrawerOpen = false;
  let logExpanded = false;
  const prevHpPctByUnit = new Map<string, number>();

  const mount = (container: HTMLElement, state: MonsterSeedGameState) => {
    container.innerHTML = '';
    const cs = state.combatState;
    if (!cs) {
      prevHpPctByUnit.clear();
      return;
    }

    const root = el('div', 'absolute inset-0 z-30 flex flex-col justify-between p-2 md:p-4 pointer-events-none text-xs');
    root.dataset.ui = 'combat-overlay';

    // TOP HUD: Compact Initiative Ribbon + Floating Target Readout
    const topZone = el('div', 'flex flex-col md:flex-row md:items-start justify-between gap-1.5 md:gap-3 w-full');
    topZone.dataset.ui = 'combat-top';

    const queueBox = el('div', 'hud-pill px-3 py-2 flex flex-col gap-1.5 pointer-events-auto max-w-full md:max-w-[56%]');
    queueBox.dataset.ui = 'turn-queue';
    const qHead = el('div', 'flex items-center justify-between gap-2 text-xs min-w-0');
    const active = getActiveUnit(cs);
    const activeLabel = el('span', 'text-[11px] font-semibold text-[var(--ui-cream)] shrink-0 whitespace-nowrap flex items-center gap-1.5');
    if (active) {
      activeLabel.append(
        createElementSigilSvg(active.element, 'w-3 h-3 shrink-0'),
        el('span', '', `Turno · ${active.name}`),
      );
    } else {
      activeLabel.textContent = 'Resolviendo...';
    }
    qHead.append(
      el('span', 'ms-display text-xs md:text-sm font-semibold text-[var(--ui-amber-bright)] truncate min-w-0', `${cs.title} · R${cs.round}`),
      activeLabel,
    );
    queueBox.appendChild(qHead);

    // Initiative Heraldry Ribbon (sigil + nombre completo legible + agilidad)
    const qStrip = el('div', 'flex items-center gap-1.5 overflow-x-auto pb-0.5');
    qStrip.dataset.ui = 'turn-strip';
    cs.turnQueue.slice(0, 7).forEach((uid, idx) => {
      const u = cs.units.find((unit) => unit.unitId === uid && unit.alive);
      if (!u) return;
      const isNow = idx === 0;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.dataset.ui = 'turn-chip';
      chip.dataset.team = u.team;
      chip.dataset.active = isNow ? 'true' : 'false';
      chip.title = `Inspeccionar a ${u.name}`;
      chip.setAttribute('aria-label', `${u.name}, agilidad ${u.agility}`);
      chip.className = 'ms-turn-chip px-2 py-1 text-[11px] font-semibold shrink-0 cursor-pointer whitespace-nowrap flex items-center gap-1.5';
      if (!isNow) {
        chip.appendChild(createElementSigilSvg(u.element, 'w-3 h-3 shrink-0'));
      } else {
        chip.appendChild(createCombatSvg('<polygon points="6,4 19,12 6,20" fill="currentColor" stroke="none"/>', 'w-2.5 h-2.5 shrink-0'));
      }
      chip.append(
        el('span', 'font-semibold', u.name),
        el('span', `ms-mono text-[10px] ${isNow ? 'opacity-80' : 'text-[var(--ui-mist)]'}`, String(u.agility)),
      );
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        callbacks.onTileAction(u.gx, u.gz);
      });
      qStrip.appendChild(chip);
    });
    queueBox.appendChild(qStrip);
    topZone.appendChild(queueBox);

    // Inspected Unit Readout + Collapsible Chronicle
    const rightInfo = el('div', 'flex flex-col gap-1.5 md:w-[392px] pointer-events-auto min-w-0');
    rightInfo.dataset.ui = 'combat-info';
    const inspected =
      cs.units.find((u) => u.unitId === state.inspectedUnitId && u.alive) ??
      active ??
      cs.units.find((u) => u.isSummoner);

    if (inspected) {
      const card = el('div', 'hud-pill px-3 py-2 flex flex-col gap-1.5 min-w-0');
      const r1 = el('div', 'flex items-center justify-between gap-2 min-w-0');
      const r1Left = el('div', 'flex items-center gap-2 min-w-0');
      r1Left.append(
        el('span', 'ms-display text-[13px] font-semibold truncate text-[var(--ui-cream)]', inspected.name),
        el('span', 'text-[10px] ms-mono text-[var(--ui-muted)] shrink-0', `(${inspected.gx},${inspected.gz})`),
        createElementBadge(inspected.element),
      );
      const r1Right = el(
        'span',
        'text-[10px] ms-mono text-[var(--ui-mist)] whitespace-nowrap shrink-0',
        `ATQ ${inspected.physicalAttack} · AGI ${inspected.agility}${inspected.isSummoner ? '' : ` · ${ORDER_SHORT[inspected.order]}`}`,
      );
      r1.append(r1Left, r1Right);

      const curHpPct = inspected.maxHp > 0 ? Math.max(0, Math.min(100, Math.round((inspected.hp / inspected.maxHp) * 100))) : 0;
      const prevHpPct = prevHpPctByUnit.get(inspected.unitId);
      prevHpPctByUnit.set(inspected.unitId, curHpPct);

      const r2 = el('div', 'grid grid-cols-2 gap-3 text-[10px] ms-mono');
      const hpBox = el('div', 'flex flex-col gap-1');
      const hpHead = el('div', 'flex justify-between items-center');
      hpHead.append(
        el('span', 'text-[var(--ui-sage)] font-semibold', 'PV'),
        el('span', 'text-[var(--ui-cream)] font-medium', `${inspected.hp}/${inspected.maxHp}`),
      );
      hpBox.append(hpHead, createBar(inspected.hp, inspected.maxHp, 'var(--ui-sage)', 'h-1.5', prevHpPct));

      const mpBox = el('div', 'flex flex-col gap-1');
      const mpHead = el('div', 'flex justify-between items-center');
      mpHead.append(
        el('span', 'text-[var(--ui-teal)] font-semibold', 'PM'),
        el('span', 'text-[var(--ui-cream)]/90 font-medium', `${inspected.mp}/${inspected.maxMp}`),
      );
      mpBox.append(mpHead, createBar(inspected.mp, inspected.maxMp, 'var(--ui-teal)', 'h-1.5'));

      r2.append(hpBox, mpBox);
      card.append(r1, r2);
      rightInfo.appendChild(card);
    }

    const latestLine = cs.log[cs.log.length - 1] ?? 'Arena preparada.';
    const logToggle = document.createElement('button');
    logToggle.type = 'button';
    logToggle.dataset.ui = 'combat-log';
    logToggle.setAttribute('aria-expanded', String(logExpanded));
    logToggle.className =
      'hud-pill px-3 py-1.5 text-left text-[11px] leading-snug text-[var(--ui-cream)]/90 flex flex-col gap-1 cursor-pointer w-full min-w-0';
    if (!logExpanded) {
      const row = el('div', 'flex items-center justify-between gap-2 w-full min-w-0');
      const leftText = el('span', 'flex items-center gap-1.5 truncate min-w-0 text-[var(--ui-mist)] font-medium');
      leftText.append(
        createCombatSvg('<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z"/>', 'w-3 h-3 shrink-0 text-[var(--ui-amber)]'),
        el('span', 'truncate', latestLine),
      );
      row.append(
        leftText,
        el('span', 'text-[10px] ms-mono text-[var(--ui-amber)] shrink-0 font-semibold', `Crónica · ${cs.log.length}`),
      );
      logToggle.appendChild(row);
    } else {
      const head = el('div', 'flex items-center justify-between gap-2 text-[10px] text-[var(--ui-amber)] font-semibold border-b border-[var(--ui-border)] pb-1');
      head.append(el('span', 'uppercase tracking-wider', 'Crónica táctica'), el('span', '', 'Ocultar'));
      logToggle.appendChild(head);
      for (const line of cs.log.slice(-4)) {
        logToggle.appendChild(el('div', 'text-[11px] text-[var(--ui-cream)]/90 border-b border-[var(--ui-border)]/45 pb-0.5 last:border-0 last:pb-0', line));
      }
    }
    logToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      logExpanded = !logExpanded;
      mount(container, state);
    });
    rightInfo.appendChild(logToggle);
    topZone.appendChild(rightInfo);
    root.appendChild(topZone);

    // VICTORY / DEFEAT STAGE (sin backdrop-blur)
    if (cs.isOver) {
      const overlay = el('div', 'pointer-events-auto flex items-center justify-center inset-0 absolute z-40 p-4');
      overlay.dataset.ui = 'combat-result';
      const modal = el('div', 'pixel-panel w-full max-w-[420px] p-5 sm:p-6 flex flex-col gap-4 text-center');
      const win = cs.winner === 'player';

      const crest = el('div', 'flex flex-col items-center gap-2');
      crest.append(
        createCombatSvg(
          win
            ? '<path d="M8 21h8"/><path d="M12 17v4"/><path d="M7 4h10v4a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4v2a3 3 0 0 0 3 3"/><path d="M17 6h3v2a3 3 0 0 1-3 3"/>'
            : '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 9 6 6"/><path d="m15 9-6 6"/>',
          `w-9 h-9 ${win ? 'text-[var(--ui-amber-bright)]' : 'text-[var(--ui-coral)]'}`,
        ),
        el(
          'h2',
          'ms-display text-xl font-bold tracking-tight text-[var(--ui-cream)]',
          win ? 'Victoria Táctica' : 'Retirada Táctica',
        ),
        el(
          'p',
          'text-xs text-[var(--ui-mist)]',
          win ? `${cs.title} superada en ${cs.round} rondas` : 'El Invocador vuelve al claro para reponer fuerzas',
        ),
      );
      modal.append(crest, createArtDivider(win ? 'Botín obtenido' : 'Estado'));

      if (win) {
        const rewardList = el('div', 'flex flex-col gap-2 text-xs text-left px-1');
        const mainRow = el('div', 'flex items-center justify-between font-semibold text-[var(--ui-cream)] ms-mono');
        mainRow.append(
          el('span', 'text-[var(--ui-amber-bright)]', `+${cs.rewardCoins} oro`),
          el('span', 'text-[var(--ui-teal)]', `+${cs.rewardXp} EXP`),
        );
        rewardList.appendChild(mainRow);

        if (cs.rewardSeedId) {
          const sd = getSeedDef(cs.rewardSeedId);
          rewardList.appendChild(el('div', 'text-[var(--ui-sage)] font-medium', `Semilla obtenida · ${sd?.name ?? cs.rewardSeedId}`));
        }
        if (cs.rewardSolutionId) {
          const sol = getSolutionDef(cs.rewardSolutionId);
          rewardList.appendChild(el('div', 'text-[var(--ui-teal)] font-medium', `Solución obtenida · ${sol?.name ?? cs.rewardSolutionId}`));
        }
        if (cs.unlocksZone && !state.unlockedZones.includes(cs.unlocksZone)) {
          rewardList.appendChild(el('div', 'text-[var(--ui-amber)] font-semibold', 'Nueva zona o ruta desbloqueada'));
        }
        modal.appendChild(rewardList);
      }

      if (cs.deadPlayerMonsterIds.length > 0) {
        const names = cs.deadPlayerMonsterIds
          .map((id) => state.monsters.find((m) => m.id === id)?.name ?? id)
          .join(', ');
        modal.appendChild(
          el(
            'div',
            'ms-band py-2 px-3 text-[var(--ui-coral)] text-xs font-medium',
            cs.permadeathEnabled
              ? `Muerte definitiva · Caídos: ${names}`
              : `Caídos (recuperados con 1 PV): ${names}`,
          ),
        );
      }

      modal.appendChild(
        createBtn(
          'Continuar aventura',
          'ms-btn-primary w-full py-3 text-xs font-bold tracking-wide cursor-pointer',
          callbacks.onFinalizeCombat,
        ),
      );
      overlay.appendChild(modal);
      root.appendChild(overlay);
      container.appendChild(root);
      return;
    }

    // BOTTOM BAR: Contextual Action Drawers + Streamlined Command Dock
    const bottomZone = el('div', 'flex flex-col gap-1.5 items-center w-full pointer-events-none');
    bottomZone.dataset.ui = 'combat-controls';
    const isSummonerTurn = Boolean(active && active.isSummoner);

    if (isSummonerTurn && active) {
      if (ordersDrawerOpen) {
        const ordDrawer = el('div', 'pointer-events-auto pixel-panel p-2.5 sm:p-3.5 w-full max-w-[640px] flex flex-col gap-2');
        const ordHead = el('div', 'flex justify-between items-center gap-2');
        const ordTitle = el('span', 'ms-display text-xs sm:text-sm font-semibold text-[var(--ui-amber-bright)] flex items-center gap-1.5');
        ordTitle.append(
          createCombatSvg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'),
          document.createTextNode(`Órdenes · ${ORDER_DEFS.find((o) => o.id === cs.selectedOrder)?.label ?? cs.selectedOrder}`),
        );
        ordHead.append(
          ordTitle,
          createBtn('Cerrar', 'ms-btn-secondary px-2.5 py-1 text-[11px] font-semibold cursor-pointer', () => {
            ordersDrawerOpen = false;
            mount(container, state);
          }),
        );
        ordDrawer.appendChild(ordHead);
        const ordGrid = el('div', 'grid grid-cols-2 sm:grid-cols-5 gap-1.5');
        for (const od of ORDER_DEFS) {
          const cur = cs.selectedOrder === od.id;
          const btnEl = document.createElement('button');
          btnEl.type = 'button';
          btnEl.title = od.desc;
          btnEl.className = `px-2.5 py-1.5 sm:p-2.5 text-left sm:text-center cursor-pointer flex flex-row sm:flex-col items-center gap-2 sm:gap-1 ${
            od.id === 'focus_target' ? 'col-span-2 sm:col-span-1' : ''
          } ${
            cur ? 'ms-btn-primary' : 'ms-btn-secondary'
          }`;
          const textBox = el('div', 'flex flex-col sm:items-center min-w-0');
          textBox.append(
            el('span', 'text-[11px] font-bold leading-tight', od.label),
            el('span', `text-[9px] leading-tight ${cur ? 'opacity-80' : 'text-[var(--ui-mist)]'}`, od.desc),
          );
          btnEl.append(
            createCombatSvg(od.icon, 'w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0'),
            textBox,
          );
          btnEl.addEventListener('click', (e) => {
            e.stopPropagation();
            ordersDrawerOpen = false;
            callbacks.onGiveOrder(od.id);
          });
          ordGrid.appendChild(btnEl);
        }
        ordDrawer.appendChild(ordGrid);
        bottomZone.appendChild(ordDrawer);
      } else if (state.combatUiMode === 'summon') {
        const sumDrawer = el('div', 'pointer-events-auto pixel-panel p-3.5 w-full max-w-[640px] flex flex-col gap-2.5');
        const deployedCount = countSideMonsters(cs, 'player');
        const sHead = el('div', 'flex justify-between items-center gap-2');
        sHead.append(
          el('span', 'ms-display text-xs sm:text-sm font-semibold text-[var(--ui-amber-bright)]', `Invocar criatura · ${deployedCount}/${cs.summonLimitPerSide}`),
          createBtn('Cancelar', 'ms-btn-secondary px-2.5 py-1 text-[11px] font-semibold cursor-pointer', () =>
            callbacks.onSetMode('idle'),
          ),
        );
        sumDrawer.appendChild(sHead);

        const aliveMonsters = state.monsters.filter((m) => !m.isDead);
        const ordered = [
          ...aliveMonsters.filter((m) => m.inActiveSquad),
          ...aliveMonsters.filter((m) => !m.inActiveSquad),
        ];

        const monRow = el('div', 'flex gap-2 overflow-x-auto pb-1');
        for (const m of ordered) {
          const alreadyOut =
            cs.units.some((u) => u.alive && u.sourceMonsterId === m.id) ||
            cs.summonQueue.some((q) => q.monsterId === m.id);
          const delay = computeSummonDelayTurns(m.behavior.summonSpeed);
          const isSel = state.selectedSummonMonsterId === m.id;
          const b = document.createElement('button');
          b.type = 'button';
          b.disabled = alreadyOut;
          b.className = `px-3 py-2 text-left shrink-0 flex flex-col gap-0.5 min-w-[144px] ${
            alreadyOut
              ? 'ms-btn-secondary opacity-40 cursor-not-allowed'
              : isSel
                ? 'ms-btn-primary cursor-pointer'
                : 'ms-btn-secondary cursor-pointer'
          }`;
          const topLine = el('div', 'flex items-center justify-between gap-2 text-[11px] font-bold');
          const left = el('span', 'flex items-center gap-1.5 truncate');
          if (!isSel) left.appendChild(createElementSigilSvg(m.element, 'w-3.5 h-3.5 shrink-0'));
          left.appendChild(el('span', 'truncate', m.name));
          topLine.append(left, el('span', 'ms-mono text-[10px]', `Nv.${m.level}`));
          const subLine = el(
            'div',
            `text-[10px] ms-mono ${isSel ? 'opacity-80' : 'text-[var(--ui-mist)]'}`,
            alreadyOut ? 'En combate' : `PV ${m.hp}/${m.maxHp} · ${delay === 0 ? 'Inmed.' : `${delay}T`}`,
          );
          b.append(topLine, subLine);
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!alreadyOut) callbacks.onSelectSummonMonster(m.id);
          });
          monRow.appendChild(b);
        }
        sumDrawer.appendChild(monRow);

        if (state.selectedSummonMonsterId) {
          const validSpots = getTilesInRange(cs.gridWidth, cs.gridHeight, active.gx, active.gz, 2).filter((p) => {
            const tile = cs.tiles[p.gz * cs.gridWidth + p.gx];
            const occ = cs.units.some((u) => u.alive && u.gx === p.gx && u.gz === p.gz);
            return Boolean(tile && tile.walkable && !occ);
          });
          const spotRow = el('div', 'flex flex-wrap items-center gap-1.5 text-[11px] pt-2 border-t border-[var(--ui-border)]');
          spotRow.appendChild(el('span', 'text-[var(--ui-mist)] font-medium mr-1', 'Casilla de invocación:'));
          validSpots.slice(0, 6).forEach((p) => {
            spotRow.appendChild(
              createBtn(
                `(${p.gx},${p.gz})`,
                'ms-btn-teal px-3 py-1 ms-mono font-semibold cursor-pointer',
                () => callbacks.onTileAction(p.gx, p.gz),
              ),
            );
          });
          sumDrawer.appendChild(spotRow);
        }
        bottomZone.appendChild(sumDrawer);
      } else if (state.combatUiMode === 'move') {
        const reach = getReachableTiles(cs.tiles, cs.gridWidth, cs.gridHeight, cs.units, active);
        const mvDrawer = el('div', 'pointer-events-auto pixel-panel px-3.5 py-2.5 flex flex-wrap items-center gap-1.5 max-w-[640px]');
        mvDrawer.appendChild(el('span', 'text-xs mr-1 font-semibold text-[var(--ui-amber-bright)]', 'Mover a casilla:'));
        reach.slice(0, 8).forEach((p) => {
          mvDrawer.appendChild(
            createBtn(
              `(${p.gx},${p.gz})`,
              'ms-btn-teal px-2.5 py-1 text-xs ms-mono font-semibold cursor-pointer',
              () => callbacks.onTileAction(p.gx, p.gz),
            ),
          );
        });
        mvDrawer.appendChild(
          createBtn('Cancelar', 'ms-btn-secondary px-2.5 py-1 text-xs font-semibold cursor-pointer', () =>
            callbacks.onSetMode('idle'),
          ),
        );
        bottomZone.appendChild(mvDrawer);
      } else if (state.combatUiMode === 'attack') {
        const enemiesAdj = cs.units.filter(
          (u) => u.alive && u.team === 'enemy' && manhattanDist(active.gx, active.gz, u.gx, u.gz) <= 1,
        );
        const atkDrawer = el('div', 'pointer-events-auto pixel-panel px-3.5 py-2.5 flex flex-wrap items-center gap-2 max-w-[640px]');
        if (enemiesAdj.length === 0) {
          atkDrawer.appendChild(el('span', 'text-xs text-[var(--ui-coral)] font-semibold', 'Sin enemigos adyacentes a distancia 1.'));
        } else {
          atkDrawer.appendChild(el('span', 'text-xs font-semibold text-[var(--ui-amber-bright)]', 'Objetivo cuerpo a cuerpo:'));
          enemiesAdj.forEach((en) => {
            const targetBtn = document.createElement('button');
            targetBtn.type = 'button';
            targetBtn.className = 'ms-btn-coral px-3 py-1.5 text-xs font-bold cursor-pointer flex items-center gap-1.5';
            targetBtn.append(
              createElementSigilSvg(en.element, 'w-3.5 h-3.5 shrink-0'),
              el('span', '', `${en.name} · ${en.hp}/${en.maxHp} PV`),
            );
            targetBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              callbacks.onTileAction(en.gx, en.gz);
            });
            atkDrawer.appendChild(targetBtn);
          });
        }
        atkDrawer.appendChild(
          createBtn('Cancelar', 'ms-btn-secondary px-2.5 py-1 text-xs font-semibold cursor-pointer', () =>
            callbacks.onSetMode('idle'),
          ),
        );
        bottomZone.appendChild(atkDrawer);
      } else if (state.combatUiMode === 'item') {
        const itemDrawer = el('div', 'pointer-events-auto pixel-panel p-3.5 w-full max-w-[640px] flex flex-col gap-2.5');
        const owned = getAllItems().filter((it) => (state.itemsInventory[it.id] ?? 0) > 0 && it.effect !== 'grant_xp');
        const top = el('div', 'flex justify-between items-center gap-2');
        top.append(
          el('span', 'ms-display text-xs sm:text-sm font-semibold text-[var(--ui-amber-bright)]', 'Mochila táctica'),
          createBtn('Cancelar', 'ms-btn-secondary px-2.5 py-1 text-[11px] font-semibold cursor-pointer', () =>
            callbacks.onSetMode('idle'),
          ),
        );
        itemDrawer.appendChild(top);
        if (owned.length === 0) {
          itemDrawer.appendChild(el('div', 'text-xs text-[var(--ui-mist)] py-1', 'No hay objetos de combate utilizables en la mochila.'));
        } else {
          const iRow = el('div', 'flex flex-wrap gap-1.5');
          for (const it of owned) {
            const isSel = state.selectedItemId === it.id;
            iRow.appendChild(
              createBtn(
                `${it.name} · x${state.itemsInventory[it.id]}`,
                `px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  isSel ? 'ms-btn-primary' : 'ms-btn-secondary'
                }`,
                () => callbacks.onSelectItem(it.id),
              ),
            );
          }
          itemDrawer.appendChild(iRow);
          if (state.selectedItemId) {
            const itDef = getItemDef(state.selectedItemId);
            const tRow = el('div', 'flex flex-wrap items-center gap-1.5 text-xs pt-2 border-t border-[var(--ui-border)]');
            if (itDef?.effect === 'damage_enemy') {
              const range = itDef.range ?? 3;
              const enemiesInRange = cs.units.filter(
                (u) => u.alive && u.team === 'enemy' && manhattanDist(active.gx, active.gz, u.gx, u.gz) <= range,
              );
              if (enemiesInRange.length === 0) {
                tRow.appendChild(el('span', 'text-[var(--ui-coral)] font-semibold', `Sin enemigos a alcance ${range}.`));
              } else {
                tRow.appendChild(el('span', 'text-[var(--ui-mist)] font-medium', `Lanzar ${itDef.name}:`));
                for (const enemy of enemiesInRange) {
                  tRow.appendChild(
                    createBtn(
                      `${enemy.name} · ${enemy.hp} PV`,
                      'ms-btn-coral px-3 py-1 font-semibold cursor-pointer',
                      () => callbacks.onTileAction(enemy.gx, enemy.gz),
                    ),
                  );
                }
              }
            } else {
              tRow.appendChild(el('span', 'text-[var(--ui-mist)] font-medium', `Aplicar ${itDef?.name ?? ''} en:`));
              for (const ally of cs.units.filter((u) => u.alive && u.team === 'player')) {
                tRow.appendChild(
                  createBtn(
                    `${ally.name} · ${ally.hp}/${ally.maxHp} PV`,
                    'ms-btn-sage px-3 py-1 font-semibold cursor-pointer',
                    () => callbacks.onTileAction(ally.gx, ally.gz),
                  ),
                );
              }
            }
            itemDrawer.appendChild(tRow);
          }
        }
        bottomZone.appendChild(itemDrawer);
      } else if (state.combatUiMode === 'recover') {
        const recDrawer = el('div', 'pointer-events-auto pixel-panel px-3.5 py-2.5 flex flex-wrap items-center gap-1.5 max-w-[640px]');
        const allies = cs.units.filter((u) => u.alive && u.team === 'player' && !u.isSummoner);
        if (allies.length === 0) {
          recDrawer.appendChild(el('span', 'text-xs text-[var(--ui-mist)] font-medium', 'No hay criaturas aliadas desplegadas para retirar.'));
        } else {
          recDrawer.appendChild(el('span', 'text-xs font-semibold text-[var(--ui-amber-bright)]', 'Retirar a reserva:'));
          for (const a of allies) {
            recDrawer.appendChild(
              createBtn(
                `${a.name} · ${a.hp}/${a.maxHp} PV`,
                'ms-btn-primary px-3 py-1 text-xs font-bold cursor-pointer',
                () => callbacks.onTileAction(a.gx, a.gz),
              ),
            );
          }
        }
        recDrawer.appendChild(
          createBtn('Cancelar', 'ms-btn-secondary px-2.5 py-1 text-xs font-semibold cursor-pointer', () =>
            callbacks.onSetMode('idle'),
          ),
        );
        bottomZone.appendChild(recDrawer);
      }
    }

    // Command Dock
    const cmdBar = el('div', 'pointer-events-auto hud-pill px-2.5 py-2 md:px-3.5 md:py-2.5 flex flex-wrap items-center justify-center gap-1.5 md:gap-2 max-w-full');
    cmdBar.dataset.ui = 'command-bar';
    if (!isSummonerTurn) {
      const waitWrap = el('div', 'px-3 py-1 flex items-center gap-2 text-xs font-semibold text-[var(--ui-amber-bright)]');
      if (active) waitWrap.appendChild(createElementSigilSvg(active.element, 'w-3.5 h-3.5 shrink-0'));
      waitWrap.appendChild(el('span', '', `Turno autónomo · ${active?.name ?? 'criatura'}`));
      cmdBar.appendChild(waitWrap);
    } else if (active) {
      const deployedCount = countSideMonsters(cs, 'player');
      const canMove = !active.hasMoved;
      const canAct = !active.hasActed;
      const canSummon = canAct && deployedCount < cs.summonLimitPerSide;

      const mkCmd = (
        label: string,
        iconPaths: string,
        modeActive: boolean,
        enabled: boolean,
        done: boolean,
        onClick: () => void,
      ) => {
        const btnEl = document.createElement('button');
        btnEl.type = 'button';
        btnEl.disabled = !enabled;
        btnEl.className = `px-2.5 py-1.5 md:px-3 md:py-2 text-[11px] md:text-xs font-semibold whitespace-nowrap flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 ${
          !enabled
            ? 'ms-btn-secondary opacity-40 cursor-not-allowed'
            : modeActive
              ? 'ms-btn-primary cursor-pointer'
              : 'ms-btn-secondary cursor-pointer'
        }`;
        const iconSvg = createCombatSvg(
          done ? '<path d="M5 13l4 4L19 7"/>' : iconPaths,
          `w-4 h-4 shrink-0 ${modeActive ? '' : done ? 'text-[var(--ui-sage)]' : 'text-[var(--ui-amber)]'}`,
        );
        btnEl.append(iconSvg, el('span', 'truncate max-w-full', label));
        btnEl.addEventListener('click', (e) => {
          e.stopPropagation();
          if (enabled) onClick();
        });
        return btnEl;
      };

      cmdBar.append(
        mkCmd(
          'Mover',
          '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
          state.combatUiMode === 'move',
          canMove,
          active.hasMoved,
          () => {
            ordersDrawerOpen = false;
            callbacks.onSetMode(state.combatUiMode === 'move' ? 'idle' : 'move');
          },
        ),
        mkCmd(
          'Atacar',
          '<path d="m14.5 17.5-6-6"/><path d="m13 19 6-6"/><path d="M16 16l4 4"/><path d="M19 21l2-2"/>',
          state.combatUiMode === 'attack',
          canAct,
          active.hasActed,
          () => {
            ordersDrawerOpen = false;
            callbacks.onSetMode(state.combatUiMode === 'attack' ? 'idle' : 'attack');
          },
        ),
        mkCmd(
          `Invocar ${deployedCount}/3`,
          '<path d="M12 2c2.8 3.2 5.5 6.5 5.5 10.5a5.5 5.5 0 1 1-11 0C6.5 8.5 9.2 5.2 12 2Z"/>',
          state.combatUiMode === 'summon',
          canSummon,
          false,
          () => {
            ordersDrawerOpen = false;
            callbacks.onSetMode(state.combatUiMode === 'summon' ? 'idle' : 'summon');
          },
        ),
        mkCmd(
          'Órdenes',
          '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
          ordersDrawerOpen,
          true,
          false,
          () => {
            ordersDrawerOpen = !ordersDrawerOpen;
            callbacks.onSetMode('idle');
            mount(container, state);
          },
        ),
        mkCmd(
          'Objeto',
          '<path d="M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/><path d="M9 6V4a3 3 0 0 1 6 0v2"/>',
          state.combatUiMode === 'item',
          canAct,
          false,
          () => {
            ordersDrawerOpen = false;
            callbacks.onSetMode(state.combatUiMode === 'item' ? 'idle' : 'item');
          },
        ),
        mkCmd(
          'Retirar',
          '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
          state.combatUiMode === 'recover',
          canAct,
          false,
          () => {
            ordersDrawerOpen = false;
            callbacks.onSetMode(state.combatUiMode === 'recover' ? 'idle' : 'recover');
          },
        ),
      );

      const finishTurnBtn = document.createElement('button');
      finishTurnBtn.type = 'button';
      finishTurnBtn.dataset.ui = 'finish-turn';
      finishTurnBtn.className =
        'ms-btn-sage px-3.5 py-2 text-[11px] md:text-xs font-bold cursor-pointer whitespace-nowrap flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5';
      finishTurnBtn.append(
        createCombatSvg('<path d="M5 13l4 4L19 7"/>', 'w-4 h-4 shrink-0'),
        el('span', '', 'Finalizar Turno'),
      );
      finishTurnBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        ordersDrawerOpen = false;
        callbacks.onEndTurn();
      });
      cmdBar.appendChild(finishTurnBtn);
    }

    if (isSummonerTurn) {
      cmdBar.appendChild(
        el(
          'span',
          'hidden md:inline-flex px-2 py-1 text-[var(--ui-mist)] text-[11px] ms-mono font-medium',
          `(${state.combatCursor.gx},${state.combatCursor.gz})`,
        ),
      );
    }

    bottomZone.appendChild(cmdBar);
    root.appendChild(bottomZone);
    container.appendChild(root);
  };

  return { mount };
}
