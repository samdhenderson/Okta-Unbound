/**
 * Tests for OrgEntityIndexContext — the panel's single mount of the org snapshot
 * index.
 *
 * The subject is a **count**, not a rendering: `useOrgEntityIndexSource` opens four
 * `useOrgSnapshot` reads and four `snapshotUpdated` listeners, and rendering both
 * real consumers (Home and the launchpad's search) together must open exactly one set.
 *
 * `useOrgSnapshot` is mocked and is also the instrument — the call count is the
 * assertion. `useOktaApi` is mocked so no scheduler context is dragged in.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render } from '@testing-library/react';
import type { UseOrgSnapshotResult } from '../cache/useOrgSnapshot';

const useOrgSnapshot = vi.fn();
vi.mock('../cache/useOrgSnapshot', () => ({
  useOrgSnapshot: (...args: unknown[]) => useOrgSnapshot(...args),
}));

vi.mock('../hooks/useOktaApi', () => ({
  useOktaApi: () => ({}),
}));

const { OrgEntityIndexProvider, useOrgEntityIndex } = await import('./OrgEntityIndexContext');
const { default: HomeTab } = await import('../components/HomeTab');
const { useLaunchpadSearch } = await import('../components/panelTop/useLaunchpadSearch');

/** The launchpad's data half, mounted closed the way the shell mounts it at rest. */
const ClosedLaunchpadSearch = () => {
  useLaunchpadSearch({
    enabled: false,
    query: '',
    recents: NO_ENTITIES,
    commands: NO_COMMANDS,
    targetTabId: 1,
    oktaOrigin: ORIGIN,
  });
  return null;
};

const ORIGIN = 'https://example.okta.com';
const NO_ENTITIES: never[] = [];
const NO_COMMANDS: never[] = [];

/** The four collections one mount of the index reads. */
const COLLECTIONS = ['groups', 'rules', 'apps', 'appGroups'];

/** An empty snapshot handle — the cases here count reads, they do not read rows. */
function emptySnapshot(): UseOrgSnapshotResult<never> {
  return {
    rows: [],
    records: [],
    isReading: false,
    complete: true,
    lastFullWalkAt: 1,
    isSyncing: false,
    lastError: null,
    lastStatus: null,
    refresh: vi.fn(),
  } as unknown as UseOrgSnapshotResult<never>;
}

/** Which collections `useOrgSnapshot` was asked for, in call order. */
const requested = (): string[] => useOrgSnapshot.mock.calls.map((call) => call[0] as string);

beforeEach(() => {
  useOrgSnapshot.mockReset();
  // One handle per collection, reused across renders: the real hook's result is
  // stable while nothing changes, and an unstable stub would loop every consumer
  // memoized on the index.
  const handles = new Map<string, UseOrgSnapshotResult<never>>();
  useOrgSnapshot.mockImplementation((collection: string) => {
    const held = handles.get(collection) ?? emptySnapshot();
    handles.set(collection, held);
    return held;
  });
});

/**
 * Home and the launchpad's search, mounted together the way the shell mounts them. `act` is
 * awaited because Home's working-set store resolves after mount.
 */
async function renderShell({ enabled = true }: { enabled?: boolean } = {}) {
  await act(async () => {
    render(
      <OrgEntityIndexProvider oktaOrigin={ORIGIN} targetTabId={1} enabled={enabled}>
        <HomeTab
          isActive
          targetTabId={1}
          oktaOrigin={ORIGIN}
          firstRun={{
            greeting: 'played',
            invite: 'answered',
            markPlayed: vi.fn(),
            dismissInvite: vi.fn(),
            openGuide: vi.fn(),
            browseGuide: vi.fn(),
            replay: vi.fn(),
          }}
        />
        <ClosedLaunchpadSearch />
      </OrgEntityIndexProvider>,
    );
  });
}

describe('OrgEntityIndexProvider', () => {
  it('opens one set of snapshot reads for Home and the launchpad together', async () => {
    await renderShell();

    // Four collections, each asked for exactly once — not once per surface.
    expect(requested().sort()).toEqual([...COLLECTIONS].sort());
    for (const collection of COLLECTIONS) {
      expect(requested().filter((name) => name === collection)).toHaveLength(1);
    }
  });

  it('scopes every read to the provider’s origin and tab', async () => {
    await renderShell();

    for (const call of useOrgSnapshot.mock.calls) {
      expect(call[1]).toBe(ORIGIN);
      expect(call[2]).toBe(1);
    }
  });

  it('passes its own enabled through, so a closed launchpad on a hidden Home syncs nothing', async () => {
    await renderShell({ enabled: false });

    for (const call of useOrgSnapshot.mock.calls) {
      expect(call[3]).toEqual({ enabled: false });
    }
  });
});

describe('useOrgEntityIndex', () => {
  it('throws outside a provider rather than answering from an empty index', () => {
    const Consumer = () => {
      useOrgEntityIndex();
      return null;
    };
    // React logs the thrown render error; the assertion is the throw itself.
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Consumer />)).toThrow(/OrgEntityIndexProvider/);
    consoleError.mockRestore();
  });
});
