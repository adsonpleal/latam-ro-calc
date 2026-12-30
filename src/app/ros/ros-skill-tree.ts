import { ROS_BLOCKED_SKILL_IDS } from './ros-rules';

/**
 * The skill tree of a ROS class and the rules of spending points on it. Pure: a build's tree
 * is a plain `skill id → level` map, every operation returns a new one, and the view only
 * draws what this module answers.
 *
 * The three tabs are the client's own: first class, second and transcendent, third.
 */

/** Points each tab's job levels give. */
export const ROS_TAB_POINTS = [49, 69, 59] as const;
export const ROS_TOTAL_POINTS = 177;
/** What has to be spent in the earlier tabs before a skill of this one opens. */
const ROS_TAB_GATES = [0, 49, 118] as const;

export const ROS_TREE_COLUMNS = 7;

/** Habilidades Básicas: always at 9 and never paid for. */
export const ROS_BASIC_SKILL_ID = 1;
const ROS_BASIC_SKILL_LEVEL = 9;

export type RosSkillLevels = Record<number, number>;

export interface RosSkillTreeData {
  /** id → `[pt-BR client name, max level, 1 for a quest skill]`. */
  skills: Record<string, [label: string, maxLevel: number, quest: 0 | 1]>;
  /** class id → tabs → `[slot, id, prerequisite id, its level, …]`. */
  trees: Record<string, number[][][]>;
}

export interface RosTreeSkill {
  id: number;
  label: string;
  maxLevel: number;
  /** Learned by quest: free, always there, never bought or sold. */
  quest: boolean;
  /** May be learned but not used in the tournament. */
  blocked: boolean;
  tab: number;
  row: number;
  col: number;
  requires: { id: number; level: number }[];
}

export interface RosClassTree {
  tabs: RosTreeSkill[][];
  byId: ReadonlyMap<number, RosTreeSkill>;
}

export function buildRosTree(data: RosSkillTreeData, classId: number): RosClassTree {
  const tabs = (data.trees[classId] ?? []).map((cells, tab) => cells.map(([slot, id, ...pairs]): RosTreeSkill => {
    const [label, maxLevel, quest] = data.skills[id];
    const requires: RosTreeSkill['requires'] = [];
    for (let i = 0; i < pairs.length; i += 2) requires.push({ id: pairs[i], level: pairs[i + 1] });

    return {
      id, label, maxLevel, quest: !!quest, blocked: ROS_BLOCKED_SKILL_IDS.has(id), tab,
      row: Math.floor(slot / ROS_TREE_COLUMNS), col: slot % ROS_TREE_COLUMNS, requires,
    };
  }));

  return { tabs, byId: new Map(tabs.flat().map((skill) => [skill.id, skill])) };
}

/** A skill nobody pays for, so it is never in the map a build stores. */
export const isRosFreeSkill = (skill: RosTreeSkill): boolean => skill.quest || skill.id === ROS_BASIC_SKILL_ID;

/** The level a character has, counting what comes free. */
export function rosSkillLevel(tree: RosClassTree, levels: RosSkillLevels, id: number): number {
  const skill = tree.byId.get(id);
  if (!skill) return 0;
  if (skill.id === ROS_BASIC_SKILL_ID) return ROS_BASIC_SKILL_LEVEL;

  return skill.quest ? skill.maxLevel : levels[id] ?? 0;
}

export function rosSpentPoints(tree: RosClassTree, levels: RosSkillLevels): { tabs: [number, number, number]; total: number } {
  const tabs: [number, number, number] = [0, 0, 0];
  for (const [id, level] of Object.entries(levels)) {
    const skill = tree.byId.get(Number(id));
    if (skill) tabs[skill.tab] += level;
  }

  return { tabs, total: tabs[0] + tabs[1] + tabs[2] };
}

/** Points still missing in the earlier tabs before `tab` opens. 0 when it is open. */
export function rosPointsToOpen(tree: RosClassTree, levels: RosSkillLevels, tab: number): number {
  const { tabs } = rosSpentPoints(tree, levels);
  const before = tabs.slice(0, tab).reduce((sum, points) => sum + points, 0);
  // The second gate stands behind the first: 118 spent with the first tab short of 49 is no way in.
  const ownGate = Math.max(0, ROS_TAB_GATES[tab] - before);
  return tab === 2 ? Math.max(ownGate, ROS_TAB_GATES[1] - tabs[0]) : ownGate;
}

/** First tab holding points it has no right to yet, or -1. */
function closedTabInUse(tree: RosClassTree, levels: RosSkillLevels): number {
  const { tabs } = rosSpentPoints(tree, levels);
  return [1, 2].find((tab) => tabs[tab] > 0 && rosPointsToOpen(tree, levels, tab) > 0) ?? -1;
}

const meetsRequirements = (tree: RosClassTree, levels: RosSkillLevels, skill: RosTreeSkill): boolean =>
  skill.requires.every((required) => rosSkillLevel(tree, levels, required.id) >= required.level);

export type RosTreeRefusal =
  /** Already where it was asked to go, or a skill that is not bought. */
  | { ok: false; reason: 'limit' }
  | { ok: false; reason: 'points'; missing: number }
  | { ok: false; reason: 'gate'; tab: number; missing: number }
  | { ok: false; reason: 'dependents'; dependents: RosTreeSkill[] };

export type RosTreeChange = { ok: true; levels: RosSkillLevels; prerequisites: RosTreeSkill[] } | RosTreeRefusal;

/**
 * Raise a skill, bringing up whatever it needs first. All or nothing: a chain the points do
 * not cover changes nothing at all.
 */
export function raiseRosSkill(tree: RosClassTree, levels: RosSkillLevels, id: number, target?: number): RosTreeChange {
  const skill = tree.byId.get(id);
  const current = levels[id] ?? 0;
  const goal = Math.min(target ?? current + 1, skill?.maxLevel ?? 0);
  if (!skill || isRosFreeSkill(skill) || goal <= current) return { ok: false, reason: 'limit' };

  const next: RosSkillLevels = { ...levels, [id]: goal };
  const prerequisites = new Set<RosTreeSkill>();
  const pending = [skill];
  while (pending.length) {
    for (const required of pending.pop()!.requires) {
      if (rosSkillLevel(tree, next, required.id) >= required.level) continue;
      next[required.id] = required.level;
      const requiredSkill = tree.byId.get(required.id)!;
      prerequisites.add(requiredSkill);
      pending.push(requiredSkill);
    }
  }

  const { total } = rosSpentPoints(tree, next);
  if (total > ROS_TOTAL_POINTS) return { ok: false, reason: 'points', missing: total - ROS_TOTAL_POINTS };
  const closed = closedTabInUse(tree, next);
  if (closed >= 0) return { ok: false, reason: 'gate', tab: closed, missing: rosPointsToOpen(tree, next, closed) };

  return { ok: true, levels: next, prerequisites: [...prerequisites] };
}

/** Raise a skill as far as the points and the gates let it go. */
export function maximizeRosSkill(tree: RosClassTree, levels: RosSkillLevels, id: number): RosTreeChange {
  const max = tree.byId.get(id)?.maxLevel ?? 0;
  const current = levels[id] ?? 0;
  let refusal: RosTreeChange = { ok: false, reason: 'limit' };
  for (let target = max; target > current; target--) {
    const change = raiseRosSkill(tree, levels, id, target);
    if (change.ok) return change;
    refusal = change;
  }

  return refusal;
}

/** Lower a skill. Refused while something learned stands on the level being given up. */
export function lowerRosSkill(tree: RosClassTree, levels: RosSkillLevels, id: number, target?: number): RosTreeChange {
  const skill = tree.byId.get(id);
  const current = levels[id] ?? 0;
  const goal = Math.max(0, target ?? current - 1);
  if (!skill || isRosFreeSkill(skill) || goal >= current) return { ok: false, reason: 'limit' };

  const dependents = [...tree.byId.values()].filter((other) =>
    (levels[other.id] ?? 0) > 0 && other.requires.some((required) => required.id === id && required.level > goal));
  if (dependents.length) return { ok: false, reason: 'dependents', dependents };

  const next = withoutZeros({ ...levels, [id]: goal });
  const closed = closedTabInUse(tree, next);
  if (closed >= 0) return { ok: false, reason: 'gate', tab: closed, missing: rosPointsToOpen(tree, next, closed) };

  return { ok: true, levels: next, prerequisites: [] };
}

const withoutZeros = (levels: RosSkillLevels): RosSkillLevels =>
  Object.fromEntries(Object.entries(levels).filter(([, level]) => level > 0));

/** Empty one tab, and whatever elsewhere could not stand without it. */
export function resetRosTab(tree: RosClassTree, levels: RosSkillLevels, tab: number): RosSkillLevels {
  return legalRosTree(tree, Object.fromEntries(Object.entries(levels).filter(([id]) => tree.byId.get(Number(id))?.tab !== tab)));
}

/**
 * The largest legal tree inside a map that came from anywhere: a link, an old save, a tab
 * just emptied. Unknown skills and impossible levels go first, then every skill left
 * without its prerequisites, its gate or its points.
 */
export function legalRosTree(tree: RosClassTree, raw: Record<string, unknown> | null | undefined): RosSkillLevels {
  const levels: RosSkillLevels = {};
  for (const [id, value] of Object.entries(raw ?? {})) {
    const skill = tree.byId.get(Number(id));
    const level = Math.min(Math.floor(Number(value)) || 0, skill?.maxLevel ?? 0);
    if (skill && !isRosFreeSkill(skill) && level > 0) levels[skill.id] = level;
  }

  for (;;) {
    const orphan = Object.keys(levels).map((id) => tree.byId.get(Number(id))!).find((skill) => !meetsRequirements(tree, levels, skill));
    if (orphan) {
      delete levels[orphan.id];
      continue;
    }
    const closed = closedTabInUse(tree, levels);
    const over = rosSpentPoints(tree, levels).total > ROS_TOTAL_POINTS;
    if (closed < 0 && !over) return levels;
    // Give up the furthest skill first: nothing before it can depend on it.
    const candidates = Object.keys(levels).map((id) => tree.byId.get(Number(id))!)
      .filter((skill) => closed < 0 || skill.tab >= closed)
      .sort((a, b) => b.tab - a.tab || b.row - a.row || b.col - a.col);
    delete levels[candidates[0].id];
  }
}

export const isRosTreeEmpty = (levels: RosSkillLevels | null | undefined): boolean =>
  !Object.values(levels ?? {}).some((level) => level > 0);
