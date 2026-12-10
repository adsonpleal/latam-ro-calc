import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { decodeReplay } from 'rrfparser';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadDatasetFromDisk } from '../../../mcp/src/data/dataset.node';
import { BuildInput, ITEM_ID_KEYS, resolveBuild } from '../../../mcp/src/engine/build-input';
import { buildShareUrl, parseShare, toPreset } from '../../../mcp/src/engine/share';
import { solve } from '../../../mcp/src/engine/solve';
import { FoodStatList, MYSTIC_POWDER, StatStickIds } from '../constants/food-stat-list';
import { JobBuffs } from '../constants/job-buffs';
import { petLoyaltyFromIntimacy } from '../constants/pet-loyalty';
import { Calculator } from '../core/calculator';
import { applyGuaranaCandy, CalculatorController, collectBuffBonuses, collectConsumables } from '../core/calculator-controller';
import { customOptionScripts } from '../core/custom-attachments';
import { parseOptionScripts } from '../core/option-scripts';
import { isShareToken, readShareToken } from '../core/share-path';
import { loadReplayFixture } from '../replay/__tests__/load-fixture';
import { replayToModel } from '../replay/replay-to-model';

/**
 * Firmamento on Betelgeuse: 855 M and 542 M where the simulator showed 163 M and 154 M.
 *
 * Two recordings from the same account on 03 and 04/12/2026 (two Sky Emperors, 245/50 and
 * 240/50, sharing one set of gear), each ending in a single Firmamento Nv10 that kills the
 * boss, plus the build the player posted for them. Loaded as posted, the simulator is 5,3×
 * and 3,5× under. Nothing in the formula is wrong; three things the link as posted did not
 * carry are:
 *
 *  - **Carta Jitterbug** (27109, with 27108 + 27107): "3% de chance de se transformar em
 *    Grand Pere por 6 segundos … Dano físico e mágico contra oponentes de propriedade Neutro
 *    +200%". Betelgeuse is Neutro 2. The transform is EFST 665 on the recorder and it is up
 *    at both hits. The engine already has it, as a chance effect that starts switched off —
 *    and it doubles this hit.
 *  - **FOR Ancestral** (310908, on the boots): "3% de chance … por 10 segundos. FOR +100.
 *    Dano físico corpo a corpo +10%". It shows as STR 120+73 → 120+173 in ZC_COUPLESTATUS and
 *    +100 on the status ATK line. Inside the window on the 03 hit; on the 04 one it lands
 *    421 ms *after* the packet. Also a chance effect in the engine, worth ×1,20 here.
 *  - **Lex Aeterna** on the boss (EFST 22), recast by the priest until the Firmamento spends
 *    it. A plain ×2 on one hit, which the simulator did not have before these recordings and
 *    now offers as a target debuff; with Aliviar Nv5 (×0,5, which the link did not carry
 *    either: the picker defaults to 0) the two cancel exactly.
 *
 * The player fishes for the two procs before the one Firmamento: both recordings are a run of
 * Aloe Vera (self-Provoke, a physical "attack" that rolls the 3%) until the icons come up.
 *
 * **Read from the file instead of from the link**, the two recordings differ from the posted
 * build in four ways:
 *
 *  - the party buffs. Sacramentum, Poder de Odin, Espírito do Falcão, Postura do Universo and
 *    three consumables are not lit on 04; Impositio Manus, Manejo Perfeito, Força Violenta,
 *    Encanto de Órion, Impacto Explosivo and Religio are not lit on 03;
 *  - **Energético Físico** (100232, melee +15%), which the link ticks. Its icon is EFST 1170
 *    `ADD_ATK_DAMAGE` (rAthena's `Add_Atk_Potion`): lit in neither file, and the item is
 *    never consumed in either;
 *  - **the pet**. Both characters walk a loyal Abelha-Rainha (9193: "Anula a penalidade de
 *    tamanho da arma" at the top tier). A pet has no icon, the link has none, and the pet
 *    block stores no species here (`view` -1, the animal never on screen), so
 *    `replayToModel` leaves it out — but the block does carry the name, the level (78,
 *    Mistress's) and the intimacy. It changes nothing on 04, where Manejo Perfeito is up,
 *    and is worth ×1,24 on 03, where it is not;
 *  - the attributes. ZC_COUPLESTATUS carries the game's own totals, 5 to 15 points above the
 *    engine's on all six. On 04 every point has a name: the six stat sticks (lit, absent
 *    from the link; +5 each over Bolinho Divino), Pó Místico (lit; SOR +10) and a Bênção and
 *    Aumentar Agilidade that give +17 and +19 where the link's Nv 10 gives +10 and +12 — the
 *    simulator's "Job 70" row, a caster 70 job levels up.
 *
 * With those, the transform and Lex, **04 is within 2%** (532,1 M against 541,9 M) and
 * **03 is 1,24× under** (689,5 M against 855,1 M) — from 3,5× and 5,3×.
 *
 * Both closed by about two points on 10/12/2026, when the client named the costume both
 * characters wear on the head — 400232 [Visual] Homem de Neve — and it got a record. The
 * costume itself pays nothing (its bonuses only run "[Durante o Evento]", and the client
 * gives that event no end date, so the record carries no script); what pays is the Fatal
 * stone socketed in it, which the import could not reach while the costume was unknown.
 *
 * **What is left on 03 the file does not name.** Ruled out: the target debuffs (the same six
 * in both files; Sismo is a flat +50% at any level) and the status window (ATQ, P.ATQ and
 * T.CRÍT sit a few points from the 04 ones once the +100 FOR is counted). The one assumption
 * that would leave both recordings at the same residual is Aliviar at Nv4 on the second
 * attempt of 03 — the boss is out of sight for 260 s between the wipe and the kill, and a
 * recast there would not be in the file. The party's own packets argue against it: the same
 * Cometa lands 70.750 before and 69.880 after, and the same Avanço Sísmico goes 6.081 →
 * 10.220, ×1,68 against the +75% of a Garra Sombria that was not up the first time. The
 * ×1,2 between the two residuals is also the engine's own weight for FOR Ancestral, and the
 * one FOR-driven stage never measured against a recording is Fúria Estelar,
 * (nível + FOR + DES + SOR) ÷ 3: +246% and +299% here. rAthena caps it at 75% in renewal,
 * which would leave both recordings 2× under — LATAM does not.
 *
 * Party recordings stay leads, not evidence. What is pinned as *fact* is the first block:
 * what the two files carry. The residuals are pinned so that whatever closes 03 shows up
 * here as a failing number.
 */

const dataset = loadDatasetFromDisk();
/** The share token of the build the player posted for these two recordings. */
const POSTED_BUILD = readFileSync(resolve(process.cwd(), 'src/app/replay/__tests__/fixtures/se-betelgeuse-firmamento-build.txt'), 'utf8').trim();

interface Recording { file: string; packet: number }
const DEC_03: Recording = { file: 'se-betelgeuse-firmamento-245.rrf', packet: 855_050_814 };
const DEC_04: Recording = { file: 'se-betelgeuse-firmamento-240.rrf', packet: 541_895_597 };

const BETELGEUSE = 20994;
const FIRMAMENTO = 5474;
const NPC_RELIEVE_ON = 771;
const NPC_RELIEVE_OFF = 772;
const EFST_LEX_AETERNA = 22;
/** EFST_ACTIVE_MONSTER_TRANSFORM — the Grand Pere transform of the Jitterbug set. */
const EFST_GRAND_PERE = 665;
const EFST_RELIEVE_DAMAGE = 1166;
/** Energético Físico's icon: rAthena's Add_Atk_Potion starts SC_ADD_ATK_DAMAGE. */
const EFST_ADD_ATK_DAMAGE = 1170;
const ENERGETICO_FISICO = 100232;
/** Ovo de Abelha-Rainha — the Mistress pet (mob 1059, level 78). */
const ABELHA_RAINHA_EGG = 9193;
const MISTRESS = 1059;
const COMETA = 2213;
const AVANCO_SISMICO = 5296;
/** ZC_COUPLESTATUS id of STR, and the status-window id of the status ATK line. */
const SP_STR = 13;
const SP_STATUS_ATK = 41;
/** Lex Aeterna doubles one hit: a target debuff of the simulator, lit on the boss at both hits. */
const LEX_AETERNA = { 'Lex Aeterna': 1 };
/** Bênção and Aumentar Agilidade at the simulator's "Job 70" row: +17 and +19 instead of +10 and +12. */
const JOB_70_CASTER = { Clementia: 17, Cantocandidus: 17 };
/** SC_FOOD_STR_CASH … SC_FOOD_LUK_CASH (the six biscuit sticks, in rAthena's stat order) and Pó Místico. */
const STICK_ICONS = [271, 272, 273, 274, 275, 276];
const EFST_MYSTIC_POWDER = 666;
const STICKS = FoodStatList.map((stat) => Number(stat[0].value));
/** Both bosses cast NPC_RELIEVE_ON at Nv5 and never recast it in view. */
const ALIVIAR = 5;

const JITTERBUG = 'Carta Jitterbug';
const FOR_ANCESTRAL = 'FOR Ancestral';

/**
 * The buffs of the posted build that differ between the two recordings, with the icon each
 * one lights on the recorder. Every other buff of the link is lit in both files.
 */
const BUFF_ICON: Record<string, number> = {
  'Impositio Manus': 15, 'Weapon Perfection': 24, 'Power Thrust': 25, 'Magnum Break': 131, Striking: 445,
  Sacramentum: 472, "Odin's Power": 583, 'Falcon Soul': 1058, Religio: 1227,
};
const ACTIVE_ICON: Record<string, number> = { 'Universe Stance': 1039 };
/** Poção Ilimitada, Chá Gelado de Siroma, Macarrão com Petite and Energético Físico. */
const CONSUMABLE_ICON: Record<number, number> = { 14766: 867, 12432: 494, 12434: 496, [ENERGETICO_FISICO]: EFST_ADD_ATK_DAMAGE };

/** ZC_COUPLESTATUS ids of the twelve attributes. */
const ATTRIBUTE_SP: Record<number, string> = { 13: 'str', 14: 'agi', 15: 'vit', 16: 'int', 17: 'dex', 18: 'luk', 219: 'pow', 220: 'sta', 221: 'wis', 222: 'spl', 223: 'con', 224: 'crt' };

const cache = new Map<string, any>();
const replay = (rec: Recording): any => {
  if (!cache.has(rec.file)) cache.set(rec.file, decodeReplay(loadReplayFixture(rec.file)));
  return cache.get(rec.file);
};
const recorder = (rec: Recording): number => replay(rec).sessionInfo.aid;
const hitOf = (rec: Recording): any => replay(rec).damage.find((d: any) => d.source === recorder(rec) && d.damage === rec.packet);

/**
 * The icons lit on `aid` at `time`. An icon with a real timer that ran out counts as off
 * even without an off event; `9999` is the client's "no timer" sentinel, not ten seconds.
 */
function litAt(rec: Recording, aid: number, time: number): Set<number> {
  const on = new Map<number, any>();
  for (const e of replay(rec).statusEvents) {
    if (e.aid !== aid || e.time > time) continue;
    if (e.isOn) on.set(e.statusId, e); else on.delete(e.statusId);
  }
  const lit = new Set<number>();
  for (const [id, e] of on) {
    const timed = e.totalMs > 0 && e.totalMs !== 9999;
    if (!timed || e.time + e.leftMs >= time) lit.add(id);
  }
  return lit;
}

/** Which of the tracked buffs, stances and consumables are NOT lit at the Firmamento. */
function recordedState(rec: Recording) {
  const lit = litAt(rec, recorder(rec), hitOf(rec).time);
  const off = (icons: Record<string, number>) => Object.keys(icons).filter((k) => !lit.has(icons[k]));
  return { buffsOff: off(BUFF_ICON), activesOff: off(ACTIVE_ICON), consumablesOff: off(CONSUMABLE_ICON as any).map(Number) };
}

/** The twelve attribute totals the game itself reports (base + bonus) at the Firmamento. */
function gameAttributes(rec: Recording): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const c of replay(rec).coupleStatus) {
    if (c.time <= hitOf(rec).time && ATTRIBUTE_SP[c.statusId]) totals[ATTRIBUTE_SP[c.statusId]] = c.base + c.plus;
  }
  return totals;
}

/**
 * `posted` is the link exactly as shared (the character's class, level and stats come from
 * the recording). `icons` switches off what the recording does not show and takes the
 * costume slots from the file. `pet` adds the Abelha-Rainha of the pet block at the tier its
 * intimacy gives. `attributes: 'game'` tops the engine's attribute totals up to the game's.
 * `buffs` sets party buffs and target debuffs by name, `consumed` adds consumables.
 */
interface Options {
  state?: 'posted' | 'icons'; effects?: string[]; pet?: boolean; attributes?: 'engine' | 'game'; aliviar?: number;
  buffs?: Record<string, number>; consumed?: number[];
}
function simulate(rec: Recording, { state = 'posted', effects = [], pet = false, attributes = 'engine', aliviar = ALIVIAR, buffs = {}, consumed = [] }: Options = {}) {
  const r = replay(rec);
  const m: any = replayToModel(r, dataset.items as any).model;
  const input: BuildInput = {
    share: POSTED_BUILD, class: m.class, level: m.level, jobLevel: m.jobLevel,
    stats: { str: m.str, agi: m.agi, vit: m.vit, int: m.int, dex: m.dex, luk: m.luk, pow: m.pow, sta: m.sta, wis: m.wis, spl: m.spl, con: m.con, crt: m.crt },
  };
  const s = recordedState(rec);
  input.skills = { buffs: { ...buffs } };
  if (state === 'icons') {
    const zero = (names: string[]) => Object.fromEntries(names.map((n) => [n, 0]));
    input.skills = { buffs: { ...zero(s.buffsOff), ...buffs }, active: zero(s.activesOff) };
    input.gear = Object.fromEntries(ITEM_ID_KEYS.filter((k) => /^costume/.test(k)).map((k) => [k, m[k] ?? null]));
  }
  const rb: any = resolveBuild(input, dataset);
  const { model, char } = rb;
  if (state === 'icons') {
    for (const key of ['consumables', 'consumables2']) model[key] = model[key].filter((id: number) => !s.consumablesOff.includes(id));
  }
  for (const id of consumed) {
    const key = StatStickIds.has(id) ? 'consumables2' : 'consumables';
    if (!model[key].includes(id)) model[key] = [...model[key], id];
  }
  if (pet) {
    model.pet = ABELHA_RAINHA_EGG;
    model.petLoyalty = petLoyaltyFromIntimacy(r.pet.intimacy);
  }
  const { equipAtks, masteryAtks, activeSkillNames, learnedSkillMap } = char
    .setLearnSkills({ activeSkillIds: model.activeSkills, passiveSkillIds: model.passiveSkills })
    .getSkillBonusAndName();
  const { scripts: consumeData, usedHpL } = collectConsumables(model, rb.items);
  const { aspdPotion, buffBonuses } = applyGuaranaCandy({
    consumables: model.consumables, aspdPotion: model.aspdPotion, buffDefs: JobBuffs,
    selectedBuffValues: model.skillBuffs, activeSkillNames,
    buffBonuses: collectBuffBonuses(JobBuffs, model.skillBuffs, activeSkillNames),
  });
  const solve = (extra: Record<string, number>[]) => {
    const calc: any = new Calculator().setMasterItems(rb.items).setHpSpTable(dataset.hpSpTable).setClass(char)
      .setClock(() => new Date(r.sessionInfo.recordedAt));
    calc.loadItemFromModel(model);
    new CalculatorController().runChain(calc, {
      monster: dataset.monsters[BETELGEUSE], relieveLevel: aliviar, equipAtks, masteryAtks,
      buffEquips: buffBonuses.equipAtk, buffMasterys: buffBonuses.masteryAtk, consumeData, aspdPotion,
      extraOptionScripts: [...parseOptionScripts([...model.rawOptionTxts, ...customOptionScripts(model)]), ...extra],
      activeSkillNames, learnedSkillMap, selectedAtkSkill: model.selectedAtkSkill, selectedChances: effects, usedHpL,
    } as any);
    return calc;
  };
  let calc = solve([]);
  let missingAttributes: Record<string, number> = {};
  if (attributes === 'game') {
    const st = calc.dmgCalculator.status;
    const engine: Record<string, number> = {
      str: st.totalStr, agi: st.totalAgi, vit: st.totalVit, int: st.totalInt, dex: st.totalDex, luk: st.totalLuk,
      pow: st.totalPow, sta: st.totalSta, wis: st.totalWis, spl: st.totalSpl, con: st.totalCon, crt: st.totalCrt,
    };
    const game = gameAttributes(rec);
    missingAttributes = Object.fromEntries(Object.keys(game).filter((k) => game[k] !== engine[k]).map((k) => [k, game[k] - engine[k]]));
    calc = solve([missingAttributes]);
  }
  const ds = calc.damageSummary;
  return { rb, calc, missingAttributes, damage: (effects.length ? ds.effectedSkillDamageMax : ds.skillMaxDamage) as number };
}

const bossOf = (rec: Recording): number => hitOf(rec).target;
/** recorded ÷ simulated, with Lex Aeterna on the target. */
const shortBy = (rec: Recording, o: Options) => rec.packet / simulate(rec, { ...o, buffs: { ...LEX_AETERNA, ...o.buffs } }).damage;

describe('Firmamento on Betelgeuse — what the two recordings carry', () => {
  it.each([[DEC_03, 165], [DEC_04, 55]])('one Firmamento Nv10 packet, and it is the killing blow (%#)', (rec, msToDeath) => {
    const r = replay(rec);
    const hit = hitOf(rec);
    expect(hit).toMatchObject({ skillId: FIRMAMENTO, skillLevel: 10, hits: 1 });
    expect(r.damage.filter((d: any) => d.source === recorder(rec) && d.skillId === FIRMAMENTO)).toHaveLength(1);
    expect(r.entities.get(bossOf(rec)).view).toBe(BETELGEUSE);
    const death = r.vanishes.find((v: any) => v.aid === bossOf(rec) && v.kind === 1);
    expect(death.time - hit.time).toBe(msToDeath);
  });

  it.each([[DEC_03], [DEC_04]])('Aliviar is at Nv5: one NPC_RELIEVE_ON, no RELIEVE_OFF, the icon on the boss (%#)', (rec) => {
    const hit = hitOf(rec);
    const casts = replay(rec).skillUses.filter((u: any) => u.source === bossOf(rec) && [NPC_RELIEVE_ON, NPC_RELIEVE_OFF].includes(u.skillId));
    expect(casts.map((u: any) => [u.skillId, u.skillLevel])).toEqual([[NPC_RELIEVE_ON, ALIVIAR]]);
    expect(casts[0].time).toBeLessThan(hit.time);
    expect(litAt(rec, bossOf(rec), hit.time).has(EFST_RELIEVE_DAMAGE)).toBe(true);
  });

  it.each([[DEC_03, 23], [DEC_04, 1683]])('Lex Aeterna goes on the boss and nothing spends it before the Firmamento (%#)', (rec, msBefore) => {
    const r = replay(rec);
    const hit = hitOf(rec);
    const lex = r.statusEvents.filter((e: any) => e.aid === bossOf(rec) && e.statusId === EFST_LEX_AETERNA && e.isOn && e.time < hit.time).at(-1);
    expect(hit.time - lex.time).toBe(msBefore);
    const between = r.damage.filter((d: any) => d.target === bossOf(rec) && d.damage > 0 && d.time > lex.time && d.time < hit.time);
    expect(between).toEqual([]);
  });

  it.each([[DEC_03, 3054, 5015], [DEC_04, 2137, 4987]])('the Grand Pere transform is up at the hit, and lasts five seconds (%#)', (rec, msBefore, duration) => {
    const hit = hitOf(rec);
    const events = replay(rec).statusEvents.filter((e: any) => e.aid === recorder(rec) && e.statusId === EFST_GRAND_PERE);
    expect(events.map((e: any) => e.isOn)).toEqual([true, false]);
    expect(hit.time - events[0].time).toBe(msBefore);
    expect(events[1].time - events[0].time).toBe(duration);
    expect(litAt(rec, recorder(rec), hit.time).has(EFST_GRAND_PERE)).toBe(true);
  });

  /** The +100 FOR of FOR Ancestral: the tick STR goes from 120+73 (120+68 on the 240) up by exactly 100. */
  const strProc = (rec: Recording) => {
    const rows = replay(rec).coupleStatus.filter((c: any) => c.statusId === SP_STR);
    const hit = hitOf(rec);
    const i = rows.findIndex((c: any, n: number) => n > 0 && c.plus - rows[n - 1].plus === 100 && Math.abs(c.time - hit.time) < 10_000);
    return { on: rows[i], off: rows.slice(i + 1).find((c: any) => c.plus < rows[i].plus) };
  };
  const statusAtkAt = (rec: Recording, time: number) =>
    Number(replay(rec).paramChanges.filter((p: any) => p.type === SP_STATUS_ATK && p.time <= time).at(-1).value);

  it('FOR Ancestral is running on the 03 hit: STR 120+173 for ten seconds, status ATK +100', () => {
    const hit = hitOf(DEC_03);
    const { on, off } = strProc(DEC_03);
    expect([on.base, on.plus]).toEqual([120, 173]);
    expect(hit.time - on.time).toBe(5774);
    expect(off.time - on.time).toBe(10_000);
    expect(statusAtkAt(DEC_03, on.time) - statusAtkAt(DEC_03, on.time - 1)).toBe(100);
  });

  it('and on the 04 one it lands 421 ms after the packet', () => {
    const hit = hitOf(DEC_04);
    const { on } = strProc(DEC_04);
    expect([on.base, on.plus]).toEqual([120, 168]);
    expect(on.time - hit.time).toBe(421);
    expect(statusAtkAt(DEC_04, on.time) - statusAtkAt(DEC_04, on.time - 1)).toBe(100);
  });

  it.each([[DEC_03], [DEC_04]])('the posted build wears what the recording wears, bar one costume (%#)', (rec) => {
    const worn: any = replayToModel(replay(rec), dataset.items as any).model;
    const posted: any = simulate(rec).rb.model;
    const differing = ITEM_ID_KEYS.filter((k) => (worn[k] ?? null) !== (posted[k] ?? null));
    // [Visual] Homem de Neve: on both recordings, in neither link — 400232 had no record
    // when the build was shared, so the slot came back empty and so did the stone in it.
    // Both files carry the same Fatal (Upper), +3% critical damage, and so does the link.
    expect(differing).toEqual(['costumeUpper']);
    expect([worn.costumeUpper ?? null, posted.costumeUpper ?? null]).toEqual([400232, null]);
    expect([worn.costumeEnchantUpper, posted.costumeEnchantUpper]).toEqual([29359, 29359]);
  });

  it('the party state is not the link: six buffs are off on 03, three buffs, a stance and three consumables on 04', () => {
    expect(recordedState(DEC_03)).toEqual({
      buffsOff: ['Impositio Manus', 'Weapon Perfection', 'Power Thrust', 'Magnum Break', 'Striking', 'Religio'],
      activesOff: [], consumablesOff: [ENERGETICO_FISICO],
    });
    expect(recordedState(DEC_04)).toEqual({
      buffsOff: ['Sacramentum', "Odin's Power", 'Falcon Soul'],
      activesOff: ['Universe Stance'], consumablesOff: [12432, 12434, 14766, ENERGETICO_FISICO],
    });
  });

  it.each([[DEC_03], [DEC_04]])('the Energético Físico of the link is in neither: icon 1170 never lit, item never consumed (%#)', (rec) => {
    const r = replay(rec);
    expect(r.statusEvents.some((e: any) => e.aid === recorder(rec) && e.statusId === EFST_ADD_ATK_DAMAGE)).toBe(false);
    expect(r.itemDeletes.some((d: any) => d.itemId === ENERGETICO_FISICO)).toBe(false);
    expect(simulate(rec).rb.model.consumables).toContain(ENERGETICO_FISICO);
  });

  it.each([[DEC_03, 983], [DEC_04, 984]])('a loyal Abelha-Rainha walks with the character, and the import cannot place it (%#)', (rec, intimacy) => {
    const r = replay(rec);
    // No species in the block: the animal was never on screen. Name, level and intimacy are.
    expect(r.pet).toMatchObject({ name: 'Abelha-Rainha', level: 78, view: -1, intimacy });
    expect(dataset.monsters[MISTRESS].stats.level).toBe(78);
    expect(replayToModel(r, dataset.items as any).model.pet).toBeUndefined();
    expect(simulate(rec).rb.model.pet).toBeUndefined();
    // "Na Lealdade Alta: Anula a penalidade de tamanho da arma."
    expect(petLoyaltyFromIntimacy(intimacy)).toBe(4);
    expect((dataset.items as any)[ABELHA_RAINHA_EGG].script.ignore_size_penalty).toEqual(['LOYALTY[4]===1']);
  });

  it('Aliviar did not move between the two attempts of 03: the same Cometa before and after, and Avanço Sísmico up by Garra Sombria alone', () => {
    const r = replay(DEC_03);
    const boss = bossOf(DEC_03);
    const on = (skillId: number) => r.damage.filter((d: any) => d.target === boss && d.skillId === skillId).map((d: any) => d.damage);
    const [cometBefore, cometAfter] = on(COMETA);
    expect([cometBefore, cometAfter]).toEqual([70_750, 69_880]);
    const [quakeBefore, quakeAfter] = on(AVANCO_SISMICO);
    expect([quakeBefore, quakeAfter]).toEqual([6_081, 10_220]);
    // Garra Sombria's boss branch is +75%, and it is on the boss only for the second one.
    // A step from Nv5 to Nv4 would add another ×1,2 to both pairs.
    expect(quakeAfter / quakeBefore).toBeCloseTo(1.68, 2);
  });
});

describe('Firmamento on Betelgeuse — what the engine makes of it', () => {
  it('offers both procs as chance effects, switched off until picked', () => {
    const { calc } = simulate(DEC_04);
    const byName = Object.fromEntries(calc.chanceList.map((c: any) => [c.name, c.bonus]));
    expect(byName[JITTERBUG]).toMatchObject({ p_element_neutral: 200 });
    expect(byName[FOR_ANCESTRAL]).toEqual({ str: 100, melee: 10 });
  });

  it('as posted, with neither proc nor Lex, it is 5,3× and 3,5× under the recordings', () => {
    expect(DEC_03.packet / simulate(DEC_03).damage).toBeCloseTo(5.256, 2);
    expect(DEC_04.packet / simulate(DEC_04).damage).toBeCloseTo(3.516, 2);
  });

  it('the Jitterbug transform doubles the hit on a Neutral target, FOR Ancestral adds a fifth', () => {
    const plain = simulate(DEC_03).damage;
    const transformed = simulate(DEC_03, { effects: [JITTERBUG] }).damage;
    const both = simulate(DEC_03, { effects: [JITTERBUG, FOR_ANCESTRAL] }).damage;
    expect(transformed / plain).toBeCloseTo(2.006, 2);
    expect(both / transformed).toBeCloseTo(1.2, 2);
  });

  it('the pet is worth ×1,24 where Manejo Perfeito is down, and nothing where it is up', () => {
    const with03 = simulate(DEC_03, { state: 'icons', effects: [JITTERBUG, FOR_ANCESTRAL], pet: true }).damage;
    const without03 = simulate(DEC_03, { state: 'icons', effects: [JITTERBUG, FOR_ANCESTRAL] }).damage;
    expect(with03 / without03).toBeCloseTo(1.239, 2);
    expect(simulate(DEC_04, { state: 'icons', effects: [JITTERBUG], pet: true }).damage)
      .toBe(simulate(DEC_04, { state: 'icons', effects: [JITTERBUG] }).damage);
  });

  it('the game reports 12 to 15 more points on five attributes than the engine reaches', () => {
    const { missingAttributes } = simulate(DEC_04, { state: 'icons', effects: [JITTERBUG], pet: true, attributes: 'game' });
    expect(missingAttributes).toEqual({ str: 12, agi: 12, vit: 5, int: 12, dex: 12, luk: 15 });
  });

  it('on 04 the sticks, Pó Místico and a Job 70 Bênção and Aumentar Agilidade are every one of those points', () => {
    const lit = litAt(DEC_04, recorder(DEC_04), hitOf(DEC_04).time);
    expect([...STICK_ICONS, EFST_MYSTIC_POWDER].filter((icon) => !lit.has(icon))).toEqual([]);

    const read = { state: 'icons', effects: [JITTERBUG], pet: true, attributes: 'game' } as const;
    expect(simulate(DEC_04, { ...read, consumed: STICKS }).missingAttributes).toEqual({ str: 7, agi: 7, int: 7, dex: 7, luk: 10 });
    expect(simulate(DEC_04, { ...read, consumed: [...STICKS, MYSTIC_POWDER] }).missingAttributes).toEqual({ str: 7, agi: 7, int: 7, dex: 7 });
    expect(simulate(DEC_04, { ...read, consumed: [...STICKS, MYSTIC_POWDER], buffs: JOB_70_CASTER }).missingAttributes).toEqual({});
  });

  it('04 closes to 1,8% with the state, the pet and the attributes read from the file, the transform and Lex', () => {
    expect(shortBy(DEC_04, { state: 'icons', effects: [JITTERBUG] })).toBeCloseTo(1.068, 2);
    expect(shortBy(DEC_04, { state: 'icons', effects: [JITTERBUG], pet: true, attributes: 'game' })).toBeCloseTo(1.018, 2);
    // FOR Ancestral came 421 ms late: counting it would put the engine 12% over. (Not with
    // `attributes: 'game'`, which would cancel its +100: the game's FOR at the hit has none.)
    expect(shortBy(DEC_04, { state: 'icons', effects: [JITTERBUG, FOR_ANCESTRAL], pet: true })).toBeCloseTo(0.881, 2);
  });

  it('03 comes down from 1,62× to 1,24× the same way, and stays there', () => {
    const procs = [JITTERBUG, FOR_ANCESTRAL];
    expect(shortBy(DEC_03, { state: 'icons', effects: procs })).toBeCloseTo(1.619, 2);
    expect(shortBy(DEC_03, { state: 'icons', effects: procs, pet: true })).toBeCloseTo(1.306, 2);
    expect(shortBy(DEC_03, { state: 'icons', effects: procs, pet: true, attributes: 'game' })).toBeCloseTo(1.24, 2);
    // Every buff of the link switched on reads 1,09×, but six of them are off at the hit.
    expect(shortBy(DEC_03, { state: 'posted', effects: procs })).toBeCloseTo(1.091, 2);
  });

  it('Aliviar at Nv4 would leave 03 at the residual of 04 — the one assumption that does, and the packets above deny it', () => {
    const at = shortBy(DEC_03, { state: 'icons', effects: [JITTERBUG, FOR_ANCESTRAL], pet: true, attributes: 'game', aliviar: 4 });
    expect(at).toBeGreaterThan(1.03);
    expect(at).toBeLessThan(1.07);
  });
});

/**
 * The 04 hit as a share link. The posted link opened on the reader's own target with no
 * proc ticked, so nobody it was sent to could see the number it was posted for; and at
 * 4452 characters it was over the length the app accepts, so it did not open at all.
 */
describe('Firmamento on Betelgeuse — the 04 hit as a share link', () => {
  const HP_SELADO = 500_000_000;
  /** Everything the file shows, and nothing the simulator cannot be told through its own controls. */
  const AS_RECORDED: Options = { state: 'icons', pet: true, buffs: { ...LEX_AETERNA, ...JOB_70_CASTER }, consumed: [...STICKS, MYSTIC_POWDER] };

  // A link is solved on the day it is opened, and dated event bonuses lapse. Held at the
  // day of the recording, like `simulate` does through the calculator's own clock.
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(replay(DEC_04).sessionInfo.recordedAt) }); });
  afterAll(() => { vi.useRealTimers(); });

  const recorded = (o: Options = AS_RECORDED) => simulate(DEC_04, o).rb;
  const linkOf = (rb: any, relieveLevel: number) => buildShareUrl(toPreset(rb.model, rb.char), 'https://simulador.latam-tools.com.br', null,
    rb.customItems, { monster: BETELGEUSE, relieveLevel, betelgeuseHp: HP_SELADO, effects: [JITTERBUG] });
  const firmamento = (rb: any, relieveLevel: number, effects: string[]) =>
    (solve(rb, dataset, dataset.monsters[BETELGEUSE], effects, relieveLevel) as any).damageSummary.effectedSkillDamageMax as number;

  it('the posted build has none of the sticks, no Pó Místico and no Lex Aeterna', () => {
    const posted: any = resolveBuild({ share: POSTED_BUILD }, dataset).model;
    expect(posted.consumables2.filter((id: number) => STICKS.includes(id))).toEqual([]);
    expect(posted.consumables).not.toContain(MYSTIC_POWDER);
    expect(posted.skillBuffMap?.['Lex Aeterna'] ?? 0).toBe(0);
  });

  it('carries the target, its Aliviar level, the sealed HP and the transform next to the build', () => {
    const shared = parseShare(linkOf(recorded(), ALIVIAR));

    expect(shared.battle).toEqual({ monster: BETELGEUSE, relieveLevel: ALIVIAR, betelgeuseHp: HP_SELADO, effects: [JITTERBUG] });
    expect(shared.preset['pet']).toBe(ABELHA_RAINHA_EGG);
    expect(shared.preset['consumables']).not.toContain(ENERGETICO_FISICO);
    expect(shared.preset['consumables']).toContain(MYSTIC_POWDER);
    expect(shared.preset['skillBuffMap']).toMatchObject({ ...LEX_AETERNA, ...JOB_70_CASTER });
  });

  it('is short enough for the app to open and for the shortener to take', () => {
    const token = readShareToken(linkOf(recorded(), ALIVIAR));

    expect(isShareToken(token)).toBe(true);
    expect(token!.length).toBeLessThan(POSTED_BUILD.length * 0.6);
    expect(linkOf(recorded(), ALIVIAR).length).toBeLessThan(4000);
  });

  it('reopens on the number it was made from: 532,1 M, 1,8% under the packet', () => {
    const rb = recorded();
    const direct = firmamento(rb, ALIVIAR, [JITTERBUG]);

    const shared = parseShare(linkOf(rb, ALIVIAR));
    const reopened = firmamento(resolveBuild({ share: linkOf(rb, ALIVIAR) }, dataset), shared.battle!.relieveLevel!, shared.battle!.effects!);

    expect(reopened).toBe(direct);
    expect(direct).toBe(532_059_417);
    expect(DEC_04.packet / direct).toBeCloseTo(1.018, 2);
    expect(1 - direct / DEC_04.packet).toBeCloseTo(0.018, 3);
  });

  it('Lex Aeterna and Aliviar Nv5 cancel: the same build with neither lands on the same number', () => {
    const neither = recorded({ ...AS_RECORDED, buffs: { ...JOB_70_CASTER, 'Lex Aeterna': 0 } });
    expect(Math.abs(firmamento(neither, 0, [JITTERBUG]) - firmamento(recorded(), ALIVIAR, [JITTERBUG]))).toBeLessThanOrEqual(1);
  });
});
