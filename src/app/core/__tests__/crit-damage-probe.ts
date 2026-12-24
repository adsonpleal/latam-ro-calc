import { readFileSync } from 'node:fs';
import { CharacterBase } from 'src/app/jobs/_character-base.abstract';
import { SkillFormulaVersion } from 'src/app/skills/skill-formula-version';
import { Calculator } from '../calculator';
import { CalculatorController } from '../calculator-controller';
import { createMainModel } from '../../utils/create-main-model';

/**
 * Read a skill's critical back with a known "Dano Crítico +N%" on, and nothing else.
 *
 * Two specs audit the engine's convention that a skill critical pays only *half* the
 * equipment crit damage — `Shinkiro.shadow-flash-crit-damage.spec.ts` for Centelha das
 * Trevas, where a job file had forgotten it, and `rebalance-2026.skill-crit-damage.spec
 * .ts` for the four rebalanced skills that have no job file to forget it in — and both
 * have to measure it the same way. They used to carry a copy each of the chain below.
 * Nothing made them fail together: the accessory record encodes what loadItemFromModel()
 * wants of an Accessory, so a renamed field would have been fixed in one copy while the
 * other kept passing with nothing equipped, which is the drift `refine-line.ts` and
 * `instinto-build.ts` were written to stop.
 *
 * The specs themselves stay separate: the builds, the figures and what each one proves
 * have nothing in common. Only the probe is shared.
 */

const items = JSON.parse(readFileSync('src/assets/demo/data/item.json', 'utf8'));
const monsters = JSON.parse(readFileSync('src/assets/demo/data/monster.json', 'utf8'));
const hpSpTable = JSON.parse(readFileSync('src/assets/demo/data/hp_sp_table.json', 'utf8'));

/** The engine's bare neutral dummy: zero DEF, zero resistance, nothing of its own. */
export const DUMMY_NEUTRAL = '21077';

/** Id of the synthetic accessory, high enough not to collide with a real record. */
export const CRIT_DMG_ACC = 999000001;

/**
 * The item database with one bare accessory bolted on whose only effect is
 * "Dano Crítico +N%", so a run with it and a run without differ in nothing else.
 *
 * Cached per value: cloning 9.769 records costs more than every assertion in both specs.
 */
const databases = new Map<number, Record<string, unknown>>();
function databaseWith(criDmg: number): Record<string, unknown> {
  if (criDmg <= 0) return items;
  let db = databases.get(criDmg);
  if (!db) {
    db = {
      ...items,
      [CRIT_DMG_ACC]: {
        id: CRIT_DMG_ACC,
        name: 'Test Crit Damage Accessory',
        itemTypeId: 2,
        itemSubTypeId: 517,
        location: 'Accessory',
        slots: 0,
        defense: 0,
        weight: 0,
        requiredLevel: 1,
        usableClass: ['all'],
        script: { criDmg: [String(criDmg)] },
      },
    };
    databases.set(criDmg, db);
  }
  return db;
}

export interface CritDamageProbe {
  /** The class to read, already constructed. Its learned skills are set here. */
  cls: CharacterBase;
  /** Its id in `ClassIDEnum`, which the model keys off. */
  classId: number;
  level: number;
  jobLevel: number;
  /** Base stats to allocate; anything left out stays at the model's default. */
  stats: Record<string, number>;
  /** The attack to select, in `Name==Level` form. */
  skill: string;
  version: SkillFormulaVersion;
  /** "Dano Crítico +N%" from the accessory; 0 equips nothing. */
  criDmg: number;
  /** Levels to write into the learned map, for a skill the picker alone does not learn. */
  learned?: Record<string, number>;
}

export interface CritDamageReading {
  /** Highest critical the skill rolls. */
  cri: number;
  /** Highest non-critical, for the build that never crits. */
  noCri: number;
  /** What the breakdown prints as "Dano crítico (equip)": criDmg × criDmgPercentage. */
  criDmgToMonster: number;
  /** The share of the equipment bonus the skill pays — 0.5 under the convention. */
  percentage: number;
}

/** Run one build through the full damage chain and read its critical back. */
export function readCritDamage(probe: CritDamageProbe): CritDamageReading {
  const { cls, classId, level, jobLevel, stats, skill, version, criDmg, learned } = probe;
  const { equipAtks, masteryAtks, activeSkillNames, learnedSkillMap } = cls.getSkillBonusAndName();
  for (const [name, value] of Object.entries(learned ?? {})) learnedSkillMap.set(name, value);

  const calc = new Calculator().setMasterItems(databaseWith(criDmg)).setHpSpTable(hpSpTable).setClass(cls);
  const bonus = cls.getJobBonusStatus(jobLevel);
  const model: Record<string, unknown> = { ...createMainModel(), ...stats, class: classId, level, jobLevel };
  for (const [name, value] of Object.entries(bonus)) {
    model[`job${name[0].toUpperCase()}${name.slice(1)}`] = value;
  }
  if (criDmg > 0) model.accLeft = CRIT_DMG_ACC;
  model.selectedAtkSkill = skill;
  model.skillFormulaVersion = version;
  calc.loadItemFromModel(model as never);

  new CalculatorController().runChain(calc, {
    monster: monsters[DUMMY_NEUTRAL],
    equipAtks, masteryAtks,
    buffEquips: {}, buffMasterys: {},
    consumeData: [], aspdPotion: undefined,
    extraOptionScripts: [],
    activeSkillNames, learnedSkillMap,
    selectedAtkSkill: skill,
    selectedChances: [], usedHpL: false,
  } as never);

  const summary = (calc as unknown as { damageSummary: Record<string, number> }).damageSummary;
  return {
    cri: summary.skillMaxDamage,
    noCri: summary.skillMaxDamageNoCri,
    criDmgToMonster: summary.skillCriDmgToMonster,
    percentage: summary.skillCriDmgPercentage,
  };
}
