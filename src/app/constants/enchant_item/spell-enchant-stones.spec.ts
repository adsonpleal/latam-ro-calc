import { readFileSync } from 'node:fs';
import { equipStatusOf, makeCalculator } from '../../core/__tests__/make-calculator';
import { ITEM_DB, wornBonus } from '../../core/__tests__/worn-bonus';
import { Mechanic } from '../../jobs';
import { createMainModel } from '../../utils';
import { Spell } from './_basic';
import { isEquipmentEnchant } from './equipment_enchants';

/**
 * Pedras de Encantamento 1-7 (Spell1-7), the MATK / variable-cast enchant stones.
 *
 * https://issues.latam-tools.com.br/?card=aRrhDMn73JOgSNOtuWEX — "Pedra de encantamento
 * esta dando 1% a mais do que deveria". Pedra 1 reduced variable cast by 4% while its own
 * client text, in all three published languages, says 3%; the other six already matched.
 *
 * variable-cast-percent.spec.ts is the guard that would have caught it, sweeping the whole
 * database for the same mismatch. This file is the family's own spec: it pins both figures
 * of all seven stones to their client text, checks the ES and EN tooltips state the same
 * reduction, and drives the reported build through the engine.
 */

const latam: Record<number, { name: string; description: string }> = JSON.parse(
  readFileSync('src/assets/demo/data/latam-items.json', 'utf8'),
);
const latamEs: Record<number, { description: string }> = JSON.parse(
  readFileSync('src/assets/demo/data/latam-items-es.json', 'utf8'),
);
const latamEn: Record<number, { description: string }> = JSON.parse(
  readFileSync('src/assets/demo/data/latam-items-en.json', 'utf8'),
);

/** Stone level -> item id. The ids run backwards from level 1 to 4, then jump. */
const STONES: ReadonlyArray<readonly [level: number, id: number, aegisName: Spell]> = [
  [1, 4815, Spell._1],
  [2, 4814, Spell._2],
  [3, 4813, Spell._3],
  [4, 4812, Spell._4],
  [5, 4826, Spell._5],
  [6, 4827, Spell._6],
  [7, 4828, Spell._7],
];

const VCT_LINE = /Conjuração variável -(\d+)%/;
const MATK_LINE = /ATQM \+(\d+)/;

/** Peça de DES Suplementar — the Mechanic accessory the stone was reported on. */
const PECA_DES = 2995;
const PECA_DES_VCT = 10;
const PEDRA_1 = 4815;
const PEDRA_1_VCT = 3;

/** A script key's only entry, failing loudly if it is absent or conditional. */
const onlyValue = (id: number, key: string): number => {
  const raw = ITEM_DB[id].script?.[key];
  expect(raw, `${key} missing from ${id}'s script`).toHaveLength(1);
  expect(String(raw[0]), `${key} is conditional, not a plain figure`).toMatch(/^\d+$/);

  return Number(raw[0]);
};

/** The figure the pt-BR tooltip states, failing loudly if the line is gone. */
const stated = (id: number, line: RegExp): number => {
  const quoted = latam[id].description.match(line);
  expect(quoted, `${line.source} not in ${latam[id].name}`).not.toBeNull();

  return Number(quoted[1]);
};

describe('Pedras de Encantamento — script agrees with the client text', () => {
  it.each(STONES)('Pedra %i carries its aegisName and is an enchant', (_level, id, aegisName) => {
    expect(ITEM_DB[id], `${id} missing from item.json`).toBeDefined();
    expect(ITEM_DB[id].aegisName).toBe(aegisName);
    expect(isEquipmentEnchant(ITEM_DB[id])).toBe(true);
  });

  it.each(STONES)('Pedra %i applies the MATK and the reduction its own description states', (_level, id) => {
    expect([onlyValue(id, 'matk'), onlyValue(id, 'vct')]).toEqual([stated(id, MATK_LINE), stated(id, VCT_LINE)]);
  });

  it.each(STONES)('Pedra %i quotes the same reduction in ES and EN', (_level, id) => {
    // 4826's ES line is the one place the client prints the figure unsigned, so the sign
    // is optional here; the figure is what this is checking.
    const read = (text: string) => text?.match(/(?:Conjuración Variable|Variable cast time) -?\s*(\d+)%/)?.[1];
    const expected = String(onlyValue(id, 'vct'));
    expect([read(latamEs[id]?.description), read(latamEn[id]?.description)]).toEqual([expected, expected]);
  });

  it('runs 3/6/8/10/10/10/10, not the kRO 4/6/8/10 series', () => {
    // Written out rather than derived: the checks above would still pass if somebody
    // "fixed" a description to match a wrong script, and this is the pair that says which
    // series LATAM publishes.
    expect(STONES.map(([, id]) => onlyValue(id, 'vct'))).toEqual([3, 6, 8, 10, 10, 10, 10]);
    expect(STONES.map(([, id]) => onlyValue(id, 'matk'))).toEqual([6, 9, 12, 15, 18, 21, 24]);
  });
});

describe('Pedra de Encantamento 1 on the Peça de DES Suplementar', () => {
  it.each([
    ['accRightEnchants', 1],
    ['accLeftEnchants', 1],
    ['accRightEnchants', 2],
    ['accRightEnchants', 3],
  ] as const)('%s with %i copies: 3 each, over the accessory 10', (slot, copies) => {
    const side = slot === 'accRightEnchants' ? 'accRight' : 'accLeft';
    const worn = { [side]: PECA_DES, [slot]: Array(copies).fill(PEDRA_1) };
    expect(wornBonus(worn).vct).toBe(PECA_DES_VCT + PEDRA_1_VCT * copies);
  });

  it('still gives the stone its MATK', () => {
    expect(wornBonus({ accRight: PECA_DES, accRightEnchants: [PEDRA_1] }).matk).toBe(6);
  });

  it('attributes 10 to the accessory and 3 to the stone, as the breakdown lists them', () => {
    // The panel's popover reads getItemSummary(), which is per slot — one row for the
    // accessory, one for the enchant. This is the pair the card's screenshot shows.
    const model: any = createMainModel();
    model.accRight = PECA_DES;
    model.accRightEnchant1 = PEDRA_1;

    // The accessory is Mechanic-only, so the reported build wears it on a Mechanic.
    const calc = makeCalculator(ITEM_DB, new Mechanic());
    equipStatusOf(calc, model);
    const summary = calc.getItemSummary() as Record<string, Record<string, number>>;

    expect([summary.accRight.vct, summary.accRightEnchant1.vct]).toEqual([PECA_DES_VCT, PEDRA_1_VCT]);
  });
});
