import { AtkSkillModel } from '../jobs';
import {
  AutoCastSource,
  AutoCastTrigger,
  BlockedAutoCastSource,
  ConfigurableAutoCastSlot,
  ExtraHitOutcome,
  ResolvedItemAutoCast,
} from '../models/auto-cast.model';
import { MainModel } from '../models/main.model';
import { resolveSkillById, SKILL_ID_BY_NAME } from '../skills';
import { splitSkillValue } from './rotation';
import { ITEM_AUTO_CAST_SKILLS } from '../skills/item-auto-cast-skills';
import { ITEM_CLASS_AUTO_CAST_SKILLS } from '../skills/item-class-auto-cast-skills';
import {
  COLD_BOLT,
  CHAIN_LIGHTNING,
  CRIMSON_ROCK,
  DIAMOND_DUST,
  EARTH_SPIKE,
  EARTH_STRAIN,
  FIRE_BOLT,
  FIRE_PILLAR,
  FROST_NOVA,
  FROST_MISTY,
  HELL_INFERNO,
  HEAVENS_DRIVE,
  JACK_FROST,
  JUDEX,
  JUPITEL_THUNDER,
  KILLING_CLOUD,
  LIGHTNING_BOLT,
  METEOR_STORM,
  NAPALM_VULCAN,
  SIGHTRASHER,
  SOUL_EXPANSION,
  SOUL_STRIKE,
  SOUL_VULCAN_STRIKE,
  STORM_GUST,
  WATER_BALL,
} from '../skills/shared-skills';
import { calcDmgDpsDetailed } from '../utils/calc-dmg-dps';
import { Calculator } from './calculator';

export type {
  AutoCastSource,
  BlockedAutoCastSource,
  ConfigurableAutoCastSlot,
  ExtraHitOutcome,
} from '../models/auto-cast.model';
export { fearBreezeExtraHits, fearBreezeOutcomes, fearBreezeTotalChance } from '../models/auto-cast.model';

export interface AutoCastDamageRange {
  kind: 'nocri' | 'cri' | 'flat';
  label: string;
  min: number;
  max: number;
}

export interface AutoCastResult {
  source: AutoCastSource;
  name: string;
  icon: number;
  activationsPerSecond: number;
  triggerAttacksPerSecond: number;
  expectedDamagePerActivation: number;
  damageRanges: AutoCastDamageRange[];
  dps: number;
  contributionPercent: number;
  summary: any;
  canCrit: boolean;
  criticalRate: number;
}

export interface AutoCastSimulation {
  attacksPerSecond: number;
  basicHitsPerAttack: number;
  basicHitsPerSecond: number;
  fearBreezeLevel: number;
  normalHitRate: number;
  criticalRate: number;
  effectiveHitRate: number;
  eligibleAttacksPerSecond: number;
  basicAttackDps: number;
  autoCastDps: number;
  totalDps: number;
  timeToKillSeconds: number | null;
  sources: AutoCastResult[];
  slots: ConfigurableAutoCastSlot[];
  blockedSources: BlockedAutoCastSource[];
}

const SHARED_SKILLS = [
  FROST_NOVA, METEOR_STORM, JUPITEL_THUNDER, STORM_GUST, EARTH_SPIKE, HEAVENS_DRIVE,
  FIRE_BOLT, COLD_BOLT, LIGHTNING_BOLT, CRIMSON_ROCK, FROST_MISTY, JACK_FROST, HELL_INFERNO, KILLING_CLOUD,
  SOUL_EXPANSION, EARTH_STRAIN, CHAIN_LIGHTNING, DIAMOND_DUST, JUDEX,
  SOUL_VULCAN_STRIKE,
  SOUL_STRIKE, NAPALM_VULCAN,
  FIRE_PILLAR, SIGHTRASHER, WATER_BALL,
  ...ITEM_AUTO_CAST_SKILLS,
  ...ITEM_CLASS_AUTO_CAST_SKILLS,
];
const SHARED_BY_ID = new Map(SHARED_SKILLS.map((skill) => [SKILL_ID_BY_NAME[skill.name], skill]));
const clampRate = (value: number): number => Math.min(100, Math.max(0, Number(value) || 0));

export function extraHitOutcomeRate(attacksPerSecond: number, outcomes: ExtraHitOutcome[]): number {
  return outcomes.reduce((sum, outcome) => sum + attacksPerSecond * outcome.chance * (outcome.totalHits - 1), 0);
}

export function effectiveBasicHitRate(criticalPercent: number, normalHitPercent: number): number {
  const critical = clampRate(criticalPercent) / 100;
  const normal = clampRate(normalHitPercent) / 100;
  return (critical + (1 - critical) * normal) * 100;
}

function skillForId(calc: Calculator, id: number): AtkSkillModel | undefined {
  return calc.atkSkills.find((skill) => SKILL_ID_BY_NAME[skill.name] === id) ?? SHARED_BY_ID.get(id);
}

function optionsFor(calc: Calculator, ids: readonly number[]): ConfigurableAutoCastSlot['options'] {
  const allowed = new Set(ids);
  const all = [...calc.atkSkills, ...SHARED_SKILLS];
  const seen = new Set<number>();
  return all
    .map((skill) => ({ skill, id: SKILL_ID_BY_NAME[skill.name] }))
    .filter(({ skill, id }) => !!id && allowed.has(id) && skill.isMatk && !seen.has(id) && !!seen.add(id))
    .map(({ skill, id }) => ({ label: resolveSkillById(id)?.name ?? skill.label, value: id, icon: id }));
}

function classSources(calc: Calculator, model: MainModel, summary: any): {
  sources: AutoCastSource[];
  slots: ConfigurableAutoCastSlot[];
  blocked: BlockedAutoCastSource[];
} {
  const sources: AutoCastSource[] = [];
  const slots: ConfigurableAutoCastSlot[] = [];
  const blocked: BlockedAutoCastSource[] = [];
  const context = {
    model,
    summary,
    status: calc.status,
    skillState: calc.skillState,
    skillById: (id: number) => skillForId(calc, id),
    optionsFor: (ids: readonly number[]) => optionsFor(calc, ids),
  };
  for (const definition of [...calc.autoCastDefinitions].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
    const resolved = definition.resolve(context);
    sources.push(...(resolved.sources ?? []));
    slots.push(...(resolved.slots ?? []));
    blocked.push(...(resolved.blocked ?? []));
  }
  return { sources, slots, blocked };
}

function itemRuleEnabled(calc: Calculator, rule: ResolvedItemAutoCast): boolean {
  return !rule.requiredEffect || calc.isChanceSelected(rule.requiredEffect);
}

/**
 * Whether the trigger skill is one this class can actually select. `skillForId` is not the
 * test: it falls back to the shared auto-cast catalog, where a skill can have a formula
 * without ever appearing in the picker — and a proc that waits on an unpickable skill is
 * waiting forever.
 */
function triggerIsSelectable(calc: Calculator, triggerSkillId: number): boolean {
  return calc.atkSkills.some((skill) => SKILL_ID_BY_NAME[skill.name] === triggerSkillId);
}

/** The skill a `skill-use` rule waits on, named the way the panel shows it. */
function triggerSkillName(rule: ResolvedItemAutoCast): string {
  return resolveSkillById(rule.triggerSkillId)?.name ?? rule.itemName;
}

function itemSources(calc: Calculator): AutoCastSource[] {
  return calc.resolvedItemAutoCasts.filter((rule) => itemRuleEnabled(calc, rule)).map((rule) => ({
    key: rule.key,
    kind: 'item',
    skillId: rule.skillId,
    skillLevel: rule.skillLevel,
    chance: rule.chance,
    trigger: rule.trigger,
    triggerSkillId: rule.triggerSkillId,
    sourceItemId: rule.itemId,
    sourceName: rule.itemName,
    chanceBreakdown: [{ label: `${rule.chance}% ${rule.itemName}`, value: rule.trigger === 'skill-use'
      ? `por uso de ${triggerSkillName(rule)}`
      : 'por ataque elegível' }],
  }));
}

/**
 * [Ataque Duplo] (48), from an equipment grant or the Thief-line passive — one source at
 * the higher of the two levels. The client text: "Apenas com Adagas", but "ao habilitar
 * [Ataque Duplo] através de itens, funciona com qualquer arma". On a Katar the skill raises
 * the left-hand damage instead of striking again, so it is no extra hit there.
 * Critical hits can be doubled too: https://browiki.org/wiki/Ataque_Duplo
 */
function doubleAttackSources(calc: Calculator, summary: any): { sources: AutoCastSource[]; blocked: BlockedAutoCastSource[] } {
  const granted = calc.getGrantedSkillLevel?.(48) ?? 0;
  const learned = calc.skillState?.learnedLevel('Double Attack') ?? 0;
  const byItem = granted > 0;
  if (!byItem && learned <= 0) return { sources: [], blocked: [] };
  if (!byItem && summary?.weapon?.typeName !== 'dagger') {
    return { sources: [], blocked: [{ key: 'passive-double-attack', name: 'Ataque Duplo', icon: 48, reason: 'Requer Adaga' }] };
  }
  const level = Math.min(10, Math.max(granted, learned));
  const chance = 7 * level;
  return { blocked: [], sources: [{
    key: byItem ? 'item-double-attack' : 'passive-double-attack', kind: 'extra-hit', skillId: 48, skillLevel: level,
    chance, trigger: 'physical-attack', sourceName: byItem ? 'Ataque Duplo (equipamento)' : 'Passiva de classe',
    extraHitOutcomes: [{ totalHits: 2, chance: chance / 100 }],
    chanceBreakdown: [{ label: 'Ataque Duplo', value: `${chance}% de atingir mais uma vez` }],
  }] };
}

/**
 * Why a stored rule fires nothing right now, or `null` while it does. A rule the panel
 * drops without a row reads as "not modelled", so every reason the engine has is here —
 * and here only, since {@link triggerMatches} decides the same question for the sources.
 */
function itemRuleBlockedReason(calc: Calculator, rule: ResolvedItemAutoCast, selectedSkillId: number): string | null {
  if (!itemRuleEnabled(calc, rule)) {
    return `Selecione ${rule.requiredEffect} em Efeitos para ativar ${rule.chance}% de chance.`;
  }
  if (rule.trigger === 'skill-use' && rule.triggerSkillId !== selectedSkillId) {
    // Telling the player to select a skill this class cannot select is worse than saying
    // nothing: the row has to say which of the two it is.
    if (!triggerIsSelectable(calc, rule.triggerSkillId ?? 0)) {
      return `${triggerSkillName(rule)} ainda não é uma habilidade ofensiva no simulador.`;
    }
    // Otherwise the proc simply is not the one being solved right now.
    return `Selecione ${triggerSkillName(rule)} como habilidade para ativar.`;
  }
  return null;
}

function itemBlockedSources(calc: Calculator, selectedSkillId: number): BlockedAutoCastSource[] {
  const pending = (calc.resolvedItemAutoCastPending ?? []).map((source) => ({
    key: source.key,
    name: source.skillName,
    icon: source.skillId ?? 0,
    reason: `${source.itemName}: ${source.reason}`,
  }));
  const blocked: BlockedAutoCastSource[] = [];
  for (const rule of calc.resolvedItemAutoCasts) {
    const reason = itemRuleBlockedReason(calc, rule, selectedSkillId);
    if (reason) {
      blocked.push({ key: rule.key, name: resolveSkillById(rule.skillId)?.name ?? rule.itemName, icon: rule.skillId, reason });
    }
  }
  return [...pending, ...blocked];
}

/** The id of the single skill the engine is solving against (`model.selectedAtkSkill`). */
function selectedSkillIdOf(model: MainModel): number {
  return SKILL_ID_BY_NAME[splitSkillValue(String(model?.selectedAtkSkill ?? '')).name] ?? 0;
}

function triggerMatches(source: AutoCastSource, summary: any, selectedSkillId: number): boolean {
  if (source.trigger === 'skill-use') return !!source.triggerSkillId && source.triggerSkillId === selectedSkillId;
  if (source.trigger === 'magic-attack') return summary?.calcSkill?.dmgType === 'Magical';
  const ranged = summary?.weapon?.rangeType === 'range';
  if (source.trigger === 'melee-physical-hit' || source.trigger === 'melee-physical-attack') return !ranged;
  if (source.trigger === 'ranged-physical-hit') return ranged;
  return true;
}

function rangesOf(dmg: any): AutoCastDamageRange[] {
  const hits = Math.max(1, dmg.skillTotalHit || 1);
  if (dmg.skillCanCri && dmg.skillCriRateToMonster > 0 && dmg.skillCriRateToMonster < 100) {
    return [
      { kind: 'nocri', label: 'sem crít.', min: dmg.skillMinDamageNoCri * hits, max: dmg.skillMaxDamageNoCri * hits },
      { kind: 'cri', label: 'crít.', min: dmg.skillMinDamage * hits, max: dmg.skillMaxDamage * hits },
    ];
  }
  if (dmg.skillCanCri && dmg.skillCriRateToMonster >= 100) {
    return [{ kind: 'cri', label: 'crít.', min: dmg.skillMinDamage * hits, max: dmg.skillMaxDamage * hits }];
  }
  return [{ kind: 'flat', label: 'dano', min: dmg.skillMinDamage * hits, max: dmg.skillMaxDamage * hits }];
}

export function basicAttackDamageRanges(dmg: any, criticalRate: number, multiplier = 1): AutoCastDamageRange[] {
  if (criticalRate >= 100) {
    return [{
      kind: 'cri', label: 'crít.',
      min: (dmg.criMinDamage || dmg.criMaxDamage || 0) * multiplier,
      max: (dmg.criMaxDamage || 0) * multiplier,
    }];
  }

  const ranges: AutoCastDamageRange[] = [{
    kind: criticalRate > 0 ? 'nocri' : 'flat',
    label: criticalRate > 0 ? 'sem crít.' : 'dano',
    min: (dmg.basicMinDamage || 0) * multiplier,
    max: (dmg.basicMaxDamage || 0) * multiplier,
  }];
  if (criticalRate > 0) {
    ranges.push({
      kind: 'cri', label: 'crít.',
      min: (dmg.criMinDamage || dmg.criMaxDamage || 0) * multiplier,
      max: (dmg.criMaxDamage || 0) * multiplier,
    });
  }
  return ranges;
}

export interface BasicDpsBreakdown {
  min: number;
  max: number;
  avgBasicDamage: number;
  criDmg: number;
  criRate: number;
  accuracy: number;
  blockChance: number;
  criPart: number;
  noCriPart: number;
  totalDamage: number;
  hitsPerSec: number;
}

export function basicDpsBreakdown(input: {
  min: number; max: number; criDmg: number; criRate: number; accuracy: number; blockChance?: number; hitsPerSec: number;
}): BasicDpsBreakdown {
  const detailed = calcDmgDpsDetailed({
    min: input.min,
    max: input.max,
    cri: input.criRate,
    criDmg: input.criDmg,
    hitsPerSec: input.hitsPerSec,
    accRate: input.accuracy,
    blockChance: input.blockChance,
  });
  return {
    min: input.min, max: input.max, criDmg: input.criDmg,
    avgBasicDamage: detailed.avgBasicDamage, criRate: detailed.limitedCriRate,
    accuracy: detailed.limitedAccuracy, blockChance: detailed.blockChance, criPart: detailed.criHit / 100,
    noCriPart: detailed.nonCriHit / 100, totalDamage: detailed.totalDamage,
    hitsPerSec: input.hitsPerSec,
  };
}

export interface AutoCastActivationBreakdown extends BasicDpsBreakdown {
  totalHit: number;
  expectedDamagePerActivation: number;
}

export function autoCastActivationBreakdown(input: {
  min: number; max: number; criDmg: number; criRate: number; accuracy: number; blockChance?: number; totalHit: number;
}): AutoCastActivationBreakdown {
  const perHit = basicDpsBreakdown({ ...input, hitsPerSec: 1 });
  const totalHit = Math.max(1, input.totalHit || 1);
  return { ...perHit, totalHit, expectedDamagePerActivation: perHit.totalDamage * totalHit };
}

/**
 * One activation of a proc that casts a skill: the skill the engine will solve, the solve
 * itself, and what a single activation is worth.
 *
 * `'unsupported'` means the skill has no formula here, which is a blocked row rather than
 * silence; `null` means the build cannot cast it at all (a weapon requirement), which is
 * the pre-existing silent skip. Shared by the Auto-conjuração panel and the rotation's
 * glued tiles, so one proc cannot be worth two different numbers in two places.
 */
function solveCastSource(calc: Calculator, source: AutoCastSource, summary: any):
  { skill: AtkSkillModel; solved: any; expectedDamagePerActivation: number } | 'unsupported' | null {
  const skill = source.skillData ?? skillForId(calc, source.skillId);
  if (!skill) return 'unsupported';
  // Item-granted Sonic Blow works with any weapon; only its learned version
  // requires a katar (https://browiki.org/wiki/Lâminas_Destruidoras).
  const autoCastSkill = source.skillId === 136 ? { ...skill, verifyItemFn: undefined } : skill;
  const solved = calc.solveAutoCast(`${skill.name}==${source.skillLevel}`, autoCastSkill);
  if (!solved.skillTotalHit || solved.requireTxt) return null;
  const perHit = calcDmgDpsDetailed({
    min: solved.skillDpsInputMin,
    max: solved.skillDpsInputMax,
    cri: solved.skillCriRateToMonster,
    criDmg: solved.skillDpsInputCriDmg,
    hitsPerSec: 1,
    accRate: solved.skillAccuracy,
    blockChance: solved.skillBlockChance,
  }).oneHitDps;
  let expectedDamagePerActivation = perHit * solved.skillTotalHit;
  if (source.skillId === 77 && summary?.monster?.race === 'undead'
    && summary.monster.type !== 'boss' && !summary.monster.isMvp) {
    // Esconjurar's successful roll defeats the target; the ordinary formula is its failed roll.
    const killChance = Math.min(1, source.skillLevel * 0.02);
    expectedDamagePerActivation = killChance * Number(summary.monster.hp ?? 0)
      + (1 - killChance) * expectedDamagePerActivation;
  }
  if (source.skillId === 5006) {
    // LATAM: one fixed hit every 0.5s during the 5s eruption.
    expectedDamagePerActivation += 10 * (800 + 200 * source.skillLevel);
  }
  return { skill, solved, expectedDamagePerActivation };
}

/**
 * A proc the rotation draws under the tile that fires it: everything about one activation,
 * with no rate of its own. The rotation knows how often that tile is used — the panel's
 * "uses per second" is the solo case and is not the rate inside a cycle — so the
 * per-second figure is finished by the rotation once the cycle length is known.
 */
export interface RotationAutoCast {
  key: string;
  skillId: number;
  name: string;
  skillLevel: number;
  /** Percent, as the set clause states it. */
  chance: number;
  /** The equipment whose clause grants the proc. */
  sourceName: string;
  sourceItemId?: number;
  expectedDamagePerActivation: number;
  damageRanges: AutoCastDamageRange[];
  canCrit: boolean;
  criticalRate: number;
  summary: any;
}

/**
 * The item procs that fire on *using* `triggerSkillId`, solved against the build `calc`
 * currently holds. The rotation calls this once per tile, with that tile's own skill.
 */
export function rotationAutoCasts(input: {
  calc: Calculator; summary: any; triggerSkillId: number;
}): RotationAutoCast[] {
  const { calc, summary, triggerSkillId } = input;
  if (!triggerSkillId) return [];

  const casts: RotationAutoCast[] = [];
  for (const source of itemSources(calc)) {
    if (source.trigger !== 'skill-use' || source.triggerSkillId !== triggerSkillId) continue;
    const cast = solveCastSource(calc, source, summary);
    if (!cast || cast === 'unsupported') continue;
    casts.push({
      key: source.key,
      skillId: source.skillId,
      name: resolveSkillById(source.skillId)?.name ?? cast.skill.label,
      skillLevel: source.skillLevel,
      chance: source.chance,
      sourceName: source.sourceName,
      sourceItemId: source.sourceItemId,
      expectedDamagePerActivation: cast.expectedDamagePerActivation,
      damageRanges: rangesOf(cast.solved),
      canCrit: !!cast.solved.skillCanCri,
      criticalRate: Number(cast.solved.skillCriRateToMonster ?? 0),
      summary: cast.solved,
    });
  }
  return casts;
}

export function buildAutoCastSimulation(input: {
  calc: Calculator;
  model: MainModel;
  summary: any;
  hasSelectedEffects: boolean;
}): AutoCastSimulation {
  const { calc, model, summary, hasSelectedEffects } = input;
  const dmg = summary?.dmg ?? {};
  const attacksPerSecond = Number(summary?.calc?.hitPerSecs ?? 0);
  const normalHitRate = clampRate(dmg.accuracy ?? summary?.calc?.hitRate ?? 0);
  const criticalRate = Math.max(0, Number(dmg.criRateToMonster ?? 0));
  const effectiveHitRate = effectiveBasicHitRate(criticalRate, normalHitRate);
  // A blocked swing is no hit: rAthena leaves battle_calc_damage before any proc is rolled.
  const eligibleAttacksPerSecond = attacksPerSecond * effectiveHitRate / 100 * (1 - Number(dmg.blockChance ?? 0) / 100);
  const basicAttackDps = Number((hasSelectedEffects && dmg.effectedBasicDps) || dmg.basicDps || 0);
  const classResult = classSources(calc, model, summary);
  const doubleAttack = doubleAttackSources(calc, summary);
  const selectedSkillId = selectedSkillIdOf(model);
  const sourceDefs = [...classResult.sources, ...itemSources(calc), ...doubleAttack.sources]
    .filter((source) => triggerMatches(source, summary, selectedSkillId));
  // Uses per second of the skill being solved, under the same ASPD cap the engine applies
  // to that skill's own DPS (damage-calculator.ts).
  const skillUsesPerSecond = Math.min(attacksPerSecond, Number(summary?.calcSkill?.totalHitPerSec ?? 0));
  // What each trigger is priced off: a roll per swing, per landed swing, or per skill use.
  const rateOfTrigger: Record<AutoCastTrigger, number> = {
    'physical-attack': attacksPerSecond,
    'melee-physical-attack': attacksPerSecond,
    'physical-hit': eligibleAttacksPerSecond,
    'melee-physical-hit': eligibleAttacksPerSecond,
    'ranged-physical-hit': eligibleAttacksPerSecond,
    'magic-attack': skillUsesPerSecond,
    'skill-use': skillUsesPerSecond,
  };
  const sources: AutoCastResult[] = [];

  for (const source of sourceDefs) {
    const triggerRate = rateOfTrigger[source.trigger];
    const activationsPerSecond = Math.min(triggerRate * source.chance / 100,
      source.maxActivationsPerSecond ?? Infinity);

    if (source.kind === 'extra-hit' && source.extraHitOutcomes?.length) {
      const extraHits = source.extraHitOutcomes.reduce((sum, outcome) => sum + outcome.chance * (outcome.totalHits - 1), 0);
      const dps = basicAttackDps * extraHits;
      const expectedDamagePerActivation = activationsPerSecond > 0 ? dps / activationsPerSecond : 0;
      const conditionalExtraHits = source.chance > 0 ? extraHits / (source.chance / 100) : 0;
      sources.unshift({
        source,
        name: resolveSkillById(source.skillId)?.name ?? source.sourceName,
        icon: source.skillId,
        activationsPerSecond,
        triggerAttacksPerSecond: triggerRate,
        expectedDamagePerActivation,
        damageRanges: basicAttackDamageRanges(dmg, criticalRate, conditionalExtraHits),
        dps,
        contributionPercent: 0,
        summary: dmg,
        canCrit: criticalRate > 0,
        criticalRate,
      });
      continue;
    }

    const cast = solveCastSource(calc, source, summary);
    if (cast === 'unsupported') {
      classResult.blocked.push({
        key: source.key,
        name: resolveSkillById(source.skillId)?.name ?? source.sourceName,
        icon: source.skillId,
        reason: 'A fórmula dessa habilidade ainda não é suportada.',
      });
      continue;
    }
    if (!cast) continue;
    const { skill, solved, expectedDamagePerActivation } = cast;
    const dps = activationsPerSecond * expectedDamagePerActivation;
    sources.push({
      source,
      name: source.label ?? resolveSkillById(source.skillId)?.name ?? skill.label,
      icon: source.skillId,
      activationsPerSecond,
      triggerAttacksPerSecond: triggerRate,
      expectedDamagePerActivation,
      damageRanges: rangesOf(solved),
      dps,
      contributionPercent: 0,
      summary: solved,
      canCrit: !!solved.skillCanCri,
      criticalRate: Number(solved.skillCriRateToMonster ?? 0),
    });
  }

  const autoCastDps = sources.reduce((sum, source) => sum + source.dps, 0);
  const totalDps = basicAttackDps + autoCastDps;
  for (const source of sources) source.contributionPercent = totalDps > 0 ? source.dps / totalDps * 100 : 0;
  const hp = Number(summary?.monster?.hp ?? 0);
  const extraHitSource = sourceDefs.find((source) => source.kind === 'extra-hit' && source.skillId === 2234);
  return {
    attacksPerSecond,
    basicHitsPerAttack: 1,
    basicHitsPerSecond: attacksPerSecond,
    fearBreezeLevel: extraHitSource?.skillLevel ?? 0,
    normalHitRate,
    criticalRate,
    effectiveHitRate,
    eligibleAttacksPerSecond,
    basicAttackDps,
    autoCastDps,
    totalDps,
    timeToKillSeconds: totalDps > 0 && hp > 0 ? hp / totalDps : null,
    sources,
    slots: classResult.slots,
    blockedSources: [...classResult.blocked, ...itemBlockedSources(calc, selectedSkillId), ...doubleAttack.blocked],
  };
}
