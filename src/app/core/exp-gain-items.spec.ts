import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ItemModel } from '../models/item.model';
import { filterSearchItems } from './item-search';
import { wornBonus } from './__tests__/worn-bonus';
import { equipStatusOf, makeCalculator } from './__tests__/make-calculator';
import { plainDescription } from './__tests__/refine-line';
import { createMainModel } from '../utils';

/**
 * "EXP adquirida por monstros +N%" — the item search's "EXP ao derrotar monstros" bonus.
 *
 * The key existed, but only nine records carried it (Motor Desbravador, the two Aluno
 * hats and the six EXP enchant stones), so the search listed none of the balloons,
 * Amistr backpacks, Esmeralda pieces, shadow EXP sets or Éden accessory sets the pt-BR
 * client describes with that line. Every value below is read from the item's own pt-BR
 * client description (latam-items.json), gate included:
 *
 *  - "A cada K refinos" → `K---N`; "Refino +X ou mais" → `X===N`;
 *  - "Nv. base até 99 / 100 ou mais" and "Nv. base 101 ou mais: Anula os efeitos" → `LEVEL[...]`;
 *  - "Conjunto [...]" → `EQUIP_ID[...]`, and "Soma dos refinos do conjunto 15 ou mais" →
 *    `REFINE[shadowShield,shadowBoot==15]`;
 *  - "[Durante o Evento]" → the `UNTIL[...]` day the item's other event lines already use.
 *
 * Race-specific EXP ("EXP adquirida por monstros da raça Dragão") has no key and stays out.
 */

const db = JSON.parse(readFileSync('src/assets/demo/data/item.json', 'utf8')) as Record<number, ItemModel>;
const latam = JSON.parse(readFileSync('src/assets/demo/data/latam-items.json', 'utf8')) as Record<number, { description?: string }>;

// A general (no race) EXP-from-monsters line, as the pt-BR client spells it across items,
// typo "adqurida" included (Anel Cauda de Gato).
const EXP_LINE = /^EXP (adqu?i?rida|obtida|recebida)? ?(ao derrotar|por|de) monstros [+-]\d+%/;
const describesExp = (id: number) => plainDescription(latam[id]?.description ?? '')
  .split('\n')
  .some(line => EXP_LINE.test(line.trim()));

// Event items whose end date is unknown: an `UNTIL` day would be invented.
const UNDATED_EVENT = new Set([401213, 410576]);

describe('EXP from monsters on items', () => {
  it('carries the key on every item whose client text grants it', () => {
    const missing = Object.keys(db).map(Number)
      .filter(id => describesExp(id) && !UNDATED_EVENT.has(id) && !db[id].script?.expGainPercent);
    expect(missing).toEqual([]);
  });

  it('lists those items under the search bonus', () => {
    const rows = [19143, 20802, 24683, 28447, 480278, 2124].map(id => ({ id, value: id, label: String(id), position: 'x' }));
    const found = filterSearchItems(db, rows, {
      name: '', positions: [], levels: [], skillIds: [], bonuses: ['expGainPercent'], matchAllBonuses: true,
    }).map(row => row.id);
    expect(found).toEqual([19143, 20802, 24683, 28447, 480278]);
  });

  it('scales on refine and on base level', () => {
    expect(wornBonus({ headLower: 19143 }).expGainPercent).toBe(5); // Balão de Poring
    expect(wornBonus({ garment: 20802, garmentRefine: 9 }).expGainPercent).toBe(4); // Mochila de Amistr, 2 refinos
    expect(wornBonus({ headUpper: 18569, headUpperRefine: 9 }).expGainPercent).toBe(0); // Ovelha Fofinha, +10
    expect(wornBonus({ headUpper: 18569, headUpperRefine: 10 }).expGainPercent).toBe(5);
    expect(wornBonus({ headUpper: 19242, level: 99 }).expGainPercent).toBe(10); // Tiara Felina
    expect(wornBonus({ headUpper: 19242, level: 100 }).expGainPercent).toBe(4);
    expect(wornBonus({ armor: 15152, level: 100 }).expGainPercent).toBe(4); // Cota Esmeralda
    expect(wornBonus({ armor: 15152, level: 101 }).expGainPercent).toBe(0);
    expect(wornBonus({ garment: 480278, garmentRefine: 8 }).expGainPercent).toBe(6); // Asas de Garuda
  });

  it('pays the Éden accessory sets and the Super Óculos Poring combo', () => {
    expect(wornBonus({ accLeft: 28447, accRight: 28448 }).expGainPercent ?? 0).toBe(0);
    expect(wornBonus({ accLeft: 28447, accRight: 28448, boot: 22124 }).expGainPercent).toBe(2);
    expect(wornBonus({ accLeft: 28447, accRight: 28448, boot: 22124, armor: 15183 }).expGainPercent).toBe(4);
    expect(wornBonus({ headMiddle: 19117 }).expGainPercent).toBe(5);
    expect(wornBonus({ headMiddle: 19117, boot: 22101 }).expGainPercent).toBe(10);
  });

  it('reads the shadow EXP shield and the Novato set', () => {
    const shadow = (model: Record<string, unknown>) =>
      equipStatusOf(makeCalculator(db), { ...createMainModel(), level: 174, ...model }).expGainPercent;
    // Escudo Sombrio de EXP: 1 per 2 refines, +5 at +10, +20 flat, -10 from base level 175.
    expect(shadow({ shadowShield: 24683, shadowShieldRefine: 10 })).toBe(30);
    expect(shadow({ shadowShield: 24683, shadowShieldRefine: 10, level: 175 })).toBe(20);
    // Escudo + Greva Sombria do Novato: 1 per 2 refines each, +5 for the set, +5 more at 15 total.
    expect(shadow({ shadowShield: 24213, shadowShieldRefine: 7, shadowBoot: 24212, shadowBootRefine: 7 })).toBe(3 + 3 + 5);
    expect(shadow({ shadowShield: 24213, shadowShieldRefine: 8, shadowBoot: 24212, shadowBootRefine: 7 })).toBe(4 + 3 + 10);
  });
});
