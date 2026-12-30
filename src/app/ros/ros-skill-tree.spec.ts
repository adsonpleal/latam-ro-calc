import { describe, expect, it } from 'vitest';
import { rosClasses, rosTrees } from './__tests__/ros-fixture';
import {
  buildRosTree, isRosFreeSkill, isRosTreeEmpty, legalRosTree, lowerRosSkill, maximizeRosSkill, raiseRosSkill, resetRosTab, ROS_TOTAL_POINTS,
  RosClassTree, rosPointsToOpen, rosSkillLevel, RosSkillLevels, rosSpentPoints,
} from './ros-skill-tree';

/** Spend points in a tab, in grid order, until `points` of them are gone. */
function spend(tree: RosClassTree, levels: RosSkillLevels, tab: number, points: number): RosSkillLevels {
  let next = levels;
  const goal = rosSpentPoints(tree, levels).tabs[tab] + points;
  for (let changed = true; changed && rosSpentPoints(tree, next).tabs[tab] < goal;) {
    changed = false;
    for (const skill of tree.tabs[tab]) {
      const change = raiseRosSkill(tree, next, skill.id);
      if (!change.ok || rosSpentPoints(tree, change.levels).tabs[tab] > goal) continue;
      next = change.levels;
      changed = true;
      if (rosSpentPoints(tree, next).tabs[tab] === goal) break;
    }
  }
  return next;
}

describe.each(rosClasses)('skill tree of $name', ({ id }) => {
  const tree = buildRosTree(rosTrees, id);
  const skills = tree.tabs.flat();

  it('has three tabs with one skill per cell', () => {
    expect(tree.tabs).toHaveLength(3);
    for (const tab of tree.tabs) {
      expect(tab.length).toBeGreaterThan(0);
      expect(new Set(tab.map(({ row, col }) => `${row}:${col}`)).size).toBe(tab.length);
    }
    expect(tree.byId.size).toBe(skills.length);
  });

  it('finds every prerequisite in the tree, at a level it reaches', () => {
    for (const skill of skills) {
      for (const required of skill.requires) {
        expect(tree.byId.get(required.id)?.maxLevel ?? 0, `${skill.label} needs ${required.id}`).toBeGreaterThanOrEqual(required.level);
      }
    }
  });

  it('can learn every skill it shows, blocked or not, starting from nothing', () => {
    for (const skill of skills.filter((entry) => !isRosFreeSkill(entry))) {
      let levels: RosSkillLevels = {};
      if (skill.tab > 0) levels = spend(tree, levels, 0, 49);
      if (skill.tab > 1) levels = spend(tree, levels, 1, 69);
      if (levels[skill.id]) continue;
      const change = raiseRosSkill(tree, levels, skill.id);
      expect(change.ok, skill.label).toBe(true);
    }
  });

  it('spends 49, 69 and 59 points and not one more', () => {
    const full = spend(tree, spend(tree, spend(tree, {}, 0, 49), 1, 69), 2, 59);

    expect(rosSpentPoints(tree, full).total).toBeLessThanOrEqual(ROS_TOTAL_POINTS);
    expect(legalRosTree(tree, full)).toEqual(full);
    if (rosSpentPoints(tree, full).total === ROS_TOTAL_POINTS) {
      const open = skills.find((skill) => !isRosFreeSkill(skill) && (full[skill.id] ?? 0) < skill.maxLevel);
      expect(raiseRosSkill(tree, full, open!.id)).toMatchObject({ ok: false, reason: 'points' });
    }
  });
});

describe('skill tree rules', () => {
  const tree = buildRosTree(rosTrees, 12);
  const byLabel = (label: string) => [...tree.byId.values()].find((skill) => skill.label === label)!;
  const withRequirement = tree.tabs[0].find((skill) => skill.requires.length && !isRosFreeSkill(skill))!;
  const required = withRequirement.requires[0];

  it('keeps Habilidades Básicas at 9 and quest skills learned, neither paid for', () => {
    const quest = [...tree.byId.values()].find((skill) => skill.quest)!;

    expect(rosSkillLevel(tree, {}, 1)).toBe(9);
    expect(rosSkillLevel(tree, {}, quest.id)).toBe(quest.maxLevel);
    expect(raiseRosSkill(tree, {}, quest.id)).toEqual({ ok: false, reason: 'limit' });
    expect(raiseRosSkill(tree, {}, 1)).toEqual({ ok: false, reason: 'limit' });
    expect(legalRosTree(tree, { 1: 9, [quest.id]: 1 })).toEqual({});
  });

  it('brings up a missing prerequisite along with the skill, and says which', () => {
    const change = raiseRosSkill(tree, {}, withRequirement.id);

    expect(change).toMatchObject({ ok: true, levels: { [withRequirement.id]: 1, [required.id]: required.level } });
    expect(change.ok && change.prerequisites.map((skill) => skill.id)).toContain(required.id);
  });

  it('refuses to lower a skill another one stands on, naming it', () => {
    const { levels } = raiseRosSkill(tree, {}, withRequirement.id) as { levels: RosSkillLevels };
    const refusal = lowerRosSkill(tree, levels, required.id);

    expect(refusal).toMatchObject({ ok: false, reason: 'dependents' });
    expect(!refusal.ok && refusal.reason === 'dependents' && refusal.dependents.map((skill) => skill.id)).toContain(withRequirement.id);
  });

  it('lets a level above the requirement go', () => {
    const { levels } = raiseRosSkill(tree, {}, withRequirement.id) as { levels: RosSkillLevels };
    const { levels: higher } = raiseRosSkill(tree, levels, required.id) as { levels: RosSkillLevels };

    expect(lowerRosSkill(tree, higher, required.id)).toMatchObject({ ok: true, levels });
  });

  it('opens the second class at 49 points and the third at 118', () => {
    const second = tree.tabs[1].find((skill) => !skill.requires.length && !isRosFreeSkill(skill))!;
    const at48 = spend(tree, {}, 0, 48);
    expect(raiseRosSkill(tree, at48, second.id)).toEqual({ ok: false, reason: 'gate', tab: 1, missing: 1 });
    const at49 = spend(tree, at48, 0, 1);
    expect(raiseRosSkill(tree, at49, second.id).ok).toBe(true);

    const third = tree.tabs[2].find((skill) => !skill.requires.length && !isRosFreeSkill(skill))!;
    expect(rosPointsToOpen(tree, at49, 2)).toBe(69);
    const at118 = spend(tree, at49, 1, 69);
    expect(raiseRosSkill(tree, at118, third.id).ok).toBe(true);
  });

  it('spends a later tab’s points in an earlier one', () => {
    const levels = spend(tree, {}, 0, 60);

    expect(rosSpentPoints(tree, levels).tabs[0]).toBe(60);
  });

  it('does not let points go from under an open tab', () => {
    const at49 = spend(tree, {}, 0, 49);
    const second = tree.tabs[1].find((skill) => !skill.requires.length && !isRosFreeSkill(skill))!;
    const { levels } = raiseRosSkill(tree, at49, second.id) as { levels: RosSkillLevels };
    const free = Object.keys(levels).map(Number).find((id) => {
      const change = lowerRosSkill(tree, at49, id);
      return change.ok && tree.byId.get(id)!.tab === 0;
    })!;

    expect(lowerRosSkill(tree, levels, free)).toEqual({ ok: false, reason: 'gate', tab: 1, missing: 1 });
  });

  it('maximizes a skill, prerequisites included, as far as it goes', () => {
    const change = maximizeRosSkill(tree, {}, withRequirement.id);

    expect(change).toMatchObject({ ok: true, levels: { [withRequirement.id]: withRequirement.maxLevel } });
    expect(maximizeRosSkill(tree, (change as { levels: RosSkillLevels }).levels, withRequirement.id)).toEqual({ ok: false, reason: 'limit' });
  });

  it('empties a tab together with what depended on it', () => {
    const full = spend(tree, spend(tree, {}, 0, 49), 1, 69);

    expect(resetRosTab(tree, full, 1)).toEqual(Object.fromEntries(Object.entries(full).filter(([id]) => tree.byId.get(Number(id))!.tab === 0)));
    expect(isRosTreeEmpty(resetRosTab(tree, full, 0))).toBe(true);
  });

  it('repairs a map that no tree could have produced', () => {
    const golpe = byLabel('Golpe Fulminante');

    expect(legalRosTree(tree, { [golpe.id]: 99, 999999: 5, abc: 2 } as Record<string, number>)).toEqual({ [golpe.id]: golpe.maxLevel });
    expect(legalRosTree(tree, { [withRequirement.id]: 1 })).toEqual({});
    expect(legalRosTree(tree, { [tree.tabs[2][0].id]: 1 })).toEqual({});
    expect(legalRosTree(tree, null)).toEqual({});
    const everything = Object.fromEntries([...tree.byId.values()].map((skill) => [skill.id, skill.maxLevel]));
    expect(rosSpentPoints(tree, legalRosTree(tree, everything)).total).toBeLessThanOrEqual(ROS_TOTAL_POINTS);
  });
});
