import { Children, isValidElement, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { BattleHudComponent } from './battle-hud';
import { Content } from '../views/content/battle-hud';
import { DEFAULT_CATALOG } from '../../app/i18n';
import { translate } from '../../app/core/i18n';
import { RotationView } from '../../app/layout/pages/ro-calculator/battle-hud/rotation-view';

// The view reads its text through a hook; called as a plain function here, it needs the
// catalog handed to it directly. pt-BR is the source, so the assertions stay in pt-BR.
vi.mock('../state/use-text', () => ({
  useText: () => (key: string, params?: Record<string, string | number>) => translate(DEFAULT_CATALOG, key, params),
  useRichText: () => (key: string, params?: Record<string, string | number>) => translate(DEFAULT_CATALOG, key, params),
}));

// Walk the real view's element tree without a browser.
vi.mock('../views/render', async () => ({
  ...await import('../views/template-values'),
  Render: () => null,
}));

function textOf(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  let text = '';
  Children.forEach(node, (child) => {
    if (isValidElement<any>(child)) text += textOf(child.props.children);
    else text += textOf(child as ReactNode);
  });
  return text;
}

/** Every `.hud-meta` line of the hero strip, as the reader sees it. */
function metaLines(tree: ReactNode): string[] {
  const found: string[] = [];
  Children.forEach(tree, (child) => {
    if (!isValidElement<any>(child)) return;
    if (child.props.props?.className === 'hud-meta') found.push(textOf(child.props.children).replace(/\s+/g, ' ').trim());
    found.push(...metaLines(child.props.children));
  });
  return found;
}

function rotationView(dps: number, ttk: { seconds: number; text: string } | null, cyclesToKill: number): RotationView {
  return {
    entries: [],
    cycle: {
      lanes: [], cycleDuration: 1, firstCycleDuration: 1, damagePerCycle: dps, sustainedDps: dps,
      firstCycleDps: dps, aspdWaitTotal: 0, isAspdLimited: false, cdWaitTotal: 0, period: 1,
      isEstimate: false, unconstrainedDuration: 1,
    } as any,
    ttk,
    cyclesToKill,
    blocked: [],
    aspdPeriod: 0,
  };
}

/** A one-skill rotation whose compared item changes the damage but not the rate — the
 *  case in the card's screenshot. */
function hud({ comparing = true, cyclesToKill2 = 8 } = {}) {
  const vm = new BattleHudComponent((key, params) => translate(DEFAULT_CATALOG, key, params));
  const summary = (dps: number) => ({
    dmg: { skillDps: dps, skillMinDamage: dps, skillMaxDamage: dps },
    calcSkill: { totalHitPerSec: 1.85 },
    calc: { hitPerSecs: 1.85 },
    monster: { hp: 592_310 },
  });
  vm.totalSummary = summary(151_966);
  vm.totalSummary2 = comparing ? summary(145_980) : {};
  vm.isEnableCompare = comparing;
  vm.selectedChances = [];
  vm.rotation = ['Spirit Impact==5'];
  vm.rotationView = rotationView(151_966, { seconds: 4, text: '4s' }, 8);
  vm.rotationView2 = comparing ? rotationView(145_980, { seconds: 4.3, text: '4,3s' }, cyclesToKill2) : null;
  return vm;
}

// Card quNTj8N9nTqACTdvr9x4 (https://issues.latam-tools.com.br/t/quNTj8N9nTqACTdvr9x4):
// with an item in comparison, DPS and "Por uso" showed both builds while "Hab./s" and
// "Morre em" showed only the current one.
describe('Battle HUD hero meta in a comparison (card quNTj8N9nTqACTdvr9x4)', () => {
  it('shows the compared "Morre em" and kill count', () => {
    const lines = metaLines(Content({ vm: hud(), services: {} }));

    expect(lines).toContain('Morre em 4s→4,3s·8→8 usos');
  });

  it('shows the compared "Hab./s" even when the item leaves the rate unchanged', () => {
    const vm = hud();

    expect(vm.heroHitsPerSecSim).toBe(1.85);
    expect(metaLines(Content({ vm, services: {} }))).toContain('Hab./s 1,85→1,85');
  });

  it('pluralises the kill count by the compared figure it sits beside', () => {
    const lines = metaLines(Content({ vm: hud({ cyclesToKill2: 1 }), services: {} }));

    expect(lines).toContain('Morre em 4s→4,3s·8→1 uso');
  });

  it('keeps the single-build line unchanged outside a comparison', () => {
    const vm = hud({ comparing: false });
    const lines = metaLines(Content({ vm, services: {} }));

    expect(vm.heroHitsPerSecSim).toBeNull();
    expect(lines).toContain('Hab./s 1,85');
    expect(lines).toContain('Morre em 4s·8 usos');
  });
});
