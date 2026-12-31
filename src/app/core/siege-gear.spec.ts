import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RoyalGuard } from 'src/app/jobs';
import { ITEM_DB, wornBonus } from './__tests__/worn-bonus';

/** The three "de Cerco" sets and the weapons that ignore a player's DEF, held to their
 *  pt-BR descriptions. */
const bonusOf = (gear: Record<string, number>) => wornBonus({ ...gear, level: 170, cls: new RoyalGuard() });

describe('conjuntos de Cerco', () => {
  it.each([
    ['Placa', { armor: 15046, boot: 2483, garment: 2586 }, { vit: 5 }],
    ['Túnica', { armor: 15047, boot: 2484, garment: 2586 }, { dex: 5 }],
    ['Manto', { armor: 15048, boot: 2485, garment: 2587 }, { int: 5 }],
  ])('%s: the whole set pays its attribute, and a missing piece pays none of it', (_, gear, expected) => {
    const alone = bonusOf({ armor: gear.armor });
    const pair = bonusOf({ armor: gear.armor, boot: gear.boot });
    const whole = bonusOf(gear);
    for (const [key, value] of Object.entries(expected)) {
      expect(whole[key] - alone[key], key).toBe(value);
      expect(pair[key] - alone[key], key).toBe(0);
    }
  });

  it('Manto: the DEFM of the set comes on top of the DEFM of each piece', () => {
    expect(bonusOf({ armor: 15048 }).mdef).toBe(20);
    expect(bonusOf({ armor: 15048, boot: 2485 }).mdef).toBe(20 + 10);
    expect(bonusOf({ armor: 15048, boot: 2485, garment: 2587 }).mdef).toBe(20 + 10 + 10 + 10);
  });
});

describe('weapons that ignore 100% of the DEF of Humano and Humanoide', () => {
  it('all pay it, as the description of each says', () => {
    const descriptions = JSON.parse(readFileSync('src/assets/demo/data/latam-items.json', 'utf8'));
    const text = (id: number) => String(descriptions[id]?.description ?? '').replace(/\^[0-9a-f]{6}/gi, '');
    const ids = Object.values<any>(ITEM_DB).filter(({ id, itemTypeId }) => itemTypeId === 1 && text(id).includes('Ignora 100% da DEF das raças Humano e Humanoide')).map(({ id }) => id);

    expect(ids).toEqual(expect.arrayContaining([1169, 1179, 1228, 1482]));
    for (const id of ids) expect(ITEM_DB[id].script, id).toMatchObject({ p_pene_race_player_human: ['100'], p_pene_race_demihuman: ['100'] });
  });
});
