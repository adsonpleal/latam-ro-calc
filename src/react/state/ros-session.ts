import type { Locale } from '../../app/core/i18n';
import type { CharacterBase } from '../../app/jobs';
import type { ItemModel } from '../../app/models/item.model';
import type { MainModel } from '../../app/models/main.model';
import type { RosBuildContext } from '../../app/ros/normalize-ros-build';
import type { RosCart } from '../../app/ros/ros-cart';
import type { RosData } from '../../app/ros/ros-data';
import type { RosSkillAccess } from '../../app/ros/ros-skill-access';
import type { RosClassTree, RosSkillLevels, RosSkillTreeData } from '../../app/ros/ros-skill-tree';
import type { CalculatorData } from '../services/calculator-services';

type RosRuntime = typeof import('../../app/ros/ros-runtime');

/** Skill text of the 2025 client, which the tournament runs on. */
export type RosSkillText = Record<string, string>;

/**
 * What the calculator session holds only while RO Stars mode is on: the store, the class
 * trees and the rules that read them.
 *
 * All of it arrives with `load`, so a reader who never turns the mode on downloads none of
 * it. Everything below `load` assumes it has resolved; the session awaits it before it lets
 * a ROS build in.
 */
export class RosSession {
  runtime!: RosRuntime;
  context!: RosBuildContext;
  /** What the tree on screen lets the class use. Replaced on every load and tree change. */
  access!: RosSkillAccess;
  /** `access` for the Cura panel. One function per access, so the panel can memoize on it. */
  healLevelCap!: (skillName: string) => number;
  cart: RosCart | null = null;
  skillText: RosSkillText = {};
  private data?: RosData;
  private trees?: RosSkillTreeData;

  constructor(private readonly source: CalculatorData, private readonly characterOf: (classId: number) => CharacterBase) {}

  /** Whether a build can be let in without waiting: one with points spent also needs the trees. */
  isReady(needsTree: boolean): boolean {
    return !!this.data && (!needsTree || !!this.trees);
  }

  async load(needsTree: boolean, items: () => Record<number, ItemModel>, locale: () => Locale): Promise<void> {
    const [runtime, data, trees] = await Promise.all([
      import('../../app/ros/ros-runtime'),
      this.source.getRosData<RosData>(),
      needsTree ? this.source.getRosSkillTrees<RosSkillTreeData>() : this.trees,
    ]);
    this.runtime = runtime;
    this.data = data;
    this.trees = trees ?? this.trees;
    this.rebuild(items(), locale());
  }

  async loadSkillText(): Promise<void> {
    this.skillText = await this.source.getRosSkillText<RosSkillText>();
  }

  /** Again over a fresh item map: another language, or data that has just arrived. */
  rebuild(items: Record<number, ItemModel>, locale: Locale): void {
    if (!this.data) return;
    this.context = this.runtime.createRosContext({ data: this.data, trees: this.trees, items, locale, characterOf: this.characterOf });
  }

  treeOf(classId: number): RosClassTree | undefined {
    return this.context.treeOf(classId);
  }

  readAccess(classId: number, levels: RosSkillLevels): void {
    const access = this.access = new this.runtime.RosSkillAccess(classId, levels, this.treeOf(classId));
    this.healLevelCap = (skillName) => access.castableLevel(skillName);
  }

  readCart(model: MainModel): void {
    this.cart = this.runtime.computeRosCart(model, this.context.items, this.context.catalog);
  }
}
