import { EQUIPMENT_SLOTS } from '../app-config/equipment-slots';
import { JobBuffs } from '../constants/job-buffs';
import { DEFAULT_PET_LOYALTY } from '../constants/pet-loyalty';
import { TRAIT_KEYS } from '../constants/trait-keys';
import { applyClassSwitch, findClassSwitchLosses } from '../core/class-switch';
import { defaultAtkSkill, findRotationSkill, isBasicAttack } from '../core/rotation';
import type { ActiveSkillModel, AtkSkillModel, CharacterBase, SkillModel } from '../jobs/_character-base.abstract';
import type { ItemModel } from '../models/item.model';
import { createMainModel } from '../utils/create-main-model';
import type { MainModel } from '../models/main.model';
import { legalRosCart } from './ros-cart';
import { RosCatalog, rosCardFits, rosSlotKeysFor } from './ros-data';
import { isRosClass, ROS_DEFAULT_CLASS_ID, ROS_JOB_LEVEL, ROS_LEVEL, rosRefineCap } from './ros-rules';
import { isRosBuffAvailable, RosSkillAccess } from './ros-skill-access';
import { legalRosTree, RosClassTree } from './ros-skill-tree';

/**
 * The one gate every ROS build goes through before anything reads it: the autosave, a named
 * save, a share link, a switch of class, the MCP server. Whatever the rules do not allow is
 * taken out, so an edited link can carry nothing the tournament would not.
 */

export interface RosBuildContext {
  /** Already under ROS rules: `RosCatalog.itemsFor`. */
  items: Record<number, ItemModel>;
  catalog: RosCatalog;
  /** A fresh instance of a class, by id. The gate may have to change the class. */
  characterOf: (classId: number) => CharacterBase;
  /** The class tree. May be left out for a build with no points spent, which is most of them. */
  treeOf: (classId: number) => RosClassTree | undefined;
}

/** Empty the card, grade, enchant and refine fields the rules or the piece have no room for. */
function legalizeSlots(model: MainModel, { items, catalog }: RosBuildContext): void {
  for (const slot of EQUIPMENT_SLOTS) {
    const item = items[model[slot.key] as number];
    const fits = !!item && catalog.sells(item.id, model.class) && rosSlotKeysFor(item).includes(slot.key);
    if (!fits) model[slot.key] = undefined;
    const worn = fits ? item : undefined;

    const refineKey = `${slot.key}Refine`;
    if (refineKey in model) {
      const refine = Math.max(0, Math.min(Math.floor(Number(model[refineKey])) || 0, rosRefineCap(worn)));
      model[refineKey] = refine || undefined;
    }
    if (`${slot.key}Grade` in model) model[`${slot.key}Grade`] = undefined;
    for (const field of slot.enchantFields) if (field) model[field] = undefined;
    for (const sub of slot.subItemSlots ?? []) model[sub.key] = undefined;
    slot.cardFields.forEach((field, index) => {
      const card = items[model[field] as number];
      const isAllowed = index < (worn?.slots ?? 0) && rosCardFits(card, slot.key) && catalog.sells(card.id, model.class);
      if (!isAllowed) model[field] = undefined;
    });
  }
}

/** The gear half of the gate, on its own because the compared build is gear and nothing else. */
export function legalRosGear(model: MainModel, context: RosBuildContext): MainModel {
  const { items, catalog } = context;
  const character = context.characterOf(model.class);
  const next = applyClassSwitch(model, findClassSwitchLosses({ model, items, nextClass: character }), character);

  legalizeSlots(next, context);
  next.rawOptionTxts = [];
  next.customAttachments = {};
  next.petLoyalty = DEFAULT_PET_LOYALTY;
  if (next.ammo && !catalog.sells(next.ammo, next.class)) next.ammo = undefined;
  if (!catalog.allowsEndow(next.propertyAtk)) next.propertyAtk = undefined;

  return next;
}

/**
 * The compared build under the same rules. It holds only the fields being compared, so only
 * those come back: a slot that was never compared must not turn up as "nothing worn".
 */
export function legalRosComparison(compare: Record<string, unknown>, classId: number, context: RosBuildContext): Record<string, unknown> {
  const legal: Record<string, unknown> = {
    ...legalRosGear({ ...createMainModel(), ...compare, class: classId } as MainModel, context),
    level: ROS_LEVEL,
    jobLevel: ROS_JOB_LEVEL,
    ...Object.fromEntries(TRAIT_KEYS.map((key) => [key, 0])),
  };
  return Object.fromEntries(Object.keys(compare).map((key) => [key, legal[key]]));
}

/** Keep, of a `name → value` map, only the values the row still offers, or the next one down. */
function legalValues(map: Record<string, number> | undefined, rows: readonly ActiveSkillModel[], options: (row: ActiveSkillModel) => SkillModel[]): Record<string, number> {
  const next: Record<string, number> = {};
  for (const row of rows) {
    const offered = options(row);
    const value = map?.[row.name] ?? 0;
    const legal = offered.find((option) => option.value === value)
      // A level the tree no longer reaches goes down to the one it does.
      ?? offered.filter((option) => option.isUse && option.value < value).sort((a, b) => b.value - a.value)[0];
    if (legal) next[row.name] = legal.value;
  }

  return next;
}

/** The attack skills this build may cast, each with the levels its tree reaches. */
export function rosCastableSkills(character: CharacterBase, access: RosSkillAccess): AtkSkillModel[] {
  return character.getAtkSkills().flatMap((skill) => {
    if (!access.limited) return [skill];
    const levelList = access.attackLevels(skill.name, skill.levelList ?? []);
    if (skill.levelList?.length ? !levelList.length : !access.allowsAttack(skill.name, skill.value)) return [];
    if (!skill.levelList?.length || access.allowsAttack(skill.name, skill.value)) return [{ ...skill, levelList: skill.levelList && levelList }];

    // The entry's own value is its last level, and the picker offers that one first.
    return [{ ...skill, value: levelList.at(-1)!.value, levelList, values: undefined }];
  });
}

/**
 * Hold the skill half of a build to its tree: the levels of its passives, what is left of
 * its buffs and attacks. Called on load, and again on every change of the tree.
 */
export function legalizeRosSkills(model: MainModel, character: CharacterBase, access: RosSkillAccess): void {
  model.skillBuffMap = Object.fromEntries(Object.entries(model.skillBuffMap ?? {})
    .filter(([name]) => isRosBuffAvailable(name) && JobBuffs.some((buff) => buff.name === name)));
  model.activeSkillMap = legalValues(model.activeSkillMap, character.activeSkills, (row) => access.activeOptions(row));
  model.passiveSkillMap = legalValues(model.passiveSkillMap, character.passiveSkills, (row) => access.passiveOptions(row));
  if (access.limited) {
    for (const row of character.passiveSkills) {
      const [option, ...others] = access.passiveOptions(row);
      if (option && !others.length) model.passiveSkillMap[row.name] = option.value;
    }
  }
  // The positional lists predate the maps and are rebuilt from them by whoever loads the build.
  model.skillBuffs = [];
  model.activeSkills = [];
  model.passiveSkills = [];

  const castable = rosCastableSkills(character, access);
  /** The attack itself, at the highest level the tree reaches when it asks for more. */
  const legalAttack = (value: string | undefined): string | undefined => {
    if (!value || isBasicAttack(value) || findRotationSkill(castable, value)) return value;
    const rows = castable.filter(({ name }) => name === value.split('==')[0]);
    return rows.length === 1 ? rows[0].levelList?.at(-1)?.value : undefined;
  };
  const keep = (rotation: string[] = [], stacks: number[] = []) => {
    const kept = rotation.map((value, index) => ({ value: legalAttack(value), stack: stacks[index] })).filter(({ value }) => !!value);
    return { rotation: kept.map(({ value }) => value), stacks: stacks.length ? kept.map(({ stack }) => stack) : [] };
  };
  model.selectedAtkSkill = legalAttack(model.selectedAtkSkill) || defaultAtkSkill(castable);
  const live = keep(model.rotation, model.rotationStacks);
  model.rotation = live.rotation;
  model.rotationStacks = live.stacks;
  model.rotationTabs = (model.rotationTabs ?? []).map((tab) => keep(tab.rotation, tab.stacks));
}

/**
 * `model` as the tournament allows it. Always a new object; the one handed in is untouched.
 * A build of a class outside the thirteen keeps its supplies and loses the rest, on the
 * Cavaleiro Rúnico.
 */
export function normalizeRosBuild(source: MainModel, context: RosBuildContext): MainModel {
  const { items, catalog } = context;
  const classId = isRosClass(source.class) ? source.class : ROS_DEFAULT_CLASS_ID;
  const model = legalRosGear({ ...source, class: classId }, context);

  model.rosMode = 1;
  model.level = ROS_LEVEL;
  model.jobLevel = ROS_JOB_LEVEL;
  model.skillFormulaVersion = 'current';
  for (const key of TRAIT_KEYS) model[key] = 0;

  const sold = (ids: number[] | undefined): number[] => (ids ?? []).filter((id) => catalog.sells(id, classId));
  model.consumables = sold(model.consumables);
  model.consumables2 = sold(model.consumables2);
  model.aspdPotions = sold(model.aspdPotions);
  if (!catalog.sells(model.aspdPotion, classId)) model.aspdPotion = undefined;
  model.rosCart = legalRosCart(model.rosCart, classId, items, catalog);

  const tree = context.treeOf(classId);
  model.rosSkillTree = tree ? legalRosTree(tree, model.rosSkillTree) : {};
  const character = context.characterOf(classId).setRosMode(true);
  legalizeRosSkills(model, character, new RosSkillAccess(classId, model.rosSkillTree, tree));

  return model;
}
