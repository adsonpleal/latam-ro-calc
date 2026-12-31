import { describe, expect, it } from 'vitest';
import { AtkSkillFormulaInput, AtkSkillModel } from './_character-base.abstract';
import { ImperialGuard } from './ImperialGuard';

/**
 * The three Imperial Guard attack skills, held to the base ratio in the client's own
 * pt-BR description — the source of truth for a skill's effect (CLAUDE.md), which the
 * Sigma blog's "[V2]" tables do not describe for LATAM (see the Night Watch and Sky
 * Emperor cases: 6 of 7 and 5 of 6 skills wrong).
 *
 *   Golpe do Destino     (Overslash, 5266)        Nv 1..10   80% x nível
 *   Arremessar Escudo    (Shield Shooting, 5265)  Nv 1..5    600% x nível
 *   Crux Tempestas       (Cross Rain, 5267)       Nv 1..10   150% x nível  (250% com Escudo Divino)
 *
 * **Golpe do Destino was carrying 60**, so a Maestria da Guarda Nv10 build came out
 * ~11% short and a Maestria Nv0 one ~25%. What identifies 80 as the base rather than as
 * "80 already includes some mastery" is the shape of its two siblings: both take the
 * client's number verbatim and add their mastery term on top of it, which is what leaves
 * `skillLevel x (base + mastery x n)` with `base` equal to the client's row in every case
 * but this one.
 *
 * **The mastery terms here are still the blog's.** The client's own entry for Maestria da
 * Guarda and for Perícia com Escudo says only "Afeta o dano de algumas habilidades", with
 * no number, so the per-level figures (x10, x15, x5) come from the blog. These tests pin
 * the base at mastery 0, where the mastery term drops out and the table is the whole answer.
 *
 * Golpe do Destino is the exception, and only on the 21/12/2022 bundle: a skill's *own*
 * description carries the multiplier as a second column, and divine-pride's revision of
 * that bundle prints all ten of its rows. The block at the end of this file pins the
 * mastery term against them, so nothing has to be recorded for it. For the two other
 * skills a recording is still what would settle the figure, the way the replay behind
 * `RoyalGuard.over-brand-replay.spec.ts` settled Lança do Destino.
 */

const BASE_LEVEL = 100; // x baseLevel/100 = x1, so the ratio reads as the client's %

/** The class with an empty skill state — every mastery at 0, no toggle active. */
function bare(active: string[] = []): ImperialGuard {
  const cls = new ImperialGuard();
  (cls as any).bonuses = {
    activeSkillNames: new Set<string>(active),
    equipAtks: {},
    masteryAtks: {},
    learnedSkillMap: new Map<string, number>(),
    usedSkillMap: new Map<string, number>(),
  };
  return cls;
}

function ratioOf(cls: ImperialGuard, name: string, skillLevel: number): number {
  const skill = cls.atkSkills.find((s: AtkSkillModel) => s.name === name);
  if (!skill) throw new Error(`atk skill not found: ${name}`);
  const input = {
    model: { level: BASE_LEVEL },
    skillLevel,
    status: { totalPow: 0, totalSpl: 0 },
    equipmentBonus: { shield: { weight: 0, refine: 0 } },
  } as unknown as AtkSkillFormulaInput;

  // The server int-casts the ratio; see [[skill-ratio-truncation]].
  return Math.floor(skill.formula(input));
}

describe('Golpe do Destino — 80% por nível, a tabela do cliente (era 60%)', () => {
  const cls = bare();
  const client = [80, 160, 240, 320, 400, 480, 560, 640, 720, 800];

  it.each(client.map((pct, i) => ({ lv: i + 1, pct })))('Nv $lv -> $pct%', ({ lv, pct }) => {
    expect(ratioOf(cls, 'Overslash', lv)).toBe(pct);
  });

  it('Maestria da Guarda soma por cima da base, não dentro dela', () => {
    const withMastery = bare();
    (withMastery as any).bonuses.learnedSkillMap.set('Spear & Sword Mastery', 10);
    expect(ratioOf(withMastery, 'Overslash', 10)).toBe(10 * (80 + 10 * 10));
  });
});

describe('Arremessar Escudo — 600% por nível', () => {
  const cls = bare();
  // The +500 constant is the engine's own and has no client row; subtracting it isolates
  // the per-level ratio the table does state.
  const client = [600, 1200, 1800, 2400, 3000];

  it.each(client.map((pct, i) => ({ lv: i + 1, pct })))('Nv $lv -> $pct%', ({ lv, pct }) => {
    expect(ratioOf(cls, 'Shield Shooting', lv) - 500).toBe(pct);
  });
});

describe('Crux Tempestas — 150% por nível, 250% com Escudo Divino', () => {
  it('sem Escudo Divino', () => {
    const cls = bare();
    for (const [i, pct] of [150, 300, 450, 600, 750, 900, 1050, 1200, 1350, 1500].entries()) {
      expect(ratioOf(cls, 'Cross Rain', i + 1)).toBe(pct);
    }
  });

  it('com Escudo Divino', () => {
    const cls = bare(['Holy Shield']);
    for (const [i, pct] of [250, 500, 750, 1000, 1250, 1500, 1750, 2000, 2250, 2500].entries()) {
      expect(ratioOf(cls, 'Cross Rain', i + 1)).toBe(pct);
    }
  });
});

/**
 * The same skill on the 21/12/2022 bundle, where the mastery term is what moves: the June
 * bundle's `x10` per level becomes `x25`, and POW's weight goes 5 -> 7.
 *
 * **These rows are a printed table, not an inference.** Divine-pride's 25/12/2022 revision of
 * skill 5266 lists Golpe do Destino level by level — `160 + (Spear & Sword Mastery x25)` at
 * Lv1 up to `1600 + (Spear & Sword Mastery x250)` at Lv10 — so 25 is the per-level figure and
 * 250 is only what the Lv10 row totals, exactly as `x10` per level totals the `x100` the
 * LATAM client prints on its own Lv10 row. The Sigma article states the formula as
 * `skill level x (160 + mastery x 250)`: it divided the base column by 10 and left the
 * mastery column alone, which is the figure this entry used to carry.
 *
 * The rows are swept at more than one mastery level because the base alone cannot tell the
 * two apart: at Maestria 0 both `x25` and `x250` read 1.600% at Lv10. Maestria 10 is where
 * the wrong column dwarfed the 160 base and the skill came out ~5,4x too high, which is what
 * the card reported; Maestria 7 is there so a term that is not linear in the level fails too.
 *
 * Reported on the public board as vKFjh092EwpXxoNXSdmK.
 */
describe('Overslash on the 21/12/2022 rebalance - mastery x25 per level', () => {
  /**
   * divine-pride skill 5266, dpRO description of 25/12/2022: [base%, mastery multiplier] per
   * level, transcribed row by row rather than folded back into `lv x (160 + mastery x 25)` —
   * folding that table into a formula is the step that produced the bug. The article's x250
   * read 26.600% at Lv10 with Maestria 10, against the 4.100% the last row gives.
   */
  const CLIENT_TABLE: [base: number, masteryPerRow: number][] = [
    [160, 25], [320, 50], [480, 75], [640, 100], [800, 125],
    [960, 150], [1120, 175], [1280, 200], [1440, 225], [1600, 250],
  ];

  // Resolved once: `getAtkSkills` rebuilds the whole rebalanced catalogue per call, and the
  // patched formula reads its mastery off the input rather than off the class.
  const skill = bare().getAtkSkills('rebalance-2026-02').find((s: AtkSkillModel) => s.name === 'Overslash');
  if (!skill) throw new Error('atk skill not found: Overslash');

  function rebalancedRatio(skillLevel: number, masteryLevel: number, totalPow = 0): number {
    const input = {
      model: { level: BASE_LEVEL },
      skillLevel,
      status: { totalPow, totalSpl: 0, totalCon: 0 },
      skills: { learnedLevel: (n: unknown) => (n === 'Spear & Sword Mastery' ? masteryLevel : 0), isActive: () => false, activeLevel: () => 0 },
      equipmentBonus: { shield: { weight: 0, refine: 0 } },
    } as unknown as AtkSkillFormulaInput;

    // The server int-casts the ratio; see [[skill-ratio-truncation]].
    return Math.floor(skill.formula(input));
  }

  for (const masteryLevel of [0, 7, 10]) {
    it(`Maestria da Guarda Nv${masteryLevel} follows the client's table`, () => {
      for (const [index, [base, masteryPerRow]] of CLIENT_TABLE.entries()) {
        expect(rebalancedRatio(index + 1, masteryLevel), `Nv${index + 1}`).toBe(base + masteryPerRow * masteryLevel);
      }
    });
  }

  it('weighs POW at 7, up from the June bundle\'s 5', () => {
    expect(rebalancedRatio(10, 0, 100) - rebalancedRatio(10, 0)).toBe(700);
  });
});
