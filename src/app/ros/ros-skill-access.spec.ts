import { describe, expect, it } from 'vitest';
import { JobBuffs } from '../constants/job-buffs';
import { SKILL_ID_BY_NAME } from '../skills';
import { characterOf, rosClasses, rosContext, rosTrees } from './__tests__/ros-fixture';
import { rosCastableSkills } from './normalize-ros-build';
import { ROS_BLOCKED_SKILL_IDS } from './ros-rules';
import { isRosBuffAvailable, ROS_UNAVAILABLE_BUFFS, ROS_UNGRANTED_PASSIVE_IDS, RosSkillAccess } from './ros-skill-access';

const accessFor = (classId: number, levels: Record<number, number> = {}) => new RosSkillAccess(classId, levels, rosContext.treeOf(classId));
const ros = (classId: number) => characterOf(classId).setRosMode(true);
const attack = (classId: number, levels: Record<number, number>, name: string) =>
  rosCastableSkills(ros(classId), accessFor(classId, levels)).find((skill) => skill.name === name);

/** Buffs the engine files under no skill id: which ones a third class of the tournament casts. */
const THIRD_CLASS_ROWS = new Set([
  '_Sage_Field', '_Sorcerer_Insignia', '_Sorcerer_Insignia_Target_1', '_Sorcerer_Insignia_Target_2', '_Sorcerer_Insignia_Target_3',
  '_Sorcerer_Insignia_Target_4', 'Debuff_Spore Explosion', 'Infection',
]);

describe('party buffs in ROS', () => {
  it('come from the thirteen trees and nowhere else', () => {
    const inTrees = new Set(Object.keys(rosTrees.skills).map(Number));
    for (const { name } of JobBuffs) {
      const id = SKILL_ID_BY_NAME[name];
      const isFromTree = inTrees.has(id) && !ROS_BLOCKED_SKILL_IDS.has(id);
      expect(isRosBuffAvailable(name), name).toBe(isFromTree || THIRD_CLASS_ROWS.has(name));
    }
    for (const name of ROS_UNAVAILABLE_BUFFS) expect(JobBuffs.some((buff) => buff.name === name), name).toBe(true);
  });
});

describe('passives no tree grants', () => {
  it('each one is a real passive that genuinely appears in no tree', () => {
    const inTrees = new Set(Object.keys(rosTrees.skills).map(Number));
    for (const skillId of ROS_UNGRANTED_PASSIVE_IDS) {
      // Listing a skill here says two things, and both have to stay true: some class really
      // carries the row, and no tree in the tournament grants it. A skill that reaches a tree
      // later belongs in the invariant above instead of in this exemption.
      const owners = rosClasses.filter(({ id: classId }) => characterOf(classId).passiveSkills
        .some((row) => SKILL_ID_BY_NAME[row.name] === skillId));
      expect(owners.length, `${skillId} is on no class at all`).toBeGreaterThan(0);
      expect(inTrees.has(skillId), `${skillId} is in a tree, so it is not ungranted`).toBe(false);
    }
  });
});

describe.each(rosClasses)('skills of $name in ROS', ({ id }) => {
  const character = ros(id);

  it('never offers a blocked skill', () => {
    for (const { name } of rosCastableSkills(character, accessFor(id))) expect(ROS_BLOCKED_SKILL_IDS.has(SKILL_ID_BY_NAME[name]), name).toBe(false);
    for (const row of [...character.activeSkills, ...character.passiveSkills]) {
      if (!ROS_BLOCKED_SKILL_IDS.has(SKILL_ID_BY_NAME[row.name])) continue;
      expect(accessFor(id).activeOptions(row).some((option) => option.isUse), row.name).toBe(false);
      expect(accessFor(id).passiveOptions(row).some((option) => option.isUse), row.name).toBe(false);
    }
  });

  it('allows everything at its maximum until a point is spent', () => {
    const access = accessFor(id);

    expect(access.limited).toBe(false);
    expect(rosCastableSkills(character, access)).toHaveLength(character.getAtkSkills().length);
  });

  it('reaches every attack and passive from its tree', () => {
    const levels = Object.fromEntries([...rosContext.treeOf(id)!.byId.values()].map((skill) => [skill.id, skill.maxLevel]));
    const access = accessFor(id, levels);

    expect(rosCastableSkills(character, access)).toHaveLength(character.getAtkSkills().length);
    const granted = (name: string) => !ROS_BLOCKED_SKILL_IDS.has(SKILL_ID_BY_NAME[name])
      && !ROS_UNGRANTED_PASSIVE_IDS.has(SKILL_ID_BY_NAME[name]);
    for (const row of character.passiveSkills.filter((entry) => granted(entry.name))) {
      expect(access.passiveOptions(row), row.name).toHaveLength(1);
      expect(access.passiveOptions(row)[0].isUse, row.name).toBe(true);
    }
  });

  it('casts nothing and passes nothing it did not learn', () => {
    const [first] = rosContext.treeOf(id)!.tabs[0].filter((skill) => skill.id !== 1 && !skill.quest);
    const access = accessFor(id, { [first.id]: 1 });
    const learned = new Set([first.id, 1, ...[...rosContext.treeOf(id)!.byId.values()].filter((skill) => skill.quest).map((skill) => skill.id)]);

    for (const { name } of rosCastableSkills(character, access)) expect(learned, name).toContain(SKILL_ID_BY_NAME[name]);
    for (const row of character.passiveSkills) {
      const on = access.passiveOptions(row).some((option) => option.isUse);
      if (on && SKILL_ID_BY_NAME[row.name] !== undefined) expect(learned, row.name).toContain(SKILL_ID_BY_NAME[row.name]);
    }
  });
});

describe('levels a tree allows', () => {
  it('caps an attack at the learned level and picks that one', () => {
    expect(attack(12, { 2008: 4 }, 'Dragon Breath')).toMatchObject({ value: 'Dragon Breath==4' });
    expect(attack(12, { 2008: 4 }, 'Dragon Breath')!.levelList).toHaveLength(4);
    expect(attack(12, { 7: 1 }, 'Dragon Breath')).toBeUndefined();
  });

  it('reads the two classes whose mastery the engine files under another id', () => {
    const row = (classId: number, name: string) => ros(classId).passiveSkills.find((entry) => entry.name === name)!;

    expect(accessFor(9, { 2474: 3 }).passiveOptions(row(9, 'Sword Mastery'))).toMatchObject([{ value: 3 }]);
    expect(accessFor(10, { 2276: 7 }).passiveOptions(row(10, 'Axe Mastery'))).toMatchObject([{ value: 7 }]);
  });

  it('gives the Renegado copied skills at the level of the copy', () => {
    expect(attack(4, { 2285: 4 }, 'Comet')!.levelList).toHaveLength(4);
    expect(attack(4, { 48: 1 }, 'Comet')).toBeUndefined();
  });

  it('offers a buff up to the learned level, and one the engine pays in full only when it is full', () => {
    const row = (classId: number, name: string) => ros(classId).activeSkills.find((entry) => entry.name === name)!;
    const values = (classId: number, levels: Record<number, number>, name: string) =>
      accessFor(classId, levels).activeOptions(row(classId, name)).filter((option) => option.isUse).map((option) => option.value);

    expect(values(13, { 5009: 3 }, 'Flash Combo')).toEqual([3, 2, 1]);
    expect(values(11, { 2315: 2 }, 'Shield Spell')).toEqual([]);
    expect(values(11, { 2315: 3 }, 'Shield Spell')).toEqual([150]);
    expect(values(5, { 378: 1 }, 'Enchant Deadly Poison')).toEqual([1]);
    expect(values(5, {}, 'Assassin Spirit')).toEqual([]);
    expect(values(9, {}, 'Pyroclastic')).toEqual([]);
  });
});
