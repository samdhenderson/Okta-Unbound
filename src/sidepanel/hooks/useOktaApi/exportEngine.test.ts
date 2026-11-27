/**
 * @module hooks/useOktaApi/exportEngine.test
 * @description Unit tests for the descriptor-driven Export Engine data layer.
 *
 * Pins the non-UI behavior of {@link createExportEngineOperations}: `Link`-header
 * pagination, per-page zod validation (malformed rows dropped and counted), the
 * `maxRows` cap, cancellation between pages, transport-failure surfacing, the
 * cheap first-page `countRows` probe, the `from-selection` fan-out
 * (`fetchSelectionRows`: one request per tick, a 404 counted as missing, any
 * other failure failing the export), and `runExport`'s catalog-ordered CSV
 * projection + filename + fire-and-forget audit write. The transport
 * (`CoreApi`), the CSV download, and the audit store are mocked; validation runs
 * against the real `oktaUserListItemSchema`.
 */
import { OktaRequestError } from '@/shared/scheduler/requestResult';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createExportEngineOperations } from './exportEngine';
import type { CoreApi } from './core';
import type { EntityExport, ExportColumn } from '@/sidepanel/export/types';
import {
  OKTA_ERROR_TEXT_MAX,
  oktaUserListItemSchema,
  type OktaUserListItem,
} from '@/shared/schemas/okta';
import { OperationCancelledError } from '@/shared/scheduler/cancellation';
import { downloadCSV } from '@/shared/utils/csvUtils';
import { auditStore } from '@/shared/storage/auditStore';
import { makeFakeCore, FAKE_ADMIN, sequentialRunOperation } from '@/test/factories/coreApi';
import type { SelectionBasket } from '@/sidepanel/selection/selectionStore';
import type { RequestResult } from '@/shared/scheduler/types';

// Keep the real CSV assembly/filename helpers (we assert on their output), but
// stub the browser download so no DOM/object-URL work happens under test.
vi.mock('@/shared/utils/csvUtils', async (importActual) => {
  const actual = await importActual<typeof import('@/shared/utils/csvUtils')>();
  return { ...actual, downloadCSV: vi.fn() };
});

// The audit trail is fire-and-forget; mock it so we can assert the logged entry
// without touching IndexedDB.
vi.mock('@/shared/storage/auditStore', () => ({
  auditStore: { logOperation: vi.fn().mockResolvedValue(undefined) },
}));

const mockedDownloadCSV = vi.mocked(downloadCSV);
const mockedAuditStore = vi.mocked(auditStore);

/** Flush pending microtasks so the fire-and-forget audit write settles. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Build a schema-valid list-item user row with a fake, non-PII identifier. */
function makeUser(id: string, overrides: Record<string, unknown> = {}): OktaUserListItem {
  return {
    id,
    status: 'ACTIVE',
    created: '2026-01-02T00:00:00.000Z',
    lastLogin: '2026-02-03T00:00:00.000Z',
    profile: {
      login: `${id}@example.com`,
      email: `${id}@example.com`,
      firstName: 'Test',
      lastName: 'User',
    },
    ...overrides,
  } as OktaUserListItem;
}

/** A 3-column catalog with a `format` column, to prove formatting + catalog order. */
const catalog: ExportColumn<OktaUserListItem>[] = [
  { id: 'id', label: 'User ID', group: 'base', defaultEnabled: true, accessor: (u) => u.id },
  {
    id: 'status',
    label: 'Status',
    group: 'base',
    defaultEnabled: true,
    accessor: (u) => u.status,
    // Distinctive prefix so the assertion fails if the formatter is skipped.
    format: (v) => `status:${String(v)}`,
  },
  {
    id: 'email',
    label: 'Email',
    group: 'profile',
    defaultEnabled: true,
    accessor: (u) => u.profile?.email,
  },
];

/** Build an in-test whole-org descriptor over the real user list-item schema. */
function makeDescriptor(
  overrides: Partial<EntityExport<OktaUserListItem>> = {},
): EntityExport<OktaUserListItem> {
  return {
    id: 'users',
    displayName: 'My Users',
    icon: 'user',
    description: 'test descriptor',
    context: { kind: 'whole-org' },
    endpoint: '/api/v1/users',
    defaultQuery: { limit: 200 },
    schema: oktaUserListItemSchema,
    filter: { kind: 'none' },
    columnCatalog: catalog,
    ...overrides,
  };
}

/** A `rel="next"` Link header pointing at the given origin-relative path. */
function nextLink(path: string): string {
  return `<https://acme.okta.com${path}>; rel="next"`;
}

/** Build a fully-mocked CoreApi; override only what a test cares about. */
const makeCore = (overrides: Partial<CoreApi> = {}): CoreApi =>
  makeFakeCore({
    getCurrentUser: vi.fn().mockResolvedValue({ ...FAKE_ADMIN, id: '00uFAKEADMIN' }),
    ...overrides,
  });

beforeEach(() => {
  vi.clearAllMocks();
  mockedAuditStore.logOperation.mockResolvedValue(undefined);
});

describe('fetchAllRows pagination', () => {
  it('follows the rel="next" Link across pages, concatenates, and stops', async () => {
    const makeApiRequest = vi
      .fn()
      .mockResolvedValueOnce({
        success: true,
        data: [makeUser('00uFAKE1'), makeUser('00uFAKE2')],
        headers: { link: nextLink('/api/v1/users?after=cursor2') },
      })
      .mockResolvedValueOnce({
        success: true,
        data: [makeUser('00uFAKE3')],
        headers: {},
      });
    const core = makeCore({ makeApiRequest });
    const { fetchAllRows } = createExportEngineOperations(core);

    const result = await fetchAllRows(makeDescriptor(), '/api/v1/users?limit=200');

    expect(result.rows.map((r) => r.id)).toEqual(['00uFAKE1', '00uFAKE2', '00uFAKE3']);
    expect(result.dropped).toBe(0);
    expect(result.capped).toBe(false);
    // Two pages fetched, the second at the parsed origin-relative next path.
    expect(makeApiRequest).toHaveBeenCalledTimes(2);
    expect(makeApiRequest).toHaveBeenNthCalledWith(1, '/api/v1/users?limit=200', {
      method: 'GET',
      priority: 'low',
      reason: 'Export: My Users',
      logQuery: false,
      planId: 'fake-plan',
    });
    expect(makeApiRequest).toHaveBeenNthCalledWith(2, '/api/v1/users?after=cursor2', {
      method: 'GET',
      priority: 'low',
      reason: 'Export: My Users',
      logQuery: false,
      planId: 'fake-plan',
    });
  });

  it('drops malformed rows and counts them without failing the page', async () => {
    // One row is missing the required `id` — the lenient list parser drops it.
    const malformed = { status: 'ACTIVE', profile: makeUser('x').profile };
    const makeApiRequest = vi.fn().mockResolvedValueOnce({
      success: true,
      data: [makeUser('00uFAKE1'), malformed, makeUser('00uFAKE2')],
      headers: {},
    });
    const core = makeCore({ makeApiRequest });
    const { fetchAllRows } = createExportEngineOperations(core);

    const result = await fetchAllRows(makeDescriptor(), '/api/v1/users');

    expect(result.rows.map((r) => r.id)).toEqual(['00uFAKE1', '00uFAKE2']);
    expect(result.dropped).toBe(1);
  });

  it('caps rows at descriptor.maxRows and reports capped', async () => {
    const page = [1, 2, 3, 4, 5].map((n) => makeUser(`00uFAKE${n}`));
    const makeApiRequest = vi.fn().mockResolvedValueOnce({
      success: true,
      data: page,
      headers: { link: nextLink('/api/v1/users?after=more') },
    });
    const core = makeCore({ makeApiRequest });
    const { fetchAllRows } = createExportEngineOperations(core);

    const result = await fetchAllRows(makeDescriptor({ maxRows: 2 }), '/api/v1/users');

    expect(result.rows).toHaveLength(2);
    expect(result.capped).toBe(true);
    // The cap short-circuits pagination even though a next link was present.
    expect(makeApiRequest).toHaveBeenCalledTimes(1);
  });

  it('rejects with OperationCancelledError when cancelled between pages, discarding partial work', async () => {
    const checkCancelled = vi
      .fn()
      .mockImplementationOnce(() => {})
      .mockImplementationOnce(() => {
        throw new OperationCancelledError();
      });
    const makeApiRequest = vi.fn().mockResolvedValueOnce({
      success: true,
      data: [makeUser('00uFAKE1')],
      headers: { link: nextLink('/api/v1/users?after=cursor2') },
    });
    const core = makeCore({ makeApiRequest, checkCancelled });
    const { fetchAllRows } = createExportEngineOperations(core);

    await expect(fetchAllRows(makeDescriptor(), '/api/v1/users')).rejects.toBeInstanceOf(
      OperationCancelledError,
    );
    // Only the first page was fetched before the cancel tripped on iteration two.
    expect(makeApiRequest).toHaveBeenCalledTimes(1);
  });

  it('throws with the transport error when a page fails', async () => {
    const makeApiRequest = vi.fn().mockResolvedValueOnce({ success: false, error: 'rate limited' });
    const core = makeCore({ makeApiRequest });
    const { fetchAllRows } = createExportEngineOperations(core);

    // Retargeted (security review): the thrown error keeps the status, never Okta's text.
    const read = fetchAllRows(makeDescriptor(), '/api/v1/users');
    await expect(read).rejects.toBeInstanceOf(OktaRequestError);
    await expect(read).rejects.not.toThrow('rate limited');
  });
});

describe('countRows first-page probe', () => {
  it('returns the first-page count with hasMore:true when a next link exists', async () => {
    const makeApiRequest = vi.fn().mockResolvedValueOnce({
      success: true,
      data: [makeUser('00uFAKE1'), makeUser('00uFAKE2')],
      headers: { link: nextLink('/api/v1/users?after=cursor2') },
    });
    const core = makeCore({ makeApiRequest });
    const { countRows } = createExportEngineOperations(core);

    expect(await countRows(makeDescriptor(), '/api/v1/users')).toEqual({
      kind: 'counted',
      count: 2,
      hasMore: true,
    });
    // A single page is probed regardless of pagination.
    expect(makeApiRequest).toHaveBeenCalledTimes(1);
  });

  it('reports hasMore:false when there is no next link', async () => {
    const makeApiRequest = vi.fn().mockResolvedValueOnce({
      success: true,
      data: [makeUser('00uFAKE1')],
      headers: {},
    });
    const core = makeCore({ makeApiRequest });
    const { countRows } = createExportEngineOperations(core);

    expect(await countRows(makeDescriptor(), '/api/v1/users')).toEqual({
      kind: 'counted',
      count: 1,
      hasMore: false,
    });
  });

  it('reports count:0 for an empty page (a filter typo)', async () => {
    const makeApiRequest = vi.fn().mockResolvedValueOnce({ success: true, data: [], headers: {} });
    const core = makeCore({ makeApiRequest });
    const { countRows } = createExportEngineOperations(core);

    expect(await countRows(makeDescriptor(), '/api/v1/users')).toEqual({
      kind: 'counted',
      count: 0,
      hasMore: false,
    });
  });

  it('counts rows Okta matched even when the schema drops one', async () => {
    const makeApiRequest = vi.fn().mockResolvedValueOnce({
      success: true,
      data: [makeUser('00uFAKE1'), { not: 'a user' }],
      headers: {},
    });
    const { countRows } = createExportEngineOperations(makeCore({ makeApiRequest }));
    expect(await countRows(makeDescriptor(), '/api/v1/users')).toEqual({
      kind: 'counted',
      count: 2,
      hasMore: false,
    });
  });

  it('keeps the filter values out of the request log', async () => {
    const makeApiRequest = vi.fn().mockResolvedValueOnce({ success: true, data: [], headers: {} });
    const { countRows } = createExportEngineOperations(makeCore({ makeApiRequest }));
    await countRows(makeDescriptor(), '/api/v1/users?search=profile.email%20eq%20%22x%22');
    expect(makeApiRequest.mock.calls[0][1]).toMatchObject({ logQuery: false });
  });

  it('reports a transport failure as failed, not as a count and not as a rejection', async () => {
    for (const status of [0, 401, 403, 429, 500]) {
      const makeApiRequest = vi
        .fn()
        .mockResolvedValueOnce({ success: false, status, error: 'boom' });
      const { countRows } = createExportEngineOperations(makeCore({ makeApiRequest }));
      expect(await countRows(makeDescriptor(), '/api/v1/users')).toEqual({ kind: 'failed' });
    }
  });

  it('reports a page that is not a list as failed rather than as zero matches', async () => {
    const makeApiRequest = vi.fn().mockResolvedValueOnce({ success: true, data: {}, headers: {} });
    const { countRows } = createExportEngineOperations(makeCore({ makeApiRequest }));
    expect(await countRows(makeDescriptor(), '/api/v1/users')).toEqual({ kind: 'failed' });
  });

  it('surfaces Okta’s 400 as a rejection carrying its summary and causes', async () => {
    const makeApiRequest = vi.fn().mockResolvedValueOnce({
      success: false,
      status: 400,
      error: 'Invalid search criteria.',
      errorCauses: ['Invalid search criteria: unsupported attribute lastLogin.'],
    });
    const { countRows } = createExportEngineOperations(makeCore({ makeApiRequest }));
    expect(await countRows(makeDescriptor(), '/api/v1/users')).toEqual({
      kind: 'rejected',
      summary: 'Invalid search criteria.',
      causes: ['Invalid search criteria: unsupported attribute lastLogin.'],
    });
  });

  it('drops causes that fail the boundary shape, and bounds the summary', async () => {
    const makeApiRequest = vi.fn().mockResolvedValueOnce({
      success: false,
      status: 400,
      error: 'x'.repeat(5000),
      errorCauses: [{ errorSummary: '<img src=x onerror=alert(1)>' }, 42],
    });
    const { countRows } = createExportEngineOperations(makeCore({ makeApiRequest }));
    const outcome = await countRows(makeDescriptor(), '/api/v1/users');
    expect(outcome.kind).toBe('rejected');
    if (outcome.kind !== 'rejected') return;
    expect(outcome.causes).toEqual([]);
    expect(outcome.summary.length).toBeLessThanOrEqual(OKTA_ERROR_TEXT_MAX);
  });
});

describe('runExport CSV projection + audit', () => {
  it('downloads a catalog-ordered, formatted CSV and logs one success audit entry', async () => {
    const core = makeCore();
    const { runExport } = createExportEngineOperations(core);
    const rows = [makeUser('00uFAKE1'), makeUser('00uFAKE2')];

    await runExport({
      descriptor: makeDescriptor(),
      rows,
      // Deliberately reversed and a subset: output must follow catalog order
      // (id, status) and exclude the un-enabled `email` column.
      enabledColumnIds: ['status', 'id'],
    });
    await flush();

    expect(mockedDownloadCSV).toHaveBeenCalledTimes(1);
    const [csv, filename] = mockedDownloadCSV.mock.calls[0];
    const lines = csv.split('\n');
    expect(lines[0]).toBe('User ID,Status');
    // Formatter ran (`status:` prefix) and email is absent.
    expect(lines[1]).toBe('00uFAKE1,status:ACTIVE');
    expect(lines[2]).toBe('00uFAKE2,status:ACTIVE');
    // <stem>-<id>-<date>.csv, stem from the descriptor displayName.
    expect(filename).toMatch(/^my_users-users-\d{4}-\d{2}-\d{2}\.csv$/);

    expect(mockedAuditStore.logOperation).toHaveBeenCalledTimes(1);
    const entry = mockedAuditStore.logOperation.mock.calls[0][0];
    expect(entry.action).toBe('export');
    expect(entry.result).toBe('success');
    expect(entry.details.usersSucceeded).toBe(rows.length);
  });

  it('folds a contextLabel into the filename stem', async () => {
    const core = makeCore();
    const { runExport } = createExportEngineOperations(core);

    await runExport({
      descriptor: makeDescriptor(),
      rows: [makeUser('00uFAKE1')],
      enabledColumnIds: ['id'],
      contextLabel: 'Sales Team',
    });
    await flush();

    const [, filename] = mockedDownloadCSV.mock.calls[0];
    expect(filename).toMatch(/^sales_team-users-\d{4}-\d{2}-\d{2}\.csv$/);
  });
});

/** A basket of `count` ticked users, in pick order, with fake identifiers. */
function userBasket(count: number): SelectionBasket {
  return {
    picked: Array.from({ length: count }, (_, i) => ({
      kind: 'user' as const,
      id: `00uFAKE${i}`,
      name: `Ticked ${i}`,
      pickedAt: i,
    })),
  };
}

/** A from-selection descriptor over the same schema/catalog as the whole-org one. */
function makeSelectionDescriptor(
  overrides: Partial<EntityExport<OktaUserListItem>> = {},
): EntityExport<OktaUserListItem> {
  return makeDescriptor({
    id: 'users-selected',
    displayName: 'My Selected Users',
    endpoint: undefined,
    defaultQuery: {},
    context: {
      kind: 'from-selection',
      kinds: ['user'],
      label: 'users',
      rows: 'entity',
      endpoint: (ref) => `/api/v1/users/${ref.id}`,
      identity: (u) => u.id,
    },
    ...overrides,
  });
}

describe('fetchSelectionRows', () => {
  it('issues exactly one request per ticked entity, over runOperation', async () => {
    const makeApiRequest = vi.fn(async (endpoint: string): Promise<RequestResult> => ({
      success: true,
      data: makeUser(endpoint.split('/').pop() as string),
      headers: {},
    }));
    const core = makeFakeCore({ makeApiRequest, runOperation: sequentialRunOperation() });
    const { fetchSelectionRows } = createExportEngineOperations(core);

    const result = await fetchSelectionRows(makeSelectionDescriptor(), userBasket(5));

    expect(makeApiRequest).toHaveBeenCalledTimes(5);
    expect(makeApiRequest.mock.calls.map(([endpoint]) => endpoint)).toEqual([
      '/api/v1/users/00uFAKE0',
      '/api/v1/users/00uFAKE1',
      '/api/v1/users/00uFAKE2',
      '/api/v1/users/00uFAKE3',
      '/api/v1/users/00uFAKE4',
    ]);
    expect(result.rows.map((row) => row.id)).toEqual([
      '00uFAKE0',
      '00uFAKE1',
      '00uFAKE2',
      '00uFAKE3',
      '00uFAKE4',
    ]);
    expect(result.requested).toBe(5);
    expect(result.missing).toEqual([]);
  });

  it('counts a ticked entity that 404s as missing, with its true count', async () => {
    const makeApiRequest = vi.fn(async (endpoint: string): Promise<RequestResult> =>
      endpoint.endsWith('00uFAKE1') || endpoint.endsWith('00uFAKE2')
        ? { success: false, status: 404, error: 'Not found' }
        : { success: true, data: makeUser(endpoint.split('/').pop() as string), headers: {} },
    );
    const core = makeFakeCore({ makeApiRequest, runOperation: sequentialRunOperation() });
    const { fetchSelectionRows } = createExportEngineOperations(core);

    const result = await fetchSelectionRows(makeSelectionDescriptor(), userBasket(4));

    expect(result.requested).toBe(4);
    expect(result.rows).toHaveLength(2);
    expect(result.missing).toEqual([
      { kind: 'user', id: '00uFAKE1' },
      { kind: 'user', id: '00uFAKE2' },
    ]);
  });

  it('fails the whole export when a tick fails for a reason that is not "gone"', async () => {
    const makeApiRequest = vi
      .fn()
      .mockResolvedValue({ success: false, status: 401, error: 'Session expired' });
    const core = makeFakeCore({ makeApiRequest, runOperation: sequentialRunOperation() });
    const { fetchSelectionRows } = createExportEngineOperations(core);

    // Retargeted (security review): the thrown error keeps the status, never Okta's text.
    await expect(
      fetchSelectionRows(makeSelectionDescriptor(), userBasket(2)),
    ).rejects.toMatchObject({ status: 401 });
  });

  it('walks each list tick and de-duplicates across ticks by the declared identity', async () => {
    const listDescriptor = makeSelectionDescriptor({
      id: 'group-memberships-selected',
      context: {
        kind: 'from-selection',
        kinds: ['group'],
        label: 'groups',
        rows: 'list',
        endpoint: (ref) => `/api/v1/groups/${ref.id}/users`,
        query: { limit: 200 },
        identity: (u) => u.id,
      },
    });
    const makeApiRequest = vi.fn(async (endpoint: string): Promise<RequestResult> => {
      if (endpoint.includes('00gFAKE0') && !endpoint.includes('after')) {
        return {
          success: true,
          data: [makeUser('00uSHARED')],
          headers: { link: nextLink('/api/v1/groups/00gFAKE0/users?after=p2') },
        };
      }
      if (endpoint.includes('after=p2')) {
        return { success: true, data: [makeUser('00uONLY0')], headers: {} };
      }
      // The second ticked group returns a member the first already produced.
      return { success: true, data: [makeUser('00uSHARED')], headers: {} };
    });
    const core = makeFakeCore({ makeApiRequest, runOperation: sequentialRunOperation() });
    const { fetchSelectionRows } = createExportEngineOperations(core);

    const result = await fetchSelectionRows(listDescriptor, {
      picked: [
        { kind: 'group', id: '00gFAKE0', name: 'A', pickedAt: 1 },
        { kind: 'group', id: '00gFAKE1', name: 'B', pickedAt: 2 },
      ],
    });

    // 2 pages for the first tick + 1 for the second.
    expect(makeApiRequest).toHaveBeenCalledTimes(3);
    expect(result.rows.map((row) => row.id)).toEqual(['00uSHARED', '00uONLY0']);
    expect(result.duplicates).toBe(1);
    expect(result.requested).toBe(2);
  });

  it('issues nothing when the partition is empty', async () => {
    const makeApiRequest = vi.fn();
    const runOperation = sequentialRunOperation();
    const core = makeFakeCore({ makeApiRequest, runOperation });
    const { fetchSelectionRows } = createExportEngineOperations(core);

    const result = await fetchSelectionRows(makeSelectionDescriptor(), { picked: [] });

    expect(makeApiRequest).not.toHaveBeenCalled();
    expect(runOperation).not.toHaveBeenCalled();
    expect(result).toEqual({
      rows: [],
      requested: 0,
      missing: [],
      duplicates: 0,
      fetched: 0,
      dropped: 0,
      capped: false,
    });
  });
});

describe('runExport names a selection-scoped file for its cohort', () => {
  it('stamps the tick count into the filename', async () => {
    const core = makeCore();
    const { runExport } = createExportEngineOperations(core);

    await runExport({
      descriptor: makeSelectionDescriptor(),
      rows: [makeUser('00uFAKE0')],
      enabledColumnIds: ['id'],
      selection: { requested: 3, missing: 0 },
    });
    await flush();

    const [, filename] = mockedDownloadCSV.mock.calls[0];
    expect(filename).toMatch(/^my_selected_users-users-selected-3-ticked-\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it('stamps the shortfall too, so a short file is identifiable before it is opened', async () => {
    const core = makeCore();
    const { runExport } = createExportEngineOperations(core);

    await runExport({
      descriptor: makeSelectionDescriptor(),
      rows: [makeUser('00uFAKE0')],
      enabledColumnIds: ['id'],
      selection: { requested: 3, missing: 2 },
    });
    await flush();

    const [, filename] = mockedDownloadCSV.mock.calls[0];
    expect(filename).toMatch(
      /^my_selected_users-users-selected-3-ticked-2-missing-\d{4}-\d{2}-\d{2}\.csv$/,
    );
  });
});
