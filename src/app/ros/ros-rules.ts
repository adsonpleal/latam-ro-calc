import { ItemTypeId } from '../constants/item.const';
import type { ItemModel } from '../models/item.model';

/**
 * The fixed rules of RO Stars (ROS), the LATAM tournament: what everybody plays with,
 * whatever they buy. Sources and the assumptions behind them are in docs/ros-mode.md.
 *
 * This file is part of the startup bundle, so it holds only what the app has to know
 * before it knows the mode. Everything with weight to it (the store, the cart, the tree)
 * is reached through `ros-runtime.ts`.
 *
 * Framework-free: no React, no DOM.
 */

export const ROS_LEVEL = 170;
export const ROS_JOB_LEVEL = 60;
export const ROS_BUDGET = 20_000_000;

/** The thirteen classes, by the app's own class id, in the order the tree data lists them. */
export const ROS_CLASS_IDS = [12, 11, 6, 8, 2, 21, 22, 7, 13, 10, 9, 5, 4] as const;
/** Rune Knight: where a class outside the thirteen lands on its first visit. */
export const ROS_DEFAULT_CLASS_ID = 12;

export const isRosClass = (classId: number): boolean => (ROS_CLASS_IDS as readonly number[]).includes(classId);

/** The transcendent and the fourth class of each of the thirteen, which play as it in ROS. */
const CLASS_LINES: Record<number, readonly number[]> = {
  12: [4008, 4252], 11: [4015, 4258], 6: [4010, 4255], 8: [4017, 4261], 2: [4012, 4257], 21: [4020, 4263], 22: [4021, 4264],
  7: [4009, 4256], 13: [4016, 4262], 10: [4011, 4253], 9: [4019, 4259], 5: [4013, 4254], 4: [4018, 4260],
};

/** The tournament class of a class line. A line that is not in it starts as a Rune Knight. */
export function rosClassOf(classId: number): number {
  if (isRosClass(classId)) return classId;
  const line = Object.entries(CLASS_LINES).find(([, ids]) => ids.includes(classId));
  return line ? Number(line[0]) : ROS_DEFAULT_CLASS_ID;
}

/** The ores the refiner takes, one per +1 and with no fee on top. Prices are the store's. */
export const ROS_ORE = {
  fracon: { id: 1010, price: 200 },
  emveretarcon: { id: 1011, price: 1_000 },
  oridecon: { id: 984, price: 5_000 },
  elunium: { id: 985, price: 5_000 },
} as const;
export type RosOre = (typeof ROS_ORE)[keyof typeof ROS_ORE];

/** Highest refine that never fails, by weapon level. */
const WEAPON_REFINE_CAP: Record<number, number> = { 1: 7, 2: 6, 3: 5, 4: 4 };
const ARMOR_REFINE_CAP = 4;

/** Pieces the store sells that the refiner turns away: Chapéu de Dighi-titica and Lança-Chamas. */
const NOT_REFINABLE = new Set([18959, 2139]);

/** Sub types the refiner takes besides weapons: body armor, shield, garment, footgear. */
const REFINABLE_ARMOR_SUB_TYPES = new Set([513, 514, 515, 516]);
const HEAD_GEAR_SUB_TYPE = 512;

/** How far this piece refines in ROS. 0 is "it does not", which hides the refine picker. */
export function rosRefineCap(item: Partial<ItemModel> | undefined): number {
  if (!item || NOT_REFINABLE.has(item.id)) return 0;
  if (item.itemTypeId === ItemTypeId.WEAPON) return WEAPON_REFINE_CAP[Number(item.itemLevel)] ?? 0;
  if (item.itemTypeId !== ItemTypeId.ARMOR) return 0;
  if (item.itemSubTypeId === HEAD_GEAR_SUB_TYPE) return isUpperHeadGear(item) ? ARMOR_REFINE_CAP : 0;
  return REFINABLE_ARMOR_SUB_TYPES.has(item.itemSubTypeId) ? ARMOR_REFINE_CAP : 0;
}

/** A mask or a mouth piece never refines; a piece that also covers the top does. */
function isUpperHeadGear(item: Partial<ItemModel>): boolean {
  const { location, locations } = item as { location?: string | null; locations?: string[] };
  if (locations?.length) return locations.includes('Upper');
  return !location || location === 'Upper';
}

/** The ore one +1 of this piece costs. */
export function rosOreFor(item: Partial<ItemModel>): RosOre {
  if (item.itemTypeId !== ItemTypeId.WEAPON) return ROS_ORE.elunium;
  const level = Number(item.itemLevel);
  if (level === 1) return ROS_ORE.fracon;
  return level === 2 ? ROS_ORE.emveretarcon : ROS_ORE.oridecon;
}

/** Skills nobody may use in ROS, by client id. They can still be learned: some are prerequisites. */
export const ROS_BLOCKED_SKILL_IDS: ReadonlySet<number> = new Set([
  5014, // Maximizar Poder (ALL_FULL_THROTTLE). Not BS_MAXIMIZE, which is "Amplificar Poder" and stays.
  8015, // Mudança de Planos (HVAN_INSTRUCT): the Vanilmirth's own, and ROS has no homunculus.
  26, 27, 54, 150, 41, 477, 244, 243, 247, 2494, 2482, 290, 2462, 219, 2300, 2299, 2293, 2296, 2425,
]);

/** Equipment slots that can never hold anything: the store has nothing for them. */
export const ROS_CLOSED_SLOT_KEYS: ReadonlySet<string> = new Set([
  'pet',
  'shadowWeapon', 'shadowArmor', 'shadowShield', 'shadowBoot', 'shadowEarring', 'shadowPendant',
  'costumeUpper', 'costumeMiddle', 'costumeLower', 'costumeGarment',
]);
