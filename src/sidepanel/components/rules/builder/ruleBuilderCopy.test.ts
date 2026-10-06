import { describe, it, expect } from 'vitest';
import { parseRuleSource } from '../../../../shared/rules/ruleParser';
import { parseProblem, sourceLocation } from './ruleBuilderCopy';

describe('sourceLocation', () => {
  it('counts lines and characters from 1', () => {
    expect(sourceLocation('ab\ncd', 4)).toEqual({ line: 2, column: 2 });
    expect(sourceLocation('ab', 99)).toEqual({ line: 1, column: 3 });
  });
});

describe('parseProblem', () => {
  const problem = (text: string, surface?: 'groupRule' | 'mapping') =>
    parseProblem(parseRuleSource(text), text, surface);

  it.each([
    ['user.a == "x', 'A quote opens here and never closes. Line 1, character 11.'],
    ['(user.a == 1', 'A “(” opens and never closes. Line 1, character 13.'],
    ['f(user.a', 'A function call opens with “(” and never closes. Line 1, character 9.'],
    ['{1, 2', 'A list opens with “{” and never closes. Line 1, character 6.'],
    ['[1, 2', 'A “[” opens and never closes. Line 1, character 6.'],
    ['user.a # 1', '“#” is not part of an expression. Line 1, character 8.'],
    [
      'user.a == 1 &&',
      'The expression ends early. An operator or separator has nothing after it. Line 1, character 15.',
    ],
    ['user.a == 1 ? 2', 'A “?” needs a “:” and a value after it. Line 1, character 16.'],
  ])('says %s plainly, with its position', (text, sentence) => {
    expect(problem(text)).toBe(sentence);
  });

  it('counts the line from the start of the failing line', () => {
    expect(problem('user.a == 1\n  && user.b == "x')).toBe(
      'A quote opens here and never closes. Line 2, character 16.',
    );
  });

  it('names what a mapping needs after its condition', () => {
    expect(problem('user.a == 1 ? 2', 'mapping')).toBe(
      'A mapping needs “? value : otherwise value” after the condition. Line 1, character 16.',
    );
  });

  it('says nothing for text that parses or is empty', () => {
    expect(problem('user.a == 1')).toBeNull();
    expect(problem('  ')).toBeNull();
  });

  it('states the cap for text over it, with no position', () => {
    expect(problem('a'.repeat(5000))).toMatch(
      /^This panel reads conditions up to 4,096 characters/,
    );
  });
});
