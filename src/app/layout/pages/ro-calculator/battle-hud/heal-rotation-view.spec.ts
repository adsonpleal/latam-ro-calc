import { ClassName } from 'src/app/jobs/_class-name';
import { createMainModel } from 'src/app/utils';
import { normalizeSavedModel } from 'src/app/core/saved-model';
import { decodeBuild, encodeBuild } from 'src/app/core/share-codec';
import {
  HealInputs, HealRotationLabels, buildHealRotationView, healPlusOf, partySizeOf, readHealRotation,
} from './heal-rotation-view';

/**
 * The heal rotation the Cura panel cycles through — card c3W2qySdAGV69qMOyM5w.
 *
 * The single casts are `src/app/core/healing.spec.ts`. This is what is built on them:
 * which steps a class may keep, the rows the shared rotation list draws, and the cycle
 * Batalha's own scheduler lays them on.
 *
 * The caster below is synthetic on purpose. 265 DEX with no INT is exactly the 530 points
 * that zero a variable cast, so every timing in this file is the client's own row with
 * nothing reduced, and the expected seconds can be read straight off the skill table.
 */
const inputs = (over: Partial<HealInputs> = {}): HealInputs => ({
  baseLevel: 200,
  int: 150,
  crt: 0,
  healLevel: 10,
  // The caster's own HP máx., which is the target a blessing falls back to.
  maxHp: 500_000,
  meditatio: 0,
  offertorium: 0,
  weaponMatk: 0,
  weaponLevel: 0,
  equip: { acd: 0, vct: 0, fct: 0, fctPercent: 0, healPower: 0 },
  status: { totalDex: 265, totalInt: 0 },
  hitPerSecs: 0,
  ...over,
});

const labels: HealRotationLabels = {
  level: (level) => `Nv${level}`,
  heal: 'Cura',
  areaHeal: 'Cura em área',
  ofHeal: (level) => `de Curar Nv${level}`,
  maxHpShare: (percent) => `${percent}% do HP máx.`,
  pulses: (count) => `${count} pulsos`,
  group: 'Grupo',
};

const view = (rotation: string[], opts: {
  stacks?: number[]; className?: ClassName; target?: number; targetMaxHp?: number; from?: Partial<HealInputs>;
} = {}) =>
  buildHealRotationView({
    inputs: inputs(opts.from),
    className: opts.className ?? ClassName.Cardinal,
    rotation,
    stacks: opts.stacks ?? [],
    target: { healReceived: opts.target ?? 0, maxHp: opts.targetMaxHp ?? 0 },
    labels,
  });

describe('which steps a class keeps', () => {
  it('an ArchBishop keeps the three heals it has, and drops Prece Divina', () => {
    const read = readHealRotation(ClassName.ArchBishop, ['Heal==10', 'Dilectio Heal==5', 'Highness Heal==5', 'Coluceo Heal==3'], [0, 0, 0, 4]);

    expect(read.rotation).toEqual(['Heal==10', 'Highness Heal==5', 'Coluceo Heal==3']);
    // The party size follows its own step through the drop, rather than shifting onto another.
    expect(read.stacks).toEqual([0, 0, 4]);
  });

  it('a Cardinal keeps all four', () => {
    expect(readHealRotation(ClassName.Cardinal, ['Dilectio Heal==5', 'Heal==10'], []).rotation).toEqual(['Dilectio Heal==5', 'Heal==10']);
  });

  it('an Acolyte keeps Curar alone', () => {
    expect(readHealRotation(ClassName.Acolyte, ['Highness Heal==5', 'Heal==10'], []).rotation).toEqual(['Heal==10']);
  });

  it('a class outside the line keeps nothing', () => {
    expect(readHealRotation(ClassName.RuneKnight, ['Heal==10'], []).rotation).toEqual([]);
  });

  it('an attack skill, a malformed entry and a non-list are all dropped', () => {
    expect(readHealRotation(ClassName.Cardinal, ['Adoramus==10', 42, null, 'Highness Heal==3'] as any, []).rotation).toEqual(['Highness Heal==3']);
    expect(readHealRotation(ClassName.Cardinal, 'Heal==10' as any, []).rotation).toEqual([]);
  });

  it('a level outside the published table is brought back into it', () => {
    expect(readHealRotation(ClassName.Cardinal, ['Highness Heal==9', 'Coluceo Heal==0'], []).rotation)
      .toEqual(['Highness Heal==5', 'Coluceo Heal==3']);
  });

  it('only Sopro Divino carries a party size, from 1 to a full party', () => {
    expect(readHealRotation(ClassName.Cardinal, ['Coluceo Heal==3', 'Coluceo Heal==3', 'Coluceo Heal==3', 'Highness Heal==5'], [0, 7, 99, 6]).stacks)
      .toEqual([1, 7, 12, 0]);
    expect([undefined, null, 'x', -3, 0, 1, 12, 13].map(partySizeOf)).toEqual([1, 1, 1, 1, 1, 1, 12, 12]);
  });
});

describe('an empty rotation', () => {
  const empty = view([]);

  it('is the state the panel opens in: no rows, no cycle, nothing per second', () => {
    expect(empty.entries).toEqual([]);
    expect(empty.cycle.damagePerCycle).toBe(0);
    expect(empty.cycle.sustainedDps).toBe(0);
  });

  it('is what a build that never opened the panel holds', () => {
    const model = createMainModel();

    expect(model.healRotation).toEqual([]);
    expect(view(model.healRotation, { stacks: model.healRotationStacks }).entries).toEqual([]);
  });
});

describe('one step', () => {
  it('Curatio: 320% of the Curar amount, once every 3 s of recarga', () => {
    const { entries, cycle } = view(['Highness Heal==5']);

    expect(entries[0].damage).toBe(6720); // floor((200 + 150) / 5) x 30 x 3,2
    expect(cycle.damagePerCycle).toBe(6720);
    expect(cycle.cycleDuration).toBeCloseTo(3, 5);
    expect(cycle.sustainedDps).toBeCloseTo(2240, 5);
  });

  it('Curar: its own amount, every half second of pós-conjuração', () => {
    const { entries, cycle } = view(['Heal==10']);

    expect(entries[0].damage).toBe(2100);
    expect(cycle.cycleDuration).toBeCloseTo(0.5, 5);
    expect(cycle.sustainedDps).toBeCloseTo(4200, 5);
  });

  it('a single step never reads as stalled: the wait is simply its own cycle', () => {
    expect(view(['Highness Heal==5']).entries[0].stalled).toBe(false);
  });

  it('Vel.Atq floors the gap between two actions', () => {
    // Curar's half second is shorter than one action at 1 hit per second.
    expect(view(['Heal==10'], { from: { hitPerSecs: 1 } }).cycle.cycleDuration).toBeCloseTo(1, 5);
    expect(view(['Heal==10'], { from: { hitPerSecs: 1 } }).aspdPeriod).toBe(1);
  });
});

describe('a rotation of several steps', () => {
  const combo = view(['Heal==10', 'Highness Heal==5']);

  it('sums the heals of one pass', () => {
    expect(combo.entries.map((entry) => entry.damage)).toEqual([2100, 6720]);
    expect(combo.cycle.damagePerCycle).toBe(8820);
  });

  it('is held to the slowest recarga in it', () => {
    // Curar 0,5 s + Curatio 1 s is 1,5 s of actions, but Curatio comes back every 3 s.
    expect(combo.cycle.firstCycleDuration).toBeCloseTo(1.5, 5);
    expect(combo.cycle.cycleDuration).toBeCloseTo(3, 5);
    expect(combo.cycle.sustainedDps).toBeCloseTo(8820 / 3, 5);
  });

  it('the first cycle, with every recarga at zero, heals faster than the ones after', () => {
    expect(combo.cycle.firstCycleDps).toBeCloseTo(8820 / 1.5, 5);
    expect(combo.cycle.firstCycleDps).toBeGreaterThan(combo.cycle.sustainedDps);
  });

  it('marks the step that waits for its recarga', () => {
    expect(combo.entries.map((entry) => !!entry.stalled)).toEqual([false, true]);
  });

  it("splits the cycle's heal between the steps, to a whole 100%", () => {
    const shares = combo.entries.map((entry) => entry.contributionPercent);

    expect(shares.reduce((sum, share) => sum + share, 0)).toBeCloseTo(100, 5);
    expect(shares[1]).toBeGreaterThan(shares[0]);
  });

  it('numbers a repeated step, as the list does for a repeated attack', () => {
    expect(view(['Heal==10', 'Highness Heal==5', 'Heal==10']).entries.map((entry) => entry.occurrence)).toEqual([0, 0, 1]);
  });

  it('heals the same whatever the order, since no step changes another', () => {
    expect(view(['Highness Heal==5', 'Heal==10']).cycle.damagePerCycle).toBe(combo.cycle.damagePerCycle);
  });
});

describe('the rows the list draws', () => {
  it('Curar offers its ten levels like any other step, and is cast at the one picked', () => {
    // The build learned Nv 7 and the step says Nv 3: the step wins, as it does in Batalha.
    const [row] = view(['Heal==3'], { from: { healLevel: 7 } }).entries;

    expect(row.levelList.map((option) => option.value))
      .toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((level) => `Heal==${level}`));
    expect(row.levelLabel).toBe('Nv3');
    // Its own cast is the base heal, so there is no other Curar for the line to name.
    expect(row.healLine).toEqual(['Cura', '×1,00']);
    expect(row.damage).toBe(630); // floor(350 / 5) x 3 x 3
  });

  it('a relay offers its own levels and says whose amount it scales', () => {
    const [row] = view(['Highness Heal==2']).entries;

    expect(row.levelList.map((option) => option.value)).toEqual([1, 2, 3, 4, 5].map((level) => `Highness Heal==${level}`));
    expect(row.levelLabel).toBe('Nv2');
    expect(row.healLine).toEqual(['Cura', '×2,30', 'de Curar Nv10']);
  });

  it('Sopro Divino carries the party counter, and its multiplier keeps three decimals', () => {
    const [row] = view(['Coluceo Heal==3'], { stacks: [5] }).entries;

    expect(row.stackLabel).toBe('Grupo');
    expect(row.stackOptions.map((option) => option.value)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(row.stackCount).toBe(5);
    expect(row.healLine).toEqual(['Cura em área', '×1,125', 'de Curar Nv10']);
    expect(row.damage).toBe(2362); // floor(2100 x 1,125)
  });

  it('the same step at two party sizes is two different heals', () => {
    const rows = view(['Coluceo Heal==3', 'Coluceo Heal==3'], { stacks: [1, 12] }).entries;

    expect(rows.map((row) => row.damage)).toEqual([2100, 2730]);
  });

  it('Prece Divina is an area heal with its own levels and no party counter', () => {
    const [row] = view(['Dilectio Heal==5'], { from: { crt: 30 } }).entries;

    expect(row.stackOptions).toEqual([]);
    expect(row.healLine).toEqual(['Cura em área', '×1,40', 'de Curar Nv10']);
    // 2100 x 1,30 = 2730, x 1,40 = 3822, plus 30 x 5.
    expect(row.damage).toBe(3972);
  });

  it('every row is shaped for the timeline: a cast and a wait, no auto-cast, no crit', () => {
    for (const row of view(['Heal==10', 'Highness Heal==5', 'Coluceo Heal==3', 'Dilectio Heal==5']).entries) {
      expect(row.summary.calcSkill.castPeriod, row.value).toBeGreaterThanOrEqual(0);
      expect(row.autoCasts, row.value).toEqual([]);
      expect(row.canCrit, row.value).toBe(false);
      expect(row.isBasic, row.value).toBe(false);
    }
  });
});

describe('while Curar is unlearned in Habilidades', () => {
  const unlearned = view(['Heal==10', 'Highness Heal==5', 'Dilectio Heal==5'], { from: { healLevel: 0, crt: 40 } });

  it("the Curar step heals all the same: its level is the step's, not the build's", () => {
    expect(unlearned.entries[0].damage).toBe(2940); // floor(2100 x 1,40)
  });

  it('a relay has no Curar to relay, and its line names the level it read', () => {
    for (const row of unlearned.entries.slice(1)) {
      expect(row.healLine.at(-1), row.value).toBe('de Curar Nv0');
      expect(row.damage, row.value).toBe(0);
    }
  });

  it('and no row asks for anything: every step prints its own figure', () => {
    for (const row of unlearned.entries) {
      expect(row.requireTxt, row.value).toBe('');
      expect(row.showsDamage, row.value).toBe(true);
    }
  });
});

describe("the target's Cura recebida", () => {
  it('scales every step, last', () => {
    expect(view(['Heal==10', 'Highness Heal==5'], { target: 30 }).entries.map((entry) => entry.damage)).toEqual([2730, 8736]);
  });

  it('is the panel field and not the equipment of the caster', () => {
    const geared = view(['Heal==10'], { from: { equip: { acd: 0, vct: 0, fct: 0, fctPercent: 0, healPower: 0, healReceived: 30 } } });

    expect(geared.entries[0].damage).toBe(2100);
  });
});

/**
 * Mediale Votum is the one step that is not a cast of Curar, and the row has to read as
 * one anyway: the same tile, the same level dropdown, a figure in the same place. What it
 * says instead of a percentage of a Curar is the share of HP it pulses and how many times.
 */
describe('the blessing among the steps', () => {
  const target = { targetMaxHp: 1_000_000 };

  it("Mediale Votum: a share of the target's HP máx., as many times as it lasts", () => {
    const { entries, cycle } = view(['Mediale Votum==5'], target);
    const [row] = entries;

    expect(row.healLine).toEqual(['Cura em área', '10% do HP máx.', '60 pulsos']);
    expect(row.damage).toBe(6_000_000); // 100.000 a pulse, 60 of them over 120s
    expect(cycle.damagePerCycle).toBe(6_000_000);
  });

  it('its own level moves both columns, and the row prints both', () => {
    const [row] = view(['Mediale Votum==1'], target).entries;

    expect(row.healLine).toEqual(['Cura em área', '2% do HP máx.', '20 pulsos']);
    expect(row.damage).toBe(400_000); // 20.000 a pulse over 40s
  });

  it('offers its five levels like any other step', () => {
    expect(view(['Mediale Votum==5'], target).entries[0].levelList.map((option) => option.value))
      .toEqual([1, 2, 3, 4, 5].map((level) => `Mediale Votum==${level}`));
    expect(view(['Mediale Votum==5'], target).entries[0].levelLabel).toBe('Nv5');
  });

  it("with no HP máx. typed in it heals this character's own", () => {
    // The caster of this file has 500.000 of HP máx., so half of the reading above.
    expect(view(['Mediale Votum==5']).entries[0].damage).toBe(3_000_000);
  });

  it('names no Curar level, because there is no Curar under it', () => {
    const [row] = view(['Mediale Votum==5'], { ...target, from: { healLevel: 0 } }).entries;

    expect(row.healLine.some((part) => part.includes('Curar'))).toBe(false);
    expect(row.damage).toBe(6_000_000); // and an unlearned Curar costs it nothing
  });

  it("is laid on the timeline by its own recarga, like any step that has one", () => {
    // 1,5s of conjuração fixa, a variável the caster's DEX zeroes, and 60s of recarga.
    expect(view(['Mediale Votum==5'], target).cycle.cycleDuration).toBeCloseTo(61.5, 5);
  });

  it('is a Cardinal skill, so an ArchBishop keeps no step of it', () => {
    expect(readHealRotation(ClassName.ArchBishop, ['Mediale Votum==5', 'Heal==10'], []).rotation).toEqual(['Heal==10']);
  });
});

describe('C.Mais', () => {
  it('is CRV plus the equipment lines', () => {
    expect(healPlusOf(inputs({ crt: 25, equip: { hplus: 7 } }))).toBe(32);
    expect(healPlusOf(inputs())).toBe(0);
  });
});

/**
 * The rotation is part of the build: six fields beside the attack rotation's, restored
 * by the same loader, so it rides in a saved build and in a share link.
 */
describe('the rotation travels with the build', () => {
  /** Every field the Cura panel stores — none of which a build outside the line carries. */
  const HEAL_MODEL_KEYS = [
    'healRotation', 'healRotationStacks', 'healRotationTabs', 'healRotationTab',
    'healTargetReceived', 'healTargetMaxHp',
  ];

  const stored = () => ({
    ...createMainModel(),
    healRotation: ['Highness Heal==5', 'Coluceo Heal==3'],
    healRotationStacks: [0, 8],
    healRotationTabs: [
      { rotation: ['Highness Heal==5', 'Coluceo Heal==3'], stacks: [0, 8] },
      { rotation: ['Heal==10'], stacks: [0] },
    ],
    healRotationTab: 0,
    healTargetReceived: 25,
    healTargetMaxHp: 1_200_000,
  });

  it('a saved build gives it back as stored', () => {
    const loaded: any = normalizeSavedModel(JSON.parse(JSON.stringify(stored())));

    expect(loaded.healRotation).toEqual(['Highness Heal==5', 'Coluceo Heal==3']);
    expect(loaded.healRotationStacks).toEqual([0, 8]);
    expect(loaded.healRotationTabs).toHaveLength(2);
    expect(loaded.healRotationTabs[1].rotation).toEqual(['Heal==10']);
    expect(loaded.healTargetReceived).toBe(25);
  });

  it('a build saved before the panel existed loads with an empty one', () => {
    const old: any = JSON.parse(JSON.stringify(createMainModel()));
    for (const key of HEAL_MODEL_KEYS) delete old[key];
    const loaded: any = normalizeSavedModel(old);

    expect(loaded.healRotation).toEqual([]);
    expect(loaded.healTargetReceived).toBe(0);
    // Zero, which the panel reads as "this character's own HP máx.".
    expect(loaded.healTargetMaxHp).toBe(0);
  });

  it('a target percentage out of range is brought back into it', () => {
    expect((normalizeSavedModel({ ...stored(), healTargetReceived: 5000 } as any) as any).healTargetReceived).toBe(1000);
    expect((normalizeSavedModel({ ...stored(), healTargetReceived: -4 } as any) as any).healTargetReceived).toBe(0);
    expect((normalizeSavedModel({ ...stored(), healTargetReceived: 'x' } as any) as any).healTargetReceived).toBe(0);
  });

  it("a target HP máx. out of range is brought back into it too", () => {
    const hp = (value: unknown) => (normalizeSavedModel({ ...stored(), healTargetMaxHp: value } as any) as any).healTargetMaxHp;

    expect(hp(99_000_000)).toBe(10_000_000);
    expect(hp(-4)).toBe(0);
    expect(hp('x')).toBe(0);
    expect(hp(1_234_567)).toBe(1_234_567);
  });

  it('a share link carries it, tabs and target included', () => {
    const shared: any = decodeBuild(encodeBuild(stored()));

    expect(shared.healRotation).toEqual(['Highness Heal==5', 'Coluceo Heal==3']);
    expect(shared.healRotationStacks).toEqual([0, 8]);
    expect(shared.healRotationTabs).toEqual(stored().healRotationTabs);
    expect(shared.healTargetReceived).toBe(25);
    expect(shared.healTargetMaxHp).toBe(1_200_000);
  });

  it('a build with no heal rotation pays nothing for it in the link', () => {
    const before = { ...(createMainModel() as any) };
    for (const key of HEAL_MODEL_KEYS) delete before[key];

    expect(encodeBuild(createMainModel())).toBe(encodeBuild(before));
    for (const key of HEAL_MODEL_KEYS) {
      expect(decodeBuild(encodeBuild(createMainModel())), key).not.toHaveProperty(key);
    }
  });

  it('the attack rotation is untouched by it', () => {
    const loaded: any = normalizeSavedModel({ ...stored(), rotation: ['Adoramus==10'] } as any);

    expect(loaded.rotation).toEqual(['Adoramus==10']);
  });
});

describe('a class whose skill tree limits its healing', () => {
  const learned: Record<string, number> = { Heal: 4 };
  const levelCap = (name: string) => learned[name] ?? 0;

  it('lowers a step to the level learned and drops the skills never learned', () => {
    expect(readHealRotation(ClassName.ArchBishop, ['Heal==10', 'Highness Heal==5'], [], levelCap).rotation).toEqual(['Heal==4']);
  });
});
