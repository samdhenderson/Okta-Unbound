import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type FC } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import Badge from './Badge';
import Icon from './Icon';
import IconButton from './IconButton';
import ListCountRow from './ListCountRow';
import ListRow from './ListRow';
import SelectModeScope from './SelectModeScope';
import { SELECT_MODE_ON, useSelectMode } from './selectMode';

/** Fake people — placeholders only, never a real org's. */
const PEOPLE = [
  { id: 'u1', name: 'Amara Okonkwo', email: 'amara.okonkwo@example.com', source: 'Manual' },
  { id: 'u2', name: 'Diego Fernández', email: 'diego.fernandez@example.com', source: 'Rule' },
  { id: 'u3', name: 'Mei Tanaka', email: 'mei.tanaka@example.com', source: 'Manual' },
  { id: 'u4', name: 'Priya Raman', email: 'priya.raman@example.com', source: 'Manual' },
  { id: 'u5', name: 'Tomás Novak', email: 'tomas.novak@example.com', source: 'Rule' },
];

/**
 * A member-shaped row: a name, an email, a source badge and a chevron that opens
 * a disclosure — the open the row does outside Select mode.
 */
const PersonRow: FC<{
  person: (typeof PEOPLE)[number];
  ticked: boolean;
  onToggle: () => void;
  open: boolean;
  onOpen: () => void;
  mode?: boolean;
}> = ({ person, ticked, onToggle, open, onOpen, mode }) => (
  <ListRow
    density="row"
    selection={{
      checked: ticked,
      onToggle,
      label: `Select ${person.name}`,
      ...(mode === undefined ? {} : { mode }),
    }}
    headerClassName="flex items-start gap-(--sp-field)"
    body={
      <div className="disclose" data-open={open} inert={!open || undefined}>
        <div>
          <p className="border-t border-neutral-200 px-(--sp-row-x) pt-2 pb-3 text-xs text-neutral-600">
            Last login 2 days ago · Added by hand
          </p>
        </div>
      </div>
    }
  >
    <div className="min-w-0 flex-1">
      <div className="truncate text-sm font-semibold text-neutral-900">{person.name}</div>
      <div className="truncate text-xs text-neutral-600">{person.email}</div>
    </div>
    <Badge variant="neutral">{person.source}</Badge>
    <IconButton
      label={`${open ? 'Hide' : 'Show'} details for ${person.name}`}
      variant="ghost"
      size="sm"
      expanded={open}
      onClick={onOpen}
    >
      <Icon
        type="chevron-right"
        size="sm"
        className={`transition-transform duration-(--dur-quick) ${open ? 'rotate-90' : ''}`}
      />
    </IconButton>
  </ListRow>
);

/** A whole list: the count row with Select, and rows that follow its mode. */
const PeopleList: FC<{ initiallyTicked?: string[]; onOpen?: (id: string) => void }> = ({
  initiallyTicked = [],
  onOpen = () => undefined,
}) => {
  const selectMode = useSelectMode();
  const [ticked, setTicked] = useState(() => new Set(initiallyTicked));
  const [openId, setOpenId] = useState<string | null>(null);
  const toggle = (id: string) =>
    setTicked((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const shownTicked = PEOPLE.some((person) => ticked.has(person.id));
  return (
    <SelectModeScope mode={selectMode}>
      <div className="bg-canvas p-3">
        <ListCountRow
          shown={PEOPLE.length}
          of={47}
          selected={ticked.size}
          selectMode={selectMode}
          selection={{
            boundary: PEOPLE.every((person) => ticked.has(person.id)) ? 'all-taken' : 'available',
            anyShownSelected: shownTicked,
            onSelectShown: () => setTicked((was) => new Set([...was, ...PEOPLE.map((p) => p.id)])),
            onDeselectShown: () =>
              setTicked(
                (was) => new Set([...was].filter((id) => !PEOPLE.some((p) => p.id === id))),
              ),
            selectShownTitle: 'Add the members shown to the selection',
            deselectShownTitle: 'Untick the members shown',
          }}
        />
        <div className="space-y-(--sp-rung)">
          {PEOPLE.map((person) => (
            <PersonRow
              key={person.id}
              person={person}
              ticked={ticked.has(person.id)}
              onToggle={() => toggle(person.id)}
              open={openId === person.id}
              onOpen={() => {
                onOpen(person.id);
                setOpenId((was) => (was === person.id ? null : person.id));
              }}
            />
          ))}
        </div>
      </div>
    </SelectModeScope>
  );
};

/**
 * `ListRow`'s `selection`: the one mechanism every list uses to tick a row.
 * Outside Select mode a tap does what the row does and only a ticked row shows
 * its mark; in Select mode every mark opens and a tap anywhere on the row ticks it.
 */
const meta = {
  title: 'Components/Design system/ListRow/Select mode',
  component: PeopleList,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          '`ListRow` draws its own selection mark when handed a `selection`, so no list ' +
          'hand-rolls a checkbox. The mark is a real checkbox (`Checkbox` `appearance="mark"`) ' +
          'named after the row.\n\n' +
          '**At rest** a tap does what the row does — here, the chevron opens the details. An ' +
          'unticked row’s mark is collapsed to zero width and `inert`; a ticked row keeps its ' +
          'mark, so a pick stays visible while scrolling and can be unticked in place.\n\n' +
          '**In Select mode** (the list’s **Select** control) every mark opens — ' +
          '`grid-template-columns` 0fr → 1fr over `--dur-move`, so the interior slides over — ' +
          'the row’s own controls go `inert`, and a label for the checkbox covers the card, so ' +
          'a tap anywhere ticks. Tab moves checkbox to checkbox, Space ticks, and Escape leaves ' +
          'the mode with focus back on **Select**. Ticks survive leaving the mode.',
      },
    },
  },
} satisfies Meta<typeof PeopleList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** At rest, one row ticked: only that row shows its mark; the rest open on tap. */
export const AtRest: Story = {
  args: { initiallyTicked: ['u2'], onOpen: fn() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('checkbox', { name: 'Select Diego Fernández' })).toBeChecked();
    // An unticked row's mark is held out of the tab order and the a11y tree.
    const amaraMark = canvasElement.querySelector('[data-shown="false"]');
    await expect(amaraMark).toHaveAttribute('inert');
    // A tap opens, as it always has.
    await userEvent.click(canvas.getByRole('button', { name: 'Show details for Amara Okonkwo' }));
    await expect(args.onOpen).toHaveBeenCalledWith('u1');
  },
};

/**
 * In Select mode with rows ticked. Tapping a row's text ticks it; the row's own
 * chevron does not open, because the row's controls are `inert` in the mode.
 */
export const InSelectMode: Story = {
  args: { initiallyTicked: ['u2', 'u4'], onOpen: fn() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Select' }));
    await expect(canvas.getByRole('status')).toHaveTextContent(SELECT_MODE_ON);
    await expect(canvasElement.querySelectorAll('[data-shown="true"]')).toHaveLength(5);

    // A tap on the row ticks it through the label that covers the card. The covering
    // is Tailwind layout, which the browser test runner does not apply, and
    // `userEvent.click` ignores `inert`, so a click on the row's text would never
    // reach the label here; click the label itself and assert what it is wired to.
    const mei = canvas.getByRole('checkbox', { name: 'Select Mei Tanaka' });
    const label = canvasElement.querySelector<HTMLLabelElement>(`label[for="${mei.id}"]`);
    await expect(label).not.toBeNull();
    await expect(label).toHaveAttribute('aria-hidden', 'true');
    await userEvent.click(label!);
    await expect(mei).toBeChecked();
    await expect(args.onOpen).not.toHaveBeenCalled();
    // The row's own control is held inert while a tap means "tick".
    const chevron = canvas.getByRole('button', { name: 'Show details for Mei Tanaka' });
    await expect(chevron.closest('[inert]')).not.toBeNull();
  },
};

/** Keyboard: Tab reaches each checkbox, Space ticks, Escape leaves the mode. */
export const Keyboard: Story = {
  args: { initiallyTicked: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Select' }));
    // What a browser's Tab can reach: `userEvent.tab` ignores `inert` and would stop
    // on a row's chevron, so read the order off the DOM instead. After **Done**, it
    // is each row's checkbox in turn and nothing else.
    const tabbable = [...canvasElement.querySelectorAll<HTMLElement>('button, input')].filter(
      (element) => !element.closest('[inert]'),
    );
    const afterDone = tabbable.slice(
      tabbable.indexOf(canvas.getByRole('button', { name: 'Done' })) + 1,
    );
    await expect(afterDone.map((element) => element.getAttribute('aria-label'))).toEqual(
      PEOPLE.map((person) => `Select ${person.name}`),
    );
    await userEvent.tab();
    const first = canvas.getByRole('checkbox', { name: 'Select Amara Okonkwo' });
    await expect(first).toHaveFocus();
    await userEvent.keyboard(' ');
    await expect(first).toBeChecked();
    const second = canvas.getByRole('checkbox', { name: 'Select Diego Fernández' });
    second.focus();
    await expect(second).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Select' })).toHaveFocus());
    // Leaving the mode kept the tick.
    await expect(first).toBeChecked();
  },
};

/** Entering and leaving with motion on: the marks open and the rows slide over. */
export const Motion: Story = {
  parameters: { motion: 'on' },
  args: { initiallyTicked: ['u2'] },
};

/** 360px: Select stays a labelled button; the cluster wraps above the count. */
export const At360: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
  args: { initiallyTicked: ['u2', 'u4'] },
};

/** 480px, the default panel width. */
export const At480: Story = {
  parameters: { viewport: { value: 'sidepanelDefault' } },
  args: { initiallyTicked: ['u2', 'u4'] },
};
