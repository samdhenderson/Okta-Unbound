import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import ProfilesPane from './ProfilesPane';
import {
  PROFILES_APP,
  PROFILES_ATTRIBUTES,
  PROFILES_COST,
  PROFILES_ORIGIN,
  resolveProfilesGroupName,
} from './profiles.fixtures';
import { SCAN_STOPPED_TEXT } from './profilesText';

const OFFERED = {
  attributes: PROFILES_ATTRIBUTES,
  counts: { users: 25_000, groups: 9 },
  cost: PROFILES_COST,
};

/** The Profiles pane in each state its reads can be in. */
const meta = {
  title: 'Components/App screens/Apps/Profiles/ProfilesPane',
  component: ProfilesPane,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: {
    appLabel: 'Acme CRM',
    state: { kind: 'offer', ...OFFERED },
    results: null,
    connected: true,
    resolveGroupName: resolveProfilesGroupName,
    convert: { oktaOrigin: PROFILES_ORIGIN, appId: PROFILES_APP.id, appName: PROFILES_APP.name },
    onScan: fn(),
    onRescan: fn(),
    onRetryPrepare: fn(),
    onAdd: fn(),
  },
} satisfies Meta<typeof ProfilesPane>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Before a scan: the offer first. */
export const Offer: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Scan assignments' })).toBeVisible();
  },
};

/** Scanning: steps and bar; Cancel is the activity bar's. */
export const Scanning: Story = {
  args: {
    state: {
      kind: 'scanning',
      ...OFFERED,
      progress: { step: 'memberships', done: 4, total: 9 },
      startedAt: Date.now() - 200_000,
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Group memberships — 4 of 9 groups')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: /Cancel/ })).toBeNull();
  },
};

/** A stopped scan shows no result at all. */
export const Stopped: Story = {
  args: { state: { kind: 'stopped', ...OFFERED } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(SCAN_STOPPED_TEXT)).toBeVisible();
    await expect(canvas.queryByText(/already covered/)).toBeNull();
  },
};

/** Only when every attribute is personal does the pane say there is nothing to scan. */
export const NothingToScan: Story = {
  args: {
    state: {
      kind: 'nothing-comparable',
      attributes: {
        included: [],
        excluded: [
          { name: 'email', title: 'Email', reason: 'user-personal' },
          { name: 'employeeId', title: 'Employee ID', reason: 'user-personal' },
        ],
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(
        'Every attribute on Acme CRM is personal to each user, so no group can hold it.',
      ),
    ).toBeVisible();
  },
};

/** A failed schema read names the read and offers it again. */
export const PrepareFailed: Story = {
  args: { state: { kind: 'prepare-failed', read: 'app-user-schema', status: 403 } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/user schema could not be read/)).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Read again' })).toBeVisible();
  },
};
