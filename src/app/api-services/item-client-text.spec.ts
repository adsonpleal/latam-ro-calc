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
    ['Adaga Negra + Gato Preto', { weapon: 13061 }, { accRight: 2747 }, { matk: 5, hit: 5 }],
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
