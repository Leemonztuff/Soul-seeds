import type * as THREE from 'three';
import type { BehaviorParams, ElementFamily, MutationRecord } from '../monsters/types';

export type CreatureRigId =
  | 'emberling'
  | 'mossback'
  | 'aquafin'
  | 'stoneclaw'
  | 'wispkin'
  | 'thornbeast'
  | 'avian'
  | 'serpent'
  | 'scarab'
  | 'lamia'
  | 'summoner';

export type CreatureAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'attack'
  | 'special'
  | 'hit'
  | 'victory'
  | 'defeat'
  | 'summon';

export type PersonalityArchetype = 'aggressive' | 'defensive' | 'timid' | 'swift' | 'balanced';

export type VfxKind =
  | 'embers'
  | 'leaves'
  | 'water'
  | 'dust'
  | 'rock'
  | 'magic'
  | 'summon_aura'
  | 'impact';

export interface PersonalityPosture {
  archetype: PersonalityArchetype;
  label: string;
  /** Forward body pitch lean in radians (+ = aggressive forward lean, - = cautious/timid lean back) */
  forwardLean: number;
  /** Multiplier for idle/walk cadence speed */
  tempoScale: number;
  /** Multiplier for vertical bounce / energetic sway */
  bounceScale: number;
  /** Slight head darting / cautious scanning amplitude */
  headAlertness: number;
  /** Visual recoil amplification on hit */
  recoilScale: number;
}

export interface MutationVisualTraits {
  hasMutation: boolean;
  variantKind: 'none' | 'aurea' | 'cristalina' | 'feral';
  addCrownHalo: boolean;
  addCrystalSpines: boolean;
  addFeralHorns: boolean;
  eyeColorOverride: number | null;
  extraVfx: VfxKind | null;
  visualSummary: string;
}

export interface CreatureVisualProfile {
  speciesId: string;
  rigId: CreatureRigId;
  element: ElementFamily;
  paletteColors: readonly [number, number, number];
  behavior: BehaviorParams;
  agility: number;
  mutation?: MutationRecord | null;
  scale?: number;
}

export interface CreatureRigParts {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  jaw?: THREE.Group;
  eyes: THREE.Mesh[];
  leftArm?: THREE.Group;
  rightArm?: THREE.Group;
  leftLeg?: THREE.Group;
  rightLeg?: THREE.Group;
  backLeftLeg?: THREE.Group;
  backRightLeg?: THREE.Group;
  tailSegments: THREE.Group[];
  wingsOrFins: THREE.Group[];
  haloRings: THREE.Object3D[];
  distinctives: THREE.Object3D[];
  mutationGroup: THREE.Group;
  eyeMaterials: THREE.MeshBasicMaterial[];
  bodyMaterials: THREE.MeshToonMaterial[];
}

export interface CreaturePoseSnapshot {
  state: CreatureAnimState;
  previousState: CreatureAnimState;
  stateTime: number;
  blendAlpha: number;
  isOneShotActive: boolean;
  isDefeated: boolean;
}
