import type { MonsterSeedGameState } from '../core/GameState';
import { getAllSeeds, getSeedDef } from '../incubation/SeedDatabase';
import { getAllSolutions, getSolutionDef } from '../incubation/SolutionDatabase';
import { getAllItems, getShopCatalog, type ShopCategory } from '../progression/InventorySystem';
import { getZoneDisplayName } from '../progression/QuestSystem';
import { createArtDivider, createBtn, el } from './uiHelpers';

export interface ShopAndInventoryCallbacks {
  onBuy: (entryId: string) => void;
  onSell: (category: 'item' | 'seed' | 'solution', id: string) => void;
  onUseWorldItem: (itemId: string, monsterId?: string) => void;
  onClose: () => void;
}

export interface ShopAndInventoryController {
  mountShop: (container: HTMLElement, state: MonsterSeedGameState) => void;
  mountInventory: (container: HTMLElement, state: MonsterSeedGameState) => void;
  mountQuests: (container: HTMLElement, state: MonsterSeedGameState) => void;
}

export function createShopAndInventoryUI(callbacks: ShopAndInventoryCallbacks): ShopAndInventoryController {
  let shopMode: 'buy' | 'sell' = 'buy';
  let shopFilter: 'all' | ShopCategory = 'all';
  let invTab: 'items' | 'seeds' | 'solutions' = 'items';
  let itemTargetMonsterId = '';

  const mountShop = (container: HTMLElement, state: MonsterSeedGameState) => {
    container.innerHTML = '';
    const panel = el(
      'div',
      'pixel-panel w-full max-w-[680px] max-h-[86vh] p-4 md:p-5 flex flex-col gap-3 text-xs overflow-hidden pointer-events-auto',
    );
    panel.dataset.ui = 'shop-panel';

    const header = el('div', 'flex items-center justify-between border-b border-[var(--ui-border)] pb-2.5 shrink-0 gap-2');
    const titleBox = el('div', 'flex flex-col gap-0.5 min-w-0');
    titleBox.append(
      el('h2', 'text-base md:text-lg font-semibold text-[var(--ui-cream)] truncate', 'Tienda de Mercader Lyra'),
      el('span', 'text-[11px] ms-mono text-[var(--ui-amber-bright)] font-semibold', `Tu oro: ${state.coins}`),
    );
    header.append(
      titleBox,
      createBtn(
        'Cerrar',
        'ms-btn-secondary px-3 py-1.5 text-xs font-semibold cursor-pointer shrink-0',
        callbacks.onClose,
      ),
    );
    panel.appendChild(header);

    const topControls = el('div', 'flex flex-wrap items-center justify-between gap-2 shrink-0');
    const modeRow = el('div', 'ms-tab-bar');
    modeRow.append(
      createBtn(
        'Comprar',
        `ms-tab-btn text-xs cursor-pointer ${shopMode === 'buy' ? 'is-active' : ''}`,
        () => {
          shopMode = 'buy';
          mountShop(container, state);
        },
      ),
      createBtn(
        'Vender',
        `ms-tab-btn text-xs cursor-pointer ${shopMode === 'sell' ? 'is-active' : ''}`,
        () => {
          shopMode = 'sell';
          mountShop(container, state);
        },
      ),
    );

    const filterRow = el('div', 'flex items-center gap-1 flex-wrap');
    const filters: ['all' | ShopCategory, string][] = [
      ['all', 'Todo'],
      ['item', 'Objetos'],
      ['seed', 'Semillas'],
      ['solution', 'Soluciones'],
    ];
    for (const [fKey, fLabel] of filters) {
      filterRow.append(
        createBtn(
          fLabel,
          `px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
            shopFilter === fKey ? 'ms-btn-teal' : 'ms-btn-secondary text-[var(--ui-mist)]'
          }`,
          () => {
            shopFilter = fKey;
            mountShop(container, state);
          },
        ),
      );
    }
    topControls.append(modeRow, filterRow);
    panel.appendChild(topControls);

    const list = el('div', 'flex-1 min-h-0 overflow-y-auto flex flex-col divide-y divide-[var(--ui-border)]/45 pr-1');
    list.dataset.ui = 'shop-list';
    if (shopMode === 'buy') {
      const catalog = getShopCatalog().filter((e) => shopFilter === 'all' || e.category === shopFilter);
      for (const entry of catalog) {
        const owned =
          entry.category === 'item'
            ? state.itemsInventory[entry.id] ?? 0
            : entry.category === 'seed'
              ? state.seedsInventory[entry.id] ?? 0
              : state.solutionsInventory[entry.id] ?? 0;
        const canBuy = state.coins >= entry.buyPrice;
        const row = el('div', 'py-2.5 flex items-center justify-between gap-3');
        const info = el('div', 'min-w-0');
        info.innerHTML = `
          <div class="text-xs font-semibold text-[var(--ui-cream)] truncate">${entry.name} <span class="text-[11px] ms-mono text-[var(--ui-mist)]">· x${owned}</span></div>
          <div class="text-[11px] text-[var(--ui-mist)] truncate mt-0.5">${entry.description}</div>
        `;
        row.append(
          info,
          createBtn(
            `Comprar · ${entry.buyPrice}`,
            `px-3 py-1.5 text-[11px] font-bold shrink-0 ${
              canBuy ? 'ms-btn-sage cursor-pointer' : 'ms-btn-secondary opacity-45 cursor-not-allowed'
            }`,
            () => callbacks.onBuy(entry.id),
            { disabled: !canBuy },
          ),
        );
        list.appendChild(row);
      }
    } else {
      const sellEntries: { id: string; cat: 'item' | 'seed' | 'solution'; name: string; price: number; qty: number }[] = [];
      for (const it of getAllItems()) {
        const q = state.itemsInventory[it.id] ?? 0;
        if (q > 0 && (shopFilter === 'all' || shopFilter === 'item')) {
          sellEntries.push({ id: it.id, cat: 'item', name: it.name, price: it.sellPrice, qty: q });
        }
      }
      for (const sd of getAllSeeds()) {
        const q = state.seedsInventory[sd.id] ?? 0;
        if (q > 0 && (shopFilter === 'all' || shopFilter === 'seed')) {
          sellEntries.push({ id: sd.id, cat: 'seed', name: sd.name, price: sd.sellPrice, qty: q });
        }
      }
      for (const sol of getAllSolutions()) {
        const q = state.solutionsInventory[sol.id] ?? 0;
        if (q > 0 && (shopFilter === 'all' || shopFilter === 'solution')) {
          sellEntries.push({ id: sol.id, cat: 'solution', name: sol.name, price: sol.sellPrice, qty: q });
        }
      }
      if (sellEntries.length === 0) {
        list.appendChild(el('div', 'py-8 text-center text-[var(--ui-mist)]', 'No tienes existencias para vender en esta categoría.'));
      } else {
        for (const se of sellEntries) {
          const row = el('div', 'py-2.5 flex items-center justify-between gap-3');
          row.append(
            el('div', 'text-xs font-semibold text-[var(--ui-cream)] truncate', `${se.name} · x${se.qty}`),
            createBtn(
              `Vender · +${se.price}`,
              'ms-btn-primary px-3 py-1.5 text-[11px] font-bold cursor-pointer shrink-0',
              () => callbacks.onSell(se.cat, se.id),
            ),
          );
          list.appendChild(row);
        }
      }
    }

    panel.appendChild(list);
    container.appendChild(panel);
  };

  const mountInventory = (container: HTMLElement, state: MonsterSeedGameState) => {
    container.innerHTML = '';
    const aliveMonsters = state.monsters.filter((m) => !m.isDead);
    if (itemTargetMonsterId && !aliveMonsters.some((m) => m.id === itemTargetMonsterId)) {
      itemTargetMonsterId = '';
    }

    const panel = el(
      'div',
      'pixel-panel w-full max-w-[640px] max-h-[86vh] p-4 md:p-5 flex flex-col gap-3 text-xs overflow-hidden pointer-events-auto',
    );
    panel.dataset.ui = 'inventory-panel';
    const header = el('div', 'flex items-center justify-between border-b border-[var(--ui-border)] pb-2.5 shrink-0 gap-2');
    const titleWrap = el('div', 'flex flex-col gap-0.5 min-w-0');
    titleWrap.append(
      el('h2', 'text-base md:text-lg font-semibold text-[var(--ui-cream)] truncate', 'Mochila del Invocador'),
      el('span', 'text-[11px] ms-mono text-[var(--ui-amber-bright)] font-semibold', `${state.coins} oro`),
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

    const tabs = el('div', 'ms-tab-bar shrink-0');
    const tabList: [typeof invTab, string][] = [
      ['items', 'Objetos'],
      ['seeds', 'Semillas'],
      ['solutions', 'Soluciones'],
    ];
    for (const [k, l] of tabList) {
      tabs.appendChild(
        createBtn(
          l,
          `ms-tab-btn text-xs cursor-pointer ${invTab === k ? 'is-active' : ''}`,
          () => {
            invTab = k;
            mountInventory(container, state);
          },
        ),
      );
    }
    panel.appendChild(tabs);

    const list = el('div', 'flex-1 min-h-0 overflow-y-auto flex flex-col divide-y divide-[var(--ui-border)]/45 pr-1');
    list.dataset.ui = 'inventory-list';
    if (invTab === 'items') {
      const targetRow = el('div', 'pb-2.5 flex items-center gap-2.5');
      targetRow.appendChild(el('label', 'text-[11px] text-[var(--ui-mist)] shrink-0', 'Objetivo'));
      const sel = document.createElement('select');
      sel.className = 'flex-1 px-2.5 py-1.5 text-xs font-medium';
      sel.setAttribute('aria-label', 'Objetivo del objeto');
      const optSum = document.createElement('option');
      optSum.value = '';
      optSum.textContent = `Invocador (PV ${state.summonerHp}/${state.summonerMaxHp} · PM ${state.summonerMp}/${state.summonerMaxMp})`;
      sel.appendChild(optSum);
      for (const m of aliveMonsters) {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = `${m.name} (PV ${m.hp}/${m.maxHp} · PM ${m.mp}/${m.maxMp})`;
        if (m.id === itemTargetMonsterId) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.addEventListener('change', () => {
        itemTargetMonsterId = sel.value;
      });
      targetRow.appendChild(sel);
      list.appendChild(targetRow);

      const ownedItems = getAllItems().filter((it) => (state.itemsInventory[it.id] ?? 0) > 0);
      if (ownedItems.length === 0) {
        list.appendChild(el('div', 'py-8 text-center text-[var(--ui-mist)]', 'No llevas consumibles.'));
      } else {
        for (const it of ownedItems) {
          const qty = state.itemsInventory[it.id] ?? 0;
          const canWorldUse =
            it.effect === 'heal_hp' ||
            it.effect === 'heal_mp' ||
            it.effect === 'heal_both' ||
            it.effect === 'grant_xp';
          const row = el('div', 'py-2.5 flex items-center justify-between gap-3');
          const info = el('div', 'min-w-0');
          info.innerHTML = `<div class="text-xs font-semibold text-[var(--ui-cream)]">${it.name} <span class="ms-mono text-[var(--ui-amber)]">x${qty}</span></div><div class="text-[11px] text-[var(--ui-mist)] mt-0.5">${it.description}</div>`;
          row.appendChild(info);
          if (canWorldUse) {
            row.appendChild(
              createBtn(
                'Usar',
                'ms-btn-sage px-3 py-1.5 text-[11px] font-bold cursor-pointer shrink-0',
                () => callbacks.onUseWorldItem(it.id, itemTargetMonsterId || undefined),
              ),
            );
          } else {
            row.appendChild(el('span', 'text-[11px] text-[var(--ui-muted)] shrink-0', 'Solo combate'));
          }
          list.appendChild(row);
        }
      }
    } else if (invTab === 'seeds') {
      const ownedSeeds = Object.entries(state.seedsInventory).filter(([, q]) => q > 0);
      if (ownedSeeds.length === 0) {
        list.appendChild(el('div', 'py-8 text-center text-[var(--ui-mist)]', 'No tienes semillas guardadas.'));
      } else {
        for (const [id, q] of ownedSeeds) {
          const s = getSeedDef(id);
          if (!s) continue;
          const row = el('div', 'py-2.5 flex flex-col gap-1');
          row.innerHTML = `
            <div class="flex justify-between items-center gap-2">
              <span class="font-semibold text-[var(--ui-cream)]">${s.name} <span class="ms-mono text-[var(--ui-amber)]">x${q}</span></span>
              <span class="text-[11px] text-[var(--ui-amber)]">${s.familyLabel} · ${s.rarity}</span>
            </div>
            <div class="text-[11px] text-[var(--ui-mist)]">${s.description}</div>
            <div class="text-[10px] text-[var(--ui-muted)]">Temperaturas: ${s.compatibleTemps.join(', ')} · ${s.discoveryInfo}</div>
          `;
          list.appendChild(row);
        }
      }
    } else {
      const ownedSols = Object.entries(state.solutionsInventory).filter(([, q]) => q > 0);
      if (ownedSols.length === 0) {
        list.appendChild(el('div', 'py-8 text-center text-[var(--ui-mist)]', 'No tienes soluciones guardadas.'));
      } else {
        for (const [id, q] of ownedSols) {
          const sol = getSolutionDef(id);
          if (!sol) continue;
          const row = el('div', 'py-2.5 flex flex-col gap-1');
          row.innerHTML = `
            <div class="flex justify-between items-center gap-2">
              <span class="font-semibold text-[var(--ui-cream)]">${sol.name} <span class="ms-mono text-[var(--ui-amber)]">x${q}</span></span>
              <span class="text-[11px] text-[var(--ui-teal)]">${sol.categoryLabel}</span>
            </div>
            <div class="text-[11px] text-[var(--ui-mist)]">${sol.description}</div>
          `;
          list.appendChild(row);
        }
      }
    }

    panel.appendChild(list);
    container.appendChild(panel);
  };

  const mountQuests = (container: HTMLElement, state: MonsterSeedGameState) => {
    container.innerHTML = '';
    const panel = el(
      'div',
      'pixel-panel w-full max-w-[580px] max-h-[85vh] p-4 md:p-5 flex flex-col gap-3 text-xs overflow-hidden pointer-events-auto',
    );
    panel.dataset.ui = 'quests-panel';
    const header = el('div', 'flex items-center justify-between border-b border-[var(--ui-border)] pb-2.5 gap-2');
    header.append(
      el('h2', 'text-base md:text-lg font-semibold text-[var(--ui-cream)]', 'Encargos y Zonas del Claro'),
      createBtn(
        'Cerrar',
        'ms-btn-secondary px-3 py-1.5 text-xs font-semibold cursor-pointer shrink-0',
        callbacks.onClose,
      ),
    );
    panel.appendChild(header);

    const zonesBox = el('div', 'ms-stat-ledger p-3 flex flex-col gap-1');
    zonesBox.appendChild(el('div', 'text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--ui-amber)]', 'Zonas del Valle'));
    const allZones: ('pueblo_central' | 'pradera_rio' | 'senda_bosque')[] = [
      'pueblo_central',
      'pradera_rio',
      'senda_bosque',
    ];
    const zoneLine = allZones
      .map((z) => `${getZoneDisplayName(z)} (${state.unlockedZones.includes(z) ? 'Abierta' : 'Bloqueada'})`)
      .join(' · ');
    zonesBox.appendChild(el('div', 'text-[11px] text-[var(--ui-mist)] leading-relaxed', zoneLine));
    panel.append(zonesBox, createArtDivider('Encargos activos'));

    const qList = el('div', 'flex-1 overflow-y-auto flex flex-col divide-y divide-[var(--ui-border)]/45 pr-1');
    qList.dataset.ui = 'quest-list';
    for (const q of state.quests) {
      const card = el(
        'div',
        `py-2.5 pl-3 border-l-2 flex flex-col gap-1 ${
          q.completed ? 'border-[var(--ui-sage)]' : 'border-[var(--ui-amber)]/70'
        }`,
      );
      const top = el('div', 'flex justify-between items-center gap-2');
      top.append(
        el('span', 'text-xs font-semibold text-[var(--ui-cream)]', q.title),
        el(
          'span',
          `text-[11px] font-semibold shrink-0 ${q.completed ? 'text-[var(--ui-sage)]' : 'text-[var(--ui-amber)]'}`,
          q.completed ? 'Completado' : 'En curso',
        ),
      );
      card.append(
        top,
        el('div', 'text-[11px] text-[var(--ui-mist)] leading-relaxed', q.description),
        el('div', 'text-[11px] ms-mono text-[var(--ui-amber)]', `Recompensa: +${q.rewardCoins} oro${q.rewardSeedId ? ' + Semilla especial' : ''}`),
      );
      qList.appendChild(card);
    }
    panel.appendChild(qList);
    container.appendChild(panel);
  };

  return { mountShop, mountInventory, mountQuests };
}
