import { describe, expect, it } from 'vitest';
import { CLASS_CTOR_BY_ID } from '../jobs/_class-list';
import { ClassIDEnum } from '../jobs/_class-name';
import { CharacterBase } from '../jobs/_character-base.abstract';
import { readCritDamage } from '../core/__tests__/crit-damage-probe';
import { SkillFormulaVersion } from './skill-formula-version';

/**
 * A rebalanced skill and the *equipment* crit-damage bonus.
 *
 * Reported on the board (UEuPniCu8g6AwO1fF9wX): Espinhos Furiosos reads ~20% higher on the
 * next rebalance, and the damage breakdown shows "Dano crítico (equip) %" at +306% there
 * against +153% on the baseline — exactly double, with every stage above it identical.
 *
 * Half the equipment bonus is the engine's convention for a skill critical, measured in
 * game: the Night Watch gearless recording (NightWatch.replay.spec.ts) has a pet granting
 * crit damage +1% and the critical lands at ×1.005, not ×1.01. Some thirty job-file skills
 * write `criDmgPercentage: 0.5` beside their own `canCri`, and
 * Shinkiro.shadow-flash-crit-damage.spec.ts is this same defect in a job file.
 *
 * `resolveRebalancedSkill` used to supply the convention only while `isLatamBaseline`, so a
 * skill made can-crit by a 2026 patch fell back to the engine default of 1 — and the four
 * skills the rebalance brings in with no job file of their own (Espinhos Furiosos, the two
 * Armas Servas and Laser Triplo) had nothing else to supply it. Nothing published about the
 * February 2026 bundle changes the rule, so the default is version-independent.
 *
 * The two legs of the multiplier, and where each is applied (damage-calculator.ts):
 *
 *   criMultiplier    = 1.40 + T.Crít%             <- traits, never halved
 *   criDmgToMonster  = criDmg × criDmgPercentage  <- equipment, halved
 */

const BALANCED: SkillFormulaVersion[] = ['current', 'rebalance-2026-02'];

/** Every shipped class, from the registry the dropdown itself is built from. */
const CLASSES = Object.entries(CLASS_CTOR_BY_ID).map(([id, Ctor]) => {
  const cls = new Ctor() as CharacterBase;
  cls.setLearnSkills({ activeSkillIds: [], passiveSkillIds: [] }).getSkillBonusAndName();
  return [Number(id), cls] as const;
});

describe('rebalanced can-crit skills and the equipment crit damage', () => {
  it('halves it on every critting skill of both balance versions', () => {
    const offenders: string[] = [];
    let checked = 0;
    for (const [, cls] of CLASSES) {
      for (const version of BALANCED) {
        for (const skill of cls.getAtkSkills(version)) {
          if (!skill.canCri && !skill.forceCri) continue;
          checked++;
          // Hawk Rush is the one documented exception: its job file states 0.25.
          const expected = skill.name === 'Hawk Rush' ? 0.25 : 0.5;
          if (skill.criDmgPercentage !== expected) offenders.push(`${skill.name} (${version}): ${skill.criDmgPercentage}`);
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
    expect(offenders).toEqual([]);
  });

  it('covers the rebalance-only skills that have no job file to state it', () => {
    // Each of these exists only as a reference entry plus a patch, so the resolver is the
    // only thing that can give them the convention. They are what the guard used to miss;
    // the sweep above is what pins their 0.5.
    const orphans: [ClassIDEnum, string][] = [
      [ClassIDEnum.Biolo, 'Mayhemic Thorns'],
      [ClassIDEnum.DragonKnight, 'Servant Weapon-Phantom'],
      [ClassIDEnum.DragonKnight, 'Servant Weapon-Demolition'],
      [ClassIDEnum.Meister, 'Triple Laser'],
    ];
    for (const [classId, skillName] of orphans) {
      const cls = CLASSES.find(([id]) => id === classId)![1];
      expect(cls.getAtkSkills('pre-rebalance').some(s => s.name === skillName), `${skillName} has no job file`).toBe(false);
      for (const version of BALANCED) {
        const skill = cls.getAtkSkills(version).find(s => s.name === skillName);
        expect(skill, `${skillName} (${version})`).toBeDefined();
        expect(skill!.canCri, `${skillName} (${version})`).toBeTruthy();
      }
    }
  });
});

/** The equipment crit damage the reporter's build carried, so the figures match the card. */
const REPORTED_CRI_DMG = 306;

/** Espinhos Furiosos Nv10 on a Cientista whose only gear is the crit-damage accessory. */
const thornsOf = (version: SkillFormulaVersion, criDmg: number) => readCritDamage({
  cls: CLASSES.find(([id]) => id === ClassIDEnum.Biolo)![1],
  classId: ClassIDEnum.Biolo,
  level: 275,
  jobLevel: 70,
  stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 110, luk: 110, pow: 100, sta: 0, wis: 0, spl: 0, con: 0, crt: 100 },
  skill: 'Mayhemic Thorns==10',
  version, criDmg,
});

describe('Espinhos Furiosos — the reported build', () => {
  it('reports the same "Dano crítico (equip) %" on both balance versions', () => {
    // The card's screenshots: +153% on the baseline against +306% on the rebalance, with
    // ATQ 4.600 -> 5.041 -> 6.956,58 -> 6.986,58 identical on both sides of the comparison.
    for (const version of BALANCED) {
      expect(thornsOf(version, REPORTED_CRI_DMG).criDmgToMonster, version).toBe(153);
    }
  });

  it('moves the critical by half the bonus on the rebalance, not all of it', () => {
    const semBonus = thornsOf('rebalance-2026-02', 0);
    const comBonus = thornsOf('rebalance-2026-02', REPORTED_CRI_DMG);

    // Crit damage +306% -> ×2.53 on the critical, not the ×4.06 it used to give. The band
    // is wider than an equality because the damage is floored per hit across the skill's
    // packets, which walks the ratio a thousandth off the clean figure.
    const ratio = comBonus.cri / semBonus.cri;
    expect(ratio).toBeGreaterThan(2.52);
    expect(ratio).toBeLessThan(2.54);

    // "Dano Crítico" only exists inside the critical branch: the accessory must not have
    // moved anything outside it.
    expect(comBonus.noCri).toBe(semBonus.noCri);
  });
});
