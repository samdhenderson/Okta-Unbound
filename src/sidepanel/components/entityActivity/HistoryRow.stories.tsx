import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import HistoryRow from './HistoryRow';
import { NavigationProvider } from '../../contexts/NavigationContext';
import type { HistoryRowFacts } from './history';

const REMOVED_HERE: HistoryRowFacts = {
  id: '00gFAKEpayroll',
  name: 'Payroll',
  bucket: 'removed-here',
  marks: { then: 'removed', today: false },
  badge: { words: 'Removed here', variant: 'warning' },
  detail: 'by Jordan Example, 09:02 AM',
  sentence: 'A member until this change, removed here; not a member today.',
};

const openGroup = fn();

/** One group or app around an Activity picture's selected moment. Placeholder ids. */
const meta = {
  title: 'Components/App screens/Activity/HistoryRow',
  component: HistoryRow,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    viewport: { defaultViewport: 'sidepanelCompact' },
    docs: {
      description: {
        component:
          'One row of an Activity history list: the name (a row primary line) opens the person, group, app or rule; one line states what the events read show. On a list read around a moment, two narrow columns mark it then and today (`●` held, `○` not, `●→○` / `○→●` changed by the selected moment), hidden from a screen reader, which hears the row sentence instead.\n\n' +
          'A change made at the selected moment leads the line as a badge word (*Removed here*, *Added here*), never as a row tone. In Select mode the row ticks into the panel-wide selection.',
      },
    },
  },
  decorators: [
    (Story) => (
      <NavigationProvider handlers={{ group: openGroup, app: fn(), user: fn(), rule: fn() }}>
        <ul className="w-full">
          <Story />
        </ul>
      </NavigationProvider>
    ),
  ],
  args: { type: 'group', row: REMOVED_HERE },
  argTypes: {
    type: { description: 'What the row names, unless the row says otherwise.' },
    row: {
      description: 'The row as facts: marks then and today, the badge, the one line, the sentence.',
    },
    children: { description: 'What the view adds under the line: a read offered for this row.' },
    selected: { description: 'Whether it is in the selection.' },
    onToggleSelect: { description: 'Tick or untick it; omitted, the row draws no checkbox.' },
  },
} satisfies Meta<typeof HistoryRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Removed at the selected stop; the name opens the group. */
export const RemovedHere: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Removed here')).toBeInTheDocument();
    await expect(
      canvas.getByText('A member until this change, removed here; not a member today.'),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Open group Payroll' }));
    await expect(openGroup).toHaveBeenCalledWith('00gFAKEpayroll');
  },
};

/** Held then, gone today: the change read after the moment is the line. */
export const RemovedLater: Story = {
  args: {
    type: 'app',
    row: {
      id: '0oaFAKEslack',
      name: 'Slack',
      bucket: 'removed-later',
      marks: { then: 'held', today: false },
      detail: 'Unassigned later: Wed, Dec 2 by Jordan Example',
      sentence: 'Assigned at this moment; not assigned today.',
    },
  },
};

/** Ticked, in Select mode. */
export const Selected: Story = {
  args: {
    selected: true,
    onToggleSelect: fn(),
    row: REMOVED_HERE,
  },
  play: async ({ canvas, args }) => {
    const box = canvas.getByRole('checkbox', { name: 'Select Payroll' });
    await expect(box).toBeChecked();
    await userEvent.click(box);
    await expect(args.onToggleSelect).toHaveBeenCalledWith('00gFAKEpayroll');
  },
};

/** No columns, a cause that opens a rule: a Group flow row. */
export const CauseRow: Story = {
  args: {
    type: 'rule',
    row: {
      id: '0prFAKEengall',
      name: 'Eng – All',
      bucket: 'rule',
      detail: '4 added, 1 removed',
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Open rule Eng – All' })).toBeInTheDocument();
    await expect(canvas.getByText('4 added, 1 removed')).toBeInTheDocument();
  },
};

/** A cause that opens nothing (Okta itself), and a person the events named only by id. */
export const NotOpenable: Story = {
  render: () => (
    <>
      <HistoryRow
        type="user"
        row={{
          id: 'class:okta',
          name: 'Okta',
          type: null,
          bucket: 'automation',
          detail: '2 added',
        }}
      />
      <HistoryRow
        type="user"
        row={{ id: '00uFAKEnoname', name: null, bucket: 'people', detail: '1 change' }}
      />
    </>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: /Okta/ })).toBeNull();
    await expect(canvas.getByText('Name not logged')).toBeInTheDocument();
  },
};
