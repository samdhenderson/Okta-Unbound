/**
 * @module shared/rules/ruleParser
 * @description The one parser for Okta group-rule expressions: jsep configured
 * for Okta's dialect, plus an opt-in span plugin that records where every node
 * sits in the source text.
 *
 * Syntax is parsed by [`jsep`](https://github.com/EricSmekens/jsep) — an
 * AST-only expression parser that performs no evaluation and generates no code.
 * This module owns all of jsep's configuration (Okta's word operators and its
 * backslash-literal strings) so that the evaluator, the explainer and the rule
 * builder read one grammar. `shared/ruleEvaluator` parses through
 * {@link parseOktaExpression} behind its bounded memo; the builder parses
 * through {@link parseRuleSource}, which is never memoised and stamps spans.
 *
 * jsep is pinned exactly (1.4.0). The span plugin leans on that version's hook
 * order — `gobble-token` runs after the leading whitespace skip and before the
 * numeric path, `after-token` runs for every other token, and binary, ternary
 * and compound nodes are built with no token hook at all — and a guard test
 * fails when the installed version moves.
 *
 * Rule expressions come from the Okta API (or the reader's keyboard) and are
 * untrusted: nothing here logs expression text, and both entry points share the
 * {@link MAX_EXPRESSION_LENGTH} cap.
 */

import jsep from 'jsep';
import { classifyParseError, type ParseErrorDetail } from './parseErrorKind';

/**
 * Hard cap on the expression length we will parse at all. Rule expressions are
 * untrusted input and both jsep's parser and this evaluator recurse; the cap
 * bounds the work an adversarial tenant value can cause. Real Okta group-rule
 * conditions are orders of magnitude shorter.
 */
export const MAX_EXPRESSION_LENGTH = 4096;

/**
 * Okta Expression Language accepts word forms of the boolean and equality
 * operators (`and`, `or`, `eq`, `ne`) alongside the symbolic ones. jsep supports
 * identifier-shaped operators natively, so they are registered once at module
 * load; jsep's own boundary check keeps `user.andy` an attribute rather than an
 * `and` operator. Precedences mirror jsep's built-ins (`||` 1, `&&` 2, `==` 6).
 */
const WORD_BINARY_OPERATORS: ReadonlyArray<readonly [string, number]> = [
  ['or', 1],
  ['OR', 1],
  ['and', 2],
  ['AND', 2],
  ['eq', 6],
  ['ne', 6],
];

for (const [operator, precedence] of WORD_BINARY_OPERATORS) {
  jsep.addBinaryOp(operator, precedence);
}

/**
 * Okta's word form of unary negation. jsep's own boundary check keeps
 * `user.notes` an attribute rather than a `not` applied to `es`.
 */
export const WORD_UNARY_OPERATORS: readonly string[] = ['not', 'NOT'];

for (const operator of WORD_UNARY_OPERATORS) {
  jsep.addUnaryOp(operator);
}

/**
 * How tightly a binary operator binds, as jsep parses it (`||` 1, `&&` 2, `==` 6,
 * Okta's word forms alongside their symbols), or `undefined` for a string jsep
 * does not know as a binary operator. Higher binds tighter; equal precedence
 * associates to the left. The rule builder reads this to decide where an edit
 * needs parentheses.
 *
 * @param operator - A binary operator as it appears in a parsed node.
 * @returns Its precedence, or `undefined`.
 */
export function binaryPrecedenceOf(operator: string): number | undefined {
  return Object.prototype.hasOwnProperty.call(jsep.binary_ops, operator)
    ? jsep.binary_ops[operator]
    : undefined;
}

/** A half-open `[start, end)` range of character offsets into the source text. */
export type Span = readonly [start: number, end: number];

/**
 * A node from {@link parseRuleSource}: a plain jsep node carrying where it sits
 * in the source text. Every node in the tree carries these, children included —
 * jsep's own child types just do not say so, so read them with {@link spanOf}.
 */
export type SpannedExpression = jsep.Expression & {
  /**
   * The node's own text, offsets into the **untrimmed** source. A
   * parenthesised node's span excludes its parentheses.
   */
  readonly span: Span;
  /**
   * Present only on a parenthesised node: the range including its
   * parentheses. With redundant parentheses (`((a))`) it is the outermost pair.
   */
  readonly outer?: Span;
};

/** The span fields while they are being written; never escapes this module. */
type SpanFields = { span?: Span; outer?: Span };

/** jsep's character codes, as the span plugin needs them. */
const PERIOD_CODE = 46;
const OPEN_PAREN_CODE = 40;

/** Character codes for Okta's brace list literal (`{a, b}`). */
const OPEN_BRACE_CODE = 123;
const CLOSE_BRACE_CODE = 125;
const COMMA_CODE = 44;

/** Whether a character code is one of the four characters jsep skips as whitespace. */
function isJsepSpace(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13;
}

/** Whether a character code is an ASCII digit — jsep's numeric-literal test. */
function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

/**
 * Whether the span plugin is live. Only {@link parseRuleSource} turns it on, for
 * the duration of one synchronous jsep call, so the evaluator's memoised trees
 * are byte-for-byte what they were before the plugin existed.
 */
let stamping = false;

/** Token start offsets, one stack per jsep parser instance. */
const tokenStarts = new WeakMap<object, number[]>();

/** The token-start stack for one jsep parser instance. */
function startsOf(scope: object): number[] {
  let starts = tokenStarts.get(scope);
  if (!starts) {
    starts = [];
    tokenStarts.set(scope, starts);
  }
  return starts;
}

/** Write a node's span fields. Nodes are freshly built by this parse. */
function fieldsOf(node: jsep.Expression): SpanFields {
  return node as jsep.Expression & SpanFields;
}

/**
 * Span plugin, first `gobble-token` hook: record where the token starts.
 *
 * jsep has already skipped leading whitespace, so `this.index` is the token's
 * first character. jsep's own numeric path returns without running
 * `after-token`, which would leave this start on the stack with no node to
 * stamp, so digits and a leading `.` are gobbled here — through jsep's own
 * `gobbleNumericLiteral`, the same call its native path makes.
 */
jsep.hooks.add('gobble-token', function pushTokenStart(env) {
  if (!stamping) return;
  startsOf(this).push(this.index);
  const code = this.code;
  if (isDigit(code) || code === PERIOD_CODE) {
    const literal = this.gobbleNumericLiteral();
    if (literal) env.node = literal;
  }
});

/**
 * Span plugin, parenthesised groups. jsep's `gobbleGroup` returns the inner
 * node itself, so the parentheses would otherwise leave no trace; this records
 * them as the node's `outer` span. The inner node's own span comes from its own
 * token (or, for a binary or ternary, from its children after the parse).
 *
 * An empty group (`()`) gobbles to nothing; the index is rewound so jsep's
 * native path handles it exactly as it would without the plugin.
 */
jsep.hooks.add('gobble-token', function gobbleSpannedGroup(env) {
  if (!stamping || this.code !== OPEN_PAREN_CODE) return;
  const open = this.index;
  const inner: jsep.Expression | false = this.gobbleGroup();
  if (!inner) {
    this.index = open;
    return;
  }
  fieldsOf(inner).outer = [open, this.index];
  env.node = this.gobbleTokenProperty(inner);
});

/**
 * Okta's string literals read a backslash literally. Its EL reference shows
 * `"XDOMAIN\" + …` returning `XDOMAIN\wchurchill`, so a `\` neither escapes
 * the closing quote nor starts a sequence like `\n`. jsep's own lexer is
 * JavaScript's, which would turn `matches "^\d+$"` into the regex `^d+$` and then
 * answer for a rule Okta does not hold. So a string runs, literally, from its
 * opening quote to the next quote of the same kind.
 *
 * Okta documents no way to put that quote inside the string (SpEL's doubled
 * `''` is not stated for Okta), so `'it''s'` stays two adjacent literals, which
 * jsep rejects — unreadable, never guessed. Property access after a literal
 * keeps jsep's own handling.
 */
jsep.hooks.add('gobble-token', function gobbleOktaString(env) {
  const quote = this.char;
  if (quote !== '"' && quote !== "'") return;
  const start = this.index;
  const end = this.expr.indexOf(quote, start + 1);
  if (end === -1) this.throwError('Unclosed quote');
  this.index = end + 1;
  const literal: jsep.Literal = {
    type: 'Literal',
    value: this.expr.slice(start + 1, end),
    raw: this.expr.slice(start, end + 1),
  };
  env.node = this.gobbleTokenProperty(literal);
});

/**
 * A list literal as Okta writes it — `{1, 2, 3}`, `{}` — and the field that
 * records which bracket was written.
 *
 * Okta EL is SpEL-based, and SpEL's inline list is braced; Okta's reference
 * writes every list literal that way (`Arrays.contains({10, 20, 30}, 10)`).
 * jsep's own `[a, b]` array literal still parses, so a stored expression
 * written that way stays readable, but it carries no `brace` field: the
 * evaluator declines it and the lint names it.
 */
export interface BraceList extends jsep.ArrayExpression {
  /** Always `true`: the list was written `{…}`. Absent on a `[…]` list. */
  readonly brace: true;
}

/**
 * Whether a node is a list literal written in braces (`{a, b}`), the only list
 * spelling Okta documents.
 *
 * @param node - Any parsed node.
 * @returns Whether it is an `ArrayExpression` carrying `brace: true`.
 */
export function isBraceList(node: jsep.Expression): node is BraceList {
  return node.type === 'ArrayExpression' && (node as { brace?: unknown }).brace === true;
}

/**
 * Okta's brace list literal: `{a, b, …}` and `{}` become an `ArrayExpression`
 * marked `brace: true`. Runs for both entry points, like the string hook, so
 * the evaluator and the builder read one grammar.
 *
 * `{` opens nothing else in this dialect. The elements are full expressions
 * separated by single commas; a hole (`{1,,2}`), a trailing comma (`{1,}`),
 * a missing close (`{1,`) or a stray closer (`{]`) is a syntax error — the
 * strict reading, since Okta documents no looser one. A property chain after
 * the list (`{1, 2}[0]`) keeps jsep's own handling.
 */
jsep.hooks.add('gobble-token', function gobbleBraceList(env) {
  if (this.code !== OPEN_BRACE_CODE) return;
  // Read through a function: the guard above would otherwise narrow `code` for good.
  const at = (): number => this.code;
  this.index++;
  const elements: jsep.Expression[] = [];
  this.gobbleSpaces();
  if (at() === CLOSE_BRACE_CODE) {
    this.index++;
  } else {
    for (;;) {
      const element: jsep.Expression | false = this.gobbleExpression();
      if (!element) this.throwError('Expected expression');
      elements.push(element);
      this.gobbleSpaces();
      if (at() === COMMA_CODE) {
        this.index++;
        continue;
      }
      if (at() === CLOSE_BRACE_CODE) {
        this.index++;
        break;
      }
      this.throwError('Expected , or }');
    }
  }
  const list: BraceList = { type: 'ArrayExpression', elements, brace: true };
  env.node = this.gobbleTokenProperty(list);
});

/** The node type of an Elvis expression (`value ?: fallback`). */
export const ELVIS_EXPRESSION = 'ElvisExpression';

/**
 * Okta's Elvis operator, `value ?: fallback`: Okta documents it as "a default
 * value if an expression evaluates to null or an empty string".
 *
 * jsep has no such node, so the parse produces this one. The shape follows
 * SpEL's grammar, which Okta EL is based on: the left side is everything
 * before the `?:` (an `||` chain at most — a ternary or another Elvis on the
 * left needs parentheses), and the right side is a whole expression, so
 * `a ?: b ?: c` is `a ?: (b ?: c)` and `a ?: b ? c : d` is `a ?: (b ? c : d)`.
 */
export interface ElvisExpression extends jsep.Expression {
  readonly type: typeof ELVIS_EXPRESSION;
  /** The value used when it is neither null nor an empty string. */
  readonly left: jsep.Expression;
  /** The value used otherwise. */
  readonly right: jsep.Expression;
}

/**
 * Whether a node is an {@link ElvisExpression}.
 *
 * @param node - Any parsed node.
 * @returns Whether it is `value ?: fallback`.
 */
export function isElvisExpression(node: jsep.Expression): node is ElvisExpression {
  return node.type === ELVIS_EXPRESSION;
}

/** Character codes the Elvis hook reads. */
const QUESTION_CODE = 63;
const COLON_CODE = 58;

/**
 * The Elvis operator, as an `after-expression` hook placed ahead of jsep's
 * ternary hook — which would otherwise read `a ?: b` as a ternary missing its
 * consequent and throw. Only the two-character token `?:` is the operator,
 * as in SpEL's tokenizer; `a ? : b` stays a malformed ternary.
 */
jsep.hooks.add(
  'after-expression',
  function gobbleElvis(env) {
    if (!env.node) return;
    if (this.code !== QUESTION_CODE || this.expr.charCodeAt(this.index + 1) !== COLON_CODE) return;
    this.index += 2;
    const fallback: jsep.Expression | false = this.gobbleExpression();
    if (!fallback) this.throwError('Expected expression');
    const elvis: ElvisExpression = { type: ELVIS_EXPRESSION, left: env.node, right: fallback };
    env.node = elvis;
  },
  true,
);

/**
 * Span plugin, `after-token`: pop the token's start and stamp `[start, end)`.
 *
 * jsep skips whitespace after a token's property chain, so the end is walked
 * back over it. A node that already carries a span or an `outer` is a
 * parenthesised group handed back unchanged by `gobbleGroup`; its inner span
 * stands. Runs for the `false` "no token" result too, so the stack stays
 * balanced.
 */
jsep.hooks.add('after-token', function stampTokenSpan(env) {
  if (!stamping) return;
  const start = startsOf(this).pop();
  const node = env.node;
  if (!node || start === undefined) return;
  const fields = fieldsOf(node);
  if (fields.span || fields.outer) return;
  let end = this.index;
  while (end > start && isJsepSpace(this.expr.charCodeAt(end - 1))) end--;
  fields.span = [start, end];
});

/**
 * Parse an expression in Okta's dialect, with no spans. Throws jsep's error on a
 * syntax error.
 *
 * This is the evaluator's raw parse: it applies no trim and is not memoised
 * here — `shared/ruleEvaluator` does both, and caps the length, in front of it.
 * The cap is re-checked here and throws, so no caller can parse past it.
 *
 * @param expression - Already trimmed and length-checked expression text.
 * @returns jsep's tree.
 */
export function parseOktaExpression(expression: string): jsep.Expression {
  // The caller caps first; this guard keeps a future caller from skipping it.
  if (expression.length > MAX_EXPRESSION_LENGTH) {
    throw new RangeError('Rule expression exceeds the parse cap');
  }
  return jsep(expression);
}

/**
 * The node's span. Every node in a {@link parseRuleSource} tree carries one;
 * a node from anywhere else (the evaluator's memoised parse) does not, and
 * reading it is a programming error.
 *
 * @param node - A node from a {@link parseRuleSource} tree.
 * @returns The node's `[start, end)` range in the untrimmed source.
 * @throws Error when the node carries no span.
 */
export function spanOf(node: jsep.Expression): Span {
  const span = fieldsOf(node).span;
  if (!span) throw new Error('spanOf: node was not parsed by parseRuleSource');
  return span;
}

/** The node's range including any enclosing parentheses. */
function outerOf(node: jsep.Expression): Span {
  return fieldsOf(node).outer ?? spanOf(node);
}

/** The offset just past the last non-whitespace character before `pos`. */
function endBefore(text: string, pos: number): number {
  let i = pos;
  while (i > 0 && isJsepSpace(text.charCodeAt(i - 1))) i--;
  return i;
}

/** Fail loudly when the source does not hold the delimiter the tree implies. */
function expectChar(text: string, pos: number, char: string): void {
  if (text[pos] !== char) throw new Error(`ruleParser: span invariant broken (expected ${char})`);
}

/**
 * Where a member's object or a call's callee ends, given the offset of the
 * delimiter that follows it (`.`, `[` or `(`). Steps back over `?.` for
 * optional chaining.
 */
function headEnd(text: string, delimiter: number, char: string, optional: boolean): number {
  expectChar(text, delimiter, char);
  if (!optional) return endBefore(text, delimiter);
  if (char === '.') {
    expectChar(text, delimiter - 1, '?');
    return endBefore(text, delimiter - 1);
  }
  const dot = endBefore(text, delimiter) - 1;
  expectChar(text, dot, '.');
  expectChar(text, dot - 1, '?');
  return endBefore(text, dot - 1);
}

/**
 * Give a chain head (a member's object, a call's callee) its span, then derive
 * inside it. A parenthesised head already knows its extent from the plugin.
 */
function deriveHead(head: jsep.Expression, start: number, end: number, text: string): void {
  const fields = fieldsOf(head);
  if (!fields.span && !fields.outer) fields.span = [start, end];
  deriveSpans(head, text);
}

/**
 * Fill in every span the token hooks could not see, in the trimmed text's
 * coordinates.
 *
 * jsep builds binary, ternary, sequence and compound nodes outside any token
 * hook, so they span from their first child's outer start to their last
 * child's outer end. The interior of a property chain (`a.b(c)[d]`) is built
 * inside one token, so only the outermost link was stamped; each inner head
 * spans from the link's start to the delimiter that follows it, found by
 * walking back over whitespace from the delimiter's known neighbour.
 */
function deriveSpans(node: jsep.Expression, text: string): void {
  const fields = fieldsOf(node);
  switch (node.type) {
    case 'BinaryExpression': {
      const { left, right } = node as jsep.BinaryExpression;
      deriveSpans(left, text);
      deriveSpans(right, text);
      fields.span ??= [outerOf(left)[0], outerOf(right)[1]];
      return;
    }
    case ELVIS_EXPRESSION: {
      const { left, right } = node as ElvisExpression;
      deriveSpans(left, text);
      deriveSpans(right, text);
      fields.span ??= [outerOf(left)[0], outerOf(right)[1]];
      return;
    }
    case 'ConditionalExpression': {
      const { test, consequent, alternate } = node as jsep.ConditionalExpression;
      deriveSpans(test, text);
      deriveSpans(consequent, text);
      deriveSpans(alternate, text);
      fields.span ??= [outerOf(test)[0], outerOf(alternate)[1]];
      return;
    }
    case 'SequenceExpression':
    case 'Compound': {
      const children =
        node.type === 'Compound'
          ? (node as jsep.Compound).body
          : (node as jsep.SequenceExpression).expressions;
      for (const child of children) deriveSpans(child, text);
      const first = children[0];
      const last = children[children.length - 1];
      // Only the top-level compound can be empty (`()`): it spans the text.
      fields.span ??= first && last ? [outerOf(first)[0], outerOf(last)[1]] : [0, text.length];
      return;
    }
    case 'UnaryExpression':
      deriveSpans((node as jsep.UnaryExpression).argument, text);
      return;
    case 'ArrayExpression':
      for (const element of (node as jsep.ArrayExpression).elements) {
        if (element) deriveSpans(element, text);
      }
      return;
    case 'MemberExpression': {
      const member = node as jsep.MemberExpression;
      const [start, end] = spanOf(member);
      const optional = member.optional === true;
      let objectEnd: number;
      if (member.computed) {
        deriveSpans(member.property, text);
        objectEnd = headEnd(text, endBefore(text, outerOf(member.property)[0]) - 1, '[', optional);
      } else {
        const name = (member.property as jsep.Identifier).name;
        const propertyStart = end - name.length;
        fieldsOf(member.property).span = [propertyStart, end];
        objectEnd = headEnd(text, endBefore(text, propertyStart) - 1, '.', optional);
      }
      deriveHead(member.object, start, objectEnd, text);
      return;
    }
    case 'CallExpression': {
      const call = node as jsep.CallExpression;
      const [start, end] = spanOf(call);
      for (const argument of call.arguments) deriveSpans(argument, text);
      const first = call.arguments[0];
      const open = endBefore(text, first ? outerOf(first)[0] : end - 1) - 1;
      deriveHead(call.callee, start, headEnd(text, open, '(', call.optional === true), text);
      return;
    }
    default:
      return;
  }
}

/**
 * Shift every span by the trimmed-away leading whitespace, checking on the way
 * that no node was missed. Walks every expression-shaped property, so a node
 * type jsep adds later cannot slip through unspanned.
 */
function shiftSpans(node: jsep.Expression, offset: number): void {
  const fields = fieldsOf(node);
  const [start, end] = spanOf(node);
  fields.span = [start + offset, end + offset];
  if (fields.outer) fields.outer = [fields.outer[0] + offset, fields.outer[1] + offset];
  for (const [key, value] of Object.entries(node)) {
    if (key === 'span' || key === 'outer') continue;
    const children = Array.isArray(value) ? value : [value];
    for (const child of children) {
      if (isExpressionNode(child)) shiftSpans(child, offset);
    }
  }
}

/** Whether a property value is a child node (an object with a string `type`). */
function isExpressionNode(value: unknown): value is jsep.Expression {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    typeof (value as { type: unknown }).type === 'string'
  );
}

/** Why {@link parseRuleSource} produced no tree — a subset of the evaluator's reason codes. */
export type RuleParseFailureReason = 'empty' | 'too-long' | 'parse-error';

/** Outcome of {@link parseRuleSource}. Discriminated on `ok`. */
export type RuleSourceParse =
  | {
      readonly ok: true;
      /** The tree, every node spanned against the untrimmed source. Fresh per call. */
      readonly ast: SpannedExpression;
    }
  | {
      readonly ok: false;
      /** Why there is no tree. A non-sensitive constant, safe to log. */
      readonly reasonCode: RuleParseFailureReason;
      /**
       * Offset into the untrimmed source where jsep stopped, for a
       * `parse-error`; `null` for `empty` and `too-long`, and for a parse that
       * failed without reporting a position.
       */
      readonly index: number | null;
    };

/**
 * Parse rule source text into a tree whose every node records its span.
 *
 * The grammar, the trim and the length cap are the evaluator's, so a text that
 * parses here parses there to the same tree (spans aside), and fails here for
 * the same reason. It is deliberately **not** memoised: each call returns a
 * fresh tree the caller owns, and it never touches the evaluator's parse memo.
 * Spans are offsets into `text` as given, leading whitespace included.
 *
 * @param text - Rule expression source (untrusted; never logged).
 * @returns The spanned tree, or the failure reason and, for a syntax error,
 *   where it was found.
 */
export function parseRuleSource(text: string): RuleSourceParse {
  if (!text || !text.trim()) return { ok: false, reasonCode: 'empty', index: null };
  if (text.length > MAX_EXPRESSION_LENGTH) {
    return { ok: false, reasonCode: 'too-long', index: null };
  }
  const trimmed = text.trim();
  const offset = text.length - text.trimStart().length;
  let ast: jsep.Expression;
  stamping = true;
  try {
    ast = jsep(trimmed);
  } catch (error: unknown) {
    const index =
      error instanceof Error && 'index' in error && typeof error.index === 'number'
        ? error.index + offset
        : null;
    return { ok: false, reasonCode: 'parse-error', index };
  } finally {
    stamping = false;
  }
  try {
    deriveSpans(ast, trimmed);
    shiftSpans(ast, offset);
  } catch {
    // A broken span invariant (or a tree deep enough to exhaust the stack) is
    // reported as a parse failure rather than thrown into the editor.
    return { ok: false, reasonCode: 'parse-error', index: null };
  }
  return { ok: true, ast: ast as SpannedExpression };
}

/**
 * Why `text` does not parse, as a typed code ({@link ParseErrorDetail}).
 *
 * Re-runs the parse of a text {@link parseRuleSource} already refused, so the
 * common path pays nothing for it.
 *
 * @param text - Rule expression source (untrusted; never logged).
 * @returns The classified failure; `null` when the text is empty, over the cap, or parses.
 */
export function parseFailureDetail(text: string): ParseErrorDetail | null {
  if (!text || !text.trim() || text.length > MAX_EXPRESSION_LENGTH) return null;
  const trimmed = text.trim();
  const offset = text.length - text.trimStart().length;
  stamping = true;
  try {
    jsep(trimmed);
    return null;
  } catch (error: unknown) {
    const at =
      error instanceof Error && 'index' in error && typeof error.index === 'number'
        ? error.index + offset
        : null;
    return classifyParseError(error instanceof Error ? error.message : '', text, at);
  } finally {
    stamping = false;
  }
}
