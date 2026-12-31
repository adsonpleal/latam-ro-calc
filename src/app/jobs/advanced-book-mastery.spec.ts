import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Calculator } from 'src/app/core/calculator';
import { INERT_MONSTER as monster } from 'src/app/core/__tests__/make-calculator';
import { createMainModel } from 'src/app/utils';
import { ElementalMaster } from './ElementalMaster';
import { Scholar } from './Scholar';
import { Sorcerer } from './Sorcerer';

/**
 * Estudo de Livros (Advanced Book, skill 274) — tracker card weX1HzsAlZeMhsnRgSzJ,
 * reported as "the ASPD is not applied when a Book is equipped".
 *
 * The client table is the source of truth:
 *
 *   Nível l ATQ l Velocidade de ataque
 *   [Nv 1]:  +3 l +0,5%    ...    [Nv 10]: +30 l +5,0%
 *
 * Both halves are stored on the skill prefixed with the weapon type (`book_atk`,
 * `book_aspdPercent`) and only pay out with a Book equipped. Two separate faults hid
 * them: the ASPD was written as `book_skillAspd`, a name no consumer read, and the
 * consumers themselves sat on Sorcerer — so the Professor, who learns the skill from the
 * Sage line, got neither half. The ATK consumer lives on Scholar, which owns the skill;
 * the ASPD half rides the engine-wide weapon gate (Calculator.resolveWeaponGatedBonus).
 */

const db = JSON.parse(readFileSync('src/assets/demo/data/item.json', 'utf8'));

const BOOK = 1588; // Metal Book — an inert host, the skill only checks the weapon type
const DAGGER = 1201; // Knife [3] — the negative case

/** Drives the real Calculator and reports both halves of the skill's payout. */
function payout(Cls: any, weaponId: number, advBookLv: number) {
  const cls = new Cls();
  const activeList = (cls as any)._activeSkillList as { name: string }[];
  const passiveList = (cls as any)._passiveSkillList as { name: string }[];
  const skills = cls
    .setLearnSkills({
      activeSkillIds: activeList.map(() => 0),
      passiveSkillIds: passiveList.map((s) => (s.name === 'Advanced Book' ? advBookLv : 0)),
    })
    .getSkillBonusAndName();

  const calc = new Calculator();
  calc
    .setMasterItems({ [weaponId]: db[weaponId] } as any)
    .setHpSpTable([{ jobs: {}, baseHp: Array(251).fill(1000), baseSp: Array(251).fill(100) }] as any)
    .setClass(cls)
    .setMonster(monster)
    // The weapon gate reads the skill bonus maps the controller hands the calculator, so
    // the harness has to seed them the way solveSkill does.
    .setEquipAtkSkillAtk(skills.equipAtks)
    .setMasterySkillAtk(skills.masteryAtks);

  const model = createMainModel();
  model.level = 200;
  model.weapon = weaponId;
  calc.loadItemFromModel(model).prepareAllItemBonus();

  const totalBonus = (calc as any).totalEquipStatus as Record<string, number>;
  const weapon = (calc as any).weaponData;

  return {
    aspdPercent: totalBonus['aspdPercent'] ?? 0,
    masteryAtk: cls.getMasteryAtk({ weapon, monster, model } as any),
  };
}

const CLASSES: [string, any][] = [
  ['Professor', Scholar],
  ['Feiticeiro', Sorcerer],
  ['Elementalista', ElementalMaster],
];

describe('Estudo de Livros — with a Book equipped', () => {
  it.each(CLASSES)('%s gets +30 ATQ and +5% ASPD at Nv 10', (_name, Cls) => {
    expect(payout(Cls, BOOK, 10)).toEqual({ masteryAtk: 30, aspdPercent: 5 });
  });

  // Holds the per-level table, not just its last row: +3 ATK and +0,5% per level.
  it.each(CLASSES)('%s gets half of that at Nv 5', (_name, Cls) => {
    expect(payout(Cls, BOOK, 5)).toEqual({ masteryAtk: 15, aspdPercent: 2.5 });
  });
});

describe('Estudo de Livros — when it must pay nothing', () => {
  it.each(CLASSES)('%s gets nothing with a Book but the skill unlearned', (_name, Cls) => {
    expect(payout(Cls, BOOK, 0)).toEqual({ masteryAtk: 0, aspdPercent: 0 });
  });

  // The whole point of the weapon-type prefix: a dagger pays nothing at any level.
  it.each(CLASSES)('%s gets nothing at Nv 10 while holding a dagger', (_name, Cls) => {
    expect(payout(Cls, DAGGER, 10)).toEqual({ masteryAtk: 0, aspdPercent: 0 });
  });
});
