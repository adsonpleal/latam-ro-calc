/**
 * Physical skills a player target defends against differently from an ordinary weapon hit.
 * Read from rAthena's renewal skill_db.yml, revision d4b8e7b8.
 */

/** `Type: Misc`: neither a weapon attack nor magic, so Aura Sagrada and Bloqueio (which look
 *  for BF_WEAPON) never see them. Only the skills this engine has. */
export const MISC_DAMAGE_SKILL_IDS: ReadonlySet<number> = new Set([
  129, // Ataque Aéreo
  2239, // Bomba Relógio. bROWiki says it too: "Ignora Bloqueio, Aparar Golpe e Reflexo de Combate"
]);

/** Weapon attacks flagged `IgnoreAutoGuard`. */
export const IGNORES_AUTO_GUARD_SKILL_IDS: ReadonlySet<number> = new Set([
  229, // AM_DEMONSTRATION
  230, // AM_ACIDTERROR
  368, // PA_SACRIFICE
  406, // ASC_METEORASSAULT
  503, // GS_BULLSEYE
  1004, // AS_VENOMKNIFE
  2243, // RA_WUGSTRIKE
  2244, // RA_WUGBITE
  2267, // NC_SELFDESTRUCTION
  2482, // GN_WALLOFTHORN
]);
