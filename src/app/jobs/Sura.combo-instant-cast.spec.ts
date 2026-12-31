import { describe, expect, it } from 'vitest';
import { calcSkillAspd, createRawTotalBonus } from '../utils';
import { Sura } from './Sura';

/**
 * The two Sura skills that close the Punho do Dragão > Ruína chain are cast through
 * instantly, so nothing that shortens Conj. Variável may move their DPS.
 *
 * The source is the server, not the client's window: with the Ruína combo state up, the
 * skill is forced to cast now — rAthena `unit_skilluse_id2`, `SR_TIGERCANNON` and
 * `SR_GATEOFHELL` under `SC_COMBO->val1 == SR_FALLENEMPIRE` both set `casttime = -1`,
 * which drops the fixed cast as well as the variable one (both rows already carry
 * `fct: 0`, so only the variable one had to change). The client's "Informação de
 * Conjuração / Espera" has a single row per skill id and prints the standalone cast,
 * which is why the combo rows cannot be read off it and why they used to carry the cast
 * of the branch that does pay it (card WHaXqYutOaMW3lJ0c3vf, Ametsuky).
 *
 * Only the cast goes. Pós-conjuração and recarga are untouched by that branch, and
 * `skill-delay.spec.ts` still holds them — and the plain rows' cast — to the client's row.
 */
const BRANCHES = [
  { name: 'Garra de Tigre', id: 2330, plain: 'Tiger Cannon==10', combo: 'Tiger Cannon Combo==10' },
  { name: 'Portões do Inferno', id: 2343, plain: 'Hell Gate==10', combo: 'Hell Gate (Combo)==10' },
] as const;

const LEVELS = Array.from({ length: 10 }, (_, index) => index + 1);

/** Looked up through the class rather than imported, so the picker wiring is pinned too. */
const atkSkills = new Sura().atkSkills;
const skillOf = (value: string) => atkSkills.find((skill) => skill.value === value)!;

/**
 * A build whose stats alone already shorten the cast, so a reduction is measured on top
 * of the stat curve rather than against a character that casts at full length.
 */
const STATUS = { totalDex: 120, totalInt: 40 } as any;

const timing = (value: string, level: number, bonus: Record<string, number> = {}) =>
  calcSkillAspd({
    skillData: skillOf(value),
    status: STATUS,
    // The engine multiplies several of these in unguarded, so the summary has to be the
    // full one: a key arriving as `undefined` turns the whole period into NaN.
    totalEquipStatus: { ...createRawTotalBonus(), ...bonus } as any,
    skillLevel: level,
  });

/** The four ways gear can shorten a variable cast, every one of them keyed to this skill. */
const REDUCTIONS = (id: number) => [
  ['Conj. Variável -50%', { vct: 50 }],
  ['Conj. Variável -2s fixos', { [`fix_vct__${id}`]: 2 }],
  ['Conj. Variável da habilidade -70%', { [`vct__${id}`]: 70 }],
  ['Conj. Variável (hab.) -40%', { vctBySkill: 40 }],
] as const;

describe.each(BRANCHES)('$name', (branch) => {
  it.each(LEVELS)('after Ruína has no cast at Nv %i, where on its own it would', (level) => {
    expect(timing(branch.combo, level).vct).toBe(0);
    expect(timing(branch.plain, level).reducedVct).toBeGreaterThan(0);
  });

  it.each(REDUCTIONS(branch.id))('after Ruína keeps its rate with %s on', (_label, bonus) => {
    const bare = timing(branch.combo, 10);
    const reduced = timing(branch.combo, 10, bonus);

    expect(reduced.totalHitPerSec).toBe(bare.totalHitPerSec);
    expect(reduced.hitPeriod).toBe(bare.hitPeriod);
  });

  it('after Ruína is still paced by pós-conjuração and recarga', () => {
    const plain = timing(branch.plain, 10);
    const combo = timing(branch.combo, 10);

    expect(combo.acd).toBe(plain.acd);
    expect(combo.cd).toBe(plain.cd);
    // Dropping the cast is the whole difference: the combo fires faster than the plain row.
    expect(combo.hitPeriod).toBeLessThan(plain.hitPeriod);
  });

  /** A fix that zeroed both rows would satisfy everything above. */
  it('on its own still answers a Conj. Variável reduction', () => {
    const bare = timing(branch.plain, 10);
    const reduced = timing(branch.plain, 10, { vct: 50 });

    expect(reduced.reducedVct).toBeLessThan(bare.reducedVct);
    expect(reduced.totalHitPerSec).toBeGreaterThan(bare.totalHitPerSec);
  });
});
