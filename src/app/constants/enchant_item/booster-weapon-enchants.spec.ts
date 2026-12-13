import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SLOTS_BY_KEY } from '../../app-config/equipment-slots';
import { deriveSlot } from '../../core/equipment-slot-derivation';
import { ItemTypeEnum } from '../item-type.enum';
import { BOOSTER_WEAPONS } from './booster_weapon';

/**
 * Armas de Apoio — the 39 booster weapons of the Evento de Evolução had no enchant row, so
 * the picker offered no socket at all. The Lenore takes two: the 4th the crit / precision /
 * delay / cast stones, the 3rd the three Especialista stones.
 *
 * https://browiki.org/wiki/Evento_de_Evolu%C3%A7%C3%A3o#Encantamento
 */

const items = JSON.parse(readFileSync('src/assets/demo/data/item.json', 'utf8'));
const latam = JSON.parse(readFileSync('src/assets/demo/data/latam-items.json', 'utf8'));
const mapEnchant = new Map<string, any>(
  Object.values(items)
    .filter((item: any) => item.itemTypeId === 11)
    .map((item: any) => [item.aegisName, item]),
);

const apoioWeapons = Object.entries(latam)
  .filter(([id, l]: [string, any]) => / de Apoio/.test(l.name ?? '') && items[id]?.itemTypeId === 1)
  .map(([id]) => items[id]);

// Pedra do Guerreiro 5, Mira Apurada 5, Pedra do Mágico 5.
const SLOT_3 = [311388, 4836, 311393];
// Pedra de Crítico 5, Pedra da Precisão 5, Anti-Atraso 5, Pedra da Variação 5.
const SLOT_4 = [4844, 311399, 311394, 311404];

describe('Armas de Apoio enchants', () => {
  it('lists every "de Apoio" weapon the client ships', () => {
    expect([...BOOSTER_WEAPONS].sort()).toEqual(apoioWeapons.map((w) => w.aegisName).sort());
  });

  it.each(apoioWeapons.map((w) => [w.id, w.aegisName, w]))('%i %s offers the Lenore sockets', (_id, _name, item) => {
    const { enchantLists } = deriveSlot({
      descriptor: SLOTS_BY_KEY.get(ItemTypeEnum.weapon)!,
      item,
      mapEnchant,
      refineList: [],
      shadowRefineList: [],
    });
    expect(enchantLists[0]).toEqual([]);
    expect(enchantLists[1]).toEqual([]);
    expect(enchantLists[2]!.map((o) => o.value)).toEqual(SLOT_3);
    expect(enchantLists[3]!.map((o) => o.value)).toEqual(SLOT_4);
  });
});
