/**
 * Text helpers for agent-facing output and pt-BR search.
 */

/** Unicode combining diacritical marks, as left behind by NFD decomposition. */
const COMBINING_MARKS = /[̀-ͯ]/g;

/**
 * Lowercase and strip diacritics, so `pocao magica` matches `Poção Mágica`.
 * `String.prototype.normalize` is unconditional in Node — no ICU build flag needed.
 */
export const foldAccents = (s: string): string => (s ?? '').normalize('NFD').replace(COMBINING_MARKS, '').toLowerCase();

const editDistance = (a: string, b: string): number => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + Number(a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length];
};

/** The options a misspelt word most likely meant, nearest first; empty when none is close. */
export const closest = (word: string, options: string[], limit = 3): string[] => {
  const wanted = foldAccents(word);
  return [...new Set(options)]
    .map((option) => ({ option, distance: editDistance(wanted, foldAccents(option)) }))
    .filter((o) => o.distance <= Math.max(2, wanted.length / 3))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit)
    .map((o) => o.option);
};

/** Split a folded string into searchable tokens (letters and digits only). */
export const tokenize = (s: string): string[] => foldAccents(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * Client item descriptions carry `^RRGGBB` colour codes. The app's `prettyItemDesc`
 * turns them into (unclosed) `<font>` tags for its hover popover, which is worse than
 * useless in a tool result — so strip them instead.
 */
export const plainItemDesc = (desc?: string): string =>
  (desc ?? '')
    .replace(/\^[0-9a-fA-F]{6}/g, '')
    .replace(/\r\n/g, '\n')
    .trim();
