/**
 * @module sidepanel/hooks/useUndoAction
 * @description The undo executor for the writes that can be put back: profile writes (single and
 * bulk) and in-place edits of a rule's target groups or its condition.
 *
 * @remarks
 * - Okta has no rollback, so an undo is a new forward write that sets the prior values. It can
 *   fail like any other write. It earns its own history entry, linked to the original through
 *   `metadata.undoOfActionId` and back through `undoneByActionId`. It runs only if the
 *   attribute is still what the original write set, so every undo re-reads the user first and
 *   refuses on drift.
 * - The drift check asks "is it still what we wrote?", never "does it still differ from
 *   before?", because the second would wave through an attribute a third party had already set
 *   back to the old value. It compares through {@link toDisplay}, the stringifier the editor
 *   and the capture both used, so `5` and `'5'` cannot disagree and refuse a valid undo.
 * - A rule-target edit is undone by running the same edit with the previous list
 *   ({@link executeRuleTargetWrite}). The drift check is that executor's changed-since
 *   refusal, with the post-edit list as what it expects to find.
 * - A rule condition edit is undone the same way through `executeRuleEdit`: the whole previous
 *   definition (name, groups and expression) is written forward, expecting the rule to be
 *   exactly what the edit left, expression byte for byte. It restores the definition only; a
 *   rule the edit turned on stays on. The results Undo and the Audit log's Undo both arrive
 *   here.
 * - Attribute names and values are tenant PII: nothing here logs one, and
 *   `UndoOutcome.attributeNames` exists to be rendered, never logged.
 */

import { useCallback, useState } from 'react';
import { useOktaApi } from './useOktaApi';
import {
  logBulkProfileUpdateAction,
  logProfileUpdateAction,
  markActionUndone,
  type AttributeChange,
  type BulkProfileChange,
} from '../../shared/undoManager';
import { toDisplay } from '../components/users/profileAttributes';
import { executeRuleTargetWrite } from './useRuleTargetWrite';
import { executeRuleEdit } from './ruleEditRun';
import type { BlockReason } from '../../shared/rules/ruleTargets';
import { createLogger } from '../../shared/utils/logger';
import { readFailureOfStatus } from '../../shared/readFailure';
import { readFailureText } from '../components/shared/readFailureText';
import type {
  BulkProfileUserCapture,
  BulkUpdateUserProfileMetadata,
  CapturedAttribute,
  RuleTargetsState,
  UndoAction,
  UpdateRuleConditionMetadata,
  UpdateRuleTargetsMetadata,
} from '../../shared/undoTypes';

import {
  NOT_UNDOABLE_STATUS,
  NOT_UNDOABLE_TEXT,
  NOT_UNDOABLE_TYPE,
  type NotUndoableCode,
} from '../../shared/reversibility';

const log = createLogger('useUndoAction');

/**
 * The outcome of an undo attempt. Five cases rather than a boolean because each
 * calls for something different from the admin: nothing (`not-undoable`), a look at
 * who else edited the user (`drifted`), a refresh (`already-undone`), a retry
 * (`failed`), or a note that some attributes were left alone (`undone` with
 * `skipped > 0`).
 */
export type UndoOutcome =
  /**
   * The restoring write landed.
   *
   * `restored` and `skipped` count whatever `unit` names: a single-user profile
   * undo restores **attributes** on one person, a bulk undo restores one
   * attribute on **users**. The unit is carried in the type rather than left for
   * the copy to guess, because a sentence that reads "Restored 12 attributes"
   * over twelve people is simply wrong (`docs/claims.md`).
   */
  | {
      kind: 'undone';
      restored: number;
      skipped: number;
      unit: 'attribute' | 'user' | 'target group' | 'rule definition';
      actionId: string;
      /**
       * Set only for a rule undo whose rule did not end as it was found:
       * `paused` when the resume was rejected, `unknown` when it was not
       * confirmed. Absent means the rule's status is as it was.
       */
      ruleStatus?: 'paused' | 'unknown';
    }
  /**
   * This entry has no undo. `code` is the evidence (`shared/reversibility`);
   * `reason` is its full sentence, for a surface that shows the outcome.
   */
  | { kind: 'not-undoable'; code: NotUndoableCode; reason: string }
  /**
   * At least one attribute is no longer what the original write set, so undoing
   * would overwrite someone else's change. Names only: a value never leaves this
   * hook in a string.
   */
  | {
      kind: 'drifted';
      attributeNames: readonly string[];
      /**
       * For a rule-target undo, what the rule holds now and how it differs from
       * what the edit left (`added`/`removed` are relative to the edit's result).
       * Ids only; the surface resolves names.
       */
      rule?: {
        now: RuleTargetsState;
        added: readonly string[];
        removed: readonly string[];
        nameChanged: boolean;
        /**
         * Set only for a rule condition undo: whether the expression is no
         * longer what the edit left. The expression itself never travels here.
         */
        expressionChanged?: boolean;
      };
    }
  /** The entry was already undone; nothing was requested from Okta. */
  | { kind: 'already-undone' }
  /** The read or the restoring write did not succeed. */
  | { kind: 'failed'; error: string };

/**
 * The second sentence of a rejected rule-undo step: the status Okta rejected it
 * with, as a reason code's sentence. Empty when the step was not rejected.
 */
function rejectionReason(miss: { status: string; httpStatus?: number } | undefined): string {
  if (miss?.status !== 'rejected') return '';
  return ` ${readFailureText(
    miss.httpStatus === undefined ? { code: 'unreported' } : readFailureOfStatus(miss.httpStatus),
  )}`;
}

/** The `not-undoable` outcome for a code, with its full sentence. */
function notUndoable(code: NotUndoableCode): UndoOutcome {
  return { kind: 'not-undoable', code, reason: NOT_UNDOABLE_TEXT[code].long };
}

/** The Okta client this hook runs against: the same facade every surface holds. */
type UndoApi = ReturnType<typeof useOktaApi>;

/** Options for {@link useUndoAction}. */
export interface UseUndoActionOptions {
  /**
   * Tab hosting the live Okta session every request is scoped to. Accepts `null` as
   * well as `undefined`, and normalises to the facade's `number | null` here rather
   * than at every call site.
   */
  targetTabId: number | null | undefined;
}

/** What {@link useUndoAction} returns. */
export interface UseUndoActionReturn {
  /** Re-read, drift-check, restore, and record. See {@link UndoOutcome}. */
  undo: (action: UndoAction) => Promise<UndoOutcome>;
  /** Id of the action currently being undone, or null. */
  undoingActionId: string | null;
  /** Pure: can this entry be undone at all, and if not, why? */
  undoability: (
    action: UndoAction,
  ) =>
    | { undoable: true; restorable: number; total: number }
    | { undoable: false; code: NotUndoableCode };
}

/**
 * A captured change that still has its prior state, with the optionality gone.
 * `CapturedAttribute` types `beforeDisplay`/`beforeRaw` as optional because they
 * are absent, not empty, when the capture policy dropped an over-cap value.
 * Narrowing once at the filter keeps a `?? ''` from turning "not captured" into
 * "was empty".
 */
interface RestorableChange {
  name: string;
  label: string;
  beforeDisplay: string;
  beforeRaw: unknown;
  afterDisplay: string;
}

/**
 * Keep only the changes whose prior state was captured faithfully.
 *
 * @param changes - Every attribute the original write touched.
 * @returns The subset that can be restored, in the original order.
 */
function restorableChanges(changes: readonly CapturedAttribute[]): RestorableChange[] {
  const restorable: RestorableChange[] = [];
  for (const change of changes) {
    // `restorable` is the contract; the `undefined` check is what proves it to
    // the type system, and guards a hand-written entry that disagrees with itself.
    if (
      !change.restorable ||
      change.beforeDisplay === undefined ||
      change.afterDisplay === undefined
    ) {
      continue;
    }
    restorable.push({
      name: change.name,
      label: change.label,
      beforeDisplay: change.beforeDisplay,
      beforeRaw: change.beforeRaw,
      afterDisplay: change.afterDisplay,
    });
  }
  return restorable;
}

/** The users of a bulk entry whose prior value was captured faithfully. */
function restorableUsers(
  metadata: BulkUpdateUserProfileMetadata,
): (BulkProfileUserCapture & { beforeRaw: unknown })[] {
  // The `restorable` flag is the contract; the presence check is what proves it
  // to the type system and guards an entry that disagrees with itself.
  return metadata.users.filter(
    (user): user is BulkProfileUserCapture & { beforeRaw: unknown } =>
      user.restorable && 'beforeRaw' in user,
  );
}

/**
 * Undo one recorded **bulk** profile run: re-read the cohort, refuse on drift,
 * and write every captured prior value back.
 *
 * Refusing whole on drift is the difference from the single-user path, and it is
 * deliberate. A bulk entry holds only writes Okta confirmed, so an attribute that
 * is no longer what the run set is a third party's change, not our own
 * uncertainty, and a partial restore would leave the cohort split between two
 * values with no record of which person got which.
 *
 * @param api - The Okta client.
 * @param action - The entry being undone; `action.metadata` must be this type.
 * @param metadata - That metadata, already narrowed.
 * @returns See {@link UndoOutcome}. `skipped` counts users whose prior value the
 * capture policy dropped, plus the users whose original write was never
 * confirmed. Neither is restored, and both are stated.
 */
async function undoBulkProfileRun(
  api: UndoApi,
  action: UndoAction,
  metadata: BulkUpdateUserProfileMetadata,
): Promise<UndoOutcome> {
  const afterDisplay = metadata.afterDisplay;
  if (afterDisplay === undefined) return notUndoable('restore-has-no-undo');

  const restorable = restorableUsers(metadata);
  const skipped = metadata.users.length - restorable.length + metadata.unconfirmedUserIds.length;

  // 1. Re-read the cohort. One tracked operation, never a hand-rolled
  //    `Promise.all`: the fan-out is linear in the cohort and is paid visibly.
  const live = new Map<string, Record<string, unknown>>();
  const unreadable: string[] = [];
  await api.runOperation(
    'Re-read users before undo',
    [...restorable],
    async (user) => {
      const fresh = await api.getUserRaw(user.userId);
      if (fresh) live.set(user.userId, fresh.profile as Record<string, unknown>);
      else unreadable.push(user.userId);
    },
    { plan: { endpoint: '/api/v1/users', method: 'GET' } },
  );

  if (unreadable.length > 0) {
    log.error('Undo refused: part of the cohort could not be re-read', {
      actionId: action.id,
      unreadableCount: unreadable.length,
    });
    return {
      kind: 'failed',
      error: `${unreadable.length} of ${restorable.length} users could not be read, so nothing was written back.`,
    };
  }

  // 2. Drift check — "is it still what we wrote?", never "does it still differ
  //    from before?", which would wave through an attribute a third party had
  //    already set back.
  const drifted = restorable.filter(
    (user) => toDisplay(live.get(user.userId)?.[metadata.attributeName]) !== afterDisplay,
  );

  if (drifted.length > 0) {
    // Count only: no id and no value reaches the log.
    log.info('Undo refused: the attribute changed on part of the cohort', {
      actionId: action.id,
      driftedCount: drifted.length,
    });
    return { kind: 'drifted', attributeNames: [metadata.attributeName] };
  }

  // 3. The restoring writes, one call per user, through the same tracked runner.
  const saved: BulkProfileChange[] = [];
  const unconfirmed: string[] = [];
  let rejected = 0;
  await api.runOperation(
    'Restore previous values',
    [...restorable],
    async (user) => {
      const result = await api.updateUserProfile(user.userId, {
        [metadata.attributeName]: user.beforeRaw,
      });
      if (result.kind === 'saved') {
        // This entry describes *this* write: what stood before it is the value
        // the original run set, which is what makes an undo itself undoable.
        saved.push({
          userId: user.userId,
          beforeRaw: live.get(user.userId)?.[metadata.attributeName],
          beforeDisplay: afterDisplay,
        });
        return;
      }
      if (result.kind === 'unknown') unconfirmed.push(user.userId);
      else rejected += 1;
    },
    { plan: { endpoint: '/api/v1/users', method: 'POST' } },
  );

  const landed = saved.length + unconfirmed.length;
  if (landed === 0) {
    log.error('Undo wrote nothing back', { actionId: action.id, rejected });
    return {
      kind: 'failed',
      error: `Okta rejected all ${rejected} restoring writes, so every user still holds the value the run set.`,
    };
  }

  // 4 then 5, and the order is load-bearing: both are read-modify-write cycles
  //    over the same `chrome.storage.local` key. Reversed, the log would save its
  //    stale copy of the history over the `'undone'` flag.
  const entry = await logBulkProfileUpdateAction(
    metadata.attributeName,
    metadata.attributeLabel,
    // No single value: this write gave each user their own prior value back, so
    // the entry states none and offers no undo of its own.
    undefined,
    saved,
    {
      undoOfActionId: action.id,
      unconfirmedUserIds: unconfirmed,
      status: unconfirmed.length > 0 || rejected > 0 ? 'partial' : 'completed',
    },
  );

  if (rejected > 0 || unconfirmed.length > 0) {
    log.error('Undo did not restore the whole cohort', {
      actionId: action.id,
      restored: saved.length,
      unconfirmed: unconfirmed.length,
      rejected,
    });
    const parts = [`Restored ${saved.length} of ${restorable.length} users`];
    if (rejected > 0) parts.push(`Okta rejected ${rejected}`);
    if (unconfirmed.length > 0) {
      parts.push(
        `${unconfirmed.length} could not be confirmed and may or may not have been put back`,
      );
    }
    return { kind: 'failed', error: `${parts.join('; ')}.` };
  }

  // `false` is not a failure: the 50-entry cap evicted the original between the
  // run and the undo. The restore still happened and still has its own entry.
  const marked = await markActionUndone(action.id, entry.id);

  log.info('Bulk undo completed', {
    actionId: action.id,
    undoneByActionId: entry.id,
    restored: saved.length,
    skipped,
    originalStillInHistory: marked,
  });

  return { kind: 'undone', restored: saved.length, skipped, unit: 'user', actionId: entry.id };
}

/** Why a rule-target undo was blocked on the fresh read, as a sentence for the UI. */
const RULE_UNDO_BLOCKED: Record<BlockReason, string> = {
  broken:
    'This rule is Broken. Okta won’t accept edits to its target groups until its condition is fixed in Okta.',
  zero: 'The edit recorded no previous target groups, so there is nothing to write back.',
  'over-limit': 'The previous target groups number more than Okta allows on one rule (100).',
  unchanged: 'The rule already has its previous target groups and name. Nothing was written.',
  'name-empty': 'The edit recorded no previous name, so nothing was written back.',
  'name-too-long': 'The previous name is longer than Okta allows (50 characters).',
  'name-taken': 'Another rule now has this rule’s previous name, so nothing was written back.',
  'expression-empty': 'The edit recorded no previous condition, so nothing was written back.',
  'expression-unparseable':
    'Unbound can’t parse the previous condition, so nothing was written back.',
};

/**
 * Why a rule condition undo was blocked on the fresh read. The target-edit
 * sentences, with the two that name only groups widened to the whole definition.
 */
const RULE_CONDITION_UNDO_BLOCKED: Record<BlockReason, string> = {
  ...RULE_UNDO_BLOCKED,
  broken:
    'This rule is Broken. Okta won’t accept edits to its definition until its condition is fixed in Okta.',
  unchanged:
    'The rule already has its previous name, target groups and condition. Nothing was written.',
};

/** Field labels a rule drift names, never values. */
const RULE_DRIFT_LABEL = {
  groups: 'Target groups',
  name: 'Rule name',
  condition: 'Condition',
} as const;

/**
 * Undo one recorded rule-target edit: run the same edit with the previous list,
 * expecting to find the rule exactly as the edit left it.
 *
 * @param api - The Okta client.
 * @param action - The entry being undone.
 * @param metadata - Its metadata, already narrowed.
 * @returns See {@link UndoOutcome}. Drift is the executor's `changed-since`.
 */
async function undoRuleTargetEdit(
  api: UndoApi,
  action: UndoAction,
  metadata: UpdateRuleTargetsMetadata,
): Promise<UndoOutcome> {
  const result = await executeRuleTargetWrite(api, {
    ruleId: metadata.ruleId,
    expectedGroupIds: metadata.after.groupIds,
    expectedName: metadata.after.name,
    nextGroupIds: metadata.before.groupIds,
    nextName: metadata.before.name,
    undoOfActionId: action.id,
  });

  switch (result.kind) {
    case 'unreadable':
      return {
        kind: 'failed',
        error: 'Could not read the rule, so its previous target groups were not written back.',
      };
    case 'changed-since': {
      const groupsMoved = result.added.length > 0 || result.removed.length > 0;
      return {
        kind: 'drifted',
        attributeNames: [
          ...(groupsMoved ? [RULE_DRIFT_LABEL.groups] : []),
          ...(result.nameChanged ? [RULE_DRIFT_LABEL.name] : []),
        ],
        rule: {
          now: result.current,
          added: result.added,
          removed: result.removed,
          nameChanged: result.nameChanged,
        },
      };
    }
    case 'blocked':
      return { kind: 'failed', error: RULE_UNDO_BLOCKED[result.reason] };
    case 'ran':
      break;
  }

  if (result.groups === 'unknown') {
    return {
      kind: 'failed',
      error:
        'The previous target groups were sent, but Okta did not confirm them. Reload the rule to check whether they applied.',
    };
  }
  if (result.groups === 'unchanged' || result.entry === null) {
    const miss = result.steps.find(
      (step) => step.status === 'rejected' || step.status === 'unknown',
    );
    // The status Okta rejected with, as a reason code; never `miss.error`, which can
    // carry Okta's `errorSummary`.
    const reason = rejectionReason(miss);
    if (miss?.step === 'pause') {
      return {
        kind: 'failed',
        error:
          miss.status === 'unknown'
            ? 'Okta did not confirm deactivating the rule, so its previous target groups were not sent. Reload the rule to check whether it is inactive.'
            : `Okta did not deactivate the rule, so its previous target groups were not written back.${reason}`,
      };
    }
    return {
      kind: 'failed',
      error: `Okta rejected the previous target groups; the rule keeps the groups the edit left.${reason}`,
    };
  }

  // The executor logged the undo entry first; marking comes second, and the
  // order is load-bearing (both rewrite the same storage key).
  const marked = await markActionUndone(action.id, result.entry.id);
  log.info('Rule target undo completed', {
    actionId: action.id,
    undoneByActionId: result.entry.id,
    ruleStatus: result.ruleStatus,
    originalStillInHistory: marked,
  });

  return {
    kind: 'undone',
    restored: result.after.groupIds.length,
    skipped: 0,
    unit: 'target group',
    actionId: result.entry.id,
    ...(result.ruleStatus === 'as-before' ? {} : { ruleStatus: result.ruleStatus }),
  };
}

/**
 * Undo one recorded rule condition edit: write the whole previous definition
 * forward, expecting to find the rule exactly as the edit left it: its groups,
 * its name, and its expression byte for byte.
 *
 * @param api - The Okta client.
 * @param action - The entry being undone.
 * @param metadata - Its metadata, already narrowed.
 * @returns See {@link UndoOutcome}. Drift is the executor's `changed-since`.
 */
async function undoRuleConditionEdit(
  api: UndoApi,
  action: UndoAction,
  metadata: UpdateRuleConditionMetadata,
): Promise<UndoOutcome> {
  const result = await executeRuleEdit(api, {
    ruleId: metadata.ruleId,
    expected: {
      groupIds: metadata.after.groupIds,
      name: metadata.after.name,
      expression: metadata.after.expression,
    },
    next: {
      groupIds: metadata.before.groupIds,
      name: metadata.before.name,
      expression: metadata.before.expression,
    },
    undoOfActionId: action.id,
  });

  switch (result.kind) {
    case 'unreadable':
      return {
        kind: 'failed',
        error: 'Could not read the rule, so its previous definition was not written back.',
      };
    case 'changed-since': {
      const groupsMoved = result.added.length > 0 || result.removed.length > 0;
      return {
        kind: 'drifted',
        attributeNames: [
          ...(groupsMoved ? [RULE_DRIFT_LABEL.groups] : []),
          ...(result.nameChanged ? [RULE_DRIFT_LABEL.name] : []),
          ...(result.expressionChanged ? [RULE_DRIFT_LABEL.condition] : []),
        ],
        rule: {
          now: { groupIds: result.current.groupIds, name: result.current.name },
          added: result.added,
          removed: result.removed,
          nameChanged: result.nameChanged,
          expressionChanged: result.expressionChanged,
        },
      };
    }
    case 'blocked':
      return { kind: 'failed', error: RULE_CONDITION_UNDO_BLOCKED[result.reason] };
    case 'ran':
      break;
  }

  if (result.definition === 'unknown') {
    return {
      kind: 'failed',
      error:
        'The previous definition was sent, but Okta did not confirm it. Reload the rule to check whether it applied.',
    };
  }
  if (result.definition === 'unchanged' || result.entry === null) {
    const miss = result.steps.find(
      (step) => step.status === 'rejected' || step.status === 'unknown',
    );
    // The status Okta rejected with, as a reason code; never `miss.error`, which can
    // carry Okta's `errorSummary`.
    const reason = rejectionReason(miss);
    if (miss?.step === 'pause') {
      return {
        kind: 'failed',
        error:
          miss.status === 'unknown'
            ? 'Okta did not confirm deactivating the rule, so its previous definition was not sent. Reload the rule to check whether it is inactive.'
            : `Okta did not deactivate the rule, so its previous definition was not written back.${reason}`,
      };
    }
    return {
      kind: 'failed',
      error: `Okta rejected the previous definition; the rule keeps the one the edit left.${reason}`,
    };
  }

  // The executor logged the undo entry first; marking comes second, and the
  // order is load-bearing (both rewrite the same storage key).
  const marked = await markActionUndone(action.id, result.entry.id);
  log.info('Rule condition undo completed', {
    actionId: action.id,
    undoneByActionId: result.entry.id,
    ruleStatus: result.ruleStatus,
    originalStillInHistory: marked,
  });

  return {
    kind: 'undone',
    restored: 1,
    skipped: 0,
    unit: 'rule definition',
    actionId: result.entry.id,
    ...(result.ruleStatus === 'as-before' ? {} : { ruleStatus: result.ruleStatus }),
  };
}

/**
 * Undo one recorded profile write, as a new, drift-checked forward write.
 *
 * @returns {@link UseUndoActionReturn}: the executor, the in-flight id, and the
 * pure eligibility test a row uses to decide whether to offer the action at all.
 *
 * @example
 * ```tsx
 * const { undo, undoingActionId, undoability } = useUndoAction({ targetTabId });
 *
 * if (undoability(action).undoable) {
 *   const outcome = await undo(action);
 *   if (outcome.kind === 'drifted') showDrift(outcome.attributeNames);
 * }
 * ```
 */
export function useUndoAction({ targetTabId }: UseUndoActionOptions): UseUndoActionReturn {
  const api = useOktaApi({ targetTabId: targetTabId ?? null });
  const [undoingActionId, setUndoingActionId] = useState<string | null>(null);

  const undoability = useCallback<UseUndoActionReturn['undoability']>((action) => {
    if (action.status !== 'completed') {
      return { undoable: false, code: NOT_UNDOABLE_STATUS[action.status] };
    }

    const metadata = action.metadata;
    if (metadata.type === 'BULK_UPDATE_USER_PROFILE') {
      // A bulk entry counts people where a single-user entry counts attributes:
      // one run, one attribute, a cohort of prior values.
      if (metadata.afterDisplay === undefined) {
        return { undoable: false, code: 'restore-has-no-undo' };
      }
      const restorable = restorableUsers(metadata).length;
      if (restorable === 0) return { undoable: false, code: 'nothing-captured-bulk' };
      return {
        undoable: true,
        restorable,
        total: metadata.users.length + metadata.unconfirmedUserIds.length,
      };
    }

    if (metadata.type === 'UPDATE_RULE_TARGETS') {
      // One rule, put back whole: its previous groups (and name) in one edit.
      return { undoable: true, restorable: 1, total: 1 };
    }

    if (metadata.type === 'UPDATE_RULE_CONDITION') {
      // One rule, put back whole: its previous name, groups and condition. An
      // entry with no previous expression has nothing a restore could write.
      if (metadata.before.expression.trim() === '') {
        return { undoable: false, code: 'no-previous-condition' };
      }
      return { undoable: true, restorable: 1, total: 1 };
    }

    if (metadata.type !== 'UPDATE_USER_PROFILE') {
      return { undoable: false, code: NOT_UNDOABLE_TYPE[metadata.type] };
    }

    const total = metadata.changes.length;
    const restorable = restorableChanges(metadata.changes).length;
    if (restorable === 0) {
      return { undoable: false, code: 'nothing-captured' };
    }

    return { undoable: true, restorable, total };
  }, []);

  const undo = useCallback<UseUndoActionReturn['undo']>(
    async (action) => {
      // Short-circuits before anything is requested from Okta: an entry the
      // history already shows as undone must not cost a rate-limit slot.
      if (action.status === 'undone') return { kind: 'already-undone' };

      const verdict = undoability(action);
      if (!verdict.undoable) return notUndoable(verdict.code);

      const metadata = action.metadata;
      if (metadata.type === 'BULK_UPDATE_USER_PROFILE') {
        setUndoingActionId(action.id);
        try {
          return await undoBulkProfileRun(api, action, metadata);
        } catch {
          // Identifier + outcome only: a transport error's message can carry the
          // request body, and this one's body is profile values.
          log.error('Bulk undo failed', { actionId: action.id });
          return { kind: 'failed', error: 'The previous values could not be written back.' };
        } finally {
          setUndoingActionId(null);
        }
      }

      if (metadata.type === 'UPDATE_RULE_TARGETS') {
        setUndoingActionId(action.id);
        try {
          return await undoRuleTargetEdit(api, action, metadata);
        } catch {
          log.error('Rule target undo failed', { actionId: action.id });
          return {
            kind: 'failed',
            error: 'The previous target groups could not be written back.',
          };
        } finally {
          setUndoingActionId(null);
        }
      }

      if (metadata.type === 'UPDATE_RULE_CONDITION') {
        setUndoingActionId(action.id);
        try {
          return await undoRuleConditionEdit(api, action, metadata);
        } catch {
          log.error('Rule condition undo failed', { actionId: action.id });
          return {
            kind: 'failed',
            error: 'The previous definition could not be written back.',
          };
        } finally {
          setUndoingActionId(null);
        }
      }

      // `undoability` already established this, but the narrowing does not travel
      // across the call — and the `Record` lookup keeps the exhaustiveness guarantee.
      if (metadata.type !== 'UPDATE_USER_PROFILE') {
        return notUndoable(NOT_UNDOABLE_TYPE[metadata.type]);
      }

      const restorable = restorableChanges(metadata.changes);
      const skipped = metadata.changes.length - restorable.length;

      setUndoingActionId(action.id);
      try {
        // 1. Re-read. Undo without a fresh read is a write against a profile we
        //    last saw at an unknown point in the past.
        const live = await api.getUserRaw(metadata.userId);
        if (!live) {
          return {
            kind: 'failed',
            error: 'Could not read the user, so the previous values were not written back.',
          };
        }

        // 2. Drift check — "is it still what we wrote?", not "does it still
        //    differ from before?". The second question would wave through an
        //    attribute a third party had already set back to the old value.
        const drifted = restorable
          .filter((change) => toDisplay(live.profile[change.name]) !== change.afterDisplay)
          .map((change) => change.name);

        if (drifted.length > 0) {
          // Count only: the names are for the dialog, never for the log.
          log.info('Undo refused: attributes changed since', {
            actionId: action.id,
            driftedCount: drifted.length,
          });
          return { kind: 'drifted', attributeNames: drifted };
        }

        // 3. The restoring write. Only the restorable keys — a partial restore
        //    beats stranding the attributes whose prior value we do hold.
        const patch: Record<string, unknown> = {};
        for (const change of restorable) patch[change.name] = change.beforeRaw;

        const result = await api.updateUserProfile(metadata.userId, patch);

        // The undo entry describes *this* write: what was there before it (the
        // value the original set) and what it put back. Capturing the live raw
        // value as `beforeRaw` is what makes an undo itself undoable.
        const undoChanges: AttributeChange[] = restorable.map((change) => ({
          name: change.name,
          label: change.label,
          beforeDisplay: change.afterDisplay,
          beforeRaw: live.profile[change.name] as unknown,
          afterDisplay: change.beforeDisplay,
        }));

        if (result.kind !== 'saved') {
          // `'unknown'` means the write may have applied, so it is recorded as
          // `'partial'` — but the original is not marked undone, because that
          // cannot be stated. `'failed'` is recorded nowhere: Okta answered and
          // nothing changed.
          if (result.kind === 'unknown') {
            await logProfileUpdateAction(
              metadata.userId,
              metadata.userLogin,
              metadata.userName,
              undoChanges,
              {
                undoOfActionId: action.id,
                originalAttributeCount: metadata.changes.length,
                status: 'partial',
              },
            );
          }
          log.error('Undo write did not succeed', { actionId: action.id, outcome: result.kind });
          return {
            kind: 'failed',
            // Never `result.error`, which can carry Okta's `errorSummary`.
            error:
              result.kind === 'failed'
                ? `Okta rejected the previous values. ${readFailureText(
                    result.status === undefined
                      ? { code: 'unreported' }
                      : readFailureOfStatus(result.status),
                  )}`
                : 'The previous values were sent, but Okta did not confirm them. Reload the user to check whether they applied.',
          };
        }

        // 4 then 5, and the order is load-bearing: both are read-modify-write
        // cycles over the same `chrome.storage.local` key. Reversed,
        // `logProfileUpdateAction` would save its stale copy of the history over
        // the `'undone'` flag `markActionUndone` had just set. A test pins this.
        const entry = await logProfileUpdateAction(
          metadata.userId,
          metadata.userLogin,
          metadata.userName,
          undoChanges,
          { undoOfActionId: action.id, originalAttributeCount: metadata.changes.length },
        );

        // `false` here is not a failure: the 50-entry cap evicted the original
        // between the write and the undo. The restore still happened and still
        // has its own entry; only the back-link had nowhere to land.
        const marked = await markActionUndone(action.id, entry.id);

        log.info('Undo completed', {
          actionId: action.id,
          undoneByActionId: entry.id,
          restored: restorable.length,
          skipped,
          originalStillInHistory: marked,
        });

        return {
          kind: 'undone',
          restored: restorable.length,
          skipped,
          unit: 'attribute',
          actionId: entry.id,
        };
      } catch {
        // Identifier + outcome only: a transport error's message can carry the
        // request body, and this one's body is profile values.
        log.error('Undo failed', { actionId: action.id });
        return { kind: 'failed', error: 'The previous values could not be written back.' };
      } finally {
        setUndoingActionId(null);
      }
    },
    [api, undoability],
  );

  return { undo, undoingActionId, undoability };
}
