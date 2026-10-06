/**
 * @module sidepanel/components/rules/builder/ruleBuilderCopy
 * @description The builder rung's words for a parse outcome, and the line:column
 * arithmetic behind them.
 *
 * Every gate reads `parseRuleSource`'s reason code and `parseFailureDetail`'s kind, never these strings, so the copy
 * here can be rewritten without moving a decision (`docs/claims.md`). Each sentence
 * states what happened; none guesses at what the admin meant.
 */
import {
  MAX_EXPRESSION_LENGTH,
  parseFailureDetail,
  type RuleParseFailureReason,
  type RuleSourceParse,
} from '../../../../shared/rules/ruleParser';
import type { ParseErrorDetail, ParseErrorKind } from '../../../../shared/rules/parseErrorKind';

/** Which kind of text is being edited; the one word of copy that depends on it. */
export type ParseCopySurface = 'groupRule' | 'mapping';

/** A 1-based position in multi-line source text. */
export interface SourceLocation {
  /** 1-based line number. */
  line: number;
  /** 1-based column, counted in UTF-16 code units as the editor counts them. */
  column: number;
}

/**
 * Turn a character offset into the line and column an admin can find it at.
 *
 * @param text - The source the offset points into.
 * @param index - A 0-based offset; clamped to the text's length.
 * @returns The 1-based line and column.
 */
export function sourceLocation(text: string, index: number): SourceLocation {
  const end = Math.max(0, Math.min(index, text.length));
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < end; i++) {
    if (text.charCodeAt(i) === 10) {
      line += 1;
      lineStart = i + 1;
    }
  }
  return { line, column: end - lineStart + 1 };
}

/** The sentence for each kind of syntax failure, before its position. */
const parseErrorSentence: Record<
  ParseErrorKind,
  (token: string | null, surface: ParseCopySurface) => string
> = {
  'unclosed-quote': () => 'A quote opens here and never closes.',
  'unclosed-paren': () => 'A “(” opens and never closes.',
  'unclosed-call': () => 'A function call opens with “(” and never closes.',
  'unclosed-brace': () => 'A list opens with “{” and never closes.',
  'unclosed-bracket': () => 'A “[” opens and never closes.',
  'unknown-character': (token) =>
    token === null
      ? 'This character is not part of an expression.'
      : `“${token}” is not part of an expression.`,
  'ended-early': () => 'The expression ends early. An operator or separator has nothing after it.',
  'unexpected-token': (token) =>
    token === null
      ? 'Something here does not belong. Is an && or || missing?'
      : `Unexpected “${token}”. Is an && or || missing?`,
  'missing-colon': (_token, surface) =>
    surface === 'mapping'
      ? 'A mapping needs “? value : otherwise value” after the condition.'
      : 'A “?” needs a “:” and a value after it.',
  unreadable: () => 'This text is not an expression the panel can read.',
};

/**
 * The sentence for a condition that produced no tree. `empty` has none — an empty
 * editor is a starting state, not a fault.
 *
 * @param reason - Why `parseRuleSource` produced no tree.
 * @param detail - The classified syntax failure, for a `parse-error`; `null` when there is none.
 * @param source - The text, which the position is counted in and `too-long` measures.
 * @param surface - What the text is the condition of. Defaults to a group rule.
 * @returns The note to show with the editor, or `null` for `empty`.
 */
export function parseFailureText(
  reason: RuleParseFailureReason,
  detail: ParseErrorDetail | null,
  source: string,
  surface: ParseCopySurface = 'groupRule',
): string | null {
  switch (reason) {
    case 'empty':
      return null;
    case 'too-long':
      return `This panel reads conditions up to ${MAX_EXPRESSION_LENGTH.toLocaleString()} characters. This one is ${source.length.toLocaleString()}, so it is not read.`;
    case 'parse-error': {
      const sentence = parseErrorSentence[detail?.kind ?? 'unreadable'](
        detail?.token ?? null,
        surface,
      );
      if (detail?.index == null) return sentence;
      const { line, column } = sourceLocation(source, detail.index);
      return `${sentence} Line ${line}, character ${column}.`;
    }
  }
}

/**
 * The one sentence the rung says when no Okta tab is connected: what still works,
 * what does not, and how to fix it. Shown once, as the rung's top alert; no field
 * repeats it. The gate reads `builderSaveGate`'s `not-connected` code, never this text.
 */
export const DISCONNECTED_NOTICE =
  'No Okta tab is connected. You can edit and copy this condition, but it cannot be saved, and groups and the preview cannot be read. Open an Okta admin tab to connect.';

/**
 * The envelope's one line when neither **Applies to** nor **Except** can be stated:
 * what is not stated, and why for each. Shown in place of two separate disclaimers.
 */
export const ENVELOPE_UNSTATED_TEXT =
  'Not stated: which user statuses the rule reaches has not been verified, and this view did not read the rule’s excluded users.';

/**
 * The note for a parse outcome: `null` when the text parses or is empty.
 *
 * @param parse - `parseRuleSource`'s outcome for `source`.
 * @param source - The text that was parsed.
 * @param surface - What the text is the condition of. Defaults to a group rule.
 */
export function parseProblem(
  parse: RuleSourceParse,
  source: string,
  surface: ParseCopySurface = 'groupRule',
): string | null {
  if (parse.ok) return null;
  const detail = parse.reasonCode === 'parse-error' ? parseFailureDetail(source) : null;
  return parseFailureText(parse.reasonCode, detail, source, surface);
}
