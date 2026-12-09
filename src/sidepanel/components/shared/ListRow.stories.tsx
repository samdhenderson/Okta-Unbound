import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import Badge from './Badge';
import ListRow from './ListRow';

/**
 * The card a list row sits in — border, radius, hover, padding, state. Owns the
 * box, never the interior.
 */
const meta = {
  title: 'Components/Design system/ListRow',
  component: ListRow,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The chrome every list row shares: radius, resting border, hover border and ' +
          'transition are fixed with no prop to change them, and only `density`, `state`, ' +
          '`tone`, `flash`, `body`, `frame` and `as` are exposed. The interior belongs to the feature and ' +
          'follows the typography contract in `docs/component-primitives.md`.\n\n' +
          'Prefer `StretchedButton` over `as="button"` when the row contains its own ' +
          'controls — a button cannot legally contain a checkbox or another button.',
      },
    },
  },
  argTypes: {
    children: { description: "The row's content, owned by the feature." },
    density: {
      description: 'Padding, named for the spacing role it resolves to: `row` or `card`.',
    },
    state: { description: 'Resting appearance: `default`, `selected`, or `highlighted`.' },
    tone: {
      description:
        'A staged change: `added` (success fill) or `removed` (danger fill, the ' +
        '`data-row-primary` element struck through). Overrides `state`’s paint.',
    },
    flash: { description: 'One-shot success confirmation via `animate-affirm-flash`.' },
    as: { description: 'Element to render: `div`, `li`, `a`, or `button`.' },
    onClick: { description: 'Activation handler; supplying it makes the row interactive.' },
    href: { description: '`href` for `as="a"`.' },
    target: { description: 'Link target; `_blank` also sets `rel="noopener noreferrer"`.' },
    ariaLabel: { description: 'Accessible name when the content does not supply one.' },
    describedBy: { description: '`id` of the element describing this row.' },
    dataAttributes: { description: 'Row-identity attributes (`data-group-id`, …).' },
    className: { description: 'Extra classes — layout only, never colour.' },
    testId: { description: 'Test id applied to the row element.' },
  },
  args: {
    children: null,
  },
} satisfies Meta<typeof ListRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A row's interior, in the typography the contract specifies. */
const RowBody = ({ title = 'Engineering', meta: metaLine = 'Okta group · 248 members' }) => (
  <div className="flex items-start justify-between gap-3">
    <div className="min-w-0 flex-1">
      <div className="truncate text-sm font-semibold text-neutral-900">{title}</div>
      <div className="mt-0.5 truncate text-xs text-neutral-600">{metaLine}</div>
    </div>
    <span className="shrink-0 rounded-md border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-xs font-medium text-neutral-600">
      Active
    </span>
  </div>
);

/** The default: `card` padding, resting state. */
export const Default: Story = {
  args: {
    children: <RowBody />,
  },
};

/** Both densities side by side; each resolves a `--sp-*` role, so the gap holds at every width. */
export const Densities: Story = {
  args: {
    children: null,
  },
  render: () => (
    <div className="space-y-3">
      <ListRow density="row">
        <RowBody title="row: py-(--sp-row-y) px-(--sp-row-x)" meta="Dense scanning list" />
      </ListRow>
      <ListRow density="card">
        <RowBody title="card: p-(--sp-card)" meta="Rich card with badges and a meta line" />
      </ListRow>
    </div>
  ),
};

/** All three resting states: `selected` persists, `highlighted` is a transient deep-link target. */
export const States: Story = {
  args: {
    children: null,
  },
  render: () => (
    <div className="space-y-3">
      <ListRow state="default">
        <RowBody title="default" meta="Resting" />
      </ListRow>
      <ListRow state="selected">
        <RowBody title="selected" meta="A user choice — persists" />
      </ListRow>
      <ListRow state="highlighted">
        <RowBody title="highlighted" meta="A deep-link target — transient" />
      </ListRow>
    </div>
  ),
};

/**
 * `ariaCurrent`: the row another view points at (the event an Activity picture
 * has selected). Paired with `state="highlighted"` for the paint; the attribute
 * is what a screen reader hears.
 */
export const Current: Story = {
  args: { children: null },
  render: () => (
    <ul className="space-y-3">
      <ListRow as="li" density="row">
        <RowBody title="Removed from Payroll" meta="09:02 AM" />
      </ListRow>
      <ListRow as="li" density="row" state="highlighted" ariaCurrent>
        <RowBody title="Removed from VPN Users" meta="09:03 AM · selected on the picture" />
      </ListRow>
    </ul>
  ),
  play: async ({ canvas }) => {
    const items = canvas.getAllByRole('listitem');
    await expect(items[0]).not.toHaveAttribute('aria-current');
    await expect(items[1]).toHaveAttribute('aria-current', 'true');
  },
};

/** Interactive rows: a whole-row button and a real link, both keyboard reachable. */
export const Interactive: Story = {
  args: {
    children: null,
    onClick: fn(),
  },
  render: (args) => (
    <div className="space-y-3">
      <ListRow as="button" onClick={args.onClick} ariaLabel="Open Engineering">
        <RowBody title='as="button"' meta="Whole row activates — keyboard reachable" />
      </ListRow>
      <ListRow as="a" href="#list-row-demo" target="_blank">
        <RowBody title='as="a"' meta="Real navigation — rel is set automatically" />
      </ListRow>
    </div>
  ),
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByRole('button', { name: 'Open Engineering' });

    await userEvent.click(row);
    await expect(args.onClick).toHaveBeenCalledTimes(1);

    // The keyboard path a bare `<div onClick>` never had.
    row.focus();
    await expect(row).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onClick).toHaveBeenCalledTimes(2);
  },
};

/** Pressed state, forced via the pseudo-states addon: `.press-subtle`'s `scale(.995)` depress. */
export const Pressed: Story = {
  args: {
    children: <RowBody title="Pressed" meta="scale(.995) — subtle, for a wide target" />,
  },
  render: (args) => (
    <ListRow {...args} as="button" onClick={() => {}} ariaLabel="Open Engineering" />
  ),
  parameters: { pseudo: { active: true } },
};

/** A toggle row: `ariaPressed` reports what `state="selected"` paints. */
export const Toggle: Story = {
  args: {
    children: <RowBody title="Engineering" meta="Pressed: a second press undoes it" />,
  },
  render: (args) => (
    <ListRow {...args} as="button" onClick={() => {}} ariaPressed state="selected" />
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  },
};

/** Inside a `<ul>` as `as="li"`, using the `space-y-3` separator pattern. */
export const InAList: Story = {
  args: {
    children: null,
  },
  render: () => (
    <ul className="space-y-3">
      {['Engineering', 'Design', 'Support'].map((name) => (
        <ListRow key={name} as="li" density="row">
          <RowBody title={name} meta="Okta group" />
        </ListRow>
      ))}
    </ul>
  ),
};

/**
 * An expandable row via the `body` slot: the header keeps the density padding, the
 * body sets its own, and the card clips so a `.disclose` body cannot escape the radius.
 */
export const Expandable: Story = {
  args: {
    children: null,
  },
  render: () => (
    <ListRow
      body={
        <div className="disclose" data-open="true">
          <div className="border-t border-neutral-200 bg-neutral-50 px-4 py-3">
            <p className="text-xs text-neutral-600">
              Body content sets its own padding and can carry its own background — the header above
              keeps the density padding.
            </p>
          </div>
        </div>
      }
    >
      <RowBody title="Expandable row" meta="Header keeps p-4; body sets its own" />
    </ListRow>
  ),
};

/** A one-shot success confirmation on a row that was just added or changed. */
export const Flash: Story = {
  args: {
    flash: true,
    children: <RowBody title="Just added" meta="animate-affirm-flash" />,
  },
};

/** A staged row's interior: the name carries `data-row-primary`, and a badge says the change. */
const StagedBody = ({ name, change }: { name: string; change: 'Added' | 'Removed' }) => (
  <div className="flex items-start justify-between gap-3">
    <div className="min-w-0 flex-1">
      <div data-row-primary className="truncate text-sm font-semibold text-neutral-900">
        {name}
      </div>
      <div className="mt-0.5 truncate text-xs text-neutral-700">
        {change === 'Added'
          ? 'Everyone this rule matches will be added to this group.'
          : 'People this rule added to this group are removed from it.'}
      </div>
    </div>
    <Badge variant={change === 'Added' ? 'success' : 'danger'}>{change}</Badge>
  </div>
);

/**
 * A staged change, as the target-groups editor, the merge confirm and the move
 * confirm draw it: a kept row at rest, an added row in success, a removed row in
 * danger with its name struck through. The strikethrough is paint, so each
 * changed row also says its change in a badge.
 */
export const Tones: Story = {
  args: {
    children: null,
  },
  render: () => (
    <ul className="space-y-3">
      <ListRow as="li" density="row">
        <div className="text-sm font-semibold text-neutral-900">Engineering</div>
        <div className="mt-0.5 text-xs text-neutral-600">248 members</div>
      </ListRow>
      <ListRow as="li" density="row" tone="added">
        <StagedBody name="Engineering Managers" change="Added" />
      </ListRow>
      <ListRow as="li" density="row" tone="removed">
        <StagedBody name="Contractors" change="Removed" />
      </ListRow>
    </ul>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The change is spoken, not only painted.
    await expect(canvas.getByText('Added')).toBeInTheDocument();
    await expect(canvas.getByText('Removed')).toBeInTheDocument();
    await expect(canvas.getByText('Contractors')).toBeInTheDocument();
  },
};

/**
 * Rows as the options of a listbox: `as="li"` with `role="option"`, the active one
 * `aria-selected` and addressed by `id` (what a field's `aria-activedescendant`
 * names). `onMouseDown` cancels the default so a pointer press leaves focus in the
 * field that owns the list.
 */
export const AsListboxOptions: Story = {
  args: { onMouseDown: fn() },
  render: (args) => (
    <ul role="listbox" aria-label="Suggestions" className="space-y-1">
      <ListRow
        as="li"
        role="option"
        density="row"
        id="suggestion-0"
        state="selected"
        ariaSelected
        onMouseDown={args.onMouseDown}
      >
        user.department
      </ListRow>
      <ListRow
        as="li"
        role="option"
        density="row"
        id="suggestion-1"
        ariaSelected={false}
        onMouseDown={args.onMouseDown}
      >
        user.title
      </ListRow>
    </ul>
  ),
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const options = canvas.getAllByRole('option');
    await expect(options).toHaveLength(2);
    await expect(canvas.getByRole('option', { selected: true })).toHaveAttribute(
      'id',
      'suggestion-0',
    );
    await expect(options[1]).toHaveAttribute('aria-selected', 'false');
    await userEvent.pointer({ keys: '[MouseLeft>]', target: options[1] });
    await expect(args.onMouseDown).toHaveBeenCalledTimes(1);
  },
};

/**
 * `frame="flush"`: rows sharing one bordered container. No border or radius of
 * their own, a divider inset to the text edge and none under the last row, a
 * colour-only hover, and a focus ring drawn inside the row.
 */
export const Flush: Story = {
  args: { children: null, onClick: fn() },
  render: (args) => (
    <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
      {['View group membership sources', 'Check group membership'].map((label) => (
        <ListRow
          key={label}
          as="button"
          frame="flush"
          density="row"
          onClick={args.onClick}
          className="min-h-14"
        >
          <span className="block text-sm font-semibold text-neutral-900">{label}</span>
          <span className="block text-xs text-neutral-600">Rule, direct add or app.</span>
        </ListRow>
      ))}
      <ListRow as="div" frame="flush" density="row" className="min-h-14">
        <span className="block text-sm text-neutral-900">A plain row: no control.</span>
      </ListRow>
    </div>
  ),
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /Check group membership/ }));
    await expect(args.onClick).toHaveBeenCalledTimes(1);
  },
};

/**
 * The contract at the 360px floor: a long name wraps to two lines (the clamp is
 * `line-clamp-2 break-words`, never `truncate`), its badge wraps beneath it
 * instead of squeezing it, and the secondary line wraps whole.
 */
export const LongPrimaryNarrow: Story = {
  args: { density: 'row' },
  parameters: { viewport: { value: 'sidepanelCompact' } },
  render: (args) => (
    <ListRow {...args}>
      <div className="flex flex-wrap items-start gap-x-(--sp-inline) gap-y-1">
        <h3 className="line-clamp-2 max-w-full min-w-0 text-sm font-semibold break-words text-neutral-900">
          Contractors, Offshore Engineering, and Cross-Functional Access Boundary Review Board
        </h3>
        <Badge variant="success">Active</Badge>
      </div>
      <p className="mt-0.5 text-xs break-words text-neutral-600">
        Okta group · 1,248 members · Fed by 2 rules · Pushed to 3 apps
      </p>
    </ListRow>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 3 })).toBeVisible();
    await expect(canvas.getByText('Active')).toBeVisible();
  },
};
