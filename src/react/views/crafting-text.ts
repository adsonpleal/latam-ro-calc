import { Locale, TextParams, fill } from '../../app/core/i18n';
import { useLocale } from '../state/use-text';

/**
 * The Criação panel's own words, in the three languages the app publishes.
 *
 * Kept beside the panel instead of in `src/app/i18n/pt-br.ts` for the reason `heal-text.ts`
 * states: the shared catalog is in the startup bundle every visitor downloads, and this
 * panel exists for two class lines. Its sentences load with it, on demand. Only the tab's
 * own header (`calc.crafting`) is in the shared catalog, because the accordion reads it
 * before the panel is loaded.
 *
 * ## The names
 *
 * The **skill** names are the client's own, in each language, as bROWiki's infobox prints
 * them ("Pharmacy / Farmacia", "Iron Tempering / Templado de Hierro"). `instructionChange`
 * is not the only exception: bROWiki publishes no Spanish name for `HVAN_INSTRUCT`,
 * `CR_FULLPROTECTION`, `GN_S_PHARMACY` or `GN_MIX_COOKING`, so each of those Spanish
 * entries keeps the pt-BR one rather than inventing a translation. The English names of
 * the last two are iRO Wiki's own (`Special_Pharmacy`, `Mix_Cooking`).
 *
 * The **item** names are not here at all: they are the client's own in all three languages,
 * copied out of the `latam-items*.json` files into `crafting-item-names.ts` and read by id.
 * Nothing in this file is an item.
 */
const ptBR = {
  skillPharmacy: 'Preparar Poção',
  skillIron: 'Trabalhar Ferro',
  skillSteel: 'Trabalhar Aço',
  skillStone: 'Produzir Pedra Fundamental',
  potionResearch: 'Pesquisa de Poções',
  instructionChange: 'Mudança de Planos',

  listCap: 'Criação',
  settings: 'Configurações',
  clear: 'Limpar',
  addPlaceholder: 'Escolha o item',
  skillSpecialPharmacy: 'Farmacologia Avançada',
  skillMixedCooking: 'Culinária Avançada',
  fullProtection: 'Proteção Química Total',
  yieldCap: '{batch} por preparo',
  yieldTitle: 'Quantos saem por preparo',
  yieldNote: 'Esta habilidade não falha: ela devolve uma quantidade, que varia a cada preparo.',
  addSkill: 'Adicionar habilidade',
  addItem: 'Adicionar item',
  skillPlaceholder: 'Escolha a habilidade',
  removeSkill: 'Tirar {name} da lista',
  removeSkillRow: 'Tirar {name} da lista, com o item dela',
  removeSkillRows: 'Tirar {name} da lista, com os {count} itens dela',
  allItemsAdded: 'Todos os itens desta habilidade já estão na lista.',
  allSkillsAdded: 'Todas as habilidades de criação já estão na lista.',
  emptyText: 'Escolha uma habilidade e adicione os itens que você quer fabricar.',
  remove: 'Tirar {name} da lista',
  quantityLabel: 'Quantos itens de {name}',

  chanceCap: 'Chance',
  profitCap: 'Lucro esperado',
  costCap: 'Custo total',
  revenueCap: 'Receita esperada',
  attemptsMeta: '{attempts} tentativas',
  perItem: '{value} por item',

  chanceHelp: 'Ver como a chance de sucesso é calculada',
  chanceTitle: 'Como a chance de sucesso é calculada',
  rowOwn: '{skill} Nv{level} (×{per})',
  rowSupport: '{skill} Nv{level}',
  rowJob: 'Nv. de classe × 0,2',
  rowDex: 'DES × 0,1',
  rowLuk: 'SOR × 0,1',
  rowInt: 'INT × 0,05',
  rowBase: '= Base',
  rowRate: 'Taxa do item',
  rowChance: '= Chance de sucesso',
  rangeNote: 'A taxa de cada item é publicada como faixa, e nenhuma fonte dá o valor exato. Os números de custo e lucro usam o meio da faixa.',
  disputedNote: 'A iRO Wiki publica esta fórmula com a ressalva de que a matemática da criação de poções ainda é discutida.',
  flatNote: 'Esta habilidade não lê atributo nenhum: a bROWiki publica uma chance fixa por nível aprendido.',
  alwaysNote: 'A bROWiki registra que Fragmento Estelar sempre sai com 100% de sucesso.',
  sourceNote: 'Fórmula, receitas e ids da bROWiki; a fórmula de Preparar Poção foi conferida na iRO Wiki.',

  recipeHelp: 'Ver a receita e o custo por tentativa',
  recipeTitle: 'Receita e custo por tentativa',
  materialsCap: 'Materiais',
  catalystCap: 'Gasto em toda tentativa',
  attemptCostRow: '= Custo por tentativa',
  consumedNote: 'Os materiais são gastos mesmo quando a criação falha, e é por isso que o custo por item é o custo da tentativa dividido pela chance.',
  perAttemptRow: 'Itens por tentativa',
  attemptsRow: 'Tentativas esperadas',
  costPerItemRow: 'Custo esperado por item',
  saleRow: 'Venda por item',
  profitPerItemRow: '= Lucro por item',
  noPriceNote: 'Sem preços informados o custo fica em zero. Abra Configurações para preencher.',
  noSaleNote: 'Sem preço de venda o lucro é só o custo, em negativo. Abra Configurações para preencher.',
  yieldHelp: 'Ver quantos itens saem por preparo',

  settingsTitle: 'Configurações de preços',
  materialsSection: 'Preço dos materiais',
  saleSection: 'Preço de venda',
  pricesNote: 'Os preços ficam salvos neste navegador e valem para as próximas sessões.',
  emptyPrices: 'Adicione um item à lista para informar os preços da receita.',
  done: 'Pronto',
  priceOf: 'Preço de {name}',
  salePriceOf: 'Venda de {name}',
  levelOf: 'Nível de {skill}',
};

export type CraftingTextKey = keyof typeof ptBR;

const es: Record<CraftingTextKey, string> = {
  skillPharmacy: 'Farmacia',
  skillIron: 'Templado de Hierro',
  skillSteel: 'Templado de Acero',
  skillStone: 'Creación de Piedra Encantada',
  potionResearch: 'Aprendizaje de Pociones',
  instructionChange: 'Mudança de Planos',

  listCap: 'Creación',
  settings: 'Ajustes',
  clear: 'Limpiar',
  addPlaceholder: 'Elige el ítem',
  skillSpecialPharmacy: 'Farmacologia Avançada',
  skillMixedCooking: 'Culinária Avançada',
  fullProtection: 'Proteção Química Total',
  yieldCap: '{batch} por preparación',
  yieldTitle: 'Cuántos salen por preparación',
  yieldNote: 'Esta habilidad no falla: devuelve una cantidad, que varía en cada preparación.',
  addSkill: 'Agregar habilidad',
  addItem: 'Agregar ítem',
  skillPlaceholder: 'Elige la habilidad',
  removeSkill: 'Quitar {name} de la lista',
  removeSkillRow: 'Quitar {name} de la lista, con su ítem',
  removeSkillRows: 'Quitar {name} de la lista, con sus {count} ítems',
  allItemsAdded: 'Todos los ítems de esta habilidad ya están en la lista.',
  allSkillsAdded: 'Todas las habilidades de creación ya están en la lista.',
  emptyText: 'Elige una habilidad y añade los ítems que quieres fabricar.',
  remove: 'Quitar {name} de la lista',
  quantityLabel: 'Cuántos ítems de {name}',

  chanceCap: 'Probabilidad',
  profitCap: 'Ganancia esperada',
  costCap: 'Costo total',
  revenueCap: 'Ingreso esperado',
  attemptsMeta: '{attempts} intentos',
  perItem: '{value} por ítem',

  chanceHelp: 'Ver cómo se calcula la probabilidad de éxito',
  chanceTitle: 'Cómo se calcula la probabilidad de éxito',
  rowOwn: '{skill} Nv{level} (×{per})',
  rowSupport: '{skill} Nv{level}',
  rowJob: 'Nv. de clase × 0,2',
  rowDex: 'DES × 0,1',
  rowLuk: 'SUE × 0,1',
  rowInt: 'INT × 0,05',
  rowBase: '= Base',
  rowRate: 'Tasa del ítem',
  rowChance: '= Probabilidad de éxito',
  rangeNote: 'La tasa de cada ítem se publica como rango, y ninguna fuente da el valor exacto. Los números de costo y ganancia usan el medio del rango.',
  disputedNote: 'La iRO Wiki publica esta fórmula con la salvedad de que la matemática de la creación de pociones aún se discute.',
  flatNote: 'Esta habilidad no lee ningún atributo: la bROWiki publica una probabilidad fija por nivel aprendido.',
  alwaysNote: 'La bROWiki registra que Fragmento Estelar siempre sale con 100% de éxito.',
  sourceNote: 'Fórmula, recetas e ids de la bROWiki; la fórmula de Farmacia se contrastó con la iRO Wiki.',

  recipeHelp: 'Ver la receta y el costo por intento',
  recipeTitle: 'Receta y costo por intento',
  materialsCap: 'Materiales',
  catalystCap: 'Se gasta en cada intento',
  attemptCostRow: '= Costo por intento',
  consumedNote: 'Los materiales se gastan aunque la creación falle, y por eso el costo por ítem es el costo del intento dividido por la probabilidad.',
  perAttemptRow: 'Ítems por intento',
  attemptsRow: 'Intentos esperados',
  costPerItemRow: 'Costo esperado por ítem',
  saleRow: 'Venta por ítem',
  profitPerItemRow: '= Ganancia por ítem',
  noPriceNote: 'Sin precios indicados el costo queda en cero. Abre Ajustes para completarlos.',
  noSaleNote: 'Sin precio de venta la ganancia es solo el costo, en negativo. Abre Ajustes para completarlo.',
  yieldHelp: 'Ver cuántos ítems salen por preparación',

  settingsTitle: 'Ajustes de precios',
  materialsSection: 'Precio de los materiales',
  saleSection: 'Precio de venta',
  pricesNote: 'Los precios quedan guardados en este navegador y valen para las próximas sesiones.',
  emptyPrices: 'Añade un ítem a la lista para indicar los precios de la receta.',
  done: 'Listo',
  priceOf: 'Precio de {name}',
  salePriceOf: 'Venta de {name}',
  levelOf: 'Nivel de {skill}',
};

const en: Record<CraftingTextKey, string> = {
  skillPharmacy: 'Pharmacy',
  skillIron: 'Iron Tempering',
  skillSteel: 'Steel Tempering',
  skillStone: 'Enchantedstone Craft',
  potionResearch: 'Potion Research',
  instructionChange: 'Instruction Change',

  listCap: 'Crafting',
  settings: 'Settings',
  clear: 'Clear',
  addPlaceholder: 'Pick the item',
  skillSpecialPharmacy: 'Special Pharmacy',
  skillMixedCooking: 'Mix Cooking',
  fullProtection: 'Full Chemical Protection',
  yieldCap: '{batch} per batch',
  yieldTitle: 'How many come out of one batch',
  yieldNote: 'This skill cannot fail: it hands back a quantity, which varies from batch to batch.',
  addSkill: 'Add skill',
  addItem: 'Add item',
  skillPlaceholder: 'Pick the skill',
  removeSkill: 'Take {name} off the list',
  removeSkillRow: 'Take {name} off the list, with its item',
  removeSkillRows: 'Take {name} off the list, with its {count} items',
  allItemsAdded: 'Every item this skill makes is already on the list.',
  allSkillsAdded: 'Every crafting skill is already on the list.',
  emptyText: 'Pick a skill and add the items you want to make.',
  remove: 'Take {name} off the list',
  quantityLabel: 'How many {name}',

  chanceCap: 'Chance',
  profitCap: 'Expected profit',
  costCap: 'Total cost',
  revenueCap: 'Expected revenue',
  attemptsMeta: '{attempts} attempts',
  perItem: '{value} per item',

  chanceHelp: 'See how the success chance is worked out',
  chanceTitle: 'How the success chance is worked out',
  rowOwn: '{skill} Lv{level} (×{per})',
  rowSupport: '{skill} Lv{level}',
  rowJob: 'Job level × 0.2',
  rowDex: 'DEX × 0.1',
  rowLuk: 'LUK × 0.1',
  rowInt: 'INT × 0.05',
  rowBase: '= Base',
  rowRate: 'Item rate',
  rowChance: '= Success chance',
  rangeNote: 'Each item\'s rate is published as a range, and no source gives the exact value. The cost and profit figures use the middle of the range.',
  disputedNote: 'iRO Wiki publishes this formula with the caveat that potion creation math is still disputed.',
  flatNote: 'This skill reads no stat at all: bROWiki publishes a flat chance per learned level.',
  alwaysNote: 'bROWiki records that Star Crumb always comes out at 100% success.',
  sourceNote: 'Formula, recipes and ids from bROWiki; the Pharmacy formula was cross-checked against iRO Wiki.',

  recipeHelp: 'See the recipe and the cost of one attempt',
  recipeTitle: 'Recipe and cost per attempt',
  materialsCap: 'Materials',
  catalystCap: 'Spent on every attempt',
  attemptCostRow: '= Cost per attempt',
  consumedNote: 'The materials are spent on a failed attempt too, which is why the cost per item is the cost of one attempt divided by the chance.',
  perAttemptRow: 'Items per attempt',
  attemptsRow: 'Expected attempts',
  costPerItemRow: 'Expected cost per item',
  saleRow: 'Sale per item',
  profitPerItemRow: '= Profit per item',
  noPriceNote: 'With no prices filled in the cost stays at zero. Open Settings to fill them.',
  noSaleNote: 'With no sale price the profit is just the cost, as a loss. Open Settings to fill it in.',
  yieldHelp: 'See how many items come out of one batch',

  settingsTitle: 'Price settings',
  materialsSection: 'Material prices',
  saleSection: 'Sale price',
  pricesNote: 'Prices are kept in this browser and carry over to the next session.',
  emptyPrices: 'Add an item to the list to fill in its recipe prices.',
  done: 'Done',
  priceOf: 'Price of {name}',
  salePriceOf: 'Sale of {name}',
  levelOf: 'Level of {skill}',
};

export const CRAFTING_TEXT: Readonly<Record<Locale, Record<CraftingTextKey, string>>> = { 'pt-BR': ptBR, es, en };

export type CraftingText = (key: CraftingTextKey, params?: TextParams) => string;

/** The panel's own lookup, in the language the reader chose. */
export function useCraftingText(): CraftingText {
  const table = CRAFTING_TEXT[useLocale()] ?? ptBR;
  return (key, params) => (params ? fill(table[key], params) : table[key]);
}
