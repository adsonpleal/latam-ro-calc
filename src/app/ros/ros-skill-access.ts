import type { ActiveSkillModel, SkillModel } from '../jobs/_character-base.abstract';
import { SKILL_ID_BY_NAME } from '../skills';
import { ROS_BLOCKED_SKILL_IDS } from './ros-rules';
import { isRosTreeEmpty, RosClassTree, rosSkillLevel, RosSkillLevels } from './ros-skill-tree';

/**
 * Which skill rows a ROS build may use, and how far: what the tree learned, matched to the
 * engine's own rows by skill id.
 *
 * An empty tree limits nothing. A player who has not opened it yet can still try a damage
 * number, at every skill's maximum; the first point spent makes the tree the authority.
 */

const SHADOW_CHASER_ID = 4;
const PLAGIARISM_ID = 225;
const REPRODUCE_ID = 2285;

/** Engine rows filed under another skill's id than the one the class tree holds. */
const TREE_ALIASES: Record<number, Record<number, number>> = {
  9: { 2: 2474, 387: 2478 }, // Bioquímico: Perícia com Espada, Impulso no Carrinho
  10: { 226: 2276 }, // Mecânico: Perícia com Machado e Espada
};

/**
 * Rows of these classes that nothing in the tournament can turn on: the homunculus is not
 * allowed (its call is a blocked skill), and there is no Soul Linker among the thirteen.
 */
const UNAVAILABLE_ACTIVES: ReadonlySet<string> = new Set(['Pyroclastic', 'Overed Boost', 'Defense', 'Assassin Spirit']);

/** Rows whose options are choices (which bolt, which toxin), not levels of the skill. */
const CHOICE_IDS: ReadonlySet<number> = new Set([2027, 2206, 2213, 2230, 2255, 378, 136]);
/** Rows the engine only pays at the skill's last level, whatever number they carry. */
const LAST_LEVEL_IDS: ReadonlySet<number> = new Set([2315, 2325, 2445]);

/**
 * Party buffs and target debuffs that come from outside the thirteen classes: the fourth
 * classes, the Soul Linker line, the expanded classes. ros-skill-access.spec.ts holds this
 * list to the trees, so a buff added later has to be placed on one side or the other.
 */
export const ROS_UNAVAILABLE_BUFFS: ReadonlySet<string> = new Set([
  'Competentia', 'Religio', 'Benedictum', 'Argutus Vita', 'Argutus Telum', 'Presens Acies', 'Oleum Sanctum',
  'Soul of Heaven and Earth', 'Talisman of Protection', 'Talisman of the Warrior', 'Talisman of the Magician', 'Talisman of Five Elements',
  'Fairy Soul', 'Shadow Soul', 'Falcon Soul', 'Golem Soul', 'Evil Soul Curse',
  "Odin's Power", 'Bunch of Shrimp', '_Geleira', 'Spell Enchanting',
  'March of Prontera', 'Serenade of Jawaii', 'Musical Interlude', 'Rhapsody of Mineworker', 'Geffenia Nocturne',
  'Intoxication', 'Bitter Cold', 'Pollen', 'Impalement', 'Gravitation', '_Meister_Quake',
]);

/**
 * Passive rows that no class tree grants, because they are not the character's own skill.
 * A homunculus has a tree of its own, and ROS has no homunculus any more than it has a pet
 * slot (see `ROS_CLOSED_SLOT_KEYS`). The row still belongs on the character — the Criação
 * panel reads its level off the build — and resolves to 0 here, which is what a tournament
 * build really has.
 */
export const ROS_UNGRANTED_PASSIVE_IDS: ReadonlySet<number> = new Set([
  8015, // Mudança de Planos (HVAN_INSTRUCT), the Vanilmirth's.
]);

export const isRosBuffAvailable = (name: string): boolean =>
  !ROS_UNAVAILABLE_BUFFS.has(name) && !ROS_BLOCKED_SKILL_IDS.has(SKILL_ID_BY_NAME[name]);

export class RosSkillAccess {
  /** Whether the tree decides anything: false until a point is spent. */
  readonly limited: boolean;

  constructor(
    private readonly classId: number,
    private readonly levels: RosSkillLevels,
    private readonly tree: RosClassTree | undefined,
  ) {
    this.limited = !!tree && !isRosTreeEmpty(levels);
  }

  /** Highest level this skill may be cast at. Infinity when nothing limits it. */
  castableLevel(name: string): number {
    const id = this.treeId(name);
    if (ROS_BLOCKED_SKILL_IDS.has(id)) return 0;
    if (!this.limited || id === undefined) return Infinity;
    if (this.tree!.byId.has(id)) return rosSkillLevel(this.tree!, this.levels, id);

    // A skill the Renegado does not learn is one it copied, at the copying skill's level.
    return this.classId === SHADOW_CHASER_ID ? this.copyLevel : Infinity;
  }

  /** Levels of an attack skill this build may cast, out of the ones the catalog lists. */
  attackLevels<T extends { value?: unknown }>(name: string, levels: T[]): T[] {
    const castable = this.castableLevel(name);
    return levels.filter(({ value }) => Number(String(value).split('==')[1]) <= castable);
  }

  /** Whether an `"<name>==<level>"` entry is castable, for a rotation or a saved choice. */
  allowsAttack(name: string, value: string): boolean {
    return (Number(value.split('==')[1]) || 1) <= this.castableLevel(name);
  }

  /** The options left to a buff row. Only "off" when the build cannot use the skill. */
  activeOptions(skill: ActiveSkillModel): SkillModel[] {
    if (UNAVAILABLE_ACTIVES.has(skill.name)) return skill.dropdown.filter((option) => !option.isUse);
    const id = this.treeId(skill.name);
    const castable = this.castableLevel(skill.name);
    if (castable === Infinity) return skill.dropdown;

    const maxLevel = this.tree?.byId.get(id)?.maxLevel ?? 10;
    const needed = (option: SkillModel): number => {
      if (CHOICE_IDS.has(id)) return 1;
      const level = option.skillLv ?? option.value;
      return LAST_LEVEL_IDS.has(id) || level > maxLevel ? maxLevel : level;
    };
    // A copied buff has no row in this tree, so only having copied something can be asked of it.
    const isCopied = !this.tree?.byId.has(id);

    return skill.dropdown.filter((option) => !option.isUse || (isCopied ? castable >= 1 : castable >= needed(option)));
  }

  /**
   * The value of a passive row. A learned passive is always on, so with a tree there is
   * nothing left to pick: the best option the learned level reaches.
   */
  passiveOptions(skill: ActiveSkillModel): SkillModel[] {
    const off = skill.dropdown.filter((option) => !option.isUse);
    const id = this.treeId(skill.name);
    if (ROS_BLOCKED_SKILL_IDS.has(id)) return off;
    if (!this.limited || id === undefined) return skill.dropdown;

    const learned = rosSkillLevel(this.tree!, this.levels, id);
    const reached = skill.dropdown
      .filter((option) => option.isUse && (option.skillLv ?? option.value) <= learned)
      .sort((a, b) => (b.skillLv ?? b.value) - (a.skillLv ?? a.value));

    return reached.length ? [reached[0]] : off;
  }

  private get copyLevel(): number {
    return Math.max(rosSkillLevel(this.tree!, this.levels, PLAGIARISM_ID), rosSkillLevel(this.tree!, this.levels, REPRODUCE_ID));
  }

  private treeId(name: string): number | undefined {
    const id = SKILL_ID_BY_NAME[name];
    return TREE_ALIASES[this.classId]?.[id] ?? id;
  }
}
