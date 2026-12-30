import { ItemTypeId } from '../constants/item.const';
import { DropdownModel } from '../models/dropdown.model';
import { ItemModel, itemAutoCastEffectScripts, itemAutoCastScripts, itemBonusScriptEntries } from '../models/item.model';
import { bonusKeyLabel } from './bonus-key-label';
import { createFuzzyRanker } from '../utils/fuzzy-search';

export type ItemSearchRow = DropdownModel & { id: number; position: string };
export interface ItemSearchFilters {
  name: string;
  positions: readonly string[];
  /** `ITEM_SEARCH_LEVEL_OPTIONS` values; empty lists every level, the levelless included. */
  levels: readonly string[];
  skillIds: readonly number[];
  bonuses: readonly (string | null)[];
  matchAllBonuses: boolean;
  maxRequiredLevel?: number;
}

/**
 * The two scales `itemLevel` carries. The client prints them apart — "Nível da arma"
 * runs 1 to 5 on weapons, "Nível do Equip." 1 to 2 on the rest — so a level on its own
 * does not say what it would filter, and the filter's values name both.
 *
 * `armor` is `ItemTypeId.ARMOR`, which covers headgear, garments, shoes and accessories
 * besides armour; the label players read says "Equipamento" for exactly that reason.
 */
export type ItemLevelScale = 'weapon' | 'armor';

/**
 * Each scale's item type and its ceiling — the one place the pair is written, so the
 * options below and an item's own value cannot disagree. `canGradeItem` encodes the same
 * ceilings for its own rule (a grade slot is the top level of either scale), and
 * `item-search.spec.ts` holds them against item.json so a level the client adds later
 * cannot ship without an option.
 */
const levelScales: readonly { scale: ItemLevelScale; itemTypeId: ItemTypeId; maxLevel: number }[] = [
  { scale: 'weapon', itemTypeId: ItemTypeId.WEAPON, maxLevel: 5 },
  { scale: 'armor', itemTypeId: ItemTypeId.ARMOR, maxLevel: 2 },
];

/**
 * The item-level filter's options, in the order they are listed. Labels are resolved
 * per render from `itemSearch.<scale>Level` with `level` as its parameter, so the list
 * itself carries no text — see `itemLevels` on the search controller. Typing `scale` as
 * `ItemLevelScale` is load-bearing: it is what checks the view's `itemSearch.${scale}Level`
 * lookup against the catalog's key set.
 */
export const ITEM_SEARCH_LEVEL_OPTIONS: readonly { value: string; scale: ItemLevelScale; level: number }[] =
  levelScales.flatMap(({ scale, maxLevel }) => Array.from({ length: maxLevel }, (_, index) =>
    ({ value: scale + ':' + (index + 1), scale, level: index + 1 })));

/**
 * The level option an item answers to, or nothing when it carries no level of its own.
 * Cards, pets, ammo and enchants never do, and a search with no level selected has to
 * keep listing them.
 */
export function itemLevelSearchValue(item: Pick<ItemModel, 'itemTypeId' | 'itemLevel'>): string | undefined {
  const scale = levelScales.find(entry => entry.itemTypeId === item.itemTypeId)?.scale;
  return scale && item.itemLevel != null ? scale + ':' + item.itemLevel : undefined;
}

// Reviewed separately from createRawTotalBonus: the coverage spec fails when the
// engine gains a bonus without a corresponding search option.
const statKeys = [
  'hp', 'hpPercent', 'sp', 'spPercent', 'expGainPercent', 'healReceived', 'healPower',
  'hpRecovRate', 'spRecovRate', 'hpDrain', 'spDrain', 'reduceDamageReturn',
  'magicHealHp', 'magicHealSp', 'hpRestoreOnKill', 'spRestoreOnKill', 'spCostPercent',
  'hpRegenPerSecond', 'spRegenPerSecond', 'petrificationResist', 'freezeResist',
  'p_monster', 'm_monster', 'submonster',
  'def', 'defPercent', 'softDef', 'softDefPercent', 'mdef', 'mdefPercent', 'softMdef', 'softMdefPercent',
  'aspd', 'aspdPercent', 'skillAspd', 'skillAspdPercent', 'decreaseSkillAspdPercent',
  'atk', 'x_atk', 'cannonballAtk', 'atkPercent', 'matk', 'matkPercent', 'allStatus',
  'str', 'int', 'dex', 'luk', 'vit', 'agi', 'allTrait', 'pAtk', 'sMatk',
  'pow', 'sta', 'wis', 'spl', 'con', 'crt', 'cRate', 'hplus',
  'res', 'monster_res', 'mres', 'monster_mres', 'melee', 'range', 'bowRange',
  'vct', 'vct_inc', 'acd', 'fct', 'fctPercent', 'cri', 'criRange', 'criDmg', 'nonCriticalDamage',
  'perfectHit', 'hit', 'flee', 'perfectDodge', 'flatDmg', 'mildwind', 'dmg',
  'ignore_size_penalty', 'p_infiltration', 'pene_res', 'pene_mres', 'unbreakableWeapon',
  'dmg_taken_physical', 'dmg_taken_magical', 'dmg_taken_all', 'dmg_taken_range',
];
const races = ['all', 'formless', 'undead', 'brute', 'plant', 'insect', 'fish', 'demon',
  'demihuman', 'angel', 'dragon', 'player_human', 'player_doram'];
const elements = ['all', 'neutral', 'water', 'earth', 'fire', 'wind', 'poison', 'holy', 'dark', 'ghost', 'undead'];
const sizes = ['all', 's', 'm', 'l'];
const classes = ['all', 'normal', 'boss'];
const keysFor = (prefix: string, suffixes: readonly string[]) => suffixes.map(suffix => prefix + '_' + suffix);

export interface ItemSearchBonusOption extends DropdownModel {
  value: string;
  kind: 'key' | 'skill' | 'prefix' | 'autoCast' | 'autoCastEffect';
}
const fixedKeys = [
  ...statKeys,
  ...['p', 'm'].flatMap(type => [
    ...keysFor(type + '_size', sizes), ...keysFor(type + '_element', elements),
    ...keysFor(type + '_race', races), ...keysFor(type + '_class', classes),
    ...keysFor(type + '_pene_race', races), ...keysFor(type + '_pene_class', classes),
  ]),
  ...keysFor('m_my_element', elements),
  ...keysFor('pene_res_race', races.filter(race => race !== 'all')),
  ...keysFor('pene_mres_race', races.filter(race => race !== 'all')),
  ...keysFor('cri_race', races.filter(race => race !== 'all')),
  ...keysFor('subele', elements), ...keysFor('subrace', races), ...keysFor('subclass', classes),
  ...keysFor('subsize', sizes),
  ...races.flatMap(race => ['subrace_' + race + '_physical', 'subrace_' + race + '_magical']),
  ...elements.flatMap(element => ['subele_' + element + '_physical', 'subele_' + element + '_magical']),
  ...sizes.flatMap(size => ['subsize_' + size + '_physical', 'subsize_' + size + '_magical']),
];

export const ITEM_SEARCH_BONUS_OPTIONS: ItemSearchBonusOption[] = [
  ...fixedKeys.map(value => ({ value, label: bonusKeyLabel(value), kind: 'key' as const })),
  { value: 'skillDamage', label: 'Dano de habilidade', kind: 'skill' as const },
  { value: 'chance__', label: 'Chance de ativação', kind: 'prefix' as const },
  { value: 'cd__', label: 'Redução de Recarga', kind: 'prefix' as const },
  { value: 'acd__', label: 'Redução de Pós-conjuração de habilidade', kind: 'prefix' as const },
  { value: 'vct__', label: 'Redução de Conj. Variável de habilidade', kind: 'prefix' as const },
  { value: 'fix_vct__', label: 'Redução fixa de Conj. Variável de habilidade', kind: 'prefix' as const },
  { value: 'fct__', label: 'Redução de Conj. Fixa de habilidade', kind: 'prefix' as const },
  { value: 'fctPercent__', label: 'Redução de Conj. Fixa % de habilidade', kind: 'prefix' as const },
  { value: 'enable_skill__', label: 'Habilita habilidade', kind: 'prefix' as const },
  { value: 'spCost__', label: 'Custo de SP de habilidade', kind: 'prefix' as const },
  { value: 'autoCast', label: 'Autoconjuração', kind: 'autoCast' as const },
  { value: 'autoCastEffect', label: 'Efeito de autoconjuração', kind: 'autoCastEffect' as const },
].sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));

const optionsByValue = new Map(ITEM_SEARCH_BONUS_OPTIONS.map(option => [option.value, option]));
const prefixes = ITEM_SEARCH_BONUS_OPTIONS.filter(option => option.kind === 'prefix').map(option => option.value);
interface BonusEntry { key: string; prefixes: string[]; skillId?: number; }
function readKey(key: string): BonusEntry {
  const modifiers: string[] = [];
  for (let prefix = prefixes.find(value => key.startsWith(value)); prefix; prefix = prefixes.find(value => key.startsWith(value))) {
    modifiers.push(prefix);
    key = key.slice(prefix.length);
  }
  return { key, prefixes: modifiers, skillId: /^\d+$/.test(key) ? Number(key) : undefined };
}

/** Coverage guard: unknown families never fall back to a generic option. */
export function isSearchableItemBonusKey(key: string): boolean {
  const entry = readKey(key);
  return entry.skillId != null || optionsByValue.get(entry.key)?.kind === 'key';
}

export function filterSearchItems(items: Readonly<Record<number, ItemModel>>, rows: readonly ItemSearchRow[], filters: ItemSearchFilters): ItemSearchRow[] {
  const rankName = createFuzzyRanker(filters.name);
  const ranks = new Map<number, number>();
  const positions = new Set(filters.positions);
  // `string | undefined` so an item with no level of its own simply is not in the set.
  const levels = new Set<string | undefined>(filters.levels);
  const skills = new Set(filters.skillIds);
  const bonuses = [...new Set(filters.bonuses.filter((value): value is string => !!value))];
  const listed = new Set<number>();
  return rows.filter(row => {
    const item = items[row.id];
    if (!item || listed.has(row.id) || positions.size && !positions.has(row.position)) return false;
    if (filters.maxRequiredLevel != null && (item.requiredLevel ?? 0) > filters.maxRequiredLevel) return false;
    if (levels.size && !levels.has(itemLevelSearchValue(item))) return false;
    const rank = rankName(item.name);
    if (!Number.isFinite(rank)) return false;
    ranks.set(row.id, rank);
    const casts = itemAutoCastScripts(item.script);
    const effects = itemAutoCastEffectScripts(item.script);
    const entries = [
      ...itemBonusScriptEntries(item.script).filter(([, expressions]) => expressions.length).map(([key]) => readKey(key)),
      ...effects.flatMap(effect => Object.keys({ ...effect.bonusPerRefine, ...effect.bonus }).map(readKey)),
    ];
    if (skills.size && !entries.some(entry => entry.skillId != null && skills.has(entry.skillId)) && !casts.some(cast => skills.has(cast.skillId))) return false;
    const matches = (value: string) => {
      const option = optionsByValue.get(value);
      if (!option) return false;
      if (option.kind === 'autoCast') return casts.some(cast => !skills.size || skills.has(cast.skillId));
      if (option.kind === 'autoCastEffect') return effects.length > 0;
      return entries.some(entry => {
        if (entry.skillId != null && skills.size && !skills.has(entry.skillId)) return false;
        if (option.kind === 'key') return entry.key === value;
        if (option.kind === 'skill') return entry.skillId != null && entry.prefixes.every(prefix => prefix === 'chance__');
        return entry.prefixes.includes(value);
      });
    };
    if (bonuses.length && !(filters.matchAllBonuses ? bonuses.every(matches) : bonuses.some(matches))) return false;
    listed.add(row.id);
    return true;
  }).sort((a, b) => ranks.get(a.id)! - ranks.get(b.id)!);
}
