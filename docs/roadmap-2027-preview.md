# ROADMAP 2027 preview

Gravity published a four-quarter roadmap for LATAM. This page records, per roadmap entry,
what the calculator shows today, where each number came from, and what is deliberately
absent — so the next pass starts from what was checked rather than from the roadmap text.

The roadmap entries, in Gravity's own wording:

| Quarter | Entries |
|---|---|
| Q1 | Episódio 20; Renovação das Ecosferas de Varmunt; aumento do nível máximo para 260 |
| Q2 | Guerra de Heroria; Profundezas da Ecosfera |
| Q3 | Episódio 21; Jardim do Tempo; Abismo da Ecosfera |
| Q4 | Capítulo 1: Canção de Yggdrasil; nível máximo 275 (base) e 60 (classe); 14 novas habilidades |

Those are the LATAM names. iRO and kRO have already shipped most of them under their own
names, so the mapping from a roadmap entry to the page it was read from is written down
here rather than left to be re-derived. **iRO is a full episode behind kRO**: it has
Episode 20 but not Episode 21, Herosria or Chapter 1, so some entries are sourced from the
kRO dev-note board and divine-pride instead. Which source applies is stated per entry.

## How the preview works

Nothing here is new machinery and nothing here is a new number. Every id was **already a
complete record** in `item.json` — English name, English description, modelled `script` —
and merely invisible, because `presentInLatam` is derived from the generated
`latam-items.json` and LATAM has not shipped these ids. The change is one `preRelease: true`
per record, which is the one hand-authored source of `presentInLatam`; see the `preRelease`
section of [item-json.md](item-json.md).

The pickers tag those rows **Prévia**, and the cog in the topbar opens Configurações, whose
**Prévias** Sim/Não control hides them again. `pre-release-items.spec.ts` fails the day
LATAM ships any flagged id, and `roadmap-2027-preview.spec.ts` does the same per roadmap
entry, so the quarter that landed is named by the failure.

## What the preview covers

| Roadmap entry | Source | Added |
|---|---|---|
| Q1 Episódio 20 | iRO [Episode 20 Update](https://renewal.playragnarok.com/news/updatedetail.aspx?id=422) | Glacier set (11), Dim Glacier set (6), 20 cards, 112 enchants |
| Q1 Renovação das Ecosferas de Varmunt | iRO [Biosphere Part II](https://renewal.playragnarok.com/news/updatedetail.aspx?id=397) | 12 armour pieces and 9 rings at level 230, 88 enchants |
| Q1/Q3 shared | both pages above | the 10 Lv.3 rune crystals and tier-2 Biosphere gems the renewal and the Abismo pools share |
| Q2 Guerra de Heroria | kRO [dev note 2022-10-20](https://ro.gnjoy.com/news/devnote/View.asp?category=3&seq=4154469) | the 3 Dimensional Wanderer accessories (season-1 reward) and their 60 enchants |
| Q2 Profundezas da Ecosfera | iRO [Deep Level 1](https://renewal.playragnarok.com/news/updatedetail.aspx?id=427) | 8 Deep Rune Armors, 80 enchants |
| Q3 Episódio 21 | kRO [dev note 2024-03-19](https://ro.gnjoy.com/news/devnote/View.asp?category=3&seq=4180756) and [2024-09-30](https://ro.gnjoy.com/news/devnote/View.asp?category=3&seq=4186411) | Gaebolg series (10) + 40 enchants, Yorscalp series (12) + 18 enchants, 13 cards |
| Q3 Abismo da Ecosfera | iRO [Deep Level Abyss](https://renewal.playragnarok.com/news/updatedetail.aspx?id=428) | 18 Time Dimensions crowns, 38 Dimensions weapons, 80 enchants |

648 records in all, each of them already in the file and only unhidden. The id lists are in
`src/app/api-services/roadmap-2027-preview.spec.ts`, one block per entry, each carrying its
source in a comment. A further 104 records had to be **written**, because the three entries
they belong to had nothing in the file at all; they have their own section below.

Four decisions inside that table are worth stating, because they are not mechanical:

- **The Deep Abyss page names its rewards rather than tabulating them**, calling them the
  "Time Dimension Rune Crown" crafted per class and the "Dimension Weapon" the Enchant
  Master enchants. Those are matched to `Time_DM_R_Crown_*` and `Dimen_*` by name and by
  Required Level 250, which is the page's own entry gate. No item table exists to check
  them against; if that pairing is ever shown wrong, this is the paragraph that was wrong.
- **The Episódio 21 cards are attributed by inference, not by a source.** No official page
  publishes card ids. The 13 are tied to EP21 by their monsters, which spawn only on
  `ra_pol01` and `mjo_wst01` — the two level-260 dungeons — and by the Gaebolg naming on
  the three hero variants. divine-pride's "Added" dates are client-datadump dates and for
  this block predate EP21's live date, so they are no help. Re-checkable, not sourced.
- **Guerra de Heroria arrives in two halves.** The three Dimensional Wanderer accessories
  are the season-one reward and the only part of the entry that already had records; they
  are in the table above. The siege's own exclusive gear had none and was authored instead —
  see "The three entries whose records had to be authored" below.
- **The already-released Varmundt tier was not touched.** The base rune gear
  (450199-450203, 470107-470111, 480144-480148) and the Grácil rings (490019, 490020) are
  live in LATAM, and the renewal is a new tier beside them, not an edit to them. The spec
  asserts those ids stayed unflagged.

Two invariants in the spec replace what would otherwise be prose promises:

- **every enchant a preview item offers is itself visible.** A record that merely *exists*
  can still be hidden, and then the dropdown silently skips a rung — Lv1, Lv2, Lv4, Lv5.
  An earlier draft of this change held back ten enchants believing live gear offered them;
  it does not (the live base tier draws on `varmundt3`/`varmundt4`, not the crystals), so
  the only effect was a hole on 56 preview items. The invariant is what caught it.
- **no live item gained an option.** Every shipped, unflagged item is checked against the
  set of enchants this change revealed. That is the mechanical proof of the release note's
  "Nada do que já está no jogo foi alterado".

Where a source page and `item.json` disagree on an item's English name — the page's
"Jormungandr Cult Bishop Card" against the record's "Jormungandr Church Bishop Card",
"Ultimate Rasgand" against "Ultimate Lasgand", 게오보르그 romanized "Geoborg" against the
record's "Gaebolg" — the record's own name is kept. These are two transliterations of the
same id, and renaming records would be editing data the next client sync owns.

## What the preview does not cover, and why

### Monsters

40 of them are in, under four new picker groups. `monster.json` records now carry the same
`preRelease` flag items do, so the target picker tags them **Prévia** and Configurações >
**Prévias** hides them.

| Group | Map | Ids | Mobs |
|---|---|---|---|
| Q1 Renovação · Temple | `bl_temple` | 21920–21927 | 8, one MVP at 260 |
| Q1 Renovação · Venom | `bl_venom` | 21928–21935 | 8, one MVP at 260 |
| Q1 Renovação · Soul | `bl_soul` | 21936–21943 | 8, one MVP at 260 |
| Q2 Profundezas da Ecosfera | `bl_depth1` | 22140–22155 | 16, all boss-protocol, none MVP |

**They could not come from the usual source, and never will.** The ragassets `mobs.json`
feed is generated from LATAM server data, so it cannot carry a monster LATAM has not
shipped — waiting for it is waiting forever. `.agents/skills/add-ro-monster/dp-source.mjs`
reads the upstream kRO block from divine-pride instead, which is still not hand-writing: the
numbers are machine-read and re-running reproduces the record. divine-pride was in fact this
repo's original monster source, and `monster-damage-reduction.ts` already records that
20994, 21360 and 21361 "were added by hand".

That parser was validated by pointing it at **21548**, a live Biosphere mob already in
`monster.json`, and reproducing all 24 engine-read fields exactly. Two traps showed up and
are handled rather than documented: divine-pride says `Human` where the engine requires
`DemiHuman` (it now reuses `RACE_NORMALIZATION` from `tools/mob-source.mjs`, which throws on
anything unmapped), and the site-wide Tools menu contains an "MVP Timer" entry that a
whole-document search reads as a boss flag.

Three things worth knowing about the result:

- **`res`/`mres` are published** and are imported — the open question in the earlier notes.
  The ragassets path leaves them 0; this one does not.
- Fields divine-pride does not publish (`sp`, `atk1`/`atk2`, the exp values, aggro/escape
  range, the speeds) are **0 rather than guessed**. The engine reads none of them.
- Each mob's own *"Taking only N% of the damage dealt to it"* line is in
  `monster-damage-reduction.ts` — 1% for the three MVPs, 10% for the other 37. The engine
  reads that explicit id list, not `stats.attr`, because bit 512 is also set on MVPs already
  in `RED_AURA_MVP_IDS`.

**Graduation works differently from items.** `latam-monsters.json` looks like the item side's
`latam-items.json` but is not its equivalent: it is a 4170-entry *name overlay* that already
carries these ids (with their English names), so it cannot say what LATAM has shipped. The
real signal is the feed, so `tools/sync-monster-db.mjs` clears `preRelease` for any id the
feed has begun carrying and says so loudly in its report. Running it today changes nothing
(`records changed: 0 / 577`) and lists all 40 as feed-absent.

**Picker labels** follow the pattern the four live Biosphere maps already use — a level range
plus the raw map code, as in `'240 - 250 bl_ice'` — with the range taken from the mobs' own
levels. None of these maps has a published pt-BR name, and inventing one is exactly what
[[no-guessing-translations]] forbids. Their displayed names are English for the same reason a
preview item's is.

Still out: the ten **Deep Abyss** mobs (`bl_depth2`, 22252–22261). They have no English name
on any server tab, only Korean, so they wait for a client to ship one rather than being
transliterated.

### Level caps

**Q4's 275/60 is modelled**, as a Prévia beside LATAM's live 250/50: the extra levels sit in
the same Nível and Nível de classe dropdowns, each marked *(Prévia)*, so the player raises
their own cap by picking a level. [skill-versions.md](skill-versions.md) carries the detail —
why it needed almost no new data (every fourth-job class already has real job and trait bonus
rows through job 59), and the one figure that plateaus (base HP/SP has no published row above
250, so a level-275 character shows its level-250 figure).

**Q1's 260 is not modelled, and does not need to be**: it is a lower cap inside the same
band, so the 275/60 preview already covers every level it would add.

Both caps have long shipped on kRO — base 260/job 55 on 2022-12-21, base 275/job 60 on
2024-08-07 (which also raised the pure trait cap from 100 to 110; that part is deliberately
left out, being a stat ceiling rather than a level) — and kRO is now at 285/65 as of
2026-08-19. iRO has never published a cap above 185.

### Q4's "14 novas habilidades"

Already previewed, and then some, but the number is worth explaining. kRO split the 275/60
expansion's skills in two waves: **15** with the cap itself (2024-08-07) and **exactly 14**
in the Q4 follow-up (announced in the 2024-09-30 dev note, which says so in as many words).
15 + 14 = 29, which is the figure the later dev notes quote. So the roadmap's "14 novas
habilidades" most likely means LATAM is taking the second wave — and a further 15 either
precede it or are still to come.

Both waves are in the calculator already: `src/app/skills/preview-275.ts` carries 29 and
`preview-285.ts` a further 36, both marked **Prévia** and documented in
[skill-versions.md](skill-versions.md). Nothing was changed to match the number fourteen.

### The three entries whose records had to be authored

The entries above were revealed, not written: every id was already a complete record. These
three had **no record in `item.json` at all**, so previewing them meant authoring 104 — the
one part of this card that creates data rather than unhiding it.

| Roadmap entry | Source | Added |
|---|---|---|
| Q2 Guerra de Heroria (the siege gear) | kRO 2022-10-05, via divine-pride | 30 gear pieces (headgear 400336-400340, armour 450229-450233, shields 460034-460037, shoes 470153-470157, garments 480215-480219, accessories 490251-490256) and 65 weapons |
| Q3 Jardim do Tempo | iRO [Garden of Time](https://renewal.playragnarok.com/news/updatedetail.aspx?id=415) | its one equipment, 420231 "Blessing of the Constellation" — a level-250 lower headgear with no bonuses at all |
| Q4 Capítulo 1: Canção de Yggdrasil | kRO 2025-03-19 (챕터 1 세계수의 노래), via divine-pride | the Entwined Magical series (450440, 450441, 470333, 470334, 480545, 480546) and the five Dimension World shoes (470335-470339) |

The ids are in `src/app/api-services/roadmap-2027-authored-items.spec.ts`, one block per
entry. "An invented item is worse than a missing one" still holds — what changed is that
**nothing here is invented**. Three scripts in `.agents/skills/add-ro-item/` do the work, so
re-running them reproduces the records:

- `dp-source.mjs` reads the English name, description, slot, defence, weight, required level,
  item level and job gate off the divine-pride page, plus its **parsed server script**. Every
  enum is validated against the calculator's own vocabulary and an unknown value throws.
  It was checked by pointing it at five live records across five slots (450199, 480144,
  470107, 490019, 400374) and reproducing every structural field exactly.
- `dp-script.mjs` maps each description clause to a bonus key. Its rule table is the whole
  vocabulary: a clause matching none of it is **reported and left out**, never guessed. All
  242 distinct lines in this batch are covered.
- `dp-apply.mjs` writes the records and prints everything it refused to encode.

`latam-items.json` has no row for any of these ids, so the English `name`/`description` on
the record is the only text that exists — the documented `preRelease` exception. 420231 is
the one id whose dpRO text was never translated; its name and description come from the iRO
block, which is what [item-json.md](item-json.md) names as the first choice anyway, rather
than from a transliteration of the Korean.

#### What the authoring would not write down

- **The three Herosria "Nature" weapons** (510187 Nature Dagger, 590102 Nature Mace, 620055
  Nature Axe) are **left out**. Their equip line is kRO's 카르노스 — job **4353**, read off
  its own icon on the item page (`icon_jobs_4353.png`), beside the equally new Druid (4351)
  and Alitea (4355). None of the three is in `src/app/jobs/` and `_class-name.ts` has no
  token that reaches them, so the item has no audience this calculator can express;
  `usableClass: ["all"]` would hand a Karnos weapon to every class in the game. The spec
  asserts they stay absent.
- **Map-gated damage is not encoded.** 28 clauses read "increases physical damage against
  monsters in Destroyed Valkyrie Realm / Encroached Geffenia area by N%", and the engine has
  no player location to gate on. The clause stays in the item's description — the player can
  read it — but it is not in the `script`. It is most of what the Chapter 1 pieces are for,
  so a Chapter 1 build will simulate lower than it plays in that one map.
- **One HP-cost clause** (400340 Herosria Biretta, "increases HP consumption of skills by
  10%") has no stage: the engine models SP cost and not HP cost.
- **Five Dimension World set bonuses are dropped**, because their partner is one of the four
  Signet of Circulation accessories (490483-490486). Those records exist but are invisible —
  LATAM has not shipped them, and they are kRO's Encroached Geffenia update of 2024-02-15,
  not a ROADMAP 2027 entry. A bonus gating on an item nobody can equip can never fire, so
  `dp-apply.mjs` refuses it rather than writing dead text, and
  `roadmap-2027-authored-items.spec.ts` pins that every `EQUIP_ID` partner in the batch is
  itself visible. Flagging the Signets would preview content the roadmap does not mention,
  and would cascade: they in turn pair with the "Circulation of Life" series.
- **Two ids take the server script over their own prose**, which is the one place the two
  sources disagreed. 540061 Herosria Elemental Book reads "variable cast -10%" where the
  script says -15%; 700061 Herosria Rogue Bow reads "+15% ranged, -7% critical damage" where
  the script says +10% and -5% — and its sibling 700063, with a word-for-word identical
  prose line, agrees with the script at 15/-7. The script wins, as the earlier Good & Evil
  boots audit settled, and `SCRIPT_OVERRIDES` in `dp-apply.mjs` records both figures so the
  choice can be re-argued.

#### Still with no records

| Entry | Status |
|---|---|
| Capítulo 1's enchant crystals | The 16 Dimension World Crystals divine-pride lists (313908-313948) are the top rung of what their `Ch01_S_E_*` aegis names suggest are six-level pools, and an enchant needs more than a record: a pool file plus a `_enchant_table.ts` entry saying which slot of which item accepts it. The only published wiring is rAthena's `item_enchant.yml` group **163**, which is **commented out** there — "Skipped (some fields are not supported on rAthena for now)". Building the pools off a block its own maintainers disabled is the kind of guess this page exists to refuse. |
| Capítulo 1 monsters and cards | divine-pride indexes none at all. |
| Jardim do Tempo bosses | Named on the iRO page, with no stats. |

## Previews outside the roadmap table

The seven entries above are the roadmap's own. This page is also the catalogue of *every*
`preRelease` batch, so what follows is a preview that no roadmap entry names.

### Flush and Muqaddas weapons

Two Einbech Dungeon 3 weapon families, one weapon per fourth class, all at Required Level
250: **19 Flush** (`F_Ein_*`) and **23 Muqaddas** (`Mocadas_*`), plus the **8 enchants** the
Muqaddas pools draw on (Bishop's Blessing 1-5 and Warped Spell 1-3, 312004-312011). As with
the table above, nothing was authored: all 50 ids were already complete records with English
text and a modelled `script`, and the change is one flag each. The id lists are in
`src/app/api-services/flush-and-muqaddas-weapons.spec.ts`.

They are here because they were asked for, by the same reporter, on both cards
2Qu2YNQQm301Dj7816V5 and P3L8O7bwXgQ6JDqdDW6e — "já está chegando o level 260". That
expectation is plausible but is **not** a sourced attribution: divine-pride dates both
families 2022-12-23, two days after kRO raised the cap to base 260 / job 55 on 2022-12-21,
which is the same patch cycle and nothing stronger. No official page ties them to a LATAM
quarter, so they are catalogued on their own rather than filed under Q1.

The id lists come from divine-pride's name search, `?q=Flush` and `?q=Muqaddas` — the two
queries the cards linked. That is what makes them complete: the ids sit in one block per
weapon class, so no range would enumerate them. Four ids those queries return are
deliberately out:

| Id | Why |
|---|---|
| 520047 Flush Grinder Axe | Gated to **Alitea**, a class the calculator does not model — the same class `preview-285-reference.ts` already marks `unavailableClass`. A job gate with no token is a skip, never a widening to `["all"]`. |
| 590104 Muqaddas Garz | Same gate, same reason. Between them these two are the whole Alitea half of both families. |
| 470362 Flush Sandals, 470363 Muqaddas Shoes | Not weapons and not this content: `_US` aegis names, Required Level 1, All Jobs, and bonuses an order of magnitude above the weapons. iRO promotional footwear that borrows the names. |

The 23 `Muqaddas Slabs (…)` ids (102040-102062) are the crafting materials, a category
`item.json` holds nothing of.

Two things worth knowing about the records themselves, since they are now visible:

- **Both off-hand partners are inside the batch.** 510103 Muqaddas Nazar gates its set
  bonus on 510104 Muqaddas Kanjar, and 510105 Flush Metal Detector Mk47 on 510106 Mk47-2;
  both halves are flagged, so neither bonus gates on something invisible.
- **Both set bonuses were converted to `EQUIP_ID`.** They gated on the partner's display
  name (`EQUIP[Muqaddas Kanjar]`), which resolves only while no pt-BR name exists — the day
  LATAM ships the family, the overlay renames both halves and the bonus stops firing. The
  16 tokens are now `EQUIP_ID[510104]` / `EQUIP_ID[510106]`, and the spec equips each pair
  and asserts the bonus appears with the off hand and not without it.
