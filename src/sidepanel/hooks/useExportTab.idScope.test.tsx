/**
 * @module sidepanel/hooks/useExportTab.idScope.test
 * @description The id scope (`ExportRequest.ids`): a whole-org export narrowed to
 * exactly the entities a list forwarded, with the shortfall stated and the scope
 * dropped when another descriptor is chosen.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useExportTab, type ExportTabApi } from './useExportTab';
import { ProgressProvider } from '../contexts/ProgressContext';
import { groupsDescriptor } from '../export/descriptors/groups';
import { rulesDescriptor } from '../export/descriptors/groupRules';
import type { EntityExport } from '../export/types';

const registry: Record<string, EntityExport> = {
  [groupsDescriptor.id]: groupsDescriptor as EntityExport,
  [rulesDescriptor.id]: rulesDescriptor as EntityExport,
};

/** The org's group list, as the whole-org walk would read it. */
const ORG = [
  { id: '00gFAKE1', type: 'OKTA_GROUP', profile: { name: 'Alpha' } },
  { id: '00gFAKE2', type: 'OKTA_GROUP', profile: { name: 'Beta' } },
  { id: '00gFAKE3', type: 'OKTA_GROUP', profile: { name: 'Gamma' } },
];

function makeApi(): ExportTabApi {
  return {
    fetchExportRows: vi
      .fn()
      .mockResolvedValue({ rows: ORG, fetched: ORG.length, dropped: 0, capped: false }),
    fetchSelectionExportRows: vi.fn(),
    countExportRows: vi.fn().mockResolvedValue({ kind: 'counted', count: 3, hasMore: false }),
    runExport: vi.fn().mockResolvedValue(undefined),
  };
}

function render(api: ExportTabApi) {
  return renderHook(
    () =>
      useExportTab({
        api,
        registry,
        deps: { searchGroups: vi.fn() },
        hasConnectedTab: true,
        onError: vi.fn(),
      }),
    { wrapper: ({ children }) => <ProgressProvider>{children}</ProgressProvider> },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('an id-scoped export', () => {
  it('keeps exactly the scoped ids out of the whole-org walk', async () => {
    const api = makeApi();
    const { result } = render(api);

    act(() => result.current.selectEntity('groups'));
    act(() =>
      result.current.setIdScope({ ids: ['00gFAKE1', '00gFAKE3'], from: 'the Groups list' }),
    );
    await act(async () => {
      await result.current.loadPreview();
    });

    expect((result.current.previewRows as { id: string }[]).map((g) => g.id)).toEqual([
      '00gFAKE1',
      '00gFAKE3',
    ]);
    expect(result.current.idScopeMissing).toBe(0);
    // `scoped`, not `cohort`: nothing was ticked, so the footer must not say so.
    expect(result.current.count).toEqual({
      kind: 'scoped',
      count: 2,
      noun: 'groups',
      from: 'the Groups list',
    });
  });

  it('states how many scoped ids the walk did not find, and invents no row for them', async () => {
    const api = makeApi();
    const { result } = render(api);

    act(() => result.current.selectEntity('groups'));
    act(() =>
      result.current.setIdScope({ ids: ['00gFAKE2', '00gFAKEgone'], from: 'the Groups list' }),
    );
    await act(async () => {
      await result.current.loadPreview();
    });

    expect((result.current.previewRows as { id: string }[]).map((g) => g.id)).toEqual(['00gFAKE2']);
    expect(result.current.idScopeMissing).toBe(1);
  });

  it('exports the whole walk when no scope was handed over', async () => {
    const api = makeApi();
    const { result } = render(api);

    act(() => result.current.selectEntity('groups'));
    await act(async () => {
      await result.current.loadPreview();
    });

    expect(result.current.previewRows).toHaveLength(3);
    expect(result.current.idScope).toBeNull();
  });

  it('drops the scope when another export is chosen', () => {
    const api = makeApi();
    const { result } = render(api);

    act(() => result.current.selectEntity('groups'));
    act(() => result.current.setIdScope({ ids: ['00gFAKE1'], from: 'the Groups list' }));
    act(() => result.current.selectEntity(rulesDescriptor.id));

    expect(result.current.idScope).toBeNull();
  });
});
