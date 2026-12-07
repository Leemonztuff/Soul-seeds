import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  ALL_MONSTER_RIG_IDS,
  CreatureAnimator,
  SIGNATURE_CREATURE_IDS,
  computePersonalityPosture,
  createCreatureInstance3D,
  profileFromMonsterInstance,
  resolveCreatureRigId,
  resolveMutationVisuals,
  resolveSpeciesRarity,
  type CreatureAnimState,
} from './index';
import { getAllMonsterSpecies, getMonsterSpecies } from '../monsters/MonsterDatabase';
import { createMonsterInstance } from '../monsters/MonsterFactory';
import { resolveIncubationSpeciesId } from '../incubation/IncubationSystem';
import { createNewGameState } from '../core/GameState';
import { beginEncounter, getArenaEncounter } from '../core/GameActions';
import { summonerMove, summonerSummonMonster } from '../combat/TacticalCombatEngine';

function makeDummyToonGradient(): THREE.DataTexture {
  const data = new Uint8Array([80, 80, 80, 255, 160, 160, 160, 255, 240, 240, 240, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

test('all 6 signature creatures exist in MonsterDatabase and hatch deterministically across seed families', () => {
  const hatchedSet = new Set<string>();
  const baseSeeds = ['seed_ignis_ember', 'seed_sylva_sprout', 'seed_aqua_dew'];

  for (const seedId of baseSeeds) {
    for (let temp = 1; temp <= 9; temp++) {
      hatchedSet.add(resolveIncubationSpeciesId(seedId, temp));
    }
  }

  for (const id of SIGNATURE_CREATURE_IDS) {
    const species = getMonsterSpecies(id);
    assert.ok(species, `Missing signature species ${id}`);
    assert.equal(resolveCreatureRigId(species.id, species.archetype), id);
    assert.ok(hatchedSet.has(id), `Signature species ${id} should be hatchable from base seeds`);
    assert.ok(resolveSpeciesRarity(id, false).length > 0);
  }
});

test('CreatureAnimator supports all 9 states with mutual exclusion, priority, defeat lock, and one-shot return', () => {
  const posture = computePersonalityPosture(
    { willToFight: 80, summonSpeed: 75, obedience: 70, aggressiveness: 85, defensiveness: 30 },
    16,
  );
  const anim = new CreatureAnimator('emberling', posture, 0);

  assert.equal(anim.getState(), 'idle');
  anim.setLocomotionState('walk');
  assert.equal(anim.getState(), 'walk');
  anim.setLocomotionState('run');
  assert.equal(anim.getState(), 'run');

  // Higher priority summon blocks lower priority attack
  assert.equal(anim.triggerAction('summon'), true);
  assert.equal(anim.getState(), 'summon');
  assert.equal(anim.triggerAction('attack'), false);
  assert.equal(anim.getState(), 'summon');

  // Stepping past summon duration returns to base locomotion ('run')
  for (let i = 0; i < 20; i++) anim.step(0.06);
  assert.equal(anim.getState(), 'run');

  // Attack -> hit interrupt (hit has higher priority than attack)
  assert.equal(anim.triggerAction('attack'), true);
  assert.equal(anim.getState(), 'attack');
  anim.setLocomotionState('idle'); // queued locomotion must not interrupt attack
  assert.equal(anim.getState(), 'attack');
  assert.equal(anim.triggerAction('hit'), true);
  assert.equal(anim.getState(), 'hit');

  // Return to idle after hit
  for (let i = 0; i < 12; i++) anim.step(0.05);
  assert.equal(anim.getState(), 'idle');

  // Special & victory states
  assert.equal(anim.triggerAction('special'), true);
  assert.equal(anim.getState(), 'special');
  for (let i = 0; i < 20; i++) anim.step(0.05);
  assert.equal(anim.getState(), 'idle');

  anim.setLocomotionState('victory');
  assert.equal(anim.getState(), 'victory');

  // Defeat locks state against non-forced transitions
  assert.equal(anim.triggerAction('defeat'), true);
  assert.equal(anim.getState(), 'defeat');
  assert.equal(anim.triggerAction('attack'), false);
  anim.setLocomotionState('idle');
  assert.equal(anim.getState(), 'defeat');
});

test('personality posture and mutation visual traits reflect real gameplay parameters', () => {
  const aggr = computePersonalityPosture(
    { willToFight: 80, summonSpeed: 60, obedience: 65, aggressiveness: 86, defensiveness: 30 },
    12,
  );
  assert.equal(aggr.archetype, 'aggressive');
  assert.ok(aggr.forwardLean > 0.1);

  const def = computePersonalityPosture(
    { willToFight: 82, summonSpeed: 45, obedience: 80, aggressiveness: 40, defensiveness: 88 },
    8,
  );
  assert.equal(def.archetype, 'defensive');
  assert.ok(def.tempoScale < 1);

  const timid = computePersonalityPosture(
    { willToFight: 48, summonSpeed: 70, obedience: 75, aggressiveness: 42, defensiveness: 68 },
    14,
  );
  assert.equal(timid.archetype, 'timid');
  assert.ok(timid.headAlertness > 0.15);

  const swift = computePersonalityPosture(
    { willToFight: 70, summonSpeed: 84, obedience: 72, aggressiveness: 60, defensiveness: 55 },
    19,
  );
  assert.equal(swift.archetype, 'swift');
  assert.ok(swift.tempoScale > 1.2);

  // Mutation visuals never fire when occurred === false
  const noMut = resolveMutationVisuals({
    occurred: false,
    variantName: null,
    statBoostSummary: 'Sin mutación',
    grantedSkillId: null,
    colorTintIndex: null,
  });
  assert.equal(noMut.hasMutation, false);
  assert.equal(noMut.addCrownHalo, false);

  const aurea = resolveMutationVisuals({
    occurred: true,
    variantName: 'Variante Áurea',
    statBoostSummary: 'PV +10',
    grantedSkillId: 'sk_nova_special',
    colorTintIndex: 3,
  });
  assert.equal(aurea.variantKind, 'aurea');
  assert.equal(aurea.addCrownHalo, true);

  const crystal = resolveMutationVisuals({
    occurred: true,
    variantName: 'Mutación Cristalina',
    statBoostSummary: 'ELEM +5',
    grantedSkillId: 'sk_frost_wave',
    colorTintIndex: 5,
  });
  assert.equal(crystal.variantKind, 'cristalina');
  assert.equal(crystal.addCrystalSpines, true);
});

test('all 6 signature creatures and mutated variants build valid, non-DoubleSide articulated 3D rigs', () => {
  const grad = makeDummyToonGradient();
  const allAnimStates: CreatureAnimState[] = [
    'idle',
    'walk',
    'run',
    'attack',
    'special',
    'hit',
    'victory',
    'summon',
    'defeat',
  ];

  for (const id of SIGNATURE_CREATURE_IDS) {
    const species = getMonsterSpecies(id)!;
    const inst = createMonsterInstance({
      speciesId: id,
      level: 2,
      incubationHistory: {
        seedId: 'seed_test',
        seedName: 'Test',
        temperature: 5,
        solutionsUsed: [],
        rngSeed: 77,
        incubatedAtDay: 1,
        mutation:
          id === 'emberling'
            ? {
                occurred: true,
                variantName: 'Variante Áurea',
                statBoostSummary: 'PV +10',
                grantedSkillId: null,
                colorTintIndex: 3,
              }
            : {
                occurred: false,
                variantName: null,
                statBoostSummary: 'Sin mutación',
                grantedSkillId: null,
                colorTintIndex: null,
              },
      },
    });

    const creature = createCreatureInstance3D(profileFromMonsterInstance(inst, species, 1.0), grad);
    assert.ok(creature.parts.eyes.length >= 2, `${id} should have expressive eyes`);

    // Verify no DoubleSide materials and valid finite geometry
    let meshCount = 0;
    creature.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        meshCount++;
        const mesh = obj as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          assert.notEqual(m.side, THREE.DoubleSide, `${id} must never use THREE.DoubleSide`);
        }
      }
    });
    assert.ok(meshCount >= 8, `${id} should be a detailed multi-part creature rig (got ${meshCount} meshes)`);

    // Verify mutation crown attached only on mutated emberling
    if (id === 'emberling') {
      assert.equal(creature.mutationVisuals.addCrownHalo, true);
      assert.ok(creature.parts.haloRings.length >= 1);
    }

    // Exercise all 9 animation states + VFX bursts cleanly
    for (const st of allAnimStates) {
      if (st === 'idle' || st === 'walk' || st === 'run' || st === 'victory') {
        creature.animator.reset(st);
      } else {
        creature.triggerAction(st, true);
      }
      creature.triggerBurst('impact', 4);
      creature.update(0.03);
    }

    creature.dispose();
  }

  grad.dispose();
});

test('tactical combat emits visual events on move and summon with matching speciesId', () => {
  let state = createNewGameState(101);
  state = beginEncounter(state, getArenaEncounter(0));
  let cs = state.combatState!;

  cs = summonerMove(cs, 2, 3);
  assert.equal(cs.lastEvent?.kind, 'move');
  assert.equal(cs.lastEvent?.actorUnitId, 'player_summoner');

  const starter = {
    ...state.monsters[0],
    behavior: { ...state.monsters[0].behavior, summonSpeed: 100 },
  };
  cs = summonerSummonMonster(cs, starter, 3, 3);
  assert.equal(cs.lastEvent?.kind, 'summon');
  const summonedUnit = cs.units.find((u) => u.sourceMonsterId === starter.id);
  assert.ok(summonedUnit);
  assert.equal(summonedUnit.speciesId, 'emberling');
});

test('all 10 monster 3D rigs (including avian, serpent, scarab, lamia) and all 33 species build cleanly without DoubleSide', () => {
  const grad = makeDummyToonGradient();
  const allSpecies = getAllMonsterSpecies();
  assert.ok(allSpecies.length >= 33, `Expected at least 33 species, got ${allSpecies.length}`);

  const representativeByRig = new Map<string, string>();
  for (const sp of allSpecies) {
    const rigId = resolveCreatureRigId(sp.id, sp.archetype);
    assert.ok(ALL_MONSTER_RIG_IDS.includes(rigId as (typeof ALL_MONSTER_RIG_IDS)[number]), `Unexpected rig ${rigId} for ${sp.id}`);
    assert.ok(resolveSpeciesRarity(sp.id, false).length > 0);
    for (const cIdx of sp.paletteColors) {
      assert.ok(cIdx >= 0 && cIdx < 64, `Invalid palette index ${cIdx} on ${sp.id}`);
    }
    if (!representativeByRig.has(rigId)) {
      representativeByRig.set(rigId, sp.id);
    }
  }

  for (const rigId of ALL_MONSTER_RIG_IDS) {
    const speciesId = representativeByRig.get(rigId);
    assert.ok(speciesId, `Missing species mapped to rig ${rigId}`);
    const species = getMonsterSpecies(speciesId)!;
    const inst = createMonsterInstance({
      speciesId: species.id,
      level: 2,
      incubationHistory: {
        seedId: 'seed_test',
        seedName: 'Test',
        temperature: 5,
        solutionsUsed: [],
        rngSeed: 77,
        incubatedAtDay: 1,
        mutation: {
          occurred: false,
          variantName: null,
          statBoostSummary: 'Sin mutación',
          grantedSkillId: null,
          colorTintIndex: null,
        },
      },
    });
    const creature = createCreatureInstance3D(profileFromMonsterInstance(inst, species, 1.0), grad);
    assert.ok(creature.parts.eyes.length >= 2, `${rigId} (${speciesId}) needs >= 2 expressive eyes`);

    let meshCount = 0;
    creature.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        meshCount++;
        const mesh = obj as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          assert.notEqual(m.side, THREE.DoubleSide, `${rigId} must never use THREE.DoubleSide`);
        }
      }
    });
    assert.ok(meshCount >= 8, `${rigId} should have >= 8 meshes (got ${meshCount})`);

    if (rigId === 'lamia') {
      assert.ok(meshCount >= 24, `lamia rig should have rich feminine & serpentine detail (got ${meshCount})`);
      assert.equal(creature.parts.tailSegments.length, 5, 'lamia should have 5 articulated serpent tail segments');
      assert.ok(creature.parts.leftArm && creature.parts.rightArm, 'lamia should have both articulated arms');
    }

    creature.triggerAction('attack', true);
    creature.update(0.04);
    creature.triggerAction('special', true);
    creature.update(0.04);
    creature.dispose();
  }

  grad.dispose();
});
