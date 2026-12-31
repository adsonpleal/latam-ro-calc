import { Fragment, ReactNode, createElement, useMemo, useState } from 'react';
import { itemSlotLabelKey } from '../../app/constants/item-slot-i18n';
import { ClassName } from '../../app/jobs/_class-name';
import { healReceivedExamples } from '../../app/core/healing';
import { textRuns } from '../../app/core/i18n';
import { MAX_HEAL_RECEIVED, MAX_HEAL_TARGET_HP } from '../../app/core/saved-model';
import {
  MAX_ROTATION_TABS, RotationTabsModel, activeRotationTab, addRotationTab, readRotationTabs, removeRotationTab,
  selectRotationTab, syncRotationTabs,
} from '../../app/core/rotation-tabs';
import {
  HealInputs, HealPulseSolve, HealRotationView, HealStepView, HealLevelCap, buildHealRotationView, castableHealSkills, healStepValue,
} from '../../app/layout/pages/ro-calculator/battle-hud/heal-rotation-view';
import { MainModel } from '../../app/models/main.model';
import { resolveSkillMeta } from '../../app/skills';
import { skillDescHtml } from '../../app/utils';
import { formatNumber } from '../../app/utils/format-number';
import { HealRotationListComponent } from '../controllers/heal-rotation-list';
import { useServices } from '../services/application';
import { iconUrl } from '../services/assets';
import { useLocale, useRichText, useText } from '../state/use-text';
import { Input } from '../ui/primitives';
import { Popover } from '../ui/popover';
import { sanitizeHtml } from '../ui/sanitize-html';
import { Content as RotationListContent } from './content/rotation-list';
import { controllerView } from './controller-view';
import { useHealText } from './heal-text';
import { Render } from './render';

/**
 * The **Cura** panel — card c3W2qySdAGV69qMOyM5w.
 *
 * It is Batalha's skill card, for heals: the strip of rotations, the rotation list, the
 * figures under it and the cycle timeline, with every explanation behind a click. The
 * parts are Batalha's own rather than copies — the list is `RotationListComponent` drawn
 * by its own view (through {@link HealRotationListComponent}), the timeline is
 * `app-rotation-timeline`, the cycle comes out of `simulateRotation` — and what is written
 * here is only the frame around them, in the classes `battle-hud.css` already styles
 * through the `ui-scope-app-battle-hud` scope on the root. `heal-hud-ui.spec.ts` fails if
 * this panel starts inventing its own.
 *
 * No stylesheet is imported here. This module is loaded on demand (see the `lazy` call in
 * `render.tsx`), and the build links only the two startup stylesheets — a chunk's own CSS
 * file would simply never reach the browser. The sheets it needs are loaded by
 * `calculator-styles.ts`.
 *
 * It holds no arithmetic of its own: the formula is `src/app/core/healing.ts` and the
 * rotation is `heal-rotation-view.ts`, both with their sources. The panel solves from the
 * snapshot the session took (`healInputs`), so editing a step never recalculates the build.
 */

export interface HealHudProps {
  /** `CalculatorSession.healInputs`: what a heal reads off the build. */
  inputs: HealInputs | null;
  /** The compared build's snapshot, or null when nothing is being compared. */
  inputs2?: HealInputs | null;
  className: ClassName;
  /** The build. Only its `heal*` fields are read, and never written here. */
  model: MainModel;
  /** The item table, for the examples in the "Cura recebida" help. */
  items?: Record<number, any>;
  /** What is being compared — slot keys and whether the levels are — for the same ribbon
   *  Batalha draws over its own cards. */
  compareItemNames?: string[];
  compareStats?: boolean;
  isInProcessingPreset?: boolean;
  /** Stores a change to the build's `heal*` fields. */
  /** How far each healing skill was learned, where the build's tree says so. */
  levelCap?: HealLevelCap;
  onChange?: (patch: Partial<MainModel>) => void;
}

const HealRotationList = controllerView(
  services => new HealRotationListComponent(services.locale.text),
  ['entries', 'entries2', 'isComparing', 'rotation', 'isInProcessingPreset', 'damagePerCycle', 'headControl', 'healOptions', 'partyValues', 'tips'],
  ['rotationChange', 'stackChange', 'clearClick', 'detailsClick', 'damageClick'],
  RotationListContent as any, 'app-rotation-list');

type PopoverKind = 'steps' | 'first' | 'aspd' | 'cast' | 'target' | 'targetHp' | 'formed' | 'details';
interface OpenPopover { kind: PopoverKind; anchor: HTMLElement; index?: number; }

const whole = (value: number | null | undefined) => formatNumber(value ?? 0, 0, 0);
const seconds = (value: number | null | undefined) => `${formatNumber(value ?? 0, 2, 2)}s`;
/** Three decimals, as Batalha's own details print a cast or a delay. */
const castSeconds = (value: number | null | undefined) => `${formatNumber(value ?? 0, 0, 3)}s`;
const percent = (value: number | null | undefined) => `+${formatNumber(value ?? 0, 0, 2)}%`;
const anchorOf = (event: any): HTMLElement => event?.currentTarget ?? event?.target;

export function HealHud({
  inputs, inputs2 = null, className, model, items, compareItemNames, compareStats = false, isInProcessingPreset = false, levelCap, onChange,
}: HealHudProps) {
  const t = useText();
  const rich = useRichText();
  const h = useHealText();
  const locale = useLocale();
  const services = useServices();
  const [open, setOpen] = useState<OpenPopover | null>(null);
  const [descriptionOpen, setDescriptionOpen] = useState(false);

  // Whoever is being healed. An unset HP máx. is this character's own: healing yourself.
  const ownMaxHp = inputs?.maxHp || 0;
  const target = {
    healReceived: model.healTargetReceived || 0,
    maxHp: model.healTargetMaxHp || ownMaxHp,
  };
  const labels = useMemo(() => ({
    level: (level: number) => t('rv.levelChip', { level }),
    heal: h('heal'),
    areaHeal: h('areaHeal'),
    ofHeal: (level: number) => h('ofHeal', { level }),
    maxHpShare: (percent: string) => h('maxHpShare', { percent }),
    pulses: (count: number) => h('pulses', { count }),
    group: h('group'),
  }), [locale]);

  const solve = (from: HealInputs | null): HealRotationView | null => (from ? buildHealRotationView({
    inputs: from, className, rotation: model.healRotation, stacks: model.healRotationStacks, target, labels, levelCap,
  }) : null);
  const deps = [className, model.healRotation, model.healRotationStacks, target.healReceived, target.maxHp, labels, levelCap];
  const view = useMemo(() => solve(inputs), [inputs, ...deps]);
  const view2 = useMemo(() => solve(inputs2), [inputs2, ...deps]);

  const skills = useMemo(() => castableHealSkills(className, levelCap), [className, levelCap]);
  const healOptions = useMemo(() => skills.map((skill) => ({
    label: resolveSkillMeta(skill.name)?.label ?? skill.name, value: healStepValue(skill), icon: skill.id,
  })), [skills]);
  const partyValues = useMemo(() => skills.filter((skill) => skill.readsPartySize).map((skill) => healStepValue(skill)), [skills]);
  const hasPulseHeal = useMemo(() => skills.some((skill) => skill.pulse), [skills]);
  const tips = useMemo(() => ({
    heal: h('tipHeal'),
    compareHeal: h('tipCompareHeal'),
    contribution: (pct: string, total: string) => h('tipContribution', { pct, total }),
  }), [locale]);
  const examples = useMemo(() => healReceivedExamples(items ?? {}), [items]);

  if (!view) return null;

  const isComparing = !!view2;
  const compared = (compareItemNames ?? []).map((slot) => t(itemSlotLabelKey(slot)));
  const compareLabel = (compareStats ? [t('eq.compareRibbonLevels'), ...compared] : compared).join(', ');
  const cycle = view.cycle;
  const cycle2 = view2?.cycle ?? null;
  const single = view.rotation.length === 1;
  // The same half-a-centisecond slack Batalha uses: the two durations are the same float
  // additions in a different order, and a rotation with no stall lands a hair apart.
  const showsFirstCycle = !single && cycle.cycleDuration - cycle.firstCycleDuration > 0.005;

  /** The strip, as the four fields `rotation-tabs.ts` is written against. */
  const strip = (): RotationTabsModel => ({
    rotation: view.rotation, rotationStacks: view.stacks,
    rotationTabs: model.healRotationTabs, rotationTab: model.healRotationTab,
  });
  const commit = (next: RotationTabsModel) => onChange?.({
    healRotation: next.rotation, healRotationStacks: next.rotationStacks,
    healRotationTabs: next.rotationTabs, healRotationTab: next.rotationTab,
  });
  const changeRotation = (rotation: string[], stacks: number[]) => {
    const next = strip();
    next.rotation = rotation;
    next.rotationStacks = stacks;
    // Keeps the active tab's own slot current, so the build is stored whole.
    syncRotationTabs(next);
    commit(next);
  };
  const changeTabs = (change: (next: RotationTabsModel) => boolean) => {
    const next = strip();
    if (change(next)) commit(next);
  };
  const tabCount = readRotationTabs(strip()).length;
  const activeTab = activeRotationTab(strip());
  const tabLabel = (index: number) => (tabCount > 1 ? t('rot.tabNumbered', { n: index + 1 }) : t('rot.tab'));

  const show = (kind: PopoverKind, event: any, index?: number) => {
    setDescriptionOpen(false);
    setOpen({ kind, anchor: anchorOf(event), index });
  };
  const close = () => setOpen(null);

  const kv = (label: ReactNode, value: ReactNode, rowClass = '', valueClass = 'v') => (
    <div className={['kv', rowClass].filter(Boolean).join(' ')}><span>{label}</span><span className={valueClass}>{value}</span></div>
  );
  /** A current figure and, while comparing, the simulated one beside it. */
  const versus = (current: ReactNode, simulated: ReactNode | null) => (simulated == null || simulated === current
    ? current : <>{current}<span className="arr">→</span><span className="sim">{simulated}</span></>);
  const delta = (before: number, after: number) => {
    if (!(before > 0)) return null;
    const change = ((after - before) / before) * 100;
    return <span className={['pdelta', change > 0 ? 'pos' : '', change < 0 ? 'neg' : ''].filter(Boolean).join(' ')}>
      {change > 0 ? '+' : ''}{formatNumber(change, 1, 1)}%</span>;
  };
  const clickable = (kind: PopoverKind, tip: string) => ({
    tooltipPosition: 'top', click: (event: any) => show(kind, event), activateWithKeys: true,
    tooltip: { text: tip, position: 'top', className: '', showDelay: 0, hideDelay: 0, escape: true, disabled: false },
  });

  /** One of the target's numbers, where Batalha's head has its formula select, with the
   *  rows' own green (i) beside it for the explanation. */
  const targetField = (
    label: string, help: string, kind: PopoverKind, value: number, max: number,
    inputClass: string, store: (value: number) => void,
  ) => <>
    <label className="skill-formula-field"><span>{label}</span>
      <Input className={inputClass} type="number" min={0} max={max} value={value} aria-label={label} disabled={isInProcessingPreset}
        onChange={event => store(Math.max(0, Math.min(max, Math.floor(Number(event.target.value)) || 0)))} />
    </label>
    <Render tag="app-icon" props={{ role: 'button', tabIndex: '0', name: 'info-circle', label: help, className: 'rot-info',
      click: (event: any) => show(kind, event), activateWithKeys: true,
      tooltip: { text: help, position: 'top', className: '', showDelay: 0, hideDelay: 0, escape: true, disabled: false } }}></Render>
  </>;

  const headControl = () => (
    <div className="skill-formula-selector heal-head-fields">
      {targetField(h('targetField'), h('targetHelp'), 'target', target.healReceived, MAX_HEAL_RECEIVED,
        'heal-target-input', (value) => onChange?.({ healTargetReceived: value }))}
      {/* Only one skill of the line reads an HP máx., so only the class that has it is
          asked for one. */}
      {hasPulseHeal && targetField(h('targetHpField'), h('targetHpHelp'), 'targetHp', target.maxHp, MAX_HEAL_TARGET_HP,
        'heal-target-input heal-target-hp-input', (value) => onChange?.({ healTargetMaxHp: value }))}
    </div>
  );

  const stepName = (entry: HealStepView) => `${entry.name}${entry.levelLabel ? ` ${entry.levelLabel}` : ''}`;
  /** "60 (a cada 2s · 120s)" — how many pulses one cast gives, and over how long. */
  const pulseCount = (pulse: HealPulseSolve) => `${whole(pulse.pulses)} (${h('pulseEvery', {
    every: formatNumber(pulse.everySeconds, 0, 2), duration: formatNumber(pulse.durationSeconds, 0, 2),
  })})`;
  const openEntry = open?.index == null ? null : view.entries[open.index] ?? null;
  const openEntry2 = open?.index == null ? null : view2?.entries[open.index] ?? null;

  const formedPopover = (entry: HealStepView, entry2: HealStepView | null) => {
    const { solve: step } = entry;
    const heal = step.heal;
    const { pulse } = step;
    return <>
      <div className="ptitle">{h('formedTitle')}</div>
      <p className="heal-pop-note heal-pop-note--muted">{h('formedNote')}</p>
      <div className="pstats one tight">
        {pulse ? <>
          {kv(h('targetHpField'), whole(pulse.targetMaxHp))}
          {kv(h('shareRow'), `${formatNumber(pulse.percentOfMaxHp, 0, 2)}%`)}
        </> : <>
          {kv(h('baseRow'), whole(heal.healA))}
          {kv(h('weaponRow'), whole(heal.healB))}
        </>}
      </div>
      <div className="pstats one">{kv(h('baseHeal'), whole(heal.baseHeal), 'total', '')}</div>
      <div className="psec">{h('healPower')}</div>
      <div className="pstats one tight">
        {step.healPowerSources.map((source) => <Fragment key={source.key}>{kv(
          source.key === 'equipment' ? t('calc.equipments')
            : `${resolveSkillMeta(source.key)?.label ?? source.key} ${t('rv.levelChip', { level: source.level })}`,
          percent(source.value))}</Fragment>)}
      </div>
      <div className="pstats one">
        {kv(h('withHealPower'), whole(heal.withHealPower), 'total', '')}
        {step.healPlus > 0 && kv(h('healPlusRow'), percent(step.healPlus), '', '')}
        {!pulse && kv(h('skillRow', { skill: stepName(entry) }), `${formatNumber(step.skillEffectiveness, 0, 2)}%`, '', '')}
        {step.flatBonus > 0 && kv(h('flatRow', { plus: whole(step.healPlus), level: step.level }), `+${whole(step.flatBonus)}`, '', '')}
        {kv(h('targetRow'), percent(step.targetHealReceived), '', '')}
        {pulse && <>
          {kv(h('pulseTotalRow'), whole(pulse.perPulse), 'total', 'teal')}
          {kv(h('pulseCount'), pulseCount(pulse), '', '')}
        </>}
        {kv(h(step.skill.isArea ? 'totalEach' : 'total'), versus(whole(entry.damage), entry2 ? whole(entry2.damage) : null), 'total', 'teal')}
      </div>
      <div className="mut-note heal-pop-note">{h('formedFoot')}{step.flatBonus > 0 ? ` ${h('noteFlat', { skill: entry.name })}` : ''}</div>
    </>;
  };

  const castTable = (title: string, level: number, cells: number[], rowClass?: string) => <>
    <div className="psec">{title}</div>
    <table className="ptable cast">
      <thead><tr><th>{t('skd.level')}</th><th>{t('skd.fixedCast')}</th><th>{t('skd.variableCast')}</th><th>{t('skd.afterCast')}</th><th>{t('skd.cooldown')}</th></tr></thead>
      <tbody><tr className={rowClass}><th>{level}</th>{cells.map((cell, n) => <td key={n}>{castSeconds(cell)}</td>)}</tr></tbody>
    </table>
  </>;

  const detailsPopover = (entry: HealStepView, entry2: HealStepView | null) => {
    const { solve: step } = entry;
    const timing = step.frequency;
    const description = skillDescHtml(step.skill.id);
    const row = (label: string, value: ReactNode) => <tr><th scope="row">{label}</th><td>{value}</td></tr>;
    return <>
      <div className="ptitle">{t('tl.skillDetails')}</div>
      <div className="pd-head">
        <Render tag="img" props={{ alt: '', className: 'pd-icon', src: iconUrl(step.skill.id, 'skill'), missingIcon: true }}></Render>
        <span className="pd-name">{entry.name}{entry.levelLabel && <span> {entry.levelLabel}</span>}</span>
        {entry.healLine.slice(0, 2).map((part, n) => <Fragment key={n}><span className="pd-sep">·</span><span>{part}</span></Fragment>)}
      </div>
      {description && <>
        <div role="button" tabIndex={0} aria-expanded={descriptionOpen} className="pd-desc-toggle"
          onClick={() => setDescriptionOpen(!descriptionOpen)}
          onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setDescriptionOpen(!descriptionOpen); } }}>
          <Render tag="app-icon" props={{ name: descriptionOpen ? 'chevron-down' : 'chevron-right' }}></Render>
          <span>{t('skd.description')}</span>
        </div>
        {descriptionOpen && <div className="pd-desc" dangerouslySetInnerHTML={{ __html: sanitizeHtml(description) }}></div>}
      </>}
      <div className="cap2 pd-cap">{h(step.skill.isArea ? 'healEachCap' : 'healCap')}</div>
      <div className="pd-dmg">
        <span role="button" tabIndex={0} className="pd-dmg-val" onClick={event => show('formed', event, entry.index)}
          onKeyDown={event => { if (event.key === 'Enter') show('formed', event, entry.index); }}>{whole(entry.damage)}</span>
        {entry2 && entry2.damage !== entry.damage && <><span className="arr">→</span><span className="sim">{whole(entry2.damage)}</span></>}
      </div>
      <div className="cap2 pd-cap">{h('skillCap')}</div>
      <table className="ptable"><tbody>
        {step.pulse ? <>
          {row(h('shareOfMaxHp'), `${formatNumber(step.pulse.percentOfMaxHp, 0, 2)}%`)}
          {row(h('targetHpField'), whole(step.pulse.targetMaxHp))}
          {row(h('pulseHeal'), whole(step.pulse.perPulse))}
          {row(h('pulseCount'), pulseCount(step.pulse))}
        </> : <>
          {step.skill.readsPartySize
            ? <>{row(h('perMember'), percent(2.5))}{row(h('members'), `${step.members} (${percent(step.skillEffectiveness - 100)})`)}</>
            : row(h('skillEffectiveness'), `${formatNumber(step.skillEffectiveness, 0, 2)}%`)}
          {row(h('baseFrom'), h('healLevel', { level: step.baseHealLevel }))}
        </>}
        {row(h('healPower'), percent(step.healPower))}
        {step.healPlus > 0 && row(h('healPlus'), percent(step.healPlus))}
        {row(h('targetReceived'), percent(step.targetHealReceived))}
      </tbody></table>
      <p className="pd-note">{step.pulse ? h('notePulse', { skill: entry.name }) : step.skill.isBaseHeal ? h('noteHeal')
        : h(step.skill.readsPartySize ? 'noteParty' : 'noteRelay', { skill: entry.name })}{step.flatBonus > 0 || step.skill.flat ? ` ${h('noteFlat', { skill: entry.name })}` : ''}</p>
      {castTable(t('skd.castDelay'), step.level, [timing.reducedFct, timing.reducedVct, timing.reducedAcd, timing.reducedCd])}
      {castTable(t('skd.castDelayBase'), step.level, [timing.fct, timing.vct, timing.acd, timing.cd], 'base')}
    </>;
  };

  const stepsPopover = () => <>
    <div className="ptitle">{h('stepsTitle')}</div>
    <p className="heal-pop-note heal-pop-note--muted">{h('stepsNote')}</p>
    <div className="pstats one tight">
      {view.entries.map((entry) => <Fragment key={entry.index}>{kv(
        <>{entry.name}{entry.occurrence > 0 && <span className="mut"> ({entry.occurrence + 1}ª)</span>}</>, whole(entry.damage))}</Fragment>)}
    </div>
    <div className="pstats one">
      {kv(h(single ? 'perUseTotal' : 'perCycleTotal'), versus(whole(cycle.damagePerCycle), cycle2 ? whole(cycle2.damagePerCycle) : null), 'total', 'teal')}
      {kv(h('cycleRow'), versus(seconds(cycle.cycleDuration), cycle2 ? seconds(cycle2.cycleDuration) : null), '', '')}
      {kv(h('sustained'), versus(whole(cycle.sustainedDps), cycle2 ? whole(cycle2.sustainedDps) : null), 'total', 'orange')}
    </div>
    {showsFirstCycle && <>
      <div className="cap2 heal-pop-cap">{t('hud.firstCycleCap')}</div>
      <p className="heal-pop-note heal-pop-note--muted">{h('firstCycleShort', { first: formatNumber(cycle.firstCycleDuration, 2, 2) })}</p>
      <div className="pstats one tight">
        {kv(h('firstCycleRow'), seconds(cycle.firstCycleDuration), '', '')}
        {kv(h('nextCyclesRow'), seconds(cycle.cycleDuration), '', '')}
      </div>
      <div className="pstats one">{kv(h('firstCycleRate'), whole(cycle.firstCycleDps), 'total', 'orange')}</div>
    </>}
  </>;

  /** The panel's own sentences mark emphasis the way the shared catalog does. */
  const emphasised = (text: string) => textRuns(text).map((run, n) => (run.emphasis ? <b key={n}>{run.text}</b> : <Fragment key={n}>{run.text}</Fragment>));

  const castPopover = () => {
    const seen = new Set<string>();
    const distinct = view.entries.filter((entry) => !seen.has(entry.value) && seen.add(entry.value));
    const pair = (before: number, after: number) => `${formatNumber(before, 0, 3)} → ${formatNumber(after, 0, 3)}`;
    return <>
      <div className="ptitle">{t('hud.castHelpTitle')}</div>
      <p className="heal-pop-note">{rich('hud.castHelpNote')}</p>
      {distinct.map((entry) => {
        const timing = entry.solve.frequency;
        return <Fragment key={entry.value}>
          <div className="psec">{stepName(entry)}</div>
          <div className="pstats">
            {kv(t('hud.castVariable'), pair(timing.vct, timing.reducedVct), '', '')}
            {kv(t('hud.castFixed'), pair(timing.fct, timing.reducedFct), '', '')}
            {kv(t('skd.cooldown'), pair(timing.cd, timing.reducedCd), '', '')}
            {kv(t('hud.afterCastShort'), pair(timing.acd, timing.reducedAcd), '', '')}
          </div>
        </Fragment>;
      })}
    </>;
  };

  const popoverBody = () => {
    switch (open?.kind) {
      case 'steps': return stepsPopover();
      case 'first': return <>
        <div className="ptitle">{t('hud.firstCycleTitle')}</div>
        <p className="heal-pop-note">{emphasised(h('firstCycleNote', {
          first: formatNumber(cycle.firstCycleDuration, 2, 2), cycle: formatNumber(cycle.cycleDuration, 2, 2) }))}</p>
        <p className="heal-pop-note">{h('sustainedNote')}</p>
      </>;
      case 'aspd': return <>
        <div className="ptitle">{t('hud.aspdLimitTitle')}</div>
        <p className="heal-pop-note">{rich('hud.aspdFloorNote', { floor: formatNumber(view.aspdPeriod, 2, 2) })}</p>
        <p className="heal-pop-note">{rich('hud.aspdWaitTotal', {
          wait: formatNumber(cycle.aspdWaitTotal, 2, 2), cycle: formatNumber(cycle.cycleDuration, 2, 2) })}</p>
        <p className="heal-pop-note">{t('hud.aspdRaise')}</p>
      </>;
      case 'cast': return castPopover();
      case 'target': return <>
        <div className="ptitle">{h('targetField')}</div>
        <p className="heal-pop-note">{emphasised(h('targetNote', { own: formatNumber(inputs.equip?.['healReceived'] || 0, 0, 2) }))}</p>
        {examples.length > 0 && <>
          <div className="psec">{h('targetExamples')}</div>
          <div className="pstats one tight">
            {examples.map((example) => <Fragment key={example.id}>{kv(example.name, percent(example.value))}</Fragment>)}
          </div>
        </>}
        <div className="rot-addline heal-pop-search"><Render tag="button" props={{ type: 'button', icon: 'search', label: h('targetSearch'), className: 'rot-add', button: true,
          click: () => { close(); services.layout.openItemSearch({ compare: false, bonuses: ['healReceived'] }); } }}></Render></div>
      </>;
      case 'targetHp': return <>
        <div className="ptitle">{h('targetHpField')}</div>
        <p className="heal-pop-note">{emphasised(h('targetHpNote', { own: whole(ownMaxHp) }))}</p>
      </>;
      case 'formed': return openEntry?.solve ? formedPopover(openEntry, openEntry2) : null;
      case 'details': return openEntry?.solve ? detailsPopover(openEntry, openEntry2) : null;
      default: return null;
    }
  };
  // A popover is drawn in a portal, outside the panel's root, so its body carries the
  // scopes Batalha's sheets style these rows under.
  const popoverScope = 'ui-scope-app-battle-hud ui-scope-app-rotation-list';

  return createElement('app-heal-hud', null, (
    <div className="hud ui-scope-app-battle-hud">
      {isComparing && compareLabel && <div className="hud-cmp-ribbon">{t('hud.comparingPrefix', { what: compareLabel })}</div>}
      <div className="hud-cards">
        {/* No `hud-card` here, on purpose, though Batalha's column holds one. Batalha
            strips its own card to nothing — transparent, no border, no shadow, no padding
            — with a rule that only outranks the one giving a card its border when it
            matches the `app-battle-hud` ELEMENT. Borrowing the scope through the class
            makes the two equally specific, and three other stylesheets re-emit the border
            rule after it, so a card here would draw an outer box Batalha does not have. */}
        <div className="hud-card-col hud-card-col--skill">
          <div className="hud-rot-tabs" role="group" aria-label={t('rot.tabsLabel')}>
            {Array.from({ length: tabCount }, (_unused, index) => {
              const label = tabLabel(index);
              const active = index === activeTab;
              return <span key={index} className={['hud-rot-tab', active ? 'hud-rot-tab--active' : ''].filter(Boolean).join(' ')}>
                <button type="button" className="hud-rot-tab-pick" aria-pressed={active}
                  onClick={() => changeTabs(next => selectRotationTab(next, index))}>{label}</button>
                {tabCount > 1 && <button type="button" className="hud-rot-tab-close" aria-label={t('rot.removeTab', { name: label })}
                  onClick={() => changeTabs(next => removeRotationTab(next, index))}><Render tag="app-icon" props={{ name: 'times' }}></Render></button>}
              </span>;
            })}
            {tabCount < MAX_ROTATION_TABS && <button type="button" className="hud-rot-tab-add" aria-label={t('rot.addTab')}
              onClick={() => changeTabs(addRotationTab)}><Render tag="app-icon" props={{ name: 'plus' }}></Render></button>}
          </div>

          <div className="hud-rot-layout">
            <HealRotationList className="hud-rot-col" entries={view.entries} entries2={view2?.entries ?? null} isComparing={isComparing}
              rotation={view.rotation} isInProcessingPreset={isInProcessingPreset} damagePerCycle={cycle.damagePerCycle}
              headControl={headControl} healOptions={healOptions} partyValues={partyValues} tips={tips}
              rotationChange={(change: { rotation: string[]; stacks: number[] }) => changeRotation(change.rotation, change.stacks)}
              stackChange={(change: { index: number; stack: number }) => changeRotation(view.rotation,
                view.stacks.map((stack, index) => (index === change.index ? change.stack : stack)))}
              clearClick={() => changeRotation([], [])}
              detailsClick={(click: { index: number; event: any }) => show('details', click.event, click.index)}
              damageClick={(click: { index: number; event: any }) => show('formed', click.event, click.index)} />

            <div className={['hud-dps-col', view.rotation.length ? '' : 'hud-dps-col--empty'].filter(Boolean).join(' ')}>
              <div className="hud-hero-strip">
                <div className="hud-hero-fig">
                  <div className="cap2">{h(single ? 'rate' : 'rateCombo')}</div>
                  <div className="hud-hero-nums">
                    <Render tag="span" props={{ className: 'pnum clickable', ...clickable('steps', h('stepsTitle')) }}>{whole(cycle.sustainedDps)}</Render>
                    {cycle2 && <><span className="vsarrow">→</span>
                      <Render tag="span" props={{ className: 'pnum sim clickable', ...clickable('steps', h('stepsTitle')) }}>{whole(cycle2.sustainedDps)}</Render>
                      {delta(cycle.sustainedDps, cycle2.sustainedDps)}</>}
                  </div>
                </div>
                <div className="hud-hero-fig">
                  <div className="cap2 cap2--plain">{t(single ? 'hud.perUse' : 'hud.perCycle')}</div>
                  <div className="hud-hero-nums">
                    <Render tag="span" props={{ className: 'hud-percycle clickable', ...clickable('steps', h('stepsTitle')) }}>{whole(cycle.damagePerCycle)}</Render>
                    {cycle2 && <><span className="vsarrow">→</span>
                      <Render tag="span" props={{ className: 'hud-percycle sim clickable', ...clickable('steps', h('stepsTitle')) }}>{whole(cycle2.damagePerCycle)}</Render>
                      {delta(cycle.damagePerCycle, cycle2.damagePerCycle)}</>}
                  </div>
                </div>
                <div className="hud-hero-divider"></div>
                <div className="hud-hero-meta">
                  <div className="hud-meta">
                    <span className="hud-cycle-len">{t('hud.cycleSeconds', { seconds: formatNumber(cycle.cycleDuration, 2, 2) })}</span>
                    {cycle2 && <><span className="vsarrow">→</span><span className="sim">{seconds(cycle2.cycleDuration)}</span></>}
                  </div>
                  {showsFirstCycle && <Render tag="div" props={{ className: 'hud-meta clickable dotted', role: 'button', tabIndex: '0',
                    click: (event: any) => show('first', event), activateWithKeys: true }}>
                    {' '}{t('hud.firstCycleChip')}{' '}<b>{seconds(cycle.firstCycleDuration)}</b>
                    <span className="hud-sep">·</span>{` ${h('rateShort')} `}<b>{whole(cycle.firstCycleDps)}</b>
                  </Render>}
                </div>
              </div>

              <div className="hud-tl-head">
                <span className="cap2">{t('hud.timelineCap')}</span>
                <Render tag="app-icon" props={{ role: 'button', tabIndex: '0', name: 'question-circle', label: t('hud.castHelpLabel'), className: 'hud-help',
                  click: (event: any) => show('cast', event), activateWithKeys: true }}></Render>
                {cycle.isAspdLimited && <Render tag="button" props={{ type: 'button', label: t('hud.aspdLimitChip'), className: 'hud-warn-chip', button: true,
                  click: (event: any) => show('aspd', event) }}></Render>}
              </div>
              <Render tag="app-rotation-timeline" props={{ cycle, entries: view.entries, cycle2, entries2: view2?.entries ?? null,
                iconClick: (click: { index: number; event: any }) => show('details', click.event, click.index) }}></Render>
            </div>
          </div>
        </div>
      </div>

      <Popover anchor={open?.anchor ?? null} onClose={close}
        ariaLabel={open?.kind === 'target' ? h('targetHelp') : open?.kind === 'targetHp' ? h('targetHpHelp') : undefined}
        className={open?.kind === 'details' ? 'heal-pop rot-details-panel' : 'heal-pop'}>
        <div className={`heal-pop-body ${popoverScope}`}>{popoverBody()}</div>
      </Popover>
    </div>
  ));
}
