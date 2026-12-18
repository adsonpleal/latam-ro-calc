import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ItemSubTypeId } from 'src/app/constants/item-sub-type.enum';
import { createMainModel } from 'src/app/utils';
import { createExtraOptionList } from 'src/app/utils/create-extra-option-list';
import { equipStatusOf, makeCalculator } from './__tests__/make-calculator';

/**
 * The four shields of the Arena Noturna, and the Bônus Aleatórios the instance rolls on
 * them. The Máquina Abandonada sells two (Refletor Mágico and Enciclopédia Revisada, 45
 * Moedas each) and upgrades each into one of the specials (Absorvedor Mágico, Enciclopédia
 * Editada); only the specials take random options, which the Adorno de Escudo (100368)
 * says in so many words: "Pode aplicar opções aleatórias aos seguintes itens: Absorvedor
 * Mágico, Enciclopédia Editada".
 *
 * Numbers here come from the LATAM client's own pt-BR item text; the roll pools come from
 * browiki.org/wiki/Arena_Noturna#Bônus_aleatórios. Two holes this file pins shut, both on
 * the coin-bought pair, both reported by Arcus Magnus:
 *
 *   - 2185 Refletor Mágico carried an empty script, so its "DEFM: 10" was worth nothing.
 *     Its reflect chance is still unmodelled on purpose — the engine has no key for
 *     reflected damage (see the Automódulo note in `_enchant_table.ts`).
 *   - 2186 Enciclopédia Revisada named its combo partner `EQUIP[Encyclopedia]`, but item
 *     1564 is called "Enciclopédia" in every name the engine can match on, so the set
 *     never fired; and it paid a flat 1% where the text says "a cada refino da arma".
 *
 * @see https://browiki.org/wiki/Arena_Noturna
 */

const db = JSON.parse(readFileSync('src/assets/demo/data/item.json', 'utf8'));
const latam = JSON.parse(readFileSync('src/assets/demo/data/latam-items.json', 'utf8'));

const REFLETOR_MAGICO = 2185;
const ENCICLOPEDIA_REVISADA = 2186;
const ABSORVEDOR_MAGICO = 460005;
const ENCICLOPEDIA_EDITADA = 460006;
const ENCICLOPEDIA = 1564;
const ANEL_CONDENSADOR_MAGICO = 490078;

/** Every Arena Noturna piece, so the DEF/DEFM sweep below covers the whole instance. */
const ARENA_NOTURNA = [
  15073, 15074, 20944, 20943, REFLETOR_MAGICO, ENCICLOPEDIA_REVISADA, 2963, 2964,
  450149, 450150, 480065, 480066, 480067, 480068,
  ABSORVEDOR_MAGICO, ENCICLOPEDIA_EDITADA, 490077, ANEL_CONDENSADOR_MAGICO,
];

/** The "DEF: 50 DEFM: 10" footer the client prints on every piece of equipment. */
const clientDefense = (id: number): { def: number; mdef: number } => {
  const text: string = latam[id].description;

  return {
    def: Number(text.match(/DEF: \^[0-9a-fA-F]{6}(-?\d+)/)![1]),
    mdef: Number(text.match(/DEFM: \^[0-9a-fA-F]{6}(-?\d+)/)![1]),
  };
};

const stat = (ids: number[], model: Record<string, any>): Record<string, number> => {
  const items: Record<number, any> = {};
  for (const id of ids) {
    expect(db[id], `item ${id} missing from item.json`).toBeDefined();
    items[id] = { ...db[id], usableClass: ['all'] };
  }

  return equipStatusOf(makeCalculator(items), { ...createMainModel(), level: 230, ...model });
};

describe('Arena Noturna shields', () => {
  it.each([
    [REFLETOR_MAGICO, 'Refletor Mágico'],
    [ENCICLOPEDIA_REVISADA, 'Enciclopédia Revisada'],
    [ABSORVEDOR_MAGICO, 'Absorvedor Mágico'],
    [ENCICLOPEDIA_EDITADA, 'Enciclopédia Editada'],
  ])('%i is the shield the client calls %s', (id, name) => {
    expect(latam[id].name).toBe(name);
    expect(db[id].itemSubTypeId).toBe(ItemSubTypeId.Shield);
  });

  it('Refletor Mágico 2185 grants the DEFM +10 its footer prints', () => {
    expect(stat([REFLETOR_MAGICO], { shield: REFLETOR_MAGICO }).mdef).toBe(10);
  });

  it('Refletor Mágico 2185 leaves its reflect chance unmodelled — the engine has no key for it', () => {
    expect(latam[REFLETOR_MAGICO].description).toContain('chance de refletir a magia');
    expect(Object.keys(db[REFLETOR_MAGICO].script)).toEqual(['mdef']);
  });

  it('Enciclopédia Revisada 2186 pays its own lines, and +2 CRÍT / +5 ATQM more from refine', () => {
    const plain = stat([ENCICLOPEDIA_REVISADA], { shield: ENCICLOPEDIA_REVISADA });
    expect([plain.int, plain.dex, plain.cri, plain.matk]).toEqual([3, 2, 3, 5]);

    const refined = stat([ENCICLOPEDIA_REVISADA], { shield: ENCICLOPEDIA_REVISADA, shieldRefine: 9 });
    expect([refined.cri, refined.matk]).toEqual([5, 10]);
  });

  it('the [Enciclopédia] set pays +1% ASPD per refine of the weapon, and nothing without the book', () => {
    const withBook = (weaponRefine: number) =>
      stat([ENCICLOPEDIA_REVISADA, ENCICLOPEDIA], { shield: ENCICLOPEDIA_REVISADA, weapon: ENCICLOPEDIA, weaponRefine }).aspdPercent;

    expect(withBook(0)).toBe(0);
    expect(withBook(5)).toBe(5);
    expect(withBook(10)).toBe(10);
    expect(stat([ENCICLOPEDIA_REVISADA], { shield: ENCICLOPEDIA_REVISADA }).aspdPercent).toBeFalsy();
  });

  it('Absorvedor Mágico 460005 raises every magic element by 3%, and by 7% more at +12', () => {
    const plain = stat([ABSORVEDOR_MAGICO], { shield: ABSORVEDOR_MAGICO });
    expect([plain.m_my_element_all, plain.mdef]).toEqual([3, 15]);

    const refined = stat([ABSORVEDOR_MAGICO], { shield: ABSORVEDOR_MAGICO, shieldRefine: 12 });
    expect([refined.m_my_element_all, refined.matk, refined.vct]).toEqual([10, 25, 5]);
  });

  it('Enciclopédia Editada 460006 raises physical damage by 3%, and by 7% more at +12', () => {
    const plain = stat([ENCICLOPEDIA_EDITADA], { shield: ENCICLOPEDIA_EDITADA });
    expect([plain.atkPercent, plain.mdef]).toEqual([3, 10]);

    const refined = stat([ENCICLOPEDIA_EDITADA], { shield: ENCICLOPEDIA_EDITADA, shieldRefine: 12 });
    expect([refined.atkPercent, refined.atk, refined.cri, refined.aspdPercent, refined.criDmg]).toEqual([10, 25, 3, 5, 10]);
  });

  it.each([
    [ABSORVEDOR_MAGICO, 'Absorvedor Mágico'],
    [ENCICLOPEDIA_EDITADA, 'Enciclopédia Editada'],
  ])('%i %s pays the Condensador set HP +10% / pós-conjuração -5%', (id) => {
    const paired = stat([id, ANEL_CONDENSADOR_MAGICO], { shield: id, accLeft: ANEL_CONDENSADOR_MAGICO });
    expect([paired.hpPercent, paired.acd]).toEqual([5 + 10, 5]);

    const alone = stat([id], { shield: id });
    expect([alone.hpPercent, alone.acd]).toEqual([0, 0]);
  });

  it('every Arena Noturna piece carries the DEF and DEFM its client footer prints', () => {
    const modelled = ARENA_NOTURNA.map((id) => {
      const flat = (db[id].script.mdef ?? []).filter((value: string) => /^-?\d+$/.test(value));

      return [id, { def: db[id].defense ?? 0, mdef: Number(flat[0] ?? 0) }];
    });

    expect(Object.fromEntries(modelled)).toEqual(Object.fromEntries(ARENA_NOTURNA.map((id) => [id, clientDefense(id)])));
  });
});

/**
 * The Escudos table of browiki's Bônus aleatórios section, transcribed line by line. Each
 * entry is [key, lowest value the wiki prints, highest]; a `[RAÇA]` entry is spelled with
 * Demônio standing in for the ten races, which the pools treat alike. The point of the
 * table is that a player who rolled any of these can enter it — so the list has to be
 * reachable from `createExtraOptionList` at both ends of its range.
 */
const SHIELD_ROLLS: [string, number, number][] = [
  // Linha 1 and Linha 2 share everything but their last entry.
  ['mdef', 3, 10],
  ['def', 30, 100],
  ['hp', 100, 1000],
  ['sp', 20, 200],
  ['subrace_demon', 2, 7],
  ['m_race_demon', 1, 5],
  ['p_race_demon', 1, 5],
  ['healPower', 5, 10],
  ['vct', 1, 5],
  ['aspdPercent', 1, 5],
  // Linha 3.
  ['aspd', 1, 1],
  ['m_race_demon', 5, 10],
  ['m_pene_race_demon', 30, 60],
  ['m_pene_class_normal', 30, 60],
  ['m_pene_class_boss', 30, 60],
  ['p_race_demon', 5, 10],
  ['p_pene_race_demon', 30, 60],
  ['p_pene_class_normal', 30, 60],
  ['p_pene_class_boss', 30, 60],
  ['acd', 1, 3],
];

describe('Arena Noturna shield roll pool', () => {
  const offered = new Set<string>();
  const collect = (nodes: any[]) => nodes.forEach((node) => (node.children ? collect(node.children) : offered.add(node.value)));
  collect(createExtraOptionList());

  it.each(SHIELD_ROLLS)('offers %s from %i to %i', (key, min, max) => {
    expect([offered.has(`${key}:${min}`), offered.has(`${key}:${max}`)]).toEqual([true, true]);
  });
});
