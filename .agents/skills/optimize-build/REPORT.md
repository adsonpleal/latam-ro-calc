# A build report as an artifact

For when the player asks for an **artifact, a page or a full report** of a build or of a matchup. It is not the
usual end of a run: without that request, §7 of `SKILL.md` is the answer. Finish the build first (§6), because every
number on the page hangs on it.

The page is published with the artifact tools: read their guide on pages before the first publish. Its look is
the simulator's and is already in `report/report.css`; do not design another one.

## 1. What is on it

In this order, with a row of links to the sections. Leave out a section that has nothing to say.

| Section | What it holds |
|---|---|
| Top | character renders, **one** headline number (DPS, seconds to kill, uses to kill), a sentence on what it means, a button that opens each build |
| A luta / Dano | the figures that matter, what is left of a hit after each reduction, the alternatives tried (arrows, converters, skills), what to know before using it |
| Habilidades e buffs | the attack, then every active, passive and party buff: what it does at the level in use, why it is on, the result without it |
| Equipamentos | every slot: piece, cards, enchants and random bonuses, what each does **in this build**, why it was chosen, the result without it |
| Consumíveis | the same, per item |
| Atributos | the points in each and what they are for, traits too |
| Árvores | RO Stars: each skill as in use, needed by another skill, or spare points |
| Carrinhos | RO Stars: items, prices, zeny left |
| Limites | what the numbers leave out |

- **Two builds** go side by side, first green, second blue, each measured against the other.
- **One build against a monster**: the monster takes the second place at the top, and the cards run in a `grid`
  instead of two columns. There is no tree and no cart. Say in the gear cards how hard a piece is to get (§5).
- **Limites** always says that the numbers come from the simulator, whether the search converged, and what it ran
  without; for a duel, also that nobody heals or fights back.

## 2. Every "why" is a measurement

A reason is written only after the piece was **taken out or swapped and the build recalculated**. "Good for damage"
is not a reason; "without it, 2.490 of DPS, −8,5%" is. When the number contradicts the reason you had in mind, the
number wins: a piece worth 0% is written as one that changes nothing here, with what else it is for, or it leaves the build.

- The loss of a slot counts the sets it breaks. When that is the reason, say which set.
- Losses do not add up to 100%: each one is measured with all the rest in place.
- An empty weapon slot says little, since any weapon beats none. Measure the runner-up with a swap.
- Why this and not that ("one of each card, not two of the same") needs a swap too.

## 3. Make it

`report.mjs` measures, draws and checks. It needs `src/assets/data` (`node tools/build-web-data.mjs`).

**a. Say which builds.** `.scratch/report/<name>/report.json`:

```json
{ "sides": {
  "a": { "share": "<link>", "player": "<link of the opponent>", "swaps": { "Duas Cartas Hidra": { "gear": { "weaponCard1": 4035 } } } },
  "t": { "share": "<link>", "attackers": ["<link>"] }
} }
```

`"monster": <id>` or `"player"` measures DPS; `"attackers"` (RO Stars) measures the seconds the build survives. One side is
enough. A swap is any change the connector's `calculate` takes over the link.

**b. Measure.** `node .agents/skills/optimize-build/report/report.mjs gather .scratch/report/<name>` takes away one thing at a
time, on the published simulator, and prints the losses, worst first. The numbers, renders and icons go to
`data.json`. The base must be the number of §6. Read the list before writing: it is the material of every "why".

**c. Write** `.scratch/report/<name>/body.mjs`. Only the words are yours; the helpers bring numbers, icons and descriptions:

```js
export const title = 'Sentinela vs. Guardião Real';
export const description = '…';            // two to four sentences, for the artifact's search
export const texts = { i5361: '…' };       // only for an item without pt-BR text, see §4
export default ({ data, n, slot, skill, food, stat, tree, cart, figures, bars, nav, loss, icon, tip }) => `
<section class="hero"><div class="side a"><img src="${data.sides.a.doll}" alt="Sentinela"><h2>Sentinela</h2><p>Tiro Preciso nv 5</p></div>
  <div class="mid"><h1>${title}</h1><p class="big">59,1 s</p><p>para derrubar o Guardião Real.</p>
    <div class="btns"><a class="btn g" href="${data.sides.a.link}">Abrir Sentinela</a><a class="btn b" href="${data.sides.t.link}">Abrir Guardião Real</a></div></div>
  <div class="side t"><img src="${data.sides.t.doll}" alt="Guardião Real"><h2>Guardião Real</h2></div></section>
${nav([['gear', 'Equipamentos'], ['stats', 'Atributos']])}
<section id="gear"><h2>Equipamentos</h2><div class="two"><div><h3 class="a">Sentinela</h3>
  ${slot('a', 'weapon', 'Arma', { effects: { weapon: 'ATQ 200.', weaponCard1: 'Dano crítico +20%.' }, why: '…' })}</div>…</div></section>`;
```

| Helper | Gives |
|---|---|
| `slot(side, 'weapon', title, { effects, options, why, price })` | a slot card. `effects` by gear key, `options` by random bonus number |
| `skill(side, 'active:No Limits', { effect, why, level, main })` | a skill with its loss. A bare skill id shows one without a measurement; `main` outlines the attack |
| `food(side, id, { effect, why })`, `stat(side, 'dex', 'DES', why)` | a consumable, an attribute: inside `<ul class="rows">` and `<ul class="st">` |
| `tree(side, [ids in use])`, `cart(side)` | RO Stars. Buffs and the attack count as in use; name the passives that work, such as Bloqueio |
| `figures([[label, value]])`, `bars([[label, width %, value, note]])`, `nav([[id, label]])` | the grid of figures, a bar chart (inside `<div class="panel">`), the section links |
| `loss(side, name, label)`, `icon('i4035')`, `tip('s382')`, `n(value, decimals)` | the bar alone; the icon and the description of an item (`i`) or skill (`s`), for markup of your own; pt-BR numbers |

`data.sides.<side>` also has `result` (what `calculate` answers), `parsed` (what `parse_share_link` answers), `monster` (its render) and
`without['swap:<label>']`. Take the numbers in your sentences from there, never from memory.

**d. Build** with `report.mjs page .scratch/report/<name>`. It prints what is missing: a description, an effect, a price, a level, or
something the build uses and the page never mentions. Empty that list, or know why a line stays.

**e. Check** with `report.mjs check .scratch/report/<name>`, at 1280 and 390 px: icons, anything sticking out sideways, outside
requests, and every description by mouse, tap and keyboard. Then **open its screenshots** (`page-*.png`, `tip-*.png`) and look at them.

**f. Publish** `index.html`. A correction goes to the **same** artifact, which keeps its link. It is private to its owner until they
share it: say so with the link.

## 4. Words

- pt-BR unless the player asks for another language, even when the conversation is in English. In another one, set `export const lang`
  and mind that the helpers' own labels ("Sem isso", "Slot vazio", "Em uso") are in pt-BR.
- The game's own terms: "slots", not "encaixes"; item, skill and attribute names as the client writes them.
- Short, plain sentences. No label that explains the page, no element the simulator does not have, no internal names (`weaponCard1`, `No Limits`).
- Descriptions come from the client's text in the app's data. Some items have none in pt-BR.
  Give them one through `texts`, translated from what the connector's `item_description` returns, and **tell the player which ones are a translation of yours**.

## 5. Traps

- **Duration and recharge are per level.** Take them from `src/app/skills/buff-uptime.ts` at the level the build has. Consagração lasts 60 s
  of every 500 s at level 1 and never runs out at level 5. Many buffs are an on/off switch stored as 1, and `buffUptime` in the
  connector's answer reads that 1 as the level: in RO Stars the real one is in the tree.
- **A buff that runs out** makes the headline number a peak. Give the one without it too.
- **Arrows are sold in quivers**, an item of its own: 1762 is Flecha Enferrujada, 12015 the quiver in the cart. `page` asks for the `price`.
- **Points taken out of a tree** close the tabs after it, so `gather` does not measure them. `tree --profile … --skill …` does.
- **The artifact loads nothing from outside.** Images are embedded by `page`; never link one.
