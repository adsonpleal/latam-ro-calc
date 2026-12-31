import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ROS_BLOCKED_SKILL_IDS } from 'src/app/ros/ros-rules';
import { SKILL_ID_BY_NAME } from 'src/app/skills';
import { decodeShared, encodeBuild } from 'src/app/core/share-codec';
import { buildSharePath, readShareToken } from 'src/app/core/share-path';
import { loadDatasetFromDisk } from '../data/dataset.node';
import { createMcpServer } from '../mcp-server';

/** RO Stars through the tools an agent calls: from the class list to a build against an opponent. */
const dataset = loadDatasetFromDisk();
const { catalog } = dataset.ros();
const GUNGNIR = catalog.store.find(({ id }) => dataset.ros().items[id]?.name === 'Gungnir')!.id;
const RUNE_KNIGHT = 12;
const SURA = 13;
const ROYAL_GUARD = 11;
const RANGER = 2;

let client: Client;
const call = async (name: string, args: Record<string, unknown> = {}) => {
  const result = await client.callTool({ name, arguments: args }) as any;
  const text = result.content[0].text as string;
  return { data: JSON.parse(text), bytes: text.length, isError: !!result.isError };
};

beforeAll(async () => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'spec', version: '1.0.0' });
  await Promise.all([createMcpServer(dataset).connect(a), client.connect(b)]);
});
afterAll(() => client.close());

describe('finding out what RO Stars allows', () => {
  it('marks the thirteen classes', async () => {
    const { data } = await call('list_classes');

    expect(data.classes.filter((c: any) => c.ros)).toHaveLength(13);
  });

  it('searches the store alone, with its prices, limits and own pieces', async () => {
    const { data } = await call('search_items', { ros: true, slot: 'weapon', classId: RUNE_KNIGHT, limit: 50 });

    expect(data.total).toBeGreaterThan(5);
    for (const { id, price } of data.items) {
      expect(catalog.sells(id, RUNE_KNIGHT), String(id)).toBe(true);
      expect(price).toBe(catalog.priceOf(id));
    }
    expect((await call('search_items', { ros: true, limit: 1 })).data.total).toBeGreaterThanOrEqual(catalog.store.length);
    expect((await call('search_items', { ros: true, query: 'Luxanima' })).data.items[0]).toMatchObject({ limit: 2 });
  });

  it('keeps the normal search as it was', async () => {
    const { data } = await call('search_items', { query: 'Gungnir', limit: 1 });

    expect(data.items[0].price).toBeUndefined();
  });

  it('gives a piece the tournament’s refine, and nothing to enchant or grade', async () => {
    const [slot] = (await call('item_options', { id: GUNGNIR, ros: true })).data.slots;

    expect(slot).toEqual({ slot: 'weapon', refine: 'weaponRefine 0-4', cards: ['weaponCard1', 'weaponCard2'], enchants: [] });
    expect((await call('get_item', { id: GUNGNIR, ros: true })).data).toMatchObject({ price: catalog.priceOf(GUNGNIR) });
    expect((await call('get_item', { id: 450127, ros: true })).isError).toBe(true);
  });

  it('describes the tree with the ids skillTree takes', async () => {
    const { data, bytes } = await call('list_skills', { classId: RUNE_KNIGHT, kind: 'tree' });

    expect(data.tabs).toHaveLength(3);
    expect(data.points).toEqual({ total: 177, perTab: [49, 69, 59] });
    expect(data.tabs.flat().find((s: any) => s.id === 5)).toEqual({ id: 5, name: 'Golpe Fulminante', max: 10 });
    expect(bytes).toBeLessThan(12_000);
    expect((await call('list_skills', { classId: 4252, kind: 'tree' })).isError).toBe(true);
  });

  it('lists no attack the tournament blocks', async () => {
    for (const { id } of dataset.classes.list().filter((c) => catalog && dataset.ros().treeOf(c.id)?.tabs.length)) {
      const { data } = await call('list_skills', { classId: id, ros: true });

      expect(data.skills.length, String(id)).toBeGreaterThan(0);
      expect(data.skills.filter((s: any) => ROS_BLOCKED_SKILL_IDS.has(SKILL_ID_BY_NAME[s.name])), String(id)).toEqual([]);
    }
  });
});

describe('a RO Stars build from nothing', () => {
  const build = { ros: true, class: RUNE_KNIGHT, stats: { str: 120 }, gear: { weapon: GUNGNIR, weaponRefine: 4 }, skillTree: { 5: 10 }, cart: { 12424: 10 } };

  it('is priced, counted and linked', async () => {
    const { data } = await call('calculate', { build });
    const again = await call('calculate', { build: { share: data.share } });

    expect(data.build).toMatchObject({ level: 170, jobLevel: 60 });
    expect(data.ros).toEqual({
      cost: catalog.priceOf(GUNGNIR)! + 4 * 5000 + 10 * catalog.priceOf(12424)!, zenyLeft: 20_000_000 - data.ros.cost,
      skillPoints: { total: 177, used: 10, left: 167 },
    });
    // Golpe Fulminante is not an attack the engine works out, so the number is of one the build does not have.
    expect(data.warnings).toEqual([expect.stringContaining('Nenhuma habilidade ofensiva')]);
    expect(again.data.damage).toEqual(data.damage);
    expect(again.data.ros).toEqual(data.ros);
  });

  it('says what it could not keep', async () => {
    const { data } = await call('validate_build', {
      build: { ...build, level: 200, stats: { pow: 50 }, skillTree: { 5: 10, 2006: 5 }, cart: { [GUNGNIR]: 2, 22540: 9 }, options: { 0: 'atk:10' }, gear: { weapon: GUNGNIR, weaponRefine: 12, armor: 450127 } },
    });
    const text = data.problems.join('\n');

    expect(data.valid).toBe(false);
    for (const said of ['weaponRefine', 'armor:', 'nível 170/60', 'talento', 'bônus aleatórios', 'skillTree:', 'cart: Gungnir', '9 → 2']) expect(text).toContain(said);
  });

  it('is refused over the budget, line by line', async () => {
    const { data } = await call('validate_build', { build: { ...build, cart: { 714: 999 } } });

    expect(data.valid).toBe(false);
    expect(data.problems.at(-1)).toContain('Orçamento');
    expect(data.ros.zenyLeft).toBeLessThan(0);
    expect(data.ros.cart).toContainEqual({ id: 714, name: 'Emperium', quantity: 999, unit: 100_000, subtotal: 99_900_000 });
    expect(data.ros.skillTree).toEqual([{ id: 5, name: 'Golpe Fulminante', level: 10 }]);
  });

  it('takes a fourth class to the third of its line, and asks for the mode first', async () => {
    expect((await call('calculate', { build: { ros: true, class: 4252 } })).data).toMatchObject({ build: { class: RUNE_KNIGHT }, warnings: [expect.stringContaining('modo ROS')] });
    expect((await call('validate_build', { build: { class: RUNE_KNIGHT, skillTree: { 5: 1 } } })).data.problems[0]).toContain('ros: true');
  });

  it('leaves the mode when told to', async () => {
    const { share } = (await call('calculate', { build })).data;
    const { data } = await call('calculate', { build: { share, ros: false, level: 150 } });

    expect(data.ros).toBeUndefined();
    expect(data.build.level).toBe(150);
  });

  it('is offered store pieces by optimize_slot, with their price', async () => {
    const { data } = await call('optimize_slot', { build, slot: 'accLeft', limit: 5 });

    expect(data.ranking.length).toBeGreaterThan(0);
    for (const { id, price } of data.ranking) expect(price).toBe(catalog.priceOf(id));
  });
});

describe('against another player', () => {
  const attacker = { ros: true, class: SURA, stats: { str: 100, dex: 80 }, atkSkill: 'Tiger Cannon==10' };
  const opponent = async (vit: number) => (await call('share_link', { build: { ros: true, class: RUNE_KNIGHT, stats: { vit } } })).data.url as string;

  it('counts against the opponent’s own HP and defense', async () => {
    const [frail, tough] = await Promise.all([1, 120].map(async (vit) => (await call('calculate', { build: attacker, target: { player: await opponent(vit) } })).data));

    expect(frail.target).toMatchObject({ name: 'Cavaleiro Rúnico', level: 170 });
    expect(frail.target.id).toBeUndefined();
    expect(tough.target.hp).toBeGreaterThan(frail.target.hp);
    expect(tough.damage.skill.hpPctPerCast).toBeLessThan(frail.damage.skill.hpPctPerCast);
  });

  it('ranks builds and pieces on that same opponent', async () => {
    const target = { player: await opponent(80) };
    const alone = (await call('calculate', { build: attacker, target })).data.damage.skill.dps;
    const compared = (await call('compare_builds', { builds: [attacker, { ...attacker, stats: { str: 1 } }], target })).data;

    expect(compared).toMatchObject({ best: 'Build 1', target: { name: 'Cavaleiro Rúnico', player: true } });
    expect(compared.ranking[0].dps).toBe(alone);
    expect((await call('optimize_slot', { build: attacker, slot: 'weapon', target })).data.current.dps).toBe(alone);
  });

  it('says how the exchange goes, cut by cut, and the same from the other side', async () => {
    const tank = { ros: true, class: ROYAL_GUARD, stats: { vit: 120 }, gear: { shield: 2153 }, skills: { active: { 'Defending Aura': 5 }, passive: { 'Auto Guard': 10 } } };
    const archer = { ros: true, class: RANGER, stats: { dex: 120, agi: 60 }, gear: { weapon: 1719, ammo: 1750 }, atkSkill: 'Double Strafe==10' };
    const link = async (build: Record<string, unknown>) => (await call('share_link', { build })).data.url as string;
    const [tankLink, archerLink] = await Promise.all([link(tank), link(archer)]);
    const hit = (await call('calculate', { build: archer, target: { player: tankLink } })).data;
    const taken = (await call('calculate', { build: tank, attackers: [archerLink] })).data;

    expect(hit.exchange.blockChance).toBe(30);
    expect(hit.damage.skill.blockChance).toBe(30);
    expect(hit.exchange.cuts).toEqual(expect.arrayContaining([{ label: 'Aura Sagrada', percent: 80 }, { label: 'Redução do RO Stars', percent: 60 }]));
    expect(hit.exchange.secondsToKill).toBeCloseTo(hit.target.hp / hit.damage.skill.dps, 1);
    // One duel, read from both ends.
    expect(taken.survival.attackers[0]).toMatchObject(hit.exchange);
    expect(taken.survival.defenses).toMatchObject({ hp: hit.target.hp, armorElement: 'Neutro 1', reductions: { 'Chance de bloqueio': expect.any(Object) } });
  });

  it('says so when the compared links were made against different opponents', async () => {
    const against = async (vit: number) => ({ share: (await call('calculate', { build: attacker, target: { player: await opponent(vit) } })).data.share });
    const [one, same, other] = await Promise.all([against(1), against(1), against(120)]);

    expect((await call('compare_builds', { builds: [one, same] })).data.warnings).toBeUndefined();
    expect((await call('compare_builds', { builds: [one, other] })).data.warnings.join()).toContain('alvos diferentes');
  });

  it('keeps the opponent in the link, for the site and for the next call', async () => {
    const target = { player: await opponent(80) };
    const first = (await call('calculate', { build: attacker, target })).data;
    const again = (await call('calculate', { build: { share: first.share } })).data;
    const parsed = (await call('parse_share_link', { share: first.share })).data;

    expect(again.target).toEqual(first.target);
    expect(again.damage).toEqual(first.damage);
    expect(parsed.battle.opponent).toMatchObject({ class: RUNE_KNIGHT, className: 'Cavaleiro Rúnico' });
    expect((await call('calculate', { build: attacker, target: { player: parsed.battle.opponent.share } })).data.damage).toEqual(first.damage);
    // The app names the target after the save it was; the name stays with it.
    const { preset, battle } = decodeShared(readShareToken(first.share))!;
    const named = `https://calc.test${buildSharePath(encodeBuild(preset, null, undefined, { ...battle, opponentName: 'Tanque' }))}`;
    const hit = (await call('calculate', { build: { share: named } })).data;
    expect(hit).toMatchObject({ target: { name: 'Tanque' }, damage: first.damage });
    expect((await call('parse_share_link', { share: hit.share })).data.battle.opponent.name).toBe('Tanque');
    // A monster asked for by name wins over the link's opponent.
    expect((await call('calculate', { build: { share: first.share }, target: { monsterId: 21067 } })).data.target.id).toBe(21067);
  });

  it('warns about a rate nobody has published, a defence without its shield and a buff that runs out', async () => {
    const ranger = { ros: true, class: RANGER, stats: { dex: 120 }, gear: { weapon: 1719, ammo: 1750 } };
    const bomb = (await call('calculate', { build: { ...ranger, atkSkill: 'Bomb Cluster==5' } })).data;
    const bare = (await call('calculate', { build: { ros: true, class: ROYAL_GUARD, skills: { passive: { 'Auto Guard': 10 } } } })).data;
    const strafe = (await call('calculate', { build: { ...ranger, atkSkill: 'Double Strafe==10', skills: { active: { 'No Limits': 5 } } } })).data;

    expect(bomb.warnings.join()).toContain('é um teto');
    expect(bare.warnings.join()).toContain('Bloqueio só vale com escudo');
    expect(strafe.buffUptime).toEqual([expect.objectContaining({ buff: 'Ilimitar', durationSec: 150, cooldownSec: 300, uptimePct: 50 })]);
    expect(strafe.buffUptime[0].dpsWithout).toBeLessThan(strafe.damage.skill.dps);
    expect(strafe.buffUptime[0].dpsMean).toBeCloseTo((strafe.buffUptime[0].dpsWithout + strafe.damage.skill.dps) / 2, 1);
  });

  it('refuses an opponent or an attacker from outside the tournament', async () => {
    const normal = (await call('share_link', { build: { class: RUNE_KNIGHT } })).data.url;
    const said = async (args: Record<string, unknown>) => (await call('calculate', args)).data.error;

    expect(await said({ build: attacker, target: { player: normal } })).toContain('não é do modo ROS');
    expect(await said({ build: { class: SURA }, target: { player: normal } })).toContain('ros: true');
    expect(await said({ build: attacker, target: { player: normal, monsterId: 1002 } })).toContain('não os dois');
  });
});
