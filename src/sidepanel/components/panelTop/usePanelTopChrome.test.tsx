import React, { useEffect } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OktaPageContext } from '../../hooks/useOktaPageContext';
import type { UseEntityHandoffReturn } from '../../hooks/useEntityHandoff';
import type { OrgEntityIndex } from '../../hooks/useOrgEntityIndex';
import {
  PanelAddressProvider,
  usePublishAddress,
  type PanelAddress,
} from '../../contexts/PanelAddressContext';
import { OktaIntentProvider, useOktaIntent } from '../../contexts/OktaIntentContext';
import type { TabType } from '../../tabs';
import type { PanelTopIntroPhase } from './usePanelTopMark';
import type { SchedulerState } from '../../../shared/scheduler/types';
import { TRAFFIC_HOLD_MS, trafficOf, usePanelTopChrome } from './usePanelTopChrome';

const sessionExpiry = vi.hoisted(() => ({ expired: false }));
vi.mock('../../hooks/useSessionExpiry', () => ({
  useSessionExpiry: () => sessionExpiry.expired,
}));

interface CollectionFlags {
  isSyncing: boolean;
  error: string | null;
}
const snapshot = vi.hoisted(() => ({
  flags: {} as Record<'groups' | 'rules' | 'apps' | 'appGroups', CollectionFlags>,
}));
vi.mock('../../contexts/OrgEntityIndexContext', () => ({
  useOrgEntityIndex: () => snapshot.flags as unknown as OrgEntityIndex,
}));

const IDLE: CollectionFlags = { isSyncing: false, error: null };

/** Only the fields the Okta context reads; the rest of the scheduler state is irrelevant here. */
type Traffic = Pick<SchedulerState, 'status' | 'activeRequests' | 'queueLength'>;
const QUIET: Traffic = { status: 'idle', activeRequests: 0, queueLength: 0 };
const scheduler = vi.hoisted(() => ({ state: null as unknown }));
vi.mock('../../contexts/SchedulerContext', () => ({
  useScheduler: () => ({ state: scheduler.state }),
}));
const setTraffic = (traffic: Partial<Traffic>) => {
  scheduler.state = { ...QUIET, ...traffic };
};

function makePage(overrides: Partial<OktaPageContext> = {}): OktaPageContext {
  return {
    pageType: 'unknown',
    groupInfo: null,
    userInfo: null,
    appInfo: null,
    policyInfo: null,
    connectionStatus: 'connected',
    targetTabId: 7,
    error: null,
    isLoading: false,
    landedProbes: 1,
    refetch: vi.fn(async () => {}),
    oktaOrigin: 'https://example.okta.com',
    ...overrides,
  };
}

function makeHandoff(overrides: Partial<UseEntityHandoffReturn> = {}): UseEntityHandoffReturn {
  return { offer: null, accept: vi.fn(), dismiss: vi.fn(), ...overrides };
}

const GROUP_ADDRESS: PanelAddress = {
  tabId: 'groups',
  section: 'Groups',
  trail: [],
  name: 'Engineering',
  id: '00gFAKE0000000001',
  link: { type: 'group', id: '00gFAKE0000000001' },
};

interface Props {
  page?: OktaPageContext;
  activeTab?: TabType;
  targetTabId?: number | null;
  handoff?: UseEntityHandoffReturn;
  menuOpen?: boolean;
  introPhase?: PanelTopIntroPhase;
  entry?: PanelAddress | null;
  /** An Okta action somewhere in the tree has focus. */
  pointing?: boolean;
}

/** The hook under test, with a real publisher beside it standing in for the active tab. */
function useHarness({
  page = makePage(),
  activeTab = 'groups',
  targetTabId = 7,
  handoff = makeHandoff(),
  menuOpen = false,
  introPhase = 'done',
  entry = null,
  pointing = false,
}: Props) {
  usePublishAddress(entry, true);
  const intent = useOktaIntent();
  useEffect(() => (pointing ? intent.onFocus() : intent.onBlur()), [pointing, intent]);
  return usePanelTopChrome({ page, activeTab, targetTabId, handoff, menuOpen, introPhase });
}

function renderChrome(initial: Props = {}) {
  return renderHook((props: Props) => useHarness(props), {
    initialProps: initial,
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <OktaIntentProvider>
        <PanelAddressProvider>{children}</PanelAddressProvider>
      </OktaIntentProvider>
    ),
  });
}

beforeEach(() => {
  sessionExpiry.expired = false;
  snapshot.flags = { groups: IDLE, rules: IDLE, apps: IDLE, appGroups: IDLE };
  scheduler.state = QUIET;
});

describe('usePanelTopChrome session', () => {
  it('reports signed-out after a 401 even while the tab is connected', () => {
    sessionExpiry.expired = true;
    const { result } = renderChrome({ page: makePage({ connectionStatus: 'connected' }) });
    expect(result.current.session).toBe('signed-out');
  });

  it('reports live while connected', () => {
    const { result } = renderChrome({ page: makePage({ connectionStatus: 'connected' }) });
    expect(result.current.session).toBe('live');
  });

  it('reports connecting while the connection is being established', () => {
    const { result } = renderChrome({ page: makePage({ connectionStatus: 'connecting' }) });
    expect(result.current.session).toBe('connecting');
  });

  it('reports connecting while the page context is still loading after an error', () => {
    const { result } = renderChrome({
      page: makePage({ connectionStatus: 'error', isLoading: true }),
    });
    expect(result.current.session).toBe('connecting');
  });

  it('reports no-tab when the connection failed and there is no Okta tab', () => {
    const { result } = renderChrome({
      page: makePage({ connectionStatus: 'error', targetTabId: null }),
      targetTabId: null,
    });
    expect(result.current.session).toBe('no-tab');
  });

  it('reports unreachable when the connection failed but an Okta tab exists', () => {
    const { result } = renderChrome({
      page: makePage({ connectionStatus: 'error' }),
      targetTabId: 7,
    });
    expect(result.current.session).toBe('unreachable');
  });
});

describe('usePanelTopChrome Okta context and Menu glyph', () => {
  it('shows the dot when the Okta tab does not answer', () => {
    const { result } = renderChrome({ page: makePage({ connectionStatus: 'error' }) });
    expect(result.current.okta).toMatchObject({ status: 'unreachable', formation: 'dot' });
  });

  it('ripples the Okta ring while the Okta tab is being detected', () => {
    const { result } = renderChrome({ page: makePage({ connectionStatus: 'connecting' }) });
    expect(result.current.okta).toMatchObject({ status: 'connecting', formation: 'ripple' });
  });

  it('rests while connected and idle: the glyph is the U, the Okta ring is still', () => {
    const { result } = renderChrome();
    expect(result.current.mark).toMatchObject({ formation: 'u', color: 'neutral-900' });
    expect(result.current.okta).toMatchObject({ status: 'live', formation: 'logo' });
  });

  it('blooms the glyph in primary while the intro spreads, and settles when it is done', () => {
    const { result, rerender } = renderChrome({ introPhase: 'spread' });
    expect(result.current.mark).toMatchObject({ formation: 'bloom', color: 'primary' });

    rerender({ introPhase: 'done' });
    expect(result.current.mark).toMatchObject({ formation: 'u', color: 'neutral-900' });
  });

  it('raises the Okta ring while an Okta action is pointed at, and lowers it after', () => {
    const { result, rerender } = renderChrome();
    rerender({ pointing: true });
    expect(result.current.okta.raised).toBe(true);
    rerender({ pointing: false });
    expect(result.current.okta.raised).toBe(false);
  });

  it.each(['groups', 'rules', 'apps', 'appGroups'] as const)(
    'rolls the Okta ring while the %s snapshot is syncing',
    (collection) => {
      snapshot.flags = { ...snapshot.flags, [collection]: { isSyncing: true, error: null } };
      const { result } = renderChrome();
      expect(result.current.okta.formation).toBe('roll');
    },
  );

  it.each(['groups', 'rules', 'apps', 'appGroups'] as const)(
    'says "Sync failed" when the %s snapshot failed, and leaves the glyph at rest',
    (collection) => {
      snapshot.flags = { ...snapshot.flags, [collection]: { isSyncing: false, error: 'boom' } };
      const { result } = renderChrome();
      expect(result.current.okta).toMatchObject({ status: 'sync-failed', tone: 'danger' });
      expect(result.current.mark).toMatchObject({ formation: 'u', color: 'neutral-900' });
    },
  );

  it('rolls the Okta ring while requests to Okta are in flight', () => {
    setTraffic({ status: 'processing', activeRequests: 2 });
    const { result } = renderChrome();
    expect(result.current.okta).toMatchObject({ status: 'live', formation: 'roll' });
  });

  it('says "Throttled" and rolls slowly in amber while the scheduler is throttled', () => {
    setTraffic({ status: 'throttled', activeRequests: 1 });
    const { result } = renderChrome();
    expect(result.current.okta).toMatchObject({
      status: 'throttled',
      tone: 'warning',
      formation: 'roll',
    });
  });

  it('says "Rate limited" and ripples in amber while the scheduler waits out a cooldown', () => {
    setTraffic({ status: 'cooldown' });
    const { result } = renderChrome();
    expect(result.current.okta).toMatchObject({
      status: 'rate-limited',
      tone: 'warning',
      formation: 'ripple',
    });
  });

  describe('after a burst of Okta traffic', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('keeps the ring rolling for the hold time, so a quick request is a whole gesture', () => {
      const { result, rerender } = renderChrome();
      expect(result.current.okta.formation).toBe('logo');

      setTraffic({ status: 'processing', activeRequests: 1 });
      rerender({});
      expect(result.current.okta.formation).toBe('roll');

      setTraffic({});
      rerender({});
      act(() => vi.advanceTimersByTime(TRAFFIC_HOLD_MS - 1));
      expect(result.current.okta.formation).toBe('roll');

      act(() => vi.advanceTimersByTime(1));
      expect(result.current.okta.formation).toBe('logo');
    });
  });

  it('leaves the glyph at rest on an address change: it reports neither subject', () => {
    const { result, rerender } = renderChrome();
    rerender({ entry: GROUP_ADDRESS });
    expect(result.current.mark).toMatchObject({ formation: 'u', color: 'neutral-900' });
  });
});

describe('usePanelTopChrome address', () => {
  it('falls back to the active section label when nothing is published', () => {
    const { result } = renderChrome({ activeTab: 'rules' });
    expect(result.current.published).toBeNull();
    expect(result.current.address.section).toBe('Rules');
  });

  it('reads the published address of the active tab', () => {
    const { result } = renderChrome({ entry: GROUP_ADDRESS });
    expect(result.current.published).toEqual(GROUP_ADDRESS);
    expect(result.current.address.section).toBe('Groups');
    expect(result.current.address.name).toBe('Engineering');
  });
});

describe('usePanelTopChrome offer', () => {
  it('opens when the Okta tab moves to an entity the panel is not showing, and Show here accepts', () => {
    const accept = vi.fn();
    const { result, rerender } = renderChrome({
      entry: GROUP_ADDRESS,
      handoff: makeHandoff({ accept }),
    });
    expect(result.current.offer.phase).toBe('none');

    rerender({
      entry: GROUP_ADDRESS,
      handoff: makeHandoff({
        accept,
        offer: { kind: 'group', id: '00gFAKE0000000002', name: 'Contractors' },
      }),
    });
    expect(result.current.offer.phase).toBe('open');
    expect(result.current.offer.entity?.name).toBe('Contractors');

    act(() => result.current.offer.showHere());
    expect(accept).toHaveBeenCalledTimes(1);
    expect(result.current.offer.phase).toBe('none');
  });

  it('stays closed when the Okta tab moves to the entity the panel already shows', () => {
    const { result, rerender } = renderChrome({ entry: GROUP_ADDRESS });
    rerender({
      entry: GROUP_ADDRESS,
      handoff: makeHandoff({
        offer: { kind: 'group', id: '00gFAKE0000000001', name: 'Engineering' },
      }),
    });
    expect(result.current.offer.phase).toBe('none');
  });
});

describe('trafficOf', () => {
  it('reads no scheduler state as idle', () => {
    expect(trafficOf(null)).toBe('idle');
  });

  it.each([
    [{ status: 'idle', activeRequests: 0, queueLength: 0 }, 'idle'],
    [{ status: 'paused', activeRequests: 0, queueLength: 0 }, 'idle'],
    [{ status: 'processing', activeRequests: 0, queueLength: 0 }, 'busy'],
    [{ status: 'idle', activeRequests: 1, queueLength: 0 }, 'busy'],
    [{ status: 'idle', activeRequests: 0, queueLength: 3 }, 'busy'],
    [{ status: 'throttled', activeRequests: 1, queueLength: 0 }, 'throttled'],
    [{ status: 'cooldown', activeRequests: 0, queueLength: 2 }, 'cooldown'],
  ] as const)('reads %o as %s', (traffic, expected) => {
    expect(trafficOf(traffic as unknown as SchedulerState)).toBe(expected);
  });
});
