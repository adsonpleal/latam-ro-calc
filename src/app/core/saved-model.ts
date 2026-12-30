import { MAX_OPTION_NUMBER } from '../constants/item-option-number.enum';
import { MainModel } from '../models/main.model';
import { createMainModel } from '../utils/create-main-model';
import { normalizeRotation } from './rotation';
import { normalizeRotationTabs } from './rotation-tabs';
import { sanitizeSlotColors } from './slot-colors';
import { normalizeSkillFormulaVersion } from '../skills/skill-formula-version';

/**
 * The ceilings the Cura panel's two target fields and their stored values agree on. A
 * percentage no item comes near, and an HP máx. an order of magnitude above the sheet of
 * a geared fourth class — both are there to keep a hand-edited token from storing a
 * number the panel would then print.
 */
export const MAX_HEAL_RECEIVED = 1000;
export const MAX_HEAL_TARGET_HP = 10_000_000;

/** Whole numbers in range under numeric keys, and nothing else. Which ids and how many of
 *  each the rules allow is `normalizeRosBuild`'s to say, with the tree and the store at hand. */
const countMap = (raw: unknown, key: RegExp, max: number): Record<string, number> =>
  Object.fromEntries(Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {})
    .map(([id, count]) => [id, Math.min(max, Math.floor(Number(count)))] as const)
    .filter(([id, count]) => key.test(id) && count > 0));

/** The RO Stars fields of a stored build. A normal build has none, whatever its save says. */
function sanitizeRosFields(raw: Pick<MainModel, 'rosMode' | 'rosSkillTree' | 'rosCart'>): Pick<MainModel, 'rosMode' | 'rosSkillTree' | 'rosCart'> {
  if (Number(raw.rosMode) !== 1) return { rosMode: 0, rosSkillTree: {}, rosCart: {} };

  return { rosMode: 1, rosSkillTree: countMap(raw.rosSkillTree, /^\d{1,5}$/, 10), rosCart: countMap(raw.rosCart, /^\d{1,7}(:\d)?$/, 999) };
}

/**
 * Turn a stored build — a share token's sparse delta, the `ro-set` autosave, a named
 * save or an imported replay — into a complete `MainModel`: every field the save does
 * not carry is left at its `createMainModel()` default, and the old storage shapes are
 * migrated.
 *
 * Every restore path goes through this, so a migration written here reaches all of
 * them at once.
 */
export function normalizeSavedModel(savedData: Record<string, any> | null | undefined): MainModel {
  const rawModel = createMainModel();
  if (!savedData) return rawModel;

  // `rawModel` is already a complete sheet of defaults, so a field the save does not
  // carry is simply left alone. Reading the fallback from a second, longer-lived model
  // is what used to hand every build the *same* object for an object-valued default —
  // one build's map would then follow the next one loaded. Leaving the default in place
  // makes it fresh by construction, for objects and arrays alike.
  for (const key of Object.keys(rawModel)) {
    const savedValue = savedData[key];

    if (Array.isArray(rawModel[key])) {
      if (Array.isArray(savedValue)) rawModel[key] = savedValue;
    } else if (savedValue != null) {
      rawModel[key] = savedValue;
    }
  }

  const rawOptionTxts = [] as string[];
  // migrate
  for (let i = 0; i <= MAX_OPTION_NUMBER; i++) {
    if (rawModel.rawOptionTxts[i]) {
      rawOptionTxts[i] = rawModel.rawOptionTxts[i];
    }
  }
  for (let i = 51; i <= 56; i++) {
    if (rawModel.rawOptionTxts[i]) {
      rawOptionTxts[i - 31] = rawModel.rawOptionTxts[i];
    }
  }

  rawModel.rawOptionTxts = rawOptionTxts;

  const mapPhamacy = {
    2: 100232,
    3: 100233,
  };
  const p = mapPhamacy[rawModel?.skillBuffMap['Special Pharmacy']];
  if (Boolean(p) && Array.isArray(rawModel.consumables)) {
    if (!rawModel.consumables.includes(p)) {
      rawModel.consumables.push(p);
    }
  }

  // `consumables2` used to be one stat food per stat, indexed by stat, so a build saved
  // back then carries `null` where a stat was left empty. A stat's stick and its dish
  // stack in game, so it is a plain set of chosen food ids now — and the ids an old build
  // carries are already exactly that set, which is why dropping the holes is the whole
  // migration: the same link loads the same buffs.
  rawModel.consumables2 = [...new Set(rawModel.consumables2.filter(Boolean))];

  // A build saved before rotations existed carries no `rotation` key, arrives as [],
  // and becomes a rotation of one holding its selectedAtkSkill.
  rawModel.rotation = normalizeRotation(rawModel.rotation, rawModel.selectedAtkSkill);

  // The comparison strip. A build with a single rotation — every build saved before the
  // strip existed among them — comes back with no tabs at all, which is what one tab is.
  const tabs = normalizeRotationTabs(rawModel.rotationTabs, rawModel.rotationTab);
  rawModel.rotationTabs = tabs.tabs;
  rawModel.rotationTab = tabs.tab;

  // The Cura panel's rotation goes through the same two gates, with no fallback skill: an
  // empty heal rotation is the state the panel opens in. Which skills survive is decided
  // when the panel reads it, against the class that is loaded by then.
  rawModel.healRotation = normalizeRotation(rawModel.healRotation);
  const healTabs = normalizeRotationTabs(rawModel.healRotationTabs, rawModel.healRotationTab);
  rawModel.healRotationTabs = healTabs.tabs;
  rawModel.healRotationTab = healTabs.tab;
  rawModel.healTargetReceived = Math.max(0, Math.min(MAX_HEAL_RECEIVED, Math.floor(Number(rawModel.healTargetReceived)) || 0));
  rawModel.healTargetMaxHp = Math.max(0, Math.min(MAX_HEAL_TARGET_HP, Math.floor(Number(rawModel.healTargetMaxHp)) || 0));

  // Validation, not defaulting: the loop above already restores an absent map. This is
  // the one gate a hand-edited share token passes through, so a slot key the grid does
  // not draw or a colour outside the palette is dropped rather than stored.
  rawModel.slotColors = sanitizeSlotColors(rawModel.slotColors);
  const ros = sanitizeRosFields(rawModel);
  rawModel.rosMode = ros.rosMode;
  rawModel.rosSkillTree = ros.rosSkillTree;
  rawModel.rosCart = ros.rosCart;
  rawModel.skillFormulaVersion = normalizeSkillFormulaVersion(rawModel.skillFormulaVersion);

  return rawModel;
}
