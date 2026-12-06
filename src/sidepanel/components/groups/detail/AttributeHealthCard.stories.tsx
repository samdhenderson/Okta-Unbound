import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import AttributeHealthCard, { type AttributeHealthCardProps } from './AttributeHealthCard';
import BreakdownDetailsModal from '../../members/BreakdownDetailsModal';
import {
  attributeSignals,
  NONE_VALUE,
  OTHER_VALUE,
  type AttributeSummary,
  type BreakdownRow,
} from '../../members/memberAnalytics';
import type { AttributeRuleRef } from '../../../../shared/rules/groupAttributeIndex';

const summary: AttributeSummary = {
  key: 'department',
  label: 'Department',
  distinct: 2,
  populated: 9,
  total: 12,
  fillRate: 75,
  rows: [
    { value: 'Engineering', label: 'Engineering', count: 5, pct: 41.7 },
    { value: 'Product', label: 'Product', count: 4, pct: 33.3 },
    { value: NONE_VALUE, label: '(none)', count: 3, pct: 25 },
  ],
  driftValues: [],
};

const rules: AttributeRuleRef[] = [{ ruleId: '0prFAKE1', ruleName: 'Eng & Product — full-time' }];

const meta = {
  title: 'Components/App screens/Groups/AttributeHealthCard',
  component: AttributeHealthCard,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    // The card's "Depended on by" heading is an `<h3>` with no page heading above
    // it in isolation; the pane that mounts the grid supplies the surrounding
    // levels.
    a11y: { config: { rules: [{ id: 'heading-order', enabled: false }] } },
    docs: {
      description: {
        component:
          "One card in the Insights tab's attribute grid: how one profile attribute is " +
          "actually populated across this group's members. Every attribute gets the same " +
          'card — severity is carried by order and by badges, never by a second card shape — ' +
          'and the badges survive the collapse, so the ranking never looks arbitrary.\n\n' +
          'Three stages: collapsed (title, badges, spread bar, value count), expanded (the ' +
          'value list, the blank line, the dependent rules), and a modal reveal over the full ' +
          'distribution via `onShowOther`. Outliers are marked with the word "Outlier:", ' +
          'never corrected and never by colour alone.',
      },
    },
  },
  argTypes: {
    summary: { description: "The attribute's precomputed distribution." },
    signals: { description: 'Why this attribute ranks where it does. Rendered as badges.' },
    rules: { description: 'Feeding rules referencing this attribute. Empty renders no block.' },
    onNavigateToRule: { description: 'Deep-links a dependent rule into the Rules tab.' },
    onShowOther: { description: 'Opens the full distribution, tail included.' },
    defaultExpanded: { description: 'Starts the card expanded. For stories and tests.' },
  },
  args: { summary, rules, signals: attributeSignals(summary, 1), onNavigateToRule: fn() },
  decorators: [
    (Story) => (
      <div className="w-72">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AttributeHealthCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Stage one: title, badges, spread bar, value count. Nothing else. */
export const Collapsed: Story = {};

/** The badges are in stage one on purpose: the reason for the ranking travels with the card. */
export const CollapsedKeepsItsBadges: Story = {
  play: async ({ canvas, canvasElement }) => {
    // The reason is legible without opening anything…
    await expect(canvas.getByText('A rule depends on it')).toBeVisible();
    // …and it is a phrase, not a bare number.
    await expect(canvas.queryByText('1')).toBeNull();

    // The disclosure states it is closed, and the region it names is `inert` —
    // so the value list is out of the tab order and the accessibility tree.
    // (This runner loads no CSS, so the *visual* collapse is not assertable
    // here; the ARIA state is what actually carries the meaning anyway.)
    const toggle = canvas.getByRole('button', { name: /Show the value breakdown/ });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');

    const regionId = toggle.getAttribute('aria-controls');
    const region = regionId ? canvasElement.ownerDocument.getElementById(regionId) : null;
    await expect(region).not.toBeNull();
    await expect(region).toHaveAttribute('inert');
  },
};

/** Stage two: the same card, opened. */
export const Expanded: Story = {
  args: { defaultExpanded: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Engineering')).toBeVisible();
    await expect(canvas.getByText('Depended on by 1 rule')).toBeVisible();
    // A blank is not a value: it gets its own line, not a row in the list.
    await expect(canvas.getByText(/Blank in 3 of 12 members/)).toBeVisible();
    // Badges are still there — they belong to every stage.
    await expect(canvas.getByText('A rule depends on it')).toBeVisible();
  },
};

/** The disclosure is a real button: it takes focus, Enter activates, `aria-expanded` tracks. */
export const KeyboardOperable: Story = {
  play: async ({ canvas }) => {
    const toggle = canvas.getByRole('button', { name: /Show the value breakdown/ });

    toggle.focus();
    await expect(toggle).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    const opened = canvas.getByRole('button', { name: /Hide the value breakdown/ });
    await expect(opened).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByText('Engineering')).toBeVisible();

    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('button', { name: /Show the value breakdown/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  },
};

/** Two rules depend on the same attribute. */
export const MultipleRules: Story = {
  args: {
    defaultExpanded: true,
    signals: attributeSignals(summary, 2),
    rules: [
      { ruleId: '0prFAKE1', ruleName: 'Eng & Product — full-time' },
      { ruleId: '0prFAKE2', ruleName: 'Legacy import' },
    ],
  },
};

/** Fully populated — no blank line at all. */
export const FullyPopulated: Story = {
  args: {
    defaultExpanded: true,
    summary: {
      ...summary,
      populated: 12,
      fillRate: 100,
      rows: [
        { value: 'Engineering', label: 'Engineering', count: 8, pct: 66.7 },
        { value: 'Product', label: 'Product', count: 4, pct: 33.3 },
      ],
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/Blank in/)).toBeNull();
  },
};

/** Nothing flagged: the same card with no badges, demoted by position rather than by shape. */
export const Quiet: Story = {
  args: { signals: [], rules: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('department')).toBeVisible();
    await expect(canvas.getByRole('button', { name: /Show the value breakdown/ })).toBeVisible();
  },
};

/** No feeding rule reads this attribute: the block is omitted rather than shown as "0 rules". */
export const NoDependentRules: Story = {
  args: { rules: [], signals: [], defaultExpanded: true },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/Depended on by/)).toBeNull();
    await expect(canvas.getByText('Engineering')).toBeVisible();
  },
};

const driftSummary: AttributeSummary = {
  key: 'department',
  label: 'Department',
  distinct: 3,
  populated: 100,
  total: 100,
  fillRate: 100,
  rows: [
    { value: 'Engineering', label: 'Engineering', count: 94, pct: 94 },
    { value: 'engineering', label: 'engineering', count: 4, pct: 4 },
    { value: 'ENGINEERING', label: 'ENGINEERING', count: 2, pct: 2 },
  ],
  driftValues: ['Engineering', 'engineering', 'ENGINEERING'],
};

/**
 * Config drift: one dominant spelling and two stragglers. The badge counts
 * near-duplicates anywhere; the `Outlier:` markers are the narrower per-value claim.
 */
export const WithDrift: Story = {
  args: {
    rules: [],
    summary: driftSummary,
    signals: attributeSignals(driftSummary, 0),
    defaultExpanded: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('3 near-duplicate values')).toBeVisible();
    await expect(canvas.getAllByText('Outlier:')).toHaveLength(2);
    // The dominant value is never itself an outlier.
    await expect(canvas.getByText('Engineering')).toBeVisible();
  },
};

const spreadSummary: AttributeSummary = {
  key: 'department',
  label: 'Department',
  distinct: 3,
  populated: 100,
  total: 100,
  fillRate: 100,
  rows: [
    { value: 'Engineering', label: 'Engineering', count: 40, pct: 40 },
    { value: 'Sales', label: 'Sales', count: 35, pct: 35 },
    { value: 'Support', label: 'Support', count: 25, pct: 25 },
  ],
  driftValues: [],
};

/** A legitimate three-way split: no house style to diverge from, so nothing is flagged. */
export const LegitimateSpreadIsNotDrift: Story = {
  args: {
    rules: [],
    summary: spreadSummary,
    signals: attributeSignals(spreadSummary, 0),
    defaultExpanded: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/outlier/i)).toBeNull();
    await expect(canvas.queryByText(/near-duplicate/)).toBeNull();
  },
};

/** A truncated attribute: the leading values, with the rest folded into one `Other` row. */
const truncated: AttributeSummary = {
  key: 'costCenter',
  label: 'Cost center',
  distinct: 9,
  populated: 40,
  total: 40,
  fillRate: 100,
  rows: [
    { value: 'CC-1000', label: 'CC-1000', count: 12, pct: 30 },
    { value: 'CC-1001', label: 'CC-1001', count: 10, pct: 25 },
    { value: 'CC-1002', label: 'CC-1002', count: 6, pct: 15 },
    { value: OTHER_VALUE, label: 'Other (6 values)', count: 12, pct: 30 },
  ],
  driftValues: [],
};

/** The full distribution the pane re-derives with `computeDimensionBreakdown`. */
const fullRows: BreakdownRow[] = [
  { value: 'CC-1000', label: 'CC-1000', count: 12, pct: 30 },
  { value: 'CC-1001', label: 'CC-1001', count: 10, pct: 25 },
  { value: 'CC-1002', label: 'CC-1002', count: 6, pct: 15 },
  { value: 'CC-2001', label: 'CC-2001', count: 3, pct: 7.5 },
  { value: 'CC-2002', label: 'CC-2002', count: 3, pct: 7.5 },
  { value: 'CC-2003', label: 'CC-2003', count: 2, pct: 5 },
  { value: 'CC-2004', label: 'CC-2004', count: 2, pct: 5 },
  { value: 'CC-2005', label: 'CC-2005', count: 1, pct: 2.5 },
  { value: 'CC-2006', label: 'CC-2006', count: 1, pct: 2.5 },
];

/** The pane's wiring in miniature: `onShowOther` opens the read-only `BreakdownDetailsModal`. */
const OtherDrillIn = (props: AttributeHealthCardProps) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <AttributeHealthCard {...props} onShowOther={() => setOpen(true)} />
      <BreakdownDetailsModal
        isOpen={open}
        onClose={() => setOpen(false)}
        title="Cost center"
        rows={fullRows}
        activeValues={new Set()}
      />
    </>
  );
};

/** All three stages in order: the tail is measured, then the kept values, then the folded six. */
export const ThreeStages: Story = {
  args: {
    rules: [],
    summary: truncated,
    signals: attributeSignals(truncated, 0),
  },
  render: (args) => <OtherDrillIn {...args} />,
  play: async ({ canvas, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);

    // Stage one: the tail is measured on the collapsed card, and it says so.
    await expect(canvas.getByText('30% hidden in the tail')).toBeVisible();
    await expect(canvas.getByRole('button', { name: /Show the value breakdown/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );

    // Stage two.
    await userEvent.click(canvas.getByRole('button', { name: /Show the value breakdown/ }));
    await expect(canvas.getByText('CC-1000')).toBeVisible();
    // The card names the tail's size and still none of its contents.
    await expect(canvas.queryByText('CC-2006')).toBeNull();

    // Stage three.
    await userEvent.click(canvas.getByRole('button', { name: /Show all 9 values/ }));
    const dialog = await body.findByRole('dialog');
    await expect(within(dialog).getByText('CC-2006')).toBeVisible();
    await expect(within(dialog).getByText('CC-2001')).toBeVisible();

    // Read-only here: nothing offers a filter it could not apply.
    await expect(within(dialog).queryByText(/filter the member list/)).toBeNull();
    await expect(within(dialog).getByRole('button', { name: /CC-2006/ })).toBeDisabled();
  },
};

/** Without a handler the third stage is not offered at all: no control that goes nowhere. */
export const NoRevealWhenUnwired: Story = {
  args: {
    rules: [],
    summary: truncated,
    signals: attributeSignals(truncated, 0),
    defaultExpanded: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Other (6 values)')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: /Show all/ })).toBeNull();
  },
};
