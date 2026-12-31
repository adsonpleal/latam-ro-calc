/**
 * What the game would refuse about a build, in the words an agent can act on.
 *
 * The engine happily prices anything: a head card in a weapon, stats nobody could pay for,
 * a +500% roll. None of that is an error for the calculator (a replay or an old link may
 * carry odd values), so these come back as warnings next to the number. Only what makes the
 * number meaningless, such as an attack skill that does not exist, is refused outright, and
 * that happens in `resolveBuild`.
 *
 * Every rule reads the table the app's own pickers read, so a build made in the app is clean.
 */
import { EQUIPMENT_SLOTS, EquipmentSlotDescriptor } from 'src/app/app-config/equipment-slots';
import { isEquipmentEnchant } from 'src/app/constants/enchant_item/equipment_enchants';
import { MAIN_STAT_KEYS, TRAIT_KEYS } from 'src/app/constants/trait-keys';
import { BaseStateCalculator } from 'src/app/core/base-state-calculator';
import { findClassSwitchLosses } from 'src/app/core/class-switch';
import { isCustomItem } from 'src/app/core/custom-items';
import { deriveSlot, SlotDerivation } from 'src/app/core/equipment-slot-derivation';
import { itemAllowsShield } from 'src/app/domain/weapon';
import { ItemModel } from 'src/app/models/item.model';
import { createNumberDropdownList, ExtraOptionMap } from 'src/app/utils';
import { getHeadGearSlots } from 'src/app/utils/head-gear-slots';
import { Dataset } from '../data/dataset';
import { classifyItem, SlotTag } from '../data/slot-classifier';
import { ITEM_ID_KEYS, ResolvedBuild } from './build-input';
import { rosProblems } from './ros-report';
import { rosRefineCap } from 'src/app/ros/ros-rules';

export const MAX_REFINE = 18;
export const MAX_SHADOW_REFINE = 10;
const MAX_BASE_STAT = 130;
const MAX_TRAIT = 100;

const REFINE_LIST = createNumberDropdownList({ from: 0, to: MAX_REFINE });
const SHADOW_REFINE_LIST = createNumberDropdownList({ from: 0, to: MAX_SHADOW_REFINE });

/** Which items a model field takes: its own tag for a slot, the card family for a socket. */
const CARD_TAG: Record<string, SlotTag> = {
  weapon: 'weaponCard', leftWeapon: 'weaponCard', shield: 'shieldCard', armor: 'armorCard', garment: 'garmentCard',
  boot: 'bootCard', accLeft: 'accCard', accRight: 'accCard', headUpper: 'headCard', headMiddle: 'headCard', headLower: 'headCard',
};

export interface FieldInfo {
  descriptor?: EquipmentSlotDescriptor;
  kind: 'item' | 'card' | 'enchant';
  /** Socket or enchant position, counted from 0. */
  index: number;
  tag?: SlotTag;
}

/** Every item-holding model field, resolved once to the slot it belongs to. */
export const FIELD_INFO: ReadonlyMap<string, FieldInfo> = (() => {
  const out = new Map<string, FieldInfo>();
  for (const key of ITEM_ID_KEYS) out.set(key, { kind: 'item', index: 0, tag: key as SlotTag });
  for (const descriptor of EQUIPMENT_SLOTS) {
    out.set(descriptor.key, { descriptor, kind: 'item', index: 0, tag: descriptor.key as SlotTag });
    descriptor.cardFields.forEach((field, index) => out.set(field, { descriptor, kind: 'card', index, tag: CARD_TAG[descriptor.key] }));
    descriptor.enchantFields.forEach((field, index) => field && out.set(field, { descriptor, kind: 'enchant', index }));
  }
  return out;
})();

const enchantMaps = new WeakMap<object, Map<string, ItemModel>>();
const enchantMap = (items: Record<number, ItemModel>): Map<string, ItemModel> => {
  let map = enchantMaps.get(items);
  if (!map) enchantMaps.set(items, (map = new Map(Object.values(items).filter(isEquipmentEnchant).map((i) => [i.aegisName, i]))));
  return map;
};

/** What the app offers for `item` in this slot: sockets, enchants by position, refine, grade, rolls. */
export function offerOf(descriptor: EquipmentSlotDescriptor, item: ItemModel, dataset: Dataset, ros = false): SlotDerivation {
  const offer = deriveSlot({ descriptor, item, mapEnchant: enchantMap(dataset.items), refineList: REFINE_LIST, shadowRefineList: SHADOW_REFINE_LIST });
  if (!ros) return offer;
  // The tournament has cards and a safe refine, and nothing else to put on a piece.
  const cap = rosRefineCap(item);
  return { ...offer, refineList: offer.refineList.filter(({ value }) => Number(value) <= cap), gradeList: [], enchantLists: [], optionSlots: 0 };
}

// ─── Points ──────────────────────────────────────────────────────────────────

export interface PointCount {
  total: number;
  used: number;
  left: number;
}

const count = (total: number, used: number): PointCount => ({ total, used, left: total - used });

/** Stat and trait points the level gives, and what the build spends. */
export function pointBudget(rb: ResolvedBuild): { statPoints: PointCount; traitPoints?: PointCount } {
  const { model, char } = rb;
  const traits = TRAIT_KEYS.map((k) => Number(model[k]) || 0);
  const summary = new BaseStateCalculator()
    .setClass(char)
    .setLevel(model.level)
    // A value past 130 costs nothing in the table, so it is charged as 130 and reported apart.
    .setMainStatusLevels(MAIN_STAT_KEYS.map((k) => Math.min(MAX_BASE_STAT, Number(model[k]) || 1)))
    .setTraitStatusLevels(traits)
    .calculate().summary;
  return {
    statPoints: count(summary.totalPoint, summary.usedPoint),
    ...(summary.totalTraitPoint || traits.some(Boolean) ? { traitPoints: count(summary.totalTraitPoint, summary.usedTraitPoint) } : {}),
  };
}

// ─── Rolls ───────────────────────────────────────────────────────────────────

/** Highest value the app's picker reaches per roll key; values in between are all real rolls. */
const ROLL_MAX: ReadonlyMap<string, number> = (() => {
  const out = new Map<string, number>();
  for (const option of ExtraOptionMap.keys()) {
    const [, key, value] = option.match(/^(.+):(-?\d+)$/) ?? [];
    if (key) out.set(key, Math.max(out.get(key) ?? 0, Math.abs(Number(value))));
  }
  return out;
})();

const rollProblem = (text: string): string | undefined => {
  const [, key, value] = String(text).match(/^(.+):(-?\d+)$/) ?? [];
  if (!key) return `"${text}" não está no formato "chave:valor" e foi ignorado`;
  const max = ROLL_MAX.get(key);
  if (max === undefined) return `a chave "${key}" não é um bônus aleatório conhecido (${text})`;
  return Math.abs(Number(value)) > max ? `${text} passa do máximo do simulador para essa chave (${max})` : undefined;
};

/** `rawOptionTxts` index → the slot that rolls it, and which of its rolls it is. */
const OPTION_OWNER = new Map(EQUIPMENT_SLOTS.flatMap((d) => d.optionIndexes.map((n, i) => [n as number, { descriptor: d, index: i }] as const)));

// ─── The build ───────────────────────────────────────────────────────────────

/** Everything the game would refuse, one sentence each. Empty means the build can be worn. */
export function buildProblems(rb: ResolvedBuild, dataset: Dataset): string[] {
  const { model, items, char } = rb;
  const out: string[] = [];
  const nameOf = (id: number) => items[id]?.name ?? `#${id}`;

  const { statPoints, traitPoints } = pointBudget(rb);
  if (statPoints.left < 0) out.push(`Pontos de atributo: a build gasta ${statPoints.used} e o nível ${model.level} dá ${statPoints.total} (${-statPoints.left} a mais).`);
  if (traitPoints && traitPoints.left < 0) out.push(`Pontos de talento: a build gasta ${traitPoints.used} e o nível ${model.level} dá ${traitPoints.total} (${-traitPoints.left} a mais).`);
  for (const k of MAIN_STAT_KEYS) if (Number(model[k]) > MAX_BASE_STAT) out.push(`${k} ${model[k]}: o máximo alocável é ${MAX_BASE_STAT}.`);
  for (const k of TRAIT_KEYS) if (Number(model[k]) > MAX_TRAIT) out.push(`${k} ${model[k]}: o máximo alocável é ${MAX_TRAIT}.`);

  for (const loss of findClassSwitchLosses({ model, items, nextClass: char })) {
    out.push(loss.reason === 'offHand' ? `${loss.key}: a classe não usa arma na mão esquerda.` : `${loss.key}: ${loss.itemName} não pode ser usado por esta classe.`);
  }

  for (const key of ITEM_ID_KEYS) {
    const id = Number(model[key]) || 0;
    const item = items[id];
    const info = FIELD_INFO.get(key);
    if (!item || !info || isCustomItem(item)) continue;

    if (item.preRelease || !item.presentInLatam) out.push(`${key}: ${item.name} ainda não existe no LATAM.`);
    if (Number(item.requiredLevel) > model.level) out.push(`${key}: ${item.name} exige nível ${item.requiredLevel} e a build está no ${model.level}.`);

    const tags = classifyItem(item);
    if (info.kind === 'enchant') continue; // judged with its piece, below
    if (info.tag && !tags.includes(info.tag)) out.push(`${key}: ${item.name} não encaixa nesse campo${tags.length ? ` (é de ${tags.join(', ')})` : ''}.`);
  }

  for (const descriptor of EQUIPMENT_SLOTS) {
    const { key } = descriptor;
    const item = items[model[key]];
    const cards = descriptor.cardFields.filter((f) => model[f]);
    const enchants = descriptor.enchantFields.filter((f): f is NonNullable<typeof f> => !!f && !!model[f]);
    const refine = Number(model[`${key}Refine`]) || 0;
    if (!item) {
      if (cards.length || enchants.length) out.push(`${key}: há cartas ou encantes sem um equipamento no slot.`);
      continue;
    }
    if (isCustomItem(item)) continue;

    const offer = offerOf(descriptor, item, dataset, !!model.rosMode);
    const maxRefine = Number(offer.refineList.at(-1)?.value ?? 0);
    if (refine > maxRefine) out.push(`${key}Refine: ${item.name} vai até +${maxRefine} e a build usa +${refine}.`);
    if (model[`${key}Grade`] && !offer.gradeList.some((g) => g.value === model[`${key}Grade`])) out.push(`${key}Grade: ${item.name} não aceita o grau ${model[`${key}Grade`]}.`);
    descriptor.cardFields.forEach((field, i) => {
      if (model[field] && i >= offer.cardSlots) out.push(`${field}: ${item.name} tem ${offer.cardSlots} encaixe(s), ${nameOf(model[field])} não cabe.`);
    });
    descriptor.enchantFields.forEach((field, i) => {
      if (!field || !model[field]) return;
      if (!offer.enchantLists[i]?.some((o) => o.value === model[field])) {
        out.push(`${field}: ${nameOf(model[field])} não está entre os encantes que o simulador conhece para ${item.name} nessa posição. Veja item_options.`);
      }
    });
  }

  if (model.shield && model.weapon && items[model.weapon] && !itemAllowsShield(items[model.weapon])) out.push(`shield: ${nameOf(model.weapon)} é de duas mãos e não permite escudo.`);
  for (const prefix of ['head', 'costume']) {
    const family = ['Upper', 'Middle', 'Lower'].map((s) => `${prefix}${s}`);
    for (const slot of family) {
      const item = items[model[slot]];
      if (!item || isCustomItem(item)) continue;
      for (const other of getHeadGearSlots(item) as string[]) if (other !== slot && model[other]) out.push(`${slot}: ${item.name} também ocupa ${other}, que está com ${nameOf(model[other])}.`);
    }
  }

  (model.rawOptionTxts as (string | null | undefined)[]).forEach((text, n) => {
    if (!text) return;
    const owner = OPTION_OWNER.get(n);
    const item = owner && items[model[owner.descriptor.key]];
    if (owner && !item) out.push(`options[${n}]: bônus aleatório de ${owner.descriptor.key} sem equipamento no slot.`);
    const problem = rollProblem(text);
    if (problem) out.push(`options[${n}]: ${problem}.`);
  });

  return [...new Set([...out, ...rosProblems(rb, dataset)])];
}
