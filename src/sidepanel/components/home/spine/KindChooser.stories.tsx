import { useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import KindChooser, { type KindChooserProps } from './KindChooser';
import type { JumpResult } from '../../../hooks/useJumpResolver';

const ENG = { kind: 'group' as const, id: '00gFAKE0000000000001', name: 'Engineering' };
const SALES = { kind: 'group' as const, id: '00gFAKE0000000000002', name: 'Sales' };

const groupSearch = fn(async (query: string): Promise<JumpResult[]> =>
  query.toLowerCase().startsWith('sal')
    ? [{ kind: 'group', id: SALES.id, name: 'Sales', secondary: 'Everyone in sales' }]
    : [],
).mockName('searchGroups');

/** The chooser below the row that opened it, as Spine's body lays it out. */
const Framed = (props: Omit<KindChooserProps, 'returnFocusTo'>) => {
  const row = useRef<HTMLButtonElement>(null);
  return (
    <div className="w-96 rounded-md border border-neutral-200 bg-white">
      <button type="button" ref={row} className="sr-only">
        View group members and sources
      </button>
      <div className="px-2 pb-2">
        <KindChooser {...props} returnFocusTo={row} />
      </div>
    </div>
  );
};

/** A one-kind chooser: the Okta tab's entity, pins of the kind, then a search. */
const meta = {
  title: 'Components/App screens/Home/Spine/KindChooser',
  component: KindChooser,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The chooser a task row opens when no subject answers it, on the shared `Popover`: in ' +
          'flow under the row, search field focused. Before typing it offers the Okta tab’s ' +
          'entity and pins of the kind, reading nothing; typing searches with the jump bar’s ' +
          'searchers and three-character floor. An empty result says the search returned ' +
          'nothing, never that nothing matches.',
      },
    },
  },
  render: (args) => <Framed {...args} />,
  args: {
    id: 'chooser',
    kind: 'group',
    title: 'View group members and sources',
    note: 'Members loads a roster of up to 1,000 members on open, 1 request per 200 members; a larger one waits for Load members.',
    search: groupSearch,
    searchEnabled: true,
    tabEntity: ENG,
    pins: [SALES],
    returnFocusTo: { current: null },
    onPick: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof KindChooser>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Before typing: the Okta tab's group, then the pinned one. Nothing has been read. */
export const NearbyFirst: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('group', { name: 'Okta tab' })).toHaveTextContent('Engineering');
    await expect(canvas.getByRole('group', { name: 'Pinned' })).toHaveTextContent('Sales');
    await expect(canvas.getByRole('combobox', { name: 'Search groups' })).toHaveFocus();
    await expect(args.search).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    await expect(args.onPick).toHaveBeenCalledWith(ENG);
  },
};

/** Typing searches past the floor, and a pick hands the entity back. */
export const Searching: Story = {
  args: { tabEntity: null, pins: [] },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('combobox', { name: 'Search groups' }), 'sa');
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Keep typing: a search starts at 3 characters.',
    );
    await userEvent.type(canvas.getByRole('combobox', { name: 'Search groups' }), 'l');
    await userEvent.click(await canvas.findByRole('option', { name: /Sales/ }));
    await expect(args.onPick).toHaveBeenCalledWith(SALES);
  },
};

/** A search that resolved empty says so — the searcher may have failed, so it never says "no match". */
export const ReturnedNothing: Story = {
  args: { tabEntity: null, pins: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('combobox', { name: 'Search groups' }), 'zzz');
    await expect(
      await canvas.findByText('The search returned no groups for “zzz”.'),
    ).toBeInTheDocument();
  },
};

/** A search that rejected says it did not finish. */
export const SearchFailed: Story = {
  args: {
    tabEntity: null,
    pins: [],
    search: fn(async (_query: string): Promise<JumpResult[]> =>
      Promise.reject(new Error('request failed')),
    ).mockName('searchGroups'),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('combobox', { name: 'Search groups' }), 'eng');
    await expect(await canvas.findByText('The search did not finish.')).toBeInTheDocument();
  },
};
