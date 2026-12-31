import type { ItemModel } from '../../models/item.model';

/** What the client text prints about a piece, for the specs that hold a record to it. */

/** The text without its `^rrggbb` colour codes. */
export const plainText = (text = '') => text.replace(/\^[0-9a-fA-F]{6}/g, '');

/** The "DEF: N" of the piece, or undefined where the text prints none. */
export const printedDefense = (text: string): number | undefined => {
  const printed = /\b(?:DEF|Defense|Defesa) *: *(\d+)/i.exec(text)?.[1];
  return printed === undefined ? undefined : Number(printed);
};

/** The "DEFM: N" of the piece, or its "MDEF + N" in English. Undefined for none and for zero. */
export const printedMagicDefense = (text: string): string | undefined =>
  /\bDEFM *: *([1-9]\d*)/.exec(text)?.[1] ?? /\bMDEF *\+ *(\d+)/.exec(text)?.[1];

const matchName = (item: { name: string; enName?: string }) => (item.enName ?? item.name).replace(/\[\d]$/, '').trim();

/** Every set partner of `records` that nothing in `all` answers to, as "id: partner". Such a clause never pays, and nothing reports it. */
export const deadPartners = (records: ItemModel[], all: Record<number, ItemModel>): string[] => {
  const known = new Set(Object.values(all).map(matchName));
  const partners = (script: string, form: RegExp) => [...script.matchAll(form)].flatMap(([, group]) => group.split(/&&|\|\|/));
  return records.flatMap((item) => {
    const script = JSON.stringify([item.script ?? {}, item.armorElementSet ?? {}]);
    const dead = [
      ...partners(script, /EQUIP\[(.+?)]/g).filter((name) => !known.has(name)),
      ...partners(script, /EQUIP_ID\[(.+?)]/g).filter((id) => !all[Number(id)]),
    ];
    return [...new Set(dead)].map((partner) => `${item.id}: ${partner}`);
  });
};
