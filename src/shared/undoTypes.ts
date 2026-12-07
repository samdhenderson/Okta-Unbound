/**
 * @module shared/undoTypes
 * @description The types of the undo and audit action history: the recorded
 * {@link ActionType}s, the {@link UndoActionMetadata} union keyed on `type`, and the
 * {@link UndoHistory} container. `shared/undoManager` consumes them.
 *
 * @remarks
 * - Every stored entry passes {@link parseUndoAction} on read-back. `chrome.storage.local` is
 *   plaintext, long-lived and editable from devtools, and an entry can predate the current
 *   shape, so the metadata an undo writes back to Okta is validated rather than cast.
 * - The zod schemas are checked against the unions at compile time, so adding a type here
 *   without a schema is a type error.
 * - Storage is plaintext, so password entries never carry a value and bulk profile entries
 *   keep no login or display name.
 *
 * @see docs/security.md
 */

import { z } from 'zod';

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
  /**
   * The run this entry belongs to: one verb pressed once, writing to several
   * groups, shares one `runId` across the entries it records. Absent on an entry
   * that is a run of its own: every entry written before runs existed, and every
   * single write. An absent id is read as "this entry is its own run", never
   * migrated. The history cap counts runs, not entries (`shared/undoManager`).
   *
   * Only the membership types carry one ({@link RUN_GROUPABLE_TYPES}); a writer
   * passing it for another type has it dropped, which keeps the profile-value
   * capture bounded by the run cap exactly as it was by the entry cap.
   */
  runId?: string;
  /**
   * What the run this entry belongs to did, kept for History to reopen. Set on the
   * run's newest entry only.
   * **Ids and typed reason codes only**: no names, no emails, no Okta text, so
   * a kept outcome holds nothing a History entry does not already hold. Bounded
   * by {@link MAX_KEPT_MISSES}, and evicted with its run by the run cap.
   */
  outcome?: KeptOutcome;
}

/**
 * Why an item a run set out to change was not changed: the stored half of the
 * run surface's `MissReason` (`selection/verbs/types`), which is this type.
 */
export const MISS_REASONS = [
  'forbidden',
  'not-found',
  'session-expired',
  'rate-limited',
  'okta-error',
  'no-answer',
  'signed-out',
  'stopped',
  'halted',
] as const;

/** One of {@link MISS_REASONS}. */
export type MissReasonCode = (typeof MISS_REASONS)[number];

/** The most misses one kept outcome holds; the rest are counted in `notKept`. */
export const MAX_KEPT_MISSES = 100;

/** One item a kept run did not change: two ids and a code. */
export interface KeptMiss {
  /** The entity that was to change: a user id. */
  subject: string;
  /** Where (a group id) when the item was a pair. */
  target?: string;
  /** Why it did not change. */
  reason: MissReasonCode;
}

/** A finished run's outcome as History keeps it. See {@link UndoAction.outcome}. */
export interface KeptOutcome {
  /** How the run ended. */
  status: 'done' | 'partly-done' | 'failed';
  /** Items the run set out to change. */
  total: number;
  /** Items Okta confirmed. */
  done: number;
  /** Items not changed, at most {@link MAX_KEPT_MISSES}, in run order. */
  misses: KeptMiss[];
  /** Misses beyond the cap: counted, not kept. */
  notKept: number;
}

/**
 * The action types whose entries may share a {@link UndoAction.runId}: the
 * membership writes, which are small (ids and names) and which a multi-group verb
 * writes one entry per group for. Profile, password and rule entries are each
 * their own run.
 */
export const RUN_GROUPABLE_TYPES: ReadonlySet<ActionType> = new Set<ActionType>([
  'REMOVE_USER_FROM_GROUP',
  'ADD_USER_TO_GROUP',
  'BULK_REMOVE_USERS_FROM_GROUP',
  'BULK_ADD_USERS_TO_GROUP',
]);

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

/**
 * Minimal per-user record captured for bulk operations. The id is kept for every
 * user; the display name only for the first `MAX_CAPTURED_COHORT`
 * (`shared/undoManager`) of an entry, so a large run does not put a roster of
 * names on disk. No email is kept: nothing reads one.
 */
export interface BulkUserInfo {
  userId: string;
  userName?: string;
}

/** Metadata for a bulk user-removal action. */
export interface BulkRemoveUsersMetadata {
  type: 'BULK_REMOVE_USERS_FROM_GROUP';
  users: BulkUserInfo[];
  groupId: string;
  groupName: string;
  /**
   * What drove the removal, used to phrase the action description. The first four
   * assert a status filter drove it; `'selection'` means the reader ticked the
   * users by hand and ran the selection verb, so no status filter is implied.
   */
  operationType: 'deprovisioned' | 'inactive' | 'custom_status' | 'multi_status' | 'selection';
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
 * A consolidation recorded by the create-and-retire flow: a new rule carrying the
 * union of target groups was created, then the sources deleted. Kept so stored
 * history stays readable; nothing writes this shape any more.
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
 * Metadata for `CONSOLIDATE_RULE`: an in-place merge, or a legacy create-and-retire
 * record. Tell them apart with {@link isMergeRulesMetadata}.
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

/** A rule's target groups and name at one moment: one side of an edit. */
export interface RuleTargetsState {
  /** The rule's target group ids. */
  groupIds: string[];
  /** The rule's name. */
  name: string;
}

/**
 * Metadata for an in-place edit of a rule's target groups (and, for a merge's
 * kept rule, its name). Ids and names only: no expression, no member.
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
 * A rule's whole editable definition at one moment, one side of a condition
 * edit: its name, target groups, and match expression.
 */
export interface RuleDefinitionState extends RuleTargetsState {
  /**
   * The rule's match expression, verbatim as Okta returned it. Tenant
   * configuration that can embed attribute values and group ids: render it
   * escaped, never log it.
   */
  expression: string;
}

/**
 * Metadata for an edit of a rule's condition: its match expression, and with
 * it optionally its name and target groups.
 *
 * Both sides are recorded whole, like {@link UpdateRuleTargetsMetadata}: `after`
 * is what a drift check compares the live rule against, `before` is what a
 * restore writes back. The expression is kept as full text, as
 * {@link RetiredRuleSnapshot.expression} keeps it.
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
 * - `too-large`: the previous value exceeded `MAX_CAPTURED_VALUE_CHARS`
 *   (`shared/undoManager`).
 * - `too-many`: the edit changed more than `MAX_CAPTURED_ATTRIBUTES`
 *   (`shared/undoManager`) attributes, and this one fell outside the cap.
 * - `new-too-large`: the value the write set exceeded `MAX_CAPTURED_VALUE_CHARS`,
 *   so neither value is kept and no drift check could be made.
 */
export type CaptureOmission = 'too-large' | 'too-many' | 'new-too-large';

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
   * `omitted` is set, never an empty string, which would be indistinguishable
   * from a genuinely empty prior value.
   */
  beforeDisplay?: string;
  /** The untouched prior value, for the restoring write. Absent when `omitted` is set. */
  beforeRaw?: unknown;
  /**
   * The value after the write, stringified. This is what a drift check compares
   * against. Absent only when `omitted` is `new-too-large`.
   */
  afterDisplay?: string;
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
 * - `'email-reset'`: Okta mailed the user a recovery link.
 * - `'set'`: an admin set a value directly; it is in force now.
 * - `'set-and-expire'`: set, then expired, so the value is a one-time handoff.
 * - `'temp'`: Okta generated a temporary value and expired the password.
 */
export type PasswordChangeMode = 'email-reset' | 'set' | 'set-and-expire' | 'temp';

/**
 * Metadata for a password change.
 *
 * **It carries no prior state, and cannot.** Okta never returns a password, so
 * unlike {@link UpdateUserProfileMetadata} there is nothing to capture and
 * nothing to restore. This entry records that the change happened, who it
 * happened to, and which operation was used.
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
   * the password was set but the forced change was not applied: two different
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
 * Narrower than {@link CapturedAttribute}. A bulk run sets **one**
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
   * set, never an empty string, which would be indistinguishable from a genuinely
   * empty prior value.
   */
  beforeRaw?: unknown;
  /** `false` when prior state was not captured faithfully; no restore is offered for this user. */
  restorable: boolean;
  /** Why prior state was not captured. Present iff `restorable` is `false`. */
  omitted?: CaptureOmission;
}

/**
 * Metadata for one **run** of the bulk profile-set verb: one entry per run, not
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
 * {@link unconfirmedUserIds} and no restore is offered for it, because undoing a write
 * that never landed would change a value nobody chose to change.
 */
export interface BulkUpdateUserProfileMetadata {
  type: 'BULK_UPDATE_USER_PROFILE';
  /** The attribute's bare Okta name, which the restoring write patches. */
  attributeName: string;
  /** Its human label at run time, for the history row. */
  attributeLabel: string;
  /**
   * The value the run set, stringified. This is what a drift check compares
   * against.
   *
   * **Absent on an undo entry.** A restoring run puts each user's own prior
   * value back, so there is no single value it set. With nothing for a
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
  /** How many **runs** the history keeps (an entry without a `runId` is one run). */
  maxSize: number;
}

const retiredRuleSnapshotSchema = z.object({
  id: z.string(),
  name: z.string(),
  expression: z.string(),
  groupIds: z.array(z.string()),
});

const ruleTargetsStateSchema = z.object({ groupIds: z.array(z.string()), name: z.string() });

const ruleDefinitionStateSchema = ruleTargetsStateSchema.extend({ expression: z.string() });

const captureOmissionSchema = z.enum(['too-large', 'too-many', 'new-too-large']);

const passwordChangeModeSchema = z.enum(['email-reset', 'set', 'set-and-expire', 'temp']);

const capturedAttributeSchema = z.object({
  name: z.string(),
  label: z.string(),
  beforeDisplay: z.string().optional(),
  beforeRaw: z.unknown().optional(),
  afterDisplay: z.string().optional(),
  restorable: z.boolean(),
  omitted: captureOmissionSchema.optional(),
});

const bulkProfileUserCaptureSchema = z.object({
  userId: z.string(),
  beforeRaw: z.unknown().optional(),
  restorable: z.boolean(),
  omitted: captureOmissionSchema.optional(),
});

// Strips the `userEmail` an older version stored: the next write drops it from disk.
const bulkUserInfoSchema = z.object({
  userId: z.string(),
  userName: z.string().optional(),
});

const singleUserMembership = {
  userId: z.string(),
  userEmail: z.string(),
  userName: z.string(),
  groupId: z.string(),
  groupName: z.string(),
};

/**
 * One metadata schema per {@link ActionType}. Typed as a mapped record so a new
 * member of the union without a schema, or a schema that parses to a shape the
 * union does not allow, fails `tsc`. Fields the types make optional stay
 * optional, so entries written before they existed still load.
 */
const metadataSchemas: {
  [K in ActionType]: z.ZodType<Extract<UndoActionMetadata, { type: K }>, z.ZodTypeDef, unknown>;
} = {
  REMOVE_USER_FROM_GROUP: z.object({
    type: z.literal('REMOVE_USER_FROM_GROUP'),
    ...singleUserMembership,
  }),
  ADD_USER_TO_GROUP: z.object({ type: z.literal('ADD_USER_TO_GROUP'), ...singleUserMembership }),
  BULK_REMOVE_USERS_FROM_GROUP: z.object({
    type: z.literal('BULK_REMOVE_USERS_FROM_GROUP'),
    users: z.array(bulkUserInfoSchema),
    groupId: z.string(),
    groupName: z.string(),
    operationType: z.enum([
      'deprovisioned',
      'inactive',
      'custom_status',
      'multi_status',
      'selection',
    ]),
    targetStatus: z.string().optional(),
  }),
  BULK_ADD_USERS_TO_GROUP: z.object({
    type: z.literal('BULK_ADD_USERS_TO_GROUP'),
    users: z.array(bulkUserInfoSchema),
    groupId: z.string(),
    groupName: z.string(),
  }),
  ACTIVATE_RULE: z.object({
    type: z.literal('ACTIVATE_RULE'),
    ruleId: z.string(),
    ruleName: z.string(),
  }),
  DEACTIVATE_RULE: z.object({
    type: z.literal('DEACTIVATE_RULE'),
    ruleId: z.string(),
    ruleName: z.string(),
  }),
  CONSOLIDATE_RULE: z.union([
    z.object({
      type: z.literal('CONSOLIDATE_RULE'),
      keptRuleId: z.string(),
      before: ruleTargetsStateSchema,
      after: ruleTargetsStateSchema,
      retiredRules: z.array(retiredRuleSnapshotSchema),
      unretiredRules: z.array(z.object({ id: z.string(), name: z.string() })).optional(),
    }),
    z.object({
      type: z.literal('CONSOLIDATE_RULE'),
      createdRuleId: z.string(),
      createdRuleName: z.string(),
      createdGroupIds: z.array(z.string()),
      retiredRules: z.array(retiredRuleSnapshotSchema),
    }),
  ]),
  UPDATE_RULE_TARGETS: z.object({
    type: z.literal('UPDATE_RULE_TARGETS'),
    ruleId: z.string(),
    before: ruleTargetsStateSchema,
    after: ruleTargetsStateSchema,
    undoOfActionId: z.string().optional(),
  }),
  UPDATE_RULE_CONDITION: z.object({
    type: z.literal('UPDATE_RULE_CONDITION'),
    ruleId: z.string(),
    ruleName: z.string(),
    before: ruleDefinitionStateSchema,
    after: ruleDefinitionStateSchema,
    undoOfActionId: z.string().optional(),
  }),
  UPDATE_USER_PROFILE: z.object({
    type: z.literal('UPDATE_USER_PROFILE'),
    userId: z.string(),
    userLogin: z.string(),
    userName: z.string(),
    changes: z.array(capturedAttributeSchema),
    undoOfActionId: z.string().optional(),
  }),
  BULK_UPDATE_USER_PROFILE: z.object({
    type: z.literal('BULK_UPDATE_USER_PROFILE'),
    attributeName: z.string(),
    attributeLabel: z.string(),
    afterDisplay: z.string().optional(),
    users: z.array(bulkProfileUserCaptureSchema),
    unconfirmedUserIds: z.array(z.string()),
    undoOfActionId: z.string().optional(),
  }),
  CHANGE_USER_PASSWORD: z.object({
    type: z.literal('CHANGE_USER_PASSWORD'),
    userId: z.string(),
    userLogin: z.string(),
    userName: z.string(),
    mode: passwordChangeModeSchema,
    expired: z.boolean().optional(),
  }),
};

/**
 * An Okta id as a kept outcome may hold it. Letters, digits, `_` and `-` only,
 * which also keeps a name or an email (with its spaces, `@` and `.`) out.
 */
const keptIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

/** A {@link KeptOutcome}, validated on write and on read. */
export const keptOutcomeSchema: z.ZodType<KeptOutcome> = z
  .object({
    status: z.enum(['done', 'partly-done', 'failed']),
    total: z.number().int().min(0),
    done: z.number().int().min(0),
    misses: z
      .array(
        z
          .object({
            subject: keptIdSchema,
            target: keptIdSchema.optional(),
            reason: z.enum(MISS_REASONS),
          })
          .strict(),
      )
      .max(MAX_KEPT_MISSES),
    notKept: z.number().int().min(0),
  })
  .strict();

/** An entry's envelope, validated before its `metadata` is looked at. */
const undoActionEnvelopeSchema = z.object({
  id: z.string(),
  type: z.enum(Object.keys(metadataSchemas) as [ActionType, ...ActionType[]]),
  timestamp: z.number().finite(),
  description: z.string(),
  metadata: z.unknown(),
  status: z.enum(['completed', 'undone', 'failed', 'partial']),
  undoneByActionId: z.string().optional(),
  // Opaque, minted by `newRunId`; bounded so a hand-edited entry cannot carry a
  // payload in it. An entry without one is its own run.
  runId: z.string().min(1).max(64).optional(),
  // A kept outcome that fails its schema is dropped on its own; the entry it
  // rides on still reads.
  outcome: keptOutcomeSchema.optional().catch(undefined),
});

/**
 * Validate one raw entry read back from storage.
 *
 * The envelope is checked first, then `metadata` against the schema selected by
 * the entry's `type`. Because every metadata schema pins its own `type` literal,
 * an entry whose envelope and metadata disagree fails too.
 *
 * @param raw - One element of the stored `actions` array.
 * @returns The entry as an {@link UndoAction}, or `null` when it does not match
 * its type's shape. Never throws, and never reports which field failed: values
 * here are tenant PII.
 */
export function parseUndoAction(raw: unknown): UndoAction | null {
  const envelope = undoActionEnvelopeSchema.safeParse(raw);
  if (!envelope.success) return null;

  const metadata = metadataSchemas[envelope.data.type].safeParse(envelope.data.metadata);
  if (!metadata.success) return null;

  return { ...envelope.data, metadata: metadata.data };
}
