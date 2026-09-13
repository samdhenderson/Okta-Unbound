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
  title: 'Groups/GroupActionBar',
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
          'place, so like every export descriptor in the app it starts behind **More**.\n\n' +
          'The tier holds two verbs, one of each shape `ActionBar` offers: **Remove ' +
          'deprovisioned** as a descriptor behind a confirm `Modal`, and **Create feeding ' +
          'rule** in the `expansion` slot, where it can carry the line of prose stating what ' +
          'a rule leaves behind. A verb that cannot honestly run is absent, never disabled ' +
          'forever — no wire, an `APP_GROUP`, or an unknown deprovisioned count all omit it.',
      },
    },
  },
  args: {
    group,
    targetTabId: 1,
    onExportGroup: fn(),
    onAddMember: fn(),
    onCompare: fn(),
    onRemoveDeprovisioned: fn(),
    deprovisionedCount: 3,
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
    deprovisionedCount: {
      description: 'How many loaded members are `DEPROVISIONED`. `undefined` and `0` both omit it.',
    },
    onRemoveDeprovisioned: {
      description:
        'Runs the bulk removal once the confirm modal is accepted. Omitted \u2192 no action.',
    },
    isRemoving: {
      description: 'Holds the confirm button in its loading state while the run is in flight.',
    },
    removeError: {
      description: 'The last error the run reported, shown inside the confirm modal.',
    },
    onCreateFeedingRule: { description: 'Opens the create-feeding-rule confirm dialog.' },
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
  args: { targetTabId: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Add' })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: 'Compare' })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: /Export members/ })).toBeEnabled();
  },
};

/** The tier's descriptor half: it is accepting the confirm that calls the handler, not the verb. */
export const RemoveDeprovisioned: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    const more = canvas.getByRole('button', { name: 'More' });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(more);
    await expect(more).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(canvas.getByRole('button', { name: /Remove 3 deprovisioned/ }));

    const dialog = body.getByRole('dialog', { name: 'Remove deprovisioned members' });
    await expect(dialog).toHaveTextContent(/3 deprovisioned members from Engineering/);
    await expect(args.onRemoveDeprovisioned).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove 3' }));
    await expect(args.onRemoveDeprovisioned).toHaveBeenCalledTimes(1);
  },
};

/** The confirm, mid-run and then failed — the error lands in the dialog, not a toast. */
export const RemoveFailed: Story = {
  args: { removeError: '403 Forbidden: you lack permission to modify this group' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(canvas.getByRole('button', { name: 'More' }));
    await userEvent.click(canvas.getByRole('button', { name: /Remove 3 deprovisioned/ }));

    await expect(body.getByRole('dialog')).toHaveTextContent(/403 Forbidden/);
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
