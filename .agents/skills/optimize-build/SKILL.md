---
name: optimize-build
description: Find the best build for a class, one per damage skill, by looping over gear, cards, enchants, random bonuses (BAs), shadow gear, combos and stats until nothing improves for X rounds; or improve a build someone already has. Use whenever someone asks for "a melhor build", "otimiza essa build", "what should I wear for skill X", "kill monster Y in N hits with minimal changes", "fill my empty slots", a BiS list, a ranking of a class's skills by DPS on RO LATAM, a build that survives somebody else's ("tank", "aguentar a build X"), a build for the RO Stars tournament (modo ROS), or a build for crafting — "melhor build pra criar poções", "build de Preparar Poção", raising the success rate of a craft. Also when they ask for an artifact, a page or a full report ("relatório completo") of a build or a matchup: what was used and why.
---

# Optimize a build

The answer is a build that can be **worn on LATAM**, that **this player can get**, that **the
simulator confirms**, and that **stopped improving**. Popular items are where the search starts,
not the result.

Two kinds of request, two paths:

- **A build from nothing** ("best build for X"): §1 to §7 in order.
- **A change to a build they have** (a link, "minimal changes", "kill these in 2 hits", "fill the
  empty slots", "make that one the main"): §0, then §8. Do not run the whole search for it.

**RO Stars** ("modo ROS", "torneio", a link made in that mode) has its own rules: read §9 first.
**Crafting** ("build pra criar poções", "aumentar a chance de criação") scores a craft instead of a
damage skill: read §10, which replaces §1 and most of §4.

Every command below is `node .agents/skills/optimize-build/run.mjs <command>`, from the repo root.

## 0. Ask first, once

The skill has **no limits of its own**. Left alone it wears anything on LATAM, at the highest refine,
grade and roll the item takes. Every limit belongs to the player and to this one request: it goes in
the profile, never in this skill, and never carries over from another player's build.

What makes a run waste hours is a limit named only after the result. Ask these in **one** message
and leave out what the request already answers. An unanswered one stays without a limit, and the
report says so. Refine and grade matter most: with neither, the result is the ceiling of the class
(+18, grade A), not a build most players can make.

| Question | Unanswered | Profile field |
|---|---|---|
| Level and job? | the class's maximum | `level`, `jobLevel` |
| What refine and grade can you reach? | the item's maximum | `refineCap`, `shadowRefineCap`, `gradeCap` |
| Any gear, or only some (an event, a set, what you own)? | any | `gearList`, `only`, `pin`, `refineCaps`, `itemRefineCaps` |
| Cards, enchants or rolls you will not farm? | any, best rolls | `mvpCards`, `denyNames`, `denyIds`, `plain`, `baQuality` |
| Which monsters, and in how many hits? | the simulator's dummy | `monster`, `monsters`, `goal` |
| Good against anything, or only that target? | that target | `generic`, `ignoreKeys` |
| Stats you must keep (HP, cast, ASPD)? | none | `minStats` |
| Slots to leave free? | none | `empty` |

**Level changes the answer**: gear, points and crit all move, so confirm it. The loop itself has two
settings: `--patience` (20 rounds) and `--min-gain` (0,5%).

## 1. Understand what multiplies what

The final number is a **product of stages**, and a bonus is a **sum inside one stage**.
With a stage already at +B%, another +x% is worth `x / (100 + B)`:

- +10% on a stage at +20% gives **+8,3%**;
- the same +10% on a stage at +330% gives **+2,3%**.

So a build that spreads its bonuses beats one that piles them on a single modifier, and an
item's value depends on what the rest already wears. Never rank items by their own text;
rank them by what they add **to this build**.

Magic skill: `MATK (status + weapon) × matkPercent × S.ATQM × race × size × target element
(m_element_*) × class (normal/boss) × own element (m_my_element_<el> + _all) × skill ratio ×
equipment bonus for the skill (its id as the key) × MRES/MDEF`.

Physical skill: `(status ATK + weapon and extra ATK × atkPercent) × race × size × element ×
class × P.ATQ × melee or range × crit damage (+ T.CRÍT) × skill ratio × equipment bonus for
the skill × RES/DEF`. Some crit skills take only half of the equipment crit damage
(`criDmgPercentage`).

Five things do not follow the bucket rule, so measure them:

- **Traits and stats** feed several stages at once (FEI → MATK and S.ATQM; CON → P.ATQ and
  S.ATQM), and have breakpoints.
- **Critical rate** is a step, not a slope, for "kills in N hits": at 99% a hit may come out
  plain, so the plan has to survive it. The rate differs per monster (its SOR lowers it).
- **Penetration** is worth nothing on a target with no DEF/RES, such as the dummy.
- **DPS = damage × uses per second**, and the period is `max(cooldown, pós-conjuração) +
  variable cast + fixed cast`. Once the variable cast is zero, more of it is worth nothing.
  The cooldown shown is the one left **after** the gear's reductions; some items cut the cooldown
  of one skill only (`cd__<id>`), and when the cooldown is the longest part that is worth more than
  damage. Say in the report which of the three limits the skill.
- **Set bonuses** are worth the sum of their parts only when complete.

The formulas live in `src/app/core/damage-calculator.ts` (physical and magical paths),
`src/app/utils/calc-skill-aspd.ts` (uses per second) and `src/app/jobs/<Class>.ts` (ratio,
passives, what each skill requires). **Read the class file before searching**: it says which
weapon a skill demands, which buffs raise it and which stat its ratio reads. A bonus key is
documented in `docs/item-json.md`.

## 2. Research before searching

### Profile

`skills --class <id or name>` lists what can be switched on. Write
`.scratch/optimize-build/<class>-<level>.json`:

```json
{
  "class": <id>,
  "skills": { "active": { "<name>": <lv> }, "passive": { "<name>": <lv> }, "buffs": { "<name>": <lv> } },
  "consumables": [<item id>]
}
```

That is a whole profile: everything else is optional, and only what the player said goes in.

**Who it is for**
- `"refineCap"`, `"shadowRefineCap"`, `"gradeCap"` (`""` for none) and `"baQuality"` (0.5 is an average
  roll) hold the build to what they reach.
- Switch on the passives, and the buffs **the character itself can keep up**. A buff from
  another class is a party build: leave it out and say so. The same buff can exist as a
  passive, an active and a `buffs` entry — read the class file, do not count it twice.
- Leave Lex Aeterna, procs (`effects`) and event windows out of the main number. If a proc
  matters, report it as a second number.

**What it is against**
- `"monsters": [a, b, c]` scores the geometric mean over all of them: use the map the player farms.
- `"goal": [{ "id": <monster>, "casts": 2 }]` scores the hardest target by the **weakest** roll, with a
  critical counted only at 100% rate. 100% means met, the rest is margin.
- `"generic": true` makes bonuses against one race, element or size count for nothing.
- Prefer real monsters to the dummy whenever the player names a place. On the dummy, never let
  its race, size or element carry the build without saying so.

**What it may touch**
- `"gearList": { "slots": [...], "names": ["<regex>"], "refineCaps": [["<regex>", <refine>]] }` holds
  those slots to the items whose name matches, at the refine they are handed out with: "only the gear
  of event X". Read the names and refines off the event's bROWiki page and put them in the profile.
- `"only": { "<slot>": [<item>] }`: the slot holds nothing else, but its cards, enchants and rolls are
  still optimised. `"plain": [<item>]` wears an item without enchants. `"refineCaps": { "<slot>": <n> }`
  and `"itemRefineCaps": { "<item>": <n> }` cap one slot or one item. `"mvpCards": false` leaves MVP
  cards out; `"denyNames"` (regexes) and `"denyIds"` leave out anything else.
- `"pin"` keeps parts the player has:
  `"pin": { "<slot>": { "refine": <n>, "grade": "", "cards": [<id>, null], "options": [null, "<key>:<value>"] } }`.
  A null position is free; enchant position 0 exists only on weapons. A pinned roll is never refused
  for being outside the tables: the player has it, and `check` says so. `locked` alone is not
  enough: set moves still swap cards on a locked piece.
- `"empty": ["<slot>"]` leaves a slot free. Give every variation its own file name.
- **Converter, arrow, food and potion decide each other**, so the search can pick them together. Name what it may
  try: `"supplies": { "consumables": [<id>], "endows": ["Fire", "Water", "Earth", "Wind"], "aspdPotions": [645, 656] }`.
  What it leaves out does nothing for the build. Without it, `propertyAtk`, `consumables` and
  `aspdPotion` are fixed. RO Stars opens all three by itself, unless the profile sets them.
- `"weaponTypes": ["bow"]` when the skill needs a kind of weapon: the engine does the sum for any weapon,
  so without it a small store or a tight `gearList` can hand a dagger to a bow skill. For a run over several
  skills, by name: `"weaponTypes": { "Double Strafe": ["bow"] }`.
- `toggles --profile … --skill …` later shows what each switch was worth.

### What players use

Search the web for current builds of the class and of each skill: LATAM first (bROWiki, the
official forum, pt-BR and es videos and guides), then kRO/iRO guides for the same
renewal/4th-class era. For each build write down the **idea** — weapon, sets, the stage it
feeds — rather than its numbers. A good seed is worth more than rounds: in past runs a seed improved
the build about 1 time in 7, a random move at most 1 in 20.

- A foreign guide is a lead, never proof. An item counts when it exists in the LATAM data:
  `search_items`/`get_item` on the connector, or the optimizer's own `check`.
- Private-server guides and wikis describe other numbers. Take an idea to test at most, and
  never a formula, an enchant table or a roll table.
- Item effects come from the pt-BR client description, which the simulator already models.

Turn each idea into a seed, in one JSON array:

```json
[
  { "label": "guide X, set Y", "build": { "share": "https://simulador…/s/…" } },
  { "label": "my idea", "build": { "stats": { "<stat>": 130 }, "gear": { "weapon": <id>, "armor": <id> } } }
]
```

`build` takes exactly what the connector's `calculate` takes. Partial builds are fine: the
search fills the empty slots.

### Random bonuses (BAs)

The calculator accepts any roll on any item, so it will happily price an impossible one.
`ba-pools.json` holds what each item can really roll: per combiner, the items (from the
client's "[Itens afetados]") and, position by position, `key:min~max` (from bROWiki). A roll
of the first position does not come in the second, and all rolls of an item come from **one**
combiner.

`pools --profile <file>` lists wearable items that can roll but have no table yet. The search leaves those **without rolls**, which undervalues them. bROWiki refuses
plain fetches (403): open it in a browser; its `/api.php?action=query&prop=revisions…` gives
the page source, and the search page finds a combiner by its quoted name. Only bROWiki, irowiki and
hazyforest are accepted as sources. No source, no entry: say the item ran without rolls.

### Enchants

Positions and lists come from the simulator's own tables, so an enchant the optimizer picks is one
the app offers. Two ways that still goes wrong:

- The tables come from kRO: when a final build hangs on an enchant, confirm on bROWiki that
  LATAM's NPC gives it at that position.
- The calculator repeats a module as often as it has sockets, which the NPC does not.
  `enchant-limits.json` holds the repeat limits bROWiki prints and, where the app offers modules the
  wiki does not list for an item, the ones it takes (`only`), never takes (`never`) and how many
  fit in all (`most`). Compare the **number of enchant slots** and the top level of each with
  bROWiki: one slot too many in the app has been worth 12% of a build.

Two copies of an accessory with a set clause are refused: the engine would count the set twice.

## 3. Loop

**First look**, about a minute for ten runs on twelve cores:

```
race --profile <file> [--skill "<Name==Lv>"] [--dice 2] [--max-seconds 50] [--seeds <seeds.json>]
```

It runs every attack skill of the profile, each with its own gear and several dice, on all cores but two,
keeps the best of each and prints the table. Give the time it announces to the player, and pass `--jobs` when two
races share the machine. Dice that all end on one build are the best sign there is; far apart, run more.
Skills under half of the leader rarely come back: go on with the leaders.

**To convergence**, one process per skill still in the running, each writing its own file, in the background. It
picks up where the race stopped:

```
optimize --profile <file> --skill "<Name==Lv>" --seeds <seeds.json> --patience 20
```

It begins with `--starts 3` separate searches, because one start finds one hilltop: the same search
with other dice has ended 20% apart. The main walk then goes on from the best,
borrowing pieces from the others. A round is one attempt to escape the current best — a seed, a
piece of another start, another weapon, an item set, a noisy pass, several slots replaced at once, or a
full rescan — followed by a local search over items, cards, enchants, grades, rolls and stat points.
It counts as progress only if the best moves by `--min-gain` (0,5%) since the last one that did.
`--patience` rounds without progress stop it, and only then does it say `stopped`.

Read the line `starts ended at …`. Within 2-3% of each other, trust the result. Further apart, run
again with `--fresh --rng 2 --out <another folder>` and feed the better result to the other as a seed:
"converged" means it stopped, not that it is the best.

The state is in `<profile>-runs/<skill>.json` after every round: an interrupted search
continues with the same command. `--fresh` starts over, `--rng <n>` changes the dice. A
changed profile restarts the count.

## 4. Argue with the result

For **each** skill:

```
diagnose --profile <file> --skill "<Name==Lv>"
slot     --profile <file> --skill "<Name==Lv>" --slot weapon --top 15
```

`diagnose` prints what +10 of each modifier is worth now, the bucket size that implies, and
what the build loses without each piece, card, enchant and roll. Read it and answer:

1. **Which stage is the emptiest, and why?** Look for what fills it (`search_items` with that
   bonus key), including cards and sets in slots where the current piece contributes little.
2. **Which stage is bloated?** Its weakest contributor is the first candidate to leave.
3. **Is the skill limited by damage or by speed?** See what cast, delay and cooldown are
   worth, and read `breakpoints` in `check`: where HIT, critical, cast and delay stop counting, and how much
   the build has to spare. Points past a cap belong somewhere else. Two builds with the same DPS and different rhythm are different builds: say so.
4. **Which set is half worn**, and what would completing it cost?
5. **What does the web build do that this one does not?** If it is better at something, the
   search missed it; if it is worse, know which stage it loses on.

Write the answers as new seeds and run `optimize` again with them. The round count carries
over, so a batch of ideas that gains nothing ends the search and one that gains restarts it.
Stop when the patience is exhausted **and** your last batch of ideas gained nothing.

6. **What does one change cost?** `compare --profile <file> --skill "<…>" --variants <file.json>` prices any
   variation of the finished build: a buff off, another card, another arrow, another skill. The file is
   `[{ "label": "…", "change": { "gear": { "ammo": <id> }, "skills": { "active": { "<name>": null } } } }]`, merged over
   the `build` that `check` prints; null takes a key away.

Compare across skills too: a weapon or a set that won for one is a seed for the others of the
same kind.

## 5. Can they get it?

Being in the client is not being obtainable. `check` ends with the pieces the build leans on
(3% or more). For each, find the LATAM source on bROWiki (quest, instance, event, shop) and, for
an enchant, its NPC and odds. Mark every piece in the report: **easy** (shop, quest, event),
**farm** (instance, common drop), **hard** (MVP, rare module, high refine), or **not found**. If the
build hangs on a hard one, run `slot` there and offer the next piece with what it costs in DPS.

## 6. Confirm

For every final build:

1. `check --profile <file> --skill "<…>"` must print `legal`, `points left: 0 stat, 0 trait` and no
   `connector would warn` you cannot explain. It also shows what the build does with lower refines,
   average rolls, no grade and a lower job level.
2. **Buffs that run out.** When a buff's recarga outlasts it, `check` prints `<buff> lasts N s of every M` with
   the number with it, without it and over a long fight. The DPS counts it as always on, so report the first
   two. Ilimitar covers half the time and can be worth three quarters of the damage.
3. **A rate nobody published.** For Bomba Relógio and Investida de Worg the client gives no cast, delay or
   recarga. Their DPS is a ceiling (`≤`): compare them per use, and ask the player for the real rhythm.
4. Send the JSON it prints to the connector's `calculate` (Latam simulador). The DPS must be
   **the same number**. A difference means the published simulator and this checkout are on
   different versions, or a bug here: find out which before reporting either.
5. Run the connector's `validate_build`, and `optimize_slot` with `fill` on one or two slots as an
   independent look. If it finds a better piece, the search is not finished.
6. `table --profile <file> --against <ids>` adds the DPS on real monsters. A build that leads on
   the dummy and falls behind there is a dummy build: say so.

If a number looks impossible, distrust the engine before celebrating: an item whose bonus
clause is wrong wins every search. Read the item's description against its script, and report
the mismatch instead of publishing a build that exploits it.

## 7. Report

Write in the language the player used; item names stay in the client's pt-BR form. `table --profile
<file>` prints one row per skill, best DPS first, with the link to open each build. Put that table
first, then:

- per skill, the build in a few lines: weapon, sets, what carries it, stats and traits, what limits
  its rhythm, and which pieces are hard to get;
- the limits the player gave, and which rows of the §0 table ran without one; buffs, consumables, target;
- what could not be verified: items with no known LATAM source, items that ran without rolls,
  skills that did not converge or whose starts ended far apart;
- if it ran on the dummy, what that hides: it has no DEF, MDEF, RES or TENM and is Medium,
  Formless, Neutral and counts as a boss.

**An artifact, a page or a full report**, when the player asks for one: follow [REPORT.md](REPORT.md). Do not make one unasked.

Nothing here changes `src/`. The only tracked files a run may extend are `ba-pools.json` and
`enchant-limits.json`, and only with what the game does for everyone, from an accepted source. What one
player wants, owns or refuses stays in their profile under `.scratch/`.

## 8. A build they already have

```
import --from <their link, short ones too> --out .scratch/optimize-build/<name>.json [--fill]
```

writes a profile with their class, level, skills, buffs, consumables, target and procs, a seed with
their gear, and prints what the simulator thinks is wrong with it. Read that first: a build that
already breaks a rule cannot be the baseline. The caps it writes are the highest refine, shadow refine
and grade **they already wear**; change them when they say what else they reach. Then, by request:

- **"Minimal changes to kill X in N hits."** Put `goal` in the profile (and `level`, if they gave one),
  then `goal --profile <file> --from <link>`. It prints the plan with the fewest changes, where one
  card, enchant, roll, refine or piece is one change and redistributing points is one more, and the
  link to each. A build that spends more points than the level gives starts with them redistributed;
  say so, because their own link shows a higher number than that level allows.
  It keeps the stats that do no damage for this skill unless `minStats` says otherwise. A new piece
  comes at the refine of the one it replaces (+0 in an empty slot), and refining it further is one more change; if they say
  what refine they can make, that is `"newRefine"`. Read the line `with <slot> at +N` under each plan:
  one that falls apart two refines lower is not the cheap one, however short its list.
  `--max-changes 6`, `--width 5` to look wider. When it cannot be met, say what the closest one
  reaches, and offer the goal that can.
- **"Fill the empty slots."** `import --fill` pins everything they wear and leaves only the gaps open;
  then `optimize` on that profile. Drop what `diagnose` shows as 0%.
- **"Improve this build."** `import` without `--fill`, then `optimize --seeds <name>-seed.json`.
- **One small edit** ("make that comparison the main build", "leave this slot empty"): change the
  build and send it through the connector's `calculate` or `share_link`, then `validate_build`, which
  counts the points left. If one change answers it, `optimize_slot` is enough.

Change only what was asked. Give the new link, the list of changes, and the numbers before and
after on the same target. Keep every limit they gave earlier in the conversation: write it in the
profile the moment they say it.

## 9. RO Stars (ROS mode)

The tournament is player against player, with its own store. `"ros": true` in the profile holds the run
to its rules, so most of §0 is already answered:

- level 170, job 60, no traits; one of the thirteen third classes;
- only what the store sells, at the refine it allows. No enchants, random bonuses, grades, shadow gear,
  costumes, pets or custom items, so `ba-pools.json`, `enchant-limits.json` and §5 do not apply;
- 20.000.000 z for everything, refine ore and supplies included. `"budget"` sets a lower limit. Only a few
  cards cost enough to matter (5 to 10 million each), and the search weighs them against each other;
- 177 skill points on the class's own tree, and a list of skills that cannot be used.

Ask instead: **which opponents** (links of their ROS builds), which skills they want, how much zeny must
stay for supplies, and how much HP or VIT the build has to keep (`minStats`): in PvP the build with the most
damage and 1 VIT loses.

```json
{
  "ros": true,
  "class": <id>,
  "players": ["<link of an opponent's ROS build>"],
  "skillTree": { "<skill id or pt-BR name>": <level> },
  "skills": { "active": { "<name>": <lv> } },
  "weaponTypes": ["bow"],
  "cart": { "<item id>": <quantity> },
  "consumables": [<item id>]
}
```

- **Opponents.** `players` scores the geometric mean over all of them; `"goal": [{ "player": "<link>",
  "casts": 2 }]` scores the kill. Without either, the run is against the dummy, which hides DEF and
  reductions: with no link given, build a plausible opponent first and say in the report who it was. A target with
  Bloqueio never dies for certain, so a `goal` against it stays under 100%: use the average uses in `check`.
- **Report** the cost and the zeny left, the points used per tab, the opponents, and the uses and seconds to kill.
  `check` prints all of it.
- **Confirm (§6)** as usual: `calculate` takes the JSON `check` prints. If the published connector does not
  know a field, or its number differs, it is older than this checkout: say the number was only confirmed here.

### A link that opens on its target

A ROS link opens in ROS mode with the opponent inside it already picked in **PVP ROS**. Always give that link:

- **Here**: `check`, `compare`, `goal` and `table` put the opponent in by themselves, the first of `players` (`--opponent 2`
  for the second; `check` prints one link per opponent) or, with `attackers`, the attacker that kills the build first. `check` then
  prints a second link, that attacker aimed at the build, which is where the site shows how long the build lasts: give both.
  `import` puts the opponent of a link in `players`; for a build to survive, move it to `attackers`. `skills` builds nothing,
  so it has no link.
- **Connector**: pass the opponent's link, a short one too, as `target.player` to `calculate`, `compare_builds`, `optimize_slot` or
  `share_link`, or several as `players` to `damage_table`. A build's own link keeps the opponent it carries.
  `calculate` with `attackers` alone answers with the same two links as `check`: `share` and `survival.share`.
- **Reading one back**: `parse_share_link` gives `battle.opponent.share`, the opponent's own link, ready for `target.player`.

When the two builds do not fit in one link, the answer warns and the link opens on nobody: send the opponent's link beside it.

### The tree, before any search

`skills --class <id or name> --ros` prints it with ids, prerequisites and what cannot be used. `skillTree` takes only
the skills that matter: what they stand on is learned with them. Then run `tree --profile <file>` and read it:

1. **Points.** 49 in the first tab open the second, 118 in the first two open the third, 177 in all. A tree that
   does not fit is refused with what is missing: fill it with skills that help.
2. **Levels.** An attack is cast at the level the tree has. "Arrow Shower==10" with Chuva de Flechas at 9 is refused.
3. **Buffs it could switch on and the profile does not.** The search does not turn buffs on: put the ones the
   character keeps up in `skills.active`, the defensive ones too (Aura Sagrada, Prestígio Divino, Vigor).

Once there is a tree, passives come from it, never from `skills.passive`. With no `skillTree`, every skill is
allowed at its maximum: use that for a first look, never for the answer. Runes, acid and the like go in `cart`.

After a run, `tree --profile <file> --skill "<…>"` prices each learned skill, with its points put back wherever the
tabs still need them. What stands on a skill goes with it, equal trades share a row, and the last line names what the
attack needs. What is worth 0% is free to trade: change the profile, run again, keep the better one. The search does not
move skill points itself, because every point changes which gear wins: a person's idea, checked, beats a blind walk.

### A build to survive

```json
{ "ros": true, "class": <id>, "skillTree": { … }, "skills": { "active": { … } },
  "attackers": ["<link>", { "link": "<link>", "skills": "all", "ammo": [<id>], "endow": ["Fire"] }] }
```

The score is the **seconds until the worst attack takes the whole HP, on average**: HP over the highest expected DPS,
with accuracy, critical and blocking inside. HP alone or DEF alone is the wrong goal. A plain link stands for the skill it carries,
with every arrow and converter of the store and with no converter, because an attacker changes those in the middle of a fight. `race`,
`optimize`, `slot`, `diagnose` and `compare` work the same, in seconds.

- `check` prints the sheet, the reductions by category, and per attack: average per use, uses and seconds, and each cut.
  Attackers are numbered in the order of the profile, and those that hit the same share a row.
- `sensitivity` takes one defence away at a time, against each attacker. A line that changes nothing is a defence this
  attacker walks around, and points spent there are wasted.
- **Defences only a player has**, all modelled (`docs/pvp.md` §4.1): Aura Sagrada cuts ranged weapon hits on its own stage;
  Bloqueio and Prestígio Divino are chances, so they are in the averages and in no single hit; Fé, Vigor, and the property
  of the armour. The first two need a shield. Misc damage (Ataque Aéreo, Bomba Relógio) ignores Aura Sagrada and Bloqueio.
- Say what a tank that lives on a chance does on a bad day: the hit that lands is `per use / (1 − chance)`.

### Tank against attacker, until it stops moving

A tank is only as good as the attackers it was measured on, and the best attack changes once it exists.

1. `race` the attacker's class over **every** skill against the current tank (`players`). A bow skill that led against a
   bare target can lose to a trap or a falcon against Aura Sagrada. One profile per companion: `Falconry Mastery` and
   `Wug Mastery` do not go together.
2. Add the best link of each skill near the top to `attackers`. **Never take the old ones out**: a tank that forgets an attacker
   goes back to losing to it, and the loop turns in circles.
3. `race` the tank again, with the current one in `--seeds`.
4. Stop when neither side moves by more than 1%. Two or three rounds are usual. Report both numbers of the last round.

A skill with an unpublished rate stays out of `attackers`: its ceiling would decide the whole tank. Give it a tank run of its own, and
report the uses it takes.

- Keep ROS and normal runs in separate profiles. The rules and what the simulator leaves out are in
  `docs/ros-mode.md`.

## 10. Crafting (Criação)

A crafting build is scored by one craft, not by damage: `"craft": { "skill": "<key>", "item": <id> }`
in the profile, and every section above runs unchanged around it. `"level"` sets the crafting skill's
own level; without it the search uses the skill's highest.

```json
{ "class": 4019, "craft": { "skill": "pharmacy", "item": 504 },
  "skills": { "passive": { "Learning Potion": 10 } } }
```

The keys are the crafting catalog's own: `pharmacy` (Preparar Poção), `iron`, `steel`,
`enchantedStone`, `specialPharmacy` (Farmacologia Avançada) and `mixedCooking` (Culinária
Avançada). `src/app/core/crafting-catalog.ts` lists every recipe with the id it makes, and
`src/app/core/crafting.ts` holds the formulas with their sources.

**What moves the number, and what does not.** The chance is `base + the item's own rate`, where the
base is `skill level × its per-level + the support passives + job level × 0,2 + DES × 0,1 +
SOR × 0,1 + INT × 0,05`. So:

- Only **DES, SOR, INT and the job level** reach it, and they reach it *after* equipment and buffs.
  Gear counts for exactly what it adds to those three stats; everything the rest of this skill ranks
  items by — ATK, MATK, crit, penetration, a card against a race — is worth nothing here. Expect the
  search to dress the build in stat gear and leave the weapon doing nothing.
- The **support passives** (Pesquisa de Poções, Mudança de Planos, Proteção Química Total) come off
  the build's own skill tree: put them in `skills.passive`, or the run prices a character who never
  learned them. They are worth a point of chance per level, which is a lot.
- The **ore skills** (`iron`, `steel`, `enchantedStone`) read no attribute at all: their chance is a
  flat figure per learned level, so there is nothing for a search to find. Say so instead of running
  one.
- The two **yield skills** cannot fail. Their score is how many items come out of one preparation,
  which is what `per batch` means in the report.
- The chance is **capped at 100%**: once the build reaches it more stats are worth nothing, and
  every further round is noise. Read the first line of the report and stop there.

**No item in LATAM raises a craft's chance directly** — the simulator models none, and a clause that
claimed to would not reach the formula. If a player names one, read its pt-BR description against
`docs/item-json.md` and report that it is not modelled, rather than letting the search ignore it
silently.

**Confirming (§6)** is the connector's `optimize_slot` with `craft`, which ranks a field by the same
figure: `{ "build": { "share": "…" }, "slot": "armor", "craft": { "skill": "pharmacy", "item": 504 } }`.
Its `current.chance` is what the build already does, and the ranking is in points of chance. The app's own
**Criação** tab prints the same number for the same build, so the report can end with the link and a
figure the player sees for themselves.
