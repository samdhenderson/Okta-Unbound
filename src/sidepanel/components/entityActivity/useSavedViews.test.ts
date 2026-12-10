/**
 * Tests for useSavedViews: save, apply, remove, org scoping and the hidden-tab gate.
 * `chrome.storage.local` is the global mock from `src/test/setup.ts`, backed here by an
 * in-memory object so a write is visible to the next read.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { ACTIVITY_VIEWS_STORAGE_KEY, SAVED_VIEW_LIMIT } from '../../activity/savedViewStore';
import { NO_FILTERS, type ActivityFilters } from '../../activity/activityFilterModel';
import { useSavedViews } from './useSavedViews';

const ORG_A = 'https://a.example.okta.com';
const ORG_B = 'https://b.example.okta.com';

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

const refused: ActivityFilters = {
  ...NO_FILTERS,
  outcome: { include: ['refused'], exclude: [] },
  // Never stored, whatever the filters hold.
  search: 'priya',
  sourceIps: { include: ['203.0.113.9'], exclude: [] },
};

const written = (): string => JSON.stringify(store[ACTIVITY_VIEWS_STORAGE_KEY] ?? null);

describe('useSavedViews', () => {
  it('saves the current filters and lists the view for this surface', async () => {
    const { result } = renderHook(() => useSavedViews({ origin: ORG_A, surface: 'user-about' }));
    await waitFor(() => expect(result.current.ready).toBe(true));

    let refusal: unknown = 'unset';
    await act(async () => {
      refusal = await result.current.save(refused, '7d');
    });

    expect(refusal).toBeNull();
    expect(result.current.saved).toHaveLength(1);
    expect(result.current.saved[0].filters.outcome).toEqual({ include: ['refused'], exclude: [] });
    expect(result.current.saved[0].preset).toBe('7d');
  });

  it('stores enums, ids and the range only: no search, IP or window', async () => {
    const { result } = renderHook(() => useSavedViews({ origin: ORG_A, surface: 'user-about' }));
    await waitFor(() => expect(result.current.ready).toBe(true));
    const everything: ActivityFilters = {
      ...refused,
      window: { from: 1, to: 2 },
      actorIds: { include: ['00uFAKEactor'], exclude: [] },
    };
    await act(async () => {
      await result.current.save(everything, '30d');
    });
    const raw = written();
    expect(raw).toContain('00uFAKEactor');
    expect(raw).not.toContain('priya');
    expect(raw).not.toContain('203.0.113.9');
    expect(raw).not.toContain('"window"');
  });

  it('says why a save was refused, by the store’s code', async () => {
    const { result } = renderHook(() => useSavedViews({ origin: ORG_A, surface: 'user-about' }));
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => {
      await result.current.save(refused, '7d');
    });
    let again: unknown;
    await act(async () => {
      again = await result.current.save(refused, '7d');
    });
    expect(again).toBe('duplicate');
    expect(result.current.saved).toHaveLength(1);
  });

  it('refuses a save past the cap', async () => {
    const { result } = renderHook(() => useSavedViews({ origin: ORG_A, surface: 'group' }));
    await waitFor(() => expect(result.current.ready).toBe(true));
    for (let i = 0; i < SAVED_VIEW_LIMIT; i += 1) {
      await act(async () => {
        await result.current.save(
          {
            ...NO_FILTERS,
            actorIds: { include: [`00uFAKE${String(i).padStart(3, '0')}`], exclude: [] },
          },
          '7d',
        );
      });
    }
    let refusal: unknown;
    await act(async () => {
      refusal = await result.current.save(refused, '7d');
    });
    expect(refusal).toBe('too-many');
  });

  it('removes a view', async () => {
    const { result } = renderHook(() => useSavedViews({ origin: ORG_A, surface: 'user-about' }));
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => {
      await result.current.save(refused, '7d');
    });
    const id = result.current.saved[0].id;
    await act(async () => {
      result.current.remove(id);
    });
    await waitFor(() => expect(result.current.saved).toHaveLength(0));
  });

  it('shows another org nothing, and another surface nothing', async () => {
    const a = renderHook(() => useSavedViews({ origin: ORG_A, surface: 'user-about' }));
    await waitFor(() => expect(a.result.current.ready).toBe(true));
    await act(async () => {
      await a.result.current.save(refused, '7d');
    });

    const b = renderHook(() => useSavedViews({ origin: ORG_B, surface: 'user-about' }));
    await waitFor(() => expect(b.result.current.ready).toBe(true));
    expect(b.result.current.saved).toEqual([]);

    const other = renderHook(() => useSavedViews({ origin: ORG_A, surface: 'group' }));
    await waitFor(() => expect(other.result.current.ready).toBe(true));
    expect(other.result.current.saved).toEqual([]);
  });

  it('is inert without an org: nothing read, nothing written', async () => {
    const { result } = renderHook(() => useSavedViews({ origin: null, surface: 'user-about' }));
    expect(result.current.ready).toBe(true);
    let refusal: unknown;
    await act(async () => {
      refusal = await result.current.save(refused, '7d');
    });
    expect(refusal).toBe('no-origin');
    expect(storage.set).not.toHaveBeenCalled();
  });

  it('reads and writes nothing while hidden', async () => {
    const { result } = renderHook(() =>
      useSavedViews({ origin: ORG_A, surface: 'user-about', isActive: false }),
    );
    expect(result.current.ready).toBe(false);
    let refusal: unknown;
    await act(async () => {
      refusal = await result.current.save(refused, '7d');
      result.current.setLastUsed(refused, '7d');
    });
    expect(refusal).toBe('no-origin');
    expect(storage.get).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
  });

  it('remembers last used with enums only, and hands it back', async () => {
    const first = renderHook(() => useSavedViews({ origin: ORG_A, surface: 'user-signins' }));
    await waitFor(() => expect(first.result.current.ready).toBe(true));
    await act(async () => {
      first.result.current.setLastUsed(
        { ...refused, actorIds: { include: ['00uFAKEactor'], exclude: [] } },
        '24h',
      );
    });
    await waitFor(() => expect(written()).toContain('lastUsed'));
    expect(written()).not.toContain('00uFAKEactor');

    const second = renderHook(() => useSavedViews({ origin: ORG_A, surface: 'user-signins' }));
    await waitFor(() => expect(second.result.current.ready).toBe(true));
    expect(second.result.current.lastUsed?.preset).toBe('24h');
    expect(second.result.current.lastUsed?.filters.outcome?.include).toEqual(['refused']);
  });
});
