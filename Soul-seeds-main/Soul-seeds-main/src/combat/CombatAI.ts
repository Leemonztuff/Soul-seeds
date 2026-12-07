import { getSkillsForMonster } from '../monsters/MonsterDatabase';
import type { SkillDef } from '../monsters/types';
import { getReachableTiles, manhattanDist, getTilesInArea } from './CombatGrid';
import { nextDeterministicRand } from './DamageSystem';
import type { CombatUnit, GridTile } from './types';

export interface AIDecision {
  moveTarget: { gx: number; gz: number } | null;
  skillId: string | null;
  targetUnitId: string | null;
  aoeCenter: { gx: number; gz: number } | null;
  disobeyed: boolean;
  hesitated: boolean;
}

/**
 * Deterministic tactical AI driven by the 5 behavior parameters + TacticalOrder.
 */
export function decideMonsterAction(
  unit: CombatUnit,
  units: readonly CombatUnit[],
  tiles: readonly GridTile[],
  gridWidth: number,
  gridHeight: number,
  rngState: number,
): { decision: AIDecision; nextRngState: number } {
  let state = rngState;
  const rWill = nextDeterministicRand(state);
  state = rWill.nextState;
  const rObey = nextDeterministicRand(state);
  state = rObey.nextState;

  // Low willToFight when wounded can cause hesitation
  const hpRatio = unit.hp / Math.max(1, unit.maxHp);
  const effectiveWill = unit.behavior.willToFight + unit.obedienceBonus;
  if (hpRatio < 0.35 && effectiveWill < 65 && rWill.value > effectiveWill / 100) {
    return {
      decision: { moveTarget: null, skillId: null, targetUnitId: null, aoeCenter: null, disobeyed: false, hesitated: true },
      nextRngState: state,
    };
  }

  // Check obedience to player order
  const effectiveObedience = Math.min(100, unit.behavior.obedience + unit.obedienceBonus);
  let activeOrder = unit.order;
  let disobeyed = false;
  if (unit.team === 'player' && rObey.value > effectiveObedience / 100) {
    disobeyed = true;
    // Revert to natural personality inclination
    activeOrder = unit.behavior.aggressiveness >= unit.behavior.defensiveness ? 'attack' : 'defend';
  }

  const allies = units.filter((u) => u.alive && u.team === unit.team);
  const enemies = units.filter((u) => u.alive && u.team !== unit.team);
  if (enemies.length === 0) {
    return {
      decision: { moveTarget: null, skillId: null, targetUnitId: null, aoeCenter: null, disobeyed, hesitated: false },
      nextRngState: state,
    };
  }

  const skills = getSkillsForMonster(unit.skills).filter((sk) => sk.cost <= unit.mp);
  const offensiveSkills = skills.filter((sk) => sk.category !== 'curacion' && sk.category !== 'proteccion');
  const healSkill = skills.find((sk) => sk.category === 'curacion');
  const shieldSkill = skills.find((sk) => sk.category === 'proteccion');

  // Sort enemies based on order
  const sortedEnemies = enemies.slice().sort((a, b) => {
    if (activeOrder === 'focus_target') {
      if (a.hp !== b.hp) return a.hp - b.hp;
    }
    const da = manhattanDist(unit.gx, unit.gz, a.gx, a.gz);
    const db = manhattanDist(unit.gx, unit.gz, b.gx, b.gz);
    return da - db;
  });

  const primaryTarget = sortedEnemies[0];
  const summonerAlly = allies.find((a) => a.isSummoner);
  const woundedAlly = allies
    .slice()
    .sort((a, b) => a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp))[0];

  // Determine desired movement position
  const reachable = getReachableTiles(tiles, gridWidth, gridHeight, units, unit);
  let moveTarget: { gx: number; gz: number } | null = null;

  if (activeOrder !== 'hold' && reachable.length > 0) {
    if (activeOrder === 'defend' && summonerAlly) {
      // Stay close to summoner or between summoner and nearest enemy
      const curDistToSummoner = manhattanDist(unit.gx, unit.gz, summonerAlly.gx, summonerAlly.gz);
      if (curDistToSummoner > 2) {
        let best = reachable[0];
        let bestScore = Infinity;
        for (const tile of reachable) {
          const dSum = manhattanDist(tile.gx, tile.gz, summonerAlly.gx, summonerAlly.gz);
          const dEn = manhattanDist(tile.gx, tile.gz, primaryTarget.gx, primaryTarget.gz);
          const score = dSum * 2 + dEn * 0.5;
          if (score < bestScore) {
            bestScore = score;
            best = tile;
          }
        }
        moveTarget = best;
      }
    } else {
      // Attack / Advance / Focus target: close distance to best attack range
      const maxRange = offensiveSkills.reduce((m, s) => Math.max(m, s.range), 1);
      const curDist = manhattanDist(unit.gx, unit.gz, primaryTarget.gx, primaryTarget.gz);
      if (curDist > maxRange || activeOrder === 'advance') {
        let best: { gx: number; gz: number } | null = null;
        let bestDist = curDist;
        for (const tile of reachable) {
          const d = manhattanDist(tile.gx, tile.gz, primaryTarget.gx, primaryTarget.gz);
          if (d < bestDist) {
            bestDist = d;
            best = tile;
          }
        }
        moveTarget = best;
      }
    }
  }

  const effectiveGx = moveTarget ? moveTarget.gx : unit.gx;
  const effectiveGz = moveTarget ? moveTarget.gz : unit.gz;

  // Choose skill & target from effective position
  let chosenSkill: SkillDef | null = null;
  let chosenTargetId: string | null = null;
  let chosenAoeCenter: { gx: number; gz: number } | null = null;

  // Defensive/heal check
  if (
    healSkill &&
    woundedAlly &&
    woundedAlly.hp / Math.max(1, woundedAlly.maxHp) < 0.55 &&
    manhattanDist(effectiveGx, effectiveGz, woundedAlly.gx, woundedAlly.gz) <= healSkill.range &&
    (activeOrder === 'defend' || unit.behavior.defensiveness >= 60)
  ) {
    chosenSkill = healSkill;
    chosenTargetId = woundedAlly.unitId;
  } else if (
    shieldSkill &&
    (activeOrder === 'defend' || unit.behavior.defensiveness >= 75) &&
    !unit.statuses.some((s) => s.kind === 'shield')
  ) {
    chosenSkill = shieldSkill;
    chosenTargetId = unit.unitId;
  } else {
    // Pick highest-power offensive skill in range of any enemy
    const rankedSkills = offensiveSkills.slice().sort((a, b) => b.power - a.power);
    for (const sk of rankedSkills) {
      if (sk.aoe) {
        // Find best AoE center: tile that hits the most enemies
        const areaTiles = getTilesInArea(
          gridWidth,
          gridHeight,
          effectiveGx,
          effectiveGz,
          sk.aoeRadius,
          sk.aoeShape,
          true,
        );
        let bestCenter: { gx: number; gz: number } | null = null;
        let bestHits = 0;
        for (const center of areaTiles) {
          const area = getTilesInArea(
            gridWidth,
            gridHeight,
            center.gx,
            center.gz,
            sk.aoeRadius,
            sk.aoeShape,
            false,
          );
          const hits = area.filter((t) =>
            sortedEnemies.some((en) => en.gx === t.gx && en.gz === t.gz),
          ).length;
          if (hits > bestHits) {
            bestHits = hits;
            bestCenter = center;
          }
        }
        if (bestCenter && bestHits > 0) {
          chosenSkill = sk;
          chosenAoeCenter = bestCenter;
          break;
        }
      } else {
        for (const en of sortedEnemies) {
          if (manhattanDist(effectiveGx, effectiveGz, en.gx, en.gz) <= sk.range) {
            chosenSkill = sk;
            chosenTargetId = en.unitId;
            break;
          }
        }
        if (chosenSkill) break;
      }
    }
  }

  return {
    decision: {
      moveTarget,
      skillId: chosenSkill?.id ?? null,
      targetUnitId: chosenTargetId,
      aoeCenter: chosenAoeCenter ?? null,
      disobeyed,
      hesitated: false,
    },
    nextRngState: state,
  };
}
