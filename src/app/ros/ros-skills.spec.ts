import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { AtkSkillModel } from '../jobs/_character-base.abstract';
import { SKILL_ID_BY_NAME } from '../skills';
import { calcSkillAspd } from '../utils/calc-skill-aspd';
import { characterOf, rosClasses } from './__tests__/ros-fixture';
import { applyRosSkill, ROS_LEVEL_TIMINGS } from './ros-skills';

type Column = 'fct' | 'vct' | 'acd' | 'cd';
const clientDelays = JSON.parse(readFileSync('src/assets/demo/data/skill-delay.json', 'utf8')) as Record<number, { maxLevel: number } & Record<Column, number | number[]>>;

const at = (timing: AtkSkillModel[Column], level: number) => typeof timing === 'function' ? timing(level) : timing;
const entries = (classId: number, id: number, isRos: boolean) =>
  characterOf(classId).setRosMode(isRos).getAtkSkills().filter((skill) => SKILL_ID_BY_NAME[skill.name] === id);

describe('skills the tournament changes', () => {
  it.each<[string, number, number, Column, number, number, number]>([
    ['Sopro do Dragão', 12, 2008, 'cd', 10, 0, 0.5],
    ['Sopro do Dragão', 12, 2008, 'fct', 10, 0.5, 2.5],
    ['Bafo do Dragão', 12, 5004, 'cd', 10, 0, 0.5],
    ['Bafo do Dragão', 12, 5004, 'fct', 10, 0.5, 2.5],
    ['Destruidor de Almas', 5, 379, 'cd', 10, 0.25, 0.5],
    ['Lâminas Retalhadoras', 5, 2022, 'acd', 5, 0.5, 1],
    ['Portões do Inferno', 13, 2343, 'cd', 10, 0, 0.5],
    ['Punho do Dragão', 13, 2326, 'cd', 10, 0, 1],
    ['Ruína', 13, 2329, 'cd', 10, 0, 1],
    // The published rule says "from 5 s"; the LATAM client and the engine both have 3.
    ['Garra de Tigre', 13, 2330, 'cd', 10, 3, 6],
    ['Combo Rápido', 13, 5009, 'cd', 5, 3, 4],
    ['Punho Foguete', 10, 2256, 'cd', 5, 0, 0.5],
    ['Tiro Preciso', 2, 382, 'cd', 5, 0.15, 0.5],
    ['Ressonância', 21, 2414, 'cd', 5, 0.15, 0.65],
    ['Ressonância', 22, 2414, 'cd', 5, 0.15, 0.65],
    ['Ressonância (copiada)', 4, 2414, 'cd', 5, 0.15, 0.65],
  ])('%s: class %i, skill %i, %s at Lv%i goes from %f to %f', (_name, classId, id, column, level, before, after) => {
    const latam = entries(classId, id, false);
    const ros = entries(classId, id, true);

    expect(latam.length).toBeGreaterThan(0);
    expect(ros).toHaveLength(latam.length);
    for (const skill of latam) expect(at(skill[column], level)).toBeCloseTo(before);
    for (const skill of ros) expect(at(skill[column], level)).toBeCloseTo(after);
  });

  it('covers the combo versions of Garra de Tigre and Portões do Inferno', () => {
    expect(entries(13, 2330, true)).toHaveLength(2);
    expect(entries(13, 2343, true)).toHaveLength(2);
  });

  it('leaves the longer delay of Lâminas Retalhadoras below Lv5 as LATAM has it', () => {
    const [skill] = entries(5, 2022, true);

    expect([1, 2, 3, 4, 5].map((level) => at(skill.acd, level))).toEqual([2.5, 2, 1.5, 1, 1]);
  });

  it('halves Telecinesia at every level and nothing else about it', () => {
    const bonuses = (isRos: boolean) => characterOf(6).setRosMode(isRos).activeSkills.find(({ name }) => name === 'Intensification')!
      .dropdown.filter((option) => option.isUse).map(({ value, bonus }) => ({ value, ...bonus }));

    expect(bonuses(false)[0]).toMatchObject({ value: 5, final_ghost: 200 });
    expect(bonuses(true)[0]).toMatchObject({ value: 5, final_ghost: 100 });
    expect(bonuses(true)).toEqual(bonuses(false).map((bonus: any) => ({ ...bonus, final_ghost: bonus.final_ghost / 2 })));
  });

  it('gives a spell let go by Lançar Magia half a second of recarga', () => {
    const timing = (isRos: boolean) => calcSkillAspd({
      skillData: entries(6, 2214, isRos)[0],
      totalEquipStatus: { releasedSkill: 1, acd: 0, vct: 0, fct: 0, fctPercent: 0 } as any,
      status: { totalDex: 1, totalInt: 1 } as any,
      skillLevel: 5,
    });

    expect(timing(false).reducedCd).toBe(0);
    expect(timing(true)).toMatchObject({ reducedCd: 0.5, reducedVct: 0, reducedFct: 0 });
  });
});

describe('the ROS layer', () => {
  it('changes nothing the second time', () => {
    for (const { id } of rosClasses) {
      for (const skill of characterOf(id).setRosMode(true).getAtkSkills()) {
        const again = applyRosSkill(skill);
        for (const column of ['fct', 'vct', 'acd', 'cd'] as const) {
          for (const level of [1, 5, 10]) expect(at(again[column], level), `${skill.name} ${column}`).toBe(at(skill[column], level));
        }
        expect(again.levelList).toEqual(skill.levelList);
      }
    }
  });

  it('is off unless the character is told otherwise', () => {
    expect(characterOf(12).isRosMode).toBe(false);
    expect(entries(12, 2008, false)[0].levelList).toBeUndefined();
  });
});

describe.each(rosClasses)('levels of $name in ROS', ({ id }) => {
  const latam = characterOf(id).getAtkSkills();
  const ros = characterOf(id).setRosMode(true).getAtkSkills();

  it('has every level of every attack', () => {
    for (const skill of ros) {
      const max = Number(skill.value.split('==')[1]);
      if (max > 1) expect(skill.levelList?.length, skill.name).toBeGreaterThanOrEqual(max);
    }
  });

  it('keeps the client’s timing at each level it adds', () => {
    for (const skill of latam.filter((entry) => !entry.levelList?.length)) {
      const skillId = SKILL_ID_BY_NAME[skill.name];
      const client = clientDelays[skillId];
      if (!client) continue;
      const added = ros.find(({ value }) => value === skill.value)!;
      const changed = { 2008: ['cd', 'fct'], 5004: ['cd', 'fct'], 2022: ['acd'], 2256: ['cd'], 382: ['cd'], 2414: ['cd'] }[skillId] ?? [];
      for (const column of ['fct', 'vct', 'acd', 'cd'] as const) {
        if (changed.includes(column)) continue;
        for (let level = 1; level <= client.maxLevel; level++) {
          const row = client[column];
          expect(at(added[column], level), `${skill.name} ${column} Lv${level}`).toBeCloseTo((Array.isArray(row) ? row[level - 1] : row) / 1000);
        }
      }
    }
  });
});

it('counts the hits of a magic whose number of hits is its level', () => {
  const hits = (classId: number, name: string, level: number) => {
    const { totalHit } = characterOf(classId).setRosMode(true).getAtkSkills().find((skill) => skill.name === name)!;
    return typeof totalHit === 'function' ? totalHit({ skillLevel: level } as any) : totalHit;
  };

  expect([1, 10].map((level) => hits(6, 'Fire Bolt', level))).toEqual([1, 10]);
  expect([1, 10].map((level) => hits(7, 'Magnus Exorcismus', level))).toEqual([1, 10]);
  expect([1, 5].map((level) => hits(8, 'Psychic Wave', level))).toEqual([3, 7]);
});

it('has no timing row for a skill nobody in ROS casts', () => {
  const cast = new Set(rosClasses.flatMap(({ id }) => characterOf(id).getAtkSkills().map(({ name }) => SKILL_ID_BY_NAME[name])));

  expect(Object.keys(ROS_LEVEL_TIMINGS).filter((id) => !cast.has(Number(id)))).toEqual([]);
});
