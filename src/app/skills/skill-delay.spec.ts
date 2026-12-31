import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AtkSkillModel } from '../jobs/_character-base.abstract';
import { CLASS_CTOR_BY_ID } from '../jobs/_class-list';
import { SKILL_ID_BY_NAME } from './index';

/**
 * Every attack skill's cast and delay numbers must be the ones the client shows in its
 * own "Informação de Conjuração / Espera" window.
 *
 * `src/assets/demo/data/skill-delay.json` is that window, mirrored from the ragassets
 * `skills.json` feed by `tools/build-skill-delays.mjs` (milliseconds; see that file for
 * the column mapping). Regenerate it after a client update and run this spec: a diff
 * here is the client having retuned a skill, not a bug in the test.
 *
 * The engine keeps the same four numbers in seconds on `AtkSkillModel`, per level:
 * `fct` (fixa), `vct` (variável), `acd` (pós) and `cd` (recarga).
 */
type DelayRow = { maxLevel: number; fct: number | number[]; vct: number | number[]; acd: number | number[]; cd: number | number[]; };

const TABLE: Record<string, DelayRow> = JSON.parse(readFileSync('src/assets/demo/data/skill-delay.json', 'utf8'));

const FIELDS = ['fct', 'vct', 'acd', 'cd'] as const;
type Field = (typeof FIELDS)[number];

/**
 * Skills the calculator deliberately models with delays other than the client's: the
 * exempt `fields`, the `value` each of them is modelled at, and why. Nothing else may
 * diverge — add an entry here only with a reason that survives being read out loud, never
 * to silence a failure.
 *
 * Keyed by the picker row's own `value` base, not by `name`. A skill offered as more than
 * one row shares one `name`, so a name-keyed entry would exempt the plain row along with
 * the variant that earned the exemption — exactly the wrong half, since the plain row is
 * the one the client's window describes. `core/rotation.ts` settled on `value` as the row
 * identity for the same reason.
 */
const EXCEPTIONS: Record<string, { fields: Field[]; value: number; why: string; }> = {
  // The client's 30/60/90/120/150s curve is the cooldown of *summoning* the servants.
  // This entry is one servant's hit, which the summon then fires off on its own, so the
  // summon cooldown is not the rate at which this damage lands.
  'Servant Weapon': { fields: ['cd'], value: 0, why: 'client cd is the summon cooldown, not the per-hit rate modelled here' },
  // The two Sura rows that close the Punho > Ruína chain are cast through instantly, and
  // the client's single row per skill id prints the standalone cast instead — see
  // src/app/jobs/Sura.combo-instant-cast.spec.ts. Only the cast is dropped: pós-conjuração
  // and recarga are checked against the client's row like everything else.
  'Tiger Cannon Combo': { fields: ['vct'], value: 0, why: 'combo após Ruína is instant; the client row is the standalone cast' },
  'Hell Gate (Combo)': { fields: ['vct'], value: 0, why: 'combo após Ruína is instant; the client row is the standalone cast' },
};

/** The picker row's identity in `EXCEPTIONS`: its `value` without the `==level`. */
const exceptionKey = (skill: AtkSkillModel): string => String(skill.value).split('==')[0];

/**
 * Skills the client ships with no delay row at all (`delay: null` in the feed), plus
 * ids the feed does not know. They cannot be checked; keep the list closed so a new
 * one has to be looked at rather than quietly skipped.
 */
const NO_CLIENT_ROW = new Set([
  51, // Esconderijo (Hiding): entrada de rotação sem dano, e o cliente não traz a linha
  214, // Ataque Surpresa (Sightless Mind)
  2239, // Bomba Relógio (Bomb Cluster): no client delay row
  2243, // Investida de Worg (Wug Strike)
  2308, // Toque do Oblívio (Banishing Point)
  2593, // Chute Solar (Blaze Kick)
  // Arremessar Amuleto (Release Ninja Spell): the feed carries the skill with `delay: null`,
  // and rAthena's skill_db gives it no cast, no after-cast and no cooldown either.
  3019,
  // The five Taekwon kicks: not cast at all, they fire off an ordinary attack once their
  // stance procs, so the client ships no Conjuração/Espera row for any of them.
  413, // Chute do Tornado (Tornado Kick)
  415, // Patada Voadora (Heel Drop)
  417, // Rasteira (Roundhouse)
  419, // Contrachute (Counter Kick)
  421, // Chute Aéreo (Flying Kick)
  // The Mestre Taekwon's three heat fields: toggled, not cast — the client's table prints
  // only their duration.
  428, // Calor Solar (Solar Heat)
  429, // Calor Lunar (Lunar Heat)
  430, // Calor Estelar (Stellar Heat)
  // Three pre-rebirth skills the feed simply does not carry a row for. Their job files
  // model all four fields as 0, so nothing but Vel. de Atq. paces them.
  42, // Mammonita (Mammonite)
  371, // Punho do Tigre (Tiger Fist)
  372, // Golpe Combinado (Chain Crush Combo)
]);

/** Of those, the ones something other than VelAtq paces in game, so their DPS is a ceiling. */
const RATE_UNCONFIRMED = [2239, 2243];

const at = (value: number | number[], level: number): number => (Array.isArray(value) ? value[level - 1] : value);
const resolve = (value: AtkSkillModel[Field], level: number): number =>
  (typeof value === 'function' ? value(level) : value) ?? 0;

/** The levels a skill can actually be calculated at: its default plus any `levelList`. */
const selectableLevels = (skill: AtkSkillModel): number[] => {
  const parse = (value: string) => Number(String(value).split('==')[1]);
  const levels = new Set([parse(skill.value), ...(skill.levelList ?? []).map((entry) => parse(entry.value))]);

  return [...levels].filter((level) => Number.isFinite(level) && level >= 1);
};

/**
 * One entry per (class, skill, level) the calculator offers. Deliberately NOT deduped by
 * skill name: a skill can be defined more than once — in two job files (Heaven's Drive
 * lives in both HighWizard and SuperNovice) or twice in one class (Meteor Storm Buster's
 * "Queda" and "Explosão" parts) — and each copy carries its own delay numbers. Checking
 * one copy per name would let the others drift.
 */
const atkSkillLevels = (pick: (instance: InstanceType<(typeof CLASS_CTOR_BY_ID)[string]>) => AtkSkillModel[]) => {
  const rows: { classId: string; skill: AtkSkillModel; level: number; }[] = [];

  for (const [classId, Ctor] of Object.entries(CLASS_CTOR_BY_ID)) {
    for (const skill of pick(new Ctor())) {
      for (const level of selectableLevels(skill)) rows.push({ classId, skill, level });
    }
  }

  return rows;
};

const ROWS = atkSkillLevels((instance) => instance.atkSkills);

/**
 * The same rows after `getAtkSkills`, which is what the calculator actually offers: the
 * rebalance resolver rewrites all four delay fields from its reference table, so a job
 * file's deliberate divergence only survives if the skill's patch restates it. Servant
 * Weapon's did not, and the rotation ended up waiting on the 150s summon cooldown.
 *
 * Only the LATAM baseline: `rebalance-2026-02` is the February 2026 kRO bundle, which
 * this client does not run, so its retuned delays are supposed to differ from the window.
 */
const RESOLVED_ROWS = atkSkillLevels((instance) => instance.getAtkSkills('current'));

describe('atk skill cast/delay values', () => {
  it('covers every attack skill the calculator offers', () => {
    expect(ROWS.length).toBeGreaterThan(200);
  });

  it('only skips skills the client has no delay row for', () => {
    const unexpected = ROWS.filter(({ skill }) => {
      const id = SKILL_ID_BY_NAME[skill.name];

      return !TABLE[id] && !NO_CLIENT_ROW.has(id);
    }).map(({ skill }) => `${skill.name} (id ${SKILL_ID_BY_NAME[skill.name] ?? 'not in the catalog'})`);

    expect([...new Set(unexpected)]).toEqual([]);
  });

  it('flags the DPS of Bomba Relógio and Investida de Worg as a ceiling, and nothing else', () => {
    const flagged = new Set(ROWS.filter(({ skill }) => skill.rateUnconfirmed).map(({ skill }) => SKILL_ID_BY_NAME[skill.name]));

    expect([...flagged].sort((a, b) => a - b)).toEqual(RATE_UNCONFIRMED);
  });

  it('never selects a level above the client cap', () => {
    const over = ROWS.filter(({ skill, level }) => {
      const row = TABLE[SKILL_ID_BY_NAME[skill.name]];

      return row && level > row.maxLevel;
    }).map(({ skill, level }) => `${skill.name} Lv${level} > ${TABLE[SKILL_ID_BY_NAME[skill.name]].maxLevel}`);

    expect(over).toEqual([]);
  });

  it('matches the client conjuração/espera table', () => {
    expect(mismatches(ROWS)).toEqual([]);
  });

  it('still matches it after the rebalance resolver rewrites the delays', () => {
    expect(mismatches(RESOLVED_ROWS)).toEqual([]);
  });

  /**
   * An exempt field has to stay on the value the job file chose — the exception says the
   * client's number is the wrong one to model, so falling back to it is not "no opinion".
   */
  /**
   * An exempt field has to stay on the value the exception declares, and that value has to
   * be a divergence — the exception says the client's number is the wrong one to model, so
   * landing back on it is not "no opinion".
   */
  it('models the exempt fields at the declared value, away from the client row', () => {
    const wrong: string[] = [];

    for (const [key, { fields, value }] of Object.entries(EXCEPTIONS)) {
      const rows = RESOLVED_ROWS.filter((row) => exceptionKey(row.skill) === key);
      expect(rows.length, `${key} is exempt but the calculator offers no such row`).toBeGreaterThan(0);

      for (const { skill, level } of rows) {
        const row = TABLE[SKILL_ID_BY_NAME[skill.name]];
        if (!row || level > row.maxLevel) continue;

        for (const field of fields) {
          const ours = resolve(skill[field], level);
          const client = at(row[field], level) / 1000;
          if (ours !== value) wrong.push(`${key} Lv${level} ${field}: ${ours} should be the declared ${value}`);
          if (Math.abs(client - value) <= 1e-9) wrong.push(`${key} Lv${level} ${field}: the client also says ${client}, so the exception is pointless`);
        }
      }
    }

    expect(wrong).toEqual([]);
  });
});

/** Every (skill, level, field) whose value is not the client's, exemptions aside. */
function mismatches(rows: { classId: string; skill: AtkSkillModel; level: number; }[]): string[] {
  const wrong: string[] = [];

  for (const { classId, skill, level } of rows) {
    const id = SKILL_ID_BY_NAME[skill.name];
    const row = TABLE[id];
    if (!row || level > row.maxLevel) continue;

    const exempt = EXCEPTIONS[exceptionKey(skill)]?.fields ?? [];
    for (const field of FIELDS) {
      if (exempt.includes(field)) continue;

      const ours = resolve(skill[field], level);
      const client = at(row[field], level) / 1000;
      if (Math.abs(ours - client) > 1e-9) {
        wrong.push(`[${classId}] ${skill.name} (id ${id}) Lv${level} ${field}: ${ours} should be ${client}`);
      }
    }
  }

  return wrong;
}
