/**
 * Measures the builds of a report, puts its page together and checks it. See ../REPORT.md.
 *
 *   node .agents/skills/optimize-build/report/report.mjs <gather|page|check> <folder>
 *
 * The folder holds `report.json` (the builds) and `body.mjs` (the page, written by hand with
 * the helpers of `page`). `gather` writes `data.json`; `page` writes `index.html`.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../../..');
const require = createRequire(resolve(root, 'package.json'));
const [command, folder] = process.argv.slice(2);
const commands = { gather, page, check };
if (!commands[command] || !folder) {
  console.error('report.mjs <gather|page|check> <folder>');
  process.exit(1);
}
const dir = resolve(root, folder);
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const asset = (name) => readJson(resolve(root, 'src/assets/data', `${name}.json`));

const MCP = 'https://simulador.latam-tools.com.br/mcp';
const ASSETS = 'https://assets.latam-tools.com.br';
const STATS = ['str', 'agi', 'vit', 'int', 'dex', 'luk', 'pow', 'sta', 'wis', 'spl', 'con', 'crt'];
/** `weaponCard1` and `weaponEnchant2` sit in `weapon`; a costume enchant is a slot of its own. */
const slotOf = (key) => (key.startsWith('costume') ? key : key.replace(/(Card|Enchant)\d*$/, ''));

function fail(message) { throw new Error(message); }

// ---------------------------------------------------------------- gather

async function call(name, args) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(MCP, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
      });
      const text = await response.text();
      const reply = JSON.parse(text.startsWith('{') ? text : text.split('\n').find((line) => line.startsWith('data:')).slice(5));
      const answer = reply.result?.content?.[0]?.text ?? JSON.stringify(reply.error);
      if (reply.error || reply.result.isError) return { error: answer };
      return JSON.parse(answer);
    } catch (error) {
      if (attempt === 3) throw new Error(`${name}: ${error.message}`);
      await new Promise((done) => setTimeout(done, 1000 * attempt));
    }
  }
}

async function dataUri(url) {
  const response = await fetch(url);
  return response.ok ? `data:image/png;base64,${Buffer.from(await response.arrayBuffer()).toString('base64')}` : undefined;
}

async function each(list, lanes, work) {
  const queue = [...list];
  await Promise.all(Array.from({ length: lanes }, async () => {
    while (queue.length) await work(queue.shift());
  }));
}

/** The app's own modules, for what they already know: skill ids and the character render. */
async function appModules() {
  const { outputFiles } = await require('esbuild').build({
    stdin: {
      contents: `export { buildCharSpriteUrl } from 'src/app/domain/char-sprite-url'; export { SKILL_ID_BY_NAME } from 'src/app/skills';`,
      resolveDir: root,
    },
    bundle: true, write: false, platform: 'node', format: 'esm', tsconfig: resolve(root, 'worker/tsconfig.json'), logLevel: 'error',
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);
}

/** One change per thing the build wears, uses, knows or spent points on. */
function removals({ gear, build, ros, buildInput: { preset } }) {
  const out = {};
  for (const slot of new Set(Object.keys(gear).map(slotOf))) {
    const parts = Object.keys(gear).filter((key) => slotOf(key) === slot);
    const options = Object.fromEntries(parts.flatMap((key) => Object.keys(gear[key].options ?? {})).map((at) => [at, null]));
    const empty = Object.fromEntries(parts.map((key) => [key, null]));
    if (gear[slot]?.refine) empty[`${slot}Refine`] = 0;
    if (gear[slot]?.grade) empty[`${slot}Grade`] = null;
    out[`slot:${slot}`] = { gear: empty, options };
    for (const key of parts) if (key !== slot) out[key] = { gear: { [key]: null } };
    for (const at of Object.keys(options)) out[`option:${at}`] = { options: { [at]: null } };
  }
  const used = (build.consumables ?? []).map((item) => item.id);
  for (const id of used) out[`food:${id}`] = { consumables: used.filter((other) => other !== id) };
  if (preset.aspdPotion) out[`food:${preset.aspdPotion}`] = { aspdPotion: 0 };
  if (preset.propertyAtk) out.endow = { propertyAtk: '' };
  // In RO Stars the passives come from the tree, and a point taken out of it closes the tabs after it:
  // the optimizer's own `tree` prices those, this does not.
  const maps = { active: preset.activeSkillMap, buffs: preset.skillBuffMap, ...(ros ? {} : { passive: preset.passiveSkillMap }) };
  for (const [kind, levels] of Object.entries(maps))
    for (const [name, level] of Object.entries(levels ?? {})) if (level) out[`${kind}:${name}`] = { skills: { [kind]: { [name]: 0 } } };
  for (const stat of STATS) {
    const least = STATS.indexOf(stat) < 6 ? 1 : 0;
    if (build.stats[stat] > least) out[`stat:${stat}`] = { stats: { [stat]: least } };
  }
  return out;
}

async function gather() {
  const { sides } = readJson(resolve(dir, 'report.json'));
  const app = await appModules();
  const views = asset('item-views');
  const data = { sides: {}, icons: {} };
  const missing = [];

  for (const [key, { share, monster, player, attackers, swaps = {} }] of Object.entries(sides)) {
    const against = attackers ? { attackers } : monster || player ? { target: monster ? { monsterId: monster } : { player } } : {};
    const solve = (change) => call('calculate', { build: { share, ...change }, ...against });
    const score = (result) => attackers
      ? Math.min(...result.survival.attackers.map((one) => one.secondsToKill ?? Infinity))
      : result.exchange?.dps ?? (result.damage.skill.requires ? 0 : result.damage.skill.dps ?? 0);

    const [parsed, result] = await Promise.all([call('parse_share_link', { share }), solve({})]);
    if (parsed.error || result.error) throw new Error(`${key}: ${parsed.error ?? result.error}`);
    const base = score(result);
    const changes = { ...removals(parsed), ...Object.fromEntries(Object.entries(swaps).map(([label, change]) => [`swap:${label}`, change])) };
    const without = {};
    await each(Object.entries(changes), 6, async ([name, change]) => {
      const answer = await solve(change);
      // A refused change (a skill others stand on) has no number, and must not look like a zero.
      if (answer.error) console.log(`${key}  ${name}: refused, ${answer.error.slice(0, 160)}`);
      else without[name] = score(answer);
    });

    const preset = parsed.buildInput.preset;
    const names = [...new Set([...Object.keys(preset.activeSkillMap ?? {}), ...Object.keys(preset.passiveSkillMap ?? {}), ...Object.keys(preset.skillBuffMap ?? {}), result.build.atkSkill?.split('==')[0]])];
    const skillIds = Object.fromEntries(names.filter((name) => app.SKILL_ID_BY_NAME[name]).map((name) => [name, app.SKILL_ID_BY_NAME[name]]));
    const targetId = result.target?.id;
    data.sides[key] = {
      unit: attackers ? 's' : 'DPS', base, result, parsed, without, skillIds,
      link: attackers ? result.share : result.share ?? share,
      doll: await dataUri(app.buildCharSpriteUrl(preset, views, undefined, { tightCrop: true })),
      monster: targetId ? await dataUri(`${ASSETS}/image?job=${targetId}&action=0`) : undefined,
    };
    if (!data.sides[key].doll) missing.push(`${key} character render`);
    if (targetId && !data.sides[key].monster) missing.push(`${key} monster render`);

    console.log(`\n${key}: ${result.build.className}, ${base} ${data.sides[key].unit}`);
    for (const [name, value] of Object.entries(without).sort((a, b) => a[1] - b[1])) console.log(`  ${Number.isFinite(value) ? `${((value / base - 1) * 100).toFixed(1).padStart(7)}%` : ' survives'}  ${name}`);
    for (const row of result.buffUptime ?? []) console.log(`  ${row.buff} level ${row.level}: ${row.durationSec} s of every ${row.cooldownSec} s`);

    const wanted = [
      ...Object.values(parsed.gear).map((item) => `i${item.id}`), ...Object.keys(changes).filter((name) => name.startsWith('food:')).map((name) => `i${name.slice(5)}`),
      ...(parsed.ros?.cart ?? []).map((item) => `i${item.id}`), ...(parsed.ros?.skillTree ?? []).map((skill) => `s${skill.id}`), ...Object.values(skillIds).map((id) => `s${id}`),
    ];
    await each(new Set(wanted.filter((icon) => !(icon in data.icons))), 8, async (icon) => {
      data.icons[icon] = await dataUri(`${ASSETS}/icons/${icon[0] === 'i' ? 'item' : 'skill'}/${icon.slice(1)}.png`);
      if (!data.icons[icon]) missing.push(`icon ${icon}`);
    });
  }
  writeFileSync(resolve(dir, 'data.json'), JSON.stringify(data));
  console.log(missing.length ? `\nNot on the asset server: ${missing.join(', ')}` : '\nEvery image found');
}

// ---------------------------------------------------------------- page

const escape = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The client's `^RRGGBB` colour codes; `^000000` goes back to the text's own colour. */
function clientText(text) {
  let open = false;
  let html = '';
  for (const part of escape(text).split(/(\^[0-9a-fA-F]{6})/)) {
    if (!/^\^[0-9a-fA-F]{6}$/.test(part)) { html += part; continue; }
    if (open) html += '</span>';
    open = part !== '^000000';
    if (open) html += `<span style="color:#${part.slice(1)}">`;
  }
  return html + (open ? '</span>' : '');
}

async function page() {
  const body = await import(pathToFileURL(resolve(dir, 'body.mjs')));
  const data = readJson(resolve(dir, 'data.json'));
  const [core, itemText, skillText, rosText] = ['items-core', 'items-desc', 'skill-descriptions', 'ros-skill-text'].map(asset);
  const ros = readJson(resolve(root, 'src/app/ros/data/skill-trees.json'));
  const own = body.texts ?? {};
  const problems = new Set();
  const shown = new Set();
  const usedIcons = new Set();
  const tips = {};
  const cartNames = Object.fromEntries(Object.values(data.sides).flatMap((side) => (side.parsed.ros?.cart ?? []).map((item) => [item.id, item.name])));

  const n = (value, digits = 0) => value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const icon = (key) => {
    if (!data.icons[key]) return '<i class="ic"></i>';
    usedIcons.add(key);
    return `<i class="ic i-${key}"></i>`;
  };
  const textOf = (key) => own[key] ?? (key[0] === 'i' ? itemText[key.slice(1)] : skillText[key.slice(1)] ?? rosText[key.slice(1)]);
  const nameOf = (key) => {
    const id = key.slice(1);
    if (key[0] === 'i') return core[id]?.name ?? cartNames[id] ?? `Item ${id}`;
    return textOf(key)?.split('\n')[0].replace(/\^[0-9a-fA-F]{6}/g, '').replace(/\s*\([^)]*\)\s*$/, '').trim() ?? ros.skills[id]?.[0] ?? `Habilidade ${id}`;
  };
  /** Attributes that make an element open the in-game description of an item or skill. */
  const tip = (key) => {
    const text = textOf(key);
    if (!text) { problems.add(`no pt-BR description: ${key} ${nameOf(key)}`); return ''; }
    // A skill's text opens with its name, an item's does not.
    tips[key] ??= key[0] === 'i' ? `<b>${escape(nameOf(key))}</b>\n\n${clientText(text)}` : clientText(text).replace(/^(.*)/, '<b>$1</b>');
    return ` data-tip="${key}" tabindex="0"`;
  };

  const side = (key) => data.sides[key] ?? fail(`no side "${key}" in data.json`);
  const amount = (key, value) => (side(key).unit === 's' ? `${n(value, 1)} s` : `${n(value)} DPS`);

  /** The measured result of one change, as a bar against the whole build. */
  const loss = (key, name, label = 'Sem isso') => {
    const { base, without } = side(key);
    if (!(name in without)) fail(`"${name}" of side ${key} was not measured`);
    shown.add(`${key} ${name}`);
    // JSON has no Infinity: null is a tank that this attack no longer kills.
    if (without[name] === null) return `<div class="val"><div class="bar"><b style="width:100%"></b></div><span>${label}: <strong>não morre</strong></span></div>`;
    const change = Math.round((without[name] / base - 1) * 1000) / 10;
    return `<div class="val"><div class="bar"><b style="width:${Math.min(100, (without[name] / base) * 100)}%"></b></div><span>${label}: <strong>${amount(key, without[name])}</strong> <em class="${change < 0 ? '' : 'z'}">${change ? `${change > 0 ? '+' : '−'}${n(Math.abs(change), 1)}%` : 'não muda'}</em></span></div>`;
  };

  /** A slot card: the piece, what is inside it, and what the build loses with the slot empty. */
  const slot = (key, name, title, { effects = {}, options = {}, why = '', price }) => {
    const { gear, ros: store } = side(key).parsed;
    const parts = Object.keys(gear).filter((part) => slotOf(part) === name).sort((a, b) => (a !== name) - (b !== name));
    if (!parts.length) fail(`side ${key} wears nothing in "${name}"`);
    // Two copies of a piece share one line of the cart. A quiver is sold under an id of its own.
    const paid = parts.reduce((sum, part) => {
      const line = store?.cart.find((one) => one.id === gear[part].id);
      if (store && !line && price === undefined) problems.add(`no price in the cart: ${key} ${part} ${nameOf(`i${gear[part].id}`)}, pass \`price\``);
      return sum + (line ? line.subtotal / Object.values(gear).filter((item) => item.id === line.id).length : 0);
    }, 0);
    const rows = parts.map((part) => {
      const { id, refine, grade } = gear[part];
      if (!effects[part]) problems.add(`no effect written: ${key} ${part} ${nameOf(`i${id}`)}`);
      const label = `${refine ? `+${refine} ` : ''}${grade ? `[${grade}] ` : ''}${escape(nameOf(`i${id}`))}${core[id]?.slots ? ` [${core[id].slots}]` : ''}`;
      return `<div class="it ${part === name ? '' : 'crd'}"${tip(`i${id}`)}>${icon(`i${id}`)}<div><strong>${label}</strong><p>${effects[part] ?? ''}</p>${part === name ? '' : loss(key, part)}</div></div>`;
    });
    const rolls = parts.flatMap((part) => Object.entries(gear[part].options ?? {})).map(([at, raw]) => {
      if (!options[at]) problems.add(`no text written: ${key} random bonus ${at} (${raw})`);
      return `<div class="it crd"><i class="ic"></i><div><strong>${options[at] ?? escape(raw)}</strong>${loss(key, `option:${at}`)}</div></div>`;
    });
    return `<article class="eq"><header><span>${title}</span>${store ? `<small>${n(price ?? paid)} z</small>` : ''}</header><div class="body">${rows.join('')}${rolls.join('')}${why ? `<p class="why">${why}</p>` : ''}${loss(key, `slot:${name}`, 'Slot vazio')}</div></article>`;
  };

  const row = (head, name, effect, why, bar, main) => `<li${main ? ' class="main"' : ''}${tip(head)}>${icon(head)}<div><strong>${name}</strong><p>${effect}</p>${why ? `<p class="why">${why}</p>` : ''}${bar}</div></li>`;
  /** `name` as gathered ("active:No Limits"), or a bare skill id for one the numbers do not isolate. */
  const skill = (key, name, { effect, why, level, main }) => {
    const { skillIds, parsed, result } = side(key);
    const [kind, english] = String(name).split(':');
    const id = english ? skillIds[english] : Number(name);
    if (!id) fail(`no skill id for "${name}"`);
    const preset = parsed.buildInput.preset;
    const attack = result.build.atkSkill?.split('==');
    const learned = parsed.ros?.skillTree.find((one) => one.id === id)?.level;
    // Many buffs are an on/off switch, stored as 1: the tree knows the real level.
    const switched = { active: preset.activeSkillMap, passive: preset.passiveSkillMap, buffs: preset.skillBuffMap }[kind]?.[english];
    const lv = level ?? learned ?? switched ?? (skillIds[attack?.[0]] === id ? Number(attack[1]) : undefined);
    const most = Number(textOf(`s${id}`)?.match(/Nível máximo:\s*(?:\^[0-9a-fA-F]{6})?\s*(\d+)/)?.[1]);
    if (!lv || (!level && !learned && lv === 1 && most > 1)) problems.add(`which level? ${key} ${name} ${nameOf(`s${id}`)}, at most ${most || '?'}: pass \`level\``);
    return row(`s${id}`, `${escape(nameOf(`s${id}`))} <span class="tag">nv ${lv ?? '?'}</span>`, effect, why, english ? loss(key, name) : '', main);
  };
  const food = (key, id, { effect, why }) => row(`i${id}`, escape(nameOf(`i${id}`)), effect, why, loss(key, `food:${id}`));
  const stat = (key, name, label, why) => `<li><span class="sl">${label}</span><b>${side(key).result.build.stats[name]}</b><div><p>${why}</p>${loss(key, `stat:${name}`, STATS.indexOf(name) < 6 ? 'Em 1' : 'Em 0')}</div></li>`;

  /** RO Stars: what the build uses (switched on, the attack, and the ids in `inUse`), what those stand on, and spare points. */
  const tree = (key, inUse = []) => {
    const { parsed, result, skillIds } = side(key);
    const level = Object.fromEntries(parsed.ros.skillTree.map((one) => [one.id, one.level]));
    const tabs = ros.trees[result.build.class];
    const needs = {};
    for (const [, id, ...pairs] of tabs.flat()) needs[id] = pairs.flatMap((one, at) => (at % 2 ? [] : [[one, pairs[at + 1] || 1]]));
    const active = Object.entries(parsed.buildInput.preset.activeSkillMap ?? {}).filter(([, lv]) => lv).map(([name]) => skillIds[name]);
    const direct = new Set([...inUse, ...active, skillIds[result.build.atkSkill?.split('==')[0]]]);
    const asked = {};
    const walk = (id) => (needs[id] ?? []).forEach(([other, lv]) => { if (!asked[other] || asked[other][0] < lv) asked[other] = [lv, id]; walk(other); });
    direct.forEach((id) => level[id] && walk(id));
    return tabs.map((tab, at) => {
      const learned = tab.map(([, id]) => id).filter((id) => level[id]);
      const cells = learned.map((id) => {
        const role = direct.has(id) ? 'd' : asked[id] ? 'q' : 'o';
        const note = { d: 'Em uso', q: asked[id] && `${ros.skills[asked[id][1]][0]} pede nv ${asked[id][0]}`, o: 'Pontos livres' }[role];
        return `<div class="sk ${role}"${tip(`s${id}`)}>${icon(`s${id}`)}<strong>${escape(ros.skills[id][0])}</strong><b>${level[id]}/${ros.skills[id][1]}</b><small>${note}</small></div>`;
      });
      return `<h4>${at + 1}ª classe <b>${learned.reduce((sum, id) => sum + level[id], 0)}</b></h4><div class="tree">${cells.join('')}</div>`;
    }).join('');
  };
  const cart = (key) => `<ul class="cart">${[...side(key).parsed.ros.cart].sort((a, b) => b.subtotal - a.subtotal).map((item) => `<li${tip(`i${item.id}`)}>${icon(`i${item.id}`)}<span>${item.quantity > 1 ? `${item.quantity}× ` : ''}${escape(item.name)}</span><b>${n(item.subtotal)} z</b></li>`).join('')}</ul>`;

  const figures = (rows) => `<dl>${rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
  /** `rows`: [label, share of the bar 0-100, text at its end, small print]. */
  const bars = (rows) => `<ol class="cuts">${rows.map(([label, width, value, note]) => `<li><div><strong>${label}</strong>${note ? `<small>${note}</small>` : ''}</div><div class="bar"><b style="width:${width}%"></b></div><span>${value}</span></li>`).join('')}</ol>`;
  const nav = (rows) => `<nav aria-label="Seções">${rows.map(([id, label]) => `<a href="#${id}">${label}</a>`).join('')}</nav>`;

  const html = body.default({ data, n, icon, tip, loss, slot, skill, food, stat, tree, cart, figures, bars, nav });
  const css = `${readFileSync(resolve(here, 'report.css'), 'utf8')}\n${[...usedIcons].map((key) => `.i-${key}{background-image:url(${data.icons[key]})}`).join('\n')}`;
  const script = `{const TIPS=${JSON.stringify(tips).replace(/</g, '\\u003c')};\n${readFileSync(resolve(here, 'tip.js'), 'utf8')}}`;
  const out = `<!DOCTYPE html>
<html lang="${body.lang ?? 'pt-BR'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(body.title)}</title>
<meta name="claude:search" content="${escape(body.description)}"><style>
${css}</style></head><body>
<main>${html}</main><div id="tip" role="tooltip" hidden></div><script>${script}</script></body></html>`;
  writeFileSync(resolve(dir, 'index.html'), out);

  for (const [key, { without }] of Object.entries(data.sides))
    for (const name of Object.keys(without)) if (!name.startsWith('swap:') && !shown.has(`${key} ${name}`)) problems.add(`measured and not on the page: ${key} ${name}`);
  for (const problem of problems) console.log(problem);
  console.log(`${resolve(dir, 'index.html')}, ${Math.round(out.length / 1024)} KB, ${problems.size} to look at`);
  if (problems.size) process.exitCode = 1;
}

// ---------------------------------------------------------------- check

async function check() {
  const file = resolve(dir, 'index.html');
  if (!existsSync(file)) fail('run `page` first');
  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'msedge' })).catch(() => chromium.launch({ channel: 'chrome' }));
  let bad = 0;
  const opened = {};
  const complain = (message) => { bad++; console.log(message); };

  const layout = async (view, width) => {
    // The body clips what sticks out, so its scroll width proves nothing: look at the elements.
    const wide = await view.evaluate(() => [...document.querySelectorAll('main *')]
      .filter((el) => !el.closest('nav') && el.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(0, 5).map((el) => `${el.tagName}.${el.className} ${el.textContent.slice(0, 40)}`));
    wide.forEach((one) => complain(`${width}: sticks out sideways: ${one}`));
    const blank = await view.evaluate(() => [...document.querySelectorAll('.ic')].filter((el) => !el.closest('.it.crd:not([data-tip])') && getComputedStyle(el).backgroundImage === 'none').map((el) => el.parentElement.textContent.slice(0, 40)));
    blank.forEach((one) => complain(`${width}: no icon: ${one}`));

    let part = 0;
    const height = await view.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < height; y += 2400) await view.screenshot({ path: resolve(dir, `page-${width}-${++part}.png`), fullPage: true, clip: { x: 0, y, width, height: Math.min(2400, height - y) } });
  };

  // Several pages at once, each with its share of the descriptions; the first one also looks at the layout.
  const lanes = [1280, 390].flatMap((width) => Array.from({ length: 3 }, (_, lane) => [width, width === 390, lane]));
  await Promise.all(lanes.map(async ([width, touch, lane]) => {
    const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: touch, isMobile: touch });
    const view = await context.newPage();
    view.on('pageerror', (error) => complain(`${width}: ${error}`));
    view.on('request', (request) => /^(file|data):/.test(request.url()) || complain(`${width}: asks for ${request.url()}, which the artifact blocks`));
    await view.goto(pathToFileURL(file).href);

    if (lane === 0) await layout(view, width);
    // Every description once, from the first element that opens it.
    const keys = (await view.evaluate(() => [...new Set([...document.querySelectorAll('[data-tip]')].map((el) => el.dataset.tip))])).filter((_, at) => at % 3 === lane);
    const state = () => view.evaluate(() => {
      const box = document.getElementById('tip'), r = box.getBoundingClientRect();
      return { open: !box.hidden && box.innerText.length > 0, inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight };
    });
    for (const key of keys) {
      const el = view.locator(`[data-tip="${key}"]`).first();
      await el.evaluate((node) => node.scrollIntoView({ block: 'center' }));
      await view.waitForTimeout(40);
      const spot = { position: { x: 12, y: 12 } };
      if (touch) await el.tap(spot); else { await el.hover(spot); await view.waitForTimeout(380); }
      const now = await state();
      if (!now.open || !now.inside) complain(`${width}: description of ${key} ${now.open ? 'leaves the screen' : 'does not open'}`);
      if (lane === 0 && key === keys[0]) {
        await view.screenshot({ path: resolve(dir, `tip-${width}.png`) });
        if (!touch) {
          const box = await view.locator('#tip').boundingBox();
          await view.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 6 });
          await view.waitForTimeout(250);
          if (!(await state()).open) complain(`${width}: the description closes when the pointer enters it`);
        }
      }
      if (touch) await view.touchscreen.tap(2, 842); else { await view.mouse.move(1, 1); await view.waitForTimeout(190); }
      if ((await state()).open) complain(`${width}: description of ${key} stays open`);
    }
    if (lane === 0 && !touch && keys.length) {
      const onTip = () => view.evaluate(() => document.activeElement?.hasAttribute('data-tip'));
      for (let presses = 0; presses < 40 && !(await onTip()); presses++) await view.keyboard.press('Tab');
      await view.waitForTimeout(100);
      if (!(await state()).open) complain(`${width}: keyboard focus does not open a description`);
    }
    opened[width] = (opened[width] ?? 0) + keys.length;
  }));
  await browser.close();
  for (const [width, count] of Object.entries(opened)) console.log(`${width}: ${count} descriptions opened`);
  console.log(bad ? `${bad} to fix` : `Clean. Now look at page-*.png and tip-*.png in ${dir}`);
  if (bad) process.exitCode = 1;
}

await commands[command]();
