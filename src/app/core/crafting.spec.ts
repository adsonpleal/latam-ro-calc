/**
 * Every figure the Criação panel prints, pinned to the page it was read from — card
 * uEik1SuGqvMlFbPEiPHH.
 *
 * The simulator carries no crafting data at all, so none of this can be cross-checked
 * against a replay or against the client's own tables the way a damage formula can: the
 * only guard against a number drifting is a test that names its source. Each case below
 * therefore says which wiki table it came from, and the numbers in the test are the ones
 * the table prints rather than something this code computed.
 *
 * Sources, both read 30/12/2026:
 *  - bROWiki (the source named on the card): `browiki.org/wiki/Preparar_Poção`,
 *    `/Trabalhar_Ferro`, `/Trabalhar_Aço`, `/Produzir_Pedra_Fundamental`.
 *  - iRO Wiki `Potion_Creation`, which settles bROWiki's contradiction about Preparar
 *    Poção's own weight — see the note in `crafting.ts`.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CRAFTING_SKILLS, CraftingSkill, craftingSkillsForClass, recipeOf } from './crafting-catalog';
import { CRAFTING_ITEM_NAMES, craftingItemName } from './crafting-item-names';
import {
  CraftingCharacter, CraftingLevels, attemptCost, brewingBase, chanceMidpoint, chanceOf, craftFor, craftOutcome,
  craftTotals, yieldOf,
} from './crafting';
import { ClassName } from '../jobs/_class-name';
import { hasCraftingPanel } from './crafting-gate';

const skill = (key: string): CraftingSkill => {
  const found = CRAFTING_SKILLS.find((candidate) => candidate.key === key);
  if (!found) throw new Error('no skill ' + key);
  return found;
};

const levels = (own: number, support: CraftingLevels['support'] = {}): CraftingLevels =>
  ({ skill: own, support });

const character = (over: Partial<CraftingCharacter> = {}): CraftingCharacter =>
  ({ jobLevel: 0, dex: 0, luk: 0, int: 0, ...over });

describe('Preparar Poção follows iRO Wiki\'s brewing rate, not bROWiki\'s prose', () => {
  const pharmacy = skill('pharmacy');

  it('weighs its own level at 3 points, as bROWiki\'s own level table prints', () => {
    // browiki.org/wiki/Preparar_Poção, "Preparar Poção" table: Nv.1 +3% … Nv.10 +30%.
    // Its *Fórmula* line says one point a level instead; iRO Wiki's Potion_Creation agrees
    // with the table, and the table is what the three support tables on the page match.
    expect(brewingBase(pharmacy, levels(1), character())).toBe(3);
    expect(brewingBase(pharmacy, levels(10), character())).toBe(30);
  });

  it('weighs Pesquisa de Poções at 1 point a level, to Nv.10', () => {
    // Same page, "Pesquisa de Poções" table: Nv.1 +1% … Nv.10 +10%.
    const research = pharmacy.supportSkills?.find((passive) => passive.key === 'potionResearch');
    expect(research).toMatchObject({ id: 227, maxLevel: 10, perLevel: 1 });
    expect(brewingBase(pharmacy, levels(0, { potionResearch: 10 }), character())).toBe(10);
  });

  it('weighs Mudança de Planos at 1 point a level, to Nv.5', () => {
    // Same page, "Mudança de Planos" table. It is HVAN_INSTRUCT (8015), a Vanilmirth
    // passive: the simulator has no homunculus, which is why the panel asks for the level.
    const instruct = pharmacy.supportSkills?.find((passive) => passive.key === 'instructionChange');
    expect(instruct).toMatchObject({ id: 8015, maxLevel: 5, perLevel: 1 });
    expect(brewingBase(pharmacy, levels(0, { instructionChange: 5 }), character())).toBe(5);
  });

  it('reads the character at job×0,2 DES×0,1 SOR×0,1 INT×0,05', () => {
    // irowiki.org/wiki/Potion_Creation. Checked one term at a time so a swapped pair of
    // weights cannot hide behind a total that happens to match.
    expect(brewingBase(pharmacy, levels(0), character({ jobLevel: 70 }))).toBeCloseTo(14, 10);
    expect(brewingBase(pharmacy, levels(0), character({ dex: 90 }))).toBeCloseTo(9, 10);
    expect(brewingBase(pharmacy, levels(0), character({ luk: 90 }))).toBeCloseTo(9, 10);
    expect(brewingBase(pharmacy, levels(0), character({ int: 80 }))).toBeCloseTo(4, 10);
  });

  it('adds the per-item term as the range both wikis publish', () => {
    // Poção Branca is a "poção básica": +15~+25. A maxed brewer at job 70 with 90 DES,
    // 90 SOR and 80 INT has a base of 30 + 10 + 5 + 14 + 9 + 9 + 4 = 81.
    const full = levels(10, { potionResearch: 10, instructionChange: 5 });
    const brewer = character({ jobLevel: 70, dex: 90, luk: 90, int: 80 });
    expect(brewingBase(pharmacy, full, brewer)).toBeCloseTo(81, 10);
    const white = recipeOf(pharmacy, 504)!;
    expect(white.rate).toEqual({ min: 15, max: 25 });
    const chance = chanceOf(pharmacy, white, full, brewer);
    expect(chance.min).toBeCloseTo(96, 10);
    // 81 + 25 = 106, which is not a chance: the upper end clamps at 100.
    expect(chance.max).toBe(100);
    expect(chanceMidpoint(chance)).toBeCloseTo(98, 10);
  });

  it('never answers below 0 or above 100, whatever the build', () => {
    const plain = recipeOf(pharmacy, 505)!;
    expect(chanceOf(pharmacy, plain, levels(0), character())).toEqual({ min: 0, max: 0 });
    const maxed = chanceOf(pharmacy, plain, levels(10, { potionResearch: 10, instructionChange: 5 }),
      character({ jobLevel: 70, dex: 300, luk: 300, int: 300 }));
    expect(maxed).toEqual({ min: 100, max: 100 });
  });
});

/**
 * The ore skills publish a flat chance a level and read nothing off the character, so the
 * whole of each is its table.
 */
describe('the ore skills are their published level tables', () => {
  it.each([
    ['iron', 'BS_IRON', 94, [45, 50, 55, 60, 65]],
    ['steel', 'BS_STEEL', 95, [35, 40, 45, 50, 55]],
    ['enchantedStone', 'BS_ENCHANTEDSTONE', 96, [15, 20, 25, 30, 35]],
  ] as const)('%s (%s) runs %i: the chance a level is exactly its wiki table', (key, aegis, id, table) => {
    const entry = skill(key);
    expect(entry.aegisName).toBe(aegis);
    expect(entry.id).toBe(id);
    expect(entry.maxLevel).toBe(5);
    const recipe = entry.recipes.find((candidate) => !candidate.alwaysSucceeds)!;
    for (let level = 1; level <= 5; level++) {
      const chance = chanceOf(entry, recipe, levels(level), character({ jobLevel: 70, dex: 300, luk: 300, int: 300 }));
      expect(chance, 'Nv.' + level).toEqual({ min: table[level - 1], max: table[level - 1] });
    }
  });

  it('shows the Nv.1 figure for a skill not learned yet, rather than nothing', () => {
    const iron = skill('iron');
    expect(chanceOf(iron, iron.recipes[0], levels(0), character())).toEqual({ min: 45, max: 45 });
  });

  it('gives Fragmento Estelar 100%, which bROWiki states outright', () => {
    // browiki.org/wiki/Produzir_Pedra_Fundamental: "Fragmento Estelar sempre será 100% de
    // sucesso." — so it ignores the level table its four siblings follow.
    const stone = skill('enchantedStone');
    const fragment = recipeOf(stone, 1000)!;
    expect(fragment.alwaysSucceeds).toBe(true);
    expect(chanceOf(stone, fragment, levels(1), character())).toEqual({ min: 100, max: 100 });
  });
});

describe('the recipes are the ones the wiki prints', () => {
  it('Trabalhar Ferro turns 1 Minério de Ferro into 1 Ferro, burning a Mini-Fornalha', () => {
    const iron = skill('iron');
    expect(iron.catalysts).toEqual([{ id: 612, amount: 1 }]);
    expect(recipeOf(iron, 998)!.materials).toEqual([{ id: 1002, amount: 1 }]);
  });

  it('Trabalhar Aço takes 5 Ferro and 1 Carvão', () => {
    expect(recipeOf(skill('steel'), 999)!.materials).toEqual([{ id: 998, amount: 5 }, { id: 1003, amount: 1 }]);
  });

  it('Produzir Pedra Fundamental takes 10 of one ore for each stone', () => {
    for (const recipe of skill('enchantedStone').recipes) {
      const label = String(recipe.productId);
      expect(recipe.materials, label).toHaveLength(1);
      expect(recipe.materials[0].amount, label).toBe(10);
    }
  });

  it('Preparar Poção burns one Vasilha de Mistura an attempt, Manual aside', () => {
    // The Manual de Criação is a requisite the alchemist keeps; only the bowl is consumed.
    expect(skill('pharmacy').catalysts).toEqual([{ id: 7134, amount: 1 }]);
  });

  it('every recipe names a product id and at least one material', () => {
    for (const entry of CRAFTING_SKILLS) {
      for (const recipe of entry.recipes) {
        const label = String(recipe.productId);
        expect(recipe.productId, label).toBeGreaterThan(0);
        expect(recipe.materials.length, label).toBeGreaterThan(0);
        for (const used of recipe.materials) {
          expect(used.id, label).toBeGreaterThan(0);
          expect(used.amount, label).toBeGreaterThan(0);
        }
      }
    }
  });

  it('offers each product once per skill, which the list depends on', () => {
    // The stored plan keys a row by skill + product, so a repeated product would be a row
    // that can be added but never removed.
    for (const entry of CRAFTING_SKILLS) {
      const ids = entry.recipes.map((recipe) => recipe.productId);
      expect([...new Set(ids)], entry.key).toHaveLength(ids.length);
    }
  });

  it('gives every brewing recipe a per-item term and no ore recipe one', () => {
    for (const entry of CRAFTING_SKILLS) {
      for (const recipe of entry.recipes) {
        const label = String(recipe.productId);
        if (entry.formula === 'pharmacy') expect(recipe.rate, label).toBeDefined();
        else expect(recipe.rate, label).toBeUndefined();
      }
    }
  });
});

/**
 * The names the panel prints are the client's own, in all three languages, and they are
 * copied out of the files `tools/build-web-data.mjs` reads as its source rather than typed.
 * This reads those files back: a name that drifts from the client — or an id added to a
 * recipe without a name — fails here rather than reaching a player as a wrong word.
 */

/**
 * The two skills that hand back a quantity instead of a chance.
 *
 * Both wikis publish a worked example, and those are the cases below: a figure this code
 * computed would prove only that it agrees with itself.
 */
describe('how many items one preparation hands back', () => {
  const recipeFor = (key: string, productId: number) => recipeOf(skill(key), productId)!;
  /** The same character the rest of the file uses, at the base level the page assumes. */
  const who = (over: Partial<CraftingCharacter> = {}): CraftingCharacter =>
    character({ baseLevel: 100, ...over });

  describe('Farmacologia Avançada — bROWiki /Farmacologia_Avançada', () => {
    it("matches the page's own example: Nv.10, A 410 against Fator 420, yields 6", () => {
      // "Nv. 10, Fator 420, taxa do item 0" with Fórmula A at 410 gives "6 - 12 itens = 6".
      // A is built here out of INT alone so the roll is the only other term: at the low end
      // of the 30..150 roll, 380 + 30 = 410, which is 10 short of B and so max − 6 = 6.
      const character = who({ int: 380 });
      const batch = yieldOf(skill('specialPharmacy'), { productId: 0, materials: [], difficulty: 0 },
        levels(10), character);
      expect(batch.min).toBe(6);
    });

    it('reaches the level\'s maximum once A runs 400 points clear of B', () => {
      const character = who({ int: 1200 });
      const batch = yieldOf(skill('specialPharmacy'), { productId: 0, materials: [], difficulty: 0 },
        levels(10), character);
      expect(batch.min).toBe(12);
      expect(batch.max).toBe(12);
    });

    it('counts Pesquisa de Poções five points a level and the base level over 100', () => {
      const recipe = { productId: 0, materials: [], difficulty: 0 };
      const bare = yieldOf(skill('specialPharmacy'), recipe, levels(1), who({ int: 600 }));
      // Fórmula A: "+ (Nv. de Pesquisa de Poções × 5)" and "+ (Nv. de base − 100)".
      const studied = yieldOf(skill('specialPharmacy'), recipe, levels(1, { potionResearch: 10 }), who({ int: 550 }));
      const levelled = yieldOf(skill('specialPharmacy'), recipe, levels(1), who({ int: 550, baseLevel: 150 }));
      expect(studied.min).toBe(bare.min);
      expect(levelled.min).toBe(bare.min);
    });

    it('is a range, because two of A\'s terms are rolled', () => {
      // The 30..150 roll alone spans 120 points, which crosses a tier wherever A sits near
      // one. Proteção Química Total rolls 4..10 a level on top of it.
      const batch = yieldOf(skill('specialPharmacy'), { productId: 0, materials: [], difficulty: 0 },
        levels(10, { fullProtection: 5 }), who({ int: 330 }));
      expect(batch.max).toBeGreaterThan(batch.min);
    });

    it('prices the elixirs with bROWiki\'s Garrafa Vazia, not rAthena\'s Tubo de Ensaio', () => {
      // The one place the two sources disagree on a material. bROWiki is the LATAM source.
      for (const productId of [1100003, 1100004, 1100005]) {
        const recipe = recipeFor('specialPharmacy', productId);
        expect(recipe.materials.map((entry) => entry.id), String(productId)).toContain(713);
        expect(recipe.materials.map((entry) => entry.id), String(productId)).not.toContain(1092);
      }
    });

    it('carries the Taxa column as bROWiki prints it', () => {
      const taxa = Object.fromEntries(skill('specialPharmacy').recipes.map((r) => [r.productId, r.difficulty]));
      expect(taxa).toEqual({
        12428: 10, 12436: 20, 12437: 30, 12475: 40, 1100003: 80, 1100004: 160, 1100005: 160,
        100231: 160, 100232: 120, 100233: 120, 6210: 30, 6211: 30, 6212: 15,
        12422: 10, 12423: 20, 12424: 40, 12425: 10, 12426: 15, 12427: 20,
      });
    });

    it('burns no catalyst, because the page lists none', () => {
      expect(skill('specialPharmacy').catalysts).toEqual([]);
    });
  });

  describe('Culinária Avançada — bROWiki /Culinária_Avançada', () => {
    const cooking = () => skill('mixedCooking');
    const dish = () => recipeFor('mixedCooking', 12429);

    /**
     * **bROWiki contradicts itself here, and the tier table is the half that is followed.**
     *
     * Its table reads "Se a Criação for 30 pontos maior que a Dificuldade → cria entre 10 a
     * 12 pratos", so a bigger Criação is a bigger batch. Its worked example then takes a
     * character whose "criação (80) é menor que a dificuldade (120)" — forty points the
     * wrong way, which the table answers with 5 pratos or a failure — and prints 10 a 12
     * anyway. The two cannot both be right.
     *
     * The table wins because two other sources implement its direction and nothing
     * implements the example's: rAthena subtracts `creation - difficulty` and reads its
     * tiers off that, and iRO Wiki's `Mix_Cooking` reads the same way round. The example
     * looks like its two labels were swapped — its own aside, "recebendo 2 pratos a mais do
     * que o permitido pela habilidade", describes the top tier, which is where a character
     * forty points *ahead* would land.
     */
    it('gives the top tier to a Criação 30 points clear, as the tier table has it', () => {
      // Criação = (Nv. classe ÷ 4) + (DES ÷ 3) + (SOR ÷ 2): 120/4 = 30, 90/3 = 30, 40/2 = 20,
      // so Criação is 80. At the kindest roll the Dificuldade is 30 + 15 = 45, leaving 35.
      const batch = yieldOf(cooking(), dish(), levels(2), who({ jobLevel: 120, dex: 90, luk: 40 }));
      expect(batch.max).toBe(12);
    });

    it('reads the example\'s own numbers the way the table says, not the way it prints', () => {
      // The example's character: Criação 80 against a Dificuldade of 120, i.e. forty points
      // short. The table gives that 5 pratos at best, and that is what this returns — the
      // page's "entre 10 a 12 pratos" for the same character is the error. If a later
      // reading of bROWiki settles it the other way, this is the test that should fail.
      const batch = yieldOf(cooking(), { productId: 0, materials: [], difficulty: 90 },
        levels(2), who({ jobLevel: 120, dex: 90, luk: 40 }));
      expect(batch.max).toBe(5);
    });

    it('falls through the page\'s tiers as Criação drops away from Dificuldade', () => {
      const at = (jobLevel: number) => yieldOf(cooking(), dish(), levels(2), who({ jobLevel })).max;
      // The roll is at its kindest (30) in `max`, so Dificuldade is 45 throughout and only
      // Criação moves: floor(job / 4) against 45.
      expect(at(300)).toBe(12);   // 75 − 45 = 30 and over: 10 a 12 pratos
      expect(at(220)).toBe(10);   // 55 − 45 = 10: 10 pratos
      expect(at(180)).toBe(8);    // 45 − 45 = 0: 8 pratos
      expect(at(60)).toBe(5);     // 15 − 45 = −30: 5 pratos
      // Failure needs the Criação a full fifty points behind, which the kindest roll can
      // never arrange against a difficulty of 45 — so it is read off the harshest one,
      // where the Dificuldade is 150 + 15 = 165.
      expect(yieldOf(cooking(), dish(), levels(2), who({ jobLevel: 4 })).min).toBe(0);
    });

    it('makes a single dish at Nv.1, which is all the page gives it', () => {
      const batch = yieldOf(cooking(), dish(), levels(1), who({ jobLevel: 300, dex: 99, luk: 99 }));
      expect(batch.max).toBe(1);
    });

    it('gives all six dishes the same difficulty, which bROWiki does not publish', () => {
      // iRO Wiki's "Item Rate" column and rAthena both read 15 on every dish; the column was
      // checked against GN_MAKEBOMB, where the value varies, before it was trusted here.
      for (const recipe of cooking().recipes) expect(recipe.difficulty, String(recipe.productId)).toBe(15);
      expect(cooking().recipes).toHaveLength(6);
    });

    it('burns one Vasilha Melange an attempt, and does not charge for the book', () => {
      expect(cooking().catalysts).toEqual([{ id: 6248, amount: 1 }]);
      const ids = cooking().recipes.flatMap((recipe) => recipe.materials.map((entry) => entry.id));
      expect(ids, 'the Livro de Culinária Avançada is a requisite, not a cost').not.toContain(11022);
    });
  });
});

describe('the item names are the client\'s own', () => {
  const clientNames = (file: string): Record<string, { name: string }> =>
    JSON.parse(readFileSync(join(process.cwd(), 'src/assets/demo/data', file), 'utf8'));
  // Read inside the test rather than beside it: each of these files is about 7 MB, and in
  // the describe body all three are parsed and held whenever this file is collected, even
  // for a run that filters every test in it out.
  const SOURCES = [
    ['pt-BR', 'latam-items.json'],
    ['es', 'latam-items-es.json'],
    ['en', 'latam-items-en.json'],
  ] as const;

  it.each(SOURCES)('%s matches latam-items for every id', (locale, file) => {
    const source = clientNames(file);
    for (const [id, names] of Object.entries(CRAFTING_ITEM_NAMES)) {
      expect(source[id], id).toBeDefined();
      expect(names[locale], locale + ' ' + id).toBe(source[id].name);
    }
  });

  it('names every id any recipe uses, products and catalysts included', () => {
    const used = new Set<number>();
    for (const entry of CRAFTING_SKILLS) {
      for (const material of entry.catalysts) used.add(material.id);
      for (const recipe of entry.recipes) {
        used.add(recipe.productId);
        for (const material of recipe.materials) used.add(material.id);
      }
    }
    const missing = [...used].filter((id) => !CRAFTING_ITEM_NAMES[id]);
    expect(missing).toEqual([]);
    // And nothing left over: a name with no recipe is dead weight in the panel's chunk.
    const extra = Object.keys(CRAFTING_ITEM_NAMES).map(Number).filter((id) => !used.has(id));
    expect(extra).toEqual([]);
  });

  it('answers the reader\'s language, and falls back to pt-BR', () => {
    expect(craftingItemName(504, 'pt-BR')).toBe('Poção Branca');
    expect(craftingItemName(504, 'es')).toBe('Poción Blanca');
    expect(craftingItemName(504, 'en')).toBe('White Potion');
    // An id the table does not hold cannot reach the panel, but it must not blank a row.
    expect(craftingItemName(1, 'en')).toBe('1');
  });
});

describe('the cost of an attempt', () => {
  const iron = skill('iron');
  const recipe = recipeOf(iron, 998)!;

  it('prices the materials and the catalyst, marking which is which', () => {
    const cost = attemptCost(iron, recipe, { 1002: 300, 612: 1000 });
    expect(cost.lines).toEqual([
      { id: 1002, amount: 1, unitPrice: 300, total: 300 },
      { id: 612, amount: 1, unitPrice: 1000, total: 1000, catalyst: true },
    ]);
    expect(cost.total).toBe(1300);
  });

  it('multiplies by the amount the recipe asks for', () => {
    const steel = skill('steel');
    // 5 Ferro at 1 500 + 1 Carvão at 300, no price on the furnace yet.
    expect(attemptCost(steel, recipeOf(steel, 999)!, { 998: 1500, 1003: 300 }).total).toBe(7800);
  });

  it('reads an unpriced material as zero rather than as a blank panel', () => {
    expect(attemptCost(iron, recipe, {}).total).toBe(0);
  });
});

describe('what a quantity of items is expected to cost and earn', () => {
  it('divides by the chance, because a failed attempt spends the materials too', () => {
    // A thousand potions at 70%: 1 428,57… attempts, and the panel is worth having
    // precisely because that is not a thousand.
    const outcome = craftOutcome({ perAttempt: 0.7, quantity: 1000, attemptCost: 1300, salePrice: 2500 });
    expect(outcome.perAttempt).toBeCloseTo(0.7, 10);
    expect(outcome.attempts).toBeCloseTo(1000 / 0.7, 6);
    expect(outcome.cost).toBeCloseTo(1300 * 1000 / 0.7, 4);
    expect(outcome.revenue).toBe(2_500_000);
    expect(outcome.costPerItem).toBeCloseTo(1300 / 0.7, 8);
    expect(outcome.profitPerItem).toBeCloseTo(2500 - 1300 / 0.7, 8);
    expect(outcome.profit).toBeCloseTo(outcome.revenue - outcome.cost, 4);
  });

  it('keeps the attempts fractional, so the cost is not quietly rounded up', () => {
    // Rounding 1 428,57 up to 1 429 before multiplying would add 557 zeny of materials
    // that nobody spends; at a million items the drift is the thing being measured.
    const outcome = craftOutcome({ perAttempt: 0.7, quantity: 1000, attemptCost: 1300, salePrice: 0 });
    expect(Number.isInteger(outcome.attempts)).toBe(false);
    expect(outcome.cost).toBeLessThan(1300 * 1429);
  });

  it('answers zeros for a chance of zero instead of an infinity', () => {
    const outcome = craftOutcome({ perAttempt: 0, quantity: 1000, attemptCost: 1300, salePrice: 2500 });
    expect(outcome).toMatchObject({ attempts: 0, cost: 0, revenue: 0, profit: 0 });
    expect(Number.isFinite(outcome.profitPerItem)).toBe(true);
  });

  it('reports a loss when the materials cost more than the item sells for', () => {
    const outcome = craftOutcome({ perAttempt: 0.5, quantity: 100, attemptCost: 1000, salePrice: 1500 });
    // Two attempts an item: 2 000 a piece against a 1 500 sale.
    expect(outcome.costPerItem).toBe(2000);
    expect(outcome.profit).toBe(-50_000);
  });

  it('adds several crafts up for the strip over the list', () => {
    const one = craftOutcome({ perAttempt: 0.5, quantity: 10, attemptCost: 100, salePrice: 500 });
    const two = craftOutcome({ perAttempt: 0.25, quantity: 4, attemptCost: 200, salePrice: 1000 });
    expect(craftTotals([one, two])).toEqual({
      cost: one.cost + two.cost,
      revenue: one.revenue + two.revenue,
      profit: one.profit + two.profit,
      attempts: one.attempts + two.attempts,
    });
  });

  it('adds nothing up to zeros, which is what an empty list shows', () => {
    expect(craftTotals([])).toEqual({ cost: 0, revenue: 0, profit: 0, attempts: 0 });
  });
});

/**
 * The gate reads a build's whole lineage, not its class, so these are the lineages the
 * client publishes — the same rows `class-lineage.spec.ts` pins against its jobs.json,
 * repeated here so a change to either file fails a test that names the class.
 */
const LINEAGE: Record<string, ClassName[]> = {
  'Mestre-Ferreiro': [ClassName.Merchant, ClassName.Blacksmith, ClassName.Whitesmith],
  Mecânico: [ClassName.Merchant, ClassName.Blacksmith, ClassName.Whitesmith, ClassName.Mechanic],
  Engenheiro: [ClassName.Merchant, ClassName.Blacksmith, ClassName.Whitesmith, ClassName.Mechanic, ClassName.Meister],
  Criador: [ClassName.Merchant, ClassName.Alchemist, ClassName.Creator],
  Bioquímico: [ClassName.Merchant, ClassName.Alchemist, ClassName.Creator, ClassName.Genetic],
  Cientista: [ClassName.Merchant, ClassName.Alchemist, ClassName.Creator, ClassName.Genetic, ClassName.Biolo],
  Mercador: [ClassName.Merchant],
  Arcebispo: [ClassName.Acolyte, ClassName.Priest, ClassName.ArchBishop],
};

describe('one craft, solved from a character', () => {
  const alchemist = character({ jobLevel: 70, dex: 90, luk: 90, int: 80, learned: { potionResearch: 10 } });

  it('reads the support passives off the character and the skill level off the caller', () => {
    const solved = craftFor('pharmacy', 504, alchemist, 7)!;
    expect(solved.levels).toEqual({ skill: 7, support: { potionResearch: 10, instructionChange: 0 } });
    expect(solved.chance).toEqual(chanceOf(skill('pharmacy'), recipeOf(skill('pharmacy'), 504)!, solved.levels, alchemist));
    expect(solved.yields).toBe(false);
  });

  it('uses the skill\'s highest level when the caller names none', () => {
    // Somebody pricing or optimising a craft has the skill: the panel's own default, and
    // the one the connector and the optimizer inherit from it.
    expect(craftFor('pharmacy', 504, alchemist)!.levels.skill).toBe(10);
    expect(craftFor('iron', 998, alchemist)!.levels.skill).toBe(5);
  });

  it('answers a batch for the skills that cannot fail', () => {
    const solved = craftFor('specialPharmacy', 12422, alchemist)!;
    expect(solved.yields).toBe(true);
    expect(solved.chance).toEqual(yieldOf(skill('specialPharmacy'), solved.recipe, solved.levels, alchemist));
  });

  it('answers null for a skill or an item the catalog does not have', () => {
    // The caller may be a stored plan, a profile written by hand or an id typed by a
    // player, so a pair that does not exist is an answer rather than a crash.
    expect(craftFor('pharmacy', 1, alchemist)).toBeNull();
    expect(craftFor('alchemy', 504, alchemist)).toBeNull();
  });
});

describe('which classes see the panel', () => {
  it('offers it to the Ferreiro and Alquimista lines, and to nobody else', () => {
    for (const name of ['Mestre-Ferreiro', 'Mecânico', 'Engenheiro', 'Criador', 'Bioquímico', 'Cientista']) {
      expect(hasCraftingPanel(LINEAGE[name]), name).toBe(true);
    }
    // A Mercador carries neither token: the forging and brewing trees open one tier up.
    for (const name of ['Mercador', 'Arcebispo']) expect(hasCraftingPanel(LINEAGE[name]), name).toBe(false);
    expect(hasCraftingPanel(undefined)).toBe(false);
  });

  it('gives the Ferreiro line the three ore skills and the Alquimista line the brewing ones', () => {
    expect(craftingSkillsForClass(LINEAGE['Mestre-Ferreiro']).map((entry) => entry.key))
      .toEqual(['iron', 'steel', 'enchantedStone']);
    expect(craftingSkillsForClass(LINEAGE.Arcebispo)).toEqual([]);
  });

  it('carries the panel to a tier added above the ones that exist today', () => {
    // The point of gating on the ancestor: a 5th class under Engenheiro would hold the
    // Blacksmith token like every tier before it, and arrive with the panel working.
    const nextTier = [...LINEAGE.Engenheiro, 'SomeFutureSmith'];
    expect(hasCraftingPanel(nextTier)).toBe(true);
    expect(craftingSkillsForClass(nextTier).map((entry) => entry.key))
      .toEqual(['iron', 'steel', 'enchantedStone']);
  });

  it('opens the two yield skills at the 3rd class, which is where their tree starts', () => {
    // A Criador brews but is not a Bioquímico: Farmacologia Avançada and Culinária
    // Avançada are 3rd-class skills, and offering them one tier down would price a craft
    // the character cannot make.
    expect(craftingSkillsForClass(LINEAGE.Criador).map((entry) => entry.key)).toEqual(['pharmacy']);
    for (const name of ['Bioquímico', 'Cientista']) {
      expect(craftingSkillsForClass(LINEAGE[name]).map((entry) => entry.key), name)
        .toEqual(['pharmacy', 'specialPharmacy', 'mixedCooking']);
    }
  });

  it('never opens the tab on an empty list: whatever the gate lets in can make something', () => {
    for (const [name, lineage] of Object.entries(LINEAGE)) {
      if (!hasCraftingPanel(lineage)) continue;
      expect(craftingSkillsForClass(lineage).length, name).toBeGreaterThan(0);
    }
  });
});
