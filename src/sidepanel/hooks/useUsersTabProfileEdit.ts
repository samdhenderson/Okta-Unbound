/**
 * @module sidepanel/hooks/useUsersTabProfileEdit
 * @description Wires profile editing into the Users tab: the draft, the
 * blast-radius prediction, the outcome banner, and the one Undo the panel offers
 * inline.
 *
 * A composition hook: {@link module:sidepanel/hooks/useProfileEdit} owns the draft
 * and the write, {@link module:sidepanel/hooks/useBlastRadius} the prediction, and
 * {@link module:sidepanel/hooks/useUndoAction} the restore. Four rules govern how
 * they fit together.
 *
 * There is no `user` cache key: the selected user is a plain object in
 * `useUsersTabState`'s React state, so
 * {@link UseUsersTabProfileEditOptions.onUserUpdated} is the only thing that puts
 * Okta's answer back where the pane reads it. An undo is a second forward write and
 * `useUndoAction` returns no user, so a successful undo re-reads once and lifts
 * that.
 *
 * A blast-radius report is true only for the draft it was computed from, and a
 * stale one is indistinguishable on screen from a fresh one, so every change to
 * `draftPatch` resets it here.
 *
 * A non-GET is never retried, so a transport error means the write may have
 * applied: `'unknown'` becomes a `warning` asking the reader to reload, with no
 * Undo offered. Only a confirmed `'saved'` gets the Undo affordance, and its
 * history entry is read back from `actions[0]` guarded on type, status, subject and
 * not-itself-an-undo; a miss just means no Undo button.
 *
 * Attribute names, labels, values and the user's name are tenant data and
 * frequently PII: nothing in this module logs, and drift is reported by attribute
 * name only.
 */

import { useCallback, useEffect, useMemo } from 'react';
import type { AlertAction, AlertMessageData } from '../components/shared/AlertMessage';
import type { ProfileSaveModalProps } from '../components/users/ProfileSaveModal';
import type { ProfileEditControls } from '../components/users/UserProfilePaneHeader';
import type { AttributeDescriptor } from '../components/users/profileAttributes';
import {
  attributeEditability,
  type ProfileMastering,
} from '../components/users/profileEditability';
import type { RuleInventoryState } from '../../shared/membership/blastRadiusTypes';
import type { GroupMembership, OktaUser } from '../../shared/types';
import { getUndoHistory } from '../../shared/undoManager';
import type { UndoAction } from '../../shared/undoTypes';
import { userDisplayName } from '../../shared/utils/userDisplay';
import { useBlastRadius } from './useBlastRadius';
import { useOktaApi } from './useOktaApi';
import { useProfileEdit, type AttributeEditCell } from './useProfileEdit';
import { useUndoAction } from './useUndoAction';

/**
 * Everything the Profile pane needs to be editable, as one bundle —
 * {@link module:sidepanel/components/users/UserDetailPanel}'s `profileEdit` prop.
 * One prop rather than fifteen because the three parts are only correct together:
 * the header's `changeCount`, the `cells`, and the `save` confirmation all describe
 * one draft.
 */
export interface UserProfileEditing {
  /** The pane-level verbs: Edit, or Cancel + Save with a dirty count. */
  controls: ProfileEditControls;
  /** Attribute Okta name → its edit cell. Empty outside edit mode. */
  cells: Readonly<Record<string, AttributeEditCell>>;
  /**
   * The save confirmation's props, less `userName` — the panel already holds the
   * user, and deriving the name there is what stops the dialog naming somebody
   * other than the profile behind it.
   */
  save: Omit<ProfileSaveModalProps, 'userName'>;
}

/** `1 attribute` / `3 attributes`. */
function attributeCountLabel(count: number): string {
  return count === 1 ? '1 attribute' : `${count} attributes`;
}

/**
 * Whether anything on this profile can be edited here.
 *
 * A re-application of `attributeEditability`, never a second rule: the flag that
 * decides whether Edit is offered and the cells that appear once it is pressed must
 * come from the same verdicts. It mirrors `useProfileEdit`'s `indexAttributes`
 * tie-break, because a name can legitimately appear twice — the locked verdict
 * wins.
 *
 * @param attributes - The inventory exactly as the pane renders it.
 * @param user - The user the verdicts are about.
 * @param mastering - The profile sources attached to that user, so an attribute
 *   the org masters externally but this user is not sourced from still counts.
 * @returns `true` when at least one attribute would render a control.
 */
function hasEditableAttribute(
  attributes: readonly AttributeDescriptor[],
  user: OktaUser,
  mastering: ProfileMastering | undefined,
): boolean {
  const verdicts = new Map<string, boolean>();

  for (const attribute of attributes) {
    const editable = attributeEditability(attribute, user, mastering).editable;
    const existing = verdicts.get(attribute.name);
    verdicts.set(attribute.name, existing === undefined ? editable : existing && editable);
  }

  for (const editable of verdicts.values()) {
    if (editable) return true;
  }
  return false;
}

/**
 * Read back the history entry a just-completed save wrote, so the banner can
 * offer to undo it.
 *
 * @param userId - The user the save was about.
 * @returns The entry, or `null` when the newest one is not recognisably it.
 * @remarks Every guard here is a reason *not* to offer Undo rather than a reason
 * to fail: a `partial` entry describes a write whose outcome is unknown, an
 * entry with `undoOfActionId` is itself an undo, and an entry about another user
 * belongs to another surface. Offering Undo on any of those would put the wrong
 * values into someone's profile.
 */
async function recordedSave(userId: string): Promise<UndoAction | null> {
  const history = await getUndoHistory();
  const newest = history.actions[0];

  if (!newest || newest.status !== 'completed') return null;
  if (newest.metadata.type !== 'UPDATE_USER_PROFILE') return null;
  if (newest.metadata.userId !== userId) return null;
  if (newest.metadata.undoOfActionId !== undefined) return null;

  return newest;
}

/** Options for {@link useUsersTabProfileEdit}. */
export interface UseUsersTabProfileEditOptions {
  /** The tab's selected user; every verb no-ops without one. */
  user: OktaUser | null;
  /**
   * The attribute inventory as `useUserDetailPanes` resolved it — the same array
   * the pane renders, so the editor cannot offer a control for something the
   * reader cannot see.
   */
  attributes: readonly AttributeDescriptor[];
  /**
   * The user's **complete** membership list, for the blast-radius engine. A
   * partial list turns every omitted group into a confident `false`
   * (`useBlastRadius`).
   */
  /**
   * The user's memberships, or `undefined` when they have not been read. Passed
   * straight to {@link useBlastRadius}, which reports `not-computed` rather than
   * judging an edit against a list nobody fetched.
   */
  memberships: GroupMembership[] | undefined;
  /** The org's rule inventory, three-state. `unresolved` predicts nothing at all. */
  rules: RuleInventoryState;
  /** Connected org origin, so the blast-radius report can label group ids. */
  oktaOrigin?: string | null;
  /**
   * Which profile sources are attached to the user, as `useUserDetailPanes`
   * resolved them. Decides whether an org-wide `PROFILE_MASTER` attribute is
   * mastered for *this* person; absent, every one of them stays locked.
   */
  mastering?: ProfileMastering;
  /** Tab whose scheduler runs the write. */
  targetTabId: number | undefined;
  /**
   * Whether the Profile pane is actually on screen — `isActive && pane ===
   * 'profile'`. `false` blocks entering edit mode and blocks the write, so a
   * hidden tab never writes to a profile out of view.
   */
  enabled: boolean;
  /** Lifts a refreshed user into the tab's state. See the module header for why this is mandatory. */
  onUserUpdated: (user: OktaUser) => void;
  /**
   * Re-reads the user's group memberships, because a profile write may have moved
   * them.
   *
   * `useProfileEdit` invalidates the cached analysis on a confirmed save, but that
   * is not enough on its own: the Groups pane stays mounted and holds the analysis
   * it last loaded, so dropping the cache behind it leaves pre-write memberships on
   * screen after the save modal predicted, by name, which groups would move.
   *
   * Takes the user the write produced, never the one on screen. Membership analysis
   * evaluates the org's rules against the user's attributes, so a reload handed the
   * pre-write user fetches the right groups and then badges them `Direct`.
   */
  onMembershipsChanged: (user: OktaUser) => void;
  /**
   * Publishes the tab's result banner. The optional second argument is the
   * banner's inline action — there is no toast primitive in this panel, and
   * `AlertMessage`'s action slot is where an inline Undo belongs.
   */
  onResult: (message: AlertMessageData, action?: AlertAction) => void;
}

/**
 * Everything the Users tab needs to make its Profile pane editable.
 *
 * @param options - See {@link UseUsersTabProfileEditOptions}.
 * @returns The bundle {@link sidepanel/components/users/UserDetailPanel} takes as
 *   its `profileEdit` prop — the header controls, the per-attribute cells, and
 *   the save confirmation's props.
 *
 * @example
 * ```tsx
 * const profileEdit = useUsersTabProfileEdit({
 *   user: selectedUser,
 *   attributes: panes.attributes,
 *   memberships,
 *   rules,
 *   targetTabId,
 *   enabled: isActive && panes.pane === 'profile',
 *   onUserUpdated: setSelectedUser,
 *   onResult: setResultMessage,
 * });
 *
 * <UserDetailPanel profileEdit={profileEdit} … />;
 * ```
 */
export function useUsersTabProfileEdit({
  user,
  attributes,
  memberships,
  rules,
  mastering,
  targetTabId,
  enabled,
  onUserUpdated,
  onMembershipsChanged,
  onResult,
  oktaOrigin,
}: UseUsersTabProfileEditOptions): UserProfileEditing {
  const edit = useProfileEdit({ user, attributes, targetTabId, onUserUpdated, enabled, mastering });
  const blast = useBlastRadius({ user, memberships, rules, oktaOrigin });
  const { undo } = useUndoAction({ targetTabId });
  const { getUserRaw } = useOktaApi({ targetTabId: targetTabId ?? null });

  const { draftPatch, pendingSave, confirmSave } = edit;
  const {
    reset: resetReport,
    analyze,
    report,
    isAnalyzing,
    resolveGroupName,
    drafted,
    groupContext,
  } = blast;

  // A report belongs to exactly one draft, and a stale prediction is
  // indistinguishable from a fresh one. `draftPatch` is a frozen constant outside
  // edit mode, so this settles rather than looping.
  useEffect(() => {
    resetReport();
  }, [draftPatch, resetReport]);

  const canEdit = useMemo(
    () => (user === null ? false : hasEditableAttribute(attributes, user, mastering)),
    [attributes, user, mastering],
  );

  const runUndo = useCallback(
    async (action: UndoAction, userId: string): Promise<void> => {
      // Replacing the banner withdraws the Undo button: `AlertAction` has no
      // pending state, and a second press would re-read, find the values already
      // restored, and report drift.
      onResult({ type: 'info', text: 'Putting the previous values back…' });

      const outcome = await undo(action);

      switch (outcome.kind) {
        case 'undone': {
          // `useUndoAction` does not hand back the user its write produced, so the
          // pane would otherwise keep showing the replaced values.
          const restored = await getUserRaw(userId);
          if (restored) onUserUpdated(restored);
          // An undo is a write like any other and moves membership back. Only
          // when the re-read gave us the restored profile to classify against.
          if (restored) onMembershipsChanged(restored);

          const text =
            outcome.skipped > 0
              ? `Put back ${attributeCountLabel(outcome.restored)}. ` +
                `${attributeCountLabel(outcome.skipped)} had no previous value recorded, so ${
                  outcome.skipped === 1 ? 'it was' : 'they were'
                } left alone.`
              : `Put back ${attributeCountLabel(outcome.restored)}.`;
          onResult({ type: 'success', text });
          return;
        }
        case 'drifted':
          // Names only: a value never goes into a message.
          onResult({
            type: 'warning',
            text:
              'Nothing was put back: these attributes have changed since that edit, so restoring ' +
              `them would overwrite someone else's change — ${outcome.attributeNames.join(', ')}.`,
          });
          return;
        case 'already-undone':
          onResult({ type: 'info', text: 'That change has already been undone.' });
          return;
        case 'not-undoable':
          onResult({ type: 'warning', text: outcome.reason });
          return;
        case 'failed':
          onResult({ type: 'danger', text: outcome.error });
          return;
      }
    },
    [undo, onResult, getUserRaw, onUserUpdated, onMembershipsChanged],
  );

  const handleConfirmSave = useCallback(async (): Promise<void> => {
    // Captured before the write: `confirmSave` clears `pendingSave` on its way
    // to Okta, so by the time it resolves there is nothing left to count.
    const count = pendingSave?.length ?? 0;
    const outcome = await confirmSave();

    if (outcome.kind === 'failed') {
      // The pane stays in edit mode with the draft intact (`useProfileEdit`), so
      // this is a message about a retryable attempt, not a lost edit.
      onResult({ type: 'danger', text: outcome.error });
      return;
    }

    if (outcome.kind === 'unknown') {
      // Never "failed": a non-GET is not retried, so the write may well have
      // applied. No Undo — we do not know there is anything to undo.
      onResult({
        type: 'warning',
        text: 'The result of this change is unknown. Reload to check.',
      });
      return;
    }

    const saved = outcome.user;
    // The write landed, so the memberships the pane is holding are the ones from
    // before it. Passed `saved`, never the user in scope. See
    // `onMembershipsChanged`.
    onMembershipsChanged(saved);
    const message: AlertMessageData = {
      type: 'success',
      text: `Saved ${attributeCountLabel(count)} on ${userDisplayName(saved)}.`,
    };

    const recorded = await recordedSave(saved.id);
    if (!recorded) {
      // The history did not take the entry (storage full, or capped away). The save
      // still happened, so say so and offer no Undo rather than one that cannot
      // work.
      onResult(message);
      return;
    }

    onResult(message, {
      label: 'Undo',
      onClick: () => {
        void runUndo(recorded, saved.id);
      },
    });
  }, [pendingSave, confirmSave, onResult, onMembershipsChanged, runUndo]);

  return useMemo(
    () => ({
      controls: {
        canEdit,
        isEditing: edit.isEditing,
        changeCount: edit.changes.length,
        hasInvalid: edit.hasInvalid,
        onBeginEdit: edit.begin,
        onCancelEdit: edit.cancel,
        onSave: edit.requestSave,
      },
      cells: edit.cells,
      save: {
        changes: pendingSave,
        onCancel: edit.dismissSave,
        onConfirm: () => {
          void handleConfirmSave();
        },
        isSaving: edit.isSaving,
        report,
        onAnalyze: () => analyze(draftPatch),
        isAnalyzing,
        // The names the analysis already read, so the rule rows can print a
        // condition's group ids as groups.
        resolveGroupName,
        // And the two inputs it judged against, so each row can break its
        // condition down clause by clause against the same draft.
        drafted: drafted ?? undefined,
        groupContext,
      },
    }),
    [
      canEdit,
      edit.isEditing,
      edit.changes.length,
      edit.hasInvalid,
      edit.begin,
      edit.cancel,
      edit.requestSave,
      edit.cells,
      edit.dismissSave,
      edit.isSaving,
      pendingSave,
      handleConfirmSave,
      report,
      analyze,
      draftPatch,
      isAnalyzing,
      resolveGroupName,
      drafted,
      groupContext,
    ],
  );
}
