/**
 * @module shared/undoManager
 * @description The rolling history of mutating actions, kept for audit and undo. Reach for it to log an action, mark one undone, read or clear the history, or format a timestamp for display.
 *
 * @remarks
 * - Entries live in `chrome.storage.local`, newest first, capped at 50 runs. A run is the entries one verb press wrote under a shared `runId`; an entry with no `runId` is a run of its own. {@link MAX_UNDO_ENTRIES} backstops the entry count.
 * - Every writer of the history key goes through one serialized queue and a Web Lock shared by the panel and the background, because `chrome.storage.local` has no transaction.
 * - Storage is plaintext, so profile-update capture is bounded ({@link MAX_CAPTURED_VALUE_CHARS}, {@link MAX_CAPTURED_ATTRIBUTES}). An over-cap prior value is omitted outright, never truncated.
 * - Never log an entry or a field value to the console: entries carry emails, names and profile values.
 * - Type definitions live in `shared/undoTypes`.
 *
 * @see docs/security.md
 */

import { createLogger } from './utils/logger';
import { keptOutcomeSchema, parseUndoAction, RUN_GROUPABLE_TYPES } from './undoTypes';
import type { KeptOutcome } from './undoTypes';
import type {
  UndoAction,
  UndoActionMetadata,
  UndoHistory,
  BulkAddUsersMetadata,
  BulkProfileUserCapture,
  BulkRemoveUsersMetadata,
  BulkUpdateUserProfileMetadata,
  BulkUserInfo,
  CapturedAttribute,
  ChangeUserPasswordMetadata,
  PasswordChangeMode,
  UpdateUserProfileMetadata,
} from './undoTypes';

const log = createLogger('UndoManager');

const UNDO_STORAGE_KEY = 'undoHistory';
/** How many runs the history keeps. */
const MAX_UNDO_SIZE = 50;

/**
 * Most entries the history keeps, whatever the run count.
 *
 * A backstop, not the cap a reader sees: only the membership types share a run
 * (`RUN_GROUPABLE_TYPES`), so every profile, password and rule entry is a run of
 * its own and stays bounded by {@link MAX_UNDO_SIZE}. This bound is for
 * multi-group membership runs, whose entries are ids and names.
 */
export const MAX_UNDO_ENTRIES = 200;

/**
 * Most entries one run holds. Enforced at write time by {@link logAction}: once a
 * run holds this many, a further entry from the same writer is stored without the
 * `runId`, as a run of its own. Half the
 * {@link MAX_UNDO_ENTRIES} backstop, so trimming never has to cut a run the panel
 * wrote; a real run can reach it (`cleanup_inactive` writes one entry per member).
 */
export const MAX_RUN_ENTRIES = 100;

/**
 * Longest previous value, in characters, captured for a profile undo.
 *
 * A captured value is tenant PII at rest in plaintext storage. A longer value is
 * dropped entirely rather than truncated: a truncated value written back would
 * silently corrupt the attribute.
 */
export const MAX_CAPTURED_VALUE_CHARS = 1024;

/**
 * Most attributes whose previous value is captured for a single profile write.
 *
 * Bounds one entry's footprint. Changes past the cap are still recorded (the
 * entry names every attribute touched) but are marked unrestorable.
 */
export const MAX_CAPTURED_ATTRIBUTES = 25;

/**
 * Longest previous value, in characters, captured for **one user of a bulk run**.
 *
 * Tighter than {@link MAX_CAPTURED_VALUE_CHARS} because a bulk run multiplies it
 * by the cohort. The attributes this verb offers are free-text scalars:
 * department, title, cost centre. A prior value longer than this is dropped
 * rather than truncated, exactly as the single-user policy drops one: that user
 * is then marked unrestorable and the run says so.
 */
export const MAX_CAPTURED_BULK_VALUE_CHARS = 256;

/**
 * Most users whose prior value one bulk profile run will capture.
 *
 * Sized against the storage quota. `chrome.storage.local` is a shared quota with no
 * `unlimitedStorage` permission to raise it. A bulk profile run writes one entry and
 * never shares a `runId` (`RUN_GROUPABLE_TYPES` excludes it), so at most 50 are held.
 * A captured user costs at most an id plus a value bounded by
 * {@link MAX_CAPTURED_BULK_VALUE_CHARS} plus JSON overhead, about 360 bytes, so
 * 50 entries x 100 users is roughly 1.8 MB.
 *
 * This is a **capture** bound, separate from the run surface's `RUN_WRITE_CAP`.
 * A cohort past it makes the run refuse whole before writing anything, because a
 * write that cannot be undone must not sit beside a history row that offers an
 * undo (`docs/claims.md`).
 */
export const MAX_CAPTURED_COHORT = 100;

/**
 * How long an entry is kept, in days. An older entry is dropped on read and
 * removed from storage by the background's daily cleanup.
 */
export const UNDO_RETENTION_DAYS = 30;

const UNDO_RETENTION_MS = UNDO_RETENTION_DAYS * 24 * 60 * 60 * 1000;

/** How many attribute names a profile-update description lists before eliding. */
const DESCRIPTION_NAME_LIMIT = 3;

/**
 * The current action history, or an empty one when nothing is stored or the read fails.
 *
 * Every stored entry is validated with {@link parseUndoAction}; one that fails is
 * dropped whole and the valid ones are kept. An entry older than
 * {@link UNDO_RETENTION_DAYS} is left out. A stored `maxSize` can only narrow the
 * cap, never widen it past {@link MAX_UNDO_SIZE}.
 *
 * @remarks A drop logs one counts-only warning (`{ dropped, total }`), never the
 * entry or a field value: entries carry user emails, names and profile values.
 */
export async function getUndoHistory(): Promise<UndoHistory> {
  try {
    const result = await chrome.storage.local.get([UNDO_STORAGE_KEY]);
    const stored: unknown = result[UNDO_STORAGE_KEY];

    if (typeof stored === 'object' && stored !== null && 'actions' in stored) {
      const { actions, maxSize } = stored as { actions: unknown; maxSize?: unknown };
      if (Array.isArray(actions)) {
        const parsed = actions.flatMap((raw): UndoAction[] => {
          const action = parseUndoAction(raw);
          return action ? [action] : [];
        });
        if (parsed.length < actions.length) {
          log.warn('Dropped malformed undo entries on read', {
            dropped: actions.length - parsed.length,
            total: actions.length,
          });
        }
        const oldestKept = Date.now() - UNDO_RETENTION_MS;
        const valid = parsed.filter((action) => action.timestamp >= oldestKept);
        return {
          actions: valid,
          // Clamped, not trusted: a stored value can only narrow the cap, never widen it.
          maxSize:
            typeof maxSize === 'number' && Number.isInteger(maxSize) && maxSize > 0
              ? Math.min(maxSize, MAX_UNDO_SIZE)
              : MAX_UNDO_SIZE,
        };
      }
    }

    return { actions: [], maxSize: MAX_UNDO_SIZE };
  } catch {
    // Fixed string: a storage error is not known to be free of entry content.
    log.error('Failed to get history');
    return { actions: [], maxSize: MAX_UNDO_SIZE };
  }
}

/**
 * Remove expired entries from storage. {@link getUndoHistory} already hides
 * them; this is what takes them off disk when no write has happened since.
 */
export async function pruneExpiredUndoHistory(): Promise<void> {
  await serializeHistoryWrite(async () => {
    const raw: unknown = (await chrome.storage.local.get([UNDO_STORAGE_KEY]))[UNDO_STORAGE_KEY];
    const stored = (raw as { actions?: unknown } | null | undefined)?.actions;
    if (!Array.isArray(stored)) return;
    // The read drops expired and malformed entries; saving it back removes them.
    const kept = await getUndoHistory();
    if (kept.actions.length < stored.length) await saveUndoHistory(kept);
  });
}

/** Persist the action history; `false` when nothing was stored. */
async function saveUndoHistory(history: UndoHistory): Promise<boolean> {
  try {
    await chrome.storage.local.set({ [UNDO_STORAGE_KEY]: history });
    return true;
  } catch {
    log.error('Failed to save history');
    return false;
  }
}

/** Tail of the history write queue. Never rejects. */
let historyQueue: Promise<unknown> = Promise.resolve();

/**
 * Run one history read-modify-write after every earlier one has finished.
 *
 * `chrome.storage.local` has no transaction, so two writers that each read, edit
 * and write back would drop one another's change. Every writer of the history key
 * goes through here, so they run one at a time, in call order. The queue orders
 * one context; the Web Lock orders the side panel against the background.
 */
function serializeHistoryWrite<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  const locked = locks ? () => locks.request(UNDO_STORAGE_KEY, task) as Promise<T> : task;
  const run = historyQueue.then(locked);
  historyQueue = run.catch(() => undefined);
  return run;
}

/** A unique action id. */
function generateActionId(): string {
  return `action_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * Mint a run id for one verb press that writes several entries. Opaque: only ever
 * compared, never parsed.
 */
export function newRunId(): string {
  return `run_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * Keep a finished run's outcome with its History row: on the run's newest entry.
 *
 * Validated before it is written (ids and codes only, bounded), so a caller that
 * hands it a name, an email or Okta text gets `false` and nothing is stored. A run
 * no longer in the history (evicted, or one that recorded no entry) keeps nothing.
 *
 * @param runId - The run, from {@link newRunId}.
 * @param outcome - What it did. See {@link KeptOutcome}.
 * @returns Whether the outcome was kept: `false` when it was refused, the run is
 * gone, or the write to storage failed.
 */
export async function attachRunOutcome(runId: string, outcome: KeptOutcome): Promise<boolean> {
  const valid = keptOutcomeSchema.safeParse(outcome);
  if (!valid.success) return false;
  return serializeHistoryWrite(async () => {
    const history = await getUndoHistory();
    const index = history.actions.findIndex((action) => action.runId === runId);
    if (index === -1) return false;
    history.actions[index] = { ...history.actions[index], outcome: valid.data };
    return saveUndoHistory(history);
  });
}

/** The run an entry belongs to: its `runId`, or the entry itself when it has none. */
export function runKeyOf(action: Pick<UndoAction, 'id' | 'runId'>): string {
  return action.runId ?? action.id;
}

/**
 * Trim a newest-first history to its newest `maxRuns` runs, then to
 * {@link MAX_UNDO_ENTRIES} entries, dropping whole runs oldest-first.
 *
 * A run's recency is its newest entry. Pure, so the eviction rule is testable on
 * its own and the stored order is never re-sorted.
 *
 * @param actions - Entries, newest first.
 * @param maxRuns - How many runs to keep.
 * @returns The kept entries, in their original order.
 */
export function trimToRuns(actions: UndoAction[], maxRuns: number): UndoAction[] {
  const order: string[] = [];
  const sizes = new Map<string, number>();
  for (const action of actions) {
    const key = runKeyOf(action);
    if (!sizes.has(key)) order.push(key);
    sizes.set(key, (sizes.get(key) ?? 0) + 1);
  }

  const kept = new Set<string>();
  let entries = 0;
  for (const key of order.slice(0, Math.max(0, maxRuns))) {
    const size = sizes.get(key) ?? 0;
    // The newest run is always kept; an older run that would cross the backstop
    // goes whole, never as a partial run.
    if (kept.size > 0 && entries + size > MAX_UNDO_ENTRIES) break;
    kept.add(key);
    entries += size;
  }

  const result = actions.filter((action) => kept.has(runKeyOf(action)));
  // Reachable only from a store edited outside the panel: `logAction` holds every
  // run it writes to `MAX_RUN_ENTRIES`, below this backstop. Such a run keeps its
  // newest entries, so the store stays bounded whatever was written into it.
  return result.length > MAX_UNDO_ENTRIES ? result.slice(0, MAX_UNDO_ENTRIES) : result;
}

/** Options every logger accepts. */
export interface LogActionOptions {
  /**
   * The run this entry belongs to, from {@link newRunId}. Kept only for the
   * membership types (`RUN_GROUPABLE_TYPES`); dropped for any other.
   */
  runId?: string;
}

/**
 * Append an action to the history (trimming to the 50-run cap).
 *
 * @param description - Human-readable summary shown in the history UI.
 * @param metadata - Typed, action-specific payload used for later inspection.
 * @param status - Lifecycle outcome; defaults to `'completed'`.
 * @param options - See {@link LogActionOptions}.
 * @returns The stored {@link UndoAction}, including its generated id.
 * @remarks Pass `'partial'` when the outcome is genuinely unconfirmed: a write
 * whose transport threw may or may not have applied, and `'completed'` would
 * assert what we do not know.
 */
export async function logAction(
  description: string,
  metadata: UndoActionMetadata,
  status: UndoAction['status'] = 'completed',
  options: LogActionOptions = {},
): Promise<UndoAction> {
  const base: UndoAction = {
    id: generateActionId(),
    type: metadata.type,
    timestamp: Date.now(),
    description,
    metadata,
    status,
  };

  return serializeHistoryWrite(async () => {
    const history = await getUndoHistory();
    // The run's entry cap is read inside the queue, so two writers of one run
    // cannot both see room for the last slot.
    const joinsRun =
      options.runId !== undefined &&
      RUN_GROUPABLE_TYPES.has(metadata.type) &&
      history.actions.filter((entry) => entry.runId === options.runId).length < MAX_RUN_ENTRIES;
    const action: UndoAction = joinsRun ? { ...base, runId: options.runId } : base;
    history.actions.unshift(action);
    history.actions = trimToRuns(history.actions, history.maxSize);
    await saveUndoHistory(history);
    return action;
  });
}

/**
 * Log a bulk user-removal action, composing a human-readable description from
 * the operation type and affected-user count.
 *
 * @param groupId - The group users were removed from.
 * @param groupName - The group's display name (used in the description).
 * @param users - The removed users.
 * @param operationType - What drove the removal (e.g. deprovisioned, inactive).
 * @param targetStatus - Status filter used, for custom/multi-status operations.
 * @param options - Pass a `runId` when one verb removes from several groups.
 * @returns The stored {@link UndoAction}.
 */
export async function logBulkRemoveAction(
  groupId: string,
  groupName: string,
  users: BulkUserInfo[],
  operationType: BulkRemoveUsersMetadata['operationType'],
  targetStatus?: string,
  options: LogActionOptions = {},
): Promise<UndoAction> {
  let description: string;
  if (operationType === 'selection') {
    // No status filter drove this: the reader ticked these users by hand.
    description = `Removed ${users.length} selected user${users.length !== 1 ? 's' : ''} from ${groupName}`;
  } else if (operationType === 'deprovisioned') {
    description = `Removed ${users.length} deprovisioned user${users.length !== 1 ? 's' : ''} from ${groupName}`;
  } else if (operationType === 'inactive') {
    description = `Removed ${users.length} inactive user${users.length !== 1 ? 's' : ''} from ${groupName}`;
  } else if (operationType === 'multi_status' && targetStatus) {
    const statusCount = targetStatus.split(',').length;
    description = `Removed ${users.length} user${users.length !== 1 ? 's' : ''} (${statusCount} status types) from ${groupName}`;
  } else {
    description = `Removed ${users.length} ${targetStatus || 'filtered'} user${users.length !== 1 ? 's' : ''} from ${groupName}`;
  }

  const metadata: BulkRemoveUsersMetadata = {
    type: 'BULK_REMOVE_USERS_FROM_GROUP',
    users: captureBulkUsers(users),
    groupId,
    groupName,
    operationType,
    targetStatus,
  };

  return logAction(description, metadata, 'completed', options);
}

/**
 * Apply the capture policy to a membership run's users: every id is kept, and a
 * display name only for the first {@link MAX_CAPTURED_COHORT}. Applied by the
 * loggers, so no caller can persist a full roster of names by forgetting to.
 */
function captureBulkUsers(users: readonly BulkUserInfo[]): BulkUserInfo[] {
  return users.map(({ userId, userName }, index) =>
    index < MAX_CAPTURED_COHORT && userName !== undefined ? { userId, userName } : { userId },
  );
}

/**
 * Log a bulk user-add action: one entry for one group, however many users the
 * run added to it.
 *
 * @param groupId - The group users were added to.
 * @param groupName - The group's display name (used in the description).
 * @param users - The users Okta confirmed added.
 * @param options - Pass a `runId` when one verb adds to several groups, so the
 *   history shows the run as one row with its groups inside.
 * @returns The stored {@link UndoAction}.
 */
export async function logBulkAddAction(
  groupId: string,
  groupName: string,
  users: BulkUserInfo[],
  options: LogActionOptions = {},
): Promise<UndoAction> {
  const metadata: BulkAddUsersMetadata = {
    type: 'BULK_ADD_USERS_TO_GROUP',
    users: captureBulkUsers(users),
    groupId,
    groupName,
  };

  return logAction(
    `Added ${users.length} user${users.length !== 1 ? 's' : ''} to ${groupName}`,
    metadata,
    'completed',
    options,
  );
}

/**
 * Record a membership run in which nothing succeeded, so its kept outcome has a
 * History row to hang on: one `failed` entry per group the run tried, all under
 * the run's `runId`.
 *
 * The entries carry no user (`users` is empty): nobody was changed, so nothing
 * about a person is stored, and the run's {@link KeptOutcome} holds the ids and
 * reason codes. A `failed` entry is never offered an Undo: its status maps to
 * `write-failed` in `shared/reversibility`, and its type has no undo path either.
 *
 * @param kind - Whether the run added or removed memberships.
 * @param groups - The groups the run tried, in run order. Repeats are collapsed.
 * @param runId - The run, from {@link newRunId}.
 * @param removalKind - For a removal, what History records it as.
 */
export async function logFailedMembershipRun(
  kind: 'add' | 'remove',
  groups: ReadonlyArray<{ id: string; name: string }>,
  runId: string,
  removalKind: BulkRemoveUsersMetadata['operationType'] = 'selection',
): Promise<void> {
  const seen = new Set<string>();
  for (const group of groups) {
    if (seen.has(group.id)) continue;
    seen.add(group.id);
    if (kind === 'add') {
      const metadata: BulkAddUsersMetadata = {
        type: 'BULK_ADD_USERS_TO_GROUP',
        users: [],
        groupId: group.id,
        groupName: group.name,
      };
      await logAction(`No users were added to ${group.name}`, metadata, 'failed', { runId });
    } else {
      const metadata: BulkRemoveUsersMetadata = {
        type: 'BULK_REMOVE_USERS_FROM_GROUP',
        users: [],
        groupId: group.id,
        groupName: group.name,
        operationType: removalKind,
      };
      await logAction(`No users were removed from ${group.name}`, metadata, 'failed', { runId });
    }
  }
}

/**
 * Log a password change.
 *
 * The description names the person and the operation, never a value: not the
 * password an admin typed, not the temporary one Okta generated, not a length
 * or a prefix of either. `chrome.storage.local` is plaintext, and this entry is
 * the durable half of the record (`docs/security.md`).
 *
 * The entry is written whatever the mode, including the reset email, so the
 * history answers "what happened to this account's password" in one place
 * rather than in three.
 *
 * @param userId - The user whose password changed.
 * @param userLogin - Their login at write time, so the row names a person.
 * @param userName - Their display name at write time.
 * @param mode - Which of the four operations ran.
 * @param options - `expired` records whether the second leg of `'set-and-expire'`
 * landed; `status` carries `'partial'` when the outcome was never confirmed.
 * @returns The stored {@link UndoAction}.
 * @remarks Recorded, never undoable; see `useUndoAction`'s `NOT_UNDOABLE`.
 */
export async function logPasswordChangeAction(
  userId: string,
  userLogin: string,
  userName: string,
  mode: PasswordChangeMode,
  options: { expired?: boolean; status?: UndoAction['status'] } = {},
): Promise<UndoAction> {
  const who = userName || userLogin;
  const description =
    mode === 'email-reset'
      ? `Sent a password reset email to ${who}`
      : mode === 'temp'
        ? `Generated a temporary password for ${who}`
        : mode === 'set-and-expire'
          ? options.expired === false
            ? `Set a password for ${who}; the forced change was not applied`
            : `Set a one-time password for ${who}`
          : `Set a password for ${who}`;

  const metadata: ChangeUserPasswordMetadata = {
    type: 'CHANGE_USER_PASSWORD',
    userId,
    userLogin,
    userName,
    mode,
    ...(options.expired === undefined ? {} : { expired: options.expired }),
  };

  return logAction(description, metadata, options.status ?? 'completed');
}

/**
 * One attribute the caller changed, before the capture policy is applied.
 *
 * Both sides are already stringified with the UI's `toDisplay`, so
 * `beforeDisplay` is always a string and `''` means "the attribute was empty".
 * {@link captureAttribute} may turn that into an absent field, a different fact.
 */
export interface AttributeChange {
  /** The attribute's bare Okta name. */
  name: string;
  /** Its human label at capture time. */
  label: string;
  /** The prior value, stringified. */
  beforeDisplay: string;
  /** The untouched prior value, for a restoring write. */
  beforeRaw: unknown;
  /** The new value, stringified. */
  afterDisplay: string;
}

/**
 * Apply the capture policy to one change, deciding whether its prior state may
 * be persisted.
 *
 * @param change - The change as the caller saw it.
 * @param index - This change's position in the edit (0-based), used against
 * {@link MAX_CAPTURED_ATTRIBUTES}.
 * @returns A {@link CapturedAttribute}: fully restorable, or marked `omitted`
 * with **no** `beforeDisplay`/`beforeRaw` at all.
 * @remarks `undefined` says "not captured"; `''` says "was empty". Renderers
 * must branch on `restorable`/`omitted`, never on truthiness of `beforeDisplay`.
 * `afterDisplay` is what a drift check compares against. A new value over the
 * cap is checked first: neither value is kept, and the change is unrestorable.
 */
export function captureAttribute(change: AttributeChange, index: number): CapturedAttribute {
  const { name, label, afterDisplay } = change;

  if (afterDisplay.length > MAX_CAPTURED_VALUE_CHARS) {
    return { name, label, restorable: false, omitted: 'new-too-large' };
  }

  if (index >= MAX_CAPTURED_ATTRIBUTES) {
    return { name, label, afterDisplay, restorable: false, omitted: 'too-many' };
  }

  if (change.beforeDisplay.length > MAX_CAPTURED_VALUE_CHARS) {
    return { name, label, afterDisplay, restorable: false, omitted: 'too-large' };
  }

  return {
    name,
    label,
    beforeDisplay: change.beforeDisplay,
    beforeRaw: change.beforeRaw,
    afterDisplay,
    restorable: true,
  };
}

/**
 * Apply {@link captureAttribute} across a whole edit, preserving order.
 *
 * @param changes - Every attribute the write touched, in the order the UI listed them.
 * @returns One {@link CapturedAttribute} per change. None are dropped; the ones
 * past the caps are recorded as unrestorable.
 */
export function captureAttributes(changes: AttributeChange[]): CapturedAttribute[] {
  return changes.map((change, index) => captureAttribute(change, index));
}

/**
 * Compose the history description for a profile write.
 *
 * @param userName - Display name of the edited user.
 * @param changes - The captured attributes.
 * @param undoOfActionId - Set when this write undoes an earlier entry.
 * @param originalAttributeCount - For an undo, how many attributes the original
 * entry touched (a partial restore says "3 of 5"); defaults to `changes.length`.
 * @returns e.g. `Updated department, title on Jane Doe`, or
 * `Restored 3 of 5 attributes on Jane Doe`.
 */
function describeProfileUpdate(
  userName: string,
  changes: CapturedAttribute[],
  undoOfActionId: string | undefined,
  originalAttributeCount: number | undefined,
): string {
  if (undoOfActionId) {
    const total = originalAttributeCount ?? changes.length;
    return `Restored ${changes.length} of ${total} attribute${total !== 1 ? 's' : ''} on ${userName}`;
  }

  const names = changes.slice(0, DESCRIPTION_NAME_LIMIT).map((change) => change.name);
  const remaining = changes.length - names.length;
  const list = remaining > 0 ? `${names.join(', ')} and ${remaining} more` : names.join(', ');
  return `Updated ${list} on ${userName}`;
}

/** Options for {@link logProfileUpdateAction}. */
export interface ProfileUpdateLogOptions {
  /**
   * Id of the entry this write undoes, when it is an undo. Undo is a forward
   * write, so it gets its own entry; this is the link back to the original.
   */
  undoOfActionId?: string;
  /**
   * Outcome to record. Defaults to `'completed'`; pass `'partial'` when the
   * write's transport threw and the outcome is genuinely unknown, and `'failed'`
   * when Okta rejected it.
   */
  status?: UndoAction['status'];
  /**
   * For an undo, how many attributes the original entry touched, so a partial
   * restore can say "3 of 5". Defaults to the number of changes given.
   */
  originalAttributeCount?: number;
}

/**
 * Log a user-profile write, capturing prior state so it can later be restored.
 *
 * @param userId - The edited user.
 * @param userLogin - Their login at write time, so the row names a person.
 * @param userName - Their display name at write time.
 * @param changes - Every attribute the write touched, uncapped: the
 * {@link captureAttribute} policy is applied here so no caller can persist an
 * unbounded value by forgetting to.
 * @param options - See {@link ProfileUpdateLogOptions}.
 * @returns The stored {@link UndoAction}.
 * @remarks Attribute names and values are tenant PII: persisted within the caps
 * above, never emitted to the console.
 */
export async function logProfileUpdateAction(
  userId: string,
  userLogin: string,
  userName: string,
  changes: AttributeChange[],
  options: ProfileUpdateLogOptions = {},
): Promise<UndoAction> {
  const captured = captureAttributes(changes);

  const metadata: UpdateUserProfileMetadata = {
    type: 'UPDATE_USER_PROFILE',
    userId,
    userLogin,
    userName,
    changes: captured,
    undoOfActionId: options.undoOfActionId,
  };

  const description = describeProfileUpdate(
    userName,
    captured,
    options.undoOfActionId,
    options.originalAttributeCount,
  );

  return logAction(description, metadata, options.status ?? 'completed');
}

/**
 * One user's prior value, as the caller holds it before the capture policy runs.
 */
export interface BulkProfileChange {
  /** The user's Okta id. */
  userId: string;
  /** The value the attribute held before the run, untouched. */
  beforeRaw: unknown;
  /** That same value, stringified with the UI's `toDisplay`. */
  beforeDisplay: string;
}

/**
 * Apply the bulk capture policy across one run's cohort.
 *
 * @param changes - One entry per user whose write Okta confirmed.
 * @returns One {@link BulkProfileUserCapture} per change, in order. None are
 * dropped: a user whose prior value exceeded
 * {@link MAX_CAPTURED_BULK_VALUE_CHARS} is recorded as unrestorable, so the
 * count of people the run touched stays whole.
 * @throws When `changes` is longer than {@link MAX_CAPTURED_COHORT}. The caller
 * is expected to refuse at preflight; this is the backstop that keeps an
 * unbounded cohort out of storage even if a caller forgets.
 */
export function captureBulkProfileUsers(
  changes: readonly BulkProfileChange[],
): BulkProfileUserCapture[] {
  if (changes.length > MAX_CAPTURED_COHORT) {
    // Count only — ids and values are never part of a thrown message.
    throw new Error(
      `Refusing to capture ${changes.length} users; ${MAX_CAPTURED_COHORT} is the most one bulk entry holds`,
    );
  }

  return changes.map((change) =>
    change.beforeDisplay.length > MAX_CAPTURED_BULK_VALUE_CHARS
      ? { userId: change.userId, restorable: false, omitted: 'too-large' as const }
      : // `null`, never `undefined`, for an attribute that was unset: `undefined`
        // disappears from the JSON patch, so the restoring write would leave the
        // new value in place while reporting the attribute restored. `null` is
        // how Okta is told to clear it.
        { userId: change.userId, beforeRaw: change.beforeRaw ?? null, restorable: true },
  );
}

/** Options for {@link logBulkProfileUpdateAction}. */
export interface BulkProfileUpdateLogOptions {
  /** Ids of the users whose write came back `'unknown'`. Defaults to none. */
  unconfirmedUserIds?: string[];
  /** Id of the entry this run undoes, when it is an undo. */
  undoOfActionId?: string;
  /** Outcome to record. Defaults to `'completed'`. */
  status?: UndoAction['status'];
}

/**
 * Log one run of the bulk profile-set verb, capturing prior values so the run
 * can later be put back.
 *
 * @param attributeName - The attribute's bare Okta name.
 * @param attributeLabel - Its human label at run time.
 * @param afterDisplay - The value the run set, stringified, or `undefined` for
 * an undo entry, whose users each got their own prior value back.
 * @param changes - One entry per **confirmed** write; the capture policy is
 * applied here so no caller can persist an unbounded cohort by forgetting to.
 * @param options - See {@link BulkProfileUpdateLogOptions}.
 * @returns The stored {@link UndoAction}.
 * @remarks Profile values are tenant PII: persisted within the caps above, never
 * emitted to the console. The description counts people rather than naming them.
 */
export async function logBulkProfileUpdateAction(
  attributeName: string,
  attributeLabel: string,
  afterDisplay: string | undefined,
  changes: readonly BulkProfileChange[],
  options: BulkProfileUpdateLogOptions = {},
): Promise<UndoAction> {
  const users = captureBulkProfileUsers(changes);
  const unconfirmedUserIds = options.unconfirmedUserIds ?? [];

  const metadata: BulkUpdateUserProfileMetadata = {
    type: 'BULK_UPDATE_USER_PROFILE',
    attributeName,
    attributeLabel,
    afterDisplay,
    users,
    unconfirmedUserIds,
    undoOfActionId: options.undoOfActionId,
  };

  const people = `${users.length} user${users.length !== 1 ? 's' : ''}`;
  const description = options.undoOfActionId
    ? `Restored ${attributeLabel} on ${people}`
    : `Set ${attributeLabel} on ${people}`;

  return logAction(description, metadata, options.status ?? 'completed');
}

/**
 * Mark an earlier action as undone.
 *
 * @param actionId - The entry that was undone.
 * @param undoneByActionId - The entry recording the undoing write.
 * @returns `true` when the entry was found and updated, `false` when it is no
 * longer in the history.
 * @remarks `false` is not a failure: the capped history may have evicted the
 * entry being undone. The undoing write still succeeded and has its own entry,
 * so callers must not surface `false` as a failed undo. The pairing is recorded
 * in both directions, since the cap can evict either side independently.
 */
export async function markActionUndone(
  actionId: string,
  undoneByActionId: string,
): Promise<boolean> {
  return serializeHistoryWrite(async () => {
    const history = await getUndoHistory();
    const action = history.actions.find((entry) => entry.id === actionId);

    if (!action) {
      // Identifiers and outcomes only.
      log.debug('Undone action no longer in history', { actionId, undoneByActionId });
      return false;
    }

    action.status = 'undone';
    action.undoneByActionId = undoneByActionId;
    await saveUndoHistory(history);
    return true;
  });
}

/** Clear the entire action history. */
export async function clearUndoHistory(): Promise<void> {
  await serializeHistoryWrite(() => saveUndoHistory({ actions: [], maxSize: MAX_UNDO_SIZE }));
}

/** Render a timestamp as a coarse relative-time string, such as `just now` or `3 hours ago`. */
export function formatActionTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (seconds < 60) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes !== 1 ? 's' : ''} ago`;
  if (hours < 24) return `${hours} hour${hours !== 1 ? 's' : ''} ago`;
  return `${days} day${days !== 1 ? 's' : ''} ago`;
}
