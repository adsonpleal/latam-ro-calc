import {
  CRAFTING_SKILLS, CraftingMaterial, CraftingRecipe, CraftingSkill, CraftingSupportKey, recipeOf,
} from './crafting-catalog';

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
  /** Only the yield formulas read it: Farmacologia Avançada counts `base − 100`. */
  baseLevel?: number;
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

/**
 * The row of a per-level table, clamping a level that falls outside it to the nearest one
 * the table publishes. A build with the skill unlearned then reads as Nv.1 rather than as
 * zero, which is what every one of these tables means by its first row.
 */
const atLevel = (table: readonly number[] | undefined, level: number): number =>
  (table ?? [])[Math.max(0, Math.min((table ?? []).length - 1, Math.round(level) - 1))] ?? 0;

/** The chance of one attempt producing the item, in percentage points. */
export function chanceOf(
  skill: CraftingSkill, recipe: CraftingRecipe, levels: CraftingLevels, character: CraftingCharacter,
): ChanceRange {
  if (recipe.alwaysSucceeds) return { min: 100, max: 100 };
  if (skill.formula !== 'pharmacy') {
    // An ore skill: the level table is the whole answer.
    const flat = atLevel(skill.levelChance, levels.skill);
    return { min: flat, max: flat };
  }
  const base = brewingBase(skill, levels, character);
  const rate = recipe.rate ?? { min: 0, max: 0 };
  return { min: clampPercent(base + rate.min), max: clampPercent(base + rate.max) };
}


/**
 * How many items one preparation hands back, for the two skills that cannot fail.
 *
 * Both compare a figure built from the character against one built from the item, and read
 * a batch size off the difference. Both put a random roll in that figure, so the answer is
 * a range and never a number: the panel prints it as one, the way it prints a chance that
 * the source publishes as a range.
 *
 * The roll only ever raises the character's side, so the smallest batch comes from its
 * lowest roll and the largest from its highest. That is why each is solved at the two ends
 * of the roll rather than sampled.
 *
 * ## Farmacologia Avançada
 *
 * bROWiki `/Farmacologia_Avançada`, read 30/12/2026:
 *
 *     Fórmula A = INT + (DES ÷ 2) + SOR + Nv. de classe + aleatório(30..150)
 *                 + (Nv. de base − 100) + (Pesquisa de Poções × 5)
 *                 + (Proteção Química Total × aleatório(4..10))
 *     Fórmula B = Taxa do item + Fator
 *
 * `Fator` is 600 at Nv.1 and falls by 20 a level to 420 at Nv.10, so it is computed rather
 * than tabled. The batch is then the level's "Máx. de poções", less a penalty that grows as
 * A falls towards B.
 *
 * rAthena writes the same sum as `5 * (AM_LEARNINGPOTION - 20) + base_level`, which is
 * algebraically bROWiki's. Its Proteção Química Total roll is `6 + rnd() % 4 + 1`, i.e.
 * 7..10, against bROWiki's 4..10 — the wider, published range is used.
 *
 * ## Culinária Avançada
 *
 *     Criação     = (Nv. de classe ÷ 4) + (DES ÷ 3) + (SOR ÷ 2)
 *     Dificuldade = aleatório(30..150) + dificuldade do item
 *
 * Nv.1 makes a single dish and can fail; Nv.2 reads a batch off the difference. See the
 * note on `MIXED_COOKING` for where the item difficulty comes from, since bROWiki prints it
 * as unknown, and for the tiers rAthena disagrees about.
 */
/**
 * Farmacologia's batch, for one draw of each of its two rolls: `roll` is Fórmula A's
 * 30..150, and `protectionRoll` the 4..10 that Proteção Química Total pays per level.
 */
function specialPharmacyBatch(
  skill: CraftingSkill, recipe: CraftingRecipe, levels: CraftingLevels, character: CraftingCharacter,
  roll: number, protectionRoll: number,
): number {
  const level = Math.max(1, levels.skill);
  const max = atLevel(skill.maxYield, level);
  const support = (skill.supportSkills ?? []).reduce((total, passive) => {
    const learned = levels.support[passive.key] ?? 0;
    // Pesquisa de Poções pays a flat five a level; Proteção Química Total pays the roll.
    return total + learned * (passive.perLevel || protectionRoll);
  }, 0);
  const a = character.int + Math.floor(character.dex / 2) + character.luk + character.jobLevel + roll
    + ((character.baseLevel ?? 0) - 100) + support;
  const b = (recipe.difficulty ?? 0) + (620 - 20 * level);
  const difference = a - b;
  const batch = difference >= 400 ? max
    : difference >= 300 ? max - 3
      : difference >= 100 ? max - 4
        : difference >= 1 ? max - 5
          : max - 6;
  return Math.max(0, batch);
}

/**
 * Culinária's batch for one draw of its difficulty roll (30..150). `topRoll` decides the
 * top tier's own spread, which the page prints as "entre 10 a 12 pratos".
 */
function mixedCookingBatch(
  recipe: CraftingRecipe, levels: CraftingLevels, character: CraftingCharacter,
  roll: number, topRoll: number,
): number {
  const creation = Math.floor(character.jobLevel / 4) + Math.floor(character.dex / 3)
    + Math.floor(character.luk / 2);
  const difference = creation - (roll + (recipe.difficulty ?? 0));
  // Nv.1 is one dish or none; the page gives it no tiers of its own.
  if (Math.max(1, levels.skill) < 2) return difference >= 0 ? 1 : 0;
  if (difference >= 30) return topRoll >= 10 ? 12 : 10;
  if (difference >= 10) return 10;
  if (difference >= 0) return 8;
  // The page gives "30 pontos menor → 5 pratos" and "50 pontos menor → falha", and
  // defines nothing between: a threshold list is read downwards, so the last tier holds
  // until the row that replaces it. rAthena instead fails from −31, which is the
  // divergence noted on MIXED_COOKING — the published tiers are the ones followed.
  return difference > -50 ? 5 : 0;
}

export function yieldOf(
  skill: CraftingSkill, recipe: CraftingRecipe, levels: CraftingLevels, character: CraftingCharacter,
): ChanceRange {
  // Each formula solved at both ends of its rolls. Culinária's roll is on the *difficulty*,
  // so there the big roll is the unkind one, which is why the two are handed 150 and 30 the
  // other way round.
  const [low, high] = skill.formula === 'mixedCooking'
    ? [mixedCookingBatch(recipe, levels, character, 150, 4),
      mixedCookingBatch(recipe, levels, character, 30, 10)]
    : [specialPharmacyBatch(skill, recipe, levels, character, 30, 4),
      specialPharmacyBatch(skill, recipe, levels, character, 150, 10)];
  return { min: Math.min(low, high), max: Math.max(low, high) };
}

/** Whether this skill answers with a batch size rather than with a chance of succeeding. */
export const isYieldSkill = (skill: CraftingSkill): boolean =>
  skill.formula === 'specialPharmacy' || skill.formula === 'mixedCooking';

/** One craft, solved: what {@link craftFor} answers. */
export interface SolvedCraft {
  skill: CraftingSkill;
  recipe: CraftingRecipe;
  levels: CraftingLevels;
  /** True where `chance` is a batch size per preparation rather than a percentage. */
  yields: boolean;
  chance: ChanceRange;
}

/**
 * A craft named by its skill key and the item it makes, solved against one character.
 *
 * The support levels come off the character: they are learned levels on the build's own
 * skill tree, rows in "Aprenda para ganhar bônus" like every other. The crafting skill's
 * own level is a choice about this craft, and defaults to its highest — somebody pricing or
 * optimising a craft has the skill.
 *
 * Answers null for a skill or an item that is not in the catalog, so a caller may pass a
 * name typed by a player straight in. It does not ask whether the class has the skill: the
 * panel reads a plan that outlives the build that wrote it, and checks that itself.
 */
export function craftFor(
  skillKey: string, productId: number, character: CraftingCharacter, level?: number,
): SolvedCraft | null {
  const skill = CRAFTING_SKILLS.find((candidate) => candidate.key === skillKey);
  const recipe = skill && recipeOf(skill, productId);
  if (!skill || !recipe) return null;
  const levels: CraftingLevels = {
    skill: Math.min(skill.maxLevel, Math.max(0, level ?? skill.maxLevel)),
    support: Object.fromEntries((skill.supportSkills ?? []).map((passive) => [
      passive.key, Math.min(passive.maxLevel, Math.max(0, character.learned?.[passive.key] ?? 0)),
    ])),
  };
  const yields = isYieldSkill(skill);
  return {
    skill, recipe, levels, yields,
    chance: yields ? yieldOf(skill, recipe, levels, character) : chanceOf(skill, recipe, levels, character),
  };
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
  /** Items expected out of one attempt: a chance as a fraction, or a batch size. */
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
 * A craft that yields nothing gives no items however many attempts are made, so the
 * attempts, the cost and the revenue are all zero rather than infinite.
 *
 * `perAttempt` is items out of one attempt, which is what a chance and a batch size both
 * are: 0,65 for a skill that succeeds 65% of the time, 8 for one that always hands back
 * eight. The money is the same arithmetic either way, so this knows about neither.
 */
export function craftOutcome(input: {
  perAttempt: number; quantity: number; attemptCost: number; salePrice: number;
}): CraftOutcome {
  const perAttempt = Math.max(0, input.perAttempt);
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
