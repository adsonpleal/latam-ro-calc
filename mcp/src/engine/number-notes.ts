/**
 * What a reader has to know before trusting a DPS: things the engine counts one way and a
 * fight goes another. Not mistakes of the build, so `validate_build` does not list them.
 */
import { resolveSkillMeta } from 'src/app/skills';
import { buffUptime, BuffUptime } from 'src/app/skills/buff-uptime';
import { ResolvedBuild } from './build-input';

export interface BuffWindow extends BuffUptime {
  name: string;
  label: string;
  level: number;
  /** The same build once the buff has run out. */
  without: ResolvedBuild;
}

/** The active buffs of the build that their own recarga keeps off part of the time. */
export function buffWindows(rb: ResolvedBuild): BuffWindow[] {
  const model = rb.model as any;

  return rb.char.activeSkills.flatMap(({ name }, index) => {
    const level = Number(model.activeSkills?.[index]) || 0;
    const uptime = buffUptime(name, level);
    if (!uptime) return [];
    const activeSkills = model.activeSkills.map((value: number, i: number) => (i === index ? 0 : value));
    const activeSkillMap = { ...model.activeSkillMap, [name]: 0 };

    return [{ ...uptime, name, label: resolveSkillMeta(name)?.label ?? name, level, without: { ...rb, model: { ...model, activeSkills, activeSkillMap } } }];
  });
}

/** Whether the rate of the build's attack skill is only VelAtq's (`rateUnconfirmed`). */
export function hasUnconfirmedRate(rb: ResolvedBuild): boolean {
  const name = String((rb.model as any).selectedAtkSkill ?? '').split('==')[0];

  return !!rb.char.atkSkills.find((skill) => skill.name === name || skill.value.split('==')[0] === name)?.rateUnconfirmed;
}

/** Defences the build has learned or switched on and does not get, for want of a shield. */
export function idleShieldSkills(rb: ResolvedBuild): string[] {
  const model = rb.model as any;
  if (model.shield) return [];
  const on = (list: { name: string }[], values: number[] | undefined, name: string) => Number(values?.[list.findIndex((skill) => skill.name === name)]) > 0;
  const names = [
    on(rb.char.activeSkills, model.activeSkills, 'Defending Aura') && 'Defending Aura',
    on(rb.char.passiveSkills, model.passiveSkills, 'Auto Guard') && 'Auto Guard',
  ].filter((name): name is string => !!name);

  return names.map((name) => resolveSkillMeta(name)?.label ?? name);
}

export function numberNotes(rb: ResolvedBuild): string[] {
  const notes = idleShieldSkills(rb).map((label) => `${label} só vale com escudo, e a build está sem: não foi contada.`);
  if (hasUnconfirmedRate(rb)) {
    notes.push('O cliente não informa conjuração, espera nem recarga desta habilidade: o DPS segue só a VelAtq e é um teto. Compare pelo dano por uso.');
  }

  return notes;
}
