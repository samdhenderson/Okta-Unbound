import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import EntityPicker from './EntityPicker';
import type { EntityExport } from '../../export/types';
import { usersDescriptor, selectedUsersDescriptor } from '../../export/descriptors/users';
import { groupMembershipsDescriptor } from '../../export/descriptors/groupMemberships';
import {
  groupCleanupReportDescriptor,
  unmaintainedAppAccessReportDescriptor,
} from '../../export/descriptors/orgReports';

/** Real descriptors spanning whole-org, one-entity and report exports. */
const descriptors: EntityExport[] = [
  unmaintainedAppAccessReportDescriptor,
  groupCleanupReportDescriptor,
  groupMembershipsDescriptor,
  usersDescriptor,
] as EntityExport[];

/**
 * The Export tab's entity hub: every exportable entity as a compact row, grouped
 * by kind under a section heading.
 */
const meta = {
  title: 'Components/App screens/Export/EntityPicker',
  component: EntityPicker,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          "The Export tab's entity hub: one compact row (icon + name + description) per " +
          'registered entity descriptor, grouped under From your selection, Whole org, Inside ' +
          'one group or app, and Reports. The section comes from the descriptor’s context and ' +
          'source, never its name. Selecting a row hands its id back to the tab, which enters ' +
          'the `configure` phase; with no descriptors it renders the shared `EmptyState`.',
      },
    },
  },
  argTypes: {
    descriptors: { description: 'Descriptors to offer, in display-name order.' },
    onSelect: { description: 'Invoked with the chosen descriptor id when a row is clicked.' },
  },
  args: {
    descriptors,
    onSelect: fn(),
  },
} satisfies Meta<typeof EntityPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The populated hub, grouped: whole org, one group or app, then reports. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const headings = canvas.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    await expect(headings).toEqual(['Whole org', 'Inside one group or app', 'Reports']);
    const reports = canvas.getByRole('region', { name: 'Reports' });
    await expect(
      within(reports).getByRole('button', { name: 'Empty groups nothing fills' }),
    ).toBeInTheDocument();
  },
};

/** With users ticked in the basket, "From your selection" leads the hub. */
export const WithSelection: Story = {
  args: { descriptors: [selectedUsersDescriptor as EntityExport, ...descriptors] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = canvas.getAllByRole('heading', { level: 2 })[0];
    await expect(first).toHaveTextContent('From your selection');
  },
};

/** Choosing an entity reports its descriptor id — the tab's cue to start configuring. */
export const Selecting: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Users' }));
    await expect(args.onSelect).toHaveBeenCalledWith('users');
  },
};

/** No descriptors registered — the empty state. */
export const Empty: Story = {
  args: { descriptors: [] },
};
