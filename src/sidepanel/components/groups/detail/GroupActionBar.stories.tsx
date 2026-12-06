import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import GroupActionBar from './GroupActionBar';
import type { GroupSummary } from '../../../../shared/types';

/** A plain Okta group, unrelated to any rule or push mapping. */
const group: GroupSummary = {
  id: '00gFAKE000000000001',
  name: 'Engineering',
  description: 'All engineering staff across every team.',
  type: 'OKTA_GROUP',
  memberCount: 128,
  hasRules: false,
  ruleCount: 0,
  usedInRuleCount: 0,
  created: new Date('2023-01-15'),
  lastUpdated: new Date('2026-06-01'),
};

/** The group-detail rung's action-bar wrapper. */
const meta = {
  title: 'Components/App screens/Groups/GroupActionBar',
  component: GroupActionBar,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Every verb whose object is the whole group. `Add` is the `primary` and sits in ' +
          'the row beside `Compare`: one writes but is undone by a remove, the other only ' +
          'reads. `Export members` forwards to the Export tab rather than producing a file in ' +
          'place, so like every export descriptor in the app it starts behind **More**. ' +
          '`Check user` is read-only too — it fetches one user whole and assesses every ' +
          'feeding rule against them — so it sits in the row, never `primary`, names its cost ' +
          'in its tooltip, and is omitted without a tab.\n\n' +
          'The tier holds two verbs, one of each shape `ActionBar` offers: **Remove ' +
          'deprovisioned** as a descriptor that opens the shared write flow, and **Create feeding ' +
          'rule** in the `expansion` slot, where it can carry the line of prose stating what ' +
          'a rule leaves behind. A verb that cannot honestly run is absent, never disabled ' +
          'forever — no wire, an `APP_GROUP`, or an unknown deprovisioned count all omit it.\n\n' +
          '**Set attribute on N members** is the rung\u2019s one *filter-scoped* verb and the ' +
          'documented tier carve-out to the rule that a verb whose object is not the whole ' +
          'page belongs to a section. It names the count the Members pane measured, it is ' +
          'absent unless that pane is the one on screen, and `expansion` carries the sentence ' +
          'saying whose profiles it would write \u2014 because a descriptor carries no JSX and ' +
          '\u201cmembers\u201d alone would read as all of them.',
      },
    },
  },
  args: {
    group,
    targetTabId: 1,
    onExportGroup: fn(),
    onAddMember: fn(),
    onCompare: fn(),
    onWhyNotMember: fn(),
    onRemoveDeprovisioned: fn(),
    deprovisionedCount: 3,
    filteredMemberCount: 47,
    onSetProfileAttribute: fn(),
    onCreateFeedingRule: fn(),
    // Nothing scrolls in a story, so the strip renders at its resting geometry.
    sticky: false,
  },
  argTypes: {
    group: { description: 'The group every verb in the strip acts on.' },
    targetTabId: { description: '`Add` and `Compare` both disable without a connected tab.' },
    onExportGroup: {
      description: "Opens the Export tab pre-scoped to this group's members. Omitted → no action.",
    },
    onAddMember: { description: 'Opens the Add-member modal.' },
    onCompare: { description: 'Opens the picker for the second group in a comparison.' },
    onWhyNotMember: {
      description: 'Opens the user picker for a qualification check. Omitted with no tab.',
    },
    deprovisionedCount: {
      description: 'How many loaded members are `DEPROVISIONED`. `undefined` and `0` both omit it.',
    },
    onRemoveDeprovisioned: {
      description: 'Opens the shared write flow on the bulk removal. Omitted \u2192 no action.',
    },
    filteredMemberCount: {
      description:
        'Members surviving the Members pane\u2019s search and filters. `undefined` \u2014 another ' +
        'pane on screen, or the roster unread \u2014 and `0` both omit the action.',
    },
    onSetProfileAttribute: {
      description: 'Opens the run surface for the bulk profile write. Omitted \u2192 no action.',
    },
    onCreateFeedingRule: {
      description:
        'Opens the Rules tab\u2019s builder on a new rule targeting this group. Omitted \u2192 ' +
        'the *Automated intake* block is absent.',
    },
    sticky: { description: 'Pin the strip below the header.' },
  },
} satisfies Meta<typeof GroupActionBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every action wired: Add and Compare in the row, the other three behind **More**. */
export const Default: Story = {};

/**
 * The verb that acts is in the row and the export that leaves is behind the disclosure.
 * Only the arrangement is asserted: the headless runner loads no Tailwind, so `variant`
 * has no visible consequence to check.
 */
export const AddIsThePrimaryAndExportIsBehindMore: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Asserted structurally, through the region the **More** control names —
    // the same shape `GroupDetailView.test.tsx` uses for the tier. "Is it
    // visible" would not do it: a closed tier is a `0fr` grid row, which is a
    // laid-out box either way.
    const more = canvas.getByRole('button', { name: 'More' });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    const tier = document.getElementById(more.getAttribute('aria-controls') ?? '');
    if (!tier) throw new Error('the More control names no region');

    await expect(within(tier).getByRole('button', { name: /Export members/ })).toBeInTheDocument();
    await expect(within(tier).queryByRole('button', { name: 'Add' })).not.toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Add' })).toBeEnabled();

    // And it is reachable: pressing More discloses it.
    await userEvent.click(more);
    await expect(more).toHaveAttribute('aria-expanded', 'true');
  },
};

/** No `onExportGroup` — the strip renders only `Add`, never a disabled ghost button. */
export const ExportOmitted: Story = {
  args: { onExportGroup: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: /Export members/ })).not.toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Add' })).toBeEnabled();
  },
};

/** No connected Okta tab — `Add` disables; `Export members` (a client-side navigation) does not. */
export const NoConnectedTab: Story = {
  args: { targetTabId: null, onWhyNotMember: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Add' })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: 'Compare' })).toBeDisabled();
    // A check that fetches is omitted without a tab, never disabled.
    await expect(canvas.queryByRole('button', { name: 'Check user' })).not.toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: /Export members/ })).toBeEnabled();
  },
};

/** *Check user* in the row, stating its cost, wired to the picker. */
export const WhyNotAMemberInTheRow: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const check = canvas.getByRole('button', { name: 'Check user' });
    await expect(check).toHaveAttribute('title', expect.stringMatching(/two requests/));
    await userEvent.click(check);
    await expect(args.onWhyNotMember).toHaveBeenCalledTimes(1);
  },
};

/**
 * The tier's descriptor opens the shared write flow — the measure, confirm, run
 * and outcome are `VerbRunner`'s (its stories cover each), so the strip holds no
 * modal of its own. (Retargeted: the strip's own confirm `Modal`, and its
 * `RemoveFailed` story, moved onto the run flow.)
 */
export const RemoveDeprovisioned: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    const more = canvas.getByRole('button', { name: 'More' });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(more);
    await expect(more).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(canvas.getByRole('button', { name: /Remove 3 deprovisioned/ }));
    await expect(args.onRemoveDeprovisioned).toHaveBeenCalledTimes(1);
  },
};

/** Nobody is deprovisioned: the verb is gone, not a disabled "Remove 0" behind **More**. */
export const NoDeprovisionedMembers: Story = {
  args: { deprovisionedCount: 0 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: /deprovisioned/i })).not.toBeInTheDocument();
  },
};

/** Roster not analyzed: absent is not zero, so no verb whose label would state a count. */
export const RosterNotLoaded: Story = {
  args: { deprovisionedCount: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: /deprovisioned/i })).not.toBeInTheDocument();
  },
};

/** An APP_GROUP: the operation refuses these, so the strip does not offer the verb. */
export const AppGroupHasNoRemove: Story = {
  args: {
    group: { ...group, type: 'APP_GROUP', name: 'Salesforce Users' },
    deprovisionedCount: 12,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: /deprovisioned/i })).not.toBeInTheDocument();
  },
};

/** The tier's `expansion` half: *Create feeding rule*, with its consequence stated beside it. */
export const TierOpen: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const more = canvas.getByRole('button', { name: 'More' });
    await expect(more).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(more);
    await expect(more).toHaveAttribute('aria-expanded', 'true');

    await expect(canvas.getByText('Memberships a rule grants outlive the rule')).toBeVisible();
    const create = canvas.getByRole('button', { name: 'Create feeding rule' });
    await expect(create).toBeVisible();

    await userEvent.click(create);
    await expect(args.onCreateFeedingRule).toHaveBeenCalledTimes(1);
  },
};

/** No connected tab: the write verb disables with a reason, rather than disappearing. */
export const TierWithoutConnectedTab: Story = {
  args: { targetTabId: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'More' }));

    const create = canvas.getByRole('button', { name: 'Create feeding rule' });
    await expect(create).toBeDisabled();
    await expect(create).toHaveAttribute('title', 'Connect an Okta tab to create a rule');
  },
};

/** No builder route: *Create feeding rule* and its consequence line are absent, not dead. */
export const TierWithoutBuilderRoute: Story = {
  args: { onCreateFeedingRule: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'More' }));

    await expect(canvas.queryByRole('button', { name: 'Create feeding rule' })).toBeNull();
    await expect(canvas.queryByText('Memberships a rule grants outlive the rule')).toBeNull();
  },
};

/**
 * The filter-scoped verb: behind **More**, labelled with the count the Members pane
 * measured, and sitting above the sentence that says whose profiles it would write.
 */
export const FilteredCohortVerb: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    const more = canvas.getByRole('button', { name: 'More' });
    const tier = document.getElementById(more.getAttribute('aria-controls') ?? '');
    if (!tier) throw new Error('the More control names no region');

    // A tier descriptor, never a row one: a profile overwrite has no symmetric undo.
    const verb = within(tier).getByRole('button', { name: 'Set attribute on 47 members' });
    await expect(verb).toBeInTheDocument();

    // The scope beside the control, and the bound that refuses a larger cohort.
    await expect(within(tier).getByText(/not on the\s+selected users/)).toBeInTheDocument();
    await expect(within(tier).getByText(/recorded for up to\s+100/)).toBeInTheDocument();

    await userEvent.click(more);
    await userEvent.click(verb);
    await expect(args.onSetProfileAttribute).toHaveBeenCalledTimes(1);
  },
};

/**
 * Another pane is on screen, so there is no filter to scope to: the verb **and** its
 * scope sentence are both gone, rather than a count quoted for a filter nobody can see.
 */
export const NoFilteredCohort: Story = {
  args: { filteredMemberCount: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const more = canvas.getByRole('button', { name: 'More' });
    const tier = document.getElementById(more.getAttribute('aria-controls') ?? '');
    if (!tier) throw new Error('the More control names no region');

    await expect(
      within(tier).queryByRole('button', { name: /Set attribute/ }),
    ).not.toBeInTheDocument();
    // Both halves: a story asserting only the button would pass on a strip that
    // still explained a cohort it no longer offers to act on.
    await expect(within(tier).queryByText(/not on the\s+selected users/)).not.toBeInTheDocument();

    // The rest of the tier is untouched.
    await expect(
      within(tier).getByRole('button', { name: /Remove 3 deprovisioned/ }),
    ).toBeVisible();
  },
};

/** One member matches: "1 member", never "1 members". */
export const FilteredCohortOfOne: Story = {
  args: { filteredMemberCount: 1 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('button', { name: 'Set attribute on 1 member' }),
    ).toBeInTheDocument();
  },
};

/**
 * Nothing survived the filters. Absent rather than a disabled "Set attribute on 0
 * members" — an empty cohort is not a cohort to act on.
 */
export const FilteredCohortEmpty: Story = {
  args: { filteredMemberCount: 0 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: /Set attribute/ })).not.toBeInTheDocument();
  },
};

/** Three members ticked here, two people ticked on other pages. */
const ticked = {
  active: true,
  count: 3,
  elsewhere: 2,
  onClear: fn(),
  onSetAttribute: fn(),
  onRemove: fn(),
};

/**
 * Rows ticked in the Members list: the row has crossfaded into the selection
 * bar — the count, the people ticked elsewhere (never acted on), Set attribute.
 * The filter-scoped Set attribute on N members is withdrawn while it shows.
 */
export const SelectionBar: Story = {
  args: { selection: ticked, filteredMemberCount: 47, onSetProfileAttribute: fn() },
  play: async ({ canvasElement }) => {
    const bar = within(canvasElement).getByTestId('action-bar-selection');
    await expect(within(bar).getByText('3 selected')).toBeInTheDocument();
    await expect(within(bar).getByText('2 more elsewhere, not included')).toBeInTheDocument();
    await expect(
      within(canvasElement).queryByRole('button', { name: /^Set attribute on 47/ }),
    ).not.toBeInTheDocument();
  },
};

/** The bar's More open: Remove from this group, its consequence stated beside it. */
export const SelectionBarMoreOpen: Story = {
  args: { selection: ticked },
  play: async ({ canvasElement }) => {
    const bar = within(canvasElement).getByTestId('action-bar-selection');
    await userEvent.click(within(bar).getByRole('button', { name: 'More' }));
    const tier = within(canvasElement).getByTestId('action-bar-selection-tier');
    await expect(
      within(tier).getByRole('button', { name: 'Remove from this group' }),
    ).toBeInTheDocument();
  },
};

/** At 360px: Set attribute moves behind the bar's More; the note still fits. */
export const SelectionBarAt360: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
  args: { selection: ticked },
};

/** Nothing ticked: the page row, with the bar mounted and off. */
export const SelectionBarIdle: Story = {
  args: { selection: { ...ticked, active: false, count: 0, elsewhere: 0 } },
};
