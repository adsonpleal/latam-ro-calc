import type { SkillName } from './skill-meta.generated';
import { ClassName } from '../jobs/_class-name';
import { HEAL_CLASS_LINE } from '../core/heal-gate';
import type { SkillTimingModel } from '../utils/calc-skill-aspd';

/**
 * The healing skills the Cura rotation can cast, and the only ones it can.
 *
 * Four skills: Curar (28), Curatio (2051), Sopro Divino (2043) and Prece Divina (5280) —
 * the ones that are one cast of Curar's own formula. That is the first version Adson
 * chose on card c3W2qySdAGV69qMOyM5w. The rest of the line's heals restore a share of the
 * target's max HP (Competentia, Reparatio) or tick for a duration (Santuário, Renovatio,
 * Mediale Votum, Epiclesis); both need inputs this panel does not have yet, and neither
 * is here.
 *
 * ## One base heal, four skills
 *
 * None of the other three has a healing formula of its own: each relays Curar and then
 * scales it. rAthena's `AB_HIGHNESS_HEAL` and `AB_CHEAL` call `skill_calc_heal` with
 * `AL_HEAL` and the caster's own Curar level, and the client's descriptions say the same
 * in words — Curatio "recupera o HP do alvo de forma mais eficiente que a habilidade
 * [Curar]", Sopro Divino "conjura [Curar] nos membros do grupo ao redor do usuário", and
 * bROWiki writes Prece Divina's amount as "HP de Curar x (1 + Bônus base)".
 *
 * That is why {@link HealSkillModel} carries an `effectiveness` instead of a formula: the
 * base comes from `calcHeal` at a Curar level, and each skill applies its own percentage on
 * top. Curar's own step is cast at the level picked on the step, like every step of
 * Batalha's rotation; the other three relay the Curar level the build learned, which is
 * the level rAthena reads with `pc_checkskill(sd, AL_HEAL)`.
 *
 * ## Timings
 *
 * `fct`/`vct`/`acd`/`cd` are the client's own "Informação de Conjuração / Espera" window,
 * read from `src/assets/demo/data/skill-delay.json` (ids 28, 2051, 2043 and 5280) — the
 * same table `skill-delay.spec.ts` holds every attack skill to. Seconds here, milliseconds
 * there, which is why `healing.spec.ts` re-reads that file and pins all four fields of
 * every row against it rather than trusting the transcription.
 */
export interface HealSkillModel extends SkillTimingModel {
  /** Catalog name, so `resolveSkillMeta` can give the client's own pt-BR label. */
  name: SkillName;
  /** In-game id — the icon, the description, and the `cd__<id>` item reductions. */
  id: number;
  /** Highest level the client publishes for it. */
  maxLevel: number;
  /**
   * What this skill restores, as a percentage of the base heal, at `level`. `members` is
   * the party size, which only Sopro Divino reads.
   */
  effectiveness: (level: number, members: number) => number;
  /** HP added on top of the percentage, from the caster's C.Mais. Prece Divina only. */
  flat?: (level: number, healPlus: number) => number;
  /**
   * This skill *is* Curar: the level its step is cast at is the level its base heal is
   * computed at. The other three only relay a cast of Curar — at the level the build
   * learned — while their own level sets a percentage, an area or a cast time instead.
   */
  isBaseHeal?: boolean;
  /** Heals everyone in an area; the row's figure is then the heal on each of them. */
  isArea?: boolean;
  /** The amount reads the party size, so the row carries the "Grupo" counter. */
  readsPartySize?: boolean;
  /** Earliest class in the ArchBishop line that has it. */
  from: ClassName;
}

/** A full party, the caster included. */
export const MAX_PARTY_SIZE = 12;

/**
 * Curatio's own published column: 200 / 230 / 260 / 290 / 320%.
 *
 * `170 + 30 x Nv` reproduces all five rows of the client's table exactly, and is the
 * expression rAthena uses as well, so it is kept as a formula rather than a transcription.
 */
const curatioEffectiveness = (level: number): number => 170 + 30 * level;

/**
 * Sopro Divino's party term, from bROWiki's
 * [Sopro Divino](https://browiki.org/wiki/Sopro_Divino) article (read 27/11/2026):
 *
 *     Cura = Valor curado + {[(Valor curado / 100) x (Nº de membros x 10)] / 4}
 *
 * which is `Valor x (1 + membros x 0,025)` — 2,5% of the base heal per party member, the
 * caster counted. A party of one is no party: rAthena's `AB_CHEAL` only adds the term when
 * `partycount > 1`, so casting it alone heals exactly what Curar does.
 *
 * The skill's own level sets the area (7x7, 15x15, 31x31) and its cast time, not the
 * amount, which is why `level` goes unread here.
 */
const soproDivinoEffectiveness = (_level: number, members: number): number =>
  100 + (members > 1 ? Math.min(members, MAX_PARTY_SIZE) * 2.5 : 0);

/**
 * Prece Divina's own published column, "+10% / +25% / +30% / +35% / +40%" — the client's
 * table as the feed of 24/11/2026 prints it. A transcription, because the column is not
 * linear.
 */
const PRECE_DIVINA_BONUS = [10, 25, 30, 35, 40];
const preceDivinaEffectiveness = (level: number): number =>
  100 + (PRECE_DIVINA_BONUS[Math.max(1, Math.min(level, PRECE_DIVINA_BONUS.length)) - 1] ?? 0);

export const HEAL_SKILLS: HealSkillModel[] = [
  {
    name: 'Heal',
    id: 28,
    maxLevel: 10,
    fct: 0,
    vct: 0,
    acd: 0.5,
    cd: 0,
    effectiveness: () => 100,
    isBaseHeal: true,
    from: ClassName.Acolyte,
  },
  {
    name: 'Highness Heal',
    id: 2051,
    maxLevel: 5,
    fct: 0,
    vct: 1,
    acd: 1,
    cd: 3,
    effectiveness: curatioEffectiveness,
    from: ClassName.ArchBishop,
  },
  {
    name: 'Coluceo Heal',
    id: 2043,
    maxLevel: 3,
    // The one per-level row of the four: 1,0 / 0,5 / 0,0 s, written as the level
    // function `calcSkillAspd` reads — the same idiom the attack skills use.
    fct: (level: number) => [1, 0.5, 0][Math.max(1, level) - 1] ?? 0,
    vct: 3,
    acd: 0,
    cd: 2,
    effectiveness: soproDivinoEffectiveness,
    isArea: true,
    readsPartySize: true,
    from: ClassName.ArchBishop,
  },
  {
    name: 'Dilectio Heal',
    id: 5280,
    maxLevel: 5,
    fct: 1.5,
    vct: 0,
    acd: 0.5,
    cd: 0.3,
    effectiveness: preceDivinaEffectiveness,
    // bROWiki's [Prece Divina](https://browiki.org/wiki/Prece_Divina) article (read
    // 28/11/2026): "Cura = [HP de Curar x (1 + Bônus base)] + (C.Mais x Nv. de Prece
    // Divina)". The client prints the bonus column and says nothing of this term, so it
    // rests on the wiki alone until a recording carries a Prece Divina heal.
    flat: (level: number, healPlus: number) => Math.max(0, healPlus) * level,
    isArea: true,
    from: ClassName.Cardinal,
  },
];

/**
 * The healing skills `className` can cast — every entry whose `from` is at or before it
 * in the line, so an Acolyte gets Curar alone, an ArchBishop the first three and a
 * Cardinal all four.
 */
export const healSkillsForClass = (className: ClassName): HealSkillModel[] => {
  const reached = HEAL_CLASS_LINE.indexOf(className);
  if (reached < 0) return [];

  return HEAL_SKILLS.filter((skill) => HEAL_CLASS_LINE.indexOf(skill.from) <= reached);
};

/** The catalog entry for a skill name, or undefined when the name is not a healing skill. */
export const findHealSkill = (name: string): HealSkillModel | undefined =>
  HEAL_SKILLS.find((skill) => skill.name === name);
