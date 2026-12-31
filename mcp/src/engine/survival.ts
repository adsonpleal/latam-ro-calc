/**
 * How long a player lasts against another one. The one place for this arithmetic: the MCP
 * tools and the `optimize-build` skill both read it, so a tank searched with one is
 * confirmed by the other.
 *
 * Everything is the *expected* value: accuracy, critical rate and the target's block chance
 * are inside the DPS, and the damage of a use is that DPS over the uses per second.
 */
import { MISC_DAMAGE_SKILL_IDS } from 'src/app/constants/block-immune-skills';
import { SkillType } from 'src/app/models/damage-summary.model';
import { elementPtBr } from 'src/app/constants/monster-i18n';
import { defenderReductionSteps, isGvgMode, PlayerTargetProfile, PvpMode, woeGlobalMultiplier } from 'src/app/core/pvp';
import { buildReductionCategories } from 'src/app/core/reduction-breakdown';
import { SKILL_ID_BY_NAME } from 'src/app/skills';
import { round } from 'src/app/utils';

export interface Duel {
  hp: number;
  dps: number;
  /** Mean damage of one use, the misses and the blocked ones counted as zero. */
  perUse: number;
  usesPerSec: number;
  accuracy: number;
  blockChance: number;
  /** Mean uses and seconds until the HP is gone. Infinity when nothing gets through. */
  usesToDie: number;
  secondsToDie: number;
}

/** What the attack `dmg` (a damage summary solved against the target) does to somebody with `hp`. */
export function duel(dmg: any, hp: number): Duel {
  const dps = dmg?.requireTxt ? 0 : Number(dmg?.skillDps) || 0;
  const usesPerSec = Number(dmg?.skillDpsInputHitsPerSec) || 0;
  const perUse = usesPerSec ? dps / usesPerSec : 0;

  return {
    hp, dps, perUse, usesPerSec,
    accuracy: Number(dmg?.skillAccuracy ?? 100),
    blockChance: Number(dmg?.skillBlockChance) || 0,
    usesToDie: perUse ? hp / perUse : Infinity,
    secondsToDie: dps ? hp / dps : Infinity,
  };
}

/**
 * The cuts the target takes off this attack, one per stage and in the order they multiply.
 * The names are the formula graph's. Aura Sagrada is a stage of its own (docs/pvp.md §4.1).
 */
export function cutsAgainst(dmg: any, skillName: string, target: PlayerTargetProfile, mode: PvpMode = 'ros'): { label: string; percent: number }[] {
  const steps = defenderReductionSteps({
    bonus: target.defenderBonus,
    dmgType: dmg.dmgType === SkillType.MAGICAL ? 'magical' : 'physical',
    attackerRace: 'player_human',
    attackerElement: String(dmg.skillPropertyAtk || 'neutral').toLowerCase(),
    attackerSize: 'm',
    attackerType: 'normal',
    isRanged: dmg.dmgType === SkillType.RANGE,
    isMisc: MISC_DAMAGE_SKILL_IDS.has(SKILL_ID_BY_NAME[skillName]),
  });
  const layer = woeGlobalMultiplier(mode, 'skill');
  const rows = steps.map(({ label, factor }) => ({ label, percent: round((1 - factor) * 100, 2) }));

  return layer === 1 ? rows : [...rows, { label: isGvgMode(mode) && mode !== 'ros' ? 'Redução da guerra' : 'Redução do RO Stars', percent: round((1 - layer) * 100, 2) }];
}

/** Everything about a build that decides what it takes, whoever attacks it. */
export function defenseSheet(target: PlayerTargetProfile) {
  const { hp, def, softDef, mdef, softMdef, flee } = target;

  return {
    hp, def, softDef, mdef, softMdef, flee,
    armorElement: elementPtBr(`${target.armorElement ?? 'Neutral'} 1`),
    /** Percent by category: added inside one, multiplied across them. */
    reductions: Object.fromEntries(buildReductionCategories(target.defenderBonus, 'pvp')
      .map(({ label, rows }) => [label, Object.fromEntries(rows.map((row) => [row.label, row.percent]))])),
  };
}
