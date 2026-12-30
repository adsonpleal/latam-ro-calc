import { describe, expect, it } from 'vitest';
import { JobBuffs } from '../constants/job-buffs';
import { TRAIT_KEYS } from '../constants/trait-keys';
import { decodeBuild, encodeBuild } from '../core/share-codec';
import { normalizeSavedModel } from '../core/saved-model';
import type { MainModel } from '../models/main.model';
import { createMainModel } from '../utils/create-main-model';
import { rosBuild, rosClasses, rosContext } from './__tests__/ros-fixture';
import { normalizeRosBuild } from './normalize-ros-build';
import { rosCardFits, rosSlotKeysFor } from './ros-data';
import { raiseRosSkill, RosSkillLevels } from './ros-skill-tree';

const { items, catalog } = rosContext;
const normalize = (overrides: Partial<MainModel> = {}) => normalizeRosBuild(rosBuild(overrides), rosContext);
const forKnight = [...catalog.store].filter(({ id }) => catalog.sells(id, 12)).map(({ id }) => items[id]).filter(Boolean);
const usable = (slot: string) => forKnight.filter((item) => rosSlotKeysFor(item).includes(slot) && normalize({ [slot]: item.id })[slot] === item.id);
const spear = usable('weapon').find((item) => item.itemLevel === 4 && item.slots === 1) ?? usable('weapon').find((item) => item.slots > 0 && item.slots < 4)!;
const weaponCard = forKnight.find((item) => rosCardFits(item, 'weapon'))!;

describe('normalizeRosBuild', () => {
  it.each(rosClasses)('fixes $name at 170/60 with no traits', ({ id }) => {
    const traits = Object.fromEntries(TRAIT_KEYS.map((key) => [key, 50]));
    const model = normalize({ class: id, level: 250, jobLevel: 50, ...traits });

    expect(model).toMatchObject({ class: id, level: 170, jobLevel: 60, rosMode: 1 });
    for (const key of TRAIT_KEYS) expect(model[key]).toBe(0);
  });

  it('puts a class outside the thirteen on the Cavaleiro Rúnico', () => {
    expect(normalize({ class: 4252 }).class).toBe(12);
  });

  it('takes out what the store does not sell', () => {
    const unsold = Object.values(items).find((item) => item.itemTypeId === 1 && !catalog.sells(item.id, 12))!;

    expect(normalize({ weapon: unsold.id }).weapon).toBeUndefined();
    expect(normalize({ consumables: [12424, 14766], consumables2: [12429, 1], aspdPotion: 645 }))
      .toMatchObject({ consumables: [12424], consumables2: [12429], aspdPotion: 645 });
    expect(normalize({ ammo: 1766 }).ammo).toBeUndefined();
    expect(normalize({ ammo: 1750 }).ammo).toBe(1750);
    expect(normalize({ propertyAtk: 'Dark' as any }).propertyAtk).toBeUndefined();
    expect(normalize({ propertyAtk: 'Fire' as any }).propertyAtk).toBe('Fire');
  });

  it('takes out a piece another class wears, and one in the wrong slot', () => {
    const staff = Object.values(items).find((item) => catalog.sells(item.id, 6) && item.itemTypeId === 1 && !usable('weapon').includes(item))!;

    expect(normalize({ weapon: staff.id }).weapon).toBeUndefined();
    expect(normalize({ armor: usable('garment')[0].id }).armor).toBeUndefined();
  });

  it('holds refine, cards and sockets to the piece', () => {
    const model = normalize({
      weapon: spear.id, weaponRefine: 18, weaponGrade: 'A', weaponEnchant1: 4761,
      weaponCard1: weaponCard.id, weaponCard4: weaponCard.id, rawOptionTxts: ['atk:50'],
    });

    expect(model.weaponRefine).toBe({ 1: 7, 3: 5, 4: 4 }[spear.itemLevel as 1 | 3 | 4]);
    expect(model.weaponCard1).toBe(weaponCard.id);
    expect(model).toMatchObject({ weaponGrade: undefined, weaponEnchant1: undefined, weaponCard4: undefined, rawOptionTxts: [] });
    expect(normalize({ armor: usable('armor')[0].id, armorRefine: 9 }).armorRefine).toBe(4);
    expect(normalize({ accLeft: usable('accLeft')[0].id, accLeftRefine: 9 }).accLeftRefine).toBeUndefined();
    expect(normalize({ weaponCard1: weaponCard.id }).weaponCard1).toBeUndefined();
  });

  it('closes the pet, shadow and costume slots', () => {
    const pet = Object.values(items).find((item) => item.itemSubTypeId === 518)!;
    const shadow = Object.values(items).find((item) => item.itemSubTypeId === 526)!;
    const costume = Object.values(items).find((item) => item.itemSubTypeId === 519)!;

    expect(normalize({ pet: pet.id, shadowArmor: shadow.id, costumeUpper: costume.id }))
      .toMatchObject({ pet: undefined, shadowArmor: undefined, costumeUpper: undefined });
  });

  it('drops custom items and what rides on them', () => {
    expect(normalize({ weapon: -5, customAttachments: { weapon: { refine: 5 } } as any })).toMatchObject({ weapon: undefined, customAttachments: {} });
  });

  it('keeps only the party buffs the thirteen classes have', () => {
    const skillBuffMap = Object.fromEntries(JobBuffs.map((buff) => [buff.name, buff.dropdown.at(-1)!.value]));
    const model = normalize({ skillBuffMap });

    expect(model.skillBuffMap).toHaveProperty('Clementia');
    expect(model.skillBuffMap).not.toHaveProperty('Competentia');
    expect(model.skillBuffMap).not.toHaveProperty('Fairy Soul');
  });

  it('is settled after one pass, and never writes on what it was given', () => {
    const source = rosBuild({ weapon: spear.id, weaponRefine: 18, level: 99, rosCart: { 22540: 9 }, rotation: ['Dragon Breath==10', 'Nada==3'] });
    const before = structuredClone(source);
    const once = normalizeRosBuild(source, rosContext);

    expect(source).toEqual(before);
    expect(normalizeRosBuild(once, rosContext)).toEqual(once);
  });
});

describe('a build with a tree', () => {
  const tree = rosContext.treeOf(12)!;
  const learn = (...ids: [number, number][]): RosSkillLevels => {
    let levels: RosSkillLevels = {};
    // Enough of the first two tabs to open the third.
    for (const [tab, goal] of [[0, 49], [1, 69]] as const) {
      let spent = 0;
      for (let round = 0; round < 10 && spent < goal; round++) {
        for (const skill of tree.tabs[tab]) {
          const change = raiseRosSkill(tree, levels, skill.id);
          if (change.ok) levels = change.levels;
          spent = tree.tabs[tab].reduce((sum, { id }) => sum + (levels[id] ?? 0), 0);
          if (spent >= goal) break;
        }
      }
    }
    for (const [id, level] of ids) levels = (raiseRosSkill(tree, levels, id, level) as { levels: RosSkillLevels }).levels;
    return levels;
  };

  it('feeds the passives, lowers the attacks to the level learned and drops the ones never learned', () => {
    const rosSkillTree = learn([2008, 3]);
    const model = normalize({
      rosSkillTree, selectedAtkSkill: 'Dragon Breath==10',
      rotation: ['Dragon Breath==10', 'Dragon Breath==3', '__basic', 'Dragon Breath - WATER==1'], rotationStacks: [1, 2, 3, 4],
    });

    expect(model.rosSkillTree).toEqual(rosSkillTree);
    expect(model.passiveSkillMap['Dragon Breath']).toBe(3);
    expect(model.rotation).toEqual(['Dragon Breath==3', 'Dragon Breath==3', '__basic']);
    expect(model.rotationStacks).toEqual([1, 2, 3]);
    expect(model.selectedAtkSkill).toBe('Dragon Breath==3');
  });

  it('falls apart when an edited link breaks its rules', () => {
    expect(normalize({ rosSkillTree: { 2008: 10 } }).rosSkillTree).toEqual({});
  });
});

describe('ROS builds in a share link', () => {
  it('leaves the token of a normal build as it was before the mode existed', () => {
    const { rosMode: _mode, rosSkillTree: _tree, rosCart: _cart, ...before } = { ...createMainModel(), class: 4252, level: 250, weapon: 500033, str: 110 };
    const now = { ...createMainModel(), class: 4252, level: 250, weapon: 500033, str: 110 };

    expect(encodeBuild(now)).toBe(encodeBuild(before));
  });

  it('comes back whole', () => {
    const model = normalize({ weapon: spear.id, weaponRefine: 4, rosCart: { 12424: 10, [`${spear.id}:4`]: 1 }, rosSkillTree: { 5: 10, 2: 3 } });
    const back = normalizeRosBuild(normalizeSavedModel(decodeBuild(encodeBuild(model))), rosContext);

    expect(back).toEqual(model);
    expect(back.rosCart).toEqual({ 12424: 10, [`${spear.id}:4`]: 1 });
  });

  it('reads nothing of the mode out of a normal build', () => {
    expect(normalizeSavedModel({ class: 12, rosMode: 0, rosCart: { 501: 1 }, rosSkillTree: { 5: 1 } })).toMatchObject({ rosMode: 0, rosCart: {}, rosSkillTree: {} });
    expect(normalizeSavedModel({ class: 12, rosMode: 1, rosCart: { 501: 1e9, x: 1, 502: 'a' }, rosSkillTree: { 5: 99, '-1': 2 } }))
      .toMatchObject({ rosMode: 1, rosCart: { 501: 999 }, rosSkillTree: { 5: 10 } });
  });
});
