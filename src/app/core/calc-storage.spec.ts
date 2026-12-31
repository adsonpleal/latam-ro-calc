import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CalcStorage, StorageLike } from './calc-storage';

// In-memory StorageLike backing for the tests.
function fakeStorage(seed: Record<string, string> = {}): StorageLike {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => void map.set(k, v),
  };
}

describe('CalcStorage — compare state', () => {
  let errSpy: any;
  beforeEach(() => (errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})));

  it('returns null when nothing is stored', () => {
    expect(new CalcStorage(fakeStorage()).readCompareState()).toBeNull();
  });

  it('round-trips a valid comparison', () => {
    const storage = fakeStorage();
    const store = new CalcStorage(storage);
    const state = { itemNames: ['weapon'], model2: { weapon: 1201, rawOptionTxts: [] } };
    store.writeCompareState(state);
    expect(store.readCompareState()).toEqual(state);
  });

  it('writes null (clears) for an empty or null state', () => {
    const storage = fakeStorage();
    const store = new CalcStorage(storage);
    store.writeCompareState({ itemNames: [], model2: {} });
    expect(storage.getItem('ro-set-compare')).toBe('null');
    store.writeCompareState(null);
    expect(store.readCompareState()).toBeNull();
  });

  it('returns null for corrupt JSON, swallowing the error', () => {
    expect(new CalcStorage(fakeStorage({ 'ro-set-compare': 'not json' })).readCompareState()).toBeNull();
    errSpy.mockRestore();
  });
});

/**
 * The names a player gives the slot-highlight colours. Local by design: which colour a
 * slot wears is part of the build and is shared with it, what the player calls it is not.
 */
describe('CalcStorage — slot colour labels', () => {
  let errSpy: any;
  beforeEach(() => (errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})));

  it('returns an empty map when nothing is stored', () => {
    expect(new CalcStorage(fakeStorage()).readSlotColorLabels()).toEqual({});
  });

  it('round-trips the names', () => {
    const store = new CalcStorage(fakeStorage());
    store.writeSlotColorLabels({ azul: 'Essencial', rosa: 'Temporário' });
    expect(store.readSlotColorLabels()).toEqual({ azul: 'Essencial', rosa: 'Temporário' });
  });

  it('drops a name for a colour that is not in the palette on the way in', () => {
    const storage = fakeStorage();
    new CalcStorage(storage).writeSlotColorLabels({ azul: 'Essencial', dourado: 'Inventado' });
    expect(storage.getItem('ro-color-labels')).toBe('{"azul":"Essencial"}');
  });

  it('returns an empty map for corrupt JSON, swallowing the error', () => {
    expect(new CalcStorage(fakeStorage({ 'ro-color-labels': 'not json' })).readSlotColorLabels()).toEqual({});
    errSpy.mockRestore();
  });
});

/** The nudge that points at the colour button, retired once the button has been opened. */
describe('CalcStorage — the slot colour hint', () => {
  it('is pending on a browser that has never opened the button', () => {
    expect(new CalcStorage(fakeStorage()).readSlotColorSeen()).toBe(false);
  });

  it('stays retired once marked', () => {
    const storage = fakeStorage();
    const store = new CalcStorage(storage);
    store.markSlotColorSeen();
    expect(store.readSlotColorSeen()).toBe(true);
    expect(new CalcStorage(storage).readSlotColorSeen()).toBe(true);
  });

  it('treats any other stored value as not seen', () => {
    expect(new CalcStorage(fakeStorage({ 'ro-color-seen': 'false' })).readSlotColorSeen()).toBe(false);
  });
});

/**
 * The Criação plan — card uEik1SuGqvMlFbPEiPHH. Adson asked for one thing to survive a
 * reload ("os valores dos preços devem ficar salvos para próximas sessões"), so the round
 * trip through a *fresh* reader is the part worth pinning: a plan kept only in the panel's
 * own state reads back fine from the same instance and is gone on the next visit.
 */
describe('CalcStorage — the Criação plan', () => {
  let errSpy: any;
  beforeEach(() => (errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})));

  it('starts empty on a browser that has never opened the panel', () => {
    expect(new CalcStorage(fakeStorage()).readCraftingPlan())
      .toEqual({ skills: [], entries: [], levels: {}, prices: {}, sale: {} });
  });

  it('gives a new reader back the prices the last one wrote', () => {
    const storage = fakeStorage();
    const plan = {
      skills: ['pharmacy'],
      entries: [{ skill: 'pharmacy', productId: 504, quantity: 1000 }],
      levels: { pharmacy: 10 },
      prices: { 1093: 500, 509: 1200, 7134: 300 },
      sale: { 504: 1800 },
    };
    new CalcStorage(storage).writeCraftingPlan(plan);
    expect(new CalcStorage(storage).readCraftingPlan()).toEqual(plan);
  });

  it('validates on the way in as well as on the way out', () => {
    // The panel's own state is sanitized too, so a bad row never reaches the key at all.
    const storage = fakeStorage();
    new CalcStorage(storage).writeCraftingPlan({
      skills: [], entries: [{ skill: '', productId: 504, quantity: 1 }], levels: {}, prices: { 1093: -5 }, sale: {},
    });
    expect(storage.getItem('ro-crafting')).toBe('{"skills":[],"entries":[],"levels":{},"prices":{},"sale":{}}');
  });

  it('reads an unparseable or hand-edited key as an empty plan', () => {
    expect(new CalcStorage(fakeStorage({ 'ro-crafting': 'not json' })).readCraftingPlan())
      .toEqual({ skills: [], entries: [], levels: {}, prices: {}, sale: {} });
    expect(errSpy).toHaveBeenCalled();
    expect(new CalcStorage(fakeStorage({ 'ro-crafting': '[1,2,3]' })).readCraftingPlan())
      .toEqual({ skills: [], entries: [], levels: {}, prices: {}, sale: {} });
  });
});

/** Each mode has its own autosave: a RO Stars build never lands on somebody's own one. */
describe('CalcStorage — one autosave per mode', () => {
  it('leaves the normal build and comparison byte for byte while ROS writes its own', () => {
    const normal = { 'ro-set': '{"class": 12,  "level":99}', 'ro-set-compare': '{"itemNames":["weapon"],"model2":{}}' };
    const storage = fakeStorage(normal);
    const store = new CalcStorage(storage);
    store.writeRosMode(true);
    store.writeBuild({ rosMode: 1 });
    store.writeCompareState({ itemNames: ['armor'], model2: {} }, true);

    expect(storage.getItem('ro-set')).toBe(normal['ro-set']);
    expect(storage.getItem('ro-set-compare')).toBe(normal['ro-set-compare']);
    expect(store.readBuild(true)).toBe('{"rosMode":1}');
    expect(store.readBuild(false)).toBe(normal['ro-set']);
    expect(store.readCompareState(true)?.itemNames).toEqual(['armor']);
    expect(store.readRosMode()).toBe(true);
  });

  it('keeps the RO Stars target, and reads a broken one as none', () => {
    const storage = fakeStorage();
    const store = new CalcStorage(storage);
    expect(store.readRosTarget()).toEqual({});
    store.writeRosTarget({ linked: { preset: { class: 11, vit: 120 }, name: 'Tanque' }, picked: 'some-save' });
    expect(store.readRosTarget()).toEqual({ linked: { preset: { class: 11, vit: 120 }, name: 'Tanque' }, picked: 'some-save' });
    for (const broken of ['{', 'null', '{"linked":{"preset":{"vit":1}},"picked":7}']) {
      storage.setItem('ro-ros-target', broken);
      expect(store.readRosTarget()).toEqual({});
    }
  });

  it('lets the build say where it goes, and adds no mode key for a reader who never used ROS', () => {
    const storage = fakeStorage();
    const store = new CalcStorage(storage);
    store.writeRosMode(false);
    store.writeBuild({ rosMode: 0 });
    store.writeBuild({});
    expect(storage.getItem('ro-mode')).toBeNull();
    expect(storage.getItem('ro-set-ros')).toBeNull();
    expect(storage.getItem('ro-set')).toBe('{}');
  });
});
