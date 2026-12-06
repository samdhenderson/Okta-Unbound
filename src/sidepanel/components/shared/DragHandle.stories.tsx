import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, fn, within } from 'storybook/test';
import DragHandle from './DragHandle';
import Input from './Input';
import { guardDragStart } from './dragGuard';

/** A condition row with a handle and a field, both drag sources, reporting what moved. */
const Harness: React.FC = () => {
  const [value, setValue] = useState('Sales');
  const [status, setStatus] = useState('Idle');
  const start = () => setStatus('Moving department is Sales');

  return (
    <div className="flex w-90 max-w-full flex-col gap-3">
      <div
        draggable
        onDragStart={guardDragStart(start)}
        onDragEnd={() => setStatus('Idle')}
        className="flex items-center gap-2 rounded-md border border-neutral-200 bg-white p-1.5"
      >
        <DragHandle name="department is Sales" onDragStart={start} />
        <span className="text-sm text-neutral-900">department is</span>
        <Input size="sm" ariaLabel="Value" value={value} onChange={setValue} fullWidth={false} />
      </div>
      <p role="status" className="text-sm text-neutral-700">
        {status}
      </p>
    </div>
  );
};

/** The ⋮⋮ grip at the start of a reorderable row. */
const meta = {
  title: 'Components/Design system/DragHandle',
  component: DragHandle,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The ⋮⋮ grip at the start of a reorderable row: a native HTML drag source, with no ' +
          'drag-and-drop library behind it. `neutral-400`, a `grab` cursor, and the name ' +
          '“Drag to move <name>”. It forwards `draggable`, `onDragStart`, `onDragEnd` and ' +
          '`onPointerDown`.\n\n' +
          'A named image, not a focusable control: the keyboard path to the same move is the ' +
          'row’s ⋯ menu (Move up / Move down, Alt+↑/↓). A drag that starts inside a field is a ' +
          'text selection, never a move — `guardDragStart` applies the same rule to a whole ' +
          'draggable row.',
      },
    },
  },
  argTypes: {
    name: { description: 'What the handle moves. Untrusted; rendered as text.' },
    draggable: { description: 'Whether a drag can start here. Defaults to `true`.' },
    onDragStart: { description: 'Start the move. Not called for a drag from a field.' },
    onDragEnd: { description: 'The drag ended, dropped or cancelled.' },
    onPointerDown: { description: 'Pointer-down on the grip.' },
  },
  args: {
    name: 'department is Sales',
    onDragStart: fn(),
    onDragEnd: fn(),
  },
} satisfies Meta<typeof DragHandle>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The grip on its own. */
export const Default: Story = {};

/** A handle that cannot start a drag right now. */
export const NotDraggable: Story = { args: { draggable: false } };

/** In a row: a drag from the grip moves the row; a drag from the field does not. */
export const InARow: Story = {
  render: () => <Harness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const handle = canvas.getByRole('img', { name: 'Drag to move department is Sales' });
    const field = canvas.getByRole('textbox', { name: 'Value' });

    fireEvent.dragStart(field);
    expect(canvas.getByRole('status')).toHaveTextContent('Idle');

    fireEvent.dragStart(handle);
    expect(canvas.getByRole('status')).toHaveTextContent('Moving department is Sales');

    fireEvent.dragEnd(handle);
    expect(canvas.getByRole('status')).toHaveTextContent('Idle');
  },
};
