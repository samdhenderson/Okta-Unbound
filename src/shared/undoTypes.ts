/**
 * @module shared/undoTypes
 * @description Type definitions for the undo/audit action history.
 *
 * Declares the recorded {@link ActionType}s, the discriminated
 * {@link UndoActionMetadata} union (keyed on `type`) carrying per-action detail,
 * and the {@link UndoHistory} container. Consumed by
 * `shared/undoManager`.
 */

/** The set of mutating operations tracked in the action history. */
export type ActionType =
  | 'REMOVE_USER_FROM_GROUP'
  | 'ADD_USER_TO_GROUP'
  | 'BULK_REMOVE_USERS_FROM_GROUP'
  | 'BULK_ADD_USERS_TO_GROUP'
  | 'ACTIVATE_RULE'
  | 'DEACTIVATE_RULE'
  | 'CONSOLIDATE_RULE'
  | 'UPDATE_RULE_TARGETS'
  | 'UPDATE_RULE_CONDITION'
  | 'UPDATE_USER_PROFILE'
  | 'BULK_UPDATE_USER_PROFILE'
  | 'CHANGE_USER_PASSWORD';

/** A single recorded action in the history. */
export interface UndoAction {
  /** Unique action id. */
  id: string;
  /** Discriminator matching `UndoActionMetadata.type`. */
  type: ActionType;
  /** Epoch millis when the action was recorded. */
  timestamp: number;
  /** Human-readable summary for the history UI. */
  description: string;
  /** Typed, action-specific payload. */
  metadata: UndoActionMetadata;
  /** Lifecycle outcome of the action. */
  status: 'completed' | 'undone' | 'failed' | 'partial';
  /**
   * The entry recording the write that undid this one. Set together with
   * `status: 'undone'`. The pairing is stored in both directions (see
   * `metadata.undoOfActionId`) because either side can be evicted independently
   * by the history cap.
   */
  undoneByActionId?: string;
}

/** Discriminated union of per-action metadata, keyed on `type`. */
export type UndoActionMetadata =
  | RemoveUserMetadata
  | AddUserMetadata
  | BulkRemoveUsersMetadata
  | BulkAddUsersMetadata
  | ActivateRuleMetadata
  | DeactivateRuleMetadata
  | ConsolidateRuleMetadata
  | UpdateRuleTargetsMetadata
  | UpdateRuleConditionMetadata
  | UpdateUserProfileMetadata
  | BulkUpdateUserProfileMetadata
  | ChangeUserPasswordMetadata;

/** Metadata for removing a single user from a group. */
export interface RemoveUserMetadata {
  type: 'REMOVE_USER_FROM_GROUP';
  userId: string;
  userEmail: string;
  userName: string;
  groupId: string;
  groupName: string;
}

/** Metadata for adding a single user to a group. */
export interface AddUserMetadata {
  type: 'ADD_USER_TO_GROUP';
  userId: string;
  userEmail: string;
  userName: string;
  groupId: string;
  groupName: string;
}

/** Minimal per-user record captured for bulk operations. */
export interface BulkUserInfo {
  userId: string;
  userEmail: string;
  userName: string;
}

/** Metadata for a bulk user-removal action. */
export interface BulkRemoveUsersMetadata {
  type: 'BULK_REMOVE_USERS_FROM_GROUP';
  users: BulkUserInfo[];
  groupId: string;
  groupName: string;
  /** What drove the removal, used to phrase the action description. */
  operationType: 'deprovisioned' | 'inactive' | 'custom_status' | 'multi_status';
  /** Status filter used, for custom/multi-status removals. */
  targetStatus?: string;
}

/** Metadata for a bulk user-add action. */
export interface BulkAddUsersMetadata {
  type: 'BULK_ADD_USERS_TO_GROUP';
  users: BulkUserInfo[];
  groupId: string;
  groupName: string;
}

/** Metadata for activating a group rule. */
export interface ActivateRuleMetadata {
  type: 'ACTIVATE_RULE';
  ruleId: string;
  ruleName: string;
}

/** Metadata for deactivating a group rule. */
export interface DeactivateRuleMetadata {
  type: 'DEACTIVATE_RULE';
  ruleId: string;
  ruleName: string;
}

/** A retired rule's definition, captured so the record says what was retired. */
export interface RetiredRuleSnapshot {
  id: string;
  name: string;
  /** The match expression, for recreating the rule if needed. */
  expression: string;
  /** The rule's target group ids at retirement. */
  groupIds: string[];
}

/**
 * A consolidation recorded by the retired create-and-retire flow: a new rule
 * carrying the union of target groups was created, then the sources deleted.
 * Kept so history written before the in-place merge stays readable; nothing
 * writes this shape any more.
 */
export interface LegacyConsolidateRuleMetadata {
  type: 'CONSOLIDATE_RULE';
  /** Id of the newly created consolidated rule. */
  createdRuleId: string;
  /** Name of the newly created consolidated rule. */
  createdRuleName: string;
  /** Target group ids of the consolidated rule. */
  createdGroupIds: string[];
  /** The source rules that were deleted, with enough to recreate them. */
  retiredRules: RetiredRuleSnapshot[];
}

/**
 * A merge of duplicate rules: one rule was **kept** and given the set's target
 * groups (and, optionally, a new name) in place, and the others were retired.
 *
 * Ids and names only. `before`/`after` carry the kept rule's old and new name,
 * so a rename is on the record.
 */
export interface MergeRulesMetadata {
  type: 'CONSOLIDATE_RULE';
  /** The rule that was kept. */
  keptRuleId: string;
  /** The kept rule as the merge found it. */
  before: RuleTargetsState;
  /** The kept rule as the merge left it. */
  after: RuleTargetsState;
  /** The rules Okta confirmed retired. */
  retiredRules: RetiredRuleSnapshot[];
  /**
   * Rules the merge set out to retire whose retirement Okta refused or did not
   * confirm. Absent when there were none.
   */
  unretiredRules?: { id: string; name: string }[];
}

/**
 * Metadata for `CONSOLIDATE_RULE`: an in-place merge, or a record left by the
 * retired create-and-retire flow. Tell them apart with {@link isMergeRulesMetadata}.
 */
export type ConsolidateRuleMetadata = LegacyConsolidateRuleMetadata | MergeRulesMetadata;

/**
 * Whether a consolidation record is an in-place merge rather than a legacy one.
 *
 * @param metadata - A `CONSOLIDATE_RULE` record.
 */
export function isMergeRulesMetadata(
  metadata: ConsolidateRuleMetadata,
): metadata is MergeRulesMetadata {
  return 'keptRuleId' in metadata;
}

/** A rule's target groups and name at one moment — one side of an edit. */
export interface RuleTargetsState {
  /** The rule's target group ids. */
  groupIds: string[];
  /** The rule's name. */
  name: string;
}

/**
 * Metadata for an in-place edit of a rule's target groups (and, for a merge's
 * kept rule, its name). Ids and names only — no expression, no member.
 *
 * Both sides are recorded because the undo needs both: `after` is what the
 * drift check compares the live rule against, `before` is what it writes back.
 */
export interface UpdateRuleTargetsMetadata {
  type: 'UPDATE_RULE_TARGETS';
  ruleId: string;
  /** The rule as the edit found it. */
  before: RuleTargetsState;
  /** The rule as the edit left it. */
  after: RuleTargetsState;
  /**
   * Set when this entry *is* an undo of an earlier one, naming that entry. Undo
   * is a forward write, so it gets its own entry rather than erasing the
   * original.
   */
  undoOfActionId?: string;
}

/**
 * A rule's whole editable definition at one moment — one side of a condition
 * edit: its name, target groups, and match expression.
 */
export interface RuleDefinitionState extends RuleTargetsState {
  /**
   * The rule's match expression, verbatim as Okta returned it. Tenant
   * configuration that can embed attribute values and group ids: rendered
   * escaped, never logged.
   */
  expression: string;
}

/**
 * Metadata for an edit of a rule's condition — its match expression, and with
 * it optionally its name and target groups.
 *
 * Both sides are recorded whole, like {@link UpdateRuleTargetsMetadata}: `after`
 * is what a drift check compares the live rule against, `before` is what a
 * restore writes back. The expression is kept the way
 * {@link RetiredRuleSnapshot.expression} keeps it — the full text, so the record
 * says what the rule matched rather than only that it changed.
 */
export interface UpdateRuleConditionMetadata {
  type: 'UPDATE_RULE_CONDITION';
  ruleId: string;
  /** The rule's name when the edit was recorded, so the entry names a rule. */
  ruleName: string;
  /** The rule as the edit found it. */
  before: RuleDefinitionState;
  /** The rule as the edit left it. */
  after: RuleDefinitionState;
  /**
   * Set when this entry *is* an undo of an earlier one, naming that entry. Undo
   * is a forward write, so it gets its own entry rather than erasing the
   * original.
   */
  undoOfActionId?: string;
}

/**
 * Why a captured attribute cannot be restored.
 *
 * - `too-large` — the previous value exceeded {@link MAX_CAPTURED_VALUE_CHARS}.
 * - `too-many` — the edit changed more than {@link MAX_CAPTURED_ATTRIBUTES}
 *   attributes, and this one fell outside the cap.
 */
export type CaptureOmission = 'too-large' | 'too-many';

/**
 * One attribute changed by a profile write, with enough prior state to put it
 * back.
 *
 * Values here are tenant PII in plaintext `chrome.storage.local`: the capture is
 * bounded on both axes, an over-cap value is dropped entirely rather than
 * truncated (`omitted` then marks the change unrestorable), and these fields are
 * never logged.
 */
export interface CapturedAttribute {
  /** The attribute's bare Okta name. */
  name: string;
  /** Its human label at capture time. */
  label: string;
  /**
   * The value before the write, stringified by `toDisplay`. Absent whenever
   * `omitted` is set — not an empty string, which would be indistinguishable
   * from a genuinely empty prior value.
   */
  beforeDisplay?: string;
  /** The untouched prior value, for the restoring write. Absent when `omitted` is set. */
  beforeRaw?: unknown;
  /** The value after the write, stringified. This is what a drift check compares against. */
  afterDisplay: string;
  /** `false` when prior state was not captured faithfully; the row says so and offers no restore. */
  restorable: boolean;
  /** Why prior state was not captured. Present iff `restorable` is `false`. */
  omitted?: CaptureOmission;
}

/**
 * Which of the four password operations a {@link ChangeUserPasswordMetadata}
 * entry records.
 *
 * A code, never a sentence: the history row's prose is written in the component
 * and can be reworded without moving anything that branches
 * (`docs/claims.md` § Evidence is structural).
 *
 * - `'email-reset'`    — Okta mailed the user a recovery link.
 * - `'set'`            — an admin set a value directly; it is in force now.
 * - `'set-and-expire'` — set, then expired, so the value is a one-time handoff.
 * - `'temp'`           — Okta generated a temporary value and expired the password.
 */
export type PasswordChangeMode = 'email-reset' | 'set' | 'set-and-expire' | 'temp';

/**
 * Metadata for a password change.
 *
 * **It carries no prior state, and cannot.** Okta never returns a password, so
 * unlike {@link UpdateUserProfileMetadata} there is nothing to capture and
 * nothing to restore — this entry records that the change happened, who it
 * happened to, and which operation was used. See
 * `docs/adr/0009-a-write-with-no-prior-state.md`.
 *
 * **It never carries a value.** Not the password typed, not the temporary one
 * Okta generated, not a length or a prefix of either. `chrome.storage.local` is
 * plaintext (`docs/security.md`).
 */
export interface ChangeUserPasswordMetadata {
  type: 'CHANGE_USER_PASSWORD';
  userId: string;
  /** The user's login at write time, so the history row names a person. */
  userLogin: string;
  /** The user's display name at write time. */
  userName: string;
  /** Which operation ran. */
  mode: PasswordChangeMode;
  /**
   * For `'set-and-expire'`, whether the expiry leg also landed. `false` means
   * the password was set but the forced change was not applied — two different
   * end states that a single "done" would collapse.
   */
  expired?: boolean;
}

/**
 * Metadata for a user profile write, carrying prior state so undo can restore
 * rather than merely record.
 */
export interface UpdateUserProfileMetadata {
  type: 'UPDATE_USER_PROFILE';
  userId: string;
  /** The user's login at write time, so the history row names a person. */
  userLogin: string;
  /** The user's display name at write time. */
  userName: string;
  /** Every attribute the write touched, in the order the modal listed them. */
  changes: CapturedAttribute[];
  /**
   * Set when this entry *is* an undo of an earlier one, naming that entry. Undo
   * is a forward write, so it gets its own entry rather than erasing the
   * original.
   */
  undoOfActionId?: string;
}

/**
 * One user's share of a bulk profile write: the identifier and the prior value,
 * and nothing else.
 *
 * Deliberately narrower than {@link CapturedAttribute}. A bulk run sets **one**
 * attribute, so the attribute's name, label and new value are facts about the
 * run and live once on {@link BulkUpdateUserProfileMetadata} rather than once per
 * user. Neither the login nor the display name is kept: the cohort can reach a
 * hundred people, `chrome.storage.local` is plaintext, and an id plus a prior
 * value is everything the restoring write needs (`docs/security.md`).
 *
 * The prior value is stored **once**, as `beforeRaw`. Its display form is
 * `toDisplay(beforeRaw)`, derived rather than duplicated, which halves what a
 * hundred-user entry costs at rest.
 */
export interface BulkProfileUserCapture {
  /** The user's Okta id. */
  userId: string;
  /**
   * The value the attribute held before the run. Absent whenever `omitted` is
   * set — not an empty string, which would be indistinguishable from a genuinely
   * empty prior value.
   */
  beforeRaw?: unknown;
  /** `false` when prior state was not captured faithfully; no restore is offered for this user. */
  restorable: boolean;
  /** Why prior state was not captured. Present iff `restorable` is `false`. */
  omitted?: CaptureOmission;
}

/**
 * Metadata for one **run** of the bulk profile-set verb — one entry per run, not
 * one per user.
 *
 * A run sets a single attribute to a single value across a cohort, so the entry
 * states that once and carries the per-user prior values beside it. The cohort is
 * bounded by `MAX_CAPTURED_COHORT` (`shared/undoManager`): a run over more than
 * that refuses before writing anything, rather than proceeding un-undoably while
 * the history row claims otherwise.
 *
 * `users` holds only the writes Okta **confirmed**. A write whose outcome came
 * back `'unknown'` may or may not have applied, so its user is named in
 * {@link unconfirmedUserIds} and no restore is offered for it — undoing a write
 * that never landed would change a value nobody chose to change.
 */
export interface BulkUpdateUserProfileMetadata {
  type: 'BULK_UPDATE_USER_PROFILE';
  /** The attribute's bare Okta name — what the restoring write patches. */
  attributeName: string;
  /** Its human label at run time, for the history row. */
  attributeLabel: string;
  /**
   * The value the run set, stringified. This is what a drift check compares
   * against.
   *
   * **Absent on an undo entry.** A restoring run puts each user's own prior
   * value back, so there is no single value it set — and with nothing for a
   * drift check to compare against, such an entry records what happened and
   * offers no undo of its own.
   */
  afterDisplay?: string;
  /** One entry per user whose write Okta confirmed, in run order. */
  users: BulkProfileUserCapture[];
  /**
   * Ids of the users whose write came back `'unknown'`. Recorded so the run is
   * auditable in full; never restored, because whether the write applied is not
   * a thing this app knows.
   */
  unconfirmedUserIds: string[];
  /**
   * Set when this entry *is* an undo of an earlier one, naming that entry. Undo
   * is a forward write, so it gets its own entry rather than erasing the
   * original.
   */
  undoOfActionId?: string;
}

/** The persisted history container: recent actions plus its size cap. */
export interface UndoHistory {
  actions: UndoAction[];
  maxSize: number;
}
