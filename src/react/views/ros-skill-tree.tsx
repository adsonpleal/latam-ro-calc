import { MouseEvent, KeyboardEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  isRosFreeSkill, lowerRosSkill, maximizeRosSkill, raiseRosSkill, resetRosTab, RosClassTree, rosPointsToOpen, rosSkillLevel, RosSkillLevels,
  rosSpentPoints, RosTreeChange, RosTreeSkill, ROS_TAB_POINTS, ROS_TOTAL_POINTS,
} from '../../app/ros/ros-skill-tree';
import { TextKey } from '../../app/i18n';
import { prettyItemDesc, skillDescHtml } from '../../app/utils/pretty-item-desc';
import { iconUrl, missingIcon } from '../services/assets';
import type { CalculatorSession } from '../state/calculator-session';
import { useText } from '../state/use-text';
import { Dialog } from '../ui/dialog';
import { Button, Icon } from '../ui/primitives';
import { SelectButton } from '../ui/select-button';
import { useTooltip } from '../ui/tooltip';

/**
 * The class's skill tree the way the client draws it: seven columns, each skill in its own
 * cell. The rules are `ros-skill-tree.ts`'s; this file asks and shows the answer.
 *
 * A mouse works the grid directly, as in the game. A finger picks a skill first and works it
 * from the panel under the grid, whose buttons are large enough to hit; so does a keyboard,
 * which can also use the cell itself. Styles in `ros.css`.
 */

const TAB_LABELS: TextKey[] = ['ros.treeTab1', 'ros.treeTab2', 'ros.treeTab3'];

type Raise = 'raise' | 'lower' | 'max';
type Notice = { text: string; refused?: boolean; undo?: RosSkillLevels };

export function RosSkillTree({ vm }: { vm: CalculatorSession }) {
  const t = useText();
  const tree = vm.ros.treeOf(vm.model.class);
  return <Dialog visible modal dismissableMask className="ros-tree" style={{ width: '1080px', maxWidth: '96vw' }}
    header={`${t('ros.tree')} · ${vm.classLabel(vm.model.class)}`}
    footer={<Button label={t('ros.treeDone')} icon="check" onClick={() => vm.action(() => vm.closeRosTree())} />}
    onVisibleChange={(visible) => { if (!visible) vm.action(() => vm.closeRosTree()); }}>
    {tree && <TreeBody vm={vm} tree={tree} />}
  </Dialog>;
}

function TreeBody({ vm, tree }: { vm: CalculatorSession; tree: RosClassTree }) {
  const t = useText();
  const levels: RosSkillLevels = vm.model.rosSkillTree ?? {};
  const [tab, setTab] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [pointed, setPointed] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const spent = rosSpentPoints(tree, levels);
  const missing = rosPointsToOpen(tree, levels, tab);
  const needed = useMemo(() => requirementsOf(tree, pointed ?? picked), [tree, pointed, picked]);
  const active = picked === null ? undefined : tree.byId.get(picked);
  const grid = useRef<HTMLDivElement>(null);
  // The panel takes its height from the grid, which can leave the picked skill out of sight.
  useLayoutEffect(() => {
    if (picked !== null) grid.current?.querySelector('.ros-skill--picked')?.scrollIntoView({ block: 'nearest' });
  }, [picked]);

  const names = (skills: RosTreeSkill[]) => skills.map(({ label }) => label).join(', ');
  const store = (next: RosSkillLevels) => vm.action(() => vm.onRosTreeChange(next));
  const refusal = (skill: RosTreeSkill, change: RosTreeChange, kind: Raise): string | null => {
    if (change.ok !== false) return null;
    if (change.reason === 'points') return t('ros.treeRefusedPoints', { missing: change.missing, name: skill.label });
    if (change.reason === 'dependents') return t('ros.treeRefusedDependents', { name: skill.label, names: names(change.dependents) });
    if (change.reason === 'gate') {
      return kind === 'lower' ? t('ros.treeRefusedGateLower', { name: skill.label, tab: t(TAB_LABELS[change.tab]) })
        : t('ros.treeRefusedGate', { name: skill.label, missing: change.missing });
    }
    return isRosFreeSkill(skill) ? t(skill.quest ? 'ros.treeQuest' : 'ros.treeFree') : null;
  };
  const change = (skill: RosTreeSkill, kind: Raise) => {
    const result = { raise: raiseRosSkill, lower: lowerRosSkill, max: maximizeRosSkill }[kind](tree, levels, skill.id);
    if (result.ok) {
      store(result.levels);
      setNotice(null);
    } else {
      const text = refusal(skill, result, kind);
      setNotice(text ? { text, refused: !isRosFreeSkill(skill) } : null);
    }
  };
  const reset = (next: RosSkillLevels) => {
    store(next);
    setNotice({ text: t('ros.treeWasReset'), undo: levels });
  };

  return <div className="ros-tree__body">
    <div className="ros-tree__head">
      <SelectButton ariaLabel={t('ros.treeTabs')} className="ros-tree__tabs" value={tab} onChange={(value) => {
          // Pressing the open tab again reads as taking the choice back, and there is none to take.
          if (value === null) return;
          setTab(value);
          setPicked(null);
        }}
        options={TAB_LABELS.map((key, value) => ({ value, label: `${t(key)} ${spent.tabs[value]}/${ROS_TAB_POINTS[value]}` }))} />
      <span className="ros-tree__points">{t('ros.treeSpent', { spent: spent.total, total: ROS_TOTAL_POINTS })}
        <strong> · {t('ros.treeLeft', { left: ROS_TOTAL_POINTS - spent.total })}</strong></span>
      <span className="ros-tree__resets">
        <Button label={t('ros.treeResetTab')} icon="refresh" className="ui-button-outlined ui-button-sm" disabled={!spent.tabs[tab]}
          onClick={() => reset(resetRosTab(tree, levels, tab))} />
        <Button label={t('ros.treeResetAll')} icon="trash" className="ui-button-outlined ui-button-danger ui-button-sm" disabled={!spent.total}
          onClick={() => reset({})} />
      </span>
    </div>
    <p className="ros-tree__notice" role="status" data-refused={notice?.refused || undefined}>
      {notice ? <>{notice.text}{notice.undo && <Button label={t('ros.treeUndo')} className="ui-button-outlined ui-button-sm"
        onClick={() => { store(notice.undo); setNotice(null); }} />}</>
        : missing > 0 ? <><Icon name="lock" aria-hidden="true" /> {t('ros.treeGate', { missing })}</>
          : <><span className="ros-hint-mouse">{t('ros.treeHintMouse')}</span><span className="ros-hint-touch">{t('ros.treeHintTouch')}</span></>}
    </p>
    <div key={tab} ref={grid} className={`ros-grid ${missing > 0 ? 'ros-grid--closed' : ''}`} onMouseLeave={() => setPointed(null)}>
      {tree.tabs[tab].map((skill) => <SkillCell key={skill.id} skill={skill} level={rosSkillLevel(tree, levels, skill.id)}
        picked={picked === skill.id} neededLevel={needed.get(skill.id)} description={describe(vm, skill)}
        onPick={() => setPicked(skill.id)} onPoint={(on) => setPointed(on ? skill.id : null)} onChange={(kind) => change(skill, kind)} />)}
    </div>
    {active && <SkillPanel skill={active} level={rosSkillLevel(tree, levels, active.id)} description={describe(vm, active)}
      requires={active.requires.map(({ id, level }) => `${tree.byId.get(id)?.label} ${level}`).join(', ')}
      onChange={(kind) => change(active, kind)} />}
  </div>;
}

/** Every skill that has to be learned before `id`, with the level it has to reach. */
function requirementsOf(tree: RosClassTree, id: number | null): Map<number, number> {
  const needed = new Map<number, number>();
  const pending = [id];
  while (pending.length) {
    for (const required of tree.byId.get(pending.pop())?.requires ?? []) {
      if ((needed.get(required.id) ?? 0) >= required.level) continue;
      needed.set(required.id, required.level);
      pending.push(required.id);
    }
  }
  return needed;
}

/** The tournament client's own text. A skill it has none for keeps the simulator's. */
const describe = (vm: CalculatorSession, skill: RosTreeSkill): string => {
  const text = vm.ros.skillText[skill.id];
  return text ? prettyItemDesc(text) : skillDescHtml(skill.id);
};

interface SkillProps { skill: RosTreeSkill; level: number; description: string; onChange: (kind: Raise) => void; }

function SkillCell({ skill, level, description, picked, neededLevel, onPick, onPoint, onChange }: SkillProps & {
  picked: boolean; neededLevel?: number; onPick: () => void; onPoint: (on: boolean) => void;
}) {
  const t = useText();
  const free = isRosFreeSkill(skill);
  const pointer = useRef('mouse');
  const status = skill.blocked ? t('ros.treeBlocked') : free ? t(skill.quest ? 'ros.treeQuest' : 'ros.treeFree') : '';
  // A tap picks the skill: its description is in the panel, not over the finger.
  const tip = useTooltip({
    text: `${status ? `<b>${status}</b><br><br>` : ''}${description}`, position: 'right', className: 'item_desc_tooltip', showDelay: 500, escape: false, tap: false,
  });
  const click = (event: MouseEvent) => {
    onPick();
    if (pointer.current === 'touch' && !picked) return;
    onChange(event.shiftKey ? 'max' : 'raise');
  };
  const key = (event: KeyboardEvent) => {
    pointer.current = 'keyboard';
    if (['-', 'Backspace', 'Delete'].includes(event.key)) onChange('lower');
    else if (['+', '='].includes(event.key)) onChange('raise');
    else return;
    event.preventDefault();
  };
  const state = [
    level > 0 && 'ros-skill--learned', level > 0 && level === skill.maxLevel && 'ros-skill--max', skill.blocked && 'ros-skill--blocked',
    free && 'ros-skill--free', picked && 'ros-skill--picked', neededLevel !== undefined && (level >= neededLevel ? 'ros-skill--met' : 'ros-skill--needed'),
  ].filter(Boolean).join(' ');

  return <div className={`ros-skill ${state}`} style={{ gridColumn: skill.col + 1, gridRow: skill.row + 1 }} onMouseEnter={() => onPoint(true)}>
    <button type="button" className="ros-skill__pick" aria-label={t('ros.treeSkillAria', { name: skill.label, level, max: skill.maxLevel })}
      {...tip.triggerProps} onPointerDown={(event) => { tip.triggerProps.onPointerDown?.(event); pointer.current = event.pointerType; }} onClick={click} onKeyDown={key}
      onFocus={(event) => { tip.triggerProps.onFocus?.(event); onPoint(true); }}
      onBlur={(event) => { tip.triggerProps.onBlur?.(event); onPoint(false); }}
      onContextMenu={(event) => { event.preventDefault(); if (pointer.current !== 'touch') onChange('lower'); }}>
      <img src={iconUrl(skill.id, 'skill')} alt="" {...missingIcon} />
      <span className="ros-skill__name">{skill.label}</span>
      <span className="ros-skill__level">{level}/{skill.maxLevel}</span>
      {skill.blocked && <Icon name="lock" className="ros-skill__lock" aria-hidden="true" />}
      {neededLevel !== undefined && <span className="ros-skill__need" aria-hidden="true">{neededLevel}</span>}
    </button>
    {tip.tooltip}
    {!free && <span className="ros-skill__steps">
      <Button icon="minus" className="ui-button-sm" tabIndex={-1} aria-label={t('ros.treeLower', { name: skill.label })} disabled={!level} onClick={() => onChange('lower')} />
      <Button icon="plus" className="ui-button-sm" tabIndex={-1} aria-label={t('ros.treeRaise', { name: skill.label })} disabled={level >= skill.maxLevel} onClick={() => onChange('raise')} />
    </span>}
  </div>;
}

/** The skill picked on a narrow or touch screen, with controls a finger can hit. */
function SkillPanel({ skill, level, description, requires, onChange }: SkillProps & { requires: string }) {
  const t = useText();
  const free = isRosFreeSkill(skill);
  const tip = useTooltip({ text: description, position: 'top', className: 'item_desc_tooltip', escape: false });
  return <div className="ros-panel">
    <img src={iconUrl(skill.id, 'skill')} alt="" {...missingIcon} />
    <div className="ros-panel__text">
      <strong>{skill.label}</strong>
      {requires && <small>{t('ros.treeNeeds', { names: requires })}</small>}
      {(skill.blocked || free) && <small>{t(skill.blocked ? 'ros.treeBlocked' : skill.quest ? 'ros.treeQuest' : 'ros.treeFree')}</small>}
      {description && <Button label={t('ros.treeDescription')} className="ros-panel__description ui-button-outlined ui-button-sm" {...tip.triggerProps} />}
      {tip.tooltip}
    </div>
    {!free && <div className="ros-panel__steps">
      <Button icon="minus" aria-label={t('ros.treeLower', { name: skill.label })} disabled={!level} onClick={() => onChange('lower')} />
      <strong>{level}/{skill.maxLevel}</strong>
      <Button icon="plus" aria-label={t('ros.treeRaise', { name: skill.label })} disabled={level >= skill.maxLevel} onClick={() => onChange('raise')} />
      <Button label={t('ros.treeMax')} aria-label={t('ros.treeMaximize', { name: skill.label })} className="ui-button-outlined" disabled={level >= skill.maxLevel}
        onClick={() => onChange('max')} />
    </div>}
  </div>;
}
