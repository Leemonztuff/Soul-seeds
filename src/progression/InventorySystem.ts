import itemsData from '../data/items.json';
import { getSeedDef } from '../incubation/SeedDatabase';
import { getSolutionDef } from '../incubation/SolutionDatabase';

export interface ItemDef {
  id: string;
  name: string;
  description: string;
  effect: 'heal_hp' | 'heal_mp' | 'boost_obedience' | 'cure_status';
  power: number;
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
  const seedIds = ['seed_ignis_ember', 'seed_sylva_sprout', 'seed_aqua_dew', 'seed_ignis_solar'];
  for (const sid of seedIds) {
    const s = getSeedDef(sid);
    if (s) {
      entries.push({
        id: s.id,
        category: 'seed',
        name: s.name,
        description: `${s.familyLabel} · Temps ${s.compatibleTemps[0]}-${s.compatibleTemps[s.compatibleTemps.length - 1]}`,
        buyPrice: s.buyPrice,
        sellPrice: s.sellPrice,
      });
    }
  }
  const solIds = [
    'sol_vital',
    'sol_mental',
    'sol_atk_fis',
    'sol_def_fis',
    'sol_def_men',
    'sol_agilidad',
    'sol_actuacion',
    'sol_elemental',
  ];
  for (const solId of solIds) {
    const sol = getSolutionDef(solId);
    if (sol) {
      entries.push({
        id: sol.id,
        category: 'solution',
        name: sol.name,
        description: `${sol.categoryLabel}: ${sol.description}`,
        buyPrice: sol.buyPrice,
        sellPrice: sol.sellPrice,
      });
    }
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
