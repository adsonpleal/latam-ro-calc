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
  518: { 'pt-BR': 'Mel', es: 'Miel', en: 'Honey' },
  545: { 'pt-BR': 'Poção Vermelha Compacta', es: 'Poción roja condensada', en: 'Condensed Red Potion' },
  546: { 'pt-BR': 'Poção Amarela Compacta', es: 'Poción amarilla condensada', en: 'Condensed Yellow Potion' },
  547: { 'pt-BR': 'Poção Branca Compacta', es: 'Poción blanca condensada', en: 'Condensed White Potion' },
  605: { 'pt-BR': 'Analgésico', es: 'Analgésico', en: 'Anodyne' },
  606: { 'pt-BR': 'Aloe Vera', es: 'Aloe Vera', en: 'Aloe Vera' },
  612: { 'pt-BR': 'Mini-Fornalha', es: 'Minihorno', en: 'Mini Furnace' },
  704: { 'pt-BR': 'Aloés', es: 'Aloe', en: 'Aloe' },
  708: { 'pt-BR': 'Menta', es: 'Menta', en: 'Ment' },
  713: { 'pt-BR': 'Garrafa Vazia', es: 'Botella Vacía', en: 'Empty Bottle' },
  715: { 'pt-BR': 'Gema Amarela', es: 'Gema Amarilla', en: 'Yellow Gemstone' },
  716: { 'pt-BR': 'Gema Vermelha', es: 'Gema Roja', en: 'Red Gemstone' },
  717: { 'pt-BR': 'Gema Azul', es: 'Gema Azul', en: 'Blue Gemstone' },
  905: { 'pt-BR': 'Caule', es: 'Tallo', en: 'Stem' },
  911: { 'pt-BR': 'Scell', es: 'Scell', en: 'Scell' },
  929: { 'pt-BR': 'Coração Imortal', es: 'Corazón Inmortal', en: 'Immortal Heart' },
  950: { 'pt-BR': 'Coração de Sereia', es: 'Corazón de Obeaune', en: 'Mermaid\'s Heart' },
  952: { 'pt-BR': 'Espinho de Cacto', es: 'Espina de Cactus', en: 'Cactus Needle' },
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
  1044: { 'pt-BR': 'Presa de Zenorc', es: 'Colmillo de Zenorc', en: 'Zenorc\'s Fang' },
  1050: { 'pt-BR': 'Tendões', es: 'Tendón', en: 'Tendon' },
  1051: { 'pt-BR': 'Neurônio', es: 'Detonador', en: 'Detonator' },
  1057: { 'pt-BR': 'Pó de Traça', es: 'Polvo de polilla', en: 'Moth Dust' },
  1059: { 'pt-BR': 'Tecido', es: 'Tela', en: 'Fabric' },
  1061: { 'pt-BR': 'Areia Estelar de Bruxa', es: 'Arena Estelar de Bruja', en: 'Witch Starsand' },
  1092: { 'pt-BR': 'Tubo de Ensaio', es: 'Tubo de ensayo vacío', en: 'Empty Test Tube' },
  1093: { 'pt-BR': 'Garrafa de Poção', es: 'Botella para pociones vacía', en: 'Empty Potion Bottle' },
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
  12118: { 'pt-BR': 'Poção Antifogo', es: 'Poción de Fuego', en: 'Anti-Fire Potion' },
  12119: { 'pt-BR': 'Poção Antiágua', es: 'Poción de Agua', en: 'Anti-Water Potion' },
  12120: { 'pt-BR': 'Poção Antiterra', es: 'Poción de Tierra', en: 'Anti-Earth Potion' },
  12121: { 'pt-BR': 'Poção Antivento', es: 'Poción de Viento', en: 'Anti-wind potion' },
};

/** The item's name in the reader's language, falling back to the pt-BR the notes are written in. */
export const craftingItemName = (id: number, locale: Locale): string => {
  const names = CRAFTING_ITEM_NAMES[id];
  return names ? names[locale] ?? names['pt-BR'] : String(id);
};
