/**
 * @module shared/rules/builder/suggest
 * @description Caret-aware completions for the rule builder's text editor: the
 * user's profile attributes after `user.`, and the dialect's functions while a
 * bare identifier or `String.` / `Arrays.` call is being typed.
 *
 * The text being completed is, by definition, mid-edit — it rarely parses — so
 * this reads the source **lexically**, never through the AST: one forward pass
 * decides whether the caret sits inside a string literal, then a backward scan
 * from the caret collects the identifier being typed. String literals follow the
 * parser's Okta rule: a string runs from its quote to the next quote of the same
 * kind, and a backslash is literal.
 *
 * A refused function (`docs/claims.md`, the dialect's `refused` role) is never
 * offered — the builder does not suggest text it would then refuse to evaluate.
 */

import type { OktaUserProfileSchema } from '../../schemas/okta';
import { BASE_PROFILE_ATTRIBUTES, isExcludedProfileField } from '../../utils/profileFields';
import type { DialectFunction } from '../dialect/groupRule';

/** One user-profile attribute a condition can read as `user.<name>`. */
export interface SuggestAttribute {
  /** The attribute's Okta name — what `user.` is followed by. */
  readonly name: string;
  /** JSON-schema type from the org's schema; absent when the schema did not load. */
  readonly type?: string;
  /** Okta's human label for the attribute, when the schema carries one. */
  readonly title?: string;
}

/** What {@link suggestAt} completes against. */
export interface SuggestContext {
  /** The profile attributes `user.` can be followed by, in display order. */
  readonly attributes: readonly SuggestAttribute[];
  /** The dialect's function table (`GROUP_RULE_DIALECT.functions`). */
  readonly functions: Readonly<Record<string, DialectFunction>>;
}

/** What a suggestion inserts. A closed union the UI branches on for its glyph and layout. */
export type SuggestionKind = 'attribute' | 'function';

/** One completion. */
export interface Suggestion {
  /** Stable within one result: the kind and the Okta name. */
  readonly id: string;
  /** Whether this completes an attribute or a function. */
  readonly kind: SuggestionKind;
  /** The row's primary line: an attribute's name, or a function's plain-English label. */
  readonly label: string;
  /** An attribute's type, or a function's Okta name. Absent when there is nothing to state. */
  readonly detail?: string;
  /** An attribute's Okta title, when the schema carries one. */
  readonly title?: string;
  /** The text that replaces {@link SuggestResult.replace}. */
  readonly insertText: string;
  /** Where the caret lands, as an offset into `insertText`. Absent: after it. */
  readonly caretOffset?: number;
}

/** A range of the source, `[start, end)` in UTF-16 code units. */
export interface SuggestRange {
  readonly start: number;
  readonly end: number;
}

/** The completions for one caret position, and the text an accepted one replaces. */
export interface SuggestResult {
  /** The identifier text an accepted suggestion replaces. */
  readonly replace: SuggestRange;
  /** At least one suggestion. */
  readonly items: readonly Suggestion[];
}

/** Namespaces whose members are offered once their dot is typed. */
const FUNCTION_NAMESPACES = new Set(['String', 'Arrays']);

const isIdentChar = (ch: string): boolean => /[A-Za-z0-9_$]/.test(ch);

/** Whether `caret` sits inside a string literal, by Okta's quoting rule. */
function insideString(source: string, caret: number): boolean {
  let quote: string | null = null;
  for (let i = 0; i < caret; i++) {
    const ch = source[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    }
  }
  return quote !== null;
}

/** Case-insensitive prefix test. */
const startsWithFold = (text: string, prefix: string): boolean =>
  text.toLowerCase().startsWith(prefix.toLowerCase());

/** The attribute completions for `prefix`, typed after `user.`. */
function attributeItems(attributes: readonly SuggestAttribute[], prefix: string): Suggestion[] {
  return attributes
    .filter((a) => a.name !== prefix && startsWithFold(a.name, prefix))
    .map((a) => ({
      id: `attribute:${a.name}`,
      kind: 'attribute',
      label: a.name,
      detail: a.type,
      title: a.title,
      insertText: a.name,
    }));
}

/**
 * The function completions for a token being typed. A function matches when its
 * full name starts with the token, or — for a bare token — when its member name
 * does (`toLow` finds `String.toLowerCase`).
 */
function functionItems(
  functions: Readonly<Record<string, DialectFunction>>,
  token: string,
  followedByParen: boolean,
): Suggestion[] {
  const bare = !token.includes('.');
  const items: Suggestion[] = [];
  for (const [name, fn] of Object.entries(functions)) {
    if (fn.role === 'refused' || name === token) continue;
    const member = name.slice(name.indexOf('.') + 1);
    if (!startsWithFold(name, token) && !(bare && startsWithFold(member, token))) continue;
    items.push({
      id: `function:${name}`,
      kind: 'function',
      label: fn.role === 'other' ? name : fn.label,
      detail: fn.role === 'other' ? undefined : name,
      // Parentheses are added only when the text does not already carry them.
      insertText: followedByParen ? name : `${name}()`,
      caretOffset: followedByParen ? undefined : name.length + 1,
    });
  }
  return items;
}

/**
 * The completions for the identifier at `caret`, or `null` when nothing there is
 * suggestible: inside a string, after whitespace or an operator, on a number, a
 * member of something other than `user` / `String` / `Arrays`, or a token that
 * matches nothing.
 *
 * The replaced range runs from the start of the segment being typed to the end
 * of the identifier the caret is in, so accepting mid-word replaces the word.
 *
 * @param source - The editor text, parseable or not.
 * @param caret - The caret offset; clamped into the text.
 * @param ctx - The attributes and functions to complete against.
 */
export function suggestAt(
  source: string,
  caret: number,
  ctx: SuggestContext,
): SuggestResult | null {
  const at = Math.max(0, Math.min(caret, source.length));
  if (insideString(source, at)) return null;

  let start = at;
  while (start > 0 && (isIdentChar(source[start - 1]) || source[start - 1] === '.')) start--;
  let end = at;
  while (end < source.length && isIdentChar(source[end])) end++;

  const token = source.slice(start, at);
  if (token === '' || token.startsWith('.') || /^[0-9]/.test(token)) return null;

  const segments = token.split('.');
  if (segments.length > 2) return null;

  if (segments.length === 2) {
    const [head, prefix] = segments;
    if (head === 'user') {
      const items = attributeItems(ctx.attributes, prefix);
      return items.length > 0 ? { replace: { start: start + head.length + 1, end }, items } : null;
    }
    if (!FUNCTION_NAMESPACES.has(head)) return null;
  }

  const items = functionItems(ctx.functions, token, source[end] === '(');
  return items.length > 0 ? { replace: { start, end }, items } : null;
}

/**
 * The attributes `user.` can be followed by, from the org's profile schema: base
 * then custom, in schema order. A schema with no base block — or no schema at all
 * — falls back to Okta's documented base set, which exists in every org; custom
 * attributes are then not offered, since nothing has named them.
 *
 * Security-sensitive fields (`isExcludedProfileField`) are never offered.
 *
 * @param schema - The org's validated profile schema, or `null` when it is not loaded.
 */
export function attributesFromSchema(schema: OktaUserProfileSchema | null): SuggestAttribute[] {
  const base = schema?.definitions?.base?.properties ?? {};
  const custom = schema?.definitions?.custom?.properties ?? {};
  const seen = new Set<string>();
  const out: SuggestAttribute[] = [];
  const add = (name: string, type?: string, title?: string): void => {
    if (seen.has(name) || isExcludedProfileField(name)) return;
    seen.add(name);
    out.push({ name, type, title });
  };

  const baseNames = Object.keys(base);
  if (baseNames.length > 0) {
    for (const name of baseNames) add(name, base[name].type, base[name].title);
  } else {
    for (const name of BASE_PROFILE_ATTRIBUTES) add(name);
  }
  for (const [name, property] of Object.entries(custom)) add(name, property.type, property.title);
  return out;
}
