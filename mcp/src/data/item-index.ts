/**
 * A searchable index over the union of both item sets.
 *
 * items-core carries the mechanics; `latam-extra` is the remainder of the LATAM universe —
 * ~6,6k ids with no calculator record at all. The app's own pipeline drops those (it
 * iterates item.json's keys), so this index unions them back in and flags each row with
 * `inCalcDb`. Rows without a calculator record are name-searchable and describable, but
 * cannot be filtered by slot/bonus/class, because they have no structured fields to
 * filter on.
 */
import { canUsedByClass } from 'src/app/utils';
import { CharacterBase } from 'src/app/jobs/_character-base.abstract';
import { ItemMap, LatamExtra } from './dataset';
import { classifyItem, SlotTag } from './slot-classifier';
import { SKILL_ID_BY_NAME, resolveSkillMeta } from 'src/app/skills';
import { foldAccents, tokenize } from './text';

export interface ItemRow {
  id: number;
  name: string;
  /** Folded name + English name + aegis name, for accent-insensitive matching. */
  norm: string;
  inCalcDb: boolean;
  latam: boolean;
  slots?: number;
  slotTags?: SlotTag[];
  reqLv?: number;
  atk?: number;
  def?: number;
  /** A card an MVP drops. */
  mvpCard?: boolean;
}

/** Hoisted: constructing a collator per sort dominated the whole search. */
const COLLATOR = new Intl.Collator('pt-BR');

export interface SearchFilters {
  query?: string;
  slot?: SlotTag;
  classId?: number;
  bonus?: string[];
  bonusMode?: 'all' | 'any';
  /** Skill name (the engine's or the pt-BR one) or in-game id — matches damage, cooldown and cast-time bonus keys. */
  skill?: string;
  /** false leaves out the cards MVPs drop, true keeps only them. */
  mvpCards?: boolean;
  minSlots?: number;
  maxLevel?: number;
  inCalcDb?: boolean;
  latamOnly?: boolean;
  limit?: number;
  offset?: number;
}

/** Bonus-key families a per-skill filter should look at, mirroring the app's item search. */
const skillKeys = (id: number | string) => [`${id}`, `chance__${id}`, `cd__${id}`, `vct__${id}`, `fct__${id}`, `fix_vct__${id}`];

/**
 * A skill filter as ids. A name matches whole first ("Petitio"), then in part; an unknown
 * one throws, because zero items reads as "nothing boosts this skill".
 */
export function resolveSkillIds(skill: string): number[] {
  if (/^\d+$/.test(skill.trim())) return [Number(skill)];
  const wanted = foldAccents(skill.split('==')[0]).trim();
  const names = Object.keys(SKILL_ID_BY_NAME).map((name) => ({ id: SKILL_ID_BY_NAME[name], names: [foldAccents(name), foldAccents(resolveSkillMeta(name)?.label ?? '')] }));
  const exact = names.filter((s) => s.names.includes(wanted));
  const found = exact.length ? exact : names.filter((s) => s.names.some((n) => n.includes(wanted)));
  if (!wanted || !found.length) throw new Error(`Habilidade "${skill}" não encontrada. Use o nome ou o id que list_skills devolve.`);
  return [...new Set(found.map((s) => s.id))];
}

export class ItemIndex {
  private readonly rows: ItemRow[] = [];
  private readonly byId = new Map<number, ItemRow>();

  constructor(
    private readonly items: ItemMap,
    private readonly latamExtra: Record<string, LatamExtra>,
    mvpCards: ReadonlySet<number> = new Set(),
  ) {
    // item.json first: index on the record's `id`, never the key. Id 4807 is
    // deliberately re-listed under 48079999/480799999 so the same enchant appears in
    // several costume-enchant pickers — one row, slot tags unioned.
    for (const record of Object.values(items) as any[]) {
      const existing = this.byId.get(record.id);
      const tags = classifyItem(record);
      if (existing) {
        existing.slotTags = [...new Set([...(existing.slotTags ?? []), ...tags])];
        continue;
      }

      const row: ItemRow = {
        id: record.id,
        name: record.name,
        norm: foldAccents([record.name, record.enName, record.aegisName].filter(Boolean).join(' ')),
        inCalcDb: true,
        // `presentInLatam` is set by the generator from the LATAM key set, but is also
        // forced on for `preRelease` items — which are by definition not on LATAM yet, and
        // which the old latam-items lookup therefore reported as false.
        latam: !!record.presentInLatam && !record.preRelease,
        slots: record.slots || undefined,
        slotTags: tags.length ? tags : undefined,
        reqLv: record.requiredLevel ?? undefined,
        atk: record.attack ?? undefined,
        def: record.defense ?? undefined,
        mvpCard: mvpCards.has(record.id) || undefined,
      };
      this.rows.push(row);
      this.byId.set(row.id, row);
    }

    // Then the LATAM-only ids: name and description, nothing mechanical.
    for (const [idStr, latam] of Object.entries(latamExtra)) {
      const id = Number(idStr);
      if (this.byId.has(id)) continue;
      const row: ItemRow = {
        id,
        name: latam.name,
        norm: foldAccents([latam.name, latam.aegisName].filter(Boolean).join(' ')),
        inCalcDb: false,
        latam: true,
        slots: latam.slots || undefined,
      };
      this.rows.push(row);
      this.byId.set(id, row);
    }
  }

  get size(): number {
    return this.rows.length;
  }

  get(id: number): ItemRow | undefined {
    return this.byId.get(id);
  }

  /** The full calculator record, when the item has one. */
  record(id: number): any | undefined {
    const row = this.byId.get(id);
    return row?.inCalcDb ? this.items[id] : undefined;
  }

  /** The pt-BR name of an id the calculator has no record for. */
  latamName(id: number): string | undefined {
    return this.latamExtra[id]?.name;
  }

  /** True when any structural filter is set, which implies `inCalcDb`. */
  static needsCalcDb(f: SearchFilters): boolean {
    return !!(f.slot || f.classId || f.bonus?.length || f.skill || f.mvpCards === true || f.minSlots !== undefined || f.maxLevel !== undefined);
  }

  search(filters: SearchFilters, char?: CharacterBase, only?: (row: ItemRow) => boolean): { total: number; rows: ItemRow[] } {
    const {
      query,
      slot,
      bonus = [],
      bonusMode = 'all',
      skill,
      mvpCards,
      minSlots,
      maxLevel,
      latamOnly = true,
      limit = 20,
      offset = 0,
    } = filters;

    const requireCalcDb = filters.inCalcDb ?? (ItemIndex.needsCalcDb(filters) || undefined);
    const terms = query ? tokenize(query) : [];
    const classFilter = char ? canUsedByClass(char) : undefined;
    const wantedSkillKeys = skill ? resolveSkillIds(skill).flatMap(skillKeys) : [];

    // Bounded top-k rather than sorting every match: an unfiltered search matches all
    // ~14k LATAM rows, and sorting them to return 20 cost ~36ms of blocked event loop.
    const keep = offset + limit;
    const compare = rankBy(query ? foldAccents(query) : '');
    const top: ItemRow[] = [];
    let total = 0;

    for (const row of this.rows) {
      if (requireCalcDb !== undefined && row.inCalcDb !== requireCalcDb) continue;
      if (latamOnly && !row.latam) continue;
      if (only && !only(row)) continue;
      if (terms.length && !terms.every((t) => row.norm.includes(t))) continue;
      if (slot && !row.slotTags?.includes(slot)) continue;
      if (mvpCards !== undefined && !!row.mvpCard !== mvpCards) continue;
      if (minSlots !== undefined && (row.slots ?? 0) < minSlots) continue;
      if (maxLevel !== undefined && (row.reqLv ?? 0) > maxLevel) continue;

      if (classFilter || bonus.length || wantedSkillKeys.length) {
        const record = this.items[row.id];
        if (!record) continue;
        if (classFilter && !classFilter(record)) continue;

        const script = record.script ?? {};
        if (bonus.length) {
          const hits = bonus.filter((key) => script[key] !== undefined);
          if (bonusMode === 'all' ? hits.length !== bonus.length : hits.length === 0) continue;
        }
        if (wantedSkillKeys.length && !wantedSkillKeys.some((key) => script[key] !== undefined)) continue;
      }

      total++;
      // Insertion into a k-sized buffer; k is at most offset+limit (≤100).
      if (top.length < keep) {
        let i = top.length;
        while (i > 0 && compare(row, top[i - 1]) < 0) i--;
        top.splice(i, 0, row);
      } else if (compare(row, top[keep - 1]) < 0) {
        let i = keep - 1;
        while (i > 0 && compare(row, top[i - 1]) < 0) i--;
        top.splice(i, 0, row);
        top.length = keep;
      }
    }

    return { total, rows: top.slice(offset) };
  }
}

/** Exact match, then prefix, then everything else; ties favour items the calculator knows. */
function rankBy(folded: string) {
  const score = (row: ItemRow): number => {
    if (!folded) return 2;
    if (row.norm === folded) return 0;
    if (row.norm.startsWith(folded)) return 1;
    return 2;
  };
  return (a: ItemRow, b: ItemRow): number =>
    score(a) - score(b) ||
    Number(b.inCalcDb) - Number(a.inCalcDb) ||
    Number(b.latam) - Number(a.latam) ||
    COLLATOR.compare(a.name, b.name);
}
