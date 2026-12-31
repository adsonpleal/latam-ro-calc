import { describe, expect, it } from 'vitest';
import { rosContext } from './__tests__/ros-fixture';
import { ROS_BLOCKED_SKILL_IDS, ROS_CLASS_IDS, ROS_ORE, rosOreFor, rosRefineCap } from './ros-rules';

const { items, catalog } = rosContext;
const weapons = [...catalog.store].map(({ id }) => items[id]).filter((item) => item?.itemTypeId === 1);

describe('ROS refine', () => {
  it.each([[1, 7, ROS_ORE.fracon], [2, 6, ROS_ORE.emveretarcon], [3, 5, ROS_ORE.oridecon], [4, 4, ROS_ORE.oridecon]])(
    'takes a level %i weapon to +%i', (level, cap, ore) => {
      // No level 2 weapon is on sale today; the rule still stands for the day one is.
      const weapon = weapons.find((item) => item.itemLevel === level) ?? { itemTypeId: 1, itemLevel: level };

      expect(rosRefineCap(weapon)).toBe(cap);
      expect(rosOreFor(weapon)).toBe(ore);
    });

  it('knows how far every weapon on sale goes', () => {
    expect(weapons.length).toBeGreaterThan(50);
    expect(weapons.filter((item) => !rosRefineCap(item)).map((item) => item.name)).toEqual([]);
  });

  it('takes armor to +4 on Elunium, and leaves accessories, masks and the two exceptions alone', () => {
    const sold = [...catalog.store].map(({ id }) => items[id]).filter((item) => item?.itemTypeId === 2);
    const of = (subType: number) => sold.filter((item) => item.itemSubTypeId === subType);

    for (const subType of [513, 514, 515, 516]) {
      for (const item of of(subType)) expect(rosRefineCap(item), item.name).toBe(item.id === 2139 ? 0 : 4);
    }
    for (const item of [...of(510), ...of(511), ...of(517)]) expect(rosRefineCap(item), item.name).toBe(0);
    expect(rosRefineCap(items[18959])).toBe(0);
    expect(rosRefineCap(items[5361])).toBe(0);
    expect(rosRefineCap(items[5272])).toBe(0);
    expect(rosRefineCap(undefined)).toBe(0);
    expect(rosOreFor(of(513)[0])).toBe(ROS_ORE.elunium);
  });

  it('charges the ore at the store price', () => {
    for (const ore of Object.values(ROS_ORE)) expect(catalog.priceOf(ore.id)).toBe(ore.price);
  });
});

describe('ROS classes and blocked skills', () => {
  it('has thirteen classes', () => {
    expect(new Set(ROS_CLASS_IDS).size).toBe(13);
  });

  it('blocks Maximizar Poder and leaves Amplificar Poder alone', () => {
    expect(ROS_BLOCKED_SKILL_IDS.size).toBe(21);
    // A homunculus passive: the character carries the row, no tournament tree grants it.
    expect(ROS_BLOCKED_SKILL_IDS.has(8015)).toBe(true);
    expect(ROS_BLOCKED_SKILL_IDS.has(5014)).toBe(true);
    expect(ROS_BLOCKED_SKILL_IDS.has(114)).toBe(false);
  });
});
