import { CraftingMaterial, CraftingRecipe, CraftingSkill, CraftingSupportKey } from './crafting-catalog';

/**
 * What a craft costs and what it is worth — card uEik1SuGqvMlFbPEiPHH.
 *
 * Pure arithmetic over the catalog next door, with no view and no storage, so the whole of
 * it can be pinned against the sources in `crafting.spec.ts`.
 *
 * ## The chance
 *
 * Two shapes, because the sources publish two:
 *
 *  - the ore skills (Trabalhar Ferro, Trabalhar Aço, Produzir Pedra Fundamental) have a
 *    flat chance per learned level and read nothing off the character — see
 *    {@link CraftingSkill.levelChance};
 *  - Preparar Poção has a formula, and bROWiki states it two ways on the same page: its
 *    *Fórmula* line counts the three skill levels at one point each, while its own level
 *    table gives Preparar Poção **+3% a level** (Nv.1 +3% … Nv.10 +30%). iRO Wiki settles
 *    it (`irowiki.org/wiki/Potion_Creation`), and agrees with all three of bROWiki's level
 *    tables rather than with its prose:
 *
 *    ```
 *    Brewing Rate = [(PreparePotion_Lv × 3) + (PotionResearch_Lv) + (InstructionChange_Lv)
 *                  + (JobLv × 0.2) + (DEX × 0.1) + (LUK × 0.1) + (INT × 0.05) + Potion_Rate]%
 *    ```
 *
 *    iRO Wiki prefixes it with "Potion creation math is still disputed; however, the
 *    following equation appears to be most accurate at the moment", and the panel says so
 *    too rather than printing the figure as if the server had confirmed it.
 *
 * `Potion_Rate` is published **as a range** by both wikis, identically, with no per-item
 * value anywhere, which is why {@link chanceOf} answers a range. The money is worked out
 * from its middle; {@link chanceMidpoint} is the one place that decision is taken.
 *
 * ## The money
 *
 * Every material and every catalyst is spent on a failed attempt too — RO consumes them
 * either way — so the expected cost of one finished item is the cost of one attempt divided
 * by the chance, and that division is the whole reason the panel is worth having. See
 * {@link craftOutcome}.
 */

/** DES, SOR, INT, base and job level, as the build already has them. */
export interface CraftingCharacter {
  jobLevel: number;
  dex: number;
  luk: number;
  int: number;
  /**
   * The crafting passives this build has learned, read from its skill tree. A level is a
   * fact about the character rather than a choice about one craft, so it arrives with the
   * rest of the build instead of being typed into the panel.
   */
  learned?: Partial<Record<CraftingSupportKey, number>>;
}

/** A chance in percentage points. `min === max` whenever the source publishes one number. */
export interface ChanceRange {
  min: number;
  max: number;
}

/** Learned levels the panel asks for: the crafting skill itself, then its support passives. */
export interface CraftingLevels {
  skill: number;
  support: Partial<Record<CraftingSupportKey, number>>;
}

const clampPercent = (value: number): number => Math.max(0, Math.min(100, value));

/**
 * Preparar Poção's brewing rate, before the per-item term.
 *
 * Kept apart from {@link chanceOf} so the panel can show the stat half of the formula on
 * its own, which is the half the build decides.
 */
export function brewingBase(skill: CraftingSkill, levels: CraftingLevels, character: CraftingCharacter): number {
  const own = (skill.perLevel ?? 0) * levels.skill;
  const support = (skill.supportSkills ?? []).reduce(
    (total, passive) => total + passive.perLevel * (levels.support[passive.key] ?? 0), 0,
  );
  return own + support
    + character.jobLevel * 0.2
    + character.dex * 0.1
    + character.luk * 0.1
    + character.int * 0.05;
}

/** The chance of one attempt producing the item, in percentage points. */
export function chanceOf(
  skill: CraftingSkill, recipe: CraftingRecipe, levels: CraftingLevels, character: CraftingCharacter,
): ChanceRange {
  if (recipe.alwaysSucceeds) return { min: 100, max: 100 };
  if (skill.formula !== 'pharmacy') {
    // An ore skill: the level table is the whole answer. A level outside it reads as the
    // nearest one it publishes rather than as zero, so a build with the skill unlearned
    // still shows the Nv.1 figure instead of an empty panel.
    const table = skill.levelChance ?? [];
    const flat = table[Math.max(0, Math.min(table.length - 1, levels.skill - 1))] ?? 0;
    return { min: flat, max: flat };
  }
  const base = brewingBase(skill, levels, character);
  const rate = recipe.rate ?? { min: 0, max: 0 };
  return { min: clampPercent(base + rate.min), max: clampPercent(base + rate.max) };
}

/**
 * The single figure the money is worked out from.
 *
 * The per-item term of the brewing formula is published as a range and nothing narrows it,
 * so the middle of the range is the honest estimate — and the panel keeps showing the range
 * beside it, so nobody reads the cost as exact.
 */
export const chanceMidpoint = (chance: ChanceRange): number => (chance.min + chance.max) / 2;

/** A material line of one attempt, priced. The name is read from the id by the panel. */
export interface CostLine {
  id: number;
  amount: number;
  /** Zeny each, as typed in the Configurações dialog; 0 while it has not been. */
  unitPrice: number;
  /** `amount × unitPrice`. */
  total: number;
  /** True for the Vasilha de Mistura / Mini-Fornalha, which the recipe itself does not list. */
  catalyst?: boolean;
}

/** What one attempt consumes, priced — materials first, then the catalyst it burns. */
export function attemptCost(
  skill: CraftingSkill, recipe: CraftingRecipe, prices: Readonly<Record<number, number>>,
): { lines: CostLine[]; total: number } {
  const line = (material: CraftingMaterial, catalyst?: boolean): CostLine => {
    const unitPrice = Math.max(0, prices[material.id] ?? 0);
    return { ...material, unitPrice, total: unitPrice * material.amount, ...(catalyst ? { catalyst: true } : {}) };
  };
  const lines = [
    ...recipe.materials.map((material) => line(material)),
    ...skill.catalysts.map((material) => line(material, true)),
  ];
  return { lines, total: lines.reduce((sum, entry) => sum + entry.total, 0) };
}

export interface CraftOutcome {
  /** Items expected out of one attempt — the chance, as a fraction. */
  perAttempt: number;
  /** Attempts expected to reach `quantity` finished items. */
  attempts: number;
  /** Zeny of materials consumed across those attempts, failures included. */
  cost: number;
  /** Zeny the finished items are expected to sell for. */
  revenue: number;
  /** `revenue - cost`. */
  profit: number;
  costPerItem: number;
  profitPerItem: number;
}

/**
 * How `quantity` finished items are expected to work out.
 *
 * `attempts` is the expectation and not a whole number on purpose: a 70% chance needs
 * 1 000 ÷ 0,7 = 1 428,57 attempts for a thousand potions, and rounding that up before
 * multiplying by the material cost would quietly overstate it. The panel rounds for
 * display, once, at the end.
 *
 * A chance of zero gives no items however many attempts are made, so the attempts, the
 * cost and the revenue are all zero rather than infinite.
 */
export function craftOutcome(input: {
  chance: number; quantity: number; attemptCost: number; salePrice: number;
}): CraftOutcome {
  const perAttempt = Math.max(0, input.chance) / 100;
  const quantity = Math.max(0, input.quantity);
  const attempts = perAttempt > 0 ? quantity / perAttempt : 0;
  const cost = attempts * Math.max(0, input.attemptCost);
  const revenue = perAttempt > 0 ? quantity * Math.max(0, input.salePrice) : 0;
  const profit = revenue - cost;
  const each = (total: number) => (quantity > 0 ? total / quantity : 0);
  return { perAttempt, attempts, cost, revenue, profit, costPerItem: each(cost), profitPerItem: each(profit) };
}

/** The same figures added up over several crafts, for the strip over the list. */
export function craftTotals(outcomes: readonly CraftOutcome[]): { cost: number; revenue: number; profit: number; attempts: number } {
  return outcomes.reduce((total, outcome) => ({
    cost: total.cost + outcome.cost,
    revenue: total.revenue + outcome.revenue,
    profit: total.profit + outcome.profit,
    attempts: total.attempts + outcome.attempts,
  }), { cost: 0, revenue: 0, profit: 0, attempts: 0 });
}
