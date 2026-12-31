import { readFileSync } from 'node:fs';
import { PetLoyalty } from 'src/app/constants';
import { CharacterBase } from 'src/app/jobs';
import { createMainModel } from 'src/app/utils';
import { equipStatusOf, makeCalculator } from './make-calculator';

/**
 * Equip a handful of pieces by id and read the summed equipment bonus back.
 *
 * Complements make-calculator.ts: that one builds the Calculator, this one fills the doll.
 * A spec that only cares about one boot should not have to spell out the model, the item
 * type/subtype each slot expects, and the refine fields — it says `wornBonus({ boot, refine })`
 * and asserts on the keys.
 *
 * Only the slots the item specs actually use are here. Adding one is a two-line change; a
 * spec needing something stranger (two weapons, a real class, base stats) should build its
 * own, the way cinzas-helm-sets and cachecol-schmidt-sets do.
 */

const db = JSON.parse(readFileSync('src/assets/demo/data/item.json', 'utf8'));

/** A db record carrying the type/subtype its model slot expects. */
const withSlot = (id: number, itemTypeId: number, itemSubTypeId: number) => ({
  ...db[id],
  itemTypeId,
  itemSubTypeId,
});

export interface Worn {
  weapon?: number;
  weaponRefine?: number;
  weaponGrade?: string;
  weaponCard?: number;
  /** Sockets 1-4 of the weapon, for the sets whose partners are all weapon cards. */
  weaponCards?: number[];
  /** Enchant slots of the weapon, by enchant item id. */
  weaponEnchants?: number[];
  headUpper?: number;
  headUpperRefine?: number;
  headUpperGrade?: string;
  /** Enchant slots 1-3 of the upper head gear, by enchant item id. */
  headUpperEnchants?: number[];
  headUpperCard?: number;
  headMiddle?: number;
  headLower?: number;
  armor?: number;
  armorRefine?: number;
  armorCard?: number;
  boot?: number;
  bootRefine?: number;
  bootGrade?: string;
  /** Enchant slots 1-3 of the shoes, by enchant item id. */
  bootEnchants?: number[];
  bootCard?: number;
  accRight?: number;
  accRightCard?: number;
  /** Enchant slots 1-3 of the right accessory, by enchant item id. */
  accRightEnchants?: number[];
  accLeft?: number;
  accLeftCard?: number;
  /** Enchant slots 1-3 of the left accessory, by enchant item id. */
  accLeftEnchants?: number[];
  garment?: number;
  garmentRefine?: number;
  garmentGrade?: string;
  garmentCard?: number;
  shield?: number;
  shieldRefine?: number;
  shieldGrade?: string;
  shieldCard?: number;
  /** Base attributes, for the cards gated on one ("FOR base 80 ou mais:"). */
  stats?: Partial<Record<'str' | 'agi' | 'vit' | 'int' | 'dex' | 'luk', number>>;
  /** Pet egg id, for the combos that pair a piece of gear with a summoned pet. */
  pet?: number;
  /** Intimacy of that pet. Left out, the engine applies its own default, Alta. */
  petLoyalty?: PetLoyalty;
  /** Base level, for the cards gated on it ("Nv. base 100 ou maior:"). Defaults to 200. */
  level?: number;
  /** Class level, for the pieces gated on it. */
  jobLevel?: number;
  /** The character wearing all this, for the cards gated on a class lineage. */
  cls?: CharacterBase;
}

/** Build the calculation with just these pieces and hand back the summed equipment bonus. */
export function wornBonus(worn: Worn): Record<string, number> {
  const items: Record<number, any> = {};
  const model: any = createMainModel();
  model.level = worn.level ?? 200;
  if (worn.jobLevel) model.jobLevel = worn.jobLevel;
  Object.assign(model, worn.stats ?? {});

  if (worn.weapon) {
    items[worn.weapon] = db[worn.weapon];
    model.weapon = worn.weapon;
    model.weaponRefine = worn.weaponRefine ?? 0;
    if (worn.weaponGrade) model.weaponGrade = worn.weaponGrade;
    // Enchants ride the same slot. The weapon's fields are 0-based, unlike the head and
    // boot ones below — `weaponEnchant0` is the first slot the UI shows.
    (worn.weaponEnchants ?? []).forEach((enchant, i) => {
      items[enchant] = db[enchant];
      model[`weaponEnchant${i}`] = enchant;
    });
  }
  if (worn.weaponCard) {
    items[worn.weaponCard] = withSlot(worn.weaponCard, 6, 0);
    model.weaponCard1 = worn.weaponCard;
  }
  (worn.weaponCards ?? []).forEach((card, i) => {
    items[card] = withSlot(card, 6, 0);
    model[`weaponCard${i + 1}`] = card;
  });
  if (worn.headUpper) {
    items[worn.headUpper] = withSlot(worn.headUpper, 2, 512);
    model.headUpper = worn.headUpper;
    model.headUpperRefine = worn.headUpperRefine ?? 0;
    if (worn.headUpperGrade) model.headUpperGrade = worn.headUpperGrade;
    // Enchants ride the same slot, one model field per position (1-based, like the UI).
    (worn.headUpperEnchants ?? []).forEach((enchant, i) => {
      items[enchant] = db[enchant];
      model[`headUpperEnchant${i + 1}`] = enchant;
    });
  }
  if (worn.headUpperCard) {
    items[worn.headUpperCard] = withSlot(worn.headUpperCard, 6, 0);
    model.headUpperCard = worn.headUpperCard;
  }
  if (worn.headMiddle) {
    items[worn.headMiddle] = withSlot(worn.headMiddle, 2, 512);
    model.headMiddle = worn.headMiddle;
  }
  if (worn.headLower) {
    items[worn.headLower] = withSlot(worn.headLower, 2, 512);
    model.headLower = worn.headLower;
  }
  if (worn.armor) {
    items[worn.armor] = withSlot(worn.armor, 2, 513);
    model.armor = worn.armor;
    model.armorRefine = worn.armorRefine ?? 0;
  }
  if (worn.armorCard) {
    items[worn.armorCard] = withSlot(worn.armorCard, 6, 0);
    model.armorCard = worn.armorCard;
  }
  if (worn.boot) {
    items[worn.boot] = withSlot(worn.boot, 2, 516);
    model.boot = worn.boot;
    model.bootRefine = worn.bootRefine ?? 0;
    if (worn.bootGrade) model.bootGrade = worn.bootGrade;
    // Enchants ride the same slot, one model field per position (1-based, like the UI).
    (worn.bootEnchants ?? []).forEach((enchant, i) => {
      items[enchant] = db[enchant];
      model[`bootEnchant${i + 1}`] = enchant;
    });
  }
  if (worn.bootCard) {
    items[worn.bootCard] = withSlot(worn.bootCard, 6, 0);
    model.bootCard = worn.bootCard;
  }
  if (worn.accRight) {
    items[worn.accRight] = withSlot(worn.accRight, 2, 510);
    model.accRight = worn.accRight;
    // Enchants ride the same slot, one model field per position (1-based, like the UI).
    (worn.accRightEnchants ?? []).forEach((enchant, i) => {
      items[enchant] = db[enchant];
      model[`accRightEnchant${i + 1}`] = enchant;
    });
  }
  if (worn.accRightCard) {
    items[worn.accRightCard] = withSlot(worn.accRightCard, 6, 0);
    model.accRightCard = worn.accRightCard;
  }
  if (worn.accLeft) {
    items[worn.accLeft] = withSlot(worn.accLeft, 2, 511);
    model.accLeft = worn.accLeft;
    (worn.accLeftEnchants ?? []).forEach((enchant, i) => {
      items[enchant] = db[enchant];
      model[`accLeftEnchant${i + 1}`] = enchant;
    });
  }
  if (worn.accLeftCard) {
    items[worn.accLeftCard] = withSlot(worn.accLeftCard, 6, 0);
    model.accLeftCard = worn.accLeftCard;
  }
  if (worn.garment) {
    items[worn.garment] = withSlot(worn.garment, 2, 515);
    model.garment = worn.garment;
    model.garmentRefine = worn.garmentRefine ?? 0;
    if (worn.garmentGrade) model.garmentGrade = worn.garmentGrade;
  }
  if (worn.garmentCard) {
    items[worn.garmentCard] = withSlot(worn.garmentCard, 6, 0);
    model.garmentCard = worn.garmentCard;
  }
  if (worn.shield) {
    items[worn.shield] = withSlot(worn.shield, 2, 514);
    model.shield = worn.shield;
    model.shieldRefine = worn.shieldRefine ?? 0;
    if (worn.shieldGrade) model.shieldGrade = worn.shieldGrade;
  }
  if (worn.shieldCard) {
    items[worn.shieldCard] = withSlot(worn.shieldCard, 6, 0);
    model.shieldCard = worn.shieldCard;
  }
  // The egg goes in without `withSlot`: a pet record already carries the type/subtype its
  // model slot expects. The tier is only written when a spec names one, so an unset
  // `petLoyalty` keeps whatever default the engine applies.
  if (worn.pet) {
    items[worn.pet] = db[worn.pet];
    model.pet = worn.pet;
    if (worn.petLoyalty) model.petLoyalty = worn.petLoyalty;
  }

  return equipStatusOf(makeCalculator(items, worn.cls), model);
}

/** The raw item.json, for specs that assert on a record rather than on a bonus. */
export const ITEM_DB = db;

// Weapons used only as card carriers / weapon-class conditions.
export const ESPADA_2H = 1160; // Espada Larga — twohandSword
export const MACHADO_2H = 1371; // Machado do Apocalipse — twohandAxe
export const ESPADA_1H = 1123; // Haedonggum — sword
export const FACA_3 = 1201; // Faca [3] — three card sockets, so a whole weapon set fits
export const LIVRO = 1551; // Bíblia — book

// Inert hosts, used only to open a card socket: every one of these has an empty script, so
// whatever a card spec reads back came from the card.
export const ARMADURA = 2319; // Jaqueta Brilhante
export const ESCUDO = 2123; // Travessa de Orleans
export const CAPA = 2515; // Asa de Águia
export const CALCADO = 2421; // Sapatos das Valquírias
export const ELMO = 5171; // Elmo das Valquírias
export const ACESSORIO_D = 2983; // Broche Demoníaco
export const ACESSORIO_E = 2976; // Lampião das Trevas

/** `totalEquipStatus` already starts at DEFAULT_PERFECT_HIT; an item adds on top. */
export const BASE_PERFECT_HIT = 5;
