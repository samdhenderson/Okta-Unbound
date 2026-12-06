import React, { useId, useRef, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import Button from './Button';
import Input from './Input';
import Popover, { type PopoverSection } from './Popover';
import ValueChip from './ValueChip';

/** Fixture sections, shaped like the rule builder's value popover. Fake schema only. */
function valueSections(onPick: (what: string) => void): PopoverSection[] {
  const option = (id: string, label: string, meta?: string, extra = {}) => ({
    id,
    label,
    meta,
    metaMono: true,
    onSelect: () => onPick(label),
    ...extra,
  });
  return [
    {
      id: 'attributes',
      title: 'Attributes',
      options: [
        option('dept', 'Department', 'user.department', { checked: true }),
        option('email', 'Primary email', 'user.email'),
        option('title', 'Title', 'user.title'),
        option('roles', 'Roles', 'appuser.roles', {
          disabledReason: 'App user attributes belong to mappings, not rules.',
        }),
      ],
    },
    {
      id: 'steps',
      title: 'Add a function step',
      options: [
        option('lower', 'lower case', 'String.toLowerCase'),
        option('after', 'part after “@”', 'String.substringAfter'),
        option('since', 'time since', 'Time.now', {
          disabledReason: 'Write time functions in Text.',
        }),
      ],
    },
  ];
}

/** Keep the options whose label contains the query, case-insensitively. */
function filterSections(sections: PopoverSection[], query: string): PopoverSection[] {
  const q = query.trim().toLowerCase();
  if (!q) return sections;
  return sections.map((section) => ({
    ...section,
    options: section.options.filter((o) => String(o.label).toLowerCase().includes(q)),
  }));
}

interface HarnessProps {
  /** Render the search field. */
  withSearch?: boolean;
  /** Render a step's argument field above the options. */
  withArgument?: boolean;
}

/** A value chip that opens the popover below its row, plus a control elsewhere to click. */
const Harness: React.FC<HarnessProps> = ({ withSearch = true, withArgument = false }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [argument, setArgument] = useState('@');
  const [picked, setPicked] = useState<string | null>(null);
  const chipRef = useRef<HTMLButtonElement>(null);
  const popoverId = useId();
  const sections = filterSections(valueSections(setPicked), query);

  return (
    <div className="flex w-90 max-w-full flex-col gap-3">
      <div className="flex flex-col rounded-md border border-neutral-200 bg-white p-2">
        <div className="flex flex-wrap items-center gap-1.5 text-sm text-neutral-900">
          <ValueChip
            ref={chipRef}
            variant="attribute"
            label="user.department"
            expanded={open}
            hasPopup="dialog"
            controls={open ? popoverId : undefined}
            onClick={() => {
              setQuery('');
              setOpen((was) => !was);
            }}
          />
          <span>is</span>
          <span>“Sales”</span>
        </div>
        <Popover
          id={popoverId}
          open={open}
          onClose={() => setOpen(false)}
          returnFocusTo={chipRef}
          label="Choose a value"
          title={withArgument ? 'Step: part after · String.substringAfter' : undefined}
          header={
            withArgument ? (
              <Input size="sm" label="Text to split at" value={argument} onChange={setArgument} />
            ) : undefined
          }
          search={
            withSearch
              ? { value: query, onChange: setQuery, label: 'Search attributes and steps' }
              : undefined
          }
          sections={sections}
          emptyText={`No attribute or step matches “${query}”.`}
        />
      </div>
      <p role="status" className="text-sm text-neutral-700">
        {picked ? `Picked ${picked}` : 'Nothing picked'}
      </p>
      <Button size="sm">Somewhere else</Button>
    </div>
  );
};

/** An anchored, searchable, sectioned choice panel that opens in flow below its row. */
const meta = {
  title: 'Components/Design system/Popover',
  component: Popover,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The rule builder’s value, step and add-a-condition picker. It renders **in flow, ' +
          'directly below its row** — not portalled — so the side panel’s scroller never clips ' +
          'it.\n\n' +
          'A non-modal `role="dialog"` holding an optional search field and one ' +
          '`role="listbox"`. Focus stays in the search field (a `combobox`) or on the listbox; ' +
          'the active option is pointed at with `aria-activedescendant`. ↑/↓ move across ' +
          'sections and reach disabled options too, Home/End jump, Enter runs. Escape closes and ' +
          'returns focus to `returnFocusTo`; an outside pointer-down or tabbing out closes too. ' +
          'Disabled options stay visible with their reason underneath.',
      },
    },
  },
  argTypes: {
    open: { description: 'Whether the popover is showing. Closed, it renders nothing.' },
    onClose: { description: 'Escape, outside pointer-down, tabbing out, or after an option runs.' },
    returnFocusTo: {
      description: 'The trigger. Focus returns here; a press on it is not outside.',
    },
    label: { description: 'Accessible name of the panel and its listbox.' },
    title: { description: 'Visible heading; names the panel when set.' },
    search: { description: 'Optional search field `{ value, onChange, label, placeholder }`.' },
    sections: { description: 'Sections of options. A section with no options renders nothing.' },
    emptyText: { description: 'Shown in place of the list when no option is left.' },
    header: { description: 'Free-form content above the list — a step’s argument field.' },
    footer: { description: 'Free-form content below the list.' },
    initialFocusRef: { description: 'Focus this on open instead of the search field or listbox.' },
    id: { description: 'DOM id of the panel, for the trigger’s `aria-controls`.' },
  },
  args: {
    open: true,
    onClose: fn(),
    returnFocusTo: { current: null },
    label: 'Choose a value',
    sections: valueSections(fn()),
  },
  decorators: [
    (Story) => (
      <div className="w-90 max-w-full">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Popover>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The panel on its own: sections, a ✓ on the current attribute, disabled options with reasons. */
export const Default: Story = {
  args: {
    search: { value: '', onChange: fn(), label: 'Search attributes and steps' },
  },
};

/** Opens below its row; ↑/↓ land on the disabled option too, Enter runs, focus returns to the chip. */
export const KeyboardSelection: Story = {
  render: () => <Harness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chip = canvas.getByRole('button', { name: 'user.department' });

    await userEvent.click(chip);
    const search = await canvas.findByRole('combobox', { name: 'Search attributes and steps' });
    expect(document.activeElement).toBe(search);
    expect(chip).toHaveAttribute('aria-expanded', 'true');

    const activeName = () => {
      const id = search.getAttribute('aria-activedescendant');
      return id ? canvasElement.ownerDocument.getElementById(id)?.textContent : null;
    };
    expect(activeName()).toContain('Department');

    // Title → Roles (disabled, but reachable so its reason is read).
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(activeName()).toContain('Roles');

    // Enter does nothing on it: the popover stays open.
    await userEvent.keyboard('{Enter}');
    expect(canvas.getByRole('dialog')).toBeInTheDocument();
    expect(canvas.getByRole('status')).not.toHaveTextContent('Picked');

    // → lower case, across the section boundary.
    await userEvent.keyboard('{ArrowDown}');
    expect(activeName()).toContain('lower case');

    // End lands on the last option, the disabled "time since"; one step up is "part after".
    await userEvent.keyboard('{End}');
    expect(activeName()).toContain('time since');
    await userEvent.keyboard('{ArrowUp}');
    expect(activeName()).toContain('part after');

    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    expect(canvas.getByRole('status')).toHaveTextContent('Picked part after “@”');
    expect(document.activeElement).toBe(chip);
  },
};

/** Typing filters the list; the empty state names what was searched. */
export const SearchFilters: Story = {
  render: () => <Harness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'user.department' }));
    const search = await canvas.findByRole('combobox');

    await userEvent.type(search, 'mail');
    expect(canvas.getAllByRole('option')).toHaveLength(1);

    await userEvent.type(search, 'zzz');
    expect(canvas.queryAllByRole('option')).toHaveLength(0);
    expect(canvas.getByText('No attribute or step matches “mailzzz”.')).toBeVisible();
    expect(search).toHaveAttribute('aria-expanded', 'false');
  },
};

/** Escape closes and returns focus; a pointer-down outside closes too. */
export const Dismissal: Story = {
  render: () => <Harness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chip = canvas.getByRole('button', { name: 'user.department' });

    await userEvent.click(chip);
    await canvas.findByRole('dialog', { name: 'Choose a value' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(chip);

    await userEvent.click(chip);
    await canvas.findByRole('dialog');
    await userEvent.click(canvas.getByRole('button', { name: 'Somewhere else' }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    expect(canvas.getByRole('status')).toHaveTextContent('Nothing picked');
  },
};

/** No search field: the listbox itself takes focus on open and owns the arrows. */
export const WithoutSearch: Story = {
  render: () => <Harness withSearch={false} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'user.department' }));
    const listbox = await canvas.findByRole('listbox', { name: 'Choose a value' });
    expect(document.activeElement).toBe(listbox);

    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(canvas.getByRole('status')).toHaveTextContent('Picked Primary email');
  },
};

/** The step popover's shape: a title, an argument field above the options, then the list. */
export const WithArgumentField: Story = {
  render: () => <Harness withSearch={false} withArgument />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'user.department' }));
    const dialog = await canvas.findByRole('dialog', {
      name: 'Step: part after · String.substringAfter',
    });
    const field = within(dialog).getByLabelText('Text to split at');

    // Tabbing from the listbox back into the argument field keeps the popover open.
    await userEvent.tab({ shift: true });
    expect(document.activeElement).toBe(field);
    expect(canvas.getByRole('dialog')).toBeInTheDocument();
  },
};
