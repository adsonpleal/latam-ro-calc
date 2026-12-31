import { addBonus, floor, genSkillList, sortSkill } from '../utils';
import type { AdditionalBonusInput } from '../models/info-for-class.model';
import type { ActiveSkillModel, PassiveSkillModel, SkillModel } from './_character-base.abstract';

/**
 * The defensive skills of the Espadachim line: what they take off the damage somebody else
 * deals to this character. None of them changes the character's own damage, except for the
 * attack speed Aura Sagrada costs.
 *
 * Sources: the client descriptions (skill-meta.generated.ts), bROWiki, and rAthena revision
 * d4b8e7b8 for the order the reductions combine in. See docs/pvp.md §4.
 */

/** Bloqueio (CR_AUTOGUARD): chance to block a physical hit, by level. The client's table. */
const BLOCK_CHANCES = [5, 10, 14, 18, 21, 24, 26, 28, 29, 30];

/** The options of the learned Bloqueio. It lasts 300 s and has no recarga, so a character who
 *  learned it is taken to keep it up; `applyShieldSkills` drops the chance without a shield. */
export const autoGuardLevels = (): SkillModel[] => genSkillList(BLOCK_CHANCES.length, (level) => ({ block_chance_physical: BLOCK_CHANCES[level - 1] }));

/** Vigor (SM_ENDURE): DEFM +1 per level. On GvG maps that is all it gives. */
export const ENDURE: ActiveSkillModel = {
  name: 'Endure',
  label: 'Vigor',
  inputType: 'dropdown',
  dropdown: genSkillList(10, (level) => ({ mdef: level })).sort(sortSkill),
};

/**
 * Aura Sagrada (CR_DEFENDER), switched on. Its resistance is its own stage and not part of
 * the "danos físicos a distância" category of gear: rAthena takes `val2 = 5 + 15 * level`
 * percent off the finished damage in `battle_calc_damage`, after `battle_calc_cardfix`
 * already applied the gear.
 */
export const DEFENDING_AURA: ActiveSkillModel = {
  name: 'Defending Aura',
  label: 'Aura Sagrada',
  inputType: 'dropdown',
  dropdown: genSkillList(5, (level) => ({ dmg_taken_range_final: 5 + 15 * level })).sort(sortSkill),
};

/** The same skill as learned: Prestígio Divino reads this level whether or not the aura is on. */
export const DEFENDING_AURA_LEARNED: PassiveSkillModel = {
  name: 'Defending Aura',
  label: 'Aura Sagrada',
  inputType: 'dropdown',
  dropdown: genSkillList(5).sort(sortSkill),
};

/** What Aura Sagrada and Bloqueio cost and require, once the gear is known. */
export function applyShieldSkills({ totalBonus, model }: AdditionalBonusInput, auraLevel: number): void {
  if (!model.shield) {
    // "Apenas com Escudo": both are cancelled when the shield comes off.
    totalBonus.dmg_taken_range_final = 0;
    totalBonus.block_chance_physical = 0;
    return;
  }
  // Attack speed 80/85/90/95% and Normal at Lv5.
  if (auraLevel > 0) addBonus(totalBonus, 'decreaseSkillAspdPercent', 25 - 5 * auraLevel);
}

/**
 * Prestígio Divino (LG_PRESTIGE): `[(lv x 15) + (Aura Sagrada lv x 10)] x (base lv / 100)` of
 * DEF, and a chance to block magic of `(INT + SOR) x lv/20 x base lv/200 + lv`, truncated
 * step by step as the server does. bROWiki and rAthena give the same two formulas.
 */
export function prestigeBonus({ totalBonus, model }: AdditionalBonusInput, level: number, auraLevel: number): { def: number; block_chance_magical: number } {
  const int = (model.int ?? 0) + (model.jobInt ?? 0) + (totalBonus.int ?? 0);
  const luk = (model.luk ?? 0) + (model.jobLuk ?? 0) + (totalBonus.luk ?? 0);

  return {
    def: floor((level * 15 + auraLevel * 10) * (model.level / 100)),
    block_chance_magical: floor(floor(((int + luk) * level) / 20) * model.level / 200) + level,
  };
}
