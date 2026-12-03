import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Calculator } from '../core/calculator';
import { CalculatorController } from '../core/calculator-controller';
import { ElementType } from '../constants/element-type.const';
import { SKILL_ID_BY_NAME } from '../skills';
import { createMainModel } from '../utils/create-main-model';
import { Inquisitor } from './Inquisitor';
import { Sura } from './Sura';

/**
 * Chakra do Vigor (Gentle Touch - Alive, id 2348).
 *
 * The client's own skill window for id 2348 lists three things the buff raises per level
 * — HP máx., DEF and regen. de HP — and one that does not move with the level:
 * "O dano de Garra de Tigre e Portões do Inferno aumenta em 30%."
 * https://browiki.org/wiki/Chakra_do_Vigor repeats the same figure.
 *
 * The 30% used to be keyed by the name 'Tiger Cannon', which `getSkillBonus` never reads
 * back — it looks up `totalBonus[SKILL_ID_BY_NAME[name] ?? name]` — so the buff only ever
 * delivered its HP and DEF, and Portões do Inferno was not wired at all. Reported by
 * Ametsuky, https://issues.latam-tools.com.br/t/VYwePyCRjbVI3OhGvYFA.
 */
const CHAKRA_DO_VIGOR = 'Gentle Touch - Alive';
const BUFFED_SKILLS = ['Tiger Cannon', 'Hell Gate'] as const;
const BONUS = 30;

const BASE_LEVEL = 200;

const monsters = JSON.parse(readFileSync('src/assets/demo/data/monster.json', 'utf8'));
const hpSpTable = JSON.parse(readFileSync('src/assets/demo/data/hp_sp_table.json', 'utf8'));

/** Every selectable branch of the two skills the buff names, plain and after Ruína. */
const BRANCHES = ['Tiger Cannon==10', 'Tiger Cannon Combo==10', 'Hell Gate==10', 'Hell Gate (Combo)==10'];

function simulate(Job: typeof Sura | typeof Inquisitor, skillValue: string, chakraLevel: number) {
  const cls = new Job();
  const model = {
    ...createMainModel(), level: BASE_LEVEL, jobLevel: 50, str: 110, vit: 110, int: 90, dex: 90,
    selectedAtkSkill: skillValue, propertyAtk: ElementType.Neutral,
  };
  const activeSkillIds = cls.activeSkills.map((skill) => (skill.name === CHAKRA_DO_VIGOR ? chakraLevel : 0));
  const { equipAtks, masteryAtks, activeSkillNames, learnedSkillMap } = cls
    .setLearnSkills({ activeSkillIds, passiveSkillIds: cls.passiveSkills.map(() => 0) })
    .getSkillBonusAndName();
  // Nothing is equipped, so an empty item db spares the spec a 10 MB parse per run.
  const calc = new Calculator().setMasterItems({} as any).setHpSpTable(hpSpTable).setClass(cls);
  calc.loadItemFromModel(model);
  new CalculatorController().runChain(calc, {
    monster: monsters['21077'], equipAtks, masteryAtks, buffEquips: {}, buffMasterys: {}, consumeData: [],
    aspdPotion: undefined, extraOptionScripts: [], activeSkillNames, learnedSkillMap,
    selectedAtkSkill: skillValue, selectedChances: [], usedHpL: false,
  } as any);

  return calc.getTotalSummary() as any;
}

/** Looked up through the class rather than imported, so the catalog wiring is pinned too. */
const chakra = new Sura().activeSkills.find((entry) => entry.name === CHAKRA_DO_VIGOR)!;

/** The buff's own bonus map at a given level, straight out of the class catalog. */
const bonusAt = (level: number) =>
  chakra.dropdown.find((option) => option.value === level)!.bonus as Record<string, number>;

describe('Chakra do Vigor', () => {
  it.each([1, 2, 3, 4, 5])('Nv %i raises HP máx. and DEF per level and the damage by a flat 30%', (level) => {
    expect(bonusAt(level)).toMatchObject({
      hpPercent: level * 2,
      def: level * 20,
      [SKILL_ID_BY_NAME['Tiger Cannon']]: BONUS,
      [SKILL_ID_BY_NAME['Hell Gate']]: BONUS,
    });
  });

  // The regression itself: a name key is dead weight, because getSkillBonus only falls
  // back to it for a skill the catalog has no id for, which these two are not.
  it('keys the 30% by skill id and never by name', () => {
    for (const name of BUFFED_SKILLS) {
      expect(SKILL_ID_BY_NAME[name], `${name} is missing from the skill catalog`).toBeGreaterThan(0);
      expect(bonusAt(5)[name]).toBeUndefined();
    }
  });

  it.each(BRANCHES)('%s reads the 30% off an active Chakra do Vigor', (branch) => {
    const off = simulate(Sura, branch, 0).dmg;
    const on = simulate(Sura, branch, 5).dmg;

    expect(off.skillBonusFromEquipment).toBe(0);
    expect(on.skillBonusFromEquipment).toBe(BONUS);
    expect(off.skillMaxDamage).toBeGreaterThan(0);
    expect(on.skillMaxDamage).toBeGreaterThan(off.skillMaxDamage);
  });

  // The client names two skills and no others, so the id keys must not reach a third.
  it.each(['Asura Strike==5', 'Fallen Empire==10', 'Rampage Blast==5', 'Knuckle Arrow==10'])(
    '%s is left alone by the buff',
    (branch) => {
      expect(simulate(Sura, branch, 5).dmg.skillBonusFromEquipment).toBe(0);
    },
  );

  it('reaches Inquisidor, which inherits the buff', () => {
    expect(simulate(Inquisitor, 'Tiger Cannon==10', 5).dmg.skillBonusFromEquipment).toBe(BONUS);
  });
});
