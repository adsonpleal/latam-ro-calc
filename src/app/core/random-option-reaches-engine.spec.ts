import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ItemOptionNumber } from '../constants/item-option-number.enum';
import { ItemOptionTable } from '../constants/item-options-table';
import { createMainModel } from '../utils';
import { ExtraOptionMap } from '../utils/create-extra-option-list';
import { toRawOptionTxtList } from '../utils/to-raw-option-txt-list';
import { parseOptionScripts } from './option-scripts';
import { equipStatusOf, makeCalculator } from './__tests__/make-calculator';

/**
 * Every value the Bônus Aleatório picker can produce, walked end to end: the string the
 * picker writes into `rawOptionTxts`, through `parseOptionScripts`, into the summed
 * equipment bonus the engine reads.
 *
 * A roll the picker offers and the engine never sees is invisible — nothing in the UI says
 * it was dropped, which is how every `spCostPercent` value went unnoticed for years (see
 * option-scripts.ts). Reported as "Bônus aleatório (Vel.Atq %) não está funcionando"; that
 * report was about something else (aspd-percent-bonus.spec.ts has it), but sweeping the
 * list for it is what turned this one up.
 */

const db = JSON.parse(readFileSync('src/assets/demo/data/item.json', 'utf8'));

/** A plain dagger: the sweep needs a weapon equipped, and nothing of its own. */
const KNIFE = 1101;

const itemMap = { [KNIFE]: { ...db[KNIFE], usableClass: ['all'] } };

/**
 * The summed equipment bonus for one picker value sitting in one `rawOptionTxts` slot.
 *
 * `normalize` runs the list through `toRawOptionTxtList` the way the app does. It empties
 * the slots of a piece that is not worn, so it only makes sense for a slot whose item
 * this build actually has — which is why the per-slot sweep below leaves it off. Which
 * slots a piece opens is `toRawOptionTxtList`'s own subject, pinned by the Arena Noturna
 * and Botas Desconhecidas specs.
 */
const engineBonusFor = (rawValue: string, slot: ItemOptionNumber, normalize = false): Record<string, number> => {
  const model: any = { ...createMainModel(), level: 230, weapon: KNIFE };
  model.rawOptionTxts[slot] = rawValue;

  const calc = makeCalculator(itemMap);
  calc.setExtraOptions(parseOptionScripts(normalize ? toRawOptionTxtList(model, itemMap) : model.rawOptionTxts));

  return equipStatusOf(calc, model);
};

describe('every Bônus Aleatório the picker offers reaches the engine', () => {
  // `ExtraOptionMap` is the picker's own leaf index: every value a click can store, keyed
  // by the string that gets written into `rawOptionTxts`.
  const values = [...ExtraOptionMap.keys()];

  it('lands each distinct bonus key in the summed equipment bonus, at its own value', () => {
    const seen = new Set<string>();
    const dropped: string[] = [];

    for (const rawValue of values) {
      const [script] = parseOptionScripts([rawValue]);
      if (!script) {
        dropped.push(`${rawValue} — the parser did not read it`);
        continue;
      }

      const [key, value] = Object.entries(script)[0];
      if (seen.has(key)) continue;
      seen.add(key);

      // The weapon's own option slot: the one every build in this file has a piece for.
      const total = engineBonusFor(rawValue, ItemOptionNumber.W_Left_1, true);
      if (total[key] !== value) dropped.push(`${rawValue} — engine read ${key}=${total[key]}`);
    }

    expect(dropped).toEqual([]);
    expect(seen.size).toBeGreaterThan(150);
  });
});

describe('a Bônus Aleatório is worth the same from every slot', () => {
  // The report named the shadow gauntlet and the shadow shield ("ao menos para manopla e
  // escudo"), so the slot was the first suspect. It is not one: the engine sums
  // `rawOptionTxts` without ever asking which piece an entry came from. This says so for
  // every index the app can write, the second shadow position (SD_*_2, appended at 30+)
  // included.
  const everySlot = [ItemOptionNumber.W_Left_1, ...ItemOptionTable.flatMap(([, slots]) => slots)];

  // No literal per cent in the title: vitest reads `%%` as a format directive and eats the
  // slot argument with it, so every case would print "slot NaN".
  it.each(everySlot)('pays a 5-point Vel.Atq roll in full from slot %i', (slot) => {
    expect(engineBonusFor('aspdPercent:5', slot).aspdPercent).toBe(5);
  });
});
