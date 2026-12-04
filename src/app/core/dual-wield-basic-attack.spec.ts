import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Shiranui } from '../jobs';
import { createMainModel } from '../utils';
import { Calculator } from './calculator';
import { CalculatorController } from './calculator-controller';

/**
 * A normal attack made with a weapon in each hand.
 *
 * Card 7OrmIusOZLiM4CU9O438 ("Passiva da Mão Esquerda", reportado por Kyume): *"se você
 * desequipar arma da mão esquerda no simulador, você não perde nenhum atributo (e dentro
 * do jogo você ganha 100% dos bonus da arma)"*. He was right — the off hand reached the
 * "ATQ Equip." display line and nothing else, so equipping it only ever cost ASPD and the
 * simulated DPS *fell*.
 *
 * rAthena deals the two hands as separate damage values and scales each by its own mastery
 * at the end of the weapon-attack path (`battle_calc_attack_left_right_hands`), which is
 * why this file checks two damage lines rather than one bigger one. See `core/dual-wield.ts`
 * for the citation and `core/dual-wield.spec.ts` for the tables.
 *
 * The headline build is Kyume's own, from the two screenshots on the card: a Shiranui
 * holding **Lâmina Decadente** (510055, Adaga, ATQ 180, nível de arma 5) at +6 in the main
 * hand and +4 in the off hand, with both masteries at 5.
 *
 * The arithmetic below is measured on **Faca para Testes** (510021) instead, because
 * 510055 carries `melee +2 a cada 4 refinos` in its own script: an off-hand weapon's
 * bonuses reach the character, so swapping or refining that one moves the *main* hand too
 * and no exact ratio between the two builds can hold. 510021 is the same weapon level with
 * an empty script, which leaves the mastery as the only thing changing.
 */

const items = JSON.parse(readFileSync('src/assets/demo/data/item.json', 'utf8'));
const monsters = JSON.parse(readFileSync('src/assets/demo/data/monster.json', 'utf8'));
const hpSpTable = JSON.parse(readFileSync('src/assets/demo/data/hp_sp_table.json', 'utf8'));

/** Kyume's weapon: Adaga, ATQ 180, nível de arma 5, Shinkiro/Shiranui. */
const LAMINA_DECADENTE = 510055;
/** Same weapon level, no script of its own. */
const FACA_DE_TESTES = 510021;
const DUMMY = monsters[21067];

interface Build {
  weapon?: number;
  /** Omit to leave the off hand empty. */
  offHand?: number;
  offHandRefine?: number;
  rightMastery?: number;
  leftMastery?: number;
  skill?: string;
}

function sim({ weapon = LAMINA_DECADENTE, offHand, offHandRefine = 4, rightMastery = 5, leftMastery = 5, skill = '' }: Build) {
  const cls: any = new Shiranui();
  const levels: Record<string, number> = {
    'Righthand Mastery': rightMastery,
    'Lefthand Mastery KO': leftMastery,
  };
  const bonuses = cls.setLearnSkills({
    activeSkillIds: cls.activeSkills.map(() => 0),
    passiveSkillIds: cls.passiveSkills.map((entry: any) => levels[entry.name] ?? 0),
  }).getSkillBonusAndName();

  const model: any = {
    ...createMainModel(), class: cls.classId, level: 213, jobLevel: 35,
    str: 120, agi: 101, vit: 95, int: 91, dex: 2, luk: 125,
    weapon, weaponRefine: 6,
    leftWeapon: offHand, leftWeaponRefine: offHand ? offHandRefine : undefined,
    selectedAtkSkill: skill,
  };

  const calc = new Calculator().setMasterItems(items).setHpSpTable(hpSpTable).setClass(cls);
  calc.loadItemFromModel(model);
  new CalculatorController().runChain(calc, {
    monster: DUMMY, ...bonuses, buffEquips: {}, buffMasterys: {}, consumeData: [],
    extraOptionScripts: [], selectedAtkSkill: skill, selectedChances: [], usedHpL: false,
  } as any);

  return (calc as any).damageSummary;
}

describe('the off hand reaches the damage', () => {
  it('reports no off-hand line at all with the slot empty', () => {
    const alone = sim({});

    expect(alone.offHandMinDamage).toBeUndefined();
    expect(alone.offHandMaxDamage).toBeUndefined();
  });

  it('reports one once a weapon is in the off hand', () => {
    const dual = sim({ offHand: LAMINA_DECADENTE });

    expect(dual.offHandMinDamage).toBeGreaterThan(0);
    expect(dual.offHandMaxDamage).toBeGreaterThanOrEqual(dual.offHandMinDamage);
    expect(dual.offHandCriMaxDamage).toBeGreaterThan(dual.offHandMaxDamage);
  });

  /** The report, in one assertion: equipping the second weapon used to lower the DPS. */
  it('raises the DPS instead of lowering it, which is what was reported', () => {
    expect(sim({ offHand: LAMINA_DECADENTE }).basicDps).toBeGreaterThan(sim({}).basicDps);
  });

  it('leaves the main hand better off than it was alone, at mastery 5', () => {
    expect(sim({ offHand: LAMINA_DECADENTE }).basicMaxDamage).toBeGreaterThan(sim({}).basicMaxDamage);
  });
});

/**
 * The rates themselves. `Righthand Mastery` Nv3 and `Lefthand Mastery KO` Nv5 are both
 * 100%, so each is the unscaled baseline for its own hand — which is also the assertion
 * that the two hands are scaled independently.
 */
describe('each hand takes its own mastery', () => {
  const dual = (rightMastery: number, leftMastery: number) =>
    sim({ weapon: FACA_DE_TESTES, offHand: FACA_DE_TESTES, rightMastery, leftMastery });

  it('puts the main hand at 120% of neutral at mastery 5, and 70% with none', () => {
    const neutral = dual(3, 5).basicMaxDamage;

    expect(dual(5, 5).basicMaxDamage).toBe(Math.floor(neutral * 1.2));
    expect(dual(0, 5).basicMaxDamage).toBe(Math.floor(neutral * 0.7));
  });

  it('puts the off hand at 60% of neutral at mastery 1, and 50% with none', () => {
    const neutral = dual(5, 5).offHandMaxDamage;

    expect(dual(5, 1).offHandMaxDamage).toBe(Math.floor(neutral * 0.6));
    expect(dual(5, 0).offHandMaxDamage).toBe(Math.floor(neutral * 0.5));
  });

  it('keeps the hands independent — the left mastery never moves the main hand', () => {
    expect(dual(5, 0).basicMaxDamage).toBe(dual(5, 5).basicMaxDamage);
    expect(dual(0, 5).offHandMaxDamage).toBe(dual(5, 5).offHandMaxDamage);
  });

  /**
   * The off hand's own refine, not the main hand's: a level-5 weapon gains 8 ATK a refine,
   * so the second strike moves when only the off hand is upgraded and the first does not.
   */
  it('builds the off-hand strike from the off hand\'s own refine', () => {
    const plain = sim({ weapon: FACA_DE_TESTES, offHand: FACA_DE_TESTES, offHandRefine: 0 });
    const refined = sim({ weapon: FACA_DE_TESTES, offHand: FACA_DE_TESTES, offHandRefine: 10 });

    expect(refined.offHandMaxDamage).toBeGreaterThan(plain.offHandMaxDamage);
    expect(refined.basicMaxDamage).toBe(plain.basicMaxDamage);
  });
});

/**
 * Skills keep the main hand alone. rAthena gates the whole hand branch behind
 * `is_attack_left_handed()`, which opens `if(!skill_id)` under the comment "Skills ALWAYS
 * use ONLY your right-hand weapon (tested on Aegis 10.2)" — so a physical skill takes
 * neither the dual-wield penalty nor the mastery that recovers it.
 */
describe('skills are not dual wielded', () => {
  it('leaves a physical skill on the main hand, at neither rate', () => {
    const skill = 'Shadow Flash==5';
    const learned = sim({ offHand: LAMINA_DECADENTE, skill });
    const unlearned = sim({ offHand: LAMINA_DECADENTE, rightMastery: 0, leftMastery: 0, skill });

    expect(learned.skillMaxDamage).toBeGreaterThan(0);
    expect(unlearned.skillMaxDamage).toBe(learned.skillMaxDamage);
  });
});
