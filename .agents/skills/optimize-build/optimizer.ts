/**
 * Build optimizer: searches gear, cards, enchants, grades, random bonuses (BAs), shadow
 * gear, pet, costume stones and the stat/trait split for one attack skill at a time.
 *
 * With `attackers` it turns around and searches the build that lasts longest against them.
 *
 * It calls the MCP server's own `resolveBuild`/`solve`, so a number printed here is the
 * number `calculate` returns. The connector tries one slot per call; this searches whole
 * builds, and the connector then confirms the finalists. Run it through run.mjs, from the repo root. See SKILL.md.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { EQUIPMENT_SLOTS, EquipmentSlotDescriptor } from 'src/app/app-config/equipment-slots';
import { aspdPotionsFor } from 'src/app/constants/aspd-potion-list';
import { isEquipmentEnchant } from 'src/app/constants/enchant_item/equipment_enchants';
import { collectConsumables } from 'src/app/core/calculator-controller';
import { chanceMidpoint, craftFor, isYieldSkill } from 'src/app/core/crafting';
import { CRAFTING_SKILLS } from 'src/app/core/crafting-catalog';
import { BaseStateCalculator } from 'src/app/core/base-state-calculator';
import { deriveSlot } from 'src/app/core/equipment-slot-derivation';
import { itemAllowsShield } from 'src/app/domain/weapon';
import { ItemModel } from 'src/app/models/item.model';
import { ItemTypeId } from 'src/app/constants/item.const';
import { SKILL_ID_BY_NAME } from 'src/app/skills';
import { getHeadGearSlots } from 'src/app/utils/head-gear-slots';
import { loadDatasetFromDisk } from '../../../mcp/src/data/dataset.node';
import { classifyItem } from '../../../mcp/src/data/slot-classifier';
import { config } from '../../../mcp/src/config';
import { resolveBuild, ResolvedBuild } from '../../../mcp/src/engine/build-input';
import { buildProblems, pointBudget } from '../../../mcp/src/engine/legality';
import { castDamage } from '../../../mcp/src/engine/project';
import { buffWindows, hasUnconfirmedRate, numberNotes } from '../../../mcp/src/engine/number-notes';
import { buildShareUrl, parseShare, toPreset } from '../../../mcp/src/engine/share';
import { cutsAgainst, defenseSheet, Duel, duel } from '../../../mcp/src/engine/survival';
import { rosOpponent, rosSummary } from '../../../mcp/src/engine/ros-report';
import { solve } from '../../../mcp/src/engine/solve';
import { WeaponTypeName, WeaponTypeNameMapBySubTypeId } from 'src/app/constants/weapon-type-mapper';
import { ShareBattle } from 'src/app/core/share-codec';
import { PlayerTargetProfile } from 'src/app/core/pvp';
import { findRotationSkill } from 'src/app/core/rotation';
import { closedTabInUse, computeRosCart, isRosFreeSkill, legalRosTree, maximizeRosSkill, meetsRequirements, raiseRosSkill, ROS_CONVERTER_IDS, ROS_TOTAL_POINTS, rosCastableSkills, RosClassTree, rosPointsToOpen, RosSkillAccess, rosSkillLevel, RosSkillLevels, rosSpentPoints } from 'src/app/ros/ros-runtime';
import { isRosClass, ROS_BUDGET, ROS_CLOSED_SLOT_KEYS, ROS_JOB_LEVEL, ROS_LEVEL, rosRefineCap } from 'src/app/ros/ros-rules';

/** The engine logs rounding notes of its own through console.log; only ours should print. */
const print = console.log.bind(console);
console.log = () => {};

const HERE = '.agents/skills/optimize-build';
const APP_URL = 'https://simulador.latam-tools.com.br';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Piece {
  id: number;
  refine?: number;
  grade?: string;
  cards?: number[];
  /** Aligned with the descriptor's `enchantFields`. */
  enchants?: (number | null)[];
  /** `"key:value"`, aligned with the descriptor's `optionIndexes`. */
  options?: string[];
}

interface State {
  pieces: Record<string, Piece>;
  stats: Record<string, number>;
  /** What is eaten, drunk and put on the weapon. Absent: what the profile says. */
  supplies?: Supplies;
}

interface Supplies {
  consumables: number[];
  propertyAtk?: string;
  aspdPotion?: number;
}

/** Somebody the build has to survive. */
interface Attacker {
  link: string;
  /** `Name==Lv` of each attack to expect. Omitted: the one in the link. "all": every one its tree can cast. */
  skills?: string[] | 'all';
  /** Arrows they may load, by item id. Omitted or "all": every one the store sells for that weapon. */
  ammo?: number[] | 'all';
  /** Converters they may use ('Fire'…). Omitted or "all": the four in the store. The link's own and none at all always count. */
  endow?: string[] | 'all';
}

/** One attack of one attacker, ready to be pointed at a defender. */
interface Foe {
  /** Its place in the profile's `attackers`, from 1: two links of one class are told apart by it. */
  nth: number;
  className: string;
  /** Skill, arrow and converter. */
  attack: string;
  calc: any;
  skill: string;
  usedHpL: boolean;
  rb: ResolvedBuild;
  /** Its gear was summed against a player. No bonus tells one player from another, so once is enough. */
  ready?: boolean;
}

/** The attacks of each list of attackers: a command opens many worlds on the same one. */
const foesOf = new Map<string, Foe[]>();

interface Profile {
  class: number;
  level: number;
  jobLevel: number;
  monster: number;
  relieveLevel: number;
  effects: string[];
  /** Highest refine, shadow refine and grade the player can reach. Omitted: as far as the item goes. */
  refineCap?: number;
  shadowRefineCap?: number;
  /** '' for none, or D/C/B/A. */
  gradeCap?: string;
  /** Refine a new piece arrives at in a `goal` plan. Omitted: that of the piece it replaces. */
  newRefine?: number;
  /** Share of each roll's range the random bonuses are assumed to reach: 1 is the best roll. */
  baQuality: number;
  skills: { active: Record<string, number>; passive: Record<string, number>; buffs: Record<string, number> };
  consumables: number[];
  aspdPotion?: number;
  propertyAtk?: string | null;
  /**
   * Supplies the search picks from, together with the arrow. RO Stars fills in what the store sells for
   * each of the three the profile does not set (`consumables`, `propertyAtk`, `aspdPotion`).
   */
  supplies?: { consumables?: number[]; endows?: string[]; aspdPotions?: number[] };
  /** Case-insensitive regexes tested against item, card and enchant names. */
  denyNames: string[];
  denyIds: number[];
  /** Slots the search may touch. Omit for the default list. */
  slots?: string[];
  /** Pieces the search must keep, whatever they cost. */
  locked: string[];
  /**
   * Slots that may only hold these items, e.g. a set the player already owns. Unlike `locked`, the
   * cards, enchants and rolls of the piece are still optimised. Wins over the deny lists.
   */
  only?: Record<string, number[]>;
  /** Kinds of weapon the skill can be cast with (`bow`, `spear`…). The engine does not refuse the others. By skill name for a run over several. */
  weaponTypes?: WeaponTypeName[] | Record<string, WeaponTypeName[]>;
  /** Items worn without any enchant. */
  plain?: number[];
  /** Refine cap of one slot, over `refineCap`/`shadowRefineCap`. */
  refineCaps?: Record<string, number>;
  /** Refine cap of one item, over the slot caps: gear that is handed out at a fixed refine. */
  itemRefineCaps?: Record<string, number>;
  /**
   * Regexes of bonus keys that count for nothing, on gear, cards, enchants and rolls: a build that
   * must not lean on the target's race or element, say. The search then has no reason to pick them.
   */
  ignoreKeys?: string[];
  /**
   * Parts of a piece the player already has, kept whatever the search picks: "fill the empty
   * sockets of my build". A null or missing position is free; `grade: ''` keeps a piece ungraded.
   * Pair it with `only` (same item) or `locked`, which keep the item itself.
   */
  pin?: Record<string, { refine?: number; grade?: string; cards?: (number | null)[]; enchants?: (number | null)[]; options?: (string | null)[] }>;
  /** Slots that stay empty whatever the seed or a set holds: "leave the middle head free". */
  empty?: string[];
  minStats: Record<string, number>;
  /** Attack skills to run, as `Name==Lv`. Empty means every one the class offers. */
  atkSkills: string[];
  objective: 'dps' | 'damage';
  /**
   * Score the build by a craft instead of by damage: the chance of making this item (or how
   * many come out of one preparation, for a skill that cannot fail). The chance reads DES,
   * SOR, INT and the job level *after* equipment, so the search has gear to move; the
   * support passives come off the build's own skill tree, like every other learned level.
   * `skill` is a key of the crafting catalog — pharmacy, iron, steel, enchantedStone,
   * specialPharmacy, mixedCooking — and `item` the id the recipe makes.
   */
  craft?: { skill: string; item: number; level?: number };
  /**
   * Monsters to be good against at once: the score is the geometric mean of the DPS on each, so no
   * one of them can carry the build. Replaces `monster`, which stays the one the link opens on.
   */
  monsters?: number[];
  /**
   * "Kill each of these in N casts or fewer", counted with the weakest roll and no luck: a critical
   * counts only at 100% rate. DPS then reads as the % of the hardest target's HP those casts take,
   * so 100 is the goal met and anything above it is margin.
   */
  goal?: { id?: number; player?: string; casts: number }[];
  /**
   * RO Stars, the tournament: level 170/60, no traits, only what its store sells, inside its budget
   * and at its safe refines. Everything below belongs to this mode.
   */
  ros?: boolean;
  /** Links of the opponents to beat, in place of `monster`. Several score as `monsters` does. */
  players?: string[];
  /**
   * Links of the builds to survive, in place of a target: the score is the seconds until the worst of
   * their attacks, on average, takes the whole HP. A plain link stands for its own skill with any arrow
   * and converter of the store.
   */
  attackers?: (string | Attacker)[];
  /** Skill id or pt-BR name → level. What they stand on is learned with them. */
  skillTree?: Record<string, number>;
  /** Supplies to buy besides what the build uses: item id → quantity. They cost money too. */
  cart?: Record<string, number>;
  /** Zeny the build may cost. Omitted: the tournament's 20.000.000. */
  budget?: number;
  /** false leaves every MVP card out. */
  mvpCards?: boolean;
  /** Bonuses against one race, element or size count for nothing: a build for any target. */
  generic?: boolean;
  /**
   * Hold these slots to the items whose name matches, for a request like "only gear from event X".
   * `refineCaps` pairs a name pattern with the refine that gear comes at; the first match wins.
   */
  gearList?: { slots: string[]; names: string[]; refineCaps?: [string, number][] };
}

/** What a build is measured on: a monster, or in RO Stars another player's build. */
interface Target {
  name: string;
  hp: number;
  casts: number;
  monster: any;
  player?: PlayerTargetProfile;
  opponent?: Opponent;
}

const ONE_TARGET = '^(chance__)?[mp]_(race|element|size)_(?!all$)';

/** A build a separate start ended on: material to cross with, and the measure of how lucky a run was. */
interface Elite {
  dps: number;
  state: State;
}

interface Run {
  elites?: Elite[];
  atkSkill: string;
  profile: Profile;
  best: State;
  dps: number;
  damage: number;
  rounds: number;
  stale: number;
  /** DPS the next significant improvement is measured from. */
  anchor: number;
  done: boolean;
  history: { round: number; how: string; dps: number; significant: boolean }[];
}

interface Pool {
  combiner: string;
  source: string;
  items: number[];
  slots: string[][];
}

/**
 * No limits: what a player cannot or will not wear is theirs to say, in the profile of that request.
 * Level and job come from the class.
 */
const DEFAULT_PROFILE: Omit<Profile, 'class' | 'level' | 'jobLevel'> = {
  monster: config.defaultTargetId,
  relieveLevel: 0,
  effects: [],
  baQuality: 1,
  skills: { active: {}, passive: {}, buffs: {} },
  consumables: [],
  denyNames: [],
  denyIds: [],
  locked: [],
  minStats: {},
  atkSkills: [],
  objective: 'dps',
};

const BASE_STATS = ['str', 'agi', 'vit', 'int', 'dex', 'luk'];
const TRAITS = ['pow', 'sta', 'wis', 'spl', 'con', 'crt'];
const COSTUME_STONES = [
  'costumeEnchantUpper',
  'costumeEnchantMiddle',
  'costumeEnchantLower',
  'costumeEnchantGarment',
  'costumeEnchantGarment2',
  'costumeEnchantGarment4',
];
const COSTUMES = ['costumeUpper', 'costumeMiddle', 'costumeLower', 'costumeGarment'];
const HEAD = ['headUpper', 'headMiddle', 'headLower'];
const DEFAULT_SLOTS = [
  'weapon', 'shield', 'headUpper', 'headMiddle', 'headLower', 'armor', 'garment', 'boot', 'accRight', 'accLeft',
  'shadowWeapon', 'shadowShield', 'shadowArmor', 'shadowBoot', 'shadowEarring', 'shadowPendant',
  ...COSTUMES, ...COSTUME_STONES, 'pet',
];
/** No shadow gear, costumes or pet in the tournament. An arrow is bought like the rest, so it is chosen like the rest. */
const ROS_SLOTS = [...DEFAULT_SLOTS.filter((s) => !ROS_CLOSED_SLOT_KEYS.has(s) && !COSTUME_STONES.includes(s)), 'ammo'];
const CARD_TAG: Record<string, string> = {
  weapon: 'weaponCard', leftWeapon: 'weaponCard', shield: 'shieldCard', headUpper: 'headCard', headMiddle: 'headCard',
  headLower: 'headCard', armor: 'armorCard', garment: 'garmentCard', boot: 'bootCard', accRight: 'accCard', accLeft: 'accCard',
};
/** `itemTypeId` of the foods the project added by hand (slot-classifier.ts). */
const CUSTOM_CONSUMABLE_TYPE = 3333;
const GRADE_ORDER = ['', 'D', 'C', 'B', 'A'];
const numberList = (to: number) => Array.from({ length: to + 1 }, (_, value) => ({ label: `${value}`, value }));
const REFINE_LIST = numberList(18) as any[];
const SHADOW_REFINE_LIST = numberList(10) as any[];

const clone = (s: State): State => JSON.parse(JSON.stringify(s));
const DESCRIPTOR = new Map<string, EquipmentSlotDescriptor>(EQUIPMENT_SLOTS.map((d) => [d.key as string, d]));

// ─── World: dataset, legality and evaluation for one profile ───────────────────

const ds = loadDatasetFromDisk();
/**
 * The engine reads a set clause once per copy of the item; the server grants a set once. A second
 * copy of such an accessory would be overpriced, so it is not offered.
 */
const hasSetClause = (id: number) => Object.values((ds.items[id]?.script ?? {}) as Record<string, unknown[]>).flat().some((line) => typeof line === 'string' && /EQUIP(_ID)?\[/.test(line));

/** How often one module may repeat on an item, how many it takes in all, and which ones, where the app offers more. */
const enchantLimits = new Map<number, { repeat?: Record<string, number>; only?: number[]; never?: number[]; most?: number }>(
  (JSON.parse(readFileSync(`${HERE}/enchant-limits.json`, 'utf8')) as { groups: { items: number[]; repeat?: Record<string, number>; only?: number[]; never?: number[]; most?: number }[] }).groups.flatMap((g) => g.items.map((id) => [id, g] as const)),
);
const poolFile = JSON.parse(readFileSync(`${HERE}/ba-pools.json`, 'utf8')) as { pools: Pool[]; missing: { combiner: string; items: number[] }[] };
/** `m_race_*race*:1~5` in the file stands for one roll per race; the engine only knows the real keys. */
const WILDCARDS: Record<string, string[]> = {
  '*element*': ['neutral', 'water', 'earth', 'fire', 'wind', 'poison', 'holy', 'dark', 'ghost', 'undead'],
  '*race*': ['formless', 'undead', 'brute', 'plant', 'insect', 'fish', 'demon', 'demihuman', 'angel', 'dragon'],
  '*size*': ['s', 'm', 'l'],
  '*attr*': ['str', 'agi', 'vit', 'int', 'dex', 'luk'],
};
for (const pool of poolFile.pools) {
  pool.slots = pool.slots.map((rolls) => rolls.flatMap((roll) => {
    const wildcard = Object.keys(WILDCARDS).find((w) => roll.includes(w));
    return wildcard ? WILDCARDS[wildcard].map((v) => roll.replace(wildcard, v)) : [roll];
  }));
}
const poolsByItem = new Map<number, Pool[]>();
for (const pool of poolFile.pools) for (const id of pool.items) poolsByItem.set(id, [...(poolsByItem.get(id) ?? []), pool]);
const mapEnchant = new Map<string, ItemModel>(Object.values(ds.items).filter(isEquipmentEnchant).map((i) => [i.aegisName, i]));
const nameOf = (id?: number | null) => (id ? (ds.items[id]?.name ?? `#${id}`) : '—');

const COST: number[] = [];
{
  const calc = new BaseStateCalculator();
  for (let v = 0; v <= 130; v += 1) COST[v] = v < 1 ? 0 : calc.setMainStatusLevels([v]).calculate().summary.usedPoint;
}

/** The tournament's store in place of the game's items, for the whole process: a run plays one of the two. */
let playingRos: boolean | undefined;
function setMode(ros: boolean) {
  if (playingRos !== undefined && playingRos !== ros) fail('RO Stars and normal runs cannot share a folder: give one of them another --out');
  if (ros && !playingRos) Object.assign(ds, { items: ds.ros().items, itemIndex: ds.rosIndex() });
  playingRos = ros;
}

/** An opponent as a target, and as the preset a share link carries. */
interface Opponent {
  link: string;
  player: PlayerTargetProfile;
  preset: Record<string, any>;
}

const opponents = new Map<string, Opponent>();
function opponent(link: string): Opponent {
  let known = opponents.get(link);
  if (!known) {
    const rb = resolveBuild({ share: link }, ds);
    opponents.set(link, (known = { link, player: rosOpponent(rb, ds), preset: toPreset(rb.model, rb.char) }));
  }
  return known;
}

const foePreset = ({ rb }: Foe) => toPreset(rb.model, rb.char);

/** Links that had to leave their opponent out. Said once, at the end: they open, but on nobody. */
let cutLinks = 0;
function openLink(preset: Record<string, any>, battle: ShareBattle, items?: ResolvedBuild['customItems']): string {
  const warnings: string[] = [];
  const url = buildShareUrl(preset, APP_URL, null, items, battle, warnings);
  cutLinks += warnings.length;
  return url;
}

class World {
  readonly slots: string[];
  readonly tags = new Map<number, string[]>();
  readonly candidates: Record<string, number[]> = {};
  readonly cards: Record<string, number[]> = {};
  readonly budget: { base: number; trait: number };
  evals = 0;
  private readonly rb: ResolvedBuild;
  private readonly targets: Target[];
  private readonly deny: RegExp[];
  private readonly list?: { slots: string[]; names: RegExp[]; refineCaps: [RegExp, number][] };
  private readonly cache = new Map<string, { dps: number; damage: number; score: number }>();

  constructor(readonly profile: Profile, readonly atkSkill: string) {
    setMode(!!profile.ros);
    this.rb = resolved(
      {
        class: profile.class, level: profile.level, jobLevel: profile.jobLevel, atkSkill, skills: profile.skills,
        consumables: profile.consumables, aspdPotion: profile.aspdPotion, propertyAtk: profile.propertyAtk ?? undefined,
        ...(profile.ros ? { ros: true, skillTree: profile.skillTree, cart: profile.cart } : {}),
      },
      (message) => (message.includes(atkSkill) ? whyNotCast(profile, atkSkill) : message),
    );
    // resolveAtkSkill falls back to the class default in silence, which would optimise the wrong skill.
    if ((this.rb.model as any).selectedAtkSkill !== atkSkill) fail(whyNotCast(profile, atkSkill));
    const aims = profile.goal ?? (profile.players?.length
      ? profile.players.map((player) => ({ player, casts: 0 }))
      : (profile.monsters ?? [profile.monster]).map((id) => ({ id, casts: 0 }))) as NonNullable<Profile['goal']>;
    this.targets = aims.map(({ id, player, casts }): Target => {
      if (!player) return monsterTarget(ds.monsters[id!] ?? fail(`Unknown monster ${id}`), casts);
      if (!profile.ros) fail('a player as the target needs "ros": true');
      const foe = opponent(player);
      return { name: foe.player.name, hp: foe.player.hp, casts, monster: Object.values(ds.monsters)[0], player: foe.player, opponent: foe };
    });
    dropIgnoredKeys([...(profile.ignoreKeys ?? []), ...(profile.generic ? [ONE_TARGET] : [])]);
    this.deny = profile.denyNames.map((r) => new RegExp(r, 'i'));
    if (profile.gearList) {
      const list = profile.gearList;
      this.list = { slots: list.slots, names: list.names.map((n) => new RegExp(n)), refineCaps: (list.refineCaps ?? []).map(([n, cap]) => [new RegExp(n), cap]) };
    }
    this.slots = (profile.slots ?? (profile.ros ? ROS_SLOTS : DEFAULT_SLOTS)).filter((s) => !profile.locked.includes(s));

    const summary = new BaseStateCalculator().setClass(this.rb.char).setLevel(profile.level).setMainStatusLevels([]).setTraitStatusLevels([]).calculate().summary;
    this.budget = { base: summary.totalPoint, trait: summary.totalTraitPoint };

    for (const slot of [...DEFAULT_SLOTS, 'leftWeapon', 'ammo']) {
      const rows = ds.itemIndex.search({ slot: slot as any, maxLevel: profile.level, limit: 20000 } as any, slot === 'pet' ? undefined : this.rb.char).rows as { id: number; latam: boolean }[];
      this.candidates[slot] = rows.filter((r) => r.latam && this.allowed(r.id, !this.list?.slots.includes(slot))).map((r) => r.id);
    }
    if (profile.weaponTypes) {
      const kinds: Record<number, WeaponTypeName> = WeaponTypeNameMapBySubTypeId;
      const wanted = Array.isArray(profile.weaponTypes) ? profile.weaponTypes : profile.weaponTypes[atkSkill.split('==')[0]];
      const wrong = wanted?.find((kind) => !Object.values(kinds).includes(kind));
      if (wrong) fail(`profile.weaponTypes: no "${wrong}". Known: ${[...new Set(Object.values(kinds))].join(', ')}`);
      if (wanted) this.candidates.weapon = this.candidates.weapon.filter((id) => wanted.includes(kinds[ds.items[id].itemSubTypeId]));
      if (!this.candidates.weapon.length) fail(`profile.weaponTypes: this class wears no ${wanted?.join(' or ')} under this profile`);
    }
    for (const [slot, ids] of Object.entries(profile.only ?? {})) {
      const kept = (this.candidates[slot] ?? []).filter((id) => ids.includes(id));
      if (!kept.length) fail(`profile.only.${slot}: none of ${ids.join(', ')} can be worn under this profile`);
      this.candidates[slot] = kept;
    }
    for (const slot of profile.empty ?? []) this.candidates[slot] = [];
    for (const slot of COSTUMES) this.candidates[slot] = this.candidates[slot].filter((id) => Object.keys(ds.items[id]?.script ?? {}).length > 0);
    for (const tag of new Set(Object.values(CARD_TAG))) {
      this.cards[tag] = ds.itemIndex.search({ slot: tag as any, maxLevel: profile.level, limit: 20000 } as any, this.rb.char).rows
        .filter((r) => r.latam && this.allowed(r.id) && Object.keys(ds.items[r.id]?.script ?? {}).length > 0)
        .map((r) => r.id);
    }
  }

  get char() {
    return this.rb.char;
  }

  get target(): Target {
    return this.targets[0];
  }

  /** Arrows, bullets and the like that this weapon takes, as the app's own picker lists them. */
  ammoFor(state: State): number[] {
    const weapon = state.pieces.weapon?.id;
    if (!weapon || !this.slots.includes('ammo')) return this.candidates.ammo ?? [];
    let list = this.ammo.get(weapon);
    if (!list) {
      const calc: any = this.solve({ ...state, pieces: { weapon: { id: weapon } } });
      const kind = calc.isAllowAmmo() ? calc.getAmmoSubTypeId() : undefined;
      this.ammo.set(weapon, (list = kind === undefined ? [] : this.candidates.ammo.filter((id) => ds.items[id].itemSubTypeId === kind)));
    }
    return list;
  }
  private readonly ammo = new Map<number, number[]>();

  /** What this build consumes: its own pick, or the profile's. */
  suppliesOf(state: State): Supplies {
    const { consumables, propertyAtk, aspdPotion } = this.profile;
    return state.supplies ?? { consumables, propertyAtk: propertyAtk || undefined, aspdPotion };
  }

  /** What the slot can hold beside the rest of this build. */
  wearable = (state: State, slot: string): number[] => (slot === 'ammo' && this.profile.ros ? this.ammoFor(state) : this.candidates[slot] ?? []);

  /** Zeny the whole build costs in the tournament store, refines and supplies included. */
  cost(state: State): number {
    return this.profile.ros ? computeRosCart(this.model(state), ds.items as any, ds.ros().catalog).total : 0;
  }

  get zeny(): number {
    return this.profile.budget ?? ROS_BUDGET;
  }

  /** `anywhere` is for cards and enchants, which a gear list does not name. */
  allowed(id: number, anywhere = true): boolean {
    const item = ds.items[id];
    if (!item || (item as any).preRelease || !(item as any).presentInLatam) return false;
    if (this.profile.ros && !ds.ros().catalog.sells(id, this.profile.class)) return false;
    if (Object.values(this.profile.only ?? {}).some((ids) => ids.includes(id))) return true;
    if (this.profile.denyIds.includes(id)) return false;
    if (this.profile.mvpCards === false && ds.itemIndex.get(id)?.mvpCard) return false;
    if (!anywhere) return this.list!.names.some((r) => r.test(item.name));
    return !this.deny.some((r) => r.test(item.name));
  }

  itemTags(id: number): string[] {
    let tags = this.tags.get(id);
    if (!tags) this.tags.set(id, (tags = classifyItem(ds.items[id]) as string[]));
    return tags;
  }

  /** What the app would offer for this item in this slot, cut down to the profile's caps. */
  offer(slot: string, id: number) {
    const key = `${slot}|${id}`;
    const hit = this.offers.get(key);
    if (hit) return hit;
    const descriptor = DESCRIPTOR.get(slot);
    let made: any;
    if (!descriptor) made = { cards: 0, enchants: [], refine: 0, grade: '', pools: [], optionSlots: 0 };
    else {
      const d = deriveSlot({ descriptor, item: ds.items[id], mapEnchant, refineList: REFINE_LIST, shadowRefineList: SHADOW_REFINE_LIST });
      const maxRefine = d.refineList.length ? Number(d.refineList[d.refineList.length - 1].value) : 0;
      const cap = this.profile.itemRefineCaps?.[id] ?? this.profile.refineCaps?.[slot] ?? this.list?.refineCaps.find(([r]) => r.test(ds.items[id].name))?.[1] ?? (descriptor.group === 'shadow' ? this.profile.shadowRefineCap : this.profile.refineCap) ?? Infinity;
      const ros = !!this.profile.ros;
      const refine = Math.min(maxRefine, cap, ros ? rosRefineCap(ds.items[id]) : Infinity);
      const grades = ['', ...(ros ? [] : d.gradeList).map((g) => String(g.value))];
      const gradeCap = GRADE_ORDER.indexOf(this.profile.gradeCap ?? 'A');
      const pools = (poolsByItem.get(id) ?? []).filter(() => d.optionSlots > 0 && !ros);
      made = {
        cards: d.cardSlots,
        enchants: (ros ? [] : d.enchantLists).map((l) => (l ?? []).map((o) => Number(o.value)).filter((e) => !this.profile.plain?.includes(id) && this.allowed(e) && (enchantLimits.get(id)?.only?.includes(e) ?? true) && !enchantLimits.get(id)?.never?.includes(e))),
        refine,
        // Grading takes a +11 piece, so someone who cannot refine that far has no grade unless they say so.
        grade: this.profile.gradeCap !== undefined || refine >= 11 ? GRADE_ORDER.filter((g, i) => i <= gradeCap && grades.includes(g)).at(-1)! : '',
        pools,
        optionSlots: ros ? 0 : d.optionSlots,
      };
    }
    this.offers.set(key, made);
    return made;
  }
  private readonly offers = new Map<string, { cards: number; enchants: number[][]; refine: number; grade: string; pools: Pool[]; optionSlots: number }>();

  /**
   * Sockets whose enchant repeats more often, or that are more than, the NPC allows on this item.
   * An enchant the profile pins is there whatever `enchants` says: it counts first, so it is the
   * other socket that gives way.
   */
  excess(slot: string, id: number, enchants: (number | null | undefined)[]): number[] {
    const limit = enchantLimits.get(id);
    if (!limit) return [];
    const fixed = this.profile.pin?.[slot]?.enchants ?? [];
    const all = Array.from({ length: Math.max(enchants.length, fixed.length) }, (_, i) => fixed[i] ?? enchants[i]);
    const seen = new Map<number, number>();
    for (const e of fixed) if (e) seen.set(e, (seen.get(e) ?? 0) + 1);
    return all.flatMap((e, i) => {
      if (!e || fixed[i]) return [];
      seen.set(e, (seen.get(e) ?? 0) + 1);
      const filled = [...seen.values()].reduce((sum, n) => sum + n, 0);
      return seen.get(e)! > (limit.repeat ? (limit.repeat[e] ?? 1) : Infinity) || filled > (limit.most ?? Infinity) ? [i] : [];
    });
  }

  /** The value a roll like `matkPercent:1~7` is assumed to land on. */
  roll(entry: string): string {
    const [, key, min, max] = entry.match(/^(.+):(\d+)~(\d+)$/)!;
    return `${key}:${Math.floor(+min + (+max - +min) * this.profile.baQuality)}`;
  }

  /** The state with the profile's pinned parts written over whatever the search put there. */
  pin(state: State): State {
    const pins = this.profile.pin;
    const empty = this.profile.empty ?? [];
    if (!pins && !empty.length) return state;
    const pieces = { ...state.pieces };
    for (const slot of empty) delete pieces[slot];
    if (!pins) return { ...state, pieces };
    for (const [slot, pin] of Object.entries(pins)) {
      const piece = pieces[slot];
      if (!piece) continue;
      const next: Piece = { ...piece };
      if (pin.refine !== undefined) next.refine = pin.refine;
      if (pin.grade !== undefined) next.grade = pin.grade || undefined;
      const over = <T>(now: T[] | undefined, fixed: (T | null)[] | undefined) => {
        if (!fixed?.some((x) => x !== null && x !== undefined)) return now;
        const out = [...(now ?? [])];
        fixed.forEach((x, i) => { if (x !== null && x !== undefined) out[i] = x; });
        return out;
      };
      next.cards = over(piece.cards, pin.cards) as number[] | undefined;
      next.enchants = over(piece.enchants, pin.enchants);
      next.options = over(piece.options, pin.options) as string[] | undefined;
      pieces[slot] = next;
    }
    return { ...state, pieces };
  }

  model(state: State, extraOptions: string[] = []): any {
    state = this.pin(state);
    const model: any = { ...this.rb.model, rawOptionTxts: [...(this.rb.model as any).rawOptionTxts] };
    Object.assign(model, state.stats);
    if (state.supplies) Object.assign(model, { propertyAtk: undefined, aspdPotion: undefined }, state.supplies);
    for (const [slot, piece] of Object.entries(state.pieces)) {
      const d = DESCRIPTOR.get(slot);
      model[slot] = piece.id;
      if (!d) continue;
      if (d.refine !== 'none') model[`${slot}Refine`] = piece.refine ?? 0;
      if (piece.grade) model[`${slot}Grade`] = piece.grade;
      d.cardFields.forEach((f, i) => (model[f] = piece.cards?.[i] ?? 0));
      d.enchantFields.forEach((f, i) => f && (model[f] = piece.enchants?.[i] ?? 0));
      d.optionIndexes.forEach((n, i) => piece.options?.[i] && (model.rawOptionTxts[n] = piece.options[i]));
    }
    model.rawOptionTxts.push(...extraOptions);
    return model;
  }

  solve(state: State, extraOptions: string[] = [], target = this.targets[0]) {
    this.evals += 1;
    return solve({ ...this.rb, model: this.model(state, extraOptions) }, ds, target.monster, this.profile.effects, this.profile.relieveLevel, target.player);
  }

  /**
   * The skill's numbers on each target, procs included. The gear is worked out once: a change of
   * monster does not touch it, and that is most of the time a solve takes.
   */
  private summaries(state: State, extraOptions: string[], targets = this.targets): any[] {
    const { effects, relieveLevel } = this.profile;
    const calc = this.solve(state, extraOptions, targets[0]);
    const { usedHpL } = collectConsumables(this.model(state), ds.items as any);
    return targets.map(({ monster, player }, i) => {
      if (i) (player ? calc.setPlayerTarget(player, 'ros') : calc.setMonster(monster, relieveLevel)).prepareAllItemBonus();
      return i || effects.length ? calc.calcDmgWithExtraBonus({ skillValue: this.atkSkill, isUseHpL: usedHpL } as any) : calc.getTotalSummary().dmg;
    });
  }

  /** Share of one target's HP the allowed casts take for certain, and what they would with every cast a critical. */
  private reach(dmg: any, target: Target) {
    const { sure, crit } = castDamage(dmg);
    const hp = target.hp / target.casts;
    const critRate = Math.min(100, Number(dmg.skillCriRateToMonster) || 0);
    // A critical never misses.
    const accuracy = dmg.skillCanCri && critRate >= 100 ? 100 : Math.min(100, Number(dmg.skillAccuracy ?? 100));
    // A build just short of 100% critical is nearly there, not back at its plain hit: without this
    // slope the search never climbs that step. It stops short of 1, so it cannot pass for the goal.
    const climb = Math.min(0.99, (crit / hp) * (critRate / 100) * 0.9);
    const ratio = Math.max(sure / hp, climb);
    // Bloqueio stops critical and plain hits alike, so against it no number of casts is certain.
    const blockChance = Number(dmg.skillBlockChance) || 0;
    const lands = (accuracy * (100 - blockChance)) / 100;
    return { ratio: lands < 100 ? Math.min(0.99, (ratio * lands) / 100) : ratio, critRate, accuracy, blockChance, castsNeeded: sure > 0 ? Math.ceil(target.hp / sure) : Infinity };
  }

  /** The hit on each player aimed at. */
  duels(state: State) {
    const all = this.summaries(state, []);
    return this.targets.flatMap(({ player }, i) => (player ? [{ player, dmg: all[i] }] : []));
  }

  /** The goal, target by target. */
  goalRows(state: State) {
    const all = this.summaries(state, []);
    return this.targets.map((t, i) => ({ name: t.name, casts: t.casts, ...this.reach(all[i], t) }));
  }

  measure(state: State, extraOptions: string[] = []): { dps: number; damage: number; score: number } {
    const key = JSON.stringify([state.pieces, state.stats, state.supplies, extraOptions]);
    const hit = this.cache.get(key);
    if (hit) return hit;
    const out = this.profile.craft ? this.measureCraft(state, extraOptions)
      : this.profile.attackers ? this.measureSurvival(state, extraOptions)
        : this.profile.goal ? this.measureGoal(state, extraOptions) : this.measureAll(state, extraOptions);
    // Over the budget is worth less than anything inside it, and the nearer the better: the way back in is a slope.
    const cost = this.cost(state);
    if (cost > this.zeny) out.score *= (0.1 * this.zeny) / cost;
    if (this.cache.size > 60000) this.cache.clear();
    this.cache.set(key, out);
    return out;
  }

  /** The attacks worth asking about while searching: the others never beat them on a build seen so far. */
  private readonly worstFoes = new Set<Foe>();
  private readonly taken = new Map<string, number>();
  /** Builds already checked against every attack. */
  private readonly checked = new Set<string>();

  /** Every attack of every attacker. */
  foeList(): Foe[] {
    const key = JSON.stringify(this.profile.attackers);
    const known = foesOf.get(key);
    if (known) return known;
    const foes: Foe[] = [];
    for (const [at, attacker] of (this.profile.attackers ?? []).entries()) {
      const { link, skills, ammo, endow } = typeof attacker === 'string' ? { link: attacker } as Attacker : attacker;
      const own = resolveBuild({ share: link } as any, ds);
      const model = own.model as any;
      if (!model.rosMode) fail('attackers: every link has to be of a RO Stars build');
      const rows = rosCastableSkills(own.char, new RosSkillAccess(model.class, model.rosSkillTree, ds.ros().treeOf(model.class)));
      const effects = own.battle?.effects ?? [];
      const calc = solve(own, ds, Object.values(ds.monsters)[0], effects, 0) as any;
      const arrows: number[] = !calc.isAllowAmmo() ? [] : Array.isArray(ammo) ? ammo : (ds.itemIndex.search({ slot: 'ammo', maxLevel: ROS_LEVEL, limit: 20000 } as any, own.char).rows as { id: number }[])
        .map((r) => r.id).filter((id) => ds.items[id].itemSubTypeId === calc.getAmmoSubTypeId() && ds.ros().catalog.sells(id, model.class));
      for (const skill of skills === 'all' ? rows.map((r) => r.value) : skills ?? [model.selectedAtkSkill]) {
        const row: any = rows.find((r) => r.value === skill || r.name === skill.split('==')[0]);
        // Nobody knows how often it can be used, so its DPS is a ceiling a tank should not be built around.
        if (skills === 'all' && row?.rateUnconfirmed) continue;
        // Without a converter the arrow keeps its own property, which no converter may offer (Flecha de Prata).
        const endows = row?.isMatk ? [model.propertyAtk] : [...new Set([undefined, model.propertyAtk || undefined, ...(Array.isArray(endow) ? endow : Object.keys(ROS_CONVERTER_IDS))])];
        for (const arrow of row?.isMatk || !arrows.length ? [model.ammo] : arrows) {
          for (const propertyAtk of endows) {
            const rb = resolveBuild({ share: link, atkSkill: skill, ...(arrow ? { gear: { ammo: arrow } } : {}) } as any, ds);
            // Set here because an override can only replace the converter of a link, not take it off.
            (rb.model as any).propertyAtk = propertyAtk;
            const { usedHpL } = collectConsumables(rb.model as any, ds.items as any);
            foes.push({ nth: at + 1, className: own.classInfo.name, attack: [skill, arrow ? nameOf(arrow) : '', propertyAtk ? `endow ${propertyAtk}` : ''].filter(Boolean).join(', '), calc: solve(rb, ds, Object.values(ds.monsters)[0], effects, 0), skill, usedHpL, rb });
          }
        }
      }
    }
    if (!foes.length) fail('attackers: none of them has an attack to use');
    foesOf.set(key, foes);
    return foes;
  }

  /** The build as somebody else's target. */
  defender(state: State, extraOptions: string[] = []): PlayerTargetProfile {
    return (this.solve(state, extraOptions) as any).getAsPlayerTarget('defender');
  }

  /** One attack on this defender, from the numbers the engine gives. */
  strike(foe: Foe, defender: PlayerTargetProfile): { duel: Duel; dmg: any } {
    foe.calc.setPlayerTarget(defender, 'ros');
    if (!foe.ready) foe.calc.prepareAllItemBonus();
    foe.ready = true;
    const dmg = foe.calc.calcDmgWithExtraBonus({ skillValue: foe.skill, isUseHpL: foe.usedHpL } as any);
    return { duel: duel(dmg, defender.hp), dmg };
  }

  /** Every attack on this defender, the deadliest first. */
  strikes(defender: PlayerTargetProfile): { foe: Foe; duel: Duel; dmg: any }[] {
    return this.foeList().map((foe) => ({ foe, ...this.strike(foe, defender) })).sort((a, b) => b.duel.dps - a.duel.dps);
  }

  /**
   * Checks a build against every attack and keeps the worst one in the list the search asks about,
   * beginning with the worst of each skill: what stops one does nothing to another.
   * True when that attack was not in it: every survival measured before was too kind.
   */
  learnWorst(state: State): boolean {
    // The list only grows, so a build that passed once passes again.
    const key = JSON.stringify([state.pieces, state.stats, state.supplies]);
    if (this.checked.has(key)) return false;
    this.checked.add(key);
    const ranked = this.strikes(this.defender(state)).map(({ foe, duel: { dps } }) => ({ foe, dps }));
    const worst = ranked[0].foe;
    // An equal of a known attack (a converter that changes nothing) teaches nothing.
    const known = Math.max(0, ...ranked.filter(({ foe }) => this.worstFoes.has(foe)).map(({ dps }) => dps));
    if (!this.worstFoes.size) for (const skill of new Set(ranked.map(({ foe }) => foe.skill))) this.worstFoes.add(ranked.find(({ foe }) => foe.skill === skill)!.foe);
    else if (ranked[0].dps <= known * 1.000001) return false;
    this.worstFoes.add(worst);
    this.taken.clear();
    this.cache.clear();
    return true;
  }

  /** The same for builds about to be compared. True when one of them taught an attack. */
  learnAll(states: State[]): boolean {
    return !!this.profile.attackers && states.filter((state) => this.learnWorst(state)).length > 0;
  }

  private readonly killers = new Map<string, Foe>();

  /** The attack that takes this build down first. */
  private killer(state: State): Foe {
    const key = JSON.stringify([state.pieces, state.stats, state.supplies]);
    if (!this.killers.has(key)) this.killers.set(key, this.strikes(this.defender(state))[0].foe);
    return this.killers.get(key)!;
  }

  private worstDps(defender: PlayerTargetProfile): number {
    const { hp: _hp, ...rest } = defender;
    const key = JSON.stringify(rest);
    let dps = this.taken.get(key);
    if (dps === undefined) {
      dps = Math.max(...[...this.worstFoes].map((foe) => this.strike(foe, defender).duel.dps));
      if (this.taken.size > 40000) this.taken.clear();
      this.taken.set(key, dps);
    }
    return dps;
  }

  private measureSurvival(state: State, extraOptions: string[]) {
    if (!this.worstFoes.size) this.learnWorst(state);
    const defender = this.defender(state, extraOptions);
    const seconds = defender.hp / Math.max(1, this.worstDps(defender));
    // DEFM only breaks ties: with no magic among the attackers, nothing else would tell two pieces apart.
    return { dps: seconds, damage: defender.hp, score: seconds * (1 + (defender.mdef + defender.softMdef) * 1e-7) };
  }

  private measureGoal(state: State, extraOptions: string[]) {
    const all = this.summaries(state, extraOptions);
    const ratios = this.targets.map((t, i) => this.reach(all[i], t).ratio);
    const dps = Math.min(...ratios) * 100;
    const damage = (ratios.reduce((sum, r) => sum + r, 0) / ratios.length) * 100;
    return { dps, damage, score: dps + damage * 1e-4 };
  }

  /**
   * The craft, in place of the damage. One solve, then the catalog's own arithmetic over
   * what the build ended up with — the same function the Criação panel prints.
   *
   * `dps` carries the chance and `damage` the top of its range, so everything downstream —
   * the search, the history, the report — is the same code it is for a damage build.
   */
  private measureCraft(state: State, extraOptions: string[]) {
    const want = this.profile.craft!;
    const solved = craftFor(want.skill, want.item, (this.solve(state, extraOptions) as any).getCraftingInputs(), want.level);
    if (!solved) fail(`craft: ${want.skill} não faz o item ${want.item}`);
    const chance = chanceMidpoint(solved.chance);
    return { dps: chance, damage: solved.chance.max, score: chance + solved.chance.max * 1e-6 };
  }

  private measureAll(state: State, extraOptions: string[]) {
    const all = this.summaries(state, extraOptions).map((dmg) => this.read(dmg));
    if (all.length === 1) return all[0];
    const mean = (key: 'dps' | 'damage' | 'score') => Math.exp(all.reduce((sum, m) => sum + Math.log(Math.max(m[key], 1e-9)), 0) / all.length);
    return { dps: mean('dps'), damage: mean('damage'), score: mean('score') };
  }

  /** DPS on monsters the profile does not aim at. */
  against(state: State, monsters: any[]): number[] {
    return monsters.length ? this.summaries(state, [], monsters.map((m) => monsterTarget(m))).map((dmg) => this.read(dmg).dps) : [];
  }

  private read(dmg: any): { dps: number; damage: number; score: number } {
    const { dps, perUse, usesPerSec } = duel(dmg, 0);
    // Per cast, every hit and every separate packet included: the summary's own min/max
    // is one hit of the first packet (Arbitrium lands two, Magnus Exorcismus ten).
    const oneHit = (Number(dmg.skillMinDamage) + Number(dmg.skillMaxDamage)) / 2 || 0;
    const damage = usesPerSec ? perUse : oneHit;
    // A hair of the other objective breaks ties, so a capped one still has a gradient.
    const score = this.profile.objective === 'damage' ? damage + dps * 1e-6 : dps + damage * 1e-6;
    return { dps, damage, score };
  }

  score(state: State): number {
    return this.measure(state).score;
  }

  /** The opponents of the profile, in its order. */
  get rivals(): Opponent[] {
    return this.targets.flatMap((target) => target.opponent ?? []);
  }

  /** The one a link opens on, and the connector is asked about: the first, or `--opponent <n>`. */
  private get rival(): Opponent | undefined {
    const { rivals } = this;
    const nth = Number(flag('opponent', '1'));
    if (rivals.length && !rivals[nth - 1]) fail(`--opponent ${flag('opponent')}: the profile has ${rivals.length}`);
    return rivals[nth - 1];
  }

  /**
   * The link opens on what the numbers were made against. A build made to survive has no target of its
   * own, so it opens on the attacker that kills it first, and never on a dummy the tournament does not have.
   */
  share(state: State, preset = this.profile.attackers ? foePreset(this.killer(state)) : this.rival?.preset): string {
    const { monster, relieveLevel, effects } = this.profile;
    return openLink(toPreset(this.model(state), this.rb.char), preset ? { effects, opponent: preset } : { monster, relieveLevel, effects }, this.rb.customItems);
  }

  /** The same duel from the other side: the attacker, aimed at this build. There the site shows how long the build lasts. */
  shareOfWorst(state: State): string {
    const foe = this.killer(state);
    return openLink(foePreset(foe), { effects: foe.rb.battle?.effects, opponent: toPreset(this.model(state), this.rb.char) });
  }

  /** The `build`/`target` arguments the connector's `calculate` takes. */
  mcpInput(state: State) {
    state = this.pin(state);
    const p = this.profile;
    const { consumables, propertyAtk, aspdPotion } = this.suppliesOf(state);
    const gear: Record<string, any> = {};
    const options: Record<string, string> = {};
    for (const [slot, piece] of Object.entries(state.pieces)) {
      const d = DESCRIPTOR.get(slot);
      gear[slot] = piece.id;
      if (!d) continue;
      if (piece.refine) gear[`${slot}Refine`] = piece.refine;
      if (piece.grade) gear[`${slot}Grade`] = piece.grade;
      d.cardFields.forEach((f, i) => piece.cards?.[i] && (gear[f] = piece.cards[i]));
      d.enchantFields.forEach((f, i) => f && piece.enchants?.[i] && (gear[f] = piece.enchants[i]));
      d.optionIndexes.forEach((n, i) => piece.options?.[i] && (options[n] = piece.options[i]));
    }
    return {
      build: {
        class: p.class, ...(p.ros ? { ros: true, skillTree: p.skillTree, cart: p.cart } : { level: p.level, jobLevel: p.jobLevel, options }), stats: state.stats, gear, skills: p.skills,
        consumables, ...(aspdPotion ? { aspdPotion } : {}), ...(propertyAtk ? { propertyAtk } : {}),
        atkSkill: this.atkSkill,
      },
      ...(p.attackers ? { attackers: p.attackers.map((a) => (typeof a === 'string' ? a : a.link)) } : {}),
      target: this.rival ? { player: this.rival.link } : p.attackers ? undefined : { monsterId: p.monster, relieveLevel: p.relieveLevel },
      effects: p.effects,
    };
  }
}

const monsterTarget = (monster: any, casts = 0): Target => ({ name: monster.name, hp: monster.stats?.health, casts, monster });

// ─── Search ───────────────────────────────────────────────────────────────────

/** Seedable, so a run can be repeated. */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

interface ComboSet {
  ids: number[];
}

class Search {
  /** Best pieces seen per slot, the pool later rounds draw from. */
  shortlist: Record<string, number[]> = {};
  comboShort: ComboSet[] = [];
  /** Last piece that left a slot because a two-hander or a wide hat displaced it. */
  private readonly bench: Record<string, Piece> = {};
  private readonly combos: ComboSet[];
  readonly random: () => number;
  /** When to stop looking, for a run on the clock. */
  deadline = Infinity;

  constructor(readonly w: World, seed: number) {
    this.random = rng(seed);
    this.combos = this.buildCombos();
  }

  private pick<T>(list: T[]): T {
    return list[Math.floor(this.random() * list.length)];
  }

  private shuffle<T>(list: T[]): T[] {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  /** Put a piece in a slot, resolving two-handers and hats that span several positions. */
  equip(state: State, slot: string, piece: Piece): State {
    const next: State = { ...state, pieces: { ...state.pieces } };
    const drop = (s: string) => {
      if (this.w.profile.locked.includes(s)) return;
      if (next.pieces[s]) this.bench[s] = next.pieces[s];
      delete next.pieces[s];
    };
    const refill = (s: string) => {
      if (!next.pieces[s] && this.bench[s]) next.pieces[s] = this.bench[s];
    };
    const old = next.pieces[slot];
    next.pieces[slot] = piece;
    if (slot === 'weapon') {
      if (!itemAllowsShield(ds.items[piece.id])) drop('shield');
      else refill('shield');
      // The arrow goes with the bow.
      if (this.w.profile.ros && this.w.slots.includes('ammo')) {
        const fits = this.w.ammoFor(next);
        if (!fits.includes(next.pieces.ammo?.id)) {
          if (fits.length) next.pieces.ammo = { id: fits[0] };
          else delete next.pieces.ammo;
        }
      }
    }
    if (slot === 'shield' && next.pieces.weapon && !itemAllowsShield(ds.items[next.pieces.weapon.id])) delete next.pieces.shield;
    const twin = slot === 'accLeft' ? 'accRight' : slot === 'accRight' ? 'accLeft' : '';
    if (twin && next.pieces[twin]?.id === piece.id && hasSetClause(piece.id)) drop(twin);
    if (HEAD.includes(slot) || COSTUMES.includes(slot)) {
      const covers = getHeadGearSlots(ds.items[piece.id] as any) as string[];
      const family = HEAD.includes(slot) ? HEAD : COSTUMES;
      for (const other of family) {
        if (other === slot || !next.pieces[other]) continue;
        const theirs = getHeadGearSlots(ds.items[next.pieces[other].id] as any) as string[];
        if (covers.includes(other) || theirs.includes(slot)) drop(other);
      }
      const freed = old ? (getHeadGearSlots(ds.items[old.id] as any) as string[]) : [];
      for (const s of freed) {
        if (s === slot || covers.includes(s) || next.pieces[s]) continue;
        const b = this.bench[s];
        // Only a single-slot piece may come back on its own.
        if (b && getHeadGearSlots(ds.items[b.id] as any).length === 1) refill(s);
      }
    }
    return next;
  }

  /** Slot key a tag maps an item into, accessories going to the free hand. */
  private slotFor(id: number, taken: Set<string>): string | undefined {
    const tags = this.w.itemTags(id);
    return this.w.slots.find((s) => tags.includes(s) && !taken.has(s) && this.w.candidates[s]?.includes(id));
  }

  // ── Filling a piece ──────────────────────────────────────────────────────────

  private scores = new Map<string, number>();
  private scoreBase: State = { pieces: {}, stats: {} };

  /** Single-add scores are only comparable when measured on one build: start them over on this one. */
  prepare(state: State, full = false) {
    this.scores.clear();
    this.cardRanks.clear();
    this.scoreBase = state;
    if (full) this.cardShort.clear();
  }

  /** Gain of one card/enchant/roll added alone to the current build. */
  private gain(slot: string, kind: 'card' | 'enchant' | 'option', value: number | string): number {
    const key = kind === 'option' ? `o|${value}` : `${slot}|${kind}|${value}`;
    const hit = this.scores.get(key);
    if (hit !== undefined) return hit;
    const base = this.scoreBase;
    let score: number;
    if (kind === 'option') score = this.w.measure(base, [String(value)]).score;
    else {
      const piece = base.pieces[slot];
      const field = kind === 'card' ? 'cards' : 'enchants';
      const at = kind === 'card' ? 0 : DESCRIPTOR.get(slot)!.enchantFields.findIndex(Boolean);
      const bare: Piece = { ...(piece ?? { id: this.w.candidates[slot]?.[0] ?? 0 }), cards: piece?.cards?.slice() ?? [], enchants: piece?.enchants?.slice() ?? [] };
      const list: any[] = bare[field]!;
      for (let i = 0; i < 4; i += 1) list[i] = i === at ? Number(value) : null;
      score = this.w.measure({ ...base, pieces: { ...base.pieces, [slot]: bare } }).score;
    }
    this.scores.set(key, score);
    return score;
  }

  private ranked(slot: string, kind: 'card' | 'enchant' | 'option', list: (number | string)[]): (number | string)[] {
    return [...list].sort((a, b) => this.gain(slot, kind, b) - this.gain(slot, kind, a));
  }

  private cardList(slot: string): number[] {
    return CARD_TAG[slot] ? this.w.cards[CARD_TAG[slot]] : [];
  }

  /** Draft an item with the sockets, enchants and rolls that score best one at a time. */
  draft(slot: string, id: number): Piece {
    const offer = this.w.offer(slot, id);
    const piece: Piece = { id };
    if (offer.refine) piece.refine = offer.refine;
    if (offer.grade) piece.grade = offer.grade;
    if (offer.cards) {
      const best = this.cardRank(slot)[0];
      piece.cards = best ? Array(offer.cards).fill(best) : [];
    }
    if (offer.enchants.some((l) => l.length)) {
      const picks: (number | null)[] = offer.enchants.map(() => null);
      offer.enchants.forEach((l, i) => {
        picks[i] = (this.ranked(slot, 'enchant', l) as number[]).find((e) => !this.w.excess(slot, id, picks.map((x, j) => (j === i ? e : x))).length) ?? null;
      });
      piece.enchants = picks;
    }
    if (offer.pools.length) {
      let top = -1;
      for (const pool of offer.pools) {
        const picks = pool.slots.slice(0, offer.optionSlots).map((s) => this.ranked(slot, 'option', s.map((e) => this.w.roll(e)))[0] as string);
        const total = picks.reduce((sum, p) => sum + this.gain(slot, 'option', p), 0);
        if (total > top) [top, piece.options] = [total, picks];
      }
    }
    return piece;
  }

  private cardRanks = new Map<string, number[]>();
  /** Leaders of the last full ranking, all that the cheap passes re-rank. */
  private readonly cardShort = new Map<string, number[]>();
  private cardRank(slot: string): number[] {
    let list = this.cardRanks.get(slot);
    if (!list) {
      list = this.ranked(slot, 'card', this.cardShort.get(slot) ?? this.cardList(slot)) as number[];
      this.cardRanks.set(slot, list);
      if (!this.cardShort.has(slot)) this.cardShort.set(slot, list.slice(0, 40));
    }
    return list;
  }

  /** Re-pick every socket, enchant and roll of one piece against real scores. */
  polish(state: State, slot: string, keep: ReadonlySet<number> = new Set(), width = 10): State {
    let best = state;
    let score = this.w.score(best);
    const piece = () => best.pieces[slot];
    if (!piece()) return best;
    const offer = this.w.offer(slot, piece().id);
    const attempt = (next: Piece) => {
      const s: State = { ...best, pieces: { ...best.pieces, [slot]: next } };
      const v = this.w.score(s);
      if (v > score) [best, score] = [s, v];
    };
    for (let pass = 0; pass < 2; pass += 1) {
      const before = score;
      for (let i = 0; i < offer.cards; i += 1) {
        if (keep.has(piece().cards?.[i] as number)) continue;
        for (const card of this.cardRank(slot).slice(0, width)) {
          const cards = [...(piece().cards ?? [])];
          cards[i] = card;
          attempt({ ...piece(), cards });
        }
      }
      offer.enchants.forEach((list, i) => {
        if (!list.length || keep.has(piece().enchants?.[i] as number)) return;
        for (const e of (this.ranked(slot, 'enchant', list) as number[]).slice(0, width)) {
          const enchants = [...(piece().enchants ?? offer.enchants.map(() => null))];
          enchants[i] = e;
          if (this.w.excess(slot, piece().id, enchants).length) continue;
          attempt({ ...piece(), enchants });
        }
      });
      for (const pool of offer.pools) {
        // Rolls come from one combiner at a time, so a pool is tried as a whole.
        let options = pool.slots.slice(0, offer.optionSlots).map((s, i) => {
          const rolls = s.map((e) => this.w.roll(e));
          const now = piece().options?.[i];
          return now && rolls.includes(now) ? now : (this.ranked(slot, 'option', rolls)[0] as string);
        });
        attempt({ ...piece(), options });
        for (let i = 0; i < options.length; i += 1) {
          for (const roll of this.ranked(slot, 'option', pool.slots[i].map((e) => this.w.roll(e))).slice(0, width) as string[]) {
            options = options.map((o, j) => (j === i ? roll : o));
            attempt({ ...piece(), options });
          }
          if (piece().options?.length === options.length && pool.slots.every((s, j) => j >= options.length || s.some((e) => this.w.roll(e) === piece().options![j]))) {
            options = [...piece().options!];
          }
        }
      }
      if (score <= before * 1.0001) break;
    }
    return best;
  }

  // ── Moves ────────────────────────────────────────────────────────────────────

  /** Best item for a slot: draft every candidate, then polish the leaders. */
  scan(state: State, slot: string, opts: { full: boolean; top?: number; noise?: number; keep?: ReadonlySet<number> }): State {
    const list = opts.full || !this.shortlist[slot] ? this.w.wearable(state, slot) : this.shortlist[slot];
    if (!list?.length) return state;
    const drafted = list.map((id) => {
      const next = this.equip(state, slot, this.draft(slot, id));
      const jitter = opts.noise ? 1 + (this.random() - 0.5) * 2 * opts.noise : 1;
      return { id, next, score: this.w.score(next) * jitter };
    });
    drafted.sort((a, b) => b.score - a.score);
    if (opts.full) {
      const seen = new Set(drafted.slice(0, 20).map((d) => d.id));
      if (state.pieces[slot]) seen.add(state.pieces[slot].id);
      // Which arrow fits changes with the weapon, so it is never remembered.
      if (slot !== 'ammo') this.shortlist[slot] = [...seen];
    }
    let best = state;
    let bestScore = state.pieces[slot] && !opts.noise ? this.w.score(state) : 0;
    for (const { next } of drafted.slice(0, opts.top ?? 4)) {
      if (!next.pieces[slot]) continue;
      const polished = this.polish(next, slot, opts.keep);
      const v = this.w.score(polished);
      if (v > bestScore) [best, bestScore] = [polished, v];
    }
    return best;
  }

  /** Every item set a usable item's script names: the item plus one partner per `&&` group. */
  private buildCombos(): ComboSet[] {
    const usable = new Set<number>();
    for (const slot of this.w.slots) for (const id of this.w.candidates[slot] ?? []) usable.add(id);
    for (const list of Object.values(this.w.cards)) for (const id of list) usable.add(id);
    for (const e of mapEnchant.values()) if (this.w.allowed(e.id)) usable.add(e.id);
    const byEnName = new Map<string, number[]>();
    for (const id of usable) {
      const en = (ds.items[id] as any)?.enName;
      if (en) byEnName.set(en, [...(byEnName.get(en) ?? []), id]);
    }
    const seen = new Set<string>();
    const out: ComboSet[] = [];
    for (const id of usable) {
      const script = JSON.stringify((ds.items[id] as any)?.script ?? {});
      for (const [, kind, body] of script.matchAll(/(EQUIP_ID|EQUIP)\[([^\]]+)\]/g)) {
        let sets: number[][] = [[id]];
        for (const group of body.split('&&')) {
          const partners = group.split('||').flatMap((n) => (kind === 'EQUIP_ID' ? [Number(n)] : (byEnName.get(n) ?? []))).filter((p) => usable.has(p) && p !== id);
          sets = sets.flatMap((s) => partners.slice(0, 6).map((p) => [...s, p])).slice(0, 24);
        }
        for (const ids of sets) {
          const key = [...ids].sort((a, b) => a - b).join();
          if (ids.length < 2 || ids.length > 6 || seen.has(key)) continue;
          seen.add(key);
          out.push({ ids });
        }
      }
    }
    return out;
  }

  get comboCount() {
    return this.combos.length;
  }

  /** Equip a whole set at once, or undefined when the parts cannot be worn together. */
  wear(state: State, ids: number[]): State | undefined {
    const taken = new Set<string>();
    const equipped = new Set(Object.values(state.pieces).flatMap((p) => [p.id, ...(p.cards ?? []), ...(p.enchants ?? [])]));
    let next = state;
    for (const id of ids) {
      const at = Object.entries(state.pieces).find(([, p]) => p.id === id)?.[0];
      if (at) taken.add(at);
    }
    const gear = ids.filter((id) => this.w.itemTags(id).some((t) => !t.endsWith('Card') && t !== 'enchant'));
    for (const id of gear) {
      if (equipped.has(id)) continue;
      const slot = this.slotFor(id, taken);
      if (!slot) return undefined;
      taken.add(slot);
      next = this.equip(next, slot, this.draft(slot, id));
    }
    for (const id of ids) {
      if (gear.includes(id) || Object.values(next.pieces).some((p) => p.cards?.includes(id) || p.enchants?.includes(id))) continue;
      const isCard = this.w.itemTags(id).some((t) => t.endsWith('Card'));
      let placed = false;
      for (const [slot, piece] of Object.entries(next.pieces)) {
        const offer = this.w.offer(slot, piece.id);
        if (isCard && offer.cards && this.cardList(slot).includes(id)) {
          const free = Array.from({ length: offer.cards }, (_, i) => i).find((i) => !ids.includes(piece.cards?.[i] as number));
          if (free === undefined) continue;
          const cards = [...(piece.cards ?? [])];
          cards[free] = id;
          next = { ...next, pieces: { ...next.pieces, [slot]: { ...piece, cards } } };
          placed = true;
        } else if (!isCard) {
          const i = offer.enchants.findIndex((l, n) => l.includes(id) && !ids.includes(piece.enchants?.[n] as number));
          if (i < 0) continue;
          const enchants = [...(piece.enchants ?? offer.enchants.map(() => null))];
          enchants[i] = id;
          // A socket already holding the same limited module is the one to give up.
          for (const j of this.w.excess(slot, piece.id, enchants)) if (j !== i) enchants[j] = null;
          if (this.w.excess(slot, piece.id, enchants).length) enchants[enchants.indexOf(id)] = null;
          next = { ...next, pieces: { ...next.pieces, [slot]: { ...piece, enchants } } };
          placed = true;
        }
        if (placed) break;
      }
      if (!placed) return undefined;
    }
    return gear.every((id) => Object.values(next.pieces).some((p) => p.id === id)) ? next : undefined;
  }

  scanCombos(state: State, full: boolean, top = 8): State {
    const list = full || !this.comboShort.length ? this.combos : this.comboShort;
    const tried = list
      .map((set) => ({ set, next: this.wear(state, set.ids) }))
      .filter((t): t is { set: ComboSet; next: State } => !!t.next && t.next !== state)
      .map((t) => ({ ...t, score: this.w.score(t.next) }))
      .sort((a, b) => b.score - a.score);
    if (full) this.comboShort = tried.slice(0, 80).map((t) => t.set);
    let best = state;
    let score = this.w.score(state);
    for (const { set, next } of tried.slice(0, top)) {
      const keep = new Set(set.ids);
      let s = next;
      for (const slot of Object.keys(next.pieces)) if (next.pieces[slot] !== state.pieces[slot]) s = this.polish(s, slot, keep, 6);
      const v = this.w.score(s);
      if (v > score) [best, score] = [s, v];
    }
    return best;
  }

  /** Move points between stats, and between traits, while it pays. Spends whatever is left over. */
  tuneStats(state: State): State {
    let best = state;
    let score = this.w.score(best);
    const min = (k: string) => Math.max(BASE_STATS.includes(k) ? 1 : 0, this.w.profile.minStats[k] ?? 0);
    const cost = (k: string, v: number) => (BASE_STATS.includes(k) ? COST[v] : v);
    for (const [group, total, cap] of [[BASE_STATS, this.w.budget.base, 130], [TRAITS, this.w.budget.trait, 100]] as const) {
      const start = { ...best.stats };
      for (const k of group) start[k] = Math.min(cap, Math.max(min(k), start[k] ?? 0));
      const used = (s: Record<string, number>) => group.reduce((sum, k) => sum + cost(k, s[k]), 0);
      // A build that overspends (a seed from elsewhere) gives back its dearest stat first.
      while (used(start) > total) {
        const k = [...group].filter((g) => start[g] > min(g)).sort((a, b) => start[b] - start[a])[0];
        if (!k) break;
        start[k] -= 1;
      }
      const raise = (s: Record<string, number>, k: string, limit = cap as number) => {
        let left = total - used(s);
        const out = { ...s };
        while (out[k] < Math.min(cap, limit) && cost(k, out[k] + 1) - cost(k, out[k]) <= left) {
          left -= cost(k, out[k] + 1) - cost(k, out[k]);
          out[k] += 1;
        }
        return out;
      };
      best = { ...best, stats: start };
      score = this.w.score(best);
      for (let pass = 0; pass < 12; pass += 1) {
        const before = score;
        for (const to of group) {
          const tries = [raise(best.stats, to)];
          for (const from of group) {
            if (from === to) continue;
            for (const step of [1, 2, 3, 5, 10, 20, 40, 80, 130]) {
              const low = Math.max(min(from), best.stats[from] - step);
              if (low === best.stats[from]) continue;
              tries.push(raise({ ...best.stats, [from]: low }, to));
              if (best.stats[from] - step < min(from)) break;
            }
          }
          for (const stats of tries) {
            const s = { ...best, stats };
            const v = this.w.score(s);
            if (v > score * 1.000001) [best, score] = [s, v];
          }
        }
        if (score <= before * 1.00001) break;
      }
    }
    return best;
  }

  /**
   * Put the points tuning left over somewhere: it only spends what raises the score, and a player
   * who sees a point left asks for it. Never gives up more than 0,1% to reach zero.
   */
  spendAll(state: State): State {
    const { budget, profile } = this.w;
    const floor = this.w.score(state) * 0.999;
    const stats = { ...state.stats };
    const traitsLeft = () => budget.trait - TRAITS.reduce((n, k) => n + (stats[k] ?? 0), 0);
    for (const k of ['con', 'sta', 'wis', 'crt', 'pow', 'spl']) stats[k] = Math.min(100, (stats[k] ?? 0) + Math.max(0, traitsLeft()));

    const baseLeft = (s: Record<string, number>) => budget.base - BASE_STATS.reduce((n, k) => n + COST[Math.max(1, s[k] ?? 1)], 0);
    const step = (v: number) => COST[v + 1] - COST[v];
    // Bulk first, then the exact combination of single points that uses the remainder.
    for (const k of ['vit', 'dex', 'agi', 'int', 'luk', 'str']) while (stats[k] < 130 && baseLeft(stats) - step(stats[k]) >= 60) stats[k] += 1;
    const fill = (from: Record<string, number>) => {
      let reach = new Map<number, Record<string, number>>([[0, from]]);
      const left = baseLeft(from);
      for (const k of BASE_STATS) {
        const next = new Map(reach);
        for (const [sum, s] of reach) {
          for (let v = s[k], cost = sum; v < 130; v += 1) {
            cost += step(v);
            if (cost > left) break;
            if (!next.has(cost)) next.set(cost, { ...s, [k]: v + 1 });
          }
        }
        reach = next;
      }
      const spent = Math.max(...reach.keys());
      return { stats: reach.get(spent)!, left: left - spent };
    };
    const options = [fill(stats)];
    for (const k of BASE_STATS) for (const down of [1, 2]) if (stats[k] - down >= Math.max(1, profile.minStats[k] ?? 0)) options.push(fill({ ...stats, [k]: stats[k] - down }));
    const ranked = options.filter((o, i) => i === 0 || this.w.score({ ...state, stats: o.stats }) >= floor).sort((a, b) => a.left - b.left);
    return { ...state, stats: ranked[0].stats };
  }

  /**
   * Food, potion, converter and arrow. The converter decides which arrow is best and the other way
   * round, so those two are tried in pairs; the rest one at a time. What adds nothing is left in the store.
   */
  tuneSupplies(state: State): State {
    const { w } = this;
    const offered = w.profile.supplies;
    if (!offered) return state;
    let best: State = { ...state, supplies: w.suppliesOf(state) };
    let score = w.score(best);
    const attempt = (change: Partial<Supplies>, ammo = best.pieces.ammo, cheaper = false) => {
      const next: State = { ...best, supplies: { ...best.supplies!, ...change }, pieces: ammo ? { ...best.pieces, ammo } : best.pieces };
      const v = w.score(next);
      if (v > score || (cheaper && v >= score)) [best, score] = [next, v];
    };
    for (const id of offered.consumables ?? []) {
      const { consumables } = best.supplies!;
      const isOn = consumables.includes(id);
      attempt({ consumables: isOn ? consumables.filter((c) => c !== id) : [...consumables, id] }, undefined, isOn);
    }
    // A potion that gives one resistance and takes another opens a door to the attacker who changes converter:
    // only the right set of them closes every one, so they are tried by sets.
    const traded = w.profile.attackers ? (offered.consumables ?? []).filter((id) => Object.entries(ds.items[id]?.script ?? {}).some(([key, value]) => key.startsWith('subele_') && Number(value) < 0)) : [];
    for (let set = 1; set < 2 ** traded.length; set += 1) {
      attempt({ consumables: [...best.supplies!.consumables.filter((id) => !traded.includes(id)), ...traded.filter((_, i) => set & (1 << i))] });
    }
    if (offered.aspdPotions) attempt({ aspdPotion: undefined }, undefined, true);
    for (const aspdPotion of offered.aspdPotions ?? []) attempt({ aspdPotion });
    if (offered.endows) {
      attempt({ propertyAtk: undefined }, undefined, true);
      const arrows = w.slots.includes('ammo') && best.pieces.ammo ? w.ammoFor(best).map((id): Piece => ({ id })) : [undefined];
      // With none the arrow counts for its own property, so every arrow is tried again without a converter.
      for (const propertyAtk of [undefined, ...offered.endows]) for (const ammo of arrows) attempt({ propertyAtk }, ammo);
    }
    return best;
  }

  /** Local search until a whole pass over the slots, the sets and the stats gains nothing. */
  improve(state: State, opts: { full: boolean; keep?: Set<number>; hold?: string[]; passes?: number }): State {
    let best = state;
    for (let pass = 0; pass < (opts.passes ?? 6); pass += 1) {
      const before = this.w.score(best);
      const full = opts.full && pass === 0;
      // Ranked once per pass: the ranking only decides what polish() gets to try for real.
      this.prepare(best, full);
      for (const slot of this.shuffle(this.w.slots)) {
        if (Date.now() > this.deadline) return this.tuneStats(best);
        if (opts.hold?.includes(slot)) best = this.polish(best, slot, opts.keep);
        else best = this.scan(best, slot, { full, top: full ? 5 : 2, keep: opts.keep });
      }
      if (!opts.hold) best = this.tradeDear(this.scanCombos(best, full));
      best = this.tuneStats(this.tuneSupplies(best));
      if (this.w.score(best) <= before * 1.0005) break;
    }
    return best;
  }

  /**
   * The store asks 10.000.000 for a few cards, half the budget each. One takes the place of another
   * only when both change at once, which no single move does: try each with every other one out.
   */
  private tradeDear(state: State): State {
    const { w } = this;
    if (!w.profile.ros) return state;
    const priceOf = (id: number | undefined) => ds.ros().catalog.priceOf(id) ?? 0;
    const dear = (id: number | undefined) => priceOf(id) >= w.zeny / 10;
    let best = state;
    for (const slot of w.slots) {
      for (const card of this.cardList(slot).filter(dear)) {
        const sockets = best.pieces[slot] ? w.offer(slot, best.pieces[slot].id).cards : 0;
        if (!sockets || best.pieces[slot].cards?.includes(card)) continue;
        const changed: string[] = [slot];
        const pieces = Object.fromEntries(Object.entries(best.pieces).map(([key, piece]): [string, Piece] => {
          if (key === slot) return [key, { ...piece, cards: [card, ...(piece.cards ?? []).slice(1)] }];
          if (w.profile.locked.includes(key) || !piece.cards?.some(dear)) return [key, piece];
          changed.push(key);
          return [key, { ...piece, cards: piece.cards.map((id) => (dear(id) ? 0 : id)) }];
        }));
        let next: State = { ...best, pieces };
        for (const key of changed) next = this.polish(next, key, new Set([card]));
        if (w.score(next) > w.score(best)) best = next;
      }
    }
    return best;
  }

  /** A disturbed copy of the best build: the way out of a local optimum. */
  kick(best: State, elites: Elite[] = []): { state: State; how: string } {
    this.prepare(best);
    const others = elites.filter((e) => JSON.stringify(e.state.pieces) !== JSON.stringify(best.pieces));
    if (others.length && this.random() < 0.2) {
      let state = best;
      const from = this.pick(others).state.pieces;
      const taken = this.shuffle(this.w.slots.filter((s) => from[s] && JSON.stringify(from[s]) !== JSON.stringify(best.pieces[s]))).slice(0, 2 + Math.floor(this.random() * 6));
      for (const slot of taken) state = this.equip(state, slot, from[slot]);
      return { state, how: `crossed ${taken.join(', ')} with another start` };
    }
    // Shares follow what past runs gained per kind: single sets rarely paid, weapons and wide changes did.
    const roll = this.random();
    const slots = this.w.slots.filter((s) => (this.shortlist[s]?.length ?? 0) > 1);
    if (roll < 0.28 && this.shortlist.weapon?.length) {
      const id = this.pick(this.shortlist.weapon);
      const state = this.equip(best, 'weapon', this.draft('weapon', id));
      return { state: this.improve(state, { full: false, hold: ['weapon'], passes: 1 }), how: `weapon ${nameOf(id)}` };
    }
    if (roll < 0.4 && this.comboShort.length) {
      const set = this.pick(this.comboShort);
      const worn = this.wear(best, set.ids);
      if (worn) {
        const hold = Object.keys(worn.pieces).filter((s) => worn.pieces[s] !== best.pieces[s]);
        return { state: this.improve(worn, { full: false, hold, keep: new Set(set.ids), passes: 1 }), how: `set ${set.ids.map(nameOf).join(' + ')}` };
      }
    }
    if (roll < 0.7) {
      let state = best;
      for (const slot of this.shuffle(slots)) state = this.scan(state, slot, { full: false, top: 1, noise: 0.06 });
      return { state, how: 'noisy pass over every slot' };
    }
    let state = best;
    const hit = this.shuffle(slots).slice(0, 3 + Math.floor(this.random() * 5));
    for (const slot of hit) state = this.equip(state, slot, this.draft(slot, this.pick(this.shortlist[slot])));
    return { state, how: `replaced ${hit.join(', ')}` };
  }

  starter(): State {
    const magic = this.w.char.atkSkills.find((a: any) => a.value === this.w.atkSkill || a.levelList?.some((l: any) => l.value === this.w.atkSkill))?.isMatk;
    const stats: Record<string, number> = this.w.profile.attackers ? { vit: 120, agi: 60 } : magic ? { int: 120, dex: 120, spl: 90, con: 30 } : { str: 100, dex: 110, luk: 60, pow: 90, con: 30 };
    if (!this.w.budget.trait) for (const k of TRAITS) stats[k] = 0;
    for (const k of [...BASE_STATS, ...TRAITS]) stats[k] ??= BASE_STATS.includes(k) ? 1 : 0;
    // A weapon first: a skill that needs one deals nothing until it is there, and every
    // other slot would then score zero and be picked blind.
    // Everything on offer to begin with, so no piece is judged without it; tuneSupplies drops what does nothing.
    const { consumables, propertyAtk, aspdPotion } = this.w.suppliesOf({ pieces: {}, stats });
    const offered = this.w.profile.supplies;
    const bare: State = offered ? { pieces: {}, stats, supplies: { consumables: offered.consumables ?? consumables, propertyAtk, aspdPotion: aspdPotion ?? offered.aspdPotions?.at(-1) } } : { pieces: {}, stats };
    let state = bare;
    this.prepare(state);
    let top = 0;
    for (const id of this.w.candidates.weapon ?? []) {
      const s = this.equip(bare, 'weapon', { id, refine: this.w.offer('weapon', id).refine });
      const v = this.w.score(s);
      if (v > top) [top, state] = [v, s];
    }
    return state;
  }
}

// ─── Legality ─────────────────────────────────────────────────────────────────

/** Everything about a build the game would refuse. Empty means it can be worn. */
function violations(w: World, state: State): string[] {
  const out: string[] = [];
  const used = BASE_STATS.reduce((n, k) => n + COST[Math.max(1, state.stats[k] ?? 1)], 0);
  const traits = TRAITS.reduce((n, k) => n + (state.stats[k] ?? 0), 0);
  if (used > w.budget.base) out.push(`stat points ${used}/${w.budget.base}`);
  if (traits > w.budget.trait) out.push(`trait points ${traits}/${w.budget.trait}`);
  for (const k of BASE_STATS) if ((state.stats[k] ?? 1) > 130) out.push(`${k} above 130`);
  for (const k of TRAITS) if ((state.stats[k] ?? 0) > 100) out.push(`${k} above 100`);
  const cost = w.cost(state);
  if (w.profile.ros && cost > w.zeny) out.push(`costs ${full(cost)} z of ${full(w.zeny)}`);
  if (w.profile.ros && state.pieces.ammo && !w.ammoFor(state).includes(state.pieces.ammo.id)) out.push(`${nameOf(state.pieces.ammo.id)} does not go with this weapon`);
  const { weapon, shield } = state.pieces;
  if (weapon && shield && !itemAllowsShield(ds.items[weapon.id])) out.push('shield with a two-handed weapon');
  for (const family of [HEAD, COSTUMES]) {
    for (const slot of family) {
      const item = state.pieces[slot] && ds.items[state.pieces[slot].id];
      if (!item) continue;
      for (const s of getHeadGearSlots(item as any) as string[]) if (s !== slot && state.pieces[s]) out.push(`${item.name} also covers ${s}`);
    }
  }
  for (const [slot, p] of Object.entries(state.pieces)) {
    const at = `${slot} ${nameOf(p.id)}`;
    if (!w.candidates[slot]?.includes(p.id)) out.push(`${at}: not wearable here (class, level, LATAM presence or deny list)`);
    const offer = w.offer(slot, p.id);
    // What the player already owns is a fact, whatever the caps and tables say.
    const own = w.profile.pin?.[slot];
    if ((p.refine ?? 0) > offer.refine && own?.refine !== p.refine) out.push(`${at}: refine ${p.refine} above ${offer.refine}`);
    if (GRADE_ORDER.indexOf(p.grade ?? '') > GRADE_ORDER.indexOf(offer.grade) && own?.grade !== p.grade) out.push(`${at}: grade ${p.grade} above "${offer.grade}"`);
    const cards = (p.cards ?? []).filter(Boolean);
    if (cards.length > offer.cards) out.push(`${at}: ${cards.length} cards in ${offer.cards} sockets`);
    for (const c of cards) if (!w.cards[CARD_TAG[slot]]?.includes(c)) out.push(`${at}: card ${nameOf(c)} does not fit`);
    (p.enchants ?? []).forEach((e, i) => e && own?.enchants?.[i] !== e && !offer.enchants[i]?.includes(e) && out.push(`${at}: enchant ${nameOf(e)} not offered at position ${i}`));
    for (const i of w.excess(slot, p.id, p.enchants ?? [])) out.push(`${at}: enchant ${nameOf(p.enchants![i]!)} is over what enchant-limits.json allows`);
    if (slot === 'accRight' && state.pieces.accLeft?.id === p.id && hasSetClause(p.id)) out.push(`${at}: worn twice, its set bonus would count twice`);
    const options = (p.options ?? []).filter(Boolean);
    const owned = own?.options ?? [];
    if (options.length && !(p.options ?? []).every((o, i) => !o || owned[i] === o)) {
      const fits = offer.pools.some((pool) =>
        options.length <= Math.min(pool.slots.length, offer.optionSlots) &&
        (p.options ?? []).every((o, i) => {
          if (!o || owned[i] === o) return true;
          const [key, value] = o.split(':');
          return !!pool.slots[i]?.some((e) => {
            const [, k, , max] = e.match(/^(.+):(\d+)~(\d+)$/)!;
            return k === key && Number(value) <= Number(max);
          });
        }));
      if (!fits) out.push(`${at}: rolls ${options.join(', ')} are in no pool of ba-pools.json`);
    }
  }
  return out;
}

/** Rolls the player has that no table here explains: their word against the table, so it is said out loud. */
const oddRolls = (w: World, state: State): string[] =>
  Object.entries(w.profile.pin ?? {}).flatMap(([slot, pin]) => {
    const p = state.pieces[slot];
    const owned = pin.options?.filter(Boolean) ?? [];
    if (!p || !owned.length) return [];
    const bare = new World({ ...w.profile, pin: undefined }, w.atkSkill);
    const alone = { ...state, pieces: { [slot]: { id: p.id, options: pin.options as string[] } } };
    return violations(bare, alone).filter((v) => v.includes('rolls'));
  });

/** Worn pieces that could roll bonuses but whose table is not in ba-pools.json yet. */
const unknownPools = (w: World, state: State): string[] =>
  Object.entries(w.profile.ros ? {} : state.pieces).flatMap(([slot, p]) => {
    const named = poolFile.missing.filter((m) => m.items.includes(p.id)).map((m) => m.combiner);
    if (w.offer(slot, p.id).pools.length) return [];
    return named.length ? [`${slot} ${nameOf(p.id)}: ${named.join(', ')}`] : slot !== 'weapon' && w.offer(slot, p.id).optionSlots ? [`${slot} ${nameOf(p.id)}`] : [];
  });

// ─── Diagnosis ────────────────────────────────────────────────────────────────

/**
 * What +10 of each modifier is worth right now. Buckets multiply each other and add up
 * inside, so +10 on a bucket already at B gains 10/(100+B): the last column is that B, and
 * the lowest reachable one is where the next bonus belongs.
 */
function marginals(w: World, state: State) {
  const m = w.target.player ? { stats: { scaleName: 'medium', raceName: 'player_human', elementName: w.target.player.armorElement ?? 'neutral', class: 0 } } as any : w.target.monster;
  const pick = (v: unknown, map: Record<string, string>) => map[String(v ?? '').toLowerCase()] ?? String(v ?? '').toLowerCase();
  const size = pick(m.stats?.scaleName ?? m.data?.scaleName, { small: 's', medium: 'm', large: 'l' });
  const race = pick(m.stats?.raceName ?? m.data?.raceName, { 'demi-human': 'demihuman' });
  const element = String(m.stats?.elementName ?? m.data?.elementName ?? '').toLowerCase().split(' ')[0];
  const cls = String(m.stats?.class ?? 0) === '1' ? 'boss' : 'normal';
  const skill: any = w.char.atkSkills.find((a: any) => a.value === w.atkSkill || a.levelList?.some((l: any) => l.value === w.atkSkill));
  const own = String(skill?.element ?? '').toLowerCase();
  const keys = skill?.isMatk
    ? ['matkPercent', 'sMatk', `m_size_${size}`, `m_race_${race}`, `m_element_${element}`, `m_class_${cls}`, 'm_my_element_all', ...(own ? [`m_my_element_${own}`] : []), 'matk', `m_pene_race_${race}`, `m_pene_class_${cls}`, 'pene_mres']
    : ['atkPercent', 'pAtk', `p_size_${size}`, `p_race_${race}`, `p_element_${element}`, `p_class_${cls}`, 'melee', 'range', 'criDmg', 'cri', 'cRate', 'atk', `p_pene_race_${race}`, `p_pene_class_${cls}`, 'pene_res'];
  const id = skill?.name && (SKILL_ID_BY_NAME as Record<string, number>)[skill.name];
  const all = [...keys, ...(id ? [String(id)] : []), 'vct', 'fctPercent', 'acd', 'aspdPercent', ...BASE_STATS, ...(w.profile.ros ? [] : TRAITS)].filter((key) => !w.profile.ros || !['pAtk', 'sMatk', 'cRate', 'pene_res', 'pene_mres'].includes(key));
  const base = w.measure(state);
  return (w.profile.attackers ? defenceKeys(w, state) : all).map((key) => {
    const now = w.measure(state, [`${key}:10`]);
    const [dmg, dps] = [now.damage / base.damage - 1, now.dps / base.dps - 1];
    return { key, damagePct: +(dmg * 100).toFixed(2), dpsPct: +(dps * 100).toFixed(2), bucket: dmg > 0.0005 ? Math.round(10 / dmg - 100) : null };
  }).sort((a, b) => b.dpsPct - a.dpsPct);
}

/** The bonuses that keep a build alive against the attacks it was measured on. */
function defenceKeys(w: World, state: State): string[] {
  const defender = w.defender(state);
  const { dmg } = w.strikes(defender)[0];
  const element = String(dmg.skillPropertyAtk || 'neutral').toLowerCase();
  return ['hp', 'hpPercent', 'def', 'defPercent', 'softDef', 'mdef', 'softMdef', 'flee', 'subrace_player_human', 'subele_all', `subele_${element}`, 'subsize_all', 'subsize_m', 'subclass_normal', 'dmg_taken_range', 'dmg_taken_physical', 'dmg_taken_magical', 'dmg_taken_all', ...BASE_STATS];
}

/** Cost of taking each piece, card, enchant and roll off: what the build actually leans on. */
function contributions(w: World, state: State) {
  const without: { what: string; state: State }[] = [];
  const lose = (what: string, s: State) => without.push({ what, state: s });
  const edit = (slot: string, p: Piece | undefined): State => {
    const pieces = { ...state.pieces };
    if (p) pieces[slot] = p;
    else delete pieces[slot];
    return { ...state, pieces };
  };
  for (const [slot, p] of Object.entries(state.pieces)) {
    lose(`${slot}: ${nameOf(p.id)} (whole piece)`, edit(slot, undefined));
    p.cards?.forEach((c, i) => c && lose(`${slot} card ${nameOf(c)}`, edit(slot, { ...p, cards: p.cards!.map((x, j) => (j === i ? 0 : x)) })));
    p.enchants?.forEach((e, i) => e && lose(`${slot} enchant ${nameOf(e)}`, edit(slot, { ...p, enchants: p.enchants!.map((x, j) => (j === i ? null : x)) })));
    p.options?.forEach((o, i) => o && lose(`${slot} roll ${o}`, edit(slot, { ...p, options: p.options!.map((x, j) => (j === i ? '' : x)) })));
  }
  w.learnAll(without.map((row) => row.state));
  const base = w.score(state);
  return without.map((row) => ({ what: row.what, lossPct: +((1 - w.score(row.state) / base) * 100).toFixed(2) })).sort((a, b) => b.lossPct - a.lossPct);
}

/** One thing a player does to their build; two moves at the same place exclude each other. */
type Move = { at: string; what: string; apply: (state: State) => State | undefined };

const full = (v: number) => Math.round(v).toLocaleString('pt-BR');
/** What a craft's score is measured in: a percentage, or items out of one preparation. */
const craftUnit = (w: World) => {
  const skill = CRAFTING_SKILLS.find((entry) => entry.key === w.profile.craft?.skill);
  return skill && isYieldSkill(skill) ? ' per batch' : '% to succeed';
};
/** A score as the reader should see it: DPS, a craft, or how far along a goal is. */
const shown = (w: World, dps: number) => (w.profile.craft ? `${dps.toFixed(2)}${craftUnit(w)}`
  : w.profile.attackers ? `${dps.toFixed(2)} s to die` : w.profile.goal ? `${dps.toFixed(1)}% of the goal` : full(dps));

const describe = (state: State): string =>
  [
    `stats ${[...BASE_STATS, ...TRAITS].map((k) => `${k.toUpperCase()} ${state.stats[k] ?? 0}`).join(' ')}`,
    ...Object.entries(state.pieces).map(([slot, p]) => {
      const extra = [
        p.cards?.filter(Boolean).length ? `cards: ${p.cards.filter(Boolean).map(nameOf).join(' / ')}` : '',
        p.enchants?.some(Boolean) ? `enchants: ${p.enchants.filter(Boolean).map(nameOf).join(' / ')}` : '',
        p.options?.filter(Boolean).length ? `BA: ${p.options.filter(Boolean).join(' / ')}` : '',
      ].filter(Boolean);
      return `${slot}: ${p.refine ? `+${p.refine} ` : ''}${p.grade ? `[${p.grade}] ` : ''}${nameOf(p.id)} (${p.id})${extra.length ? ` — ${extra.join('; ')}` : ''}`;
    }),
    ...(state.supplies ? [`supplies: ${[...state.supplies.consumables.map(nameOf), nameOf(state.supplies.aspdPotion), state.supplies.propertyAtk ? `endow ${state.supplies.propertyAtk}` : '—'].filter((x) => x !== '—').join(', ') || 'none'}`] : []),
  ].join('\n');

// ─── Seeds and files ──────────────────────────────────────────────────────────

/** A build someone else wrote — a share link, or the connector's `build` object — as a State. */
function importBuild(w: World, input: any): State {
  if (input.pieces) return { ...input, stats: { ...input.stats } };
  const { model } = resolveBuild({ ...input, class: w.profile.class, ...(w.profile.ros ? { ros: true, skillTree: w.profile.skillTree } : { ros: false, jobLevel: w.profile.jobLevel, level: w.profile.level }) } as any, ds);
  const m: any = model;
  const state: State = { pieces: {}, stats: {} };
  if (w.profile.supplies) state.supplies = { consumables: (m.consumables ?? []).filter(Boolean), propertyAtk: m.propertyAtk || undefined, aspdPotion: m.aspdPotion || undefined };
  for (const k of [...BASE_STATS, ...TRAITS]) state.stats[k] = m[k] ?? 0;
  for (const slot of [...DEFAULT_SLOTS, 'leftWeapon', 'ammo']) {
    const id = m[slot];
    if (!id || !ds.items[id]) continue;
    const d = DESCRIPTOR.get(slot);
    const piece: Piece = { id };
    if (d) {
      if (d.refine !== 'none' && m[`${slot}Refine`]) piece.refine = m[`${slot}Refine`];
      if (m[`${slot}Grade`]) piece.grade = m[`${slot}Grade`];
      if (d.cardFields.some((f) => m[f])) piece.cards = d.cardFields.map((f) => m[f] ?? 0);
      if (d.enchantFields.some((f) => f && m[f])) piece.enchants = d.enchantFields.map((f) => (f && m[f]) || null);
      const options = d.optionIndexes.map((n) => m.rawOptionTxts[n] ?? '');
      if (options.some(Boolean)) piece.options = options;
    }
    state.pieces[slot] = piece;
  }
  return state;
}

/** Bring an imported build inside the profile: drop what cannot be worn, cap the rest. */
function legalize(w: World, s: Search, input: State): State {
  let state: State = { ...input, stats: { ...input.stats }, pieces: {}, supplies: w.profile.supplies && w.suppliesOf(input) };
  for (const [slot, p] of Object.entries(input.pieces)) {
    if (!w.candidates[slot]?.includes(p.id)) {
      print(`  seed: dropped ${slot} ${nameOf(p.id)} (not wearable under this profile)`);
      continue;
    }
    const offer = w.offer(slot, p.id);
    const piece: Piece = { id: p.id };
    if (offer.refine) piece.refine = offer.refine;
    if (offer.grade) piece.grade = offer.grade;
    if (offer.cards) piece.cards = (p.cards ?? []).slice(0, offer.cards).filter((c) => w.cards[CARD_TAG[slot]].includes(c));
    if (p.enchants) piece.enchants = offer.enchants.map((l, i) => (p.enchants![i] && l.includes(p.enchants![i]!) ? p.enchants![i] : null));
    if (piece.enchants) for (const i of w.excess(slot, p.id, piece.enchants)) piece.enchants[i] = null;
    if (p.options) {
      const trial = { ...state, pieces: { [slot]: { ...piece, options: p.options } } };
      if (!violations(w, trial).some((v) => v.includes('rolls'))) piece.options = p.options;
    }
    state = s.equip(state, slot, piece);
  }
  return s.tuneStats(s.tuneSupplies(state));
}

const slug = (s: string) => s.replace(/==/g, '-lv').replace(/[^\p{L}\p{N}-]+/gu, '_').replace(/^_+|_+$/g, '');
const readJson = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
const args = process.argv.slice(2);
const command = args[0];
const flag = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1];
};
const has = (name: string) => args.includes(`--${name}`);

function loadProfile(file: string): Profile {
  const raw = readJson(file);
  const info = ds.classes.list().find((c: any) => c.id === raw.class) as any;
  if (!info) fail(`Class ${raw.class} is not on LATAM`);
  if (raw.attackers && !raw.ros) fail('"attackers" needs "ros": true');
  if (raw.ros && !isRosClass(raw.class)) fail(`Class ${raw.class} does not play RO Stars`);
  const profile = { ...DEFAULT_PROFILE, level: info.maxLevel, jobLevel: info.maxJobLevel, ...raw, ...(raw.ros ? { level: ROS_LEVEL, jobLevel: ROS_JOB_LEVEL } : {}), skills: { ...DEFAULT_PROFILE.skills, ...raw.skills } } as Profile;
  const char = ds.classes.newInstance(profile.class).setRosMode(!!profile.ros);
  // applySkillMaps drops a misspelt name without a word; the search would then run unbuffed.
  for (const [kind, defs] of [['active', char.activeSkills], ['passive', char.passiveSkills]] as const) {
    for (const [name, lv] of Object.entries(profile.skills[kind])) {
      const def: any = (defs as any[]).find((d) => d.name === name);
      if (!def?.dropdown.some((o: any) => o.value === lv)) fail(`profile.skills.${kind}: "${name}" level ${lv} does not exist`);
    }
  }
  if (profile.ros) {
    const tree = ds.ros().treeOf(profile.class)!;
    if (profile.skillTree) profile.skillTree = grownTree(tree, profile.skillTree);
    const access = new RosSkillAccess(profile.class, profile.skillTree ?? {}, tree);
    if (!profile.atkSkills.length) profile.atkSkills = rosCastableSkills(char, access).map((a) => a.value).slice(0, profile.attackers ? 1 : undefined);
    if (!profile.atkSkills.length) fail('profile.skillTree: no attack skill is learned, so there is nothing to measure');
    const { catalog } = ds.ros();
    const sold = (id: number) => catalog.sells(id, profile.class);
    profile.supplies ??= {
      ...(raw.consumables ? {} : { consumables: Object.values(ds.ros().items).filter((i: any) => sold(i.id) && doesSomething(i)).map((i: any) => i.id) }),
      ...(raw.propertyAtk !== undefined ? {} : { endows: Object.keys(ROS_CONVERTER_IDS) }),
      ...(raw.aspdPotion !== undefined ? {} : { aspdPotions: aspdPotionsFor(char.className).map((p) => p.value).filter(sold) }),
    };
    // The gate lowers a buff the tree does not reach without stopping, and the search would run without it.
    const { model } = resolveBuild({ class: profile.class, ros: true, skillTree: profile.skillTree, skills: profile.skills } as any, ds);
    for (const [name, lv] of Object.entries(profile.skills.active)) if ((model as any).activeSkillMap[name] !== lv) fail(`profile.skills.active: "${name}" ${lv} is not in the skill tree`);
    return profile;
  }
  if (!profile.atkSkills.length) profile.atkSkills = char.atkSkills.filter((a: any) => !/^_Preview/.test(a.name)).map((a: any) => a.value);
  return profile;
}

/** Food or drink the calculator counts. The big HP potion has no script: the HP step looks for it by id. */
const doesSomething = (item: any): boolean =>
  (item.itemTypeId === ItemTypeId.CONSUMABLE || item.itemTypeId === CUSTOM_CONSUMABLE_TYPE) && (Object.keys(item.script ?? {}).length > 0 || collectConsumables({ consumables: [item.id] } as any, ds.items as any).usedHpL);

/** The skills a profile asks for, with everything they stand on. Refuses what 177 points or the tabs do not allow. */
function grownTree(tree: RosClassTree, asked: Record<string, number>): RosSkillLevels {
  const all = [...tree.byId.values()];
  const wanted = Object.entries(asked).map(([key, level]) => {
    const skill = tree.byId.get(Number(key)) ?? all.find((s) => s.label.toLowerCase() === key.toLowerCase());
    if (!skill) return fail(`profile.skillTree: "${key}" is not in this class's tree. List it with: skills --class <id> --ros`);
    if (level > skill.maxLevel) fail(`profile.skillTree: ${skill.label} goes to ${skill.maxLevel}`);
    return { skill, level };
  }).filter(({ skill }) => !isRosFreeSkill(skill)).sort((a, b) => a.skill.tab - b.skill.tab);
  let levels: RosSkillLevels = {};
  // A later skill can bring the points an earlier one's tab was waiting for.
  for (let waiting = wanted; waiting.length; ) {
    const refused: string[] = [];
    const left = waiting.filter(({ skill, level }) => {
      if ((levels[skill.id] ?? 0) >= level) return false;
      const change = raiseRosSkill(tree, levels, skill.id, level) as any;
      if (change.ok) levels = change.levels;
      else refused.push(`${skill.label} ${level}, over ${spentText(tree, levels)}: ${change.reason === 'gate' ? `${change.missing} more points needed in the tabs before it` : `${change.missing} points over the total`}`);
      return !change.ok;
    });
    if (left.length === waiting.length) fail(`profile.skillTree cannot be learned:\n  ${refused.join('\n  ')}`);
    waiting = left;
  }
  return levels;
}

/** Points spent by tab, and what each closed tab still waits for. */
function spentText(tree: RosClassTree, levels: RosSkillLevels): string {
  const { tabs, total } = rosSpentPoints(tree, levels);
  const closed = [1, 2].filter((tab) => rosPointsToOpen(tree, levels, tab) > 0).map((tab) => `tab ${tab + 1} opens with ${rosPointsToOpen(tree, levels, tab)} more`);
  return `${tabs.join(' + ')} = ${total}/${ROS_TOTAL_POINTS} points${closed.length ? ` (${closed.join(', ')})` : ''}`;
}

/** The build, or a line saying what is wrong with it in place of a stack trace. */
function resolved(input: any, explain: (message: string) => string): ResolvedBuild {
  try {
    return resolveBuild(input, ds);
  } catch (error) {
    return fail(explain((error as Error).message));
  }
}

/** Why the class, the store's rules or the tree do not let this attack be cast, and what they do allow. */
function whyNotCast(profile: Profile, atkSkill: string): string {
  const [name, level] = atkSkill.split('==');
  const char = ds.classes.newInstance(profile.class).setRosMode(!!profile.ros);
  const skill: any = char.atkSkills.find((a: any) => a.name === name || a.value.split('==')[0] === name);
  if (!skill) return `"${atkSkill}" is not an attack skill of this class. It has: ${char.atkSkills.map((a: any) => a.value).join(', ')}`;
  if (profile.ros) {
    const tree = ds.ros().treeOf(profile.class)!;
    const learned = new RosSkillAccess(profile.class, profile.skillTree ?? {}, tree).castableLevel(skill.name);
    const label = tree.byId.get(SKILL_ID_BY_NAME[skill.name])?.label ?? skill.label;
    if (!learned) return `"${atkSkill}": ${label} is not in the profile's skillTree, or cannot be used in RO Stars`;
    if (learned < Number(level)) return `"${atkSkill}": the profile's skillTree has ${label} at ${learned}. Raise it there, or ask for "${name}==${learned}"`;
  }
  return `"${atkSkill}" does not exist. Levels: ${(skill.levelList ?? [skill]).map((l: any) => l.value).join(', ')}`;
}

const dropped = new Set<string>();
/** Drops the bonus keys the profile does not want counted from the dataset itself, so every reading agrees. */
function dropIgnoredKeys(all: string[]) {
  const patterns = all.filter((p) => !dropped.has(p));
  if (!patterns.length) return;
  for (const p of patterns) dropped.add(p);
  const ignored = patterns.map((p) => new RegExp(p));
  const drop = (key: string) => ignored.some((r) => r.test(key));
  for (const item of Object.values(ds.items)) {
    const script = item?.script as Record<string, unknown> | undefined;
    if (script && Object.keys(script).some(drop)) item.script = Object.fromEntries(Object.entries(script).filter(([key]) => !drop(key))) as any;
  }
  for (const pool of poolFile.pools) pool.slots = pool.slots.map((rolls) => rolls.filter((roll) => !drop(roll.split(':')[0])));
}

const profileFile = () => flag('profile') ?? fail('--profile <file> is required');
const runsDir = () => flag('out') ?? `${profileFile().replace(/\.json$/, '')}-runs`;
const runFile = (atkSkill: string) => `${runsDir()}/${slug(atkSkill)}.json`;
function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/** `--skill`, or the only one the profile lists. */
function wantedSkill(): string {
  const listed = has('profile') ? loadProfile(profileFile()).atkSkills : [];
  return flag('skill') ?? (listed.length === 1 ? listed[0] : fail(`--skill "<Name==Lv>" is required${listed.length ? `: ${listed.join(', ')}` : ''}`));
}

function loadRun(): { run: Run; w: World } {
  const file = flag('run') ?? runFile(wantedSkill());
  if (!existsSync(file)) fail(`${file} does not exist yet: run optimize first`);
  const run = readJson(file) as Run;
  return { run, w: new World(has('profile') ? loadProfile(profileFile()) : run.profile, run.atkSkill) };
}

// ─── Commands ─────────────────────────────────────────────────────────────────

const commands: Record<string, () => void> = {
  /** Everything a profile has to name: attack skills, buffs, levels. */
  skills() {
    const id = Number(flag('class')) || ds.classes.list().find((c: any) => c.name.toLowerCase() === flag('class')?.toLowerCase())?.id;
    if (!id) fail(`--class <id or name>. Known: ${ds.classes.list().map((c: any) => `${c.id} ${c.name}`).join(', ')}`);
    const char = ds.classes.newInstance(id).setRosMode(has('ros'));
    print(`class ${id}`);
    if (has('ros')) {
      const tree = ds.ros().treeOf(id) ?? fail(`Class ${id} does not play RO Stars`);
      const needs = (requires: { id: number; level: number }[]) => requires.map((r) => `${tree.byId.get(r.id)?.label} ${r.level}`).join(', ');
      tree.tabs.forEach((skills, tab) => skills.forEach((s) => print(`tree ${tab + 1}  ${s.id} ${s.label} | max ${s.maxLevel}${isRosFreeSkill(s) ? ' | free' : ''}${s.blocked ? ' | cannot be used' : ''}${s.requires.length ? ` | needs ${needs(s.requires)}` : ''}`)));
    }
    for (const a of char.atkSkills as any[]) print(`attack  ${a.value} | ${a.label} | ${a.isMatk ? 'magic' : 'physical'}${a.levelList ? ` | levels ${a.levelList.map((l: any) => l.value).join(', ')}` : ''}`);
    for (const a of char.activeSkills as any[]) print(`active  ${a.name} | ${a.label} | ${a.dropdown.map((d: any) => d.value).join(',')}`);
    for (const a of char.passiveSkills as any[]) print(`passive ${a.name} | ${a.label} | ${a.dropdown.map((d: any) => d.value).join(',')}`);
  },

  /** Worth of every skill, buff and consumable a profile could switch on, against a run's best build. */
  toggles() {
    const { run, w } = loadRun();
    const base = w.measure(run.best).dps;
    const rows: [string, number][] = [];
    const test = (label: string, change: (p: Profile) => void) => {
      const p: Profile = JSON.parse(JSON.stringify(w.profile));
      change(p);
      rows.push([label, new World(p, run.atkSkill).measure(run.best).dps / base - 1]);
    };
    for (const kind of ['active', 'passive', 'buffs'] as const) {
      for (const name of Object.keys(w.profile.skills[kind])) test(`without ${kind} ${name}`, (p) => delete p.skills[kind][name]);
    }
    const supplies = w.suppliesOf(run.best);
    const without = (label: string, change: Partial<Supplies>) => rows.push([`without ${label}`, w.measure({ ...run.best, supplies: { ...supplies, ...change } }).dps / base - 1]);
    for (const id of supplies.consumables) without(nameOf(id), { consumables: supplies.consumables.filter((c) => c !== id) });
    if (supplies.aspdPotion) without(nameOf(supplies.aspdPotion), { aspdPotion: undefined });
    if (supplies.propertyAtk) without(`endow ${supplies.propertyAtk}`, { propertyAtk: undefined });
    for (const [label, gain] of rows.sort((a, b) => a[1] - b[1])) print(`${(gain * 100).toFixed(2).padStart(7)}%  ${label}`);
  },

  /** Run the search for one attack skill until `--patience` rounds pass without a real gain. */
  optimize() {
    const profile = loadProfile(profileFile());
    const atkSkill = wantedSkill();
    const patience = Number(flag('patience', '20'));
    const minGain = Number(flag('min-gain', '0.5')) / 100;
    const maxRounds = Number(flag('max-rounds', '400'));
    const starts = Number(flag('starts', '3'));
    const seedNumber = Number(flag('rng', '1'));
    const t0 = Date.now();
    // On the clock the run stops where it is and says so: a first look at many skills, not an answer.
    const deadline = t0 + Number(flag('max-seconds', 'Infinity')) * 1000;
    const w = new World(profile, atkSkill);
    const s = new Search(w, seedNumber);
    s.deadline = deadline;
    const file = runFile(atkSkill);
    mkdirSync(runsDir(), { recursive: true });
    const log = (text: string) => print(`[${Math.round((Date.now() - t0) / 1000)}s ${w.evals} evals] ${text}`);
    log(`${atkSkill}: ${w.slots.map((x) => `${x} ${w.candidates[x].length}`).join(', ')}; ${s.comboCount} sets`);

    const resumed = !has('fresh') && existsSync(file) ? (readJson(file) as Run) : undefined;
    let run: Run = resumed ?? { atkSkill, profile, best: { pieces: {}, stats: {} }, dps: 0, damage: 0, rounds: 0, stale: 0, anchor: 0, done: false, history: [] };
    const sameProfile = JSON.stringify(run.profile) === JSON.stringify(profile);
    run.profile = profile;
    const save = () => writeFileSync(file, JSON.stringify(run, null, 1));
    const round = (how: string, state: State) => {
      // An attacker answers a new defence with another arrow, which makes every earlier score too kind.
      if (profile.attackers && w.learnWorst(state)) {
        if (Object.keys(run.best.pieces).length) Object.assign(run, { dps: w.measure(run.best).dps, anchor: w.measure(run.best).dps });
        log('the attackers found a better attack on it: every build is measured against that one too');
      }
      const bad = violations(w, state);
      if (bad.length) return log(`discarded an illegal build (${how}): ${bad.join('; ')}`);
      const now = w.measure(state);
      if (w.score(state) > (Object.keys(run.best.pieces).length ? w.score(run.best) : 0)) Object.assign(run, { best: clone(state), dps: now.dps, damage: now.damage });
      const significant = run.dps > run.anchor * (1 + minGain);
      run.rounds += 1;
      run.stale = significant ? 0 : run.stale + 1;
      if (significant) run.anchor = run.dps;
      run.history.push({ round: run.rounds, how, dps: +now.dps.toFixed(profile.attackers || profile.goal ? 2 : 0), significant });
      save();
      log(`round ${run.rounds} (stale ${run.stale}/${patience}) ${how}: ${shown(w, now.dps)} | best ${shown(w, run.dps)}`);
    };

    if (resumed) {
      // The data, the pools or the caps may have moved since: re-measure, never trust the file.
      const before = run.dps;
      // Known before anything is tuned: points moved against one attack alone would lose to the rest.
      if (profile.attackers) for (const { state } of [{ state: run.best }, ...(run.elites ?? [])]) w.learnWorst(state);
      run.best = legalize(w, s, run.best);
      Object.assign(run, { dps: w.measure(run.best).dps, damage: w.measure(run.best).damage, done: false });
      // New caps, buffs or enchant limits move the number by themselves: that is not progress, and the
      // count restarts. Keeping the old anchor would call nothing below it a gain.
      if (!sameProfile || Math.abs(run.dps / before - 1) > 1e-9) Object.assign(run, { stale: 0, anchor: run.dps });
      round('resumed, full scan', s.improve(run.best, { full: true }));
      if (!sameProfile) run.elites = [];
    } else {
      // One start finds one hilltop, and past runs of the same search ended up to 19% apart. Each
      // of these walks alone for a while; the main walk then goes on from the best and borrows from the rest.
      run.elites = [];
      for (let n = 0; n < starts && Date.now() < deadline; n += 1) {
        const solo = n ? new Search(w, seedNumber + n * 101) : s;
        solo.deadline = deadline;
        let here = solo.improve(solo.starter(), { full: true });
        round(`start ${n + 1}, full scan`, here);
        for (let quiet = 0; starts > 1 && quiet < 4 && Date.now() < deadline; ) {
          const { state, how } = solo.kick(here);
          const next = solo.improve(state, { full: false });
          round(`start ${n + 1}, ${how}`, next);
          const gained = w.score(next) > w.score(here) * (1 + minGain);
          if (w.score(next) > w.score(here) && !violations(w, next).length) here = next;
          quiet = gained ? 0 : quiet + 1;
        }
        run.elites.push({ dps: w.measure(here).dps, state: clone(here) });
        if (solo !== s) for (const slot of Object.keys(solo.shortlist)) s.shortlist[slot] = [...new Set([...(s.shortlist[slot] ?? []), ...solo.shortlist[slot].slice(0, 8)])];
        run.stale = 0;
        save();
      }
      log(`starts ended at ${run.elites.map((e) => shown(w, e.dps)).join(' | ')}`);
    }

    for (const seed of (flag('seeds') ?? '').split(',').filter(Boolean)) {
      for (const [i, build] of [readJson(seed)].flat().entries()) {
        log(`seed ${build.label ?? `${seed}#${i + 1}`}`);
        // Keep the seed's own idea alive through one pass before the free search may undo it.
        const seeded = importBuild(w, build.build ?? build);
        if (profile.attackers) w.learnWorst(seeded);
        const start = legalize(w, s, seeded);
        const held = s.improve(start, { full: false, hold: Object.keys(start.pieces), passes: 1 });
        round(`seed ${build.label ?? i + 1}`, s.improve(held, { full: false }));
      }
    }

    // The walk may stand a little below the best: two sets that only pay together are
    // reached through a build that is worse than either end.
    let at = run.best;
    while (run.stale < patience && run.rounds < maxRounds && Date.now() < deadline) {
      if (run.stale > 0 && run.stale % 5 === 0) {
        at = s.improve(at, { full: true });
        round('full scan', at);
      } else {
        const { state, how } = s.kick(at, run.elites);
        const next = s.improve(state, { full: false });
        round(how, next);
        if (w.score(next) >= w.score(run.best) * 0.97) at = next;
      }
      if (run.stale === 0 || run.stale % 4 === 0 || w.score(at) < w.score(run.best) * 0.97) at = run.best;
    }
    run.done = run.stale >= patience;
    run.best = s.spendAll(run.best);
    Object.assign(run, { dps: w.measure(run.best).dps, damage: w.measure(run.best).damage });
    save();
    log(run.done ? `stopped: ${patience} rounds without +${minGain * 100}%` : `stopped: ${Date.now() < deadline ? '--max-rounds' : '--max-seconds'} reached, NOT converged`);
    print(describe(w.pin(run.best)));
  },

  /** Rank every candidate for one slot of a finished build. */
  slot() {
    const { run, w } = loadRun();
    const slot = flag('slot') ?? fail('--slot is required');
    const s = new Search(w, 1);
    const worn = run.best.pieces[slot]?.id;
    const fitted = () => {
      s.prepare(run.best, true);
      return w.wearable(run.best, slot).map((id) => ({ id, next: s.polish(id === worn ? run.best : s.equip(run.best, slot, s.draft(slot, id)), slot) }));
    };
    // An attack that only one of them lets in changes the best cards of every piece, so they are all fitted
    // again. Most of those attacks show before the fitting, on the pieces as drafted, which costs far less.
    s.prepare(run.best, true);
    w.learnAll(w.wearable(run.best, slot).map((id) => s.equip(run.best, slot, s.draft(slot, id))));
    let found = fitted();
    while (w.learnAll(found.map(({ next }) => next))) found = fitted();
    const base = w.measure(run.best).dps;
    const rows = found.map((row) => ({ ...row, dps: w.measure(row.next).dps })).sort((a, b) => b.dps - a.dps);
    for (const r of rows.slice(0, Number(flag('top', '15')))) {
      print(`${((r.dps / base - 1) * 100).toFixed(2).padStart(7)}%  ${describe({ stats: {}, pieces: { [slot]: r.next.pieces[slot] } }).split('\n')[1] ?? nameOf(r.id)}`);
    }
  },

  /** Where the damage comes from and which modifier is the emptiest. */
  diagnose() {
    const { run, w } = loadRun();
    const m = w.measure(run.best);
    print(w.profile.goal || w.profile.attackers ? `${w.profile.attackers ? 'Survival' : run.atkSkill}: ${shown(w, m.dps)}\n` : `${run.atkSkill}: ${Math.round(m.dps)} DPS, ${Math.round(m.damage)} damage, ${(m.dps / m.damage).toFixed(3)} uses/s\n`);
    print(w.profile.attackers ? '+10 of               HP%  time%' : '+10 of         damage%   dps%   implied bucket');
    for (const r of marginals(w, run.best)) if (r.dpsPct || r.damagePct) print(`${r.key.padEnd(22)} ${String(r.damagePct).padStart(6)} ${String(r.dpsPct).padStart(6)}   ${w.profile.attackers ? '' : r.bucket ?? '-'}`);
    print(`\n${w.profile.attackers ? 'Time' : 'DPS'} lost without`);
    for (const r of contributions(w, run.best)) print(`${String(r.lossPct).padStart(7)}%  ${r.what}`);
  },

  /** Print a build, its link and the connector input; refuse it if the game would. */
  check() {
    const { run, w } = loadRun();
    const m = w.measure(run.best);
    const rb = resolveBuild(w.mcpInput(run.best).build as any, ds);
    print(describe(w.pin(run.best)));
    print(w.profile.goal || w.profile.attackers ? `\n${shown(w, m.dps)}` : `\nDPS ${Math.round(m.dps)} | damage per use ${Math.round(m.damage)}${hasUnconfirmedRate(rb) ? ' | the rate is a guess (VelAtq alone), the DPS a ceiling' : ''}`);
    printBreakpoints(w, run.best);
    if (w.profile.attackers) printSurvival(w, run.best);
    else printDuels(w, run.best);
    printUptime(w, run.best, rb);
    print(`${run.rounds} rounds, ${run.done ? 'converged' : 'NOT converged'}`);
    if (run.elites && run.elites.length > 1) print(`separate starts ended at ${run.elites.map((e) => shown(w, e.dps)).join(' | ')}: the wider apart, the likelier something better is still out there`);
    if (w.profile.goal) for (const r of w.goalRows(run.best)) print(`  ${r.name}: ${r.castsNeeded} casts (wanted ${r.casts}), ${(r.ratio * 100).toFixed(1)}%, critical ${r.critRate}%, accuracy ${r.accuracy}%${r.blockChance ? `, blocked ${r.blockChance}% of the time, so never certain` : ''}`);
    const bad = violations(w, w.pin(run.best));
    const { statPoints, traitPoints } = pointBudget(rb);
    print(`points left: ${statPoints.left} stat, ${traitPoints?.left ?? 0} trait`);
    if (w.profile.ros) printRos(rb);
    // The connector's own opinion, from the app's tables: a second reader of the same build.
    const doubts = [...rb.warnings, ...buildProblems(rb, ds), ...numberNotes(rb)];
    if (doubts.length) print(`connector would warn: ${doubts.join(' | ')}`);
    for (const odd of oddRolls(w, run.best)) print(`owned roll outside the tables, kept as it is: ${odd}`);
    print('\nWith less than assumed');
    const soft = lowerRefines(w, run.best);
    print(`  refines 2 lower: ${shown(w, soft)} (${((soft / m.dps - 1) * 100).toFixed(1)}%)`);
    if (!w.profile.ros) for (const [label, change] of [['average rolls', { baQuality: 0.5 }], ['no grade', { gradeCap: '' }], ['job level 10 lower', { jobLevel: Math.max(1, w.profile.jobLevel - 10) }]] as [string, Partial<Profile>][]) {
      const lw = new World({ ...w.profile, ...change }, run.atkSkill);
      const v = lw.measure(legalizeCaps(lw, run.best)).dps;
      print(`  ${label}: ${shown(w, v)} (${((v / m.dps - 1) * 100).toFixed(1)}%)`);
    }
    const mvp = [...new Set(Object.values(run.best.pieces).flatMap((p) => p.cards ?? []))].filter((c) => ds.itemIndex.get(c)?.mvpCard);
    if (mvp.length) print(`\nMVP cards worn: ${mvp.map((c) => nameOf(c)).join(', ')}`);
    const lean = contributions(w, run.best).filter((r) => r.lossPct >= 3 && !/\broll\b/.test(r.what)).slice(0, 12);
    if (!w.profile.ros) print(`\nConfirm on bROWiki that LATAM hands these out, the build leans on them:\n${lean.map((r) => `  ${r.lossPct}%  ${r.what}`).join('\n')}\n`);
    print(bad.length ? `ILLEGAL: ${bad.join('; ')}` : 'legal');
    const open = unknownPools(w, run.best);
    if (open.length) print(`no roll table (left empty): ${open.join(' | ')}`);
    if (w.rivals.length > 1) print(`\none link per opponent:\n${w.rivals.map((rival, i) => `${named(w.rivals, i)}: ${w.share(run.best, rival.preset)}`).join('\n')}`);
    else print(`\n${w.share(run.best)}`);
    if (w.profile.attackers) print(`\nthe worst attacker aimed at this build, where the site shows how long it lasts:\n${w.shareOfWorst(run.best)}`);
    print(`\n${JSON.stringify(w.mcpInput(run.best))}`);
    if (bad.length) process.exitCode = 1;
  },

  /** Items this profile could wear whose random bonuses nobody has written down yet. */
  pools() {
    const w = new World(loadProfile(profileFile()), loadProfile(profileFile()).atkSkills[0]);
    for (const m of poolFile.missing) {
      const ids = m.items.filter((id) => w.slots.some((s) => w.candidates[s].includes(id)) && !poolsByItem.has(id));
      if (ids.length) print(`${m.combiner}: ${ids.map((id) => `${nameOf(id)} (${id})`).join(', ')}`);
    }
  },

  /** A player's link as a profile to work from: `--fill` keeps what they wear and leaves only the gaps open. */
  import() {
    const share = parseShare(flag('from') ?? fail('--from <share link> is required'));
    const out = flag('out') ?? fail('--out <profile.json> is required');
    const rb = resolveBuild({ preset: share.preset, customItems: share.items } as any, ds);
    const m: any = rb.model;
    const preset: any = toPreset(m, rb.char);
    const profile: any = {
      class: m.class, level: m.level, jobLevel: m.jobLevel, monster: share.battle?.monster ?? DEFAULT_PROFILE.monster,
      relieveLevel: share.battle?.relieveLevel ?? 0, effects: share.battle?.effects ?? [], baQuality: 1,
      skills: { active: onlySet(preset.activeSkillMap), passive: onlySet(preset.passiveSkillMap), buffs: onlySet(preset.skillBuffMap) },
      consumables: (m.consumables ?? []).filter(Boolean), propertyAtk: m.propertyAtk || null, ...(m.aspdPotion ? { aspdPotion: m.aspdPotion } : {}),
      atkSkills: [m.selectedAtkSkill], minStats: {},
    };
    if (m.rosMode) {
      // What they buy is what they want; "supplies" in the profile opens it to the search.
      profile.supplies = {};
      // The tree gives the passives, and the store the limits.
      const rival = share.battle?.opponent;
      Object.assign(profile, { ros: true, players: rival ? [openLink(rival, {})] : [], skillTree: m.rosSkillTree, cart: m.rosCart });
      profile.skills.passive = {};
    }
    const w = new World({ ...DEFAULT_PROFILE, ...profile }, m.selectedAtkSkill);
    const state = importBuild(w, { preset: share.preset, customItems: share.items });
    // What they already reach is the best guess at what they can: their own refines and grades, not ours.
    if (!profile.ros) Object.assign(profile, reached(state));
    if (has('fill')) {
      Object.assign(profile, { only: {}, pin: {}, minStats: Object.fromEntries([...BASE_STATS, ...TRAITS].map((k) => [k, state.stats[k] ?? 0])) });
      for (const [slot, p] of Object.entries(state.pieces)) {
        profile.only[slot] = [p.id];
        profile.pin[slot] = { refine: p.refine ?? 0, grade: p.grade ?? '', cards: (p.cards ?? []).map((c) => c || null), enchants: (p.enchants ?? []).map((e) => e || null), options: (p.options ?? []).map((o) => o || null) };
      }
    }
    writeFileSync(out, JSON.stringify(profile, null, 1));
    writeFileSync(out.replace(/\.json$/, '-seed.json'), JSON.stringify([{ label: 'the player\'s build', build: state }], null, 1));
    const { statPoints, traitPoints } = pointBudget(rb);
    print(`${out}: ${rb.classInfo.name} ${m.level}/${m.jobLevel}, ${m.selectedAtkSkill}, target ${w.target.name}`);
    if (profile.ros) print(profile.players.length ? 'RO Stars build: the opponent of the link is in "players". For a build to survive, move it to "attackers"' : 'RO Stars build: put the opponents\' links in "players", or it is optimised against that monster');
    print(`points left: ${statPoints.left} stat, ${traitPoints?.left ?? 0} trait`);
    if (profile.ros) printRos(rb);
    else print(`limits read off their gear, edit them in the profile: ${Object.entries(reached(state)).map(([k, v]) => `${k} ${v || 'none'}`).join(', ') || 'none'}`);
    print(describe(state));
    for (const p of [...rb.warnings, ...buildProblems(rb, ds)]) print(`warning: ${p}`);
  },

  /** The fewest changes to the player's own build that meet the profile's `goal`. */
  goal() {
    const profile = loadProfile(profileFile());
    if (!profile.goal?.length) fail('the profile needs "goal": [{ "id": <monster>, "casts": 2 }], or "player": "<link>" for the id in RO Stars');
    const w = new World(profile, flag('skill') ?? profile.atkSkills[0]);
    const s = new Search(w, 1);
    const share = parseShare(flag('from') ?? fail('--from <share link> is required'));
    let owned = importBuild(w, { preset: share.preset, customItems: share.items });
    const maxChanges = Number(flag('max-changes', '6'));
    const width = Number(flag('width', '5'));
    const t0 = Date.now();
    const report = (state: State) => w.goalRows(state).map((r) => `${r.name} ${r.castsNeeded}/${r.casts} (${(r.ratio * 100).toFixed(1)}%, crit ${r.critRate}%)`).join(' | ');
    print(`now: ${report(owned)}`);
    w.profile.minStats = { ...otherwiseUsed(w, owned), ...profile.minStats };
    const kept = Object.entries(w.profile.minStats).filter(([, v]) => v > 1);
    if (kept.length) print(`kept, they are not there for damage: ${kept.map(([k, v]) => `${k.toUpperCase()} ${v}`).join(', ')} ("minStats" in the profile changes that)`);
    s.prepare(owned, true);
    const stats: Move = { at: 'stats', what: 'redistribute the stat and trait points', apply: (st) => s.spendAll(s.tuneStats(st)) };
    // Points the level does not give have to be redone whatever else changes, so every plan starts there.
    const overspent = violations(w, w.pin(owned)).some((v) => / points /.test(v));
    if (overspent) {
      owned = stats.apply(owned)!;
      print(`the build spends more points than level ${profile.level} gives; redistributed: ${report(owned)}`);
      s.prepare(owned, true);
    }

    const within = (state: State, slot: string, next: Partial<Piece>): State => ({ ...state, pieces: { ...state.pieces, [slot]: { ...state.pieces[slot], ...next } } });
    const put = <T,>(list: T[] | undefined, i: number, v: T, blank: T): T[] => {
      const out = [...(list ?? [])];
      for (let j = 0; j < i; j += 1) out[j] ??= blank;
      out[i] = v;
      return out;
    };
    /** One thing a player does to a piece they wear. */
    const inside = (state: State, slot: string): Move[] => {
      const p = state.pieces[slot];
      const pin = profile.pin?.[slot];
      if (!p || profile.locked.includes(slot)) return [];
      const offer = w.offer(slot, p.id);
      const on = (next: (q: Piece) => Partial<Piece>) => (st: State) => (st.pieces[slot]?.id === p.id ? within(st, slot, next(st.pieces[slot])) : undefined);
      const out: Move[] = [];
      for (let i = 0; i < offer.cards; i += 1) if (!pin?.cards?.[i]) for (const c of w.cards[CARD_TAG[slot]] ?? []) if (c !== p.cards?.[i]) out.push({ at: `${slot} card ${i}`, what: `${slot}: ${nameOf(c)} in socket ${i + 1}`, apply: on((q) => ({ cards: put(q.cards, i, c, 0) })) });
      offer.enchants.forEach((list, i) => {
        if (!pin?.enchants?.[i]) for (const e of list) if (e !== p.enchants?.[i]) out.push({ at: `${slot} enchant ${i}`, what: `${slot}: enchant ${nameOf(e)}`, apply: (st) => { const q = st.pieces[slot]; const enchants = q?.id === p.id ? put<number | null>(q.enchants, i, e, null) : []; return q?.id === p.id && !w.excess(slot, p.id, enchants).length ? within(st, slot, { enchants }) : undefined; } });
      });
      if (!pin?.options?.length) for (const pool of offer.pools) pool.slots.slice(0, offer.optionSlots).forEach((rolls, i) => rolls.forEach((r) => out.push({ at: `${slot} roll ${i}`, what: `${slot}: bonus ${w.roll(r)} (${pool.combiner})`, apply: on((q) => ({ options: put(q.options, i, w.roll(r), '') })) })));
      if (pin?.refine === undefined) for (let r = (p.refine ?? 0) + 1; r <= offer.refine; r += 1) out.push({ at: `${slot} refine`, what: `${slot}: refine to +${r}`, apply: on(() => ({ refine: r })) });
      return out;
    };
    const swaps = (state: State): Move[] => w.slots.filter((slot) => !profile.pin?.[slot]).flatMap((slot) => w.wearable(state, slot).filter((id) => id !== state.pieces[slot]?.id).map((id) => {
      // Bare but for the refine the old piece had: every card, enchant and roll on it is one more change.
      const refine = Math.min(w.offer(slot, id).refine, profile.newRefine ?? state.pieces[slot]?.refine ?? 0);
      return { at: slot, what: `${slot}: ${refine ? `+${refine} ` : ''}${nameOf(id)} (${id})`, apply: (st: State) => s.equip(st, slot, { id, refine }) };
    }));
    /** The moves worth repeating at every step: a few per place, so one slot cannot crowd out the rest. */
    const best = (state: State, moves: Move[], keep: number) => {
      const now = w.score(state);
      const rows = moves.map((m) => ({ m, next: m.apply(state) })).filter((r) => r.next).map((r) => ({ m: r.m, gain: w.score(r.next!) - now })).filter((r) => r.gain > 0).sort((a, b) => b.gain - a.gain);
      const seen = new Map<string, number>();
      return rows.filter((r) => { const n = seen.get(r.m.at) ?? 0; seen.set(r.m.at, n + 1); return n < 3; }).slice(0, keep).map((r) => r.m);
    };
    const shortlist = [...best(owned, [...w.slots.flatMap((slot) => inside(owned, slot)), ...swaps(owned)], 70)];
    print(`${shortlist.length} single changes help, the best: ${shortlist.slice(0, 5).map((m) => m.what).join('; ')} [${Math.round((Date.now() - t0) / 1000)}s]`);
    type Plan = { state: State; did: Move[] };
    // What the player already wears is a fact: being over a cap meant for new gear is no reason to replace it.
    const already = new Set(violations(w, w.pin(owned)));
    const broken = (state: State) => violations(w, w.pin(state)).filter((v) => !already.has(v));
    const met = (p: Plan) => w.measure(p.state).dps >= 100 && !broken(p.state).length;
    /** The same changes in another order are the same plan. */
    const keyOf = (p: Plan) => p.did.map((m) => m.what).sort().join();
    /**
     * The leaders, then twice as many plans that each hold a change no earlier one has. A hat that only
     * pays once it is refined scores below every costume at first, and the leaders alone would drop it.
     */
    const spreadOut = (ranked: Plan[]): Plan[] => {
      const out = ranked.slice(0, width);
      const held = new Set(out.flatMap((p) => p.did.map((m) => m.what)));
      for (const p of ranked.slice(width)) {
        if (out.length >= width * 3) break;
        if (p.did.every((m) => held.has(m.what))) continue;
        out.push(p);
        p.did.forEach((m) => held.add(m.what));
      }
      return out;
    };
    let beam: Plan[] = [{ state: owned, did: overspent ? [stats] : [] }];
    if (already.size) print(`over the limits set for new gear, but already theirs: ${[...already].join('; ')}`);
    let done: Plan[] = beam.filter(met);
    for (let depth = beam[0].did.length + 1; depth <= maxChanges && !done.length; depth += 1) {
      const next = new Map<string, Plan>();
      for (const plan of beam) {
        const fresh = plan.did.filter((m) => w.slots.includes(m.at)).flatMap((m) => best(plan.state, inside(plan.state, m.at), 12));
        const tune = plan.did.some((m) => m.at === 'stats') || w.measure(plan.state).dps < 80 && depth > 1 ? [] : [stats];
        for (const m of [...shortlist, ...fresh, ...tune]) {
          if (plan.did.some((d) => d.at === m.at)) continue;
          const state = m.apply(plan.state);
          if (!state) continue;
          const made = { state, did: [...plan.did, m] };
          const same = next.get(keyOf(made));
          if (!same || w.score(state) > w.score(same.state)) next.set(keyOf(made), made);
        }
      }
      const ranked = [...next.values()].sort((a, b) => w.score(b.state) - w.score(a.state));
      // Points already being moved are moved again for the new gear: still the same one change.
      beam = spreadOut(ranked).map((p) => (p.did.includes(stats) && p.did.at(-1) !== stats ? { did: p.did, state: stats.apply(p.state)! } : p));
      beam.sort((a, b) => w.score(b.state) - w.score(a.state));
      const kept = new Set(beam.map(keyOf));
      done = [...beam, ...ranked.filter((p) => !kept.has(keyOf(p)))].filter(met).sort((a, b) => w.score(b.state) - w.score(a.state));
      if (!beam.length) break;
      print(`${depth} change${depth > 1 ? 's' : ''}: ${shown(w, w.measure(beam[0].state).dps)} with ${beam[0].did.map((m) => m.what).join(' + ')} [${Math.round((Date.now() - t0) / 1000)}s]`);
    }
    if (!done.length) print(`\nNot met within ${maxChanges} changes. Closest:`);
    (done.length ? done : beam).slice(0, Number(flag('top', '3'))).forEach((p, i) => {
      print(`\n### ${i + 1}. ${p.did.length} changes`);
      p.did.forEach((m) => print(`- ${m.what}`));
      print(report(p.state));
      const softer = clone(p.state);
      const lowered = Object.entries(softer.pieces).filter(([slot, q]) => q.refine && (q.refine !== owned.pieces[slot]?.refine || q.id !== owned.pieces[slot]?.id));
      for (const [, q] of lowered) q.refine = Math.max(0, q.refine! - 2);
      if (lowered.length) print(`with ${lowered.map(([slot, q]) => `${slot} at +${q.refine}`).join(', ')}: ${report(softer)}`);
      const bad = broken(p.state);
      if (bad.length) print(`breaks a rule: ${bad.join('; ')}`);
      print(w.share(p.state));
    });
    if (!done.length) process.exitCode = 1;
  },

  /** The class's skill tree against a profile's: what was filled in, what it opens, what the points left could buy. */
  tree() {
    const file = profileFile();
    const asked = readJson(file).skillTree ?? {};
    const profile = loadProfile(file);
    if (!profile.ros) fail('only RO Stars has a skill tree here');
    const tree = ds.ros().treeOf(profile.class)!;
    const levels = profile.skillTree ?? {};
    const label = (id: number | string) => tree.byId.get(Number(id))?.label ?? `#${id}`;
    const listed = (id: string) => Object.keys(asked).some((key) => key === id || key.toLowerCase() === label(id).toLowerCase());
    const list = (rows: string[]) => rows.join(', ') || 'none';
    print(spentText(tree, levels));
    print(`added as prerequisites: ${list(Object.entries(levels).filter(([id]) => !listed(id)).map(([id, lv]) => `${label(id)} ${lv}`))}`);
    print(`attacks it can cast: ${list(profile.atkSkills)}`);
    const char = ds.classes.newInstance(profile.class).setRosMode(true);
    const access = new RosSkillAccess(profile.class, levels, tree);
    const top = (options: any[]) => options.filter((o) => o.isUse).sort((a, b) => b.value - a.value)[0];
    print(`passives it gives: ${list(char.passiveSkills.flatMap((row) => { const best = top(access.passiveOptions(row)); return best ? [`${row.name} ${best.value}`] : []; }))}`);
    const off = char.activeSkills.filter((row) => !profile.skills.active[row.name]).flatMap((row) => { const best = top(access.activeOptions(row)); return best ? [`"${row.name}": ${best.value} (${row.label})`] : []; });
    print(`buffs it could switch on and the profile does not: ${list(off)}`);
    if (!has('skill') && profile.atkSkills.length > 1) return print('\nwith --skill "<Name==Lv>", and a finished run, it also says what each skill is worth');
    const runOf = flag('run') ?? runFile(wantedSkill());
    if (!existsSync(runOf)) return;
    const { run, w } = loadRun();
    const base = w.measure(run.best).dps;
    const spent = rosSpentPoints(tree, levels).total;
    /**
     * The tree with one skill given up, and with it what stands on it. The tabs after it still have to
     * open, so the points go back into whatever else that tab offers: what such a trade really costs.
     */
    const without = (id: number): { levels: RosSkillLevels; gone: string[]; refill: string[] } => {
      const gone = new Set([id]);
      for (let grew = true; grew; ) {
        grew = false;
        for (const s of tree.byId.values()) if (!gone.has(s.id) && s.requires.some((r) => gone.has(r.id))) grew = !!gone.add(s.id);
      }
      let next: RosSkillLevels = Object.fromEntries(Object.entries(levels).filter(([key]) => !gone.has(Number(key))));
      const before = next;
      for (const s of [...tree.byId.values()].sort((a, b) => a.tab - b.tab)) {
        const shut = closedTabInUse(tree, next);
        if (shut < 0) break;
        if (gone.has(s.id) || s.blocked || isRosFreeSkill(s) || !meetsRequirements(tree, next, s)) continue;
        next = { ...next, [s.id]: Math.min(s.maxLevel, (next[s.id] ?? 0) + rosPointsToOpen(tree, next, shut)) };
      }
      const refill = Object.entries(next).filter(([key, lv]) => lv > (before[Number(key)] ?? 0)).map(([key, lv]) => `${label(key)} ${lv}`);
      return { levels: legalRosTree(tree, next), gone: [...gone].filter((other) => other !== id && levels[other]).map(label), refill };
    };
    /** What the build is worth on another tree, or nothing when its attack cannot be cast there. */
    const worth = (next: RosSkillLevels): number | undefined => {
      const reach = new RosSkillAccess(profile.class, next, tree);
      // Somebody building to survive measures no attack of their own: any will do.
      const attack = reach.castableLevel(run.atkSkill.split('==')[0]) >= Number(run.atkSkill.split('==')[1]) ? run.atkSkill : profile.attackers && rosCastableSkills(char, reach)[0]?.value;
      if (!attack) return undefined;
      // A buff follows the level its skill has left.
      const active = Object.fromEntries(char.activeSkills.filter((row) => profile.skills.active[row.name]).map((row) => {
        const open = reach.activeOptions(row).map((o) => Number(o.value)).filter((lv) => lv <= profile.skills.active[row.name]);
        return [row.name, Math.max(0, ...open)];
      }).filter(([, lv]) => lv));
      return new World({ ...profile, skillTree: next, skills: { ...profile.skills, active: active as Record<string, number> } }, attack).measure(run.best).dps / base - 1;
    };
    const rows: { kind: string; what: string; gain: number; points: number }[] = [];
    const addRow = (kind: string, what: string, gain: number, next: RosSkillLevels) => rows.push({ kind, what, gain, points: rosSpentPoints(tree, next).total - spent });
    const needed: string[] = [];
    for (const id of Object.keys(levels).map(Number)) {
      const { levels: next, gone, refill } = without(id);
      const gain = worth(next);
      if (gain === undefined) {
        needed.push(label(id));
        continue;
      }
      const along = gone.length > 3 ? `${gone.slice(0, 2).join(', ')} and ${gone.length - 2} more` : gone.join(', ');
      // Which skills take the points only matters when the trade is one to make.
      const into = gain > 0.00005 ? refill.join(', ') : '';
      addRow('without', `${label(id)}${along && ` (with ${along})`}${into && `, for ${into}`}`, gain, next);
    }
    for (const skill of tree.byId.values()) {
      const change = maximizeRosSkill(tree, levels, skill.id);
      if (!change.ok || skill.blocked) continue;
      addRow('raise', `${skill.label} ${levels[skill.id] ?? 0} → ${rosSkillLevel(tree, change.levels, skill.id)}`, worth(change.levels)!, change.levels);
    }
    print(`\nworth to ${shown(w, base)}, and the points it takes or gives back. What stands on a skill goes with it, and the points a tab needs to open the next go to other skills of it`);
    // Trades of one kind worth the same for the same points are one choice.
    const alike = grouped(rows.sort((a, b) => b.gain - a.gain), (a, b) => a.kind === b.kind && a.points === b.points && (a.gain * 100).toFixed(2) === (b.gain * 100).toFixed(2));
    for (const group of alike) {
      const [{ kind, gain, points }] = group;
      print(`${(gain * 100).toFixed(2).padStart(8)}%  ${String(points > 0 ? `+${points}` : points).padStart(4)} pts  ${kind} ${group.length > 1 ? 'any one of: ' : ''}${group.map(({ what }) => what).join('; ')}`);
    }
    if (needed.length) print(`the attack cannot be cast without: ${needed.join(', ')}`);
  },

  /**
   * The same build with something changed: `--variants` is a JSON array of { label, change }, each change
   * merged over the `build` that check prints. null takes a key away.
   */
  compare() {
    const { run, w } = loadRun();
    const build = w.mcpInput(run.best).build as any;
    const list = readJson(flag('variants') ?? fail('--variants <file.json> is required: [{ "label": "…", "change": { "gear": { … } } }]')) as { label: string; change: any }[];
    const merge = (into: any, patch: any): any => {
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return patch;
      const out = { ...into };
      for (const [key, value] of Object.entries(patch)) {
        if (value === null) delete out[key];
        else out[key] = merge(out[key], value);
      }
      return out;
    };
    const base = w.measure(run.best);
    const survives = !!w.profile.attackers;
    print(`| Build | ${survives ? 'Seconds to die | HP' : 'DPS | Per use'} | Change | Cost | Link |`);
    print('|---|---|---|---|---|---|');
    for (const { label, change } of [{ label: 'as it is', change: {} }, ...list]) {
      const b = merge(build, change);
      const profile: Profile = {
        ...w.profile, skills: { ...DEFAULT_PROFILE.skills, ...b.skills }, consumables: b.consumables ?? [], propertyAtk: b.propertyAtk ?? null, aspdPotion: b.aspdPotion,
        supplies: undefined, pin: undefined, cart: b.cart, minStats: {}, ...(w.profile.ros ? { skillTree: b.skillTree && grownTree(ds.ros().treeOf(w.profile.class)!, b.skillTree) } : { level: b.level, jobLevel: b.jobLevel }),
      };
      const vw = new World(profile, b.atkSkill);
      const state = importBuild(vw, b);
      const m = vw.measure(state);
      const bad = violations(vw, state);
      const [main, second] = survives ? [m.dps.toFixed(2), full(m.damage)] : [full(m.dps), full(m.damage)];
      print(`| ${label}${bad.length ? ` (ILLEGAL: ${bad.join('; ')})` : ''} | ${main} | ${second} | ${((m.dps / base.dps - 1) * 100).toFixed(1)}% | ${w.profile.ros ? full(vw.cost(state)) : '-'} | [open](${vw.share(state)}) |`);
    }
  },

  /** What each defence of a build is worth against each attacker: the time to die with it gone. */
  sensitivity() {
    const { run, w } = loadRun();
    if (!w.profile.attackers) fail('the profile needs "attackers"');
    const p = w.defender(run.best);
    // No attacker here is a monster.
    const gear = Object.entries(p.defenderBonus as Record<string, number>).filter(([key]) => key !== 'submonster');
    const rows: [string, Partial<PlayerTargetProfile>][] = [
      ['as it is', {}],
      ['HP +10%', { hp: p.hp * 1.1 }],
      [`DEF ${p.def} → 0`, { def: 0 }], ['DEF +100', { def: p.def + 100 }],
      [`soft DEF ${p.softDef} → 0`, { softDef: 0 }], ['soft DEF +100', { softDef: p.softDef + 100 }],
      [`DEFM ${p.mdef} + ${p.softMdef} → 0`, { mdef: 0, softMdef: 0 }],
      [`flee ${p.flee} → 1`, { flee: 1 }], ['flee +100', { flee: p.flee + 100 }],
      [`LUK ${p.luk} → 1`, { luk: 1 }], [`VIT ${p.vit} → 1`, { vit: 1 }],
      ...(p.armorElement && p.armorElement !== 'Neutral' ? [[`armour ${p.armorElement} → Neutral`, { armorElement: 'Neutral' }] as [string, any]] : []),
      ...gear.map(([key, v]): [string, any] => [`${key} ${v} → 0`, { defenderBonus: { ...p.defenderBonus, [key]: 0 } }]),
    ];
    // The worst attack of each attacker link on the build as it is. Two that agree on every row are one.
    const worst = grouped(w.strikes(p).map(({ foe }) => foe), (a, b) => a.nth === b.nth && a.skill === b.skill).map(([foe]) => foe);
    const secondsOf = new Map<Foe, number[]>();
    const seconds = (foe: Foe): number[] => {
      if (!secondsOf.has(foe)) secondsOf.set(foe, rows.map(([, change]) => w.strike(foe, { ...p, ...change }).duel.secondsToDie));
      return secondsOf.get(foe)!;
    };
    const columns = grouped(worst, (a, b) => a.className === b.className && a.skill === b.skill && seconds(a).every((s, i) => s.toFixed(2) === seconds(b)[i].toFixed(2))).slice(0, 6);
    columns.forEach((foes, i) => print(`[${i + 1}] ${foeText(foes, w)}`));
    print(`\n${'seconds to die to'.padEnd(34)}${columns.map((_, i) => `[${i + 1}]`.padStart(16)).join('')}`);
    rows.forEach(([name], row) => print(name.padEnd(34) + columns.map(([foe]) => {
      const [base, now] = [seconds(foe)[0], seconds(foe)[row]];
      return `${now.toFixed(2)} ${now === base ? '' : `(${now > base ? '+' : ''}${((now / base - 1) * 100).toFixed(0)}%)`}`.padStart(16);
    }).join('')));
  },

  /** The attacks to search and the name each one's run is filed under, one JSON line: what `race` in run.mjs runs. */
  attacks() {
    const { atkSkills } = loadProfile(profileFile());
    const only = flag('skill');
    print(JSON.stringify((only ? [only] : atkSkills).map((skill) => [skill, slug(skill)])));
  },

  /** The best of several runs of the same search, kept as one with the others as its elites. */
  gather() {
    const [into, ...from] = args.slice(1);
    const all = [into, ...from].filter((file) => existsSync(file)).map((file) => readJson(file) as Run).filter((run) => Object.keys(run.best.pieces).length);
    if (!all.length) fail(`no run finished a round: ${from.join(', ')}`);
    const scored = all.map((run) => ({ run, score: new World(run.profile, run.atkSkill).measure(run.best).score }));
    const best = scored.sort((a, b) => b.score - a.score)[0].run;
    writeFileSync(into, JSON.stringify({ ...best, elites: all.map((run) => ({ dps: run.dps, state: run.best })) }, null, 1));
  },

  /** One row per finished skill, best DPS first, plus how much the assumptions carry. */
  table() {
    const files = readdirSync(runsDir()).filter((f) => f.endsWith('.json'));
    const against = (flag('against') ?? '').split(',').filter(Boolean).map((id) => ds.monsters[Number(id)] ?? fail(`Unknown monster ${id}`));
    const rows = files.map((f) => {
      const run = readJson(`${runsDir()}/${f}`) as Run;
      const w = new World(run.profile, run.atkSkill);
      const m = w.measure(run.best);
      const at = (change: Partial<Profile>) => {
        const lw = new World({ ...run.profile, ...change }, run.atkSkill);
        return lw.measure(legalizeCaps(lw, run.best)).dps;
      };
      const skill: any = findRotationSkill(w.char.getAtkSkills(), run.atkSkill);
      return { run, w, m, label: `${(skill?.label ?? run.atkSkill).replace(/\s*(?:[LN]v\.? ?|==)\d+$/, '')} Lv${run.atkSkill.split('==')[1] ?? 1}`, ceiling: !!skill?.rateUnconfirmed, low: run.profile.ros ? 0 : at({ gradeCap: '', baQuality: 0.5 }), lower: lowerRefines(w, run.best) };
      // A rate nobody has confirmed ranks after the ones that are known.
    }).sort((a, b) => Number(a.ceiling) - Number(b.ceiling) || b.m.dps - a.m.dps);
    const n = (v: number) => Math.round(v).toLocaleString('pt-BR');
    if (rows.some((r) => r.w.profile.attackers)) {
      print('| # | Build | Seconds to die | HP | Cost | Starts apart | Rounds | Link |');
      print(`|${'---|'.repeat(8)}`);
      return rows.forEach((r, i) => print(`| ${i + 1} | ${files[i]} | ${r.m.dps.toFixed(2)} | ${n(r.m.damage)} | ${n(r.w.cost(r.run.best))} | ${spread(r.run)} | ${r.run.rounds}${r.run.done ? '' : ' (not converged)'} | [open](${r.w.share(r.run.best)}) |`));
    }
    print('| # | Skill | DPS | Per use | Uses/s | Weapon | No grade, average rolls | Refines 2 lower | Starts apart | Rounds | ' + against.map((m: any) => `DPS on ${m.name} | `).join('') + 'Link |');
    print(`|${'---|'.repeat(11 + against.length)}`);
    rows.forEach((r, i) => {
      const bad = violations(r.w, r.run.best);
      print(`| ${i + 1} | ${r.label} | ${r.ceiling ? '≤ ' : ''}${n(r.m.dps)} | ${n(r.m.damage)} | ${(r.m.dps / r.m.damage).toFixed(2)} | ${nameOf(r.run.best.pieces.weapon?.id)} | ${r.low ? n(r.low) : '-'} | ${n(r.lower)} | ${spread(r.run)} | ${r.run.rounds}${r.run.done ? '' : ' (not converged)'}${bad.length ? ' ILLEGAL' : ''} | ${r.w.against(r.run.best, against).map((dps) => `${n(dps)} | `).join('')}[open](${r.w.share(r.run.best)}) |`);
    });
    if (rows.some((r) => r.ceiling)) print('\n≤: the client gives no cast, delay or recarga for the skill, so its rate is only VelAtq and the DPS a ceiling. Compare it per use.');
  },
};

/** Smallest whole number above `low` for which it holds, given that it holds at `high`. */
function firstWhere(low: number, high: number, holds: (n: number) => boolean): number {
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (holds(mid)) high = mid;
    else low = mid;
  }
  return high;
}

/** Where more of a bonus stops counting, and how much of it the build could do without. */
function printBreakpoints(w: World, state: State) {
  const dps = (key: string, n: number) => w.measure(state, n ? [`${key}:${n}`] : []).dps;
  const now = dps('hit', 0);
  const lines = ([['hit', 'accuracy (HIT)', 1000], ['cri', 'critical rate', 300], ['vct', 'variable cast %', 100], ['acd', 'pós-conjuração %', 100]] as const).flatMap(([key, label, top]) => {
    if (w.profile.attackers) return [];
    const most = dps(key, top);
    if (most > now * 1.0001) return [`${label}: +${firstWhere(0, top, (n) => dps(key, n) >= most * 0.99999)} reaches its cap, +${((most / now - 1) * 100).toFixed(1)}% DPS`];
    if (dps(key, -top) >= now * 0.9999) return [];
    return [`${label}: at its cap, ${firstWhere(0, top, (n) => dps(key, -n) < now * 0.99999) - 1} to spare`];
  });
  if (lines.length) print(`breakpoints: ${lines.join('; ')}`);
}

/** The exchange with each player the build is aimed at. */
function printDuels(w: World, state: State) {
  for (const [i, { player, dmg }] of w.duels(state).entries()) {
    const d = duel(dmg, player.hp);
    print(`against ${named(w.rivals, i)} (${full(d.hp)} HP): ${duelText(d)}`);
    print(`  cuts: ${cutsText(dmg, w.atkSkill, player)}`);
  }
}

/** Rows that say the same thing, together. The first of each group speaks for it. */
function grouped<T>(rows: T[], same: (a: T, b: T) => boolean): T[][] {
  const groups: T[][] = [];
  for (const row of rows) {
    const group = groups.find(([first]) => same(first, row));
    if (group) group.push(row);
    else groups.push([row]);
  }
  return groups;
}

/** An opponent as the output calls it, numbered when there are several: a class says nothing about which. */
const named = (rivals: Opponent[], at: number) => `${rivals.length > 1 ? `opponent ${at + 1}, ` : ''}${rivals[at].player.name}`;

/** One attack, and everybody in the profile's `attackers` it is the same for. */
function foeText(foes: Foe[], w: World): string {
  const [{ className, attack }] = foes;
  const nths = [...new Set(foes.map((foe) => foe.nth))].sort((a, b) => a - b);
  return `${(w.profile.attackers?.length ?? 0) > 1 ? `attacker${nths.length > 1 ? 's' : ''} ${nths.join(' and ')}, ` : ''}${className}, ${attack}`;
}

const cutsText = (dmg: any, atkSkill: string, player: PlayerTargetProfile) => cutsAgainst(dmg, atkSkill, player).map((c) => `${c.label} ${c.percent}%`).join(', ');

const duelText = (d: Duel) => `${full(d.dps)} DPS, ${full(d.perUse)} per use on average, ${d.usesToDie.toFixed(1)} uses and ${d.secondsToDie.toFixed(2)} s to die, accuracy ${d.accuracy}%${d.blockChance ? `, blocked ${d.blockChance}%` : ''}`;

/** What a build brings to stay alive, and how long that lasts against each attacker. */
function printSurvival(w: World, state: State) {
  const defender = w.defender(state);
  const { hp, def, softDef, mdef, softMdef, flee, armorElement, reductions } = defenseSheet(defender);
  print(`HP ${full(hp)} | DEF ${def} + ${softDef} | DEFM ${mdef} + ${softMdef} | flee ${flee} | armour ${armorElement}`);
  for (const [label, rows] of Object.entries(reductions)) print(`  ${label}: ${Object.entries(rows).map(([what, percent]) => `${what} ${percent}%`).join(', ')}`);
  const all = w.strikes(defender);
  print(`${all.length} attacks tried, the worst:`);
  // A converter that changes nothing, or a second link of the same attacker, gives the same number: one row stands for them.
  const rows = grouped(all, (a, b) => a.foe.className === b.foe.className && a.foe.skill === b.foe.skill && Math.abs(a.duel.dps - b.duel.dps) < 0.5);
  for (const same of rows.slice(0, Number(flag('top', '5')))) {
    const [{ foe, duel: d, dmg }] = same;
    print(`  ${foeText(same.map((x) => x.foe), w)}: ${duelText(d)}${hasUnconfirmedRate(foe.rb) ? ' (its rate is a guess: a ceiling)' : ''}`);
    print(`    cuts: ${cutsText(dmg, foe.skill, defender)}`);
  }
  const { foe } = all[0];
  const at = (value: number) => w.strike(foe, { ...defender, flee: value }).duel.dps;
  const [sure, least] = [at(1), at(5000)];
  if (least >= sure) return;
  print(`  flee against the worst: nothing below ${firstWhere(1, 5000, (v) => at(v) < sure)}, no more to gain above ${firstWhere(1, 5000, (v) => at(v) <= least)}`);
}

/** The buffs that run out before they can be used again: the number with, without and over a long fight. */
function printUptime(w: World, state: State, rb: ResolvedBuild) {
  const now = w.measure(state).dps;
  for (const { name, label, level, duration, cooldown, share } of buffWindows(rb)) {
    const { [name]: _off, ...active } = w.profile.skills.active;
    const down = new World({ ...w.profile, skills: { ...w.profile.skills, active } }, w.atkSkill).measure(state).dps;
    print(`${label} ${level} lasts ${duration} s of every ${cooldown} (${Math.round(share * 100)}%): ${shown(w, now)} with it, ${shown(w, down)} without${w.profile.attackers ? '' : `, ${shown(w, now * share + down * (1 - share))} over a long fight`}`);
  }
}

/** What a RO Stars build costs and learned. */
function printRos(rb: ResolvedBuild) {
  const { cost, zenyLeft, skillPoints } = rosSummary(rb, ds)!;
  print(`costs ${full(cost)} z, ${full(zenyLeft)} z left; ${skillPoints.used}/${skillPoints.total} skill points`);
  const tree = ds.ros().treeOf(rb.model.class)!;
  const levels = rb.model.rosSkillTree as RosSkillLevels;
  print(`skill tree (${rosSpentPoints(tree, levels).tabs.join(' + ')}): ${Object.entries(levels).map(([id, lv]) => `${tree.byId.get(Number(id))?.label} ${lv}`).join(', ') || 'empty, every skill at its maximum'}`);
}

const onlySet = (map: Record<string, number> = {}) => Object.fromEntries(Object.entries(map).filter(([, lv]) => Number(lv) > 0));

/**
 * The points a player put where they do no damage: VIT to survive, INT for SP, AGI to dodge. Taking
 * them is free for the search and not for the player, so "fewest changes" leaves them alone.
 */
function otherwiseUsed(w: World, state: State): Record<string, number> {
  const now = w.score(state);
  const held: Record<string, number> = {};
  for (const [group, floor, total] of [[BASE_STATS, 1, w.budget.base], [TRAITS, 0, w.budget.trait]] as const) {
    const idle = group.filter((k) => (state.stats[k] ?? floor) > floor && w.score({ ...state, stats: { ...state.stats, [k]: floor } }) >= now * 0.99);
    const spent = idle.reduce((n, k) => n + (floor ? COST[state.stats[k]] : state.stats[k]), 0);
    if (spent <= total) for (const k of idle) held[k] = state.stats[k];
  }
  return held;
}

/** How far apart separate starts of the same search ended. */
const spread = (run: Run): string => {
  const all = (run.elites ?? []).map((e) => e.dps);
  return all.length > 1 ? `${((1 - Math.min(...all) / Math.max(...all)) * 100).toFixed(0)}%` : '-';
};

/** DPS of the same build with every refine two lower: what it is worth to a player who stops short. */
function lowerRefines(w: World, state: State): number {
  const softer = clone(w.pin(state));
  for (const p of Object.values(softer.pieces)) if (p.refine) p.refine = Math.max(0, p.refine - 2);
  return new World({ ...w.profile, pin: undefined }, w.atkSkill).measure(softer).dps;
}

/** The highest refine, shadow refine and grade a build wears. A group it does not wear sets no limit. */
function reached(state: State): Pick<Profile, 'refineCap' | 'shadowRefineCap' | 'gradeCap'> {
  const worn = Object.entries(state.pieces).filter(([slot]) => DESCRIPTOR.get(slot) && DESCRIPTOR.get(slot)!.refine !== 'none');
  const top = (shadow: boolean) => {
    const all = worn.filter(([slot]) => (DESCRIPTOR.get(slot)!.group === 'shadow') === shadow).map(([, p]) => p.refine ?? 0);
    return all.length ? Math.max(...all) : undefined;
  };
  const caps = {
    refineCap: top(false),
    shadowRefineCap: top(true),
    gradeCap: worn.length ? GRADE_ORDER[Math.max(...worn.map(([, p]) => GRADE_ORDER.indexOf(p.grade ?? '')))] : undefined,
  };
  return Object.fromEntries(Object.entries(caps).filter(([, v]) => v !== undefined));
}

/** The same pieces under lower caps, rolls scaled to match. */
function legalizeCaps(w: World, state: State): State {
  const next = clone(state);
  for (const [slot, p] of Object.entries(next.pieces)) {
    const offer = w.offer(slot, p.id);
    if (p.refine) p.refine = Math.min(p.refine, offer.refine);
    p.grade = p.grade && offer.grade ? offer.grade : undefined;
    p.options = p.options?.map((o, i) => {
      const entry = offer.pools.map((pool) => pool.slots[i]?.find((e) => e.startsWith(`${o.split(':')[0]}:`))).find(Boolean);
      return entry ? w.roll(entry) : o;
    });
  }
  return next;
}

if (!commands[command]) fail(`usage: node ${HERE}/run.mjs <${Object.keys(commands).join('|')}> [...]`);
commands[command]();
if (cutLinks) print(`\nwarning: the opponent did not fit in ${cutLinks === 1 ? 'a link, which opens' : `${cutLinks} links, which open`} without one. Send the opponent's own link beside it`);
