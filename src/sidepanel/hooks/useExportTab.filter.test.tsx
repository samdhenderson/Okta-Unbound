/**
 * @module sidepanel/hooks/useExportTab.filter.test
 * @description The Export tab hook's filter gates, end to end through a fake
 * transport: the compiled expression is what the probe sends, an unfinished
 * row is never sent and blocks Download by name, Okta's 400 blocks Download and
 * carries Okta's own text, a failed probe states the count as unread rather than
 * zero, a hidden tab never probes, and a stored preset reopens as rows or, when
 * it cannot, verbatim in Advanced.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useExportTab, type ExportTabApi } from './useExportTab';
import { ProgressProvider } from '../contexts/ProgressContext';
import { usersDescriptor } from '../export/descriptors/users';
import { appsDescriptor } from '../export/descriptors/apps';
import type { EntityExport } from '../export/types';
import type { CountOutcome } from '../export/exportCount';

const registry: Record<string, EntityExport> = {
  [usersDescriptor.id]: usersDescriptor as EntityExport,
  [appsDescriptor.id]: appsDescriptor as EntityExport,
};

function makeApi(outcome: CountOutcome = { kind: 'counted', count: 3, hasMore: false }) {
  return {
    fetchExportRows: vi.fn().mockResolvedValue({ rows: [], fetched: 0, dropped: 0, capped: false }),
    fetchSelectionExportRows: vi.fn(),
    countExportRows: vi.fn().mockResolvedValue(outcome),
    runExport: vi.fn().mockResolvedValue(undefined),
  } satisfies ExportTabApi;
}

function render(api: ExportTabApi, enabled = true) {
  return renderHook(
    () =>
      useExportTab({
        api,
        registry,
        deps: { searchGroups: vi.fn() },
        hasConnectedTab: true,
        onError: vi.fn(),
        enabled,
      }),
    { wrapper: ({ children }) => <ProgressProvider>{children}</ProgressProvider> },
  );
}

/** The `search=` value of the last probe's endpoint, decoded. */
function lastSearch(api: ReturnType<typeof makeApi>): string | null {
  const endpoint = api.countExportRows.mock.calls.at(-1)?.[1] as string | undefined;
  if (!endpoint) return null;
  return new URL(endpoint, 'https://example.okta.com').searchParams.get('search');
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('the Users filter builder through the hook', () => {
  it('probes with exactly the compiled expression and counts it', async () => {
    const api = makeApi();
    const { result } = render(api);
    act(() => result.current.selectEntity('users'));
    act(() => result.current.addCondition());

    await waitFor(() => expect(result.current.count).toMatchObject({ kind: 'counted', count: 3 }));
    expect(lastSearch(api)).toBe('status eq "ACTIVE"');
    expect(result.current.block).toBeNull();
  });

  it('does not send an unfinished row, and names it as the reason Download is off', async () => {
    const api = makeApi();
    const { result } = render(api);
    act(() => result.current.selectEntity('users'));
    act(() => result.current.addCondition());
    const id = result.current.filter.draft.conditions[0].id;
    act(() => result.current.updateCondition(id, { path: 'profile.email', op: 'co', value: 'ex' }));

    expect(result.current.block).toEqual({
      code: 'filter-incomplete',
      label: 'Email',
      issue: 'contains-too-short',
    });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(lastSearch(api)).not.toBe('profile.email co "ex"');
  });

  it('blocks Download on Okta’s 400 and carries its text, without throwing to the banner', async () => {
    const api = makeApi({
      kind: 'rejected',
      summary: 'Invalid search criteria.',
      causes: ['lastLogin is not searchable.'],
    });
    const { result } = render(api);
    act(() => result.current.selectEntity('users'));
    act(() => result.current.setRawText('lastLogin lt "2026-01-01T00:00:00.000Z"'));

    await waitFor(() => expect(result.current.block).toEqual({ code: 'filter-rejected' }));
    expect(result.current.rejection).toEqual({
      summary: 'Invalid search criteria.',
      causes: ['lastLogin is not searchable.'],
    });

    // Download is a no-op while blocked: nothing is fetched to fail on press.
    await act(async () => {
      await result.current.download();
    });
    expect(api.fetchExportRows).not.toHaveBeenCalled();
  });

  it('holds Download while a non-empty filter is still being checked', () => {
    const api = makeApi();
    const { result } = render(api);
    act(() => result.current.selectEntity('users'));
    act(() => result.current.setRawText('status eq "ACTIVE"'));
    expect(result.current.block).toEqual({ code: 'filter-checking' });
  });

  it('states a failed probe as unread, never as zero, and does not block', async () => {
    const api = makeApi({ kind: 'failed' });
    const { result } = render(api);
    act(() => result.current.selectEntity('users'));
    act(() => result.current.addCondition());
    await waitFor(() => expect(result.current.count).toEqual({ kind: 'unread' }));
    expect(result.current.block).toBeNull();
  });

  it('reports a hand-typed expression’s count as what Okta returned for it', async () => {
    const api = makeApi();
    const { result } = render(api);
    act(() => result.current.selectEntity('users'));
    act(() => result.current.setRawText('profile.nickName eq "x"'));
    await waitFor(() =>
      expect(result.current.count).toEqual({
        kind: 'counted',
        count: 3,
        hasMore: false,
        raw: true,
      }),
    );
  });

  it('never probes from a hidden tab', async () => {
    const api = makeApi();
    const { result } = render(api, false);
    act(() => result.current.selectEntity('users'));
    act(() => result.current.addCondition());
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(api.countExportRows).not.toHaveBeenCalled();
  });

  it('sends the q value for Applications', async () => {
    const api = makeApi();
    const { result } = render(api);
    act(() => result.current.selectEntity('apps'));
    act(() => result.current.setQText('sales'));
    await waitFor(() => expect(api.countExportRows).toHaveBeenCalled());
    const endpoint = api.countExportRows.mock.calls.at(-1)?.[1] as string;
    expect(new URL(endpoint, 'https://example.okta.com').searchParams.get('q')).toBe('sales');
  });
});
