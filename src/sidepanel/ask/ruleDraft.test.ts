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

  it('drafts nothing for a value that would need an escape', () => {
    for (const value of ['R&D "core"', "O'Brien", 'a\\b']) {
      expect(draftExpression({ ...deptEng, value })).toBeNull();
    }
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
