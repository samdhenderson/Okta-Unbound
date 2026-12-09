import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import ActivityDayList from './ActivityDayList';
import { RuleNamesContext } from './ruleNames';
import { groupByDay } from '../../activity/activityItems';
import { toChangeEntries } from '../../activity/digest/changes';
import { MIXED_ITEMS, RULE_ITEMS } from './activityRow.fixtures';

/** An Activity list: sticky day headings, rows with roving focus, folds that open in place. */
const meta = {
  title: 'Components/App screens/Activity/ActivityDayList',
  component: ActivityDayList,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    viewport: { defaultViewport: 'sidepanelCompact' },
    docs: {
      description: {
        component:
          'The rows are one tab stop. `↑`/`↓` or `j`/`k` move between rows, `Home`/`End` go to the ends, `Enter` opens, `→` opens a fold and `←` closes it.\n\nA fold opens ten members at a time, refused first, and *Show N more* moves focus to the first row it adds and says how many now show.',
      },
    },
  },
  decorators: [
    (Story) => (
      <RuleNamesContext.Provider value={new Map([['0prFAKEdeptfin', 'Dept is Finance']])}>
        {Story()}
      </RuleNamesContext.Provider>
    ),
  ],
  args: {
    days: groupByDay(toChangeEntries(MIXED_ITEMS)),
    viewpoint: 'user',
    onHover: fn(),
  },
} satisfies Meta<typeof ActivityDayList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every state a row takes, under one day heading. */
export const Mixed: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('heading', { level: 3 })).toHaveLength(1);
    await expect(canvas.queryByRole('region')).toBeNull();
  },
};

/** A rule's run with refusals: opened, the refused members come first. */
export const FoldRefusedFirst: Story = {
  args: { days: groupByDay(toChangeEntries(RULE_ITEMS)), viewpoint: 'group' },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Show the events in/ }));
    const members = [...canvasElement.querySelectorAll<HTMLElement>('li[data-row-id*="/"]')];
    await expect(members).toHaveLength(10);
    for (const member of members.slice(0, 3)) {
      await expect(within(member).getByRole('button', { name: /^Refused\. / })).toBeVisible();
    }
    await expect(within(members[3]).getByRole('button', { name: /^(?!Refused\. )/ })).toBeVisible();
  },
};

/** *Show N more* adds the rest, puts focus on the first new row and says how many show. */
export const ShowMore: Story = {
  args: { days: groupByDay(toChangeEntries(RULE_ITEMS)), viewpoint: 'group' },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Show the events in/ }));
    await userEvent.click(canvas.getByRole('button', { name: 'Show 4 more' }));
    await waitFor(() =>
      expect(document.activeElement?.closest('li')?.getAttribute('data-row-id')).toMatch(/\//),
    );
    await expect(canvasElement.querySelectorAll('li[data-row-id*="/"]')).toHaveLength(14);
    await expect(canvas.getByRole('status')).toHaveTextContent(/^Showing 14 of 14 events/);
    await expect(canvas.queryByRole('button', { name: /^Show \d+ more/ })).toBeNull();
  },
};

/** One tab stop; the arrow keys and j/k rove, → and ← open and close a fold. */
export const RovingFocus: Story = {
  args: { days: groupByDay(toChangeEntries([...RULE_ITEMS, ...MIXED_ITEMS])), viewpoint: 'group' },
  play: async ({ canvasElement }) => {
    const rowButtons = () => [
      ...canvasElement.querySelectorAll<HTMLElement>('li[data-row-id] > button'),
    ];
    await expect(rowButtons().filter((b) => b.tabIndex === 0)).toHaveLength(1);
    rowButtons()[0].focus();
    const idOf = () => document.activeElement?.closest('li')?.getAttribute('data-row-id');
    const first = idOf();
    await userEvent.keyboard('{ArrowDown}');
    await expect(idOf()).not.toBe(first);
    await userEvent.keyboard('k');
    await expect(idOf()).toBe(first);
    await userEvent.keyboard('{ArrowRight}');
    await expect(
      canvasElement.querySelector('li[data-row-id] button[aria-expanded="true"]'),
    ).not.toBeNull();
    await userEvent.keyboard('{ArrowLeft}');
    await expect(
      canvasElement.querySelector('li[data-row-id] button[aria-expanded="true"]'),
    ).toBeNull();
    await userEvent.keyboard('{End}');
    await expect(idOf()).toBe(rowButtons()[rowButtons().length - 1].closest('li')?.dataset.rowId);
  },
};

/** Opening an event shows its facts under the row, until the detail sheet takes over. */
export const OpenEvent: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Notable\. / }));
    await expect(canvas.getByText(/Request|Client|Event type/i)).toBeVisible();
  },
};
