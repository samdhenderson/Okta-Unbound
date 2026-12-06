import type React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import ListCountRow, { type ListCountRowProps } from './ListCountRow';
import { SELECT_MODE_OFF, SELECT_MODE_ON, useSelectMode } from './selectMode';

const selection = {
  boundary: 'available' as const,
  anyShownSelected: false,
  onSelectShown: fn(),
  onDeselectShown: fn(),
  selectShownTitle: 'Add every group matching the current filters to the selection',
  deselectShownTitle: 'Untick the groups shown; groups ticked elsewhere stay ticked',
};

/** A row that owns a real Select mode, as a list rung does. */
const WithMode: React.FC<ListCountRowProps> = (args) => {
  const selectMode = useSelectMode();
  return <ListCountRow {...args} selectMode={selectMode} />;
};

/** The count line and its selection controls, on one row. */
const meta = {
  title: 'Components/Design system/ListCountRow',
  component: ListCountRow,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The control line above a selectable list: `ListCountLine` writes the numbers, and ' +
          '*Select all shown* / *Deselect shown* and the **Select** control stand beside them. ' +
          'The controls live here rather than ' +
          "in `ActionBar`'s selection register so that each one sits next to the figure it acts " +
          'on, and the verb strip is left for verbs.\n\n' +
          'The labels carry **no counts** — the line states each number once, and a number ' +
          'printed twice is a number that can disagree with itself. The boundary a control is ' +
          'standing on travels in its `title`, which on an element with text content is the ' +
          'accessible *description*, not the name.\n\n' +
          '*Deselect shown* is declared first, so it takes position one the moment a shown row ' +
          'is ticked: where the set of controls varies with the selection, the leading position ' +
          'must hold a control whose worst outcome is another click. Because the cluster is ' +
          'trailing, its arrival grows the cluster leftward and nothing moves under the pointer. ' +
          '*Select all shown* is disabled at its boundary rather than omitted — it is furniture, ' +
          'not a verb. Both act on what the current search and filters show: Select all shown ' +
          'adds, Deselect shown removes only those, and rows ticked on another screen stay.\n\n' +
          '**Select** enters Select mode, in which a tap on a row ticks it. It is a labelled ' +
          'button at every width, because it is the only way a row is ticked.\n\n' +
          'Which boundary it stands on is **stated** by the rung, as a three-valued ' +
          '`boundary`, and never inferred here from the two counts. `selected` is the whole ' +
          'basket partition for that kind — including rows ticked under another filter, on ' +
          'another screen — while what *Select all shown* would take is scoped to the current ' +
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
        'The shown-scoped controls, their caller-written titles, and the `boundary` *Select ' +
        'all shown* stands on. Omit for a count line with no bulk tick.',
    },
    selectMode: {
      description: 'The list’s Select mode, from `useSelectMode`. Renders the **Select** control.',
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
/** A button's visible label, without the hidden width twin a `StableWidth` reserves. */
const visibleLabel = (button: HTMLElement) => {
  const copy = button.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[data-reserve-width]').forEach((node) => node.remove());
  return copy.textContent;
};

const labels = (canvasElement: HTMLElement) =>
  within(canvasElement).getAllByRole('button').map(visibleLabel);

/**
 * Nothing ticked. `Select all shown` is already there and already enabled — passing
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
    await expect(labels(canvasElement)).toEqual(['Select all shown']);

    const selectAll = canvas.getByRole('button', { name: 'Select all shown' });
    await expect(selectAll).toBeEnabled();
    // The boundary and the target travel in the description, never in the label.
    await expect(selectAll).toHaveAccessibleDescription(
      'Add every group matching the current filters to the selection',
    );
    await expect(selectAll).toHaveAccessibleName('Select all shown');

    await userEvent.click(selectAll);
    await expect(args.selection?.onSelectShown).toHaveBeenCalledTimes(1);
  },
};

/**
 * Some shown rows ticked. Two things are pinned: `Deselect shown` takes position
 * one, and `Select all shown` is still the **last** control — the cluster grew
 * leftward, so the pointer that just ticked a row is not now over a different
 * button.
 */
export const SomeSelected: Story = {
  args: { selected: 3, selection: { ...selection, anyShownSelected: true } },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId('list-count-row-line')).toHaveTextContent(
      'Showing 42 of 1,070 · 3 selected',
    );
    await expect(labels(canvasElement)).toEqual(['Deselect shown', 'Select all shown']);

    const deselectAll = canvas.getByRole('button', { name: 'Deselect shown' });
    await expect(deselectAll).toHaveAccessibleDescription(
      'Untick the groups shown; groups ticked elsewhere stay ticked',
    );
    await expect(canvas.getByRole('button', { name: 'Select all shown' })).toBeEnabled();

    await userEvent.click(deselectAll);
    await expect(args.selection?.onDeselectShown).toHaveBeenCalledTimes(1);
  },
};

/**
 * Ticked only elsewhere: the basket holds three groups, none of them shown here.
 * *Deselect shown* would release nothing, so it is absent — it never reaches past
 * the rows on screen to a pick made on another screen.
 */
export const TickedOnlyElsewhere: Story = {
  args: { selected: 3 },
  play: async ({ canvasElement }) => {
    await expect(labels(canvasElement)).toEqual(['Select all shown']);
  },
};

/**
 * Everything ticked. `Select all shown` is **unavailable, not omitted**: a control that
 * vanished at its boundary would hand position two to whatever came next. Its
 * description says which boundary it is sitting on.
 */
export const AllSelected: Story = {
  args: {
    selected: 42,
    selection: {
      ...selection,
      anyShownSelected: true,
      boundary: 'all-taken',
      selectShownTitle: 'All 42 groups matching the current filters are already selected',
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(labels(canvasElement)).toEqual(['Deselect shown', 'Select all shown']);

    const selectAll = canvas.getByRole('button', { name: 'Select all shown' });
    await expect(selectAll).toHaveAttribute('aria-disabled', 'true');
    await expect(selectAll).toHaveAccessibleDescription(
      'All 42 groups matching the current filters are already selected',
    );

    // Reachable by Tab (Deselect shown is first, Select all shown second), and a
    // click does not fire the handler.
    await userEvent.tab();
    await userEvent.tab();
    await expect(selectAll).toHaveFocus();
    await userEvent.click(selectAll);
    await expect(selection.onSelectShown).not.toHaveBeenCalled();
    await expect(canvas.getByRole('button', { name: 'Deselect shown' })).toBeEnabled();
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
      selectShownTitle: 'No groups match the current filters',
    },
  },
  play: async ({ canvasElement }) => {
    const selectAll = within(canvasElement).getByRole('button', { name: 'Select all shown' });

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
 * rung says so with `boundary: 'available'`, and *Select all shown* is
 * **enabled**, because the click would genuinely add the two shown rows not yet
 * ticked.
 *
 * Reintroduce the old `selected === selectableCount` arithmetic and this story
 * fails: the control would go dead while its own description promises an
 * addition it refuses to perform.
 */
export const SameSizeDifferentRows: Story = {
  args: { shown: 3, of: 1070, selected: 3, selection: { ...selection, anyShownSelected: true } },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId('list-count-row-line')).toHaveTextContent(
      'Showing 3 of 1,070 · 3 selected',
    );

    const selectAll = canvas.getByRole('button', { name: 'Select all shown' });
    await expect(selectAll).toBeEnabled();
    await expect(selectAll).toHaveAccessibleDescription(
      'Add every group matching the current filters to the selection',
    );

    await userEvent.click(selectAll);
    await expect(args.selection?.onSelectShown).toHaveBeenCalledTimes(1);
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
 * With the list's Select mode: **Select** trails the cluster, labelled, and swaps
 * to **Done** in the mode. The change is spoken through a polite live region that
 * starts empty, so nothing is announced on arrival; Escape on the control leaves
 * the mode as Done does.
 */
export const WithSelectMode: Story = {
  args: { selected: 3, selection: { ...selection, anyShownSelected: true } },
  render: (args) => <WithMode {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(labels(canvasElement)).toEqual(['Deselect shown', 'Select all shown', 'Select']);
    await expect(canvas.getByRole('status')).toHaveTextContent('');

    await userEvent.click(canvas.getByRole('button', { name: 'Select' }));
    const done = canvas.getByRole('button', { name: 'Done' });
    await expect(done).toHaveFocus();
    await expect(canvas.getByRole('status')).toHaveTextContent(SELECT_MODE_ON);

    await userEvent.keyboard('{Escape}');
    await expect(canvas.getByRole('button', { name: 'Select' })).toHaveFocus();
    await expect(canvas.getByRole('status')).toHaveTextContent(SELECT_MODE_OFF);
  },
};

/**
 * Select alone: a list whose rows can be ticked but which offers no bulk tick
 * (the rules list) still carries the one way to tick a row.
 */
export const SelectModeOnly: Story = {
  args: { selection: undefined },
  render: (args) => <WithMode {...args} />,
  play: async ({ canvasElement }) => {
    await expect(labels(canvasElement)).toEqual(['Select']);
  },
};

/** 360px with Select mode: the whole cluster wraps above the count, Select still labelled. */
export const CompactWithSelectMode: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
  args: {
    shown: 1284000,
    of: 12840000,
    selected: 3,
    selection: { ...selection, anyShownSelected: true },
  },
  render: (args) => <WithMode {...args} />,
};

/**
 * 360px, the narrowest side-panel width, with the longest numbers this row can
 * carry. The cluster no longer fits beside the count, so `flex-wrap-reverse`
 * lifts it to the line **above** — and `ml-auto` keeps it trailing there.
 */
export const Compact: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
  args: {
    shown: 1284000,
    of: 12840000,
    selected: 1284000,
    selection: { ...selection, anyShownSelected: true },
  },
  render: (args) => <ListCountRow {...args} />,
};

/** 480px, the common side-panel width: count and cluster share one line. */
export const DefaultWidth: Story = {
  parameters: { viewport: { value: 'sidepanelDefault' } },
  args: { selected: 3, selection: { ...selection, anyShownSelected: true } },
  render: (args) => <ListCountRow {...args} />,
};

/** 720px, a dragged-wide panel: the same one line, with the cluster still hard against the trailing edge. */
export const Wide: Story = {
  parameters: { viewport: { value: 'sidepanelWide' } },
  args: { selected: 3, selection: { ...selection, anyShownSelected: true } },
  render: (args) => <ListCountRow {...args} />,
};

/**
 * In its real job — above a list, under the rung's verb strip. Note what the
 * strip does *not* contain: no selection controls, and no counts.
 */
export const AboveAList: Story = {
  args: { shown: 3, of: 1070, selected: 2, selection: { ...selection, anyShownSelected: true } },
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
