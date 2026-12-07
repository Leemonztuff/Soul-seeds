import type { MonsterSeedGameState } from '../core/GameState';
import { getAllSeeds, getSeedDef } from '../incubation/SeedDatabase';
import { getAllSolutions, getSolutionDef } from '../incubation/SolutionDatabase';
import { getAllItems, getShopCatalog, type ShopCategory } from '../progression/InventorySystem';
import { getZoneDisplayName } from '../progression/QuestSystem';
import { createBtn, el } from './uiHelpers';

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
      'pixel-panel w-full max-w-[680px] max-h-[86vh] p-3 flex flex-col gap-2.5 text-xs font-bold overflow-hidden pointer-events-auto',
    );
    panel.dataset.ui = 'shop-panel';

    const header = el('div', 'flex items-center justify-between border-b border-[var(--c16)] pb-2 shrink-0');
    const titleBox = el('div', 'flex flex-col');
    titleBox.append(
      el('h2', 'text-sm md:text-base font-bold text-[var(--c15)]', 'Tienda de Mercader Lyra'),
      el('span', 'text-[11px] text-[var(--c24)]', `Tu oro: ${state.coins}`),
    );
    header.append(
      titleBox,
      createBtn(
        'Cerrar',
        'px-2.5 py-1 bg-[var(--c55)] border-2 border-[var(--c1)] text-[var(--c15)] text-xs font-bold cursor-pointer',
        callbacks.onClose,
      ),
    );
    panel.appendChild(header);

    const topControls = el('div', 'flex flex-wrap items-center justify-between gap-1.5 shrink-0');
    const modeRow = el('div', 'flex gap-1');
    modeRow.append(
      createBtn(
        'Comprar',
        `px-3 py-1 border-2 text-xs font-bold cursor-pointer ${
          shopMode === 'buy' ? 'bg-[var(--c24)] border-[var(--c1)] text-[var(--c4)]' : 'bg-[var(--c55)] border-[var(--c16)] text-[var(--c15)]'
        }`,
        () => {
          shopMode = 'buy';
          mountShop(container, state);
        },
      ),
      createBtn(
        'Vender',
        `px-3 py-1 border-2 text-xs font-bold cursor-pointer ${
          shopMode === 'sell' ? 'bg-[var(--c24)] border-[var(--c1)] text-[var(--c4)]' : 'bg-[var(--c55)] border-[var(--c16)] text-[var(--c15)]'
        }`,
        () => {
          shopMode = 'sell';
          mountShop(container, state);
        },
      ),
    );

    const filterRow = el('div', 'flex gap-1');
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
          `px-2 py-1 border text-[11px] font-bold cursor-pointer ${
            shopFilter === fKey ? 'bg-[var(--c57)] border-[var(--c1)] text-[var(--c4)]' : 'bg-[var(--c55)] border-[var(--c16)] text-[var(--c15)]'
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

    const list = el('div', 'flex-1 min-h-0 overflow-y-auto flex flex-col gap-1.5 pr-1');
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
        const row = el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-2 flex items-center justify-between gap-2');
        const info = el('div', 'min-w-0');
        info.innerHTML = `
          <div class="text-xs font-bold truncate">${entry.name} <span class="text-[10px] text-[var(--c16)]">(Tienes: ${owned})</span></div>
          <div class="text-[10px] text-[var(--c16)] truncate">${entry.description}</div>
        `;
        row.append(
          info,
          createBtn(
            `Comprar (${entry.buyPrice})`,
            `px-2.5 py-1 border-2 border-[var(--c1)] text-[11px] font-bold shrink-0 ${
              canBuy ? 'bg-[var(--c43)] text-[var(--c4)] cursor-pointer' : 'bg-[var(--c13)] text-[var(--c11)] cursor-not-allowed'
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
        list.appendChild(el('div', 'p-4 text-center text-[var(--c16)]', 'No tienes existencias para vender en esta categoría.'));
      } else {
        for (const se of sellEntries) {
          const row = el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-2 flex items-center justify-between gap-2');
          row.append(
            el('div', 'text-xs font-bold truncate', `${se.name} (x${se.qty})`),
            createBtn(
              `Vender (+${se.price})`,
              'px-2.5 py-1 bg-[var(--c25)] border-2 border-[var(--c1)] text-[var(--c1)] text-[11px] font-bold cursor-pointer shrink-0',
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
      'pixel-panel w-full max-w-[620px] max-h-[86vh] p-3 flex flex-col gap-2.5 text-xs font-bold overflow-hidden pointer-events-auto',
    );
    panel.dataset.ui = 'inventory-panel';
    const header = el('div', 'flex items-center justify-between border-b border-[var(--c16)] pb-2 shrink-0');
    header.append(
      el('h2', 'text-sm md:text-base font-bold text-[var(--c15)]', `Mochila del Invocador · Oro: ${state.coins}`),
      createBtn(
        'Cerrar',
        'px-2.5 py-1 bg-[var(--c55)] border-2 border-[var(--c1)] text-[var(--c15)] text-xs font-bold cursor-pointer',
        callbacks.onClose,
      ),
    );
    panel.appendChild(header);

    const tabs = el('div', 'grid grid-cols-3 gap-1 shrink-0');
    const tabList: [typeof invTab, string][] = [
      ['items', 'Objetos'],
      ['seeds', 'Semillas'],
      ['solutions', 'Soluciones'],
    ];
    for (const [k, l] of tabList) {
      tabs.appendChild(
        createBtn(
          l,
          `py-1.5 border-2 text-xs font-bold cursor-pointer ${
            invTab === k ? 'bg-[var(--c24)] border-[var(--c1)] text-[var(--c4)]' : 'bg-[var(--c55)] border-[var(--c16)] text-[var(--c15)]'
          }`,
          () => {
            invTab = k;
            mountInventory(container, state);
          },
        ),
      );
    }
    panel.appendChild(tabs);

    const list = el('div', 'flex-1 min-h-0 overflow-y-auto flex flex-col gap-1.5 pr-1');
    list.dataset.ui = 'inventory-list';
    if (invTab === 'items') {
      const targetRow = el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-2 flex items-center gap-2');
      targetRow.appendChild(el('label', 'text-[11px]', 'Objetivo al usar:'));
      const sel = document.createElement('select');
      sel.className = 'flex-1 px-2 py-1 bg-[var(--c4)] border-2 border-[var(--c1)] text-xs font-bold';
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
        list.appendChild(el('div', 'p-4 text-center text-[var(--c16)]', 'No llevas consumibles.'));
      } else {
        for (const it of ownedItems) {
          const qty = state.itemsInventory[it.id] ?? 0;
          const canWorldUse = it.effect === 'heal_hp' || it.effect === 'heal_mp';
          const row = el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-2 flex items-center justify-between gap-2');
          const info = el('div', 'min-w-0');
          info.innerHTML = `<div class="text-xs font-bold">${it.name} <span class="tabular-nums">x${qty}</span></div><div class="text-[10px] text-[var(--c16)]">${it.description}</div>`;
          row.appendChild(info);
          if (canWorldUse) {
            row.appendChild(
              createBtn(
                'Usar',
                'px-2.5 py-1 bg-[var(--c43)] border-2 border-[var(--c1)] text-[var(--c4)] text-[11px] font-bold cursor-pointer shrink-0',
                () => callbacks.onUseWorldItem(it.id, itemTargetMonsterId || undefined),
              ),
            );
          } else {
            row.appendChild(el('span', 'text-[10px] px-2 py-1 bg-[var(--c4)] border border-[var(--c16)] shrink-0', 'Solo combate'));
          }
          list.appendChild(row);
        }
      }
    } else if (invTab === 'seeds') {
      const ownedSeeds = Object.entries(state.seedsInventory).filter(([, q]) => q > 0);
      if (ownedSeeds.length === 0) {
        list.appendChild(el('div', 'p-4 text-center text-[var(--c16)]', 'No tienes semillas guardadas.'));
      } else {
        for (const [id, q] of ownedSeeds) {
          const s = getSeedDef(id);
          if (!s) continue;
          const card = el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-2 flex flex-col gap-0.5');
          card.innerHTML = `
            <div class="flex justify-between"><span>${s.name} (x${q})</span><span class="text-[10px] text-[var(--c24)]">${s.familyLabel} · ${s.rarity}</span></div>
            <div class="text-[10px] text-[var(--c16)]">${s.description}</div>
            <div class="text-[10px]">Temperaturas compatibles: ${s.compatibleTemps.join(', ')} · ${s.discoveryInfo}</div>
          `;
          list.appendChild(card);
        }
      }
    } else {
      const ownedSols = Object.entries(state.solutionsInventory).filter(([, q]) => q > 0);
      if (ownedSols.length === 0) {
        list.appendChild(el('div', 'p-4 text-center text-[var(--c16)]', 'No tienes soluciones guardadas.'));
      } else {
        for (const [id, q] of ownedSols) {
          const sol = getSolutionDef(id);
          if (!sol) continue;
          const card = el('div', 'bg-[var(--c55)] border border-[var(--c16)] p-2 flex flex-col gap-0.5');
          card.innerHTML = `
            <div class="flex justify-between"><span>${sol.name} (x${q})</span><span class="text-[10px] text-[var(--c57)]">${sol.categoryLabel}</span></div>
            <div class="text-[10px] text-[var(--c16)]">${sol.description}</div>
          `;
          list.appendChild(card);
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
      'pixel-panel w-full max-w-[560px] max-h-[85vh] p-3 flex flex-col gap-2.5 text-xs font-bold overflow-hidden pointer-events-auto',
    );
    panel.dataset.ui = 'quests-panel';
    const header = el('div', 'flex items-center justify-between border-b border-[var(--c16)] pb-2');
    header.append(
      el('h2', 'text-sm md:text-base font-bold text-[var(--c15)]', 'Encargos y Zonas del Claro'),
      createBtn(
        'Cerrar',
        'px-2.5 py-1 bg-[var(--c55)] border-2 border-[var(--c1)] text-[var(--c15)] text-xs font-bold cursor-pointer',
        callbacks.onClose,
      ),
    );
    panel.appendChild(header);

    const zonesBox = el('div', 'bg-[var(--c0)] text-[var(--c4)] border-2 border-[var(--c1)] p-2 flex flex-col gap-1');
    zonesBox.appendChild(el('div', 'text-[11px] text-[var(--c25)]', 'Zonas desbloqueadas'));
    const zPills = el('div', 'flex flex-wrap gap-1.5');
    const allZones: ('pueblo_central' | 'pradera_rio' | 'senda_bosque')[] = [
      'pueblo_central',
      'pradera_rio',
      'senda_bosque',
    ];
    for (const z of allZones) {
      const unlocked = state.unlockedZones.includes(z);
      zPills.appendChild(
        el(
          'span',
          `px-2 py-0.5 border text-[10px] ${
            unlocked ? 'bg-[var(--c43)] border-[var(--c4)] text-[var(--c4)]' : 'bg-[var(--c30)] border-[var(--c16)] text-[var(--c16)]'
          }`,
          `${getZoneDisplayName(z)}${unlocked ? ' ✓' : ' (Bloqueada)'}`,
        ),
      );
    }
    zonesBox.appendChild(zPills);
    panel.appendChild(zonesBox);

    const qList = el('div', 'flex-1 overflow-y-auto flex flex-col gap-1.5');
    qList.dataset.ui = 'quest-list';
    for (const q of state.quests) {
      const card = el(
        'div',
        `p-2.5 border-2 flex flex-col gap-1 ${
          q.completed ? 'bg-[var(--c43)] border-[var(--c1)] text-[var(--c4)]' : 'bg-[var(--c55)] border-[var(--c16)] text-[var(--c15)]'
        }`,
      );
      const top = el('div', 'flex justify-between items-center');
      top.append(
        el('span', 'text-xs font-bold', q.title),
        el('span', 'text-[10px] px-1.5 py-0.5 bg-[var(--c0)] text-[var(--c25)]', q.completed ? 'COMPLETADO' : 'ACTIVO'),
      );
      card.append(
        top,
        el('div', 'text-[11px] opacity-90', q.description),
        el('div', 'text-[10px] opacity-90', `Recompensa: +${q.rewardCoins} oro${q.rewardSeedId ? ' + Semilla especial' : ''}`),
      );
      qList.appendChild(card);
    }
    panel.appendChild(qList);
    container.appendChild(panel);
  };

  return { mountShop, mountInventory, mountQuests };
}
