/**
 * The Flush and Muqaddas weapon families, listed as **Prévia** until LATAM ships them
 * (cards 2Qu2YNQQm301Dj7816V5 and P3L8O7bwXgQ6JDqdDW6e, both reported by YuukiiBr).
 *
 * Both are Einbech Dungeon 3 class weapons at Required Level 250, one per fourth class,
 * and both were already complete records in item.json — English name, English description
 * and a modelled `script` — merely invisible, because `presentInLatam` is derived from
 * latam-items.json and neither name is in the LATAM client yet. What this spec guards is
 * one `preRelease` flag per record, the same mechanism docs/item-json.md describes and
 * roadmap-2027-preview.spec.ts uses for the roadmap families.
 *
 * The id lists come from divine-pride's own name search — `?q=Flush` and `?q=Muqaddas`,
 * the two queries the reporter linked — which is what makes them complete: these ids sit
 * in one block per weapon class, so no id range would enumerate them.
 *
 * Three items the queries return are deliberately **not** here, and the test at the bottom
 * says so rather than leaving the gap silent:
 *
 * - **520047 Flush Grinder Axe** and **590104 Muqaddas Garz** are gated to the Alitea
 *   class, which the calculator does not model (the same class preview-285-reference.ts
 *   marks `unavailableClass`). A job gate the calc has no token for is a skip, never a
 *   widening to `['all']`.
 * - **470362 Flush Sandals** and **470363 Muqaddas Shoes** are not weapons and not this
 *   content: their aegisNames end in `_US`, they are Required Level 1 / All Jobs, and they
 *   carry bonuses an order of magnitude above the weapons. They are iRO promotional
 *   footwear that borrows the names, not part of the Einbech line.
 * - The 23 `Muqaddas Slabs (…)` ids (102040-102062) are the crafting materials, which the
 *   calculator holds no records for at all.
 *
 * Each record's `usableClass` is checked against the `Jobs:` line of its own English
 * description rather than restated, so a gate that drifts from the client text fails here.
 */
import { describe, expect, it } from 'vitest';
import items from '../../assets/demo/data/item.json';
import latam from '../../assets/demo/data/latam-items.json';
import { ItemModel } from '../models/item.model';
import { ItemTypeId } from '../constants/item.const';
import { createMainModel } from '../utils';
import { getEnchants } from '../constants/enchant_item/_enchant_table';
import { muqaddas3, muqaddas4 } from '../constants/enchant_item/muqaddas';
import { equipStatusOf, makeCalculator } from '../core/__tests__/make-calculator';

const db = items as Record<string, ItemModel>;
const client = latam as Record<string, unknown>;
const shipped = (id: number) => !!client[id];
const visible = (id: number) => !!db[id]?.preRelease || shipped(id);

/** divine-pride /database?q=Flush, the 19 weapons of the family. */
const FLUSH = [
  500056, 510077, 510105, 510106, 530035, 540058, 550091, 550092, 560038, 570033,
  580034, 590049, 600031, 610042, 620020, 640035, 650029, 700060, 800016,
];
/** divine-pride /database?q=Muqaddas, the 23 weapons of the family. */
const MUQADDAS = [
  500074, 510102, 510103, 510104, 520031, 540074, 540075, 550117, 550118, 550119,
  560048, 570045, 580046, 590062, 590063, 610054, 630028, 640046, 700076, 810034,
  820028, 830033, 840028,
];
/**
 * Bishop's Blessing 1-5 and Warped Spell 1-3, the two pools the Muqaddas weapons are
 * enchanted with. They had to be revealed alongside the weapons: an enchant record that
 * exists but stays hidden leaves the slot empty, so the weapon looks un-enchantable.
 * The Flush weapons draw on `plusWeapon3`/`plusWeapon4`, which LATAM has already shipped.
 */
const MUQADDAS_ENCHANTS = [312004, 312005, 312006, 312007, 312008, 312009, 312010, 312011];

/** Gated to Alitea, a class the calculator does not model. */
const ALITEA_ONLY = [520047, 590104];
/** iRO promotional footwear that shares the names — not the Einbech weapons. */
const PROMO_FOOTWEAR = [470362, 470363];

const WEAPONS = [
  ['Flush', FLUSH, 19],
  ['Muqaddas', MUQADDAS, 23],
] as const;

/** The `Jobs:` line of the record's own English description, with the spaces taken out. */
const jobsLine = (id: number): string[] => {
  const plain = (db[id].description ?? '').replace(/\^[0-9a-fA-F]{6}/g, '');
  const line = plain.match(/Jobs?:\s*([^\r\n]+)/);
  expect(line, `${id} has no Jobs: line`).not.toBeNull();
  return line![1].split(',').map((job) => job.replace(/\s+/g, ''));
};

describe('Flush and Muqaddas weapons', () => {
  it('lists every id the two divine-pride name queries return', () => {
    for (const [label, ids, count] of WEAPONS) {
      expect(ids, label).toHaveLength(count);
      expect(new Set(ids).size, `${label} has a duplicate id`).toBe(count);
    }
    expect(MUQADDAS_ENCHANTS).toHaveLength(8);
  });

  it('marks every record Prévia until LATAM ships it', () => {
    for (const [label, ids] of WEAPONS) {
      for (const id of ids) {
        expect(db[id], `${label} ${id}`).toBeDefined();
        expect(db[id].preRelease, `${label} ${id}`).toBe(shipped(id) ? undefined : true);
      }
    }
    for (const id of MUQADDAS_ENCHANTS) {
      expect(db[id].itemTypeId, String(id)).toBe(ItemTypeId.ENCHANT);
      expect(db[id].preRelease, String(id)).toBe(shipped(id) ? undefined : true);
    }
  });

  it('carries the English client text, since there is no pt-BR one to overlay', () => {
    for (const [label, ids] of WEAPONS) {
      for (const id of ids) expect(db[id].description?.trim(), `${label} ${id}`).toBeTruthy();
    }
  });

  it('keeps the published level-250 gate, which is what dates the content', () => {
    for (const [label, ids] of WEAPONS) {
      for (const id of ids) {
        expect(db[id].itemTypeId, `${label} ${id}`).toBe(ItemTypeId.WEAPON);
        expect(db[id].requiredLevel, `${label} ${id}`).toBe(250);
        expect(db[id].itemLevel, `${label} ${id}`).toBe(5);
      }
    }
  });

  it('gates each weapon to the class its own description names', () => {
    // Never widened to ['all']: these are one weapon per fourth class, and a gate that
    // drifts from the client text hands the weapon to a class the game refuses.
    for (const [label, ids] of WEAPONS) {
      for (const id of ids) {
        expect(db[id].usableClass, `${label} ${id}`).toEqual(jobsLine(id));
        expect(db[id].usableClass, `${label} ${id}`).not.toContain('all');
      }
    }
  });

  it('shows every enchant the two families offer', () => {
    const recordByName = new Map<string, number>();
    for (const [key, item] of Object.entries(db)) {
      if (item.aegisName && !recordByName.has(item.aegisName)) recordByName.set(item.aegisName, Number(key));
    }
    const holes: string[] = [];
    for (const [label, ids] of WEAPONS) {
      for (const id of ids) {
        for (const pool of getEnchants(db[id].aegisName) ?? []) {
          for (const name of pool ?? []) {
            const record = recordByName.get(name);
            if (record === undefined) holes.push(`${label} ${id} -> ${name} has no record`);
            else if (!visible(record)) holes.push(`${label} ${id} -> ${name} (${record}) is hidden`);
          }
        }
      }
    }
    expect(holes).toEqual([]);
  });

  it('leaves every live item the enchant options it already had', () => {
    // The other half of the same invariant: revealing Bishop's Blessing and Warped Spell
    // must not hand them to a weapon players already use.
    const revealed = new Set(MUQADDAS_ENCHANTS.filter((id) => !shipped(id)).map((id) => db[id].aegisName));
    expect([...muqaddas3, ...muqaddas4].filter((name) => !revealed.has(name))).toEqual([]);
    const leaked: string[] = [];
    for (const [key, item] of Object.entries(db)) {
      if (!item.aegisName || item.preRelease || !shipped(Number(key))) continue;
      for (const pool of getEnchants(item.aegisName) ?? []) {
        for (const name of pool ?? []) if (revealed.has(name)) leaked.push(`${key} ${item.name} -> ${name}`);
      }
    }
    expect(leaked).toEqual([]);
  });

  it('resolves the combo partners the families gate on', () => {
    // 510104 Muqaddas Kanjar and 510106 Flush Metal Detector Mk47-2 are the off-hand
    // halves two records name by set bonus; both are inside the lists above, so neither
    // bonus gates on something that stayed invisible.
    for (const id of [510104, 510106]) expect(visible(id), String(id)).toBe(true);
  });

  it.each([
    [510103, 510104, 'Muqaddas Nazar', 5],
    [510105, 510106, 'Flush Metal Detector Mk47', 10],
  ])('pays the set bonus of %i only with %i in the off hand', (mainId, offId, _name, atkPercent) => {
    // Both pairs gated on the partner's display name until this batch; EQUIP_ID is what
    // keeps them firing once LATAM ships the family and the pt-BR overlay renames both
    // halves. The bonus must also stay off while the main hand stands alone.
    const main = { ...db[mainId], usableClass: ['all'] } as ItemModel;
    const off = { ...db[offId], usableClass: ['all'] } as ItemModel;
    const calc = makeCalculator({ [mainId]: main, [offId]: off } as never);
    const worn = (withPartner: boolean) =>
      equipStatusOf(calc, {
        ...createMainModel(),
        level: 250,
        weapon: mainId,
        ...(withPartner ? { leftWeapon: offId } : {}),
      });

    expect(worn(true).atkPercent).toBe(atkPercent);
    expect(worn(false).atkPercent || 0).toBe(0);
  });

  it('skips the Alitea weapons rather than widening their gate', () => {
    for (const id of ALITEA_ONLY) expect(db[id], `${id} should stay out until Alitea exists`).toBeUndefined();
  });

  it('keeps the iRO promotional footwear out of the family', () => {
    for (const id of PROMO_FOOTWEAR) expect(db[id], `${id} is not an Einbech weapon`).toBeUndefined();
  });
});
