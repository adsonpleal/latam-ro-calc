import { CardPosition } from '../constants/card-position.enum';
import { ItemSubTypeId } from '../constants/item-sub-type.enum';
import { ItemTypeId } from '../constants/item.const';
import type { Locale } from '../core/i18n';
import type { ItemModel } from '../models/item.model';
import { getHeadGearSlots } from '../utils/head-gear-slots';

/**
 * The tournament store and the item database as the ROS server has it. The source files are
 * `src/app/ros/data/`, published as the `rosData` artifact by tools/build-web-data.mjs and
 * fetched only when a build is in ROS mode.
 */

/** pt-BR, Spanish, English: the order every trilingual tuple in the data files uses. */
export type RosNames = [pt: string, es: string, en: string];

export interface RosStoreItem {
  id: number;
  /** Index into {@link ROS_SHOPS}. */
  shop: number;
  price: number;
  /** Class id, on the things only one class may buy. */
  class?: number;
  /** How many one account may buy. */
  limit?: number;
  /** The arrow a quiver opens into: what the build equips when this is what it buys. */
  ammo?: number;
  /** Only on ids the item database does not carry; everything else is named by its record. */
  names?: RosNames;
}

interface RosItemOverride {
  attack?: number;
  defense?: number;
  slots?: number;
  script?: ItemModel['script'];
  /** A whole description, for a piece that is a different one on the ROS server. */
  description?: string;
  /** `[label, LATAM value, ROS value]`: the one number to correct in the LATAM description. */
  text?: [label: string, latam: number, ros: number];
}

type RosOnlyItem = Omit<ItemModel, 'name'> & { names: RosNames; description: string };

export interface RosData {
  store: RosStoreItem[];
  only: RosOnlyItem[];
  overrides: Record<string, RosItemOverride>;
}

/** The merchants, by the index the store rows carry. */
export const ROS_SHOP_KEYS = ['ros.shop.weapons', 'ros.shop.armor', 'ros.shop.cards', 'ros.shop.consumables', 'ros.shop.limited'] as const;
/** Merchants that sell what a build spends. The first three sell what it wears. */
export const rosSuppliesShop = (shop: number): boolean => shop >= ROS_SHOP_KEYS.indexOf('ros.shop.consumables');

const nameIn = (names: RosNames, locale: Locale): string => names[locale === 'es' ? 1 : locale === 'en' ? 2 : 0];

/** Element converter → the bottle that applies it. Envenenar Arma and Aspersio are skills. */
export const ROS_CONVERTER_IDS: Record<string, number> = { Fire: 12114, Water: 12115, Earth: 12116, Wind: 12117 };
const SKILL_ENDOWS = new Set(['Poison', 'Holy']);

export class RosCatalog {
  private readonly rows: ReadonlyMap<number, RosStoreItem>;
  /** Arrow id → the quiver row that sells it. */
  private readonly quivers: ReadonlyMap<number, RosStoreItem>;

  constructor(private readonly data: RosData) {
    this.rows = new Map(data.store.map((row) => [row.id, row]));
    this.quivers = new Map(data.store.filter((row) => row.ammo).map((row) => [row.ammo!, row]));
  }

  get store(): readonly RosStoreItem[] {
    return this.data.store;
  }

  row(id: number | undefined): RosStoreItem | undefined {
    return id === undefined ? undefined : this.rows.get(id);
  }

  /** What has to be bought to have `id` in the build: itself, or the quiver an arrow comes from. */
  sourceOf(id: number | undefined): RosStoreItem | undefined {
    return id === undefined ? undefined : this.rows.get(id) ?? this.quivers.get(id);
  }

  /** Whether a build of this class may hold the item at all. */
  sells(id: number | undefined, classId: number): boolean {
    const row = this.sourceOf(id);
    return !!row && (row.class === undefined || row.class === classId);
  }

  priceOf(id: number | undefined): number | undefined {
    return this.sourceOf(id)?.price;
  }

  /** Converters the store sells, and the endows a class casts by itself. */
  allowsEndow(element: string | undefined): boolean {
    return !!element && (element in ROS_CONVERTER_IDS || SKILL_ENDOWS.has(element));
  }

  nameOf(id: number, items: Record<number, ItemModel>, locale: Locale): string {
    const names = this.rows.get(id)?.names;
    return names ? nameIn(names, locale) : items[id]?.name ?? String(id);
  }

  /**
   * The item database under ROS rules: the pieces that only exist there, the ones that
   * differ, and everything on sale marked present. A copy — normal mode keeps reading the
   * record it was handed, so leaving ROS is going back to that object.
   */
  itemsFor(items: Record<number, ItemModel>, locale: Locale): Record<number, ItemModel> {
    const out = { ...items };
    for (const { names, description: _description, ...item } of this.data.only) {
      if (!this.rows.has(item.id)) continue;
      out[item.id] = { ...item, name: nameIn(names, locale), enName: names[2], presentInLatam: true } as ItemModel;
    }
    for (const id of this.rows.keys()) {
      if (out[id] && !out[id].presentInLatam) out[id] = { ...out[id], presentInLatam: true };
    }
    for (const [id, { description: _description, text: _text, ...changes }] of Object.entries(this.data.overrides)) {
      if (out[Number(id)]) out[Number(id)] = { ...out[Number(id)], ...changes };
    }

    return out;
  }

  /** The ROS text of an item, given what the app shows for it. Untouched when ROS agrees. */
  description(id: number, latam: string | undefined): string | undefined {
    const only = this.data.only.find((item) => item.id === id);
    if (only) return only.description;
    const override = this.data.overrides[id];
    if (override?.description) return override.description;
    if (!override?.text || !latam) return latam;
    const [label, from, to] = override.text;
    // `ATQ: ^777777150^000000`: the colour code sits between the colon and the number.
    return latam.replace(new RegExp(`(${label === 'ATQ' ? 'ATQ|ATK|Ataque|Attack' : 'DEF|Defesa|Defensa|Defense'})(\\s*:\\s*(?:\\^[0-9a-fA-F]{6})?\\s*)${from}\\b`), `$1$2${to}`);
  }
}

/** The model fields an equipment item may be put in. Empty for a card, an arrow or a potion. */
export function rosSlotKeysFor(item: ItemModel): string[] {
  if (item.itemTypeId === ItemTypeId.WEAPON) return item.itemSubTypeId === 256 || item.itemSubTypeId === 257 ? ['weapon', 'leftWeapon'] : ['weapon'];
  if (item.itemTypeId !== ItemTypeId.ARMOR) return [];
  switch (item.itemSubTypeId) {
    case ItemSubTypeId.Upper: return getHeadGearSlots(item);
    case ItemSubTypeId.Shield: return ['shield'];
    case ItemSubTypeId.Armor: return ['armor'];
    case ItemSubTypeId.Garment: return ['garment'];
    case ItemSubTypeId.Boot: return ['boot'];
    case ItemSubTypeId.Acc: return ['accLeft', 'accRight'];
    case ItemSubTypeId.Acc_L: return ['accLeft'];
    case ItemSubTypeId.Acc_R: return ['accRight'];
    default: return [];
  }
}

const CARD_POSITIONS: Record<string, readonly CardPosition[]> = {
  weapon: [CardPosition.Weapon], leftWeapon: [CardPosition.Weapon],
  headUpper: [CardPosition.Head], headMiddle: [CardPosition.Head], headLower: [CardPosition.Head],
  shield: [CardPosition.Shield], armor: [CardPosition.Armor], garment: [CardPosition.Garment], boot: [CardPosition.Boot],
  accLeft: [CardPosition.Acc, CardPosition.AccL], accRight: [CardPosition.Acc, CardPosition.AccR],
};

export const rosCardFits = (card: ItemModel | undefined, slotKey: string): boolean =>
  card?.itemTypeId === ItemTypeId.CARD
  && (card.compositionPos === CardPosition.All || !!CARD_POSITIONS[slotKey]?.includes(card.compositionPos));
