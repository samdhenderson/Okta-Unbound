/**
 * @module shared/reversibility.test
 * @description The tone rule and the confirm sentences, against the table the
 * design review approved: `danger` marks the press that writes something away,
 * and nothing else.
 */
import { describe, expect, it } from 'vitest';
import {
  CONFIRM_REVERSAL,
  REVERSIBILITY,
  reversibilityLine,
  writeTone,
  type ReversibleAs,
} from './reversibility';

describe('writeTone', () => {
  it('confirms an add of a new-run write in primary', () => {
    expect(writeTone('adds', 'BULK_ADD_USERS_TO_GROUP')).toBe('primary');
    expect(writeTone('adds', 'ACTIVATE_RULE')).toBe('primary');
    expect(writeTone('adds', 'CREATE_RULE')).toBe('primary');
  });

  it('confirms an undoable change in primary', () => {
    expect(writeTone('changes', 'BULK_UPDATE_USER_PROFILE')).toBe('primary');
    expect(writeTone('changes', 'UPDATE_RULE_TARGETS')).toBe('primary');
    expect(writeTone('changes', 'UPDATE_RULE_CONDITION')).toBe('primary');
  });

  it('confirms a removal and a stop in danger', () => {
    expect(writeTone('removes', 'BULK_REMOVE_USERS_FROM_GROUP')).toBe('danger');
    expect(writeTone('removes', 'REMOVE_USER_FROM_GROUP')).toBe('danger');
    expect(writeTone('stops', 'DEACTIVATE_RULE')).toBe('danger');
  });

  it('confirms a write with nothing to put back in danger, whatever it does', () => {
    expect(writeTone('changes', 'CONSOLIDATE_RULE')).toBe('danger');
    expect(writeTone('changes', 'CHANGE_USER_PASSWORD')).toBe('danger');
  });
});

describe('reversibilityLine', () => {
  const every = Object.keys(REVERSIBILITY) as ReversibleAs[];

  it('has one sentence for every write', () => {
    expect(Object.keys(CONFIRM_REVERSAL).sort()).toEqual([...every].sort());
    for (const as of every) expect(reversibilityLine(as).length).toBeGreaterThan(0);
  });

  it('promises an undo only for the writes History can undo', () => {
    for (const as of every) {
      const promisesUndo = /^Undoable/.test(reversibilityLine(as));
      expect(promisesUndo, as).toBe(REVERSIBILITY[as] === 'undoable');
    }
  });
});
