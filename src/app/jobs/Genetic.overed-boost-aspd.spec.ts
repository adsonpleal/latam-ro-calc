import { describe, expect, it } from 'vitest';
import { SKILL_ID_BY_NAME } from '../skills';
import { skillDescHtml } from '../utils/pretty-item-desc';
import { engineHitsPerSec } from '../utils/aspd-hits-per-sec';
import { Genetic } from './Genetic';
import { Biolo } from './Biolo';
import { Creator } from './Creator';

/**
 * Superestimular (MH_OVERED_BOOST 8023) as what it does to the HOMUNCULUS MASTER — the
 * second half of tracker card `Y4nR9DztDpJtPSzzwtPZ`, reported by Kharuuldan, who filed it
 * as "habilidade do homunculus S Eira". It is Eira's: the client description names her, and
 * rAthena lists MH_OVERED_BOOST under Eira alone in `db/re/homunculus_db.yml`.
 *
 * The client's own table for 8023 is the whole skill:
 *
 *   "Substitui a Esquiva e a velocidade de ataque do mestre e da Eira por alguns segundos."
 *   Nível l Esquiva l Velocidade de ataque -> 440/182, 480/184, 520/186, 560/188, 600/190.
 *
 * https://browiki.org/wiki/Superestimular gives the same two columns under "Mestre e
 * Homunculus" and states the replacement outright, and rAthena computes both from the level
 * (`val2 = 400 + 40 * val1`, `val3 = 180 + 2 * val1`), hands the status to the master as
 * well as to the homunculus, and spends them as fixed values rather than bonuses.
 *
 * Only the Vel.Atq column is modelled, because only it moves a number this simulator
 * reports — see the row in Genetic.ts for why the Esquiva column and the Eira's own DEF
 * -50% are left out.
 */

/** Minimal Weapon stub for calcAspd: it reads `.data` and `.isAllowShield()` only. */
const weaponOf = (subTypeName: string) =>
  ({ data: { subTypeName, rangeType: 'melee' }, isAllowShield: () => true } as any);

const ASPD_INPUT = {
  weapon: weaponOf('Axe'), weapon2: undefined as any, isEquipShield: false,
  aspd: 0, aspdPercent: 0, totalAgi: 0, totalDex: 0,
  potionAspds: [], potionAspdPercent: 0, skillAspd: 0, skillAspdPercent: 0,
  decreaseSkillAspdPercent: 0,
};

const aspdOf = (over: Record<string, number>) => new Biolo().calcAspd({ ...ASPD_INPUT, ...over });
const row = (cls: { activeSkills: readonly { name: string; dropdown: readonly any[] }[] }) =>
  cls.activeSkills.find((skill) => skill.name === 'Overed Boost');

describe('Superestimular', () => {
  it('is the Eira skill (8023) and its client description says so', () => {
    expect(SKILL_ID_BY_NAME['Overed Boost']).toBe(8023);
    expect(row(new Genetic())!.dropdown).toBeDefined();

    const desc = skillDescHtml(8023);
    expect(desc).toContain('Substitui a Esquiva e a velocidade de ataque');
    expect(desc).toContain('do mestre e da Eira');
    expect(desc).toMatch(/\[Nv 5\]:\s*(<[^>]+>)*600(<[^>]+>)*\s*(<[^>]+>)*\s*l\s*(<[^>]+>)*190/);
  });

  it('carries the Vel.Atq column of the client table over its five levels', () => {
    const offered = row(new Genetic())!.dropdown.filter((option) => option.isUse);
    // The class catalog sorts its rows, so only the set of options has to match.
    expect(offered.map((option) => option.bonus.aspdFixed).sort((a: number, b: number) => a - b))
      .toEqual([182, 184, 186, 188, 190]);
    expect(offered.every((option) => Object.keys(option.bonus).length === 1)).toBe(true);
  });

  /**
   * The mechanic the card turns on. Every other attack-speed source in the catalog adds to
   * the computed Vel.Atq; this one takes its place, which is only visible when the build
   * would have landed somewhere else on its own.
   */
  it('replaces the computed Vel.Atq instead of adding to it', () => {
    const bare = aspdOf({});
    expect(bare).toBeLessThan(182);
    expect(aspdOf({ aspdFixed: 182 })).toBe(182);

    // Not additive: the skill does not carry the build's own Vel.Atq with it.
    expect(aspdOf({ aspdFixed: 182 })).not.toBe(bare + 182);

    // And it swallows what the sheet would otherwise have contributed, flat and percentage
    // alike — those feed the sum it replaces.
    expect(aspdOf({ aspdFixed: 182, aspd: 20, aspdPercent: 50, totalAgi: 120 })).toBe(182);
  });

  /**
   * The consequence worth stating: Nv 5 pins Vel.Atq at 190, under the 193 ceiling, so a
   * build already parked at the cap comes out SLOWER with the buff up. That is the skill,
   * and the row says so.
   */
  it('pulls a capped build down to 190 at Nv 5', () => {
    const capped = aspdOf({ totalAgi: 300, totalDex: 150, aspdPercent: 100 });
    expect(capped).toBe(193);

    const boosted = aspdOf({ totalAgi: 300, totalDex: 150, aspdPercent: 100, aspdFixed: 190 });
    expect(boosted).toBe(190);
    expect(boosted).toBeLessThan(capped);
    expect(engineHitsPerSec(boosted)).toBeLessThan(engineHitsPerSec(capped));
  });

  it('never beats the class Vel.Atq ceiling', () => {
    expect(aspdOf({ aspdFixed: 400 })).toBe(193);
  });

  /**
   * Eira is a Homunculus S, which only the Geneticista line raises, so the row sits beside
   * Piroclástico there and the Cientista inherits it. The Criador, which cannot have one,
   * is not offered it.
   */
  it('is offered to the Geneticista and the Cientista, not to the Criador', () => {
    expect(row(new Genetic())).toBeDefined();
    expect(row(new Biolo())).toBeDefined();
    expect(row(new Creator())).toBeUndefined();
  });
});
