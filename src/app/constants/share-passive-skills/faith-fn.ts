import { PassiveSkillModel } from '../../jobs/_character-base.abstract';

/** Fé: HP máx. and, by the client's own table, resistance to the Sagrado property (+5% per
 *  level, 50% at Lv10). rAthena agrees: `subele[ELE_HOLY] += skill * 5` (pc.cpp / status.cpp). */
export const FaithFn = (): PassiveSkillModel => ({
  label: 'Faith',
  name: 'Faith',
  inputType: 'dropdown',
  dropdown: [
    { label: '-', value: 0, isUse: false },
    { label: 'Nv 1', value: 1, skillLv: 1, isUse: true, bonus: { hp: 200, subele_holy: 5 } },
    { label: 'Nv 2', value: 2, skillLv: 2, isUse: true, bonus: { hp: 400, subele_holy: 10 } },
    { label: 'Nv 3', value: 3, skillLv: 3, isUse: true, bonus: { hp: 600, subele_holy: 15 } },
    { label: 'Nv 4', value: 4, skillLv: 4, isUse: true, bonus: { hp: 800, subele_holy: 20 } },
    { label: 'Nv 5', value: 5, skillLv: 5, isUse: true, bonus: { hp: 1000, subele_holy: 25 } },
    { label: 'Nv 6', value: 6, skillLv: 6, isUse: true, bonus: { hp: 1200, subele_holy: 30 } },
    { label: 'Nv 7', value: 7, skillLv: 7, isUse: true, bonus: { hp: 1400, subele_holy: 35 } },
    { label: 'Nv 8', value: 8, skillLv: 8, isUse: true, bonus: { hp: 1600, subele_holy: 40 } },
    { label: 'Nv 9', value: 9, skillLv: 9, isUse: true, bonus: { hp: 1800, subele_holy: 45 } },
    { label: 'Nv 10', value: 10, skillLv: 10, isUse: true, bonus: { hp: 2000, subele_holy: 50 } },
  ],
});
