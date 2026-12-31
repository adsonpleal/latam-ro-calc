export interface EquipmentSummaryModel {
  /** Preview buffs: applies to physical outcomes that do not critically hit. */
  nonCriticalDamage?: number;
  /** Flat basic-attack bonus from Giant Growth and Vigor. */
  flatBasicDmg?: number;
  /** Vigor's additional basic-attack bonus against demihumans and angels. */
  vigorBasicRaceDmg?: number;
  weight: number;
  refine: number;
  baseDef?: number;

  hp: number;
  hpPercent: number;
  sp: number;
  spPercent: number;
  /** EXP gained from defeated monsters. Display only: damage calculation has no EXP stage. */
  expGainPercent: number;
  /** Display only: the simulator does not break equipment during combat. */
  unbreakableWeapon: number;
  /**
   * "Cura recebida +N%" — how much more HP a heal cast ON this character restores.
   *
   * DISPLAY ONLY. Nothing in the damage pipeline reads it, and nothing should: the
   * calculator models damage dealt, not healing, so there is no stage for it to enter.
   * It exists so the Recursos panel can show a number the game grants and the build
   * screen was silently dropping. Keep it out of any multiplier chain.
   */
  healReceived: number;
  /**
   * "Efetividade de cura +N%" — how much more HP a heal this character CASTS restores.
   * The other half of the pair, and the commoner line: 105 items carry it against
   * `healReceived`'s 20. DISPLAY ONLY, on the same terms.
   */
  healPower: number;
  /**
   * The rest of the sustain family, all DISPLAY ONLY on the same terms as the two healing
   * stats above — the calculator models damage dealt, so none of them has a stage to enter.
   * They exist because the items granting them were scoring nothing at all: the eight
   * "automódulos que o cálculo não mede" of automatron-enchant-pools.spec.ts were the
   * visible half of it, and the sweep behind them reached ~180 records.
   *
   * `hpDrain`/`spDrain` hold the CONVERSION rate ("converter N% do dano físico causado em
   * HP"), not the trigger chance beside it — a chance is a property of one item and does
   * not sum across a build, so it stays in the item's own description.
   *
   * `magicHealHp`/`magicHealSp` are the [Cura Mágica] / [Cura Espiritual] procs, in HP (SP)
   * per second. 19404 words itself that way already; 310115/310116 say "500 de HP a cada
   * 0,4 segundos", which is the same figure divided out.
   *
   * `hpRestoreOnKill`/`spRestoreOnKill` are the flat "Ao derrotar monstros: Regenera N de
   * HP/SP" line, in HP (SP) per kill. None of the keys above fits it — `hpRecovRate` is a
   * percentage of natural regeneration and `hpDrain` is a share of the damage dealt — and
   * 56 records carry the line, so it gets a key of its own rather than being dropped
   * (restore-on-kill.spec.ts holds every one of them to it).
   * The clause's qualifier ("com ataques físicos corpo a corpo", "da raça Peixe") is a
   * trigger condition, not a magnitude, and stays in the item's own description.
   *
   * `spCostPercent` is "Custo de SP das habilidades ±N%", the global skill SP cost. Also
   * DISPLAY ONLY: the calculator has no SP pool to spend, so nothing reads it. Unlike the
   * cast/delay keys, which store a reduction as a positive magnitude, this one keeps the
   * CLIENT'S OWN SIGN — the line runs in both directions (-10% on 480930 Capa Desconhecida
   * DES, +100% on 4128 Carta Besouro-Ladrão Dourado), so a negated store would make half
   * the records read backwards. It ends in `Percent`, so the item panel already prints it
   * with a "%"; it must never be added to `isReductionKey`.
   *
   * Per-skill SP costs ("Custo de SP de [Sopro Divino] -30") are a different shape — flat,
   * and keyed to one skill — so they take a key per skill id, `spCost__<id>`, with the
   * client's sign kept the same way. DISPLAY ONLY as well: first carried by the Mora enchant
   * Catolicismo 1 (4804).
   */
  hpRecovRate: number;
  spRecovRate: number;
  hpDrain: number;
  spDrain: number;
  reduceDamageReturn: number;
  magicHealHp: number;
  magicHealSp: number;
  hpRestoreOnKill: number;
  spRestoreOnKill: number;
  spCostPercent: number;
  /** Party-song utility values shown in Buffs; movement and recovery are outside damage simulation. */
  movementSpeed?: number;
  hpRegenPerSecond?: number;
  /** Display only: periodic SP recovery has no resource tick in damage simulation. */
  spRegenPerSecond?: number;
  /** Display only: the simulator does not apply Petrification or Freeze to the player. */
  petrificationResist?: number;
  freezeResist?: number;
  statusResist?: number;
  /** Dance with Wug adds this many points to a Worg skill's ATK ratio. */
  wugSkillRatio?: number;
  def: number;
  defPercent: number;
  softDef: number;
  softDefPercent: number;
  mdef: number;
  mdefPercent: number;
  softMdef: number;
  softMdefPercent: number;
  aspd: number;
  aspdPercent: number;
  /**
   * Vel.Atq. **replaced** by a flat value instead of added to — Superestimular
   * (MH_OVERED_BOOST), the only source in the game: "Substitui a Esquiva e a velocidade de
   * ataque do mestre e da Eira". `calcAspd` swaps it in for the whole base+equip+flat sum
   * and still clamps it to the class's Vel.Atq ceiling, so at Nv 5 (190) a build already
   * sitting at the 193 cap comes out slower, which is what the skill does in game.
   * `isMaxSemantics` keeps two sources from summing into a nonsense number.
   */
  aspdFixed?: number;
  skillAspd: number;
  skillAspdPercent: number;
  decreaseSkillAspdPercent: number;

  flatDmg: number;
  atk: number;
  x_atk: number;
  cannonballAtk: number;
  atkPercent: number;

  matk: number;
  matkPercent: number;
  allStatus: number;

  str: number;
  int: number;
  dex: number;
  luk: number;
  vit: number;
  agi: number;

  allTrait: number;
  pAtk: number;
  sMatk: number;
  pow: number;
  sta: number;
  wis: number;
  spl: number;
  con: number;
  crt: number;
  cRate: number;
  hplus: number;

  res: number;
  mres: number;
  monster_res: number;
  monster_mres: number;

  melee: number;
  range: number;
  bowRange: number;
  vct: number;
  vct_inc: number;
  acd: number;
  fct: number;
  fctPercent: number;
  cri: number;
  /** "CRIT à distância": crit rate the ranged BASIC attack alone takes — never `cri`,
   *  which the skill crit rate reads too. See DamageCalculator.getRangedCriRate(). */
  criRange: number;
  criDmg: number;
  perfectHit: number;
  hit: number;
  flee: number;
  perfectDodge: number;

  mildwind: number;
  dmg: number;
  ignore_size_penalty: number;
  p_infiltration: number;

  p_size_all: number;
  p_size_s: number;
  p_size_m: number;
  p_size_l: number;

  p_element_all: number;
  p_element_neutral: number;
  p_element_water: number;
  p_element_earth: number;
  p_element_fire: number;
  p_element_wind: number;
  p_element_poison: number;
  p_element_holy: number;
  p_element_dark: number;
  p_element_ghost: number;
  p_element_undead: number;

  // The attacker-side mirror of the subrace_* namespace: `player_human`/`player_doram`
  // are the races a PLAYER target carries, and `demihuman` only ever a monster. The
  // pt-BR description tells the two apart — "Humano" is the player race and
  // "Humanoide" the monster one, so "contra as raças Humano e Humanoide +55%" is both
  // keys at 55. See docs/pvp.md §2.
  p_race_all: number;
  p_race_formless: number;
  p_race_undead: number;
  p_race_brute: number;
  p_race_plant: number;
  p_race_insect: number;
  p_race_fish: number;
  p_race_demon: number;
  p_race_demihuman: number;
  p_race_angel: number;
  p_race_dragon: number;
  p_race_player_human: number;
  p_race_player_doram: number;

  p_class_all: number;
  /** Damage against explicitly listed monsters, gated by MONSTER_ID in item scripts.
   * Separate from the ordinary race/size/element/class multipliers. */
  p_monster: number;
  m_monster: number;
  /** Incoming PvE reduction against the selected monster; never applies in PvP. */
  submonster: number;
  p_class_normal: number;
  p_class_boss: number;

  p_pene_class_all: number;
  p_pene_class_normal: number;
  p_pene_class_boss: number;

  p_pene_race_all: number;
  p_pene_race_formless: number;
  p_pene_race_undead: number;
  p_pene_race_brute: number;
  p_pene_race_plant: number;
  p_pene_race_insect: number;
  p_pene_race_fish: number;
  p_pene_race_demon: number;
  p_pene_race_demihuman: number;
  p_pene_race_angel: number;
  p_pene_race_dragon: number;
  p_pene_race_player_human: number;
  p_pene_race_player_doram: number;

  pene_res: number;
  pene_res_race_formless: number;
  pene_res_race_undead: number;
  pene_res_race_brute: number;
  pene_res_race_plant: number;
  pene_res_race_insect: number;
  pene_res_race_fish: number;
  pene_res_race_demon: number;
  pene_res_race_demihuman: number;
  pene_res_race_angel: number;
  pene_res_race_dragon: number;
  pene_res_race_player_human: number;
  pene_res_race_player_doram: number;

  m_size_all: number;
  m_size_s: number;
  m_size_m: number;
  m_size_l: number;

  m_my_element_all: number;
  m_my_element_neutral: number;
  m_my_element_water: number;
  m_my_element_earth: number;
  m_my_element_fire: number;
  m_my_element_wind: number;
  m_my_element_poison: number;
  m_my_element_holy: number;
  m_my_element_dark: number;
  m_my_element_ghost: number;
  m_my_element_undead: number;

  m_element_all: number;
  m_element_neutral: number;
  m_element_water: number;
  m_element_earth: number;
  m_element_fire: number;
  m_element_wind: number;
  m_element_poison: number;
  m_element_holy: number;
  m_element_dark: number;
  m_element_ghost: number;
  m_element_undead: number;

  m_race_all: number;
  m_race_formless: number;
  m_race_undead: number;
  m_race_brute: number;
  m_race_plant: number;
  m_race_insect: number;
  m_race_fish: number;
  m_race_demon: number;
  m_race_demihuman: number;
  m_race_angel: number;
  m_race_dragon: number;
  m_race_player_human: number;
  m_race_player_doram: number;

  m_class_all: number;
  m_class_normal: number;
  m_class_boss: number;

  m_pene_class_all: number;
  m_pene_class_boss: number;
  m_pene_class_normal: number;

  m_pene_race_all: number;
  m_pene_race_undead: number;
  m_pene_race_plant: number;
  m_pene_race_insect: number;
  m_pene_race_formless: number;
  m_pene_race_fish: number;
  m_pene_race_dragon: number;
  m_pene_race_player_human: number;
  m_pene_race_player_doram: number;
  m_pene_race_demon: number;
  m_pene_race_demihuman: number;
  m_pene_race_brute: number;
  m_pene_race_angel: number;

  pene_mres: number;
  pene_mres_race_formless: number;
  pene_mres_race_undead: number;
  pene_mres_race_brute: number;
  pene_mres_race_plant: number;
  pene_mres_race_insect: number;
  pene_mres_race_fish: number;
  pene_mres_race_demon: number;
  pene_mres_race_demihuman: number;
  pene_mres_race_angel: number;
  pene_mres_race_dragon: number;
  pene_mres_race_player_human: number;
  pene_mres_race_player_doram: number;

  // --- Defender-side reductions (PVP) --------------------------------------
  // These describe the reduction the DEFENDER's gear grants against incoming
  // damage. They aggregate on the target's own totalEquipStatus and are only
  // consumed when a player target is active (see docs/pvp.md §4). The suffix is
  // the ATTACKER's race/element/size/class. Percentages (0-100).
  dmg_taken_physical: number;
  dmg_taken_magical: number;
  dmg_taken_all: number;
  /** Long-ranged physical damage reduction (Gazeti-card family). Only applied
   *  vs a ranged physical hit (see core/pvp.ts `isRanged`). Percentage (0-100). */
  dmg_taken_range: number;
  /** Aura Sagrada: a cut of the finished ranged physical damage, multiplied over every gear
   *  category instead of added to one (docs/pvp.md §4). Percentage (0-100). */
  dmg_taken_range_final: number;
  /** Chance (0-100) of not taking a hit at all: Bloqueio against physical attacks,
   *  Prestígio Divino against magic. Weighs the expected damage, never the min and max. */
  block_chance_physical: number;
  block_chance_magical: number;

  /** Element and race resistances limited to physical or magical incoming damage. */
  subele_all_physical: number;
  subele_all_magical: number;
  subele_neutral_physical: number;
  subele_neutral_magical: number;
  subele_water_physical: number;
  subele_water_magical: number;
  subele_earth_physical: number;
  subele_earth_magical: number;
  subele_fire_physical: number;
  subele_fire_magical: number;
  subele_wind_physical: number;
  subele_wind_magical: number;
  subele_poison_physical: number;
  subele_poison_magical: number;
  subele_holy_physical: number;
  subele_holy_magical: number;
  subele_dark_physical: number;
  subele_dark_magical: number;
  subele_ghost_physical: number;
  subele_ghost_magical: number;
  subele_undead_physical: number;
  subele_undead_magical: number;
  subrace_all_physical: number;
  subrace_all_magical: number;
  subrace_formless_physical: number;
  subrace_formless_magical: number;
  subrace_undead_physical: number;
  subrace_undead_magical: number;
  subrace_brute_physical: number;
  subrace_brute_magical: number;
  subrace_plant_physical: number;
  subrace_plant_magical: number;
  subrace_insect_physical: number;
  subrace_insect_magical: number;
  subrace_fish_physical: number;
  subrace_fish_magical: number;
  subrace_demon_physical: number;
  subrace_demon_magical: number;
  subrace_demihuman_physical: number;
  subrace_demihuman_magical: number;
  subrace_angel_physical: number;
  subrace_angel_magical: number;
  subrace_dragon_physical: number;
  subrace_dragon_magical: number;
  subrace_player_human_physical: number;
  subrace_player_human_magical: number;
  subrace_player_doram_physical: number;
  subrace_player_doram_magical: number;

  subele_all: number;
  subele_neutral: number;
  subele_water: number;
  subele_earth: number;
  subele_fire: number;
  subele_wind: number;
  subele_poison: number;
  subele_holy: number;
  subele_dark: number;
  subele_ghost: number;
  subele_undead: number;

  subsize_all: number;
  subsize_s: number;
  subsize_m: number;
  subsize_l: number;

  /** Size resistance that only cuts physical damage ("Resistência física a ... tamanho"). */
  subsize_all_physical: number;
  subsize_s_physical: number;
  subsize_m_physical: number;
  subsize_l_physical: number;

  /** Size resistance that only cuts magical damage ("Resistência mágica a ... tamanho"). */
  subsize_all_magical: number;
  subsize_s_magical: number;
  subsize_m_magical: number;
  subsize_l_magical: number;

  subclass_all: number;
  subclass_normal: number;
  subclass_boss: number;

  subrace_all: number;
  subrace_formless: number;
  subrace_undead: number;
  subrace_brute: number;
  subrace_plant: number;
  subrace_insect: number;
  subrace_fish: number;
  subrace_demon: number;
  subrace_demihuman: number;
  subrace_angel: number;
  subrace_dragon: number;
  subrace_player_human: number;
  subrace_player_doram: number;

  // Other from skill
  forceCri?: number;
  magnumBreakPsedoBonus?: number;
  magnumBreakClearEDP?: number;
  vctBySkill?: number;
  // [key: string]: number;
}
