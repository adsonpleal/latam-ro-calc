import { describe, expect, it } from 'vitest';
import { AspdTable } from './_aspd-table';
import { CharacterBase } from './_character-base.abstract';
import { CLASS_CTOR_BY_ID } from './_class-list';
import { ClassName } from './_class-name';
import { SpiritHandler } from './SpiritHandler';
import { SuperNovice } from './SuperNovice';

/** Minimal Weapon stub for calcAspd: it only reads `.data` and `.isAllowShield()`. */
const weaponOf = (subTypeName: string, rangeType = 'melee') =>
  ({ data: { subTypeName, rangeType }, isAllowShield: () => true } as any);

/** Drive the real calcAspd for one character with a given weapon, no bonuses. */
const aspdOf = (char: CharacterBase, subTypeName: string, totalAgi: number, totalDex: number, isEquipShield = false) =>
  char.calcAspd({
    weapon: weaponOf(subTypeName),
    weapon2: undefined as any,
    isEquipShield,
    aspd: 0,
    aspdPercent: 0,
    totalAgi,
    totalDex,
    potionAspds: [],
    potionAspdPercent: 0,
    skillAspd: 0,
    skillAspdPercent: 0,
    decreaseSkillAspdPercent: 0,
  });

/** The Super Novice, shieldless — the shape the original Cajado report came in. */
const aspdFor = (subTypeName: string, totalAgi: number, totalDex: number) =>
  aspdOf(new SuperNovice(), subTypeName, totalAgi, totalDex);

/**
 * In-game "Vel. de Atq." base-ASPD table for the Super Novice (RO LATAM).
 * `base` is the unarmed value; every weapon entry is the penalty ADDED to it
 * (calcBaseAspd = base + penalty), and `shield` is applied separately.
 *
 * Ground truth (screenshot from the game / wiki):
 *   Sem arma 156 · Escudo -10 · Adaga -15 · Espada -17 · Maça -10 ·
 *   Machado -10 · Cajado -25
 */
// End-to-end through the real ASPD formula: the reported bug was a Cajado (Rod)
// on a Super Novice reading too-high ASPD because the -25 penalty never applied.
describe('calcAspd — Super Novice Rod penalty is applied', () => {
  it('a Rod sits exactly 25 ASPD below a penalty-free weapon (the missing -25)', () => {
    // 'Whip' is not in the Super Novice table, so it carries a 0 penalty and acts
    // as the "no reduction" baseline — before the fix a Rod behaved identically.
    const noPenalty = aspdFor('Whip', 100, 100);
    const rod = aspdFor('Rod', 100, 100);
    expect(noPenalty - rod).toBe(25);
  });

  it('a Rod is 10 ASPD below a Dagger (-25 vs -15)', () => {
    expect(aspdFor('Dagger', 100, 100) - aspdFor('Rod', 100, 100)).toBe(10);
  });
});

// The same report again, this time for the Animista (card pGiuECXdZhJRSwZNE9YX): a
// Cajado did not slow it down. https://browiki.org/wiki/Animistas — Sem arma 156,
// Escudo -7, Cajado -20.
describe('calcAspd — Animista Rod and shield penalties are applied', () => {
  const aspd = (subTypeName: string, isEquipShield = false) =>
    aspdOf(new SpiritHandler(), subTypeName, 100, 100, isEquipShield);

  it('a Rod sits exactly 20 ASPD below a penalty-free weapon (the missing -20)', () => {
    expect(aspd('Whip') - aspd('Rod')).toBe(20);
  });

  it('a rod-and-shield Animista reads 149, not the 176 the report saw', () => {
    expect(aspd('Rod', true)).toBe(149);
  });
});

// Base ASPD tables cross-checked against bROWiki's "Vel. de Atq." per class
// (the LATAM source of truth). Each map lists the values bROWiki defines for that
// class; `base` is "Sem arma", `shield` is "Escudo". Weapons bROWiki does not list
// for a class are intentionally omitted (nothing to assert there).
describe('AspdTable — bROWiki-authoritative values', () => {
  const expected: Record<string, Record<string, number>> = {
    // The thirteen transclasses and the two expanded starters, each from its own bROWiki
    // "Velocidade de ataque" table. Every weapon bROWiki lists for the class is pinned
    // here, so a later edit cannot quietly drop one into the 0 penalty the way the Super
    // Novice's Cajado was dropped.
    LordKnight: { base: 156, shield: -5, Dagger: -9, Sword: -5, 'Two-Handed Sword': -12, Mace: -5, Axe: -10, 'Two-Handed Axe': -15, Spear: -15, 'Two-Handed Spear': -25 },
    Paladin: { base: 156, shield: -5, Dagger: -8, Sword: -3, 'Two-Handed Sword': -15, Mace: -5, Axe: -10, 'Two-Handed Axe': -15, Spear: -13, 'Two-Handed Spear': -12 },
    HighPriest: { base: 156, shield: -5, Mace: -3, Rod: -20, 'Two-Handed Rod': -20, Book: -4, Fistweapon: -20 },
    Champion: { base: 156, shield: -5, Mace: -3, Rod: -20, 'Two-Handed Rod': -18, Fistweapon: 0 },
    HighWizard: { base: 146, shield: -8, Dagger: -4, Rod: -3, 'Two-Handed Rod': -3 },
    // The one class whose Livro is a bonus rather than a penalty.
    Scholar: { base: 151, shield: -10, Dagger: -8, Rod: -10, 'Two-Handed Rod': -10, Book: 2 },
    Sniper: { base: 156, shield: -9, Dagger: -13, Bow: -8 },
    Clown: { base: 156, shield: -7, Dagger: -13, Bow: -8, Instrument: -5 },
    Gypsy: { base: 156, shield: -7, Dagger: -13, Bow: -8, Whip: -5 },
    Whitesmith: { base: 156, shield: -5, Dagger: -10, Sword: -10, Mace: -8, Axe: -6, 'Two-Handed Axe': -13 },
    Creator: { base: 156, shield: -4, Dagger: -10, Sword: -5, Mace: -5, Axe: -5, 'Two-Handed Axe': -12 },
    Stalker: { base: 156, shield: -5, Dagger: -5, Sword: -10, Bow: -10 },
    // A different table from the Insurgente's, and the only row in the file where a
    // weapon is faster than bare hands.
    Gunslinger: { base: 146, shield: -6, Revolver: 5, Rifle: -5, 'Gatling Gun': 0, Shotgun: -40, 'Grenade Launcher': -50 },
    Ninja: { base: 156, shield: -6, Dagger: -3, Shuriken: -15 },
    // Regression: Rod (Cajado) was missing entirely, so it applied 0 penalty and
    // inflated ASPD instead of -25. Screenshot ground truth: Adaga -15, Espada -17,
    // Maça -10, Machado -10, Cajado -25.
    SuperNovice: { base: 156, shield: -10, Dagger: -15, Sword: -17, Mace: -10, Axe: -10, Rod: -25 },
    // "Livro" -3 -> -5
    Sorcerer: { base: 156, shield: -5, Dagger: -10, Rod: -5, 'Two-Handed Rod': -15, Book: -5 },
    // "Escudo" -5 -> -4, "Livro" -3 -> -5
    ElementalMaster: { base: 156, shield: -4, Dagger: -10, Rod: -5, 'Two-Handed Rod': -15, Book: -5 },
    // bROWiki makes Inquisidor identical to Shura (Sura): base 158, Maça -5, 2H Rod -12.
    Inquisitor: { base: 158, shield: -5, Mace: -5, Rod: -10, 'Two-Handed Rod': -12, Fistweapon: -1 },
    // "Chicote" (Whip) -4 -> -5
    Wanderer: { base: 156, shield: -7, Dagger: -12, Bow: -9, Whip: -5 },
    Trouvere: { base: 156, shield: -7, Dagger: -12, Bow: -9, Whip: -5 },
    // The whole row was a blanket -10 placeholder; bROWiki only defines Book/Shield.
    StarEmperor: { base: 156, shield: -3, Book: -5 },
    SkyEmperor: { base: 156, shield: -3, Book: -5 },
    // The row held the Gunslinger (Justiceiro) table; bROWiki Insurgente/Guerrilheiro.
    Rebellion: { base: 151, shield: -10, Revolver: -5, Rifle: -10, 'Gatling Gun': -3, Shotgun: -30, 'Grenade Launcher': -35 },
    NightWatch: { base: 151, shield: -10, Revolver: -5, Rifle: -10, 'Gatling Gun': -3, Shotgun: -30, 'Grenade Launcher': -35 },
    // "Adaga Esquerda" (off-hand dagger) -10 -> -11
    Oboro: { base: 156, shield: -3, Dagger: -5, 'left-Dagger': -11, Shuriken: -10 },
    Kagerou: { base: 156, shield: -3, Dagger: -5, 'left-Dagger': -11, Shuriken: -10 },
    Shinkiro: { base: 156, shield: -3, Dagger: -5, 'left-Dagger': -11, Shuriken: -10 },
    Shiranui: { base: 156, shield: -3, Dagger: -5, 'left-Dagger': -11, Shuriken: -10 },
    // Invocador and Animista share one table on bROWiki, down to the three rows it has,
    // and rAthena groups Spirit_Handler with Summoner for the same numbers. The Animista's
    // was missing from the engine entirely, which is the bug this pins.
    Doram: { base: 156, shield: -7, Rod: -20 },
    SpiritHandler: { base: 156, shield: -7, Rod: -20 },
  };

  for (const [cls, vals] of Object.entries(expected)) {
    it(`${cls} matches bROWiki`, () => {
      const row = AspdTable[ClassName[cls as keyof typeof ClassName]] as Record<string, number>;
      expect(row).toBeDefined();
      for (const [weapon, value] of Object.entries(vals)) {
        expect({ weapon, value: row[weapon] }).toEqual({ weapon, value });
      }
    });
  }
});

// Twice now a class has fallen through to the unarmed default with nothing failing: the
// Hyper Novice first, then the Animista. `AspdTable[className] || { base: 156, shield: 0 }`
// reads a missing row as "no penalty on any weapon, no penalty for a shield", which is a
// plausible number rather than a crash — so the absence itself has to be the failure.
// Listed rather than asserted one class at a time, so adding a batch of classes reports
// every row still owed in one run.
describe('AspdTable — every playable class has a row', () => {
  it('covers every class the calculator offers', () => {
    const missing = Object.values(CLASS_CTOR_BY_ID)
      .map((Ctor) => new Ctor().className)
      .filter((name) => !AspdTable[name]);

    expect(missing).toEqual([]);
  });
});
