import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ElementType } from '../constants/element-type.const';
import { ItemSubTypeId } from '../constants/item-sub-type.enum';
import { ItemTypeId } from '../constants/item.const';
import { deadPartners, plainText, printedDefense, printedMagicDefense } from '../core/__tests__/client-text';
import { equipStatusOf, makeCalculator } from '../core/__tests__/make-calculator';
import { ITEM_DB } from '../core/__tests__/worn-bonus';
import { CharacterBase, RoyalGuard, RuneKnight } from '../jobs';
import type { ItemModel } from '../models/item.model';
import { createMainModel } from '../utils';
import { latamItems } from '../ros/__tests__/ros-fixture';

/**
 * The whole item.json, held to the pt-BR client text. The items only the RO Stars server has, or
 * describes otherwise, are held to theirs in ros/store-item-effects.spec.ts.
 */
const texts: Record<number, { description?: string }> = JSON.parse(readFileSync('src/assets/demo/data/latam-items.json', 'utf8'));
const textOf = (id: number) => plainText(texts[id]?.description);
const gear = (Object.values(ITEM_DB) as ItemModel[]).filter(({ id, itemTypeId, itemSubTypeId }) => itemTypeId === ItemTypeId.ARMOR && itemSubTypeId !== ItemSubTypeId.Pet && texts[id]);

describe('the defence the client prints on each piece', () => {
  it('reads a printed line on nearly every piece', () => {
    expect(gear.length).toBeGreaterThan(2000);
    expect(gear.filter(({ id }) => printedDefense(textOf(id)) !== undefined).length / gear.length).toBeGreaterThan(0.99);
  });

  it('is the DEF of the record', () => {
    const wrong = gear.flatMap(({ id, name, defense }) => {
      const printed = printedDefense(textOf(id));
      return printed !== undefined && printed !== (defense ?? 0) ? [`${id} ${name}: text ${printed}, record ${defense}`] : [];
    });

    expect(wrong).toEqual([]);
  });

  it('is the DEFM of the record, with no condition on it', () => {
    const wrong = gear.flatMap(({ id, name, script }) => {
      const printed = printedMagicDefense(textOf(id));
      return printed && !script.mdef?.includes(printed) ? [`${id} ${name}: text ${printed}, record ${script.mdef}`] : [];
    });

    expect(wrong).toEqual([]);
  });

  it('is on the record only when the text gives any', () => {
    // 2153 Guarda Imperial prints its DEFM as a second "DEF:", "DEF: 120 DEF: 5".
    const unfounded = gear.filter(({ id, script }) => script.mdef?.some((value) => /^\d+$/.test(value)) && !/DEFM/.test(textOf(id).replace(/DEFM *: *0\b/, '')));

    expect(unfounded.map(({ id }) => id)).toEqual([2153]);
  });
});

describe('the partners the sets name', () => {
  /**
   * None of these is in the LATAM client, so there is no pt-BR text to read the partner from and
   * no reader can pick the item. The day one ships, its set has to be read against its text.
   */
  const WITHOUT_TEXT = [
    '19024: Feather Beret', '22264: Sealed Boss Ygnizem Card', '28502: Glasses', '420129: Bangungot Agimat Tattoo',
    '420425: Glasses', '470095: Sealed Dark Lord Card', '480445: Costume Walking Enjoy A-Ji', '490360: Dark Shield',
  ];

  it('exist, for every item the LATAM client has', () => {
    const dead = deadPartners(Object.values(latamItems), latamItems);

    expect(dead).toEqual(WITHOUT_TEXT);
    expect(WITHOUT_TEXT.filter((line) => texts[parseInt(line, 10)])).toEqual([]);
  });
});

type Doll = Record<string, number | string>;
const statusOf = (doll: Doll, cls?: CharacterBase) =>
  equipStatusOf(makeCalculator(ITEM_DB, cls), { ...createMainModel(), level: 210, ...doll });

/** What the partner adds, over the two sides of the set worn apart. */
const setOf = (own: Doll, partner: Doll): Record<string, number> => {
  const [both, one, other, none] = [{ ...own, ...partner }, own, partner, {}].map((doll) => statusOf(doll));
  return Object.fromEntries(Object.keys(both)
    .map((key) => [key, (both[key] || 0) - (one[key] || 0) - (other[key] || 0) + (none[key] || 0)] as const)
    .filter(([, value]) => Math.abs(value) > 1e-9));
};

describe('sets whose partner had a name no item carries', () => {
  const temporal = { p_pene_race_brute: 20, p_pene_race_demon: 20 };
  const boot = (id: number) => ({ boot: id, bootRefine: 11 });
  const armor = (id: number) => ({ armor: id, armorRefine: 10 });
  const shadow = (slots: Record<string, number>, refine: number): Doll =>
    Object.fromEntries(Object.entries(slots).flatMap(([slot, id]) => [[slot, id], [`${slot}Refine`, refine]]));
  const bearer = { shadowArmor: 24180, shadowBoot: 24181, shadowShield: 24182, shadowWeapon: 24183, shadowEarring: 24184 };
  const allStatus = { allStatus: 1, str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 };
  const rifle = { weapon: 810009, weaponRefine: 10 };

  it.each<[string, Doll, Doll, Record<string, number>]>([
    ['Adaga Negra + Gato Preto', { weapon: 13061 }, { accRight: 2747 }, { matk: 5, hit: 5, spCost__2292: -20, spCost__2293: -20 }],
    ['Armadura Temporal FOR + Bota Modificada FOR', armor(15278), boot(22113), { atkPercent: 10, ...temporal }],
    ['Armadura Temporal FOR + Bota Temporal FOR', armor(15278), boot(22006), { atkPercent: 10, ...temporal }],
    ['Armadura Temporal VIT + Bota Modificada VIT', armor(15347), boot(22116), { hpPercent: 10, ...temporal }],
    ['Armadura Temporal AGI + Bota Modificada AGI', armor(15353), boot(22115), { aspd: 1, ...temporal }],
    ['Armadura Temporal DES + Bota Modificada DES', armor(15354), boot(22117), { range: 5, ...temporal }],
    ['Chapéu Símbolo da Força + Quatrilho', { headUpper: 19263 }, { weapon: 1527, weaponRefine: 10 }, { 2330: 35 }],
    ['the same with the newer Quatrilho', { headUpper: 19263 }, { weapon: 16024, weaponRefine: 10 }, { 2330: 35 }],
    ['Chapéu Símbolo do Poder + Katar de Cinzas', { headUpper: 19300 }, { weapon: 28000, weaponRefine: 10 }, { atk: 100 }],
    ['Katar Real + the two pieces of Schmidt', { weapon: 28046, weaponRefine: 10 }, { armor: 15388, armorRefine: 0, garment: 15389, garmentRefine: 0 },
      { atk: 30, chance__range: 10 }],
    ['Manopla Sombria da Erva + Colar and Brinco', shadow({ shadowWeapon: 24569 }, 5), shadow({ shadowPendant: 24570, shadowEarring: 24571 }, 5), { 2483: 15 }],
    ['Colar Sombrio de Heimdall + Autoportante, refines at 44', shadow({ shadowPendant: 24321 }, 4), shadow(bearer, 8), allStatus],
    ['the same, refines at 54', shadow({ shadowPendant: 24321 }, 9), shadow(bearer, 9), { ...allStatus, hpPercent: -6 }],
    ['Cordão do Guerrilheiro + Rifle Primordial-LT', { accRight: 490185 }, rifle, { p_size_all: 15, aspdPercent: 10, 5410: 10, 5411: 10 }],
    ['the same with the rifle at grade C', { accRight: 490185 }, { ...rifle, weaponGrade: 'C' },
      { p_size_all: 15, aspdPercent: 10, 5410: 20, 5411: 20, pow: 5, pAtk: 5 }],
    ['Esfíngico Ilusional + Sobrevivente Ilusional, described by the staff', { weapon: 2039, weaponRefine: 11 }, { garment: 20847, garmentRefine: 11 },
      { 2211: 10, 2212: 40, m_my_element_wind: 10, m_my_element_dark: 10, m_my_element_fire: 10 }],
  ])('%s', (_name, own, partner, expected) => {
    expect(setOf(own, partner)).toEqual(expected);
  });

  it('pays Snorkel only with both pieces', () => {
    const snorkel = (doll: Doll) => {
      const { aspdPercent = 0, cri_race_fish = 0 } = statusOf({ headMiddle: 19162, ...doll });
      return { aspdPercent, cri_race_fish };
    };

    expect(snorkel({ armor: 15174, garment: 20819 })).toEqual({ aspdPercent: 10, cri_race_fish: 50 });
    expect(snorkel({ armor: 15174 })).toEqual({ aspdPercent: 0, cri_race_fish: 0 });
    expect(snorkel({ garment: 20819 })).toEqual({ aspdPercent: 0, cri_race_fish: 0 });
  });

  it.each([[1773, 1746], [1774, 1718], [1774, 1726]])('pays the set of arrow %i once, from bow %i', (ammo, weapon) => {
    expect(setOf({ ammo }, { weapon })).toEqual({ range: 50 });
  });
});

describe('sets that lacked a line of their text', () => {
  const goibne = { armor: 2354, boot: 2419, garment: 2520 };
  const shadow = (id: number, refine: number): Doll => ({ shadowPendant: id, shadowPendantRefine: refine });
  const bearer = (refine: number): Doll => Object.fromEntries(
    Object.entries({ shadowArmor: 24180, shadowBoot: 24181, shadowShield: 24182, shadowWeapon: 24183, shadowEarring: 24184 })
      .flatMap(([slot, id]) => [[slot, id], [`${slot}Refine`, refine]]));
  const allStatus = { allStatus: 1, str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 };
  const manteau = (refine: number) => ({ garment: 20847, garmentRefine: refine });
  const rod = (refine: number) => ({ weapon: 1620, weaponRefine: refine });

  it.each<[string, Doll, Doll, Record<string, number>]>([
    ['Diadema de Fricca, nothing refined', { headUpper: 5124 }, { armor: 2353, shield: 2115 }, { def: 2, mdef: 5 }],
    ['the same with the headgear at +4 and the shield at +7', { headUpper: 5124, headUpperRefine: 4 }, { armor: 2353, shield: 2115, shieldRefine: 7 },
      { def: 2 - 4 - 7, mdef: 5 + 4 + 7 }],
    ['Diadema de Fricca without the armour', { headUpper: 5124, headUpperRefine: 4 }, { shield: 2115, shieldRefine: 7 }, {}],
    ['Elmo de Goibne', { headUpper: 5128 }, goibne,
      { vit: 5, def: 5, mdef: 15, hpPercent: 15, spPercent: 5, subele_wind: 10, subele_fire: 10, subele_water: 10, subele_earth: 10 }],
    ['Elmo de Goibne without the boots', { headUpper: 5128 }, { ...goibne, boot: undefined }, {}],
    ['Gato Preto + Anel dos Gatunos', { accRight: 2747 }, { accLeft: 2620 }, { hit: 3, vct: 3, p_size_l: 8 }],
    ['[Aluguel] Snorkel + Roupa de Borracha', { headMiddle: 19275 }, { armor: 15210 }, { perfectDodge: 15, vct: 30 }],
    ['[Aluguel] Snorkel + Cilindro de Oxigênio', { headMiddle: 19275 }, { garment: 20855 }, { aspd: 2 }],
    ['[Aluguel] Snorkel + both', { headMiddle: 19275 }, { armor: 15210, garment: 20855 },
      { perfectDodge: 15, vct: 30, aspd: 2, aspdPercent: 15, cri_race_fish: 30, p_race_fish: 25, m_race_fish: 25 }],
    ['[Aluguel] Snorkel + the permanent pieces', { headMiddle: 19275 }, { armor: 15174, garment: 20819 }, {}],
    ['Colar Sombrio Autoportante, refines at 44', shadow(24185, 4), bearer(8), allStatus],
    ['the same, refines at 45', shadow(24185, 5), bearer(8), { ...allStatus, hpPercent: 45 - 60 }],
    ['the same, refines at 60', shadow(24185, 10), bearer(10), allStatus],
    ['Sobrevivente Ilusional: the delay follows the weapon', manteau(0), rod(9), { hp: 1000, matk: 20 * 9 - 50, acd: 9 }],
    ['Sobrevivente Ilusional: the resistance follows the garment', manteau(9), rod(0), { hp: 1000, matk: -50, subele_neutral: 4 }],
    ['Sobrevivente Ilusional: the resistance stops at +10', manteau(14), rod(0), { hp: 1000, matk: -50, subele_neutral: 5 }],
  ])('%s', (_name, own, partner, expected) => {
    expect(setOf(own, partner)).toEqual(expected);
  });

  it('leaves the DEF +2 of the Fricca set off the shield, whose text has none', () => {
    expect(statusOf({ shield: 2115 }).def - statusOf({}).def).toBe(ITEM_DB[2115].defense);
  });
});

describe('effects of a piece on its own', () => {
  it.each<[string, Doll, Record<string, number>]>([
    ['Adaga Negra +5', { weapon: 13061, weaponRefine: 5 }, { 2284: 30, atkPercent: 0, matk: 0 }],
    // "A cada refino a partir do +6": the sixth refine is the first that counts.
    ['Adaga Negra +6', { weapon: 13061, weaponRefine: 6 }, { 2284: 32, atkPercent: 0, matk: 3 }],
    ['Adaga Negra +10', { weapon: 13061, weaponRefine: 10 }, { 2284: 40, atkPercent: 0, matk: 15 }],
    ['Katar Real +8', { weapon: 28046, weaponRefine: 8 }, { atk: 32, atkPercent: 5, 2036: 0, 2037: 0, p_race_undead: 0 }],
    ['Katar Real +11', { weapon: 28046, weaponRefine: 11 }, { atk: 44, atkPercent: 5, 2036: 20, 2037: 20, p_race_undead: 20, p_race_angel: 20 }],
    ['Diadema Atemporal +10', { headUpper: 18551, headUpperRefine: 10 }, { acd: 0, fct: 0.5 }],
    ['Diadema Atemporal +11', { headUpper: 18551, headUpperRefine: 11 }, { acd: 15, fct: 0.5 }],
    ['Esfíngico Ilusional +0', { weapon: 2039 }, { dex: 2, int: 6 }],
    ['Esfíngico Ilusional +7', { weapon: 2039, weaponRefine: 7 }, { dex: 5, int: 9 }],
    ['Esfíngico Ilusional +14', { weapon: 2039, weaponRefine: 14 }, { dex: 7, int: 11 }],
    ['Quatrilho', { weapon: 1527 }, { p_element_earth: 10, p_element_undead: 10, p_race_demihuman: 10, p_race_player_human: 10 }],
    ['the newer Quatrilho', { weapon: 16024 }, { p_element_earth: 10, p_element_undead: 10, p_race_demihuman: 10, p_race_player_human: 10 }],
    ['Cilindro de Oxigênio +7', { garment: 20819, garmentRefine: 7 }, { flee: 19, hit: 7 }],
    ['[Aluguel] Cilindro de Oxigênio', { garment: 20855 }, { flee: 30, hit: 30 }],
  ])('%s', (_name, doll, expected) => {
    const [worn, bare] = [statusOf(doll), statusOf({})];

    expect(Object.fromEntries(Object.keys(expected).map((key) => [key, (worn[key] || 0) - (bare[key] || 0)]))).toEqual(expected);
  });

  it.each([20748, 20749])('gives each attribute of Manto dos Esquecidos (%i) its own lines, from 90', (garment) => {
    const at = (stats: Doll, garmentRefine: number) => {
      const { matk = 0, subele_neutral = 0 } = statusOf({ garment, garmentRefine, ...stats });
      return { matk, subele_neutral };
    };

    expect(at({ int: 90, vit: 1 }, 10)).toEqual({ matk: 10 + 2 * 10, subele_neutral: 0 });
    expect(at({ int: 89, vit: 90 }, 7)).toEqual({ matk: 0, subele_neutral: 3 });
    expect(at({ int: 89, vit: 90 }, 8)).toEqual({ matk: 0, subele_neutral: 6 });
    expect(at({ int: 89, vit: 90 }, 10)).toEqual({ matk: 0, subele_neutral: 10 });
  });
});

describe('the armour property a set gives', () => {
  const elementOf = (doll: Doll, cls?: CharacterBase) => {
    const calc: any = makeCalculator(ITEM_DB, cls);
    calc.loadItemFromModel({ ...createMainModel(), ...doll }).prepareAllItemBonus();
    return calc.armorElement;
  };

  it('is Holy with Carta Archdam and its three partners, for Templários and evolutions', () => {
    const cards = { armor: 2319, armorCard: 4371, headUpper: 5171, headUpperCard: 4311, accRight: 2608, accRightCard: 4331, boot: 2421, bootCard: 4319 };

    expect(elementOf(cards, new RoyalGuard())).toBe(ElementType.Holy);
    expect(elementOf(cards, new RuneKnight())).toBe(ElementType.Neutral);
    expect(elementOf({ ...cards, bootCard: undefined }, new RoyalGuard())).toBe(ElementType.Neutral);
  });

  it('is Water with the three rental diving pieces, and not with the permanent ones', () => {
    expect(elementOf({ headMiddle: 19275, armor: 15210, garment: 20855 })).toBe(ElementType.Water);
    expect(elementOf({ headMiddle: 19275, armor: 15174, garment: 20819 })).toBe(ElementType.Neutral);
    expect(elementOf({ headMiddle: 19275, armor: 15210 })).toBe(ElementType.Neutral);
  });

  it('stays out of Manto de Batalha do Feiticeiro and Manto do Médico, whose Ghost is a 3% chance when hit', () => {
    expect(elementOf({ armor: 2379, boot: 2437, garment: 2539 })).toBe(ElementType.Neutral);
    expect(elementOf({ armor: 2380, boot: 2437, garment: 2539 })).toBe(ElementType.Neutral);
  });
});
