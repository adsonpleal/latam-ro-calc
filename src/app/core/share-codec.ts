/**
 * Self-contained share-link codec: encodes a full build into the shortest
 * practical URL-safe token and back. No backend — the token carries the build.
 *
 * Strategy: drop every field left at its default (0 / undefined / null / '' /
 * empty array / empty object), JSON-stringify the small remainder, then
 * lz-string-compress to a URI component. Decoding returns the sparse delta;
 * the caller feeds it to `loadItemSet`, whose `setModelByJSONString` merges it
 * over `createMainModel()` defaults (`savedValue ?? initialValue`) so the
 * dropped fields are restored to their defaults.
 *
 * The token also carries the active "comparar peça" comparison, under a
 * reserved key. That key is invisible to older clients: `setModelByJSONString`
 * iterates `createMainModel()`'s own keys, so an unrecognised top-level key is
 * never read — an app built before this change loads the build and ignores the
 * comparison instead of breaking.
 *
 * So does what the build was being simulated *against* (`ShareBattle`): the target,
 * its Aliviar level, the "Efeitos" that were ticked and, in RO Stars, the opponent's build. None of it is part of the build
 * — a saved simulation does not carry it — but all of it moves the number, and a link
 * exists to show somebody else the same number.
 *
 * Framework-free (src/app/core): no Angular/RxJS/PrimeNG, no DOM.
 */
import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'src/app/core/uri-compression';
import { MAX_RELIEVE_LEVEL } from '../constants/monster-relieve';
import { CompareState, sanitizeCompareState } from './compare-state';
import { CUSTOM_ITEM_LIMIT, CustomItemDefinition, isCustomItem } from './custom-items';
import { isShareToken } from './share-path';

/** Identity fields kept even when they equal a default, so a token is never empty. */
const ALWAYS_KEEP = new Set(['class', 'level', 'jobLevel']);

/** Reserved key holding the comparison. Not a model field, so no build can collide with it. */
const COMPARE_KEY = '__cmp';
const ITEMS_KEY = '__customItems';
/** Reserved key holding the battle context (see `ShareBattle`). */
const BATTLE_KEY = '__sim';

/** The name-keyed skill panels, each paired with the positional array it mirrors. */
const SKILL_PANELS: readonly (readonly [map: string, list: string])[] = [
  ['skillBuffMap', 'skillBuffs'],
  ['activeSkillMap', 'activeSkills'],
  ['passiveSkillMap', 'passiveSkills'],
];

const MAX_EFFECTS = 64;
const MAX_EFFECT_NAME = 120;
const MAX_OPPONENT_NAME = 80;

/**
 * What the build was being simulated against. Session state, not build state: the app
 * keeps it per browser, and only a share link carries it to someone else's.
 */
export interface ShareBattle {
  /** Id of the target monster. */
  monster?: number;
  /** Aliviar level the target is under; absent when it is off. */
  relieveLevel?: number;
  /** The HP picked for Betelgeuse, which is the only target that offers a choice. */
  betelgeuseHp?: number;
  /** Names of the "Efeitos" ticked on the build. */
  effects?: string[];
  /** Names of the "Efeitos" ticked on the compared build. */
  compareEffects?: string[];
  /**
   * RO Stars: the build being attacked, as sparse as the shared one. Whole, because the
   * reader has no saved simulation to find it in. An app from before it ignores the key.
   */
  opponent?: Record<string, any>;
  /** What whoever shared the link calls the opponent. Absent when they had no name for it. */
  opponentName?: string;
}

const effectNames = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) return [];
  const names = raw.filter((name): name is string => typeof name === 'string' && name.length > 0 && name.length <= MAX_EFFECT_NAME);
  return [...new Set(names)].slice(0, MAX_EFFECTS);
};

/**
 * A battle context reduced to the fields that are usable, or null when none is. This is
 * the one gate a hand-edited token passes through, so every field is checked on its own
 * and a bad one is dropped rather than failing the whole link.
 */
export const sanitizeShareBattle = (raw: unknown): ShareBattle | null => {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const battle: ShareBattle = {};

  const monster = source['monster'];
  if (Number.isInteger(monster) && (monster as number) > 0) battle.monster = monster as number;
  const relieve = source['relieveLevel'];
  if (Number.isInteger(relieve) && (relieve as number) > 0 && (relieve as number) <= MAX_RELIEVE_LEVEL) battle.relieveLevel = relieve as number;
  const hp = source['betelgeuseHp'];
  if (Number.isFinite(hp) && (hp as number) > 0) battle.betelgeuseHp = hp as number;
  const effects = effectNames(source['effects']);
  if (effects.length) battle.effects = effects;
  const compareEffects = effectNames(source['compareEffects']);
  if (compareEffects.length) battle.compareEffects = compareEffects;
  const opponent = source['opponent'];
  if (opponent && typeof opponent === 'object' && !Array.isArray(opponent) && Number.isInteger((opponent as any).class)) {
    // A target is a build and nothing else: never a target, a comparison or items of its own.
    const { [BATTLE_KEY]: _battle, [COMPARE_KEY]: _compare, [ITEMS_KEY]: _items, ...build } = opponent as Record<string, any>;
    battle.opponent = build;
    const name = source['opponentName'];
    if (typeof name === 'string' && name.trim()) battle.opponentName = name.trim().slice(0, MAX_OPPONENT_NAME);
  }

  return Object.keys(battle).length ? battle : null;
};

const isEmpty = (value: unknown): boolean => {
  if (value === undefined || value === null || value === 0 || value === '') return true;
  if (Array.isArray(value)) return !value.some((v) => v !== undefined && v !== null && v !== 0);
  if (typeof value === 'object') return Object.keys(value as object).length === 0;
  return false;
};

/** A build and the comparison it was shared with (`null` when nothing was being compared). */
export interface SharedBuild {
  preset: Record<string, any>;
  compare: CompareState | null;
  items?: CustomItemDefinition[];
  /** What the build was being simulated against; null on a link minted before it travelled. */
  battle: ShareBattle | null;
}

/**
 * Copy of `source` without the fields left at their default value. Used for the
 * preset and, separately, for the comparison's `model2` — which is a second full
 * model whose ~180 mostly-zero fields would otherwise double the token.
 */
export const dropDefaults = (source: Record<string, any> | null | undefined, alwaysKeep?: ReadonlySet<string>): Record<string, any> => {
  const delta: Record<string, any> = {};
  for (const [key, value] of Object.entries(source ?? {})) {
    if (alwaysKeep?.has(key) || !isEmpty(value)) delta[key] = value;
  }
  return delta;
};

/**
 * Drop the skill panels' unset rows.
 *
 * A preset writes every buff, active and passive row twice: by name in a map and by
 * position in an array. The names are what a load reads (`setSkillModelArray`), and it
 * reads a missing name as off — so the rows left at 0 say nothing, and they are most of a
 * token: the shared buff list alone is some 150 names. Left in, a fully buffed build
 * outgrows both the token length the app accepts and the shortener's request size.
 *
 * The positional array goes with them. It is only the fallback for a name the map does
 * not have, and with the unset names gone that fallback would start answering for every
 * one of them — by index, into a list that has since been reordered.
 */
const compactSkillPanels = (delta: Record<string, any>): void => {
  for (const [mapKey, listKey] of SKILL_PANELS) {
    const map = delta[mapKey];
    if (!map || typeof map !== 'object' || Array.isArray(map)) continue;

    const set = dropDefaults(map);
    if (Object.keys(set).length) delta[mapKey] = set;
    else delete delta[mapKey];
    delete delta[listKey];
  }
};

/** Build (+ optional comparison) → compressed URL token (only non-default fields are carried).
 *  lz-string's URI-safe output still contains '+', which a query string decodes
 *  to a space; we map '+'<->'.' ('.' is unreserved and never emitted by lz-string)
 *  so the token survives intact inside the '?b=' hash-query value. */
export const encodeBuild = (
  preset: Record<string, any>,
  compare?: CompareState | null,
  items?: CustomItemDefinition[],
  battle?: ShareBattle | null,
): string => {
  const delta = dropDefaults(preset, ALWAYS_KEEP);
  compactSkillPanels(delta);
  if (items?.length) delta[ITEMS_KEY] = items;
  // Short keys, for the same reason as the comparison's below.
  const sim = sanitizeShareBattle(battle);
  if (sim) {
    const opponent = sim.opponent && dropDefaults(sim.opponent, ALWAYS_KEEP);
    if (opponent) compactSkillPanels(opponent);
    delta[BATTLE_KEY] = dropDefaults({ m: sim.monster, r: sim.relieveLevel, h: sim.betelgeuseHp, e: sim.effects, c: sim.compareEffects, p: opponent, n: sim.opponentName });
  }
  // Short keys: the comparison rides in every compared build's URL, so its own
  // field names are worth compressing away.
  if (compare?.itemNames?.length || compare?.stats || compare?.autoCast) {
    const cmp: Record<string, unknown> = { i: [...compare.itemNames], m: dropDefaults(compare.model2) };
    if (compare.stats) cmp['s'] = 1;
    if (compare.autoCast) cmp['a'] = 1;
    delta[COMPARE_KEY] = cmp;
  }
  return compressToEncodedURIComponent(JSON.stringify(delta)).replace(/\+/g, '.');
};

/**
 * The same, for a link: leaves the opponent out when the token would not be read back with
 * it. A token over the limit is not refused, it is not seen, and the reader would land on
 * their own build — so whoever makes the link has to be told the opponent stayed behind.
 */
export const encodeBuildForLink = (
  preset: Record<string, any>,
  compare?: CompareState | null,
  items?: CustomItemDefinition[],
  battle?: ShareBattle | null,
): { token: string; opponentLeftOut: boolean } => {
  const token = encodeBuild(preset, compare, items, battle);
  if (!battle?.opponent || isShareToken(token)) return { token, opponentLeftOut: false };
  return { token: encodeBuild(preset, compare, items, { ...battle, opponent: undefined, opponentName: undefined }), opponentLeftOut: true };
};

/** URL token → the sparse build delta plus its comparison, or null if absent/invalid.
 *
 *  `maxJsonChars` bounds the decompressed payload before it is parsed. The browser
 *  never passes it — it decodes tokens it minted itself — but the server answers
 *  unauthenticated requests, and lz-string is a compressor: a short token can expand
 *  into megabytes of JSON. Over the limit is treated as invalid, not as an error. */
export const decodeShared = (token: string | null | undefined, maxJsonChars?: number): SharedBuild | null => {
  if (!token) return null;
  try {
    const json = decompressFromEncodedURIComponent(token.replace(/\./g, '+'));
    if (!json) return null;
    if (json.length > (maxJsonChars ?? 512 * 1024)) return null;
    const obj = JSON.parse(json);
    if (!obj || typeof obj !== 'object') return null;

    const raw = obj[COMPARE_KEY];
    delete obj[COMPARE_KEY];
    if (obj[ITEMS_KEY] != null && (!Array.isArray(obj[ITEMS_KEY]) || obj[ITEMS_KEY].length > CUSTOM_ITEM_LIMIT
      || !obj[ITEMS_KEY].every(isCustomItem))) return null;
    const customItems = Array.isArray(obj[ITEMS_KEY]) ? obj[ITEMS_KEY] as CustomItemDefinition[] : undefined;
    delete obj[ITEMS_KEY];
    const compare = raw && typeof raw === 'object' ? sanitizeCompareState({ itemNames: raw.i, model2: raw.m, stats: raw.s === 1, autoCast: raw.a === 1 }) : null;
    const sim = obj[BATTLE_KEY];
    delete obj[BATTLE_KEY];
    const battle = sim && typeof sim === 'object'
      ? sanitizeShareBattle({ monster: sim.m, relieveLevel: sim.r, betelgeuseHp: sim.h, effects: sim.e, compareEffects: sim.c, opponent: sim.p, opponentName: sim.n })
      : null;

    return { preset: obj, compare, items: customItems, battle };
  } catch (error) {
    console.error(error);
    return null;
  }
};

/** URL token → sparse build delta, or null if the token is absent/invalid.
 *  The comparison, if any, is dropped — use `decodeShared` to keep it. */
export const decodeBuild = (token: string | null | undefined): Record<string, any> | null => decodeShared(token)?.preset ?? null;
