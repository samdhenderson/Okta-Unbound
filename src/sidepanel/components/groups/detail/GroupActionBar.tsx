/**
 * @module sidepanel/components/groups/detail/GroupActionBar
 * @description The group-detail rung's action strip.
 *
 * *Add* is the `primary`: its object is the group, it opens a modal that writes,
 * and an add is undone by a remove, so it owes no confirmation. *Compare* stays
 * in the row because it reads two rosters and writes nothing, and so does *Why
 * not a member* — a read-only check that fetches one user whole (two requests)
 * and assesses every feeding rule against them; it names that cost in its
 * `title`, is never `primary`, and is omitted without a tab (ADR-0010).
 * *Export members*
 * is `tier` under the flat export rule — it forwards to the Export tab rather
 * than producing a file in place — and is omitted entirely when
 * {@link GroupActionBarProps.onExportGroup} is absent, never shipped disabled.
 *
 * The tier holds the rung's two verbs with no symmetric undo. `ActionBar`
 * renders overflow descriptors first and {@link ActionBarProps.expansion} after
 * them, so the declaration order below is the reading order.
 *
 * **Remove deprovisioned** is a `tier` descriptor with a confirm `Modal` naming
 * the count and the group. It is absent, not disabled, whenever it cannot
 * honestly run: no wire, an `APP_GROUP` (the operation refuses those —
 * membership is mastered by the app), or a `deprovisionedCount` of `0` or
 * `undefined`. `undefined` is the pre-analysis state and must not render as
 * zero. Its modal is a sibling of `ActionBar`, not part of `expansion`, which is
 * held `inert` while closed.
 *
 * **Set attribute on N members** is the rung's one *filter-scoped* verb, and the
 * documented exception to the rule that a verb whose object is not the whole page
 * belongs to a section (`docs/action-bars.md`). It is a tier carve-out, never a
 * row one, and it pays for itself four ways: the filter belongs to a pane of this
 * rung, the label carries the measured surviving count, the descriptor is absent
 * unless that pane is the one on screen, and `expansion` carries the sentence
 * naming the scope — because a descriptor carries no JSX and "members" alone
 * would read as all of them.
 *
 * It is absent rather than disabled with no tab connected, which **diverges from
 * *Remove deprovisioned* deliberately**: "N members are deprovisioned" stays a
 * true statement about a loaded roster whatever the connection, so that row may
 * grey. This one names a live filter *and* a write path that does not exist
 * without a tab, so by rule 2 of *Where a new verb goes* it does not exist yet.
 *
 * The strip states the capture bound but does not enforce it: over it, the run
 * surface refuses whole in the verb's own words, with a remedy no descriptor
 * could carry. Pre-empting here would collapse three different facts — not
 * loaded, nothing matched, too many — into one indistinguishable absence.
 *
 * **Create feeding rule** lives in `expansion` because it ships a line of prose
 * beside it and a descriptor carries no JSX. A rule grants memberships as it
 * matches, and deleting it afterwards leaves every membership it made in place;
 * that consequence is stated next to the control, not only at the confirm. The
 * control hands off to the Rules tab's builder on a new rule targeting this group,
 * whose **Create** confirms the write; with no builder route the block is omitted.
 *
 * The tier's open state is left to `ActionBar`, which owns every disclosure
 * mechanic; this component only decides what sits on each side of it.
 */
import React, { useState } from 'react';
import {
  ActionBar,
  AlertMessage,
  Button,
  Eyebrow,
  Modal,
  type ActionDescriptor,
} from '../../shared';
import type { GroupSummary } from '../../../../shared/types';
import { MAX_CAPTURED_COHORT } from '../../../../shared/undoManager';
import { pluralNoun } from '../../../../shared/utils/plural';

/** Props for {@link GroupActionBar}. */
export interface GroupActionBarProps {
  /** The group every verb in the strip acts on. */
  group: GroupSummary;
  /** Connected Okta tab id; `Add` disables without one (the type-ahead has nothing to search). */
  targetTabId: number | null;
  /**
   * Opens the Export tab pre-scoped to this group's members. When absent the
   * *Export members* action is omitted entirely, never shipped disabled.
   */
  onExportGroup?: (groupId: string, groupName: string) => void;
  /** Opens the Add-member modal. */
  onAddMember: () => void;
  /** Opens the picker for the second group in a membership comparison. */
  onCompare: () => void;
  /**
   * Opens the user picker for a "check membership" check. Omitted when no Okta
   * tab can serve the two requests a subject costs.
   */
  onWhyNotMember?: () => void;
  /**
   * How many of this group's members are `DEPROVISIONED`, counted from the
   * already-loaded roster. `undefined` means *not yet known* — the gated member
   * analysis has not run — and, like `0`, omits the action.
   */
  deprovisionedCount?: number;
  /**
   * Runs the bulk removal once the confirm modal is accepted. Without it the
   * action is omitted entirely rather than shipped disabled.
   */
  onRemoveDeprovisioned?: () => void;
  /** True while that removal is in flight; holds the confirm button in its loading state. */
  isRemoving?: boolean;
  /** The last error the removal reported, shown inside the confirm modal. */
  removeError?: string | null;
  /**
   * How many members survive the Members tab's current search and filters,
   * counted from the already-loaded roster — never projected from
   * `group.memberCount`.
   *
   * `undefined` means *the reader is not looking at that roster*: another pane
   * is on screen, or the gated member read has not run. Like `0`, it omits the
   * action — a count quoting a filter the reader cannot see is a claim with no
   * visible referent (`docs/claims.md`).
   */
  filteredMemberCount?: number;
  /**
   * Opens the run surface for the bulk profile write, scoped to those members.
   * Without it the action is omitted entirely rather than shipped disabled.
   */
  onSetProfileAttribute?: () => void;
  /**
   * Opens the Rules tab's builder on a new rule targeting this group. The verb
   * lives behind **More**, because a rule's grants outlive the rule. Without it
   * the *Automated intake* block is omitted rather than shipped dead.
   */
  onCreateFeedingRule?: () => void;
  /**
   * Pin the strip below the header while the page scrolls under it. Defaults to
   * `true`; pass `false` in a story, where there is nothing to scroll.
   */
  sticky?: boolean;
}

/**
 * The group-detail rung's action strip: *Add* and *Compare* in the row, and —
 * behind **More** — *Export members*, *Remove deprovisioned* with its confirm
 * modal, and *Create feeding rule*.
 *
 * @example
 * ```tsx
 * <GroupActionBar
 *   group={group}
 *   targetTabId={targetTabId}
 *   onExportGroup={onExportGroup}
 *   onAddMember={addMember.openModal}
 *   onCompare={openComparePicker}
 *   deprovisionedCount={deprovisionedCount}
 *   onRemoveDeprovisioned={removeDeprovisioned.run}
 *   isRemoving={removeDeprovisioned.isRemoving}
 *   removeError={removeDeprovisioned.error}
 *   onCreateFeedingRule={createFeedingRule}
 * />
 * ```
 */
const GroupActionBar: React.FC<GroupActionBarProps> = ({
  group,
  targetTabId,
  onExportGroup,
  onAddMember,
  onCompare,
  onWhyNotMember,
  deprovisionedCount,
  onRemoveDeprovisioned,
  isRemoving = false,
  removeError = null,
  filteredMemberCount,
  onSetProfileAttribute,
  onCreateFeedingRule,
  sticky = true,
}) => {
  const [confirmingRemove, setConfirmingRemove] = useState(false);

  // Every condition under which the verb cannot honestly run collapses to one
  // boolean, and its falsity omits the descriptor rather than disabling it.
  const canRemoveDeprovisioned =
    onRemoveDeprovisioned !== undefined &&
    group.type !== 'APP_GROUP' &&
    deprovisionedCount !== undefined &&
    deprovisionedCount > 0;
  // Same collapse, one condition stricter: this verb needs a connected tab to
  // exist at all, so `targetTabId` is a falsifier here rather than a `disabled`.
  const canSetProfileAttribute =
    onSetProfileAttribute !== undefined &&
    targetTabId !== null &&
    filteredMemberCount !== undefined &&
    filteredMemberCount > 0;
  // Declaration order is reading order and overflow order both. `Add` is
  // `primary`, so it defaults to `pinned` and never overflows; `Compare` is the
  // first thing to move behind **More** when the panel tightens.
  const actions: ActionDescriptor[] = [
    {
      id: 'add-member',
      label: 'Add',
      icon: 'plus',
      variant: 'primary',
      onClick: onAddMember,
      disabled: targetTabId === null,
      title: 'Add a member to this group',
    },
    {
      id: 'compare',
      label: 'Compare',
      icon: 'users',
      priority: 'flex',
      onClick: onCompare,
      disabled: targetTabId === null,
      title: 'Compare this group’s membership with another group',
    },
    ...(onWhyNotMember
      ? [
          {
            id: 'why-not-member',
            label: 'Check membership',
            icon: 'search',
            priority: 'flex',
            onClick: onWhyNotMember,
            title:
              'Pick a user and see which rules feed this group and whether they qualify them. Reads the user and their groups — two requests, writes nothing.',
          } satisfies ActionDescriptor,
        ]
      : []),
    ...(onExportGroup
      ? [
          {
            id: 'export-members',
            label: 'Export members',
            icon: 'download',
            priority: 'tier',
            onClick: () => onExportGroup(group.id, group.name),
            title:
              "Export this group's members (opens the Export tab with column picker + presets)",
          } satisfies ActionDescriptor,
        ]
      : []),
    ...(canRemoveDeprovisioned
      ? [
          {
            id: 'remove-deprovisioned',
            label: `Remove ${deprovisionedCount} deprovisioned`,
            icon: 'trash',
            variant: 'danger',
            priority: 'tier',
            onClick: () => setConfirmingRemove(true),
            disabled: targetTabId === null,
            title: 'Remove every deprovisioned member from this group',
          } satisfies ActionDescriptor,
        ]
      : []),
    ...(canSetProfileAttribute
      ? [
          {
            id: 'set-profile-attribute',
            label: `Set attribute on ${filteredMemberCount.toLocaleString()} ${pluralNoun(filteredMemberCount, 'member')}`,
            icon: 'pencil',
            priority: 'tier',
            onClick: onSetProfileAttribute,
            title:
              `Set one profile attribute on the ${filteredMemberCount.toLocaleString()} ${pluralNoun(filteredMemberCount, 'member')} matching the Members tab’s current ` +
              'search and filters — not the selected users',
          } satisfies ActionDescriptor,
        ]
      : []),
  ];

  return (
    <>
      <ActionBar
        ariaLabel={`Actions for ${group.name}`}
        sticky={sticky}
        actions={actions}
        expansion={
          /* The tier — mounted whether or not it is open, held `inert` by
             `ActionBar` while closed. Absent when it would hold nothing. */
          canSetProfileAttribute || onCreateFeedingRule ? (
            <div className="space-y-(--sp-rung)">
              {/* First, because the strip renders overflow descriptors before
                `expansion` — so this lands directly under its own button. */}
              {canSetProfileAttribute && (
                <div className="space-y-(--sp-field)">
                  <div className="flex items-center justify-between gap-2">
                    <Eyebrow>Filtered cohort</Eyebrow>
                    <span className="text-xs text-neutral-600">Asks what to set</span>
                  </div>
                  <span className="block text-xs text-neutral-600">
                    Acts on the members matching the Members tab’s search and filters, not on the
                    selected users. Previous values are recorded for up to{' '}
                    {MAX_CAPTURED_COHORT.toLocaleString()}, so a larger cohort is refused whole.
                  </span>
                </div>
              )}
              {onCreateFeedingRule && (
                <div className="space-y-(--sp-field)">
                  <div className="flex items-center justify-between gap-2">
                    <Eyebrow>Automated intake</Eyebrow>
                    <span className="text-xs text-neutral-600">Asks to confirm</span>
                  </div>
                  {/* The consequence beside the control, not only inside the dialog. */}
                  <div className="flex flex-wrap items-center justify-between gap-(--sp-field)">
                    <span className="text-xs text-danger-text">
                      Memberships a rule grants outlive the rule
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="plus"
                      onClick={onCreateFeedingRule}
                      disabled={targetTabId === null}
                      title={
                        targetTabId === null
                          ? 'Connect an Okta tab to create a rule'
                          : 'Draft a rule that assigns users to this group, in the rule builder'
                      }
                    >
                      Create feeding rule
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : undefined
        }
      />

      {/* A sibling of the strip, not part of its tier: a closed tier is `inert`,
          which would hide the dialog too. */}
      <Modal
        isOpen={confirmingRemove}
        onClose={() => setConfirmingRemove(false)}
        title="Remove deprovisioned members"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmingRemove(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmingRemove(false);
                onRemoveDeprovisioned?.();
              }}
              loading={isRemoving}
              disabled={isRemoving}
            >
              Remove {deprovisionedCount}
            </Button>
          </>
        }
      >
        <p className="text-sm text-neutral-600">
          This will remove <strong>{deprovisionedCount}</strong> deprovisioned{' '}
          {pluralNoun(deprovisionedCount ?? 0, 'member')} from <strong>{group.name}</strong>. This
          action cannot be undone.
        </p>
        {removeError && (
          <AlertMessage message={{ text: removeError, type: 'danger' }} className="mt-3" />
        )}
      </Modal>
    </>
  );
};

export default GroupActionBar;
