/**
 * Pins the ROADMAP 2027 entries whose equipment had **no record in `item.json` at all**, so
 * previewing them meant authoring the records rather than revealing them.
 *
 * `roadmap-2027-preview.spec.ts` covers the other direction — ids that were already complete
 * records and merely invisible. These 104 are the three entries that page lists as having
 * nothing to flag: Guerra de Heroria's exclusive siege gear, Capítulo 1's Entwined /
 * Dimension World series, and Jardim do Tempo's single headgear.
 *
 * Nothing was hand-transcribed. `.agents/skills/add-ro-item/dp-source.mjs` reads the
 * structural fields and the effect text off divine-pride, `dp-script.mjs` maps each clause
 * to a bonus key and REFUSES to guess one it does not know, and `dp-apply.mjs` writes the
 * records — so re-running it reproduces them. What this spec guards is the part a re-run
 * cannot: that the result is internally consistent and that the deliberate exclusions stay
 * excluded.
 *
 * The `preRelease === (shipped ? undefined : true)` shape is the same graduation signal the
 * sibling specs use: it asserts the preview today and, the day LATAM ships an id, flips to
 * demanding the flag be gone.
 */
import { describe, expect, it } from 'vitest';
import items from '../../assets/demo/data/item.json';
import latam from '../../assets/demo/data/latam-items.json';
import { ItemModel } from '../models/item.model';
import { ItemTypeId } from '../constants/item.const';
import { ItemSubTypeId } from '../constants/item-sub-type.enum';
import { canGradeItem } from '../utils/can-grade';
import { createRawTotalBonus } from '../utils/create-raw-total-bonus';
import { ClassName } from '../jobs/_class-name';

const db = items as Record<string, ItemModel>;
const client = latam as Record<string, { description?: string }>;
const shipped = (id: number) => !!client[id];
const visible = (id: number) => !!db[id]?.preRelease || shipped(id);
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * Q2 — "Guerra de Heroria", kRO's Herosria siege (shipped 2022-10-05). Enumerated from
 * divine-pride's own item search rather than an id range: the 30 gear pieces are contiguous
 * per slot, but the 65 weapons are spread over 26 separate new-style id blocks, so a range
 * would have silently missed most of them.
 */
const HEROSRIA_GEAR = [
  ...range(400336, 400340), // headgear
  ...range(450229, 450233), // armour
  ...range(460034, 460037), // shields
  ...range(470153, 470157), // shoes
  ...range(480215, 480219), // garments
  ...range(490251, 490256), // accessories
];
const HEROSRIA_WEAPONS = [
  21064,
  ...range(500057, 500060),
  ...range(510079, 510090),
  520022,
  530036,
  ...range(540061, 540066),
  ...range(550096, 550107),
  560039,
  560040,
  570034,
  570035,
  580035,
  580036,
  ...range(590050, 590052),
  600032,
  610043,
  620021,
  630020,
  640038,
  640039,
  650030,
  ...range(700061, 700064),
  800017,
  810016,
  820012,
  830016,
  840011,
];

/**
 * Q4 — "Capítulo 1: Canção de Yggdrasil" (kRO 2025-03-19). The Entwined Magical series and
 * the five Dimension World shoes. Both are gradeable armour, and their set bonuses gate on
 * the Glacier / Venom / Soul rings that `roadmap-2027-preview.spec.ts` already previews.
 */
const CHAPTER_1 = [450440, 450441, 470333, 470334, 480545, 480546, ...range(470335, 470339)];

/** Q3 — "Jardim do Tempo". iRO publishes it as Garden of Time; one level-250 lower headgear. */
const GARDEN_OF_TIME = [420231];

/**
 * Herosria's three "Nature" weapons, left out on purpose.
 *
 * Their equip line is kRO's 카르노스 — job **4353**, read off its own icon on the item page
 * (`icon_jobs_4353.png`) beside the equally new Druid (4351) and Alitea (4355). None of the
 * three exists in `src/app/jobs/`, and `_class-name.ts` has no token that reaches them. An
 * item only they can wear has no audience this calculator can express: `["all"]` would hand
 * a Karnos weapon to every class in the game, which is worse than the item being absent.
 */
const KARNOS_ONLY = [510187, 590102, 620055];

const AUTHORED = [...HEROSRIA_GEAR, ...HEROSRIA_WEAPONS, ...CHAPTER_1, ...GARDEN_OF_TIME];

const BONUS_KEYS = new Set(Object.keys(createRawTotalBonus()));
const CLASS_TOKENS = new Set<string>(Object.values(ClassName) as string[]);

describe('ROADMAP 2027 — the entries whose records had to be authored', () => {
  it('covers 104 records across the three entries', () => {
    // The count is the one number worth pinning: it is what tells a later reader that a
    // block was dropped rather than renamed.
    expect(AUTHORED.length).toBe(104);
    expect(new Set(AUTHORED).size).toBe(AUTHORED.length);
  });

  it.each([
    ['Guerra de Heroria gear', HEROSRIA_GEAR],
    ['Guerra de Heroria weapons', HEROSRIA_WEAPONS],
    ['Capítulo 1', CHAPTER_1],
    ['Jardim do Tempo', GARDEN_OF_TIME],
  ])('previews every %s id', (_label, ids) => {
    for (const id of ids) {
      const record = db[id];
      expect(record, `${id} has no item.json record`).toBeTruthy();
      expect(record.preRelease, `${id} should be ${shipped(id) ? 'live' : 'a preview'}`).toBe(
        shipped(id) ? undefined : true,
      );
    }
  });

  it('carries the English client text a preview record needs', () => {
    // There is no pt-BR overlay for an id latam-items.json does not have, so `description`
    // is the only description that exists — the documented exception to leaving it empty.
    for (const id of AUTHORED) {
      const record = db[id];
      expect(record.name, `${id} has no name`).toBeTruthy();
      expect(/[A-Za-z]/.test(record.name), `${id}'s name is not English text`).toBe(true);
      expect(record.description?.length, `${id} has no description`).toBeGreaterThan(0);
      expect(record.aegisName, `${id} has no aegisName`).toBeTruthy();
    }
  });

  it('routes every record to a real slot', () => {
    const armourSlots = new Set<number>([
      ItemSubTypeId.Upper,
      ItemSubTypeId.Armor,
      ItemSubTypeId.Shield,
      ItemSubTypeId.Garment,
      ItemSubTypeId.Boot,
      ItemSubTypeId.Acc,
      ItemSubTypeId.Acc_R,
      ItemSubTypeId.Acc_L,
    ]);

    for (const id of AUTHORED) {
      const { itemTypeId, itemSubTypeId, location } = db[id];
      if (itemTypeId === ItemTypeId.WEAPON) {
        // 256-278 is the weapon-class block item.json uses; anything outside it would drop
        // the weapon out of every dropdown.
        expect(itemSubTypeId, `${id} has a non-weapon subtype`).toBeGreaterThanOrEqual(256);
        expect(itemSubTypeId, `${id} has a non-weapon subtype`).toBeLessThanOrEqual(278);
        expect(db[id].attack, `${id} is a weapon with no base ATK`).toBeGreaterThan(0);
      } else {
        expect(itemTypeId, `${id} is neither weapon nor equipment`).toBe(ItemTypeId.ARMOR);
        expect(armourSlots.has(itemSubTypeId), `${id} has subtype ${itemSubTypeId}`).toBe(true);
        // A head gear with no `location` lands in no head dropdown at all.
        if (itemSubTypeId === ItemSubTypeId.Upper) {
          expect(['Upper', 'Middle', 'Lower']).toContain(location);
        }
      }
      expect(db[id].requiredLevel, `${id} has an implausible required level`).toBeGreaterThanOrEqual(200);
    }
  });

  it('gates each record on classes the calculator has', () => {
    for (const id of AUTHORED) {
      const usableClass = db[id].usableClass ?? [];
      expect(usableClass.length, `${id} has no usableClass`).toBeGreaterThan(0);
      for (const token of usableClass) {
        expect(CLASS_TOKENS.has(token) || token === 'all', `${id} gates on unknown class ${token}`).toBe(true);
      }
    }
  });

  it('uses only bonus keys the engine reads', () => {
    // The generator already refuses an unknown key; this is the same guarantee pinned in the
    // repo, so a later hand edit cannot quietly introduce one.
    for (const id of AUTHORED) {
      for (const key of Object.keys(db[id].script ?? {})) {
        expect(BONUS_KEYS.has(key), `${id} uses bonus key ${key}, which is not in create-raw-total-bonus.ts`).toBe(
          true,
        );
      }
    }
  });

  it('only gates a set bonus on a partner that is itself visible', () => {
    // The same invariant the enchant side needed: a bonus conditioned on an item nobody can
    // equip can never fire, which turns a modelled set bonus into dead text.
    for (const id of AUTHORED) {
      for (const entries of Object.values(db[id].script ?? {})) {
        for (const entry of entries as string[]) {
          for (const match of String(entry).matchAll(/EQUIP_ID\[([\d|&]+)\]/g)) {
            for (const partner of match[1].split(/[|&]+/).filter(Boolean)) {
              expect(db[partner], `${id} gates on ${partner}, which has no record`).toBeTruthy();
              expect(visible(Number(partner)), `${id} gates on ${partner}, which is hidden`).toBe(true);
            }
          }
        }
      }
    }
  });

  it('only writes a grade clause on an item whose grade can be picked', () => {
    // `canGradeItem` enables the Grau dropdown from itemTypeId + itemLevel. A GRADE[...]
    // entry on an item that fails it is unreachable, which is how a mis-read Armor Level
    // would show up.
    for (const id of AUTHORED) {
      const hasGradeClause = Object.values(db[id].script ?? {}).some((entries) =>
        (entries as string[]).some((entry) => String(entry).includes('GRADE[')),
      );
      if (hasGradeClause) expect(canGradeItem(db[id]), `${id} has a grade clause but no grade dropdown`).toBe(true);
    }
  });

  it('leaves the Karnos-only weapons out', () => {
    for (const id of KARNOS_ONLY) {
      expect(db[id], `${id} is gated to kRO job 4353, which this calculator has no class for`).toBeUndefined();
    }
  });
});
