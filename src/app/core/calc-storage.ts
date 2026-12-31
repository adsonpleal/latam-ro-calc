/**
 * Persisted calculator preferences (Aliviar level, compare state, slot colours).
 * Wraps a `localStorage`-shaped backend behind an interface so the parsing/validation
 * can be unit-tested with a fake store and so the engine layer never references the `localStorage` global directly.
 */
import { MAX_RELIEVE_LEVEL } from '../constants/monster-relieve';
import { CompareState, sanitizeCompareState } from './compare-state';
import { CraftingPlan, emptyCraftingPlan, sanitizeCraftingPlan } from './crafting-plan';
import { SlotColorLabels, sanitizeSlotColorLabels } from './slot-colors';
import { sanitizeShareBattle } from './share-codec';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const RELIEVE_LEVEL_KEY = 'monsterRelieve';
/**
 * Where each mode keeps the build on screen and its comparison. The only place that names
 * these keys: a RO Stars build that reached `ro-set` would overwrite somebody's own build.
 */
const AUTOSAVE_KEYS = {
  normal: { build: 'ro-set', compare: 'ro-set-compare' },
  ros: { build: 'ro-set-ros', compare: 'ro-set-compare-ros' },
} as const;
const MODE_KEY = 'ro-mode';
const ROS_TARGET_KEY = 'ro-ros-target';
const autosaveKeys = (isRos: boolean) => isRos ? AUTOSAVE_KEYS.ros : AUTOSAVE_KEYS.normal;
const SLOT_COLOR_LABELS_KEY = 'ro-color-labels';
const SLOT_COLOR_SEEN_KEY = 'ro-color-seen';
const CRAFTING_PLAN_KEY = 'ro-crafting';

/** Who the RO Stars build on screen is being measured against. */
export interface RosTarget {
  /** The build a share link brought. It is no save of this browser's, so it is kept whole. */
  linked?: { preset: Record<string, any>; name?: string };
  /** Id of the target picked, a save's or the linked one's. */
  picked?: string;
}

const sanitizeRosTarget = (raw: any): RosTarget => {
  const battle = sanitizeShareBattle({ opponent: raw?.linked?.preset, opponentName: raw?.linked?.name });
  return {
    ...(battle?.opponent ? { linked: { preset: battle.opponent, name: battle.opponentName } } : {}),
    ...(typeof raw?.picked === 'string' ? { picked: raw.picked } : {}),
  };
};

export class CalcStorage {
  constructor(private readonly storage: StorageLike) {}

  /**
   * Read a JSON key through a sanitizer, answering `fallback` when it is missing, corrupt
   * or unusable. Every value this class holds is written by the app and read back on the
   * next visit, so a browser carrying a half-written or hand-edited key must not take the
   * page down with it — the contract is stated once here rather than in each reader.
   */
  private readJson<T>(key: string, sanitize: (raw: unknown) => T, fallback: T): T {
    try {
      const raw = this.storage.getItem(key);
      return raw == null ? fallback : sanitize(JSON.parse(raw));
    } catch (error) {
      console.error(error);
      return fallback;
    }
  }

  private writeJson(key: string, value: unknown): void {
    this.storage.setItem(key, JSON.stringify(value));
  }

  /**
   * The Aliviar level chosen for the target, 0 when off. Lives here rather than on the
   * build model because it describes the *target*, like the selected monster itself —
   * the same reason `monster` is a plain localStorage key and not a preset field.
   * Anything outside 0..MAX_RELIEVE_LEVEL reads back as 0.
   */
  readRelieveLevel(): number {
    const level = Number(this.storage.getItem(RELIEVE_LEVEL_KEY));
    if (!Number.isInteger(level) || level < 0 || level > MAX_RELIEVE_LEVEL) return 0;

    return level;
  }

  writeRelieveLevel(level: number): void {
    this.storage.setItem(RELIEVE_LEVEL_KEY, String(level));
  }

  /** Whether the app was last left in RO Stars mode. */
  readRosMode(): boolean {
    return this.storage.getItem(MODE_KEY) === 'ros';
  }

  /** Written only when it changes, so a browser that never turned ROS on never gets the key. */
  writeRosMode(isRos: boolean): void {
    if (this.readRosMode() !== isRos) this.storage.setItem(MODE_KEY, isRos ? 'ros' : 'normal');
  }

  /** The autosaved build of one mode, as the JSON text it was stored as. */
  readBuild(isRos: boolean): string | null {
    return this.storage.getItem(autosaveKeys(isRos).build);
  }

  /** Autosave a build. The build says which mode it belongs to; no caller gets to choose. */
  writeBuild(preset: { rosMode?: number }): void {
    this.storage.setItem(autosaveKeys(preset.rosMode === 1).build, JSON.stringify(preset));
  }

  /**
   * The "comparar slot" comparison paired with a mode's autosave, so it can be
   * restored on refresh. `null` when nothing valid is stored (or the comparison
   * was cleared).
   */
  readCompareState(isRos = false): CompareState | null {
    return this.readJson(autosaveKeys(isRos).compare, sanitizeCompareState, null);
  }

  /** Persist (or clear, when passed a null/empty state) the current comparison. */
  writeCompareState(state: CompareState | null, isRos = false): void {
    this.writeJson(autosaveKeys(isRos).compare, sanitizeCompareState(state));
  }

  /** The target of the RO Stars autosave: like the build, it is still there after a refresh. */
  readRosTarget(): RosTarget {
    return this.readJson(ROS_TARGET_KEY, sanitizeRosTarget, {});
  }

  writeRosTarget(target: RosTarget): void {
    this.writeJson(ROS_TARGET_KEY, sanitizeRosTarget(target));
  }

  /**
   * Whether another tab writing `key` changes what a refresh of this one opens. Two normal
   * tabs share one autosave by design, so there only the mode counts.
   */
  static isAutosaveKey(key: string | null, isRos: boolean): boolean {
    return key === MODE_KEY || (isRos && (key === ROS_TARGET_KEY || key === AUTOSAVE_KEYS.ros.build || key === AUTOSAVE_KEYS.ros.compare));
  }

  /**
   * The names this browser gave the slot-highlight colours.
   *
   * Deliberately here and not on the build model: which colour a slot wears is part
   * of the build and travels with it, but what "Azul" means is one person's
   * convention. Sharing it would rename the colours in the reader's own simulation,
   * so this key never enters a preset, a named save or a share token.
   */
  readSlotColorLabels(): SlotColorLabels {
    return this.readJson(SLOT_COLOR_LABELS_KEY, sanitizeSlotColorLabels, {});
  }

  writeSlotColorLabels(labels: SlotColorLabels): void {
    this.writeJson(SLOT_COLOR_LABELS_KEY, sanitizeSlotColorLabels(labels));
  }

  /**
   * Whether the slot-highlight button has ever been opened on this browser. The hint
   * that points at it is shown only while this is false, so it introduces the feature
   * once and then stops — it is a nudge, not a setting.
   */
  readSlotColorSeen(): boolean {
    return this.storage.getItem(SLOT_COLOR_SEEN_KEY) === '1';
  }

  markSlotColorSeen(): void {
    this.storage.setItem(SLOT_COLOR_SEEN_KEY, '1');
  }

  /**
   * The Criação panel's list, the learned levels it was told about and the prices typed
   * into its Configurações dialog — card uEik1SuGqvMlFbPEiPHH.
   *
   * Here and not on the build model for the reason `crafting-plan.ts` states at length:
   * what a material costs on this server is one person's market reading, so it must not
   * travel in a share token nor be overwritten by someone else's build.
   */
  readCraftingPlan(): CraftingPlan {
    return this.readJson(CRAFTING_PLAN_KEY, sanitizeCraftingPlan, emptyCraftingPlan());
  }

  /** Stores the plan and answers what was actually kept, so no caller sanitizes it twice. */
  writeCraftingPlan(plan: CraftingPlan): CraftingPlan {
    const kept = sanitizeCraftingPlan(plan);
    this.writeJson(CRAFTING_PLAN_KEY, kept);
    return kept;
  }
}
