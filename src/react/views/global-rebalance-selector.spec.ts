/**
 * The rebalance selector is one value for the whole build, shown in two places.
 *
 * It used to be mounted three times — Batalha's rotation head, the Auto-conjuração head
 * and, through the battle HUD, the PVP panel — each copy reading its value off a panel's
 * own view model. None was in reach of the Habilidades panel, the passives and the active
 * effects the version also decides, so a reader comparing a passive against the preview
 * could not see, let alone change, which rebalance was selected (card ewYzNqc7k9A95Ckur4vb).
 *
 * The value now lives on `CalculatorLayout` and the control takes no props, so the two
 * mount points are two windows onto one value rather than two values. Nothing in a
 * rendering test catches a panel growing a copy back: it renders perfectly and simply
 * holds a value the rest of the app disagrees with. So this spec scans the views as text.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(process.cwd(), 'src/react');
function sources(dir: string, extension: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path, extension);
    return entry.isFile() && entry.name.endsWith(extension) ? [path] : [];
  });
}
const selector = join(root, 'ui/skill-formula-selector.tsx');
/** The panel that shows the buffs and the passives the version decides. */
const skills = join(root, 'views/content/ro-calculator.tsx');
/** Batalha's rotation head, which shows the numbers it decides. */
const rotation = join(root, 'views/content/rotation-list.tsx');
const topbar = join(root, 'views/content/app.topbar.tsx');

describe('the rebalance selector', () => {
  it('is mounted by the Habilidades panel and by the rotation head, and by no other view', () => {
    const mounting = sources(root, '.tsx')
      .filter(path => path !== selector && readFileSync(path, 'utf8').includes('<SkillFormulaSelector'));
    expect(mounting.sort()).toEqual([rotation, skills].sort());
  });

  // The maintainer asked for these two and not a third: the Auto-conjuração head had a
  // copy before the move and deliberately does not get it back.
  it('is not mounted by the topbar, in the bar or in the menu sheet', () => {
    const source = readFileSync(topbar, 'utf8');
    expect(source).not.toContain('SkillFormulaSelector');
    expect(source).not.toContain('topbar-formula');
  });

  // A prop would make each mount point a place for the value to drift, so both the value
  // and the write go through the layout service, and both mounts are bare tags.
  it('holds no state at either mount point', () => {
    for (const path of [skills, rotation]) {
      expect(readFileSync(path, 'utf8')).toContain('<SkillFormulaSelector />');
    }
    const source = readFileSync(selector, 'utf8');
    expect(source).toContain('export function SkillFormulaSelector()');
    expect(source).toContain('layout.skillFormula.subscribe');
    expect(source).toContain('layout.setSkillFormula(');
  });

  // The per-panel view-model fields the three old copies read from. A panel re-growing one
  // is how a second value gets back into the app.
  it('keeps no per-panel copy of the version on any controller', () => {
    const holding = sources(join(root, 'controllers'), '.ts')
      .filter(path => /skillFormulaVersion/.test(readFileSync(path, 'utf8')));
    expect(holding).toEqual([]);
  });
});
