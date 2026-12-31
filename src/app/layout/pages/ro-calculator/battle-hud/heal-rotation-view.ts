/**
 * The heal rotation: the Cura panel's counterpart of the attack rotation Batalha cycles
 * through — card c3W2qySdAGV69qMOyM5w.
 *
 * It is the same idea on purpose. A rotation is an ordered list of `"<Name>==<level>"`
 * steps, repeated; each step is one cast, and `simulateRotation` — Batalha's own
 * scheduler, untouched — lays them on a time axis from their fixa, variável,
 * pós-conjuração and recarga, with the Vel.Atq floor between actions. The scheduler takes
 * one number per step and does not care that here it is HP restored rather than damage
 * dealt, so every cycle, stall and first-cycle figure the panel prints is the figure
 * Batalha would print for the same timings.
 *
 * What is different is where a step's number comes from: `calcHeal` (src/app/core/healing.ts)
 * instead of the damage chain — or `calcPulseHeal`, for the one step that blesses a target
 * rather than casting a heal. Nothing here reads a monster, an element or a crit.
 *
 * The rows come out in the shape `RotationEntryView` already has, because the panel draws
 * them with Batalha's own rotation list and timeline rather than a copy of them.
 *
 * Loaded on demand with the panel. The startup bundle only takes the snapshot this module
 * works from (`Calculator.getHealInputs`), which is what keeps the formula, the skill
 * tables and this file away from every build that never opens a Cura panel.
 */
import { ClassName } from '../../../../jobs/_class-name';
import { RotationEntryView, toScheduleStep } from './rotation-view';
import { resolveSkillMeta } from '../../../../skills';
import { findHealSkill, healSkillsForClass, HealSkillModel, MAX_PARTY_SIZE } from '../../../../skills/healing-skills';
import { formatNumber } from '../../../../utils/format-number';
import { HealInputs, HealStepSolve, HealTarget, partySizeOf, solveHealStep } from '../../../../core/heal-step';
import { MAX_ROTATION_LENGTH, splitSkillValue } from '../../../../core/rotation';
import { distributePercents, RotationCycle, simulateRotation } from '../../../../core/rotation-schedule';

export { healPlusOf, healPowerSources, partySizeOf, solveHealStep } from '../../../../core/heal-step';
export type { HealInputs, HealPulseSolve, HealStepSolve, HealTarget } from '../../../../core/heal-step';

/** A row of the rotation list: Batalha's own row shape, plus what only a heal has. */
export interface HealStepView extends RotationEntryView {
  /** Line 2 of the tile, in parts: what the number is, its multiplier, what it multiplies. */
  healLine: string[];
  solve: HealStepSolve | null;
}

export interface HealRotationView {
  /** The steps this class can actually cast — what the panel edits and stores. */
  rotation: string[];
  /** Party size per step, aligned with `rotation`; zero where the step does not read it. */
  stacks: number[];
  entries: HealStepView[];
  cycle: RotationCycle;
  /** Seconds per action imposed by Vel.Atq. */
  aspdPeriod: number;
}

/** The words the rows print, resolved by the caller so this module names no catalog key. */
export interface HealRotationLabels {
  level: (level: number) => string;
  heal: string;
  areaHeal: string;
  /** "de Curar Nv10" — whose amount the skill is scaling. */
  ofHeal: (level: number) => string;
  /** "10% do HP máx." — what one pulse of a blessing restores. */
  maxHpShare: (percent: string) => string;
  /** "60 pulsos em 120s" — how often the blessing heals, and for how long. */
  pulses: (count: number, seconds: string) => string;
  /** The caption beside the party-size counter. */
  group: string;
}

/** The value a freshly added step is stored as: the skill at its highest level. */
export const healStepValue = (skill: HealSkillModel, level = skill.maxLevel): string => `${skill.name}==${level}`;

/** How far the build learned a healing skill, where something limits it (RO Stars' tree). */
export type HealLevelCap = (skillName: string) => number;

/** The class's healing skills, each ending at the level the build reached. */
export const castableHealSkills = (className: ClassName, levelCap?: HealLevelCap): HealSkillModel[] => {
  const skills = healSkillsForClass(className);
  if (!levelCap) return skills;

  return skills.map((skill) => ({ ...skill, maxLevel: Math.min(skill.maxLevel, levelCap(skill.name)) })).filter((skill) => skill.maxLevel > 0);
};

/**
 * Sanitise a stored heal rotation for the class reading it: steps of skills this class
 * cannot cast are dropped, levels are clamped to what the client publishes, and the party
 * sizes are brought back in range. This is what a class switch, a share link built on
 * another class and a hand-edited token all pass through.
 */
export const readHealRotation = (
  className: ClassName, rawRotation: unknown, rawStacks: unknown, levelCap?: HealLevelCap,
): { rotation: string[]; stacks: number[] } => {
  const castable = new Map(castableHealSkills(className, levelCap).map((skill) => [skill.name as string, skill]));
  const rotation: string[] = [];
  const stacks: number[] = [];

  (Array.isArray(rawRotation) ? rawRotation : []).slice(0, MAX_ROTATION_LENGTH).forEach((value, index) => {
    if (typeof value !== 'string') return;
    const { name, level } = splitSkillValue(value);
    const skill = castable.get(name);
    if (!skill) return;

    rotation.push(healStepValue(skill, Math.max(1, Math.min(skill.maxLevel, Number(level) || skill.maxLevel))));
    stacks.push(skill.readsPartySize ? partySizeOf((rawStacks as any)?.[index]) : 0);
  });

  return { rotation, stacks };
};

/**
 * Solve a rotation and lay it on the time axis.
 *
 * Each distinct step is solved once, the rows are shaped like Batalha's, and the cycle
 * comes out of `simulateRotation` through the same `toScheduleStep` Batalha maps its own
 * rows with — so a heal is timed by the very code a damage skill is.
 */
export const buildHealRotationView = (input: {
  inputs: HealInputs;
  className: ClassName;
  rotation: unknown;
  stacks: unknown;
  target: HealTarget;
  labels: HealRotationLabels;
  levelCap?: HealLevelCap;
}): HealRotationView => {
  const { inputs, className, target, labels, levelCap } = input;
  const { rotation, stacks } = readHealRotation(className, input.rotation, input.stacks, levelCap);
  const aspdPeriod = inputs.hitPerSecs > 0 ? 1 / inputs.hitPerSecs : 0;

  const solved = new Map<string, HealStepSolve>();
  const seen = new Map<string, number>();
  const multiplier = (percent: number) => `×${formatNumber(percent / 100, 2, 3)}`;

  const partial = rotation.map((value, index) => {
    const { name, level: storedLevel } = splitSkillValue(value);
    const skill = findHealSkill(name);
    const level = Number(storedLevel);
    const members = skill.readsPartySize ? stacks[index] : 1;

    const key = `${value}:${members}`;
    if (!solved.has(key)) solved.set(key, solveHealStep(inputs, skill, level, members, target));
    const solve = solved.get(key);

    const occurrence = seen.get(value) ?? 0;
    seen.set(value, occurrence + 1);

    const healLine = [skill.isArea ? labels.areaHeal : labels.heal];
    if (solve.pulse) {
      // A blessing has no percentage of a Curar to print: what it restores is a share of
      // the target's own HP, as many times as its duration allows.
      healLine.push(labels.maxHpShare(formatNumber(solve.pulse.percentOfMaxHp, 0, 2)));
      healLine.push(labels.pulses(solve.pulse.pulses, formatNumber(solve.pulse.durationSeconds, 0, 2)));
    } else {
      healLine.push(multiplier(solve.skillEffectiveness));
      // A relay prints the Curar it is scaling; Curar's own step is that Curar.
      if (!skill.isBaseHeal) healLine.push(labels.ofHeal(solve.baseHealLevel));
    }

    return {
      index,
      value,
      isBasic: false,
      name: resolveSkillMeta(skill.name)?.label ?? skill.name,
      levelLabel: level > 0 ? labels.level(level) : '',
      icon: skill.id,
      levelList: Array.from({ length: Math.min(skill.maxLevel, levelCap?.(name) ?? Infinity) }, (_unused, n) => ({ label: labels.level(n + 1), value: healStepValue(skill, n + 1) })),
      stackOptions: skill.readsPartySize
        ? Array.from({ length: MAX_PARTY_SIZE }, (_unused, n) => ({ label: String(n + 1), value: n + 1 }))
        : [],
      // Zero where the step reads no party, so what the list hands back is what is stored.
      stackCount: stacks[index],
      stackLabel: skill.readsPartySize ? labels.group : '',
      damage: solve.total,
      contributionPercent: 0,
      dmgTypeLabel: '',
      element: '',
      propertyMultiplier: 1,
      // Nothing gates a heal: every step prints the figure its own level produces.
      requireTxt: '',
      showsDamage: true,
      canCrit: false,
      critRate: 0,
      isMagic: true,
      critConditional: false,
      critWeighted: false,
      hitRate: 100,
      hitWeighted: false,
      blockChance: 0,
      damageRanges: [],
      hasDamageSpread: false,
      occurrence,
      // The slice of a damage summary the timeline and `toScheduleStep` read.
      summary: { calcSkill: solve.frequency },
      autoCasts: [],
      healLine,
      solve,
    };
  });

  const cycle = simulateRotation({
    steps: partial.map((entry) => toScheduleStep({ value: entry.value, summary: entry.summary, damage: entry.damage })),
    aspdPeriod,
  });

  // A one-step rotation cannot stall on itself — the wait is simply its own cycle.
  const isSingleEntry = partial.length < 2;
  const shares = distributePercents(partial.map((entry) => entry.damage));

  const entries: HealStepView[] = partial.map((entry, i) => ({
    ...entry,
    contributionPercent: shares[i] ?? 0,
    lane: cycle.lanes[i],
    stalled: !isSingleEntry && (cycle.lanes[i]?.cdWait ?? 0) > 1e-3,
  }));

  return { rotation, stacks, entries, cycle, aspdPeriod };
};
