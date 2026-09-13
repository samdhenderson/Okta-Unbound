import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { FormattedRule } from '../../shared/types';
import RuleCard from './RuleCard';

const baseRule: FormattedRule = {
  id: '00rABCDEF1234567890',
  name: 'Engineering – Auto-assign by department',
  status: 'ACTIVE',
  condition: 'user.department == "Engineering"',
  conditionExpression: 'user.department == "Engineering"',
  groupIds: ['00g1a2b3c4d5e6f7g8h9', '00g9z8y7x6w5v4u3t2s1'],
  groupNames: ['Engineering – All', 'Slack – Eng Channel'],
  allGroupNamesMap: {
    '00g1a2b3c4d5e6f7g8h9': 'Engineering – All',
    '00g9z8y7x6w5v4u3t2s1': 'Slack – Eng Channel',
  },
  userAttributes: ['department'],
  created: '2024-01-15T09:00:00.000Z',
  lastUpdated: '2026-06-01T14:30:00.000Z',
  affectsCurrentGroup: false,
};

/** One group rule as a list row, with a way into its detail rung. */
const meta = {
  title: 'Rules/RuleCard',
  component: RuleCard,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A single Okta group rule as a list row: name, status, the badges that say how it relates to the group you arrived from, and its condition in human-readable form.\n\n' +
          '**It used to be the detail view.** The card carried an expandable body holding the condition expression, the referenced attributes, the target groups, the conflicts and the metadata — and, flex-wrapped at the bottom, four write verbs. That body is [RuleDetailView](?path=/docs/rules-ruledetailview--docs) now, under a real `ActionBar`: ADR-0030 §2 is explicit that verbs whose object is the whole entity do not belong inside a section of a card.\n\n' +
          "**Pressing the row opens it, through a `StretchedButton`.** An invisible full-bleed `<button>` rather than a click handler on a `<div>`, so Enter/Space, focus and disabled semantics come for free and the row's heading stays a heading. Its accessible name is the same on every row, so it points at *this* row's name via `aria-describedby`.\n\n" +
          '**The status is stated in text, not hue.** It was a coloured dot with no label — the one fact the row most needed to carry, available only to a reader who could see the colour and knew the convention.\n\n' +
          '**Related internals:** [ListRow](?path=/docs/shared-listrow--docs), [StretchedButton](?path=/docs/shared-stretchedbutton--docs)',
      },
    },
  },
  argTypes: {
    rule: { description: 'The formatted rule to display.' },
    onOpenRule: {
      description: "Open this rule's detail rung. Wired by the Rules tab, which has one to push.",
    },
    onOpenInRulesTab: {
      description:
        'Jump to this rule on the Rules tab. Wired by surfaces showing a rule somewhere else, whose own view stack has no rule rung to push.',
    },
    isHighlighted: {
      description: 'When true, the row flashes once on arrival (deep-link target).',
    },
    selected: {
      description: "Whether this rule is in the selection basket's `rule` partition.",
    },
    onToggleSelect: { description: "Toggles this rule's id in the selection basket." },
  },
  args: {
    rule: baseRule,
    onOpenRule: fn(),
    isHighlighted: false,
    selected: false,
    onToggleSelect: fn(),
  },
} satisfies Meta<typeof RuleCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An active rule with no conflicts. Pressing anywhere on the row opens its rung. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Open rule' }));
    await expect(args.onOpenRule).toHaveBeenCalledWith(baseRule);
  },
};

/**
 * The row names the rule it opens. `label` is identical on every row in a list, so the
 * overlay is described by this row's own heading — a reader hears "Open rule, Engineering
 * – Auto-assign by department" rather than fifty controls called the same thing.
 */
export const NamesTheRuleItOpens: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const open = canvas.getByRole('button', { name: 'Open rule' });
    const describedBy = open.getAttribute('aria-describedby');
    await expect(describedBy).toBeTruthy();
    await expect(canvas.getByText(baseRule.name)).toHaveAttribute('id', describedBy);
  },
};

/** Inactive rule — the status is a neutral badge that says so, not a grey dot. */
export const Inactive: Story = {
  args: { rule: { ...baseRule, status: 'INACTIVE' } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('INACTIVE')).toBeInTheDocument();
  },
};

/**
 * **Broken.** Okta reports `INVALID` when a rule can no longer be evaluated — most often
 * because a group its expression or its assignment names has been deleted. It places
 * nobody, exactly like a paused rule, but nobody chose it: it is a fault to go and fix,
 * so it takes a `danger` mark reading **Broken** rather than the neutral pill `INACTIVE`
 * gets. Sitting next to {@link Inactive} in this file is the point — the two must not be
 * mistakable for one another at a glance (D-085).
 */
export const Broken: Story = {
  args: { rule: { ...baseRule, status: 'INVALID' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Broken')).toBeInTheDocument();
    await expect(canvas.queryByText('INACTIVE')).not.toBeInTheDocument();
  },
};

/** Assigns into the group you arrived from — takes `ListRow`'s shared `selected` state. */
export const AffectsCurrentGroup: Story = {
  args: { rule: { ...baseRule, affectsCurrentGroup: true } },
};

/** A detected conflict is counted on the row; the detail is on the rule's rung. */
export const WithConflicts: Story = {
  args: {
    rule: {
      ...baseRule,
      conflicts: [
        {
          rule1: { id: baseRule.id, name: baseRule.name },
          rule2: { id: '00rZYXWVUT0987654321', name: 'Contractors – Auto-assign by department' },
          reason: 'Both rules assign users to "Engineering – All" based on overlapping conditions.',
          severity: 'high',
          affectedGroups: ['00g1a2b3c4d5e6f7g8h9'],
        },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('1 Conflict')).toBeInTheDocument();
  },
};

/**
 * A rule assigning into a group the org no longer has (D-061).
 *
 * Okta does not validate `actions.assignUserToGroups.groupIds` against the group
 * inventory on read, so the rule still lists the id, still reports `ACTIVE`, and adds
 * nobody — and from this list it looked exactly like a working rule. The badge is only
 * ever rendered off a **completed** group walk: `missingGroupIds` is `undefined` until the
 * inventory can support the negative read, so an unfinished walk shows nothing rather than
 * calling every rule in the org broken.
 */
export const MissingTargetGroup: Story = {
  args: { rule: { ...baseRule, missingGroupIds: ['00g9z8y7x6w5v4u3t2s1'] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('Target missing')).toBeInTheDocument();
  },
};

/**
 * Two gone at once — the badge counts rather than repeating itself.
 */
export const SeveralMissingTargetGroups: Story = {
  args: {
    rule: { ...baseRule, missingGroupIds: ['00g9z8y7x6w5v4u3t2s1', '00g1122334455667788a'] },
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('2 targets missing')).toBeInTheDocument();
  },
};

/**
 * The Group Detail rules section's wiring: the press leaves this tab, so the control says
 * where it lands rather than promising a detail view that opens in place.
 */
export const OpensInTheRulesTab: Story = {
  args: { onOpenRule: undefined, onOpenInRulesTab: fn() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Open rule in the Rules tab' }));
    await expect(args.onOpenInRulesTab).toHaveBeenCalledWith(baseRule.id);
  },
};

/**
 * Neither handler wired: the row is inert *by design*, and renders no affordance — no
 * chevron, no overlay, nothing that looks pressable and is not (ADR-0039).
 */
export const NotOpenable: Story = {
  args: { onOpenRule: undefined },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('button')).not.toBeInTheDocument();
  },
};

/** A deep-link target, flashing once on arrival. */
export const Highlighted: Story = {
  args: { isHighlighted: true },
};

/**
 * Ticking the checkbox reports this rule's id, and does not open the row — the two
 * controls (`StretchedButton` overlay, checkbox above it via `relative z-10`) are
 * independent. This is also the axe-clean proof that a checkbox floated over a
 * `StretchedButton` overlay does not trip `nested-interactive`: the two never nest,
 * they sit as z-stacked siblings.
 */
export const TogglingSelection: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('checkbox', { name: `Select ${baseRule.name}` }));
    await expect(args.onToggleSelect).toHaveBeenCalledWith(baseRule.id);
    await expect(args.onOpenRule).not.toHaveBeenCalled();
  },
};

/** A ticked row shows its checkbox unconditionally and takes the shared `selected` state. */
export const Selected: Story = {
  args: { selected: true },
  play: async ({ canvasElement }) => {
    const checkbox = within(canvasElement).getByRole('checkbox', {
      name: `Select ${baseRule.name}`,
    });
    await expect(checkbox).toBeChecked();
  },
};
