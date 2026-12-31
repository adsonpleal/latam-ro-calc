import { AttackDelay, Caster, EA, ExpertFighter, ExpertMagician, HitPlus, Sharp } from './_basic';

/**
 * Armas de Apoio — the booster weapons of the Evento de Evolução, enchanted by the Lenore
 * the Sino summons. Two sockets, the 4th first: it takes the crit / precision / delay / cast
 * stones, and the 3rd takes the three "Especialista" stones. Every entry is level 5.
 *
 * The wiki's table and rAthena's item_enchant (group 36, which numbers sockets from 0) put
 * the stones in the same sockets. The wiki's cost line gives the two prices the other way
 * round from rAthena, which does not matter here: the calculator has no costs.
 *
 * @see https://browiki.org/wiki/Evento_de_Evolução#Encantamento
 */
export const boosterWeapon3 = [ExpertFighter._5, EA._5, ExpertMagician._5];
export const boosterWeapon4 = [Sharp._5, HitPlus._5, AttackDelay._5, Caster._5];

/** The 39 "de Apoio" weapons, by aegisName. RS_B_Bow is LATAM's; rAthena lists the other 38. */
export const BOOSTER_WEAPONS = [
  'PG_B_Sword',
  'HS_T_Sword',
  'MF_B_Dagger',
  'SN_B_Dagger',
  'BC_B_Spear',
  'SB_B_Book',
  'ML_B_Book',
  'SS_B_Book',
  'ES_B_Stick',
  'AN_B_Wand',
  'SP_B_Fox',
  'GB_B_Fox',
  'ES_B_Staff',
  'EC_B_Staff',
  'SN_B_Wand',
  'PS_B_Knuckle',
  'CP_B_Knuckle',
  'MV_B_Violin',
  'RS_B_Violin',
  'MV_B_Whip',
  'RS_B_Whip',
  'AK_B_Mace',
  'AC_B_Club',
  'DD_B_Mace',
  'IW_B_T_Sword',
  'RC_B_Katar',
  'CA_B_Katar',
  'PT_B_Axe',
  'HB_B_T_Spear',
  'CS_B_Staff',
  'CJ_B_Staff',
  'FCH_B_Huuma',
  'SN_B_Huuma',
  'TB_B_Bow',
  'AS_B_Bow',
  'SB_B_Bow',
  'RS_B_Bow',
  'DF_B_Revolver',
  'FR_B_Gatling',
] as const;
