/**
 * @module sidepanel/export/filter/parse
 * @description Read a stored filter expression back into builder rows — or say why not.
 *
 * Presets store the expression as text, exactly as it was sent. Opening one asks
 * this parser whether the text is a builder draft: one or more `attribute operator
 * value` clauses joined throughout by the same `and` or `or`, on attributes and
 * operators the export offers, with values in the shape their type requires.
 * Anything else — parentheses, `not`, mixed joins, an attribute or operator the
 * builder does not offer, a value of the wrong shape — is refused with a typed
 * {@link ParseRefusal}, and the caller opens the text in Advanced, sent exactly as
 * saved. Nothing is dropped and nothing is rewritten to fit.
 *
 * The parse is semantic, not textual: Okta's operators and joins are
 * case-insensitive, so `status EQ "ACTIVE"` reads as `status eq "ACTIVE"`.
 * A date reads back as a fixed `before` / `after` date, because a day count was
 * fixed to a date when it compiled.
 */
import type { FilterField, FilterOperator } from '../types';
import type { FilterCondition, FilterDraft, FilterJoin } from './compile';
import { fieldFor, isCalendarDate } from './compile';

/** Why stored text cannot be shown as rows. */
export type ParseRefusal =
  'syntax' | 'mixed-joins' | 'unknown-attribute' | 'unsupported-operator' | 'value-shape';

/** What the parser made of the text. */
export type ParseResult =
  { kind: 'rows'; draft: FilterDraft } | { kind: 'advanced'; reason: ParseRefusal };

/** One lexical token. */
type Token = { kind: 'word'; text: string } | { kind: 'string'; value: string } | { kind: 'other' };

/** An attribute path as the builder writes one. */
const PATH_PATTERN = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)*$/;

/** A JSON string literal, escapes included. */
const STRING_LITERAL = /^"(?:[^"\\]|\\.)*"/s;

/** Decode a JSON string literal, or `null` when JSON rejects it (raw control characters, bad escapes). */
function decodeLiteral(literal: string): string | null {
  try {
    const value: unknown = JSON.parse(literal);
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

/** The wire operators the builder can represent. */
const OPERATORS: readonly FilterOperator[] = ['eq', 'sw', 'co', 'lt', 'gt'];

/** UTC midnight instant, the only date shape the builder writes. */
const MIDNIGHT_INSTANT = /^(\d{4}-\d{2}-\d{2})T00:00:00\.000Z$/;

/** A plain decimal, the only number shape the builder writes. */
const NUMBER_PATTERN = /^-?(0|[1-9]\d*)(\.\d+)?$/;

/**
 * Split text into words and string literals. Returns `null` on an unterminated
 * or malformed string literal.
 */
function tokenize(text: string): Token[] | null {
  const tokens: Token[] = [];
  let rest = text;
  while (rest.length > 0) {
    const space = /^\s+/.exec(rest);
    if (space) {
      rest = rest.slice(space[0].length);
      continue;
    }
    if (rest.startsWith('"')) {
      const literal = STRING_LITERAL.exec(rest);
      const value = literal ? decodeLiteral(literal[0]) : null;
      if (!literal || value === null) return null;
      tokens.push({ kind: 'string', value });
      rest = rest.slice(literal[0].length);
      continue;
    }
    const word = /^[^\s"()]+/.exec(rest);
    if (!word) {
      // A parenthesis, or anything else the builder never writes.
      tokens.push({ kind: 'other' });
      rest = rest.slice(1);
      continue;
    }
    tokens.push({ kind: 'word', text: word[0] });
    rest = rest.slice(word[0].length);
  }
  return tokens;
}

/** Read one clause's value token into the builder's value string; `null` when its shape is wrong. */
function readValue(field: FilterField, op: FilterOperator, token: Token): string | null {
  switch (field.type) {
    case 'date': {
      if (token.kind !== 'string') return null;
      const match = MIDNIGHT_INSTANT.exec(token.value);
      return match && isCalendarDate(match[1]) ? match[1] : null;
    }
    case 'number':
      return token.kind === 'word' && NUMBER_PATTERN.test(token.text) ? token.text : null;
    case 'boolean':
      return token.kind === 'word' && (token.text === 'true' || token.text === 'false')
        ? token.text
        : null;
    case 'enum':
      if (token.kind !== 'string') return null;
      return field.values?.some((option) => option.value === token.value) ? token.value : null;
    case 'string':
      if (token.kind !== 'string') return null;
      // `co` under three characters is a 400 from Okta; the builder never writes it.
      return op === 'co' && token.value.length < 3 ? null : token.value;
  }
}

/**
 * Parse stored expression text against the fields an export offers.
 *
 * @param text - The stored expression. Empty or whitespace is an empty draft.
 * @param fields - The fields on offer (declared plus any custom attributes).
 * @returns Rows, or the reason the text opens in Advanced.
 */
export function parseExpression(text: string, fields: readonly FilterField[]): ParseResult {
  const tokens = tokenize(text);
  if (!tokens) return { kind: 'advanced', reason: 'syntax' };
  if (tokens.length === 0) return { kind: 'rows', draft: { join: 'and', conditions: [] } };

  const conditions: FilterCondition[] = [];
  let join: FilterJoin | null = null;
  let index = 0;
  while (index < tokens.length) {
    if (conditions.length > 0) {
      const joinToken = tokens[index];
      const word = joinToken.kind === 'word' ? joinToken.text.toLowerCase() : '';
      if (word !== 'and' && word !== 'or') return { kind: 'advanced', reason: 'syntax' };
      if (join !== null && join !== word) return { kind: 'advanced', reason: 'mixed-joins' };
      join = word;
      index += 1;
    }
    const [pathToken, opToken, valueToken] = tokens.slice(index, index + 3);
    if (!pathToken || !opToken || !valueToken) return { kind: 'advanced', reason: 'syntax' };
    if (pathToken.kind !== 'word' || opToken.kind !== 'word' || valueToken.kind === 'other') {
      return { kind: 'advanced', reason: 'syntax' };
    }
    // `not` is a logical operator, not an attribute: negation is outside the builder.
    if (!PATH_PATTERN.test(pathToken.text) || pathToken.text.toLowerCase() === 'not') {
      return { kind: 'advanced', reason: 'syntax' };
    }
    const op = opToken.text.toLowerCase() as FilterOperator;
    if (!OPERATORS.includes(op)) return { kind: 'advanced', reason: 'unsupported-operator' };

    const field = fieldFor(fields, pathToken.text);
    if (!field) return { kind: 'advanced', reason: 'unknown-attribute' };
    if (field.operators[op] === undefined) {
      return { kind: 'advanced', reason: 'unsupported-operator' };
    }
    const value = readValue(field, op, valueToken);
    if (value === null) return { kind: 'advanced', reason: 'value-shape' };

    conditions.push({ id: `c${conditions.length + 1}`, path: field.path, op, value });
    index += 3;
  }
  return { kind: 'rows', draft: { join: join ?? 'and', conditions } };
}
