/**
 * @module sidepanel/components/groups/detail/GroupDetailView.test
 * @description Tests for the Group Detail view's tab shell.
 *
 * Pins the container's own job — composing the read-only loads, the action bar,
 * and which of the five tabbed panes is on screen — not the panes' own
 * rendering, which each has its own suite or story. Every pane and the action
 * bar's modal are stubbed here so a tab switch reads as "which stub is mounted".
 *
 * *Create feeding rule* hands off through `NavigationContext`; the tests that
 * exercise it mount a provider whose `ruleDraft` handler is a spy.
 *
 * `GroupActionBar` is rendered for real: it is a pure-render leaf, and "Export
 * omitted/present, Add wired, Create feeding rule behind **More**" is
 * user-visible behavior a mock would hide.
 *
 * The loading/mutating hooks are mocked at the hook boundary. The exception is
 * `useOwedLoad`, left real, because the `initialPane` coverage below is about
 * the gating it provides.
 */
import type React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GroupDetailView from './GroupDetailView';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import { selectionStore } from '../../../selection/selectionStore';
import type { GroupSummary, OktaUser } from '../../../../shared/types';

// Hook test doubles.
const groupSource = vi.hoisted(() => ({
  open: vi.fn(),
  analyzeMembers: vi.fn(),
  resummarize: vi.fn(),
  refreshRules: vi.fn(),
  group: null as { id: string } | null,
  feedingRules: [] as unknown[],
  rulesStatus: 'idle' as const,
  breakdown: null as unknown,
  memberStatus: 'idle' as const,
  rulesFailure: null,
  memberFailure: null,
}));

vi.mock('../../../hooks/useGroupSource', () => ({
  useGroupSource: () => groupSource,
}));

vi.mock('../../../hooks/useGroupRuleReferences', () => ({
  useGroupRuleReferences: () => ({
    rules: [],
    status: 'idle',
    failure: null,
  }),
}));

vi.mock('../../../hooks/useGroupAccessGrants', () => ({
  useGroupAccessGrants: () => ({
    apps: [],
    appsStatus: 'idle',
    appsFailure: null,
    roles: [],
    rolesStatus: 'available',
  }),
}));

const mfaScan = vi.hoisted(() => ({
  mfaResults: null as unknown,
  scanStatus: 'idle' as const,
  runScan: vi.fn(),
  requestConfirm: vi.fn(),
  cancelConfirm: vi.fn(),
}));

vi.mock('../../../hooks/useMemberMfaScan', () => ({
  useMemberMfaScan: () => mfaScan,
}));

const membersSectionState = vi.hoisted(() => ({
  members: null as unknown,
  removeTarget: null,
  requestRemove: vi.fn(),
  cancelRemove: vi.fn(),
  confirmRemove: vi.fn(),
  removeStatus: 'idle' as const,
  removeFailure: null,
  dismissRemoveFailure: vi.fn(),
  addQuery: '',
  setAddQuery: vi.fn(),
  addResults: [] as unknown[],
  isSearchingToAdd: false,
  addSearchError: null as string | null,
  selectToAdd: vi.fn(),
  addStatus: 'idle' as const,
  addError: null as string | null,
  onMemberAdded: vi.fn(),
}));

vi.mock('./useGroupMembersSection', () => ({
  useGroupMembersSection: () => membersSectionState,
}));

const addMember = vi.hoisted(() => ({
  isOpen: false,
  addQuery: '',
  setAddQuery: vi.fn(),
  addResults: [] as unknown[],
  isSearchingToAdd: false,
  addSearchFailure: null,
  retrySearch: vi.fn(),
  selectedUser: null,
  selectUser: vi.fn(),
  clearSelectedUser: vi.fn(),
  isAddingMember: false,
  openModal: vi.fn(),
  closeModal: vi.fn(),
  confirmAddMember: vi.fn(),
  addMemberDirect: vi.fn(),
}));

vi.mock('../../../hooks/useAddGroupMember', () => ({
  useAddGroupMember: () => addMember,
}));

// The "check membership" check, mocked at the hook like every other data hook
// here: the container's job is to offer the verb, mount the section only while
// a subject is in scope, and place it above the tabs.
const userCheck = vi.hoisted(() => ({
  picker: {
    isOpen: false,
    open: vi.fn(),
    close: vi.fn(),
    query: '',
    setQuery: vi.fn(),
    results: [],
    isSearching: false,
    searchError: null,
    pick: vi.fn(),
  },
  subject: { status: 'idle' } as { status: string; userId?: string },
  check: { kind: 'none' },
  openPicker: undefined as (() => void) | undefined,
  clear: vi.fn(),
}));

vi.mock('../../../hooks/useGroupUserCheck', () => ({
  useGroupUserCheck: (options: { targetTabId: number | null }) => ({
    ...userCheck,
    openPicker: options.targetTabId === null ? undefined : userCheck.picker.open,
  }),
}));
vi.mock('./GroupUserCheckSection', () => ({
  default: () => <div data-testid="stub-user-check" />,
}));
vi.mock('../../qualification/UserPickerModal', () => ({
  default: () => null,
}));

// Section test doubles — each renders one identifiable node so a tab switch
// reads as "which stub is mounted".
/*
  These two stubs take part in the Insights → Members jump rather than ignoring
  it: Insights raises a request, this view routes it, Members receives it. What
  is asserted downstream is that pressing a control in one pane lands the reader
  in the other with the filter in hand, not that a prop reached a mock.

  The request now reaches the roster through the cohort the view owns rather than
  as a `pendingFilter` prop, so the stub reads it from there — which pins the
  stronger fact: the filter was *applied* to the set the roster renders, not
  merely handed over.
*/
vi.mock('./GroupMembersSection', () => ({
  default: ({ cohort }: { cohort?: { filters: { filters: { label: string }[] } } }) => (
    <div data-testid="stub-members">
      {(cohort?.filters.filters ?? []).map((filter) => `filtered by ${filter.label}`).join(', ')}
    </div>
  ),
}));
vi.mock('./GroupAccessSection', () => ({
  default: () => <div data-testid="stub-access" />,
}));
vi.mock('./GroupRulesSection', () => ({
  default: () => <div data-testid="stub-rules" />,
}));
vi.mock('./GroupPushSection', () => ({
  default: () => <div data-testid="stub-push" />,
}));
vi.mock('./GroupInsightsPane', () => ({
  default: ({
    onFilterMembers,
  }: {
    onFilterMembers?: (f: { dimension: string; value: string; label: string }) => void;
  }) => (
    <div data-testid="stub-insights">
      <button
        type="button"
        onClick={() =>
          onFilterMembers?.({ dimension: 'department', value: '', label: 'department is blank' })
        }
      >
        Filter Members
      </button>
    </div>
  ),
}));
/*
  The run surface has its own suite; what matters here is the container's
  wiring — which verb a press starts, and over which cohort. The stub reports
  both from the props the real component reads.
*/
vi.mock('../../selection/run/VerbRunner', () => ({
  default: ({
    run,
    basket,
  }: {
    run: { verb: { id: string } | null };
    basket: { picked: { id: string }[] };
  }) =>
    run.verb ? (
      <div data-testid="stub-runner" data-verb={run.verb.id}>
        {basket.picked.map((ref) => ref.id).join(',')}
      </div>
    ) : null,
}));

vi.mock('./AddGroupMemberModal', () => ({
  default: () => <div data-testid="stub-add-modal" />,
}));

// Fixture — obviously fake id only.
function makeGroup(over: Partial<GroupSummary> = {}): GroupSummary {
  return {
    id: '00gFAKEgroup00001',
    name: 'Engineering',
    description: 'Eng team',
    type: 'OKTA_GROUP',
    memberCount: 10,
    hasRules: false,
    ruleCount: 0,
    ...over,
  };
}

describe('GroupDetailView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    groupSource.group = null;
    groupSource.memberStatus = 'idle';
    membersSectionState.members = null;
    // A module singleton outlives a render; emptying it is isolation, and the
    // basket invariant below depends on starting from a known-empty store.
    selectionStore.clearAll();
  });

  it('defaults to the Members tab, rendering the members pane and hiding every other pane', () => {
    render(<GroupDetailView onCompareGroups={vi.fn()} group={makeGroup()} targetTabId={1} />);

    expect(screen.getByRole('tab', { name: 'Members' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('stub-members')).toBeInTheDocument();
    expect(screen.queryByTestId('stub-access')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stub-push')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stub-rules')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stub-insights')).not.toBeInTheDocument();
  });

  it('carries an Insights row click to the Members pane with its filter applied', async () => {
    const user = userEvent.setup();
    render(<GroupDetailView onCompareGroups={vi.fn()} group={makeGroup()} targetTabId={1} />);

    await user.click(screen.getByRole('tab', { name: 'Insights' }));
    await user.click(screen.getByRole('button', { name: 'Filter Members' }));

    // Both halves matter: the pane switches *and* the filter arrives with it.
    expect(screen.getByRole('tab', { name: 'Members' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('stub-members')).toHaveTextContent('filtered by department is blank');
    expect(screen.queryByTestId('stub-insights')).not.toBeInTheDocument();
  });

  it('arrives on the Members pane with a forwarded filter applied, as the Insights jump does', () => {
    render(
      <GroupDetailView
        onCompareGroups={vi.fn()}
        group={makeGroup()}
        targetTabId={1}
        initialPane="members"
        initialMemberFilter={{
          dimension: 'department',
          value: 'Engineering',
          label: 'department is Engineering',
        }}
      />,
    );

    expect(screen.getByRole('tab', { name: 'Members' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('stub-members')).toHaveTextContent(
      'filtered by department is Engineering',
    );
  });

  it('switches back to the Members tab, rendering its one section and unmounting the other pane', async () => {
    const user = userEvent.setup();
    render(<GroupDetailView onCompareGroups={vi.fn()} group={makeGroup()} targetTabId={1} />);

    await user.click(screen.getByRole('tab', { name: 'Access' }));
    await user.click(screen.getByRole('tab', { name: 'Members' }));

    expect(screen.getByRole('tab', { name: 'Members' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('stub-members')).toBeInTheDocument();
    expect(screen.queryByTestId('stub-access')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stub-push')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stub-rules')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stub-insights')).not.toBeInTheDocument();
  });

  it('switches to the Access tab, rendering Access + Push and unmounting Members', async () => {
    const user = userEvent.setup();
    render(<GroupDetailView onCompareGroups={vi.fn()} group={makeGroup()} targetTabId={1} />);

    await user.click(screen.getByRole('tab', { name: 'Access' }));

    expect(screen.getByRole('tab', { name: 'Access' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('stub-access')).toBeInTheDocument();
    expect(screen.getByTestId('stub-push')).toBeInTheDocument();
    expect(screen.queryByTestId('stub-members')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stub-rules')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stub-insights')).not.toBeInTheDocument();
  });

  it('switches to the Rules tab, rendering Rules and unmounting everything else', async () => {
    const user = userEvent.setup();
    render(<GroupDetailView onCompareGroups={vi.fn()} group={makeGroup()} targetTabId={1} />);

    await user.click(screen.getByRole('tab', { name: 'Rules' }));

    expect(screen.getByRole('tab', { name: 'Rules' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('stub-rules')).toBeInTheDocument();
    expect(screen.queryByTestId('stub-members')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stub-access')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stub-push')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stub-insights')).not.toBeInTheDocument();
  });

  it('switches to the Insights tab, rendering GroupInsightsPane and unmounting everything else', async () => {
    const user = userEvent.setup();
    render(<GroupDetailView onCompareGroups={vi.fn()} group={makeGroup()} targetTabId={1} />);

    await user.click(screen.getByRole('tab', { name: 'Insights' }));

    expect(screen.getByRole('tab', { name: 'Insights' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('stub-insights')).toBeInTheDocument();
    expect(screen.queryByTestId('stub-members')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stub-access')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stub-push')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stub-rules')).not.toBeInTheDocument();
  });

  it('exposes exactly the five tabs, in order', () => {
    render(<GroupDetailView onCompareGroups={vi.fn()} group={makeGroup()} targetTabId={1} />);
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Members',
      'Access',
      'Rules',
      'Insights',
      'Activity',
    ]);
  });

  it('omits Export members from the action bar when onExportGroup is not provided', () => {
    render(<GroupDetailView onCompareGroups={vi.fn()} group={makeGroup()} targetTabId={1} />);
    expect(screen.queryByRole('button', { name: /export members/i })).not.toBeInTheDocument();
  });

  it('shows Export members and wires it to onExportGroup when provided', async () => {
    const user = userEvent.setup();
    const onExportGroup = vi.fn();
    const group = makeGroup();
    render(
      <GroupDetailView
        onCompareGroups={vi.fn()}
        group={group}
        targetTabId={1}
        onExportGroup={onExportGroup}
      />,
    );

    await user.click(screen.getByRole('button', { name: /export members/i }));
    expect(onExportGroup).toHaveBeenCalledWith(group.id, group.name);
  });

  /*
    An export descriptor never sits in the row: it forwards to the Export tab
    rather than producing a file in place. Asserted through the region the
    **More** control names — jsdom honours neither `inert` nor CSS, so "is it
    visible" would pass either way.
  */
  it('keeps Export members in the disclosure tier, not the action row', () => {
    render(
      <GroupDetailView
        onCompareGroups={vi.fn()}
        group={makeGroup()}
        targetTabId={1}
        onExportGroup={vi.fn()}
      />,
    );

    const more = screen.getByRole('button', { name: /More/ });
    const tierId = more.getAttribute('aria-controls');
    const tier = tierId ? document.getElementById(tierId) : null;
    if (!tier) throw new Error('the More control names no region');

    expect(within(tier).getByRole('button', { name: /export members/i })).toBeInTheDocument();
    // And `Add`, the verb that acts, is in the row rather than the tier.
    expect(within(tier).queryByRole('button', { name: 'Add' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
  });

  it("wires the action bar's Add button to the Add-member modal", async () => {
    const user = userEvent.setup();
    render(<GroupDetailView onCompareGroups={vi.fn()} group={makeGroup()} targetTabId={1} />);

    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(addMember.openModal).toHaveBeenCalledTimes(1);
  });

  /*
    *Create feeding rule* has no symmetric undo — deleting a rule leaves the
    memberships it granted in place — so it starts in the disclosure tier.
    Asserted through the region the **More** control names.
  */
  it('keeps Create feeding rule in the disclosure tier, not the action row', () => {
    render(
      <NavigationProvider handlers={{ ruleDraft: vi.fn() }}>
        <GroupDetailView onCompareGroups={vi.fn()} group={makeGroup()} targetTabId={1} />
      </NavigationProvider>,
    );

    const more = screen.getByRole('button', { name: /More/ });
    expect(more).toHaveAttribute('aria-expanded', 'false');

    const tierId = more.getAttribute('aria-controls');
    const tier = tierId ? document.getElementById(tierId) : null;
    if (!tier) throw new Error('the More control names no region');

    expect(within(tier).getByRole('button', { name: 'Create feeding rule' })).toBeInTheDocument();
    // The consequence is stated beside the control, not only at the builder's confirm.
    expect(
      within(tier).getByText(/Memberships a rule grants outlive the rule/),
    ).toBeInTheDocument();
  });

  it("hands the tier's Create feeding rule to the builder, seeded with this group alone", async () => {
    const user = userEvent.setup();
    const ruleDraft = vi.fn();
    render(
      <NavigationProvider handlers={{ ruleDraft }}>
        <GroupDetailView onCompareGroups={vi.fn()} group={makeGroup()} targetTabId={1} />
      </NavigationProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Create feeding rule' }));
    // The group is established by the page; a name and a condition are the reader's.
    expect(ruleDraft).toHaveBeenCalledWith({ groupId: '00gFAKEgroup00001' });
  });

  it('omits Create feeding rule when this build has no builder route', () => {
    render(<GroupDetailView onCompareGroups={vi.fn()} group={makeGroup()} targetTabId={1} />);
    expect(screen.queryByRole('button', { name: 'Create feeding rule' })).not.toBeInTheDocument();
  });

  it('reloads its feeding rules once, on the first return after a hand-off', async () => {
    const user = userEvent.setup();
    const group = makeGroup();
    const view = (isActive: boolean) => (
      <NavigationProvider handlers={{ ruleDraft: vi.fn() }}>
        <GroupDetailView
          onCompareGroups={vi.fn()}
          group={group}
          targetTabId={1}
          isActive={isActive}
        />
      </NavigationProvider>
    );
    const { rerender } = render(view(true));

    // Hidden and shown again with no hand-off: nothing to reload.
    rerender(view(false));
    rerender(view(true));
    expect(groupSource.refreshRules).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Create feeding rule' }));
    rerender(view(false));
    expect(groupSource.refreshRules).not.toHaveBeenCalled();
    rerender(view(true));
    expect(groupSource.refreshRules).toHaveBeenCalledTimes(1);

    rerender(view(false));
    rerender(view(true));
    expect(groupSource.refreshRules).toHaveBeenCalledTimes(1);
  });

  /*
    The comparison belongs to the pushed `GroupComparisonView` and has its own coverage.
    Pinned here is the container's job: the verb opens the picker, and no
    comparison runs until a group has been chosen.
  */
  it("wires the action bar's Check user to the user picker, and omits it without a tab", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <GroupDetailView onCompareGroups={vi.fn()} group={makeGroup()} targetTabId={1} />,
    );

    await user.click(screen.getByRole('button', { name: 'Check user' }));
    expect(userCheck.picker.open).toHaveBeenCalledTimes(1);
    unmount();

    render(<GroupDetailView onCompareGroups={vi.fn()} group={makeGroup()} targetTabId={null} />);
    expect(screen.queryByRole('button', { name: 'Check user' })).not.toBeInTheDocument();
  });

  it('mounts the user-check section above the tabs only while a subject is in scope, and keeps it across a tab switch', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <GroupDetailView onCompareGroups={vi.fn()} group={makeGroup()} targetTabId={1} />,
    );
    expect(screen.queryByTestId('stub-user-check')).not.toBeInTheDocument();
    unmount();

    userCheck.subject = { status: 'loading', userId: '00uFAKEsubject' };
    render(<GroupDetailView onCompareGroups={vi.fn()} group={makeGroup()} targetTabId={1} />);
    const section = screen.getByTestId('stub-user-check');
    const tablist = screen.getByRole('tablist');
    expect(
      section.compareDocumentPosition(tablist) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: 'Rules' }));
    expect(screen.getByTestId('stub-user-check')).toBeInTheDocument();
    userCheck.subject = { status: 'idle' };
  });

  it("wires the action bar's Compare button to the group picker", async () => {
    const user = userEvent.setup();
    render(<GroupDetailView onCompareGroups={vi.fn()} group={makeGroup()} targetTabId={1} />);

    expect(screen.queryByRole('dialog', { name: /Compare with another group/ })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Compare' }));

    const picker = screen.getByRole('dialog', { name: /Compare with another group/ });
    expect(picker).toBeInTheDocument();
    expect(within(picker).getByRole('button', { name: 'Compare' })).toBeDisabled();
  });

  it("fires the gated member-source analysis exactly once when initialPane is 'members' and the open has landed", () => {
    const group = makeGroup();
    groupSource.group = { id: group.id };

    const { rerender } = render(
      <GroupDetailView
        onCompareGroups={vi.fn()}
        group={group}
        targetTabId={1}
        initialPane="members"
        isActive
      />,
    );
    expect(groupSource.analyzeMembers).toHaveBeenCalledTimes(1);

    // A re-render with the same group identity — including a visibility
    // round trip — must not re-fire the once-per-group latch.
    rerender(
      <GroupDetailView
        onCompareGroups={vi.fn()}
        group={group}
        targetTabId={1}
        initialPane="members"
        isActive={false}
      />,
    );
    rerender(
      <GroupDetailView
        onCompareGroups={vi.fn()}
        group={group}
        targetTabId={1}
        initialPane="members"
        isActive
      />,
    );
    expect(groupSource.analyzeMembers).toHaveBeenCalledTimes(1);

    // It lands where the result is visible: the Members pane.
    expect(screen.getByRole('tab', { name: 'Members' })).toHaveAttribute('aria-selected', 'true');
  });

  it('auto-analyzes a plain drill-in (initialPane unset) when the group is within the auto-load budget, and lands on Members', () => {
    const group = makeGroup(); // memberCount: 10 — well under AUTO_LOAD_MEMBER_CAP
    groupSource.group = { id: group.id };
    render(<GroupDetailView onCompareGroups={vi.fn()} group={group} targetTabId={1} />);
    expect(groupSource.analyzeMembers).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('tab', { name: 'Members' })).toHaveAttribute('aria-selected', 'true');
  });

  it('never auto-analyzes a plain drill-in on a group over the auto-load budget, though it lands on Members', () => {
    const group = makeGroup({ memberCount: 5000 });
    groupSource.group = { id: group.id };
    render(<GroupDetailView onCompareGroups={vi.fn()} group={group} targetTabId={1} />);
    expect(groupSource.analyzeMembers).not.toHaveBeenCalled();
    expect(screen.getByRole('tab', { name: 'Members' })).toHaveAttribute('aria-selected', 'true');
  });

  /*
    The rung's filter-scoped verb. Four facts carry it and each is its own case:
    it names a measured count, it is absent — never greyed — whenever it cannot
    honestly run, pressing it starts the bulk profile verb over the cohort the
    Members pane selected, and doing so leaves the reader's own basket alone.
  */
  describe('the filtered-cohort profile verb', () => {
    /**
     * With a builder route, so the **More** tier always holds *Create feeding rule*
     * and an absent cohort verb is asserted inside a tier that exists.
     */
    function renderWithBuilderRoute(ui: React.ReactElement) {
      return render(
        <NavigationProvider handlers={{ ruleDraft: vi.fn() }}>{ui}</NavigationProvider>,
      );
    }

    function roster(n: number): OktaUser[] {
      return Array.from({ length: n }, (_, i) => ({
        id: `00uFAKE000000000${i}`,
        status: 'ACTIVE' as const,
        profile: {
          firstName: 'Ada',
          lastName: `Lovelace ${i}`,
          email: `member${i}@example.com`,
          login: `member${i}@example.com`,
        },
      }));
    }

    /** Open **More** and hand back the region it names. */
    async function openTier(): Promise<HTMLElement> {
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /More/ }));
      const tierId = screen.getByRole('button', { name: /More/ }).getAttribute('aria-controls');
      const tier = tierId ? document.getElementById(tierId) : null;
      if (!tier) throw new Error('the More control names no region');
      return tier;
    }

    async function renderOnMembers(members: OktaUser[] | null): Promise<void> {
      const user = userEvent.setup();
      membersSectionState.members = members;
      renderWithBuilderRoute(
        <GroupDetailView
          onCompareGroups={vi.fn()}
          group={makeGroup()}
          targetTabId={1}
          initialPane="members"
        />,
      );
      await user.click(screen.getByRole('tab', { name: 'Members' }));
    }

    it('offers the verb behind More, naming the measured count', async () => {
      await renderOnMembers(roster(3));

      const tier = await openTier();
      expect(
        within(tier).getByRole('button', { name: 'Set attribute on 3 members' }),
      ).toBeInTheDocument();
      // The scope is stated beside the control, because "members" alone would
      // read as all of them, and the capture bound is what refuses a big cohort.
      expect(within(tier).getByText(/not on the\s+selected users/)).toBeInTheDocument();
      expect(within(tier).getByText(/recorded for up to\s+100/)).toBeInTheDocument();
    });

    it('says one member, not 1 members', async () => {
      await renderOnMembers(roster(1));

      const tier = await openTier();
      expect(
        within(tier).getByRole('button', { name: 'Set attribute on 1 member' }),
      ).toBeInTheDocument();
    });

    it('is absent while another pane is on screen, not offered against an unseen filter', async () => {
      membersSectionState.members = roster(3);
      renderWithBuilderRoute(
        <GroupDetailView
          onCompareGroups={vi.fn()}
          group={makeGroup()}
          targetTabId={1}
          initialPane="access"
        />,
      );

      const tier = await openTier();
      expect(within(tier).queryByRole('button', { name: /Set attribute/ })).not.toBeInTheDocument();
      // The scope sentence goes with it — so the story is not merely hiding a button.
      expect(within(tier).queryByText(/not on the\s+selected users/)).not.toBeInTheDocument();
    });

    it('is absent before the gated roster read has landed', async () => {
      await renderOnMembers(null);

      const tier = await openTier();
      expect(within(tier).queryByRole('button', { name: /Set attribute/ })).not.toBeInTheDocument();
    });

    it('is absent with no Okta tab connected, rather than greyed', async () => {
      const user = userEvent.setup();
      membersSectionState.members = roster(3);
      renderWithBuilderRoute(
        <GroupDetailView
          onCompareGroups={vi.fn()}
          group={makeGroup()}
          targetTabId={null}
          initialPane="members"
        />,
      );
      await user.click(screen.getByRole('tab', { name: 'Members' }));

      const tier = await openTier();
      expect(within(tier).queryByRole('button', { name: /Set attribute/ })).not.toBeInTheDocument();
    });

    /*
      The verb is the real one, so pressing it really does reach for the user
      schema and really does fail on a suite that mocks no transport. That noise
      on stderr is the evidence the wiring is genuine rather than stubbed; what
      the run does after `start` belongs to `profile.test.ts` and the run
      surface's own suite.
    */
    it('starts the bulk profile verb over exactly the cohort on screen', async () => {
      const user = userEvent.setup();
      await renderOnMembers(roster(3));

      const tier = await openTier();
      await user.click(within(tier).getByRole('button', { name: /Set attribute/ }));

      const runner = screen.getByTestId('stub-runner');
      expect(runner).toHaveAttribute('data-verb', 'bulk-update-user-profile');
      expect(runner).toHaveTextContent('00uFAKE0000000000,00uFAKE0000000001,00uFAKE0000000002');
    });

    it("leaves the reader's own basket untouched", async () => {
      const user = userEvent.setup();
      selectionStore.toggle({ kind: 'group', id: '00gFAKE0000000001', name: 'Marketing' });
      await renderOnMembers(roster(3));

      const tier = await openTier();
      await user.click(within(tier).getByRole('button', { name: /Set attribute/ }));

      // The cohort reached the verb without ever being ticked: the one group the
      // reader picked is still the only thing in the basket.
      expect(selectionStore.getSnapshot().picked).toEqual([
        expect.objectContaining({ kind: 'group', id: '00gFAKE0000000001' }),
      ]);
    });
  });
});
