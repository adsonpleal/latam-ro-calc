import { describe, expect, it } from 'vitest';
import itemDb from '../../assets/demo/data/item.json';
import latamDb from '../../assets/demo/data/latam-items.json';
import { ItemSubTypeId } from './item-sub-type.enum';

/**
 * The pet picker lists the eggs item.json carries, so an egg the LATAM client ships with
 * no item.json record simply does not exist in the calculator. Ovo de Angelgolt (9170)
 * was missing that way (card hLMke4ZklSCWOcSa2ZqV), and so were four more found by the
 * check below: Marionete Demoníaca, Poltergeist Sangrento, Relógio and Celine Kimi.
 *
 * The first test keeps the two sources together, so the next egg a client sync brings in
 * fails here instead of waiting for a player to notice. The second pins each new record
 * to its client description, quoted beside it.
 */

const items = itemDb as Record<string, { itemSubTypeId: number; script: Record<string, unknown> }>;
const latam = latamDb as Record<string, { name: string; description?: string }>;

/** A pet egg with a bonus: typed "Ovo de Mascote" and carrying at least one tier line. */
const isBonusEgg = (description = '') =>
  description.includes('Tipo: ^777777Ovo de Mascote') && description.includes('Na Lealdade');

describe('pet eggs', () => {
  it('has an item.json pet record for every LATAM egg that grants a bonus', () => {
    const missing = Object.entries(latam)
      .filter(([, item]) => isBonusEgg(item.description))
      .filter(([id]) => items[id]?.itemSubTypeId !== ItemSubTypeId.Pet)
      .map(([id, item]) => `${id} ${item.name}`);
    expect(missing).toEqual([]);
  });

  const tiers = (...values: [tier: number, value: number][]) =>
    values.map(([tier, value]) => `LOYALTY[${tier}]===${value}`);

  it.each([
    {
      // Baixa/Baixíssima: Conjuração variável -2%. Nenhuma: -3%.
      // Normal: -4%, Dano mágico de propriedade Sagrado +3%. Alta: -5%, Sagrado +5%.
      id: 9170,
      line: 'Conjuração variável -5%',
      script: { vct: tiers([1, 2], [2, 3], [3, 4], [4, 5]), m_my_element_holy: tiers([3, 3], [4, 5]) },
    },
    {
      // Baixa/Baixíssima: Conjuração variável -1%. Nenhuma: -2%.
      // Normal: -3%, Resistência à propriedade Neutro +1%. Alta: -3%, Neutro +2%.
      id: 9178,
      line: 'Resistência à propriedade Neutro +2%',
      script: { vct: tiers([1, 1], [2, 2], [3, 3], [4, 3]), subele_neutral: tiers([3, 1], [4, 2]) },
    },
    {
      // Baixa/Baixíssima: CRÍT +3. Nenhuma: CRÍT +5, Dano físico corpo a corpo +1%.
      // Normal: CRÍT +7, corpo a corpo +2%. Alta: CRÍT +9, corpo a corpo +3%.
      id: 9180,
      line: 'Dano físico corpo a corpo +3%',
      script: { cri: tiers([1, 3], [2, 5], [3, 7], [4, 9]), melee: tiers([2, 1], [3, 2], [4, 3]) },
    },
    {
      // Normal: Velocidade de ataque +1%. Alta: Esquiva +3, Velocidade de ataque +1%.
      id: 9190,
      line: 'Esquiva +3',
      script: { aspdPercent: tiers([3, 1], [4, 1]), flee: tiers([4, 3]) },
    },
    {
      // Dano físico e mágico contra oponentes de todas as propriedades +2/+3/+4/+5% by tier;
      // Conjuração variável -1/-2/-3% from Nenhuma; Pós-conjuração -1/-2% from Normal.
      id: 9195,
      line: 'Dano físico e mágico contra oponentes de todas as propriedades +5%',
      script: {
        p_element_all: tiers([1, 2], [2, 3], [3, 4], [4, 5]),
        m_element_all: tiers([1, 2], [2, 3], [3, 4], [4, 5]),
        vct: tiers([2, 1], [3, 2], [4, 3]),
        acd: tiers([3, 1], [4, 2]),
      },
    },
  ])('models egg $id as its client description reads', ({ id, line, script }) => {
    expect(latam[id].description).toContain(line);
    expect(items[id].script).toEqual(script);
  });
});
