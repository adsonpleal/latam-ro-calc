import { describe, expect, it } from 'vitest';
import { ASPD_CAP } from 'src/app/utils';
import { ShadowChaser } from './ShadowChaser';
import { SuperNovice } from './SuperNovice';

/**
 * "Vel.Atq %" — the percentage attack-speed bonus, and the one property it owes the
 * player: more of it never means less VelAtq.
 *
 * `calcAspd` spends a percentage bonus on the room left between the build's own base
 * VelAtq and 195. A build with enough AGI runs past 195 unaided, and that distance used
 * to be read as a signed difference: it went negative, the bonus scaled it, and equipment
 * that ADDS attack speed took VelAtq away. Reported as "ASPD não aumenta ao colocar carta
 * Cenere no manto replicador +11" (tracker n6vaoExfL7IRa7yRsDWb) — the card pays 2% per 10
 * base AGI plus another 15% through the cape's own set clause, and the pair read one point
 * SLOWER than wearing no card at all.
 *
 * The figures below are the reported build's own: 281 total AGI, 101 DES, a katar and a
 * Poção da Concentração, at the +50% the cape carries alone and the +115% it carries with
 * the card. Before the clamp those read 193 and 192.
 */

/** Minimal Weapon stub for calcAspd: it only reads `.data` and `.isAllowShield()`. */
const weaponOf = (subTypeName: string) =>
  ({ data: { subTypeName, rangeType: 'melee' }, isAllowShield: () => true } as any);

/** Everything calcAspd asks for that no test here varies. */
const QUIET_ASPD_INPUT = {
  weapon2: undefined as any,
  isEquipShield: false,
  aspd: 0,
  potionAspdPercent: 0,
  skillAspd: 0,
  skillAspdPercent: 0,
  decreaseSkillAspdPercent: 0,
};

/** The real calcAspd, with only the percentage bonus and AGI varying. */
const aspdAt = (aspdPercent: number, totalAgi: number, totalDex = 101) =>
  new SuperNovice().calcAspd({
    ...QUIET_ASPD_INPUT,
    weapon: weaponOf('Katar'),
    aspdPercent,
    totalAgi,
    totalDex,
    potionAspds: [645], // Poção da Concentração, +4 — the reported build had one running
  });

describe('a percentage attack-speed bonus is never a penalty', () => {
  it('does not lower VelAtq on the reported build, whose base already passes the ceiling', () => {
    expect(aspdAt(0, 281)).toBe(ASPD_CAP);
    expect(aspdAt(50, 281)).toBe(ASPD_CAP); // the cape alone
    expect(aspdAt(115, 281)).toBe(ASPD_CAP); // the cape plus the card and its set clause
  });

  it('stays monotonic across the whole range, at every AGI', () => {
    for (const agi of [1, 60, 100, 150, 200, 250, 281, 400]) {
      let previous = aspdAt(0, agi);
      for (let percent = 5; percent <= 200; percent += 5) {
        const current = aspdAt(percent, agi);
        expect(current, `AGI ${agi}, Vel.Atq +${percent}%`).toBeGreaterThanOrEqual(previous);
        previous = current;
      }
    }
  });
});

describe('below the ceiling the bonus still buys its share of the distance', () => {
  // The clamp must not flatten the case it does not apply to: at 100 AGI this build sits
  // under 195, so a percentage still converts into points.
  it('pays out on a build with room left', () => {
    expect(aspdAt(50, 100)).toBeGreaterThan(aspdAt(0, 100));
    expect(aspdAt(100, 100)).toBeGreaterThan(aspdAt(50, 100));
  });

  it('never exceeds the VelAtq cap', () => {
    expect(aspdAt(500, 100)).toBe(ASPD_CAP);
  });
});

/**
 * VelAtq is whole points, so a percentage worth less than one of them is worth nothing —
 * and that is the game's own answer, not a rounding slip of ours.
 *
 * Reported as "Bônus aleatório (Vel.Atq %) não está funcionando"
 * (issues.latam-tools.com.br/t/SSAkqqrzgSWYTsxCH711, by Desordeirando/Fabrino/Fanficno): Vel.Atq +5 % on a
 * shadow gauntlet and +3 % on a shadow shield moved the number by nothing at all. The
 * roll does reach the engine — random-option-reaches-engine.spec.ts sweeps the whole
 * picker for that — and the VelAtq breakdown does list it as "Bônus Aleatórios +8%". It
 * buys `(195 − base) × 8%` points, which on a geared build with some 11 points of room is
 * 0,88, and the floor in calcAspd makes that +0. The gold potion they added next DID move
 * the number, because a potion is scaled by AGI into the BASE VelAtq and never passes
 * through this term.
 *
 * irowiki.org/wiki/ASPD writes the term as `Equip ASPD % = [ { 195 − Base ASPD } × Total
 * of Equip ASPD Mod ]`, "Round down to 1 decimal", which would have paid 0,8 of a point
 * here. The recordings say otherwise, and they outrank the wiki: every ZC_PAR_CHANGE
 * SP_ASPD this repository pins is a multiple of 10 — amotion 550, 480, 300, 260, 230,
 * 210, that is `(200 − VelAtq) × 10` for a whole VelAtq. Carrying the tenth through made
 * the Hyper Novice recording read amotion 543 against its recorded 550, and the Soul
 * Ascetic one 292 against 300; in both the server itself dropped a fraction of 0,7 and
 * 0,8. The server floors, so this does too.
 *
 * @see HyperNovice.replay.spec.ts, SoulAscetic.exorcism-gear-states.spec.ts
 */
describe('a percentage worth less than one point is worth nothing, as in game', () => {
  /** The reporter's shape: a dagger Renegado with no potion running. */
  const daggerAspd = (aspdPercent: number, totalAgi: number) =>
    new ShadowChaser().calcAspd({
      ...QUIET_ASPD_INPUT,
      weapon: weaponOf('Dagger'),
      aspdPercent,
      totalAgi,
      totalDex: 120,
      potionAspds: [],
    });

  it("leaves the reporter's 8% at +0 on a build with 11 points of room", () => {
    // 11 × 0,08 = 0,88 of a point. Carry irowiki's tenth through and this reads 184,8.
    expect(daggerAspd(0, 160)).toBe(184);
    expect(daggerAspd(8, 160)).toBe(184);
  });

  it('pays that same 8% in full on a build with room to spend it', () => {
    // 20 points of room at 100 AGI: 20 × 0,08 = 1,6 -> +1.
    expect(daggerAspd(0, 100)).toBe(175);
    expect(daggerAspd(8, 100)).toBe(176);
  });
});
