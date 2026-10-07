/**
 * Tests for Build's drafted expression: it parses back to exactly its
 * predicate, a value needing an escape is never drafted, and only a single
 * attribute-equals-string comparison is read as one.
 */
import { describe, expect, it } from 'vitest';
import { deptEng } from '../../test/factories/ask';
import { draftExpression, equalityOf } from './ruleDraft';

describe('draftExpression', () => {
  it('drafts an equality that parses back to its own predicate', () => {
    const expression = draftExpression(deptEng);
    expect(expression).toBe('user.department=="Engineering"');
    expect(equalityOf(expression as string)).toEqual(deptEng);
  });

  it('quotes a value the way Okta documents, and reads it back to the same predicate', () => {
    const cases: Array<[string, string]> = [
      ['R&D "core"', `user.department=='R&D "core"'`],
      ["O'Brien", `user.department=="O'Brien"`],
      ['CORP\\eng', 'user.department=="CORP\\eng"'],
      ['ends\\', 'user.department=="ends\\"'],
    ];
    for (const [value, expected] of cases) {
      const expression = draftExpression({ ...deptEng, value });
      expect(expression).toBe(expected);
      expect(equalityOf(expression as string)).toEqual({ ...deptEng, value });
    }
  });

  it('drafts a value holding both quotes with SpEL’s doubled quote', () => {
    expect(draftExpression({ ...deptEng, value: `O'Brien "core"` })).toBe(
      `user.department=="O'Brien ""core"""`,
    );
  });

  it('drafts nothing for a predicate no reader could have entered', () => {
    expect(draftExpression({ ...deptEng, attr: 'department) || (true' })).toBeNull();
  });
});

describe('equalityOf', () => {
  it('reads one attribute-equals-string comparison, either way round', () => {
    expect(equalityOf('user.department == "Engineering"')).toEqual(deptEng);
    expect(equalityOf('"Engineering" eq user.department')).toEqual(deptEng);
  });

  it('reads nothing else as one', () => {
    for (const expression of [
      'user.department == "Engineering" && user.title == "Lead"',
      'user.department != "Engineering"',
      'String.toUpperCase(user.department) == "ENGINEERING"',
      'user.profile["department"] == "Engineering"',
      'user.department == 5',
      'not valid ((',
    ]) {
      expect(equalityOf(expression)).toBeNull();
    }
  });
});
