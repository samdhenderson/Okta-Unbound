import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import RulesListActionBar from './RulesListActionBar';
import RulesSearchRow from './RulesSearchRow';

/** The rules-list rung's action-bar wrapper. */
const meta = {
  title: 'Components/App screens/Rules/RulesListActionBar',
  component: RulesListActionBar,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The verb strip for the rules-list rung: two analysis surfaces are panels this bar toggles, **View duplicates** pushes the Duplicates rung, and the search row rides beneath it as the `subRow`. **Export rules** holds `primary`; no verb here fetches, and a host that leaves the export unwired gets no `primary` at all.\n\n' +
          'No verb is ever shipped without an object — no duplicate sets means no *View duplicates*, no loaded rules means no *Stats*. *This group* is gated on a **detected group** rather than on the relation count, because “no loaded rule assigns users to this group” is itself a finding.',
      },
    },
  },
  args: {
    hasRules: true,
    duplicateSetCount: 3,
    onViewDuplicates: fn(),
    hasCurrentGroup: true,
    currentGroupRelationCount: 2,
    activePanel: 'none',
    onTogglePanel: fn(),
    onExportRules: fn(),
    search: (
      <RulesSearchRow
        searchQuery=""
        onSearchChange={fn()}
        filtersOpen={false}
        onToggleFilters={fn()}
        activeFilterCount={0}
      />
    ),
  },
  argTypes: {
    hasRules: { description: 'Whether any rules are loaded — gates Stats.' },
    duplicateSetCount: {
      description: 'Sets of rules sharing a condition, mergeable or not. 0 omits View duplicates.',
    },
    onViewDuplicates: { description: 'Pushes the Duplicates rung.' },
    onNewRule: {
      description: 'Pushes the condition builder on a new rule. Omitted, the verb is omitted.',
    },
    hasCurrentGroup: { description: 'Whether a group is detected — what This group acts on.' },
    currentGroupRelationCount: { description: 'Distinct related rules. Rides the label above 0.' },
    activePanel: { description: 'Which panel is open; its trigger says Hide … and is pinned.' },
    onTogglePanel: { description: 'Toggles the given panel open/closed.' },
    onExportRules: { description: "Opens the Export tab. This rung's `primary` when wired." },
    search: { description: "The rung's search row, rendered inside the band beneath the verbs." },
  },
} satisfies Meta<typeof RulesListActionBar>;

/**
 * Open the **More** tier before asserting anything about what is or is not in it:
 * a closed tier is `inert`, so an absence assertion against it proves nothing.
 */
const openTier = async (canvas: ReturnType<typeof within>): Promise<void> => {
  const more = canvas.queryByRole('button', { name: 'More' });
  if (more && more.getAttribute('aria-expanded') !== 'true') await userEvent.click(more);
};

/**
 * The tier region, resolved through the **More** control's own `aria-controls` — so
 * "row or tier?" is asked of the same wiring a screen reader follows.
 */
const tierRegion = (canvasElement: HTMLElement): HTMLElement | null => {
  const more = within(canvasElement).queryByRole('button', { name: 'More' });
  const id = more?.getAttribute('aria-controls');
  return id ? canvasElement.ownerDocument.getElementById(id) : null;
};

/** No verb on this rung fetches; re-fetching belongs to the app-level chrome control. */
const expectNoFetchVerb = async (canvas: ReturnType<typeof within>): Promise<void> => {
  await expect(canvas.queryByRole('button', { name: /refresh/i })).not.toBeInTheDocument();
  await expect(canvas.queryByRole('button', { name: /^load/i })).not.toBeInTheDocument();
};

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * The loaded rung: **Export rules** holds `primary`, **View duplicates** sits beside it
 * while it fits, and the two panel toggles rest behind **More**.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Export rules' })).toBeInTheDocument();
    await expectNoFetchVerb(canvas);
  },
};

/** **View duplicates** navigates: it pushes the Duplicates rung rather than opening a panel. */
export const ViewDuplicatesPushesTheRung: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await openTier(canvas);
    const view = canvas.getByRole('button', { name: 'View duplicates' });
    // A navigation, not a toggle: it carries no pressed or expanded state.
    await expect(view).not.toHaveAttribute('aria-pressed');
    await expect(view).not.toHaveAttribute('aria-expanded');
    await userEvent.click(view);
    await expect(args.onViewDuplicates).toHaveBeenCalledTimes(1);
    await expect(args.onTogglePanel).not.toHaveBeenCalled();
  },
};

/**
 * Two structural claims: the export is pinned to the row even with the tier open,
 * and no verb on this rung fetches in any state.
 */
export const TheRungsPrimaryIsItsExport: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openTier(canvas);

    const exportVerb = canvas.getByRole('button', { name: 'Export rules' });
    const tier = tierRegion(canvasElement);
    await expect(tier).not.toBeNull();
    // The panel toggles really are in the tier, so the export's absence from it below
    // is a placement fact and not an empty-tier vacuity.
    await expect(tier?.contains(canvas.getByRole('button', { name: /^Stats/ }))).toBe(true);
    await expect(tier?.contains(exportVerb)).toBe(false);

    await expectNoFetchVerb(canvas);
  },
};

/**
 * Nothing loaded and no group in context: every panel toggle is gone, so the strip is
 * the export and nothing else, with no tier at all. The initial load lives in
 * `RulesListPanel`'s empty state, not here.
 */
export const NothingLoaded: Story = {
  args: {
    hasRules: false,
    duplicateSetCount: 0,
    hasCurrentGroup: false,
    currentGroupRelationCount: 0,
    search: undefined,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Export rules' })).toBeInTheDocument();
    await expectNoFetchVerb(canvas);
    // No tier at all: with every panel verb omitted there is nothing to disclose.
    await expect(canvas.queryByRole('button', { name: 'More' })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: /^Stats/ })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'View duplicates' })).not.toBeInTheDocument();
  },
};

/**
 * Nothing loaded, but a group is detected: *This group* is offered before a rule is
 * fetched, while *Stats* — whose object is the loaded rules — is omitted.
 */
export const NothingLoadedWithGroupInContext: Story = {
  args: {
    hasRules: false,
    duplicateSetCount: 0,
    currentGroupRelationCount: 0,
    search: undefined,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openTier(canvas);
    await expect(canvas.getByRole('button', { name: 'This group' })).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: /^Stats/ })).not.toBeInTheDocument();
  },
};

/** Opening a panel changes what the control says, and pins the closer into the row. */
export const TheOpenPanelSaysSo: Story = {
  args: { activePanel: 'stats' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Pinned into the row while open, so the control that closes the panel can never be
    // the thing hiding behind More.
    await expect(canvas.getByRole('button', { name: 'Hide stats' })).toBeInTheDocument();
    await openTier(canvas);
    await expect(canvas.queryByRole('button', { name: /^Stats/ })).not.toBeInTheDocument();
  },
};

/** The current-group panel open, with its own label swap. */
export const CurrentGroupPanelOpen: Story = {
  args: { activePanel: 'currentGroup' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Hide this group' })).toBeInTheDocument();
  },
};

/** No duplicate sets found: *View duplicates* is omitted, not disabled. */
export const NoDuplicates: Story = {
  args: { duplicateSetCount: 0 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openTier(canvas);
    await expect(canvas.queryByRole('button', { name: 'View duplicates' })).not.toBeInTheDocument();
    // The sibling verbs are still there — proving the tier really did open, so the
    // absence above is an absence and not a closed disclosure.
    await expect(canvas.getByRole('button', { name: /^This group/ })).toBeInTheDocument();
  },
};

/** A group is in context but nothing relates to it: the verb stays, uncounted, because that is itself a finding. */
export const CurrentGroupWithNoRelations: Story = {
  args: { currentGroupRelationCount: 0 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openTier(canvas);
    await expect(canvas.getByRole('button', { name: 'This group' })).toBeInTheDocument();
  },
};

/** No group detected — the question has no subject, so the verb is gone. */
export const NoCurrentGroup: Story = {
  args: { hasCurrentGroup: false, currentGroupRelationCount: 0 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openTier(canvas);
    await expect(canvas.queryByRole('button', { name: /This group/ })).not.toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'View duplicates' })).toBeInTheDocument();
  },
};

/**
 * Export not wired by the host: the descriptor is omitted rather than shipped dead, and
 * the rung carries no `primary` at all rather than promoting something to fill the slot.
 */
export const WithoutExport: Story = {
  args: { onExportRules: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: 'Export rules' })).not.toBeInTheDocument();
    await openTier(canvas);
    await expectNoFetchVerb(canvas);
    await expect(canvas.getByRole('button', { name: 'View duplicates' })).toBeInTheDocument();
  },
};

/** At the narrow end of the panel's drag range, where the fit ladder actually runs. */
export const AtPanelWidth: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
};

/**
 * **New rule** pushes the condition builder. It writes nothing, so it never takes
 * `primary` from the export, and it navigates rather than toggling a panel.
 */
export const NewRuleNavigates: Story = {
  args: { onNewRule: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await openTier(canvas);
    const draft = canvas.getByRole('button', { name: 'New rule' });
    await expect(draft).not.toHaveAttribute('aria-pressed');
    await expect(draft).not.toHaveAttribute('aria-expanded');
    await userEvent.click(draft);
    await expect(args.onNewRule).toHaveBeenCalledTimes(1);
    await expect(args.onTogglePanel).not.toHaveBeenCalled();
  },
};
