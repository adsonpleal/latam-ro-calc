/**
 * What a tool owes the agent beyond a number: the target the link names, a warning for
 * anything the game would refuse, and hits to kill that hold without a lucky critical.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { loadDatasetFromDisk } from '../data/dataset.node';
import { createMcpServer } from '../mcp-server';

const dataset = loadDatasetFromDisk();
let client: Client;

const call = async (name: string, args: Record<string, unknown> = {}) => {
  const res: any = await client.callTool({ name, arguments: args });
  const text = res.content[0].text as string;
  return { data: JSON.parse(text), bytes: text.length, isError: !!res.isError };
};

beforeAll(async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'spec', version: '1.0.0' });
  await Promise.all([createMcpServer(dataset).connect(serverTransport), client.connect(clientTransport)]);
});

/** The text of a call refused before it reaches the tool. */
const refusal = async (name: string, args: Record<string, unknown>) => {
  const res: any = await client.callTool({ name, arguments: args });
  return res.isError ? (res.content[0].text as string) : undefined;
};

const AMITERA = 20924;
const DUMMY = 21077;
/** A Windhawk whose stats fit the 200/50 budget. */
const windhawk = {
  class: 4257, level: 200, jobLevel: 50, stats: { str: 1, agi: 100, vit: 1, int: 1, dex: 120, luk: 1, con: 5 },
  gear: { weapon: 700016, weaponRefine: 11, ammo: 1773 }, atkSkill: 'Focused Arrow Strike==5',
};
/** The same archer with a bow that takes cards, holding one that procs. */
const slotted = { ...windhawk, gear: { weapon: 18186, weaponRefine: 9, weaponCard1: 4628, ammo: 1773 } };
/** A Cardinal with a mace and no critical rate to speak of. */
const cardinal = {
  class: 4256, level: 215, jobLevel: 50, stats: { str: 120, dex: 100, luk: 40, pow: 60 },
  gear: { weapon: 590010, weaponRefine: 10 }, atkSkill: 'Petitio==10', skills: { passive: { Petitio: 10 } },
};

describe('the target a link names', () => {
  let share: string;
  beforeAll(async () => {
    share = (await call('calculate', { build: windhawk, target: { monsterId: AMITERA } })).data.share;
  });

  it('is the one every damage tool ranks against', async () => {
    const direct = (await call('calculate', { build: { share } })).data;
    const slot = (await call('optimize_slot', { build: { share }, slot: 'weapon', candidates: [700016] })).data;
    const compared = (await call('compare_builds', { builds: [{ share }, { share, level: 199 }] })).data;

    expect(direct.target.id).toBe(AMITERA);
    expect(slot.target.id).toBe(AMITERA);
    expect(slot.current.dps).toBe(direct.damage.skill.dps);
    expect(compared.target.id).toBe(AMITERA);
    expect(compared.ranking[0].dps).toBe(direct.damage.skill.dps);
  });

  it('travels on in the links those tools hand back', async () => {
    const slot = (await call('optimize_slot', { build: { share }, slot: 'weapon', candidates: [18186] })).data;
    const compared = (await call('compare_builds', { builds: [{ share }, { share, level: 199 }] })).data;
    for (const link of [slot.share, compared.ranking[0].share]) {
      expect((await call('parse_share_link', { share: link })).data.battle.target.monsterId).toBe(AMITERA);
    }
  });

  it('gives way to the one the caller names', async () => {
    const { data } = await call('compare_builds', { builds: [{ share }, { share }], target: { monsterId: DUMMY } });
    expect(data.target.id).toBe(DUMMY);
  });

  it('is called out when the compared links disagree on it', async () => {
    const other = (await call('calculate', { build: windhawk, target: { monsterId: DUMMY } })).data.share;
    const { data } = await call('compare_builds', { builds: [{ share }, { share: other }] });
    expect(data.target.id).toBe(AMITERA);
    expect(data.warnings.join()).toMatch(/alvos diferentes/);
  });

  it('keeps the link’s procs in the damage table', async () => {
    const build = { share: readFileSync('src/app/replay/__tests__/fixtures/se-betelgeuse-firmamento-build.txt', 'utf8').trim() };
    const target = { monsterId: DUMMY };
    const linked = (await call('calculate', { build, effects: ['Carta Jitterbug'], target })).data;
    expect(linked.damage.skill.dps).not.toBe((await call('calculate', { build, effects: [], target })).data.damage.skill.dps);
    const table = (await call('damage_table', { build: { share: linked.share }, monsterIds: [DUMMY, AMITERA] })).data;
    expect(table.rows[0].dps).toBe(linked.damage.skill.dps);
  });
});

describe('a build the game would refuse', () => {
  it('rejects a misspelt attack skill and names the close ones', async () => {
    const { data, isError } = await call('calculate', { build: { ...cardinal, atkSkill: 'Petito==10' } });
    expect(isError).toBe(true);
    expect(data.error).toMatch(/Petito==10/);
    expect(data.error).toMatch(/Parecidas: Petitio==10/);
    expect((await call('calculate', { build: { ...cardinal, atkSkill: 'Petito' } })).data.error).toMatch(/Petitio==10/);
  });

  it('warns about a proc the build does not have', async () => {
    const { data } = await call('calculate', { build: windhawk, effects: ['Not a proc'] });
    expect(data.warnings.join()).toMatch(/Not a proc/);
  });

  it('rejects a refine past the cap instead of crashing', async () => {
    for (const refine of [19, 25, -1]) {
      const { data, isError } = await call('calculate', { build: { ...cardinal, gear: { weapon: 590010, weaponRefine: refine } } });
      expect(isError).toBe(true);
      expect(data.error).toMatch(/weaponRefine/);
    }
  });

  it('warns about stat points that were never earned', async () => {
    const stats = { str: 130, agi: 130, vit: 130, int: 130, dex: 130, luk: 130, pow: 100, con: 100 };
    const { data } = await call('calculate', { build: { ...cardinal, stats } });
    expect(data.warnings.join('\n')).toMatch(/pontos de atributo/i);
    expect(data.warnings.join('\n')).toMatch(/pontos de talento/i);
  });

  it('warns about a misspelt skill, a wrong card, a full socket and a foreign enchant', async () => {
    const { data } = await call('calculate', {
      build: {
        ...cardinal,
        gear: { weapon: 590010, weaponRefine: 10, weaponCard1: 4035, weaponCard4: 4035, weaponEnchant3: 4700, headUpper: 590010 },
        options: { 0: 'criDmg:500', 1: 'nonsense', 2: 'fooBar:3' },
        skills: { active: { 'Glorya': 5 }, passive: { Petitio: 99 } },
      },
    });
    const text = data.warnings.join('\n');
    expect(text).toMatch(/Glorya/);
    expect(text).toMatch(/Petitio.*99/);
    expect(text).toMatch(/weaponCard1/);
    expect(text).toMatch(/weaponEnchant3/);
    expect(text).toMatch(/headUpper/);
    expect(text).toMatch(/criDmg:500/);
    expect(text).toMatch(/nonsense/);
    expect(text).toMatch(/fooBar/);
  });

  it('warns about gear of another class or a higher level', async () => {
    const { data } = await call('calculate', { build: { ...cardinal, level: 200, gear: { weapon: 700016, weaponRefine: 5 } } });
    expect(data.warnings.join('\n')).toMatch(/weapon.*classe/);
  });

  it('says why a skill deals nothing', async () => {
    const { data } = await call('calculate', { build: { ...cardinal, gear: { weapon: 550011 } } });
    expect(data.damage.skill).toMatchObject({ dps: 0, requires: expect.any(String) });
    expect(data.damage.skill.castsToKill).toBeUndefined();
  });

  it('says nothing about a legal build', async () => {
    const { data } = await call('validate_build', { build: windhawk });
    expect(data.problems).toEqual([]);
    expect(data.valid).toBe(true);
    expect(data.statPoints.left).toBeGreaterThanOrEqual(0);
    expect(data.traitPoints).toEqual({ total: 7, used: 5, left: 2 });
  });
});

describe('kills that do not need luck', () => {
  it('counts casts without a critical while the rate is under 100%', async () => {
    const { data } = await call('calculate', { build: cardinal, target: { monsterId: AMITERA } });
    const { skill } = data.damage;
    expect(skill.critRate).toBeLessThan(100);
    expect(skill.noCrit.min).toBeLessThan(skill.min);
    expect(skill.castsToKill).toBe(Math.ceil(data.target.hp / (skill.noCrit.min * skill.hits)));
    expect(skill.castsToKillAllCrit).toBe(Math.ceil(data.target.hp / (skill.min * skill.hits)));
    expect(skill.castsToKill).toBeGreaterThan(skill.castsToKillAllCrit);
  });

  it('reports the same figures in the table', async () => {
    const one = (await call('calculate', { build: cardinal, target: { monsterId: AMITERA } })).data.damage.skill;
    const row = (await call('damage_table', { build: cardinal, monsterIds: [AMITERA] })).data.rows[0];
    expect(row).toMatchObject({ critRate: one.critRate, accuracy: one.accuracy, castsToKill: one.castsToKill, castsToKillAllCrit: one.castsToKillAllCrit });
    expect(row.hpPctPerCast).toBeGreaterThan(0);
  });
});

describe('the timing of a cast', () => {
  it('shows what is left after the reductions, next to the base', async () => {
    // Arcebispo (Capa) takes a second off Adoramus next to Sumo Sacerdote (Meio).
    const build = { class: 4256, level: 230, jobLevel: 50, stats: { int: 120, dex: 120 }, gear: { weapon: 550011 }, atkSkill: 'Adoramus==10' };
    const { data } = await call('calculate', { build });
    expect(data.stats.cast.base.cd).toBeGreaterThan(0);
    const faster = (await call('calculate', { build: { ...build, gear: { ...build.gear, costumeEnchantMiddle: 29514, costumeEnchantGarment: 29516 } } })).data;
    expect(faster.stats.cast.cd).toBeLessThan(data.stats.cast.cd);
    expect(faster.stats.cast.base.cd).toBe(data.stats.cast.base.cd);
    expect(faster.damage.skill.castsPerSec).toBeGreaterThan(data.damage.skill.castsPerSec);
  });
});

describe('optimize_slot', () => {
  it('tests the whole slot and says how many it left out', async () => {
    const { data } = await call('optimize_slot', { build: windhawk, slot: 'headUpper' });
    expect(data.available).toBeGreaterThan(40);
    expect(data.tested + (data.untested ?? 0)).toBe(data.available);
    expect(data.untested ?? 0).toBe(0);
    expect(data.ranking[0].deltaPct).toBeGreaterThan(0);
  });

  it('finds the candidates of a card or enchant socket on its own', async () => {
    const card = await call('optimize_slot', { build: slotted, slot: 'weaponCard1', limit: 3 });
    expect(card.isError).toBe(false);
    expect(card.data.ranking[0].deltaPct).toBeGreaterThan(0);
    for (const r of card.data.ranking) expect(dataset.itemIndex.get(r.id)!.slotTags).toContain('weaponCard');
  });

  it('never carries a card or enchant the candidate cannot hold', async () => {
    const socketless = Object.values(dataset.items).find((i: any) => i.presentInLatam && !i.slots && dataset.itemIndex.get(i.id)?.slotTags?.includes('weapon') && i.itemSubTypeId === 267) as any;
    const { data } = await call('optimize_slot', { build: slotted, slot: 'weapon', candidates: [socketless.id] });
    expect(data.ranking[0].dropped).toContain('weaponCard1');
  });

  it('does not arm an automatic comparison with a worse piece', async () => {
    const best = (await call('optimize_slot', { build: windhawk, slot: 'weapon', limit: 1 })).data.ranking[0];
    const { data } = await call('optimize_slot', { build: { ...windhawk, gear: { ...windhawk.gear, weapon: best.id } }, slot: 'weapon', limit: 1 });
    expect(data.ranking[0].deltaPct).toBeLessThanOrEqual(0);
    expect((await call('parse_share_link', { share: data.share })).data.compare).toBeNull();
    expect(data.note).toMatch(/nenhum/i);
  });

  it('can fill the sockets of the finalists', async () => {
    const plain = (await call('optimize_slot', { build: windhawk, slot: 'weapon', candidates: [700016, 18186] })).data;
    const filled = (await call('optimize_slot', { build: windhawk, slot: 'weapon', candidates: [700016, 18186], fill: true })).data;
    expect(filled.ranking[0].dps).toBeGreaterThan(plain.ranking[0].dps);
    expect(filled.ranking[0].filled).toBeTruthy();
  });
});

describe('reading builds and items', () => {
  it('parse_share_link reports grade and random bonuses next to the piece', async () => {
    const build = { ...windhawk, gear: { ...windhawk.gear, weaponGrade: 'C' }, options: { 0: 'criDmg:10' } };
    const { url } = (await call('share_link', { build })).data;
    const { data } = await call('parse_share_link', { share: url });
    expect(data.gear.weapon).toMatchObject({ refine: 11, grade: 'C', options: { 0: 'criDmg:10' } });
    expect(data.statPoints.left).toBeGreaterThanOrEqual(0);
  });

  it('item_options lists sockets, enchants by position and option numbers', async () => {
    const { data } = await call('item_options', { id: 590010 });
    const weapon = data.slots.find((s: any) => s.slot === 'weapon');
    expect(weapon.refine).toBe('weaponRefine 0-18');
    expect(weapon.options.numbers).toEqual([0, 1, 2]);
    const automatron = await call('item_options', { id: 450178 });
    const armor = automatron.data.slots[0];
    expect(armor.enchants.length).toBeGreaterThan(0);
    expect(armor.enchants[0].field).toMatch(/^armorEnchant[1-3]$/);
    expect(armor.enchants[0].items[0]).toMatchObject({ id: expect.any(Number), name: expect.any(String) });
  });

  it('search_monsters finds a map by its code and by its label', async () => {
    const byQuery = (await call('search_monsters', { query: 'amicitia1' })).data.monsters.map((m: any) => m.id);
    const byMap = (await call('search_monsters', { map: 'amicitia1' })).data.monsters.map((m: any) => m.id);
    expect(byQuery).toEqual(expect.arrayContaining([20924, 20925, 20926, 20927]));
    expect(byMap).toEqual(expect.arrayContaining([20924, 20925, 20926, 20927]));
    const ogh = (await call('search_monsters', { map: 'Glastheim Antiga' })).data;
    expect(ogh.total).toBeGreaterThan(5);
    expect(ogh.monsters[0].map).toMatch(/1@gl_k/);
  });

  it('search_items takes a skill by name, and get_item names the skill a bonus is for', async () => {
    const byName = (await call('search_items', { skill: 'Petitio' })).data;
    const byId = (await call('search_items', { skill: '5283' })).data;
    expect(byName.total).toBeGreaterThan(0);
    expect(byName.total).toBe(byId.total);
    const item = (await call('get_item', { id: byName.items[0].id })).data;
    const bonus = item.bonuses.find((b: any) => b.key.includes('5283'));
    expect(bonus.label).not.toMatch(/5283/);
  });

  it('flags MVP cards and lets a search leave them out', async () => {
    expect((await call('get_item', { id: 4147 })).data.mvpCard).toBe(true);
    const all = (await call('search_items', { slot: 'weaponCard', limit: 50 })).data.total;
    const common = (await call('search_items', { slot: 'weaponCard', mvpCards: false, limit: 50 })).data;
    expect(common.total).toBeLessThan(all);
    expect(common.items.some((i: any) => i.mvpCard)).toBe(false);
  });
});

describe('answer size', () => {
  it('compare_builds stays small unless the full results are asked for', async () => {
    const builds = [windhawk, { ...windhawk, level: 199 }];
    const brief = await call('compare_builds', { builds });
    const full = await call('compare_builds', { builds, include: ['details'] });
    expect(brief.bytes).toBeLessThan(5000);
    expect(brief.data.details).toBeUndefined();
    expect(full.data.details['Build 1'].damage.skill.dps).toBe(brief.data.ranking.find((r: any) => r.label === 'Build 1').dps);
  });
});

describe('an argument the tool does not have', () => {
  it('is refused instead of answering for another monster', async () => {
    expect(await refusal('calculate', { build: cardinal, monster: AMITERA })).toContain('monster');
    expect(await refusal('calculate', { build: { ...cardinal, monster: AMITERA } })).toContain('monster');
    expect(await refusal('calculate', { build: cardinal, target: { id: AMITERA } })).toContain('id');
    expect(await refusal('calculate', { build: { ...cardinal, stats: { strength: 100 } } })).toContain('strength');
    expect(await refusal('calculate', { build: cardinal, target: { monsterId: AMITERA } })).toBeUndefined();
  });
});
