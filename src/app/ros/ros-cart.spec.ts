import { describe, expect, it } from 'vitest';
import type { MainModel } from '../models/main.model';
import { rosBuild, rosContext } from './__tests__/ros-fixture';
import { computeRosCart, isRosCartItem, legalRosCart, rosCartKey, rosQuantityToStore, setRosCartQuantity } from './ros-cart';
import { rosCardFits, rosSlotKeysFor } from './ros-data';
import { ROS_BUDGET } from './ros-rules';

const { items, catalog } = rosContext;
const cartOf = (overrides: Partial<MainModel>) => computeRosCart(rosBuild(overrides), items, catalog);

const onSale = [...catalog.store].filter((row) => !row.class).map(({ id }) => items[id]).filter(Boolean);
const pieceFor = (slot: string) => onSale.find((item) => rosSlotKeysFor(item).includes(slot) && item.id !== 2139 && item.id !== 18959)!;
const weapon = onSale.find((item) => item.itemTypeId === 1 && item.itemLevel === 3 && item.slots > 0)!;
const card = onSale.find((item) => rosCardFits(item, 'weapon'))!;

describe('ROS cart', () => {
  it('starts empty, with the whole budget', () => {
    expect(cartOf({})).toEqual({ shops: [], ores: [], total: 0, budget: ROS_BUDGET, left: ROS_BUDGET });
  });

  it('adds exactly 125.000 of ore for a level 3 weapon +5 and five armor pieces +4', () => {
    const gear = Object.fromEntries(['shield', 'headUpper', 'armor', 'garment', 'boot'].map((slot) => [slot, pieceFor(slot).id]));
    const refines = Object.fromEntries(Object.keys(gear).map((slot) => [`${slot}Refine`, 4]));
    const plain = cartOf({ weapon: weapon.id, ...gear });
    const refined = cartOf({ weapon: weapon.id, weaponRefine: 5, ...gear, ...refines });

    expect(refined.ores).toEqual([
      { id: 984, quantity: 5, unit: 5000, subtotal: 25_000 },
      { id: 985, quantity: 20, unit: 5000, subtotal: 100_000 },
    ]);
    expect(refined.total - plain.total).toBe(125_000);
    expect(plain.total).toBe([weapon.id, ...Object.values(gear)].reduce((sum, id) => sum + catalog.priceOf(id)!, 0));
  });

  it('charges each card, and the same accessory twice', () => {
    const accessory = pieceFor('accLeft');
    const cart = cartOf({ weapon: weapon.id, weaponCard1: card.id, accLeft: accessory.id, accRight: accessory.id });

    expect(cart.total).toBe(catalog.priceOf(weapon.id)! + catalog.priceOf(card.id)! + 2 * catalog.priceOf(accessory.id)!);
  });

  it('charges a mask over two slots once', () => {
    expect(cartOf({ headMiddle: 5272, headLower: 5272 }).total).toBe(catalog.priceOf(5272));
  });

  it('charges the quiver behind an arrow, a converter, and a rune in use', () => {
    expect(cartOf({ ammo: 1750 }).shops[0].lines).toMatchObject([{ id: 12004, quantity: 1, subtotal: 2500 }]);
    expect(cartOf({ propertyAtk: 'Fire' as any }).total).toBe(catalog.priceOf(12114));
    expect(cartOf({ propertyAtk: 'Holy' as any }).total).toBe(0);
    expect(cartOf({ activeSkillMap: { 'Turisus Runestone': 1 } }).total).toBe(100_000);
  });

  it('counts the potion in use among the ones being bought, and spare gear on top', () => {
    const potion = 12424;
    const quantityOf = (overrides: Partial<MainModel>, id: number) =>
      cartOf(overrides).shops.flatMap(({ lines }) => lines).find((line) => line.id === id)?.quantity;

    expect(quantityOf({ consumables: [potion] }, potion)).toBe(1);
    expect(quantityOf({ consumables: [potion], rosCart: { [potion]: 10 } }, potion)).toBe(10);
    expect(quantityOf({ weapon: weapon.id, rosCart: { [weapon.id]: 1 } }, weapon.id)).toBe(2);
  });

  it('charges the ore of a refined spare', () => {
    const cart = cartOf({ rosCart: { [rosCartKey(weapon.id, 5)]: 2 } });

    expect(cart.total).toBe(2 * (catalog.priceOf(weapon.id)! + 25_000));
    expect(cart.ores).toEqual([{ id: 984, quantity: 10, unit: 5000, subtotal: 50_000 }]);
  });

  it('goes over the budget and says by how much', () => {
    const dear = [...catalog.store].filter((row) => !row.class).sort((a, b) => b.price - a.price)[0];
    const cart = cartOf({ rosCart: { [dear.id]: 999 } });

    expect(cart.left).toBe(ROS_BUDGET - 999 * dear.price);
    expect(cart.left).toBeLessThan(0);
  });

  it('groups the lines by merchant, in the store’s order', () => {
    const cart = cartOf({ weapon: weapon.id, weaponCard1: card.id, armor: pieceFor('armor').id, consumables: [12424] });

    expect(cart.shops.map(({ shop }) => shop)).toEqual([0, 1, 2, 3]);
  });
});

describe('ROS cart quantities', () => {
  it.each([[7136, 5], [7135, 5], [678, 3], [12725, 3], [22540, 2]])('stops %i at %i', (id, limit) => {
    expect(setRosCartQuantity({}, String(id), 50, catalog)).toEqual({ [id]: limit });
  });

  it('takes a line out at zero', () => {
    expect(setRosCartQuantity({ 501: 3, 678: 1 }, '678', 0, catalog)).toEqual({ 501: 3 });
  });

  it('offers a class item to its class alone, and never the ore', () => {
    expect(isRosCartItem(catalog, 678, 5)).toBe(true);
    expect(isRosCartItem(catalog, 678, 12)).toBe(false);
    expect(isRosCartItem(catalog, 985, 12)).toBe(false);
    expect(isRosCartItem(catalog, 99999, 12)).toBe(false);
  });

  it('cleans a cart that came from a link', () => {
    const raw = { 678: 9, 22540: 9, 99999: 1, [`${weapon.id}:9`]: 1, hack: 3, 12424: -1 };

    expect(legalRosCart(raw, 12, items, catalog)).toEqual({ 22540: 2, [`${weapon.id}:5`]: 1 });
    expect(legalRosCart('x', 12, items, catalog)).toEqual({});
  });
});

describe('typing a quantity in the ROS cart', () => {
  const lineOf = (overrides: Partial<MainModel>, id: number) =>
    cartOf(overrides).shops.flatMap(({ lines }) => lines).find((line) => line.id === id)!;

  it('stores the whole count of a potion, and only the spares of a piece being worn', () => {
    expect(rosQuantityToStore(lineOf({ consumables: [12424] }, 12424), 10)).toBe(10);
    expect(rosQuantityToStore(lineOf({ weapon: weapon.id }, weapon.id), 3)).toBe(2);
  });

  it('stores nothing at or under what the build itself holds', () => {
    expect(rosQuantityToStore(lineOf({ consumables: [12424] }, 12424), 1)).toBe(0);
    expect(rosQuantityToStore(lineOf({ weapon: weapon.id }, weapon.id), 0)).toBe(0);
  });
});
