import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compressToEncodedURIComponent } from 'src/app/core/uri-compression';
import { createMainModel } from 'src/app/utils';
import { decodeBuild, decodeShared, dropDefaults, encodeBuild, encodeBuildForLink, sanitizeShareBattle } from './share-codec';
import { isShareToken } from './share-path';

const preset = { class: 4261, level: 230, jobLevel: 50, weapon: 700016, weaponRefine: 11, str: 0, agi: 0 };

describe('dropDefaults', () => {
  it('drops defaults but keeps the always-keep set', () => {
    expect(dropDefaults(preset, new Set(['class', 'level', 'jobLevel']))).toEqual({
      class: 4261,
      level: 230,
      jobLevel: 50,
      weapon: 700016,
      weaponRefine: 11,
    });
  });

  it('drops empty arrays and objects, keeps populated ones', () => {
    expect(dropDefaults({ a: [], b: [0, 0], c: [0, 5], d: {}, e: { x: 1 }, f: '' })).toEqual({ c: [0, 5], e: { x: 1 } });
  });

  it('tolerates null/undefined input', () => {
    expect(dropDefaults(null)).toEqual({});
    expect(dropDefaults(undefined)).toEqual({});
  });
});

describe('the reserved comparison key', () => {
  it('cannot collide with a real model field', () => {
    // The forward-compat guarantee rests on `__cmp` being invisible to
    // setModelByJSONString, which iterates createMainModel()'s own keys.
    expect(Object.keys(createMainModel())).not.toContain('__cmp');
  });
});

/**
 * The slot highlights ride the preset itself rather than a reserved key: the map is a
 * plain model field with an empty default, which `dropDefaults` already knows to drop.
 * The names a player gives the colours are deliberately NOT here — they stay in the
 * browser, so a link never renames the reader's own palette.
 */
describe('slot highlight colours in a token', () => {
  it('costs an unmarked build nothing', () => {
    expect(encodeBuild({ ...preset, slotColors: {} })).toBe(encodeBuild(preset));
  });

  it('carries the marked slots through a round trip', () => {
    const out = decodeShared(encodeBuild({ ...preset, slotColors: { weapon: 'azul', armor: 'rosa' } }));
    expect(out?.preset.slotColors).toEqual({ weapon: 'azul', armor: 'rosa' });
  });
});

describe('encodeBuild / decodeShared', () => {
  it('round-trips a build with no comparison', () => {
    const out = decodeShared(encodeBuild(preset));
    expect(out?.preset).toEqual({ class: 4261, level: 230, jobLevel: 50, weapon: 700016, weaponRefine: 11 });
    expect(out?.compare).toBeNull();
  });

  it('round-trips a build with a comparison', () => {
    const compare = { itemNames: ['weapon', 'armor'], model2: { weapon: 1291, weaponRefine: 9, rawOptionTxts: [] } };
    const out = decodeShared(encodeBuild(preset, compare));

    expect(out?.compare).toEqual({ itemNames: ['weapon', 'armor'], model2: { weapon: 1291, weaponRefine: 9 } });
    // the build itself is unaffected by the comparison riding along
    expect(out?.preset).toEqual(decodeShared(encodeBuild(preset))?.preset);
  });

  it('round-trips a stats comparison, with or without compared slots', () => {
    const statsOnly = { itemNames: [], model2: { level: 250, str: 120, pow: 60 }, stats: true };
    expect(decodeShared(encodeBuild(preset, statsOnly))?.compare).toEqual(statsOnly);

    const both = { itemNames: ['weapon'], model2: { weapon: 1291, level: 250 }, stats: true };
    expect(decodeShared(encodeBuild(preset, both))?.compare).toEqual(both);
  });

  it('round-trips an Auto-conjuração-only comparison with independent copied skills', () => {
    const autoCastOnly = {
      itemNames: [],
      model2: { autoCastSelections: { plagiarism: 83, reproduce: 2213 } },
      autoCast: true,
    };
    expect(decodeShared(encodeBuild(preset, autoCastOnly))?.compare).toEqual(autoCastOnly);
  });

  it('reads a comparison written before stats could be compared as gear-only', () => {
    const token = compressToEncodedURIComponent(JSON.stringify({ ...preset, __cmp: { i: ['weapon'], m: { weapon: 1 } } })).replace(/\+/g, '.');
    expect(decodeShared(token)?.compare).toEqual({ itemNames: ['weapon'], model2: { weapon: 1 } });
  });

  it('keeps tokens for uncompared builds byte-identical to the no-comparison encoding', () => {
    // Guards the wire format: adding the comparison must cost nothing when unused,
    // so every link shared before this change still encodes the same way.
    const bare = encodeBuild(preset);
    expect(encodeBuild(preset, null)).toBe(bare);
    expect(encodeBuild(preset, undefined)).toBe(bare);
    expect(encodeBuild(preset, { itemNames: [], model2: { weapon: 1 } })).toBe(bare);
  });

  it('sparse-ifies model2 rather than carrying its ~180 default fields', () => {
    const fat = { itemNames: ['weapon'], model2: { weapon: 1291, armor: 0, shield: null, boot: 0, rawOptionTxts: [] } };
    const lean = { itemNames: ['weapon'], model2: { weapon: 1291 } };
    expect(encodeBuild(preset, fat)).toBe(encodeBuild(preset, lean));
  });

  it('sanitizes a corrupt comparison to null instead of throwing', () => {
    for (const cmp of [{ i: 'nope', m: {} }, { i: [], m: {} }, { i: ['weapon'] }, { i: ['weapon'], m: 'x' }, 'junk', 7]) {
      const token = compressToEncodedURIComponent(JSON.stringify({ ...preset, __cmp: cmp })).replace(/\+/g, '.');
      const out = decodeShared(token);
      expect(out?.compare).toBeNull();
      expect(out?.preset['class']).toBe(4261);
    }
  });

  it('returns null for absent or invalid tokens', () => {
    expect(decodeShared(null)).toBeNull();
    expect(decodeShared(undefined)).toBeNull();
    expect(decodeShared('')).toBeNull();
    expect(decodeShared('not-a-real-token')).toBeNull();
  });
});

describe('decodeBuild', () => {
  it('still returns just the preset, with the comparison key stripped', () => {
    const compare = { itemNames: ['weapon'], model2: { weapon: 1291 } };
    const build = decodeBuild(encodeBuild(preset, compare));

    expect(build).toEqual({ class: 4261, level: 230, jobLevel: 50, weapon: 700016, weaponRefine: 11 });
    expect(Object.keys(build ?? {})).not.toContain('__cmp');
  });

  it('reads a token written before the comparison existed', () => {
    const legacy = compressToEncodedURIComponent(JSON.stringify({ class: 4261, level: 230, jobLevel: 50 })).replace(/\+/g, '.');
    expect(decodeBuild(legacy)).toEqual({ class: 4261, level: 230, jobLevel: 50 });
  });
});

describe('the attack rotation in a share token', () => {
  const withRotation = { ...preset, selectedAtkSkill: 'Solar Kick==7', rotation: ['Solar Kick==7', 'Sunset Blast==5', '__basic'] };

  it('carries a real rotation through the round trip, order and duplicates intact', () => {
    const rotation = ['Lunar Eclipse==7', 'Solar Kick==7', 'Sunset Blast==5', 'Solar Kick==7', '__basic'];
    const build = decodeBuild(encodeBuild({ ...preset, rotation }));

    expect(build?.['rotation']).toEqual(rotation);
  });

  it('keeps ataque básico, which is not a catalog value', () => {
    expect(decodeBuild(encodeBuild(withRotation))?.['rotation']).toEqual(withRotation.rotation);
  });

  it('leaves the rotation out entirely when it is empty', () => {
    // createMainModel defaults it to [], and dropDefaults strips empty arrays — so a
    // build that never touched the rotation costs the token nothing.
    const build = decodeBuild(encodeBuild({ ...preset, rotation: [] }));

    expect(build).not.toHaveProperty('rotation');
  });

  it('a token written before rotations existed still decodes', () => {
    const legacy = compressToEncodedURIComponent(
      JSON.stringify({ class: 4261, level: 230, jobLevel: 50, selectedAtkSkill: 'Solar Kick==7' }),
    ).replace(/\+/g, '.');

    const build = decodeBuild(legacy);
    expect(build).not.toHaveProperty('rotation');
    // setModelByJSONString then migrates the missing key to a rotation of one; see
    // rotation.spec.ts for normalizeRotation's half of that contract.
    expect(build?.['selectedAtkSkill']).toBe('Solar Kick==7');
  });
});

describe('the rotation comparison strip in a share token', () => {
  const strip = [
    { rotation: ['Solar Kick==7', '__basic'], stacks: [] },
    { rotation: ['Lunar Eclipse==7'], stacks: [2] },
  ];

  it('carries every rotation and the one that was open', () => {
    const build = decodeBuild(encodeBuild({ ...preset, rotation: strip[1].rotation, rotationTabs: strip, rotationTab: 1 }));

    expect(build?.['rotationTabs']).toEqual(strip);
    expect(build?.['rotationTab']).toBe(1);
  });

  it('costs a build with a single rotation nothing', () => {
    // The whole point of leaving `rotationTabs` empty until there is something to compare:
    // every link shared before this feature existed is still the link it was.
    const build = decodeBuild(encodeBuild({ ...preset, rotationTabs: [], rotationTab: 0 }));

    expect(build).not.toHaveProperty('rotationTabs');
    expect(build).not.toHaveProperty('rotationTab');
  });
});

/**
 * What the build was simulated against is session state, so a link used to open on the
 * reader's own target with nothing ticked — and show a different number from the one the
 * sender was looking at.
 */
describe('the battle context in a share token', () => {
  const battle = { monster: 20994, relieveLevel: 5, betelgeuseHp: 500_000_000, effects: ['Carta Jitterbug', 'FOR Ancestral'] };

  it('carries the target, its Aliviar level, the Betelgeuse HP and the ticked Efeitos', () => {
    expect(decodeShared(encodeBuild(preset, null, undefined, battle))?.battle).toEqual(battle);
  });

  it('carries the opponent of a RO Stars duel, without the fields left at their default', () => {
    const opponent = { class: 11, level: 170, rosMode: 1, vit: 130, str: 0, activeSkillMap: { Prestige: 5, Endure: 0 }, activeSkills: [0, 5] };
    const out = decodeShared(encodeBuild(preset, null, undefined, { opponent }));
    expect(out?.battle).toEqual({ opponent: { class: 11, level: 170, rosMode: 1, vit: 130, activeSkillMap: { Prestige: 5 } } });
    expect(decodeShared(encodeBuild(preset, null, undefined, { opponent: { vit: 130 } }))?.battle ?? null).toBeNull();
  });

  it('names the opponent, and takes from it nothing but the build', () => {
    const opponent = { class: 11, vit: 130, __sim: { p: { class: 2 } }, __cmp: { i: ['weapon'] }, __customItems: [] };
    const out = decodeShared(encodeBuild(preset, null, undefined, { opponent, opponentName: '  Tanque ' }));
    expect(out?.battle).toEqual({ opponent: { class: 11, vit: 130 }, opponentName: 'Tanque' });
    expect(encodeBuild(preset, null, undefined, { opponentName: 'Tanque' })).toBe(encodeBuild(preset));
  });

  it('leaves out an opponent the link would not be read back with, and says so', () => {
    let seed = 7;
    const noise = Array.from({ length: 9000 }, () => String.fromCharCode(33 + (seed = (seed * 16807) % 2147483647) % 90)).join('');
    const fits = encodeBuildForLink(preset, null, undefined, { opponent: { class: 11 }, effects: ['A'] });
    const over = encodeBuildForLink(preset, null, undefined, { opponent: { class: 11, note: noise }, opponentName: 'Tanque', effects: ['A'] });
    expect(fits).toEqual({ token: encodeBuild(preset, null, undefined, { opponent: { class: 11 }, effects: ['A'] }), opponentLeftOut: false });
    expect(over).toEqual({ token: encodeBuild(preset, null, undefined, { effects: ['A'] }), opponentLeftOut: true });
  });

  it('carries the compared build’s own Efeitos apart from the main ones', () => {
    const out = decodeShared(encodeBuild(preset, null, undefined, { monster: 21067, effects: ['A'], compareEffects: ['B'] }));
    expect(out?.battle).toEqual({ monster: 21067, effects: ['A'], compareEffects: ['B'] });
  });

  it('never leaks into the preset', () => {
    const out = decodeShared(encodeBuild(preset, null, undefined, battle));
    expect(out?.preset).toEqual({ class: 4261, level: 230, jobLevel: 50, weapon: 700016, weaponRefine: 11 });
    expect(decodeBuild(encodeBuild(preset, null, undefined, battle))).toEqual(out?.preset);
  });

  it('is invisible to a client built before it existed', () => {
    expect(Object.keys(createMainModel())).not.toContain('__sim');
  });

  it('costs a link with no context nothing, and reads an older token as having none', () => {
    expect(encodeBuild(preset, null, undefined, null)).toBe(encodeBuild(preset));
    expect(encodeBuild(preset, null, undefined, {})).toBe(encodeBuild(preset));
    expect(decodeShared(encodeBuild(preset))?.battle).toBeNull();
  });

  it('reads Aliviar off as no level at all', () => {
    expect(decodeShared(encodeBuild(preset, null, undefined, { monster: 20994, relieveLevel: 0 }))?.battle).toEqual({ monster: 20994 });
  });

  it('drops the fields a hand-edited token got wrong and keeps the rest', () => {
    expect(sanitizeShareBattle({ monster: '20994', relieveLevel: 99, betelgeuseHp: -1, effects: ['ok', 7, '', 'ok'] })).toEqual({ effects: ['ok'] });
    expect(sanitizeShareBattle({ monster: 1.5, effects: 'Carta Jitterbug' })).toBeNull();
    expect(sanitizeShareBattle(null)).toBeNull();

    const token = compressToEncodedURIComponent(JSON.stringify({ ...preset, __sim: 'x' })).replace(/\+/g, '.');
    expect(decodeShared(token)?.battle).toBeNull();
    expect(decodeShared(token)?.preset).not.toHaveProperty('__sim');
  });
});

/**
 * A preset names every row of the three skill panels, set or not. Those names were most of
 * a token, and a fully buffed build outgrew the length the app itself accepts.
 */
describe('the skill panels in a share token', () => {
  const panels = {
    ...preset,
    skillBuffMap: { Blessing: 10, 'Increase Agi': 0, Bragi: 0, Striking: 5 },
    skillBuffs: [10, 0, 0, 5],
    activeSkillMap: { 'Universe Stance': 1, Storm: 0 },
    activeSkills: [1, 0],
    passiveSkillMap: { Mastery: 0 },
    passiveSkills: [0],
  };

  it('carries only the rows that are set, by name', () => {
    expect(decodeBuild(encodeBuild(panels))).toEqual({
      ...decodeBuild(encodeBuild(preset)),
      skillBuffMap: { Blessing: 10, Striking: 5 },
      activeSkillMap: { 'Universe Stance': 1 },
    });
  });

  it('leaves out the positional arrays, which would answer by index for the dropped names', () => {
    const out = decodeBuild(encodeBuild(panels));
    for (const key of ['skillBuffs', 'activeSkills', 'passiveSkills']) expect(out).not.toHaveProperty(key);
  });

  it('keeps the arrays of a build that has no name map to read instead', () => {
    expect(decodeBuild(encodeBuild({ ...preset, activeSkills: [0, 3] }))).toMatchObject({ activeSkills: [0, 3] });
  });

  it('brings a real fully buffed build back under the length the app accepts', () => {
    const posted = readFileSync('src/app/replay/__tests__/fixtures/se-betelgeuse-firmamento-build.txt', 'utf8').trim();
    const build = decodeBuild(posted);
    const token = encodeBuild(build, null, undefined, { monster: 20994, relieveLevel: 5, effects: ['Carta Jitterbug'] });

    expect(isShareToken(token)).toBe(true);
    expect(token.length).toBeLessThan(posted.length * 0.75);

    const set = (map: Record<string, number>) => Object.fromEntries(Object.entries(map).filter(([, level]) => level));
    expect(decodeBuild(token).skillBuffMap).toEqual(set(build.skillBuffMap));
    expect(decodeBuild(token).activeSkillMap).toEqual(set(build.activeSkillMap));
    expect(decodeBuild(token).passiveSkillMap).toEqual(set(build.passiveSkillMap));
  });
});
