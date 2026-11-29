/**
 * One cast of a healing skill, solved from the build — card c3W2qySdAGV69qMOyM5w.
 *
 * `healing.ts` is the formula and knows nothing of a build; this is the step between the
 * two: what a heal reads off the calculator (`HealInputs`), where its percentages come
 * from, and what one cast of a given skill restores and costs in time. The rotation the
 * Cura panel cycles through is built from these in `heal-rotation-view.ts`.
 *
 * Loaded on demand with the panel. Nothing in the startup bundle imports this module: the
 * calculator only takes the snapshot (`Calculator.getHealInputs`), which is what keeps the
 * formula and the skill tables away from every build that never opens a Cura panel.
 */
import { HealPulseModel, HealSkillModel, MAX_PARTY_SIZE } from '../skills/healing-skills';
import { calcSkillAspd } from '../utils/calc-skill-aspd';
import { calcHeal, calcPulseHeal, HealBreakdown, HealPowerSource } from './healing';

/**
 * Everything a heal reads off the build, taken once per calculation.
 *
 * A snapshot rather than the calculator itself: the panel solves its rotation when it
 * renders, which is after the calculator has moved on to whatever pass came next.
 */
export interface HealInputs {
  /** The caster's base level — `Nv. de Base`, not job level. */
  baseLevel: number;
  /** Total INT and CRV, as the status window shows them. */
  int: number;
  crt: number;
  /** The build's own Curar level, from Habilidades. Zero when it was never learned. */
  healLevel: number;
  /** This character's own "HP máx." — the target a heal is solved on until one is typed. */
  maxHp: number;
  /** Meditatio as learned, Offertorium as switched on; zero when absent. */
  meditatio: number;
  offertorium: number;
  /** The weapon's own ATQM (base plus refine) and its level; both zero bare-handed. */
  weaponMatk: number;
  weaponLevel: number;
  /** The summed equipment sheet: `healPower`, `healReceived`, `hplus`, and the cast and
   *  delay reductions `calcSkillAspd` reads. */
  equip: Record<string, any>;
  /** The status block `calcSkillAspd` reads its DEX and INT from. */
  status: any;
  /** Attacks per second, for the Vel.Atq floor between actions. */
  hitPerSecs: number;
}

/**
 * Whoever is being healed. Both fields belong to the target rather than to this build,
 * which is why both are typed into the panel instead of read off the character sheet.
 */
export interface HealTarget {
  /** "Cura recebida", in percent. */
  healReceived: number;
  /** The target's "HP máx."; zero means this character's own, from the build. */
  maxHp: number;
}

/** A pulsing heal, solved: what one pulse restores and how many of them a cast gives. */
export interface HealPulseSolve {
  /** The target's HP máx. the share was taken of — typed in, or this build's own. */
  targetMaxHp: number;
  /** The share of it one pulse restores, in percent. */
  percentOfMaxHp: number;
  /** HP one pulse restores, every stage applied. */
  perPulse: number;
  /** How many pulses the blessing lasts for. */
  pulses: number;
  everySeconds: number;
  durationSeconds: number;
}

/** One step, solved: the heal stage by stage, where its percentages came from, its timing. */
export interface HealStepSolve {
  skill: HealSkillModel;
  level: number;
  members: number;
  /** For a pulsing heal, the stages of ONE pulse; the whole cast is `total`. */
  heal: HealBreakdown;
  /** The HP one cast restores: a pulsing heal's every pulse added up, `heal.total` otherwise. */
  total: number;
  /** Present only on a skill that heals in pulses — Mediale Votum. */
  pulse?: HealPulseSolve;
  healPower: number;
  healPowerSources: HealPowerSource[];
  /** "C.Mais": CRV plus the equipment lines. */
  healPlus: number;
  skillEffectiveness: number;
  flatBonus: number;
  targetHealReceived: number;
  /** The Curar level the base heal was built on: the step's own, or the build's. */
  baseHealLevel: number;
  /** `calcSkillAspd`'s own result — what Batalha's timeline and cast help read. */
  frequency: any;
}

/**
 * Where "Efetividade de cura" came from, so the panel can show the sum broken out.
 *
 * Three sources, and all three are in the client's own text. The equipment line is the
 * `healPower` key the item sweep already registered on 107 records. Meditatio's +2% per
 * level is bROWiki's `Efetividade` column — the client's description says the passive
 * "melhora a efetividade de cura" but prints only the SP columns. Offertorium's is the
 * client's own per-level table, +30% a level.
 *
 * The two skills are summed here rather than declared as `bonus: { healPower: N }` on
 * their own dropdown rows in `jobs/ArchBishop.ts`, which is where the engine's other
 * skill bonuses live. That is a deliberate first cut, and it has one trap: the
 * `equipment` line below is the equipment sheet's `healPower`, which a `bonus` declaration
 * would already be part of. **Moving either skill into its dropdown means deleting its
 * branch here in the same change**, or the panel counts it twice.
 */
export const healPowerSources = (inputs: HealInputs): HealPowerSource[] => {
  const sources: HealPowerSource[] = [{ key: 'equipment', value: inputs.equip?.['healPower'] || 0 }];

  if (inputs.meditatio > 0) sources.push({ key: 'Meditation', level: inputs.meditatio, value: inputs.meditatio * 2 });
  if (inputs.offertorium > 0) sources.push({ key: 'Offertorium', level: inputs.offertorium, value: inputs.offertorium * 30 });

  return sources;
};

/** "C.Mais" as the status window adds it up: one point per CRV, plus the equipment lines. */
export const healPlusOf = (inputs: HealInputs): number => (inputs.crt || 0) + (inputs.equip?.['hplus'] || 0);

/** The party size a step is solved with: 1 to a full party, and 1 when nothing was stored. */
export const partySizeOf = (stored: unknown): number => {
  const size = Math.floor(Number(stored));
  return Number.isFinite(size) ? Math.max(1, Math.min(MAX_PARTY_SIZE, size)) : 1;
};

/**
 * One cast of `skill`, stage by stage, and what it costs in time.
 *
 * `level` is the level of the skill being cast, which sets its percentage and its
 * conjuração. The base amount is a cast of Curar: at `level` when the skill being cast is
 * Curar itself, and at the level the build learned when one of the other three relays it. The use rate comes from
 * `calcSkillAspd`, the function Batalha times a damage skill with, so a `cd__<id>` or a
 * variable-cast reduction shortens a heal exactly as it shortens an attack.
 *
 * A blessing that pulses (Mediale Votum) takes neither: its amount is a share of the
 * target's HP máx., solved per pulse and multiplied by the pulses its duration gives.
 *
 * `target` is whoever is being healed, and both its fields arrive from the panel's own
 * fields rather than from this build — a heal lands on somebody else, whose gear and HP
 * the simulator does not hold. An unset `maxHp` falls back to this character's own, which
 * is what healing yourself means.
 */
export const solveHealStep = (inputs: HealInputs, skill: HealSkillModel, level: number, members: number, target: HealTarget): HealStepSolve => {
  const sources = healPowerSources(inputs);
  const healPower = sources.reduce((sum, source) => sum + source.value, 0);
  const healPlus = healPlusOf(inputs);
  const skillEffectiveness = skill.effectiveness(level, members);
  const flatBonus = skill.flat?.(level, healPlus) ?? 0;
  const targetHealReceived = target.healReceived;
  // Curar is cast at the level its own step picked, like any other step of a rotation. A
  // relay carries its own level for its percentage and takes the base from the Curar the
  // build learned, which is the level rAthena hands `skill_calc_heal`. A pulsing heal
  // reads neither: there is no cast of Curar under it.
  const baseHealLevel = skill.pulse ? 0 : (skill.isBaseHeal ? level : inputs.healLevel);

  const pulse = skill.pulse ? solvePulse(skill.pulse, level, target.maxHp > 0 ? target.maxHp : inputs.maxHp || 0, {
    healPower, healPlus, targetHealReceived,
  }) : undefined;

  const heal = pulse ? pulse.heal : calcHeal({
    baseLevel: inputs.baseLevel,
    int: inputs.int,
    skillLevel: baseHealLevel,
    weaponMatk: inputs.weaponMatk,
    weaponLevel: inputs.weaponLevel,
    healPower,
    healPlus,
    skillEffectiveness,
    // No base heal, nothing to add to: the flat term rides on a cast of Curar like
    // everything else.
    flatBonus: baseHealLevel > 0 ? flatBonus : 0,
    targetHealReceived,
  });

  const frequency = calcSkillAspd({
    skillData: skill,
    totalEquipStatus: inputs.equip as any,
    status: inputs.status,
    skillLevel: level,
  });

  return {
    skill, level, members, baseHealLevel, heal,
    // What one use of the step restores: for a blessing, every pulse of it.
    total: pulse ? pulse.solve.perPulse * pulse.solve.pulses : heal.total,
    pulse: pulse?.solve,
    healPower, healPowerSources: sources, healPlus, skillEffectiveness, flatBonus, targetHealReceived, frequency,
  };
};

/**
 * One pulse of a blessing, and how many of them a cast is worth.
 *
 * The count is the client's own duration divided by its 2-second beat, which is also what
 * rAthena stores when the status starts (`val4 = tick / 2000`) and counts down one pulse
 * at a time.
 */
const solvePulse = (
  model: HealPulseModel,
  level: number,
  targetMaxHp: number,
  stages: { healPower: number; healPlus: number; targetHealReceived: number },
): { heal: HealBreakdown; solve: HealPulseSolve } => {
  const percentOfMaxHp = model.percentOfMaxHp(level);
  const durationSeconds = model.durationSeconds(level);
  const heal = calcPulseHeal({ targetMaxHp, percentOfMaxHp, ...stages });

  return {
    heal,
    solve: {
      targetMaxHp,
      percentOfMaxHp,
      perPulse: heal.total,
      pulses: Math.floor(durationSeconds / model.everySeconds),
      everySeconds: model.everySeconds,
      durationSeconds,
    },
  };
};
