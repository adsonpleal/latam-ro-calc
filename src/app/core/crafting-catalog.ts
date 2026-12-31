import { ClassName } from '../jobs/_class-name';
import { ALQUIMISTA_LINE, BIOQUIMICO_LINE, FERREIRO_LINE } from './crafting-gate';

/**
 * The crafting skills the **Criação** panel can solve, their recipes, and nothing else —
 * card uEik1SuGqvMlFbPEiPHH.
 *
 * ## Why this file exists at all
 *
 * The simulator carries no crafting data whatsoever, and that is the central finding of
 * the card rather than an oversight:
 *
 *  - the crafting skills are **not in the skill catalog**. `skill-descriptions.json` holds
 *    694 skills and every id of the Blacksmith forging block (94–104) and of Preparar Poção
 *    (228) is missing from it; only the passives that touch damage are there (105 Punho
 *    Firme, 107 Perícia em Armamento, 227 Pesquisa de Poções). So `SKILL_META` cannot give
 *    these skills a label or an icon, and {@link CraftingSkill} carries its own `id` for
 *    the ragassets icon while the label comes from the panel's own text table;
 *  - the **ingredients are not in the item table** either. `items-core.json` is equipment
 *    plus the consumables that change damage — not one of Erva Vermelha, Garrafa de Poção,
 *    Minério de Ferro, Ferro, Aço or Vasilha de Mistura is in it. So each material carries
 *    its own id and name here.
 *
 * ## Where every number comes from
 *
 * bROWiki, the source Adson named on the card, one page per skill:
 * `browiki.org/wiki/Preparar_Poção`, `/Trabalhar_Ferro`, `/Trabalhar_Aço` and
 * `/Produzir_Pedra_Fundamental` (read 30/12/2026). The item ids come from the same pages:
 * bROWiki links every item to `divine-pride.net/database/item/<id>`.
 *
 * Item names are **not** here. The ids are missing from `items-core.json`, but the LATAM
 * client's name for every one of them, in all three languages, is in this repository — the
 * `latam-items*.json` files `tools/build-web-data.mjs` reads as its source. They are copied
 * into `crafting-item-names.ts`, pinned against those files by a test, and read by id. So
 * the Spanish and English UI prints the client's own words rather than the pt-BR ones, and
 * nothing here is a name anybody typed from memory.
 *
 * ## What is deliberately not here
 *
 *  - **Weapon forging** (Forjar Adaga and its six siblings). bROWiki publishes the full
 *    recipe of every level and only the *deltas* of the chance — job level +0,2%, DES
 *    +0,1%, SOR +0,1%, anvil +1/+3/+5/+10%, Perícia com Oridecon +1%/level, elemental stone
 *    −20%, Fragmento Estelar −15% each — and **no base rate**. Neither does iRO Wiki. A
 *    number here would be invented, so forging waits for a source.
 *  - **The skills that never fail**: Farmacologia Avançada (`GN_S_PHARMACY`), Manipular
 *    Poção (`BO_BIONIC_PHARMACY`), Culinária Avançada (`GN_MIX_COOKING`) and Reação
 *    Alquímica (`GN_CHANGEMATERIAL`) hand back a variable *quantity* decided by comparing
 *    two formulas, not a pass or a fail. The card asks for "a taxa de sucesso na criação de
 *    itens", which is a different figure; Culinária's own item difficulty is published as
 *    unknown ("O valor de dificuldade do item é desconhecido").
 *  - **Suplemento Alimentar** (100371, the Homunculus Tablet), the one row of the Manual de
 *    Criação left out: neither wiki's rate table names it, so its per-item term is unknown
 *    and a chance for it would be a guess. Every other row of every manual is here.
 *  - **Criação Espiritual de Poções I/II/III** (`AM_TWILIGHT1-3`), which roll Preparar
 *    Poção's own chance 200 times in one cast but only while the Espírito do Alquimista is
 *    active, and II/III only for a character in the server's /alchemist ranking.
 */

/**
 * A material, by the id bROWiki links. The name is not here: it comes from
 * {@link craftingItemName}, which carries the client's own word for the id in each of the
 * three languages the interface ships.
 */
export interface CraftingMaterial {
  id: number;
  amount: number;
}

export interface CraftingRecipe {
  /**
   * The crafted item's in-game id — its ragassets icon, the key of its sale price, and what
   * {@link craftingItemName} answers its name by.
   */
  productId: number;
  materials: readonly CraftingMaterial[];
  /**
   * The per-item term of the brewing formula, in percentage points. **Published as a range
   * by both wikis, identically** — no per-item value exists in either, so this is a range
   * and not a number. Only Preparar Poção has one.
   */
  rate?: { min: number; max: number };
  /** bROWiki: "Fragmento Estelar sempre será 100% de sucesso." */
  alwaysSucceeds?: boolean;
  /**
   * The item's own term in the two yield formulas — bROWiki's "Taxa" column for
   * Farmacologia Avançada, and the item difficulty for Culinária Avançada. A bigger
   * number is a harder item and so a smaller batch.
   */
  difficulty?: number;
}

/** A passive that only raises another skill's chance, and so is asked for rather than read. */
export interface CraftingSupportSkill {
  key: CraftingSupportKey;
  id: number;
  maxLevel: number;
  /** Percentage points this skill adds per learned level. */
  perLevel: number;
}

export type CraftingSupportKey = 'potionResearch' | 'instructionChange' | 'fullProtection';
export type CraftingSkillKey = 'pharmacy' | 'iron' | 'steel' | 'enchantedStone'
  | 'specialPharmacy' | 'mixedCooking';

export interface CraftingSkill {
  key: CraftingSkillKey;
  /** In-game skill id, for the ragassets icon. */
  id: number;
  /** The aegis name, so a reader can find the skill in any server database. */
  aegisName: string;
  maxLevel: number;
  /** The ancestor every class with this skill carries; see `crafting-gate.ts`. */
  line: ClassName;
  /** Consumed on every attempt, successful or not, on top of the recipe's own materials. */
  catalysts: readonly CraftingMaterial[];
  /**
   * The whole chance, in percentage points, by learned level — for the ore skills, where
   * bROWiki publishes a flat figure per level and no stat term at all.
   */
  levelChance?: readonly number[];
  /** Percentage points this skill's own level adds, for the skills solved by formula. */
  perLevel?: number;
  /** Which formula solves it; absent means {@link CraftingSkill.levelChance} is the answer. */
  formula?: 'pharmacy' | 'specialPharmacy' | 'mixedCooking';
  /**
   * How many items one attempt hands back, for the two skills that never fail. Present
   * together with a `specialPharmacy` or `mixedCooking` formula and absent otherwise.
   */
  maxYield?: readonly number[];
  supportSkills?: readonly CraftingSupportSkill[];
  recipes: readonly CraftingRecipe[];
}



/** 1 Mini-Fornalha, burnt by every ore-refining attempt. */
const MINI_FURNACE: CraftingMaterial = { id: 612, amount: 1 };
/** 1 Vasilha de Mistura, burnt by every brewing attempt — the Manual is a requisite, not fuel. */
const MEDICINE_BOWL: CraftingMaterial = { id: 7134, amount: 1 };

const material = (id: number, amount = 1): CraftingMaterial => ({ id, amount });

/** The six rate groups of `browiki.org/wiki/Preparar_Poção`, by the figures it prints. */
const RATE = {
  basicPotion: { min: 15, max: 25 },
  alcohol: { min: 5, max: 15 },
  bottle: { min: -5, max: 5 },
  plain: { min: -5, max: -5 },
  condensedYellow: { min: -10, max: -5 },
  condensedWhite: { min: -15, max: -5 },
} as const;

/**
 * Preparar Poção — `AM_PHARMACY` (228).
 *
 * The two support passives are asked for instead of read off the build because neither is
 * modelled by the simulator: Pesquisa de Poções is in the skill catalog but only for the
 * healing bonus it gives potions, and **Mudança de Planos is `HVAN_INSTRUCT` (8015), a
 * Vanilmirth skill** — a homunculus passive that raises its master's brewing chance, and
 * the simulator has no homunculus.
 */
const PREPARE_POTION: CraftingSkill = {
  key: 'pharmacy',
  id: 228,
  aegisName: 'AM_PHARMACY',
  maxLevel: 10,
  line: ALQUIMISTA_LINE,
  catalysts: [MEDICINE_BOWL],
  perLevel: 3,
  formula: 'pharmacy',
  supportSkills: [
    { key: 'potionResearch', id: 227, maxLevel: 10, perLevel: 1 },
    { key: 'instructionChange', id: 8015, maxLevel: 5, perLevel: 1 },
  ],
  recipes: [
    { productId: 501, rate: RATE.basicPotion, materials: [material(1093), material(507)] },
    { productId: 503, rate: RATE.basicPotion, materials: [material(1093), material(508)] },
    { productId: 504, rate: RATE.basicPotion, materials: [material(1093), material(509)] },
    { productId: 505, rate: RATE.plain, materials: [material(1093), material(510), material(911)] },
    { productId: 605, rate: RATE.plain, materials: [material(713), material(970), material(708)] },
    { productId: 606, rate: RATE.plain, materials: [material(713), material(518), material(704)] },
    { productId: 7142, rate: RATE.plain, materials: [material(7141), material(7140), material(7143)] },
    { productId: 970, rate: RATE.alcohol, materials: [material(1092), material(713), material(905, 5), material(7033, 5)] },
    { productId: 7135, rate: RATE.bottle, materials: [material(713), material(1059), material(970)] },
    { productId: 7136, rate: RATE.bottle, materials: [material(713), material(929)] },
    { productId: 7137, rate: RATE.bottle, materials: [material(713), material(1032, 2)] },
    { productId: 7138, rate: RATE.bottle, materials: [material(713), material(1050), material(1051)] },
    { productId: 7139, rate: RATE.condensedWhite, materials: [material(713), material(950), material(1044), material(970)] },
    { productId: 545, rate: RATE.plain, materials: [material(1092), material(501), material(952)] },
    { productId: 546, rate: RATE.condensedYellow, materials: [material(1092), material(503), material(1017)] },
    { productId: 547, rate: RATE.condensedWhite, materials: [material(1092), material(504), material(1061)] },
    { productId: 12118, rate: RATE.plain, materials: [material(1093), material(716), material(1012, 2)] },
    { productId: 12119, rate: RATE.plain, materials: [material(1093), material(717), material(950, 3)] },
    { productId: 12120, rate: RATE.plain, materials: [material(1093), material(715), material(7126, 2)] },
    { productId: 12121, rate: RATE.plain, materials: [material(1093), material(717), material(1057, 3)] },
  ],
};

/** Trabalhar Ferro — `BS_IRON` (94). 45% at Nv.1, +5 a level, and no stat term. */
const IRON_TEMPERING: CraftingSkill = {
  key: 'iron',
  id: 94,
  aegisName: 'BS_IRON',
  maxLevel: 5,
  line: FERREIRO_LINE,
  catalysts: [MINI_FURNACE],
  levelChance: [45, 50, 55, 60, 65],
  recipes: [
    { productId: 998, materials: [material(1002)] },
  ],
};

/** Trabalhar Aço — `BS_STEEL` (95). 35% at Nv.1, +5 a level. */
const STEEL_TEMPERING: CraftingSkill = {
  key: 'steel',
  id: 95,
  aegisName: 'BS_STEEL',
  maxLevel: 5,
  line: FERREIRO_LINE,
  catalysts: [MINI_FURNACE],
  levelChance: [35, 40, 45, 50, 55],
  recipes: [
    { productId: 999, materials: [material(998, 5), material(1003)] },
  ],
};

/** Produzir Pedra Fundamental — `BS_ENCHANTEDSTONE` (96). 15% at Nv.1, +5 a level. */
const ENCHANTEDSTONE_CRAFT: CraftingSkill = {
  key: 'enchantedStone',
  id: 96,
  aegisName: 'BS_ENCHANTEDSTONE',
  maxLevel: 5,
  line: FERREIRO_LINE,
  catalysts: [MINI_FURNACE],
  levelChance: [15, 20, 25, 30, 35],
  recipes: [
    { productId: 994, materials: [material(990, 10)] },
    { productId: 995, materials: [material(991, 10)] },
    { productId: 996, materials: [material(992, 10)] },
    { productId: 997, materials: [material(993, 10)] },
    { productId: 1000, alwaysSucceeds: true, materials: [material(1001, 10)] },
  ],
};


/**
 * Farmacologia Avançada — bROWiki `/Farmacologia_Avançada`, read 30/12/2026.
 *
 * It never fails: the two formulas are compared to decide *how many* potions one
 * preparation hands back, between `max − 6` and `max`. The recipe's `difficulty` is the
 * page's "Taxa" column.
 *
 * The page carries a warning of its own — "As taxas das poções diferem da tabela do iRO" —
 * so the Taxa here is bROWiki's, the LATAM source, and not iRO's.
 *
 * **One divergence from rAthena, resolved in bROWiki's favour.** For the three elixirs
 * rAthena's `produce_db` lists 10× Tubo de Ensaio (1092) where bROWiki prints 10× Garrafa
 * Vazia (713). Every other material of all nineteen recipes agrees between the two.
 *
 * No catalyst: the page's Item field is "Ver tabela" and lists no Vasilha. The four books
 * are requisites that are not consumed, which is why none is a material here.
 */
const SPECIAL_PHARMACY: CraftingSkill = {
  key: 'specialPharmacy',
  id: 2497,
  aegisName: 'GN_S_PHARMACY',
  maxLevel: 10,
  line: BIOQUIMICO_LINE,
  catalysts: [],
  formula: 'specialPharmacy',
  // "Máx. de poções" by level, from the page's own table.
  maxYield: [7, 8, 8, 9, 9, 10, 10, 11, 11, 12],
  supportSkills: [
    // Fórmula A pays Pesquisa de Poções a flat five a level, and Proteção Química Total a
    // fresh 4..10 roll a level — which is what a `perLevel` of 0 means to `yieldOf`.
    { key: 'potionResearch', id: 227, maxLevel: 10, perLevel: 5 },
    { key: 'fullProtection', id: 479, maxLevel: 5, perLevel: 0 },
  ],
  recipes: [
    // Livro de Farmacologia
    { productId: 12428, difficulty: 10, materials: [material(1092, 10), material(504, 20), material(509, 10), material(970, 1)] },
    { productId: 12436, difficulty: 20, materials: [material(1092, 10), material(514, 10), material(518, 10), material(510, 10)] },
    { productId: 12437, difficulty: 30, materials: [material(1092, 10), material(7455, 5), material(656, 5), material(645, 5)] },
    { productId: 12475, difficulty: 40, materials: [material(1092, 10), material(610, 1), material(511, 20), material(522, 1), material(525, 5)] },
    { productId: 1100003, difficulty: 80, materials: [material(713, 10), material(1093, 5), material(11621, 15)] },
    { productId: 1100004, difficulty: 160, materials: [material(713, 10), material(1093, 5), material(11624, 15)] },
    { productId: 1100005, difficulty: 160, materials: [material(713, 10), material(1093, 5), material(11623, 10), material(11622, 10)] },
    { productId: 100231, difficulty: 160, materials: [material(1092, 10), material(607, 10), material(969, 5)] },
    { productId: 100232, difficulty: 120, materials: [material(1092, 10), material(507, 45), material(608, 5)] },
    { productId: 100233, difficulty: 120, materials: [material(1092, 10), material(510, 15), material(608, 5)] },
    // Livro de Genética Vegetal
    { productId: 6210, difficulty: 30, materials: [material(576, 10)] },
    { productId: 6211, difficulty: 30, materials: [material(1033, 10)] },
    { productId: 6212, difficulty: 15, materials: [material(921, 10), material(7033, 5), material(6244, 2)] },
    // Como aumentar sua Força
    { productId: 12422, difficulty: 10, materials: [material(713, 10), material(509, 10), material(7455, 1), material(528, 5)] },
    { productId: 12423, difficulty: 20, materials: [material(713, 10), material(509, 10), material(508, 10), material(7455, 1)] },
    { productId: 12424, difficulty: 40, materials: [material(713, 10), material(509, 15), material(522, 3), material(523, 1), material(7455, 1)] },
    // Como aumentar sua Energia
    { productId: 12425, difficulty: 10, materials: [material(713, 10), material(568, 10), material(514, 10), material(7453, 1)] },
    { productId: 12426, difficulty: 15, materials: [material(713, 10), material(518, 10), material(510, 10), material(7453, 1)] },
    { productId: 12427, difficulty: 20, materials: [material(713, 10), material(526, 10), material(510, 15), material(7453, 1)] },
  ],
};

/**
 * Culinária Avançada — bROWiki `/Culinária_Avançada`, read 30/12/2026.
 *
 * Two levels: the first makes one dish or fails, the second a batch of up to twelve.
 *
 * **bROWiki does not publish the item difficulty** — "O valor de dificuldade do item é
 * desconhecido." It is 15 for all six dishes, and that number is not a guess:
 *
 *  - iRO Wiki's `Mix_Cooking` prints an "Item Rate" column reading 15 on every dish;
 *  - rAthena hardcodes `difficulty += 15` for the six (`src/map/skill.cpp`), as do
 *    Hercules and the older forks.
 *
 * The two agree, which alone would not settle it — so the column was checked against the
 * sister skill `GN_MAKEBOMB`, where the constant *varies* (Apple 5, Coconut 10, Melon 10,
 * Pineapple 15, Banana 20) and iRO Wiki's column matches rAthena item for item. The column
 * is therefore this constant, transcribed faithfully where the values differ, and the flat
 * 15 is a real reading rather than a default standing in for one.
 *
 * `ItemLV = 27` in `produce_db` is **not** the difficulty: it is the client's recipe-group
 * marker for the cooking list, and it is 27 for all six.
 *
 * **bROWiki's own worked example contradicts its tier table**, and the table is the half
 * followed here: the example gives the top batch to a character whose Criação is forty
 * points *behind* the Dificuldade, which the table answers with five dishes. rAthena and
 * iRO Wiki both read the table's way round. `crafting.spec.ts` sets this out in full.
 *
 * The tiers below are bROWiki's and iRO Wiki's, which agree. rAthena's are narrower — its
 * top tier is `10 + rnd() % 2`, so 10 or 11, and it fails below −31 rather than −50. Three
 * published sources against one emulator, on a LATAM question: the wikis are followed.
 */
const MIXED_COOKING: CraftingSkill = {
  key: 'mixedCooking',
  id: 2495,
  aegisName: 'GN_MIX_COOKING',
  maxLevel: 2,
  line: BIOQUIMICO_LINE,
  // "1 Vasilha Melange" in the page's Item field. The Livro de Culinária Avançada (11022)
  // is a requisite that is not consumed, so it is not a cost.
  catalysts: [{ id: 6248, amount: 1 }],
  formula: 'mixedCooking',
  // Nv.1 makes one dish; Nv.2's own table says "10 pratos", with the top tier reaching 12.

  recipes: [
    { productId: 12429, difficulty: 15, materials: [material(6249, 1), material(6250, 1), material(6251, 1)] },
    { productId: 12430, difficulty: 15, materials: [material(6252, 3), material(6253, 2)] },
    { productId: 12431, difficulty: 15, materials: [material(6254, 2), material(6255, 1)] },
    { productId: 12432, difficulty: 15, materials: [material(6256, 3), material(6257, 2), material(6258, 1)] },
    { productId: 12433, difficulty: 15, materials: [material(6259, 3), material(507, 3), material(509, 3), material(510, 3), material(6255, 1)] },
    { productId: 12434, difficulty: 15, materials: [material(6260, 2), material(6261, 1), material(6262, 1)] },
  ],
};

export const CRAFTING_SKILLS: readonly CraftingSkill[] = [
  PREPARE_POTION, SPECIAL_PHARMACY, MIXED_COOKING, IRON_TEMPERING, STEEL_TEMPERING, ENCHANTEDSTONE_CRAFT,
];

/** The crafting skills this build's tree holds, in the order the panel offers them. */
export const craftingSkillsForClass = (classNames: Iterable<string> | undefined | null): readonly CraftingSkill[] => {
  if (!classNames) return [];
  const held = classNames instanceof Set ? classNames : new Set<string>(classNames);
  return CRAFTING_SKILLS.filter((skill) => held.has(skill.line as string));
};

export const recipeOf = (skill: CraftingSkill, productId: number): CraftingRecipe | undefined =>
  skill.recipes.find((recipe) => recipe.productId === productId);
