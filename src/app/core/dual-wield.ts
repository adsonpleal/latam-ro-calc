import { ClassName } from '../jobs/_class-name';

/**
 * Dual wielding: the two hands of a character carrying a weapon in each.
 *
 * A normal attack made with two weapons is **two strikes**, not one bigger one. rAthena
 * keeps them as two separate damage values for the whole of the weapon-attack path —
 * `wd->damage` for the right hand and `wd->damage2` for the left — and scales each by its
 * own hand's rate at the end, in `battle_calc_attack_left_right_hands`
 * (src/map/battle.cpp):
 *
 *     } else if(is_attack_left_handed(src, skill_id) && sd->status.weapon != W_KATAR) {
 *       if(is_attack_right_handed(src, skill_id) && wd->damage) {
 *         ... else if(sd->class_ == MAPID_KAGEROUOBORO) {
 *           skill = pc_checkskill(sd,KO_RIGHT);
 *           ATK_RATER(wd->damage, 70 + (skill * 10))
 *       if(wd->damage2) {
 *         ... else if(sd->class_ == MAPID_KAGEROUOBORO) {
 *           skill = pc_checkskill(sd,KO_LEFT);
 *           ATK_RATEL(wd->damage2, 50 + (skill * 10))
 *
 * with `ATK_RATER(damage, a) { (damage) = (damage) * (a) / 100; }`. The thief line runs
 * the same two statements with `AS_RIGHT` (50 + lv*10) and `AS_LEFT` (30 + lv*10).
 *
 * Two consequences the engine has to honour:
 *
 * 1. **Picking up a second weapon costs the main hand.** Unlearned, the right hand drops
 *    to 70% (Kagerou/Oboro) or 50% (thief line) of what it would hit for alone. That is
 *    what the masteries "recover", in the client's own words — *"Recupera o ATQ perdido da
 *    mão direita ao equipar duas armas"* — and at Lv4/Lv5 the Kagerou pair goes past where
 *    it started: *"Do nível 4 em diante, há um bônus maior do que usar uma única arma"*
 *    (client, skill 3002; the English copy says "it also increases your ATK past the
 *    single-wield limit"). Single wielding is the 100% baseline and never passes through
 *    here at all.
 *
 * 2. **Only normal attacks.** The whole block above sits behind `is_attack_left_handed()`,
 *    which opens with `if(!skill_id)` under the comment *"Skills ALWAYS use ONLY your
 *    right-hand weapon (tested on Aegis 10.2)"*. A physical skill therefore takes neither
 *    the penalty nor the mastery, and never swings the off hand — so nothing in this file
 *    may reach the skill path.
 *
 * The per-level percentages themselves live in the job files, as the dropdown bonus values
 * `weapon_right` / `weapon_left`, because they are what the client prints in each class's
 * own skill tooltip. This module only supplies the *unlearned* rate, which no tooltip
 * states and which no bonus key can carry (an unlearned passive contributes nothing).
 */

/** The rate each hand attacks at while dual wielding with the mastery unlearned, in percent. */
export interface UnlearnedHandRates {
  right: number;
  left: number;
}

/**
 * `70 + (skill * 10)` and `50 + (skill * 10)` at `skill = 0`, for the Kagerou/Oboro branch
 * (`sd->class_ == MAPID_KAGEROUOBORO`), and `50 + (skill * 10)` / `30 + (skill * 10)` at
 * `skill = 0` for the thief branch (`(sd->class_&MAPID_FIRSTMASK) == MAPID_THIEF`).
 */
const KAGEROU_OBORO_UNLEARNED: UnlearnedHandRates = { right: 70, left: 50 };
const THIEF_UNLEARNED: UnlearnedHandRates = { right: 50, left: 30 };

/**
 * Keyed by class rather than derived from the mastery dropdowns, because the rate applies
 * whether or not the character ever learned them. The classes listed here are exactly the
 * ones that can fill the off hand at all — see `AllowLeftWeaponMapper`, which carries the
 * bROWiki quote naming them.
 */
const UNLEARNED_RATES_BY_CLASS: Partial<Record<ClassName, UnlearnedHandRates>> = {
  [ClassName.Assassin]: THIEF_UNLEARNED,
  [ClassName.AssassinCross]: THIEF_UNLEARNED,
  [ClassName.GuillotineCross]: THIEF_UNLEARNED,
  [ClassName.ShadowCross]: THIEF_UNLEARNED,

  [ClassName.Kagerou]: KAGEROU_OBORO_UNLEARNED,
  [ClassName.Shinkiro]: KAGEROU_OBORO_UNLEARNED,
  [ClassName.Oboro]: KAGEROU_OBORO_UNLEARNED,
  [ClassName.Shiranui]: KAGEROU_OBORO_UNLEARNED,
};

export const getUnlearnedHandRates = (className: ClassName): UnlearnedHandRates =>
  UNLEARNED_RATES_BY_CLASS[className] ?? KAGEROU_OBORO_UNLEARNED;

export interface HandRateInput {
  className: ClassName;
  /** `totalBonus.weapon_right` — the percentage the learned Right Hand Mastery states. */
  learnedRight?: number;
  /** `totalBonus.weapon_left` — the percentage the learned Left Hand Mastery states. */
  learnedLeft?: number;
}

export interface HandRates {
  /** Multiplier on the main hand's strike, 1 when not dual wielding. */
  right: number;
  /** Multiplier on the off hand's strike. */
  left: number;
  /** The same two as the percentages the client's tooltips print, for the UI. */
  rightPercent: number;
  leftPercent: number;
}

/**
 * The two multipliers for a character who *is* dual wielding. The caller decides whether
 * that is the case — see `isDualWielding` — because single wielding never enters this
 * branch in rAthena and so takes no rate at all, not even 100%.
 *
 * A learned mastery replaces the unlearned rate outright rather than adding to it: the
 * dropdown value already is the final percentage the client prints (Lv1 of the Kagerou
 * right hand is 80%, not +80% on top of 70%).
 */
/** One hand's share of a dual-wield normal attack, as the damage path consumes it. */
export interface BasicAttackHand {
  /** The multiplier this hand's finished damage is scaled by. */
  rate: number;
  /** The same figure as the client's tooltip prints it, for the formula graph. */
  percent: number;
  label: string;
  isOffHand: boolean;
}

export const getHandRates = (input: HandRateInput): HandRates => {
  const { className, learnedRight, learnedLeft } = input;
  const unlearned = getUnlearnedHandRates(className);
  const rightPercent = learnedRight || unlearned.right;
  const leftPercent = learnedLeft || unlearned.left;

  return { right: rightPercent / 100, left: leftPercent / 100, rightPercent, leftPercent };
};
