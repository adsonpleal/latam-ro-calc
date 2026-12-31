/**
 * What only a build in RO Stars mode has to say about itself: the bill, the skill tree, and
 * how it stands as somebody's opponent. The rules are `src/app/ros`'s; this words them.
 */
import { PlayerTargetProfile } from 'src/app/core/pvp';
import { computeRosCart, RosCart, ROS_TOTAL_POINTS, rosSkillLevel, rosSpentPoints } from 'src/app/ros/ros-runtime';
import { Dataset } from '../data/dataset';
import { compact } from '../tools/helpers';
import { ResolvedBuild } from './build-input';
import { solve } from './solve';

const zeny = (value: number): string => `${value.toLocaleString('pt-BR')} z`;

export const rosCartOf = (rb: ResolvedBuild, dataset: Dataset): RosCart => computeRosCart(rb.model, rb.items, dataset.ros().catalog);

/** Cost and skill points in one short row, for every tool that returns a build. */
export function rosSummary(rb: ResolvedBuild, dataset: Dataset) {
  if (!rb.model.rosMode) return undefined;
  const { total, left } = rosCartOf(rb, dataset);
  const tree = dataset.ros().treeOf(rb.model.class);
  const spent = tree ? rosSpentPoints(tree, rb.model.rosSkillTree).total : 0;
  return { cost: total, zenyLeft: left, skillPoints: { total: ROS_TOTAL_POINTS, used: spent, left: ROS_TOTAL_POINTS - spent } };
}

/** The same, line by line: what is bought, and each skill learned. */
export function rosDetails(rb: ResolvedBuild, dataset: Dataset) {
  const summary = rosSummary(rb, dataset);
  if (!summary) return undefined;
  const { catalog, items, treeOf } = dataset.ros();
  const { shops, ores } = rosCartOf(rb, dataset);
  const tree = treeOf(rb.model.class);
  return {
    ...summary,
    cart: [...shops.flatMap(({ lines }) => lines), ...ores].map(({ id, quantity, unit, subtotal }) =>
      compact({ id, name: catalog.nameOf(id, items, 'pt-BR'), quantity, unit: quantity > 1 ? unit : undefined, subtotal })),
    skillTree: Object.keys(rb.model.rosSkillTree).map(Number)
      .map((id) => ({ id, name: tree?.byId.get(id)?.label, level: tree ? rosSkillLevel(tree, rb.model.rosSkillTree, id) : 0 })),
  };
}

/** The budget is the one rule the gate leaves alone, since the site shows it instead of enforcing it. */
export function rosProblems(rb: ResolvedBuild, dataset: Dataset): string[] {
  if (!rb.model.rosMode) return [];
  const { total, budget, left } = rosCartOf(rb, dataset);
  return left < 0 ? [`Orçamento: a build custa ${zeny(total)} e o limite do modo ROS é ${zeny(budget)} (${zeny(-left)} a mais).`] : [];
}

/** A resolved ROS build as the player another one attacks. */
export function rosOpponent(rb: ResolvedBuild, dataset: Dataset): PlayerTargetProfile {
  if (!rb.model.rosMode) throw new Error('target.player: a build do oponente não é do modo ROS. Use um link feito nesse modo.');
  // Which monster it is solved against does not reach its own defenses.
  const anyMonster = Object.values(dataset.monsters)[0];
  return solve(rb, dataset, anyMonster).getAsPlayerTarget(rb.classInfo?.name ?? 'Oponente');
}
