---
name: optimize-build
description: Find the best build for a class, one per damage skill, by looping over gear, cards, enchants, random bonuses (BAs), shadow gear, combos and stats until nothing improves for X rounds; or improve a build someone already has. Use whenever someone asks for "a melhor build", "otimiza essa build", "what should I wear for skill X", "kill monster Y in N hits with minimal changes", "fill my empty slots", a BiS or booster list, or a ranking of a class's skills by DPS on RO LATAM.
---

# Optimize a build

The answer is a build that can be **worn on LATAM**, that **this player can get**, that **the
simulator confirms**, and that **stopped improving**. Popular items are where the search starts,
not the result.

Two kinds of request, two paths:

- **A build from nothing** ("best build for X"): §1 to §7 in order.
- **A change to a build they have** (a link, "minimal changes", "kill these in 2 hits", "fill the
  empty slots", "make that one the main"): §0, then §8. Do not run the whole search for it.

Every command below is `node .agents/skills/optimize-build/run.mjs <command>`, from the repo root.

## 0. Ask first, once

What made past runs waste hours was a limit the player named only after seeing the result. Ask
these in **one** message, with your default beside each, and leave out what the request already
answers. If nobody can answer, use the defaults and list them in the report.

| Question | Default | Profile field |
|---|---|---|
| What can you get: booster/event gear, mid, or no limit? | no limit (`bis`) | `tier`: `booster`, `mid`, `bis` |
| MVP cards? | yes in `bis`, no in the others | `mvpCards` |
| What do you own already, and at what refine, grade and rolls? | nothing | `only`, `pin`, `refineCaps`, `itemRefineCaps` |
| Enchants or rolls you will not farm? | none | `plain`, `baQuality`, `denyNames` |
| Which monsters, and in how many hits? | 21077, Dummy - Neutro | `monster`, `monsters`, `goal` |
| Stats you must keep (VIT for HP, DEX for cast)? | none | `minStats` |
| Pet? Slots to leave free? | pet allowed | `empty` |
| Anything the build needs besides damage (HP, ASPD, sustain)? | no | `minStats`; check it in the report |

Other parameters: level 250, job 50, patience 20 rounds, significant gain +0,5%, refine +11, shadow
+10, grade D, best rolls. **Level changes the answer**: gear, points and crit all move, so confirm it.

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
  "class": 4256, "level": 230, "jobLevel": 50, "tier": "bis",
  "monster": 21077, "refineCap": 11, "shadowRefineCap": 10, "gradeCap": "D", "baQuality": 1,
  "skills": { "active": { "Magnificat": 5 }, "passive": { "Meditation": 10 }, "buffs": { "Competentia": 5 } },
  "consumables": [12883], "propertyAtk": null, "minStats": { "vit": 1 }
}
```

**Who it is for**
- `"tier": "booster"` holds the weapon, armor, accessories, shadow gear and costume stones to what
  `gear-lists.json` names (event, [Apoio] and honor gear) at the refine it comes with. Hats, shield,
  pet and cards stay open at +9, so look at what it picked there and deny what a new player cannot get; `"mid"` is +9, no grade, average rolls, no MVP cards. Any field you write
  wins over the tier. If the list is old, refresh it from the pages it cites.
- Switch on the passives, and the buffs **the character itself can keep up**. A buff from
  another class is a party build: leave it out and say so. The same buff can exist as a
  passive, an active and a `buffs` entry — read the class file, do not count it twice.
- Leave Lex Aeterna, procs (`effects`) and event windows out of the main number. If a proc
  matters, report it as a second number.

**What it is against**
- `"monsters": [a, b, c]` scores the geometric mean over all of them: use the map the player farms.
- `"goal": [{ "id": 20924, "casts": 2 }]` scores the hardest target by the **weakest** roll, with a
  critical counted only at 100% rate. 100% means met, the rest is margin.
- `"generic": true` makes bonuses against one race, element or size count for nothing.
- Prefer real monsters to the dummy whenever the player names a place. On the dummy, never let
  its race, size or element carry the build without saying so.

**What it may touch**
- `"only": { "armor": [450218] }`: the slot holds nothing else, but its cards, enchants and rolls are
  still optimised. `"plain": [19480]` wears an item without enchants. `"refineCaps": { "shield": 4 }`
  and `"itemRefineCaps": { "550011": 13 }` hold a slot or an item at a refine.
- `"pin"` keeps parts the player has:
  `"pin": { "weapon": { "refine": 13, "grade": "", "cards": [300241, 300241], "options": [null, "criDmg:20"] } }`.
  A null position is free; enchant position 0 exists only on weapons. A pinned roll is never refused
  for being outside the tables: the player has it, and `check` says so. `locked` alone is not
  enough: set moves still swap cards on a locked piece.
- `"empty": ["pet"]` leaves a slot free. Give every variation its own file name.
- Pick one element endow per physical skill with `propertyAtk`, if the class can have it.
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
  { "label": "guide X, Vil Invernal set", "build": { "share": "https://simulador…/s/…" } },
  { "label": "my idea", "build": { "stats": { "int": 130 }, "gear": { "weapon": 550089, "armor": 450178 } } }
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

`pools --profile <file>` lists wearable items that can roll but have no table yet (today only the
"de Apoio" weapons). The search leaves those **without rolls**, which undervalues them. bROWiki refuses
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
  bROWiki: the app offered two on Coelho Macabro-LT, which takes one, and that alone was worth 12%.

Two copies of an accessory with a set clause are refused: the engine would count the set twice.

## 3. Loop

One process per skill, each writing its own file, so run them in parallel — leave a couple
of cores free — and in the background:

```
optimize --profile <file> --skill "Arbitrium==10" --seeds <seeds.json> --patience 20
```

It begins with `--starts 3` separate searches, because one start finds one hilltop: the same search
with other dice once ended anywhere from 235M to 279M. The main walk then goes on from the best,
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
diagnose --profile <file> --skill "Arbitrium==10"
slot     --profile <file> --skill "Arbitrium==10" --slot weapon --top 15
```

`diagnose` prints what +10 of each modifier is worth now, the bucket size that implies, and
what the build loses without each piece, card, enchant and roll. Read it and answer:

1. **Which stage is the emptiest, and why?** Look for what fills it (`search_items` with that
   bonus key), including cards and sets in slots where the current piece contributes little.
2. **Which stage is bloated?** Its weakest contributor is the first candidate to leave.
3. **Is the skill limited by damage or by speed?** See what cast, delay and cooldown are
   worth. Two builds with the same DPS and different rhythm are different builds: say so.
4. **Which set is half worn**, and what would completing it cost?
5. **What does the web build do that this one does not?** If it is better at something, the
   search missed it; if it is worse, know which stage it loses on.

Write the answers as new seeds and run `optimize` again with them. The round count carries
over, so a batch of ideas that gains nothing ends the search and one that gains restarts it.
Stop when the patience is exhausted **and** your last batch of ideas gained nothing.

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
2. Send the JSON it prints to the connector's `calculate` (Latam simulador). The DPS must be
   **the same number**. A difference means the published simulator and this checkout are on
   different versions, or a bug here: find out which before reporting either.
3. Run the connector's `validate_build`, and `optimize_slot` with `fill` on one or two slots as an
   independent look. If it finds a better piece, the search is not finished.
4. `table --profile <file> --against <ids>` adds the DPS on real monsters. A build that leads on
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
- what you assumed, from the §0 table: tier, caps, rolls, buffs, consumables, target;
- what could not be verified: items with no known LATAM source, items that ran without rolls,
  skills that did not converge or whose starts ended far apart;
- if it ran on the dummy, what that hides: it has no DEF, MDEF, RES or TENM and is Medium,
  Formless, Neutral and counts as a boss.

Nothing here changes `src/`; the only tracked files a run may extend are `ba-pools.json`,
`enchant-limits.json` and `gear-lists.json`.

## 8. A build they already have

```
import --from <their link, short ones too> --out .scratch/optimize-build/<name>.json [--fill]
```

writes a profile with their class, level, skills, buffs, consumables, target and procs, a seed with
their gear, and prints what the simulator thinks is wrong with it. Read that first: a build that
already breaks a rule cannot be the baseline. Then, by request:

- **"Minimal changes to kill X in N hits."** Put `goal` in the profile (and `level`, if they gave one),
  then `goal --profile <file> --from <link>`. It prints the plan with the fewest changes, where one
  card, enchant, roll, refine or piece is one change and redistributing points is one more, and the
  link to each. A build that spends more points than the level gives starts with them redistributed;
  say so, because their own link shows a higher number than that level allows.
  It keeps the stats that do no damage (VIT, INT and so on for a physical skill) and brings a new
  piece at +9 at most, a higher refine being one more change. Read the line `with <slot> at +N` under
  each plan: one that falls apart two refines lower is not the cheap one, however short its list. `--max-changes 6`, `--width 5` to look wider. When it cannot be met, say what the
  closest one reaches, and offer the goal that can ("3 hits, 4 on the Amitera").
- **"Fill the empty slots."** `import --fill` pins everything they wear and leaves only the gaps open;
  then `optimize` on that profile. Drop what `diagnose` shows as 0%.
- **"Improve this build."** `import` without `--fill`, then `optimize --seeds <name>-seed.json`.
- **"Make that comparison the main build", "no points left over", "no pet".** One edit: change the
  build and send it through the connector's `calculate` or `share_link`, then `validate_build`, which
  counts the points left. If one change answers it, `optimize_slot` is enough.

Change only what was asked. Give the new link, the list of changes, and the numbers before and
after on the same target. Keep every limit from earlier in the conversation ("no pet", "no MVP
cards"): write it in the profile the moment they say it.
