import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type FC, type ReactElement, type ReactNode } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import ActionBar from './ActionBar';
import type { ActionSelectionBar } from './ActionBarSelection';
import Button from './Button';
import Eyebrow from './Eyebrow';

/** The page row a group detail rung shows at rest. */
const pageActions = [
  { id: 'add', label: 'Add', icon: 'plus' as const, variant: 'primary' as const, onClick: fn() },
  { id: 'compare', label: 'Compare', icon: 'users' as const, onClick: fn() },
  { id: 'check', label: 'Check user', icon: 'search' as const, onClick: fn() },
  {
    id: 'export',
    label: 'Export members',
    icon: 'download' as const,
    priority: 'tier' as const,
    onClick: fn(),
  },
];

/** The danger verb's block: the consequence beside the control, not only in the confirm. */
const removeBlock = (
  <div className="space-y-(--sp-field) border-t border-neutral-200 pt-3">
    <Eyebrow>Membership</Eyebrow>
    <div className="flex flex-wrap items-center justify-between gap-(--sp-field)">
      <span className="text-xs text-danger-text">Cannot be undone from here</span>
      <Button variant="danger" size="sm" icon="trash" onClick={fn()}>
        Remove from this group
      </Button>
    </div>
  </div>
);

/** A selection bar as the group rung would hand it. */
const bar = (overrides: Partial<ActionSelectionBar> = {}): ActionSelectionBar => ({
  active: true,
  count: 3,
  note: '3 more elsewhere, not included',
  ariaLabel: 'Actions for the ticked members',
  clearLabel: 'Untick the rows ticked here',
  onClear: fn(),
  actions: [
    { id: 'set-attribute', label: 'Set attribute', icon: 'pencil', onClick: fn() },
    { id: 'copy-emails', label: 'Copy emails', icon: 'clipboard', priority: 'tier', onClick: fn() },
    {
      id: 'export-ticked',
      label: 'Export ticked',
      icon: 'download',
      priority: 'tier',
      onClick: fn(),
    },
  ],
  expansion: removeBlock,
  ...overrides,
});

/**
 * The strip's selection bar: the action row crossfades into *× · N selected · verbs ·
 * More* while rows on the page are ticked, in the same cell, so nothing below moves.
 */
const meta = {
  title: 'Components/Design system/ActionBar/Selection bar',
  component: ActionBar,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          "`selectionBar` turns an `ActionBar`'s action row into a selection bar while rows on " +
          'the page are ticked. The two rows share one grid cell: the page row slides up and ' +
          'fades out over `--dur-quick` on the exit curve, the bar rises in over `--dur-move` ' +
          'on the entrance curve, and the cell keeps its height, so the list below never ' +
          'moves. Unticking the last row, or pressing **×**, plays it backwards.\n\n' +
          'The title is the count; `note` is the caller’s one sentence of scope under it. A ' +
          '`flex` verb sits in the bar at the default width and moves behind the bar’s own ' +
          '**More** below 400px; `tier` verbs and `expansion` always live there. While the bar ' +
          'shows, the page’s tier is closed and its row is `inert`; focus inside the leaving ' +
          'row moves to the first control of the arriving one.\n\n' +
          'Stories run with motion off; `Crossfade` opts back in.',
      },
    },
  },
  args: {
    ariaLabel: 'Actions for Engineering - All',
    sticky: false,
    actions: pageActions,
  },
} satisfies Meta<typeof ActionBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The 360px floor, inline because the headless suite loads no application CSS. */
const frame = (width: number, strip: ReactNode): ReactElement => (
  <div className="bg-canvas p-3" style={{ inlineSize: `${width}px` }}>
    {strip}
  </div>
);

/**
 * Nothing ticked: the page row is on screen. The bar is already in the cell —
 * mounted, `inert` and marked off — which is what lets the first tick crossfade
 * rather than insert a row.
 */
export const NothingTicked: Story = {
  args: { selectionBar: bar({ active: false }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Add' })).toBeInTheDocument();
    const selection = canvas.getByTestId('action-bar-selection');
    await expect(selection).toHaveAttribute('data-off', 'true');
    await expect(selection).toHaveAttribute('inert');
  },
};

/**
 * Rows ticked: the bar is the row on screen. Its title is the count, the scope
 * sentence sits under it, and the page row is held `inert` in the same cell.
 */
export const RowsTicked: Story = {
  args: { selectionBar: bar() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const selection = canvas.getByTestId('action-bar-selection');
    await expect(selection).toHaveAttribute('data-off', 'false');
    await expect(selection).not.toHaveAttribute('inert');
    await expect(within(selection).getByText('3 selected')).toBeInTheDocument();
    await expect(within(selection).getByText('3 more elsewhere, not included')).toBeInTheDocument();
    await expect(
      within(selection).getByRole('button', { name: 'Untick the rows ticked here' }),
    ).toBeInTheDocument();
    const page = canvasElement.querySelector('.bar-layer-page');
    await expect(page).toHaveAttribute('inert');
  },
};

/**
 * The bar's **More** opened: the tier verbs, then the danger block with its
 * consequence beside the control. The page's tier stays closed.
 */
export const MoreOpen: Story = {
  args: { selectionBar: bar() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const selection = canvas.getByTestId('action-bar-selection');
    await userEvent.click(within(selection).getByRole('button', { name: 'More' }));
    const tier = canvas.getByTestId('action-bar-selection-tier');
    await expect(tier).toHaveAttribute('data-open', 'true');
    await expect(within(tier).getByRole('button', { name: 'Copy emails' })).toBeInTheDocument();
    await expect(within(tier).getByText('Cannot be undone from here')).toBeInTheDocument();
    await expect(
      within(tier).getByRole('button', { name: 'Remove from this group' }),
    ).toBeInTheDocument();
  },
};

/** No note: nothing is ticked anywhere else, so the title stands alone. */
export const NothingElsewhere: Story = {
  args: { selectionBar: bar({ count: 1, note: undefined }) },
};

/** At 360px: Set attribute moves behind the bar's More; the two-line count stays. */
export const At360: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
  args: { selectionBar: bar() },
  render: (args) => frame(360, <ActionBar {...args} />),
};

/** At 480px, the default panel width: Set attribute sits in the bar. */
export const At480: Story = {
  parameters: { viewport: { value: 'sidepanelDefault' } },
  args: { selectionBar: bar() },
  render: (args) => frame(480, <ActionBar {...args} />),
};

/**
 * Ticking and unticking, live. The page row's last verb stands in for the list
 * (a tick there turns the bar on); **×** turns it off. Motion is on, so the
 * crossfade plays: the page row up and out, the bar up and in, in one cell.
 *
 * Focus follows: pressing the stand-in from the keyboard leaves focus on a control
 * that has just gone `inert`, so the strip hands it to the bar's first control,
 * **×** — and pressing **×** hands it back to the page row's first.
 */
const CrossfadeHarness: FC<{ width: number }> = ({ width }) => {
  const [ticked, setTicked] = useState(0);
  return frame(
    width,
    <ActionBar
      ariaLabel="Actions for Engineering - All"
      sticky={false}
      actions={[
        ...pageActions.slice(0, 2),
        { id: 'tick', label: 'Tick 3 rows', onClick: () => setTicked(3) },
        pageActions[3],
      ]}
      selectionBar={bar({ active: ticked > 0, count: ticked, onClear: () => setTicked(0) })}
    />,
  );
};

export const Crossfade: Story = {
  parameters: { motion: 'on' },
  render: () => <CrossfadeHarness width={480} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tick = canvas.getByRole('button', { name: 'Tick 3 rows' });
    tick.focus();
    await userEvent.keyboard('{Enter}');
    const clear = canvas.getByRole('button', { name: 'Untick the rows ticked here' });
    await waitFor(() => expect(clear).toHaveFocus());
    await expect(canvas.getByTestId('action-bar-selection')).toHaveAttribute('data-off', 'false');

    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Add' })).toHaveFocus());
    // While it leaves, the bar still reads the count it had — never "0 selected".
    await expect(canvas.getByText('3 selected')).toBeInTheDocument();
  },
};

/** The same, at the 360px floor. */
export const CrossfadeAt360: Story = {
  parameters: { motion: 'on', viewport: { value: 'sidepanelCompact' } },
  render: () => <CrossfadeHarness width={360} />,
};

/**
 * Reduced motion (the stories' default): the swap is immediate — the blanket rule
 * shortens both transitions to `1ms` and zeroes the leaving row's `visibility` hold.
 */
export const ReducedMotion: Story = {
  parameters: { motion: 'off' },
  render: () => <CrossfadeHarness width={480} />,
};
