/**
 * @module shared/types
 * @description Central shared TypeScript types for the Unbound for Okta extension.
 *
 * Covers Okta domain shapes (users, groups, rules, apps, MFA factors), the
 * side-panel↔background↔content message envelopes ({@link MessageRequest} /
 * {@link MessageResponse}), audit-trail records, and various UI view models.
 * These are hand-written interfaces; boundary validation lives in
 * `schemas/okta`, and undo/audit action types in
 * `shared/undoTypes`.
 *
 * @remarks `OktaUser.profile` and some responses use `any` for Okta's
 * org-extensible attributes; new code should prefer the zod-inferred types.
 */

import type { SchedulerState, SchedulerMetrics } from './scheduler/types';
import type { PlanEstimate, PlanLegInput } from './scheduler/plan';

/** An Okta user as returned by the Users API, with a partly-typed profile. */
export interface OktaUser {
  id: string;
  status: UserStatus;
  created?: string;
  activated?: string;
  statusChanged?: string;
  lastLogin?: string | null;
  lastUpdated?: string;
  passwordChanged?: string | null;
  managedBy?: {
    rules?: Array<{
      id: string;
      name: string;
    }>;
  };
  /**
   * How the *account* is mastered, as opposed to how one attribute is.
   * `provider.type` is `'OKTA'` when Okta owns the credential, or
   * `'ACTIVE_DIRECTORY'`/`'IMPORT'`/`'FEDERATION'` otherwise — the signal that
   * decides whether `login` may be edited. Narrow on purpose: the zod schema
   * strips `credentials.password`/`recovery_question` at the boundary.
   */
  credentials?: {
    provider?: {
      type?: string;
      name?: string;
    };
  };
  profile: {
    login: string;
    email: string;
    firstName: string;
    lastName: string;
    secondEmail?: string;
    mobilePhone?: string;
    primaryPhone?: string;
    streetAddress?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    countryCode?: string;
    department?: string;
    title?: string;
    manager?: string;
    managerId?: string;
    division?: string;
    organization?: string;
    costCenter?: string;
    employeeNumber?: string;
    userType?: string;
    locale?: string;
    timezone?: string;
    // Okta custom profile attributes are org-defined and arbitrarily-typed JSON;
    // this index signature is the extension point (validated at the zod boundary).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [key: string]: any;
  };
}

/** Okta account lifecycle status. */
export type UserStatus =
  | 'ACTIVE'
  | 'DEPROVISIONED'
  | 'SUSPENDED'
  | 'STAGED'
  | 'PROVISIONED'
  | 'RECOVERY'
  | 'LOCKED_OUT'
  | 'PASSWORD_EXPIRED';

/** A single enrolled MFA factor (from `GET /api/v1/users/{id}/factors`). */
export interface OktaFactor {
  id: string;
  factorType: string; // e.g. "push", "signed_nonce", "token:software:totp", "sms", "webauthn"
  provider: string; // e.g. "OKTA", "GOOGLE", "FIDO"
  status: string; // "ACTIVE" | "PENDING_ACTIVATION" | "NOT_SETUP" | ...
}

/** State machine for a group-wide MFA enrollment scan. */
export type MfaScanStatus = 'idle' | 'confirming' | 'scanning' | 'complete' | 'error';

/** Per-member summary of enrolled MFA factors. Purely factual — no risk scoring. */
export interface MemberMfaResult {
  userId: string;
  factors: OktaFactor[];
  enrolled: boolean; // has >=1 ACTIVE non-password factor
  factorCount: number; // number of ACTIVE non-password factors
  factorLabels: string[]; // unique friendly labels of ACTIVE factors (e.g. "SMS", "Okta Verify (Fastpass)")
}

/** An Okta group (id, type, and name/description profile). */
export interface OktaGroup {
  id: string;
  type: GroupType;
  profile: {
    name: string;
    description?: string;
  };
}

/** How a group is sourced: native Okta, app-mastered, or built-in. */
export type GroupType = 'OKTA_GROUP' | 'APP_GROUP' | 'BUILT_IN';

/**
 * Okta's `GroupRuleStatus` lifecycle, in full.
 *
 * `INVALID` is the state a rule falls into when it stops being evaluable, most
 * commonly because a group it names was deleted. It places nobody, like
 * `INACTIVE`, but it is not a state an admin chose — branch on it explicitly,
 * never fold it into the `INACTIVE` arm.
 */
export type GroupRuleStatus = 'ACTIVE' | 'INACTIVE' | 'INVALID';

/** A group rule as returned by the Okta Group Rules API. */
export interface OktaGroupRule {
  id: string;
  name: string;
  status: GroupRuleStatus;
  type: string;
  created: string;
  lastUpdated: string;
  conditions?: RuleConditions;
  actions?: RuleActions;
  allGroupsValid?: boolean;
}

/** A rule's matching conditions: people include/exclude lists and/or an EL expression. */
export interface RuleConditions {
  people?: {
    users?: {
      exclude?: string[];
    };
    groups?: {
      exclude?: string[];
      include?: string[];
    };
  };
  expression?: {
    value: string;
    type: string;
  };
}

/** A rule's actions — currently only assigning matched users to target groups. */
export interface RuleActions {
  assignUserToGroups?: {
    groupIds: string[];
  };
}

/** A detected conflict between two active rules that overlap on groups + attributes. */
export interface RuleConflict {
  rule1: { id: string; name: string };
  rule2: { id: string; name: string };
  /** Human-readable explanation of the overlap. */
  reason: string;
  /** Severity scaled by the number of shared target groups. */
  severity: 'high' | 'medium' | 'low';
  /** IDs of the groups both rules assign to. */
  affectedGroups: string[];
}

/** A rule shaped for UI display (simplified condition, extracted attrs, conflicts). */
export interface FormattedRule {
  id: string;
  name: string;
  status: GroupRuleStatus;
  condition: string;
  conditionExpression?: string;
  groupIds: string[];
  groupNames?: string[];
  allGroupNamesMap?: Record<string, string>;
  userAttributes: string[];
  /**
   * User ids the rule explicitly excludes (`conditions.people.users.exclude` on
   * the raw rule). Carried through the formatter because the membership
   * classifier only ever sees this shape, and without it a rule gets credited for
   * a user it excludes.
   */
  excludedUserIds?: string[];
  /**
   * Group ids the rule excludes (`conditions.people.groups.exclude`) — the twin
   * of {@link FormattedRule.excludedUserIds}, carried for the same reason.
   * Answering with it needs the user's complete group list; see
   * `membershipAnalysis`'s exclusion helpers.
   */
  excludedGroupIds?: string[];
  /**
   * Target group ids with no group behind them — a rule assigning users into a
   * group the org no longer has.
   *
   * `undefined` is *not asked*; `[]` is *asked and clean*. The two must not be
   * collapsed, and only a producer that verified the group inventory is complete
   * may set it (`groups/ruleOrphans.findRulesWithMissingTargets`).
   */
  missingGroupIds?: string[];
  created: string;
  lastUpdated: string;
  affectsCurrentGroup?: boolean;
  conflicts?: RuleConflict[];
}

/** Generic outcome of an Okta API call made in the content script. */
// Generic default: callers that don't parameterize the payload get an untyped
// `data` (raw Okta JSON, validated at the zod boundary before use).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  status?: number;
  headers?: Record<string, string>;
  /**
   * On a failure: Okta's `errorCauses[].errorSummary`, validated with zod and
   * bounded (count and length) by `oktaErrorCauses` at the content-script
   * boundary. Untrusted text for the screen only — never logged. Absent when
   * Okta named no cause.
   */
  errorCauses?: string[];
}

/** Minimal group identity extracted from the current Okta page. */
export interface GroupInfo {
  groupId: string;
  groupName: string;
}

/** Minimal user identity extracted from the current Okta page. */
export interface UserInfo {
  userId: string;
  userName: string;
  userEmail?: string;
  userStatus?: UserStatus;
}

/** Minimal app identity extracted from the current Okta page. */
export interface AppInfo {
  appId: string;
  appName: string;
  appLabel?: string;
}

/**
 * Minimal authentication/access-policy identity extracted from the current Okta page.
 *
 * Detection is read-only and identity-only: the id comes from the URL and the name
 * from the page heading (or, only when the page has none, a single validated
 * `GET /api/v1/policies/{id}` read). Policy *settings* are never scraped out of the
 * page markup.
 */
export interface PolicyInfo {
  policyId: string;
  /** Display name; `null` when neither the DOM nor the API supplied one. */
  policyName: string | null;
}

/** A user plus every group they belong to, for membership tracing. */
export interface UserMembershipTrace {
  userId: string;
  user: OktaUser;
  groups: GroupMembership[];
  totalGroups: number;
}

/**
 * A group rule as consumed by membership analysis and display. Either a raw
 * Okta rule (conditions/actions) or a formatted rule (groupIds/
 * conditionExpression/userAttributes) may be supplied, so the shape-specific
 * fields are optional.
 */
export interface MembershipRule {
  id: string;
  name: string;
  /**
   * The full {@link GroupRuleStatus}, so an `INVALID` rule reaches the membership
   * analysis rather than being rejected at the type boundary. Consumers decide
   * membership on `status === 'ACTIVE'`, so `INVALID` places nobody.
   */
  status: GroupRuleStatus;
  conditions?: RuleConditions;
  actions?: RuleActions;
  groupIds?: string[];
  conditionExpression?: string;
  userAttributes?: string[];
  /**
   * The formatted shape's carrier for `conditions.people.users.exclude` — see
   * {@link FormattedRule.excludedUserIds}. A rule that arrived raw carries its
   * exclusions under `conditions` instead; consumers read whichever is present.
   */
  excludedUserIds?: string[];
  /**
   * The formatted shape's carrier for `conditions.people.groups.exclude` — see
   * {@link FormattedRule.excludedGroupIds}. Same raw/formatted split as
   * {@link MembershipRule.excludedUserIds}.
   */
  excludedGroupIds?: string[];
}

/**
 * What kind of evidence produced a membership classification — so a guess can be
 * rendered as a guess rather than as one of Okta's own facts.
 *
 * Every consumer maps an attribution onto behaviour through an exhaustive
 * `Record` keyed by this type (`membershipAnalysis.ATTRIBUTION_SEMANTICS`,
 * `memberSourceBuckets.ATTRIBUTION_BUCKET`), so a new member is a compile error
 * at every decision point rather than a silent fall-through.
 *
 * - `exact` — proven from facts; every rule in {@link GroupMembership.rules}
 *   provably matches (the list may still be incomplete).
 * - `inferred` — a deduction resting on evidence: one candidate survived
 *   elimination, or the user's attribute values appear in a candidate's
 *   condition text. Plausible, not proven.
 * - `ambiguous` — a guess with no evidence: {@link GroupMembership.rules} is a
 *   candidate set, any or none of which may be responsible. Also the value for
 *   an unclassified membership. Never render it with the weight of an answer.
 */
export type MembershipAttribution = 'exact' | 'inferred' | 'ambiguous';

/**
 * One rule exactly as Okta named it when asked which rules manage a membership.
 *
 * Structurally the `EmbeddedGroupRule` of
 * `shared/membership/memberRuleAttribution`, redeclared here to avoid an import
 * cycle. Just the reference: Okta names rules, it does not describe them, so
 * nothing may pass one off as a classified {@link MembershipRule}.
 */
export interface OktaAttributedRule {
  /** Rule id (`0pr…`). */
  id: string;
  /** Rule name, exactly as Okta returned it (end-user-controllable text). */
  name: string;
}

/**
 * Who produced a membership's answer, carried beside the attribution rather than
 * folded into it: attribution says how strong the evidence is, provenance says
 * who produced it. Additive on {@link GroupMembership}, so every exhaustive table
 * keyed by {@link MembershipAttribution} is untouched.
 */
export interface MembershipProvenance {
  /**
   * Who asserted it. Only `okta` exists today — a client-evaluated answer is
   * described by `attribution` alone and never fabricates a provenance.
   */
  source: 'okta';
  /**
   * The rules Okta names as managing this membership. Empty is an answer — Okta
   * asserting no rule feeds it, i.e. an authoritative manual add. "Okta said
   * nothing" is the absence of the whole provenance object, never an empty array.
   */
  rules: OktaAttributedRule[];
}

/** A single group membership, annotated with how it was granted. */
export interface GroupMembership {
  group: OktaGroup;
  membershipType: 'DIRECT' | 'RULE_BASED' | 'UNKNOWN';
  /**
   * The rules this membership is attributed to — plural, because several rules
   * can match the same user and an unevidenced guess has a candidate set. How to
   * read the list is determined entirely by `attribution`. Empty whenever no rule
   * is attributable (a manual add, or an app-fed `APP_GROUP`).
   */
  rules: MembershipRule[];
  /**
   * What kind of evidence produced `membershipType`/`rules`. Required: a producer
   * that cannot classify says `'ambiguous'` rather than omitting the field and
   * letting consumers default it to confidence.
   */
  attribution: MembershipAttribution;
  /**
   * Okta's own answer about this membership, when someone explicitly asked for
   * it. Absent by default, and absent is not "no rule": it means nobody asked, or
   * Okta did not answer. Purely additive — it never rewrites `membershipType`,
   * `rules` or `attribution`, which keep describing what the classifier
   * concluded. See `shared/membership/sourceLine`.
   */
  provenance?: MembershipProvenance;
}

/**
 * Request envelope sent to the content script (and, for a subset, the
 * background scheduler). `action` selects the handler; the remaining fields are
 * per-action optional arguments.
 */
export interface MessageRequest {
  action:
    | 'getGroupInfo'
    | 'getUserInfo'
    | 'getAppInfo'
    | 'getPolicyInfo'
    | 'makeApiRequest'
    | 'getOktaOrigin'
    /**
     * Fetch an app's SSO link and return only the base64 `SAMLResponse` in it.
     * Separate from `makeApiRequest` because the answer is HTML, which that path
     * deliberately refuses to parse (`content/samlRequest`).
     */
    | 'extractSamlResponse';
  endpoint?: string;
  method?: string;
  body?: unknown;
}

/** Response envelope extending {@link ApiResponse} with rule/list extras. */
// Generic default mirrors {@link ApiResponse}: unparameterized callers get an
// untyped payload (raw Okta JSON, validated at the zod boundary before use).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface MessageResponse<T = any> extends ApiResponse<T> {
  count?: number;
  rules?: OktaGroupRule[];
  formattedRules?: FormattedRule[];
  stats?: RuleStats;
  conflicts?: RuleConflict[];
}

/**
 * Push message broadcast by the background service worker to all extension
 * pages on every scheduler state transition. Carries the metrics snapshot
 * alongside the state so side-panel listeners (e.g. the ActivityBar) stay live
 * without polling `getSchedulerMetrics`.
 */
export interface SchedulerStateChangedMessage {
  action: 'schedulerStateChanged';
  /** The scheduler state after the transition. */
  state: SchedulerState;
  /** Throughput/rate-limit metrics snapshot taken at broadcast time. */
  metrics: SchedulerMetrics;
}

/**
 * Side-panel → background message that opens, refines, or closes an
 * {@link OperationPlan} (`shared/scheduler/plan`).
 *
 * One action with a discriminated `op`, since the four share a validator, a
 * sender check, and a plan id.
 */
export type OperationPlanUpdate = {
  /** Opaque id minted by the caller and echoed on every request the plan covers. */
  planId: string;
} & (
  | {
      op: 'declare';
      /** Human-readable operation name, e.g. `'Export all users'`. */
      name: string;
      tabId: number;
      legs: PlanLegInput[];
    }
  | { op: 'refine'; endpoint: string; estimate: PlanEstimate }
  | { op: 'complete' }
  | { op: 'cancel' }
);

/** The {@link OperationPlanUpdate} payload as it travels over `chrome.runtime`. */
export type UpdateOperationPlanMessage = { action: 'updateOperationPlan' } & OperationPlanUpdate;

/** Aggregate counts across a set of rules. */
export interface RuleStats {
  /** Every rule counted, whatever its {@link GroupRuleStatus}. */
  total: number;
  /** Rules whose status is exactly `ACTIVE`. */
  active: number;
  /**
   * Rules whose status is exactly `INACTIVE` — a deliberate pause. `INVALID`
   * rules count in {@link RuleStats.total} but in neither `active` nor
   * `inactive`, so the two need not sum to the total; they are surfaced per-row
   * as a `danger` mark instead of as a count.
   */
  inactive: number;
  conflicts: number;
}

/** Callback invoked during long-running bulk operations to report progress. */
export interface ProgressCallback {
  (current: number, total: number, message?: string): void;
}

/** Severity/kind of a user-facing result message. */
export type ResultType = 'info' | 'success' | 'warning' | 'error';

// Re-export undo types for convenience
export type { UndoAction, UndoActionMetadata, UndoHistory } from './undoTypes';

/**
 * Whether the acting admin could be named when an entry was written.
 *
 * Pairs with {@link AuditLogEntry.performedBy}: `'resolved'` means the string is
 * a real identity, `'unavailable'` means the `/users/me` lookup could not name
 * anyone and `performedBy` is `null`. A row that predates the field made neither
 * claim; that third state is the field's *absence* on
 * {@link PersistedAuditLogEntry}, never a member of this union.
 */
export type ActorResolution = 'resolved' | 'unavailable';

/**
 * The audit-trail record a writer hands to `auditStore.logOperation` — the write
 * shape, every field required. Read paths return {@link PersistedAuditLogEntry},
 * whose attribution fields are optional.
 */
export interface AuditLogEntry {
  id: string;
  timestamp: Date;
  action:
    | 'remove_users'
    | 'add_users'
    | 'export'
    | 'activate_rule'
    | 'deactivate_rule'
    | 'update_rule_targets'
    | 'update_rule_condition'
    | 'create_rule'
    | 'merge_rules';
  groupId: string;
  groupName: string;
  /**
   * Email of the admin who performed the operation, or `null` when the actor
   * could not be resolved. Never a placeholder — see {@link ActorResolution}.
   */
  performedBy: string | null;
  /**
   * How {@link performedBy} was arrived at. Required on the write side, so a new
   * entry can never be silent about attribution. On the read side it is optional:
   * older rows have no value and `getHistory` returns them as stored rather than
   * back-filling a claim nobody made, so a reader handles three cases, not two.
   */
  actorResolution: ActorResolution;
  affectedUsers: string[];
  result: 'success' | 'partial' | 'failed';
  details: {
    usersSucceeded: number;
    usersFailed: number;
    apiRequestCount: number;
    durationMs: number;
    errorMessages?: string[];
  };
}

/**
 * An audit-trail record as it comes *back out of* IndexedDB — the **row** shape.
 *
 * Identical to {@link AuditLogEntry} except that `actorResolution` is optional:
 * rows predating the field have no value and no migration could honestly supply
 * one. The split makes that gap visible to the compiler.
 */
export interface PersistedAuditLogEntry extends Omit<AuditLogEntry, 'actorResolution'> {
  /**
   * How {@link PersistedAuditLogEntry.performedBy} was arrived at, or
   * `undefined` when the row predates the field.
   *
   * `undefined` is not a synonym for `'unavailable'`: the latter positively
   * records that a lookup ran and named nobody, the former that attribution was
   * never recorded either way. A UI that distinguishes actors treats the absent
   * case as its own third branch.
   */
  actorResolution?: ActorResolution;
}

/** Optional filters for querying the audit trail. */
export interface AuditFilters {
  groupId?: string;
  action?: AuditLogEntry['action'];
  startDate?: Date;
  endDate?: Date;
  result?: AuditLogEntry['result'];
  performedBy?: string;
}

/** Aggregate statistics computed over the audit trail. */
export interface AuditStats {
  totalOperations: number;
  operationsByType: Record<string, number>;
  successRate: number;
  totalUsersAffected: number;
  totalApiRequests: number;
  lastWeekOperations: number;
}

/** User-configurable audit logging settings. */
export interface AuditSettings {
  enabled: boolean;
  retentionDays: number;
}

/**
 * A push-group mapping linking a source Okta group to an app's target group.
 *
 * Carries no status: `GET /api/v1/apps/{appId}/groups` returns none for an
 * app-group assignment, so any ACTIVE/INACTIVE label would be an inference
 * dressed as an Okta fact.
 */
export interface PushGroupMapping {
  mappingId: string;
  sourceUserGroupId: string;
  targetGroupName: string;
  /**
   * The assignment's priority as returned by Okta, when present. This is a real
   * API field — it is NOT an activation state and must not be rendered as one.
   */
  priority?: number;
  appId: string;
  appName?: string;
}

/** Result of comparing membership across multiple groups. */
export interface GroupComparisonResult {
  groups: Array<{ id: string; name: string; memberCount: number }>;
  intersection: string[]; // user IDs in ALL groups
  uniqueMembers: Record<string, string[]>; // groupId -> user IDs only in that group
  /**
   * groupId → other groupId → how many members the two share, every ordered pair
   * present. Set by `compareGroups`; a result without it has no matrix to show.
   */
  pairwiseOverlap?: Record<string, Record<string, number>>;
  totalUniqueUsers: number;
}

/** Enriched group row for the group-browse UI (counts, rules, source app). */
export interface GroupSummary {
  id: string;
  name: string;
  description?: string;
  type: GroupType;
  /**
   * The group's member count from Okta's `_embedded.stats.usersCount`, or `null`
   * when the response carried no stats (no `expand=stats`). `null` is an unread
   * count, never an empty group — consumers withhold rather than assert on it.
   */
  memberCount: number | null;
  lastUpdated?: Date;
  /**
   * When this group's *membership* last changed, per Okta's
   * `lastMembershipUpdated`.
   *
   * Distinct from {@link GroupSummary.lastUpdated}, which moves only when the
   * group's profile is edited. It is the only signal that sees maintainers
   * nothing else does — Workflows, SCIM, HR provisioning, direct API writes and
   * IdP sync all bump it and leave no group rule behind.
   *
   * It carries no actor, no direction and no magnitude; attribution needs the
   * System Log. Optional because a never-modified group may omit it, and because
   * a snapshot synced before the field was parsed has no value for it.
   */
  lastMembershipUpdated?: Date;
  /** Whether at least one rule assigns users to this group (a feeding/target rule). */
  hasRules: boolean;
  /** Number of rules that assign users to this group (its feeding/target set). */
  ruleCount: number;
  /**
   * Number of rules that reference this group in their condition expression
   * (e.g. `isMemberOfAnyGroup("<id>")`) — the group is used to *decide* the rule,
   * not assigned by it. Undefined until the rules payload is known.
   */
  usedInRuleCount?: number;
  selected?: boolean;
  sourceAppId?: string;
  sourceAppName?: string;
  created?: Date;
  pushMappings?: PushGroupMapping[];
}

/** A queued/running multi-group bulk operation and its per-group results. */
export interface BulkOperation {
  id: string;
  type: 'remove_user' | 'add_user' | 'cleanup_inactive' | 'export_all';
  targetGroups: string[];
  status: 'pending' | 'running' | 'completed' | 'failed';
  progress: number;
  results: BulkOperationResult[];
  config?: { userId?: string };
}

/** Outcome of a bulk operation against a single group. */
export interface BulkOperationResult {
  groupId: string;
  groupName: string;
  status: 'success' | 'failed';
  itemsProcessed: number;
  errors?: string[];
}

/** A user paired with their annotated group memberships. */
export interface UserGroupMemberships {
  user: OktaUser;
  groups: GroupMembership[];
}

/** Cached group-browse list with its capture timestamp. */
export interface GroupsCache {
  groups: GroupSummary[];
  timestamp: number;
}

/** Minimal Okta application, kept for resolving APP_GROUP sources. */
export interface OktaApp {
  id: string;
  name: string;
  label: string;
  status: 'ACTIVE' | 'INACTIVE';
  created: string;
  lastUpdated: string;
  signOnMode?: string;
}
