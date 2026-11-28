import type { ReactNode } from 'react';
import { RotationPickerOption } from '../../app/layout/pages/ro-calculator/battle-hud/battle-hud.logic';
import { splitSkillValue } from '../../app/core/rotation';
import { RotationListComponent } from './rotation-list';

/** The three sentences Batalha's list words around damage, said about a heal instead. */
export interface HealListTips {
  heal: string;
  compareHeal: string;
  contribution: (percent: string, total: string) => string;
}

/**
 * Batalha's rotation list, driven for heals — the Cura panel's "ROTAÇÃO" column.
 *
 * A subclass rather than a second list: the rows, the drag and keyboard reordering, the
 * duplicate and remove buttons, the level and counter dropdowns and the add picker are
 * all the parent's, drawn by the parent's own view. What changes is only what a heal
 * differs in — the picker offers the class's heals and no ataque básico, the head carries
 * the target field where Batalha has its formula selector, and the hover notes say "cura".
 *
 * Loaded with the Cura panel, so none of this is in the startup bundle.
 */
export class HealRotationListComponent extends RotationListComponent {
  /** Drawn in the head where Batalha has its formula selector. Its presence is also what
   *  tells the shared view to leave "Otimizar" out. */
  headControl: (() => ReactNode) | null = null;
  /** The heals this class can cast, as picker options. */
  healOptions: RotationPickerOption[] = [];
  /** Picker values whose step starts with a party-size counter. */
  partyValues: string[] = [];
  tips: HealListTips | null = null;

  override get skillOptions(): RotationPickerOption[] {
    return this.healOptions;
  }

  override damageTooltip(): string {
    return this.tips?.heal ?? '';
  }

  override compareDamageTooltip(): string {
    return this.tips?.compareHeal ?? '';
  }

  override contributionTooltip(entry: { contributionPercent: number }): string {
    return this.tips?.contribution(
      entry.contributionPercent.toFixed(1).replace('.', ','),
      Math.round(this.damagePerCycle).toLocaleString('pt-BR'),
    ) ?? '';
  }

  /** A skill is "already in the rotation" whatever level it was added at. */
  override isInRotation(value: string): boolean {
    const { name } = splitSkillValue(value);
    return this.rotation.some((entry) => splitSkillValue(entry).name === name);
  }

  /** A new step starts alone: a party of one, which is no party bonus at all. */
  override commitAdding(value: string) {
    if (!value) return this.cancelAdding();
    this.rotationChange.emit({
      rotation: [...this.rotation, value],
      stacks: [...this.entries.map((entry) => entry.stackCount), this.partyValues.includes(value) ? 1 : 0],
    });
    this.cancelAdding();
  }
}
