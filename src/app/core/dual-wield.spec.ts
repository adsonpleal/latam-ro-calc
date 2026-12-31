import { describe, expect, it } from 'vitest';
import { AllowLeftWeaponMapper } from '../constants/allow-left-weapon-mapper';
import { AssassinCross, GuillotineCross, Kagerou, Oboro, ShadowCross, Shinkiro, Shiranui } from '../jobs';
import { ClassName } from '../jobs/_class-name';
import { getHandRates, getUnlearnedHandRates } from './dual-wield';

/**
 * The two Hand Mastery passives and the rates they recover.
 *
 * Card 7OrmIusOZLiM4CU9O438 ("Passiva da Mão Esquerda", reportado por Kyume). The
 * percentages are the LATAM client's own, decoded from
 * `luafiles514/lua files/skillinfoz/skilldescript.lub` against the ids in `skillid.lub`
 * (KO_RIGHT 3002, KO_LEFT 3003, AS_RIGHT 132, AS_LEFT 133), and they are the same numbers
 * rAthena writes as `70 + skill * 10` / `50 + skill * 10` for the Kagerou/Oboro branch and
 * `50 + skill * 10` / `30 + skill * 10` for the thief branch.
 */

describe('the rate each hand attacks at while dual wielding', () => {
  it('starts the Kagerou/Oboro branch at 70% and 50% with nothing learned', () => {
    expect(getUnlearnedHandRates(ClassName.Kagerou)).toEqual({ right: 70, left: 50 });
    expect(getUnlearnedHandRates(ClassName.Shiranui)).toEqual({ right: 70, left: 50 });
  });

  it('starts the thief branch lower, at 50% and 30%', () => {
    expect(getUnlearnedHandRates(ClassName.AssassinCross)).toEqual({ right: 50, left: 30 });
    expect(getUnlearnedHandRates(ClassName.ShadowCross)).toEqual({ right: 50, left: 30 });
  });

  it('gives every class that can fill the off hand a rate of its own', () => {
    const missing = Object.keys(AllowLeftWeaponMapper)
      .filter((className) => getUnlearnedHandRates(className as ClassName) == null);

    expect(missing).toEqual([]);
  });

  it('lets a learned mastery replace the unlearned rate outright', () => {
    const rates = getHandRates({ className: ClassName.Shiranui, learnedRight: 120, learnedLeft: 100 });

    expect(rates).toEqual({ right: 1.2, left: 1, rightPercent: 120, leftPercent: 100 });
  });

  it('keeps the unlearned rate for a hand whose mastery is not learned', () => {
    const rates = getHandRates({ className: ClassName.Shiranui, learnedRight: 120 });

    expect(rates.rightPercent).toBe(120);
    expect(rates.leftPercent).toBe(50);
  });
});

/** The dropdown each class offers, and the table behind it. */
const percentagesOf = (cls: any, name: string) => cls.passiveSkills
  .find((skill: any) => skill.name === name)?.dropdown
  .filter((entry: any) => entry.isUse)
  .sort((a: any, b: any) => a.value - b.value)
  .map((entry: any) => entry.bonus?.weapon_right ?? entry.bonus?.weapon_left);

describe('the passives each class offers', () => {
  it.each([
    ['Kagerou', new Kagerou()],
    ['Oboro', new Oboro()],
    ['Shinkiro', new Shinkiro()],
    ['Shiranui', new Shiranui()],
  ])('gives %s both hands at the client tables', (_name, cls: any) => {
    expect(percentagesOf(cls, 'Righthand Mastery')).toEqual([80, 90, 100, 110, 120]);
    expect(percentagesOf(cls, 'Lefthand Mastery KO')).toEqual([60, 70, 80, 90, 100]);
  });

  it.each([
    ['AssassinCross', new AssassinCross()],
    ['GuillotineCross', new GuillotineCross()],
    ['ShadowCross', new ShadowCross()],
  ])('gives %s both hands at its own, lower tables', (_name, cls: any) => {
    expect(percentagesOf(cls, 'Righthand Mastery AS')).toEqual([60, 70, 80, 90, 100]);
    expect(percentagesOf(cls, 'Lefthand Mastery')).toEqual([40, 50, 60, 70, 80]);
  });

  /**
   * The thief line's left hand was in the job file from the start, keyed `weapon_left`, and
   * nothing in the engine read it — the dead half of this mechanic. It is wired up now, so
   * the key has to survive: a rename here would silently switch the off hand off again.
   */
  it('still keys the thief line left hand by weapon_left', () => {
    const dropdown = (new AssassinCross() as any).passiveSkills
      .find((skill: any) => skill.name === 'Lefthand Mastery').dropdown;

    expect(dropdown.find((entry: any) => entry.value === 5).bonus).toEqual({ weapon_left: 80 });
  });
});

/**
 * Passive levels are saved positionally, so appending a passive has to keep older saves
 * readable — `matchesSavedSkillCount` is the hook that does it. Without this a build saved
 * before the left hand existed would re-read every passive one slot out.
 */
describe('builds saved before the new passives', () => {
  it.each([
    ['Kagerou', new Kagerou()],
    ['Oboro', new Oboro()],
    ['Shinkiro', new Shinkiro()],
    ['Shiranui', new Shiranui()],
    ['AssassinCross', new AssassinCross()],
    ['ShadowCross', new ShadowCross()],
  ])('still load on %s with one passive fewer', (_name, cls: any) => {
    const current = cls.passiveSkills.length;

    expect(cls.matchesSavedSkillCount('passive', current)).toBe(true);
    expect(cls.matchesSavedSkillCount('passive', current - 1)).toBe(true);
  });
});
