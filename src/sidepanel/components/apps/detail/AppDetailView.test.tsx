/**
 * @module sidepanel/components/apps/detail/AppDetailView.test
 * @description The app rung's deep-link landing: an arrival opens its pane, and an
 * arrival that asks for the Profiles scan starts it once the offer is up — once,
 * only while the Apps tab is visible, and never when the offer is withheld.
 *
 * The rung's one Okta client is handed in as a prop, so it is faked here directly.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AppDetailView, { type AppDetailViewProps } from './AppDetailView';
import type { AppArrival } from './useAppArrival';
import type { VerbApi } from '../../../selection/verbs/types';
import { resetEntityCache } from '../../../cache/entityCache';
import {
  PROFILES_ATTRIBUTES,
  PROFILES_COST,
  resolveProfilesGroupType,
} from '../profiles/profiles.fixtures';
import { ACME_CRM, MODEL_WITH_FINDINGS, resolveFixtureGroupName } from './appDetail.fixtures';
import { useCurrentRefreshSubject } from '../../../hooks/useRefreshSubject';
import { readActivityOf } from '../../entityActivity/entityActivity.fixtures';

const READY = {
  kind: 'ready' as const,
  attributes: PROFILES_ATTRIBUTES,
  counts: { users: 25_000, groups: 9 },
  cost: PROFILES_COST,
};

function fakeApi(prepare: () => Promise<unknown> = async () => READY) {
  return {
    readActivity: vi.fn(readActivityOf([])),
    prepareAssignmentScan: vi.fn(prepare),
    // Never settles: the pane stays on the scan's progress, as a live walk would.
    scanAssignmentProfiles: vi.fn(() => new Promise(() => {})),
  };
}

type FakeApi = ReturnType<typeof fakeApi>;

function props(api: FakeApi, over: Partial<AppDetailViewProps> = {}): AppDetailViewProps {
  return {
    app: ACME_CRM,
    detail: {
      access: {
        state: { kind: 'ready', model: MODEL_WITH_FINDINGS },
        groupCount: MODEL_WITH_FINDINGS.groups.length,
        resolveGroupName: resolveFixtureGroupName,
        resolveGroupType: resolveProfilesGroupType,
        reload: vi.fn(),
      },
      people: { state: { kind: 'idle' }, knownTotal: 412, run: vi.fn(), reset: vi.fn() },
      refresh: vi.fn(),
    },
    targetTabId: 42,
    oktaOrigin: 'https://example.okta.com',
    isActive: true,
    api: api as unknown as VerbApi,
    ...over,
  };
}

const toProfilesAndScan = (): AppArrival => ({
  appId: ACME_CRM.id,
  destination: { pane: 'profiles', scan: true },
});

const selected = (name: string) => screen.getByRole('tab', { name });

beforeEach(() => resetEntityCache());

describe("AppDetailView's arrival", () => {
  it('opens on the pane the arrival names, reading that pane', async () => {
    const api = fakeApi();
    render(
      <AppDetailView
        {...props(api, { arrival: { appId: ACME_CRM.id, destination: { pane: 'activity' } } })}
      />,
    );
    expect(selected('Activity')).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(api.readActivity).toHaveBeenCalledTimes(1));
  });

  it('opens on Access with no arrival, and starts nothing', () => {
    const api = fakeApi();
    render(<AppDetailView {...props(api)} />);
    expect(selected('Access')).toHaveAttribute('aria-selected', 'true');
    expect(api.prepareAssignmentScan).not.toHaveBeenCalled();
  });

  it('starts the scan once the offer is up, and only once', async () => {
    const api = fakeApi();
    const arrival = toProfilesAndScan();
    const { rerender } = render(<AppDetailView {...props(api, { arrival })} />);

    expect(selected('Profiles')).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(api.scanAssignmentProfiles).toHaveBeenCalledTimes(1));
    expect(api.prepareAssignmentScan).toHaveBeenCalledTimes(1);

    // The same arrival on a re-render or a re-activation is not a second request.
    rerender(<AppDetailView {...props(api, { arrival, isActive: false })} />);
    rerender(<AppDetailView {...props(api, { arrival, isActive: true })} />);
    await Promise.resolve();
    expect(api.scanAssignmentProfiles).toHaveBeenCalledTimes(1);
  });

  it('waits for the Apps tab to be visible before reading or scanning', async () => {
    const api = fakeApi();
    const arrival = toProfilesAndScan();
    const { rerender } = render(<AppDetailView {...props(api, { arrival, isActive: false })} />);
    expect(selected('Profiles')).toHaveAttribute('aria-selected', 'true');
    await Promise.resolve();
    expect(api.prepareAssignmentScan).not.toHaveBeenCalled();
    expect(api.scanAssignmentProfiles).not.toHaveBeenCalled();

    rerender(<AppDetailView {...props(api, { arrival, isActive: true })} />);
    await waitFor(() => expect(api.scanAssignmentProfiles).toHaveBeenCalledTimes(1));
  });

  it('withholds the scan where the pane offers none', async () => {
    const api = fakeApi(async () => ({
      kind: 'nothing-comparable' as const,
      attributes: { included: [], excluded: [{ name: 'nickName', reason: 'user-personal' }] },
    }));
    render(<AppDetailView {...props(api, { arrival: toProfilesAndScan() })} />);

    expect(await screen.findByText('Nothing to scan')).toBeInTheDocument();
    expect(api.scanAssignmentProfiles).not.toHaveBeenCalled();
  });

  it('withholds the scan with no Okta tab connected, landing on Profiles', async () => {
    const api = fakeApi();
    render(<AppDetailView {...props(api, { arrival: toProfilesAndScan(), targetTabId: null })} />);

    expect(selected('Profiles')).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('No Okta tab is connected')).toBeInTheDocument();
    expect(api.scanAssignmentProfiles).not.toHaveBeenCalled();
  });

  it('drops the scan when the reader picks another pane before the offer is up', async () => {
    let answer!: (value: typeof READY) => void;
    const api = fakeApi(() => new Promise((resolve) => (answer = resolve)));
    render(<AppDetailView {...props(api, { arrival: toProfilesAndScan() })} />);
    await waitFor(() => expect(api.prepareAssignmentScan).toHaveBeenCalledTimes(1));

    const user = userEvent.setup();
    await user.click(selected('Access'));
    answer(READY);
    await user.click(selected('Profiles'));

    expect(await screen.findByRole('button', { name: 'Scan assignments' })).toBeInTheDocument();
    expect(api.scanAssignmentProfiles).not.toHaveBeenCalled();
  });

  it('moves an open rung to a new arrival’s pane', async () => {
    const api = fakeApi();
    const { rerender } = render(<AppDetailView {...props(api)} />);
    await userEvent.setup().click(selected('Activity'));

    rerender(
      <AppDetailView
        {...props(api, { arrival: { appId: ACME_CRM.id, destination: { pane: 'profiles' } } })}
      />,
    );
    expect(selected('Profiles')).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('button', { name: 'Scan assignments' })).toBeInTheDocument();
    expect(api.scanAssignmentProfiles).not.toHaveBeenCalled();

    // A second arrival with no pane lands where a rung opens: Access.
    rerender(
      <AppDetailView {...props(api, { arrival: { appId: ACME_CRM.id, destination: {} } })} />,
    );
    expect(selected('Access')).toHaveAttribute('aria-selected', 'true');
  });
});

describe("AppDetailView's Activity pane", () => {
  it('keeps its read across a visit to another pane', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<AppDetailView {...props(api)} />);
    await user.click(selected('Activity'));
    await waitFor(() => expect(api.readActivity).toHaveBeenCalledTimes(1));

    await user.click(selected('Access'));
    await user.click(selected('Activity'));

    // Mounted and hidden, not unmounted: the read is not asked for again.
    expect(api.readActivity).toHaveBeenCalledTimes(1);
  });

  it('reads again on Refresh once it has been read', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    const subject = renderHook(() => useCurrentRefreshSubject());
    render(<AppDetailView {...props(api)} />);
    await user.click(selected('Activity'));
    await waitFor(() => expect(api.readActivity).toHaveBeenCalledTimes(1));

    act(() => subject.result.current?.run());
    await waitFor(() => expect(api.readActivity).toHaveBeenCalledTimes(2));
  });

  it('does not read on Refresh before the pane has been opened', async () => {
    const api = fakeApi();
    const subject = renderHook(() => useCurrentRefreshSubject());
    render(<AppDetailView {...props(api)} />);

    act(() => subject.result.current?.run());
    await act(async () => {});
    expect(api.readActivity).not.toHaveBeenCalled();
  });
});
