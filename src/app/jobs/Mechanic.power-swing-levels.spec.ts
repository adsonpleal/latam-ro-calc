/**
 * Card wu67tHJQ08vLZmnFoj43: Brandir Machado was stuck at level one, so an axe Mecânico
 * could simulate neither its damage nor its DPS at the level it is played at. The entry
 * carried `value: 'Power Swing==1'` under a `label` that already said Lv10 and no
 * `levelList`, which is what gives a rotation row its level picker; the formula was the
 * client's own 300 + 100 x Nv all along, and only the exposure capped it at 400%.
 *
 * What this pins: that the entry offers all ten levels, that its ratio is the client
 * description's own ATQ column level by level, and that a build saved against the pinned
 * value still resolves to it. The after-cast figures belong to `skills/skill-delay.spec.ts`,
 * which reads the client's Conjuração/Espera window for every selectable level and so
 * covers all ten of them now — here only the shape, a flat number being how it drifted.
 */
import { describe, expect, it } from 'vitest';
import { Mechanic } from './Mechanic';
import { AtkSkillFormulaInput, AtkSkillModel, CharacterBase } from './_character-base.abstract';
import { clientRatioTable } from '../skills/client-ratio-table';
import { findRotationSkill } from '../core/rotation';

/** The class with its skill bonuses resolved, which is what `getAtkSkills` needs. */
function mechanic(): CharacterBase {
  const cls = new Mechanic();
  cls.setLearnSkills({
    activeSkillIds: cls.activeSkills.map(() => 0),
    passiveSkillIds: cls.passiveSkills.map(() => 0),
  }).getSkillBonusAndName();

  return cls;
}

function powerSwing(): AtkSkillModel {
  const skill = (mechanic().getAtkSkills('current') as AtkSkillModel[]).find((entry) => entry.name === 'Power Swing');
  expect(skill, 'Brandir Machado is not in the Mecânico catalog').toBeDefined();

  return skill!;
}

/**
 * Base level 100 so the "nível de base" factor is the identity, FOR and DES at zero and no
 * ABR out — the state the client's table describes.
 */
const input = (skillLevel: number): AtkSkillFormulaInput =>
  ({ skillLevel, model: { level: 100 }, status: { totalDex: 0, totalStr: 0 } } as unknown as AtkSkillFormulaInput);

describe('the Brandir Machado entry', () => {
  it('offers every level the client publishes, and opens on the last', () => {
    const skill = powerSwing();

    expect(skill.value).toBe('Power Swing==10');
    expect(skill.levelList?.map((entry) => entry.value))
      .toEqual(Array.from({ length: 10 }, (_, index) => `Power Swing==${index + 1}`));
  });

  it('matches the client ATQ column at every level', () => {
    const table = clientRatioTable('Power Swing');
    expect(table, 'the client no longer publishes a per-level ATQ column').not.toBeNull();
    expect(table!.size).toBe(10);

    const skill = powerSwing();
    for (const [level, want] of table!) {
      expect(Math.round(skill.formula(input(level))), `Nv${level}`).toBe(want);
    }
  });

  it('adds half of FOR + DES on top of that ratio, as the description says', () => {
    const withStats = { ...input(10), status: { totalDex: 100, totalStr: 200 } } as AtkSkillFormulaInput;

    expect(powerSwing().formula(withStats)).toBe(300 + 10 * 100 + (100 + 200) / 2);
  });

  /**
   * The reason the level matters to DPS: the client's window shortens the after-cast from
   * Nv6 on, so a flat number makes every level cycle at the same rate. The figures are
   * `skill-delay.spec.ts`'s to hold, against the client's own table; what would silently
   * undo this fix is the field going back to a constant.
   */
  it('reads its after-cast delay per level, not as one number for all ten', () => {
    const acd = powerSwing().acd as (level: number) => number;

    expect(typeof acd, 'a flat after-cast delay cannot follow the client curve').toBe('function');
    expect(acd(10)).toBeLessThan(acd(1));
  });
});

describe('a build saved against the pinned value', () => {
  it('still resolves to the entry rather than to nothing', () => {
    const skills = mechanic().getAtkSkills('current');

    expect(findRotationSkill(skills, 'Power Swing==1')?.value).toBe('Power Swing==10');
    expect(findRotationSkill(skills, '[Improved] Power Swing==10')?.value).toBe('Power Swing==10');
  });
});
