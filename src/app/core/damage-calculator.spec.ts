import { describe, expect, it } from 'vitest';
import { Monster } from '../domain';
import { MonsterModel } from '../models/monster.model';
import { SkillType } from '../models/damage-summary.model';
import { DamageCalculator } from './damage-calculator';

const monsterModel = (id: number): MonsterModel =>
  ({
    id,
    name: 'Test Mob',
    spawn: 'MVP',
    stats: {
      level: 100,
      health: 1_000_000,
      str: 1,
      agi: 1,
      vit: 1,
      int: 1,
      dex: 1,
      luk: 1,
      defense: 0,
      magicDefense: 0,
      res: 0,
      mres: 0,
      elementName: 'Neutral 1',
      raceName: 'Formless',
      scaleName: 'Medium',
      class: 1,
      mvp: 1,
    },
  } as any);

// applyAuraReduction is the single chokepoint every final damage number passes
// through (physical/magical skills + basic/crit autoattacks), so testing it in
// isolation pins the red-aura 99.9% reduction without standing up the whole
// damage pipeline.
const reduceWith = (id: number, damage: number, relieveLevel = 0, hits = 1) => {
  const dc = new DamageCalculator();
  (dc as any).monster = new Monster().setData(monsterModel(id), relieveLevel);
  return (dc as any).applyAuraReduction(damage, hits) as number;
};

describe('DamageCalculator red-aura reduction', () => {
  it('reduces final damage by 99.9% for a red-aura MVP (Orc Hero 1087)', () => {
    expect(reduceWith(1087, 1_000_000)).toBe(1000); // floor(1_000_000 * 0.001)
    expect(reduceWith(1087, 1_234_567)).toBe(1234); // floor(1_234_567 * 0.001)
  });

  it('leaves damage untouched for an MVP without a red aura (Gemaring 3505)', () => {
    expect(reduceWith(3505, 1_000_000)).toBe(1_000_000);
  });

  it('leaves damage untouched for an ordinary monster (Poring 1002)', () => {
    expect(reduceWith(1002, 1_000_000)).toBe(1_000_000);
  });
});

/**
 * Varmundt's Biosphere reduces every hit its monsters take across the whole map — 90% on the
 * field monsters, 99% on the MVPs (constants/monster-damage-reduction). Same chokepoint again.
 */
describe('DamageCalculator map-wide reduction', () => {
  it('leaves 10% of the damage on a Biosphere field monster', () => {
    expect(reduceWith(21548, 1_000_000)).toBe(100_000); // Cornus of Prairie
    expect(reduceWith(21548, 1_234_567)).toBe(123_456); // floored
  });

  it('leaves 1% on a Biosphere MVP', () => {
    expect(reduceWith(21571, 1_000_000)).toBe(10_000); // Ktullanux of Iceberg
  });

  it('names the step after the map in the formula trace', () => {
    const dc = new DamageCalculator();
    (dc as any).monster = new Monster().setData(monsterModel(21548));
    expect((dc as any).auraReductionLabel).toBe('Redução do alvo (90%)');
  });
});

/**
 * Aliviar (NPC_RELIEVE_ON, 771) — https://browiki.org/wiki/Aliviar. It shares the
 * applyAuraReduction chokepoint with the red aura, so the same harness pins it. Requested
 * by Ynk for the Jardim Secreto bosses, whose DPS is unreadable without it.
 */
describe('DamageCalculator Aliviar reduction', () => {
  const KAPPA = 20620; // Pimentinha Kappa, the normal-mode Jardim Secreto MVP
  const LAMBDA = 20621; // Pimentão Lambda, hard mode

  it('applies the level\'s reduction on a monster that casts Aliviar', () => {
    expect(reduceWith(KAPPA, 1_000_000, 1)).toBe(900_000); // 10%
    expect(reduceWith(KAPPA, 1_000_000, 5)).toBe(500_000); // 50%
    expect(reduceWith(KAPPA, 1_000_000, 9)).toBe(100_000); // 90%
    expect(reduceWith(KAPPA, 1_000_000, 10)).toBe(10_000); // 99%, not 100%
    expect(reduceWith(LAMBDA, 1_000_000, 10)).toBe(10_000);
  });

  it('is off at level 0, which is where every target starts', () => {
    expect(reduceWith(KAPPA, 1_000_000, 0)).toBe(1_000_000);
    expect(reduceWith(KAPPA, 1_000_000)).toBe(1_000_000);
  });

  /*
   * The level is target state, and the picker only exists for the monsters in
   * RELIEVE_MONSTER_IDS — so a level left over from a previous target must not follow the
   * user onto a boss that does not cast it. Monster.setData drops it rather than the UI
   * having to remember to clear it.
   */
  it('ignores a level set on a monster that does not cast it', () => {
    expect(reduceWith(1002, 1_000_000, 10)).toBe(1_000_000); // Poring
    expect(reduceWith(3505, 1_000_000, 10)).toBe(1_000_000); // Gemaring, an MVP
  });

  /*
   * The server reduces each hit, not the packet. Ynk's Betelgeuse run (10/09/2026) printed
   * Lâminas Retalhadoras — 7 hits shown, one damage figure — at 295.792 under Nv9 and 29.575
   * under Nv10, both multiples of 7. Betelgeuse also takes only 1% of every hit
   * (constants/monster-damage-reduction), so the two multiply and the hit behind those
   * packets is worth 42.256.500 or so — a packet of ~296 M, which is the order of magnitude
   * the same class reaches on an ordinary instance MVP. Reducing the whole 7-hit packet
   * instead gives 29.579 at Nv10, 4 too many, which is what pins the flooring to the hit.
   */
  it('reduces each displayed hit and floors there, as the Betelgeuse packets show', () => {
    const BETELGEUSE = 20994;
    const packet = 42_256_500 * 7;
    expect(reduceWith(BETELGEUSE, packet, 9, 7)).toBe(295_792);
    expect(reduceWith(BETELGEUSE, packet, 10, 7)).toBe(29_575);
    expect(reduceWith(BETELGEUSE, packet, 10, 1)).toBe(29_579); // the old whole-packet reading
  });

  it('floors, and multiplies with the red aura rather than replacing it', () => {
    // No monster is both today; this pins the composition so that if one ever is, the two
    // stack instead of one silently winning.
    expect(reduceWith(KAPPA, 1_234_567, 3)).toBe(864_196); // floor(1_234_567 * 0.7)
    const dc = new DamageCalculator();
    const both = new Monster().setData(monsterModel(20620), 10);
    (both as any)._monsterData.isRedAura = true;
    (dc as any).monster = both;
    expect((dc as any).applyAuraReduction(1_000_000)).toBe(10); // 0.001 * 0.01
  });
});

// Minimal harness for the private group-B/def-data getters — same style as
// `reduceWith` above, just with the extra state those methods read.
const makeCalc = (totalBonus: Record<string, any> = {}): DamageCalculator => {
  const dc = new DamageCalculator();
  (dc as any).monster = new Monster().setData(monsterModel(1002));
  (dc as any).totalBonus = totalBonus;
  (dc as any).finalMultipliers = [];
  return dc;
};

// getAtkGroupB is the node-graph decomposition added for the damage-formula
// graph view (see damage-calculator.ts DamageFormulaNode) — these pin that its
// `.total` still matches the pre-existing (un-noded) math, and that `.nodes`
// only appears (and chains correctly) when an idPrefix/baseNodeId is passed.
describe('DamageCalculator.getAtkGroupB', () => {
  it('omits the node chain when no idPrefix is passed (existing 3 call sites in calcTotalAtk pass one, but the shape stays optional)', () => {
    const dc = makeCalc();
    const result = (dc as any).getAtkGroupB({ totalAtk: 1000 });
    expect(result.total).toBe(1000);
    expect(result.nodes).toEqual([]);
  });

  it('builds a chained node per real multiplier step, skipping comet when it is a no-op (=== 1)', () => {
    const dc = makeCalc();
    const result = (dc as any).getAtkGroupB({ totalAtk: 1000, idPrefix: 'g', baseNodeId: 'base' });
    expect(result.total).toBe(1000); // no bonuses -> every multiplier is 1.0
    expect(result.nodes.map((n: any) => n.id)).toEqual(['g_race', 'g_size', 'g_element', 'g_monsterType']);
    expect(result.nodes[0].inputs).toEqual(['base']);
    expect(result.nodes[1].inputs).toEqual(['g_race']);
    expect(result.nodes.every((n: any) => n.value === 1000)).toBe(true);
    // every multiplier is 1.0 here, so each stage reports a +0% bonus
    expect(result.nodes.every((n: any) => n.percent === 0)).toBe(true);
  });

  // The `percent` tag is what lets the UI render the "%" chip that explains a stage's
  // delta. It's display metadata only — tagging must never move `.total`, which the
  // floor()-order hazards depend on.
  it('tags each stage with the percentage bonus behind its multiplier, without moving the total', () => {
    const untagged = (makeCalc({ p_race_all: 50 }) as any).getAtkGroupB({ totalAtk: 1000 });
    const dc = makeCalc({ p_race_all: 50 });
    const result = (dc as any).getAtkGroupB({ totalAtk: 1000, idPrefix: 'g', baseNodeId: 'base' });

    expect(result.total).toBe(untagged.total); // 1500, unchanged by the node building
    const race = result.nodes.find((n: any) => n.id === 'g_race');
    expect(race.percent).toBe(50);
    expect(race.keys).toEqual(['p_race_all']);
    // stages with no bonus configured still report their real (zero) contribution
    expect(result.nodes.find((n: any) => n.id === 'g_size').percent).toBe(0);
  });

  it('reflects a real race bonus in both the total and the race node value, chaining into later stages', () => {
    const dc = makeCalc({ p_race_all: 50 }); // +50% racial damage
    const result = (dc as any).getAtkGroupB({ totalAtk: 1000, idPrefix: 'g', baseNodeId: 'base' });
    expect(result.total).toBe(1500); // floor(1000 * 1.5)
    const race = result.nodes.find((n: any) => n.id === 'g_race');
    expect(race.value).toBe(1500);
    expect(race.keys).toEqual(['p_race_all']);
    // downstream stages carry the same value forward (size/element/monsterType are no-ops here)
    expect(result.nodes[result.nodes.length - 1].value).toBe(1500);
  });
});

// The RES/RESM multiplier itself lives in `res-mres-reduction.spec.ts`, pinned against
// bROWiki. What is checked here is only that these two accessors hand the graph view the
// same `restRes`/`restMres` the multiplier was computed from.
describe('DamageCalculator DEF/RES internals exposed for the graph view', () => {
  /** bROWiki's sentence (https://browiki.org/wiki/Talentos), not the engine's own form. */
  const browikiMultiplier = (res: number) => 1 - Math.min(0.5, ((res / (res + 400)) * 80) / 100);

  it('getPhisicalDefData exposes restRes matching the resReduction formula', () => {
    const dc = makeCalc({ monster_res: 0 });
    (dc as any).monster.data.res = 100;
    (dc as any).monster.data.def = 0;
    (dc as any).monster.data.softDef = 0;
    const { restRes, resReduction } = (dc as any).getPhisicalDefData();
    expect(restRes).toBe(100); // no pene, no monster_res bonus
    expect(resReduction).toBeCloseTo(browikiMultiplier(restRes), 10);
  });

  it('getMagicalDefData exposes mDefBypassed/restMres matching the mresReduction formula', () => {
    const dc = makeCalc({ monster_mres: 0, m_pene_race_all: 0, m_pene_class_all: 0 });
    (dc as any).monster.data.mdef = 200;
    (dc as any).monster.data.mres = 50;
    const { mDefBypassed, restMres, mresReduction } = (dc as any).getMagicalDefData();
    expect(mDefBypassed).toBe(200); // no magical penetration configured
    expect(restMres).toBe(50);
    expect(mresReduction).toBeCloseTo(browikiMultiplier(restMres), 10);
  });
});

// Intoxicação (from Poço Venenoso / Cultivar Fada) drops the target's physical DEF to
// zero — browiki.org/wiki/Efeitos_negativos#Intoxicação. Modeled like Infiltration's
// def-bypass but WITHOUT its pseudo-ATK buff / 100% pene: it only zeroes hard + soft DEF
// on the physical path. MDEF (magical) is untouched, matching the in-game status.
describe('DamageCalculator Intoxicação zeroes the target physical DEF', () => {
  const PENE_OFF = { p_pene_race_all: 0, p_pene_class_all: 0, monster_res: 0 };

  it('drops both the hard-DEF reduction and the flat soft DEF to zero when intoxicated', () => {
    const dc = makeCalc({ ...PENE_OFF, intoxication: 25 });
    (dc as any).monster.data.def = 100;
    (dc as any).monster.data.softDef = 50;
    const { finalDmgReduction, finalSoftDef } = (dc as any).getPhisicalDefData();
    expect(finalDmgReduction).toBe(1); // no % hard-DEF damage reduction
    expect(finalSoftDef).toBe(0); // no flat soft-DEF subtraction
  });

  it('leaves the target DEF intact when the debuff is off', () => {
    const dc = makeCalc({ ...PENE_OFF });
    (dc as any).monster.data.def = 100;
    (dc as any).monster.data.softDef = 50;
    const { finalDmgReduction, finalSoftDef, dmgReductionByHardDef } = (dc as any).getPhisicalDefData();
    expect(finalDmgReduction).toBe(dmgReductionByHardDef);
    expect(finalDmgReduction).toBeLessThan(1); // def=100 → 4100/5000 = 0.82
    expect(finalSoftDef).toBe(50);
  });

  it('does not touch the magical path — MDEF is unaffected by Intoxicação', () => {
    const dc = makeCalc({ intoxication: 25, monster_mres: 0, m_pene_race_all: 0, m_pene_class_all: 0 });
    (dc as any).monster.data.mdef = 200;
    (dc as any).monster.data.mres = 50;
    const { mDefBypassed } = (dc as any).getMagicalDefData();
    expect(mDefBypassed).toBe(200); // MDEF still fully applies
  });
});

// Gravitação (Ground Gravitation's [Gravitational Field]) makes the target take +10% both
// physical and magical damage — rAthena battle.cpp: `damage += damage * 10 / 100` gated on
// BF_WEAPON|BF_MAGIC. It has no effect on boss monsters.
describe('DamageCalculator Gravitação increases damage taken (+10%, phys & magic)', () => {
  it('applies +10% to melee, ranged and magical damage on a normal target', () => {
    const dc = makeCalc({ gravitation: 10 });
    (dc as any).monster.data.type = 'normal';
    for (const t of [SkillType.MELEE, SkillType.RANGE, SkillType.MAGICAL]) {
      expect((dc as any).getDebuffMultiplier(t)).toBeCloseTo(1.1, 10);
    }
  });

  it('has no effect on boss monsters', () => {
    const dc = makeCalc({ gravitation: 10 });
    (dc as any).monster.data.type = 'boss';
    for (const t of [SkillType.MELEE, SkillType.RANGE, SkillType.MAGICAL]) {
      expect((dc as any).getDebuffMultiplier(t)).toBe(1);
    }
  });

  it('is a no-op when the debuff is off', () => {
    const dc = makeCalc({});
    (dc as any).monster.data.type = 'normal';
    expect((dc as any).getDebuffMultiplier(SkillType.MAGICAL)).toBe(1);
  });
});

/**
 * Lex Aeterna (skill 78): "Permite que um alvo receba o dobro de dano no próximo ataque,
 * cancelando o efeito de Lex Aeterna logo em seguida." rAthena doubles the finished damage
 * of that attack in battle_calc_damage, whatever its kind, and has no boss branch.
 *
 * Recording se-betelgeuse-firmamento-240 is where it was needed: the boss has the icon lit
 * (EFST 22) when a Firmamento lands for 541,9 M, twice what the build reaches without it.
 */
describe('DamageCalculator Lex Aeterna doubles the damage taken', () => {
  it('doubles melee, ranged and magical damage alike', () => {
    const dc = makeCalc({ lexAeterna: 1 });
    (dc as any).monster.data.type = 'normal';
    for (const t of [SkillType.MELEE, SkillType.RANGE, SkillType.MAGICAL]) {
      expect((dc as any).getDebuffMultiplier(t)).toBe(2);
    }
  });

  it('is not reduced against boss monsters', () => {
    const dc = makeCalc({ lexAeterna: 1 });
    (dc as any).monster.data.type = 'boss';
    for (const t of [SkillType.MELEE, SkillType.RANGE, SkillType.MAGICAL]) {
      expect((dc as any).getDebuffMultiplier(t)).toBe(2);
    }
  });

  it('compounds with the other damage-taken debuffs', () => {
    const dc = makeCalc({ lexAeterna: 1, quake: 50 });
    (dc as any).monster.data.type = 'boss';
    expect((dc as any).getDebuffMultiplier(SkillType.MELEE)).toBeCloseTo(2 * 1.5, 10);
    expect((dc as any).getDebuffMultiplier(SkillType.MAGICAL)).toBe(2);
  });

  it('is a no-op when the debuff is off', () => {
    const dc = makeCalc({ lexAeterna: 0 });
    (dc as any).monster.data.type = 'normal';
    expect((dc as any).getDebuffMultiplier(SkillType.MELEE)).toBe(1);
  });
});

/**
 * Profanação, the target state Profanar Arma (SHC_ENCHANTING_SHADOW 5293) applies. Each stack
 * takes 3% off the target's melee physical resistance and they cap at 20, for 60% — bROWiki
 * https://browiki.org/wiki/Profanar_Arma. rAthena spends it as a plain multiplier on the
 * finished damage rather than as a DEF reduction (battle.cpp, target's damage-taken block):
 *
 *     if (tsc->getSCE(SC_SHADOW_SCAR))
 *         damage += damage * (3 * tsc->getSCE(SC_SHADOW_SCAR)->val1) / 100;
 *
 * Until 29/08/2026 the picker emitted `meleeReduction`, a key **nothing in the engine read**,
 * so all 20 stacks moved no number at all. Caught on recording 5tGJSGaNWg (tracker card), an
 * Executor whose Lâminas Retalhadoras climbs from 37,0 M on the first cast to 47,0 M as the
 * stacks land: at 0 stacks the opening packet sits inside the simulated critical range, and
 * before the fix 12 of its 18 packets were above the ceiling with nothing to attribute.
 */
describe('DamageCalculator Profanação increases melee damage taken (3% per stack, 20 max)', () => {
  it('applies 3% per stack, up to 60% at the 20-stack cap', () => {
    for (const [stacks, expected] of [[1, 1.03], [6, 1.18], [20, 1.6]] as [number, number][]) {
      const dc = makeCalc({ shadowScar: stacks * 3 });
      (dc as any).monster.data.type = 'normal';
      expect((dc as any).getDebuffMultiplier(SkillType.MELEE)).toBeCloseTo(expected, 10);
    }
  });

  /** The client text is explicit that it is "dano físico corpo a corpo". rAthena leaves its
   *  line ungated by BF_SHORT, under a `!TODO: Need official adjustment for this too`. */
  it('is melee only — ranged and magical are untouched', () => {
    const dc = makeCalc({ shadowScar: 60 });
    (dc as any).monster.data.type = 'normal';
    expect((dc as any).getDebuffMultiplier(SkillType.RANGE)).toBe(1);
    expect((dc as any).getDebuffMultiplier(SkillType.MAGICAL)).toBe(1);
  });

  /** "Funciona em monstros do tipo Chefe" — unlike Garra Sombria, which halves, and unlike
   *  Gravitação, which does nothing at all to a boss. rAthena has no CLASS_BOSS branch here. */
  it('is not reduced against boss monsters', () => {
    const dc = makeCalc({ shadowScar: 60 });
    (dc as any).monster.data.type = 'boss';
    expect((dc as any).getDebuffMultiplier(SkillType.MELEE)).toBeCloseTo(1.6, 10);
  });

  /** rAthena runs each debuff as its own `damage += damage * x / 100`, so they compound. An
   *  Executor owns both of these, which is what made the old summing reachable: it counted
   *  the base 100 once per source and handed the second one a free doubling. */
  it('compounds with Garra Sombria rather than adding', () => {
    const dc = makeCalc({ shadowScar: 60, darkClaw: 150 });
    (dc as any).monster.data.type = 'normal';
    expect((dc as any).getDebuffMultiplier(SkillType.MELEE)).toBeCloseTo(1.6 * 2.5, 10);
  });

  it('is a no-op at zero stacks', () => {
    const dc = makeCalc({ shadowScar: 0 });
    (dc as any).monster.data.type = 'normal';
    expect((dc as any).getDebuffMultiplier(SkillType.MELEE)).toBe(1);
  });
});
