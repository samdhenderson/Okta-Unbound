import { describe, expect, it } from 'vitest';
import { filterRuns, groupRuns } from './historyRuns';
import type { UndoAction } from '../../../shared/undoTypes';
import type { UseUndoActionReturn } from '../../hooks/useUndoAction';

const entry = (id: string, groupName: string, extra: Partial<UndoAction> = {}): UndoAction => ({
  id,
  type: 'ADD_USER_TO_GROUP',
  timestamp: 1,
  description: `Added Ada to ${groupName}`,
  status: 'completed',
  metadata: {
    type: 'ADD_USER_TO_GROUP',
    userId: '00uFAKE1',
    userEmail: 'user@example.com',
    userName: 'Ada',
    groupId: `00gFAKE${id}`,
    groupName,
  },
  ...extra,
});

/** Undoable exactly when the entry's id says so — the verdict is the evidence. */
const undoability: UseUndoActionReturn['undoability'] = (action) =>
  action.id.startsWith('u')
    ? { undoable: true, restorable: 1, total: 1 }
    : { undoable: false, code: 'group-addition' };

describe('groupRuns', () => {
  it('folds entries sharing a runId into one run at the newest entry’s place', () => {
    const runs = groupRuns([
      entry('a', 'One', { runId: 'r1' }),
      entry('b', 'Two'),
      entry('c', 'Three', { runId: 'r1' }),
    ]);

    expect(runs.map((run) => [run.key, run.actions.map((a) => a.id)])).toEqual([
      ['r1', ['a', 'c']],
      ['b', ['b']],
    ]);
  });
});

describe('filterRuns', () => {
  const runs = groupRuns([
    entry('u1', 'Berlin'),
    entry('x1', 'Austin', { runId: 'r1' }),
    entry('x2', 'Contractors', { runId: 'r1', status: 'failed' }),
  ]);

  it('keeps every run with no query and the All axis', () => {
    expect(filterRuns(runs, '  ', 'all', undoability)).toHaveLength(2);
  });

  it('reads the verdict for Undoable, and the status for Failed', () => {
    expect(filterRuns(runs, '', 'undoable', undoability).map((r) => r.key)).toEqual(['u1']);
    const failed = filterRuns(runs, '', 'failed', undoability);
    expect(failed.map((r) => r.actions.map((a) => a.id))).toEqual([['x2']]);
  });

  it('matches stored names and ids, case-insensitively, and narrows a run to its matches', () => {
    expect(
      filterRuns(runs, 'AUSTIN', 'all', undoability).map((r) => r.actions.map((a) => a.id)),
    ).toEqual([['x1']]);
    expect(filterRuns(runs, '00gFAKEu1', 'all', undoability).map((r) => r.key)).toEqual(['u1']);
  });
});
