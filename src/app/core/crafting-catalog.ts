import { ClassName } from '../jobs/_class-name';
import { ALQUIMISTA_LINE, FERREIRO_LINE } from './crafting-gate';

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
export type CraftingSkillKey = 'pharmacy' | 'iron' | 'steel' | 'enchantedStone';

export interface CraftingSkill {
  key: CraftingSkillKey;
  /** In-game skill id, for the ragassets icon. */
  id: number;
  /** The aegis name, so a reader can find the skill in any server database. */
  aegisName: string;
  maxLevel: number;
  /** The classes whose tree holds it, after {@link CRAFTING_CLASS_LINES} has already passed. */
  classes: readonly ClassName[];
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
  formula?: 'pharmacy';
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
  classes: ALQUIMISTA_LINE,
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
  classes: FERREIRO_LINE,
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
  classes: FERREIRO_LINE,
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
  classes: FERREIRO_LINE,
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

export const CRAFTING_SKILLS: readonly CraftingSkill[] = [
  PREPARE_POTION, IRON_TEMPERING, STEEL_TEMPERING, ENCHANTEDSTONE_CRAFT,
];

/** The crafting skills this class's tree holds, in the order the panel offers them. */
export const craftingSkillsForClass = (className: ClassName): readonly CraftingSkill[] =>
  CRAFTING_SKILLS.filter((skill) => skill.classes.includes(className));

export const recipeOf = (skill: CraftingSkill, productId: number): CraftingRecipe | undefined =>
  skill.recipes.find((recipe) => recipe.productId === productId);
