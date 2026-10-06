/** The sentence editor's shared model: the unset note a row carries. */
import { describe, expect, it } from 'vitest';
import { createDoc } from '../../../../../shared/rules/builder/document';
import { projectTree } from '../../../../../shared/rules/builder/tree/project';
import type { TreeNode } from '../../../../../shared/rules/builder/tree/types';
import { unsetNoteOf } from './expressionModel';

/** The block a one-clause expression projects to: the implicit root group's only child. */
function blockOf(source: string): TreeNode {
  const root = projectTree(createDoc(source), 'groupRule');
  if (root.kind !== 'group' || root.children.length !== 1) {
    throw new Error(`not a one-block expression: ${source}`);
  }
  return root.children[0];
}

describe('unsetNoteOf', () => {
  it.each([
    ['user.isContractor != true', 'matches-unset'],
    ['user.isContractor != false', 'matches-unset'],
    ['user.isContractor == false', 'misses-unset'],
    ['!user.isContractor', 'unset-unverified'],
    ['user.isContractor == true', undefined],
    ['user.isContractor', undefined],
    ['user.department != "Sales"', undefined],
  ])('%s carries %s', (source, code) => {
    expect(unsetNoteOf(blockOf(source))).toBe(code);
  });
});
