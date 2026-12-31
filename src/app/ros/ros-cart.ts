import { EQUIPMENT_SLOTS } from '../app-config/equipment-slots';
import type { ItemModel } from '../models/item.model';
import type { MainModel } from '../models/main.model';
import { SKILL_ID_BY_NAME } from '../skills';
import { ROS_CONVERTER_IDS, RosCatalog, rosSuppliesShop } from './ros-data';
import { ROS_BUDGET, ROS_ORE, RosOre, rosOreFor, rosRefineCap } from './ros-rules';

/**
 * What a build costs in the tournament store. The build pays for itself: every piece, card,
 * ore, arrow and potion in it is on the bill without anybody adding it. `rosCart` holds only
 * what the build cannot show, by item id: catalysts, and how many of each supply. Gear and
 * cards are never in it. A second one is of no use to a character that cannot trade.
 */

/** Most of one thing the cart takes. Not a rule of the tournament, just a sane field. */
export const ROS_MAX_QUANTITY = 999;

export interface RosCartLine {
  id: number;
  quantity: number;
  /** How many of `quantity` the build itself holds, which the cart cannot take away. */
  fromBuild: number;
  unit: number;
  subtotal: number;
  limit?: number;
  /** Whether the player says how many. The equipment pickers decide it for gear and cards. */
  adjustable: boolean;
}

export interface RosCart {
  /** One entry per merchant with something on the bill, in the store's order. */
  shops: { shop: number; lines: RosCartLine[]; subtotal: number }[];
  /** What the refines take, `fromBuild`, and any bought on top. */
  ores: RosCartLine[];
  total: number;
  budget: number;
  /** Negative when the build is over the budget. */
  left: number;
}

const ORE_IDS: ReadonlySet<number> = new Set(Object.values(ROS_ORE).map((ore) => ore.id));

/** Whether a store row can be added by hand: everything but the gear and the cards. */
export function isRosCartItem(catalog: RosCatalog, id: number, classId: number): boolean {
  const row = catalog.row(id);
  return !!row && rosSuppliesShop(row.shop) && catalog.sells(id, classId);
}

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
  const lines = new Map<number, RosCartLine>();
  const ores = new Map<RosOre, number>();
  const line = (id: number): RosCartLine | undefined => {
    const row = catalog.row(id);
    if (!row) return undefined;
    if (!lines.has(id)) lines.set(id, { id, quantity: 0, fromBuild: 0, unit: row.price, subtotal: 0, limit: row.limit, adjustable: rosSuppliesShop(row.shop) });
    return lines.get(id);
  };
  const addOre = (id: number, refine: number) => {
    if (refine <= 0 || !items[id]) return;
    const ore = rosOreFor(items[id]);
    ores.set(ore, (ores.get(ore) ?? 0) + refine);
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

  for (const [id, wanted] of Object.entries(model.rosCart ?? {})) {
    const manual = !ORE_IDS.has(Number(id)) && isRosCartItem(catalog, Number(id), model.class) ? line(Number(id)) : undefined;
    // The one the build is using is among the ones being bought.
    if (manual) manual.quantity = Math.max(manual.fromBuild, wanted);
  }

  const shops = new Map<number, RosCartLine[]>();
  for (const entry of lines.values()) {
    entry.subtotal = entry.unit * entry.quantity;
    const { shop } = catalog.row(entry.id)!;
    shops.set(shop, [...(shops.get(shop) ?? []), entry]);
  }
  const shopGroups = [...shops].sort(([a], [b]) => a - b)
    .map(([shop, shopLines]) => ({ shop, lines: shopLines, subtotal: shopLines.reduce((sum, entry) => sum + entry.subtotal, 0) }));
  const oreLines = Object.values(ROS_ORE).map((ore): RosCartLine => {
    const fromBuild = ores.get(ore) ?? 0;
    const quantity = Math.max(fromBuild, model.rosCart?.[ore.id] ?? 0);
    return { id: ore.id, quantity, fromBuild, unit: ore.price, subtotal: quantity * ore.price, adjustable: true };
  }).filter(({ quantity }) => quantity > 0);
  const total = [...shopGroups, ...oreLines].reduce((sum, { subtotal }) => sum + subtotal, 0);

  return { shops: shopGroups, ores: oreLines, total, budget: ROS_BUDGET, left: ROS_BUDGET - total };
}

/** `rosCart` with one quantity changed, held to the purchase limit. 0 takes the line out. */
export function setRosCartQuantity(cart: Record<number, number>, id: number, quantity: number, catalog: RosCatalog): Record<number, number> {
  const { [id]: _old, ...rest } = cart ?? {};
  const next = Math.max(0, Math.min(Math.floor(quantity) || 0, rosQuantityLimit(catalog, id)));

  return next > 0 ? { ...rest, [id]: next } : rest;
}

/** A cart that came from anywhere, held to what this class can buy and in what numbers. */
export function legalRosCart(raw: unknown, classId: number, catalog: RosCatalog): Record<number, number> {
  let cart: Record<number, number> = {};
  for (const [id, quantity] of Object.entries((raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>)) {
    if (isRosCartItem(catalog, Number(id), classId)) cart = setRosCartQuantity(cart, Number(id), Number(quantity), catalog);
  }

  return cart;
}
