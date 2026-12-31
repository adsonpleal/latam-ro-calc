import { ClassName } from './_class-name';
import { ActiveSkillModel, AtkSkillFormulaInput, AtkSkillModel, PassiveSkillModel } from './_character-base.abstract';
import { Merchant } from './Merchant';

const jobBonusTable: Record<number, [number, number, number, number, number, number]> = {
  1: [0, 0, 0, 0, 1, 0],
  2: [0, 0, 0, 0, 1, 0],
  3: [0, 0, 0, 0, 1, 1],
  4: [0, 0, 0, 0, 1, 1],
  5: [0, 1, 0, 0, 1, 1],
  6: [1, 1, 0, 0, 1, 1],
  7: [1, 1, 0, 1, 1, 1],
  8: [1, 1, 0, 1, 1, 2],
  9: [1, 1, 1, 1, 1, 2],
  10: [1, 1, 1, 1, 2, 2],
  11: [1, 1, 1, 1, 2, 2],
  12: [1, 1, 1, 1, 2, 2],
  13: [1, 1, 1, 2, 2, 2],
  14: [1, 1, 1, 2, 2, 2],
  15: [1, 1, 1, 2, 3, 2],
  16: [1, 1, 1, 2, 3, 2],
  17: [1, 1, 1, 2, 3, 2],
  18: [1, 2, 1, 2, 3, 2],
  19: [1, 2, 1, 2, 3, 2],
  20: [1, 2, 1, 2, 3, 3],
  21: [1, 2, 1, 2, 3, 3],
  22: [1, 2, 1, 3, 3, 3],
  23: [1, 2, 1, 3, 4, 3],
  24: [1, 2, 1, 3, 4, 3],
  25: [1, 2, 1, 3, 4, 4],
  26: [1, 2, 1, 3, 4, 4],
  27: [1, 3, 1, 3, 4, 4],
  28: [1, 3, 1, 3, 4, 4],
  29: [1, 3, 1, 3, 4, 4],
  30: [1, 3, 1, 4, 4, 4],
  31: [2, 3, 1, 4, 4, 4],
  32: [2, 3, 1, 4, 4, 4],
  33: [2, 3, 2, 4, 4, 4],
  34: [2, 3, 2, 4, 4, 5],
  35: [2, 3, 2, 4, 5, 5],
  36: [2, 3, 2, 4, 5, 5],
  37: [2, 3, 2, 4, 5, 5],
  38: [2, 4, 2, 4, 5, 5],
  39: [2, 4, 2, 4, 5, 5],
  40: [2, 4, 2, 4, 5, 5],
  41: [2, 4, 2, 4, 6, 5],
  42: [2, 4, 2, 4, 7, 5],
  43: [2, 4, 2, 4, 8, 5],
  44: [2, 4, 2, 4, 8, 5],
  45: [2, 4, 2, 4, 8, 6],
  46: [2, 4, 2, 5, 8, 6],
  47: [2, 4, 2, 5, 9, 6],
  48: [2, 4, 2, 5, 9, 6],
  49: [2, 4, 2, 5, 10, 6],
  50: [2, 4, 2, 5, 10, 6],
  51: [2, 4, 2, 5, 10, 7],
  52: [2, 4, 2, 5, 10, 8],
  53: [3, 4, 2, 5, 10, 8],
  54: [3, 5, 2, 5, 10, 8],
  55: [3, 5, 2, 5, 10, 8],
  56: [3, 5, 2, 5, 11, 8],
  57: [3, 5, 2, 5, 12, 8],
  58: [3, 5, 2, 5, 12, 8],
  59: [3, 5, 2, 6, 12, 8],
  60: [3, 5, 2, 6, 12, 9],
  61: [3, 5, 3, 6, 12, 9],
  62: [3, 5, 3, 6, 12, 9],
  63: [3, 5, 3, 6, 13, 9],
  64: [3, 5, 3, 6, 13, 10],
  65: [3, 5, 3, 6, 13, 10],
  66: [4, 5, 3, 6, 13, 10],
  67: [4, 6, 3, 6, 13, 10],
  68: [4, 6, 3, 7, 13, 10],
  69: [4, 6, 3, 7, 13, 11],
  70: [4, 6, 3, 7, 14, 11],
};

export class Creator extends Merchant {
  protected override CLASS_NAME = ClassName.Creator;
  protected override JobBonusTable = jobBonusTable;
  protected override initialStatusPoint = 100;

  protected readonly classNamesHi = [ClassName.Alchemist, ClassName.HiClass, ClassName.Creator];
  /**
   * Bomba Ácida (CR_ACIDDEMONSTRATION, id 490), moved down from the Bioquímico. It is the
   * Criador's own skill — the client's `JT_ALCHEMIST_H` tree is Mistura Fortificante,
   * Bomba Ácida and Proteção Total, and it is the only one of the three that deals damage.
   */
  protected readonly atkSkillListHi: AtkSkillModel[] = [
    {
      name: 'Acid Bomb',
      label: 'Acid Bomb Lv10',
      value: 'Acid Bomb==10',
      values: ['[Improved] Acid Bomb==10'],
      acd: 1,
      fct: 1,
      vct: 0,
      cd: 0.15,
      isExcludeCannanball: true,
      formula: (input: AtkSkillFormulaInput): number => {
        const { skillLevel, model, status, monster } = input;
        const baseLevel = model.level;
        const bonusStat = status.totalInt + monster.data.vit;

        return (skillLevel * 200 + bonusStat) * (baseLevel / 100);
      },
    },
  ];
  protected readonly activeSkillListHi: ActiveSkillModel[] = [];
  protected readonly passiveSkillListHi: PassiveSkillModel[] = [
    /**
     * Proteção Química Total and Mudança de Planos earn their place here only because the
     * Criação panel reads their learned level — neither changes a single damage number.
     * They sit on the Criador so the Bioquímico and the Cientista inherit them, and they
     * start maxed because a character who brews at all has them maxed.
     *
     * Mudança de Planos is the Vanilmirth's own skill (HVAN_INSTRUCT), not the brewer's, so
     * unlike its neighbours it can never arrive from a replay: an .rrf carries the
     * character's skill tree, and the homunculus's tree is not in it.
     */
    {
      label: 'Full Chemical Protection',
      name: 'Full Chemical Protection',
      inputType: 'dropdown',
      startsMaxed: true,
      dropdown: [
        { label: '-', isUse: false, value: 0 },
        { label: 'Nv 1', isUse: true, value: 1 },
        { label: 'Nv 2', isUse: true, value: 2 },
        { label: 'Nv 3', isUse: true, value: 3 },
        { label: 'Nv 4', isUse: true, value: 4 },
        { label: 'Nv 5', isUse: true, value: 5 },
      ],
    },
    {
      label: 'Instruction Change',
      name: 'Instruction Change',
      inputType: 'dropdown',
      startsMaxed: true,
      dropdown: [
        { label: '-', isUse: false, value: 0 },
        { label: 'Nv 1', isUse: true, value: 1 },
        { label: 'Nv 2', isUse: true, value: 2 },
        { label: 'Nv 3', isUse: true, value: 3 },
        { label: 'Nv 4', isUse: true, value: 4 },
        { label: 'Nv 5', isUse: true, value: 5 },
      ],
    },
    {
      label: 'Learn Potion',
      name: 'Learning Potion',
      inputType: 'dropdown',
      // The third crafting passive: maxed by anyone who brews. See the note above.
      startsMaxed: true,
      dropdown: [
        { label: '-', isUse: false, value: 0 },
        { label: 'Nv 1', isUse: true, value: 1 },
        { label: 'Nv 2', isUse: true, value: 2 },
        { label: 'Nv 3', isUse: true, value: 3 },
        { label: 'Nv 4', isUse: true, value: 4 },
        { label: 'Nv 5', isUse: true, value: 5 },
        { label: 'Nv 6', isUse: true, value: 6 },
        { label: 'Nv 7', isUse: true, value: 7 },
        { label: 'Nv 8', isUse: true, value: 8 },
        { label: 'Nv 9', isUse: true, value: 9 },
        { label: 'Nv 10', isUse: true, value: 10 },
      ],
    },
    {
      label: 'Axe Mastery',
      name: 'Axe Mastery',
      inputType: 'dropdown',
      isMasteryAtk: true,
      dropdown: [
        { label: '-', isUse: false, value: 0 },
        { label: 'Nv 10', isUse: true, value: 10 },
      ],
    },
    {
      label: 'Acid Bomb',
      name: 'Acid Demonstration',
      inputType: 'dropdown',
      dropdown: [
        { label: '-', isUse: false, value: 0 },
        { label: 'Nv 1', isUse: true, value: 1 },
        { label: 'Nv 2', isUse: true, value: 2 },
        { label: 'Nv 3', isUse: true, value: 3 },
        { label: 'Nv 4', isUse: true, value: 4 },
        { label: 'Nv 5', isUse: true, value: 5 },
        { label: 'Nv 6', isUse: true, value: 6 },
        { label: 'Nv 7', isUse: true, value: 7 },
        { label: 'Nv 8', isUse: true, value: 8 },
        { label: 'Nv 9', isUse: true, value: 9 },
        { label: 'Nv 10', isUse: true, value: 10 },
      ],
    },
    {
      label: 'Bio Cannibalize',
      name: 'Bio Cannibalize',
      inputType: 'dropdown',
      dropdown: [
        { label: '-', value: 0, isUse: false },
        { label: 'Nv 1', value: 1, skillLv: 1, isUse: true },
        { label: 'Nv 2', value: 2, skillLv: 2, isUse: true },
        { label: 'Nv 3', value: 3, skillLv: 3, isUse: true },
        { label: 'Nv 4', value: 4, skillLv: 4, isUse: true },
        { label: 'Nv 5', value: 5, skillLv: 5, isUse: true },
      ],
    },
  ];

  constructor() {
    super();

    this.inheritSkills({
      activeSkillList: this.activeSkillListHi,
      atkSkillList: this.atkSkillListHi,
      passiveSkillList: this.passiveSkillListHi,
      classNames: this.classNamesHi,
    });
  }
}
