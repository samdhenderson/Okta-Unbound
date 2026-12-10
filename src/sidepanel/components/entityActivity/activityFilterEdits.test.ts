/**
 * Tests for the pure filter edits: what a chip prints, what removing it leaves, how a saved
 * view is named, and that the refusal words follow the store's codes.
 */
import { describe, it, expect } from 'vitest';
import { NO_FILTERS, type ActivityFilters } from '../../activity/activityFilterModel';
import {
  SAVE_REFUSAL_WORD,
  chipsOf,
  makeLabelOf,
  removeChip,
  sameStored,
  viewNameOf,
  BUILT_IN_FILTERS,
  type LabelOf,
} from './activityFilterEdits';

const named: LabelOf = (key, value) =>
  key === 'actor' && value === '00uFAKEmarcus' ? 'Marcus Lee' : null;
const labelOf: LabelOf = (key, value) => makeLabelOf([])(key, value) ?? named(key, value);

const filters: ActivityFilters = {
  ...NO_FILTERS,
  actorIds: { include: ['00uFAKEmarcus', '00uFAKEnobodyknows'], exclude: [] },
  outcome: { include: ['refused'], exclude: [] },
  eventTypes: { include: [], exclude: ['user.session.start'] },
};

describe('chipsOf', () => {
  it('prints the pressed facet’s word, Not for an exclude, and a truncated mono id when no name was read', () => {
    const chips = chipsOf(filters, labelOf).map((c) => [c.prefix, c.text, c.mono, c.title]);
    expect(chips).toEqual([
      ['Actor', 'Marcus Lee', false, '00uFAKEmarcus'],
      ['Actor', '00uFAKEnob…', true, '00uFAKEnobodyknows'],
      ['Not', 'user.session.start', true, 'user.session.start'],
      ['Outcome', 'Refused', false, 'refused'],
    ]);
  });

  it('never makes a chip of the search', () => {
    expect(chipsOf({ ...NO_FILTERS, search: 'priya' }, labelOf)).toEqual([]);
  });

  it('shows one chip for a lens that implies a kind: the kind still applies', () => {
    const trouble: ActivityFilters = {
      ...NO_FILTERS,
      lens: 'sign-in-trouble',
      kinds: { include: ['signin'], exclude: [] },
    };
    expect(chipsOf(trouble, labelOf).map((c) => [c.prefix, c.text])).toEqual([
      [null, 'Sign-in trouble'],
    ]);
    // A kind the lens does not imply keeps its own chip, and so does an exclude.
    const more: ActivityFilters = {
      ...trouble,
      kinds: { include: ['policies', 'signin'], exclude: ['access'] },
    };
    expect(chipsOf(more, labelOf).map((c) => [c.prefix, c.text])).toEqual([
      [null, 'Sign-in trouble'],
      ['Kind', 'Policies'],
      ['Not', 'Assignments'],
    ]);
    // The same kind without the lens is a chip of its own.
    expect(chipsOf({ ...trouble, lens: null }, labelOf).map((c) => [c.prefix, c.text])).toEqual([
      ['Kind', 'Sign-ins'],
    ]);
    // Taking the lens off takes its kind with it; another kind stays.
    const [lensChip] = chipsOf(more, labelOf);
    expect(removeChip(more, lensChip.ref).kinds.include).toEqual(['policies']);
    expect(removeChip(trouble, lensChip.ref).kinds.include).toEqual([]);
  });

  it('removes only the chip’s own value', () => {
    const [first] = chipsOf(filters, labelOf);
    expect(removeChip(filters, first.ref).actorIds.include).toEqual(['00uFAKEnobodyknows']);
    const lensed: ActivityFilters = { ...filters, lens: 'admin-changes' };
    expect(removeChip(lensed, { type: 'lens' }).lens).toBeNull();
  });
});

describe('viewNameOf', () => {
  it('builds the name from the filters and the range', () => {
    const name = viewNameOf(
      {
        preset: '7d',
        filters: {
          lens: null,
          actorIds: { include: ['00uFAKEmarcus'], exclude: [] },
          outcome: { include: ['refused'], exclude: [] },
        },
      },
      labelOf,
    );
    expect(name.map((p) => p.text)).toEqual(['Marcus Lee', 'Refused', '7 days']);
  });
});

describe('sameStored', () => {
  it('matches a built-in only when nothing else is in force', () => {
    const refused = {
      ...NO_FILTERS,
      outcome: { include: ['refused'], exclude: [] },
    } as ActivityFilters;
    expect(sameStored(refused, BUILT_IN_FILTERS.refused)).toBe(true);
    expect(sameStored({ ...refused, search: 'x' }, BUILT_IN_FILTERS.refused)).toBe(true);
    expect(
      sameStored(
        { ...refused, sourceIps: { include: ['203.0.113.9'], exclude: [] } },
        BUILT_IN_FILTERS.refused,
      ),
    ).toBe(false);
  });
});

describe('SAVE_REFUSAL_WORD', () => {
  it('has a word for every code the store can give', () => {
    expect(Object.keys(SAVE_REFUSAL_WORD).sort()).toEqual(
      ['duplicate', 'invalid', 'no-origin', 'origin-limit', 'too-big', 'too-many'].sort(),
    );
  });
});
