import { floor } from '../utils/floor';

/**
 * The healing side of the character sheet: how much HP one cast of a healing skill
 * restores, and how much that is per second.
 *
 * Framework-free and pure, like the rest of `core` — the Cura panel reads it and so do
 * the specs. It is deliberately separate from the damage pipeline: no stage here is ever
 * read by `damage-calculator.ts`, and `healPower`/`healReceived` keep the display-only
 * status they were registered with (see healing-stats.spec.ts). The panel is a second
 * reader of the same equipment sheet, not a new multiplier in the damage chain.
 *
 * ## The formula
 *
 * bROWiki's [Curar](https://browiki.org/wiki/Curar) article (read 27/11/2026) writes it
 * in two halves:
 *
 *     Cura A = [(Nv. de Base + INT) / 5] x Fator
 *     Cura B = (ATQM da arma + ATQM do refino da arma) x [1 + (Nv. da arma / 100)]
 *     Cura final = Cura A + Cura B
 *
 * `Fator` is that article's own per-level column, 3 per skill level — 3 at Nv 1 up to 30
 * at Nv 10. The brackets are floors, and only the division by 5 is floored inside Cura A.
 *
 * Two things the same article is explicit about, and both matter:
 *
 * - **Only the weapon's own ATQM counts.** "Não é influenciada pelo ATQM dado como bônus
 *   de equipamento" — the status ATQM and every `matk` line on a head, armour or card stay
 *   out. That is why {@link HealInput} asks for `weaponMatk` rather than a total.
 * - **Heal effectiveness enters at the base.** "Valor de cura é influenciado por itens que
 *   aumentam a efetividade de cura, entrando na fórmula Base da Cura", so it scales
 *   `Cura A + Cura B` and not the skill multiplier above it.
 *
 * The client's own description of Curar agrees on the inputs without publishing a table:
 * "Curar é afetada pela INT, nível do usuário e por bônus de efetividade de cura."
 *
 * One skill of the line does not use it at all: Mediale Votum restores a share of the
 * *target's* HP máx. instead, which is {@link calcPulseHeal} — the same percentage stages
 * over a different base.
 *
 * ## C.Mais
 *
 * The fourth-class trait is a second, separate percentage. bROWiki's
 * [Talentos](https://browiki.org/wiki/Talentos) article (read 28/11/2026): "Cura Mais
 * (C.Mais) aumenta a efetividade de cura final em valores porcentuais (%). Esse aumento é
 * aplicado após os efeitos normais de aumento da efetividade de cura" — 20 C.Mais turns a
 * 20.000 heal into 24.000 — and each point of CRV gives one point of it. It is therefore
 * its own stage, after `healPower`, and never summed into it.
 */

/**
 * bROWiki's `Fator` column for Curar: 3 per skill level.
 *
 * A function rather than a literal table because the column is exactly linear across all
 * ten levels and a transcribed table would only invite a typo.
 */
export const healFactor = (skillLevel: number): number => 3 * Math.max(0, skillLevel);

/**
 * One line of the "Efetividade de cura" breakdown the panel prints: where a slice of
 * `healPower` came from, and how much it is worth.
 *
 * `key` is either the literal `'equipment'` or a catalog skill name, which the view
 * resolves through `resolveSkillMeta` so the reader sees the client's own pt-BR label.
 */
export interface HealPowerSource {
  key: string;
  level?: number;
  value: number;
}

export interface HealInput {
  /** The caster's base level — `Nv. de Base`, not job level. */
  baseLevel: number;
  /** Total INT, as the status window shows it (base + job + equipment + buffs). */
  int: number;
  /** Level of the healing skill being cast. */
  skillLevel: number;
  /**
   * The weapon's own ATQM: its base `matk` plus what the refine added. The engine's
   * `rawWeaponMATK` minus variance, which is the same sum bROWiki calls
   * "ATQM da arma + ATQM do refino da arma". Zero when healing bare-handed.
   */
  weaponMatk: number;
  /** The weapon's level (1-5); 0 bare-handed, which makes Cura B zero as well. */
  weaponLevel: number;
  /** "Efetividade de cura", summed from every source, in percent. */
  healPower: number;
  /** "C.Mais" — CRV plus the equipment lines — in percent of the heal. Defaults to 0. */
  healPlus?: number;
  /**
   * What this skill restores as a percentage of the base heal: 100 for Curar itself,
   * 200-320 for Curatio. Defaults to 100.
   */
  skillEffectiveness?: number;
  /**
   * HP added after the skill's own percentage and before the target's "Cura recebida":
   * Prece Divina's `C.Mais x Nv.` term. Defaults to 0.
   */
  flatBonus?: number;
  /** "Cura recebida" on whoever is being healed, in percent. Defaults to 0. */
  targetHealReceived?: number;
}

/** Every stage of one cast, so the panel can show the derivation rather than a figure. */
export interface HealBreakdown {
  /** `[(Nv. de Base + INT) / 5] x Fator` — or, for a pulse heal, its share of the max HP. */
  healA: number;
  /** `ATQM da arma x [1 + Nv. da arma / 100]` */
  healB: number;
  /** `Cura A + Cura B`, before any percentage. */
  baseHeal: number;
  /** After "Efetividade de cura". */
  withHealPower: number;
  /** After "C.Mais". Equal to `withHealPower` on a build with none. */
  withHealPlus: number;
  /** After the skill's own effectiveness (Curatio, Sopro Divino's party term) and its flat term. */
  withSkillEffectiveness: number;
  /** After the target's "Cura recebida" — the HP the target actually gains. */
  total: number;
}

/**
 * One cast, stage by stage.
 *
 * Each stage truncates, the way the server int-casts every intermediate it keeps (the
 * same reason skill ratios floor rather than round — see skill-ratio-truncation). No
 * recorded heal packet has been read against this yet, so the flooring is the convention
 * the rest of the engine follows and not a measured fact; a replay carrying a heal is
 * what would confirm it.
 */
export const calcHeal = (input: HealInput): HealBreakdown => {
  const { baseLevel, int, skillLevel, weaponMatk, weaponLevel } = input;

  return healStages(floor((baseLevel + int) / 5) * healFactor(skillLevel), floor(weaponMatk * (1 + weaponLevel / 100)), input);
};

/**
 * The percentage stages, run over a base somebody else worked out.
 *
 * Shared by `calcHeal` and {@link calcPulseHeal} so the order of the stages — and which
 * of them truncate — is written once. Everything a heal has in common lives here; what
 * differs between the two is only how `Cura A + Cura B` was arrived at.
 */
const healStages = (healA: number, healB: number, input: Omit<HealInput, 'baseLevel' | 'int' | 'skillLevel' | 'weaponMatk' | 'weaponLevel'>): HealBreakdown => {
  const baseHeal = healA + healB;

  const withHealPower = floor(baseHeal * (1 + input.healPower / 100));
  const withHealPlus = floor(withHealPower * (1 + (input.healPlus ?? 0) / 100));
  const withSkillEffectiveness = floor(withHealPlus * ((input.skillEffectiveness ?? 100) / 100)) + floor(input.flatBonus ?? 0);
  const total = floor(withSkillEffectiveness * (1 + (input.targetHealReceived ?? 0) / 100));

  return { healA, healB, baseHeal, withHealPower, withHealPlus, withSkillEffectiveness, total };
};

/** One pulse of a heal that restores a share of the target's own HP. */
export interface PulseHealInput {
  /** The target's "HP máx." — the whole of the base, so a heal on a tank is a big heal. */
  targetMaxHp: number;
  /** What one pulse restores, as a percentage of that HP máx. */
  percentOfMaxHp: number;
  /** "Efetividade de cura", summed from every source, in percent. */
  healPower: number;
  /** "C.Mais" — CRV plus the equipment lines — in percent of the heal. Defaults to 0. */
  healPlus?: number;
  /** "Cura recebida" on whoever is being healed, in percent. Defaults to 0. */
  targetHealReceived?: number;
}

/**
 * One pulse of Mediale Votum, stage by stage.
 *
 * A second formula rather than a `skillEffectiveness` on top of `calcHeal`, because the
 * base is a different thing entirely: the client's own table reads "2% do HP máx." to
 * "10% do HP máx." and its description says "O valor de cura depende do HP do alvo" —
 * nothing of the caster's level, INT or weapon ATQM is in it. All three client locales
 * agree, and so does bROWiki's
 * [Mediale Votum](https://browiki.org/wiki/Mediale_Votum) article (read 29/11/2026),
 * which also supplies the two percentages that *do* reach it: "O valor curado é afetado
 * pela Efetividade de cura e C.Mais". They are therefore the same two stages, in the same
 * order, that every other heal in this module runs through.
 *
 * rAthena disagrees, and knowingly: its `CD_MEDIALE_VOTUM` branch of `skill_calc_heal`
 * computes `(Nv. de Base + INT) / 5 * 30` and turns the level column into a
 * `+2% x Nv.` heal bonus, under the comment "Does the learned level of heal affect this
 * skill?". That is a server emulator reading the same table the other way; the client's
 * own text is what the panel follows, as it does everywhere else.
 */
export const calcPulseHeal = (input: PulseHealInput): HealBreakdown =>
  healStages(floor(input.targetMaxHp * (input.percentOfMaxHp / 100)), 0, input);

/** One item the Cura panel offers as an example of where "Cura recebida" comes from. */
export interface HealReceivedExample {
  id: number;
  name: string;
  value: number;
}

/**
 * A few real items that raise the *target's* "Cura recebida", for the field's help popover.
 *
 * Read off `script.healReceived` rather than written by hand, so the names follow the
 * reader's language and the list cannot go stale against the item data. Only entries whose
 * script is a bare number are offered: the rest are conditional (`EQUIP_ID[...]`,
 * `REFINE[...]`, a refine ladder) and there is no single honest percentage to print for
 * them. Highest first, so the examples are the ones worth knowing.
 */
export const healReceivedExamples = (
  items: Readonly<Record<number, { id?: number; name?: string; script?: Record<string, any>; }>>,
  limit = 4,
): HealReceivedExample[] => {
  const found: HealReceivedExample[] = [];

  for (const [key, item] of Object.entries(items || {})) {
    const script = item?.script?.['healReceived'];
    const first = Array.isArray(script) ? script[0] : script;
    const value = typeof first === 'number' ? first : Number(first);
    if (!item?.name || !Number.isFinite(value) || value <= 0 || !/^\s*\d+(\.\d+)?\s*$/.test(String(first))) continue;

    found.push({ id: item.id ?? Number(key), name: item.name, value });
  }

  return found
    .sort((a, b) => b.value - a.value || a.id - b.id)
    .slice(0, Math.max(0, limit));
};
