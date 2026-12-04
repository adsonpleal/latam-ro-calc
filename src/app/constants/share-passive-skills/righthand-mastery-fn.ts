import { PassiveSkillModel } from '../../jobs/_character-base.abstract';

/**
 * The two Hand Mastery passives, in both of the flavours the client ships.
 *
 * A character with a weapon in each hand attacks with both, and each hand's strike is
 * scaled by its own mastery — see `core/dual-wield.ts` for the mechanic and its rAthena
 * citation. The percentages below are the ones the LATAM client prints in each skill's own
 * tooltip, read from `data.grf > luafiles514/lua files/skillinfoz/skilldescript.lub`
 * (skill ids from `skillid.lub`, decoded 03/12/2026):
 *
 *   3002 KO_RIGHT  Perícia com a Mão Direita    80 / 90 / 100 / 110 / 120
 *   3003 KO_LEFT   Perícia com a Mão Esquerda   60 / 70 / 80 / 90 / 100
 *    132 AS_RIGHT  Perícia com Mão Direita      60 / 70 / 80 / 90 / 100
 *    133 AS_LEFT   Perícia com Mão Esquerda     40 / 50 / 60 / 70 / 80
 *
 * They are the same two statements in rAthena with a different constant, so the engine
 * reads one pair of bonus keys (`weapon_right` / `weapon_left`) and the per-class table
 * stays here, where the client states it.
 *
 * **On the internal names.** `'Righthand Mastery'` belonged to the Kagerou/Oboro branch
 * before this file carried a table at all — it was a dropdown with no bonus, shown only on
 * that branch, and it is the name their saved builds are keyed by — so it stays theirs.
 * The thief line's own right hand had never been offered, so it takes the qualified name;
 * the thief line's `'Lefthand Mastery'` likewise keeps the name its saved builds use. The
 * labels the user actually reads come from `skill-meta.generated.ts` and are correct on
 * both branches; only these keys carry the history.
 */

const levels = (percentages: readonly [number, number, number, number, number], key: 'weapon_right' | 'weapon_left') => [
  { label: '-', value: 0, isUse: false },
  ...percentages.map((percent, index) => ({
    label: `Nv ${index + 1}`,
    value: index + 1,
    isUse: true,
    bonus: { [key]: percent },
  })),
];

/** Kagerou/Oboro's Right Hand Mastery (client skill 3002). */
export const RighthandMasteryFn = (): PassiveSkillModel => ({
  inputType: 'dropdown',
  label: 'Righthand Mastery',
  name: 'Righthand Mastery',
  dropdown: levels([80, 90, 100, 110, 120], 'weapon_right'),
});

/** Kagerou/Oboro's Left Hand Mastery (client skill 3003). */
export const LefthandMasteryKoFn = (): PassiveSkillModel => ({
  inputType: 'dropdown',
  label: 'Lefthand Mastery KO',
  name: 'Lefthand Mastery KO',
  dropdown: levels([60, 70, 80, 90, 100], 'weapon_left'),
});

/** The thief line's Right Hand Mastery (client skill 132). */
export const RighthandMasteryAsFn = (): PassiveSkillModel => ({
  inputType: 'dropdown',
  label: 'Righthand Mastery AS',
  name: 'Righthand Mastery AS',
  dropdown: levels([60, 70, 80, 90, 100], 'weapon_right'),
});
