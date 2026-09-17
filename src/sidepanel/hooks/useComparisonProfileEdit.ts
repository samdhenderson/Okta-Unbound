/**
 * @module sidepanel/hooks/useComparisonProfileEdit
 * @description Two independent profile editors — one per column of the two-user
 * Compare view — plus the one confirmation the surface may show at a time.
 *
 * Each column composes its own {@link module:sidepanel/hooks/useProfileEdit} and
 * its own {@link module:sidepanel/hooks/useBlastRadius}, so edit mode, draft,
 * in-flight save and report all belong to one user. The context user is a prop
 * owned by the Users tab, so without
 * {@link UseComparisonProfileEditOptions.onContextUserUpdated} that column
 * offers no edit affordance at all rather than saving a change no surface can
 * publish.
 *
 * The three save outcomes land in three places: `saved` closes the confirmation
 * silently, `failed` re-arms it with the message (the draft survived), and
 * `unknown` becomes a tab-level warning because edit mode is already gone.
 *
 * Attribute names, values and display names are PII: nothing here logs.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useProfileEdit, type AttributeEditCell } from './useProfileEdit';
import { useBlastRadius } from './useBlastRadius';
import type { AttributeDescriptor } from '../components/users/profileAttributes';
import type { ProfileMastering } from '../components/users/profileEditability';
import type { DraftChange } from '../components/users/profileDraft';
import type {
  BlastRadiusReport,
  RuleInventoryState,
} from '../../shared/membership/blastRadiusTypes';
import type { GroupMembership, OktaUser } from '../../shared/types';
import type { RuleGroupContext } from '../../shared/ruleEvaluator';

/** Which column of the comparison an editor belongs to. */
export type ComparisonEditSideKey = 'context' | 'compared';

/**
 * A message about a save that is no longer in flight. `danger` is "Okta
 * rejected this and nothing changed"; `warning` is "this may have applied and
 * we cannot tell".
 */
export interface ComparisonEditMessage {
  /** Severity, in the shared status vocabulary. */
  readonly type: 'danger' | 'warning';
  /** A complete sentence, safe to render as-is. **May name the user — PII.** */
  readonly text: string;
}

/**
 * One column's editing surface: everything the toolbar's controls and the rows'
 * cells need, and nothing about the other column.
 */
export interface ComparisonEditSide {
  /** Which column this is. */
  readonly key: ComparisonEditSideKey;
  /** The user's display name, for the affordance that names whose profile is being edited. **PII.** */
  readonly userName: string;
  /**
   * Attribute name → its cell. **Empty unless this column is editing**, so a row
   * may index it unconditionally and read `undefined` as "render me read-only".
   */
  readonly cells: Readonly<Record<string, AttributeEditCell>>;
  /** Whether this column is in edit mode. */
  readonly isEditing: boolean;
  /** Whether a confirmed write for this column is in flight. */
  readonly isSaving: boolean;
  /** Whether anything on this column would actually be written. */
  readonly hasChanges: boolean;
  /** Whether any drafted value on this column fails validation; blocks save. */
  readonly hasInvalid: boolean;
  /**
   * Whether this column may be edited here at all — a user is loaded, the
   * surface is visible, and (context side only) the host can publish the
   * result. `false` renders no affordance rather than a disabled one.
   */
  readonly canEdit: boolean;
  /** The outcome of the last save, when it is this surface's job to say it. */
  readonly message?: ComparisonEditMessage;
  /** Enter edit mode on this column with a clean draft. */
  readonly begin: () => void;
  /** Leave edit mode on this column, discarding its draft. */
  readonly cancel: () => void;
  /** Arm this column's confirmation. */
  readonly requestSave: () => void;
}

/**
 * The single confirmation the comparison may be showing, tagged with the column
 * it belongs to. One nullable object, so the changes being confirmed and whose
 * they are cannot drift apart.
 */
export interface ComparisonPendingSave {
  /** Which column armed it. */
  readonly side: ComparisonEditSideKey;
  /** Whose profile is being written. **PII.** */
  readonly userName: string;
  /** The changes awaiting confirmation, in display order. */
  readonly changes: readonly DraftChange[];
  /** True while the confirmed write is in flight. */
  readonly isSaving: boolean;
  /** The blast-radius report for this column's draft; `not-computed` until asked. */
  readonly report: BlastRadiusReport;
  /** True while this column's analysis runs. */
  readonly isAnalyzing: boolean;
  /**
   * Names the group ids inside a predicted rule's condition, from the same
   * snapshot read the analysis used. No fetch, no second source.
   */
  readonly resolveGroupName: (groupId: string) => string | undefined;
  /**
   * The **post-draft** user and this user's complete group list, from the same
   * commit as {@link report}, so each rule row can break its condition down clause
   * by clause against the draft the verdicts describe.
   */
  readonly drafted?: OktaUser;
  /**
   * See {@link drafted}. Absent until a report exists, and never `[]` in that
   * state: an empty list asserts this user is in no groups, which is a different
   * claim from not having looked (`docs/claims.md`).
   */
  readonly groupContext?: RuleGroupContext;
  /** A message from a previous attempt that failed, kept on the re-armed confirmation. */
  readonly error?: string;
  /** Run the analysis against this column's draft. Costs no API calls. */
  readonly analyze: () => void;
  /** Dismiss without writing. The draft and edit mode survive. */
  readonly cancel: () => void;
  /** Perform the write. */
  readonly confirm: () => void;
}

/** Options for {@link useComparisonProfileEdit}. */
export interface UseComparisonProfileEditOptions {
  /** The anchor user — the LEFT column. */
  readonly contextUser: OktaUser;
  /** The anchor user's display name. */
  readonly contextName: string;
  /** The anchor user's attribute inventory, exactly as the tab renders it. */
  readonly contextAttributes: readonly AttributeDescriptor[];
  /**
   * Which profile sources are attached to the anchor user, for the editability
   * gate; discarded when `useComparisonApps`' walk came back incomplete. Without
   * it every `PROFILE_MASTER` attribute stays locked
   * ({@link module:sidepanel/components/users/profileEditability}).
   */
  readonly contextMastering: ProfileMastering;
  /**
   * The anchor user's complete membership list, for the blast-radius engine, or
   * `undefined` when it has not been read. The engine reports `not-computed`
   * rather than judging an edit against a list nobody fetched.
   */
  readonly contextMemberships: readonly GroupMembership[] | undefined;
  /**
   * Lifts a saved context user to whoever owns it. **Absent means the left
   * column is read-only** — see the module header.
   */
  readonly onContextUserUpdated?: (user: OktaUser) => void;
  /** The compared user — the RIGHT column. `null` in the search phase. */
  readonly comparedUser: OktaUser | null;
  /** The compared user's display name; `''` when none is picked. */
  readonly comparedName: string;
  /** The compared user's attribute inventory. */
  readonly comparedAttributes: readonly AttributeDescriptor[];
  /** The same, for the compared user. See {@link UseComparisonProfileEditOptions.contextMastering}. */
  readonly comparedMastering: ProfileMastering;
  /** The compared user's complete membership list. */
  /** The compared user's membership list, or `undefined` when it has not been read. */
  readonly comparedMemberships: readonly GroupMembership[] | undefined;
  /** Lifts a saved compared user — `setComparedUser` in `useUserComparison`. */
  readonly onComparedUserUpdated: (user: OktaUser) => void;
  /** The org rule inventory, three-state, shared by both columns' predictions. */
  readonly rules: RuleInventoryState;
  /** Connected org origin, so the blast-radius report can label group ids. */
  readonly oktaOrigin?: string | null;
  /** Tab whose scheduler runs the writes. */
  readonly targetTabId: number | undefined;
  /**
   * Whether the comparison is on screen AND a second user is picked. `false`
   * blocks entering edit mode and blocks every write.
   */
  readonly enabled: boolean;
}

/** What {@link useComparisonProfileEdit} returns. */
export interface UseComparisonProfileEditReturn {
  /** The left column's editor. */
  readonly context: ComparisonEditSide;
  /** The right column's editor. */
  readonly compared: ComparisonEditSide;
  /** The one confirmation on screen, or `null`. */
  readonly pendingSave: ComparisonPendingSave | null;
}

/** Options for one column's editor. */
interface SideOptions {
  readonly key: ComparisonEditSideKey;
  readonly user: OktaUser | null;
  readonly userName: string;
  readonly attributes: readonly AttributeDescriptor[];
  readonly mastering: ProfileMastering;
  /** `undefined` when the column's membership list has not been read. */
  readonly memberships: readonly GroupMembership[] | undefined;
  readonly onUserUpdated?: (user: OktaUser) => void;
  readonly rules: RuleInventoryState;
  readonly oktaOrigin?: string | null;
  readonly targetTabId: number | undefined;
  readonly enabled: boolean;
}

/** One column's editor, and the confirmation it is showing (if any). */
interface SideResult {
  readonly side: ComparisonEditSide;
  readonly pending: ComparisonPendingSave | null;
}

/** Nothing was lifted, because nothing can be. Shared so the hook's deps stay stable. */
const NO_LIFT = (): void => {};

/**
 * Everything one column of the comparison needs in order to edit one user.
 * Invoked exactly twice, unconditionally, from {@link useComparisonProfileEdit}.
 */
function useComparisonEditSide({
  key,
  user,
  userName,
  attributes,
  mastering,
  memberships,
  onUserUpdated,
  rules,
  oktaOrigin,
  targetTabId,
  enabled,
}: SideOptions): SideResult {
  const [message, setMessage] = useState<ComparisonEditMessage | undefined>(undefined);

  // A column without a lift is a column with no edit affordance.
  const canPublish = onUserUpdated !== undefined;

  const edit = useProfileEdit({
    user,
    attributes,
    mastering,
    targetTabId,
    onUserUpdated: onUserUpdated ?? NO_LIFT,
    enabled: enabled && canPublish,
  });

  const blast = useBlastRadius({ user, memberships, rules, oktaOrigin });

  const { draftPatch, requestSave, dismissSave, confirmSave, begin, cancel } = edit;
  const { analyze, reset: resetBlast } = blast;

  // `draftPatch`'s identity changes only when the draft does, so the report
  // retracts on a keystroke and on nothing else.
  useEffect(() => {
    resetBlast();
  }, [draftPatch, resetBlast]);

  // `confirmSave` clears its own `pendingSave` before the request goes out, so
  // the armed list is captured here too and the confirmation stays up while the
  // editor says something is armed OR a write is in flight.
  const [armed, setArmed] = useState<readonly DraftChange[] | null>(null);
  const confirming = edit.pendingSave ?? (edit.isSaving ? armed : null);

  const beginSide = useCallback(() => {
    setMessage(undefined);
    setArmed(null);
    begin();
  }, [begin]);

  const cancelSide = useCallback(() => {
    setMessage(undefined);
    setArmed(null);
    cancel();
  }, [cancel]);

  const { changes, hasChanges, hasInvalid } = edit;

  const requestSaveSide = useCallback(() => {
    // The same guard `requestSave` applies, so the two lists cannot disagree.
    if (!hasChanges || hasInvalid) return;
    setArmed(changes);
    requestSave();
  }, [hasChanges, hasInvalid, changes, requestSave]);

  const dismiss = useCallback(() => {
    setArmed(null);
    dismissSave();
  }, [dismissSave]);

  const confirm = useCallback(() => {
    void (async () => {
      setMessage(undefined);
      const outcome = await confirmSave();
      if (outcome.kind === 'saved') {
        setArmed(null);
        return;
      }
      if (outcome.kind === 'failed') {
        setMessage({ type: 'danger', text: outcome.error });
        // The draft survived: re-arm, restoring the list a retry would write.
        requestSave();
        return;
      }
      setArmed(null);
      setMessage({
        type: 'warning',
        text: `This panel could not confirm whether the change to ${userName} was saved. Reload the comparison to check before editing again.`,
      });
    })();
  }, [confirmSave, requestSave, userName]);

  const analyzeSide = useCallback(() => {
    analyze(draftPatch);
  }, [analyze, draftPatch]);

  const side = useMemo<ComparisonEditSide>(
    () => ({
      key,
      userName,
      cells: edit.cells,
      isEditing: edit.isEditing,
      isSaving: edit.isSaving,
      hasChanges: edit.hasChanges,
      hasInvalid: edit.hasInvalid,
      canEdit: enabled && canPublish && user !== null,
      // Suppressed while the confirmation is showing it — one message, one place.
      ...(message !== undefined && confirming === null ? { message } : {}),
      begin: beginSide,
      cancel: cancelSide,
      requestSave: requestSaveSide,
    }),
    [
      key,
      userName,
      edit.cells,
      edit.isEditing,
      edit.isSaving,
      edit.hasChanges,
      edit.hasInvalid,
      enabled,
      canPublish,
      user,
      message,
      confirming,
      beginSide,
      cancelSide,
      requestSaveSide,
    ],
  );

  const pending = useMemo<ComparisonPendingSave | null>(
    () =>
      confirming === null
        ? null
        : {
            side: key,
            userName,
            changes: confirming,
            isSaving: edit.isSaving,
            report: blast.report,
            isAnalyzing: blast.isAnalyzing,
            // The names the analysis already read, for printing group ids.
            resolveGroupName: blast.resolveGroupName,
            // And the two inputs it judged against, for the clause breakdown.
            drafted: blast.drafted ?? undefined,
            groupContext: blast.groupContext,
            ...(message?.type === 'danger' ? { error: message.text } : {}),
            analyze: analyzeSide,
            cancel: dismiss,
            confirm,
          },
    [
      confirming,
      key,
      userName,
      edit.isSaving,
      blast.report,
      blast.isAnalyzing,
      blast.resolveGroupName,
      blast.drafted,
      blast.groupContext,
      message,
      analyzeSide,
      dismiss,
      confirm,
    ],
  );

  return { side, pending };
}

/**
 * Editing state for both columns of the two-user comparison.
 *
 * @remarks Only one confirmation is reachable at a time — arming one puts a
 * modal over the controls that would arm the other — but the context column wins
 * if both are ever armed, so the surface can never be asked to show two.
 *
 * @example
 * ```tsx
 * const attributeEdit = useComparisonProfileEdit({ …, enabled: isActive && comparedUser !== null });
 * <ComparisonAttributesTab contextEdit={attributeEdit.context} comparedEdit={attributeEdit.compared} … />
 * ```
 */
export function useComparisonProfileEdit({
  contextUser,
  contextName,
  contextAttributes,
  contextMastering,
  contextMemberships,
  onContextUserUpdated,
  comparedUser,
  comparedName,
  comparedAttributes,
  comparedMastering,
  comparedMemberships,
  onComparedUserUpdated,
  rules,
  oktaOrigin,
  targetTabId,
  enabled,
}: UseComparisonProfileEditOptions): UseComparisonProfileEditReturn {
  const context = useComparisonEditSide({
    key: 'context',
    user: contextUser,
    userName: contextName,
    attributes: contextAttributes,
    mastering: contextMastering,
    memberships: contextMemberships,
    ...(onContextUserUpdated === undefined ? {} : { onUserUpdated: onContextUserUpdated }),
    rules,
    oktaOrigin,
    targetTabId,
    enabled,
  });

  const compared = useComparisonEditSide({
    key: 'compared',
    user: comparedUser,
    userName: comparedName,
    attributes: comparedAttributes,
    mastering: comparedMastering,
    memberships: comparedMemberships,
    onUserUpdated: onComparedUserUpdated,
    rules,
    oktaOrigin,
    targetTabId,
    enabled,
  });

  return {
    context: context.side,
    compared: compared.side,
    pendingSave: context.pending ?? compared.pending,
  };
}
