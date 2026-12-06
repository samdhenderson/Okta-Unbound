/**
 * @module shared/rules/ruleParser
 * @description The one parser for Okta group-rule expressions: jsep configured for Okta's
 * dialect, plus an opt-in span plugin that records where every node sits in the source text.
 *
 * @remarks
 * - Syntax is parsed by [`jsep`](https://github.com/EricSmekens/jsep), an AST-only
 *   expression parser that performs no evaluation and generates no code.
 * - This module owns all of jsep's configuration (Okta's word operators and its
 *   backslash-literal strings) so that the evaluator, the explainer and the rule builder
 *   read one grammar.
 * - `shared/ruleEvaluator` parses through {@link parseOktaExpression} behind its bounded
 *   memo; the builder parses through {@link parseRuleSource}, which is never memoised and
 *   stamps spans.
 * - jsep is pinned exactly (1.4.0). The span plugin leans on that version's hook order:
 *   `gobble-token` runs after the leading whitespace skip and before the numeric path,
 *   `after-token` runs for every other token, and binary, ternary and compound nodes are
 *   built with no token hook at all. A guard test fails when the installed version moves.
 * - Rule expressions come from the Okta API (or the reader's keyboard) and are untrusted:
 *   nothing here logs expression text, and both entry points share the
 *   {@link MAX_EXPRESSION_LENGTH} cap.
 *
 * @see docs/rule-expression.md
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
 * Every letter-case spelling of a word: `and` → `and`, `anD`, … `AND`. SpEL's
 * tokenizer reads its word operators and literals case-insensitively
 * (`equalsIgnoreCase` for `and`/`or`/`true`/`false`/`null`; the upper-cased
 * `{EQ, NE, GT, GE, LT, LE, NOT, …}` table), and Okta EL is SpEL.
 */
function spellingsOf(word: string): string[] {
  let spellings = [''];
  for (const char of word) {
    spellings = spellings.flatMap((head) =>
      char.toLowerCase() === char.toUpperCase()
        ? [head + char]
        : [head + char.toLowerCase(), head + char.toUpperCase()],
    );
  }
  return spellings;
}

/**
 * SpEL's word operators, every spelling of each mapped to the symbol it means:
 * `and` → `&&`, `or` → `||`, `not` → `!`, `eq` → `==`, `ne` → `!=`, `gt` → `>`,
 * `ge` → `>=`, `lt` → `<`, `le` → `<=`. The evaluator and the projection read a
 * word operator through this table, so a spelling never decides a meaning.
 */
export const WORD_OPERATOR_SYMBOL: ReadonlyMap<string, string> = new Map(
  (
    [
      ['and', '&&'],
      ['or', '||'],
      ['not', '!'],
      ['eq', '=='],
      ['ne', '!='],
      ['gt', '>'],
      ['ge', '>='],
      ['lt', '<'],
      ['le', '<='],
    ] as const
  ).flatMap(([word, symbol]) => spellingsOf(word).map((spelling) => [spelling, symbol] as const)),
);

/**
 * The symbol an operator means: its own text for a symbol, the
 * {@link WORD_OPERATOR_SYMBOL} entry for a word.
 *
 * @param operator - An operator as it appears in a parsed node.
 * @returns The symbol.
 */
export function operatorSymbol(operator: string): string {
  return WORD_OPERATOR_SYMBOL.get(operator) ?? operator;
}

// Register the binary word operators at their symbol's jsep precedence (`||` 1,
// `&&` 2, `==` 6, `<` 7). jsep's own boundary check keeps `user.andy` an
// attribute rather than an `and` operator.
for (const [word, symbol] of WORD_OPERATOR_SYMBOL) {
  if (symbol === '!') continue;
  jsep.addBinaryOp(word, jsep.binary_ops[symbol]);
}

/**
 * The word forms of unary negation, every spelling. jsep's own boundary check
 * keeps `user.notes` an attribute rather than a `not` applied to `es`.
 */
export const WORD_UNARY_OPERATORS: readonly string[] = spellingsOf('not');

for (const operator of WORD_UNARY_OPERATORS) {
  jsep.addUnaryOp(operator);
}

// SpEL's literals are case-insensitive too: `TRUE`, `Null`, `fAlse`.
for (const [word, value] of [
  ['true', true],
  ['false', false],
  ['null', null],
] as const) {
  for (const spelling of spellingsOf(word)) jsep.addLiteral(spelling, value);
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
 * in the source text. Every node in the tree carries these, children included;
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
/** A map entry's `:`, and the second character of the Elvis operator `?:`. */
const COLON_CODE = 58;

/** Whether a character code is one of the four characters jsep skips as whitespace. */
function isJsepSpace(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13;
}

/** Whether a character code is an ASCII digit: jsep's numeric-literal test. */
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
 * stamp, so digits and a leading `.` are gobbled here, through jsep's own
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
 * The one escape is SpEL's, which Okta EL is built on: the quote doubled
 * (`'it''s'` is `it's`, `"say ""hi"""` is `say "hi"`). SpEL's reference: "use two
 * adjacent single quotation mark characters"; its tokenizer's
 * `lexQuotedStringLiteral` does the same for `"`. Property access after a
 * literal keeps jsep's own handling.
 */
jsep.hooks.add('gobble-token', function gobbleOktaString(env) {
  const quote = this.char;
  if (quote !== '"' && quote !== "'") return;
  const start = this.index;
  let value = '';
  let at = start + 1;
  for (;;) {
    const next = this.expr.indexOf(quote, at);
    if (next === -1) this.throwError('Unclosed quote');
    value += this.expr.slice(at, next);
    if (this.expr[next + 1] !== quote) {
      at = next + 1;
      break;
    }
    value += quote;
    at = next + 2;
  }
  this.index = at;
  const literal: jsep.Literal = {
    type: 'Literal',
    value,
    raw: this.expr.slice(start, at),
  };
  env.node = this.gobbleTokenProperty(literal);
});

/**
 * A list literal as Okta writes it (`{1, 2, 3}`, `{}`), and the field that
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

/** The node type of an inline map (`{key: value, …}`). */
export const MAP_EXPRESSION = 'MapExpression';

/**
 * SpEL's inline map, `{key: value, …}`: the shape Identity Engine EL's
 * `user.isMemberOf({'group.profile.name': 'Sales', 'operator': 'EXACT'})`
 * criteria take. Keys and values are parallel arrays, so every generic walk
 * over child nodes (span shifting, the evaluator's decline) sees them.
 *
 * Per the SpEL reference, quoting a key is optional "unless the key contains a
 * period", so a key is a string literal or a bare identifier; anything else is
 * a syntax error. `{:}` is the empty map.
 */
export interface MapExpression extends jsep.Expression {
  readonly type: typeof MAP_EXPRESSION;
  /** Each entry's key: a string `Literal` or an `Identifier`. */
  readonly keys: readonly jsep.Expression[];
  /** Each entry's value, at the same index as its key. */
  readonly values: readonly jsep.Expression[];
}

/**
 * Whether a node is a {@link MapExpression}.
 *
 * @param node - Any parsed node.
 * @returns Whether it is `{key: value, …}`.
 */
export function isMapExpression(node: jsep.Expression): node is MapExpression {
  return node.type === MAP_EXPRESSION;
}

/** Whether a gobbled node may stand as a map key: a string literal or an identifier. */
function isMapKey(node: jsep.Expression): boolean {
  if (node.type === 'Identifier') return true;
  return node.type === 'Literal' && typeof (node as jsep.Literal).value === 'string';
}

/**
 * Okta's brace literal: `{a, b, …}` and `{}` become an `ArrayExpression`
 * marked `brace: true`; `{k: v, …}` and `{:}` become a {@link MapExpression}.
 * Runs for both entry points, like the string hook, so the evaluator and the
 * builder read one grammar.
 *
 * The first entry decides which: a `:` after it makes the whole literal a map,
 * as in SpEL. Elements are full expressions separated by single commas; a hole
 * (`{1,,2}`), a trailing comma (`{1,}`), a missing close (`{1,`), a stray
 * closer (`{]`), or mixing list items and map entries is a syntax error. This is the
 * strict reading, since neither Okta nor SpEL documents a looser one. A
 * property chain after the literal (`{1, 2}[0]`, `{1, 2}.contains(x)`) keeps
 * jsep's own handling.
 */
jsep.hooks.add('gobble-token', function gobbleBraceList(env) {
  if (this.code !== OPEN_BRACE_CODE) return;
  // Read through a function: the guard above would otherwise narrow `code` for good.
  const at = (): number => this.code;
  this.index++;
  this.gobbleSpaces();
  if (at() === COLON_CODE) {
    this.index++;
    this.gobbleSpaces();
    if (at() !== CLOSE_BRACE_CODE) this.throwError('Expected }');
    this.index++;
    const empty: MapExpression = { type: MAP_EXPRESSION, keys: [], values: [] };
    env.node = this.gobbleTokenProperty(empty);
    return;
  }
  const elements: jsep.Expression[] = [];
  const keys: jsep.Expression[] = [];
  let isMap: boolean | undefined;
  if (at() === CLOSE_BRACE_CODE) {
    this.index++;
  } else {
    for (;;) {
      const element: jsep.Expression | false = this.gobbleExpression();
      if (!element) this.throwError('Expected expression');
      this.gobbleSpaces();
      const entry = at() === COLON_CODE;
      isMap ??= entry;
      if (entry !== isMap) this.throwError('Cannot mix list items and map entries');
      if (entry) {
        if (!isMapKey(element)) this.throwError('Expected a map key');
        this.index++;
        const value: jsep.Expression | false = this.gobbleExpression();
        if (!value) this.throwError('Expected expression');
        keys.push(element);
        elements.push(value);
        this.gobbleSpaces();
      } else {
        elements.push(element);
      }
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
  if (isMap) {
    const map: MapExpression = { type: MAP_EXPRESSION, keys, values: elements };
    env.node = this.gobbleTokenProperty(map);
    return;
  }
  const list: BraceList = { type: 'ArrayExpression', elements, brace: true };
  env.node = this.gobbleTokenProperty(list);
});

/** The node type of a SpEL collection operation (`list.![x]`, `list.?[x]`). */
export const COLLECTION_EXPRESSION = 'CollectionExpression';

/**
 * SpEL's collection operations on a list: projection `.![…]`, selection
 * `.?[…]`, first `.^[…]` and last `.$[…]`. Okta's Identity Engine reference
 * documents projection on `user.getGroups(…)` (`.![profile.name]`).
 *
 * The bracketed expression is SpEL's own sub-language (`#this`, a member read
 * relative to each element), which no reader here models, so it is kept as
 * written in {@link CollectionExpression.selection} and never parsed. The
 * operation is one node the projection keeps as written, and the rest of the
 * expression still reads.
 */
export interface CollectionExpression extends jsep.Expression {
  readonly type: typeof COLLECTION_EXPRESSION;
  /** `!` projection, `?` selection, `^` first, `$` last. */
  readonly operator: '!' | '?' | '^' | '$';
  /** The list operated on. */
  readonly object: jsep.Expression;
  /** The bracketed expression, as written. **Untrusted.** */
  readonly selection: string;
  /** Offset of the operation's `.` in the parsed text, for spans. Non-enumerable. */
  readonly opIndex: number;
}

/**
 * Whether a node is a {@link CollectionExpression}.
 *
 * @param node - Any parsed node.
 * @returns Whether it is a collection operation.
 */
export function isCollectionExpression(node: jsep.Expression): node is CollectionExpression {
  return node.type === COLLECTION_EXPRESSION;
}

/** The characters after `.` that open a collection operation, with `[`. */
const COLLECTION_OPERATORS: ReadonlySet<string> = new Set(['!', '?', '^', '$']);

/**
 * The offset of the `]` closing the `[` at `open`, skipping quoted strings
 * (whose doubled quotes simply re-open them) and nested brackets; `-1` when
 * none closes it.
 */
function closingBracket(text: string, open: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = open; i < text.length; i++) {
    const char = text[i];
    if (quote) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === '[') depth++;
    else if (char === ']' && --depth === 0) return i;
  }
  return -1;
}

/** jsep's parser class, whose prototype the member-chain override below replaces. */
const JSEP_PROTOTYPE = (jsep as unknown as { Jsep: { prototype: jsep.HookScope } }).Jsep.prototype;

/** jsep 1.4.0's own character codes for the member chain. */
const CHAIN_PERIOD = 46;
const CHAIN_OPEN_BRACKET = 91;
const CHAIN_CLOSE_BRACKET = 93;
const CHAIN_OPEN_PAREN = 40;
const CHAIN_CLOSE_PAREN = 41;
const CHAIN_QUESTION = 63;

/**
 * jsep 1.4.0's `gobbleTokenProperty` (the member, index and call chain after a
 * token), copied verbatim but for one branch: `.!`, `.?`, `.^` or `.$` followed
 * by `[` is a {@link CollectionExpression}. jsep offers no hook inside the chain,
 * and reads the character after `.` as an identifier, so without this a
 * projection made the whole expression unparseable. jsep is pinned to 1.4.0
 * in `package.json`; a bump must re-copy this.
 */
JSEP_PROTOTYPE.gobbleTokenProperty = function gobbleTokenPropertyWithCollections(
  this: jsep.HookScope,
  start: jsep.Expression,
): jsep.Expression {
  let node: jsep.Expression = start;
  this.gobbleSpaces();
  let ch = this.code;
  while (
    ch === CHAIN_PERIOD ||
    ch === CHAIN_OPEN_BRACKET ||
    ch === CHAIN_OPEN_PAREN ||
    ch === CHAIN_QUESTION
  ) {
    if (ch === CHAIN_PERIOD) {
      const operator = this.expr.charAt(this.index + 1);
      if (COLLECTION_OPERATORS.has(operator) && this.expr.charAt(this.index + 2) === '[') {
        const close = closingBracket(this.expr, this.index + 2);
        if (close === -1) this.throwError('Unclosed [');
        const collection = {
          type: COLLECTION_EXPRESSION,
          operator: operator as CollectionExpression['operator'],
          object: node,
          selection: this.expr.slice(this.index + 3, close),
        } as CollectionExpression;
        // A parse-local offset, not part of the node's meaning: hidden from
        // every walk over a node's entries (span shifting, comparisons).
        Object.defineProperty(collection, 'opIndex', { value: this.index, enumerable: false });
        node = collection;
        this.index = close + 1;
        this.gobbleSpaces();
        ch = this.code;
        continue;
      }
    }
    let optional = false;
    if (ch === CHAIN_QUESTION) {
      if (this.expr.charCodeAt(this.index + 1) !== CHAIN_PERIOD) break;
      optional = true;
      this.index += 2;
      this.gobbleSpaces();
      ch = this.code;
    }
    this.index++;
    if (ch === CHAIN_OPEN_BRACKET) {
      const property = this.gobbleExpression();
      if (!property) this.throwError('Unexpected "' + this.char + '"');
      node = { type: 'MemberExpression', computed: true, object: node, property };
      this.gobbleSpaces();
      if (this.code !== CHAIN_CLOSE_BRACKET) this.throwError('Unclosed [');
      this.index++;
    } else if (ch === CHAIN_OPEN_PAREN) {
      node = {
        type: 'CallExpression',
        arguments: this.gobbleArguments(CHAIN_CLOSE_PAREN) as unknown as jsep.Expression[],
        callee: node,
      };
    } else if (ch === CHAIN_PERIOD || optional) {
      if (optional) this.index--;
      this.gobbleSpaces();
      node = {
        type: 'MemberExpression',
        computed: false,
        object: node,
        property: this.gobbleIdentifier() as jsep.Expression,
      };
    }
    if (optional) (node as { optional?: boolean }).optional = true;
    this.gobbleSpaces();
    ch = this.code;
  }
  return node;
};

/** The node type of an Elvis expression (`value ?: fallback`). */
export const ELVIS_EXPRESSION = 'ElvisExpression';

/**
 * Okta's Elvis operator, `value ?: fallback`: Okta documents it as "a default
 * value if an expression evaluates to null or an empty string".
 *
 * jsep has no such node, so the parse produces this one. The shape follows
 * SpEL's grammar, which Okta EL is based on: the left side is everything
 * before the `?:` (an `||` chain at most; a ternary or another Elvis on the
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

/** Character code the Elvis hook reads, with {@link COLON_CODE}. */
const QUESTION_CODE = 63;

/**
 * The Elvis operator, as an `after-expression` hook placed ahead of jsep's
 * ternary hook, which would otherwise read `a ?: b` as a ternary missing its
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
 * here; `shared/ruleEvaluator` does both, and caps the length, in front of it.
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
    case COLLECTION_EXPRESSION: {
      const collection = node as CollectionExpression;
      const [start] = spanOf(collection);
      deriveHead(collection.object, start, endBefore(text, collection.opIndex), text);
      return;
    }
    case MAP_EXPRESSION: {
      const { keys, values } = node as MapExpression;
      for (const child of [...keys, ...values]) deriveSpans(child, text);
      return;
    }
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

/** Why {@link parseRuleSource} produced no tree: a subset of the evaluator's reason codes. */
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
