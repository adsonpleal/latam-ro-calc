import { ClassName } from '../jobs/_class-name';

/**
 * The classes that get a **Criação** panel, and the one question the startup bundle asks
 * about crafting: does this build have a crafting skill at all.
 *
 * Kept apart from `crafting-catalog.ts` for the same reason `heal-gate.ts` is kept apart
 * from `skills/healing-skills.ts`: the catalog, the recipes and the formulas are loaded
 * with the panel, on demand, and only by the builds that have one. Importing that module
 * here to read a couple of class names would pull all of it into the bundle every visitor
 * waits on. The tokens are exported from here so the catalog reads them back rather than
 * repeating them — one list, and no way for the gate and the skills to drift apart.
 *
 * Adson's wording on card uEik1SuGqvMlFbPEiPHH is "Precisamos aplicar pras classes de
 * ferreiro e de alquimista", so the gate is those two lineages — and a lineage is already
 * something a build carries. `src/app/jobs` has no `Blacksmith.ts` and no `Alchemist.ts`,
 * because the class picker jumps from the 1st class to the transcendent 2nd, but every
 * class descended from one holds its token in `classNameSet`: a Mestre-Ferreiro is
 * `[Merchant, Blacksmith, Whitesmith]` and a Cientista `[Merchant, Alchemist, Creator,
 * Genetic, Biolo]`, which `class-lineage.spec.ts` pins against the client's own jobs.json.
 * So the gate asks for the ancestor rather than listing its descendants, and a tier added
 * above Engenheiro or Cientista arrives with the panel already working.
 *
 * Mercadores are out on purpose: bROWiki's "A Arte da Alquimia e da Forja" navbox lists no
 * crafting skill for them (Mammonita, Desconto, Superfaturar, the cart skills), and the
 * forging and brewing trees only open at the 2nd class — which is exactly where the
 * Ferreiro and Alquimista tokens first appear, and why the gate reads those two and not
 * `Merchant`, which both lines also carry.
 */
/** Mestre-Ferreiro and up: the forging skills. */
export const FERREIRO_LINE = ClassName.Blacksmith;
/** Criador and up: the brewing skills. */
export const ALQUIMISTA_LINE = ClassName.Alchemist;
/**
 * Bioquímico and up: the two skills that hand back a quantity rather than a chance. Inside
 * {@link ALQUIMISTA_LINE} and not a line of its own — a Criador has the brewing tree but
 * neither of these, which only open at the 3rd class, so the token to ask for is that
 * class's own.
 */
export const BIOQUIMICO_LINE = ClassName.Genetic;

const CRAFTING_LINES: readonly ClassName[] = [FERREIRO_LINE, ALQUIMISTA_LINE];

/**
 * Whether the Criação panel shows at all for this build, from its `classNameSet`.
 */
export const hasCraftingPanel = (classNames: Iterable<string> | undefined | null): boolean => {
  if (!classNames) return false;
  const held = classNames instanceof Set ? classNames : new Set<string>(classNames);
  return CRAFTING_LINES.some((line) => held.has(line as string));
};
