import { readFileSync } from 'node:fs';
import { ITEM_DB, wornBonus } from './__tests__/worn-bonus';

/**
 * `vct` — "Conjuração variável -N%", swept across the item database.
 *
 * https://issues.latam-tools.com.br/?card=aRrhDMn73JOgSNOtuWEX — Pedra de Encantamento 1
 * (4815) reduced variable cast by 4% while its own client text says 3%. Two sources that
 * can drift: the tooltip the panel prints comes from latam-items.json, the bonus the
 * engine applies from item.json's `script`. 4815's script was still the upstream figure
 * that ships with the record — its `description` is the Thai string saying 4%, and
 * divine-pride's per-server list puts LATAM, bRO and iRO at 3% against kRO/jRO/thRO's 4%.
 *
 * The sweep below is the point of this file, in the shape sp-cost-percent.spec.ts uses for
 * the same class of bug: nothing was comparing the two sides, so a one-point gap sat in the
 * data until a player noticed it. It runs over every record whose description states one
 * variable-cast figure and whose script declares one unconditional figure — the subset
 * where the two are directly comparable — and it is green with no exceptions list.
 *
 * It is deliberately narrower than the 704 records that carry the line at all. The rest
 * state a figure per refine rung or per pet loyalty tier, or gate it behind a set, so the
 * description and the script are not comparable number for number; the specs that own
 * those items drive them through the engine instead.
 */

const latam: Record<string, { name: string; description: string }> = JSON.parse(
  readFileSync('src/assets/demo/data/latam-items.json', 'utf8'),
);
const clean = (s: string) => (s ?? '').replace(/\^[0-9a-fA-F]{6}/g, '');
/**
 * Case- and accent-tolerant on purpose: the client prints the phrase three ways, and all
 * three are real data — "Conjuração variável -3%." on its own line, "Conjuração Variável
 * -5%." title-cased (24396 Greva Sombria Mágica), and a lowercase continuation mid-sentence
 * ("Ao equipar com Pedra de Oboro (Capa), conjuração variável -15%.", 311917).
 */
const LINE = /Conjura[çc][ãa]o vari[áa]vel\s*-\s*(\d+)%/gi;

const statedIn = (description: string) => [...clean(description).matchAll(LINE)].map((m) => Number(m[1]));

/** The entries of a script key, or an empty list when the record does not declare it. */
const entriesOf = (id: number | string): string[] => (ITEM_DB[id]?.script?.vct as string[]) ?? [];

/** An unconditional plain figure — no `===` refine rung, no `EQUIP_ID[...]`, no `---` ladder. */
const isPlain = (entry: string) => /^\d+$/.test(String(entry).trim());

/** Every record in the calculator whose pt-BR description states exactly one such line. */
const carriers = Object.keys(ITEM_DB)
  .filter((id) => latam[id] && statedIn(latam[id].description).length === 1)
  .map(Number)
  .sort((a, b) => a - b);

/** Of those, the ones whose script answers with exactly one unconditional figure. */
const comparable = carriers.filter((id) => entriesOf(id).length === 1 && isPlain(entriesOf(id)[0]));

describe('the variable-cast sweep', () => {
  it('finds the records whose description states a single figure', () => {
    expect(carriers.length).toBe(588);
    expect(comparable.length).toBe(167);
  });

  it('applies the figure the client prints, on every directly comparable record', () => {
    const wrong = comparable
      .filter((id) => Number(entriesOf(id)[0]) !== statedIn(latam[id].description)[0])
      .map((id) => `${id} ${latam[id].name}: script ${entriesOf(id)[0]} != texto ${statedIn(latam[id].description)[0]}`);
    expect(wrong).toEqual([]);
  });

  it('never points a set clause at an item the calculator cannot equip', () => {
    const dangling: string[] = [];
    for (const id of carriers) {
      for (const entry of entriesOf(id)) {
        for (const m of entry.matchAll(/EQUIP_ID\[([\d|&]+)\]/g)) {
          for (const partner of m[1].split(/[|&]+/).filter(Boolean)) {
            if (!ITEM_DB[partner]) dangling.push(`${id} -> EQUIP_ID[${partner}]`);
          }
        }
      }
    }
    expect(dangling).toEqual([]);
  });
});

describe('the values reach the engine', () => {
  it('4815 Pedra de Encantamento 1: -3, the figure its own tooltip states', () => {
    // 2995 Peça de DES Suplementar, the accessory the card was reported against.
    expect(wornBonus({ accRight: 2995, accRightEnchants: [4815] }).vct).toBe(13);
  });

  it('sums across pieces, as an ordinary bonus key does', () => {
    expect(wornBonus({ accRight: 2995, accLeft: 2995 }).vct).toBe(20);
  });
});
