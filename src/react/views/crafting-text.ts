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

  prices: 'Preços',
  clear: 'Limpar',
  addPlaceholder: 'Escolha o item',
  skillSpecialPharmacy: 'Farmacologia Avançada',
  skillMixedCooking: 'Culinária Avançada',
  fullProtection: 'Proteção Química Total',
  yieldTitle: 'Quantos saem por preparo',
  yieldNote: 'Esta habilidade não falha: ela devolve uma quantidade, que varia a cada preparo.',
  addItem: 'Adicionar item',
  allItemsAdded: 'Todos os itens desta habilidade já estão na lista.',
  remove: 'Tirar {name} da lista',
  quantityCap: 'Qtd',
  quantityLabel: 'Quantos itens de {name}',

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
  flatNote: 'Esta habilidade não lê atributo nenhum: a bROWiki publica uma chance fixa por nível aprendido.',
  alwaysNote: 'A bROWiki registra que Fragmento Estelar sempre sai com 100% de sucesso.',

  profitHelp: 'Ver como o lucro esperado é calculado',
  quantityRow: 'Quantidade',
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

  pricesTitle: 'Preços',
  materialsSection: 'Preço dos materiais',
  saleSection: 'Preço de venda',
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

  prices: 'Precios',
  clear: 'Limpiar',
  addPlaceholder: 'Elige el ítem',
  skillSpecialPharmacy: 'Farmacologia Avançada',
  skillMixedCooking: 'Culinária Avançada',
  fullProtection: 'Proteção Química Total',
  yieldTitle: 'Cuántos salen por preparación',
  yieldNote: 'Esta habilidad no falla: devuelve una cantidad, que varía en cada preparación.',
  addItem: 'Agregar ítem',
  allItemsAdded: 'Todos los ítems de esta habilidad ya están en la lista.',
  remove: 'Quitar {name} de la lista',
  quantityCap: 'Cant.',
  quantityLabel: 'Cuántos ítems de {name}',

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
  flatNote: 'Esta habilidad no lee ningún atributo: la bROWiki publica una probabilidad fija por nivel aprendido.',
  alwaysNote: 'La bROWiki registra que Fragmento Estelar siempre sale con 100% de éxito.',

  profitHelp: 'Ver cómo se calcula la ganancia esperada',
  quantityRow: 'Cantidad',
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

  pricesTitle: 'Precios',
  materialsSection: 'Precio de los materiales',
  saleSection: 'Precio de venta',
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

  prices: 'Prices',
  clear: 'Clear',
  addPlaceholder: 'Pick the item',
  skillSpecialPharmacy: 'Special Pharmacy',
  skillMixedCooking: 'Mix Cooking',
  fullProtection: 'Full Chemical Protection',
  yieldTitle: 'How many come out of one batch',
  yieldNote: 'This skill cannot fail: it hands back a quantity, which varies from batch to batch.',
  addItem: 'Add item',
  allItemsAdded: 'Every item this skill makes is already on the list.',
  remove: 'Take {name} off the list',
  quantityCap: 'Qty',
  quantityLabel: 'How many {name}',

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
  flatNote: 'This skill reads no stat at all: bROWiki publishes a flat chance per learned level.',
  alwaysNote: 'bROWiki records that Star Crumb always comes out at 100% success.',

  profitHelp: 'See how the expected profit is worked out',
  quantityRow: 'Quantity',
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

  pricesTitle: 'Prices',
  materialsSection: 'Material prices',
  saleSection: 'Sale price',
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
