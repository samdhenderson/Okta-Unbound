import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import ExportFilterBox from './ExportFilterBox';

/** Raw filter input for the Export tab, with a live match-count readout. */
const meta = {
  title: 'Export/ExportFilterBox',
  component: ExportFilterBox,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          "The shared `Input` plus the descriptor's help text and a readout driven by the tab " +
          "hook's first-page probe: `Checking…` while the probe is in flight, `No matches` for " +
          'a zero-result query, `N+ matching` when rows are found. The filter text and the ' +
          'count both belong to the hook.',
      },
    },
  },
  argTypes: {
    value: { description: 'Controlled raw filter expression.' },
    onChange: { description: 'Called with the new filter text on each change.' },
    help: { description: 'Inline help text shown under the field (from the descriptor).' },
    placeholder: { description: 'Example expression shown as the input placeholder.' },
    matchCount: { description: 'Debounced first-page match-count, or `null` while unknown.' },
    matchCountLoading: { description: 'Whether a match-count probe is in flight.' },
    disabled: { description: 'Disable the input (e.g. no context entity chosen yet).' },
  },
  args: {
    value: '',
    onChange: fn(),
    help: 'Optional Okta `search` expression (SCIM). Leave blank to export all users.',
    placeholder: 'status eq "ACTIVE" and profile.department eq "Sales"',
    matchCount: null,
    matchCountLoading: false,
    disabled: false,
  },
} satisfies Meta<typeof ExportFilterBox>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Empty filter, no probe yet. */
export const Default: Story = {};

/** A match-count probe is in flight. */
export const Loading: Story = {
  args: { value: 'status eq "ACTIVE"', matchCountLoading: true },
};

/** Matches found, with more pages beyond the first. */
export const Matching: Story = {
  args: { value: 'status eq "ACTIVE"', matchCount: { count: 200, hasMore: true } },
};

/** The filter matched nothing. */
export const NoMatches: Story = {
  args: { value: 'status eq "TYPO"', matchCount: { count: 0, hasMore: false } },
};

/** Disabled until a context entity is chosen. */
export const Disabled: Story = {
  args: { disabled: true },
};

/**
 * The box wired to real state and a probe: typing an expression puts it in the
 * field and resolves the match-count line beneath it.
 */
export const Typing: Story = {
  render: (args) => {
    const Harness = () => {
      const [value, setValue] = useState('');
      return (
        <ExportFilterBox
          {...args}
          value={value}
          onChange={setValue}
          matchCount={value.trim() ? { count: 200, hasMore: true } : null}
        />
      );
    };
    return <Harness />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('searchbox');
    await userEvent.type(field, 'status eq "ACTIVE"');
    await expect(field).toHaveValue('status eq "ACTIVE"');
    await expect(canvas.getByText('200+ matching')).toBeInTheDocument();
  },
};
