/** Tests for where focus belongs after an edit, read against the new text. */
import { describe, expect, it } from 'vitest';
import { createDoc } from '../../../../../shared/rules/builder/document';
import { projectTree } from '../../../../../shared/rules/builder/tree/project';
import { projectSentence } from '../../../../../shared/rules/builder/sentence/project';
import { childAt, firstRow, insertedRow, type NextReading } from './sentenceFocus';

function reading(source: string, patches: NextReading['patches'] = []): NextReading {
  const tree = projectTree(createDoc(source), 'groupRule');
  return { tree, sentence: projectSentence(tree, source, 'groupRule'), source, patches };
}

describe('firstRow', () => {
  const next = reading('user.a == "x" && user.b == "y"');

  it('takes the first candidate that names a row', () => {
    expect(firstRow([[5], [1], [0]])(next)).toEqual([1]);
  });

  it('falls back to the root when none does', () => {
    expect(firstRow([[7]])(next)).toEqual([]);
  });
});

describe('childAt', () => {
  const next = reading('user.a == "x" && user.b == "y"');

  it('finds the row at a position, or nothing', () => {
    expect(childAt([], 1)(next)).toEqual([1]);
    expect(childAt([], 9)(next)).toBeNull();
  });
});

describe('insertedRow', () => {
  it('finds the row whose text a patch inserted, wherever it landed', () => {
    // `user.c == "z"` moved from the end to the front.
    const source = 'user.c == "z" && user.a == "x" && user.b == "y"';
    const next = reading(source, [
      { start: 0, end: 0, text: 'user.c == "z" && ' },
      { start: 30, end: 47, text: '' },
    ]);
    expect(insertedRow('user.c == "z"')(next)).toEqual([0]);
  });

  it('is null when no patch carries the text', () => {
    const next = reading('user.a == "x"', [{ start: 0, end: 0, text: '' }]);
    expect(insertedRow('user.zzz')(next)).toBeNull();
  });
});
