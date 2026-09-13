import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import EntityChooser, { CHOOSER_VISIBLE_LIMIT, type EntityChoice } from './EntityChooser';

const GROUPS: EntityChoice[] = [
  { id: '00gFAKE01', name: 'AWS Sandbox 2019', detail: '0 members' },
  { id: '00gFAKE11', name: 'Salesforce Users', detail: '412 members' },
  { id: '00gFAKE21', name: 'Engineering – All', detail: '1,204 members' },
  { id: '00gFAKE31', name: 'Contractors – Q3 pilot', detail: '17 members' },
];

const meta = {
  title: 'Home/EntityChooser',
  component: EntityChooser,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Pick one entity out of a list already in memory and hand its id back. It filters; ' +
          'it never searches — everything offered arrives through `choices` and typing narrows ' +
          'that array locally, with no async source. The visible cap is stated rather than ' +
          'silently truncating the list.',
      },
    },
  },
  args: {
    choices: GROUPS,
    filterLabel: 'Filter groups',
    actionLabel: 'Scan MFA coverage for this group',
    onChoose: fn(),
  },
  decorators: [
    (Story) => (
      <div className="max-w-md bg-neutral-50 p-3">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof EntityChooser>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Everything on offer, unfiltered. Pressing a row hands its id back once. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('listitem')).toHaveLength(GROUPS.length);
    await userEvent.click(canvas.getByRole('button', { description: 'Salesforce Users' }));
    await expect(args.onChoose).toHaveBeenCalledWith('00gFAKE11');
  },
};

/** Typing narrows the rows already in memory — no request, at any keystroke. */
export const Filtered: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Filter groups' }), 'contract');
    await expect(canvas.getAllByRole('listitem')).toHaveLength(1);
    await expect(canvas.getByText('Contractors – Q3 pilot')).toBeInTheDocument();
  },
};

/** Nothing matches: the chooser says so in the caller's own words. */
export const NoMatches: Story = {
  args: { emptyLabel: 'No group matches that name.' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Filter groups' }), 'zzzz');
    await expect(canvas.queryByRole('listitem')).not.toBeInTheDocument();
    await expect(canvas.getByText('No group matches that name.')).toBeInTheDocument();
  },
};

/** A big org: only the first {@link CHOOSER_VISIBLE_LIMIT} rows render, and the line says so. */
export const Capped: Story = {
  args: {
    choices: Array.from({ length: 400 }, (_, i) => ({
      id: `00gFAKE${i}`,
      name: `Project team ${i}`,
      detail: `${i} members`,
    })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('listitem')).toHaveLength(CHOOSER_VISIBLE_LIMIT);
    await expect(canvas.getByText(/Showing the first 25 of 400\./)).toBeInTheDocument();
  },
};

/** No `detail` line: the row is just a name, and still a full-height target. */
export const NamesOnly: Story = {
  args: { choices: GROUPS.map(({ id, name }) => ({ id, name })) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText('412 members')).not.toBeInTheDocument();
    await expect(canvas.getAllByRole('listitem')).toHaveLength(GROUPS.length);
  },
};
