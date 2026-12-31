import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Calculator } from 'src/app/core/calculator';
import { INERT_MONSTER as monster } from 'src/app/core/__tests__/make-calculator';
import { createMainModel } from 'src/app/utils';
import { ArchBishop } from './ArchBishop';
import { Cardinal } from './Cardinal';
import { Mechanic } from './Mechanic';
import { Whitesmith } from './Whitesmith';

/**
 * A skill bonus the client gates on the equipped weapon, keyed `<weaponType>_<attr>` and
 * resolved by Calculator.resolveWeaponGatedBonus for every class alike.
 *
 * Perícia com Maça (Mace Mastery, skill 65) — tracker card jPHCpKRll62pPKrnkImY,
 * reported by Waak as "the CRIT is counted even while using a Book".
 *
 * The client is explicit that the weapon gates the whole skill:
 *
 *   Descrição: Aumenta o CRIT e o ATQ ao usar Maças.
 *   Nível l ATQ l CRIT
 *   [Nv 1]: +3 l +1    ...    [Nv 10]: +30 l +10
 *
 * The ATK half was gated from the start — ArchBishop.getMasteryAtk only ever reads
 * `atk_<subtype>` — but the CRIT was declared as a plain `cri`, which the summation that
 * fills `totalEquipStatus` adds whatever is in hand. It is keyed `mace_cri` now, so the
 * engine-wide weapon gate (Calculator.resolveWeaponGatedBonus) pays it only with a Mace.
 */

const db = JSON.parse(readFileSync('src/assets/demo/data/item.json', 'utf8'));

const MACE = 1501; // Clava — an inert host, the skill only checks the weapon type
const BOOK = 1550; // Livro — the weapon Waak reported with
const AXE = 1301; // Machado

/** Drives the real Calculator with one skill set to `level`, everything else off. */
function solve(Cls: any, weaponId: number, skillName: string, level: number) {
  const cls = new Cls();
  const activeList = (cls as any)._activeSkillList as { name: string }[];
  const passiveList = (cls as any)._passiveSkillList as { name: string }[];
  const pick = (s: { name: string }) => (s.name === skillName ? level : 0);
  const skills = cls
    .setLearnSkills({ activeSkillIds: activeList.map(pick), passiveSkillIds: passiveList.map(pick) })
    .getSkillBonusAndName();

  const calc = new Calculator();
  calc
    .setMasterItems({ [weaponId]: db[weaponId] } as any)
    .setHpSpTable([{ jobs: {}, baseHp: Array(251).fill(1000), baseSp: Array(251).fill(100) }] as any)
    .setClass(cls)
    .setMonster(monster)
    .setEquipAtkSkillAtk(skills.equipAtks)
    .setMasterySkillAtk(skills.masteryAtks);

  const model = createMainModel();
  model.level = 200;
  model.weapon = weaponId;
  calc.loadItemFromModel(model).prepareAllItemBonus();

  return { calc, cls, model, totalBonus: (calc as any).totalEquipStatus as Record<string, number> };
}

/** Both halves of Perícia com Maça's payout, plus the per-source map the "Crítico"
 *  breakdown reads to name where each point came from. */
function payout(Cls: any, weaponId: number, maceMasteryLv: number) {
  const { calc, cls, model, totalBonus } = solve(Cls, weaponId, 'Mace Mastery', maceMasteryLv);
  const weapon = (calc as any).weaponData;

  return {
    cri: totalBonus['cri'] ?? 0,
    masteryAtk: cls.getMasteryAtk({ weapon, monster, model } as any),
    // What the breakdown modal walks: the row only exists while the key does.
    breakdownCri: calc.getItemSummary()['Mace Mastery']?.['cri'],
  };
}

/** Adrenalina Pura's own gated payout, for the sibling case below. */
function adrenaline(Cls: any, weaponId: number) {
  const { totalBonus } = solve(Cls, weaponId, 'Adrenaline Rush', 5);

  return { hit: totalBonus['hit'] ?? 0, aspdPercent: totalBonus['aspdPercent'] ?? 0 };
}

const CLASSES: [string, any][] = [
  ['Arcebispo', ArchBishop],
  // Cardinal inherits the passive list and getMasteryAtk unchanged, which is the build
  // the card was reported on.
  ['Cardeal', Cardinal],
];

describe('Perícia com Maça — with a Mace equipped', () => {
  it.each(CLASSES)('%s gets +30 ATQ and +10 CRIT at Nv 10', (_name, Cls) => {
    expect(payout(Cls, MACE, 10)).toEqual({ masteryAtk: 30, cri: 10, breakdownCri: 10 });
  });

  // Holds the per-level table, not just its last row: +3 ATQ and +1 CRIT per level.
  it.each(CLASSES)('%s gets a third of that at Nv 3', (_name, Cls) => {
    expect(payout(Cls, MACE, 3)).toEqual({ masteryAtk: 9, cri: 3, breakdownCri: 3 });
  });
});

describe('Perícia com Maça — when it must pay nothing', () => {
  // The card itself: a Book paid the CRIT and listed the skill in the "Crítico" popover.
  it.each(CLASSES)('%s gets neither half at Nv 10 while holding a Book', (_name, Cls) => {
    expect(payout(Cls, BOOK, 10)).toEqual({ masteryAtk: 0, cri: 0, breakdownCri: undefined });
  });

  it.each(CLASSES)('%s gets nothing with a Mace but the skill unlearned', (_name, Cls) => {
    expect(payout(Cls, MACE, 0)).toEqual({ masteryAtk: 0, cri: 0, breakdownCri: undefined });
  });
});

/**
 * The same defect on the other side: Adrenalina Pura's `axe_hit` / `axe_aspdPercent` were
 * only applied by the classes that carried a copy of the walk, so a Ferreiro got nothing
 * from a skill its own class line grants — while a Mecânico, one step down the tree, got
 * the lot. The client is "Apenas com Maça ou Machado", +20 Precisão at Nv 5.
 */
describe('Adrenalina Pura — gated on Maça or Machado', () => {
  it.each([['Ferreiro', Whitesmith], ['Mecânico', Mechanic]] as [string, any][])(
    '%s gets +20 Precisão and +10%% Vel.Atq with an Axe',
    (_name, Cls) => {
      expect(adrenaline(Cls, AXE)).toEqual({ hit: 20, aspdPercent: 10 });
    },
  );

  it.each([['Ferreiro', Whitesmith], ['Mecânico', Mechanic]] as [string, any][])(
    '%s gets neither with a Book',
    (_name, Cls) => {
      expect(adrenaline(Cls, BOOK)).toEqual({ hit: 0, aspdPercent: 0 });
    },
  );
});
