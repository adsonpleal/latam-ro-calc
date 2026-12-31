import { ClassName } from './_class-name';
import { ActiveSkillModel, AtkSkillFormulaInput, AtkSkillModel, PassiveSkillModel } from './_character-base.abstract';
import { ARROW_STORM, WUG_STRIKE } from '../skills/shared-skills';
import { NoLimitFn } from '../constants/share-active-skills';
import { ElementType } from '../constants/element-type.const';
import { InfoForClass } from '../models/info-for-class.model';
import { Sniper } from './Sniper';
import { ClassAutoCastDefinition, fearBreezeOutcomes, fearBreezeTotalChance } from '../models/auto-cast.model';

const RANGER_AUTO_CASTS: ClassAutoCastDefinition[] = [
  {
    key: 'wug-strike',
    order: 20,
    resolve: ({ skillState, skillById, status }) => {
      const skill = skillById(2243);
      if (!skill) return {};
      const level = skillState.learnedLevel('Wug Strike');
      const reasons = [
        ...(!level ? ['Aprenda Investida de Worg'] : []),
        ...(!skillState.isActive('Wug Mastery') ? ['Ative Adestrar Worg'] : []),
      ];
      if (reasons.length) return { blocked: [{ key: 'passive-wug-strike', name: 'Investida de Worg', icon: 2243, reason: reasons.join(' · ') }] };
      const chance = Math.floor(status.totalLuk / 3);
      return { sources: [{
        key: 'passive-wug-strike', kind: 'passive', skillId: 2243, skillLevel: level,
        chance, trigger: 'physical-attack', sourceName: 'Passiva de classe', skillData: skill,
        chanceBreakdown: [
          { label: 'SOR total', value: String(status.totalLuk) },
          { label: 'Fórmula', value: `⌊SOR ÷ 3⌋ = ${chance}%` },
          { label: 'Regra', value: 'Pode ativar mesmo se o ataque errar' },
        ],
      }] };
    },
  },
  {
    key: 'fear-breeze',
    order: 40,
    resolve: ({ skillState, summary }) => {
      const level = skillState.activeLevel('Fear Breeze');
      const reasons = [
        ...(level <= 0 ? ['Selecione o nível de Disparo Selvagem'] : []),
        ...(summary?.weapon?.typeName !== 'bow' ? ['Requer Arco'] : []),
      ];
      if (reasons.length) return { blocked: [{ key: 'passive-fear-breeze', name: 'Disparo Selvagem', icon: 2234, reason: reasons.join(' · ') }] };
      const outcomes = fearBreezeOutcomes(level);
      const chance = fearBreezeTotalChance(level);
      return { sources: [{
        key: 'passive-fear-breeze', kind: 'extra-hit', skillId: 2234, skillLevel: level,
        chance, trigger: 'ranged-physical-hit', sourceName: 'Passiva de classe', extraHitOutcomes: outcomes,
        chanceBreakdown: [
          { label: '2 disparos', value: '12%' },
          ...(level >= 3 ? [{ label: '3 disparos', value: '9%' }] : []),
          ...(level >= 4 ? [{ label: '4 disparos', value: '6%' }] : []),
          ...(level >= 5 ? [{ label: '5 disparos', value: '3%' }] : []),
          { label: 'Chance total', value: `${chance}%` },
        ],
      }] };
    },
  },
];

const jobBonusTable: Record<number, [number, number, number, number, number, number]> = {
  1: [0, 0, 0, 0, 1, 0],
  2: [0, 0, 0, 1, 1, 0],
  3: [0, 0, 0, 2, 1, 0],
  4: [0, 1, 0, 2, 1, 0],
  5: [0, 1, 0, 2, 1, 0],
  6: [0, 1, 0, 2, 1, 0],
  7: [0, 2, 0, 2, 1, 0],
  8: [0, 2, 0, 2, 2, 0],
  9: [0, 2, 0, 3, 2, 0],
  10: [0, 2, 0, 3, 2, 0],
  11: [0, 2, 0, 3, 2, 0],
  12: [0, 2, 1, 3, 2, 0],
  13: [0, 2, 2, 3, 2, 0],
  14: [0, 2, 3, 3, 2, 0],
  15: [0, 2, 3, 3, 2, 0],
  16: [0, 2, 3, 3, 2, 0],
  17: [0, 2, 3, 3, 3, 0],
  18: [0, 3, 3, 3, 3, 0],
  19: [0, 3, 3, 3, 3, 0],
  20: [0, 3, 3, 3, 3, 0],
  21: [0, 3, 3, 4, 3, 0],
  22: [0, 3, 4, 4, 3, 0],
  23: [0, 3, 4, 4, 4, 0],
  24: [0, 3, 4, 4, 4, 0],
  25: [0, 3, 4, 4, 4, 0],
  26: [1, 3, 4, 4, 4, 0],
  27: [2, 3, 4, 4, 4, 0],
  28: [2, 3, 4, 4, 4, 0],
  29: [2, 3, 4, 4, 4, 0],
  30: [2, 3, 4, 4, 5, 0],
  31: [2, 4, 4, 4, 5, 0],
  32: [2, 4, 5, 4, 5, 0],
  33: [2, 4, 5, 4, 5, 0],
  34: [2, 4, 5, 4, 5, 0],
  35: [2, 4, 5, 4, 5, 0],
  36: [2, 4, 5, 5, 5, 0],
  37: [2, 4, 5, 6, 5, 0],
  38: [2, 4, 5, 7, 5, 0],
  39: [2, 5, 5, 7, 5, 0],
  40: [2, 5, 5, 7, 5, 0],
  41: [2, 5, 5, 7, 5, 0],
  42: [2, 5, 5, 7, 5, 0],
  43: [2, 6, 5, 7, 5, 0],
  44: [2, 6, 5, 7, 6, 0],
  45: [2, 7, 5, 7, 6, 0],
  46: [2, 7, 5, 7, 6, 0],
  47: [2, 7, 5, 7, 6, 0],
  48: [2, 7, 5, 7, 6, 0],
  49: [2, 7, 5, 8, 6, 0],
  50: [2, 8, 5, 8, 6, 0],
  51: [2, 8, 5, 8, 6, 1],
  52: [2, 8, 5, 8, 7, 1],
  53: [2, 8, 5, 8, 7, 1],
  54: [2, 8, 5, 9, 7, 1],
  55: [2, 9, 5, 9, 7, 1],
  56: [2, 9, 5, 9, 7, 1],
  57: [2, 9, 6, 9, 7, 1],
  58: [2, 9, 6, 9, 7, 2],
  59: [2, 9, 6, 9, 8, 2],
  60: [2, 10, 6, 9, 8, 2],
  61: [2, 10, 6, 9, 8, 2],
  62: [2, 10, 6, 9, 8, 2],
  63: [2, 10, 6, 9, 8, 2],
  64: [2, 11, 7, 9, 8, 2],
  65: [2, 11, 7, 9, 8, 3],
  66: [2, 11, 7, 9, 8, 3],
  67: [2, 11, 7, 9, 8, 3],
  68: [2, 11, 7, 9, 8, 3],
  69: [2, 11, 7, 9, 8, 3],
  70: [2, 12, 8, 9, 8, 4],
};

export class Ranger extends Sniper {
  protected override CLASS_NAME = ClassName.Ranger;
  protected override JobBonusTable = jobBonusTable;

  private readonly classNames3rd = [ClassName.Only_3rd, ClassName.Ranger];
  private readonly atkSkillList3rd: AtkSkillModel[] = [
    { ...ARROW_STORM, values: ['[Improved] Arrow Storm==10'] },
    WUG_STRIKE,
    {
      name: 'Bomb Cluster',
      label: 'Bomba Relógio Nv5',
      value: 'Bomb Cluster==5',
      levelList: Array.from({ length: 5 }, (_, i) => ({ label: `Nv ${i + 1}`, value: `Bomb Cluster==${i + 1}` })),
      acd: 0,
      fct: 0,
      vct: 0,
      cd: 0,
      rateUnconfirmed: true,
      isMelee: true,
      element: ElementType.Neutral,
      // https://browiki.org/wiki/Bomba_Rel%C3%B3gio
      formula: ({ model, skillLevel, status }) =>
        200 + skillLevel * 100
        + (skillLevel * status.totalDex + status.totalInt * 5 * (1.5 + model.level / 100))
          * (this.learnLv('Trap Research') * 20 / 50),
    },
    {
      name: 'Aimed Bolt',
      label: 'Aimed Bolt Lv10',
      value: 'Aimed Bolt==10',
      values: ['Aimed Bolt==10'],
      acd: 2,
      fct: 1,
      vct: 2,
      cd: 1,
      formula: (input: AtkSkillFormulaInput): number => {
        const { model, skillLevel } = input;
        const baseLevel = model.level;
        if (this.isSkillActive('Fear Breeze')) {
          return (800 + skillLevel * 35) * (baseLevel / 100);
        }

        return (500 + skillLevel * 20) * (baseLevel / 100);
      },
      finalDmgFormula(input) {
        return input.damage * 5;
      },
    },
  ];
  private readonly activeSkillList3rd: ActiveSkillModel[] = [
    {
      label: 'Wug Mastery',
      name: 'Wug Mastery',
      inputType: 'selectButton',
      exclusiveGroup: 'ranger_companion',
      allowCoexistIn: [ClassName.Windhawk],
      dropdown: [
        { label: 'Sim', value: 1, skillLv: 1, isUse: true },
        { label: 'Não', value: 0, isUse: false },
      ],
    },
    {
      label: 'Fear Breeze',
      name: 'Fear Breeze',
      inputType: 'dropdown',
      isMasteryAtk: true,
      dropdown: [
        { label: '-', value: 0, isUse: false },
        { label: 'Nv 1', value: 1, skillLv: 1, isUse: true },
        { label: 'Nv 2', value: 2, skillLv: 2, isUse: true },
        { label: 'Nv 3', value: 3, skillLv: 3, isUse: true },
        { label: 'Nv 4', value: 4, skillLv: 4, isUse: true },
        { label: 'Nv 5', value: 5, skillLv: 5, isUse: true },
      ],
    },
    NoLimitFn(),
  ];

  private readonly passiveSkillList3rd: PassiveSkillModel[] = [
    {
      isMasteryAtk: true,
      inputType: 'dropdown',
      label: 'Main Ranger',
      name: 'Main Ranger',
      dropdown: [
        { label: '-', value: 0, isUse: false },
        {
          label: 'Nv 1',
          value: 1,
          skillLv: 1,
          isUse: true,
          bonus: { x_race_brute_atk: 5, x_race_plant_atk: 5, x_race_fish_atk: 5 },
        },
        {
          label: 'Nv 2',
          value: 2,
          skillLv: 2,
          isUse: true,
          bonus: { x_race_brute_atk: 10, x_race_plant_atk: 10, x_race_fish_atk: 10 },
        },
        {
          label: 'Nv 3',
          value: 3,
          skillLv: 3,
          isUse: true,
          bonus: { x_race_brute_atk: 15, x_race_plant_atk: 15, x_race_fish_atk: 15 },
        },
        {
          label: 'Nv 4',
          value: 4,
          skillLv: 4,
          isUse: true,
          bonus: { x_race_brute_atk: 20, x_race_plant_atk: 20, x_race_fish_atk: 20 },
        },
        {
          label: 'Nv 5',
          value: 5,
          skillLv: 5,
          isUse: true,
          bonus: { x_race_brute_atk: 25, x_race_plant_atk: 25, x_race_fish_atk: 25 },
        },
        {
          label: 'Nv 6',
          value: 6,
          skillLv: 6,
          isUse: true,
          bonus: { x_race_brute_atk: 30, x_race_plant_atk: 30, x_race_fish_atk: 30 },
        },
        {
          label: 'Nv 7',
          value: 7,
          skillLv: 7,
          isUse: true,
          bonus: { x_race_brute_atk: 35, x_race_plant_atk: 35, x_race_fish_atk: 35 },
        },
        {
          label: 'Nv 8',
          value: 8,
          skillLv: 8,
          isUse: true,
          bonus: { x_race_brute_atk: 40, x_race_plant_atk: 40, x_race_fish_atk: 40 },
        },
        {
          label: 'Nv 9',
          value: 9,
          skillLv: 9,
          isUse: true,
          bonus: { x_race_brute_atk: 45, x_race_plant_atk: 45, x_race_fish_atk: 45 },
        },
        {
          label: 'Nv 10',
          value: 10,
          skillLv: 10,
          isUse: true,
          bonus: { x_race_brute_atk: 50, x_race_plant_atk: 50, x_race_fish_atk: 50 },
        },
      ],
    },
    {
      label: 'Trap Research',
      name: 'Trap Research',
      inputType: 'dropdown',
      isEquipAtk: true,
      dropdown: [
        { label: '-', value: 0, isUse: false },
        { label: 'Nv 1', value: 1, skillLv: 1, isUse: true, bonus: { int: 1, sp: 220 } },
        { label: 'Nv 2', value: 2, skillLv: 2, isUse: true, bonus: { int: 2, sp: 240 } },
        { label: 'Nv 3', value: 3, skillLv: 3, isUse: true, bonus: { int: 3, sp: 260 } },
        { label: 'Nv 4', value: 4, skillLv: 4, isUse: true, bonus: { int: 4, sp: 280 } },
        { label: 'Nv 5', value: 5, skillLv: 5, isUse: true, bonus: { int: 5, sp: 300 } },
        { label: 'Nv 6', value: 6, skillLv: 6, isUse: true, bonus: { int: 6, sp: 320 } },
        { label: 'Nv 7', value: 7, skillLv: 7, isUse: true, bonus: { int: 7, sp: 340 } },
        { label: 'Nv 8', value: 8, skillLv: 8, isUse: true, bonus: { int: 8, sp: 360 } },
        { label: 'Nv 9', value: 9, skillLv: 9, isUse: true, bonus: { int: 9, sp: 380 } },
        { label: 'Nv 10', value: 10, skillLv: 10, isUse: true, bonus: { int: 10, sp: 400 } },
      ],
    },
    {
      label: 'Wug Strike',
      name: 'Wug Strike',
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
    {
      label: 'Wug Teeth',
      name: 'Wug Teeth',
      inputType: 'dropdown',
      isMasteryAtk: true,
      dropdown: [
        { label: '-', value: 0, isUse: false },
        ...Array.from({ length: 10 }, (_, i) => ({ label: `Nv ${i + 1}`, value: i + 1, skillLv: i + 1, isUse: true, bonus: { wug_atk: (i + 1) * 30 } })),
      ],
    },
    {
      label: 'Fear Breeze',
      name: 'Fear Breeze',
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
    {
      label: 'Camouflage',
      name: 'Camouflage',
      inputType: 'dropdown',
      dropdown: [
        { label: '-', value: 0, isUse: false },
        { label: 'Nv 1', value: 1, isUse: true },
        { label: 'Nv 2', value: 2, isUse: true },
        { label: 'Nv 3', value: 3, isUse: true },
        { label: 'Nv 4', value: 4, isUse: true },
        { label: 'Nv 5', value: 5, isUse: true },
      ],
    },
    {
      label: 'Wug Rider',
      name: 'Wug Rider',
      inputType: 'dropdown',
      dropdown: [
        { label: '-', value: 0, isUse: false },
        { label: 'Nv 1', value: 1, isUse: true },
        { label: 'Nv 2', value: 2, isUse: true },
        { label: 'Nv 3', value: 3, isUse: true },
      ],
    },
  ];

  constructor() {
    super();

    this.inheritSkills({
      activeSkillList: this.activeSkillList3rd,
      atkSkillList: this.atkSkillList3rd,
      passiveSkillList: this.passiveSkillList3rd,
      classNames: this.classNames3rd,
    });
    this.inheritAutoCasts(RANGER_AUTO_CASTS);
  }

  override getMasteryAtk(info: InfoForClass): number {
    const { monster, skillName } = info;
    const wugAtk = skillName === 'Wug Strike' ? this.calcHiddenMasteryAtk(info, { prefix: 'wug' }).totalAtk : 0;

    return this.calcHiddenMasteryAtk(info, { prefix: `x_race_${monster.race}` }).totalAtk + wugAtk;
  }
}
