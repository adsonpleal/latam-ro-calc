import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ITEM_DB, wornBonus } from './__tests__/worn-bonus';

/**
 * The three Issgard crowns shipped in LATAM on 28/10/2026, so the pt-BR client text is the
 * source here — not the iRO preview this record was first written from. The preview carried a
 * "POW + 7, CON + 7." line that the shipped item does not grant; the crowns pay their trait
 * bonus only from Grade B up, and these specs exist to keep that line from coming back.
 */
const clientText: Record<string, { description?: string }> = JSON.parse(readFileSync('src/assets/demo/data/latam-items.json', 'utf8'));

describe('Issgard crown bonuses', () => {
  it.each([
    [400105, 'pow', 'POD'],
    [400106, 'spl', 'FEI'],
    [400107, 'pow', 'POD'],
  ] as const)('grants %i its trait bonus only under the Grade B clause its client text states', (id, trait, label) => {
    // "Grau B ou mais:" is the one place the pt-BR text names the trait — there is no
    // unconditional line for it, and no other grade tier repeats it. The colour codes are
    // dropped first: the client writes the same blue as ^0000ff on two crowns and ^0000FF on
    // the third.
    const description = (clientText[id].description ?? '').replace(/\^[0-9a-fA-F]{6}/g, '');
    expect(description).toContain(`Grau B ou mais:\n${label} e CON +5.`);
    const traitMentions = description.match(new RegExp(`\\b${label}\\b`, 'g')) ?? [];
    expect(traitMentions).toHaveLength(1);
    const conMentions = description.match(/\bCON\b/g) ?? [];
    expect(conMentions).toHaveLength(1);
    // So the record carries that clause and nothing else on either key.
    expect(ITEM_DB[id].script[trait]).toEqual(['GRADE[me==B]===5']);
    expect(ITEM_DB[id].script.con).toEqual(['GRADE[me==B]===5']);
  });

  it.each([
    [400105, 'melee', 'pow', 'pAtk', 'atkPercent', 'p_size_all'],
    [400106, 'm_my_element_all', 'spl', 'sMatk', 'matkPercent', 'm_size_all'],
    [400107, 'range', 'pow', 'pAtk', 'atkPercent', 'p_size_all'],
  ] as const)('applies base, refine and cumulative grade bonuses for %i', (id, damage, trait, advanced, attack, size) => {
    const base = wornBonus({ headUpper: id });
    expect(base[trait]).toBe(0);
    expect(base.con).toBe(0);
    expect(base[damage]).toBe(10);
    const at6 = wornBonus({ headUpper: id, headUpperRefine: 6 });
    expect(at6.acd).toBe(0);
    expect(at6[advanced]).toBe(0);
    const at8 = wornBonus({ headUpper: id, headUpperRefine: 8 });
    expect(at8.acd).toBe(8);
    expect(at8[damage]).toBe(10);
    const at9 = wornBonus({ headUpper: id, headUpperRefine: 9, headUpperGrade: 'A' });
    expect(at9[damage]).toBe(20);
    expect(at9[attack]).toBe(12);
    expect(at9[size]).toBe(12);
    expect(at9[advanced]).toBe(15);
    expect(at9[trait]).toBe(5);
    expect(at9.con).toBe(5);
    expect(at9.def - base.def).toBe(150);
    expect(at9.mdef).toBe(30);
    expect(at9.res).toBe(50);
    expect(at9.mres).toBe(50);
  });

  it.each([
    [400105, 'pow'],
    [400106, 'spl'],
    [400107, 'pow'],
  ] as const)('pays nothing on %i trait and CON below Grade B, and +5 each from there up', (id, trait) => {
    // The POD popover listed the crown on a build with no grade at all, which is what the
    // report was about. The no-grade case is asserted above; what is left to pin is that the
    // two tiers under B pay nothing either, and that B and A both pay the clause once.
    for (const grade of ['D', 'C'] as const) {
      const worn = wornBonus({ headUpper: id, headUpperGrade: grade });
      expect(worn[trait], `grade ${grade}`).toBe(0);
      expect(worn.con, `grade ${grade}`).toBe(0);
    }
    for (const grade of ['B', 'A'] as const) {
      const worn = wornBonus({ headUpper: id, headUpperGrade: grade });
      expect(worn[trait], `grade ${grade}`).toBe(5);
      expect(worn.con, `grade ${grade}`).toBe(5);
    }
  });

  it.each([
    [400105, 'melee', 'atk', 'atkPercent'],
    [400106, 'm_my_element_all', 'matk', 'matkPercent'],
    [400107, 'range', 'atk', 'atkPercent'],
  ] as const)('scales %i combos off weapon refine, across every regular Glacier weapon', (id, damage, attack, percent) => {
    const weapons = [500049, 500050, 510061, 510062, 520017, 530025, 540049, 550069, 550070, 560032, 570029, 580030, 590038, 590039, 600027, 610037, 620017, 630018, 640033, 650025, 700052, 800014, 810010, 820008, 830013, 840009];
    const crown = wornBonus({ headUpper: id, headUpperRefine: 9 });
    for (const weapon of weapons) {
      const alone = wornBonus({ weapon, weaponRefine: 6 });
      const combo = wornBonus({ headUpper: id, headUpperRefine: 9, weapon, weaponRefine: 6 });
      expect(combo[damage] - alone[damage] - crown[damage], String(weapon)).toBe(10);
      expect(combo[attack] - alone[attack] - crown[attack], String(weapon)).toBe(50);
      expect(combo[percent] - alone[percent] - crown[percent], String(weapon)).toBe(5);
      expect(combo.aspdPercent - alone.aspdPercent - crown.aspdPercent, String(weapon)).toBe(8);
    }
    const at2 = wornBonus({ headUpper: id, weapon: 500049, weaponRefine: 2 });
    const at3 = wornBonus({ headUpper: id, weapon: 500049, weaponRefine: 3 });
    expect(at2.aspdPercent).toBe(0);
    expect(at3.aspdPercent).toBe(4);
    // The description names regular Glacier weapons; Dim is a distinct series.
    const dim = wornBonus({ headUpper: id, weapon: 500054, weaponRefine: 9 });
    expect(dim.aspdPercent).toBe(0);
    expect(dim[damage]).toBe(10);
  });
});
