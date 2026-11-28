// divine-pride as an ITEM source, for the one case `latam-items.json` cannot serve: an
// item LATAM has not shipped and that has no record in `item.json` either.
//
// `scaffold.mjs` reads the pt-BR name, description, aegisName and slot count out of
// `latam-items.json`, which is generated from LATAM server data — so for a pre-release id
// it has nothing to read, and the skill's whole procedure stalls at step 1. This module is
// the pre-release counterpart: it reads the same structural fields and the effect text off
// divine-pride, which `docs/item-json.md` already names as the source for a `preRelease`
// record's English `name` and `description`.
//
// It is the item-side twin of `../add-ro-monster/dp-source.mjs`, and exists for the same
// reason: so the numbers are MACHINE-READ and reproducible rather than transcribed by
// hand. Re-running it reproduces the record.
//
// Two sources on the page, with different jobs:
//
//   - the **prose description** (the block above "Class:") carries the effects *with their
//     conditions* — refine thresholds, set bonuses, grade clauses — which is what the
//     `script` grammar needs. It is the primary source, exactly as the pt-BR description is
//     for a live item.
//   - the **parsed script** ("These information ignore any conditions.") carries the
//     server's own unconditional bonuses. It cannot express a condition, so it cannot drive
//     the mapping — but every figure in it must turn up in the record, which makes it a
//     cross-check. See the `dp-parsed-server-script` note: the two have disagreed, and when
//     they do the parsed script is right (400336's iRO text says "reduces damage received
//     from players by 5%" where the script, and the Korean, say it *increases* it).
//
// Trust boundary: a fetched page is untrusted input. Every enum — item type, sub type,
// equip location, job gate — is validated against the calculator's own vocabulary, and
// anything unrecognized THROWS rather than being passed through.

export const DP_URL = (id) => `https://www.divine-pride.net/database/item/${id}`;
export const DP_SEARCH_URL = (query, page) =>
  `https://www.divine-pride.net/database/item?query=${encodeURIComponent(query)}&page=${page}`;

const USER_AGENT = 'latam-ro-calc item import';

/**
 * Flatten the page to tag-separated tokens. Scripts and styles go first, so their contents
 * can never be mistaken for page text. Every `<br>` in the description becomes a boundary,
 * which is what makes the prose arrive one line per token.
 */
const tokens = (html) => {
  const stripped = html.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, '');
  return stripped
    .replace(/<[^>]+>/g, '|')
    .replace(/&#x([0-9A-Fa-f]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .split('|')
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
};

export async function fetchItemPage(id, fetchImpl = fetch) {
  const response = await fetchImpl(DP_URL(id), { headers: { 'user-agent': USER_AGENT } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${DP_URL(id)} -> HTTP ${response.status}`);
  return response.text();
}

/**
 * Every id whose English name matches `query`, as divine-pride's own item search returns
 * them. Used to ENUMERATE a release's items rather than assume an id range is contiguous:
 * the Herosria weapons, for instance, are spread over 26 separate new-style id blocks.
 *
 * Note the sibling filter `?description=` searches only the dpRO text, which for gear is
 * effects-only — it misses every piece whose flavour line exists solely on another server.
 */
export async function searchItems(query, fetchImpl = fetch) {
  const found = new Map();
  for (let page = 1; page <= 20; page++) {
    const response = await fetchImpl(DP_SEARCH_URL(query, page), { headers: { 'user-agent': USER_AGENT } });
    if (!response.ok) throw new Error(`${DP_SEARCH_URL(query, page)} -> HTTP ${response.status}`);
    const html = await response.text();
    const table = html.slice(html.indexOf('<table'), html.indexOf('</table>', html.indexOf('<table')));
    const rows = [...table.matchAll(/\/database\/item\/(\d+)"[^>]*>\s*([^<]*)/g)];
    if (!rows.length) return [...found.values()].sort((a, b) => a.id - b.id);
    for (const [, id, name] of rows) {
      const clean = name.replace(/&#x27;/g, "'").replace(/&amp;/g, '&').trim();
      if (!found.has(Number(id))) found.set(Number(id), { id: Number(id), name: clean });
    }
  }
  throw new Error(`${query}: more than 20 pages of results — narrow the query`);
}

/** The label/value pairs an equipment description ends with, from either server's wording. */
const FOOTER_LABELS = [
  'Class',
  'Type',
  'Attack',
  'Magic Attack',
  'Defense',
  'Def',
  'Location',
  'Weight',
  'Weapon Level',
  'Armor Level',
  'Required Level',
  'Jobs',
  'Usable by',
  'Range',
];

const readFooter = (footerTokens) => {
  const footer = {};
  for (let i = 0; i < footerTokens.length - 1; i++) {
    const token = footerTokens[i].trim();
    const label = token.replace(/\s*:$/, '');
    if (FOOTER_LABELS.includes(label) && /:$/.test(token)) footer[label] = footerTokens[i + 1];
  }
  return footer;
};

/** Does this text carry any Latin letters at all? A Korean-only block carries none. */
const isEnglish = (text) => /[A-Za-z]/.test(text);

/**
 * The per-server description blocks below the "Sources" tab, as `{ server: tokens }`.
 *
 * divine-pride serves one block per server, each with that server's own name, description
 * and footer. They matter in one case: an item whose default (dpRO) text has never been
 * translated, which arrives as Korean. `docs/item-json.md` already names the iRO page as the
 * first choice for a `preRelease` record's English name and description, so when the
 * default block is not English the iRO one is read instead of transliterating anything.
 */
function serverBlocks(all, from) {
  const blocks = new Map();
  const headings = [];
  for (let i = from; i < all.length; i++) {
    if (/^[a-zA-Z]+RO(?:M|G)? - [A-Z][a-z]+$/.test(all[i])) headings.push(i);
  }
  for (let h = 0; h < headings.length; h++) {
    const start = headings[h];
    const end = h + 1 < headings.length ? headings[h + 1] : all.length;
    blocks.set(all[start], all.slice(start + 1, end));
  }
  return blocks;
}

/**
 * Parse one item page into the fields `item.json` carries, plus the effect text.
 *
 * Everything is read between the item's own heading and the "Sources" tab: a divine-pride
 * page also renders the other servers' descriptions, the edit history and a site-wide
 * sidebar, all of which look like item text to a whole-document search.
 */
export function parseItemPage(html, id) {
  const all = tokens(html);

  const anchor = all.indexOf(String(id));
  if (anchor < 1) throw new Error(`${id}: page does not carry this id in its heading — served for another item?`);

  const name = all[anchor - 1];
  const aegisName = all[anchor + 1];
  if (!name) throw new Error(`${id}: could not read the item's name`);
  if (!/^[A-Za-z0-9_']+$/.test(aegisName ?? '')) {
    throw new Error(`${id}: ${JSON.stringify(aegisName)} does not look like an aegisName`);
  }

  // The body ends at the "Sources" tab strip; past it come the other servers' texts.
  const end = all.findIndex((token, index) => index > anchor && token === 'Sources');
  const body = all.slice(anchor, end < 0 ? all.length : end);

  // "Item information" is the structured block: Sell price / Weight / Type / Sub Type /
  // Location / Added. It is read as label-value pairs, never positionally.
  const infoStart = body.indexOf('Item information');
  if (infoStart < 0) throw new Error(`${id}: no "Item information" block — not an item page?`);
  const info = {};
  for (let i = infoStart; i < body.length - 1; i++) {
    if (['Sell price', 'Weight', 'Type', 'Sub Type', 'Location', 'Added'].includes(body[i])) {
      info[body[i]] = body[i + 1];
    }
  }
  if (!info.Type) throw new Error(`${id}: "Item information" carries no Type`);

  // The description is everything between the server-tab strip and the footer every
  // equipment description ends with. The footer's own label/value pairs are the structural
  // figures; they are parsed from it rather than from the prose.
  const descStart = body.findIndex((token, index) => index > 2 && /^(Armor|Weapon|Card|Etc|Usable)$/.test(token));
  const footerStart = body.findIndex((token) => /^(?:Class|Type)\s*:$/.test(token));
  // Two tokens of type/subtype sit between the tab strip and the prose.
  let descriptionLines =
    descStart >= 0 && footerStart > descStart
      ? body.slice(descStart + 2, footerStart).map((line) => (line === '_' ? '' : line))
      : [];
  let footer = footerStart >= 0 ? readFooter(body.slice(footerStart, infoStart)) : {};
  let source = 'dpRO';
  let displayName = name;

  // An item whose dpRO text was never translated arrives as Korean. Fall back to the iRO
  // block, which `docs/item-json.md` names as the first choice anyway — never to a
  // transliteration of the Korean, which `no-guessing-translations` forbids outright.
  if (!descriptionLines.some(isEnglish) || !Object.keys(footer).length) {
    const blocks = serverBlocks(all, end < 0 ? anchor : end);
    const heading = [...blocks.keys()].find((key) => key.startsWith('iRO')) ?? [...blocks.keys()].find((key) => key.endsWith('English'));
    const block = heading ? blocks.get(heading) : null;
    if (!block || !block.length) {
      throw new Error(`${id}: no English description on the page (dpRO text is not English and there is no iRO block)`);
    }
    const blockFooterStart = block.findIndex((token) => /^(?:Class|Type)\s*:$/.test(token));
    if (blockFooterStart < 1) throw new Error(`${id}: the ${heading} block has no footer to read`);
    source = heading;
    displayName = block[0];
    descriptionLines = block.slice(1, blockFooterStart).map((line) => (/^-{3,}$/.test(line) || line === '_' ? '' : line));
    footer = readFooter(block.slice(blockFooterStart));
  }

  // The parsed server script. Each bullet links to the bonus's own function id, which is a
  // stabler handle than the sentence around it.
  const parsedScript = [];
  const scriptsAt = html.indexOf('These information ignore any conditions');
  if (scriptsAt > 0) {
    const region = html.slice(scriptsAt, html.indexOf('</ul>', scriptsAt) + 5);
    for (const match of region.matchAll(/<a href="\/database\/item\?function=(\d+)">([\s\S]*?)<\/a>/g)) {
      parsedScript.push({
        functionId: Number(match[1]),
        text: tokens(match[2]).join(' ').replace(/\s+/g, ' ').trim(),
      });
    }
    // Plain stat bullets (Def, POW, P.Atk…) carry no function link.
    for (const match of region.matchAll(/<li[^>]*>((?:(?!<a )[\s\S])*?)<\/li>/g)) {
      const text = tokens(match[1]).join(' ').replace(/\s+/g, ' ').trim();
      if (text) parsedScript.push({ functionId: null, text });
    }
  }

  // divine-pride keeps the client's `[N]` slot suffix on its English names; a pre-release
  // id has no `latam-items.json` row to take `slotCount` from, so this suffix is the only
  // signal there is. It is the client's own, not an inference from the item's kind.
  const slotMatch = displayName.match(/\[(\d)\]\s*$/) ?? name.match(/\[(\d)\]\s*$/);

  return {
    id,
    source,
    name: displayName,
    aegisName,
    slots: slotMatch ? Number(slotMatch[1]) : 0,
    description: descriptionLines.join('\n'),
    descriptionLines,
    info,
    footer,
    parsedScript,
  };
}

export async function loadItem(id, fetchImpl = fetch) {
  const html = await fetchItemPage(id, fetchImpl);
  return html === null ? null : parseItemPage(html, id);
}
