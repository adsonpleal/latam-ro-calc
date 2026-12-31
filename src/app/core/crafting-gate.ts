import { ClassName } from '../jobs/_class-name';

/**
 * The classes that get a **Criação** panel, and the one question the startup bundle asks
 * about crafting: does this build have a crafting skill at all.
 *
 * Kept apart from `crafting-catalog.ts` for the same reason `heal-gate.ts` is kept apart
 * from `skills/healing-skills.ts`: the catalog, the recipes and the formulas are loaded
 * with the panel, on demand, and only by the builds that have one. Importing that module
 * here to read six class names would pull all of it into the bundle every visitor waits on.
 * The two lineages are exported from here so the catalog reads them back rather than
 * repeating them — one list, and no way for the gate and the skills to drift apart.
 *
 * Adson's wording on card uEik1SuGqvMlFbPEiPHH is "Precisamos aplicar pras classes de
 * ferreiro e de alquimista", so the gate is those two lineages. **Neither Ferreiro nor
 * Alquimista exists as a class in the simulator** — `src/app/jobs` has no `Blacksmith.ts`
 * and no `Alchemist.ts`, because the class picker jumps from the 1st class to the
 * transcendent 2nd — so each line starts one tier up, at Mestre-Ferreiro and Criador, and
 * every class above them inherits the skills.
 *
 * Mercadores are out on purpose: bROWiki's "A Arte da Alquimia e da Forja" navbox lists no
 * crafting skill for them (Mammonita, Desconto, Superfaturar, the cart skills), and the
 * forging and brewing trees only open at the 2nd class.
 */
/** Mestre-Ferreiro and up: the forging skills. */
export const FERREIRO_LINE = [ClassName.Whitesmith, ClassName.Mechanic, ClassName.Meister] as const;
/** Criador and up: the brewing skills. */
export const ALQUIMISTA_LINE = [ClassName.Creator, ClassName.Genetic, ClassName.Biolo] as const;
/**
 * Bioquímico and up: the two skills that hand back a quantity rather than a chance.
 * A subset of {@link ALQUIMISTA_LINE} and not a line of its own — a Criador has the
 * brewing tree but neither of these, which only open at the 3rd class.
 */
export const BIOQUIMICO_LINE = [ClassName.Genetic, ClassName.Biolo] as const;

export const CRAFTING_CLASS_LINES: readonly ClassName[] = [...FERREIRO_LINE, ...ALQUIMISTA_LINE];

/** Whether the Criação panel shows at all for this class. */
export const hasCraftingPanel = (className: ClassName): boolean => CRAFTING_CLASS_LINES.includes(className);
