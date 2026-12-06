import { useState, type FC } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import Button from './Button';
import ListRow from './ListRow';
import SelectModeScope from './SelectModeScope';

/** Fake people. Placeholders only, never a real org's. */
const PEOPLE = [
  { id: 'u1', name: 'Amara Okonkwo', email: 'amara.okonkwo@example.com' },
  { id: 'u2', name: 'Diego Fernández', email: 'diego.fernandez@example.com' },
  { id: 'u3', name: 'Mei Tanaka', email: 'mei.tanaka@example.com' },
];

/** Rows that declare a `selection` and nothing about the mode: they read it from the scope. */
const PeopleRows: FC = () => {
  const [ticked, setTicked] = useState(() => new Set(['u2']));
  const toggle = (id: string) =>
    setTicked((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <div className="space-y-(--sp-rung) bg-canvas p-3">
      {PEOPLE.map((person) => (
        <ListRow
          key={person.id}
          density="row"
          selection={{
            checked: ticked.has(person.id),
            onToggle: () => toggle(person.id),
            label: `Select ${person.name}`,
          }}
          headerClassName="flex items-start gap-(--sp-field)"
        >
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-neutral-900">{person.name}</div>
            <div className="truncate text-xs text-neutral-600">{person.email}</div>
          </div>
          <Button variant="link" size="xs">
            Open
          </Button>
        </ListRow>
      ))}
    </div>
  );
};

/** Publishes a list's Select mode to the rows beneath it. Renders no element. */
const meta = {
  title: 'Components/Design system/SelectModeScope',
  component: SelectModeScope,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Wraps a list so every `ListRow` beneath it that declares a `selection` follows the ' +
          'list’s Select mode, with no per-row prop. It renders no element of its own, so it ' +
          'cannot disturb the spacing of the box it sits in.\n\n' +
          'A list passes the object `useSelectMode` returns. These stories pass a fixed `mode` ' +
          'so each state stands still: with the mode off a row’s own controls are live and ' +
          'only a ticked row shows its mark; with it on every mark opens, the row’s controls ' +
          'go `inert`, and Escape on a checkbox calls `exit`. The live pairing with the ' +
          '**Select** control is `Components/Design system/ListRow/Select mode`.',
      },
    },
  },
  argTypes: {
    mode: { description: 'The list’s mode, from `useSelectMode`: `active` and `exit`.' },
    children: { description: 'The count row and the rows it governs.' },
  },
  args: {
    mode: { active: false, exit: fn() },
    children: <PeopleRows />,
  },
} satisfies Meta<typeof SelectModeScope>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Mode off: the ticked row keeps its mark, an unticked row's mark is held inert. */
export const ModeOff: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('checkbox', { name: 'Select Diego Fernández' })).toBeChecked();
    const amara = canvas.getByRole('checkbox', { name: 'Select Amara Okonkwo' });
    await expect(amara.closest('[inert]')).not.toBeNull();
    // The row's own control is live.
    const open = canvas.getAllByRole('button', { name: 'Open' })[0];
    await expect(open?.closest('[inert]')).toBeNull();
  },
};

/** Mode on: every row offers its checkbox, the rows' own controls stand down, Escape leaves. */
export const ModeOn: Story = {
  args: { mode: { active: true, exit: fn() } },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const amara = canvas.getByRole('checkbox', { name: 'Select Amara Okonkwo' });
    await expect(amara.closest('[inert]')).toBeNull();
    await userEvent.click(amara);
    await expect(amara).toBeChecked();

    const open = canvas.getAllByRole('button', { name: 'Open' })[0];
    await expect(open?.closest('[inert]')).not.toBeNull();

    amara.focus();
    await userEvent.keyboard('{Escape}');
    await expect(args.mode.exit).toHaveBeenCalledTimes(1);
  },
};
