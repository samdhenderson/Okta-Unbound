/**
 * Tests for the sentence editor's words: no string hedges (mirroring
 * `expressionCopy.test`), every refusal is a complete "Not applied" sentence,
 * every status code has a sentence, and an item step counts from 1.
 */
import { describe, expect, it } from 'vitest';
import type {
  SentenceEditResult,
  StatusMessage,
} from '../../../../../shared/rules/builder/sentence/editKit';
import type { RowSummary } from '../../../../../shared/rules/builder/sentence/summary';
import * as copy from './sentenceCopy';

/** Words and marks that qualify a claim instead of stating or withholding it (`docs/claims.md`). */
const HEDGE =
  /\b(probably|likely|unlikely|approximately|approx|roughly|around|about|maybe|perhaps|possibly|might|may|estimated?|seems?|appears?)\b|~|\?/i;

/** Every string the module exports, with where it came from. */
function exportedStrings(): { where: string; text: string }[] {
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

const ROW: RowSummary = {
  kind: 'condition',
  subject: { kind: 'attribute', source: 'user', attribute: 'department' },
  operator: 'is',
  right: { kind: 'literal', value: 'Sales' },
};
const OTHER: RowSummary = { kind: 'group', mode: 'any', count: 2 };

/** One status of every code; the record type makes a missing code a compile error. */
const STATUSES: Record<StatusMessage['code'], StatusMessage> = {
  unchanged: { code: 'unchanged' },
  'operator-changed': { code: 'operator-changed', row: ROW, from: 'is', to: 'contains' },
  'mode-changed': { code: 'mode-changed', from: 'all', to: 'none' },
  grouped: { code: 'grouped', first: ROW, second: OTHER, mode: 'any' },
  ungrouped: { code: 'ungrouped', mode: 'any', count: 2 },
  added: { code: 'added' },
  duplicated: { code: 'duplicated', row: ROW },
  deleted: { code: 'deleted', row: ROW },
  moved: { code: 'moved', row: ROW },
  'moved-up': { code: 'moved-up', row: ROW },
  'moved-down': { code: 'moved-down', row: ROW },
  'moved-into': { code: 'moved-into', row: ROW, mode: 'any', side: 'above' },
  'moved-out': { code: 'moved-out', row: ROW, mode: 'any' },
  'ignore-case-on': { code: 'ignore-case-on', subject: ROW.subject },
  'ignore-case-off': { code: 'ignore-case-off', subject: ROW.subject },
  'step-added': { code: 'step-added', step: 'size', reset: 'is' },
  'step-removed': { code: 'step-removed', step: 'lowerCase' },
  'step-moved': { code: 'step-moved', step: 'lowerCase' },
  'step-arg-set': { code: 'step-arg-set', step: 'partAfter' },
  'value-changed': { code: 'value-changed' },
  'group-id-added': { code: 'group-id-added', count: 2 },
  'group-id-removed': { code: 'group-id-removed', count: 1 },
  'membership-added': { code: 'membership-added', count: 1 },
  negated: { code: 'negated', row: ROW, on: true },
  'part-added': { code: 'part-added', count: 3 },
  'part-removed': { code: 'part-removed', count: 1 },
  'item-added': { code: 'item-added', count: 2 },
  'item-removed': { code: 'item-removed', count: 1 },
  'fallback-removed': { code: 'fallback-removed' },
  'membership-kind-changed': { code: 'membership-kind-changed', by: 'nameStartsWith' },
};

describe('sentenceCopy', () => {
  it('never hedges, in any string it exports or any status it words', () => {
    const statuses = Object.values(STATUSES).map((message) => ({
      where: message.code,
      text: copy.statusText(message),
    }));
    expect([...exportedStrings(), ...statuses].filter(({ text }) => HEDGE.test(text))).toEqual([]);
  });

  it('gives every refusal a complete sentence saying the intent was not applied', () => {
    for (const [code, text] of Object.entries(copy.SENTENCE_REFUSAL_TEXT)) {
      expect(text, code).toMatch(/^Not applied: .+\.$/);
    }
  });

  it('words a lens refusal, a tree refusal and a printer refusal', () => {
    const refused = (result: Extract<SentenceEditResult, { ok: false }>) =>
      copy.refusalText(result);
    expect(refused({ ok: false, reason: 'ungroup-none' })).toBe(
      copy.SENTENCE_REFUSAL_TEXT['ungroup-none'],
    );
    expect(refused({ ok: false, reason: 'into-itself' })).toBe(
      'Not applied: a group cannot be moved inside itself.',
    );
    expect(refused({ ok: false, reason: 'unprintable', print: 'no-round-trip' })).toMatch(
      /^Not applied: /,
    );
  });

  it('words every status as a sentence, naming the row it moved', () => {
    for (const message of Object.values(STATUSES)) {
      expect(copy.statusText(message), message.code).toMatch(/^[A-Z“].+\.$/);
    }
    expect(copy.statusText(STATUSES['moved-into'])).toBe(
      'Moved “department is “Sales”” into the any of group above.',
    );
    expect(copy.statusText(STATUSES['step-added'])).toBe(
      'Added the step “number of items”. The condition now reads “is”: its operator did not fit the new value.',
    );
  });

  it('counts an item step’s position from 1, as the admin reads it', () => {
    expect(copy.itemLabel(0)).toBe('first item');
    expect(copy.itemLabel(1)).toBe('second item');
    expect(copy.itemLabel(6)).toBe('item 7');
    expect(copy.itemLabel(undefined)).toBe('item');
    expect(copy.itemLabel(-1)).toBe('item');
  });

  it('quotes a part step’s text', () => {
    const at = { kind: 'literal', path: [0, 1], t: 'text', value: '@' } as const;
    expect(
      copy.stepLabel({ path: [0], id: 'partAfter', fn: 'String.substringAfter', args: [at] }),
    ).toBe('part after “@”');
    expect(copy.stepLabel({ path: [0], id: 'lowerCase', fn: 'String.toLowerCase', args: [] })).toBe(
      'lower case',
    );
  });

  it('words a membership row by ids and by name', () => {
    expect(
      copy.rowText({ kind: 'membership', by: 'ids', negated: false, count: 3, first: '00gFAKE' }),
    ).toBe('member of any of 3 groups');
    expect(
      copy.rowText({ kind: 'membership', by: 'name', negated: true, count: 1, first: 'Sales' }),
    ).toBe('not a member of the group named “Sales”');
  });

  it('words an undo and a redo, naming the edit when one was recorded', () => {
    expect(copy.undoText('undo', STATUSES.added)).toBe(`Undid: ${copy.statusText(STATUSES.added)}`);
    expect(copy.undoText('redo', STATUSES.added)).toBe(`Redid: ${copy.statusText(STATUSES.added)}`);
    expect(copy.undoText('undo')).toBe('Undid the last edit');
    expect(copy.undoText('redo')).toBe('Redid the last edit');
  });
});
