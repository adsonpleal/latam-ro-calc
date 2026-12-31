import { describe, expect, it } from 'vitest';
import { PlayerTargetProfile } from 'src/app/core/pvp';
import { loadDatasetFromDisk } from '../data/dataset.node';
import { swapGear, listCandidates } from '../tools/slot-candidates';
import { buildProblems } from './legality';
import { resolveBuild } from './build-input';
import { buildShareUrl, toPreset } from './share';
import { solve } from './solve';

/** The MCP server has to read a ROS link the way the site does: same gate, same skill layer. */
const dataset = loadDatasetFromDisk();
const monster = Object.values(dataset.monsters)[0];
const catalog = dataset.ros().catalog;

const swordFor = (classId: number) => catalog.store.map(({ id }) => dataset.ros().items[id])
  .find((item) => item?.itemTypeId === 1 && item.itemLevel === 4
    && resolveBuild({ preset: { class: classId, rosMode: 1, weapon: item.id } }, dataset).model.weapon === item.id)!;
const weapon = swordFor(12);

const target: PlayerTargetProfile = {
  name: 'Alvo', level: 170, hp: 200_000, def: 0, softDef: 0, mdef: 0, softMdef: 0, res: 0, mres: 0, flee: 0,
  str: 1, agi: 1, dex: 1, vit: 1, int: 1, luk: 1, defenderBonus: {},
};

describe('a ROS build in the MCP server', () => {
  it('goes through the tournament’s gate, and says what it took out', () => {
    const rb = resolveBuild({ preset: { class: 12, rosMode: 1, level: 200, weapon: weapon.id, weaponRefine: 12, armor: 450127, pet: 9112 } }, dataset);

    expect(rb.model).toMatchObject({ level: 170, jobLevel: 60, weapon: weapon.id, weaponRefine: 4, armor: undefined });
    expect(rb.warnings.some((warning) => warning.startsWith('armor:'))).toBe(true);
    expect(rb.warnings.some((warning) => warning.startsWith('weaponRefine:'))).toBe(true);
    expect(rb.char.isRosMode).toBe(true);
    expect(buildProblems(rb, dataset)).toEqual([]);
  });

  it('comes back the same through its own share link', () => {
    const rb = resolveBuild({ preset: { class: 12, rosMode: 1, weapon: weapon.id, weaponRefine: 4, rosCart: { 12424: 3 } } }, dataset);
    const again = resolveBuild({ share: buildShareUrl(toPreset(rb.model, rb.char), 'https://example.test') }, dataset);

    expect(again.model).toMatchObject({ rosMode: 1, weapon: weapon.id, weaponRefine: 4, rosCart: { 12424: 3 } });
    expect(again.warnings).toEqual([]);
  });

  it('refuses a skill the tree does not reach', () => {
    const preset = { class: 6, rosMode: 1, rosSkillTree: { 19: 10 } };

    expect(resolveBuild({ preset, atkSkill: 'Fire Bolt==10' }, dataset).model.selectedAtkSkill).toBe('Fire Bolt==10');
    expect(() => resolveBuild({ preset, atkSkill: 'Comet==5' }, dataset)).toThrow(/modo ROS/);
  });

  it('casts with the tournament’s timing, which a normal build does not have', () => {
    const cooldown = (rosMode: 0 | 1) => {
      const rb = resolveBuild({ preset: { class: 13, rosMode, level: 170, jobLevel: 60 }, atkSkill: 'Tiger Cannon==10' }, dataset);
      return solve(rb, dataset, monster).getTotalSummary().calcSkill.reducedCd;
    };

    expect(cooldown(0)).toBe(3);
    expect(cooldown(1)).toBe(6);
  });

  it('offers optimize_slot nothing the store does not sell', () => {
    const rb = resolveBuild({ preset: { class: 12, rosMode: 1, weapon: weapon.id } }, dataset);
    const { ids } = listCandidates(dataset, rb, 'armor', {});

    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(catalog.sells(id, 12), String(id)).toBe(true);
    expect(swapGear(dataset, rb, 'armor', ids[0]).gear['armor']).toBe(ids[0]);
  });
});

describe('damage against a player in ROS', () => {
  const against = (mode: 'pvp' | 'ros', atkSkill: string) => {
    const rb = resolveBuild({ preset: { class: 13, rosMode: 1, str: 100, dex: 80 }, atkSkill }, dataset);
    const calc = solve(rb, dataset, monster);
    calc.setPlayerTarget(target, mode).prepareAllItemBonus().calcAllAtk().calcAllDefs().calculateHpSp({ isUseHpL: false }).calculateAllDamages(atkSkill);
    return calc.getTotalSummary().dmg;
  };

  it('is 40% of open PVP for a skill, and all of it for a basic attack', () => {
    const [pvp, ros] = (['pvp', 'ros'] as const).map((mode) => against(mode, 'Earth Shaker==5'));

    expect(pvp.skillMaxDamage).toBeGreaterThan(0);
    expect(ros.skillMaxDamage / pvp.skillMaxDamage).toBeCloseTo(0.4, 2);
    expect(ros.basicMaxDamage).toBe(pvp.basicMaxDamage);
  });
});
