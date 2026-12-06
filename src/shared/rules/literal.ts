/**
 * @module shared/rules/literal
 * @description How a value is written as a literal in an Okta group-rule expression. This is
 * the one place the rule builder and Ask's drafts quote a string.
 *
 * @remarks
 * - Never guess the language. Okta's EL reference documents a string in either quote
 *   (`'Hello world'` is a String constant), and it reads a backslash inside one literally
 *   (`"XDOMAIN\" + …` returns `XDOMAIN\wchurchill`). It documents no escape for the quote
 *   itself.
 * - A string is written in double quotes, or in single quotes when it holds a double quote.
 *   A string holding both is written in double quotes with each `"` doubled, SpEL's escape.
 * - The parser's string hook (`shared/rules/ruleParser`) reads exactly this grammar back.
 */

/** Why a value has no literal spelling. A non-sensitive constant, safe to branch on. */
export type LiteralRefusal = 'non-finite';

/** Outcome of writing a literal. Discriminated on `ok`. */
export type LiteralText =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: LiteralRefusal };

/**
 * The value as an Okta string literal: double-quoted unless it holds a double
 * quote, then single-quoted; a value holding both is double-quoted with each `"`
 * doubled, SpEL's escape. Every other character is written verbatim, backslashes
 * included, since Okta reads them literally.
 *
 * @param value - The string the literal must carry.
 * @returns The quoted text. Every string has one.
 */
export function quoteLiteral(value: string): LiteralText {
  if (!value.includes('"')) return { ok: true, text: `"${value}"` };
  if (!value.includes("'")) return { ok: true, text: `'${value}'` };
  return { ok: true, text: `"${value.split('"').join('""')}"` };
}

/**
 * A number, boolean or `null` as Okta expression text.
 *
 * Booleans and `null` are the keywords `true`, `false` and `null`. A finite
 * number is written in JavaScript's shortest round-trip form (`String(n)`),
 * which the parser reads back to the same value; `-0` is written `0`. A
 * negative number is written with a leading `-`, which parses as unary minus
 * applied to the magnitude rather than as a single literal node.
 *
 * @param value - The scalar to write.
 * @returns The text, or `non-finite` for `NaN` and the infinities, which have
 *   no literal spelling.
 */
export function printScalarLiteral(value: number | boolean | null): LiteralText {
  if (value === null) return { ok: true, text: 'null' };
  if (typeof value === 'boolean') return { ok: true, text: value ? 'true' : 'false' };
  if (!Number.isFinite(value)) return { ok: false, reason: 'non-finite' };
  return { ok: true, text: String(value) };
}
