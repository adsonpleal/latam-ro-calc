import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CalculatorController } from 'src/app/core/calculator-controller';
import { makeCalculator } from 'src/app/core/__tests__/make-calculator';
import { FACA_3, ITEM_DB } from 'src/app/core/__tests__/worn-bonus';
import { createMainModel } from 'src/app/utils';
import { Biolo } from './Biolo';
import { BioloMonster, genBioloMonsterSkillList, isBioloWoodenFairy, isBioloWoodenWarrior } from './summons';

/**
 * Cultivar Árvore Infernal (BO_HELLTREE, skill 5348) — tracker card nw4ia30d37M0ki0aKbem,
 * "Adicionar buff da Arvore Infernal para cientista, aumenta uns 30% do dano final".
 *
 * The plant is live on LATAM, not one of the kRO 285/65 previews: `BO_HELLTREE = 5348` is
 * in the client's own `skillinfoz/skillid.lub`, and `skilldescript.lub` — the file the
 * whole `skill-meta.generated.ts` catalog is read from — carries its pt-BR block with
 * prerequisites (Cultivar Fada 3, Cultivar Bárbaro 3), AP cost and level table. The
 * preview ids are in neither file.
 *
 * The two magnitudes it grants, and where they come from, are on `SUMMON_BONUS` in
 * `summons/Biolo-summon.ts`. What matters here is their shape: they are two *separate*
 * stages, ranged physical and physical-against-two-races, and neither is a bonus on the
 * final damage. So the rows below measure the ranged half on a target of neither race, the
 * melee skill that the ranged half does not reach, and the race half as a gap that only
 * opens against Amorfo and Planta. Those three are what rule out the card's reading of
 * "+30% do dano final", which no assertion states on its own.
 */

const monsters = JSON.parse(readFileSync('src/assets/demo/data/monster.json', 'utf8'));

/** Training Dummy (Neutral Lv1): no DEF, no MDEF, no resistance — and Formless. */
const DUMMY_AMORFO = monsters['21077'];
/** The same dummy as a Brute, so the race half of the buff cannot reach it. */
const DUMMY_BRUTO = { ...DUMMY_AMORFO, stats: { ...DUMMY_AMORFO.stats, raceName: 'Brute' } };

const HELL_TREE = 3;
const BARBARO = 2;
const FADA = 1;

/** A Cientista whose Invocação dropdown is on `summon` (0 = nothing summoned). */
function biolo(summon: number) {
  const cls: any = new Biolo();
  const activeIds = cls.activeSkills.map((a: { name: string }) => (a.name === '_Biolo_Monster_List' ? summon : 0));

  return {
    cls,
    ...cls.setLearnSkills({ activeSkillIds: activeIds, passiveSkillIds: cls.passiveSkills.map(() => 0) })
      .getSkillBonusAndName(),
  };
}

/** Top packet of `skill` on `monster`, with `summon` out, and the sheet it was solved on. */
function solve(skill: string, summon: number, monster: any) {
  const { cls, equipAtks, masteryAtks, activeSkillNames, learnedSkillMap } = biolo(summon);

  const model: any = createMainModel();
  model.level = 250;
  model.jobLevel = 50;
  model.str = 100;
  model.pow = 50;
  model.weapon = FACA_3;
  model.selectedAtkSkill = skill;

  // Not makeCalculator(items, cls): its second argument re-learns the class with no active
  // skills, which would put the summon back to 0 behind the bonus this spec is reading.
  const calc: any = makeCalculator({ [FACA_3]: { ...ITEM_DB[FACA_3], itemTypeId: 1, itemSubTypeId: 256 } })
    .setClass(cls);
  calc.loadItemFromModel(model);
  new CalculatorController().runChain(calc, {
    monster, equipAtks, masteryAtks, buffEquips: {}, buffMasterys: {}, consumeData: [],
    aspdPotion: undefined, extraOptionScripts: [], activeSkillNames, learnedSkillMap,
    selectedAtkSkill: skill, selectedChances: [], usedHpL: false,
  } as any);

  return { damage: calc.damageSummary.skillMaxDamage as number, sheet: calc.totalEquipStatus as Record<string, number> };
}

const damage = (skill: string, summon: number, monster: any) => solve(skill, summon, monster).damage;
const option = (value: number) => genBioloMonsterSkillList().find((o) => o.value === value)!;

const ACIDO_FOGO = 'Acidified Zone Fire==5'; // Atirar Ácido Inflamável — ranged physical
const TORNADO = 'Cart Tornado==10'; // Tornado de Carrinho — melee

/** The same packets with nothing summoned, which every row below is measured against. */
const BASE_AMORFO = damage(ACIDO_FOGO, 0, DUMMY_AMORFO);
const BASE_BRUTO = damage(ACIDO_FOGO, 0, DUMMY_BRUTO);
const BASE_TORNADO = damage(TORNADO, 0, DUMMY_BRUTO);

describe('Cultivar Árvore Infernal (5348) in the Invocação dropdown', () => {
  it('is offered beside the other two cultivated plants', () => {
    expect(BioloMonster[HELL_TREE]).toBe('Cultivar Árvore Infernal');
    // The control sorts its options by value, so the newest plant heads the list.
    expect(new Biolo().activeSkills.find((s) => s.name === '_Biolo_Monster_List')!.dropdown.map((o) => o.label))
      .toEqual(['-', 'Cultivar Árvore Infernal', 'Cultivar Bárbaro', 'Cultivar Fada']);
  });

  it('is the only plant carrying Aroma Infernal, at browiki’s two magnitudes', () => {
    expect(option(HELL_TREE).bonus).toEqual({ range: 20, p_race_plant: 50, p_race_formless: 50 });
    expect(option(FADA).bonus).toBeUndefined();
    expect(option(BARBARO).bonus).toBeUndefined();
    expect(option(0).bonus).toBeUndefined();
  });

  it('is neither the Bárbaro nor the Fada, whose skill changes it must not trigger', () => {
    expect(isBioloWoodenWarrior(HELL_TREE)).toBe(false);
    expect(isBioloWoodenFairy(HELL_TREE)).toBe(false);
  });

  // The magnitudes are pinned above; this is the plumbing between the option and the sheet.
  it('puts its keys on the character sheet when it is out, and none when another plant is', () => {
    expect(solve(ACIDO_FOGO, HELL_TREE, DUMMY_AMORFO).sheet).toMatchObject(option(HELL_TREE).bonus);
    expect(solve(ACIDO_FOGO, BARBARO, DUMMY_AMORFO).sheet).toMatchObject({
      range: 0, p_race_plant: 0, p_race_formless: 0,
    });
  });
});

describe('what Aroma Infernal is worth on a packet', () => {
  it('solves to something on every baseline, so the rows below compare real numbers', () => {
    expect(Math.min(BASE_AMORFO, BASE_BRUTO, BASE_TORNADO)).toBeGreaterThan(0);
    // Neither dummy resists anything, so with no plant out the two races are one packet —
    // which is what makes the gap in the last row the buff's and nothing else's.
    expect(BASE_AMORFO).toBe(BASE_BRUTO);
  });

  // A Brute target, so this row is the ranged half on its own.
  it('pays the whole +20% on a ranged skill', () => {
    expect(damage(ACIDO_FOGO, HELL_TREE, DUMMY_BRUTO) / BASE_BRUTO).toBeCloseTo(1.2, 2);
  });

  // The card read the buff as "+30% do dano final". It is not: Tornado de Carrinho is
  // melee, and the ranged stage does not reach it.
  it('pays nothing on a melee skill against the same target', () => {
    expect(damage(TORNADO, HELL_TREE, DUMMY_BRUTO)).toBe(BASE_TORNADO);
  });

  // The race half multiplies the weapon-ATK group, as a race card does, so what is pinned
  // is that it reaches the packet and is gated on the target's race — not a 1,5x on the
  // whole number, which that stage never produces.
  it('adds the race half only against Amorfo and Planta', () => {
    expect(damage(ACIDO_FOGO, HELL_TREE, DUMMY_AMORFO)).toBeGreaterThan(damage(ACIDO_FOGO, HELL_TREE, DUMMY_BRUTO));
  });

  it('pays nothing at all while another plant is the one out', () => {
    expect(damage(ACIDO_FOGO, BARBARO, DUMMY_AMORFO)).toBe(BASE_AMORFO);
    expect(damage(ACIDO_FOGO, FADA, DUMMY_AMORFO)).toBe(BASE_AMORFO);
  });
});
