import { ClassName } from '../jobs/_class-name';

export const AspdPotionList = [
  { label: 'Poção da Concentração', value: 645, bonus: 4 },
  { label: 'Poção do Despertar', value: 656, bonus: 6 },
  { label: 'Poção da Fúria Selvagem', value: 657, bonus: 9 },
];

/** The classes that can drink Poção da Fúria Selvagem. */
const FURIA_SELVAGEM_CLASSES = new Set<string>([
  ClassName.RuneKnight, ClassName.DragonKnight, ClassName.RoyalGuard, ClassName.ImperialGuard, ClassName.Genetic, ClassName.Biolo,
  ClassName.Mechanic, ClassName.Meister, ClassName.ShadowChaser, ClassName.AbyssChaser, ClassName.Warlock, ClassName.ArchMage,
  ClassName.Rebellion, ClassName.NightWatch, ClassName.SoulReaper, ClassName.SoulAscetic, ClassName.StarEmperor, ClassName.SkyEmperor,
]);

/** The attack-speed potions of {@link AspdPotionList} a class can drink. */
export const aspdPotionsFor = (className: string) => AspdPotionList.filter(({ value }) => value !== 657 || FURIA_SELVAGEM_CLASSES.has(className));

export const AspdPotionStackable = [{ label: 'Poção de Ouro', value: 12684, bonus: 3 }];

export const AspdPotionList2 = [{ label: 'Suco Celular Enriquecido', value: 12437 }, ...AspdPotionStackable];

export const AspdPotionFixBonus = new Map([...AspdPotionList, ...AspdPotionStackable].map((a) => [a.value, a.bonus]));
