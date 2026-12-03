/**
 * The rebalance selector is one control for the whole build, and it lives in the topbar.
 *
 * It used to be mounted twice, in Batalha's rotation head and in the Auto-conjuração head,
 * each copy reading its value off a panel's own view model. Neither was in reach of the
 * Habilidades panel — the passives and the active effects the version also decides — so a
 * reader comparing a passive against the preview could not see, let alone change, which
 * rebalance was selected (card ewYzNqc7k9A95Ckur4vb).
 *
 * Nothing in a rendering test catches a panel growing a copy back: it renders perfectly
 * and simply holds a value the rest of the app disagrees with. So this spec scans the
 * views as text.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(process.cwd(), 'src/react');
function views(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return views(path);
    return entry.isFile() && entry.name.endsWith('.tsx') ? [path] : [];
  });
}
const topbar = join(root, 'views/content/app.topbar.tsx');
const selector = join(root, 'ui/skill-formula-selector.tsx');

describe('the global rebalance selector', () => {
  it('is mounted by the topbar and by no other view', () => {
    const mounting = views(root).filter(path => path !== selector && readFileSync(path, 'utf8').includes('<SkillFormulaSelector'));
    expect(mounting).toEqual([topbar]);
  });

  // Two mount points, one in the bar and one in the menu sheet; the width picks which is
  // on screen. A prop would make each of them a place for the value to drift, so both the
  // value and the write go through the layout service.
  it('reads and writes the version through the layout service', () => {
    const source = readFileSync(selector, 'utf8');
    expect(source).toContain('export function SkillFormulaSelector()');
    expect(source).toContain('layout.skillFormula.subscribe');
    expect(source).toContain('layout.setSkillFormula(');
  });
});
