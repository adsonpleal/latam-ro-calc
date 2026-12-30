import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AbyssChaser, CharacterBase, ElementalMaster, RuneKnight, Scholar, ShadowChaser, Sorcerer } from 'src/app/jobs';
import { createMainModel } from 'src/app/utils';
import { equipStatusOf, makeCalculator } from './__tests__/make-calculator';

/**
 * The three Shadow pieces that trade an active skill for attack speed. All three print the
 * same three clauses in the LATAM client, word for word:
 *
 *   Ao usar [<habilidade>]: Ativa um [efeito] por 50 segundos.
 *   Efeito: A cada refino: Velocidade de ataque +1%.
 *           Refino +7 ou mais: Velocidade de ataque +1.
 *           Refino +9 ou mais: Velocidade de ataque +1 adicional.
 *
 * So +9 is ASPD% +9 **and** flat ASPD +2 — the two thresholds add, the second does not
 * replace the first. That reading comes from the client text itself, in all three languages
 * the game publishes ("Refino +9 o más ... +1 adicional" / "Refine +9 or higher ... +1
 * additional"), which `clientClauses` below re-reads from the item tables on every run.
 *
 * 24308 Escudo Sombrio de Renegado shipped with none of it: reported by BatiCastei on
 * https://issues.latam-tools.com.br/t/yMuMAXK1hHEdjxCNFxas, where ticking Desejo das
 * Sombras moved ATQM (the skill's own +50) and left Vel.Atq where it was. Its two siblings
 * already carried the effect, which is where the spelling of the script comes from.
 */

const db = JSON.parse(readFileSync('src/assets/demo/data/item.json', 'utf8'));
const latam = JSON.parse(readFileSync('src/assets/demo/data/latam-items.json', 'utf8'));
const latamEs = JSON.parse(readFileSync('src/assets/demo/data/latam-items-es.json', 'utf8'));
const latamEn = JSON.parse(readFileSync('src/assets/demo/data/latam-items-en.json', 'utf8'));

type Piece = {
  id: number;
  name: string;
  slot: 'shadowArmor' | 'shadowShield';
  skill: string;
  Job: new () => CharacterBase;
};

const SABIO: Piece = {
  id: 24278, name: 'Malha Sombria de Sábio', slot: 'shadowArmor', skill: 'Auto Spell', Job: Scholar,
};
const RENEGADO: Piece = {
  id: 24308, name: 'Escudo Sombrio de Renegado', slot: 'shadowShield', skill: 'Shadow Spell', Job: ShadowChaser,
};

/** The two whose enabling skill the buff panel can actually switch on — see below for the third. */
const SWITCHABLE: Piece[] = [
  { id: 24301, name: 'Escudo Sombrio de Cavaleiro Rúnico', slot: 'shadowShield', skill: 'Enchant Blade', Job: RuneKnight },
  RENEGADO,
];

const ALL_THREE = [SABIO, ...SWITCHABLE];

/** The piece's bonus with `skillLevel` of its enabling skill selected (0 = not cast). */
function aspdOf(piece: Piece, refine: number, skillLevel: number): { aspd: number; aspdPercent: number } {
  const cls = new piece.Job();
  const skills = cls.setLearnSkills({
    passiveSkillIds: cls.passiveSkills.map(() => 0),
    activeSkillIds: cls.activeSkills.map((skill) => (skill.name === piece.skill ? skillLevel : 0)),
  }).getSkillBonusAndName();
  const calc = makeCalculator(db, cls)
    .setLearnedSkills(skills.learnedSkillMap)
    .setUsedSkillNames(skills.activeSkillNames);
  const model = {
    ...createMainModel(), level: 232, jobLevel: 48,
    [piece.slot]: piece.id, [`${piece.slot}Refine`]: refine,
  };
  const bonus = equipStatusOf(calc, model);

  return { aspd: bonus.aspd ?? 0, aspdPercent: bonus.aspdPercent ?? 0 };
}

/** How many of the three clauses the client still prints, per language. */
function clientClauses(id: number): Record<string, number> {
  const count = (text: string) => [
    /A cada refino|Por cada refino|Per refine/,
    /Refino \+7 ou mais|Refino \+7 o m[áa]s|Refine \+7 or higher/,
    /Refino \+9 ou mais|Refino \+9 o m[áa]s|Refine \+9 or higher/,
  ].filter((clause) => clause.test(text)).length;

  return {
    pt: count(latam[id].description),
    es: count(latamEs[id].description),
    en: count(latamEn[id].description),
  };
}

describe('Shadow gear that grants attack speed while its skill is up', () => {
  it.each(ALL_THREE)('keeps all three client clauses on $name', ({ id }) => {
    expect(clientClauses(id)).toEqual({ pt: 3, es: 3, en: 3 });
  });

  it.each(SWITCHABLE)('pays $name nothing until the skill is cast', (piece) => {
    for (const refine of [0, 5, 7, 9, 11, 20]) {
      expect(aspdOf(piece, refine, 0), `+${refine}`).toEqual({ aspd: 0, aspdPercent: 0 });
    }
  });

  it.each(SWITCHABLE)('stacks both refine thresholds on top of the per-refine % for $name', (piece) => {
    for (const refine of [0, 1, 5, 6, 7, 8, 9, 10, 11, 15]) {
      expect(aspdOf(piece, refine, 10), `+${refine}`).toEqual({
        aspdPercent: refine,
        aspd: (refine >= 7 ? 1 : 0) + (refine >= 9 ? 1 : 0),
      });
    }
  });

  /**
   * The sweep above runs the shield on the Renegado, but the card was filed from a Caçador
   * do Abismo — the shield stays equipped through the fourth class, and the toggle has to
   * come with it. `AbyssChaser` inherits Desejo das Sombras rather than redeclaring it, so
   * this is the assertion that would break if the fourth class ever grew a list of its own.
   */
  it('keeps the effect on the Caçador do Abismo, the class that reported it', () => {
    // The card's own setup: Escudo Sombrio de Renegado +9, Desejo das Sombras Nv 10.
    expect(aspdOf({ ...RENEGADO, Job: AbyssChaser }, 9, 10)).toEqual({ aspd: 2, aspdPercent: 9 });
  });

  /**
   * 24278's script is spelled the same way but can never fire: Desejo Arcano is modelled as
   * a *passive* in all three classes that have it, so there is no buff row to tick and
   * `ACTIVE_SKILL[Auto Spell]` matches nothing. Left as it is on purpose — paying it off the
   * learned level would be wrong (the client asks for the buff to be up, not merely known),
   * and promoting it to a toggle is a decision about three classes, not about this shield.
   *
   * This pins the cause rather than the symptom: the day Desejo Arcano becomes an active
   * skill, this test fails and points at the armor that has been waiting for it.
   */
  it('leaves the Sábio armor inert while Desejo Arcano is a passive', () => {
    for (const Job of [Scholar, Sorcerer, ElementalMaster]) {
      const cls = new Job();
      expect(cls.activeSkills.map((skill) => skill.name), Job.name).not.toContain('Auto Spell');
      expect(cls.passiveSkills.map((skill) => skill.name), Job.name).toContain('Auto Spell');
    }
    expect(aspdOf(SABIO, 9, 10)).toEqual({ aspd: 0, aspdPercent: 0 });
  });
});
