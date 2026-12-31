import type { ActiveSkillModel, AtkSkillModel } from '../jobs/_character-base.abstract';
import { SKILL_ID_BY_NAME } from '../skills';
import { atkSkillLevelList } from '../utils/atk-skill-level-list';
import { ROS_BLOCKED_SKILL_IDS } from './ros-rules';

/**
 * What RO Stars changes about the skills, laid over whatever the current rebalance gave.
 *
 * Its own layer rather than a `SkillFormulaVersion`: the version is a preview choice that
 * goes back to `current` with Prévias off, and the tournament is neither. Every value is
 * absolute, so applying the layer to a skill that already went through it changes nothing —
 * the damage pipeline resolves a skill twice on some paths.
 *
 * Keyed by skill **id**: the engine's names are its own, and several skills have more than
 * one entry under one id (Garra de Tigre and its combo version). Sources: docs/ros-mode.md.
 */

type Timing = number | number[];
type TimingRow = Partial<Record<'fct' | 'vct' | 'acd' | 'cd', Timing>>;

const atLevel = (timing: Timing) => typeof timing === 'number' ? timing : (level: number) => timing[level - 1] ?? timing.at(-1)!;

/** The official ROS changes, in seconds. */
export const ROS_SKILL_CHANGES: Record<number, TimingRow & { releasedCd?: number }> = {
  2008: { cd: 0.5, fct: 2.5 }, // Sopro do Dragão
  5004: { cd: 0.5, fct: 2.5 }, // Bafo do Dragão
  379: { cd: 0.5 }, // Destruidor de Almas
  // Lâminas Retalhadoras. The rule quotes Lv5; below it LATAM's own delay is already longer.
  2022: { acd: [2.5, 2, 1.5, 1, 1] },
  2343: { cd: 0.5 }, // Portões do Inferno
  2326: { cd: 1 }, // Punho do Dragão
  2329: { cd: 1 }, // Ruína
  2330: { cd: 6 }, // Garra de Tigre
  5009: { cd: [15, 12, 9, 6, 4] }, // Combo Rápido: 4 s at Lv5, where LATAM has 3
  2260: { cd: 0.5 }, // Gás Criogênico
  2256: { cd: 0.5 }, // Punho Foguete
  382: { cd: 0.5 }, // Tiro Preciso
  2414: { cd: 0.65 }, // Ressonância
};

/** Recarga of a spell let go by Lançar Magia, which LATAM fires with none. */
export const ROS_RELEASE_CD = 0.5;

/** Telecinesia: "+% de dano Fantasma" by level, half of what LATAM pays. */
const ROS_INTENSIFICATION = [20, 40, 60, 80, 100];
const INTENSIFICATION_ID = 5012;

/**
 * Per-level timings of the skills the engine only ever offered at their last level, from
 * the LATAM client table (skill-delay.json). A tree decides the level in ROS, so a lower
 * one has to be castable at its own speed. Only the columns that move with the level.
 */
export const ROS_LEVEL_TIMINGS: Record<number, TimingRow> = {
  14: { fct: [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2], vct: [0.5, 0.8, 1.1, 1.4, 1.7, 2, 2.3, 2.6, 2.9, 3.2] },
  19: { fct: [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2], vct: [0.5, 0.8, 1.1, 1.4, 1.7, 2, 2.3, 2.6, 2.9, 3.2] },
  20: { fct: [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2], vct: [0.5, 0.8, 1.1, 1.4, 1.7, 2, 2.3, 2.6, 2.9, 3.2] },
  2005: { cd: [0.5, 0.45, 0.4, 0.35, 0.3] },
  2004: { vct: [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1] },
  2008: { vct: [0, 0, 0, 1, 1, 1, 1.5, 1.5, 2, 2] },
  5004: { vct: [0, 0, 0, 1, 1, 1, 1.5, 1.5, 2, 2] },
  2323: { cd: [6.5, 5.5, 4.5, 3.5, 2.5] },
  2320: { cd: [6, 5, 4, 3, 2] },
  2213: { vct: [6, 7, 8, 9, 10] },
  2214: { vct: [3.5, 4, 4.5, 5, 5.5] },
  2216: { vct: [2, 3, 4, 5, 6] },
  2203: { vct: [2, 2.5, 3, 3.5, 4] },
  2447: { fct: [0.8, 0.6, 0.4, 0.2, 0], vct: [5, 5.5, 6, 6.5, 7] },
  2446: { fct: [1.8, 1.6, 1.4, 1.2, 1], vct: [2.2, 2.4, 2.6, 2.8, 3] },
  2449: { fct: [1, 0.9, 0.8, 0.7, 0.6], vct: [8, 9, 10, 11, 12] },
  2454: { fct: [1.8, 1.8, 1.6, 1.6, 1.4, 1.4, 1.2, 1.2, 1, 1], vct: [2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 4] },
  2448: { fct: [0.8, 0.6, 0.4, 0.2, 0], vct: [2.2, 3.4, 4.6, 5.8, 6] },
  2450: { fct: [0.7, 0.5, 0.3, 0.1, 0], vct: [2.3, 2.5, 2.7, 2.9, 3.1] },
  2413: { vct: [1.3, 1.6, 1.9, 2.2, 2.5, 2.8, 3.1, 3.4, 3.7, 4] },
  2280: { cd: [4, 3.5, 3, 2.5, 2] },
  2278: { cd: [5, 4.5, 4, 3.5, 3] },
  2261: { fct: [0.5, 0.4, 0.3, 0.2, 0.1], vct: [1.2, 1.4, 1.6, 1.8, 2] },
  2477: { vct: [1, 1.5, 2, 2.5, 3] },
  2029: { acd: [2, 2, 2, 2, 2, 1, 1, 1, 1, 1] },
  2037: { acd: [0.5, 0.45, 0.4, 0.35, 0.3] },
};

/** Hits by level, for the magic whose last level's count the engine has fixed: the three
 *  bolts (one lança per level), Magnus Exorcismus (one luz) and Onda Psíquica (3 to 7 ondas). */
const HITS_BY_LEVEL: Record<number, (level: number) => number> = {
  14: (level) => level, 19: (level) => level, 20: (level) => level,
  79: (level) => level,
  2449: (level) => level + 2,
};

const applyRow = (skill: AtkSkillModel, row: TimingRow | undefined): AtkSkillModel => {
  if (!row) return skill;
  const next = { ...skill };
  for (const key of ['fct', 'vct', 'acd', 'cd'] as const) {
    if (row[key] !== undefined) next[key] = atLevel(row[key]);
  }
  return next;
};

/** One attack skill as ROS plays it. */
export function applyRosSkill(skill: AtkSkillModel): AtkSkillModel {
  const id = SKILL_ID_BY_NAME[skill.name];
  let next: AtkSkillModel = { ...skill, releasedCd: ROS_RELEASE_CD };

  // Without a level list the app offers a skill at one level only, which is no use to a
  // player whose tree stops short of it.
  const [, prefix, max] = skill.value?.match(/(.+)==(\d+)$/) ?? [];
  if (!skill.levelList?.length && Number(max) > 1) {
    next.levelList = atkSkillLevelList(skill.name, Number(max), prefix);
    next = applyRow(next, ROS_LEVEL_TIMINGS[id]);
    const hits = HITS_BY_LEVEL[id];
    if (hits) next.totalHit = ({ skillLevel }) => hits(skillLevel);
  }

  return applyRow(next, ROS_SKILL_CHANGES[id]);
}

/** The attack catalog of a class as ROS plays it: no blocked skill, every level on offer. */
export const rosAtkSkills = (skills: AtkSkillModel[]): AtkSkillModel[] =>
  skills.filter((skill) => !ROS_BLOCKED_SKILL_IDS.has(SKILL_ID_BY_NAME[skill.name])).map(applyRosSkill);

/** The buff rows of a class as ROS pays them. */
export const rosActiveSkills = (skills: ActiveSkillModel[]): ActiveSkillModel[] =>
  skills.map((skill) => SKILL_ID_BY_NAME[skill.name] !== INTENSIFICATION_ID ? skill : {
    ...skill,
    dropdown: skill.dropdown.map((option) => option.bonus
      ? { ...option, bonus: { ...option.bonus, final_ghost: ROS_INTENSIFICATION[option.value - 1] } }
      : option),
  });
