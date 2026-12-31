import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createRawTotalBonus } from '../utils';
import { latamItems, readItemDescriptions, rosContext, rosData } from './__tests__/ros-fixture';
import { rosCardFits, RosCatalog, rosSlotKeysFor } from './ros-data';
import { ROS_CLASS_IDS } from './ros-rules';

const { items, catalog } = rosContext;
const onlyIds = rosData.only.map(({ id }) => id);

describe('ROS store', () => {
  it('sells 391 different things, each with a price and a merchant', () => {
    expect(rosData.store).toHaveLength(391);
    expect(new Set(rosData.store.map(({ id }) => id)).size).toBe(391);
    for (const row of rosData.store) {
      expect(row.price).toBeGreaterThanOrEqual(0);
      expect(row.shop).toBeGreaterThanOrEqual(0);
      expect(row.shop).toBeLessThan(5);
      if (row.class) expect(ROS_CLASS_IDS).toContain(row.class);
      expect(catalog.nameOf(row.id, items, 'pt-BR'), String(row.id)).not.toBe(String(row.id));
    }
  });

  it('has a place to put every weapon, armor and card', () => {
    const slots = ['weapon', 'shield', 'headUpper', 'headMiddle', 'headLower', 'armor', 'garment', 'boot', 'accLeft', 'accRight'];
    for (const { id, shop } of rosData.store.filter((row) => row.shop < 3)) {
      const item = items[id];
      const fits = shop === 2 ? slots.some((slot) => rosCardFits(item, slot)) : rosSlotKeysFor(item).length > 0;
      expect(fits, `${id} ${item?.name}`).toBe(true);
    }
  });

  it('holds Luxanima at two and the other limits as announced', () => {
    expect(catalog.row(22540)?.limit).toBe(2);
    expect(catalog.row(7136)?.limit).toBe(5);
    expect(catalog.row(7135)?.limit).toBe(5);
    expect(catalog.row(678)?.limit).toBe(3);
    expect(rosData.store.filter((row) => row.id >= 12725 && row.id <= 12733).map((row) => row.limit)).toEqual(Array(9).fill(3));
  });

  it('gives the class tools away, to their class', () => {
    for (const [id, classId] of [[6121, 4], [6122, 4], [6124, 2]]) {
      expect(catalog.priceOf(id)).toBe(0);
      expect(catalog.sells(id, classId)).toBe(true);
      expect(catalog.sells(id, 12)).toBe(false);
    }
  });

  it('describes everything it sells', () => {
    const text = readItemDescriptions();

    expect(rosData.store.filter(({ id }) => !catalog.description(id, text[id])).map(({ id }) => id)).toEqual([]);
  });

  it('sells an arrow by its quiver', () => {
    expect(catalog.sourceOf(1750)?.id).toBe(12004);
    expect(catalog.priceOf(1750)).toBe(2500);
  });
});

/** The version with most slots stands in for a store row that does not say which it is. */
describe('slot versions nobody confirmed', () => {
  const table = JSON.parse(readFileSync('src/app/ros/data/store-unconfirmed-slots.json', 'utf8')) as { id: number; slots: number; others: Record<string, number> }[];

  it('lists seventeen, each naming the versions it could be instead', () => {
    expect(table).toHaveLength(17);
    for (const { id, slots, others } of table) {
      expect(items[id].slots).toBe(slots);
      for (const [other, otherSlots] of Object.entries(others)) {
        expect(latamItems[Number(other)]?.slots ?? 0).toBe(otherSlots);
        expect(otherSlots).toBeLessThan(slots);
        expect(catalog.row(Number(other))).toBeUndefined();
      }
    }
  });
});

describe('ROS item database', () => {
  it('adds the eight tournament items without touching the normal ones', () => {
    expect(onlyIds).toHaveLength(8);
    for (const id of onlyIds) {
      expect(latamItems[id]).toBeUndefined();
      expect(items[id]).toMatchObject({ id, presentInLatam: true });
    }
  });

  it('writes their bonuses in keys the calculator knows', () => {
    const known = Object.keys(createRawTotalBonus());
    for (const { id, script } of [...rosData.only, ...Object.entries(rosData.overrides).map(([key, value]) => ({ id: Number(key), script: value.script ?? {} }))]) {
      for (const key of Object.keys(script)) expect(known, `${id} ${key}`).toContain(key);
    }
  });

  it('names them in the reader’s language', () => {
    const named = (locale: 'pt-BR' | 'es' | 'en') => new RosCatalog(rosData).itemsFor(latamItems, locale)[18959].name;

    expect(new Set([named('pt-BR'), named('es'), named('en')]).size).toBe(3);
    expect(named('pt-BR')).toContain('Chapéu de Dighi-titica');
  });

  it.each([
    ['Foice', 1466, { attack: 180 }, { attack: 150 }],
    ['Foice [1]', 1476, { attack: 180 }, { attack: 150 }],
    ['Lâmina Gêmea Azul', 13412, { attack: 150 }, { attack: 150 }],
    ['Orelhas de Anjo', 5074, { slots: 1 }, { slots: 0 }],
    ['Asas Malignas', 5068, { slots: 1 }, { slots: 0 }],
  ])('changes %s for ROS alone', (_name, id, ros, latam) => {
    expect(items[id]).toMatchObject(ros);
    expect(latamItems[id]).toMatchObject(latam);
  });

  it.each([22001, 22009, 22005, 22011])('raises the DEF of boot %i to 25', (id) => {
    expect(items[id].defense).toBe(25);
    expect(latamItems[id].defense).toBe(20);
  });

  it('puts the ROS number in the description too', () => {
    const text = readItemDescriptions();
    for (const [key, override] of Object.entries(rosData.overrides)) {
      if (!override.text) continue;
      const id = Number(key);
      const changed = catalog.description(id, text[id]);
      expect(changed, `${id} ${text[id]?.slice(0, 200)}`).not.toBe(text[id]);
      expect(changed).toContain(String(override.text[2]));
    }
    expect(catalog.description(2589, text[2589])).not.toBe(text[2589]);
    expect(catalog.description(1750, 'texto')).toBe('texto');
  });
});
