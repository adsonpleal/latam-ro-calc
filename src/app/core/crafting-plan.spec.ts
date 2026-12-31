/**
 * What the Criação panel remembers has to survive a reload, and it has to survive a *bad*
 * one — card uEik1SuGqvMlFbPEiPHH. `ro-crafting` is a localStorage key: anybody can edit
 * it, an older build can have written a shape this one does not know, and a half-written
 * value can be left behind by a tab that was closed mid-write. The reader must never take
 * the calculator down over it, so the sanitizer always answers a plan.
 */
import { describe, expect, it } from 'vitest';
import {
  MAX_CRAFTING_ENTRIES, MAX_CRAFTING_PRICE, MAX_CRAFTING_QUANTITY, emptyCraftingPlan, sanitizeCraftingPlan,
} from './crafting-plan';

const entry = (over: Record<string, unknown> = {}) => ({ skill: 'pharmacy', productId: 504, quantity: 1000, ...over });

describe('reading the stored Criação plan back', () => {
  it.each([null, undefined, 0, '', 'nope', [], true])('reads %p as an empty plan', (raw) => {
    expect(sanitizeCraftingPlan(raw)).toEqual(emptyCraftingPlan());
  });

  it('keeps a plan it wrote itself, unchanged', () => {
    const plan = { skills: ['pharmacy'], entries: [entry()], levels: { pharmacy: 10 }, prices: { 1093: 500 }, sale: { 504: 1800 } };
    expect(sanitizeCraftingPlan(plan)).toEqual(plan);
  });

  it('drops a row with no skill, no product or no quantity', () => {
    const plan = sanitizeCraftingPlan({ entries: [
      entry({ skill: '' }), entry({ skill: 7 }), entry({ productId: 0 }), entry({ productId: 'x' }),
      entry({ quantity: 0 }), entry({ quantity: -5 }), entry({ quantity: 'lots' }), null, 'row',
      entry({ productId: 501 }),
    ] });
    expect(plan.entries).toEqual([{ skill: 'pharmacy', productId: 501, quantity: 1000 }]);
  });

  it('keeps one row per item per skill', () => {
    // The panel keys a row by skill + product, and two rows of the same craft would only
    // add their own figures to themselves — the quantity is what says how many are wanted.
    const plan = sanitizeCraftingPlan({ entries: [entry(), entry({ quantity: 50 }), entry({ skill: 'iron' })] });
    expect(plan.entries).toEqual([
      { skill: 'pharmacy', productId: 504, quantity: 1000 },
      { skill: 'iron', productId: 504, quantity: 1000 },
    ]);
  });

  it('stops at the number of rows the compact list stays readable with', () => {
    const many = Array.from({ length: MAX_CRAFTING_ENTRIES + 10 }, (_unused, index) => entry({ productId: 500 + index }));
    expect(sanitizeCraftingPlan({ entries: many }).entries).toHaveLength(MAX_CRAFTING_ENTRIES);
  });

  it('refuses a quantity or a price past its cap rather than clamping it', () => {
    // A figure past the cap is a corrupted value, not a big order: clamping it to the cap
    // would show a plausible number that nobody typed.
    const plan = sanitizeCraftingPlan({
      entries: [entry({ quantity: MAX_CRAFTING_QUANTITY + 1 }), entry({ productId: 501, quantity: MAX_CRAFTING_QUANTITY })],
      prices: { 1093: MAX_CRAFTING_PRICE + 1, 1092: MAX_CRAFTING_PRICE },
    });
    expect(plan.entries).toEqual([{ skill: 'pharmacy', productId: 501, quantity: MAX_CRAFTING_QUANTITY }]);
    expect(plan.prices).toEqual({ 1092: MAX_CRAFTING_PRICE });
  });

  it('keeps only whole, positive prices, under a numeric item id', () => {
    const plan = sanitizeCraftingPlan({ prices: {
      1093: 500.7, 1092: 0, 1091: -3, 1090: 'free', 1089: null, bowl: 900, 7134: 1200,
    } });
    expect(plan.prices).toEqual({ 1093: 500, 7134: 1200 });
  });

  it('keeps a learned level under its own key, number or not', () => {
    // A level's key is a skill key, not an id — `pharmacy`, `potionResearch`.
    const plan = sanitizeCraftingPlan({ levels: { pharmacy: 10, potionResearch: 11, instructionChange: 5, iron: 0 } });
    // 11 is past the highest level any of these skills has, so it is dropped; 0 is "not
    // learned", which is the default anyway and needs nothing stored.
    expect(plan.levels).toEqual({ pharmacy: 10, instructionChange: 5 });
  });

  it('answers a complete plan even when the payload holds one half of it', () => {
    const plan = sanitizeCraftingPlan({ prices: { 1093: 500 } });
    expect(plan).toEqual({ skills: [], entries: [], levels: {}, prices: { 1093: 500 }, sale: {} });
  });

  it('reopens a plan stored before the panel drew a container per skill', () => {
    // No `skills` key at all: the rows say which skills were in use, so the panel comes
    // back on exactly the ones it was last showing instead of on an empty list.
    const plan = sanitizeCraftingPlan({ entries: [entry(), entry({ skill: 'iron', productId: 998 })] });
    expect(plan.skills).toEqual(['pharmacy', 'iron']);
    expect(plan.entries).toHaveLength(2);
  });

  it('drops a craft whose skill is not on the list, and a skill named twice', () => {
    // A row under no container is arithmetic nobody can see, and a skill listed twice
    // would draw two containers competing for the same crafts.
    const plan = sanitizeCraftingPlan({
      skills: ['pharmacy', 'pharmacy', '', 7, 'iron'],
      entries: [entry(), entry({ skill: 'steel', productId: 999 })],
    });
    expect(plan.skills).toEqual(['pharmacy', 'iron']);
    expect(plan.entries).toEqual([{ skill: 'pharmacy', productId: 504, quantity: 1000 }]);
  });

  it('starts empty, which is also what a first visit sees', () => {
    expect(emptyCraftingPlan()).toEqual({ skills: [], entries: [], levels: {}, prices: {}, sale: {} });
    // A fresh object each call: the panel copies a plan to change it, and a default shared
    // between loads would be written through by the first person to type a price.
    expect(emptyCraftingPlan()).not.toBe(emptyCraftingPlan());
  });
});
