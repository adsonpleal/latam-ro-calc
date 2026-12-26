import { describe, expect, it } from 'vitest';
import { readCritDamage } from '../core/__tests__/crit-damage-probe';
import { SkillFormulaVersion } from '../skills/skill-formula-version';
import { ClassIDEnum } from './_class-name';
import { ShadowCross } from './ShadowCross';

/**
 * Revoada Sombria (SHC_FATAL_SHADOW_CROW 5294) and the *equipment* crit-damage bonus.
 *
 * The LATAM client says it in two of its three languages (22/12/2026 data.grf): "only half
 * of your Critical Damage Bonus applies to critical hits" (enUS) and "las opciones de
 * aumento de daño crítico se aplican por la mitad de su suma total" (esES). iRO Wiki, still
 * on the pre-rebalance ratios, has the same rule, so it holds for every formula version.
 *
 * It is the only skill that crits through `forceCri` instead of `canCri`, which is why the
 * can-crit sweep in rebalance-2026.skill-crit-damage.spec.ts used to walk past it.
 */
const VERSIONS: SkillFormulaVersion[] = ['current', 'pre-rebalance', 'rebalance-2026-02'];

const claw = (version: SkillFormulaVersion, criDmg: number) => readCritDamage({
  cls: new ShadowCross().setLearnSkills({ activeSkillIds: [], passiveSkillIds: [] }) as ShadowCross,
  classId: ClassIDEnum.ShadowCross,
  level: 250,
  jobLevel: 50,
  stats: { str: 100, pow: 100 },
  skill: 'Fatal Shadow Claw==10',
  version, criDmg,
});

describe('Revoada Sombria — equipment crit damage', () => {
  it.each(VERSIONS)('pays half of it (%s)', version => {
    const semBonus = claw(version, 0);
    const comBonus = claw(version, 100);

    expect(comBonus.percentage).toBe(0.5);
    expect(comBonus.criDmgToMonster).toBe(50);
    // Crit damage +100% -> x1.5 on the critical, not the x2 it used to give.
    expect(comBonus.cri / semBonus.cri).toBeCloseTo(1.5, 2);
  });
});
