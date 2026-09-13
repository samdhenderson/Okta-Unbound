/**
 * @module shared/utils/plural
 * @description English pluralisation — single source of truth for the two
 * shapes the panel actually needs: *the `s`*, and *a count with its noun*.
 *
 * The counting rule: singular at **exactly one**, plural everywhere else,
 * including zero and fractions. No `Intl.PluralRules` — every string this module
 * builds is English copy authored in this repo, and a real i18n pass would
 * replace the call sites rather than this helper.
 *
 * {@link pluralize} formats the count with `toLocaleString()`, because every
 * panel string quoting a count wants thousands separators. A caller that needs
 * the raw number uses {@link pluralNoun} and interpolates it itself.
 */

/** A noun whose plural is not the singular plus `s` — `{ one: 'Policy', other: 'Policies' }`. */
export interface NounForms {
  /** The form used at a count of exactly one. */
  one: string;
  /** The form used at every other count, zero and fractions included. */
  other: string;
}

/**
 * A noun, in either of the two ways callers hold one.
 *
 * A bare string is the **singular**, and its plural is that string plus `s`.
 * Anything irregular is spelled out as {@link NounForms}.
 */
export type Noun = string | NounForms;

/** Expand a {@link Noun} to both forms. */
function forms(noun: Noun): NounForms {
  return typeof noun === 'string' ? { one: noun, other: `${noun}s` } : noun;
}

/**
 * The bare plural suffix — `''` at one, `'s'` otherwise.
 *
 * For copy already assembled around the noun, as in
 * `` `${n} match${pluralSuffix(n) && 'es'}` ``. Prefer {@link pluralNoun} when
 * the whole noun is available.
 *
 * @returns `''` when `count` is exactly `1`, otherwise `'s'`.
 */
export function pluralSuffix(count: number): string {
  return count === 1 ? '' : 's';
}

/**
 * The noun alone, in the form the count calls for — no number.
 *
 * @param noun - Singular string, or explicit {@link NounForms} for an irregular.
 * @returns The singular form at a count of one, the plural form otherwise.
 *
 * @example
 * pluralNoun(1, 'group'); // => 'group'
 * pluralNoun(0, 'group'); // => 'groups'
 * pluralNoun(1, { one: 'Policy', other: 'Policies' }); // => 'Policy'
 */
export function pluralNoun(count: number, noun: Noun): string {
  const { one, other } = forms(noun);
  return count === 1 ? one : other;
}

/**
 * A count and its noun as one phrase, with the number localised.
 *
 * @param count - How many; rendered with `toLocaleString()`.
 * @param noun - Singular string, or explicit {@link NounForms} for an irregular.
 * @returns `"<count> <noun>"`, e.g. `'1 group'`, `'1,204 applications'`.
 *
 * @example
 * pluralize(1, 'application'); // => '1 application'
 * pluralize(3, { one: 'Policy', other: 'Policies' }); // => '3 Policies'
 */
export function pluralize(count: number, noun: Noun): string {
  return `${count.toLocaleString()} ${pluralNoun(count, noun)}`;
}

/**
 * Best-effort singular of a regular English plural.
 *
 * Regular plurals only: `-ies → -y`, `-sses/-shes/-ches/-xes/-zes` drop the
 * `es`, a doubled `ss` (`access`) is left alone, anything else drops a trailing
 * `s`. **Not an inflector** — it will not know `people` or `indices`. A caller
 * with an irregular noun states both forms via {@link NounForms} instead.
 *
 * @param plural - The plural noun, e.g. `'group rules'`.
 * @returns The derived singular, or `plural` unchanged when it does not end in `s`.
 *
 * @example
 * singularOf('applications'); // => 'application'
 * singularOf('policies');     // => 'policy'
 * singularOf('group rules');  // => 'group rule'
 */
export function singularOf(plural: string): string {
  if (!plural.endsWith('s')) return plural;
  if (plural.length > 3 && plural.endsWith('ies')) return `${plural.slice(0, -3)}y`;
  if (/(sse|she|che|xe|ze)s$/.test(plural)) return plural.slice(0, -2);
  // `access`, `status`, `bypass` — a word ending in a doubled s is never a
  // regular plural, and slicing one produces a word that does not exist.
  if (plural.endsWith('ss')) return plural;
  return plural.slice(0, -1);
}
