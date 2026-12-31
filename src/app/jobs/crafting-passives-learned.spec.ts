/**
 * The three crafting passives the Criação panel reads — card uEik1SuGqvMlFbPEiPHH.
 *
 * Their levels are a fact about the character, not a choice about one craft, so they are
 * rows in "Aprenda para ganhar bônus" like every other learned level, and the panel reads
 * them off the build. Three things have to hold for that to work, and none of them is
 * visible from the panel's own code:
 *
 *  - each passive is on the Alquimista line, so Bioquímico and Biólogo inherit it;
 *  - each one starts at its highest level, because anyone pricing a craft has the skill
 *    maxed and a chance computed at Nv.0 answers a question nobody asked;
 *  - each name resolves to the id the client uses, which is the whole of what makes a
 *    replay import the level (`applyLearnedSkills` looks the name up in `SKILL_ID_BY_NAME`).
 *
 * Sources, read 30/12/2026: bROWiki `/Pesquisa_de_Poções` (AM_LEARNINGPOTION, 10 levels),
 * `/Proteção_Química_Total` (CR_FULLPROTECTION, 5) and `/Mudança_de_Planos` (HVAN_INSTRUCT,
 * 5 — a Vanilmirth skill, which is why no replay can ever carry it).
 */
import { describe, expect, it } from 'vitest';
import { Creator } from './Creator';
import { Genetic } from './Genetic';
import { Biolo } from './Biolo';
import { SKILL_ID_BY_NAME } from '../skills';

const PASSIVES = [
  { name: 'Learning Potion', id: 227, maxLevel: 10 },
  { name: 'Full Chemical Protection', id: 479, maxLevel: 5 },
  { name: 'Instruction Change', id: 8015, maxLevel: 5 },
];

const rowOf = (job: any, name: string) =>
  (job.passiveSkills ?? []).find((skill: any) => skill.name === name);

describe('the crafting passives the Criação panel reads', () => {
  for (const passive of PASSIVES) {
    describe(passive.name, () => {
      it('is a learnable row on the Alquimista line, and so on everything below it', () => {
        for (const job of [new Creator(), new Genetic(), new Biolo()]) {
          expect(rowOf(job, passive.name), `${job.constructor.name} is missing it`).toBeTruthy();
        }
      });

      it('starts at its highest level rather than at 0', () => {
        const row = rowOf(new Creator(), passive.name);
        expect(row.startsMaxed).toBe(true);
        const levels = (row.dropdown ?? []).map((option: any) => option.value);
        expect(Math.max(...levels)).toBe(passive.maxLevel);
      });

      it('resolves to the id the client uses, which is what lets a replay import it', () => {
        expect(SKILL_ID_BY_NAME[passive.name]).toBe(passive.id);
      });
    });
  }
});
