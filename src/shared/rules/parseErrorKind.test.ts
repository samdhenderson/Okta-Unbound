import { describe, it, expect } from 'vitest';
import { classifyParseError, type ParseErrorKind } from './parseErrorKind';
import { parseFailureDetail } from './ruleParser';

describe('parseFailureDetail', () => {
  const cases: ReadonlyArray<[string, string, ParseErrorKind, string | null, number]> = [
    ['an unclosed double quote', 'user.a == "x', 'unclosed-quote', null, 10],
    ['an unclosed single quote', "user.a == 'x", 'unclosed-quote', null, 10],
    ['an unclosed group paren', '(user.a == 1', 'unclosed-paren', null, 12],
    ['an unclosed call', 'f(user.a', 'unclosed-call', null, 8],
    ['an unclosed brace list', '{1, 2', 'unclosed-brace', null, 5],
    ['an unclosed brace list with trailing space', '{1, 2 ', 'unclosed-brace', null, 5],
    ['an unclosed bracket list', '[1, 2', 'unclosed-bracket', null, 5],
    ['an unknown character', 'user.a # 1', 'unknown-character', '#', 7],
    ['a lone equals sign', 'user.a = 1', 'unknown-character', '=', 7],
    ['an operator with nothing after it', 'user.a == 1 &&', 'ended-early', null, 14],
    ['a comparison with nothing after it', 'user.a ==', 'ended-early', null, 9],
    ['a stray closing paren', 'user.a == 1)', 'unexpected-token', ')', 11],
    ['a stray closing brace', 'user.a == 1 }', 'unexpected-token', '}', 12],
    ['a missing comma in a list', '{1 2}', 'unexpected-token', '2', 3],
    ['a ? with no :', 'user.a == 1 ? 2', 'missing-colon', null, 15],
  ];

  it.each(cases)('classifies %s', (_name, text, kind, token, index) => {
    expect(parseFailureDetail(text)).toEqual({ kind, token, index });
  });

  it('counts the offset in the untrimmed text', () => {
    expect(parseFailureDetail('  user.a == "x')).toEqual({
      kind: 'unclosed-quote',
      token: null,
      index: 12,
    });
  });

  it('has nothing to say about text that parses, is empty, or is over the cap', () => {
    expect(parseFailureDetail('user.a == 1')).toBeNull();
    expect(parseFailureDetail('   ')).toBeNull();
    expect(parseFailureDetail('a'.repeat(5000))).toBeNull();
  });
});

describe('classifyParseError', () => {
  it('falls back to unreadable for a message it does not know', () => {
    expect(classifyParseError('something new', 'abc', 1)).toEqual({
      kind: 'unreadable',
      token: null,
      index: 1,
    });
  });

  it('does not call a missing closer one when other text stands where it belongs', () => {
    expect(classifyParseError('Expected )', 'f(a b', 2).kind).toBe('unexpected-token');
  });
});
