import { describe, expect, it } from 'vitest';
import {
  buildResultGroups,
  deriveSearchStatus,
  groupCount,
  SEARCH_PAGE_SIZE,
  type SearchStatusInput,
} from './launchpadSearch';
import type { JumpResult } from '../../hooks/useJumpResolver';
import type { LaunchpadVerb } from './launchpadModel';

const noop = () => {};

const results: JumpResult[] = [
  { kind: 'rule', id: '0prFAKE001', name: 'Engineering auto-assign' },
  { kind: 'user', id: '00uFAKE001', name: 'Eng Lead', secondary: 'lead@example.com' },
  { kind: 'group', id: '00gFAKE001', name: 'engineering.all', secondary: 'All engineers' },
  { kind: 'group', id: '00gFAKE002', name: 'engineering.oncall' },
];

const commands: LaunchpadVerb[] = [
  { id: 'open-guide', label: 'Open the user guide', icon: 'book', run: noop },
  { id: 'replay-welcome', label: 'Replay the welcome', icon: 'sparkles', run: noop },
];

describe('buildResultGroups', () => {
  it('orders groups Groups, Users, Apps, Rules, Policies and omits empty ones', () => {
    const groups = buildResultGroups({ trimmed: 'eng', results, recents: [], commands });
    expect(groups.map((group) => group.label)).toEqual(['Groups', 'Users', 'Rules']);
    expect(groups[0].items).toHaveLength(2);
  });

  it('adds the panel commands whose label matches, last', () => {
    const groups = buildResultGroups({ trimmed: 'guide', results: [], recents: [], commands });
    expect(groups).toHaveLength(1);
    expect(groups[0].label).toBe('Panel');
    expect(groups[0].items).toEqual([{ type: 'command', command: commands[0] }]);
  });

  it('shows Recent, without a count, when the box is cleared', () => {
    const recent = { kind: 'group' as const, id: '00gFAKE009', name: 'Sales-EMEA' };
    const groups = buildResultGroups({ trimmed: '', results, recents: [recent], commands });
    expect(groups).toEqual([
      {
        id: 'recent',
        label: 'Recent',
        items: [{ type: 'entity', entity: recent }],
        count: { kind: 'none' },
      },
    ]);
  });

  it('shows nothing for a cleared box with no recents', () => {
    expect(buildResultGroups({ trimmed: '', results, recents: [], commands })).toEqual([]);
  });

  it('marks a group that filled a whole page as the first rows, not the total', () => {
    const page: JumpResult[] = Array.from({ length: SEARCH_PAGE_SIZE }, (_, i) => ({
      kind: 'user',
      id: `00uFAKE${i}`,
      name: `User ${i}`,
    }));
    const [users] = buildResultGroups({ trimmed: 'user', results: page, recents: [], commands });
    expect(users.count).toEqual({ kind: 'first', n: SEARCH_PAGE_SIZE });
  });
});

describe('groupCount', () => {
  it('states every match below a page', () => {
    expect(groupCount(SEARCH_PAGE_SIZE - 1)).toEqual({ kind: 'all', n: SEARCH_PAGE_SIZE - 1 });
  });

  it('states only the first rows at or past a page', () => {
    expect(groupCount(SEARCH_PAGE_SIZE + 5)).toEqual({ kind: 'first', n: SEARCH_PAGE_SIZE + 5 });
  });
});

describe('deriveSearchStatus', () => {
  const base: SearchStatusInput = {
    trimmed: 'eng',
    isIdQuery: false,
    mode: 'idle',
    settled: null,
    minChars: 3,
  };

  it('is idle for an empty box', () => {
    expect(deriveSearchStatus({ ...base, trimmed: '' })).toBe('idle');
  });

  it('is below the floor for a short name query', () => {
    expect(deriveSearchStatus({ ...base, trimmed: 'en' })).toBe('below-floor');
  });

  it('is searching until an answer for this exact query lands', () => {
    expect(deriveSearchStatus(base)).toBe('searching');
    expect(
      deriveSearchStatus({ ...base, settled: { needle: 'en', mode: 'results', results: [] } }),
    ).toBe('searching');
  });

  it('is settled once the answer belongs to the query in the box', () => {
    expect(
      deriveSearchStatus({
        ...base,
        mode: 'results',
        settled: { needle: 'eng', mode: 'results', results: [] },
      }),
    ).toBe('settled');
  });

  it('does not describe an older answer as a failure of the current query', () => {
    const settled = { needle: 'en', mode: 'error' as const, results: [] };
    expect(deriveSearchStatus({ ...base, settled })).toBe('searching');
    expect(deriveSearchStatus({ ...base, settled: { ...settled, needle: 'eng' } })).toBe('error');
  });

  it('waits for Enter on an id, then resolves it', () => {
    const id = '00gFAKEeng00001';
    const idBase = { ...base, trimmed: id, isIdQuery: true };
    expect(deriveSearchStatus(idBase)).toBe('id-ready');
    expect(deriveSearchStatus({ ...idBase, mode: 'resolving' })).toBe('searching');
    expect(
      deriveSearchStatus({
        ...idBase,
        mode: 'results',
        settled: { needle: id, mode: 'results', results: [] },
      }),
    ).toBe('settled');
  });
});
