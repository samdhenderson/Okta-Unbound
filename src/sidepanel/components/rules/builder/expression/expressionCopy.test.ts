import { describe, expect, it } from 'vitest';
import * as copy from './expressionCopy';
import { blockName } from '../sentence/blockName';
import { createDoc } from '../../../../../shared/rules/builder/document';
import { projectTree } from '../../../../../shared/rules/builder/tree/project';

/** Words and marks that qualify a claim instead of stating or withholding it (`docs/claims.md`). */
const HEDGE =
  /\b(probably|likely|unlikely|approximately|approx|roughly|around|about|maybe|perhaps|possibly|might|may|estimated?|seems?|appears?)\b|~|\?/i;

/** Every string the module exports, with where it came from. */
function allStrings(): { where: string; text: string }[] {
  const found: { where: string; text: string }[] = [];
  for (const [name, value] of Object.entries(copy)) {
    if (typeof value === 'string') found.push({ where: name, text: value });
    else if (value && typeof value === 'object') {
      for (const [key, text] of Object.entries(value)) {
        if (typeof text === 'string') found.push({ where: `${name}.${key}`, text });
      }
    }
  }
  return found;
}

describe('expressionCopy', () => {
  it('never hedges, in any string it exports', () => {
    const hedged = allStrings().filter(({ text }) => HEDGE.test(text));
    expect(hedged).toEqual([]);
  });

  it('gives every refusal a complete sentence saying the edit was not applied', () => {
    for (const [code, text] of Object.entries(copy.EXPRESSION_REFUSAL_TEXT)) {
      expect(text, code).toMatch(/^Not applied: .+\.$/);
    }
  });

  it('gives every island reason a complete sentence', () => {
    const reasons = Object.entries(copy.ISLAND_REASON_TEXT);
    expect(reasons).toHaveLength(11);
    for (const [reason, text] of reasons) expect(text, reason).toMatch(/^[A-Z].+\.$/);
  });
});

describe('blockName', () => {
  const nameOf = (source: string): string => {
    const tree = projectTree(createDoc(source), 'groupRule');
    const child = tree.kind === 'group' ? tree.children[0] : tree;
    return blockName(child, source);
  };

  it('names a block by its kind and its own text', () => {
    expect(nameOf('user.department == "Sales"')).toBe('Condition: user.department == "Sales"');
    expect(nameOf('isMemberOfGroup("00gFAKE1")')).toBe(
      'Group membership: isMemberOfGroup("00gFAKE1")',
    );
    expect(nameOf('!(user.a == "1")')).toBe('NOT Condition: user.a == "1"');
  });

  it('cuts a long block’s text to a readable length', () => {
    const long = `user.department == "${'x'.repeat(300)}"`;
    expect(Array.from(nameOf(long)).length).toBeLessThanOrEqual(
      'Condition: '.length + copy.BLOCK_NAME_MAX_CHARS + 1,
    );
  });
});
