import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SKILL_ID_BY_NAME } from '../skills';
import { skillDescHtml } from '../utils/pretty-item-desc';
import { createMainModel } from '../utils';
import { calcSkillAspd } from '../utils/calc-skill-aspd';
import { CalculatorController, supersededBuffNames } from '../core/calculator-controller';
import { JobBuffs } from './job-buffs';
import { jobBuffBonuses, jobBuffEntry, jobBuffOption } from '../core/__tests__/job-buff-bonus';
import { INERT_MONSTER, makeCalculator } from '../core/__tests__/make-calculator';
import { HighPriest } from '../jobs/HighPriest';
import { Creator } from '../jobs/Creator';

/**
 * Suffragium as a buff received from a party caster — tracker card `Y4nR9DztDpJtPSzzwtPZ`,
 * reported by Kharuuldan, who guessed it "aparentemente tem o mesmo funcionamento do Poema
 * de Bragi quanto a Conjuração Variável". It does, and these tests pin down both halves of
 * that: what it reduces, and what happens when both songs are up.
 *
 * The numbers are the client's own table for skill 67 (`skill-meta.generated.ts`):
 *
 *   "Reduz a Conjuração Variável de todos do grupo ao redor do usuário por 60 segundos"
 *   Nível l Conjuração variável -> -10% / -15% / -20%, over three levels.
 *
 * https://browiki.org/wiki/Suffragium repeats those three figures, and rAthena's renewal
 * `status_change_start` computes the same ladder (`val2 = 5 + val1 * 5`).
 */

const bonusAt = (level: number) => jobBuffOption('Suffragium', level).bonus as Record<string, number>;

/** A spell with a one-second variable cast and nothing else, and the zeroed sheet it needs. */
const ONE_SECOND_SPELL = { name: 'TestSpell', acd: 0, fct: 0, vct: 1, cd: 0, hitEveryNSec: 0 } as any;
const castWith = (over: Record<string, number>) =>
  calcSkillAspd({
    skillData: ONE_SECOND_SPELL,
    totalEquipStatus: { acd: 0, vct: 0, vct_inc: 0, fct: 0, fctPercent: 0, vctBySkill: 0, releasedSkill: 0, ...over } as any,
    status: { totalDex: 0, totalInt: 0 } as any,
    skillLevel: 3,
  }).reducedVct;

/** The inert Poring, plus the fields the damage chain needs to finish a swing. */
const MONSTER = {
  ...INERT_MONSTER,
  stats: { ...INERT_MONSTER.stats, elementName: 'Neutral 1', hitRequireFor100: 182, fleeRequireFor95: 182 },
  data: { ...INERT_MONSTER.data, hitRequireFor100: 182, fleeRequireFor95: 182 },
} as any;
const hpSpTable = JSON.parse(readFileSync('src/assets/demo/data/hp_sp_table.json', 'utf8'));

/** The summed sheet of a build receiving the buffs named in `levels`. */
function equipStatusWith(levels: Record<string, number>) {
  const calc = makeCalculator({}).setHpSpTable(hpSpTable);
  const { equipAtk: buffEquips, masteryAtk: buffMasterys } = jobBuffBonuses(levels);

  calc.loadItemFromModel(createMainModel() as any);
  new CalculatorController().runChain(calc, {
    monster: MONSTER, equipAtks: {}, masteryAtks: {}, buffEquips, buffMasterys,
    consumeData: [], aspdPotion: undefined, extraOptionScripts: [],
    activeSkillNames: new Set(), learnedSkillMap: new Map(),
    selectedAtkSkill: undefined, selectedChances: [], usedHpL: false,
  } as any);

  return (calc as any).totalEquipStatus as Record<string, number>;
}

describe('Suffragium', () => {
  it('is the Sacerdote buff (67) and carries the client description', () => {
    expect(SKILL_ID_BY_NAME['Suffragium']).toBe(67);
    expect(jobBuffEntry('Suffragium').icon).toBe(67);

    const desc = skillDescHtml(67);
    expect(desc).toContain('Reduz a Conjuração Variável de todos do');
    expect(desc).toMatch(/\[Nv 3\]:\s*(<[^>]+>)*-20%/);
  });

  it('offers the three levels of the client table and nothing past them', () => {
    const offered = jobBuffEntry('Suffragium').dropdown.filter((option) => option.isUse);
    expect(offered.map((option) => option.bonus)).toEqual([
      { vctBySkill: 10 }, { vctBySkill: 15 }, { vctBySkill: 20 },
    ]);
    expect(offered).toHaveLength(3);
  });

  /**
   * The half of the report that was a guess. The client says "Conjuração Variável", so the
   * row carries `vctBySkill` and nothing else — a reduction spent on the fixed cast or on
   * the after-cast delay would be a different skill.
   */
  it('reduces the variable cast only, leaving fixed cast and after-cast delay alone', () => {
    expect(Object.keys(bonusAt(3))).toEqual(['vctBySkill']);

    const timing = calcSkillAspd({
      skillData: { name: 'TestSpell', acd: 2, fct: 1, vct: 1, cd: 0, hitEveryNSec: 0 } as any,
      totalEquipStatus: { acd: 0, vct: 0, vct_inc: 0, fct: 0, fctPercent: 0, releasedSkill: 0, ...bonusAt(3) } as any,
      status: { totalDex: 0, totalInt: 0 } as any,
      skillLevel: 3,
    });
    expect(timing.reducedVct).toBe(0.8);
    expect(timing.reducedFct).toBe(1);
    expect(timing.reducedAcd).toBe(2);
  });

  /**
   * And the half it asked about. bROWiki states the rule on the Suffragium page itself: "A
   * redução da conjuração variável é somada à Poema de Bragi (-20% + -20% = -40%), mas esse
   * valor não se soma aos bônus de equipamentos." `vctBySkill` is exactly that contract —
   * one summed stage, multiplied against the equipment `vct` stage instead of joining it —
   * which is why both rows carry the same key.
   */
  it('sums with Poema de Bragi into one -40% stage', () => {
    expect(castWith(bonusAt(3))).toBe(0.8);
    expect(castWith({ vctBySkill: 20 })).toBe(0.8); // Bragi alone
    expect(castWith({ vctBySkill: 20 + bonusAt(3)['vctBySkill'] })).toBe(0.6);
  });

  it('multiplies against equipment reductions rather than summing with them', () => {
    // -20% from the skill and -50% from gear is 0,8 x 0,5 = 0,40 s, not the 0,30 s that
    // summing the two into one -70% stage would give.
    expect(castWith({ ...bonusAt(3), vct: 50 })).toBe(0.4);
  });

  it('reaches the engine sheet from the buff panel, alone and stacked with Bragi', () => {
    expect(equipStatusWith({ Suffragium: 3 }).vctBySkill).toBe(20);
    expect(equipStatusWith({ Suffragium: 3, "Bragi's Poem": 10 }).vctBySkill).toBe(40);
    expect(equipStatusWith({ Suffragium: 1 }).vctBySkill).toBe(10);
  });

  /**
   * The duplicate-row rule: the Sacerdote line casts it, so that line gets the row from its
   * own catalog and the shared one drops out. Every other class keeps the shared row.
   */
  it('is the Priest line own buff and the shared row steps aside for it', () => {
    const priestRow = new HighPriest().activeSkills.find((skill) => skill.name === 'Suffragium');
    expect(priestRow).toBeDefined();
    // The class catalog sorts its rows, so only the set of options has to match.
    const levels = (row: { dropdown: readonly { isUse?: boolean; bonus?: any }[] }) =>
      row.dropdown.filter((option) => option.isUse).map((option) => option.bonus.vctBySkill).sort((a, b) => a - b);
    expect(levels(priestRow!)).toEqual([10, 15, 20]);
    expect(levels(priestRow!)).toEqual(levels(jobBuffEntry('Suffragium')));

    expect(supersededBuffNames(JobBuffs, new HighPriest().activeSkills)).toContain('Suffragium');
    expect(supersededBuffNames(JobBuffs, new Creator().activeSkills)).not.toContain('Suffragium');
  });
});
