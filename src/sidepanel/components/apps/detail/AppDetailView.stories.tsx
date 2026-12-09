import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import AppDetailView from './AppDetailView';
import type { VerbApi } from '../../../selection/verbs/types';
import {
  PROFILES_ATTRIBUTES,
  PROFILES_COST,
  resolveProfilesGroupType,
} from '../profiles/profiles.fixtures';
import {
  ACME_CRM,
  ACTIVITY_EVENTS,
  MODEL_WITH_FINDINGS,
  resolveFixtureGroupName,
} from './appDetail.fixtures';
import { readActivityOf } from '../../entityActivity/entityActivity.fixtures';

/** The App Detail view pushed onto the Apps tab's view stack. */
const meta = {
  title: 'Components/App screens/Apps/Detail/AppDetailView',
  component: AppDetailView,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    // The view renders as a page fragment with no app shell above it.
    a11y: { config: { rules: [{ id: 'heading-order', enabled: false }] } },
    docs: {
      description: {
        component:
          'Three panes behind one `Tabs` strip: **Access** (where it lands), answered from the ' +
          'org snapshot; **Profiles**, whose scan runs only when asked; and **Activity**, read ' +
          'from the System Log the first time it is ' +
          "opened. The header's summary — status, sign-on mode, assignment counts, certificate " +
          'expiry — belong to the Apps tab and are not drawn here.',
      },
    },
  },
  args: {
    app: ACME_CRM,
    detail: {
      access: {
        state: { kind: 'ready', model: MODEL_WITH_FINDINGS },
        groupCount: MODEL_WITH_FINDINGS.groups.length,
        resolveGroupName: resolveFixtureGroupName,
        resolveGroupType: resolveProfilesGroupType,
        reload: fn(),
      },
      people: { state: { kind: 'idle' }, knownTotal: 412, run: fn(), reset: fn() },
      refresh: fn(),
    },
    targetTabId: 42,
    oktaOrigin: 'https://example.okta.com',
    isActive: true,
    api: {
      readActivity: fn(readActivityOf(ACTIVITY_EVENTS)),
      prepareAssignmentScan: fn(async () => ({
        kind: 'ready' as const,
        attributes: PROFILES_ATTRIBUTES,
        counts: { users: 25_000, groups: 9 },
        cost: PROFILES_COST,
      })),
      scanAssignmentProfiles: fn(async () => ({ kind: 'cancelled' as const })),
    } as unknown as VerbApi,
  },
} satisfies Meta<typeof AppDetailView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Lands on Access; Activity is not read until it is opened. */
export const Default: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('tab', { name: 'Access' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(args.api.readActivity).not.toHaveBeenCalled();
    await expect(args.api.prepareAssignmentScan).not.toHaveBeenCalled();
  },
};

/** Opening Activity starts its opening read, once (one walk; this window ends on its first page). */
export const Activity: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('tab', { name: 'Activity' }));
    await expect(await canvas.findByTestId('activity-status-line')).toBeVisible();
    await expect(args.api.readActivity).toHaveBeenCalledTimes(1);
  },
};

/**
 * The Access health check links into Profiles, which reads what gets compared
 * and offers the scan — the scan itself waits for the press.
 */
export const ProfilesFromAccess: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: /Find the ones a group could hold in Profiles/ }),
    );
    await expect(canvas.getByRole('tab', { name: 'Profiles' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(await canvas.findByRole('button', { name: 'Scan assignments' })).toBeVisible();
    await expect(args.api.prepareAssignmentScan).toHaveBeenCalledTimes(1);
    await expect(args.api.scanAssignmentProfiles).not.toHaveBeenCalled();
  },
};

/**
 * A deep link that asks for the scan: the rung lands on Profiles and presses the
 * offer once the preflight has answered — once. This fixture's scan stops, so the
 * offer returns as *Scan again* and is not pressed a second time.
 */
export const ArrivesScanning: Story = {
  args: {
    arrival: { appId: ACME_CRM.id, destination: { pane: 'profiles', scan: true } },
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('tab', { name: 'Profiles' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(await canvas.findByRole('button', { name: 'Scan again' })).toBeVisible();
    await expect(args.api.scanAssignmentProfiles).toHaveBeenCalledTimes(1);
  },
};
