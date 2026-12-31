import { Fragment, ReactNode, createElement, useMemo, useState } from 'react';
import { ClassName } from '../../app/jobs/_class-name';
import {
  CraftingPlan, CraftingPlanEntry, MAX_CRAFTING_ENTRIES, MAX_CRAFTING_PRICE, MAX_CRAFTING_QUANTITY,
} from '../../app/core/crafting-plan';
import {
  CraftingRecipe, CraftingSkill, craftingSkillsForClass, recipeOf,
} from '../../app/core/crafting-catalog';
import { craftingItemName } from '../../app/core/crafting-item-names';
import {
  ChanceRange, CostLine, CraftOutcome, CraftingCharacter, CraftingLevels, attemptCost, brewingBase,
  chanceMidpoint, chanceOf, craftOutcome, craftTotals, isYieldSkill, yieldOf,
} from '../../app/core/crafting';
import { createNumberDropdownList } from '../../app/utils/create-number-dropdown-list';
import { formatNumber } from '../../app/utils/format-number';
import { iconUrl } from '../services/assets';
import { useLocale, useText } from '../state/use-text';
import { Dialog } from '../ui/dialog';
import { Popover } from '../ui/popover';
import { Button, Input } from '../ui/primitives';
import { Select } from '../ui/select';
import { CraftingTextKey, useCraftingText } from './crafting-text';
import { Render } from './render';

/**
 * The **Criação** panel — card uEik1SuGqvMlFbPEiPHH.
 *
 * Batalha's skill card, for crafting: the compact list of what is being made, a chance and
 * a profit per row, the figures over it, a Configurações dialog for the prices, and every
 * explanation behind a click. Adson asked for no new UI elements and for Batalha as the
 * model, so nothing structural is invented here — the list is Batalha's own `rot-*` rows
 * through the `ui-scope-app-rotation-list` scope, the strip of figures is its `hud-hero-*`,
 * and the controls are the design system's `Select`, `Input`, `Button`, `Popover` and
 * `Dialog`. `crafting-hud-ui.spec.ts` fails if this panel starts inventing its own.
 *
 * No stylesheet is imported here: the view is loaded on demand (see the `lazy` call in
 * `render.tsx`), and the build links only the two startup stylesheets, so a chunk's own CSS
 * file would never reach the browser. `calculator-styles.ts` loads the sheets it needs.
 *
 * It holds no arithmetic and no data of its own: the recipes are `crafting-catalog.ts`, the
 * formulas are `crafting.ts` and the item names are `crafting-item-names.ts`, each with its
 * source. The panel solves from the
 * snapshot the session took (`craftingInputs`), so typing a price never recalculates the
 * build.
 *
 * The list itself is **not** part of the build. Prices are one person's reading of their
 * own market, so the whole plan lives in `CalcStorage` (`ro-crafting`) and never travels
 * in a share token — see `crafting-plan.ts`.
 */

export interface CraftingHudProps {
  /** `CalculatorSession.craftingInputs`: job level and the totalled DES/SOR/INT. */
  inputs: CraftingCharacter | null;
  className: ClassName;
  /** The list, the learned levels and the prices, as this browser last left them. */
  plan: CraftingPlan;
  /** Stores a change to the plan. */
  onChange?: (plan: CraftingPlan) => void;
}

/** The text key of each skill's own name, since none of them is in `SKILL_META`. */
const SKILL_LABEL: Record<string, CraftingTextKey> = {
  pharmacy: 'skillPharmacy', iron: 'skillIron', steel: 'skillSteel', enchantedStone: 'skillStone',
  specialPharmacy: 'skillSpecialPharmacy', mixedCooking: 'skillMixedCooking',
};
const SUPPORT_LABEL: Record<string, CraftingTextKey> = {
  potionResearch: 'potionResearch', instructionChange: 'instructionChange',
  fullProtection: 'fullProtection',
};

/** A craft the panel has resolved: its skill, its recipe and everything worked out for it. */
interface CraftRow {
  entry: CraftingPlanEntry;
  index: number;
  skill: CraftingSkill;
  recipe: CraftingRecipe;
  levels: CraftingLevels;
  chance: ChanceRange;
  cost: { lines: CostLine[]; total: number };
  outcome: CraftOutcome;
  salePrice: number;
  /** True where `chance` is a batch size per preparation rather than a percentage. */
  yields: boolean;
}

type PopoverKind = 'chance' | 'recipe';
interface OpenPopover { kind: PopoverKind; anchor: HTMLElement; index: number; }
/** The open picker: the skill list at the foot, or the item list inside one container. */
type AddingPicker = { kind: 'skill'; value: string | null } | { kind: 'item'; skill: string; value: number | null };

const whole = (value: number | null | undefined) => formatNumber(value ?? 0, 0, 0);
/** Zeny, the way the game prints it: whole, grouped. */
const zeny = (value: number | null | undefined) => `${formatNumber(Math.round(value ?? 0), 0, 0)}z`;
const percent = (value: number) => `${formatNumber(value, 0, 2)}%`;
/** A chance the source publishes as a range reads as one, so nobody takes it for exact. */
const chanceText = (chance: ChanceRange) => (chance.min === chance.max
  ? percent(chance.min) : `${percent(chance.min)} ~ ${percent(chance.max)}`);
/** The same, for a batch of items, which is a count and takes no percent sign. */
const rangeText = (range: ChanceRange) => (range.min === range.max
  ? whole(range.min) : `${whole(range.min)} ~ ${whole(range.max)}`);
const anchorOf = (event: any): HTMLElement => event?.currentTarget ?? event?.target;
const clamp = (value: number | string, max: number, min = 0) =>
  Math.max(min, Math.min(max, Math.floor(Number(value)) || 0));

export function CraftingHud({ inputs, className, plan, onChange }: CraftingHudProps) {
  const t = useText();
  const c = useCraftingText();
  const locale = useLocale();
  /**
   * Which picker is open, and what it has chosen so far. One at a time, the way the
   * rotation list adds a skill: the field appears in place, takes a value and closes,
   * instead of a select sitting on screen with nothing to do.
   */
  const [adding, setAdding] = useState<AddingPicker | null>(null);
  const [open, setOpen] = useState<OpenPopover | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const skills = useMemo(() => craftingSkillsForClass(className), [className]);
  /** The skills on screen, in the order they were added; each draws a container. */
  const listed = useMemo(
    () => plan.skills.map((key) => skills.find((entry) => entry.key === key)).filter(Boolean) as CraftingSkill[],
    [plan.skills, skills],
  );

  /**
   * A level the panel was never told about reads as the skill's highest: somebody opening
   * the panel to price a craft has the skill, and a chance computed at Nv.1 would be an
   * answer to a question nobody asked. The select shows which level it is using.
   */
  const levelOf = (entry: { key: string; maxLevel: number }, fallback: number) =>
    Math.min(entry.maxLevel, Math.max(0, plan.levels[entry.key] ?? fallback));
  const character: CraftingCharacter = inputs ?? { jobLevel: 0, dex: 0, luk: 0, int: 0 };
  /**
   * The crafting skill's own level is a choice about this craft and stays on the plan; its
   * support passives are not, and come from the build's skill tree — they are rows in
   * "Aprenda para ganhar bônus", where every other learned level is set.
   */
  const levelsFor = (entry: CraftingSkill) => ({
    skill: levelOf(entry, entry.maxLevel),
    support: Object.fromEntries((entry.supportSkills ?? []).map((passive) => [
      passive.key, Math.min(passive.maxLevel, Math.max(0, character.learned?.[passive.key] ?? 0)),
    ])),
  });

  /**
   * The list, solved. It depends on the four attributes by value rather than on `inputs`
   * itself: the session hands out a fresh object on every pass of `calculate()`, so keying
   * on its identity would re-solve twenty rows whenever anything at all about the build
   * changed — a monster, a toggle — though nothing the formula reads had moved.
   */
  const rows = useMemo<CraftRow[]>(() => plan.entries.flatMap((entry, index) => {
    const owner = skills.find((candidate) => candidate.key === entry.skill);
    const recipe = owner && recipeOf(owner, entry.productId);
    if (!owner || !recipe) return [];
    const levels = levelsFor(owner);
    const yields = isYieldSkill(owner);
    // A chance is a fraction of an item per attempt; a batch is a count of them. Both are
    // what one attempt hands back, which is all the money arithmetic needs to know.
    const chance = yields ? yieldOf(owner, recipe, levels, character) : chanceOf(owner, recipe, levels, character);
    const cost = attemptCost(owner, recipe, plan.prices);
    const salePrice = plan.sale[entry.productId] ?? 0;
    const outcome = craftOutcome({
      perAttempt: chanceMidpoint(chance) / (yields ? 1 : 100),
      quantity: entry.quantity, attemptCost: cost.total, salePrice,
    });
    return [{ entry, index, skill: owner, recipe, levels, chance, cost, outcome, salePrice, yields }];
  }), [plan, skills, character.jobLevel, character.dex, character.luk, character.int]);

  const totals = useMemo(() => ({
    ...craftTotals(rows.map((row) => row.outcome)),
    items: rows.reduce((sum, row) => sum + row.entry.quantity, 0),
  }), [rows]);


  /**
   * Every material and catalyst the list touches, once each, in the order it appears. Built
   * from the entries rather than from the solved rows, so typing a price does not rebuild
   * the very list being typed into.
   */
  const pricedMaterials = useMemo(() => {
    const seen = new Set<number>();
    for (const entry of plan.entries) {
      const owner = skills.find((candidate) => candidate.key === entry.skill);
      const recipe = owner && recipeOf(owner, entry.productId);
      if (!owner || !recipe) continue;
      for (const material of [...recipe.materials, ...owner.catalysts]) seen.add(material.id);
    }
    return [...seen];
  }, [plan.entries, skills]);


  /** The skills a class has that are not on the list yet. */
  const skillOptions = useMemo(() => skills
    .filter((entry) => !plan.skills.includes(entry.key))
    .map((entry) => ({ label: c(SKILL_LABEL[entry.key]), value: entry.key, icon: entry.id })),
  [skills, plan.skills, locale]);
  /** What one skill can still make: its recipes, less the ones already under it. */
  const productOptions = (entry: CraftingSkill) => entry.recipes
    .filter((recipe) => !plan.entries.some((row) => row.skill === entry.key && row.productId === recipe.productId))
    .map((recipe) => ({ label: craftingItemName(recipe.productId, locale), value: recipe.productId, icon: recipe.productId }));

  if (skills.length === 0) return null;

  const skillName = (entry: CraftingSkill) => c(SKILL_LABEL[entry.key]);
  /** The client's own word for the item, in the reader's language. */
  const itemName = (id: number) => craftingItemName(id, locale);

  const patch = (next: Partial<CraftingPlan>) => onChange?.({ ...plan, ...next });
  const setLevel = (key: string, level: number) => patch({ levels: { ...plan.levels, [key]: level } });
  const setPrice = (id: number, price: number) => patch({ prices: { ...plan.prices, [id]: price } });
  const setSale = (id: number, price: number) => patch({ sale: { ...plan.sale, [id]: price } });
  const setQuantity = (index: number, quantity: number) => patch({
    entries: plan.entries.map((entry, at) => (at === index ? { ...entry, quantity } : entry)),
  });
  const removeEntry = (index: number) => patch({ entries: plan.entries.filter((_unused, at) => at !== index) });
  const addSkill = (key: string) => {
    setAdding(null);
    if (plan.skills.includes(key)) return;
    patch({ skills: [...plan.skills, key] });
  };
  /** Dropping a skill takes its crafts with it: a row under no container cannot be read. */
  const removeSkill = (key: string) => patch({
    skills: plan.skills.filter((other) => other !== key),
    entries: plan.entries.filter((entry) => entry.skill !== key),
  });
  const addEntry = (key: string, productId: number) => {
    setAdding(null);
    if (plan.entries.length >= MAX_CRAFTING_ENTRIES) return;
    // A thousand is the figure on the card ("exemplo 1000"), and the row's own field moves it.
    patch({ entries: [...plan.entries, { skill: key, productId, quantity: 1000 }] });
  };

  const show = (kind: PopoverKind, event: any, index: number) => setOpen({ kind, anchor: anchorOf(event), index });
  const close = () => setOpen(null);
  /** The props that turn a line of the row into one of Batalha's own clickable figures. */
  const clickable = (kind: PopoverKind, tip: string, index: number) => ({
    className: 'rot-pct clickable', role: 'button', tabIndex: '0', activateWithKeys: true, tooltipPosition: 'top',
    click: (event: any) => show(kind, event, index),
    tooltip: { text: tip, position: 'top', className: '', showDelay: 0, hideDelay: 0, escape: true, disabled: false },
  });
  const openRow = open ? rows.find((row) => row.index === open.index) ?? null : null;

  const kv = (label: ReactNode, value: ReactNode, rowClass = '', valueClass = 'v') => (
    <div className={['kv', rowClass].filter(Boolean).join(' ')}><span>{label}</span><span className={valueClass}>{value}</span></div>
  );
  const priceField = (label: string, value: number, store: (price: number) => void) => (
    <Input className="craft-price-input" type="number" min={0} max={MAX_CRAFTING_PRICE} value={value || ''}
      aria-label={label} placeholder="0" onChange={event => store(clamp(event.target.value, MAX_CRAFTING_PRICE))} />
  );
  /**
   * A dropdown line: the thing's own icon, then its name. Both pickers use it for the list
   * and for the closed field, so an item reads the same wherever it is shown.
   */
  const optionIcon = (kind: 'skill' | 'item') => (option: any) => <span className="craft-opt">
    <Render tag="img" props={{ alt: '', className: 'craft-opt-icon', src: iconUrl(option?.icon, kind), missingIcon: true }}></Render>
    <span className="craft-opt-name">{option?.label}</span>
  </span>;

  /** One line of the dialog: the icon, the name, and whatever is being set for it. */
  const priceRow = (id: number, name: string, control: ReactNode, kind?: 'skill') => (
    <label key={`${kind ?? 'item'}-${id}`} className="craft-price-row">
      <Render tag="img" props={{ alt: '', className: 'craft-price-icon', src: iconUrl(id, kind), missingIcon: true }}></Render>
      <span className="craft-price-name">{name}</span>
      {control}
    </label>
  );

  const chancePopover = (row: CraftRow) => {
    const levels = row.levels;
    const base = brewingBase(row.skill, levels, character);
    const rate = row.recipe.rate;
    const flat = <>
      <p className="craft-note">{c('flatNote')}</p>
      <div className="pstats one">{kv(c('rowChance'), chanceText(row.chance), 'total', 'teal')}</div>
    </>;
    const brewed = <>
        <div className="pstats one tight">
          {kv(c('rowOwn', { skill: skillName(row.skill), level: levels.skill, per: row.skill.perLevel ?? 0 }),
            percent((row.skill.perLevel ?? 0) * levels.skill))}
          {(row.skill.supportSkills ?? []).map((passive) => <Fragment key={passive.key}>
            {kv(c('rowSupport', { skill: c(SUPPORT_LABEL[passive.key]), level: levels.support[passive.key] ?? 0 }),
              percent(passive.perLevel * (levels.support[passive.key] ?? 0)))}
          </Fragment>)}
          {kv(c('rowJob'), percent(character.jobLevel * 0.2))}
          {kv(c('rowDex'), percent(character.dex * 0.1))}
          {kv(c('rowLuk'), percent(character.luk * 0.1))}
          {kv(c('rowInt'), percent(character.int * 0.05))}
        </div>
        <div className="pstats one">
          {kv(c('rowBase'), percent(base), 'total', '')}
          {rate && kv(c('rowRate'), chanceText(rate), '', '')}
          {kv(c('rowChance'), chanceText(row.chance), 'total', 'teal')}
        </div>
        {rate && rate.min !== rate.max && <p className="craft-note craft-note--muted">{c('rangeNote')}</p>}
        <p className="craft-note craft-note--muted">{c('disputedNote')}</p>
      </>;
    /**
     * A yield skill has no chance to break down — the batch is the answer, and the terms
     * behind it are the two formulas named in `yieldOf`. The popover says what the figure
     * is and why it is a range, rather than printing a sum nobody can check against a
     * percentage.
     */
    const batch = <>
      <p className="craft-note">{c('yieldNote')}</p>
      <div className="pstats one">
        {kv(c('rowOwn', { skill: skillName(row.skill), level: levels.skill, per: 0 }), '')}
        {kv(c('yieldTitle'), rangeText(row.chance), 'total', 'teal')}
      </div>
    </>;
    return <>
      <div className="ptitle">{row.yields ? c('yieldTitle') : c('chanceTitle')}</div>
      {row.yields ? batch
        : row.recipe.alwaysSucceeds
          ? <p className="craft-note">{c('alwaysNote')}</p>
          : row.skill.formula === 'pharmacy' ? brewed : flat}
      <div className="mut-note craft-note">{c('sourceNote')}</div>
    </>;
  };

  const recipePopover = (row: CraftRow) => {
    const materials = row.cost.lines.filter((line) => !line.catalyst);
    const catalysts = row.cost.lines.filter((line) => line.catalyst);
    const line = (entry: CostLine) => kv(
      <>{entry.amount}× {itemName(entry.id)}</>, entry.unitPrice > 0 ? zeny(entry.total) : '—',
    );
    return <>
      <div className="ptitle">{c('recipeTitle')}</div>
      <div className="psec">{c('materialsCap')}</div>
      <div className="pstats one tight">{materials.map((entry) => <Fragment key={entry.id}>{line(entry)}</Fragment>)}</div>
      {catalysts.length > 0 && <>
        <div className="psec">{c('catalystCap')}</div>
        <div className="pstats one tight">{catalysts.map((entry) => <Fragment key={entry.id}>{line(entry)}</Fragment>)}</div>
      </>}
      <div className="pstats one">{kv(c('attemptCostRow'), zeny(row.cost.total), 'total', '')}</div>
      <div className="pstats one tight">
        {kv(c('perAttemptRow'), formatNumber(row.outcome.perAttempt, 0, 3))}
        {kv(c('attemptsRow'), whole(row.outcome.attempts))}
      </div>
      <div className="pstats one">
        {kv(c('costPerItemRow'), zeny(row.outcome.costPerItem), '', '')}
        {kv(c('saleRow'), zeny(row.salePrice), '', '')}
        {kv(c('profitPerItemRow'), zeny(row.outcome.profitPerItem), 'total', 'teal')}
      </div>
      <p className="craft-note craft-note--muted">{c('consumedNote')}</p>
      {row.cost.total === 0 && <p className="craft-note">{c('noPriceNote')}</p>}
    </>;
  };

  const settingsDialog = () => <Dialog visible={settingsOpen} onVisibleChange={setSettingsOpen} modal closeOnEscape
    header={c('settingsTitle')} style={{ width: '32rem', maxWidth: 'calc(100vw - 2rem)' }}
    footer={<Button label={c('done')} onClick={() => setSettingsOpen(false)} />}>
    <p className="craft-note craft-note--muted">{c('pricesNote')}</p>
    {rows.length === 0 ? <p className="craft-note">{c('emptyPrices')}</p> : <>
      <div className="psec">{c('materialsSection')}</div>
      <div className="craft-price-rows">
        {pricedMaterials.map((id) => priceRow(id, itemName(id),
          priceField(c('priceOf', { name: itemName(id) }), plan.prices[id] ?? 0, (price) => setPrice(id, price))))}
      </div>
      <div className="psec">{c('saleSection')}</div>
      <div className="craft-price-rows">
        {rows.map((row) => priceRow(row.recipe.productId, itemName(row.recipe.productId),
          priceField(c('salePriceOf', { name: itemName(row.recipe.productId) }), row.salePrice,
            (price) => setSale(row.recipe.productId, price))))}
      </div>
    </>}
  </Dialog>;

  const profitClass = totals.profit === 0 ? '' : totals.profit > 0 ? 'pos' : 'neg';

  return createElement('app-crafting-hud', null, (
    <div className="hud ui-scope-app-battle-hud">
      <div className="hud-cards">
        {/* No `hud-card` wrapper, for the reason the Cura panel states: Batalha strips its
            own card to nothing with a rule that only outranks the border rule when it
            matches the `app-battle-hud` element, so a card in a borrowed scope draws an
            outer box Batalha does not have. */}
        <div className="hud-card-col hud-card-col--skill">
          <div className="hud-rot-layout">
            <div className="hud-rot-col ui-scope-app-rotation-list">
              <div className="rot">
                <div className="rot-head">
                  <span className="cap2">{c('listCap')}</span>
                  <div className="rot-head-actions">
                    <Button className="rot-clear" icon="cog" label={c('settings')} onClick={() => setSettingsOpen(true)} />
                    {rows.length > 0 && <Button className="rot-clear" icon="times" label={c('clear')}
                      onClick={() => patch({ entries: [] })} />}
                  </div>
                </div>

                {listed.length === 0 && adding?.kind !== 'skill' && <div className="rot-empty">
                  <p className="rot-empty-text">{c('emptyText')}</p>
                  <Button icon="plus" label={c('addSkill')} onClick={() => setAdding({ kind: 'skill', value: null })} />
                </div>}

                {listed.map((entry) => {
                  const own = rows.filter((row) => row.skill.key === entry.key);
                  const options = productOptions(entry);
                  const picking = adding?.kind === 'item' && adding.skill === entry.key;
                  return <div key={entry.key} className="craft-group">
                    <div className="craft-group-head">
                      <Render tag="img" props={{ alt: '', className: 'craft-group-icon', src: iconUrl(entry.id, 'skill'), missingIcon: true }}></Render>
                      <span className="craft-group-name">{skillName(entry)}</span>
                      <Select className="craft-level-select" options={createNumberDropdownList({ from: 1, to: entry.maxLevel })}
                        value={levelOf(entry, entry.maxLevel)} ariaLabel={c('levelOf', { skill: skillName(entry) })}
                        onChange={(value: number) => setLevel(entry.key, value)} />
                      <Render tag="app-icon" props={{ role: 'button', tabIndex: '0', name: 'times', className: 'rot-remove',
                        label: c('removeSkill', { name: skillName(entry) }), activateWithKeys: true,
                        click: () => removeSkill(entry.key) }}></Render>
                    </div>

                    {own.length > 0 && <div className="rot-rows">
                      {own.map((row) => <div key={row.recipe.productId} className="rot-row craft-row">
                        <Render tag="img" props={{ alt: '', className: 'rot-icon', src: iconUrl(row.recipe.productId), missingIcon: true }}></Render>
                        <div className="rot-body">
                          <div className="rot-line1">
                            <span className="rot-name">{itemName(row.recipe.productId)}</span>
                          </div>
                          <div className="rot-line2">
                            <Render tag="span" props={clickable('chance', c('chanceHelp'), row.index)}>
                              {row.yields
                                ? c('yieldCap', { batch: rangeText(row.chance) })
                                : <>{c('chanceCap')} {chanceText(row.chance)}</>}</Render>
                            <span className="rot-sep">·</span>
                            <Render tag="span" props={clickable('recipe', c('recipeHelp'), row.index)}>
                              {zeny(row.outcome.costPerItem)}</Render>
                          </div>
                        </div>
                        <div className="rot-dmg craft-figs">
                          <Input className="craft-qty-input" type="number" min={1} max={MAX_CRAFTING_QUANTITY}
                            value={row.entry.quantity} aria-label={c('quantityLabel', { name: itemName(row.recipe.productId) })}
                            onChange={event => setQuantity(row.index, clamp(event.target.value, MAX_CRAFTING_QUANTITY, 1))} />
                          <span className={['rot-dmg-val', 'craft-profit', row.outcome.profit < 0 ? 'craft-loss' : ''].filter(Boolean).join(' ')}>
                            {zeny(row.outcome.profit)}</span>
                        </div>
                        <Render tag="app-icon" props={{ role: 'button', tabIndex: '0', name: 'times', className: 'rot-remove',
                          label: c('remove', { name: itemName(row.recipe.productId) }), activateWithKeys: true,
                          click: () => removeEntry(row.index) }}></Render>
                      </div>)}
                    </div>}

                    {picking
                      ? <div className="rot-addline">
                        <Select options={options} value={null} placeholder={c('addPlaceholder')} filter autofocus
                          ariaLabel={c('addPlaceholder')} autoDisplayFirst={false}
                          renderItem={optionIcon('item')} renderSelected={optionIcon('item')}
                          onChange={(value: number) => addEntry(entry.key, value)} />
                        <Render tag="app-icon" props={{ role: 'button', tabIndex: '0', name: 'times', className: 'rot-remove',
                          label: t('calc.cancel'), activateWithKeys: true, click: () => setAdding(null) }}></Render>
                      </div>
                      : options.length > 0 && plan.entries.length < MAX_CRAFTING_ENTRIES && <div className="rot-addline">
                        <Button className="rot-add" icon="plus" label={c('addItem')}
                          onClick={() => setAdding({ kind: 'item', skill: entry.key, value: null })} />
                      </div>}
                  </div>;
                })}

                {adding?.kind === 'skill'
                  ? <div className="rot-addline">
                    <Select options={skillOptions} value={null} placeholder={c('skillPlaceholder')} autofocus
                      ariaLabel={c('skillPlaceholder')} autoDisplayFirst={false}
                      renderItem={optionIcon('skill')} renderSelected={optionIcon('skill')}
                      onChange={(value: string) => addSkill(value)} />
                    <Render tag="app-icon" props={{ role: 'button', tabIndex: '0', name: 'times', className: 'rot-remove',
                      label: t('calc.cancel'), activateWithKeys: true, click: () => setAdding(null) }}></Render>
                  </div>
                  : listed.length > 0 && <div className="rot-addline">
                    {skillOptions.length > 0
                      ? <Button className="rot-add" icon="plus" label={c('addSkill')}
                        onClick={() => setAdding({ kind: 'skill', value: null })} />
                      : <span className="rot-full-note">{c('allSkillsAdded')}</span>}
                  </div>}
              </div>
            </div>

            <div className={['hud-dps-col', rows.length ? '' : 'hud-dps-col--empty'].filter(Boolean).join(' ')}>
              <div className="hud-hero-strip">
                <div className="hud-hero-fig">
                  <div className="cap2">{c('profitCap')}</div>
                  <div className="hud-hero-nums">
                    <span className="pnum">{zeny(totals.profit)}</span>
                    {rows.length > 0 && <span className={['pdelta', profitClass].filter(Boolean).join(' ')}>
                      {c('perItem', { value: zeny(totals.profit / Math.max(1, totals.items)) })}</span>}
                  </div>
                </div>
                <div className="hud-hero-fig">
                  <div className="cap2 cap2--plain">{c('costCap')}</div>
                  <div className="hud-hero-nums"><span className="hud-percycle">{zeny(totals.cost)}</span></div>
                </div>
                <div className="hud-hero-fig">
                  <div className="cap2 cap2--plain">{c('revenueCap')}</div>
                  <div className="hud-hero-nums"><span className="hud-percycle">{zeny(totals.revenue)}</span></div>
                </div>
                <div className="hud-hero-divider"></div>
                <div className="hud-hero-meta">
                  <div className="hud-meta">{c('attemptsMeta', { attempts: whole(totals.attempts) })}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Popover anchor={open?.anchor ?? null} onClose={close} className="craft-pop">
        <div className="craft-pop-body ui-scope-app-battle-hud ui-scope-app-rotation-list">
          {openRow && (open.kind === 'chance' ? chancePopover(openRow) : recipePopover(openRow))}
        </div>
      </Popover>
      {settingsOpen && settingsDialog()}
    </div>
  ));
}
