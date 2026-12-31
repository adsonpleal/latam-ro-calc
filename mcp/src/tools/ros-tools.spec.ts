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

  it('describes what LATAM never had from the ROS client, and what it changed when asked for ROS', async () => {
    const text = async (args: Record<string, unknown>) => (await call('item_description', args)).data;

    expect(await text({ id: 18894 })).toMatchObject({ name: 'Diadema Arco-íris', description: expect.stringContaining('Demi-human by 5%') });
    expect(await text({ id: 18959 })).toMatchObject({ description: expect.stringContaining('by 13%') });
    expect((await text({ id: 1466 })).description).toContain('150');
    expect((await text({ id: 1466, ros: true })).description).toContain('180');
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
  const link = async (build: Record<string, unknown>) => (await call('share_link', { build })).data.url as string;
  const opponent = (vit: number) => link({ ros: true, class: RUNE_KNIGHT, stats: { vit } });

  it('counts against the opponent’s own HP and defense', async () => {
    const [frail, tough] = await Promise.all([1, 120].map(async (vit) => (await call('calculate', { build: attacker, target: { player: await opponent(vit) } })).data));

    expect(frail.target).toMatchObject({ name: 'Cavaleiro Rúnico', level: 170 });
    expect(frail.target.id).toBeUndefined();
    expect(tough.target.hp).toBeGreaterThan(frail.target.hp);
    expect(tough.exchange.usesToKill).toBeGreaterThan(frail.exchange.usesToKill);
  });

  it('ranks builds and pieces on that same opponent', async () => {
    const target = { player: await opponent(80) };
    const alone = (await call('calculate', { build: attacker, target })).data.damage.skill.dps;
    const compared = (await call('compare_builds', { builds: [attacker, { ...attacker, stats: { str: 1 } }], target })).data;

    expect(compared).toMatchObject({ best: 'Build 1', target: { name: 'Cavaleiro Rúnico', player: true } });
    expect(compared.ranking[0].dps).toBe(alone);
    expect(compared.ranking[0].usesToKill).toBeGreaterThan(0);
    expect(decodeShared(readShareToken(compared.ranking[0].share))!.battle?.opponent?.['vit']).toBe(80);
    expect((await call('optimize_slot', { build: attacker, slot: 'weapon', target })).data.current.dps).toBe(alone);
  });

  it('says how the exchange goes, cut by cut, and the same from the other side', async () => {
    const tank = { ros: true, class: ROYAL_GUARD, stats: { vit: 120 }, gear: { shield: 2153 }, skills: { active: { 'Defending Aura': 5 }, passive: { 'Auto Guard': 10 } } };
    const archer = { ros: true, class: RANGER, stats: { dex: 120, agi: 60 }, gear: { weapon: 1719, ammo: 1750 }, atkSkill: 'Double Strafe==10' };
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

  it('lets the four elemental potions work for the one who is hit, each against its element', async () => {
    const POTIONS = { fire: 12118, water: 12119, earth: 12120, wind: 12121 };
    const BOW = 1705;
    const taken = async (consumables: number[], propertyAtk?: string) => {
      const archer = { ros: true, class: RANGER, stats: { dex: 120 }, gear: { weapon: BOW, ammo: 1750 }, atkSkill: 'Double Strafe==10', ...(propertyAtk ? { propertyAtk } : {}) };
      const player = (await call('share_link', { build: { ros: true, class: RUNE_KNIGHT, consumables } })).data.url;
      const { data } = await call('calculate', { build: archer, target: { player } });
      return { cuts: data.exchange.cuts.map((c: any) => `${c.label} ${c.percent}`), damage: data.exchange.perUse };
    };
    const [bare, fire, water, all] = await Promise.all([[], [POTIONS.fire], [POTIONS.water], Object.values(POTIONS)].map((ids) => taken(ids, 'Fire')));

    expect(fire.cuts).toContain('Redução Fogo 20');
    expect(fire.damage / bare.damage).toBeCloseTo(0.8, 1);
    expect(water).toEqual(bare);
    // They add up: the +20% of one and the -15% of the other.
    expect(all.cuts).toContain('Redução Fogo 5');
    expect((await taken([POTIONS.earth], 'Fire')).damage).toBeGreaterThan(bare.damage);
    // Neither a neutral attack nor the one who drinks and attacks sees any of it.
    expect(await taken(Object.values(POTIONS))).toEqual(await taken([]));
    const drunk = async (consumables: number[]) => (await call('calculate', { build: { ros: true, class: RANGER, gear: { weapon: BOW, ammo: 1750 }, propertyAtk: 'Fire', consumables } })).data;
    const [sober, tipsy] = [await drunk([]), await drunk([POTIONS.fire])];
    expect(tipsy.damage).toEqual(sober.damage);
    expect(tipsy.ros.cost - sober.ros.cost).toBe(catalog.priceOf(POTIONS.fire));
  });

  it('counts the kill once, on the average, and leaves the count on the weakest hit to monsters', async () => {
    const duel = (await call('calculate', { build: attacker, target: { player: await opponent(80) } })).data;
    const hunt = (await call('calculate', { build: attacker, target: { monsterId: 21067 } })).data;

    expect(Object.keys(duel.damage.skill).filter((key) => /ToKill|PerCast/.test(key))).toEqual([]);
    expect(duel.exchange.usesToKill).toBeGreaterThan(0);
    expect(hunt.damage.skill.castsToKill).toBeGreaterThan(0);
    expect(hunt.exchange).toBeUndefined();
  });

  it('opens a build made to survive on the deadliest attacker, and that attacker on it', async () => {
    const tank = { ros: true, class: ROYAL_GUARD, stats: { vit: 100 } };
    const attackers = await Promise.all([1, 120].map((str) => link({ ...attacker, stats: { str, dex: 80 } })));
    const { data } = await call('calculate', { build: tank, attackers });
    const [weak, strong] = data.survival.attackers;

    expect(strong.dps).toBeGreaterThan(weak.dps);
    expect(decodeShared(readShareToken(data.share))!.battle?.opponent).toMatchObject({ class: SURA, str: 120 });
    // What the answer says of the damage it deals is said of that same opponent.
    expect(data.target).toMatchObject({ name: 'Shura' });
    const { cuts, ...other } = (await call('calculate', { build: { share: data.survival.share } })).data.exchange;
    expect(strong).toMatchObject({ ...other, cuts });
    // A target asked for by name still wins.
    expect((await call('calculate', { build: tank, attackers, target: { monsterId: 21067 } })).data.target.id).toBe(21067);
  });

  it('tables several opponents, and opens on the first', async () => {
    const players = await Promise.all([1, 120].map(opponent));
    const { data } = await call('damage_table', { build: attacker, players });
    const alone = await Promise.all(players.map(async (player) => (await call('calculate', { build: attacker, target: { player } })).data));

    expect(data.rows.map((row: any) => row.dps)).toEqual(alone.map(({ damage }) => damage.skill.dps));
    expect(data.rows.map((row: any) => row.hp)).toEqual(alone.map(({ target }) => target.hp));
    expect(data.share).toBe(alone[0].share);
    expect((await call('damage_table', { build: attacker, players, monsterIds: [21067] })).isError).toBe(true);
    expect((await call('damage_table', { build: attacker })).isError).toBe(true);
  });

  it('warns on every route whose link has no room for the opponent, and never leaves it out in silence', async () => {
    // Text no compression makes shorter, in both builds: each fits in a link, the two together do not.
    const noise = (seed: number) => Array.from({ length: 800 }, () => (seed = (seed * 16807) % 2147483647).toString(36)).join('');
    const heavy = async (build: Record<string, unknown>, seed: number) => {
      const { preset } = decodeShared(readShareToken(await link(build)))!;
      return `https://calc.test${buildSharePath(encodeBuild({ ...preset, slotColors: { weapon: noise(seed) } }))}`;
    };
    const [share, player] = await Promise.all([heavy(attacker, 7), heavy({ ros: true, class: RUNE_KNIGHT }, 11)]);
    const [build, target] = [{ share }, { player }];
    const answers = await Promise.all([
      call('share_link', { build, target }), call('calculate', { build, target }), call('calculate', { build, attackers: [player] }),
      call('damage_table', { build, players: [player] }), call('optimize_slot', { build, target, slot: 'weapon' }),
      call('compare_builds', { builds: [build, build], target }),
    ]);

    for (const [i, { data }] of answers.entries()) {
      expect(readShareToken(data.url ?? data.share ?? data.ranking[0].share), String(i)).toBeTruthy();
      expect(JSON.stringify(data), String(i)).toContain('A build do oponente não coube no link');
    }
  });

  it('reads the target of a link back, name and build', async () => {
    const player = await opponent(80);
    const { url } = (await call('share_link', { build: attacker, target: { player } })).data;
    const { battle } = (await call('parse_share_link', { share: url })).data;
    expect(battle.opponent).toMatchObject({ className: 'Cavaleiro Rúnico', share: player });
    const [direct, reread] = await Promise.all([player, battle.opponent.share].map((link) => call('calculate', { build: attacker, target: { player: link } })));
    expect(reread.data.exchange).toEqual(direct.data.exchange);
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
