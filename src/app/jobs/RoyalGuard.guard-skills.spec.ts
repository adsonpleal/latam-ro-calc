import { describe, expect, it } from 'vitest';
import { DragonKnight } from './DragonKnight';
import { Paladin } from './Paladin';
import { RoyalGuard } from './RoyalGuard';
import { SuperNovice } from './SuperNovice';
import { SKILL_META } from '../skills/skill-meta.generated';

/**
 * What the Espadachim line's own defences are worth, held to the client descriptions and to
 * the formulas rAthena and bROWiki share (docs/pvp.md §4).
 */
type Options = { active?: Record<string, number>; learned?: Record<string, number>; shield?: number; level?: number; int?: number; luk?: number };

const bonusOf = (char: any, { active = {}, learned = {}, shield = 2101, level = 170, int = 1, luk = 1 }: Options) => {
  char.setLearnSkills({
    activeSkillIds: char.activeSkills.map(({ name }: any) => active[name] ?? 0),
    passiveSkillIds: char.passiveSkills.map(({ name }: any) => learned[name] ?? 0),
  });
  const { equipAtks } = char.getSkillBonusAndName();
  const totalBonus: Record<string, number> = {};
  for (const bonus of Object.values(equipAtks) as Record<string, number>[]) {
    for (const [key, value] of Object.entries(bonus)) totalBonus[key] = (totalBonus[key] ?? 0) + value;
  }

  return char.setAdditionalBonus({ totalBonus, weapon: { data: { typeName: 'spear' } }, model: { shield, level, int, luk } });
};

describe('Aura Sagrada', () => {
  it.each([[1, 20, 20], [2, 35, 15], [3, 50, 10], [4, 65, 5], [5, 80, 0]])('Nv%i takes %i%% off ranged physical damage and costs %i%% attack speed', (level, cut, slow) => {
    const bonus = bonusOf(new RoyalGuard(), { active: { 'Defending Aura': level } });
    expect(bonus.dmg_taken_range_final).toBe(cut);
    expect(bonus.decreaseSkillAspdPercent ?? 0).toBe(slow);
  });

  it('needs the shield, as Bloqueio does', () => {
    const bonus = bonusOf(new RoyalGuard(), { active: { 'Defending Aura': 1 }, learned: { 'Auto Guard': 10 }, shield: 0 });
    expect([bonus.dmg_taken_range_final, bonus.block_chance_physical, bonus.decreaseSkillAspdPercent ?? 0]).toEqual([0, 0, 0]);
  });
});

describe('Bloqueio', () => {
  it('blocks by the client table, on every class that learns it', () => {
    const chances = [5, 10, 14, 18, 21, 24, 26, 28, 29, 30];
    for (const make of [() => new Paladin(), () => new RoyalGuard(), () => new SuperNovice()]) {
      expect(chances.map((_, i) => bonusOf(make(), { learned: { 'Auto Guard': i + 1 } }).block_chance_physical)).toEqual(chances);
    }
  });
});

describe('Prestígio Divino', () => {
  it('adds the learned level of Aura Sagrada to its DEF, with the aura on or off', () => {
    // [(5 x 15) + (5 x 10)] x 1.7 = 212.5, where the aura's term alone is 85.
    expect(bonusOf(new RoyalGuard(), { active: { Prestige: 5 }, learned: { 'Defending Aura': 5 } }).def).toBe(212);
    expect(bonusOf(new RoyalGuard(), { active: { Prestige: 5, 'Defending Aura': 5 } }).def).toBe(212);
    expect(bonusOf(new RoyalGuard(), { active: { Prestige: 5 } }).def).toBe(127);
  });

  it('blocks magic by INT and SOR, truncating each step', () => {
    // (31 + 32) x 5/20 = 15; 15 x 170/200 = 12; + 5
    expect(bonusOf(new RoyalGuard(), { active: { Prestige: 5 }, int: 31, luk: 32 }).block_chance_magical).toBe(17);
    expect(bonusOf(new RoyalGuard(), {}).block_chance_magical ?? 0).toBe(0);
  });
});

describe('Fé and Vigor', () => {
  it('Fé resists the Sagrado property by 5% per level besides its HP', () => {
    expect(bonusOf(new RoyalGuard(), { learned: { Faith: 10 } })).toMatchObject({ hp: 2000, subele_holy: 50 });
  });

  it('Vigor adds 1 DEFM per level to both branches of the Espadachim', () => {
    for (const char of [new RoyalGuard(), new DragonKnight()]) expect(bonusOf(char, { active: { Endure: 10 } }).mdef).toBe(10);
  });
});

describe('saves taken before these rows existed', () => {
  it('keep their positions, the new rows going behind the whole catalog', () => {
    const char = new RoyalGuard();
    expect(char.passiveSkills.at(-1)!.name).toBe('Defending Aura');
    expect(char.matchesSavedSkillCount('passive', char.passiveSkills.length - 1)).toBe(true);
    const paladin = new Paladin();
    expect(paladin.matchesSavedSkillCount('active', paladin.activeSkills.length - 2)).toBe(true);
    expect(paladin.matchesSavedSkillCount('active', paladin.activeSkills.length - 1)).toBe(false);
    const knight = new DragonKnight();
    expect(knight.matchesSavedSkillCount('active', knight.activeSkills.length - 1)).toBe(true);
  });

  it.each([['Defending Aura', 257, 'Aura Sagrada'], ['Endure', 8, 'Vigor']])('%s is id %i, labelled "%s"', (name, id, label) => {
    expect(SKILL_META[name]).toMatchObject({ id, label });
  });
});
