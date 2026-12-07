import type { CombatEncounterConfig } from '../combat/types';

export interface DungeonRoom {
  floor: number;
  type: 'encounter' | 'treasure' | 'fountain' | 'boss';
  title: string;
  description: string;
  cleared: boolean;
  rewardSeedId?: string;
  rewardSolutionId?: string;
  rewardItemId?: string;
  encounter?: CombatEncounterConfig;
}

export interface DungeonState {
  active: boolean;
  floor: number;
  maxFloors: number;
  currentRoom: DungeonRoom;
  roomsCleared: number;
}

export function createInitialDungeonState(): DungeonState {
  return {
    active: true,
    floor: 1,
    maxFloors: 5,
    roomsCleared: 0,
    currentRoom: {
      floor: 1,
      type: 'encounter',
      title: 'Cámara de las Raíces Oscuras',
      description: 'Un pasadizo subterráneo cubierto de esporas luminiscentes y raíces primigenias.',
      cleared: false,
      rewardSeedId: 'seed_sylva_sprout',
      rewardSolutionId: 'sol_vital',
      encounter: {
        encounterId: 'dung_f1_enc',
        title: 'Guardián de las Raíces · Piso 1',
        isArenaBattle: false,
        enemyMonsters: [
          { speciesId: 'mossback', name: 'Sombra Musgo', level: 2, gx: 6, gz: 3, order: 'attack' },
          { speciesId: 'sproutimp', name: 'Duende Caverna', level: 2, gx: 7, gz: 4, order: 'hold' },
        ],
        rewardCoins: 40,
        rewardXp: 60,
        rewardSeedId: 'seed_sylva_sprout',
        rewardSolutionId: 'sol_vital',
      },
    },
  };
}

export function getNextDungeonRoom(floor: number): DungeonRoom {
  if (floor >= 5) {
    return {
      floor: 5,
      type: 'boss',
      title: 'Sagrario del Alquimista Ancestral · Piso 5',
      description: 'El núcleo de las Ruinas de Alquimia. Un gólem primigenio custodia el tesoro definitivo.',
      cleared: false,
      rewardSeedId: 'seed_ignis_phoenix',
      rewardSolutionId: 'sol_actuacion',
      rewardItemId: 'item_wisdom_fruit',
      encounter: {
        encounterId: 'dung_boss_f5',
        title: 'Jefe de las Ruinas · Gólem Alquímico',
        isArenaBattle: true,
        enemyMonsters: [
          { speciesId: 'magmagolem', name: 'Gólem Ancestral', level: 6, gx: 6, gz: 2, order: 'defend' },
          { speciesId: 'auradrake', name: 'Draco Protector', level: 6, gx: 7, gz: 4, order: 'focus_target' },
          { speciesId: 'lampdjinn', name: 'Genio Primario', level: 5, gx: 8, gz: 3, order: 'advance' },
        ],
        rewardCoins: 350,
        rewardXp: 450,
        rewardSeedId: 'seed_ignis_phoenix',
        rewardSolutionId: 'sol_mental',
        unlocksZone: 'ciudadela_sol',
      },
    };
  }

  const roomTypes: DungeonRoom['type'][] = floor % 2 === 0 ? ['treasure', 'fountain'] : ['encounter', 'encounter'];
  const t = roomTypes[Math.floor(Math.random() * roomTypes.length)];

  if (t === 'fountain') {
    return {
      floor,
      type: 'fountain',
      title: `Fuente Alquímica · Piso ${floor}`,
      description: 'Una pila de agua cristalina y radiante que emana vapores restauradores.',
      cleared: false,
      rewardItemId: 'item_meadow_nectar',
    };
  }
  if (t === 'treasure') {
    return {
      floor,
      type: 'treasure',
      title: `Cámara del Tesoro · Piso ${floor}`,
      description: 'Cofres sellados con runas que contienen semillas raras y soluciones.',
      cleared: false,
      rewardSeedId: floor === 2 ? 'seed_aqua_dew' : floor === 3 ? 'seed_sylva_emerald' : 'seed_ignis_forge',
      rewardSolutionId: 'sol_elemental',
    };
  }

  return {
    floor,
    type: 'encounter',
    title: `Sala Subterránea · Piso ${floor}`,
    description: 'Criaturas salvajes adaptadas a la oscuridad de las ruinas custodian el camino.',
    cleared: false,
    rewardSeedId: 'seed_sylva_gale',
    rewardSolutionId: 'sol_agilidad',
    encounter: {
      encounterId: `dung_f${floor}_enc`,
      title: `Combate en Ruinas · Piso ${floor}`,
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: floor >= 3 ? 'basaltusk' : 'thornbeast', name: 'Vigilante Subterráneo', level: floor + 1, gx: 6, gz: 3, order: 'attack' },
        { speciesId: 'wispkin', name: 'Luminaria', level: floor, gx: 7, gz: 4, order: 'hold' },
      ],
      rewardCoins: 60 + floor * 20,
      rewardXp: 80 + floor * 25,
      rewardSeedId: floor >= 3 ? 'seed_aqua_abyss' : 'seed_ignis_solar',
      rewardSolutionId: 'sol_def_men',
    },
  };
}
