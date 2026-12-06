import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent } from 'storybook/test';
import CantMoveSection from './CantMoveSection';
import { PROFILES_RESULTS, resolveProfilesGroupName } from './profiles.fixtures';

const results = PROFILES_RESULTS.kind === 'asserted' ? PROFILES_RESULTS : null;
const TITLES: Record<string, string> = { role: 'Role', region: 'Region', department: 'Department' };

/** *Can't move as-is*: collapsed, then the near groups and what nothing fits. */
const meta = {
  title: 'Components/App screens/Apps/Profiles/CantMoveSection',
  component: CantMoveSection,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: {
    near: results?.near ?? [],
    nearCount: results?.nearCount ?? 0,
    noFit: results?.noFit ?? [],
    noFitCount: results?.noFitCount ?? 0,
    withheld: [],
    compared: ['role', 'region', 'department'],
    resolveGroupName: resolveProfilesGroupName,
    attributeTitle: (name: string) => TITLES[name] ?? name,
  },
} satisfies Meta<typeof CantMoveSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One row counting both; opened, the diff and why no add is offered. */
export const Expanded: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('2 users no group fits exactly.')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: /Can't move as-is/ }));
    await expect(canvas.getAllByText('No add offered: joining changes their Region.')).toHaveLength(
      2,
    );
    await expect(canvas.getAllByText('Matched: Role, Department.')).toHaveLength(2);
    await expect(
      canvas.getByText('Counts are per group: someone near two groups is listed under each.'),
    ).toBeVisible();
    await expect(canvas.getByText(/No group fits \(1 user\)/)).toBeVisible();
  },
};

/** Someone whose attribute could not be compared is named with the cause. */
export const NotCompared: Story = {
  args: {
    near: [],
    nearCount: 0,
    noFit: [],
    noFitCount: 0,
    withheld: [
      {
        attribute: 'department',
        cause: 'okta-profile-not-read',
        users: [{ id: '00uFAKE0000000000077', person: null }],
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('1 user could not be compared.')).toBeVisible();
  },
};
