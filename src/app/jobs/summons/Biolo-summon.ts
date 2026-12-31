import { EquipmentSummaryModel } from '../../models/equipment-summary.model';
import { SkillModel } from '../_character-base.abstract';

export const BioloMonster = {
  1: 'Cultivar Fada', // Wooden Fairy (skill 5345)
  2: 'Cultivar Bárbaro', // Wooden Warrior (skill 5344)
  3: 'Cultivar Árvore Infernal', // Hell Tree (skill 5348)
} as const;

type MonsterID = keyof typeof BioloMonster;

export const isBioloWoodenFairy = (id: number) => BioloMonster[id as MonsterID] === 'Cultivar Fada';
export const isBioloWoodenWarrior = (id: number) => BioloMonster[id as MonsterID] === 'Cultivar Bárbaro';

/**
 * The plants that pay their master a bonus directly, by dropdown value. The Fada and the
 * Bárbaro are not here: each changes one named skill of the master's instead, through the
 * predicates above (see Genetic.ts).
 *
 * The one entry is Aroma Infernal (EFST_BO_HELL_DUSTY), the status the summoned Árvore
 * Infernal keeps re-applying. Neither the skill text nor the status text states a
 * magnitude — the client's level table is duration and AP cost only, and the tooltip reads
 * "Aumenta o dano físico / à distância e o dano / contra Amorfo e Planta" with no number
 * anywhere. The two values come from https://browiki.org/wiki/Cultivar_%C3%81rvore_Infernal
 * ("Dano físico à distância +20%", "Dano físico contra a raça Planta e Amorfo +50%");
 * irowiki's Create Hell Tree page and the twRO description agree on the ranged 20% and
 * state the race clause without a figure. No source makes either value depend on the level.
 *
 * The tree re-casts the status for 30 s out of every 40 s, so it is not up for the whole
 * summon. The calculator prices one hit with it standing, as it does for every timed buff.
 */
const SUMMON_BONUS: Partial<Record<MonsterID, Partial<EquipmentSummaryModel>>> = {
  3: { range: 20, p_race_plant: 50, p_race_formless: 50 },
};

export const genBioloMonsterSkillList = (): SkillModel[] => {
  return [
    { label: '-', value: 0, isUse: false },
    ...Object.entries(BioloMonster).map(([value, label]) => {
      const id = Number(value) as MonsterID;

      return { label, value: id, isUse: true, bonus: SUMMON_BONUS[id] };
    }),
  ];
};
