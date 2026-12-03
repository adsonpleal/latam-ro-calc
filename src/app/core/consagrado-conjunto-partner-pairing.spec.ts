import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { itemAutoCastScripts, itemBonusScriptEntries } from 'src/app/models/item.model';
import { SKILL_DESC_BY_ID, resolveSkillById } from 'src/app/skills';
import { plainDescription } from './__tests__/refine-line';

/**
 * Which Conjunto weapon each Colar Consagrado clause belongs to, derived from the client
 * text instead of hand-written.
 *
 * The line pairs one necklace with four or five weapons, and every clause is gated on its
 * own partner id. Transcribing those ids by hand is where the pairing gets crossed: Amor
 * shipped the Huuma block's clauses gated on the Shuriken and vice versa, which the engine
 * resolves happily — a Shinkiro holding the Huuma was offered Infiltrar -> Kunai Rotatória,
 * a proc that weapon does not grant.
 *
 * The invariant that catches it: a clause gated on weapon W must name a skill that W's own
 * Conjunto block names. Each block states its partner on its header line, so the join needs
 * no table here — only the weapon's own name.
 *
 * It catches a crossing only between blocks that name *different* skills. Amizade's Harpa
 * and Chicote both grant skill 5356, so a swap between those two would pass.
 *
 * `ragassets-october-items.spec.ts` pins the stored numbers and the refine/grade gating;
 * `consagrado-skill-use-autocasts.spec.ts` pins that the engine prices the proc.
 */

const db = JSON.parse(readFileSync('src/assets/demo/data/item.json', 'utf8')) as Record<string, any>;
const latam = JSON.parse(readFileSync('src/assets/demo/data/latam-items.json', 'utf8')) as Record<string, any>;

const NECKLACES = Array.from({ length: 9 }, (_, index) => 491111 + index);

/** The client's own pt-BR name for a skill id, as the set blocks spell it between brackets.
 *  A few catalog entries carry no `label` (Infiltrar, for one); there the description's
 *  first line is the name, minus the English name the client appends to some of them. */
function skillName(id: number): string {
  const described = plainDescription(SKILL_DESC_BY_ID[id] ?? '').split('\n')[0].split(' (')[0];
  return resolveSkillById(id)?.name ?? described.trim();
}

/** The `Conjunto` blocks of a necklace's pt-BR description, header line included. */
function conjuntoBlocks(itemId: number): string[] {
  return plainDescription(latam[itemId].description).split('Conjunto\n').slice(1)
    .map((chunk) => chunk.split(/-{5,}/)[0].split('Tipo: ')[0]);
}

/** Every partner an `EQUIP_ID[a||b]` gate names. */
const gatedWeapons = (value: string) =>
  (/EQUIP_ID\[([^\]]+)\]/.exec(value)?.[1] ?? '').split(/&&|\|\|/).filter(Boolean);

interface Clause {
  weapon: string;
  /** One skill the clause names: a bonus's own skill, or a rule's proc or its trigger. */
  skill: number;
  what: string;
}

/** Every partner-gated clause of a necklace, one row per (weapon, skill it names). */
function clauses(itemId: number): Clause[] {
  const script = db[itemId].script;
  const out: Clause[] = [];
  const add = (gates: string[], skills: number[], what: string) => {
    for (const value of gates) for (const weapon of gatedWeapons(value)) {
      for (const skill of skills) out.push({ weapon, skill, what });
    }
  };

  for (const rule of itemAutoCastScripts(script)) {
    // Both fields carry the gate, and this fix had to correct both: read them alike.
    add([...rule.skillLevel, ...rule.chance] as string[],
      rule.trigger === 'skill-use' ? [rule.triggerSkillId, rule.skillId] : [rule.skillId],
      `autoCast ${rule.skillId}`);
  }
  for (const [key, values] of itemBonusScriptEntries(script)) {
    // Skill-keyed bonuses only: a bare id is damage, `cd__<id>` is cooldown. A clause that
    // names no skill (hpDrain, atkPercent) has nothing for this invariant to match on.
    const skill = /^(?:cd__)?(\d+)$/.exec(key)?.[1];
    if (skill) add(values, [+skill], `key ${key}`);
  }
  return out;
}

describe('Colares Consagrados', () => {
  it.each(NECKLACES)('%i gates every Conjunto clause on the weapon whose set block names that skill', (itemId) => {
    const blocks = conjuntoBlocks(itemId);
    const found = clauses(itemId);
    expect(found.length, 'no partner-gated clause to check').toBeGreaterThan(0);

    for (const clause of found) {
      const weaponName = latam[clause.weapon]?.name;
      expect(weaponName, `${clause.what}: weapon ${clause.weapon} is not in latam-items.json`).toBeTruthy();
      const block = blocks.find((text) => text.includes(weaponName));
      expect(block, `${clause.what}: no Conjunto block names weapon ${clause.weapon}`).toBeTruthy();
      expect(block, `${clause.what} is gated on ${weaponName}, whose set block never mentions `
        + `[${skillName(clause.skill)}]`).toContain(`[${skillName(clause.skill)}]`);
    }
  });

  // The two clauses of Amor that name no skill, so the invariant above cannot see them —
  // and both were crossed by the same bug. Everything else about that pairing is covered,
  // here and in the two neighbouring specs.
  it('gives Amor the HP drain with the Huuma and the physical damage with the Shuriken', () => {
    expect(db[491117].script.hpDrain).toContain('EQUIP_ID[650022]7');
    expect(db[491117].script.atkPercent).toEqual(['EQUIP_ID[650021]10']);
  });
});
