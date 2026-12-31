/**
 * Which cards drop from an MVP.
 *
 * No artifact says it: item records carry no drop source. The card is named after the
 * monster, so the names are matched, with the sealed and reissued copies folded in. The ids
 * below are the ones the names alone miss.
 */
import { MVP_IDS } from 'src/app/constants/mvp';
import { ItemTypeId } from 'src/app/constants/item.const';
import { foldAccents } from './text';

/** Carta Rainha Scaraba Dourada: its monster has no stat block, so it has no name to match. */
const EXTRA = [4509];

const bare = (name?: string): string =>
  foldAccents(name ?? '')
    .replace(/\[.*?\]/g, '')
    .replace(/^sealed /, '')
    .replace(/^carta( de| do| da)? /, '')
    .replace(/ card$/, '')
    .replace(/ selad[oa]$/, '')
    .trim();

export function findMvpCards(items: Record<number, any>, monsters: Record<number, any>, latamMonsters: Record<string, string>): ReadonlySet<number> {
  const names = new Set<string>();
  const add = (name?: string) => bare(name) && names.add(bare(name));
  for (const monster of Object.values(monsters)) {
    if (!monster.stats?.mvp && !MVP_IDS.has(monster.id)) continue;
    add(monster.name);
    add(latamMonsters[monster.id]);
  }
  for (const id of MVP_IDS) add(latamMonsters[id]);

  const out = new Set<number>(EXTRA.filter((id) => items[id]));
  for (const item of Object.values(items)) {
    if (item.itemTypeId === ItemTypeId.CARD && (names.has(bare(item.name)) || names.has(bare(item.enName)))) out.add(item.id);
  }
  return out;
}
