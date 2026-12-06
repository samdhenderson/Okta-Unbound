import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import FitGroupsSection from './FitGroupsSection';
import { PROFILES_RESULTS, resolveProfilesGroupName } from './profiles.fixtures';

const results = PROFILES_RESULTS.kind === 'asserted' ? PROFILES_RESULTS : null;
const TITLES: Record<string, string> = { role: 'Role', region: 'Region' };

/** *One group away*: per fitting group, the people and *Add N users*. */
const meta = {
  title: 'Components/App screens/Apps/Profiles/FitGroupsSection',
  component: FitGroupsSection,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: {
    fits: results?.fits ?? [],
    count: results?.fitCount ?? 0,
    resolveGroupName: resolveProfilesGroupName,
    attributeTitle: (name: string) => TITLES[name] ?? name,
    onAdd: fn(),
  },
} satisfies Meta<typeof FitGroupsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * An Okta group offers the add; one imported from a directory states why not,
 * decided by its type code — and offers no control at all.
 */
export const OneGroupAway: Story = {
  play: async ({ canvas, args }) => {
    await expect(
      canvas.getByText('Fits 3 users exactly · sets Role = Standard User, Region = EMEA'),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Add 3 users to Sales EMEA' }));
    await expect(args.onAdd).toHaveBeenCalledWith(
      expect.objectContaining({ groupId: results?.fits[0].groupId }),
    );
    await expect(canvas.getByText(/Field Ops is imported from a directory or app/)).toBeVisible();
    await expect(canvas.queryByRole('button', { name: /to Field Ops/ })).toBeNull();
  },
};

/** No wired run (no tab, or a stale scan): the add is omitted, never disabled. */
export const WithoutAdd: Story = {
  args: { onAdd: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: /^Add / })).toBeNull();
  },
};
