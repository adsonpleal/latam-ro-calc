import { describe, expect, it } from 'vitest';
import { CAPA, ITEM_DB, wornBonus } from './worn-bonus';

/**
 * The four LATAM-only pieces client patch 1652 named, read clause by clause off the pt-BR
 * description (es and en print the same figures):
 *
 *   401708 Coroa de Gemas      — pairs with the Tao Gunka cards.
 *   481046 Casaco de Wolfchev  — one set per pair (or trio) of third-class MVP cards.
 *   550247 Luz Divina          — Cardeal support staff.
 *   550248 Cauda de Tartaruga  — Animista support staff.
 *
 * Left out of the records: the skills they enable ([Para Lighthalzen], [Proteção Arcana],
 * [Escudo Sagrado]), the two procs that deal no damage (area Assumptio, Proteção da Orla),
 * the +11 cooldowns of Gênese, Dádiva do Atum and Ira da Tartaruga — skills the calculator
 * does not model, so `item-script-keys.spec.ts` refuses their keys — and the Coroa de
 * Gemas + Carta Tao Gunka set, which only grants a status tolerance and an unbreakable
 * armour.
 */

const stat = (t: Record<string, number>, key: string) => t[key] ?? 0;

describe('401708 Coroa de Gemas', () => {
  const crown = (refine = 0, grade?: string) =>
    wornBonus({ headUpper: 401708, headUpperRefine: refine, headUpperGrade: grade });

  it('base: POD e CON +5, SP máx. -10%, conjuração variável -10%', () => {
    const t = crown();
    expect(['pow', 'con', 'spPercent', 'vct'].map((k) => stat(t, k))).toEqual([5, 5, -10, 10]);
  });

  it('refine: ATQ +25 / DEFM +10 every 2, then the +7, +9 and +11 tiers', () => {
    expect([stat(crown(5), 'atk'), stat(crown(5), 'mdef')]).toEqual([50, 20]);
    expect([stat(crown(6), 'criDmg'), stat(crown(7), 'criDmg')]).toEqual([0, 25]);
    // A delta: the crown's own CON +5 already brings some perfect hit.
    expect(stat(crown(7), 'perfectHit') - stat(crown(6), 'perfectHit')).toBe(25);
    expect([stat(crown(8), 'atk'), stat(crown(9), 'atk')]).toEqual([100, 140]);
    expect([stat(crown(8), 'atkPercent'), stat(crown(9), 'atkPercent')]).toEqual([0, 10]);
    expect([stat(crown(10), 'pAtk'), stat(crown(11), 'pAtk'), stat(crown(11), 'p_element_all')]).toEqual([0, 12, 12]);
  });

  it('grades add up: D POD/dano físico +5, C tamanhos +12%, B P.ATQ +2 and fixa -0,5s, A every 3 refines', () => {
    expect([stat(crown(0, 'D'), 'pow'), stat(crown(0, 'D'), 'atkPercent')]).toEqual([10, 5]);
    expect([stat(crown(0, 'D'), 'p_size_all'), stat(crown(0, 'C'), 'p_size_all')]).toEqual([0, 12]);
    expect([stat(crown(0, 'B'), 'pAtk'), stat(crown(0, 'B'), 'fct')]).toEqual([2, 0.5]);
    expect([stat(crown(9, 'B'), 'p_race_all'), stat(crown(9, 'A'), 'p_race_all')]).toEqual([0, 9]);
    expect(stat(crown(9, 'A'), 'pAtk')).toBe(8); // B's 2 + 3 steps of 2
  });

  it('pays each Tao Gunka set only with its own card', () => {
    const delta = (card: number, key: string) =>
      stat(wornBonus({ headUpper: 401708, armor: 2319, armorCard: card }), key) -
      stat(wornBonus({ armor: 2319, armorCard: card }), key) -
      stat(crown(), key);

    expect(['p_class_boss', 'vct', 'res', 'sp'].map((k) => delta(27294, k))).toEqual([10, 7, 0, 0]);
    expect(['p_class_boss', 'vct', 'res', 'mres', 'sp'].map((k) => delta(4651, k))).toEqual([0, 0, 50, 50, 2000]);
  });
});

describe('481046 Casaco de Wolfchev', () => {
  const COAT = 481046;
  const coat = (refine = 0, grade?: string) => wornBonus({ garment: COAT, garmentRefine: refine, garmentGrade: grade });

  it('refine lines: atributos every 2, ATQ/ATQM every 3, propriedades every 4', () => {
    expect([stat(coat(0), 'allStatus'), stat(coat(8), 'allStatus')]).toEqual([5, 9]);
    expect([stat(coat(8), 'atk'), stat(coat(8), 'matk')]).toEqual([30, 30]);
    expect([stat(coat(8), 'p_element_all'), stat(coat(8), 'm_element_all')]).toEqual([8, 8]);
  });

  it('+9 and +11 tiers', () => {
    expect(['acd', 'vct'].map((k) => [stat(coat(8), k), stat(coat(9), k)])).toEqual([[0, 5], [0, 15]]);
    for (const [key, value] of [['atkPercent', 7], ['matkPercent', 7], ['aspdPercent', 15]] as const) {
      expect([stat(coat(10), key), stat(coat(11), key)], key).toEqual([0, value]);
    }
  });

  it('grades: D talentos +5, C HP/SP +10%, B TEN/TENM +50, A tamanhos +10%', () => {
    expect(stat(coat(0, 'D'), 'allTrait')).toBe(5);
    expect(['hpPercent', 'spPercent'].map((k) => stat(coat(0, 'C'), k))).toEqual([10, 10]);
    expect(['res', 'mres'].map((k) => stat(coat(0, 'B'), k))).toEqual([50, 50]);
    expect(['p_size_all', 'm_size_all'].map((k) => stat(coat(0, 'A'), k))).toEqual([10, 10]);
  });

  /**
   * The client prints no "Nível do equip." line for the coat, but its text has Grau tiers and
   * only level 2 gear can be graded — `canGradeItem` reads `itemLevel`, so without the 2 the
   * grade dropdown would never open and those four tiers would be unreachable.
   */
  it('is level 2, so its Grau tiers can be reached', () => {
    expect(ITEM_DB[COAT].itemLevel).toBe(2);
  });

  it.each([
    ['FOR', 'str', [4677, 4681], { sta: 12, wis: 12, aspdPercent: 24 }],
    ['AGI', 'agi', [4680, 4679], { pow: 12, melee: 24 }],
    ['VIT', 'vit', [4672, 4675], { hplus: 12, hp: 2400 }],
    ['INT', 'int', [4678, 4671], { spl: 12, m_my_element_all: 24 }],
    ['DES', 'dex', [4683, 4676, 4673], { con: 12, range: 24 }],
    ['SOR', 'luk', [4674, 4682], { crt: 12, criDmg: 24 }],
  ] as const)('%s set: each card pays per 10 base points, once', (_label, attribute, cards, expected) => {
    for (const card of cards) {
      // 125 base points are 12 full steps; the other attributes stay at 1.
      const worn = (garment: number) => wornBonus({ garment, garmentCard: card, stats: { [attribute]: 125 } });
      const [withCoat, without] = [worn(COAT), worn(CAPA)];
      const delta = (key: string) => stat(withCoat, key) - stat(without, key);

      expect(delta('subele_neutral'), `${card} subele_neutral`).toBe(20);
      for (const [key, value] of Object.entries(expected)) expect(delta(key), `${card} ${key}`).toBe(value);
    }
  });
});

describe('the two support staves', () => {
  const staff = (weapon: number, refine = 0, grade?: string) => wornBonus({ weapon, weaponRefine: refine, weaponGrade: grade });

  it.each([[550247, '210'], [550248, '380']])('%i: shared refine and grade lines', (id, matk) => {
    const at10 = staff(id, 10);
    // The weapon's own ATQM is the first entry and feeds the weapon base, not this sum.
    expect(ITEM_DB[id].script.matk[0]).toBe(matk);
    expect(['hplus', 'healPower', 'matk'].map((k) => stat(at10, k))).toEqual([10, 60, 100]);
    for (const race of ['subrace_dragon', 'subrace_player_human', 'subrace_demihuman']) {
      expect([stat(staff(id, 6), race), stat(staff(id, 7), race)], race).toEqual([0, 10]);
    }
    expect(['hpPercent', 'perfectDodge', 'acd'].map((k) => stat(staff(id, 0, 'A'), k))).toEqual([10, 20, 15]);
    expect(stat(staff(id, 0, 'B'), 'acd')).toBe(0);
  });

  it('Luz Divina: ranged resistance, and -9s on Mediale Votum at +11', () => {
    expect([stat(staff(550247), 'dmg_taken_range'), stat(staff(550247, 10), 'dmg_taken_range')]).toEqual([10, 25]);
    expect(ITEM_DB[550247].script['cd__5269']).toEqual(['11===9']);
    expect(ITEM_DB[550247].usableClass).toEqual(['Cardinal']);
  });

  it('Cauda de Tartaruga: heal received and DEF/DEFM', () => {
    const at10 = staff(550248, 10);
    expect(['healReceived', 'def', 'mdef'].map((k) => stat(at10, k))).toEqual([10, 150, 15]);
    expect(ITEM_DB[550248].usableClass).toEqual(['SpiritHandler']);
  });
});
