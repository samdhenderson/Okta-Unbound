/**
 * Tests for useActivityFilters: the filter state over the new model. Pressing and excluding,
 * clearing, the debounced search, applying a view, the kind that reads again, and the last
 * filters used, per org, with only enums reaching storage.
 * `chrome.storage.local` is the global mock from `src/test/setup.ts`, backed by a plain object.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { ACTIVITY_VIEWS_STORAGE_KEY } from '../../activity/savedViewStore';
import { activeFilterCount } from '../../activity/activityFilterModel';
import { USER_ITEMS } from './entityActivity.fixtures';
import {
  ACTIVITY_REVEAL_ROWS,
  SEARCH_DEBOUNCE_MS,
  useActivityFilters,
  type UseActivityFiltersOptions,
} from './useActivityFilters';

const ORG_A = 'https://a.example.okta.com';
const ORG_B = 'https://b.example.okta.com';
const NOW = Date.now();

const storage = chrome.storage.local as unknown as {
  get: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
};
let store: Record<string, unknown> = {};

beforeEach(() => {
  vi.clearAllMocks();
  store = {};
  storage.get.mockImplementation(async (key: string) =>
    key in store ? { [key]: store[key] } : {},
  );
  storage.set.mockImplementation(async (items: Record<string, unknown>) => {
    Object.assign(store, items);
  });
});

afterEach(() => vi.useRealTimers());

const setup = async (over: Partial<UseActivityFiltersOptions> = {}) => {
  const onCategoryChange = vi.fn();
  const onPresetChange = vi.fn();
  const rendered = renderHook(
    (props: Partial<UseActivityFiltersOptions>) =>
      useActivityFilters({
        items: USER_ITEMS,
        fullyRead: true,
        surface: 'user-about',
        oktaOrigin: ORG_A,
        preset: '7d',
        onPresetChange,
        onCategoryChange,
        ...props,
      }),
    { initialProps: over },
  );
  if (over.isActive !== false)
    await waitFor(() => expect(rendered.result.current.ready).toBe(true));
  return { ...rendered, onCategoryChange, onPresetChange };
};

const refusedCount = USER_ITEMS.filter((i) => i.outcomeClass === 'refused').length;

describe('useActivityFilters: pressing', () => {
  it('starts with every event and no filter', async () => {
    const { result } = await setup();
    expect(result.current.filtered).toHaveLength(USER_ITEMS.length);
    expect(result.current.activeCount).toBe(0);
  });

  it('includes a value by press and takes it off with the same press', async () => {
    const { result } = await setup();
    await act(async () => result.current.toggle('outcome', 'refused', 'include'));
    expect(result.current.filtered).toHaveLength(refusedCount);
    expect(result.current.activeCount).toBe(1);
    await act(async () => result.current.toggle('outcome', 'refused', 'include'));
    expect(result.current.filtered).toHaveLength(USER_ITEMS.length);
  });

  it('excludes a value, and exclude wins over a prior include', async () => {
    const { result } = await setup();
    await act(async () => result.current.toggle('outcome', 'refused', 'include'));
    await act(async () => result.current.toggle('outcome', 'refused', 'exclude'));
    expect(result.current.filters.outcome).toEqual({ include: [], exclude: ['refused'] });
    expect(result.current.filtered).toHaveLength(USER_ITEMS.length - refusedCount);
  });

  it('only() keeps one value and does not toggle off when pressed twice', async () => {
    const { result } = await setup();
    await act(async () => result.current.only('outcome', 'refused', 'include'));
    await act(async () => result.current.only('outcome', 'refused', 'include'));
    expect(result.current.filters.outcome.include).toEqual(['refused']);
  });

  it('clears every filter, and a pane keeps what the field says', async () => {
    const { result } = await setup();
    vi.useFakeTimers();
    await act(async () => result.current.toggle('outcome', 'refused', 'include'));
    await act(async () => result.current.setSearchText('priya'));
    await act(async () => void vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS));
    await act(async () => result.current.clear());
    expect(result.current.filters.outcome.include).toEqual([]);
    expect(result.current.filters.search).toBe('priya');
  });

  it('counts a facet value as null until the window is fully read', async () => {
    const { result } = await setup({ fullyRead: false });
    const outcome = result.current.facets.find((f) => f.key === 'outcome');
    expect(outcome?.values.length).toBeGreaterThan(0);
    expect(outcome?.values.every((v) => v.count === null)).toBe(true);
  });

  it('shows the first page of rows again after a filter changes', async () => {
    const { result } = await setup();
    await act(async () => result.current.setVisible(ACTIVITY_REVEAL_ROWS * 3));
    await act(async () => result.current.toggle('outcome', 'refused', 'include'));
    expect(result.current.visible).toBe(ACTIVITY_REVEAL_ROWS);
  });
});

describe('useActivityFilters: search', () => {
  it('commits the search after the debounce, not before', async () => {
    const { result } = await setup();
    vi.useFakeTimers();
    await act(async () => result.current.setSearchText('prof'));
    expect(result.current.searchText).toBe('prof');
    expect(result.current.filters.search).toBe('');
    await act(async () => void vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS - 1));
    expect(result.current.filters.search).toBe('');
    await act(async () => void vi.advanceTimersByTime(1));
    expect(result.current.filters.search).toBe('prof');
    expect(activeFilterCount(result.current.filters)).toBe(1);
  });

  it('restarts the window on every keystroke', async () => {
    const { result } = await setup();
    vi.useFakeTimers();
    await act(async () => result.current.setSearchText('p'));
    await act(async () => void vi.advanceTimersByTime(100));
    await act(async () => result.current.setSearchText('pr'));
    await act(async () => void vi.advanceTimersByTime(100));
    expect(result.current.filters.search).toBe('');
    await act(async () => void vi.advanceTimersByTime(50));
    expect(result.current.filters.search).toBe('pr');
  });

  it('clears at once when the field is emptied', async () => {
    const { result } = await setup();
    vi.useFakeTimers();
    await act(async () => result.current.setSearchText('pr'));
    await act(async () => void vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS));
    await act(async () => result.current.setSearchText(''));
    expect(result.current.filters.search).toBe('');
  });
});

describe('useActivityFilters: the kind Okta is asked for', () => {
  it('reads again when exactly one kind is included, and when that stops being so', async () => {
    const { result, onCategoryChange } = await setup();
    await act(async () => result.current.toggle('kind', 'signin', 'include'));
    expect(onCategoryChange).toHaveBeenLastCalledWith('signin');
    await act(async () => result.current.toggle('kind', 'membership', 'include'));
    expect(onCategoryChange).toHaveBeenLastCalledWith(null);
    expect(onCategoryChange).toHaveBeenCalledTimes(2);
  });

  it('does not read again for a filter that narrows only', async () => {
    const { result, onCategoryChange } = await setup();
    await act(async () => result.current.toggle('outcome', 'refused', 'include'));
    await act(async () => result.current.toggle('actor', '00uFAKEpriya', 'exclude'));
    expect(onCategoryChange).not.toHaveBeenCalled();
  });
});

describe('useActivityFilters: views', () => {
  it('applies a built-in view, marks it pressed, and a second press clears it', async () => {
    const { result } = await setup();
    await act(async () => result.current.views.onApply('refused'));
    expect(result.current.filters.outcome.include).toEqual(['refused']);
    expect(result.current.views.active).toBe('refused');
    await act(async () => result.current.views.onApply('refused'));
    expect(result.current.filters.outcome.include).toEqual([]);
    expect(result.current.views.active).toBeNull();
  });

  it('Sign-in trouble sets the lens and the kind, so it reads again', async () => {
    const { result, onCategoryChange } = await setup();
    await act(async () => result.current.views.onApply('sign-in-trouble'));
    expect(result.current.filters.lens).toBe('sign-in-trouble');
    expect(onCategoryChange).toHaveBeenCalledWith('signin');
  });

  it('offers Save only while the filters match no view, and never without an org', async () => {
    const { result } = await setup();
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.views.onSave).toBeUndefined();
    await act(async () => result.current.toggle('actor', '00uFAKEpriya', 'include'));
    expect(result.current.views.onSave).toBeDefined();
    await act(async () => result.current.views.onApply('refused'));
    expect(result.current.views.onSave).toBeUndefined();

    const none = await setup({ oktaOrigin: null });
    await act(async () => none.result.current.toggle('actor', '00uFAKEpriya', 'include'));
    expect(none.result.current.views.onSave).toBeUndefined();
  });

  it('saves, applies with its range, and removes a view', async () => {
    const { result, onPresetChange } = await setup();
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => result.current.toggle('outcome', 'refused', 'include'));
    await act(async () => result.current.toggle('actor', '00uFAKEpriya', 'exclude'));
    await act(async () => result.current.views.onSave?.());
    await waitFor(() => expect(result.current.views.saved).toHaveLength(1));
    expect(result.current.views.active).toBe(result.current.views.saved[0].id);

    await act(async () => result.current.clear());
    const [view] = result.current.views.saved;
    await act(async () => result.current.views.onApply(view));
    expect(result.current.filters.outcome.include).toEqual(['refused']);
    expect(result.current.filters.actorIds.exclude).toEqual(['00uFAKEpriya']);
    expect(onPresetChange).not.toHaveBeenCalled();

    await act(async () => result.current.views.onRemove(view.id));
    await waitFor(() => expect(result.current.views.saved).toHaveLength(0));
  });

  it('names a view from its filters, and an id no event named prints truncated', async () => {
    const { result } = await setup();
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => result.current.toggle('actor', '00uFAKEnobodyknows', 'include'));
    await act(async () => result.current.views.onSave?.());
    await waitFor(() => expect(result.current.views.saved).toHaveLength(1));
    const parts = result.current.views.nameOf(result.current.views.saved[0]);
    expect(parts).toEqual([
      { text: '00uFAKEnob…', mono: true },
      { text: '7 days', mono: false },
    ]);
  });

  it('carries the store’s refusal code when a save is refused, and drops it on the next change', async () => {
    store[ACTIVITY_VIEWS_STORAGE_KEY] = {
      version: 1,
      origins: {
        [ORG_A]: {
          saved: Array.from({ length: 20 }, (_, i) => ({
            id: `view-${i}`,
            surface: 'user-about',
            preset: '7d',
            filters: { lens: null, actorIds: { include: [`00uFAKE${i}`], exclude: [] } },
            createdAt: NOW,
          })),
          lastUsed: {},
        },
      },
    };
    const { result } = await setup();
    await waitFor(() => expect(result.current.views.saved).toHaveLength(20));
    await act(async () => result.current.toggle('actor', '00uFAKEpriya', 'include'));
    await act(async () => result.current.views.onSave?.());
    await waitFor(() => expect(result.current.views.refusal).toBe('too-many'));
    await act(async () => result.current.toggle('outcome', 'refused', 'include'));
    expect(result.current.views.refusal).toBeNull();
  });
});

describe('useActivityFilters: last used', () => {
  const seed = (origin: string, lastUsed: unknown) => {
    store[ACTIVITY_VIEWS_STORAGE_KEY] = {
      version: 1,
      origins: { [origin]: { saved: [], lastUsed: { 'user-about': lastUsed } } },
    };
  };
  const last = (over: Record<string, unknown> = {}) => ({
    preset: '24h',
    filters: { lens: 'admin-changes', outcome: { include: ['refused'], exclude: [] } },
    at: NOW,
    ...over,
  });

  it('restores the last enums and range for this org', async () => {
    seed(ORG_A, last());
    const { result, onPresetChange } = await setup();
    await waitFor(() => expect(result.current.filters.lens).toBe('admin-changes'));
    expect(result.current.filters.outcome.include).toEqual(['refused']);
    expect(onPresetChange).toHaveBeenCalledWith('24h');
  });

  it('restores nothing from another org', async () => {
    seed(ORG_A, last());
    const { result, onPresetChange } = await setup({ oktaOrigin: ORG_B });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.activeCount).toBe(0);
    expect(onPresetChange).not.toHaveBeenCalled();
  });

  it('reads again when the restored filters hold one kind', async () => {
    seed(ORG_A, last({ filters: { lens: null, kinds: { include: ['signin'], exclude: [] } } }));
    const { onCategoryChange } = await setup();
    await waitFor(() => expect(onCategoryChange).toHaveBeenCalledWith('signin'));
  });

  it('writes the filters last used, and nothing but enums and the range', async () => {
    const { result } = await setup();
    await waitFor(() => expect(result.current.ready).toBe(true));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await act(async () => result.current.toggle('outcome', 'refused', 'include'));
    await act(async () => result.current.toggle('actor', '00uFAKEpriya', 'include'));
    await act(async () => result.current.toggle('sourceIp', '203.0.113.9', 'include'));
    await act(async () => result.current.setSearchText('secret search'));
    await act(async () => void vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS));
    await act(async () => result.current.setWindow({ from: 1, to: 2 }));
    vi.useRealTimers();
    await waitFor(() => expect(JSON.stringify(store)).toContain('lastUsed'));
    const raw = JSON.stringify(store);
    expect(raw).toContain('refused');
    expect(raw).not.toContain('00uFAKEpriya');
    expect(raw).not.toContain('203.0.113.9');
    expect(raw).not.toContain('secret search');
    expect(raw).not.toContain('"window"');
  });

  it('writes nothing on open when nothing changed', async () => {
    const { result } = await setup();
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => {});
    expect(storage.set).not.toHaveBeenCalled();
  });

  it('does not restore or write while hidden', async () => {
    seed(ORG_A, last());
    const { result } = await setup({ isActive: false });
    await act(async () => {});
    expect(result.current.activeCount).toBe(0);
    expect(storage.get).not.toHaveBeenCalled();
  });
});
