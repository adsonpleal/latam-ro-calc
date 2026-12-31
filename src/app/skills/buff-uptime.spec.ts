import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { JobBuffs } from 'src/app/constants/job-buffs';
import { getClassDropdownList } from 'src/app/jobs/_class-list';
import { SKILL_ID_BY_NAME } from '.';
import { buffUptime, SHORT_BUFF_IDS } from './buff-uptime';
import { SKILL_META } from './skill-meta.generated';

const file = JSON.parse(readFileSync('src/assets/demo/data/skill-delay.json', 'utf8'));
const delays: Record<number, { cd: number | number[]; maxLevel: number }> = file.skills ?? file;
const cooldownAt = (id: number, level: number): number => {
  const cd = delays[id]?.cd ?? 0;

  return (Array.isArray(cd) ? cd[level - 1] : cd) / 1000;
};

/** The duration the pt-BR description gives this level, or undefined when it states none. */
function clientDuration(text: string, level: number): number | undefined {
  const plain = text.replace(/\^[0-9a-f]{6}/gi, '');
  const table = plain.split(/\[Nv\.? (?=\d+\])/).slice(1).find((row) => row.startsWith(`${level}]`));
  // The table's column is named, so a "segundos" that means an interval is not read as one.
  if (/l?\s*Duração/.test(plain) && table) {
    const seconds = [...table.matchAll(/([\d.,]+) seg/g)].map(([, n]) => Number(n.replace(',', '.')));
    if (seconds.length) return seconds[0];
  }
  const minutes = plain.match(/[Pp]or\s+(\d+)\s+minuto/);
  const seconds = plain.match(/(?:[Pp]or|[Dd]ura)\s+(\d+)\s+segundos/);

  return minutes ? Number(minutes[1]) * 60 : seconds ? Number(seconds[1]) : undefined;
}

const names = [...new Set([
  ...(getClassDropdownList() as any[]).flatMap(({ instant }) => instant.activeSkills.map(({ name }: { name: string }) => name)),
  ...JobBuffs.map(({ name }) => name),
])].filter((name: string) => !name.startsWith('_Preview'));

/**
 * What the reader above takes for a short buff and is not: the seconds it finds belong to
 * something the buff does, or the row is an attack.
 */
const NOT_THE_BUFF = new Set([
  5001, // Garra Sombria: 20 s is the wound on the target, modelled as a target debuff
  5246, 5247, 5254, // The Auréolas: the table is their recarga, they last 300 s
]);

describe('buffs that cannot be kept up', () => {
  it('are all in the table, as the client states them', () => {
    const found = new Set<number>();
    for (const name of names) {
      const id = SKILL_ID_BY_NAME[name];
      // Under 20 s of recarga the row is an attack skill that also switches something on.
      if (!delays[id] || NOT_THE_BUFF.has(id) || cooldownAt(id, 1) < 20) continue;
      for (let level = 1; level <= delays[id].maxLevel; level += 1) {
        const duration = clientDuration(SKILL_META[name]?.description ?? '', level);
        const cooldown = cooldownAt(id, level);
        if (duration === undefined || duration >= cooldown) {
          expect(buffUptime(name, level), `${name} ${level}`).toBeUndefined();
          continue;
        }
        found.add(id);
        expect(buffUptime(name, level), `${name} ${level}`).toMatchObject({ duration, cooldown });
      }
    }
    expect([...found].sort((a, b) => a - b)).toEqual(SHORT_BUFF_IDS);
  });

  it('Ilimitar covers half of the time', () => {
    expect(buffUptime('No Limits', 5)).toEqual({ duration: 150, cooldown: 300, share: 0.5 });
  });

  it('leaves out a buff that is off or lasts as long as its recarga', () => {
    expect(buffUptime('No Limits', 0)).toBeUndefined();
    expect(buffUptime('Inspiration', 5)).toBeUndefined();
    expect(buffUptime('Prestige', 5)).toBeUndefined();
  });
});
