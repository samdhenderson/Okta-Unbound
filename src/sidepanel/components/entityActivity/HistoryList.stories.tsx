import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent } from 'storybook/test';
import { NavigationProvider } from '../../contexts/NavigationContext';
import { Button } from '../shared';
import HistoryList from './HistoryList';
import { aboutColumns, aboutPills, GROUP_WORDS } from './about/aboutHistory';
import type { HistoryRowFacts } from './history';
import { selectionStore } from '../../selection/selectionStore';

const MOMENT = Date.parse('2026-12-03T16:03:00.000Z');

const removed = (n: number, name: string): HistoryRowFacts => ({
  id: `00gFAKEgroup${n}`,
  name,
  bucket: 'removed-here',
  marks: { then: 'removed', today: false },
  badge: { words: 'Removed here', variant: 'warning' },
  detail: 'by Jordan Example, 09:02 AM',
  sentence: 'A member until this change, removed here; not a member today.',
});

const ROWS: HistoryRowFacts[] = [
  ...[
    'Benefits',
    'Expenses',
    'Finance – AP',
    'Okta Admins – Read only',
    'Payroll',
    'Sales – West',
    'VPN Users',
    'Wiki Editors',
    'Zoom Hosts',
  ].map((name, i) => removed(i, name)),
  {
    id: '00gFAKEeveryone',
    name: 'Everyone',
    bucket: 'held',
    marks: { then: 'held', today: true },
    detail: 'No change read since Fri, Sep 4',
    sentence: 'A member at this moment; a member today.',
  },
];

/** Groups around a selected moment, tickable into the selection. Placeholder ids. */
const meta = {
  title: 'Components/App screens/Activity/HistoryList',
  component: HistoryList,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    viewport: { defaultViewport: 'sidepanelCompact' },
    docs: {
      description: {
        component:
          'A list of the people, groups, apps or rules an Activity picture names, on the list-controls pattern: a heading, a summary, a count row with **Select**, *Select all shown* and *Deselect shown*, filter pills, the first eight rows then *Show N more*. Around a moment it marks each row then and today, with a key and a two-line head naming the moment.\n\n' +
          'Ticks go to the panel-wide selection by kind and id. *Select all shown* acts on what the pills show, including rows not yet revealed. Pills show above six rows, and whenever a row holds a moment’s own change.',
      },
    },
  },
  args: {
    heading: 'Groups at Thu, Dec 3, 09:03 AM',
    momentKey: 'stop-1',
    type: 'group',
    rows: ROWS,
    noun: ['group', 'groups'],
    pills: aboutPills(GROUP_WORDS),
    summary: '10 groups, 9 removed here',
    columns: aboutColumns(GROUP_WORDS, MOMENT),
  },
  argTypes: {
    heading: { description: 'The heading, naming the moment or the kind.' },
    momentKey: { description: 'What the rows belong to; a new key starts the list over.' },
    type: { description: 'What the rows name, and what they tick into the selection as.' },
    rows: { description: 'The rows, in order.' },
    noun: { description: 'The noun, singular and plural.' },
    pills: { description: 'The pills, in order; one is offered only while a row holds it.' },
    summary: { description: 'One line under the heading.' },
    columns: { description: 'Then and today, for a list read around a moment.' },
    selectable: { description: 'Rows tick into the selection. Off for rules.' },
  },
  decorators: [
    (Story) => (
      <NavigationProvider handlers={{ group: fn(), app: fn(), user: fn(), rule: fn() }}>
        <Story />
      </NavigationProvider>
    ),
  ],
  beforeEach: () => {
    // The basket is a module singleton that outlives one story.
    selectionStore.clearAll();
    return () => selectionStore.clearAll();
  },
} satisfies Meta<typeof HistoryList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Ten groups: eight shown, the pills offered, nothing ticked. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('10 groups, 9 removed here')).toBeInTheDocument();
    await expect(canvas.getByText('Showing 8 of 10')).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Show 2 more' })).toBeInTheDocument();
  },
};

/**
 * *Removed here*, then *Select all shown*: all nine removed groups join the
 * selection, the two not yet revealed included.
 */
export const SelectTheRemovals: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Select' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Removed here' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Select all shown' }));
    await expect(canvas.getByText(/9 selected/)).toBeInTheDocument();
    await expect(canvas.getByRole('checkbox', { name: 'Select Benefits' })).toBeChecked();
    await userEvent.click(canvas.getByRole('button', { name: 'All' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Show 2 more' }));
    await expect(canvas.getByRole('checkbox', { name: 'Select Everyone' })).not.toBeChecked();
  },
};

/**
 * Three rows, two removed here: *Removed here* is still offered, because it is
 * the moment's own change and it narrows the list. The key names each glyph.
 */
export const ShortWithAChangeHere: Story = {
  args: { rows: [ROWS[0], ROWS[1], ROWS[9]], summary: '3 groups, 2 removed here' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Removed here' })).toBeInTheDocument();
    await expect(canvas.getByText('●→○ removed here')).toBeInTheDocument();
  },
};

/** Every row removed here: a pill would narrow nothing, so none is offered. */
export const AllChangedHere: Story = {
  args: { rows: ROWS.slice(0, 3), summary: '3 groups, 3 removed here' },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Removed here' })).toBeNull();
    await expect(canvas.getByRole('button', { name: 'Select all shown' })).toBeInTheDocument();
  },
};

/** Six rows or fewer, none changed here: no pills. */
export const Short: Story = {
  args: { rows: [ROWS[9]], summary: '1 group' },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'All' })).toBeNull();
  },
};

/**
 * A new moment starts the list over: the pill pressed on the last one is
 * dropped, so the list never opens filtered to rows that are not there.
 */
export const NewMomentStartsOver: Story = {
  render: function Render(args) {
    const [moment, setMoment] = useState(1);
    // Both moments hold a removal here, so only starting over shows Everyone again.
    const rows = moment === 1 ? ROWS : [ROWS[0], ROWS[9]];
    return (
      <>
        <Button variant="secondary" size="sm" onClick={() => setMoment(2)}>
          Next moment
        </Button>
        <HistoryList {...args} momentKey={`stop-${moment}`} rows={rows} />
      </>
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Removed here' }));
    await expect(canvas.getByText('Showing 8 of 9')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Next moment' }));
    await expect(canvas.getByText('Showing 2 of 2')).toBeInTheDocument();
    await expect(canvas.getByText('Everyone')).toBeInTheDocument();
  },
};

/** Rules open but do not tick: no Select, no checkboxes. */
export const NotSelectable: Story = {
  args: {
    heading: 'Rules, policies and settings',
    type: 'rule',
    noun: ['rule', 'rules'],
    pills: [],
    columns: undefined,
    summary: undefined,
    selectable: false,
    rows: [{ id: '0prFAKEengall', name: 'Eng – All', bucket: 'rules', detail: '2 changes' }],
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Select' })).toBeNull();
    await expect(canvas.getByRole('button', { name: 'Open rule Eng – All' })).toBeInTheDocument();
  },
};
