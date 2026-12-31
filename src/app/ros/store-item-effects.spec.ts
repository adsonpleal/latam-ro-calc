import { describe, expect, it } from 'vitest';
import { ElementType } from '../constants/element-type.const';
import { ItemTypeId } from '../constants/item.const';
import { INERT_MONSTER, makeCalculator } from '../core/__tests__/make-calculator';
import { CalculatorController } from '../core/calculator-controller';
import { ITEM_DB, Worn, wornBonus } from '../core/__tests__/worn-bonus';
import { ArchMage, AssassinCross, RoyalGuard, RuneKnight } from '../jobs';
import { createMainModel } from '../utils';
import { latamItems, readItemDescriptions, rosContext, rosData } from './__tests__/ros-fixture';

/** What the store sells, held to the client text the store shows for it. */
const { items, catalog } = rosContext;
const texts = readItemDescriptions();
const textOf = (id: number) => (catalog.description(id, texts[id]) ?? '').replace(/\^[0-9a-fA-F]{6}/g, '');
const gear = rosData.store.map(({ id }) => items[id]).filter((item) => item?.itemTypeId === ItemTypeId.ARMOR);

describe('the defence printed on each piece the store sells', () => {
  it('is the DEF of the record', () => {
    const wrong = gear.flatMap(({ id, name, defense }) => {
      const printed = /\b(?:DEF|Defense) *: *(\d+)/.exec(textOf(id))?.[1];
      return printed && Number(printed) !== (defense ?? 0) ? [`${id} ${name}: text ${printed}, record ${defense}`] : [];
    });

    expect(wrong).toEqual([]);
  });

  it('is the DEFM of the record, with no condition on it', () => {
    const wrong = gear.flatMap(({ id, name, script }) => {
      const printed = /\bDEFM: *([1-9]\d*)/.exec(textOf(id))?.[1] ?? /\bMDEF *\+ *(\d+)/.exec(textOf(id))?.[1];
      return printed && !script.mdef?.includes(printed) ? [`${id} ${name}: text ${printed}, record ${script.mdef}`] : [];
    });

    expect(wrong).toEqual([]);
  });

  it('counts on the two headgears only the ROS client describes, and in ROS alone', () => {
    expect(items[18894]).toMatchObject({ defense: 5, script: { subrace_demihuman: ['5'], subrace_player_human: ['5'] } });
    expect(items[5387]).toMatchObject({ defense: 1, script: { mdef: ['5'] } });
    expect(latamItems[18894].defense).toBe(0);
    expect(latamItems[5387].script).toEqual({});
  });
});

describe('the sets of the store', () => {
  it('names no partner that does not exist', () => {
    const plain = (name: string) => name.replace(/\[\d]$/, '').trim();
    const known = new Set(Object.values<any>(latamItems).map((item) => plain(item.enName ?? item.name)));
    const dead = rosData.store.flatMap(({ id }) => {
      const script = JSON.stringify(items[id]?.script ?? {});
      const names = [...script.matchAll(/EQUIP\[(.+?)]/g)].flatMap(([, group]) => group.split(/&&|\|\|/));
      const ids = [...script.matchAll(/EQUIP_ID\[(.+?)]/g)].flatMap(([, group]) => group.split(/&&|\|\|/));
      return [...names.filter((name) => !known.has(name)), ...ids.filter((partner) => !latamItems[Number(partner)])].map((partner) => `${id}: ${partner}`);
    });

    expect(dead).toEqual([]);
  });

  /** What the partner adds, over the two pieces worn apart. */
  const setOf = (a: Worn, b: Worn): Record<string, number> => {
    const [both, one, other, none] = [{ ...a, ...b }, a, b, {}].map((worn) => wornBonus({ level: 150, cls: new RoyalGuard(), ...worn }));
    return Object.fromEntries(Object.keys(both).map((key) => [key, both[key] - one[key] - other[key] + none[key]]).filter(([, value]) => value));
  };

  it.each<[string, Worn, Worn, Record<string, number>]>([
    ['Vestimenta Arrogante + Capa do Marquês', { armor: 15146, armorRefine: 4 }, { garment: 2525 }, { flee: 14, spPercent: 14 }],
    ['the same with the older Capa do Marquês', { armor: 15146, armorRefine: 4 }, { garment: 2507 }, { flee: 14, spPercent: 14 }],
    ['Vestimenta Arrogante + Capa do Sobrevivente', { armor: 15146, armorRefine: 4 }, { garment: 2509 }, { hpPercent: 14, matkPercent: 6 }],
    ['Vestimenta Exuberante + Manteau de Morrigane', { armor: 15147, armorRefine: 4 }, { garment: 2519 },
      { luk: 7, cri: 14, p_pene_race_demihuman: 15, p_pene_race_player_human: 15, p_pene_race_demon: 15, p_pene_race_undead: 15 }],
    ['Vestimenta Exuberante + Manto das Valquírias', { armor: 15147, armorRefine: 4 }, { garment: 2524 },
      { hpPercent: 14, p_class_all: 6, p_pene_race_demihuman: 15, p_pene_race_player_human: 15, p_pene_race_demon: 15, p_pene_race_undead: 15 }],
    ['Vestimenta Atraente + Capa do Marquês', { armor: 15163, armorRefine: 4 }, { garment: 2525 }, { vct: 8 }],
    ['Vestimenta Consulente + Manteau de Morrigane', { armor: 15164, armorRefine: 4 }, { garment: 2519 }, { agi: 4, flee: 8 }],
    ['Vestimenta Consulente + Manto das Valquírias', { armor: 15164, armorRefine: 4 }, { garment: 2524 },
      { vit: 9, luk: 4, subele_fire: 10, subele_dark: 10, subele_neutral: 10 }],
    ['Armadura de Diabolus + Anel de Diabolus', { armor: 2375 }, { accRight: 2729 }, { p_class_all: 3, matkPercent: 3 }],
    ['Manto de Diabolus + Anel de Diabolus', { armor: 2374 }, { accRight: 2729 }, { p_class_all: 3, matkPercent: 3 }],
    ['Capa + Bastão do Sobrevivente, up to +10 each', { garment: 2509, garmentRefine: 12 }, { weapon: 1620, weaponRefine: 12 }, { hp: 300, matkPercent: 5, subele_neutral: 30 }],
    ['Bola de Ferro Ensanguentada + Grilhões', { accRight: 2655 }, { boot: 2408 }, { atk: 50 }],
    ['Travessa + Luvas de Orleans', { shield: 2123 }, { accRight: 2701 }, { vct: 10 }],
    ['Escudo Farpado + Chifres de Bisão', { shield: 2124 }, { accRight: 2702 }, { aspdPercent: 10 }],
    ['Sapatos da Maré + Cachecol de Lã', { boot: 2424 }, { garment: 2528 }, { hpPercent: 10, hpRecovRate: 5 }],
    ['Motor + Colete Excelion', { garment: 20773 }, { armor: 15128 }, { acd: 20, perfectDodge: 6 }],
  ])('%s', (_name, a, b, expected) => {
    expect(setOf(a, b)).toEqual(expected);
  });

  it('pays the level 130 half of the Excelion set from level 130', () => {
    expect(setOf({ garment: 20773, level: 129 }, { armor: 15128, level: 129 })).toEqual({ acd: 10 });
  });

  it('pays no set twice when both pieces describe it', () => {
    expect(setOf({ boot: 22006 }, { garment: 20718 })).toEqual({ hpPercent: 15, spPercent: 5 });
    expect(setOf({ boot: 22006 }, { garment: 20717 })).toEqual({ hpPercent: 15, spPercent: 5 });
    expect(wornBonus({ weapon: 1208, weaponCards: [31024, 31026] }).aspd - wornBonus({ weapon: 1208, weaponCards: [31026] }).aspd).toBe(1);
  });
});

describe('effects of one piece', () => {
  it.each<[string, Worn, Record<string, number>]>([
    ['Infiltrador', { weapon: 1266 }, { flee: 5, def: 3, perfectDodge: 2 }],
    ['Gungnir', { weapon: 1418 }, { perfectHit: 25, hit: 30 }],
    ['Enciclopédia, by LUK', { weapon: 1564, stats: { luk: 50 } }, { cri: 30 }],
    ['Death Note', { weapon: 1565 }, { luk: -20, int: 3, str: 3 }],
    ['Cajado Perfurador, by refine', { weapon: 1626, weaponRefine: 4 }, { m_pene_class_all: 14 }],
    ['Meuchler-OS, attack speed at +7', { weapon: 28038, weaponRefine: 7 }, { aspdPercent: 7, atkPercent: 3 }],
    ['Luva de Combo', { weapon: 1822 }, { 263: 15, 272: 15, 273: 20 }],
    ['Bolsa Quadrada Vermelha', { weapon: 16001 }, { 230: 20, hp: 200 }],
    ['Broca', { weapon: 1415 }, { p_pene_class_normal: 100, p_element_neutral: 25 }],
    ['Lança de Caça', { weapon: 1422 }, { p_pene_race_brute: 100, p_pene_race_player_doram: 100 }],
    ['Lança Gigante, below 120 STR', { weapon: 1490, stats: { str: 119 } }, { aspd: -10, cd__397: -20, atk: 0 }],
    ['Lança Gigante, at 120 STR', { weapon: 1490, stats: { str: 120 } }, { atk: 300 }],
    ['Luva de Shura, below 120 STR', { accRight: 2894, stats: { str: 119 } }, { hpPercent: -6, spPercent: 6, atk: 0 }],
    ['Luva de Shura, at 120 STR', { accRight: 2894, stats: { str: 120 } }, { atk: 30 }],
    ['Vestimenta Atraente, level 119', { armor: 15163, level: 119 }, { matkPercent: 5 }],
    ['Vestimenta Atraente, level 139', { armor: 15163, level: 139 }, { matkPercent: 9 }],
    ['Vestimenta Atraente, level 140', { armor: 15163, level: 140 }, { matkPercent: 14 }],
    ['Carta Cendrawasih, on a mage', { headUpper: 5171, headUpperRefine: 6, headUpperCard: 4517, cls: new ArchMage() }, { int: 4 }],
    ['Carta Cendrawasih, on anybody else', { headUpper: 5171, headUpperRefine: 6, headUpperCard: 4517, cls: new RuneKnight() }, { int: 2 }],
  ])('%s', (_name, worn, expected) => {
    const bonus = wornBonus({ level: 150, ...worn });
    const plain = wornBonus({ level: 150, stats: worn.stats, cls: worn.cls, ...(worn.headUpperCard ? { headUpper: 5171, headUpperRefine: 6 } : {}) });

    for (const [key, value] of Object.entries(expected)) expect((bonus[key] ?? 0) - (plain[key] ?? 0), key).toBe(value);
  });

  it('gives Lança Imperial its own ATQM, with or without the shield', () => {
    expect(ITEM_DB[1433].script.matk).toEqual(['40']);
  });

  it('gives the two staffs the property their text states', () => {
    expect(ITEM_DB[1624].propertyAtk).toBe(ElementType.Undead);
    expect(ITEM_DB[1647].propertyAtk).toBe(ElementType.Holy);
  });

  it.each([[10, { hit: 10, 406: 20 }], [9, { hit: 0, 406: 0 }]])('Chakram, with Perícia com Katar at %i', (level, expected) => {
    const cls = new AssassinCross();
    const calc: any = makeCalculator(ITEM_DB, cls);
    const learned = cls.setLearnSkills({
      activeSkillIds: cls.activeSkills.map(() => 0),
      passiveSkillIds: cls.passiveSkills.map(({ name }) => (name === 'Katar Mastery' ? level : 0)),
    }).getSkillBonusAndName();
    calc.loadItemFromModel({ ...createMainModel(), class: cls.classId, level: 150, weapon: 1285 });
    new CalculatorController().runChain(calc, {
      monster: { ...INERT_MONSTER, stats: { ...INERT_MONSTER.stats, elementName: 'Neutral 1' } }, ...learned, buffEquips: {}, buffMasterys: {}, consumeData: [], extraOptionScripts: [],
      selectedAtkSkill: '', selectedChances: [], usedHpL: false,
    } as any);

    for (const [key, value] of Object.entries(expected)) expect(calc.totalEquipStatus[key] ?? 0, key).toBe(value);
  });

  /** An effect that comes and goes is one to tick, and changes nothing by itself. */
  it.each<[string, Worn, string, Record<string, number>]>([
    ['Carta Vanberk', { headUpper: 5171, headUpperCard: 4411 }, 'cri', { cri: 100 }],
    ['Carta Isilla', { headUpper: 5171, headUpperCard: 4412 }, 'vct', { vct: 50, flee: 30 }],
    ['Kronos', { weapon: 2004 }, 'matkPercent', { matkPercent: 12, spCostPercent: -20 }],
    ['Lâmina Gêmea Azul', { weapon: 13412 }, 'p_pene_class_normal', { p_pene_class_normal: 100 }],
    ['Lâmina Gêmea Vermelha', { weapon: 13413 }, 'p_pene_class_normal', { p_pene_class_normal: 100 }],
    ['Tae Goo Lyeon, at job level 50', { weapon: 1181, cls: new RuneKnight(), jobLevel: 50 }, 'atk', { atk: 50 }],
    ['Terror Violeta', { weapon: 1185 }, 'p_pene_class_normal', { p_pene_class_normal: 100, p_pene_race_player_human: 100, p_pene_race_player_doram: 100 }],
  ])('offers the effect of %s apart from its fixed bonuses', (_name, worn, key, expected) => {
    const bonus = wornBonus(worn);

    expect(bonus[key]).toBe(wornBonus({ headUpper: worn.headUpper })[key]);
    for (const [name, value] of Object.entries(expected)) expect(bonus[`chance__${name}`], name).toBe(value);
  });
});

describe('the property of the armour', () => {
  const elementOf = (worn: { armor?: number; armorCard?: number; garment?: number }) => {
    const calc: any = makeCalculator(ITEM_DB);
    calc.loadItemFromModel({ ...createMainModel(), ...worn }).prepareAllItemBonus();
    return calc.armorElement;
  };

  it('is Holy with Carta Angeling', () => {
    expect(elementOf({ armor: 2319, armorCard: 4054 })).toBe(ElementType.Holy);
  });

  it('is Ghost on Vestimenta Consulente only with Manteau de Morrigane', () => {
    expect(elementOf({ armor: 15164 })).toBe(ElementType.Neutral);
    expect(elementOf({ armor: 15164, garment: 2524 })).toBe(ElementType.Neutral);
    expect(elementOf({ armor: 15164, garment: 2519 })).toBe(ElementType.Ghost);
  });
});
