/**
 * Tests for a folded group's summary (mode, count, the first two rows, how
 * many more) and the row and value summaries it and the status line carry.
 */
import { describe, expect, it } from 'vitest';
import { rootOf, rowOf } from '../../../../test/factories/sentence';
import { foldSummary } from './fold';
import { summarizeRow } from './summary';

describe('foldSummary', () => {
  it('gives the mode, the count, the first two rows and how many more', () => {
    const group = rowOf(
      'user.a == "x" && (user.title == "VP" || user.department == "Sales" || user.n > 3)',
      [1],
    );
    if (group.kind !== 'group') throw new Error(group.kind);
    expect(foldSummary(group)).toEqual({
      mode: 'any',
      count: 3,
      previews: [
        {
          kind: 'condition',
          operator: 'is',
          subject: { kind: 'attribute', source: 'user', attribute: 'title' },
          right: { kind: 'literal', value: 'VP' },
        },
        {
          kind: 'condition',
          operator: 'is',
          subject: { kind: 'attribute', source: 'user', attribute: 'department' },
          right: { kind: 'literal', value: 'Sales' },
        },
      ],
      more: 1,
    });
  });

  it('counts no more when the previews cover every row, and reads a none group', () => {
    expect(foldSummary(rootOf('!(user.a == "x" || user.b == "y")'))).toMatchObject({
      mode: 'none',
      count: 2,
      more: 0,
    });
    expect(foldSummary(rootOf(''))).toEqual({ mode: 'all', count: 0, previews: [], more: 0 });
  });
});

describe('summarizeRow', () => {
  it('summarises a membership, a chain, a list right side and a nested group', () => {
    expect(
      summarizeRow(
        rowOf('!isMemberOfAnyGroup("00gFAKE00000000000A1", "00gFAKE00000000000A2")', [0]),
      ),
    ).toEqual({
      kind: 'membership',
      by: 'ids',
      negated: true,
      count: 2,
      first: '00gFAKE00000000000A1',
    });
    expect(summarizeRow(rowOf('String.toLowerCase(user.email) == "x"', [0]))).toMatchObject({
      subject: { kind: 'attribute', attribute: 'email', step: 'lowerCase' },
    });
    expect(summarizeRow(rowOf('Arrays.contains({"a", "b"}, user.a)', [0]))).toMatchObject({
      operator: 'oneOf',
      right: { kind: 'list', count: 2 },
    });
    expect(summarizeRow(rowOf('user.a == "x" && (user.b == "y" || user.c == "z")', [1]))).toEqual({
      kind: 'group',
      mode: 'any',
      count: 2,
    });
  });
});
