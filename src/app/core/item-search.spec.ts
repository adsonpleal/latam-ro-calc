import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createRawTotalBonus } from '../utils/create-raw-total-bonus';
import { createBonusNameList } from '../utils/create-bonus-name-list';
import { ItemModel, itemAutoCastEffectScripts,
  ITEM_AUTO_CAST_DIRECTIVE, ITEM_AUTO_CAST_EFFECT_DIRECTIVE, ITEM_AUTO_CAST_PENDING_DIRECTIVE } from '../models/item.model';
import { ItemTypeId } from '../constants/item.const';
import { filterSearchItems, isSearchableItemBonusKey, itemLevelSearchValue, itemSearchLevelOptions,
  ITEM_SEARCH_BONUS_OPTIONS, ITEM_SEARCH_LEVEL_OPTIONS, ItemSearchFilters, ItemSearchRow } from './item-search';

// Parsed once: the file is ~12 MB, and three describes below read from it.
const database = JSON.parse(readFileSync('src/assets/demo/data/item.json', 'utf8')) as Record<number, ItemModel>;
const defaults: ItemSearchFilters = { name: '', positions: [], levels: [], skillIds: [], bonuses: [], matchAllBonuses: true };
const makeItem = (id: number, script?: ItemModel['script'], name = 'Chapéu de Teste') => ({ id, name, script } as ItemModel);
const row = (id: number, position = 'headUpperList'): ItemSearchRow => ({ id, value: id, label: 'Item ' + id, position });
function search(items: ItemModel[], filters: Partial<ItemSearchFilters> = {}, rows = items.map(item => row(item.id))) {
  return filterSearchItems(Object.fromEntries(items.map(item => [item.id, item])), rows, { ...defaults, ...filters }).map(item => item.id);
}

describe('item search catalogue coverage', () => {
  // Metadata and unmodelled client entries, not supported bonuses. Keep exclusions
  // specific so a new supported stat/family cannot hide in an open-ended exception.
  const excluded = new Set(['refine', 'weight', 'dmg__Lucifer Morocc', ITEM_AUTO_CAST_PENDING_DIRECTIVE,
    // Granted by Aura Sagrada, Bloqueio and Prestígio Divino; no item has them.
    'dmg_taken_range_final', 'block_chance_physical', 'block_chance_magical']);
  const required = new Set([
    ...Object.keys(createRawTotalBonus()),
    ITEM_AUTO_CAST_DIRECTIVE, ITEM_AUTO_CAST_EFFECT_DIRECTIVE,
    ...Object.values(database).flatMap(item => [
      ...Object.keys(item.script ?? {}),
      ...itemAutoCastEffectScripts(item.script).flatMap(effect => Object.keys(effect.bonusPerRefine ?? {})),
    ]),
  ].filter(key => !excluded.has(key)));

  it('requires an explicit search option for every supported engine and item-script bonus', () => {
    const missing = [...required].filter(key => key === ITEM_AUTO_CAST_DIRECTIVE || key === ITEM_AUTO_CAST_EFFECT_DIRECTIVE
      ? !ITEM_SEARCH_BONUS_OPTIONS.some(option => option.value === key)
      : !isSearchableItemBonusKey(key));
    expect(missing.sort(), 'Add missing bonuses to ITEM_SEARCH_BONUS_OPTIONS with a Portuguese label and matcher.').toEqual([]);
  });

  it('preserves every previously selectable bonus', () => {
    const leaves = (entries: any[]): string[] => entries.flatMap(entry => entry.children?.length ? leaves(entry.children) : [entry.value]);
    const values = new Set(ITEM_SEARCH_BONUS_OPTIONS.map(option => option.value));
    expect([...leaves(createBonusNameList()), 'fct', 'perfectDodge', 'cd__'].filter(key => !values.has(key))).toEqual([]);
  });

  it('has unique values and readable labels, without accepting future bonuses implicitly', () => {
    expect(new Set(ITEM_SEARCH_BONUS_OPTIONS.map(option => option.value)).size).toBe(ITEM_SEARCH_BONUS_OPTIONS.length);
    expect(ITEM_SEARCH_BONUS_OPTIONS.filter(option => !option.label || option.label === option.value)).toEqual([]);
    expect(isSearchableItemBonusKey('newFutureBonus')).toBe(false);
    expect(isSearchableItemBonusKey('newModifier__156')).toBe(false);
    expect(isSearchableItemBonusKey('chance__newFutureBonus')).toBe(false);
  });

  it.each(['pow', 'res', 'mres', 'subsize_s_magical', 'm_my_element_fire', 'p_pene_race_demon'])('finds supported %s bonuses in the real item database', key => {
    const item = Object.values(database).find(item => Array.isArray(item.script?.[key]) && item.script[key].length > 0)!;
    expect(item).toBeDefined();
    expect(search([item], { bonuses: [key] })).toEqual([item.id]);
  });

});

describe('item search matching', () => {
  it('finds damage skills granted by a temporary state, including Eswhoo on the Xamânico cap', () => {
    expect(search([database[19397]], { skillIds: [2604], bonuses: ['skillDamage'] })).toEqual([19397]);
    expect(search([database[19397]], { skillIds: [2604], bonuses: ['autoCast'] })).toEqual([]);
    expect(search([database[19396]], { skillIds: [2592], bonuses: ['skillDamage'] })).toEqual([19396]);
    expect(search([database[19195]], { bonuses: ['unbreakableWeapon'] })).toEqual([19195]);
  });
  // https://issues.latam-tools.com.br/t/nYekDmxodzefe4XMjBZQ
  it('includes lower/equal required levels and items without a requirement, with an optional cap', () => {
    const items = [99, 100, 101, 0, null, undefined].map((requiredLevel, index) => ({ ...makeItem(index + 1), requiredLevel }));
    expect(search(items, { maxRequiredLevel: 100 })).toEqual([1, 2, 4, 5, 6]);
    expect(search(items, { maxRequiredLevel: 1 })).toEqual([4, 5, 6]);
    expect(search(items)).toEqual([1, 2, 3, 4, 5, 6]);
  });
  // https://issues.latam-tools.com.br/t/V12z2dYz0UVFWt3TbmWL — a weapon at "Nível da arma 5"
  // and an equipment at "Nível do Equip. 2" are different scales over one `itemLevel`
  // field, so the filter selects the pair and not the bare number.
  describe('item level', () => {
    const levelled = (id: number, itemTypeId: number, itemLevel: number | null) =>
      ({ ...makeItem(id), itemTypeId, itemLevel }) as ItemModel;
    const catalogue = [
      levelled(1, ItemTypeId.WEAPON, 5), levelled(2, ItemTypeId.WEAPON, 2),
      levelled(3, ItemTypeId.ARMOR, 2), levelled(4, ItemTypeId.ARMOR, 1),
      levelled(5, ItemTypeId.CARD, null), makeItem(6),
    ];

    it('narrows to the selected scale and level, never to the number alone', () => {
      expect(search(catalogue, { levels: ['weapon:5'] })).toEqual([1]);
      expect(search(catalogue, { levels: ['armor:2'] })).toEqual([3]);
      expect(search(catalogue, { levels: ['weapon:2'] })).toEqual([2]);
      expect(search(catalogue, { levels: ['weapon:5', 'armor:2'] })).toEqual([1, 3]);
    });

    it('keeps every item, levelless ones included, while no level is selected', () => {
      expect(search(catalogue)).toEqual([1, 2, 3, 4, 5, 6]);
      // A card, a pet or an enchant has no level of its own and answers to no option.
      expect(search(catalogue, { levels: ITEM_SEARCH_LEVEL_OPTIONS.map(option => option.value) })).toEqual([1, 2, 3, 4]);
    });

    it('stays restrictive beside the other filters', () => {
      const rows = catalogue.map(item => row(item.id, item.itemTypeId === ItemTypeId.WEAPON ? 'weaponList' : 'armorList'));
      expect(search(catalogue, { levels: ['weapon:5'], positions: ['armorList'] }, rows)).toEqual([]);
      expect(search(catalogue, { levels: ['armor:2'], positions: ['armorList'] }, rows)).toEqual([3]);
    });

    it('offers only the scales the selected types hold, and nothing for a type with no level', () => {
      const items = Object.fromEntries(catalogue.map(item => [item.id, item]));
      const rows = [row(1, 'weaponList'), row(2, 'weaponList'), row(3, 'armorList'),
        row(4, 'accList'), row(5, 'weaponCardList'), row(6, 'petList')];
      const offered = (positions: string[]) => itemSearchLevelOptions(items, rows, positions).map(option => option.value);
      const everyLevel = ITEM_SEARCH_LEVEL_OPTIONS.map(option => option.value);
      const weaponLevels = everyLevel.filter(value => value.startsWith('weapon:'));
      expect(offered([])).toEqual(everyLevel);
      expect(offered(['weaponList'])).toEqual(weaponLevels);
      // An accessory is an ARMOR-type item, so it answers to the equipment scale.
      expect(offered(['armorList', 'accList'])).toEqual(['armor:1', 'armor:2']);
      expect(offered(['weaponList', 'armorList'])).toEqual(everyLevel);
      // A card carries no level: it adds no scale to a selection and offers none alone.
      expect(offered(['weaponList', 'weaponCardList'])).toEqual(weaponLevels);
      expect(offered(['weaponCardList', 'petList'])).toEqual([]);
    });

    it('takes the scale from the item type, which leaves real shadow gear and pet eggs with none', () => {
      // 24012 is a shadow glove, 9001 a pet egg and 5329 a costume: the first is shadow
      // gear rather than a weapon and the second an ARMOR-type item, yet none of the three
      // prints a level in the client — which is why the scale follows the item and not the
      // slot it is worn in.
      expect([24012, 9001, 5329].map(id => itemLevelSearchValue(database[id]))).toEqual([undefined, undefined, undefined]);
      const rows = [row(24012, 'shadowWeaponList'), row(9001, 'petList'), row(1341, 'weaponList')];
      expect(itemSearchLevelOptions(database, rows, ['shadowWeaponList', 'petList'])).toEqual([]);
      expect(itemSearchLevelOptions(database, rows, ['weaponList']).map(option => option.level)).toEqual([1, 2, 3, 4, 5]);
    });

    it('offers exactly the levels the real database carries', () => {
      const withLevel = Object.values(database).filter(item => item.itemLevel != null);
      expect(new Set(withLevel.map(itemLevelSearchValue)))
        .toEqual(new Set(ITEM_SEARCH_LEVEL_OPTIONS.map(option => option.value)));
    });

    it('finds the level-5 weapons and level-2 equipment of the real database', () => {
      const items = [1341, 21063, 1101, 400105, 15282, 4001].map(id => database[id]);
      expect(search(items, { levels: ['weapon:5'] })).toEqual([1341, 21063]);
      expect(search(items, { levels: ['armor:2'] })).toEqual([400105, 15282]);
    });
  });

  it('keeps the level cap restrictive when bonuses use OR', () => {
    const items = [{ ...makeItem(1, { atk: ['10'] }), requiredLevel: 100 },
      { ...makeItem(2, { matk: ['10'] }), requiredLevel: 101 }, makeItem(3)];
    expect(search(items, { maxRequiredLevel: 100, bonuses: ['atk', 'matk'], matchAllBonuses: false })).toEqual([1]);
  });
  it('uses the same fuzzy matching as item selectors', () => {
    expect(search([makeItem(1), makeItem(2, {}, 'Botas')], { name: 'TSTE CHP' })).toEqual([1]);
    expect(search([makeItem(1)], { name: 'TSTE BOTAS' })).toEqual([]);
  });
  it('prioritizes literal names over fuzzy matches without dropping either', () => {
    expect(search([makeItem(1, {}, 'Botas Rochosas Elegantes'), makeItem(2, {}, 'Broche')], { name: 'BROCHE' })).toEqual([2, 1]);
  });
  it('normalizes name fragments and includes scriptless items', () => {
    expect(search([makeItem(1), makeItem(2, {}, 'Botas')], { name: '  CHAPEU  ' })).toEqual([1]);
    expect(search([makeItem(1)], { bonuses: ['atk'] })).toEqual([]);
  });
  it.each([true, false])('ignores empty bonus rows in matchAll=%s', matchAllBonuses => {
    expect(search([makeItem(1), makeItem(2, {})], { bonuses: [null, ''], matchAllBonuses })).toEqual([1, 2]);
  });
  it.each([true, false])('ignores duplicate bonus selections in matchAll=%s', matchAllBonuses => {
    expect(search([makeItem(1, { atk: ['0'] }), makeItem(2, { matk: ['10'] })],
      { bonuses: ['atk', 'atk', null], matchAllBonuses })).toEqual([1]);
  });
  it('combines bonus rows with AND or OR', () => {
    const items = [makeItem(1, { atk: ['10'] }), makeItem(2, { matk: ['10'] }), makeItem(3, { atk: ['10'], matk: ['10'] })];
    expect(search(items, { bonuses: ['atk', 'matk'] })).toEqual([3]);
    expect(search(items, { bonuses: ['atk', 'matk'], matchAllBonuses: false })).toEqual([1, 2, 3]);
  });
  it('keeps name, position and skills restrictive even with OR bonuses', () => {
    const items = [makeItem(1, { atk: ['10'], '156': ['5'] }), makeItem(2, { matk: ['10'] }),
      makeItem(3, { atk: ['10'], '156': ['5'] }, 'Botas')];
    expect(search(items, { name: 'chapéu', positions: ['headUpperList', 'headMiddleList'], skillIds: [156, 157],
      bonuses: ['atk', 'matk'], matchAllBonuses: false })).toEqual([1]);
    expect(search(items, { positions: ['weaponList'] })).toEqual([]);
  });
  it('deduplicates multi-slot equipment after matching its positions', () => {
    const items = [makeItem(1)];
    expect(search(items, {}, [row(1), row(1, 'headLowerList')])).toEqual([1]);
    expect(search(items, { positions: ['headLowerList'] }, [row(1), row(1, 'headLowerList')])).toEqual([1]);
  });
  it('never includes an item outside the supplied eligible rows', () => {
    expect(search([makeItem(1), makeItem(2)], {}, [row(2), row(99)])).toEqual([2]);
  });
  it('matches conditional/chance keys without evaluating build conditions', () => {
    expect(search([makeItem(1, { chance__atk: ['EQUIP_ID[999]REFINE[10]===10'] })], { bonuses: ['atk', 'chance__'] })).toEqual([1]);
    expect(search([makeItem(1, { atk: [] })], { bonuses: ['atk'] })).toEqual([]);
  });
  it('finds cooldown bonuses without a skill and narrows them to selected skills', () => {
    const items = [makeItem(1, { cd__156: ['1'] }), makeItem(2, { chance__cd__157: ['2'] }),
      makeItem(3, { '156': ['5'], cd__157: ['1'] })];
    expect(search(items, { bonuses: ['cd__'] })).toEqual([1, 2, 3]);
    expect(search(items, { bonuses: ['cd__'], skillIds: [156] })).toEqual([1]);
    expect(search(items, { bonuses: ['cd__'], skillIds: [157] })).toEqual([2, 3]);
  });
  it.each(['acd__', 'vct__', 'fix_vct__', 'fct__', 'fctPercent__', 'enable_skill__', 'spCost__'])('supports skill modifier %s', prefix => {
    expect(search([makeItem(1, { [prefix + '156']: ['5'] })], { bonuses: [prefix], skillIds: [156] })).toEqual([1]);
  });
  it('distinguishes skill damage from other skill modifiers', () => {
    expect(search([makeItem(1, { '156': ['20'] }), makeItem(2, { cd__156: ['1'] }),
      makeItem(3, { chance__156: ['20'] })], { bonuses: ['skillDamage'], skillIds: [156] })).toEqual([1, 3]);
  });
  it('searches structured auto-casts and effect bonuses, but not unsupported pending casts', () => {
    const items = [
      makeItem(1, { autoCast: [{ skillId: 156, skillLevel: ['5'], chance: ['20'], trigger: 'physical-attack' }] }),
      makeItem(2, { autoCastEffect: [{ name: 'proc', label: 'Efeito', chance: 5, durationSeconds: 5, bonusPerRefine: { atk: 2 } }] }),
      makeItem(3, { autoCastPending: [{ skillName: 'Pendente', skillId: 156, reason: 'Não calculado' }] }),
    ];
    expect(search(items, { bonuses: ['autoCast'], skillIds: [156] })).toEqual([1]);
    expect(search(items, { bonuses: ['autoCast'], skillIds: [157] })).toEqual([]);
    expect(search(items, { bonuses: ['autoCastEffect', 'atk'] })).toEqual([2]);
    expect(search(items, { skillIds: [156] })).toEqual([1]);
  });

  // https://issues.latam-tools.com.br/t/zO96XyN1eIGLqhZdIRCV — "Resistência a propriedade
  // fogo" over the Pedra de Encantamento position came back without the Excelion R-
  // diagrams. The matcher was never at fault: the whole family was missing from item.json,
  // and the search can only find a bonus an item's own script declares. So the guard goes
  // on the data — these ids have to keep their subele keys to stay findable.
  it('finds the Excelion resistance diagrams by element resistance at the enchant position', () => {
    const family = [4974, 4975, 4976, 4977].map(id => database[id]);
    const rows = family.map(item => row(item.id, 'enchants'));

    expect(search(family, { bonuses: ['subele_fire'], positions: ['enchants'] }, rows)).toEqual([4974, 4976]);
    expect(search(family, { bonuses: ['subele_water'], positions: ['enchants'] }, rows)).toEqual([4974, 4975]);
    expect(search(family, { bonuses: ['subele_earth'], positions: ['enchants'] }, rows)).toEqual([4976, 4977]);
    expect(search(family, { bonuses: ['subele_wind'], positions: ['enchants'] }, rows)).toEqual([4975, 4977]);
  });
});
