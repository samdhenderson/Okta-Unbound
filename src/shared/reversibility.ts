/**
 * @module shared/reversibility
 * @description What each recorded write can and cannot take back, as data. It is the one source
 * both History and every confirm read.
 *
 * @remarks
 * - Two tables keyed on the same closed union, so they cannot drift apart and a new
 *   {@link ActionType} breaks the build until someone writes down what undoing it would mean.
 * - {@link NOT_UNDOABLE_TYPE} and {@link NOT_UNDOABLE_STATUS} say why History refuses to undo an
 *   entry, as a typed {@link NotUndoableCode}. The row's short and long sentences are in
 *   {@link NOT_UNDOABLE_TEXT}. They are read by `hooks/useUndoAction` and the History rows, and
 *   nothing decides anything from the copy.
 * - {@link CONFIRM_REVERSAL} is the one sentence a confirm states **before** the write, through
 *   {@link reversibilityLine}. A surface never hand-writes its own "cannot be undone": it
 *   declares which entry it records, and the line follows from that.
 * - {@link writeTone} is the one rule for the confirm control's colour. `danger` marks the
 *   press that writes something away (a removal, a stop, a write with no prior state to put
 *   back) and nothing else. It is computed from two declared codes, never chosen per surface and
 *   never read off a sentence.
 *
 * @see docs/selection-verbs.md
 */
import type { ActionType, UndoAction } from './undoTypes';

/**
 * A write this app performs that History does not record: it is kept in the
 * audit trail only. Named here so its reversal is declared like every other
 * write's rather than written by hand at the confirm.
 */
export type UnrecordedWrite = 'CREATE_RULE';

/** Everything a write may declare it records: a History entry type, or an unrecorded write. */
export type ReversibleAs = ActionType | UnrecordedWrite;

/**
 * How a write can be taken back.
 *
 * - `undoable`: History keeps what it replaced, and Undo there writes it back.
 * - `new-run`: no restore; reversing it is a fresh write with its own
 *   confirmation, and not a mirror image of this one.
 * - `none`: nothing to put back at any cost: Okta returns no prior value (a
 *   password), or the prior entities are gone (merged-away rules).
 */
export type Reversibility = 'undoable' | 'new-run' | 'none';

/** The reversibility class of every write. A `Record`, so a new type cannot default. */
export const REVERSIBILITY: Record<ReversibleAs, Reversibility> = {
  UPDATE_USER_PROFILE: 'undoable',
  BULK_UPDATE_USER_PROFILE: 'undoable',
  UPDATE_RULE_TARGETS: 'undoable',
  UPDATE_RULE_CONDITION: 'undoable',
  REMOVE_USER_FROM_GROUP: 'new-run',
  ADD_USER_TO_GROUP: 'new-run',
  BULK_REMOVE_USERS_FROM_GROUP: 'new-run',
  BULK_ADD_USERS_TO_GROUP: 'new-run',
  ACTIVATE_RULE: 'new-run',
  DEACTIVATE_RULE: 'new-run',
  CREATE_RULE: 'new-run',
  CONSOLIDATE_RULE: 'none',
  CHANGE_USER_PASSWORD: 'none',
};

/** The action types History refuses to undo. */
export type NotUndoableType = Exclude<
  ActionType,
  | 'UPDATE_USER_PROFILE'
  | 'BULK_UPDATE_USER_PROFILE'
  | 'UPDATE_RULE_TARGETS'
  | 'UPDATE_RULE_CONDITION'
>;

/**
 * Why an entry cannot be undone. One code per type with no undo path, one per
 * lifecycle status that rules an undo out, and four for entries whose type has an
 * undo but whose captured state does not support one.
 */
export type NotUndoableCode =
  | 'group-removal'
  | 'group-addition'
  | 'bulk-removal'
  | 'bulk-addition'
  | 'rule-activation'
  | 'rule-deactivation'
  | 'rule-merge'
  | 'password-change'
  | 'already-undone'
  | 'write-failed'
  | 'outcome-unknown'
  | 'nothing-captured'
  | 'nothing-captured-bulk'
  | 'restore-has-no-undo'
  | 'no-previous-condition';

/**
 * The code for each action type that has no undo path.
 *
 * A `Record` keyed on the excluded `ActionType`s, never a `switch` with a
 * `default:`: a default arm would silently classify a newly added mutating
 * operation as "not undoable". Adding an `ActionType` member breaks the build here
 * until someone writes down what undoing it would mean.
 */
export const NOT_UNDOABLE_TYPE: Record<NotUndoableType, NotUndoableCode> = {
  REMOVE_USER_FROM_GROUP: 'group-removal',
  ADD_USER_TO_GROUP: 'group-addition',
  BULK_REMOVE_USERS_FROM_GROUP: 'bulk-removal',
  BULK_ADD_USERS_TO_GROUP: 'bulk-addition',
  ACTIVATE_RULE: 'rule-activation',
  DEACTIVATE_RULE: 'rule-deactivation',
  CONSOLIDATE_RULE: 'rule-merge',
  CHANGE_USER_PASSWORD: 'password-change',
};

/** The code for an entry whose own lifecycle rules an undo out. */
export const NOT_UNDOABLE_STATUS: Record<
  Exclude<UndoAction['status'], 'completed'>,
  NotUndoableCode
> = {
  undone: 'already-undone',
  failed: 'write-failed',
  partial: 'outcome-unknown',
};

/** The two sentences a code renders as. */
interface NotUndoableText {
  /** On the row, after "Not undoable · ". Lower-case, no full stop. */
  readonly short: string;
  /** In the row's details: the whole reason. */
  readonly long: string;
}

/** Copy for every {@link NotUndoableCode}. */
export const NOT_UNDOABLE_TEXT: Record<NotUndoableCode, NotUndoableText> = {
  'group-removal': {
    short: 'a re-add is a new membership',
    long:
      'Group removals cannot be undone here. Re-adding the user would record a direct membership, ' +
      'which is not necessarily how they held the group before.',
  },
  'group-addition': {
    short: 'a removal can strip rule access',
    long:
      'Group additions cannot be undone here. Removing the user again could strip access a rule has ' +
      'since granted independently.',
  },
  'bulk-removal': {
    short: 're-adding is a new bulk run',
    long:
      'Bulk removals cannot be undone here. Re-adding every user is a new bulk operation with its ' +
      'own cost and confirmation, not a restore.',
  },
  'bulk-addition': {
    short: 'removing is a new bulk run',
    long:
      'Bulk additions cannot be undone here. Removing every user again is a new bulk operation with ' +
      'its own cost and confirmation, not a restore.',
  },
  'rule-activation': {
    short: 'its memberships stay',
    long:
      'Rule activations cannot be undone here. Deactivating the rule does not recall the memberships ' +
      'it granted while it was active.',
  },
  'rule-deactivation': {
    short: 'reactivating re-evaluates everyone',
    long:
      'Rule deactivations cannot be undone here. Reactivating the rule re-evaluates it against every ' +
      'user, which is a new operation rather than a restore.',
  },
  'rule-merge': {
    short: 'a recreated rule gets a new id',
    long:
      'Rule merges cannot be undone here. The retired rules would have to be recreated, and a ' +
      'recreated rule gets a new id.',
  },
  // The only code whose reason is a fact about Okta rather than about what a
  // reversal would mean. See `docs/adr/0009-a-write-with-no-prior-state.md`.
  'password-change': {
    short: 'Okta returns no password',
    long:
      'Password changes cannot be undone. Okta never returns a password, so no previous value was ' +
      'captured and none can be restored — set a new one instead.',
  },
  'already-undone': {
    short: 'already undone',
    long: 'This action has already been undone.',
  },
  'write-failed': {
    short: 'the write failed',
    long: 'This action failed, so there is nothing to put back.',
  },
  'outcome-unknown': {
    short: 'the outcome is unknown',
    long:
      'This write was never confirmed, so we do not know which values it actually set — and ' +
      'therefore cannot know what to restore.',
  },
  'nothing-captured': {
    short: 'no previous values captured',
    long: 'No previous values were captured for this edit, so there is nothing to restore.',
  },
  'nothing-captured-bulk': {
    short: 'no previous values captured',
    long: 'No previous values were captured for this run, so there is nothing to restore.',
  },
  'restore-has-no-undo': {
    short: 'a restore has no single value',
    long: 'This entry restored each user to their own previous value, so there is no single value to check against and no undo to offer. Run the verb again to set them all afresh.',
  },
  'no-previous-condition': {
    short: 'no previous condition recorded',
    long: 'The edit recorded no previous condition, so there is nothing to restore.',
  },
};

/**
 * The confirm's one sentence on whether, and how, a write can be reversed,
 * stated before the press, in the present tense, beside the control.
 *
 * Keyed on the same union as {@link REVERSIBILITY}, so every write a confirm can
 * offer has exactly one line and no surface writes its own.
 */
export const CONFIRM_REVERSAL: Record<ReversibleAs, string> = {
  UPDATE_USER_PROFILE:
    'Undoable: History keeps the values this replaces, and Undo there puts them back.',
  BULK_UPDATE_USER_PROFILE:
    'Undoable: History keeps the values this replaces, and Undo there puts them back.',
  UPDATE_RULE_TARGETS:
    'Undoable: History keeps the groups this replaces, and Undo there puts them back.',
  UPDATE_RULE_CONDITION:
    'Undoable: History keeps the definition this replaces, and Undo there puts it back.',
  REMOVE_USER_FROM_GROUP:
    'Not undoable here. Adding them back records a direct membership, whatever kind they held before.',
  ADD_USER_TO_GROUP:
    'Not undoable here. Removing them again can remove access a rule has since granted.',
  BULK_REMOVE_USERS_FROM_GROUP:
    'Not undoable here. Putting them back is a new add with its own confirmation, recorded as direct memberships.',
  BULK_ADD_USERS_TO_GROUP:
    'Not undoable here. Removing them again is a new run with its own confirmation, and can remove access a rule has since granted.',
  ACTIVATE_RULE:
    'Turning a rule on cannot be undone from here: turning it off again does not recall the memberships it granted while it was on.',
  DEACTIVATE_RULE:
    'Turning a rule off cannot be undone from here: turning it back on re-evaluates it against every user, which is a new run with its own cost and confirmation, not a restore.',
  CREATE_RULE:
    'Creating a rule is recorded in the audit trail, not History. Removing it again is a delete in Okta.',
  CONSOLIDATE_RULE: 'This cannot be undone from here. A restored rule gets a new id.',
  CHANGE_USER_PASSWORD:
    'Not undoable. Okta never returns a password, so there is no previous one to put back.',
};

/**
 * The confirm's reversibility sentence for a write that records `as`.
 *
 * @param as - What the write records. See {@link ReversibleAs}.
 * @returns One sentence, never empty.
 */
export function reversibilityLine(as: ReversibleAs): string {
  return CONFIRM_REVERSAL[as];
}

/**
 * What a write does to the thing it acts on, from the reader's side. A **code**:
 * {@link writeTone} reads it, no copy does.
 *
 * - `adds`: grants something (a membership, a rule turned on, a new rule).
 * - `changes`: rewrites a value in place (an attribute, a rule's groups).
 * - `removes`: takes something away (a membership).
 * - `stops`: switches something off (a rule turned off).
 */
export type WriteEffect = 'adds' | 'changes' | 'removes' | 'stops';

/** The confirm control's colour. */
export type WriteTone = 'primary' | 'danger';

/**
 * The confirm control's tone, from two declared codes.
 *
 * `danger` when the write takes something away (`removes`, `stops`) or leaves
 * nothing to put back (`none`); `primary` otherwise. A reversible change dressed
 * as an irreversible one teaches the reader to skim the `danger` that matters.
 *
 * Only the **confirm** press is ever painted by this. A control that opens a
 * confirm writes nothing, so it is never `danger` (`docs/selection-verbs.md`).
 *
 * @param effect - What the write does. See {@link WriteEffect}.
 * @param as - What it records. See {@link ReversibleAs}.
 */
export function writeTone(effect: WriteEffect, as: ReversibleAs): WriteTone {
  if (REVERSIBILITY[as] === 'none') return 'danger';
  return effect === 'removes' || effect === 'stops' ? 'danger' : 'primary';
}
