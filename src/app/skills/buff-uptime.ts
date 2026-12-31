import { SKILL_ID_BY_NAME } from '.';

/**
 * The buffs whose recarga outlasts them, which the simulator counts as always on because a
 * build states what is active and not for how long. Whoever reads a DPS has to know that half
 * of the fight goes without Ilimitar.
 *
 * Seconds by level, one number when no level changes it. Both columns are the client's: the
 * duration from the skill's pt-BR description, the recarga from its delay window
 * (`skill-delay.json`). `buff-uptime.spec.ts` holds the table to both, and fails when the
 * client gains another one.
 */
const SHORT_BUFFS: Record<number, { duration: number | number[]; cooldown: number | number[] }> = {
  2318: { duration: [30, 45, 60, 75, 90], cooldown: 60 }, // Prestígio Divino
  2325: { duration: [60, 90, 120, 150, 180], cooldown: [500, 420, 340, 260, 180] }, // Consagração
  2428: { duration: 120, cooldown: 180 }, // Dança com Lobos
  2568: { duration: 60, cooldown: [100, 95, 90, 85, 80] }, // Furor
  3022: { duration: [30, 45, 60, 75, 90], cooldown: 60 }, // Inspiração
  5002: { duration: 150, cooldown: 300 }, // Ilimitar
  5212: { duration: [30, 60, 90, 120, 150, 180, 210, 240, 270, 300], cooldown: 60 }, // Determinação
  5285: { duration: [30, 60, 90, 120, 150, 180, 210, 240, 270, 300], cooldown: 60 }, // Carrasco Sombrio
  5317: { duration: [30, 60, 90, 120, 150], cooldown: 60 }, // Invocação do Abismo
  5447: { duration: [30, 60, 90, 120, 150], cooldown: 60 }, // Aliança Animal
  8006: { duration: [40, 35, 30, 25, 20], cooldown: 30 }, // Fortaleza
  8045: { duration: [45, 60, 75, 90, 105, 120, 135, 150, 165, 180], cooldown: 120 }, // Têmpera
};

export const SHORT_BUFF_IDS = Object.keys(SHORT_BUFFS).map(Number);

export interface BuffUptime {
  duration: number;
  cooldown: number;
  /** Share of the time the buff can be on, 0 to 1, recast as soon as it may be. */
  share: number;
}

const at = (value: number | number[], level: number): number => (Array.isArray(value) ? value[level - 1] : value);

/** How much of a fight the buff covers; undefined when it can be kept up all the time. */
export function buffUptime(name: string, level: number): BuffUptime | undefined {
  const row = SHORT_BUFFS[SKILL_ID_BY_NAME[name]];
  if (!row || !(level > 0)) return undefined;
  const [duration, cooldown] = [at(row.duration, level), at(row.cooldown, level)];

  return duration < cooldown ? { duration, cooldown, share: duration / cooldown } : undefined;
}
