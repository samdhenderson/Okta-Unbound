import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import ProfileResultsView from './ProfileResultsView';
import {
  PROFILES_ANALYSIS,
  PROFILES_APP,
  PROFILES_ATTRIBUTES,
  PROFILES_ORIGIN,
  PROFILES_RESULTS,
  WITHHELD_RESULTS,
  resolveProfilesGroupName,
} from './profiles.fixtures';

/** A completed scan: two sections to act on, and the collapsed rest. */
const meta = {
  title: 'Components/App screens/Apps/Profiles/ProfileResultsView',
  component: ProfileResultsView,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: {
    appLabel: 'Acme CRM',
    results: PROFILES_RESULTS,
    attributes: PROFILES_ATTRIBUTES,
    mappingSplit: PROFILES_ANALYSIS.mappingSplit,
    scannedAt: Date.now() - 4 * 60_000,
    stale: false,
    resolveGroupName: resolveProfilesGroupName,
    convert: { oktaOrigin: PROFILES_ORIGIN, appId: PROFILES_APP.id, appName: PROFILES_APP.name },
    onRescan: fn(),
    onAdd: fn(),
  },
} satisfies Meta<typeof ProfileResultsView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every outcome counted once, then covered, one group away, and the rest. */
export const Results: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Scanned 4 min ago')).toBeVisible();
    await expect(canvas.getByTestId('profiles-standing')).toHaveTextContent(
      "9 users are assigned individually: 2 already covered by a group, 5 one group away, 2 can't move as-is.",
    );
    await expect(canvas.getByRole('heading', { name: 'Already covered by a group' })).toBeVisible();
    await expect(canvas.getByRole('heading', { name: 'One group away' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Add 3 users to Sales EMEA' })).toBeVisible();
  },
};

/** After a write: the result stays, every add is withheld, and a rescan is offered. */
export const Stale: Story = {
  args: { stale: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Memberships were added after this scan/)).toBeVisible();
    await expect(canvas.queryByRole('button', { name: /^Add / })).toBeNull();
    // One Rescan, the alert's.
    await expect(canvas.getAllByRole('button', { name: 'Rescan' })).toHaveLength(1);
  },
};

/** The model disagreed with Okta: the reason, and only the configurations. */
export const Withheld: Story = {
  args: { results: WITHHELD_RESULTS },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/did not match what Okta holds for 1 group-assigned user/),
    ).toBeVisible();
    await expect(canvas.queryByRole('heading', { name: 'One group away' })).toBeNull();
    await expect(canvas.queryByRole('heading', { name: 'Already covered by a group' })).toBeNull();
    await expect(canvas.queryByRole('button', { name: /^Add / })).toBeNull();
  },
};
