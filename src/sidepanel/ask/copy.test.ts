/**
 * Tests for how a question reads on a card or chip: an open slot is `…`, and a
 * scoped question names what its picker is narrowed to.
 */
import { describe, expect, it } from 'vitest';
import { askText } from './copy';
import { prefill } from './then';
import { joe, salesforce } from '../../test/factories/ask';

describe('askText', () => {
  it('reads a slotted question as its sentence, with … where the reader chooses', () => {
    expect(askText(prefill('compare', { u1: joe }))).toBe('Compare Joe Park with …');
  });

  it('names the user a scoped Find reads its value from', () => {
    expect(askText(prefill('find', {}, { kind: 'predicate-from-user', user: joe }))).toBe(
      'Find users who share Joe Park’s…',
    );
  });

  it('names the app a scoped Compose picks its group from', () => {
    expect(askText(prefill('compose', {}, { kind: 'groups-granting-app', app: salesforce }))).toBe(
      'What’s inside a group that grants Salesforce?',
    );
  });
});
