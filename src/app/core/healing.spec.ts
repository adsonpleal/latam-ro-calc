import { readFileSync } from 'node:fs';
import { ArchBishop, Cardinal } from 'src/app/jobs';
import { ClassName } from 'src/app/jobs/_class-name';
import { createMainModel } from 'src/app/utils';
import { HealInputs, solveHealStep } from './heal-step';
import { findHealSkill, HEAL_SKILLS, healSkillsForClass } from 'src/app/skills/healing-skills';
import { hasHealingPanel } from './heal-gate';
import { calcHeal, calcPulseHeal, healFactor } from './healing';
import { equipStatusOf, makeCalculator } from './__tests__/make-calculator';

/**
 * The Cura panel's arithmetic — card c3W2qySdAGV69qMOyM5w.
 *
 * Two sources back every number here and nothing else does:
 *
 * - the **client's own text**, for the skills' names, their level tables and their
 *   cast/cooldown rows (`skill-meta.generated.ts` and `skill-delay.json`);
 * - **bROWiki**, for the Curar formula, the C.Mais stage, Sopro Divino's party term,
 *   Prece Divina's flat term and Meditatio's effectiveness column, which the client's
 *   descriptions leave out of their tables.
 *
 * No recorded heal packet has been read against any of it — see the note on `calcHeal`
 * about the flooring. A replay carrying a heal is what would turn this from
 * source-faithful into measured.
 *
 * The rotation built on top of these single casts is `heal-rotation-view.spec.ts`.
 */

const db = JSON.parse(readFileSync('src/assets/demo/data/item.json', 'utf8'));
const DELAYS: Record<string, { maxLevel: number; fct: number | number[]; vct: number | number[]; acd: number | number[]; cd: number | number[]; }> =
  JSON.parse(readFileSync('src/assets/demo/data/skill-delay.json', 'utf8'));

/**
 * Curar's own level, as the build holds it: the `Heal` passive every Acolyte-line class
 * already carries. The dropdown ids are positional, hence the map over `passiveSkills`.
 */
const learnHeal = (job: any, level = 10, extra: Record<string, number> = {}) => {
  const levels = job.passiveSkills.map((skill: any) => (skill.name === 'Heal' ? level : extra[skill.name] ?? 0));
  job.setLearnSkills({ activeSkillIds: [], passiveSkillIds: levels }).getSkillBonusAndName();

  return job;
};

/** What the session hands the panel: the calculator's snapshot plus the attack rate. */
const inputsOf = (calc: any): HealInputs => ({ ...calc.getHealInputs(), hitPerSecs: 0 });

/** One cast of a skill at its top level, solved from a calculator the way the panel does. */
const castOf = (calc: any, skillName = 'Heal', opts: { level?: number; members?: number; target?: number; targetMaxHp?: number } = {}) => {
  const skill = findHealSkill(skillName);

  return solveHealStep(inputsOf(calc), skill, opts.level ?? skill.maxLevel, opts.members ?? 1,
    { healReceived: opts.target ?? 0, maxHp: opts.targetMaxHp ?? 0 });
};

describe('the Curar formula', () => {
  it('Fator is 3 per level, the whole of bROWiki\'s column', () => {
    expect([1, 2, 5, 10].map(healFactor)).toEqual([3, 6, 15, 30]);
  });

  it('bare-handed, Cura B is zero and the heal is Cura A alone', () => {
    // floor((200 + 150) / 5) x 30 = 70 x 30.
    const heal = calcHeal({ baseLevel: 200, int: 150, skillLevel: 10, weaponMatk: 0, weaponLevel: 0, healPower: 0 });

    expect(heal.healA).toBe(2100);
    expect(heal.healB).toBe(0);
    expect(heal.total).toBe(2100);
  });

  it('the division by 5 truncates before the Fator multiplies', () => {
    // (200 + 154) / 5 = 70,8 -> 70, not 70,8 x 30 = 2124.
    expect(calcHeal({ baseLevel: 200, int: 154, skillLevel: 10, weaponMatk: 0, weaponLevel: 0, healPower: 0 }).healA).toBe(2100);
    // 355 / 5 = 71 exactly, the next step up.
    expect(calcHeal({ baseLevel: 200, int: 155, skillLevel: 10, weaponMatk: 0, weaponLevel: 0, healPower: 0 }).healA).toBe(2130);
  });

  it('Cura B is the weapon ATQM scaled by its level, not by the character', () => {
    // 200 ATQM on a level 4 weapon: 200 x 1,04 = 208.
    const heal = calcHeal({ baseLevel: 200, int: 150, skillLevel: 10, weaponMatk: 200, weaponLevel: 4, healPower: 0 });

    expect(heal.healB).toBe(208);
    expect(heal.baseHeal).toBe(2100 + 208);
  });

  it('"Efetividade de cura" scales the base, Cura B included', () => {
    const heal = calcHeal({ baseLevel: 200, int: 150, skillLevel: 10, weaponMatk: 200, weaponLevel: 4, healPower: 15 });

    // floor(2308 x 1,15) = floor(2654,2).
    expect(heal.withHealPower).toBe(2654);
    expect(heal.total).toBe(2654);
  });

  it('the target\'s "Cura recebida" multiplies last', () => {
    const heal = calcHeal({
      baseLevel: 200, int: 150, skillLevel: 10, weaponMatk: 0, weaponLevel: 0,
      healPower: 0, targetHealReceived: 30,
    });

    expect(heal.total).toBe(2730); // 2100 x 1,3
  });

  it('a level 1 heal on a level 1 character is the smallest reading', () => {
    const heal = calcHeal({ baseLevel: 1, int: 1, skillLevel: 1, weaponMatk: 0, weaponLevel: 0, healPower: 0 });

    expect(heal.total).toBe(0); // floor(2 / 5) = 0
  });
});


describe('C.Mais and the flat term', () => {
  const base = { baseLevel: 200, int: 150, skillLevel: 10, weaponMatk: 0, weaponLevel: 0 };

  it('C.Mais multiplies after "Efetividade de cura", as its own stage', () => {
    const heal = calcHeal({ ...base, healPower: 15, healPlus: 10 });

    expect(heal.withHealPower).toBe(2415); // 2100 x 1,15
    expect(heal.withHealPlus).toBe(2656); // floor(2415 x 1,10), not 2100 x 1,25 = 2625
    expect(heal.total).toBe(2656);
  });

  it('with no C.Mais the stage changes nothing', () => {
    const heal = calcHeal({ ...base, healPower: 15 });

    expect(heal.withHealPlus).toBe(heal.withHealPower);
  });

  it('a flat term is added after the skill percentage and before the target', () => {
    const heal = calcHeal({ ...base, healPower: 0, skillEffectiveness: 140, flatBonus: 500, targetHealReceived: 10 });

    expect(heal.withSkillEffectiveness).toBe(2940 + 500);
    expect(heal.total).toBe(3784); // floor(3440 x 1,10)
  });
});

describe("the five skills, against the client's own tables", () => {
  it('the catalog holds the four of the first version, plus Mediale Votum', () => {
    expect(HEAL_SKILLS.map((s) => s.name)).toEqual(['Heal', 'Highness Heal', 'Coluceo Heal', 'Dilectio Heal', 'Mediale Votum']);
    expect(HEAL_SKILLS.map((s) => s.id)).toEqual([28, 2051, 2043, 5280, 5269]);
  });

  /**
   * The same check `skill-delay.spec.ts` runs over every attack skill, for these four:
   * the engine's seconds must be the client's milliseconds. A diff here is the client
   * having retuned a heal, not a bug in the test.
   */
  it.each(HEAL_SKILLS.map((skill) => [skill.name, skill] as const))(
    "%s carries the client's cast and delay row",
    (_name, skill) => {
      const row = DELAYS[String(skill.id)];
      expect(row, `skill ${skill.id} missing from skill-delay.json`).toBeDefined();
      expect(skill.maxLevel).toBe(row.maxLevel);

      // Per level, because the catalog writes a moving timing as the level function
      // `calcSkillAspd` reads, the same idiom the attack skills use.
      const at = (value: any, level: number) => (typeof value === 'function' ? value(level) : value);

      for (const field of ['fct', 'vct', 'acd', 'cd'] as const) {
        for (let level = 1; level <= skill.maxLevel; level += 1) {
          const client = row[field];
          const expected = (Array.isArray(client) ? client[level - 1] : client) / 1000;
          expect(at(skill[field], level), `${skill.name} ${field} Nv ${level}`).toBe(expected);
        }
      }
    },
  );

  it('Curatio reproduces its published effectiveness column, 200 to 320%', () => {
    const curatio = findHealSkill('Highness Heal');

    expect([1, 2, 3, 4, 5].map((lv) => curatio.effectiveness(lv, 1))).toEqual([200, 230, 260, 290, 320]);
  });

  it('Curatio multiplies the base heal by that percentage', () => {
    const heal = calcHeal({
      baseLevel: 200, int: 150, skillLevel: 10, weaponMatk: 0, weaponLevel: 0,
      healPower: 0, skillEffectiveness: 320,
    });

    expect(heal.total).toBe(6720); // 2100 x 3,2
  });

  it('Sopro Divino adds 2,5% of the base per party member, and its level does not', () => {
    const sopro = findHealSkill('Coluceo Heal');

    expect(sopro.effectiveness(1, 2)).toBe(105);
    expect(sopro.effectiveness(1, 12)).toBe(130);
    // The level sets the area and the fixed cast, never the amount.
    expect(sopro.effectiveness(3, 12)).toBe(sopro.effectiveness(1, 12));
  });

  it('Sopro Divino cast alone is a plain Curar: a party of one is no party', () => {
    const sopro = findHealSkill('Coluceo Heal');

    expect(sopro.effectiveness(3, 1)).toBe(100);
    expect(sopro.effectiveness(3, 0)).toBe(100);
  });

  it('Sopro Divino counts a full party and no more', () => {
    expect(findHealSkill('Coluceo Heal').effectiveness(3, 40)).toBe(130);
  });

  it("Sopro Divino's fixed cast is the one per-level row, 1,0 / 0,5 / 0,0 s", () => {
    const { fct } = findHealSkill('Coluceo Heal');

    expect([1, 2, 3].map((lv) => (fct as (l: number) => number)(lv))).toEqual([1, 0.5, 0]);
  });

  it('Prece Divina reproduces its published column, +10 / +25 / +30 / +35 / +40%', () => {
    const prece = findHealSkill('Dilectio Heal');

    expect([1, 2, 3, 4, 5].map((lv) => prece.effectiveness(lv, 1))).toEqual([110, 125, 130, 135, 140]);
  });

  it('Prece Divina adds C.Mais times its own level on top', () => {
    const prece = findHealSkill('Dilectio Heal');

    expect(prece.flat(5, 30)).toBe(150);
    expect(prece.flat(2, 30)).toBe(60);
    expect(prece.flat(5, 0)).toBe(0);
  });

  it('only Curar is the base heal itself; the other three relay it', () => {
    expect(HEAL_SKILLS.filter((s) => s.isBaseHeal).map((s) => s.name)).toEqual(['Heal']);
  });

  it('only Sopro Divino reads the party size', () => {
    expect(HEAL_SKILLS.filter((s) => s.readsPartySize).map((s) => s.name)).toEqual(['Coluceo Heal']);
  });
});

describe('which classes get the panel', () => {
  it('is the ArchBishop line and nothing else', () => {
    for (const name of [ClassName.Acolyte, ClassName.HighPriest, ClassName.ArchBishop, ClassName.Cardinal]) {
      expect(hasHealingPanel(name), name).toBe(true);
    }
    // The Monk branch extends the same Acolyte in src/app/jobs and was not asked for.
    for (const name of [ClassName.Sura, ClassName.Inquisitor, ClassName.RuneKnight, ClassName.Cardinal_1]) {
      expect(hasHealingPanel(name), name).toBe(false);
    }
  });

  it('each class gets the heals it has reached: Curar, then Curatio and Sopro Divino, then the two Cardinal ones', () => {
    expect(healSkillsForClass(ClassName.Acolyte).map((s) => s.name)).toEqual(['Heal']);
    expect(healSkillsForClass(ClassName.HighPriest).map((s) => s.name)).toEqual(['Heal']);
    expect(healSkillsForClass(ClassName.ArchBishop).map((s) => s.name)).toEqual(['Heal', 'Highness Heal', 'Coluceo Heal']);
    expect(healSkillsForClass(ClassName.Cardinal).map((s) => s.name))
      .toEqual(['Heal', 'Highness Heal', 'Coluceo Heal', 'Dilectio Heal', 'Mediale Votum']);
  });

  it('no class outside the line can reach a healing skill', () => {
    expect(healSkillsForClass(ClassName.RuneKnight)).toEqual([]);
  });
});

/**
 * The geared reading, end to end through the real engine: the item's `healPower` has to
 * reach the heal, and the weapon's own ATQM has to be the only ATQM that does.
 */
describe('a geared ArchBishop', () => {
  const build = (model: Record<string, any>, items: Record<string, any>) => {
    const cls = new ArchBishop();
    const calc = makeCalculator(items, cls);
    learnHeal(cls);
    calc.loadItemFromModel({ ...createMainModel(), level: 200, int: 150, ...model })
      .prepareAllItemBonus().calcAllAtk().calcAllDefs();

    return calc;
  };
  const staff = { 1669: { ...db[1669], usableClass: ['all'] } };

  it('Cajado de Cinzas 1669: its 15% effectiveness and its 200 ATQM both land', () => {
    // 1669 is a level 4 Rod carrying "Efetividade de cura +15%", MATK +200 and INT +6.
    const cast = castOf(build({ weapon: 1669 }, staff));

    expect(cast.healPower).toBe(15);
    expect(cast.heal.healB).toBe(208); // 200 x 1,04
    // Cura A reads TOTAL INT, so the staff's own +6 is in it: floor((200 + 156) / 5) x 30.
    expect(cast.heal.healA).toBe(2130);
    expect(cast.heal.baseHeal).toBe(2130 + 208);
    expect(cast.heal.total).toBe(2688); // floor(2338 x 1,15)
  });

  it('Curatio on the same build: 320% of that same base', () => {
    const cast = castOf(build({ weapon: 1669 }, staff), 'Highness Heal');

    expect(cast.skillEffectiveness).toBe(320);
    expect(cast.heal.total).toBe(8601); // floor(2688 x 3,2)
  });

  it("Curatio is timed with the client's 3s recarga", () => {
    const cast = castOf(build({ weapon: 1669 }, staff), 'Highness Heal');

    expect(cast.frequency.cd).toBe(3);
    expect(cast.frequency.reducedCd).toBe(3);
  });

  it('Sopro Divino in a full party: 130% of that same base, on each member', () => {
    const cast = castOf(build({ weapon: 1669 }, staff), 'Coluceo Heal', { members: 12 });

    expect(cast.heal.total).toBe(3494); // floor(2688 x 1,3)
  });

  it("an ATQM line that is not the weapon's own stays out of Cura B", () => {
    // 2124 Escudo is a plain slotted shield; 4675 Carta Arcebispa Margaretha pays this
    // line 15% effectiveness. Neither adds weapon ATQM, so Cura B stays zero.
    const cast = castOf(build(
      { shield: 2124, shieldCard: 4675 },
      { 2124: db[2124], 4675: { ...db[4675], usableClass: ['all'] } },
    ));

    expect(cast.healPower).toBe(15);
    expect(cast.heal.healB).toBe(0); // no weapon equipped, so no Cura B at all
    // The card carries INT +10 of its own, which Cura A counts: floor((200 + 160) / 5) x 30.
    expect(cast.heal.healA).toBe(2160);
    expect(cast.heal.total).toBe(2484); // floor(2160 x 1,15)
  });

  it("the target's effectiveness is the panel's field, not the caster's own gear", () => {
    const items = { 2124: db[2124], 300100: db[300100] };
    // 300099/300100 Carta Papilia pay "Cura recebida", which is the TARGET's stat.
    const calc = build({ shield: 2124, shieldCard: 300100 }, items);

    expect(inputsOf(calc).equip['healReceived']).toBe(30);
    expect(castOf(calc).heal.total).toBe(2100); // the caster's own 30% does not touch what he casts
    expect(castOf(calc, 'Heal', { target: 30 }).heal.total).toBe(2730);
  });

  it('CRV is C.Mais: one point of it is one percent more, after the effectiveness', () => {
    const plain = castOf(build({ weapon: 1669 }, staff));
    const blessed = castOf(build({ weapon: 1669, crt: 20 }, staff));

    expect(blessed.healPlus - plain.healPlus).toBe(20);
    expect(blessed.heal.withHealPower).toBe(plain.heal.withHealPower);
    expect(blessed.heal.total).toBe(Math.floor(plain.heal.withHealPower * (1 + blessed.healPlus / 100)));
  });
});

describe('the heal panel changes no damage number', () => {
  const items = { 1669: { ...db[1669], usableClass: ['all'] } };
  const damageOf = (extra: Record<string, any>, readHeal = false) => {
    const cls = new ArchBishop();
    const calc = makeCalculator(items, cls);
    learnHeal(cls);
    calc.setHpSpTable(JSON.parse(readFileSync('src/assets/demo/data/hp_sp_table.json', 'utf8')))
      .setMonster(JSON.parse(readFileSync('src/assets/demo/data/monster.json', 'utf8'))[1038]);
    calc.loadItemFromModel({ ...createMainModel(), level: 200, int: 150, weapon: 1669, ...extra })
      .prepareAllItemBonus().calcAllAtk().calcAllDefs()
      .calculateHpSp({ isUseHpL: false }).calculateAllDamages('');
    if (readHeal) castOf(calc, 'Highness Heal');

    return calc.getTotalSummary().dmg;
  };

  it('taking the heal snapshot leaves the damage pipeline untouched', () => {
    expect(damageOf({}, true)).toEqual(damageOf({}));
  });

  it("the build's heal rotation is outside the damage pipeline too", () => {
    expect(damageOf({ healRotation: ['Highness Heal==5', 'Coluceo Heal==3'], healRotationStacks: [0, 12], healTargetReceived: 30 }))
      .toEqual(damageOf({}));
  });

  it('"Efetividade de cura" is still outside every damage key', () => {
    // The guarantee healing-stats.spec.ts made when the key was display-only has to
    // survive the panel: the heal reads it, the damage side still never does.
    const model = { ...createMainModel(), level: 200, weapon: 1201 };
    const bare: any = equipStatusOf(makeCalculator({ 1201: db[1201] }), model);
    const healed: any = equipStatusOf(
      makeCalculator({ 1201: db[1201], 1669: { ...db[1669], usableClass: ['all'] } }),
      { ...model, weapon: 1669 },
    );

    expect(healed.healPower).toBe(15);
    for (const key of ['atkPercent', 'matkPercent', 'melee', 'range', 'criDmg', 'flatDmg']) {
      expect(healed[key] || 0, key).toBe(bare[key] || 0);
    }
  });
});

describe('where "Efetividade de cura" comes from', () => {
  /**
   * Both skill-sourced lines come from the class's own learned/active state, which the
   * Habilidades panel fills positionally — `passiveSkillIds[i]` is the level of
   * `passiveSkills[i]`. Built here the same way the session builds it.
   */
  const withSkills = (opts: { passive?: Record<string, number>; active?: Record<string, number>; items?: Record<string, any>; model?: Record<string, any> } = {}) => {
    const job = new ArchBishop();
    for (const [kind, wanted] of [['passive', opts.passive], ['active', opts.active]] as const) {
      const list = kind === 'passive' ? job.passiveSkills : job.activeSkills;
      for (const name of Object.keys(wanted ?? {})) {
        expect(list.some((skill: any) => skill.name === name), `${name} is in the class's ${kind} list`).toBe(true);
      }
    }

    // After makeCalculator, never before: that harness resets whatever class it is
    // handed to "nothing learned", which is right for an item spec and wrong here.
    const calc = makeCalculator(opts.items ?? {}, job);
    job.setLearnSkills({
      activeSkillIds: job.activeSkills.map((skill: any) => opts.active?.[skill.name] ?? 0),
      passiveSkillIds: job.passiveSkills.map((skill: any) => (skill.name === 'Heal' ? 10 : opts.passive?.[skill.name] ?? 0)),
    }).getSkillBonusAndName();
    calc.loadItemFromModel({ ...createMainModel(), level: 200, int: 150, ...opts.model })
      .prepareAllItemBonus().calcAllAtk().calcAllDefs();

    return castOf(calc);
  };

  it('with nothing learned and nothing worn it is zero, from the equipment line alone', () => {
    const cast = withSkills();

    expect(cast.healPower).toBe(0);
    expect(cast.healPowerSources).toEqual([{ key: 'equipment', value: 0 }]);
  });

  it('Meditatio adds 2% a level, the column the client description omits', () => {
    expect(withSkills({ passive: { Meditation: 10 } }).healPower).toBe(20);
    expect(withSkills({ passive: { Meditation: 4 } }).healPower).toBe(8);
    expect(withSkills({ passive: { Meditation: 10 } }).healPowerSources)
      .toContainEqual({ key: 'Meditation', level: 10, value: 20 });
  });

  it('Offertorium adds 30% a level, its own published table', () => {
    expect(withSkills({ active: { Offertorium: 5 } }).healPower).toBe(150);
    expect(withSkills({ active: { Offertorium: 5 } }).healPowerSources)
      .toContainEqual({ key: 'Offertorium', level: 5, value: 150 });
  });

  it('the lines add up rather than multiplying', () => {
    // Meditatio 10 (+20%) with a 15% staff is 135% of the base, not 1,2 x 1,15.
    const cast = withSkills({
      passive: { Meditation: 10 }, items: { 1669: { ...db[1669], usableClass: ['all'] } }, model: { weapon: 1669 },
    });

    expect(cast.healPower).toBe(35);
    expect(cast.heal.withHealPower).toBe(Math.floor(cast.heal.baseHeal * 1.35));
  });
});

/**
 * Which Curar level a cast is built on. Curar's own step carries its level, like every
 * step of Batalha's rotation. What still comes from the build is the level a *relay*
 * reads: Curatio, Sopro Divino and Prece Divina each cast Curar at
 * `pc_checkskill(sd, AL_HEAL)` — the `Heal` passive every Acolyte-line class already
 * carries, which travels in a share link and a saved sim.
 */
describe('the Curar level a cast is built on', () => {
  const calcAt = (healLevel: number, model: Record<string, any> = {}) => {
    const cls = new ArchBishop();
    const calc = makeCalculator({}, cls);
    learnHeal(cls, healLevel);
    calc.loadItemFromModel({ ...createMainModel(), level: 200, int: 150, ...model })
      .prepareAllItemBonus().calcAllAtk().calcAllDefs();

    return calc;
  };

  it("for Curar itself it is the step's own level, whatever the build learned", () => {
    expect(inputsOf(calcAt(0)).healLevel).toBe(0);
    // Nothing learned, and the cast still heals: the level the step was added at is its own.
    expect(castOf(calcAt(0), 'Heal', { level: 10 }).heal.total)
      .toBe(castOf(calcAt(10), 'Heal', { level: 10 }).heal.total);
    // And it follows that level: the factor is 3 a level, so Nv 5 is half of Nv 10.
    expect(castOf(calcAt(10), 'Heal', { level: 5 }).heal.total * 2)
      .toBe(castOf(calcAt(10), 'Heal', { level: 10 }).heal.total);
  });

  it("for a relay it is the build, at any of the relay's own levels", () => {
    expect(inputsOf(calcAt(5)).healLevel).toBe(5);

    const atFive = castOf(calcAt(5), 'Highness Heal', { level: 5 });
    const atTen = castOf(calcAt(10), 'Highness Heal', { level: 5 });

    expect(atFive.heal.baseHeal * 2).toBe(atTen.heal.baseHeal);
  });

  it('so a relay has nothing to relay while Curar is unlearned', () => {
    expect(castOf(calcAt(0), 'Highness Heal').heal.total).toBe(0);
  });

  it("not even Prece Divina's flat term, which rides on a cast of Curar", () => {
    const cast = castOf(calcAt(0, { crt: 50 }), 'Dilectio Heal');

    expect(cast.healPlus).toBeGreaterThanOrEqual(50);
    expect(cast.heal.total).toBe(0);
  });

  it('and each solve reports the level it was built on', () => {
    expect(castOf(calcAt(5), 'Heal', { level: 8 }).baseHealLevel).toBe(8);
    expect(castOf(calcAt(5), 'Highness Heal', { level: 2 }).baseHealLevel).toBe(5);
  });
});

/**
 * Mediale Votum — the one step that blesses a target instead of casting Curar.
 *
 * Its amount is the client's own pair of columns and nothing off the caster's sheet:
 * "2% do HP máx." to "10% do HP máx.", 40 to 120 seconds, one pulse every 2 seconds, all
 * three in the pt-BR, Spanish and English descriptions alike. bROWiki's article adds which
 * percentages still reach it — "O valor curado é afetado pela Efetividade de cura e
 * C.Mais" — and those are the two stages every heal here runs through.
 *
 * rAthena reads the same table as a `+2% x Nv.` bonus on a Curar-shaped heal, under its
 * own question mark; see the note on `calcPulseHeal` for why the client's text wins.
 */
describe('Mediale Votum, the blessing that pulses', () => {
  const skill = findHealSkill('Mediale Votum');
  const levels = [1, 2, 3, 4, 5];
  const target = { targetMaxHp: 1_000_000 };

  // `calculateHpSp` is what fills the snapshot's own HP máx., and it is in the engine's
  // real chain (`CalculatorController.solveSkill`) for the same reason it is here: without
  // it the fallback target would be a character with no HP.
  const calcOf = (model: Record<string, any> = {}, healLevel = 10) => {
    const cls = new Cardinal();
    const calc = makeCalculator({}, cls);
    learnHeal(cls, healLevel);
    calc.setHpSpTable(JSON.parse(readFileSync('src/assets/demo/data/hp_sp_table.json', 'utf8')));
    calc.loadItemFromModel({ ...createMainModel(), level: 200, int: 150, ...model })
      .prepareAllItemBonus().calcAllAtk().calcAllDefs()
      .calculateHpSp({ isUseHpL: false });

    return calc;
  };

  it("reproduces the client's two published columns, and its 2-second beat", () => {
    expect(levels.map((level) => skill.pulse.percentOfMaxHp(level))).toEqual([2, 4, 6, 8, 10]);
    expect(levels.map((level) => skill.pulse.durationSeconds(level))).toEqual([40, 60, 80, 100, 120]);
    expect(skill.pulse.everySeconds).toBe(2);
  });

  it('is the only skill of the catalog that heals in pulses', () => {
    expect(HEAL_SKILLS.filter((s) => s.pulse).map((s) => s.name)).toEqual(['Mediale Votum']);
  });

  it("one pulse is its share of the target's HP máx., and a use is every pulse of it", () => {
    const cast = castOf(calcOf(), 'Mediale Votum', target);

    expect(cast.pulse.perPulse).toBe(100_000); // 10% of the target's 1.000.000
    expect(cast.pulse.pulses).toBe(60); // 120s at one pulse every 2s
    expect(cast.total).toBe(6_000_000);
  });

  it('a lower level gives a smaller share over fewer pulses', () => {
    const cast = castOf(calcOf(), 'Mediale Votum', { ...target, level: 1 });

    expect(cast.pulse.perPulse).toBe(20_000); // 2%
    expect(cast.pulse.pulses).toBe(20); // 40s
    expect(cast.total).toBe(400_000);
  });

  it('"Efetividade de cura" and C.Mais scale a pulse, each its own stage', () => {
    const heal = calcPulseHeal({ targetMaxHp: 1_000_000, percentOfMaxHp: 10, healPower: 15, healPlus: 10 });

    expect(heal.baseHeal).toBe(100_000);
    expect(heal.withHealPower).toBe(115_000);
    expect(heal.withHealPlus).toBe(126_500); // not 100.000 x 1,25
    expect(heal.total).toBe(126_500);
  });

  it("the target's \"Cura recebida\" multiplies a pulse as well", () => {
    expect(calcPulseHeal({ targetMaxHp: 1_000_000, percentOfMaxHp: 2, healPower: 0, targetHealReceived: 30 }).total)
      .toBe(26_000); // 20.000 x 1,3
  });

  it('the share of HP máx. truncates, the way every stage of a heal does', () => {
    // floor(333 x 0,02) = 6, not 6,66.
    expect(calcPulseHeal({ targetMaxHp: 333, percentOfMaxHp: 2, healPower: 0 }).baseHeal).toBe(6);
  });

  it('nothing of the caster\'s own sheet reaches it: level and INT change no pulse', () => {
    expect(castOf(calcOf({ level: 100, int: 1 }), 'Mediale Votum', target).total)
      .toBe(castOf(calcOf(), 'Mediale Votum', target).total);
  });

  it('reads no Curar level, so it still heals with Curar unlearned', () => {
    const cast = castOf(calcOf({}, 0), 'Mediale Votum', target);

    expect(cast.baseHealLevel).toBe(0);
    expect(cast.total).toBe(6_000_000);
  });

  it("with no HP máx. typed in it falls back to the caster's own, which is healing yourself", () => {
    const calc = calcOf();
    const own = inputsOf(calc).maxHp;

    expect(own).toBeGreaterThan(0);
    expect(castOf(calc, 'Mediale Votum').pulse.targetMaxHp).toBe(own);
  });
});
