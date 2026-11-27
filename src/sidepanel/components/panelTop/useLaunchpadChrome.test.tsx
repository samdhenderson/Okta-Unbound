import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UseEntityHandoffReturn } from '../../hooks/useEntityHandoff';
import type { UseWorkingSetResult } from '../../hooks/useWorkingSet';
import type { PanelAddress } from '../../contexts/PanelAddressContext';
import type { WorkingSetRef } from '../../../shared/storage/workingSetStore';
import type { PanelTopChrome } from './usePanelTopChrome';
import type { OktaSession } from './resolveOktaContext';
import type { UseLaunchpadSearchResult } from './useLaunchpadSearch';
import { toPanelTopAddress } from './panelTopAddress';
import { useLaunchpadChrome, type UseLaunchpadChromeOptions } from './useLaunchpadChrome';

const workingSet = vi.hoisted(() => ({
  recent: [] as WorkingSetRef[],
  pinned: false,
  togglePin: vi.fn(),
}));
vi.mock('../../hooks/useWorkingSet', () => ({
  useWorkingSet: (): UseWorkingSetResult => ({
    pinned: [],
    recent: workingSet.recent,
    isReading: false,
    isPinned: () => workingSet.pinned,
    togglePin: workingSet.togglePin,
    forget: vi.fn(),
    restorePin: vi.fn(),
  }),
}));

const clipboard = vi.hoisted(() => ({ copy: vi.fn() }));
vi.mock('../../hooks/useCopyToClipboard', () => ({
  useCopyToClipboard: () => ({ copy: clipboard.copy, copied: false }),
}));

vi.mock('./useLaunchpadSearch', () => ({
  useLaunchpadSearch: (): UseLaunchpadSearchResult => ({
    groups: [],
    status: 'idle',
    error: null,
    failure: null,
    retry: () => {},
    sourceNotes: [],
    minChars: 2,
    submitId: () => {},
    openEntity: () => {},
  }),
}));

const ORIGIN = 'https://example.okta.com';
const GROUP_ID = '00gFAKE0000000001';

const GROUP_ADDRESS: PanelAddress = {
  tabId: 'groups',
  section: 'Groups',
  trail: [],
  name: 'Engineering',
  id: GROUP_ID,
  link: { type: 'group', id: GROUP_ID },
};

const RULE_ADDRESS: PanelAddress = {
  tabId: 'rules',
  section: 'Rules',
  trail: [],
  name: 'Engineers by department',
  id: '0prFAKE0000000001',
};

const GROUPS_ROOT: PanelAddress = { tabId: 'groups', section: 'Groups', trail: [] };

function makeChrome(published: PanelAddress | null, session: OktaSession = 'live'): PanelTopChrome {
  const address = toPanelTopAddress(published, published?.tabId ?? 'home');
  return {
    published,
    address,
    addressKey: `${published?.tabId ?? 'home'}:${address.id ?? address.name ?? ''}`,
    session,
    mark: { formation: 'u', color: 'neutral-900', scale: 1, rollSpeed: undefined },
    okta: {
      status: 'live',
      tone: 'live',
      formation: 'logo',
      rollSpeed: undefined,
      raised: false,
    },
    offer: { phase: 'none', entity: null, showHere: () => {} },
  };
}

function makeHandoff(): UseEntityHandoffReturn {
  return { offer: null, accept: vi.fn(), dismiss: vi.fn() };
}

function renderLaunchpad(overrides: Partial<UseLaunchpadChromeOptions> = {}) {
  const options: UseLaunchpadChromeOptions = {
    chrome: makeChrome(GROUP_ADDRESS),
    open: true,
    query: '',
    targetTabId: 7,
    oktaOrigin: ORIGIN,
    handoff: makeHandoff(),
    onReconnect: vi.fn(),
    onOpenGuide: vi.fn(),
    onReplayWelcome: vi.fn(),
    ...overrides,
  };
  return { ...renderHook(() => useLaunchpadChrome(options)), options };
}

const labels = (verbs: ReadonlyArray<{ label: string }>) => verbs.map((v) => v.label);

/** Run the verb labelled `label`; fails the test when it is absent. */
function runAction(verbs: ReadonlyArray<{ label: string; run: () => void }>, label: string) {
  const verb = verbs.find((v) => v.label === label);
  if (!verb) throw new Error(`no "${label}" action`);
  verb.run();
}

beforeEach(() => {
  workingSet.recent = [];
  workingSet.pinned = false;
  workingSet.togglePin.mockReset();
  clipboard.copy.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useLaunchpadChrome actions', () => {
  it('offers open, copy and pin on a group rung with a known org', () => {
    const { result } = renderLaunchpad();
    expect(labels(result.current.actions)).toEqual([
      'Open in new tab',
      'Copy console link',
      'Pin to working set',
    ]);
    expect(result.current.actionsLabel).toBe('Engineering');
  });

  it('opens the Admin Console page in a new tab without an opener', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { result } = renderLaunchpad();
    runAction(result.current.actions, 'Open in new tab');
    expect(open).toHaveBeenCalledWith(
      `${ORIGIN}/admin/group/${GROUP_ID}`,
      '_blank',
      'noopener,noreferrer',
    );
  });

  it('copies the Admin Console link', () => {
    const { result } = renderLaunchpad();
    runAction(result.current.actions, 'Copy console link');
    expect(clipboard.copy).toHaveBeenCalledWith(`${ORIGIN}/admin/group/${GROUP_ID}`);
  });

  it('toggles the pin with the entity kind, id and name', () => {
    const { result } = renderLaunchpad();
    runAction(result.current.actions, 'Pin to working set');
    expect(workingSet.togglePin).toHaveBeenCalledWith({
      kind: 'group',
      id: GROUP_ID,
      name: 'Engineering',
    });
  });

  it('offers Unpin when the entity is already pinned', () => {
    workingSet.pinned = true;
    const { result } = renderLaunchpad();
    expect(labels(result.current.actions)).toContain('Unpin from working set');
    expect(labels(result.current.actions)).not.toContain('Pin to working set');
  });

  it('omits the link verbs when the org is unknown', () => {
    const { result } = renderLaunchpad({ oktaOrigin: null });
    expect(labels(result.current.actions)).toEqual(['Pin to working set']);
  });

  it('offers only Pin on a rule rung, which has no Admin Console link', () => {
    const { result } = renderLaunchpad({ chrome: makeChrome(RULE_ADDRESS) });
    expect(labels(result.current.actions)).toEqual(['Pin to working set']);
    result.current.actions[0].run();
    expect(workingSet.togglePin).toHaveBeenCalledWith({
      kind: 'rule',
      id: '0prFAKE0000000001',
      name: 'Engineers by department',
    });
  });

  it('has no actions at a section root and labels them with the section', () => {
    const { result } = renderLaunchpad({ chrome: makeChrome(GROUPS_ROOT) });
    expect(result.current.actions).toEqual([]);
    expect(result.current.actionsLabel).toBe('Groups');
  });

  it('prepends Sign in to Okta after a 401, wired to reconnect', () => {
    const onReconnect = vi.fn();
    const { result } = renderLaunchpad({
      chrome: makeChrome(GROUP_ADDRESS, 'signed-out'),
      onReconnect,
    });
    expect(result.current.actions[0].label).toBe('Sign in to Okta');
    result.current.actions[0].run();
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it('offers Sign in at a section root too, when signed out', () => {
    const { result } = renderLaunchpad({ chrome: makeChrome(GROUPS_ROOT, 'signed-out') });
    expect(labels(result.current.actions)).toEqual(['Sign in to Okta']);
  });

  it.each(['live', 'connecting', 'no-tab', 'unreachable'] as const)(
    'does not offer Sign in while %s',
    (session) => {
      const { result } = renderLaunchpad({ chrome: makeChrome(GROUP_ADDRESS, session) });
      expect(labels(result.current.actions)).not.toContain('Sign in to Okta');
    },
  );
});

describe('useLaunchpadChrome recents', () => {
  it('lists recently opened entities, excluding the one on screen', () => {
    workingSet.recent = [
      { kind: 'group', id: GROUP_ID, name: 'Engineering', lastSeenAt: 3 },
      { kind: 'user', id: '00uFAKE0000000001', name: 'user@example.com', lastSeenAt: 2 },
      { kind: 'group', id: '00gFAKE0000000002', name: 'Contractors', lastSeenAt: 1 },
    ];
    const { result } = renderLaunchpad();
    expect(result.current.recents).toEqual([
      { kind: 'user', id: '00uFAKE0000000001', name: 'user@example.com' },
      { kind: 'group', id: '00gFAKE0000000002', name: 'Contractors' },
    ]);
    expect(result.current.currentEntityKey).toBe(`group:${GROUP_ID}`);
  });
});

describe('useLaunchpadChrome head', () => {
  it.each([
    ['live', 'live', 'Connected to the Okta tab'],
    ['connecting', 'none', 'Connecting to the Okta tab'],
    ['no-tab', 'none', 'Open an Okta admin page in this window'],
    ['unreachable', 'none', 'Can’t reach the Okta tab · reload it to reconnect'],
    ['signed-out', 'lost', 'Session ended · sign in on the Okta tab'],
  ] as const)('describes the %s session', (session, kind, line) => {
    const { result } = renderLaunchpad({ chrome: makeChrome(GROUP_ADDRESS, session) });
    expect(result.current.sessionKind).toBe(kind);
    expect(result.current.sessionLine).toBe(line);
    expect(['readonly', 'expiring']).not.toContain(result.current.sessionKind);
  });

  it('names the org by its host', () => {
    const { result } = renderLaunchpad();
    expect(result.current.org).toBe('example.okta.com');
  });

  it('names no org without an origin', () => {
    const { result } = renderLaunchpad({ oktaOrigin: null });
    expect(result.current.org).toBeNull();
  });

  it('lists every section, Selection included, under Go to', () => {
    // Selection joined Go to (ADR-0027): it is how saved Collections are
    // reached with nothing ticked.
    const { result } = renderLaunchpad();
    const ids = result.current.sections.map((s) => s.id);
    expect(ids).toContain('selection');
    expect(ids).toEqual(expect.arrayContaining(['home', 'users', 'groups', 'rules']));
  });
});
