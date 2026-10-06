/**
 * Tests for the rule pickers' group searcher.
 *
 * Pinned: a walked snapshot answers anywhere in the name, case-insensitively,
 * ranked and capped, with zero requests; an unwalked one, a missing one, or one
 * for another org hands the query to Okta's live `q=` search unchanged.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useRuleGroupSearch } from './useRuleGroupSearch';
import type { OrgEntityIndex } from '../../hooks/useOrgEntityIndex';
import type { RawOktaGroup } from '../groups/groupSummary';
import type { GroupType } from '../../../shared/types';

const ORIGIN = 'https://example.okta.com';
const OTHER_ORIGIN = 'https://other.okta.com';

const LIVE_HITS = [{ id: '00gFAKELIVE00000001', name: 'Live Answer', type: 'OKTA_GROUP' }];
const searchGroups = vi.fn(async (_query: string) => LIVE_HITS);

function group(id: string, name: string, type: GroupType = 'OKTA_GROUP'): RawOktaGroup {
  return { id, type, profile: { name } };
}

const GROUPS: RawOktaGroup[] = [
  group('00gFAKE0000000000001', 'Dermatology'),
  group('00gFAKE0000000000002', 'Hematology Lab', 'APP_GROUP'),
  group('00gFAKE0000000000003', 'ATOLOGY Admins'),
  group('00gFAKE0000000000004', 'Everyone', 'BUILT_IN'),
  group('00gFAKE0000000000005', 'Clinic - Atology Review'),
];

/** A stub index: the groups handle is the only part the searcher reads. */
function makeIndex(
  options: { rows?: RawOktaGroup[]; complete?: boolean; origin?: string | null } = {},
): OrgEntityIndex {
  const { rows = GROUPS, complete = true, origin = ORIGIN } = options;
  return {
    lookup: () => ({ status: 'unknown' }),
    searchByName: () => [],
    isAuthoritative: () => complete,
    origin,
    groups: {
      rows,
      records: [],
      isReading: false,
      complete,
    } as unknown as OrgEntityIndex['groups'],
    rules: {} as OrgEntityIndex['rules'],
    apps: {} as OrgEntityIndex['apps'],
    appGroups: {} as OrgEntityIndex['appGroups'],
  };
}

function render(index: OrgEntityIndex | undefined, oktaOrigin: string | null = ORIGIN) {
  return renderHook(() => useRuleGroupSearch({ searchGroups, oktaOrigin, index })).result.current;
}

describe('useRuleGroupSearch', () => {
  beforeEach(() => searchGroups.mockClear());

  describe('with a walked snapshot for the connected org', () => {
    it('matches anywhere in the name, case-insensitively, and sends no request', async () => {
      const search = render(makeIndex());
      const names = (await search('aTOLOGY')).map((hit) => hit.name);
      expect(names).toEqual([
        'ATOLOGY Admins',
        'Clinic - Atology Review',
        'Dermatology',
        'Hematology Lab',
      ]);
      expect(searchGroups).not.toHaveBeenCalled();
    });

    it('ranks prefix matches, then word-start matches, then the rest', async () => {
      const search = render(
        makeIndex({
          rows: [
            group('00gFAKE0000000000011', 'Hospital Sales'),
            group('00gFAKE0000000000012', 'Presales'),
            group('00gFAKE0000000000013', 'Sales Team'),
            group('00gFAKE0000000000014', 'EMEA-sales'),
          ],
        }),
      );
      const names = (await search('sales')).map((hit) => hit.name);
      expect(names).toEqual(['Sales Team', 'EMEA-sales', 'Hospital Sales', 'Presales']);
    });

    it('caps the answer at 20 hits', async () => {
      const many = Array.from({ length: 30 }, (_, i) =>
        group(`00gFAKE00000000${String(i).padStart(5, '0')}`, `Team ${i}`),
      );
      const search = render(makeIndex({ rows: many }));
      expect(await search('team')).toHaveLength(20);
    });

    it('carries each group type', async () => {
      const search = render(makeIndex());
      expect(await search('every')).toEqual([
        { id: '00gFAKE0000000000004', name: 'Everyone', type: 'BUILT_IN' },
      ]);
      expect(await search('lab')).toEqual([
        { id: '00gFAKE0000000000002', name: 'Hematology Lab', type: 'APP_GROUP' },
      ]);
    });

    it('answers from one character, and says so', async () => {
      const search = render(makeIndex());
      expect(search.minQuery).toBe(1);
      expect((await search('E')).map((hit) => hit.name)).toContain('Everyone');
    });

    it('returns nothing for a blank query', async () => {
      const search = render(makeIndex());
      expect(await search('   ')).toEqual([]);
    });
  });

  describe('falls back to the live q= search', () => {
    it('while the groups walk is unfinished, even when rows match', async () => {
      const search = render(makeIndex({ complete: false }));
      expect(search.minQuery).toBe(2);
      expect(await search('atology')).toEqual(LIVE_HITS);
      expect(searchGroups).toHaveBeenCalledWith('atology');
    });

    it('when there is no snapshot index', async () => {
      const search = render(undefined);
      expect(await search('derm')).toEqual(LIVE_HITS);
      expect(searchGroups).toHaveBeenCalledWith('derm');
    });

    it('when the snapshot belongs to another org', async () => {
      const search = render(makeIndex({ origin: OTHER_ORIGIN }));
      expect(await search('atology')).toEqual(LIVE_HITS);
      expect(searchGroups).toHaveBeenCalledWith('atology');
    });

    it('when no org is connected', async () => {
      const search = render(makeIndex({ origin: null }), null);
      expect(await search('atology')).toEqual(LIVE_HITS);
    });
  });

  it('offers no searcher without the live one', () => {
    const { result } = renderHook(() =>
      useRuleGroupSearch({ searchGroups: undefined, oktaOrigin: ORIGIN, index: makeIndex() }),
    );
    expect(result.current).toBeUndefined();
  });
});
