import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import ListCountRow from './ListCountRow';

const selection = {
  boundary: 'available' as const,
  onSelectAll: fn(),
  onDeselectAll: fn(),
  selectAllTitle: 'Select every group matching the current filters',
  deselectAllTitle: 'Clear every selected group, including any picked on another screen',
};

/** The count line and its selection controls, on one row. */
const meta = {
  title: 'Shared/ListCountRow',
  component: ListCountRow,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The control line above a selectable list: `ListCountLine` writes the numbers, and ' +
          '*Select all* / *Deselect all* stand beside them. The controls live here rather than ' +
          "in `ActionBar`'s selection register so that each one sits next to the figure it acts " +
          'on, and the verb strip is left for verbs.\n\n' +
          'The labels carry **no counts** — the line states each number once, and a number ' +
          'printed twice is a number that can disagree with itself. The boundary a control is ' +
          'standing on travels in its `title`, which on an element with text content is the ' +
          'accessible *description*, not the name.\n\n' +
          '*Deselect all* is declared first, so it takes position one the moment it exists: ' +
          'where the set of controls varies with the selection size, the leading position must ' +
          'hold a control whose worst outcome is another click. Because the cluster is trailing, ' +
          'its arrival grows the cluster leftward and *Select all* does not move. *Select all* ' +
          'is disabled at its boundary rather than omitted — it is furniture, not a verb.\n\n' +
          'Which boundary it stands on is **stated** by the rung, as a three-valued ' +
          '`boundary`, and never inferred here from the two counts. `selected` is the whole ' +
          'basket partition for that kind — including rows ticked under another filter, on ' +
          'another screen — while what *Select all* would take is scoped to the current ' +
          'search. Those two numbers count different populations, so their equality is not ' +
          'evidence of set equality; the `SameSizeDifferentRows` story is the regression net ' +
          'for that.\n\n' +
          'Layout is `flex-wrap-reverse`: the cluster sits beside the count when the row is wide ' +
          'enough and wraps to a line **above** it when it is not, measured from the content ' +
          'rather than guessed from a breakpoint. The three viewport stories pin that.',
      },
    },
  },
  argTypes: {
    shown: {
      description: 'Rows on screen now — after filtering, and after paging where it pages.',
    },
    of: {
      description:
        'The population `shown` was drawn from. Omit when no honest total exists, such as a server-side search holding one page.',
    },
    selected: { description: 'Ticked rows of this list’s kind. `0` renders no clause at all.' },
    selection: {
      description:
        'The selection controls, their caller-written titles, and the `boundary` *Select all* ' +
        'stands on. Omit for a count line with nothing ticked against it.',
    },
    className: {
      description: 'Extra classes for the row — layout and spacing only, never type or colour.',
    },
    testId: { description: 'Optional test handle, forwarded to the count line.' },
  },
  args: {
    shown: 42,
    of: 1070,
    selected: 0,
    selection,
    testId: 'list-count-row-line',
  },
} satisfies Meta<typeof ListCountRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The visible button labels, in document order. */
const labels = (canvasElement: HTMLElement) =>
  within(canvasElement)
    .getAllByRole('button')
    .map((b) => b.textContent);

/**
 * Nothing ticked. `Select all` is already there and already enabled — passing
 * `selection` buys the row its full height up front, so the first tick adds a
 * control to a row that already exists rather than growing one.
 *
 * (The *height* is a CSS consequence and the story runner loads no stylesheet;
 * what is assertable here is the structural half — the cluster is in the
 * document before anything is selected.)
 */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId('list-count-row-line')).toHaveTextContent(
      'Showing 42 of 1,070',
    );
    await expect(labels(canvasElement)).toEqual(['Select all']);

    const selectAll = canvas.getByRole('button', { name: 'Select all' });
    await expect(selectAll).toBeEnabled();
    // The boundary and the target travel in the description, never in the label.
    await expect(selectAll).toHaveAccessibleDescription(
      'Select every group matching the current filters',
    );
    await expect(selectAll).toHaveAccessibleName('Select all');

    await userEvent.click(selectAll);
    await expect(args.selection?.onSelectAll).toHaveBeenCalledTimes(1);
  },
};

/**
 * Some ticked. Two things are pinned: `Deselect all` takes position one, and
 * `Select all` is still the **last** control — the cluster grew leftward, so the
 * pointer that just ticked a row is not now over a different button.
 */
export const SomeSelected: Story = {
  args: { selected: 3 },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId('list-count-row-line')).toHaveTextContent(
      'Showing 42 of 1,070 · 3 selected',
    );
    await expect(labels(canvasElement)).toEqual(['Deselect all', 'Select all']);

    const deselectAll = canvas.getByRole('button', { name: 'Deselect all' });
    await expect(deselectAll).toHaveAccessibleDescription(
      'Clear every selected group, including any picked on another screen',
    );
    await expect(canvas.getByRole('button', { name: 'Select all' })).toBeEnabled();

    await userEvent.click(deselectAll);
    await expect(args.selection?.onDeselectAll).toHaveBeenCalledTimes(1);
  },
};

/**
 * Everything ticked. `Select all` is **unavailable, not omitted**: a control that
 * vanished at its boundary would hand position two to whatever came next. Its
 * description says which boundary it is sitting on.
 */
export const AllSelected: Story = {
  args: {
    selected: 42,
    selection: {
      ...selection,
      boundary: 'all-taken',
      selectAllTitle: 'All 42 groups matching the current filters are already selected',
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(labels(canvasElement)).toEqual(['Deselect all', 'Select all']);

    const selectAll = canvas.getByRole('button', { name: 'Select all' });
    await expect(selectAll).toHaveAttribute('aria-disabled', 'true');
    await expect(selectAll).toHaveAccessibleDescription(
      'All 42 groups matching the current filters are already selected',
    );

    // Reachable by Tab (Deselect all is first, Select all second), and a click
    // does not fire the handler.
    await userEvent.tab();
    await userEvent.tab();
    await expect(selectAll).toHaveFocus();
    await userEvent.click(selectAll);
    await expect(selection.onSelectAll).not.toHaveBeenCalled();
    await expect(canvas.getByRole('button', { name: 'Deselect all' })).toBeEnabled();
  },
};

/**
 * The third boundary: nothing is selectable at all, so there is nothing to take.
 * Same treatment — disabled, in place, with the reason in its description. The
 * three rungs gate this row on having rows, so they never reach it; the
 * component still renders it, because the contract has three values and each one
 * is pinned here.
 */
export const NoneSelectable: Story = {
  args: {
    shown: 0,
    of: 1070,
    selected: 0,
    selection: {
      ...selection,
      boundary: 'none-selectable',
      selectAllTitle: 'No groups match the current filters',
    },
  },
  play: async ({ canvasElement }) => {
    const selectAll = within(canvasElement).getByRole('button', { name: 'Select all' });

    await expect(selectAll).toHaveAttribute('aria-disabled', 'true');
    await expect(selectAll).toHaveAccessibleDescription('No groups match the current filters');
  },
};

/**
 * The regression net for the defect this contract replaced: **a basket the same
 * size as the filter result, holding different rows.**
 *
 * Three rows are on screen and three rows are ticked, but they are not the same
 * three — two of the picks were made under another filter, on another screen. The
 * rung says so with `boundary: 'available'`, and *Select all* is **enabled**,
 * because the click would genuinely replace the partition.
 *
 * Reintroduce the old `selected === selectableCount` arithmetic and this story
 * fails: the control would go dead while its own description promises a
 * replacement it refuses to perform.
 */
export const SameSizeDifferentRows: Story = {
  args: { shown: 3, of: 1070, selected: 3 },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId('list-count-row-line')).toHaveTextContent(
      'Showing 3 of 1,070 · 3 selected',
    );

    const selectAll = canvas.getByRole('button', { name: 'Select all' });
    await expect(selectAll).toBeEnabled();
    await expect(selectAll).toHaveAccessibleDescription(
      'Select every group matching the current filters',
    );

    await userEvent.click(selectAll);
    await expect(args.selection?.onSelectAll).toHaveBeenCalledTimes(1);
  },
};

/**
 * No `selection` at all: the row is the count line alone. A list with nothing to
 * tick renders no controls rather than dead ones.
 */
export const WithoutSelection: Story = {
  args: { selection: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId('list-count-row-line')).toHaveTextContent(
      'Showing 42 of 1,070',
    );
    await expect(canvas.queryAllByRole('button')).toHaveLength(0);
  },
};

/**
 * 360px, the narrowest side-panel width, with the longest numbers this row can
 * carry. The cluster no longer fits beside the count, so `flex-wrap-reverse`
 * lifts it to the line **above** — and `ml-auto` keeps it trailing there.
 */
export const Compact: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
  args: { shown: 1284000, of: 12840000, selected: 1284000 },
  render: (args) => <ListCountRow {...args} />,
};

/** 480px, the common side-panel width: count and cluster share one line. */
export const DefaultWidth: Story = {
  parameters: { viewport: { value: 'sidepanelDefault' } },
  args: { selected: 3 },
  render: (args) => <ListCountRow {...args} />,
};

/** 720px, a dragged-wide panel: the same one line, with the cluster still hard against the trailing edge. */
export const Wide: Story = {
  parameters: { viewport: { value: 'sidepanelWide' } },
  args: { selected: 3 },
  render: (args) => <ListCountRow {...args} />,
};

/**
 * In its real job — above a list, under the rung's verb strip. Note what the
 * strip does *not* contain: no selection controls, and no counts.
 */
export const AboveAList: Story = {
  args: { shown: 3, of: 1070, selected: 2, selection },
  render: (args) => (
    <div>
      <ListCountRow {...args} className="mb-2" />
      <ul className="divide-y divide-neutral-200 rounded-md border border-neutral-200">
        {['Engineering EMEA', 'Payments Team', 'Contractors — 2026'].map((name) => (
          <li key={name} className="px-3 py-2 text-sm text-neutral-900">
            {name}
          </li>
        ))}
      </ul>
    </div>
  ),
};
