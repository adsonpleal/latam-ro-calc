import { SKILL_FORMULA_VERSION_OPTIONS, SKILL_REBALANCE_REFERENCES, normalizeSkillFormulaVersion } from '../../app/skills/skill-formula-version';
import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { useServices } from '../services/application';
import { useText } from '../state/use-text';
import { Icon } from './primitives';
import { Popover } from './popover';
import './skill-formula-selector.css';

/**
 * The rebalance selector. It takes no props: the value and the busy flag come from
 * `CalculatorLayout`, which the session keeps in step with the build, so it can be mounted
 * in more than one place without any copy holding state of its own.
 *
 * It is mounted twice, in the two panels the version decides and that a reader compares
 * against each other: the Habilidades panel (the passives and the active effects) and
 * Batalha's rotation head (the numbers). Both windows show the one value, so moving either
 * moves the other and rebuilds the catalog once (card ewYzNqc7k9A95Ckur4vb).
 *
 * The previews gate lives here rather than at each mount point, because every mount point
 * wants it: the whole feature is hidden while the reader has previews off, and so is RO
 * Stars, which runs on one set of formulas.
 */
export function SkillFormulaSelector() {
  const layout = useServices().layout;
  const t = useText();
  const value = useSyncExternalStore(layout.skillFormula.subscribe, layout.skillFormula.getSnapshot);
  const disabled = useSyncExternalStore(layout.skillFormulaBusy.subscribe, layout.skillFormulaBusy.getSnapshot);
  const showsPreviews = useSyncExternalStore(layout.previews.subscribe, layout.previews.getSnapshot);
  // The tournament runs on one set of formulas.
  const visible = !useSyncExternalStore(layout.rosMode.subscribe, layout.rosMode.getSnapshot) && showsPreviews;
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const id = useId();
  useEffect(() => { if (!visible) setAnchor(null); }, [visible]);
  if (!visible) return null;
  return <div className="skill-formula-selector">
    <label className="skill-formula-field">
      <span>{t('formula.label')}</span>
      <select aria-label={t('formula.selectAria')} value={value} disabled={disabled}
        onChange={event => layout.setSkillFormula(normalizeSkillFormulaVersion(event.target.value))}
        style={{ background: 'var(--surface-card)', color: 'var(--text-color)', border: '1px solid var(--surface-border)', borderRadius: 4, padding: '4px 6px', minWidth: 0, maxWidth: '100%', font: 'inherit' }}>
        {SKILL_FORMULA_VERSION_OPTIONS.map(option => <option key={option.value} value={option.value}>{t(option.labelKey)}</option>)}
      </select>
    </label>
    <button type="button" className="skill-formula-info" aria-label={t('formula.references')} title={t('formula.references')}
      aria-expanded={!!anchor} aria-controls={anchor ? id : undefined} onClick={event => setAnchor(anchor ? null : event.currentTarget)}>
      <Icon name="info-circle" />
    </button>
    <Popover anchor={anchor} onClose={() => setAnchor(null)} ariaLabel={t('formula.references')} className="skill-formula-references">
      <div id={id}>
        <p>{t('formula.datesNote')}</p>
        {SKILL_REBALANCE_REFERENCES.map(rebalance => <section key={rebalance.value}>
          <h3>{t(rebalance.labelKey)}</h3>
          <ul>{rebalance.references.map(reference => <li key={reference.url}>
            <a href={reference.url} target="_blank" rel="noopener noreferrer">{t(reference.labelKey)} <Icon name="external-link" /></a>
          </li>)}</ul>
        </section>)}
      </div>
    </Popover>
  </div>;
}
