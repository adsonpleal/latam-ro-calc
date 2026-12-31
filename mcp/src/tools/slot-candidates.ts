/**
 * What `optimize_slot` tries: which items can go in a field, and how the piece they replace
 * hands over its refine, grade, cards and enchants.
 */
import { config } from '../config';
import { Dataset } from '../data/dataset';
import { SlotTag } from '../data/slot-classifier';
import { BuildInput, ITEM_ID_KEYS, MAIN_ITEM_SLOTS, ResolvedBuild } from '../engine/build-input';
import { FIELD_INFO, offerOf } from '../engine/legality';

export interface CandidateQuery {
  candidates?: number[];
  slotTag?: SlotTag;
  query?: string;
  mvpCards?: boolean;
}

export interface CandidateList {
  ids: number[];
  /** How many items match, tested or not. */
  available: number;
  /** True when the caller named the items. */
  explicit: boolean;
}

/** Explicit ids, or everything the field takes that this class can wear at this level. */
export function listCandidates(dataset: Dataset, rb: ResolvedBuild, slot: string, query: CandidateQuery): CandidateList {
  if (!ITEM_ID_KEYS.includes(slot) || !FIELD_INFO.has(slot)) {
    // Without this the override is silently skipped and every candidate solves to
    // the baseline, producing a confident ranking of identical numbers.
    throw new Error(`"${slot}" não é um slot de equipamento. Use um destes: ${MAIN_ITEM_SLOTS.join(', ')}; ou um encaixe deles (weaponCard1, armorEnchant3).`);
  }
  if (query.candidates?.length) {
    const ids = [...new Set(query.candidates)];
    return { ids: ids.slice(0, config.limits.maxOptimizeCandidates), available: ids.length, explicit: true };
  }

  const rows = matching(dataset, rb, slot, query);
  if (!rows.length) throw new Error('Nenhum candidato encontrado para esse slot.');
  // Past the cap the highest-level, newest items are the ones worth the time.
  const ids = [...rows]
    .sort((a, b) => (b.reqLv ?? 0) - (a.reqLv ?? 0) || b.id - a.id)
    .slice(0, config.limits.maxAutoCandidates)
    .map((r) => r.id);
  return { ids, available: rows.length, explicit: false };
}

function matching(dataset: Dataset, rb: ResolvedBuild, slot: string, { slotTag, query, mvpCards }: CandidateQuery): { id: number; reqLv?: number }[] {
  const { kind, tag, descriptor, index } = FIELD_INFO.get(slot)!;
  const search = (wanted: SlotTag) =>
    // A ROS build wears what the tournament store sells, and is resolved without the rest.
    (rb.model.rosMode ? dataset.rosIndex() : dataset.itemIndex)
      .search({ slot: wanted, query, mvpCards, maxLevel: rb.model.level, limit: 100000 }, wanted === 'pet' ? undefined : rb.char).rows
      .filter((row) => !rb.model.rosMode || dataset.ros().catalog.sells(row.id, rb.model.class));

  if (kind === 'item') return search(slotTag ?? tag!);

  const piece = rb.items[rb.model[descriptor!.key]];
  if (!piece) throw new Error(`${slot}: equipe uma peça em ${descriptor!.key} antes.`);
  const offer = offerOf(descriptor!, piece, dataset, !!rb.model.rosMode);
  if (kind === 'card') {
    if (index >= offer.cardSlots) throw new Error(`${slot}: ${piece.name} tem ${offer.cardSlots} encaixe(s) de carta.`);
    return search(slotTag ?? tag!);
  }

  const offered = (offer.enchantLists[index] ?? []).map((o) => Number(o.value));
  if (!offered.length) throw new Error(`${slot}: ${piece.name} não recebe encante nessa posição. Veja item_options.`);
  if (!query) return offered.map((id) => ({ id }));
  const named = new Set(dataset.itemIndex.search({ query, latamOnly: false, limit: 100000 }).rows.map((r) => r.id));
  return offered.filter((id) => named.has(id)).map((id) => ({ id }));
}

/** The gear override that puts `id` in `slot`, without what the new piece cannot hold. */
export function swapGear(
  dataset: Dataset,
  rb: ResolvedBuild,
  slot: string,
  id: number,
  opts: { refine?: number; grade?: string } = {},
): { gear: NonNullable<BuildInput['gear']>; dropped: string[] } {
  const gear: Record<string, number | string | null> = { [slot]: id };
  const dropped: string[] = [];
  const { kind, descriptor } = FIELD_INFO.get(slot)!;
  const item = rb.items[id];
  // An item the build defines itself has no table to be judged by.
  if (kind !== 'item' || !descriptor || !item || (item as any).custom) return { gear, dropped };

  const { model } = rb;
  const offer = offerOf(descriptor, item, dataset, !!rb.model.rosMode);
  const keep = (field: string, fits: boolean) => {
    if (!model[field] || fits) return;
    gear[field] = null;
    dropped.push(field);
  };

  if (descriptor.refine !== 'none') {
    const maxRefine = Number(offer.refineList.at(-1)?.value ?? 0);
    gear[`${slot}Refine`] = Math.min(opts.refine ?? (Number(model[`${slot}Refine`]) || 0), maxRefine);
  }
  if (descriptor.grade) {
    const grade = opts.grade ?? model[`${slot}Grade`];
    const fits = !!grade && offer.gradeList.some((g) => g.value === grade);
    if (grade) gear[`${slot}Grade`] = fits ? grade : null;
    if (model[`${slot}Grade`] && !fits) dropped.push(`${slot}Grade`);
  }
  descriptor.cardFields.forEach((field, i) => keep(field, i < offer.cardSlots));
  descriptor.enchantFields.forEach((field, i) => field && keep(field, !!offer.enchantLists[i]?.some((o) => o.value === model[field])));
  return { gear, dropped };
}

/** The sockets `fill` can work on, each with the items that go in it. */
export function openSockets(dataset: Dataset, rb: ResolvedBuild, slot: string, mvpCards?: boolean): { field: string; ids: number[] }[] {
  const { kind, descriptor } = FIELD_INFO.get(slot)!;
  const item = rb.items[rb.model[slot]];
  if (kind !== 'item' || !descriptor || !item || (item as any).custom) return [];
  const offer = offerOf(descriptor, item, dataset, !!rb.model.rosMode);
  const cards = descriptor.cardFields.slice(0, offer.cardSlots) as string[];
  const enchants = descriptor.enchantFields.filter((field, i) => field && offer.enchantLists[i]?.length) as string[];
  return [...cards, ...enchants].map((field) => ({ field, ids: matching(dataset, rb, field, { mvpCards }).map((r) => r.id) }));
}
