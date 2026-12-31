/**
 * The build contract agents speak: a share link as the base, sparse overrides on top,
 * or a build from scratch.
 */
import { z } from 'zod';
import { MainItemWithRelations } from 'src/app/constants/item-type.enum';
import { CharacterBase } from 'src/app/jobs/_character-base.abstract';
import { MainModel } from 'src/app/models/main.model';
import { createMainModel, toRawOptionTxtList } from 'src/app/utils';
import { ClassInfo } from '../data/class-registry';
import { Dataset } from '../data/dataset';
import { JobBuffs } from 'src/app/constants/job-buffs';
import { EQUIPMENT_SLOTS } from 'src/app/app-config/equipment-slots';
import { closest } from '../data/text';
import { applyJobBonus, applySkillMaps, clampLevels, resolveAtkSkill } from './derive';
import { applyPreset } from './preset';
import { parseShare } from './share';
import { normalizeRosBuild, ROS_TOTAL_POINTS } from 'src/app/ros/ros-runtime';
import { ROS_JOB_LEVEL, ROS_LEVEL, rosClassOf } from 'src/app/ros/ros-rules';
import { TRAIT_KEYS } from 'src/app/constants/trait-keys';
import { CustomItemDefinition, validateCustomItems } from 'src/app/core/custom-items';
import { ItemModel } from 'src/app/models/item.model';
import { ShareBattle } from 'src/app/core/share-codec';

export const STAT_KEYS = ['str', 'agi', 'vit', 'int', 'dex', 'luk', 'pow', 'sta', 'wis', 'spl', 'con', 'crt'] as const;

/** Every model field name, taken from the model factory itself. */
const MODEL_KEYS = new Set(Object.keys(createMainModel()));

/** The main equipment slots — the ones the app can compare, each with its own relations. */
export const MAIN_ITEM_SLOTS: readonly string[] = Object.keys(MainItemWithRelations);

/** A main slot's card/enchant keys, empty for slots that have none. */
export const relatedItemKeys = (slot: string): readonly string[] => (MainItemWithRelations as Record<string, string[]>)[slot] ?? [];

/**
 * The model keys that hold an item id — every main slot plus its cards/enchants.
 * Taken from `MainItemWithRelations` rather than pattern-matched, so a new slot is
 * picked up automatically and `*Refine`/`*Grade` are excluded by construction.
 */
export const ITEM_ID_KEYS: readonly string[] = [
  ...MAIN_ITEM_SLOTS,
  ...Object.values(MainItemWithRelations).flat(),
] as string[];

export const buildInputSchema = z
  .strictObject({
    share: z
      .string()
      .optional()
      .describe('Link de compartilhamento do simulador (URL completa, encurtada, fragmento antigo #/?b=… ou o token puro). Base da build.'),
    preset: z.record(z.string(), z.unknown()).optional().describe('Preset bruto, alternativa ao `share`.'),
    customItems: z.array(z.record(z.string(), z.unknown())).max(20).optional().describe('Definições de itens personalizados usadas apenas nesta requisição.'),

    class: z.number().int().optional().describe('Id interno da classe (ex.: 4261 Elementalista). Veja list_classes.'),
    level: z.number().int().min(1).max(300).optional(),
    jobLevel: z.number().int().min(1).max(70).optional(),
    stats: z
      // 300 is a sanity guard, not a game rule: the pickers stop at 130 base / 100
      // trait, but a share link or a replay import can legitimately carry more, and
      // validating tighter than the app itself loads would reject valid builds.
      .strictObject(Object.fromEntries(STAT_KEYS.map((k) => [k, z.number().int().min(0).max(300).optional()])) as Record<string, z.ZodOptional<z.ZodNumber>>)
      .optional()
      .describe('Atributos base alocados. POD/STA/SAB/FEI/CON/CRV só valem para classes de 4ª.'),

    gear: z
      .record(z.string(), z.union([z.number().int(), z.string(), z.null()]))
      .optional()
      .describe(
        'Equipamentos por slot: weapon, weaponRefine (0-18; 0-10 nos shadow), weaponGrade ("D" a "A"), weaponCard1..4, weaponEnchant0..3, headUpper, armor, shield, garment, boot, accLeft, accRight, shadow*, costume*, ammo, pet. Use null para limpar. item_options lista o que cada peça aceita.',
      ),

    atkSkill: z.string().optional().describe('Habilidade ofensiva no formato "Nome==Nível" (ex.: "Arrow Storm==10"). Veja list_skills.'),
    ros: z.boolean().optional().describe('true = build do modo ROS (torneio RO Stars): nível 170/60, 13 classes, só itens da loja do torneio, 20.000.000 z. Um link feito nesse modo já vem com ele.'),
    skillTree: z.record(z.string(), z.number().int().min(0)).optional().describe('Só no modo ROS: id da habilidade → nível. Veja list_skills com `kind: "tree"`. Vazia, nada é limitado.'),
    cart: z.record(z.string(), z.number().int().min(0)).optional().describe('Só no modo ROS: id do consumível ou suprimento → quantidade a comprar. O que a build usa já entra na conta.'),

    skills: z
      .strictObject({
        active: z.record(z.string(), z.number()).optional(),
        passive: z.record(z.string(), z.number()).optional(),
        buffs: z.record(z.string(), z.number()).optional(),
      })
      .optional()
      .describe('Níveis por NOME da habilidade (nunca por posição).'),

    options: z.record(z.string(), z.string().nullable()).optional().describe('Bônus aleatórios por número de slot, no formato "attr:valor". Números: 0-2 weapon, 3-5 leftWeapon, 6-7 e 40 shield, 8-9 headUpper, 10-11 e 29 headMiddle, 36-37 headLower, 12-13 e 28 armor, 14-15 e 41 garment, 38-39 boot, 16-17 accRight, 18-19 accLeft; 1º/2º dos shadow: 20/30 weapon, 21/31 armor, 22/32 shield, 23/33 boot, 24/34 earring, 25/35 pendant.'),
    consumables: z.array(z.number().int()).optional(),
    aspdPotion: z.number().int().optional(),
    propertyAtk: z.string().optional().describe('Elemento do ataque (conversor/endow).'),
  })
  .describe('Build a calcular. Sem `share`/`preset`, parte de uma build vazia com os overrides aplicados.');

export type BuildInput = z.infer<typeof buildInputSchema>;

export interface ResolvedBuild {
  model: MainModel & Record<string, any>;
  char: CharacterBase;
  classInfo: ClassInfo | undefined;
  /** Non-fatal problems worth telling the agent about (unknown item ids, etc.). */
  warnings: string[];
  items: Record<number, ItemModel>;
  customItems: CustomItemDefinition[];
  /** What the build's own share link was simulated against; null when it came from anywhere else. */
  battle: ShareBattle | null;
}

/** Apply the sparse overrides onto a model produced by `applyPreset`. */
function applyOverrides(model: any, input: BuildInput, warnings: string[], dataset: Dataset, items: Record<number, ItemModel>): void {
  if (input.class !== undefined) model.class = input.class;
  if (input.level !== undefined) model.level = input.level;
  if (input.jobLevel !== undefined) model.jobLevel = input.jobLevel;
  if (input.propertyAtk !== undefined) model.propertyAtk = input.propertyAtk;
  if (input.atkSkill !== undefined) model.selectedAtkSkill = input.atkSkill;
  if (input.aspdPotion !== undefined) model.aspdPotion = input.aspdPotion;
  if (input.consumables) model.consumables = [...input.consumables];
  if (input.skillTree) model.rosSkillTree = { ...model.rosSkillTree, ...input.skillTree };
  if (input.cart) model.rosCart = { ...model.rosCart, ...input.cart };

  for (const [stat, value] of Object.entries(input.stats ?? {})) {
    if (value !== undefined) model[stat] = value;
  }

  for (const [slot, value] of Object.entries(input.gear ?? {})) {
    if (!MODEL_KEYS.has(slot)) {
      warnings.push(`Slot desconhecido "${slot}" ignorado.`);
      continue;
    }
    model[slot] = value === null ? 0 : value;
  }

  for (const [slot, txt] of Object.entries(input.options ?? {})) {
    const index = Number(slot);
    if (!Number.isInteger(index) || index < 0) {
      warnings.push(`Slot de bônus aleatório inválido "${slot}" ignorado.`);
      continue;
    }
    model.rawOptionTxts[index] = txt;
  }

  // Skill overrides go through the name-keyed maps, which applySkillMaps then turns
  // into the positional arrays the engine reads.
  if (input.skills?.active) model.activeSkillMap = { ...model.activeSkillMap, ...input.skills.active };
  if (input.skills?.passive) model.passiveSkillMap = { ...model.passiveSkillMap, ...input.skills.passive };
  if (input.skills?.buffs) model.skillBuffMap = { ...model.skillBuffMap, ...input.skills.buffs };

  // An id the calculator has no record for is silently ignored by loadItemFromModel,
  // and ~6,6k LATAM items legitimately fall in that bucket — so say so out loud.
  for (const key of ITEM_ID_KEYS) {
    const id = model[key];
    if (typeof id !== 'number' || id <= 0 || items[id]) continue;
    const latamName = dataset.latamExtra[id]?.name;
    warnings.push(
      latamName
        ? `Item ${id} ("${latamName}") existe no LATAM mas ainda não está no banco do calculador — ignorado em ${key}.`
        : `Item ${id} desconhecido — ignorado em ${key}.`,
    );
  }
}

/** The engine indexes its refine table with this value, so one past the end is a crash, not a number. */
function assertRefines(model: any): void {
  for (const { key } of EQUIPMENT_SLOTS) {
    const refine = model[`${key}Refine`];
    if (refine === undefined || refine === null) continue;
    if (!Number.isInteger(refine) || refine < 0 || refine > 18) throw new Error(`${key}Refine: ${JSON.stringify(refine)} não é um refino válido. Use um inteiro de 0 a 18 (0 a 10 nos equipamentos sombrios).`);
  }
}

/** Every `Name==Level` the class accepts as its attack skill. */
const atkSkillValues = (char: CharacterBase): string[] =>
  char.atkSkills.flatMap((a: any) => [a.value, ...(Array.isArray(a.values) ? a.values : []), ...(a.levelList ?? []).map((lv: any) => lv.value)]).filter(Boolean);

/** applySkillMaps drops a name or level it does not know; the caller has to hear about it. */
function checkSkillNames(input: BuildInput, char: CharacterBase, warnings: string[]): void {
  for (const [kind, defs] of [['active', char.activeSkills], ['passive', char.passiveSkills], ['buffs', JobBuffs]] as const) {
    for (const [name, level] of Object.entries(input.skills?.[kind] ?? {})) {
      const def = (defs as any[]).find((d) => d.name === name);
      if (!def) {
        const near = closest(name, (defs as any[]).map((d) => d.name));
        warnings.push(`skills.${kind}: "${name}" não existe para esta classe e foi ignorada${near.length ? `. Parecidas: ${near.join(', ')}` : ''}.`);
      } else if (!def.dropdown.some((o: any) => o.value === level)) {
        warnings.push(`skills.${kind}: ${name} não tem o nível ${level} e ficou em 0. Níveis: ${def.dropdown.map((o: any) => o.value).join(', ')}.`);
      }
    }
  }
}

/**
 * A build made in RO Stars mode, held to the tournament's rules: the same gate the site
 * puts it through, so both read the same build out of the same link.
 */
function resolveRosBuild(asked: MainModel, input: BuildInput, dataset: Dataset, warnings: string[]): { model: MainModel; items: Record<number, ItemModel> } {
  const ros = dataset.ros();
  const model = normalizeRosBuild(asked, ros);

  for (const key of ITEM_ID_KEYS) {
    if (asked[key] && !model[key]) warnings.push(`${key}: ${ros.items[asked[key]]?.name ?? `item ${asked[key]}`} não vale no modo ROS e foi retirado.`);
  }
  for (const { key } of EQUIPMENT_SLOTS) {
    const [from, to] = [Number(asked[`${key}Refine`]) || 0, Number(model[`${key}Refine`]) || 0];
    if (model[key] && from > to) warnings.push(`${key}Refine: o limite no modo ROS é +${to}; a build pedia +${from}.`);
  }
  const className = (id: number) => dataset.classes.get(id)?.name ?? `classe ${id}`;
  if (asked.class !== model.class) warnings.push(`${className(asked.class)} não joga o modo ROS; calculado como ${className(model.class)}.`);
  const fixed = (['level', 'jobLevel'] as const).filter((key) => input[key] !== undefined && input[key] !== model[key]);
  if (fixed.length) warnings.push(`O modo ROS é sempre nível ${ROS_LEVEL}/${ROS_JOB_LEVEL}; ${fixed.join(' e ')} foi ignorado.`);
  if (TRAIT_KEYS.some((key) => Number(input.stats?.[key]) > 0)) warnings.push('O modo ROS não tem atributos de talento; foram zerados.');
  if (Object.keys(input.options ?? {}).length) warnings.push('O modo ROS não tem bônus aleatórios; foram retirados.');
  if (input.customItems?.length) warnings.push('O modo ROS não aceita itens personalizados; foram retirados.');
  const tree = ros.treeOf(model.class);
  const lost = Object.entries(asked.rosSkillTree ?? {}).filter(([id, level]) => level > (model.rosSkillTree[Number(id)] ?? 0))
    .map(([id, level]) => `${tree?.byId.get(Number(id))?.label ?? `#${id}`} ${level} → ${model.rosSkillTree[Number(id)] ?? 0}`);
  if (lost.length) warnings.push(`skillTree: níveis que a árvore não permite (pré-requisito, pontos da aba anterior, máximo ou total de ${ROS_TOTAL_POINTS}): ${lost.join(', ')}.`);
  for (const [id, quantity] of Object.entries(asked.rosCart ?? {})) {
    const kept = model.rosCart[Number(id)] ?? 0;
    if (quantity > kept) warnings.push(`cart: ${ros.catalog.nameOf(Number(id), ros.items, 'pt-BR')}, ${quantity} → ${kept} (fora da loja para esta classe, é equipamento ou carta, ou passou do limite de compra).`);
  }
  if (input.atkSkill !== undefined && model.selectedAtkSkill !== input.atkSkill) {
    throw new Error(`A habilidade "${input.atkSkill}" não pode ser usada nesta build do modo ROS (classe, bloqueio do torneio ou nível na árvore).`);
  }

  return { model, items: ros.items };
}

/**
 * share/preset → MainModel → derived state → a fresh class instance, ready to solve.
 * Mirrors `loadItemSet`'s ordering: clamp, then job bonus, then skills, then skill choice.
 */
export function resolveBuild(input: BuildInput, dataset: Dataset): ResolvedBuild {
  const warnings: string[] = [];

  let base: Record<string, any> | null = null;
  let embedded: CustomItemDefinition[] = [];
  let battle: ShareBattle | null = null;
  if (input.share) {
    const share = parseShare(input.share);
    base = share.preset;
    embedded = share.items ?? [];
    battle = share.battle;
  } else if (input.preset) {
    base = input.preset as Record<string, any>;
  }

  const validation = validateCustomItems([...embedded, ...(input.customItems ?? [])], dataset.items);
  if (validation.errors.length && (embedded.length || input.customItems?.length)) {
    throw new Error(validation.errors.map((e) => `${e.path}: ${e.message}`).join('; '));
  }
  const customItems = validation.items;
  // The shared map is read-only, so only a build with its own items pays for a copy.
  let items: Record<number, ItemModel> = customItems.length ? { ...dataset.items, ...Object.fromEntries(customItems.map((item) => [item.id, item])) } : dataset.items;
  let model = applyPreset(base) as any;
  if (input.ros !== undefined) model.rosMode = input.ros ? 1 : 0;
  if (model.rosMode) items = dataset.ros().items;
  applyOverrides(model, input, warnings, dataset, items);
  // A fourth class plays as the third class of its own line, as when the site turns the mode on.
  const line = rosClassOf(model.class);
  if (model.rosMode && line !== model.class && input.ros && dataset.classes.has(model.class)) {
    warnings.push(`${dataset.classes.get(model.class)!.name} joga o modo ROS como ${dataset.classes.get(line)?.name}.`);
    model.class = line;
  }
  if (!model.rosMode && (input.skillTree || input.cart)) warnings.push('skillTree e cart só valem no modo ROS (`ros: true`) e foram ignorados.');
  if (model.rosMode) ({ model, items } = resolveRosBuild(model, input, dataset, warnings) as { model: any; items: typeof items });

  if (!dataset.classes.has(model.class)) {
    throw new Error(`Classe ${model.class} não existe ou não está disponível no LATAM. Use list_classes para ver as opções.`);
  }
  const char = dataset.classes.newInstance(model.class).setRosMode(!!model.rosMode);

  assertRefines(model);

  const castsNothing = !!model.rosMode && !model.selectedAtkSkill;
  const asked = { level: model.level, jobLevel: model.jobLevel, atkSkill: model.selectedAtkSkill };
  clampLevels(model, char);
  for (const key of ['level', 'jobLevel'] as const) {
    if (input[key] !== undefined && model[key] !== asked[key]) warnings.push(`${key} ${asked[key]} não vale para esta classe; calculado no ${model[key]}.`);
  }
  applyJobBonus(model, char);
  applySkillMaps(model, char);
  checkSkillNames(input, char, warnings);
  if (!resolveAtkSkill(model, char)) {
    // Compared without the level: "Petito" is close to Petitio, and far from "Petitio==10".
    const bare = (value: string) => value.split('==')[0];
    const values = atkSkillValues(char);
    const near = closest(bare(asked.atkSkill), values.map(bare)).map((name) => values.filter((value) => bare(value) === name).at(-1));
    const hint = near.length ? ` Parecidas: ${near.join(', ')}.` : '';
    // Another skill's damage under this name would be worse than no answer.
    if (input.atkSkill !== undefined) throw new Error(`A habilidade "${input.atkSkill}" não existe para esta classe.${hint} Veja list_skills.`);
    warnings.push(`A habilidade do link, "${asked.atkSkill}", não existe para esta classe; calculado com ${model.selectedAtkSkill}.`);
  }
  if (castsNothing) warnings.push(`Nenhuma habilidade ofensiva foi aprendida na árvore; o dano de ${model.selectedAtkSkill} é só uma referência.`);
  model.rawOptionTxts = toRawOptionTxtList(model, items);

  return { model: model as ResolvedBuild['model'], char, classInfo: dataset.classes.get(model.class), warnings, items, customItems: model.rosMode ? [] : customItems, battle };
}
