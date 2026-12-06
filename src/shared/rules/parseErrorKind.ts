/**
 * @module shared/rules/parseErrorKind
 * @description The typed reason a condition's text did not parse.
 *
 * @remarks
 * - jsep reports a failure as a message string and an offset. Copy and gates must never read
 *   that string, so this module is the one place that does. {@link classifyParseError} turns
 *   jsep's message into a {@link ParseErrorKind} code, and everything downstream reads the code.
 * - Pure. It reads no context.
 *
 * @see docs/claims.md
 */

/**
 * What went wrong, as a code.
 *
 * - `unclosed-quote`, `unclosed-paren`, `unclosed-call`, `unclosed-brace`,
 *   `unclosed-bracket`: an opener with no closer before the text ends.
 * - `unknown-character`: a character the expression language has no use for.
 * - `ended-early`: the text stops where an operand was required.
 * - `unexpected-token`: a token where none can go; `token` names it.
 * - `missing-colon`: a `?` with no `:` and alternative after it.
 * - `unreadable`: a failure with none of the above shapes.
 */
export type ParseErrorKind =
  | 'unclosed-quote'
  | 'unclosed-paren'
  | 'unclosed-call'
  | 'unclosed-brace'
  | 'unclosed-bracket'
  | 'unknown-character'
  | 'ended-early'
  | 'unexpected-token'
  | 'missing-colon'
  | 'unreadable';

/** A classified parse failure. */
export interface ParseErrorDetail {
  /** The kind of failure. */
  readonly kind: ParseErrorKind;
  /** The offending character or word, for `unknown-character` and `unexpected-token`; else `null`. */
  readonly token: string | null;
  /** Offset of the failure in the parsed source, or `null` when none was reported. */
  readonly index: number | null;
}

/** The word or single character that starts at `index`, or `null` past the text. */
function tokenAt(source: string, index: number | null): string | null {
  if (index === null || index >= source.length) return null;
  const word = /^[\w$]+/.exec(source.slice(index));
  return word ? word[0] : source[index];
}

/**
 * Classify one jsep failure. The only reader of jsep's message text.
 *
 * @param message - The thrown `Error.message` (never shown to the admin).
 * @param source - The text that was parsed.
 * @param index - The offset jsep reported in `source`, or `null`.
 * @returns The typed detail.
 */
export function classifyParseError(
  message: string,
  source: string,
  index: number | null,
): ParseErrorDetail {
  const atEnd = index !== null && index >= source.trimEnd().length;
  const token = tokenAt(source, index);
  const detail = (kind: ParseErrorKind, withToken = false): ParseErrorDetail => ({
    kind,
    token: withToken ? token : null,
    index,
  });
  // A closer expected where something else stands is a stray token, not a missing closer.
  const closer = (kind: ParseErrorKind): ParseErrorDetail =>
    atEnd ? detail(kind) : token === null ? detail('unreadable') : detail('unexpected-token', true);

  if (message.startsWith('Unclosed quote')) return detail('unclosed-quote');
  if (message.startsWith('Unclosed (')) return detail('unclosed-paren');
  if (message.startsWith('Unclosed [')) return detail('unclosed-bracket');
  if (message.startsWith('Expected )')) return closer('unclosed-call');
  if (message.startsWith('Expected ]')) return closer('unclosed-bracket');
  if (message.startsWith('Expected , or }')) return closer('unclosed-brace');
  if (message.startsWith('Expected :')) return detail('missing-colon');
  if (message.startsWith('Expected expression')) return closer('ended-early');
  const stray = /^Unexpected "(.)"/.exec(message);
  if (stray) {
    return ')]}'.includes(stray[1])
      ? detail('unexpected-token', true)
      : { kind: 'unknown-character', token: stray[1], index };
  }
  if (/^(Unexpected|Expected comma)/.test(message) && token !== null) {
    return detail('unexpected-token', true);
  }
  return detail('unreadable');
}
