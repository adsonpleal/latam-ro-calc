import { ClassName } from '../jobs/_class-name';

/**
 * The ArchBishop line, root first, and the one question the startup bundle asks about
 * healing: does this class get a Cura panel at all.
 *
 * Kept apart from `skills/healing-skills.ts` on purpose. Everything else about healing —
 * the formula, the skill tables, the rotation — is loaded with the panel, on demand, and
 * only by the builds that have one; importing that module to read four class names would
 * pull all of it back into the bundle every visitor waits on.
 *
 * Adson's wording on card c3W2qySdAGV69qMOyM5w is "quando classes da linha do arcebispo
 * estiverem selecionadas", so the gate is this lineage and nothing else. The Monk branch
 * (Champion, Sura, Inquisitor) extends the same Acolyte in `src/app/jobs` and does keep
 * Curar in game, and Templários learn it too — the client's own description lists their
 * prerequisites — but neither is the ArchBishop line and neither was asked for.
 */
export const HEAL_CLASS_LINE: readonly ClassName[] = [
  ClassName.Acolyte,
  ClassName.HighPriest,
  ClassName.ArchBishop,
  ClassName.Cardinal,
];

/** Whether the Cura panel shows at all for this class. */
export const hasHealingPanel = (className: ClassName): boolean => HEAL_CLASS_LINE.includes(className);
