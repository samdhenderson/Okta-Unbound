/**
 * Unit tests for a slot picker's suggestions: page, then pins, then recents —
 * each entity once, only of the slot's kind, and never one already in the
 * sentence.
 */
import { describe, it, expect } from 'vitest';
import { suggestionsFor } from './suggest';
import { engineering, joe, jon, salesforce } from '../../test/factories/ask';

const rule = { kind: 'rule', id: '0prFAKE0000000000001', name: 'Eng — All ICs' };

describe('suggestionsFor', () => {
  it('orders page, pins, recents, and lists each entity under its first source', () => {
    const out = suggestionsFor('user', { page: joe, pinned: [jon, joe], recent: [joe, jon] });
    expect(out).toEqual([
      { ref: joe, source: 'page' },
      { ref: jon, source: 'pin' },
    ]);
  });

  it('offers only the slot’s kind', () => {
    const out = suggestionsFor('app', {
      page: engineering,
      pinned: [rule, salesforce, joe],
      recent: [],
    });
    expect(out).toEqual([{ ref: salesforce, source: 'pin' }]);
  });

  it('never offers an entity already in another slot', () => {
    const out = suggestionsFor('user', { page: joe, pinned: [], recent: [jon] }, [joe]);
    expect(out).toEqual([{ ref: jon, source: 'recent' }]);
  });
});
