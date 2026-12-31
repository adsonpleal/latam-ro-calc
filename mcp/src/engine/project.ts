/**
 * Calculator → a compact result an agent can afford to read.
 *
 * `getTotalSummary()` is enormous: its `dmg` key spreads the whole damage summary,
 * including `skillFormulaGraph`/`skillFormulaTrace` node graphs, alongside every
 * non-zero bonus key and the full monster and weapon records — easily 15-40 kB per
 * call. Never spread it; pick.
 */
import { Calculator } from 'src/app/core/calculator';
import { bonusKeyLabel } from 'src/app/core/bonus-key-label';
import {
  buildAtkTypeTable,
  buildElementTable,
  buildMonsterTypeTables,
  buildRaceTables,
  buildSizeTable,
} from 'src/app/core/summary-tables';
import { elementPtBr, monsterTypePtBr, racePtBr, sizePtBr } from 'src/app/constants/monster-i18n';
import { round } from 'src/app/utils';
import { collectConsumables } from 'src/app/core/calculator-controller';
import { compact } from '../tools/helpers';
import { STAT_KEYS } from './build-input';
import { ResolvedBuild } from './build-input';

export type IncludeSection = 'bonuses' | 'tables';

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const round2 = (v: unknown): number | undefined => {
  const n = num(v);
  return n === undefined ? undefined : round(n, 2);
};

/**
 * What one cast lands, every hit and both packets counted: the weakest one a player can plan
 * a kill with (`sure`, without a critical until the rate reaches 100%) and the weakest critical.
 */
export function castDamage(dmg: any): { sure: number; crit: number; mayMissCrit: boolean } {
  // A skill the weapon rules out still reports 1 damage, which is no way to kill anything.
  if (dmg.requireTxt) return { sure: 0, crit: 0, mayMissCrit: false };
  const hits = num(dmg.skillTotalHit) || 1;
  const second = num(dmg.skillMinDamage2) ?? 0;
  const mayMissCrit = !!dmg.skillCanCri && (num(dmg.skillCriRateToMonster) ?? 0) < 100;
  const crit = hits * ((num(dmg.skillMinDamage) ?? 0) + second);
  return { sure: mayMissCrit ? hits * ((num(dmg.skillMinDamageNoCri) ?? 0) + second) : crit, crit, mayMissCrit };
}

/**
 * The damage summary of the pass the caller asked for: `getTotalSummary()` alone is the one
 * without procs, and after a re-target still the first target's (`retargeted`).
 */
export const solvedDamage = (calc: Calculator, rb: ResolvedBuild, effects: string[] = [], retargeted = false): any =>
  effects.length || retargeted
    ? calc.calcDmgWithExtraBonus({ skillValue: rb.model.selectedAtkSkill, isUseHpL: collectConsumables(rb.model, rb.items).usedHpL })
    : calc.getTotalSummary().dmg ?? {};

/**
 * The attack skill's numbers for the pass the caller asked for, procs included.
 *
 * `min`/`max` are one hit, and on a skill that can crit they are the critical one. What a
 * player plans a kill with is the cast that does not crit, with every hit of it counted, so
 * `castsToKill` uses that until the critical rate reaches 100%.
 *
 * `monster` is for a caller that re-targeted `calc` after solving it.
 *
 * `duel`: the target is a player, whom nobody kills by counting the weakest hit. The duel has
 * averages of its own, with accuracy, critical and blocking in them, and no second count beside it.
 */
export function skillNumbers(calc: Calculator, rb: ResolvedBuild, effects: string[] = [], monster?: any, duel = false) {
  const dmg = solvedDamage(calc, rb, effects, !!monster);
  const hp = num(monster ? monster.stats?.health : (calc.getTotalSummary() as any).monster?.hp);
  const second = { min: num(dmg.skillMinDamage2) ?? 0, max: num(dmg.skillMaxDamage2) ?? 0 };
  const { sure, crit, mayMissCrit } = castDamage(dmg);
  const casts = (damage: number) => (hp && damage > 0 ? Math.ceil(hp / damage) : undefined);

  return compact({
    min: num(dmg.skillMinDamage),
    max: num(dmg.skillMaxDamage),
    noCrit: mayMissCrit ? { min: num(dmg.skillMinDamageNoCri), max: num(dmg.skillMaxDamageNoCri) } : undefined,
    secondPacket: second.max ? second : undefined,
    hits: num(dmg.skillTotalHit),
    dps: round2(dmg.skillDps),
    castsPerSec: num(dmg.skillDpsInputHitsPerSec) === undefined ? undefined : round(dmg.skillDpsInputHitsPerSec, 3),
    critRate: round2(dmg.skillCriRateToMonster),
    accuracy: round2(dmg.skillAccuracy),
    // Only a player target blocks. Inside `dps`; every other figure is of a hit that lands.
    blockChance: num(dmg.skillBlockChance) || undefined,
    ...(duel ? {} : {
      castsToKill: casts(sure),
      castsToKillAllCrit: mayMissCrit ? casts(crit) : undefined,
      hpPctPerCast: hp && sure ? round((sure / hp) * 100, 2) : undefined,
    }),
    requires: dmg.requireTxt || undefined,
  });
}

export interface ProjectOptions {
  include?: IncludeSection[];
  share?: string;
  /** The prepared monster carries no id, so the caller supplies the one it targeted. */
  targetId?: number;
  /** The target is a player: see `skillNumbers`. */
  duel?: boolean;
  /** Proc effects the solve was asked to trigger. `stats` already reflects them (they
   *  are ordinary bonuses by then), but the damage summary keeps the triggered pass in
   *  its own `effected*` fields, so without this the reported damage would be the base
   *  roll while the ATQ next to it was the triggered one. */
  effects?: string[];
  /** The Aliviar level the target was solved under; reported only when it is on. */
  relieveLevel?: number;
  /** Cost and skill points of a build in RO Stars mode. */
  ros?: Record<string, unknown>;
  /** What `buildProblems` found, reported with the resolver's own warnings. */
  problems?: string[];
}

export function projectResult(calc: Calculator, rb: ResolvedBuild, opts: ProjectOptions = {}) {
  const summary = calc.getTotalSummary() as any;
  const { calcSkill = {}, calc: c = {}, dmg = {}, monster } = summary;
  const model = rb.model as any;
  const include = new Set(opts.include ?? []);

  // Reported damage follows the pass the caller asked for. `effected*` is always
  // populated (it falls back to the base figures when nothing is ticked), so this only
  // diverges when an effect actually fired.
  const effected = (opts.effects?.length ?? 0) > 0 && num(dmg.effectedSkillDamageMin) !== undefined;

  const result: Record<string, any> = {
    build: compact({
      class: model.class,
      className: rb.classInfo?.name,
      level: model.level,
      jobLevel: model.jobLevel,
      stats: compact(Object.fromEntries(STAT_KEYS.map((k) => [k, model[k]]))),
      atkSkill: model.selectedAtkSkill,
    }),

    // `summary.monster` is the *prepared* monster (src/app/domain/monster.ts), whose
    // fields are flattened and re-cased — not the raw monster.json record.
    target: monster
      ? compact({
          id: opts.targetId,
          name: monster.name,
          level: num(monster.level),
          hp: num(monster.hp),
          relieveLevel: opts.relieveLevel || undefined,
          // elementPtBr already translates the head word and keeps the level suffix.
          element: monster.elementName ? elementPtBr(String(monster.elementName)) : undefined,
          race: monster.raceUpper ? racePtBr(monster.raceUpper) : undefined,
          size: monster.sizeFullUpper ? sizePtBr(monster.sizeFullUpper) : undefined,
          type: monsterTypePtBr(monster.typeUpper),
          mvp: monster.isMvp || undefined,
          def: num(monster.def),
          mdef: num(monster.mdef),
          res: num(monster.res),
          mres: num(monster.mres),
        })
      : undefined,

    damage: compact({
      skill: compact({
        ...skillNumbers(calc, rb, opts.effects, undefined, opts.duel),
        type: calcSkill.dmgType,
        element: calcSkill.propertySkill,
        baseRatio: num(calcSkill.baseSkillDamage),
      }),
      basic: compact({
        min: num(effected ? dmg.effectedBasicDamageMin : dmg.basicMinDamage),
        max: num(effected ? dmg.effectedBasicDamageMax : dmg.basicMaxDamage),
        critMin: num(effected ? dmg.effectedBasicCriDamageMin : dmg.criMinDamage),
        critMax: num(effected ? dmg.effectedBasicCriDamageMax : dmg.criMaxDamage),
        dps: round2(effected ? dmg.effectedBasicDps : dmg.basicDps),
        critRate: round2(dmg.basicCriRate),
      }),
    }),

    stats: compact({
      atk: num(c.totalStatusAtk),
      matk: num(c.totalStatusMatk),
      hit: num(c.totalHit),
      flee: num(c.totalFlee),
      crit: num(c.totalCri),
      aspd: num(c.totalAspd),
      hitsPerSec: round2(c.hitPerSecs),
      maxHp: num(c.maxHp),
      maxSp: num(c.maxSp),
      def: num(c.def),
      softDef: num(c.softDef),
      mdef: num(c.mdef),
      softMdef: num(c.softMdef),
      res: num(c.res),
      mres: num(c.mres),
      // What is left after every reduction, the skill's own included; `base` is the client's row.
      cast: compact({
        vct: round2(calcSkill.reducedVct),
        fct: round2(calcSkill.reducedFct),
        acd: round2(calcSkill.reducedAcd),
        cd: round2(calcSkill.reducedCd),
        base: compact({ vct: round2(calcSkill.clientVct), fct: round2(calcSkill.clientFct), acd: round2(calcSkill.clientAcd), cd: round2(calcSkill.clientCd) }),
      }),
    }),
  };

  if (opts.ros) result['ros'] = opts.ros;

  const effects = (calc.chanceList ?? []).map((ch: any) => ch?.label).filter(Boolean);
  if (effects.length) result['availableEffects'] = effects;

  if (include.has('bonuses')) {
    result['bonuses'] = Object.entries(summary)
      .filter(([key, value]) => typeof value === 'number' && value !== 0 && !['monster', 'calc', 'calcSkill', 'dmg'].includes(key))
      .map(([key, value]) => ({ key, label: bonusKeyLabel(key), value }));
  }

  if (include.has('tables')) {
    result['tables'] = {
      element: buildElementTable(summary),
      ...buildRaceTables(summary),
      size: buildSizeTable(summary),
      ...buildMonsterTypeTables(summary),
      atkType: buildAtkTypeTable(summary),
    };
  }

  if (opts.share) result['share'] = opts.share;
  const warnings = [...rb.warnings, ...(opts.problems ?? [])];
  if (warnings.length) result['warnings'] = warnings;

  return result;
}
