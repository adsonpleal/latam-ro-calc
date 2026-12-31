/**
 * What the **Criação** panel remembers between visits — card uEik1SuGqvMlFbPEiPHH.
 *
 * Adson asked for one thing to survive a reload: "os valores dos preços devem ficar salvos
 * para próximas sessões". The prices are kept here, and so is the rest of the panel, for the
 * same reason the slot-colour *names* are kept in `CalcStorage` rather than on the build:
 * what a Tubo de Ensaio costs on this server is one person's own market reading, not a
 * property of a damage build. Putting it on `MainModel` would send it down every share link
 * and into every named save, and would overwrite the reader's own prices when they opened
 * somebody else's build.
 *
 * Framework-free, structurally typed and validated here rather than at the reader, so a
 * hand-edited or half-written key cannot take the page down. See {@link sanitizeCraftingPlan}.
 */

/** One craft on the list: a skill, the item it makes, and how many are wanted. */
export interface CraftingPlanEntry {
  /** A {@link CraftingSkillKey} — kept as a plain string so this module needs no catalog. */
  skill: string;
  productId: number;
  quantity: number;
}

export interface CraftingPlan {
  /**
   * The crafting skills on screen, in the order they were added. Held apart from
   * {@link CraftingPlanEntry} because a skill is picked before it has anything under it:
   * the panel draws a container per skill, and an empty one is a container waiting for its
   * first item rather than a skill nobody chose.
   */
  skills: string[];
  entries: CraftingPlanEntry[];
  /**
   * The level a crafting skill is being priced at, by skill key — a choice about this
   * plan, which is why it is stored. Support passives are not here: they are read off the
   * build's own skill tree, where the player set them.
   */
  levels: Record<string, number>;
  /** Zeny each, by item id — what a material costs to buy. */
  prices: Record<number, number>;
  /** Zeny each, by product id — what the finished item is expected to sell for. */
  sale: Record<number, number>;
}

/** As many crafts as the compact list stays readable with. */
export const MAX_CRAFTING_ENTRIES = 20;
/** Every crafting skill a class has is fewer than this; the cap is only against a bad key. */
export const MAX_CRAFTING_SKILLS = 8;
/** A thousand potions is the example on the card; this leaves room above it. */
export const MAX_CRAFTING_QUANTITY = 1_000_000;
/** Above a billion zeny an item is not being brewed for profit. */
export const MAX_CRAFTING_PRICE = 1_000_000_000;

export const emptyCraftingPlan = (): CraftingPlan => ({ skills: [], entries: [], levels: {}, prices: {}, sale: {} });

const wholeInRange = (value: unknown, max = Number.MAX_SAFE_INTEGER): number | null => {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number >= 0 && number <= max ? number : null;
};

/** A `{ id: number }` map, dropping every pair that is not one. */
const numberMap = (raw: unknown, max: number, keyIsNumber: boolean): Record<string, number> => {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (keyIsNumber && !/^\d+$/.test(key)) continue;
    const amount = wholeInRange(value, max);
    if (amount != null && amount > 0) out[key] = amount;
  }
  return out;
};

/**
 * Validate a parsed value into a plan, keeping whatever is usable and dropping the rest.
 * Always answers a plan: an unusable payload reads back as an empty one, which is the same
 * thing a first visit sees.
 */
export function sanitizeCraftingPlan(raw: unknown): CraftingPlan {
  if (!raw || typeof raw !== 'object') return emptyCraftingPlan();
  const { skills, entries, levels, prices, sale } = raw as Partial<CraftingPlan>;
  const list = Array.isArray(entries) ? entries : [];
  const kept: CraftingPlanEntry[] = [];
  for (const entry of list) {
    if (kept.length >= MAX_CRAFTING_ENTRIES) break;
    if (!entry || typeof entry !== 'object') continue;
    const productId = wholeInRange(entry.productId);
    const quantity = wholeInRange(entry.quantity, MAX_CRAFTING_QUANTITY);
    if (typeof entry.skill !== 'string' || !entry.skill || !productId || !quantity) continue;
    // One row per item per skill: the same craft twice would only add its own figures to
    // themselves, and the row carries the quantity that says how many are wanted.
    if (kept.some((other) => other.skill === entry.skill && other.productId === productId)) continue;
    kept.push({ skill: entry.skill, productId, quantity });
  }
  // A plan written before the panel drew one container per skill carries no `skills`: its
  // rows say which were in use, so it reopens on exactly the skills it was last showing.
  // Never released on a tagged build, but every pull request deploys a preview, so a
  // browser that opened one does hold plans in the old shape.
  const named = Array.isArray(skills) ? skills : kept.map((entry) => entry.skill);
  const chosen: string[] = [];
  for (const key of named) {
    if (chosen.length >= MAX_CRAFTING_SKILLS) break;
    if (typeof key === 'string' && key && !chosen.includes(key)) chosen.push(key);
  }
  // A row under a skill no longer on the list would be arithmetic nobody can see.
  const rows = kept.filter((entry) => chosen.includes(entry.skill));
  return {
    skills: chosen,
    entries: rows,
    // A skill level is capped by the catalog, not here — this module knows no skill.
    levels: numberMap(levels, 10, false),
    prices: numberMap(prices, MAX_CRAFTING_PRICE, true),
    sale: numberMap(sale, MAX_CRAFTING_PRICE, true),
  };
}
