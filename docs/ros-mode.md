# RO Stars (ROS) mode

**Modo ROS** in the top bar turns the simulator into a planner for RO Stars, the LATAM
tournament: one of thirteen classes at a fixed level, gear bought from the tournament store
with 20.000.000 zeny, 177 skill points on the client's own tree, and damage against another
ROS build. With the switch off the simulator is what it always was.

## Sources

- **Store** (items, prices, limits, class items): <https://ro.gnjoyamericas.com/pt/news/notice/177>.
- **Rules** (level, refine, blocked and adjusted skills): <https://browiki.org/wiki/RO_Stars>.
- **Skill trees and the text of what LATAM does not have**: the LATAM ROS client of 23/09/2025.

The refiner charging no fee on top of the ore was confirmed by the project's owner.

## Rules

| Rule | Value | Where |
| --- | --- | --- |
| Level | Base 170 / Job 60, no traits | `ros-rules.ts` |
| Classes | the thirteen third classes | `ROS_CLASS_IDS` |
| Budget | 20.000.000 z. Going over is shown in red, never blocked | `ROS_BUDGET` |
| Refine | armor +4; weapon Lv1 +7, Lv2 +6, Lv3 +5, Lv4 +4; nothing for middle or lower headgear and accessories | `rosRefineCap` |
| Ore, one per +1 | Fracon 200 (Lv1), Emveretarcon 1.000 (Lv2), Oridecon 5.000 (Lv3 and Lv4), Elunium 5.000 (armor) | `rosOreFor` |
| Skill points | 49 before the second-class tab opens, 118 before the third, 177 in all | `ros-skill-tree.ts` |
| Skill damage | 40%, with the GvG branches of the engine (Espírito do Mercenário at ×1,25) | `pvp.ts` |
| Purchase limits | acid 5, fire bottle 5, poison bottle 3, nine runes 3, Luxanima 2 | `store.json` |

Nothing outside the store exists: no enchants, random options, grades, shadow gear, costumes,
pets or custom items. Shared party buffs come only from the thirteen classes, minus the
blocked skills. Quest skills are free and known; Habilidades Básicas is fixed at 9.

**Blocked**, but still learnable because some are prerequisites: Maximizar Poder
(`ALL_FULL_THROTTLE`, 5014, not the Blacksmith's Amplificar Poder), Teleporte, Portal,
Ressuscitar, Recuar, Comércio, Aprimorar Armamento, Vaporizar, Despertar Homunculus,
Ressuscitar Homunculus, Reação Alquímica, Muralha de Espinhos, Abracadabra, Análise Elemental,
Rapto, Porta Dimensional, Pintar Armadilha, Máscara da Melancolia, Máscara do Infortúnio and
Ode a Hela.

**Adjusted** (`ROS_SKILL_CHANGES` in `ros-skills.ts`):

| Skill | Change |
| --- | --- |
| Sopro do Dragão, Bafo do Dragão | recarga 0,5 s, conjuração fixa 2,5 s |
| Lançar Magia | recarga 0,5 s |
| Telecinesia | +100% at Lv5, half of LATAM's value at every level |
| Destruidor de Almas, Portões do Inferno, Gás Criogênico, Punho Foguete, Tiro Preciso | recarga 0,5 s |
| Lâminas Retalhadoras | pós-conjuração 1 s at Lv5; lower levels keep their longer delay |
| Punho do Dragão, Ruína | recarga 1 s |
| Garra de Tigre | recarga 6 s |
| Combo Rápido | recarga 4 s at Lv5 |
| Ressonância | recarga 0,65 s |

Three official changes have nothing to act on in the simulator, so they are recorded here
only: Luz da Alma and Runa Luxanima last 30 s, Stasis lasts 30 s with 3 s of fixed cast, and
Punho Supremo de Asura stops SP recovery for 5 s.

## How it is built

- `src/app/ros/` holds the rules, framework-free. `ros-rules.ts` is the only file in the
  startup bundle; the rest arrives through `ros-runtime.ts` once a build is in the mode, and
  the trees when the tree is opened or a build has points spent.
- `MainModel` carries `rosMode`, `rosSkillTree` (skill id → level) and `rosCart`. All three
  are empty in a normal build, so its share token is byte for byte what it was.
- `normalizeRosBuild` enforces every rule in one pass. Autosave, saves, links and the MCP
  tools all go through it, so an edited link cannot carry an illegal build.
- Each mode has its own autosave: `ro-set` / `ro-set-compare`, and `ro-set-ros` /
  `ro-set-compare-ros`. `CalcStorage` is the only place that names them, and the build itself
  says which one it goes to. `ro-mode` keeps the last mode used. Named saves share `ro-saves`.
- The cart is derived. Gear, cards, ore, arrows and consumables in use are on the bill by
  themselves; `rosCart` holds the rest (item id → quantity), which can also raise an amount the
  build already uses. Gear and cards come from the equipment pickers alone, as a character
  cannot trade a second one.
- The ROS changes to skills are a layer over the current formulas, keyed by skill id. They are
  not a `SkillFormulaVersion`: Prévias off forces that back to `current`.
- Items that differ from LATAM live in `data/items.json` and are laid over a copy of the item
  map. `item.json` is untouched, and the ROS-only items never reach normal mode.
- Every item the store sells has a description, calculated or not. `tools/build-web-data.mjs` takes the store's
  ids too: most supplies have no record in `item.json`, only their text in the LATAM client. Tiara de Kafra
  Gatinha (5387) and Diadema Arco-íris (18894) are in no LATAM client, so theirs is the ROS client's, in English.
- The gear and cards on sale were read against those descriptions on 31/12/2026; `store-item-effects.spec.ts` holds
  the DEF, the DEFM and the sets. Left out, because nothing in the calculator can hold them: the DES -100% of Guitarra Frenética,
  the skills a piece enables (Perfurar, Rajada Congelante, Chuva de Meteoros, Concentrar, Arremessar Pedra…), statuses
  inflicted, the casts that answer a hit taken, reflected damage, HP over time and Fogo Grego (Bolsa Quadrada Vermelha).

- The MCP tools take `ros`, `skillTree` and `cart` in a build, `ros` in the item and skill
  searches, and the link of an opponent's build as `target.player`. Going over the budget is a
  problem `validate_build` reports. With `target.player` the result has `exchange` (each cut, uses and
  seconds to kill), and with `attackers`, `survival`: the same from the side being hit. `damage_table`
  takes several opponents in `players`. A duel has no `castsToKill`: that one counts the weakest hit, for monsters.
- **A link opens in the mode of its build**, whatever mode the browser was left in, and the other mode's autosave
  stays as it was. A link in the fragment form (`#/?b=`) opened in a tab that already runs the app changes only the
  fragment, so `main.ts` loads the page again. Importar takes the opponent of a ROS link along with the build.
- **The link carries its target.** With a target picked in PVP ROS, saved or linked, the link has
  its whole build and its name (`p` and `n` under `__sim`), and opens with it picked as "<name> (do
  link)". It is not one of the reader's saves. `ro-ros-target` keeps it and the pick across a refresh,
  until another ROS link is opened. A target never carries a target of its own.
- A token over the limit of `share-path.ts` would be ignored without a word, so the target is then left
  out and the app and the MCP say so. A link of about 4 KB or more also stays long: the shortener refuses it.
- **The pencil by the target's name** opens that build in a new tab, through a link of its own. Saving it
  there puts it in the first tab's list at once (`storage` event) and does not change the pick.
- Both tabs autosave under `ro-set-ros`. A tab whose autosave another one wrote over writes its own back
  when it gets the focus again, so a refresh returns the build that was on its screen. A normal tab takes back
  only `ro-mode`, which a ROS link opened beside it changes. The back button does the same, on a page the browser kept.
- A target's own defences — Aura Sagrada, Bloqueio, Prestígio Divino, Fé, Vigor, the property of the
  armour — are counted as `docs/pvp.md` §4.1 describes. The repo's `optimize-build` skill searches inside the same
  rules with `"ros": true` in its profile.

An empty tree allows every skill at its maximum, so damage can be tried before planning. Once
a point is spent, the tree says which attacks, buffs, passives and heals exist, and up to
which level. Learned passives are listed in Habilidades at the level the tree gave them, and
cannot be changed there. Changes in the tree reach the build when its dialog closes.

## Assumptions to confirm

1. **Seventeen slot versions.** These items exist with different numbers of sockets and the
   store does not say which it sells, so the version with most is used: Machado de Batalha [4],
   Cajado de Espinhos da Escuridão [1], Arco Composto [4], Cordel [4], Violino [4],
   Main Gauche [4], Rondel [1], Infiltrador [1], Waghnak [4], Maça [4], Atordoador [2],
   Pique [4], Gungnir [2], Foice [1], Kataná [4], Boina Alada [1] and Grimório [1]. Correcting
   one is a one-line change in `data/store-unconfirmed-slots.json`.
2. **Prices** are the 2025 list, used for 2026. Luxanima is limited to 2, as the 2026 rules
   say, where the 2025 list prints 3.
3. **Basic attacks** deal full damage, because the rules speak of skills alone.
4. **Flee** is not reduced, as it is on WoE maps.
5. **"Demi-Human" reductions** of Lenço da Compaixão and of the ROS version of item 2589 are
   counted against players.
6. The store's throwable supplies are the `[Munição]` potions (13277, 13280–13283), and
   "Flauta Vivante" is item 6124, Flauta Uivante. The "EXP 20.000.000" row is left out.
7. Prerequisites that the client's table lists with no level (Ranger, Mechanic) count as Lv1.

## Not simulated

- Steel Chonchon's freeze immunity and freeze chance with Chapéu de Dighi-titica, the
  Provocar autocast of Máscara Juvenil, the stun of Livro Obscuro and the HP recovery of
  Donut de Chocolate. The app shows their descriptions, in English, as the client has them.
- Roughly half of the tree's skills do no damage or have no entry in the engine. They can be
  learned and shared, with no effect on the numbers.
- The ROS client's text prints other percentages for Impacto Meteoro, Golpe da Palma em Fúria
  and a few more. The official rules do not list them, so LATAM's formulas stay.

## Where this differs from the first plan

- **Garra de Tigre** is 3 s in LATAM today, not 5 s. ROS is 6 s either way.
- **Auto-conjuração** is hidden along with Batalha: it computes against a monster.
