import itemsData from '../data/items.json';
import { getAllSeeds, getSeedDef } from '../incubation/SeedDatabase';
import { getAllSolutions, getSolutionDef } from '../incubation/SolutionDatabase';
import type { ElementFamily, StatusEffectKind } from '../monsters/types';

export type ItemEffectKind =
  | 'heal_hp'
  | 'heal_mp'
  | 'heal_both'
  | 'boost_obedience'
  | 'cure_status'
  | 'apply_regen'
  | 'apply_shield'
  | 'damage_enemy'
  | 'grant_xp';

export interface ItemDef {
  id: string;
  name: string;
  description: string;
  effect: ItemEffectKind;
  power: number;
  mpPower?: number;
  element?: ElementFamily;
  sideEffect?: StatusEffectKind;
  range?: number;
  buyPrice: number;
  sellPrice: number;
}

const ITEMS_LIST: ItemDef[] = itemsData as unknown as ItemDef[];
const ITEM_MAP = new Map<string, ItemDef>(ITEMS_LIST.map((it) => [it.id, it]));

export function getAllItems(): readonly ItemDef[] {
  return ITEMS_LIST;
}

export function getItemDef(id: string): ItemDef | undefined {
  return ITEM_MAP.get(id);
}

export type ShopCategory = 'item' | 'seed' | 'solution';

export interface ShopCatalogEntry {
  id: string;
  category: ShopCategory;
  name: string;
  description: string;
  buyPrice: number;
  sellPrice: number;
}

export function getShopCatalog(): ShopCatalogEntry[] {
  const entries: ShopCatalogEntry[] = [];
  for (const it of ITEMS_LIST) {
    entries.push({
      id: it.id,
      category: 'item',
      name: it.name,
      description: it.description,
      buyPrice: it.buyPrice,
      sellPrice: it.sellPrice,
    });
  }
  for (const s of getAllSeeds()) {
    entries.push({
      id: s.id,
      category: 'seed',
      name: s.name,
      description: `${s.familyLabel} · Temps ${s.compatibleTemps[0]}-${s.compatibleTemps[s.compatibleTemps.length - 1]}`,
      buyPrice: s.buyPrice,
      sellPrice: s.sellPrice,
    });
  }
  for (const sol of getAllSolutions()) {
    entries.push({
      id: sol.id,
      category: 'solution',
      name: sol.name,
      description: `${sol.categoryLabel}: ${sol.description}`,
      buyPrice: sol.buyPrice,
      sellPrice: sol.sellPrice,
    });
  }
  return entries;
}

export function addCount(inv: Record<string, number>, id: string, qty = 1): Record<string, number> {
  return { ...inv, [id]: (inv[id] ?? 0) + qty };
}

export function removeCount(inv: Record<string, number>, id: string, qty = 1): Record<string, number> | null {
  const cur = inv[id] ?? 0;
  if (cur < qty) return null;
  const next = { ...inv, [id]: cur - qty };
  if (next[id] <= 0) delete next[id];
  return next;
}
