import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SKILL_META } from '../../skills/skill-meta.generated';

/**
 * The "de Apoio" booster weapons were imported with the upstream scripts and never read
 * against the LATAM client text. Several of them silently dropped one of the skills or
 * properties their description names — the Báculo de Apoio Mágico gave nothing to
 * [Impacto Espiritual] nor to Fantasma magic, for instance.
 *
 * Every skill named in a "Dano de [..] +N%" line, and every property named in a
 * "Dano mágico de propriedade .." line, must be keyed in the weapon's script.
 */

const items = JSON.parse(readFileSync('src/assets/demo/data/item.json', 'utf8'));
const latam = JSON.parse(readFileSync('src/assets/demo/data/latam-items.json', 'utf8'));

const idByLabel = new Map<string, number>(
  Object.values(SKILL_META as Record<string, { id: number; label: string }>).map((s) => [s.label, s.id]),
);
// The item text misspells the skill the skill table calls "Castigo de Nerthus".
idByLabel.set('Castigo de Nerhtus', idByLabel.get('Castigo de Nerthus'));

const ELEMENT_KEY: Record<string, string> = {
  Neutro: 'neutral',
  Água: 'water',
  Terra: 'earth',
  Fogo: 'fire',
  Vento: 'wind',
  Veneno: 'poison',
  Sagrado: 'holy',
  Sombrio: 'dark',
  Fantasma: 'ghost',
};

const clean = (description: string) => description.replace(/\^[0-9a-fA-F]{6}/g, '');

const weapons = Object.entries(latam)
  .filter(([id, l]: [string, any]) => / de Apoio/.test(l.name ?? '') && items[id]?.itemTypeId === 1)
  .map(([id, l]: [string, any]) => {
    // The "Conjunto" block belongs to the set, which is keyed with its own condition.
    const lines = clean(l.description).split('Conjunto')[0].split('\n');
    const skills = new Set<string>();
    const elements = new Set<string>();
    for (const line of lines) {
      if (/^Dano de \[/.test(line)) for (const m of line.matchAll(/\[(.+?)\]/g)) skills.add(m[1]);
      const prop = line.match(/dano mágico de propriedade (.+?) \+\d+%/i);
      if (prop) for (const name of prop[1].split(/, | e /)) elements.add(name.trim());
    }
    return { id, name: l.name as string, script: items[id].script ?? {}, skills: [...skills], elements: [...elements] };
  });

describe('Apoio weapons — the script covers what the description names', () => {
  it('finds the 39 booster weapons', () => {
    expect(weapons.length).toBe(39);
  });

  it('keys every skill of the "Dano de [..]" lines', () => {
    const missing = weapons.flatMap((w) =>
      w.skills
        .filter((label) => !idByLabel.has(label) || !(String(idByLabel.get(label)) in w.script))
        .map((label) => `${w.id} ${w.name}: ${label}`),
    );
    expect(missing).toEqual([]);
  });

  it('keys every property of the "Dano mágico de propriedade" lines, and no other', () => {
    const wrong = weapons
      .filter((w) => w.elements.length > 0)
      .filter((w) => {
        const declared = Object.keys(w.script)
          .filter((k) => k.startsWith('m_my_element_') && k !== 'm_my_element_all')
          .sort();
        const promised = w.elements.map((e) => `m_my_element_${ELEMENT_KEY[e]}`).sort();
        return declared.join() !== promised.join();
      })
      .map((w) => `${w.id} ${w.name}`);
    expect(wrong).toEqual([]);
  });

  it('Báculo de Apoio Mágico pays [Impacto Espiritual] and Fantasma like its other two', () => {
    const { script } = items[640010];
    expect(script['2202']).toEqual(script['2204']);
    expect(script['m_my_element_ghost']).toEqual(script['m_my_element_water']);
  });

  /**
   * "Habilita [skill] nv.N" is the script key `enable_skill__<id>`, which the Superaprendiz
   * gates [Ofensiva Fatal] and [Onda Psíquica] on. Every item whose description grants one
   * of the two must declare it, or the skill reads as unavailable with that item equipped.
   */
  it('every item that enables [Ofensiva Fatal] or [Onda Psíquica] declares the grant', () => {
    const GRANT = /Habilita \[(Ofensiva Fatal|Onda Psíquica)\] nv\.(\d+)/g;
    const missing = Object.entries(latam).flatMap(([id, l]: [string, any]) =>
      [...clean(l.description ?? '').matchAll(GRANT)]
        .filter(([, label, level]) => {
          const grants: string[] = items[id]?.script?.[`enable_skill__${idByLabel.get(label)}`] ?? [];
          return !grants.some((g) => g.endsWith(`===${level}`));
        })
        .map(([, label, level]) => `${id} ${l.name}: ${label} nv.${level}`),
    );
    expect(missing).toEqual([]);
  });
});
