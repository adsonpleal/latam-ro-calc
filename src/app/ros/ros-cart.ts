import { EQUIPMENT_SLOTS } from '../app-config/equipment-slots';
import { ItemTypeId } from '../constants/item.const';
import type { ItemModel } from '../models/item.model';
import type { MainModel } from '../models/main.model';
import { SKILL_ID_BY_NAME } from '../skills';
import { ROS_CONVERTER_IDS, RosCatalog, rosSlotKeysFor } from './ros-data';
import { ROS_BUDGET, ROS_ORE, RosOre, rosOreFor, rosRefineCap } from './ros-rules';

/**
 * What a build costs in the tournament store. The build pays for itself: every piece, card,
 * ore, arrow and potion in it is on the bill without anybody adding it. `rosCart` holds only
 * what the build cannot show: spare gear, catalysts, and how many of each potion.
 *
 * Keys of `rosCart` are `"<item id>"`, or `"<item id>:<refine>"` for a spare piece that was
 * refined, so its ore is on the bill too.
 */

/** Most of one thing the cart takes. Not a rule of the tournament, just a sane field. */
export const ROS_MAX_QUANTITY = 999;

export interface RosCartLine {
  /** The `rosCart` key behind the line, or the item id when only the build asks for it. */
  key: string;
  id: number;
  /** Refine of a spare piece. The build's own refines are on the ore lines alone. */
  refine: number;
  quantity: number;
  /** How many of `quantity` the build itself holds, which the cart cannot take away. */
  fromBuild: number;
  unit: number;
  subtotal: number;
  limit?: number;
  /**
   * Whether `rosCart` holds the whole quantity. True for a potion: the one the build is using
   * is among the ones being bought. A spare piece of gear is one more piece.
   */
  stacks: boolean;
}

export interface RosCart {
  /** One entry per merchant with something on the bill, in the store's order. */
  shops: { shop: number; lines: RosCartLine[]; subtotal: number }[];
  ores: { id: number; quantity: number; unit: number; subtotal: number }[];
  total: number;
  budget: number;
  /** Negative when the build is over the budget. */
  left: number;
}

export const rosCartKey = (id: number, refine = 0): string => refine > 0 ? `${id}:${refine}` : String(id);

export function parseRosCartKey(key: string): { id: number; refine: number } | null {
  const match = /^(\d+)(?::(\d+))?$/.exec(key);
  return match ? { id: Number(match[1]), refine: Number(match[2] ?? 0) } : null;
}

const ORE_IDS: ReadonlySet<number> = new Set(Object.values(ROS_ORE).map((ore) => ore.id));

/** What `rosCart` has to hold for a line to read `quantity`. */
export const rosQuantityToStore = (line: RosCartLine, quantity: number): number =>
  quantity <= line.fromBuild ? 0 : line.stacks ? quantity : quantity - line.fromBuild;

const stacksInCart = (item: ItemModel | undefined): boolean =>
  !item || (rosSlotKeysFor(item).length === 0 && item.itemTypeId !== ItemTypeId.CARD);

/** Whether a store row can be added by hand. The ore is counted from the refines instead. */
export const isRosCartItem = (catalog: RosCatalog, id: number, classId: number): boolean =>
  catalog.row(id) !== undefined && catalog.sells(id, classId) && !ORE_IDS.has(id);

export const rosQuantityLimit = (catalog: RosCatalog, id: number): number => catalog.row(id)?.limit ?? ROS_MAX_QUANTITY;

type CartModel = Pick<MainModel, 'rosCart' | 'class'> & Partial<MainModel>;

/** Pieces the build wears, one entry per physical item: a mask over two slots is one mask. */
function wornPieces(model: CartModel, items: Record<number, ItemModel>): { id: number; refine: number }[] {
  const pieces: { id: number; refine: number }[] = [];
  const headGear = new Set<number>();
  for (const slot of EQUIPMENT_SLOTS) {
    const id = model[slot.key] as number;
    if (!id) continue;
    if (slot.headSlot && headGear.has(id)) continue;
    if (slot.headSlot) headGear.add(id);
    pieces.push({ id, refine: Math.min(Number(model[`${slot.key}Refine`]) || 0, rosRefineCap(items[id])) });
  }

  return pieces;
}

/** Store ids of everything the build drinks, shoots, burns or endows with. One of each. */
function usedSupplies(model: CartModel, catalog: RosCatalog): Set<number> {
  const runes = Object.entries(model.activeSkillMap ?? {}).filter(([, value]) => value).map(([name]) => SKILL_ID_BY_NAME[name]);
  const ids = [
    ...(model.consumables ?? []), ...(model.consumables2 ?? []), ...(model.aspdPotions ?? []), model.aspdPotion,
    model.ammo, ROS_CONVERTER_IDS[model.propertyAtk ?? ''], ...runes,
  ];

  return new Set(ids.map((id) => catalog.sourceOf(id)?.id).filter((id): id is number => id !== undefined));
}

export function computeRosCart(model: CartModel, items: Record<number, ItemModel>, catalog: RosCatalog): RosCart {
  const lines = new Map<string, RosCartLine>();
  const ores = new Map<RosOre, number>();
  const line = (id: number, refine = 0): RosCartLine | undefined => {
    const row = catalog.row(id);
    if (!row) return undefined;
    const key = rosCartKey(id, refine);
    if (!lines.has(key)) lines.set(key, { key, id, refine, quantity: 0, fromBuild: 0, unit: row.price, subtotal: 0, limit: row.limit, stacks: stacksInCart(items[id]) });
    return lines.get(key);
  };
  const addOre = (id: number, refine: number, pieces = 1) => {
    if (refine <= 0 || !items[id]) return;
    const ore = rosOreFor(items[id]);
    ores.set(ore, (ores.get(ore) ?? 0) + refine * pieces);
  };
  const addWorn = (id: number) => {
    const worn = line(id);
    if (worn) worn.quantity = worn.fromBuild += 1;
  };

  for (const { id, refine } of wornPieces(model, items)) {
    addWorn(id);
    addOre(id, refine);
  }
  for (const slot of EQUIPMENT_SLOTS) {
    if (!model[slot.key]) continue;
    for (const field of slot.cardFields) if (model[field]) addWorn(model[field] as number);
  }
  for (const id of usedSupplies(model, catalog)) addWorn(id);

  for (const [key, wanted] of Object.entries(model.rosCart ?? {})) {
    const { id, refine } = parseRosCartKey(key) ?? { id: 0, refine: 0 };
    const manual = line(id, refine);
    if (!manual || !(wanted > 0)) continue;
    manual.quantity = manual.stacks ? Math.max(manual.fromBuild, wanted) : manual.fromBuild + wanted;
    addOre(id, refine, wanted);
  }

  const shops = new Map<number, RosCartLine[]>();
  for (const entry of lines.values()) {
    entry.subtotal = entry.unit * entry.quantity;
    const { shop } = catalog.row(entry.id)!;
    shops.set(shop, [...(shops.get(shop) ?? []), entry]);
  }
  const shopGroups = [...shops].sort(([a], [b]) => a - b)
    .map(([shop, shopLines]) => ({ shop, lines: shopLines, subtotal: shopLines.reduce((sum, entry) => sum + entry.subtotal, 0) }));
  const oreLines = Object.values(ROS_ORE).filter((ore) => ores.has(ore))
    .map((ore) => ({ id: ore.id, quantity: ores.get(ore)!, unit: ore.price, subtotal: ores.get(ore)! * ore.price }));
  const total = [...shopGroups, ...oreLines].reduce((sum, { subtotal }) => sum + subtotal, 0);

  return { shops: shopGroups, ores: oreLines, total, budget: ROS_BUDGET, left: ROS_BUDGET - total };
}

/** `rosCart` with one quantity changed, held to the purchase limit. 0 takes the line out. */
export function setRosCartQuantity(cart: Record<string, number>, key: string, quantity: number, catalog: RosCatalog): Record<string, number> {
  const { [key]: _old, ...rest } = cart ?? {};
  const id = parseRosCartKey(key)?.id;
  const next = Math.max(0, Math.min(Math.floor(quantity) || 0, id ? rosQuantityLimit(catalog, id) : 0));

  return next > 0 ? { ...rest, [key]: next } : rest;
}

/** A cart that came from anywhere, held to what this class can buy and in what numbers. */
export function legalRosCart(raw: unknown, classId: number, items: Record<number, ItemModel>, catalog: RosCatalog): Record<string, number> {
  let cart: Record<string, number> = {};
  for (const [key, quantity] of Object.entries((raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>)) {
    const parsed = parseRosCartKey(key);
    if (!parsed || !isRosCartItem(catalog, parsed.id, classId)) continue;
    const refine = Math.min(parsed.refine, rosRefineCap(items[parsed.id]));
    cart = setRosCartQuantity(cart, rosCartKey(parsed.id, refine), Number(quantity), catalog);
  }

  return cart;
}
