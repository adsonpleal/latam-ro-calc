import { Locale } from './i18n';

/**
 * The client's own name for every item the Criação panel names, in the three languages the
 * interface ships — card uEik1SuGqvMlFbPEiPHH.
 *
 * None of these ids is in `items-core.json`: it carries equipment and the consumables that
 * change damage, not raw materials. But the LATAM client's names for them *are* in this
 * repository, in the three files `tools/build-web-data.mjs` reads as its source —
 * `src/assets/demo/data/latam-items.json`, `latam-items-es.json` and `latam-items-en.json`.
 * They never reach the browser only because `buildLocaleText` walks `item.json`, the
 * equipment table, so an id that exists only as a consumable can never be emitted.
 *
 * So the names are copied here rather than typed, and `crafting.spec.ts` reads those three
 * files back and fails on any entry that has drifted from them. Nothing in this table is a
 * translation of ours: every string is the one the client prints for that language.
 *
 * It lives beside the catalog, so it loads with the panel and not at startup.
 */
export interface CraftingItemName {
  'pt-BR': string;
  es: string;
  en: string;
}

export const CRAFTING_ITEM_NAMES: Readonly<Record<number, CraftingItemName>> = {
  501: { 'pt-BR': 'Poção Vermelha', es: 'Poción Roja', en: 'Red Potion' },
  503: { 'pt-BR': 'Poção Amarela', es: 'Poción Amarilla', en: 'Yellow Potion' },
  504: { 'pt-BR': 'Poção Branca', es: 'Poción Blanca', en: 'White Potion' },
  505: { 'pt-BR': 'Poção Azul', es: 'Poción Azul', en: 'Blue Potion' },
  507: { 'pt-BR': 'Erva Vermelha', es: 'Hierba Roja', en: 'Red Herb' },
  508: { 'pt-BR': 'Erva Amarela', es: 'Hierba Amarilla', en: 'Yellow Herb' },
  509: { 'pt-BR': 'Erva Branca', es: 'Hierba Blanca', en: 'White Herb' },
  510: { 'pt-BR': 'Erva Azul', es: 'Hierba Azul', en: 'Blue Herb' },
  511: { 'pt-BR': 'Erva Verde', es: 'Hierba Verde', en: 'Green Herb' },
  514: { 'pt-BR': 'Uvas', es: 'Uva', en: 'Grape' },
  518: { 'pt-BR': 'Mel', es: 'Miel', en: 'Honey' },
  522: { 'pt-BR': 'Mastela', es: 'Fruta de Mastela', en: 'Mastela Fruit' },
  523: { 'pt-BR': 'Água Benta', es: 'Agua Bendita', en: 'Holy Water' },
  525: { 'pt-BR': 'Panaceia', es: 'Panacea', en: 'Panacea' },
  526: { 'pt-BR': 'Geleia Real', es: 'Jalea real', en: 'Royal Jelly' },
  528: { 'pt-BR': 'Ração para Monstros', es: 'Comida para Monstruos', en: 'Monster\'s Feed' },
  545: { 'pt-BR': 'Poção Vermelha Compacta', es: 'Poción roja condensada', en: 'Condensed Red Potion' },
  546: { 'pt-BR': 'Poção Amarela Compacta', es: 'Poción amarilla condensada', en: 'Condensed Yellow Potion' },
  547: { 'pt-BR': 'Poção Branca Compacta', es: 'Poción blanca condensada', en: 'Condensed White Potion' },
  568: { 'pt-BR': 'Limão', es: 'Limón', en: 'Lemon' },
  576: { 'pt-BR': 'Fruta Espinhosa', es: 'Fruta del cactus', en: 'Prickly Fruit' },
  605: { 'pt-BR': 'Analgésico', es: 'Analgésico', en: 'Anodyne' },
  606: { 'pt-BR': 'Aloe Vera', es: 'Aloe Vera', en: 'Aloe Vera' },
  607: { 'pt-BR': 'Fruto de Yggdrasil', es: 'Baya de Yggdrasil', en: 'Yggdrasil Berry' },
  608: { 'pt-BR': 'Semente de Yggdrasil', es: 'Semilla de Yggdrasil', en: 'Yggdrasil Seed' },
  610: { 'pt-BR': 'Folha de Yggdrasil', es: 'Hoja de Yggdrasil', en: 'Yggdrasil Leaf' },
  612: { 'pt-BR': 'Mini-Fornalha', es: 'Minihorno', en: 'Mini Furnace' },
  645: { 'pt-BR': 'Poção da Concentração', es: 'Poción de Concentración', en: 'Concentration Potion' },
  656: { 'pt-BR': 'Poção do Despertar', es: 'Poción para Despertar', en: 'Awakening Potion' },
  704: { 'pt-BR': 'Aloés', es: 'Aloe', en: 'Aloe' },
  708: { 'pt-BR': 'Menta', es: 'Menta', en: 'Ment' },
  713: { 'pt-BR': 'Garrafa Vazia', es: 'Botella Vacía', en: 'Empty Bottle' },
  715: { 'pt-BR': 'Gema Amarela', es: 'Gema Amarilla', en: 'Yellow Gemstone' },
  716: { 'pt-BR': 'Gema Vermelha', es: 'Gema Roja', en: 'Red Gemstone' },
  717: { 'pt-BR': 'Gema Azul', es: 'Gema Azul', en: 'Blue Gemstone' },
  905: { 'pt-BR': 'Caule', es: 'Tallo', en: 'Stem' },
  911: { 'pt-BR': 'Scell', es: 'Scell', en: 'Scell' },
  921: { 'pt-BR': 'Esporo de Cogumelo', es: 'Espora de hongo', en: 'Mushroom Spore' },
  929: { 'pt-BR': 'Coração Imortal', es: 'Corazón Inmortal', en: 'Immortal Heart' },
  950: { 'pt-BR': 'Coração de Sereia', es: 'Corazón de Obeaune', en: 'Mermaid\'s Heart' },
  952: { 'pt-BR': 'Espinho de Cacto', es: 'Espina de Cactus', en: 'Cactus Needle' },
  969: { 'pt-BR': 'Ouro', es: 'Oro', en: 'Gold' },
  970: { 'pt-BR': 'Álcool', es: 'Alcohol', en: 'Alcohol' },
  990: { 'pt-BR': 'Sangue Escarlate', es: 'Sangre Roja', en: 'Red Blood' },
  991: { 'pt-BR': 'Cristal Azul', es: 'Cristal Azul', en: 'Crystal Blue' },
  992: { 'pt-BR': 'Frescor do Vento', es: 'Viento de Verdor', en: 'Wind of Verdure' },
  993: { 'pt-BR': 'Vida Verdejante', es: 'Vida Verde', en: 'Green Live' },
  994: { 'pt-BR': 'Coração Flamejante', es: 'Corazón en Llamas', en: 'Flame Heart' },
  995: { 'pt-BR': 'Gelo Místico', es: 'Hielo Místico', en: 'Mystic Frozen' },
  996: { 'pt-BR': 'Vento Bruto', es: 'Piedra de Viento', en: 'Rough Wind' },
  997: { 'pt-BR': 'Natureza Grandiosa', es: 'Gran Naturaleza', en: 'Great Nature' },
  998: { 'pt-BR': 'Ferro', es: 'Hierro', en: 'Iron' },
  999: { 'pt-BR': 'Aço', es: 'Acero', en: 'Steel' },
  1000: { 'pt-BR': 'Fragmento Estelar', es: 'Miga de Estrella', en: 'Star Crumb' },
  1001: { 'pt-BR': 'Poeira Estelar', es: 'Polvo de Estrellas', en: 'Star Dust' },
  1002: { 'pt-BR': 'Minério de Ferro', es: 'Mineral de Hierro', en: 'Iron Ore' },
  1003: { 'pt-BR': 'Carvão', es: 'Carbón', en: 'Coal' },
  1012: { 'pt-BR': 'Brasão', es: 'Gorguera', en: 'Frill' },
  1017: { 'pt-BR': 'Bigodes de Toupeira', es: 'Bigotes de topo', en: 'Mole Whiskers' },
  1032: { 'pt-BR': 'Flor de Planta Carnívora', es: 'Flor carnívora', en: 'Maneater Blossom' },
  1033: { 'pt-BR': 'Raiz de Planta Carnívora', es: 'Raíz carnívora', en: 'Maneater Root' },
  1044: { 'pt-BR': 'Presa de Zenorc', es: 'Colmillo de Zenorc', en: 'Zenorc\'s Fang' },
  1050: { 'pt-BR': 'Tendões', es: 'Tendón', en: 'Tendon' },
  1051: { 'pt-BR': 'Neurônio', es: 'Detonador', en: 'Detonator' },
  1057: { 'pt-BR': 'Pó de Traça', es: 'Polvo de polilla', en: 'Moth Dust' },
  1059: { 'pt-BR': 'Tecido', es: 'Tela', en: 'Fabric' },
  1061: { 'pt-BR': 'Areia Estelar de Bruxa', es: 'Arena Estelar de Bruja', en: 'Witch Starsand' },
  1092: { 'pt-BR': 'Tubo de Ensaio', es: 'Tubo de ensayo vacío', en: 'Empty Test Tube' },
  1093: { 'pt-BR': 'Garrafa de Poção', es: 'Botella para pociones vacía', en: 'Empty Potion Bottle' },
  6210: { 'pt-BR': 'Semente de Planta Selvagem', es: 'Semilla de planta espinosa', en: 'Thorn Plant Seed' },
  6211: { 'pt-BR': 'Semente de Planta Sanguessuga', es: 'Semilla de planta chupasangre', en: 'Blood Sucker Plant Seed' },
  6212: { 'pt-BR': 'Esporo de Cogumelo Explosivo', es: 'Espora de seta bomba', en: 'Bomb Mushroom Spore' },
  6244: { 'pt-BR': 'Mistura de Pólvora', es: 'Pólvora', en: 'Gun Powder' },
  6248: { 'pt-BR': 'Vasilha Melange', es: 'Maceta Melange', en: 'Melange Pot' },
  6249: { 'pt-BR': 'Carne de Selvagem', es: 'Carne salvaje', en: 'Savage Meat' },
  6250: { 'pt-BR': 'Espeto de Cozinha', es: 'Pincho de cocina', en: 'Cooking Skewer' },
  6251: { 'pt-BR': 'Carvão Negro', es: 'Carbón Negro', en: 'Black Charcoal' },
  6252: { 'pt-BR': 'Sangue de Lobo', es: 'Sangre de lobo', en: 'Blood of Wolf' },
  6253: { 'pt-BR': 'Gelo', es: 'Hielo Frío', en: 'Cold Ice' },
  6254: { 'pt-BR': 'Medalhões de Carne', es: 'Medallones de Ternera', en: 'Beef Head' },
  6255: { 'pt-BR': 'Vasilha Grande', es: 'Olla grande', en: 'Large Cookpot' },
  6256: { 'pt-BR': 'Raspadinha', es: 'Trozo de Hielo', en: 'Ice Piece' },
  6257: { 'pt-BR': 'Gelo Cristalino', es: 'Cristal de hielo', en: 'Ice Crystal' },
  6258: { 'pt-BR': 'Fruta de Comodo', es: 'Comodo Fruta Tropical', en: 'Comodo Tropical Fruit' },
  6259: { 'pt-BR': 'Tentáculo de Drosera', es: 'Drosera Tentáculo', en: 'Drosera Tentacle' },
  6260: { 'pt-BR': 'Rabo de Petite', es: 'Cola Petite', en: 'Petite Tail' },
  6261: { 'pt-BR': 'Macarrão Fino', es: 'Fideos finos', en: 'Fine Noodle' },
  6262: { 'pt-BR': 'Molho Especial', es: 'Salsa fría', en: 'Cool Gravy' },
  7033: { 'pt-BR': 'Esporo Venenoso', es: 'Espora venenosa', en: 'Poison Spore' },
  7126: { 'pt-BR': 'Jellopy Tamanho Família', es: 'Jellopy Grande', en: 'Large Jellopy' },
  7134: { 'pt-BR': 'Vasilha de Mistura', es: 'Cuenco para medicina', en: 'Medicine Bowl' },
  7135: { 'pt-BR': 'Frasco de Fogo Grego', es: 'Botella de granada', en: 'Bottle Grenade' },
  7136: { 'pt-BR': 'Frasco de Ácido', es: 'Botella de Ácido', en: 'Acid Bottle' },
  7137: { 'pt-BR': 'Frasco de Planta', es: 'Botella de planta', en: 'Plant Bottle' },
  7138: { 'pt-BR': 'Frasco de Esfera Marinha', es: 'Botella de Esfera marina', en: 'Marine Sphere Bottle' },
  7139: { 'pt-BR': 'Frasco de Revestimento', es: 'Capa reluciente', en: 'Glistening Coating' },
  7140: { 'pt-BR': 'Semente da Vida', es: 'Semilla de vida', en: 'Seed of Life' },
  7141: { 'pt-BR': 'Orvalho da Yggdrasil', es: 'Rocío matutino de Yggdrasil', en: 'Morning Dew of Yggdrasil' },
  7142: { 'pt-BR': 'Embrião', es: 'Embrión', en: 'Embryo' },
  7143: { 'pt-BR': 'Cápsula da Criação', es: 'Tubo de vidrio', en: 'Glass Tube' },
  7453: { 'pt-BR': 'Molho Doce', es: 'Salsa dulce', en: 'Sweet Sauce' },
  7455: { 'pt-BR': 'Molho Picante', es: 'Salsa picante', en: 'Spicy Sauce' },
  11621: { 'pt-BR': 'Xarope Vermelho', es: 'Jarabe rojo', en: 'Red Syrup' },
  11622: { 'pt-BR': 'Xarope Amarelo', es: 'Jarabe amarillo', en: 'Yellow Syrup' },
  11623: { 'pt-BR': 'Xarope Branco', es: 'Jarabe blanco', en: 'White Syrup' },
  11624: { 'pt-BR': 'Xarope Azul', es: 'Jarabe azul', en: 'Blue Syrup' },
  12118: { 'pt-BR': 'Poção Antifogo', es: 'Poción de Fuego', en: 'Anti-Fire Potion' },
  12119: { 'pt-BR': 'Poção Antiágua', es: 'Poción de Agua', en: 'Anti-Water Potion' },
  12120: { 'pt-BR': 'Poção Antiterra', es: 'Poción de Tierra', en: 'Anti-Earth Potion' },
  12121: { 'pt-BR': 'Poção Antivento', es: 'Poción de Viento', en: 'Anti-wind potion' },
  12422: { 'pt-BR': 'Poção Pequena de HP', es: 'Poción de aumento de HP (pequeña)', en: 'HP Increase Potion (Small)' },
  12423: { 'pt-BR': 'Poção Média de HP', es: 'Poción de aumento de HP (mediana)', en: 'HP Increase Potion (Medium)' },
  12424: { 'pt-BR': 'Poção Grande de HP', es: 'Poción de aumento de HP (grande)', en: 'HP Increase Potion (Large)' },
  12425: { 'pt-BR': 'Poção Pequena de SP', es: 'Poción de aumento de SP (pequeña)', en: 'SP Increase Potion (Small)' },
  12426: { 'pt-BR': 'Poção Média de SP', es: 'Poción de aumento de SP (mediana)', en: 'SP Increase Potion (Medium)' },
  12427: { 'pt-BR': 'Poção Grande de SP', es: 'Poción de aumento de SP (grande)', en: 'SP Increase Potion (Large)' },
  12428: { 'pt-BR': 'Poção Branca Especial', es: 'Poción blanca enriquecida', en: 'Enriched White PotionZ' },
  12429: { 'pt-BR': 'Churrasco de Selvagem', es: 'Asado de Salvaje', en: 'Savage BBQ' },
  12430: { 'pt-BR': 'Coquetel Uivante', es: 'Cóctel de Sangre de Worg', en: 'Warg Blood Cocktail' },
  12431: { 'pt-BR': 'Carne ao Vinho', es: 'Filete al Vino', en: 'Minor Brisket' },
  12432: { 'pt-BR': 'Chá Gelado de Siroma', es: 'Té Helado de Siroma', en: 'Siroma Ice Tea' },
  12433: { 'pt-BR': 'Cozido de Drosera', es: 'Estofado de Drosera', en: 'Drosera Herb Stew' },
  12434: { 'pt-BR': 'Macarrão com Petite', es: 'Fideos con Petite', en: 'Petite Tail Noodles' },
  12436: { 'pt-BR': 'Poção Vitata 500', es: 'Vitata 500', en: 'Vitata500' },
  12437: { 'pt-BR': 'Suco Celular Enriquecido', es: 'Jugo enriquecido de celermina', en: 'Enrich Celermine Juice' },
  12475: { 'pt-BR': 'Poção de Recuperação', es: 'Curación', en: 'Cure Free' },
  100231: { 'pt-BR': 'Poção X', es: 'Poción X', en: 'Golden X' },
  100232: { 'pt-BR': 'Energético Físico', es: 'Activador de Hierba Roja', en: 'Red Herb Activator' },
  100233: { 'pt-BR': 'Energético Mágico', es: 'Activador de Hierbas Azules', en: 'Blue Herb Activator' },
  1100003: { 'pt-BR': 'Elixir Vermelho', es: 'Poción de Jarabe Rojo', en: 'Concentrated Red Syrup Potion' },
  1100004: { 'pt-BR': 'Elixir Azul', es: 'Poción de Jarabe Azul', en: 'Concentrated Blue Syrup Potion' },
  1100005: { 'pt-BR': 'Elixir Dourado', es: 'Poción de Jarabe Dorado', en: 'Concentrated Golden Syrup Potion' },
};

/** The item's name in the reader's language, falling back to the pt-BR the notes are written in. */
export const craftingItemName = (id: number, locale: Locale): string => {
  const names = CRAFTING_ITEM_NAMES[id];
  return names ? names[locale] ?? names['pt-BR'] : String(id);
};
