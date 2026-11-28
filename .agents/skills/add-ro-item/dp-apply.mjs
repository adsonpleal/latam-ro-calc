#!/usr/bin/env node
// Build `item.json` records for pre-release ids from their divine-pride pages.
//
//   node .agents/skills/add-ro-item/dp-apply.mjs --out new-items.json 400336 450229 …
//   node .agents/skills/add-ro-item/dp-apply.mjs --out new-items.json --query Herosria
//
// The output is the array `apply.mjs` takes, so this is step 1-4 of the skill for an item
// that has no `latam-items.json` row to read. Everything it prints after the records is the
// part that needs a human: clauses it would not encode, job gates it cannot express, and
// the places divine-pride's own parsed server script disagrees with the prose.
//
// Nothing here is a judgement about an item. The structural tables below are the
// calculator's own vocabulary, the script rules live in `dp-script.mjs`, and an input that
// matches neither stops the run instead of being guessed at.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadItem, searchItems } from './dp-source.mjs';
import { mapDescription, crossCheck } from './dp-script.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/**
 * divine-pride's "Sub Type" to the calculator's `itemTypeId` / `itemSubTypeId`.
 *
 * The armour half is `ItemSubTypeId` (`src/app/constants/item-sub-type.enum.ts`). The
 * weapon half is the 256+ block `item.json` already uses, read back off the file itself
 * (every value below has between 26 and 200 live records behind it) rather than copied from
 * any server table — `dp-apply.spec.ts` pins that correspondence by sampling live items.
 */
const SUB_TYPE = {
  // itemTypeId 2 — equipment
  Headgear: { itemTypeId: 2, itemSubTypeId: 512 },
  Armor: { itemTypeId: 2, itemSubTypeId: 513 },
  Shield: { itemTypeId: 2, itemSubTypeId: 514 },
  Garment: { itemTypeId: 2, itemSubTypeId: 515 },
  Shoes: { itemTypeId: 2, itemSubTypeId: 516 },
  'Accessory (Right)': { itemTypeId: 2, itemSubTypeId: 510 },
  'Accessory (Left)': { itemTypeId: 2, itemSubTypeId: 511 },
  Accessory: { itemTypeId: 2, itemSubTypeId: 517 },
  // itemTypeId 1 — weapons, by weapon class
  Dagger: { itemTypeId: 1, itemSubTypeId: 256 },
  Sword: { itemTypeId: 1, itemSubTypeId: 257 },
  'Two-handed Sword': { itemTypeId: 1, itemSubTypeId: 258 },
  Spear: { itemTypeId: 1, itemSubTypeId: 259 },
  'Two-handed Spear': { itemTypeId: 1, itemSubTypeId: 260 },
  Axe: { itemTypeId: 1, itemSubTypeId: 261 },
  'Two-handed Axe': { itemTypeId: 1, itemSubTypeId: 262 },
  Mace: { itemTypeId: 1, itemSubTypeId: 263 },
  Rod: { itemTypeId: 1, itemSubTypeId: 265 },
  'Two-handed Rod': { itemTypeId: 1, itemSubTypeId: 266 },
  Bow: { itemTypeId: 1, itemSubTypeId: 267 },
  Knuckle: { itemTypeId: 1, itemSubTypeId: 268 },
  'Musical Instrument': { itemTypeId: 1, itemSubTypeId: 269 },
  Whip: { itemTypeId: 1, itemSubTypeId: 270 },
  Book: { itemTypeId: 1, itemSubTypeId: 271 },
  Katar: { itemTypeId: 1, itemSubTypeId: 272 },
  Pistol: { itemTypeId: 1, itemSubTypeId: 273 },
  Rifle: { itemTypeId: 1, itemSubTypeId: 274 },
  'Gatling Gun': { itemTypeId: 1, itemSubTypeId: 275 },
  Shotgun: { itemTypeId: 1, itemSubTypeId: 276 },
  'Grenade Launcher': { itemTypeId: 1, itemSubTypeId: 277 },
  'Huuma Shuriken': { itemTypeId: 1, itemSubTypeId: 278 },
};

/**
 * The description's "Jobs:" line to `usableClass`.
 *
 * One token per line, never the 3rd and 4th jobs alongside their base — a token covers its
 * whole line downward, which is the rule §2b of the skill states and `class-lineage.spec.ts`
 * pins. "Sageclasses" is divine-pride's own missing space.
 */
const JOB_GATE = {
  All: ['all'],
  'All Jobs': ['all'],
  'Novice classes': ['Novice'],
  'Swordman classes': ['Swordman'],
  'Knight classes': ['Knight'],
  'Crusader classes': ['Crusader'],
  'Mage classes': ['Mage'],
  'Wizard classes': ['Wizard'],
  'Sage classes': ['Sage'],
  Sageclasses: ['Sage'],
  'Acolyte classes': ['Acolyte'],
  'Priest classes': ['Priest'],
  'Monk classes': ['Monk'],
  'Merchant classes': ['Merchant'],
  'Blacksmith classes': ['Blacksmith'],
  'Alchemist classes': ['Alchemist'],
  'Thief classes': ['Thief'],
  'Assassin classes': ['Assassin'],
  'Rogue classes': ['Rogue'],
  'Archer classes': ['Archer'],
  'Hunter classes': ['Hunter'],
  'Bard classes': ['Bard'],
  'Dancer classes': ['Dancer'],
  'Bard & Dancer classes': ['Bard', 'Dancer'],
  'Taekwon classes': ['Taekwondo'],
  'Star Gladiator classes': ['StarGladiator'],
  'Soul Linker classes': ['SoulLinker'],
  'Ninja classes': ['Ninja'],
  'Gunslinger classes': ['Gunslinger'],
  'Doram classes': ['Doram'],
};

/**
 * Job gates the calculator has no class for, so an item carrying one is skipped entirely
 * rather than offered to the wrong character.
 *
 * "Karnos" is kRO job 4353 — read off its own icon on the item page, `icon_jobs_4353.png`,
 * beside the equally new Druid (4351) and Alitea (4355). None of the three is in
 * `src/app/jobs/`, and `_class-name.ts` has no token that reaches them. An item only they
 * can wear has no encodable audience: `usableClass: ["all"]` would hand a Karnos weapon to
 * every class in the game, which is worse than the item being absent.
 */
const UNSUPPORTED_JOBS = { 'Karnos classes': 'kRO job 4353 (Karnos), a class this calculator does not have' };

/**
 * The two ids where divine-pride's parsed server script contradicts its own prose.
 *
 * `dp-parsed-server-script` settles which wins — the script, which is the server's own
 * behaviour and has already caught a wrong prose line before. Both figures are written out
 * so the choice is reviewable rather than silent, and the cross-check keeps flagging them
 * until this table is what resolves it.
 */
const SCRIPT_OVERRIDES = {
  540061: {
    reason: 'prose says variable cast -10%, the server script says -15%',
    apply: (script) => ({ ...script, vct: ['15'] }),
  },
  700061: {
    reason: 'prose says ranged +15% and critical damage -7%, the server script says +10% and -5%',
    apply: (script) => ({ ...script, range: ['10'], criDmg: ['-5'] }),
  },
};

function structuralFields(parsed) {
  const subType = parsed.info['Sub Type'];
  const mapped = SUB_TYPE[subType];
  if (!mapped) throw new Error(`${parsed.id}: no itemSubTypeId for divine-pride sub type ${JSON.stringify(subType)}`);

  const number = (text) => (text === undefined ? null : Number(String(text).replace(/[^\d.-]/g, '')));
  const level = number(parsed.footer['Weapon Level'] ?? parsed.footer['Armor Level']);

  // Only a head gear needs `location`; every other slot is decided by itemSubTypeId alone.
  const location = mapped.itemSubTypeId === 512 ? parsed.info.Location : null;
  if (mapped.itemSubTypeId === 512 && !['Upper', 'Middle', 'Lower'].includes(location)) {
    throw new Error(`${parsed.id}: head gear with an unknown location ${JSON.stringify(location)}`);
  }

  return {
    slots: parsed.slots,
    itemTypeId: mapped.itemTypeId,
    itemSubTypeId: mapped.itemSubTypeId,
    itemLevel: Number.isFinite(level) ? level : null,
    attack: number(parsed.footer.Attack),
    // dpRO writes "Defense:", iRO writes "Def :".
    defense: number(parsed.footer.Defense ?? parsed.footer.Def) ?? 0,
    weight: number(parsed.footer.Weight ?? parsed.info.Weight) ?? 0,
    requiredLevel: number(parsed.footer['Required Level']) ?? 0,
    location,
    compositionPos: null,
  };
}

export function buildRecord(parsed, { resolvePartner, validKeys }) {
  // dpRO labels the job gate "Jobs:"; iRO writes either "Usable by :" or "Class :", and in
  // the latter case the same label also names the slot on the dpRO side. Each candidate is
  // tried against the table, and only a value the table knows is accepted as the gate.
  const candidates = [parsed.footer.Jobs, parsed.footer['Usable by'], parsed.footer.Class].filter(Boolean);
  const jobs = candidates.find((value) => JOB_GATE[value] || UNSUPPORTED_JOBS[value]);
  if (UNSUPPORTED_JOBS[jobs]) return { skipped: { id: parsed.id, name: parsed.name, why: UNSUPPORTED_JOBS[jobs] } };

  const usableClass = JOB_GATE[jobs];
  if (!usableClass) {
    throw new Error(`${parsed.id}: no usableClass for any of ${JSON.stringify(candidates)}`);
  }

  const mapped = mapDescription(parsed.descriptionLines, { resolvePartner, validKeys });
  const override = SCRIPT_OVERRIDES[parsed.id];
  const script = override ? override.apply(mapped.script) : mapped.script;

  return {
    record: {
      id: parsed.id,
      preRelease: true,
      aegisName: parsed.aegisName,
      name: parsed.name,
      unidName: parsed.info['Sub Type'],
      resName: '',
      description: parsed.description.replace(/\s+$/, ''),
      ...structuralFields(parsed),
      usableClass,
      script,
    },
    notes: {
      id: parsed.id,
      name: parsed.name,
      unmapped: mapped.unmapped,
      unmodelled: mapped.unmodelled,
      unresolvedPartners: mapped.unresolvedPartners,
      override: override?.reason,
      cross: override ? [] : crossCheck(script, parsed.parsedScript),
    },
  };
}

async function main() {
  const argv = process.argv.slice(2);
  const out = argv[argv.indexOf('--out') + 1];
  if (!out || argv.indexOf('--out') < 0) throw new Error('usage: dp-apply.mjs --out <file.json> [--query <name>] [id …]');

  const ids = argv.filter((arg) => /^\d+$/.test(arg)).map(Number);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--query') {
      const found = await searchItems(argv[i + 1]);
      ids.push(...found.map((item) => item.id));
    }
  }
  const unique = [...new Set(ids)].sort((a, b) => a - b);
  if (!unique.length) throw new Error('no ids to build');

  const itemJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/assets/demo/data/item.json'), 'utf8'));
  const rawBonus = fs.readFileSync(path.join(ROOT, 'src/app/utils/create-raw-total-bonus.ts'), 'utf8');
  const validKeys = new Set([...rawBonus.matchAll(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*0\s*,/gm)].map((m) => m[1]));

  console.log(`fetching ${unique.length} divine-pride pages…`);
  const parsedById = new Map();
  const failed = [];
  let cursor = 0;
  const worker = async () => {
    while (cursor < unique.length) {
      const id = unique[cursor++];
      try {
        const parsed = await loadItem(id);
        if (parsed) parsedById.set(id, parsed);
        else failed.push({ id, why: 'HTTP 404' });
      } catch (error) {
        failed.push({ id, why: error.message });
      }
    }
  };
  await Promise.all([0, 1, 2, 3].map(worker));

  // A set partner is resolved by its English name against item.json AND against this batch,
  // since a set's own pieces arrive together and none of them is in the file yet.
  const byName = new Map();
  const put = (name, id) => {
    const key = (name || '').trim();
    if (!key) return;
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(id);
  };
  for (const record of Object.values(itemJson)) put(record.name, record.id);
  for (const parsed of parsedById.values()) put(parsed.name, parsed.id);

  // A partner has to be EQUIPPABLE, not merely present. `presentInLatam` comes from
  // latam-items.json, so a record that is neither shipped nor flagged `preRelease` is in the
  // file but in no dropdown — and a set bonus gating on it could never fire, which is a
  // modelled bonus that is really dead text. Such a partner is treated as unresolved: the
  // whole set line is left unencoded and reported, exactly as an unknown name would be.
  const latamItems = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/assets/demo/data/latam-items.json'), 'utf8'));
  const equippable = (id) => !!latamItems[id] || !!itemJson[id]?.preRelease || parsedById.has(id);
  const resolvePartner = (name) => {
    for (const key of [name, `${name} [1]`, `${name} [2]`, `${name} [3]`, `${name} [4]`]) {
      const hit = byName.get(key);
      if (hit && hit.length === 1) return equippable(hit[0]) ? hit[0] : null;
    }
    return null;
  };

  const records = [];
  const notes = [];
  const skipped = [];
  for (const id of unique) {
    const parsed = parsedById.get(id);
    if (!parsed) continue;
    if (itemJson[id]) {
      skipped.push({ id, name: parsed.name, why: 'ALREADY in item.json' });
      continue;
    }
    const built = buildRecord(parsed, { resolvePartner, validKeys });
    if (built.skipped) {
      skipped.push(built.skipped);
      continue;
    }
    records.push(built.record);
    notes.push(built.notes);
  }

  fs.writeFileSync(out, `${JSON.stringify(records, null, 1)}\n`);
  console.log(`\nwrote ${records.length} records to ${out}`);

  const report = (label, rows) => {
    if (!rows.length) return;
    console.log(`\n=== ${label} (${rows.length}) ===`);
    for (const row of rows) console.log(' ', row);
  };
  report(
    'SKIPPED',
    skipped.map((s) => `${s.id} ${s.name} — ${s.why}`),
  );
  report(
    'COULD NOT FETCH',
    failed.map((f) => `${f.id} — ${f.why}`),
  );
  report(
    'CLAUSES NOT ENCODED',
    notes.flatMap((n) => n.unmapped.map((c) => `${n.id} ${n.name}: ${c}`)),
  );
  report(
    'EFFECTS THE ENGINE HAS NO STAGE FOR',
    notes.flatMap((n) => n.unmodelled.map((u) => `${n.id} ${n.name}: ${u.clause} [${u.why}]`)),
  );
  report(
    'SET PARTNERS NOT RESOLVED',
    notes.flatMap((n) => n.unresolvedPartners.map((p) => `${n.id} ${n.name}: ${p.names.join(', ')}`)),
  );
  report(
    'PROSE OVERRIDDEN BY THE PARSED SERVER SCRIPT',
    notes.filter((n) => n.override).map((n) => `${n.id} ${n.name}: ${n.override}`),
  );
  report(
    'PARSED SCRIPT FIGURES NOT IN THE RECORD',
    notes.flatMap((n) => n.cross.map((c) => `${n.id} ${n.name}: ${c.text}`)),
  );
}

if (process.argv[1] && import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
