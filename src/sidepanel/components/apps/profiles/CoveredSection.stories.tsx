import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import CoveredSection from './CoveredSection';
import {
  PROFILES_APP,
  PROFILES_ORIGIN,
  PROFILES_RESULTS,
  resolveProfilesGroupName,
} from './profiles.fixtures';

const results = PROFILES_RESULTS.kind === 'asserted' ? PROFILES_RESULTS : null;

/** *Already covered by a group*, with the Convert hand-off to the Admin Console. */
const meta = {
  title: 'Components/App screens/Apps/Profiles/CoveredSection',
  component: CoveredSection,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: {
    appLabel: 'Acme CRM',
    sets: results?.covered ?? [],
    count: results?.coveredCount ?? 0,
    resolveGroupName: resolveProfilesGroupName,
    convert: { oktaOrigin: PROFILES_ORIGIN, appId: PROFILES_APP.id, appName: PROFILES_APP.name },
  },
} satisfies Meta<typeof CoveredSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Convert opens the app's Assignments tab in a new tab; nothing is written here. */
export const Covered: Story = {
  play: async ({ canvas }) => {
    const link = canvas.getByRole('link', { name: /Convert in Okta/ });
    await expect(link).toHaveAttribute(
      'href',
      `${PROFILES_ORIGIN}/admin/app/acme_crm/instance/${PROFILES_APP.id}/#tab-assignments`,
    );
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(canvas.getByText('Sales Global')).toBeVisible();
  },
};

/** No connected org: no link is built rather than a broken one. */
export const NoOrigin: Story = {
  args: { convert: { oktaOrigin: null, appId: PROFILES_APP.id, appName: PROFILES_APP.name } },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('link', { name: /Convert in Okta/ })).toBeNull();
  },
};
