import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createMainModel } from 'src/app/utils';
import { getEnchants } from 'src/app/constants/enchant_item/_enchant_table';
import { equipStatusOf, makeCalculator } from './make-calculator';
import { plainDescription } from './refine-line';

/**
 * Slot 2 of the Invernais capes — 480159 Manto Invernal and 480160 Manta Invernal
 * (card XHDUXbTMvJerFhNBkegb, reported by YuukiiBr).
 *
 * bROWiki's "Apenas no Slot 2" table gives the Capa column three stones: Total, Dano and
 * Espelho. Only Dano (311111 `Ice_F_Orb_P_Full`) ever reached the calculator — the other
 * two had no item.json record at all, so the dropdown offered one option where the game
 * offers three. The Gray Wolf capes lost the same two stones for the same reason and were
 * fixed first; `gray-wolf-enchants.spec.ts` carries that pass.
 *
 * Both stones are resistance, which is why they were easy to leave behind: Total reduces
 * damage *taken* (`subclass_all` / `subele_all` / `subsize_all` / `subrace_all`, the four
 * keys 310579 Orbe Lupino - Total 1 already uses) and Espelho reduces reflected damage
 * (`reduceDamageReturn`, display only — see docs/item-json.md §3b).
 *
 * The values are the client's own pt-BR text; the refine ladder is asserted step by step
 * rather than through the +11 total, because a gate read off the wrong array element still
 * lands on the right total.
 *
 * @see https://browiki.org/wiki/Equipamentos_Invernais
 */

const db = JSON.parse(readFileSync('src/assets/demo/data/item.json', 'utf8'));
const latam = JSON.parse(readFileSync('src/assets/demo/data/latam-items.json', 'utf8'));

/** Flor Invernal (Total) and Flor Invernal (Espelho). */
const TOTAL = 311110;
const ESPELHO = 311112;
/** Flor Invernal (Dano), the one stone the slot already offered. */
const DANO = 311111;

const MANTO = 480159;
const MANTA = 480160;

/** `stone` in the cape's second enchant slot, at `refine`. */
function worn(stone: number, refine: number) {
  const calc = makeCalculator({ [MANTO]: db[MANTO], [stone]: db[stone] });
  return equipStatusOf(calc, {
    ...createMainModel(),
    level: 200,
    garment: MANTO,
    garmentRefine: refine,
    garmentEnchant2: stone,
  });
}

describe('Invernal capes, slot 2', () => {
  it('offers all three stones bROWiki lists for the Capa column', () => {
    for (const cape of [MANTO, MANTA]) {
      const pools = getEnchants(db[cape].aegisName);
      expect(pools, String(cape)).toHaveLength(4);
      expect(pools?.[1], String(cape)).toEqual(['Ice_F_Orb_Above', 'Ice_F_Orb_P_Full', 'Ice_F_Orb_M_Counter']);
    }
  });

  it('has a record behind every stone the two capes offer', () => {
    // An aegisName with nothing behind it drops out of the dropdown in silence, which is
    // exactly how Total and Espelho went missing in the first place.
    const known = new Set(Object.values(db).map((item: any) => item.aegisName));
    for (const cape of [MANTO, MANTA]) {
      const offered = (getEnchants(db[cape].aegisName) ?? []).flatMap((pool) => pool ?? []);
      expect(offered.filter((name) => !known.has(name)), String(cape)).toEqual([]);
    }
  });
});

describe('Flor Invernal (Total)', () => {
  it('pays the ungated +7% against normal and boss monsters', () => {
    expect(worn(TOTAL, 0)).toMatchObject({ subclass_all: 7 });
  });

  it.each([
    // The refines below each gate are in the list on purpose: a threshold read one element
    // off its own array still reaches the right figure at +11.
    [6, { subclass_all: 7, subele_all: 0, subsize_all: 0, subrace_all: 0 }],
    [7, { subclass_all: 7, subele_all: 7, subsize_all: 0, subrace_all: 0 }],
    [8, { subclass_all: 7, subele_all: 7, subsize_all: 0, subrace_all: 0 }],
    [9, { subclass_all: 7, subele_all: 7, subsize_all: 7, subrace_all: 0 }],
    [10, { subclass_all: 7, subele_all: 7, subsize_all: 7, subrace_all: 0 }],
    [11, { subclass_all: 7, subele_all: 7, subsize_all: 7, subrace_all: 7 }],
  ])('opens one resistance per gate at refine +%i', (refine, expected) => {
    expect(worn(TOTAL, refine)).toMatchObject(expected);
  });

  it('still matches the LATAM description it was read from', () => {
    const pt = plainDescription(latam[TOTAL].description);
    expect(latam[TOTAL].name).toBe('Flor Invernal (Total)');
    expect(pt).toContain('Resistência a monstros Normais e Chefes +7%.');
    expect(pt).toContain('Resistência a oponentes de todas as propriedades +7%.');
    expect(pt).toContain('Resistência a oponentes de todos os tamanhos +7%.');
    expect(pt).toContain('Resistência a monstros de todas as raças +7%.');
  });
});

describe('Flor Invernal (Espelho)', () => {
  it.each([
    [0, 4],
    [6, 4],
    [7, 8],
    [8, 8],
    [9, 13],
    [10, 13],
    // The +18% bROWiki prints for this stone is the whole ladder: 4 + 4 + 5 + 5.
    [11, 18],
  ])('reaches +%i%% reflected-damage resistance at refine +%i', (refine, expected) => {
    expect(worn(ESPELHO, refine).reduceDamageReturn).toBe(expected);
  });

  it('still matches the LATAM description it was read from', () => {
    const pt = plainDescription(latam[ESPELHO].description);
    expect(latam[ESPELHO].name).toBe('Flor Invernal (Espelho)');
    expect(pt).toContain('Resistência a danos refletidos +4%.');
    expect(pt).toContain('Resistência a danos refletidos +4% adicional.');
    expect(pt.match(/Resistência a danos refletidos \+5% adicional\./g)).toHaveLength(2);
  });

  it('is display only: it changes no damage', () => {
    // reduceDamageReturn has no stage in the damage pipeline (docs/item-json.md §3b), so
    // the same cape with Espelho and with Dano must differ only in Dano's own multipliers.
    const bare = worn(ESPELHO, 11);
    const damage = worn(DANO, 11);
    expect(bare.reduceDamageReturn).toBe(18);
    expect(damage.reduceDamageReturn || 0).toBe(0);
    expect(bare.melee || 0).toBe(0);
    expect(damage.melee).toBe(12);
  });
});
