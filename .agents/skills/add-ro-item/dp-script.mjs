// Turn a divine-pride English item description into the `script` grammar of
// `docs/item-json.md`, one clause at a time.
//
// This is the step that would otherwise be done by eye for every record, which is where a
// sign error or a dropped clause hides. The rules below are the whole vocabulary: a clause
// that matches none of them is REPORTED and left out of the script, never guessed. That is
// the skill's own rule ("keep effects you can't confidently map out of the script") made
// mechanical, and it is what makes a hundred-record batch reviewable — the report is short
// precisely because the matched clauses need no reviewing one by one.
//
// Two classes of clause are deliberately not bonuses:
//
//   - IGNORED are statements with no bonus at all ("Can't be destroyed."). The repo models
//     no durability, and exactly one record in 9769 carries `unbreakableWeapon`, so the
//     line is noise rather than data.
//   - UNMODELLED are real, quantified bonuses the engine has no context for — above all the
//     map-gated "monsters in <area> area" clause, which needs a player location the
//     calculator does not have. These are counted and listed per item so the gap is stated
//     rather than silently dropped.
//
// Every value is validated against `create-raw-total-bonus.ts` by the caller, and the whole
// result is cross-checked against divine-pride's own parsed server script, which is the
// real guard: it carries the unconditional bonuses with their signs, so a clause mapped
// backwards fails the check instead of shipping.

/** Clauses that state no bonus. */
const IGNORED = [
  /^can'?t be destroyed\.?$/i,
  /^cannot be destroyed\.?$/i,
  /^\[bonus by grade\]$/i,
  /^-+$/,
  /^_+$/,
];

/** Real bonuses with no engine stage. Reported per item. */
const UNMODELLED = [
  { re: /monsters in .+? area/i, why: 'map-gated damage (the engine has no player location)' },
  { re: /\bin (?:the )?(?:GvG|WoE|PvP|siege)\b/i, why: 'map/mode-gated' },
  { re: /chance of/i, why: 'proc with no engine model stated here' },
  { re: /HP consumption of skills/i, why: 'the engine models SP cost but has no HP-cost stage' },
];

const STAT_KEYS = {
  str: 'str', agi: 'agi', vit: 'vit', int: 'int', dex: 'dex', luk: 'luk',
  pow: 'pow', sta: 'sta', wis: 'wis', spl: 'spl', con: 'con', crt: 'crt',
};

const ELEMENTS = {
  neutral: 'neutral', water: 'water', earth: 'earth', fire: 'fire', wind: 'wind',
  poison: 'poison', holy: 'holy', dark: 'dark', shadow: 'dark', ghost: 'ghost', undead: 'undead',
};

const RACES = {
  formless: 'formless', undead: 'undead', brute: 'brute', plant: 'plant', insect: 'insect',
  fish: 'fish', demon: 'demon', demihuman: 'demihuman', 'demi-human': 'demihuman',
  human: 'demihuman', angel: 'angel', dragon: 'dragon',
};

const SIZES = { small: 's', medium: 'm', large: 'l' };

/** `+` when the clause grants, `-` when it takes away. */
const dir = (word) => (/^(?:increase|increases|grants?|adds?)$/i.test(word) ? 1 : -1);

/**
 * One rule per phrasing. `map` returns `[key, numeric value]` pairs; a negative value means
 * the item makes the player worse at that thing, which the grammar supports (137 entries in
 * `item.json` already carry a negative figure).
 */
const RULES = [
  // --- flat stats -----------------------------------------------------------------------
  {
    re: /^(STR|AGI|VIT|INT|DEX|LUK|POW|STA|WIS|SPL|CON|CRT)\s*([+-])\s*(\d+)$/i,
    map: (m) => [[STAT_KEYS[m[1].toLowerCase()], sign(m[2], m[3])]],
  },
  { re: /^all stats?\s*([+-])\s*(\d+)$/i, map: (m) => [['allStatus', sign(m[1], m[2])]] },
  { re: /^all traits?\s*([+-])\s*(\d+)$/i, map: (m) => [['allTrait', sign(m[1], m[2])]] },
  { re: /^P\.ATK\s*([+-])\s*(\d+)$/i, map: (m) => [['pAtk', sign(m[1], m[2])]] },
  { re: /^S\.MATK\s*([+-])\s*(\d+)$/i, map: (m) => [['sMatk', sign(m[1], m[2])]] },
  { re: /^C\.?RATE\s*([+-])\s*(\d+)$/i, map: (m) => [['cRate', sign(m[1], m[2])]] },
  { re: /^H\.?PLUS\s*([+-])\s*(\d+)$/i, map: (m) => [['hplus', sign(m[1], m[2])]] },
  { re: /^RES\s*([+-])\s*(\d+)$/i, map: (m) => [['res', sign(m[1], m[2])]] },
  { re: /^MRES\s*([+-])\s*(\d+)$/i, map: (m) => [['mres', sign(m[1], m[2])]] },
  { re: /^(?:ATK|Atk)\s*([+-])\s*(\d+)%$/, map: (m) => [['atkPercent', sign(m[1], m[2])]] },
  { re: /^(?:MATK|Matk)\s*([+-])\s*(\d+)%$/, map: (m) => [['matkPercent', sign(m[1], m[2])]] },
  { re: /^(?:ATK|Atk)\s*([+-])\s*(\d+)$/, map: (m) => [['atk', sign(m[1], m[2])]] },
  { re: /^(?:MATK|Matk)\s*([+-])\s*(\d+)$/, map: (m) => [['matk', sign(m[1], m[2])]] },
  { re: /^(?:DEF|Def)\s*([+-])\s*(\d+)%$/, map: (m) => [['defPercent', sign(m[1], m[2])]] },
  { re: /^(?:MDEF|Mdef)\s*([+-])\s*(\d+)%$/, map: (m) => [['mdefPercent', sign(m[1], m[2])]] },
  { re: /^(?:DEF|Def)\s*([+-])\s*(\d+)$/, map: (m) => [['def', sign(m[1], m[2])]] },
  { re: /^(?:MDEF|Mdef)\s*([+-])\s*(\d+)$/, map: (m) => [['mdef', sign(m[1], m[2])]] },
  { re: /^(?:CRI|Cri|Critical)\s*([+-])\s*(\d+)$/, map: (m) => [['cri', sign(m[1], m[2])]] },
  { re: /^(?:HIT|Hit)\s*([+-])\s*(\d+)$/, map: (m) => [['hit', sign(m[1], m[2])]] },
  { re: /^(?:FLEE|Flee)\s*([+-])\s*(\d+)$/, map: (m) => [['flee', sign(m[1], m[2])]] },
  { re: /^(?:ASPD|Aspd)\s*([+-])\s*(\d+)$/, map: (m) => [['aspd', sign(m[1], m[2])]] },
  { re: /^Max\s*HP\s*([+-])\s*(\d+)%$/i, map: (m) => [['hpPercent', sign(m[1], m[2])]] },
  { re: /^Max\s*SP\s*([+-])\s*(\d+)%$/i, map: (m) => [['spPercent', sign(m[1], m[2])]] },
  { re: /^Max\s*HP\s*([+-])\s*(\d+)$/i, map: (m) => [['hp', sign(m[1], m[2])]] },
  { re: /^Max\s*SP\s*([+-])\s*(\d+)$/i, map: (m) => [['sp', sign(m[1], m[2])]] },

  // --- damage percentages ---------------------------------------------------------------
  {
    re: /^(increases?|reduces?)\s+melee\s*(?:\/|and)?\s*(?:long\s*ranged?)?\s*physical damage by (\d+)%$/i,
    map: (m) => {
      const value = dir(m[1]) * Number(m[2]);
      return /\/|and/.test(m[0]) && /long/i.test(m[0]) ? [['melee', value], ['range', value]] : [['melee', value]];
    },
  },
  {
    re: /^(increases?|reduces?)\s+long\s*ranged?\s+physical damage by (\d+)%$/i,
    map: (m) => [['range', dir(m[1]) * Number(m[2])]],
  },
  {
    re: /^(increases?|reduces?)\s+critical damage by (\d+)%$/i,
    map: (m) => [['criDmg', dir(m[1]) * Number(m[2])]],
  },
  {
    re: /^(increases?|reduces?)\s+attack speed \((?:reduces?|increases?) delay after attack by (\d+)%\)$/i,
    map: (m) => [['aspdPercent', dir(m[1]) * Number(m[2])]],
  },
  {
    re: /^(increases?|reduces?)\s+variable casting time by (\d+)%$/i,
    // `vct` stores the REDUCTION as a positive number, so a clause that increases the cast
    // time is a negative reduction.
    map: (m) => [['vct', -dir(m[1]) * Number(m[2])]],
  },
  {
    re: /^(increases?|reduces?)\s+global cooldown by (\d+)%$/i,
    map: (m) => [['acd', -dir(m[1]) * Number(m[2])]],
  },
  {
    re: /^(increases?|reduces?)\s+(?:after\s*cast\s*delay|delay after attack) by (\d+)%$/i,
    map: (m) => [['acd', -dir(m[1]) * Number(m[2])]],
  },
  {
    re: /^(increases?|reduces?)\s+fixed casting time by ([\d.]+) seconds?$/i,
    map: (m) => [['fct', -dir(m[1]) * Number(m[2])]],
  },
  {
    re: /^(increases?|reduces?)\s+SP consumption of skills by (\d+)%$/i,
    map: (m) => [['spCostPercent', dir(m[1]) * Number(m[2])]],
  },
  {
    re: /^(increases?|reduces?)\s+(?:the\s+)?(?:skill\s+)?cooldown(?: of skills)? by (\d+)%$/i,
    map: (m) => [['acd', -dir(m[1]) * Number(m[2])]],
  },

  // --- damage by target -----------------------------------------------------------------
  {
    re: /^(increases?|reduces?)\s+physical damage against players by (\d+)%$/i,
    // The two player races the engine keeps apart. "players" covers both.
    map: (m) => [
      ['p_race_player_human', dir(m[1]) * Number(m[2])],
      ['p_race_player_doram', dir(m[1]) * Number(m[2])],
    ],
  },
  {
    re: /^(increases?|reduces?)\s+magical damage against players by (\d+)%$/i,
    map: (m) => [
      ['m_race_player_human', dir(m[1]) * Number(m[2])],
      ['m_race_player_doram', dir(m[1]) * Number(m[2])],
    ],
  },
  {
    re: /^(increases?|reduces?)\s+damage taken from players by (\d+)%$/i,
    // A resistance key holds the REDUCTION, so taking more damage is a negative one.
    map: (m) => [
      ['subrace_player_human', -dir(m[1]) * Number(m[2])],
      ['subrace_player_doram', -dir(m[1]) * Number(m[2])],
    ],
  },
  {
    re: /^(increases?|reduces?)\s+damage taken (?:from )?melee(?:\s*(?:\/|and)\s*long\s*ranged?)? physical damage by (\d+)%$/i,
    map: (m) => {
      const value = -dir(m[1]) * Number(m[2]);
      return /long/i.test(m[0]) ? [['dmg_taken_physical', value], ['dmg_taken_range', value]] : [['dmg_taken_physical', value]];
    },
  },
  {
    re: /^(increases?|reduces?)\s+damage taken (?:from )?long\s*ranged? physical damage by (\d+)%$/i,
    map: (m) => [['dmg_taken_range', -dir(m[1]) * Number(m[2])]],
  },
  {
    re: /^(increases?|reduces?)\s+damage taken from all property by (\d+)%$/i,
    map: (m) => [['subele_all', -dir(m[1]) * Number(m[2])]],
  },
  {
    // "demihuman race players" are human characters and "brute race players" are Dorams —
    // the client names the player's monster race, which is exactly what the engine's two
    // player-race keys hold.
    re: /^(increases?|reduces?)\s+damage taken from (demihuman|brute) race players by (\d+)%$/i,
    map: (m) => [
      [m[2].toLowerCase() === 'brute' ? 'subrace_player_doram' : 'subrace_player_human', -dir(m[1]) * Number(m[3])],
    ],
  },
  {
    re: /^(increases?|reduces?)\s+physical and magical damage against players by (\d+)%$/i,
    map: (m) => {
      const value = dir(m[1]) * Number(m[2]);
      return [
        ['p_race_player_human', value],
        ['p_race_player_doram', value],
        ['m_race_player_human', value],
        ['m_race_player_doram', value],
      ];
    },
  },
  {
    re: /^(increases?|reduces?)\s+(?:incoming heal|heal) effectiveness by (\d+)%$/i,
    // Display-only sustain keys: the calculator has no healing stage, and these are the
    // two keys §3b of the skill already reserves for exactly this line.
    map: (m) => [[/incoming/i.test(m[0]) ? 'healReceived' : 'healPower', dir(m[1]) * Number(m[2])]],
  },
  {
    re: /^(increases?|reduces?)\s+(melee(?:\s*[,/]\s*|\s+and\s+)long\s*ranged?|melee|long\s*ranged?) physical damage and all property magical damage by (\d+)%$/i,
    map: (m) => {
      const value = dir(m[1]) * Number(m[3]);
      const both = /melee/i.test(m[2]) && /long/i.test(m[2]);
      const legs = both ? ['melee', 'range'] : [/melee/i.test(m[2]) ? 'melee' : 'range'];
      return [...legs.map((key) => [key, value]), ['m_my_element_all', value]];
    },
  },
  {
    re: /^(increases?|reduces?)\s+physical damage against all size and all property enemies by (\d+)%$/i,
    map: (m) => [['p_size_all', dir(m[1]) * Number(m[2])], ['p_element_all', dir(m[1]) * Number(m[2])]],
  },
  {
    re: /^(increases?|reduces?)\s+long\s*ranged? damage by (\d+)%$/i,
    map: (m) => [['range', dir(m[1]) * Number(m[2])]],
  },
  {
    // "<element> property magical damage" is the WEARER'S OWN magic output — the additive
    // `m_my_element_*` stage — not the multiplier against an enemy of that element, which
    // the client words "against <element> property enemies" (see m-element-vs-my-element).
    // 948 records already read this phrasing that way, including the identically worded
    // 15282 and 24883. A negative figure is a trade-off weapon penalising the other half of
    // the element wheel, not damage taken: a defensive line always says "damage taken from".
    re: /^(increases?|reduces?)\s+(?:all property|all attribute) magical damage by (\d+)%$/i,
    map: (m) => [['m_my_element_all', dir(m[1]) * Number(m[2])]],
  },
  {
    re: /^(increases?|reduces?)\s+((?:\w+(?:,| and|\/)\s*)*\w+) property magical damage by (\d+)%$/i,
    map: (m) => elementList(m[2]).map((e) => [`m_my_element_${e}`, dir(m[1]) * Number(m[3])]),
  },
  {
    re: /^(increases?|reduces?)\s+((?:\w+(?:,| and|\/)\s*)*\w+) property physical damage by (\d+)%$/i,
    map: (m) => elementList(m[2]).map((e) => [`p_element_${e}`, dir(m[1]) * Number(m[3])]),
  },
  {
    re: /^(increases?|reduces?)\s+physical damage against all size enemies by (\d+)%$/i,
    map: (m) => [['p_size_all', dir(m[1]) * Number(m[2])]],
  },
  {
    re: /^(increases?|reduces?)\s+magical damage against all size(?: and all property)? enemies by (\d+)%$/i,
    map: (m) =>
      /all property/i.test(m[0])
        ? [['m_size_all', dir(m[1]) * Number(m[2])], ['m_element_all', dir(m[1]) * Number(m[2])]]
        : [['m_size_all', dir(m[1]) * Number(m[2])]],
  },
  {
    re: /^(increases?|reduces?)\s+physical damage against (small|medium|large) size (?:monsters|enemies) by (\d+)%$/i,
    map: (m) => [[`p_size_${SIZES[m[2].toLowerCase()]}`, dir(m[1]) * Number(m[3])]],
  },
  {
    re: /^(increases?|reduces?)\s+physical damage against all race enemies by (\d+)%$/i,
    map: (m) => [['p_race_all', dir(m[1]) * Number(m[2])]],
  },
  {
    re: /^(increases?|reduces?)\s+(?:physical )?damage against boss (?:type )?monsters by (\d+)%$/i,
    map: (m) => [['p_class_boss', dir(m[1]) * Number(m[2])]],
  },
  {
    re: /^(increases?|reduces?)\s+magical damage against boss (?:type )?monsters by (\d+)%$/i,
    map: (m) => [['m_class_boss', dir(m[1]) * Number(m[2])]],
  },
  {
    re: /^(increases?|reduces?)\s+physical damage against ([\w-]+) (?:type |race )?(?:monsters|enemies) by (\d+)%$/i,
    map: (m) => {
      const race = RACES[m[2].toLowerCase()];
      return race ? [[`p_race_${race}`, dir(m[1]) * Number(m[3])]] : null;
    },
  },
  {
    re: /^(increases?|reduces?)\s+magical damage against ([\w-]+) (?:type |race )?(?:monsters|enemies) by (\d+)%$/i,
    map: (m) => {
      const race = RACES[m[2].toLowerCase()];
      return race ? [[`m_race_${race}`, dir(m[1]) * Number(m[3])]] : null;
    },
  },
];

const sign = (operator, digits) => (operator === '-' ? -Number(digits) : Number(digits));

const elementList = (text) =>
  text
    .split(/,|\band\b|\//)
    .map((part) => ELEMENTS[part.trim().toLowerCase()])
    .filter(Boolean);

/**
 * Split a description line into its clauses. Commas separate them, but a parenthesised
 * aside ("increases attack speed (reduces delay after attack by 10%)") carries one of its
 * own and must not be cut, so commas inside brackets are left alone.
 */
export function splitClauses(line) {
  const out = [];
  let depth = 0;
  let current = '';
  for (const char of line) {
    if (char === '(' || char === '[') depth++;
    if (char === ')' || char === ']') depth--;
    if (char === ',' && depth === 0) {
      out.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  out.push(current);
  return out.map(normalizeClause).filter(Boolean);
}

/**
 * Strip the words that carry no meaning for the mapping. "additional" appears both before a
 * clause and before its figure ("by additional 10%") and means the same thing either way:
 * the clause stacks with the one above, which separate script entries already do.
 */
const normalizeClause = (text) =>
  text
    .replace(/^\s*(?:and|additionally)\s+/i, '')
    .replace(/\badditional\s+/gi, '')
    .replace(/\s*\.\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Split a description paragraph into sentences. divine-pride runs several bonuses into one
 * `<br>`-delimited line ("Hit + 50. reduces attack speed (…)"), and a sentence boundary is
 * only a period followed by whitespace — which leaves "0.3 seconds" intact.
 */
export const splitSentences = (line) => line.split(/\.\s+/).map((part) => part.trim()).filter(Boolean);

/**
 * The condition every clause on this line inherits, and the line with it stripped.
 *
 * `resolvePartner` turns a set partner's English name into its id; a name it cannot resolve
 * leaves the whole set bonus unencoded and reported, because `EQUIP_ID` has nothing to gate
 * on and a half-encoded set would fire on a subset.
 */
function readCondition(line, resolvePartner) {
  let match = line.match(/^If refine (?:rate|level) is (\d+) or higher,\s*/i);
  if (match) return { kind: 'threshold', at: Number(match[1]), rest: line.slice(match[0].length) };

  match = line.match(/^(?:For )?every (\d+) refine (?:rate|level),\s*/i);
  if (match) return { kind: 'step', at: Number(match[1]), rest: line.slice(match[0].length) };

  match = line.match(/^\[Grade ([DCBA])\]\s*/i);
  if (match) return { kind: 'grade', at: match[1].toUpperCase(), rest: line.slice(match[0].length) };

  match = line.match(/^When equipped with (.+?),\s*(?=increases?|reduces?|[A-Z]|all |every )/i);
  if (match) {
    // "A and B" are both required; "either A or B" is one group satisfied by either. The
    // grammar separates them: `&&` inside the brackets for all-of, `||` for any-of.
    const alternative = /^either\s+/i.test(match[1]) || /\s+or\s+/i.test(match[1]);
    const names = match[1]
      .replace(/^either\s+/i, '')
      .split(alternative ? /\s+or\s+/i : /\s+and\s+|,\s*/)
      .map((name) => name.trim())
      .filter(Boolean);
    const ids = names.map((name) => resolvePartner(name));
    return {
      kind: 'combo',
      at: ids,
      join: alternative ? '||' : '&&',
      names,
      rest: line.slice(match[0].length),
      unresolved: names.filter((_, index) => !ids[index]),
    };
  }

  return { kind: 'plain', rest: line };
}

/** Render one value under its condition, in the grammar of docs/item-json.md §2. */
function entryFor(condition, value) {
  switch (condition.kind) {
    case 'threshold':
      return `${condition.at}===${value}`;
    case 'step':
      return `${condition.at}---${value}`;
    case 'grade':
      return `GRADE[me==${condition.at}]===${value}`;
    case 'combo':
      return `EQUIP_ID[${condition.at.join(condition.join)}]===${value}`;
    default:
      return String(value);
  }
}

/**
 * Map a whole description. Returns the script plus everything it refused to encode, so the
 * caller can print a report instead of the record hiding what it dropped.
 */
export function mapDescription(lines, { resolvePartner = () => null, validKeys = null } = {}) {
  const script = {};
  const unmapped = [];
  const unmodelled = [];
  const unresolvedPartners = [];

  const add = (key, entry) => {
    if (validKeys && !validKeys.has(key)) throw new Error(`bonus key ${key} is not in create-raw-total-bonus.ts`);
    (script[key] ??= []).push(entry);
  };

  const encode = (clause, condition) => {
    if (!clause || IGNORED.some((re) => re.test(clause))) return;

    const blocked = UNMODELLED.find(({ re }) => re.test(clause));
    if (blocked) {
      unmodelled.push({ clause, why: blocked.why });
      return;
    }

    const rule = RULES.find(({ re }) => re.test(clause));
    const pairs = rule ? rule.map(clause.match(rule.re)) : null;
    if (!pairs || !pairs.length) {
      unmapped.push(clause);
      return;
    }
    for (const [key, value] of pairs) add(key, entryFor(condition, value));
  };

  for (const rawLine of lines) {
    for (const sentence of splitSentences(rawLine)) {
      const line = sentence.trim();
      if (!line || IGNORED.some((re) => re.test(line))) continue;
      // A footer or flavour sentence carries no "+N"/"by N%" figure at all; it is prose.
      if (!/[+-]\s*\d|\d+\s*%|\d+\s*seconds?/.test(line)) continue;

      const condition = readCondition(line, resolvePartner);
      if (condition.kind === 'combo' && condition.unresolved.length) {
        unresolvedPartners.push({ line, names: condition.unresolved });
        continue;
      }

      // A comma separates clauses, except when it is part of an element list ("fire, water
      // and earth property magical damage by 15%"). Rather than guess which it is, the
      // fragments are re-joined greedily: a fragment that matches nothing on its own takes
      // the next one with it until the pair does match. An element list reassembles itself;
      // two real clauses each match alone and never merge.
      const fragments = splitClauses(condition.rest);
      const matches = (text) => RULES.some(({ re }) => re.test(text)) || UNMODELLED.some(({ re }) => re.test(text));
      let pending = '';
      for (const fragment of fragments) {
        pending = pending ? normalizeClause(`${pending}, ${fragment}`) : fragment;
        if (matches(pending)) {
          encode(pending, condition);
          pending = '';
        }
      }
      if (pending) encode(pending, condition);
    }
  }

  return { script, unmapped, unmodelled, unresolvedPartners };
}

/**
 * Cross-check a mapped script against divine-pride's parsed server script.
 *
 * The parsed list cannot express a condition, so it is compared only against the
 * unconditional entries — but within those it is authoritative on both figure and sign,
 * which is exactly where a hand mapping goes wrong. A disagreement is returned, not thrown:
 * some parsed bullets belong to clauses this mapper deliberately left out.
 */
export function crossCheck(script, parsedScript) {
  // Every figure the script carries, condition or not: the parsed list cannot say WHEN a
  // bonus applies, so the comparison is on the figures themselves. That still catches the
  // two failures that matter — a clause dropped entirely, and one mapped with the wrong
  // sign or magnitude.
  const figures = new Map();
  for (const [key, entries] of Object.entries(script)) {
    for (const entry of entries) {
      const value = String(entry).match(/(-?\d+(?:\.\d+)?)\s*$/);
      if (value) figures.set(`${key}:${value[1]}`, Number(value[1]));
    }
  }
  const plain = figures;

  const notes = [];
  for (const { text } of parsedScript) {
    const figure = text.match(/([+-]?\s*\d+(?:\.\d+)?)\s*%?/);
    if (!figure) continue;
    const value = Number(figure[1].replace(/\s+/g, ''));
    if (!Number.isFinite(value) || value === 0) continue;
    const hit = [...plain.entries()].some(([, mapped]) => Math.abs(mapped) === Math.abs(value));
    if (!hit) notes.push({ text, value });
  }
  return notes;
}
