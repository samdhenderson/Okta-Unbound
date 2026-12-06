import type { FC } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import Button from './Button';
import ListSelectionControls, {
  type ListSelectionControlsProps,
  type ListShownSelection,
} from './ListSelectionControls';
import { SELECT_MODE_OFF, SELECT_MODE_ON, useSelectMode } from './selectMode';

/** The shown-scope controls as a group's Members section hands them. */
const shown = (overrides: Partial<ListShownSelection> = {}): ListShownSelection => ({
  boundary: 'available',
  anyShownSelected: false,
  onSelectShown: fn(),
  onDeselectShown: fn(),
  selectShownTitle: 'Add every member matching the current search and filters',
  deselectShownTitle: 'Untick the members shown; members ticked elsewhere stay ticked',
  ...overrides,
});

/** Owns a real Select mode, as a list does, so **Select** enters and leaves it. */
const WithSelectMode: FC<Omit<ListSelectionControlsProps, 'selectMode'>> = (props) => {
  const selectMode = useSelectMode();
  return <ListSelectionControls {...props} selectMode={selectMode} />;
};

/** The trailing cluster on a list's count row: the shown-scope controls and **Select**. */
const meta = {
  title: 'Components/Design system/ListSelectionControls',
  component: ListSelectionControls,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The selection controls every list that ticks rows offers, in one order with one set ' +
          'of words: *Deselect shown*, *Select all shown*, and **Select**. `ListCountRow` ' +
          'renders it beside the count; a list that writes its own count renders it directly.\n\n' +
          '*Deselect shown* leads and appears only once a shown row is ticked. *Select all ' +
          'shown* stands down, still focusable and with its boundary as its description, when ' +
          'every shown row is ticked or nothing is shown. **Select** reads *Done* while the ' +
          'mode is on, and the change is announced through a polite live region. Escape on the ' +
          'control leaves the mode.\n\n' +
          'The stories own a real `useSelectMode`, so `selectMode` comes from the harness.',
      },
    },
  },
  argTypes: {
    shown: {
      description: '*Select all shown* / *Deselect shown*. Omit on a list that offers neither.',
    },
    selectMode: { description: 'The list’s Select mode. Omit on a list that ticks no rows.' },
    children: { description: 'Trailing caller controls after the cluster.' },
    className: { description: 'Extra classes for the cluster. Layout only.' },
  },
  args: { shown: shown() },
  render: ({ selectMode: _selectMode, ...rest }) => <WithSelectMode {...rest} />,
  decorators: [
    // The cluster trails a count, so it is shown on a count row's line.
    (Story) => (
      <div className="flex flex-wrap items-center gap-2 bg-canvas p-3">
        <span className="text-xs text-neutral-600">5 of 47 members</span>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ListSelectionControls>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing ticked: *Select all shown* is live, and **Select** enters and leaves the mode. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: 'Deselect shown' })).toBeNull();
    // Mounted and empty, so nothing is spoken on arrival.
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement();

    await userEvent.click(canvas.getByRole('button', { name: 'Select all shown' }));
    await expect(args.shown?.onSelectShown).toHaveBeenCalledTimes(1);

    await userEvent.click(canvas.getByRole('button', { name: 'Select' }));
    await expect(canvas.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    await expect(canvas.getByRole('status')).toHaveTextContent(SELECT_MODE_ON);

    // Escape on the control leaves the mode and keeps focus on it.
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Select' })).toHaveFocus());
    await expect(canvas.getByRole('status')).toHaveTextContent(SELECT_MODE_OFF);
  },
};

/** A shown row is ticked: *Deselect shown* appears, leading the cluster. */
export const ShownTicked: Story = {
  args: { shown: shown({ anyShownSelected: true }) },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Deselect shown' }));
    await expect(args.shown?.onDeselectShown).toHaveBeenCalledTimes(1);
  },
};

/** Every shown row is ticked: *Select all shown* stands down and says which boundary it is on. */
export const AllTaken: Story = {
  args: {
    shown: shown({
      boundary: 'all-taken',
      anyShownSelected: true,
      selectShownTitle: 'Every member matching the current search and filters is ticked',
    }),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const selectAll = canvas.getByRole('button', { name: 'Select all shown' });
    await expect(selectAll).toHaveAttribute('aria-disabled', 'true');
    await expect(selectAll).toHaveAccessibleDescription(
      'Every member matching the current search and filters is ticked',
    );
    await userEvent.click(selectAll);
    await expect(args.shown?.onSelectShown).not.toHaveBeenCalled();
  },
};

/** Nothing is shown, so there is nothing to take. */
export const NoneSelectable: Story = {
  args: {
    shown: shown({
      boundary: 'none-selectable',
      selectShownTitle: 'No members match the current search and filters',
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('button', { name: 'Select all shown' }),
    ).toHaveAccessibleDescription('No members match the current search and filters');
  },
};

/** A list that ticks rows but offers no shown-scope controls: **Select** alone. */
export const SelectOnly: Story = {
  args: { shown: undefined },
};

/** A list's own verb follows the cluster. */
export const WithTrailingControl: Story = {
  args: {
    shown: shown({ anyShownSelected: true }),
    children: (
      <Button variant="link" size="xs" onClick={fn()}>
        Copy members
      </Button>
    ),
  },
};
