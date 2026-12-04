/**
 * Spine's one rule about the Start here marker: it marks the first row of the
 * generic list, and never a row that carries the subject's name — the name is
 * the row's most important word and must not give up room to a teaching mark.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import TaskSpine from './TaskSpine';
import {
  TASK_KINDS,
  tasksFor,
  type SubjectRef,
  type TaskCapabilities,
  type TaskKind,
} from './taskRegistry';

const CAPS: TaskCapabilities = {
  canNavigateTo: () => true,
  canDraftRule: () => true,
  canOpenUsersReport: () => true,
};
const FACTS = {
  memberCount: null,
  groupType: null,
};
const ADA: SubjectRef = { kind: 'user', id: '00uFAKE0000000000001', name: 'Ada Lovelace' };
const ENG: SubjectRef = { kind: 'group', id: '00gFAKE0000000000001', name: 'Engineering' };

function renderSpine(kind: TaskKind, subject: SubjectRef | null) {
  return render(
    <TaskSpine
      kind={kind}
      onKindChange={vi.fn()}
      view={tasksFor(kind, subject, FACTS, CAPS)}
      subjectName={subject?.name ?? null}
      plain={false}
      onPress={vi.fn()}
      openRowId={null}
      rowRef={() => () => {}}
      describedBy="contract"
    />,
  );
}

describe('TaskSpine’s Start here marker', () => {
  it('marks the first row of every kind with no subject in use', () => {
    for (const kind of TASK_KINDS) {
      const { unmount } = renderSpine(kind, null);
      const rows = within(screen.getByRole('tabpanel')).getAllByRole('button');
      expect(rows[0]).toHaveTextContent('Start here');
      expect(screen.getAllByText('Start here')).toHaveLength(1);
      unmount();
    }
  });

  it('never marks a row that carries the subject’s name, on any kind', () => {
    for (const subject of [ADA, ENG]) {
      for (const kind of TASK_KINDS) {
        const { unmount } = renderSpine(kind, subject);
        const marked = within(screen.getByRole('tabpanel'))
          .queryAllByRole('button')
          .filter((row) => row.textContent?.includes('Start here'));
        for (const row of marked) {
          expect(row.textContent).not.toContain(subject.name);
        }
        unmount();
      }
    }
  });

  it('still marks the generic first row of a kind the subject does not touch', () => {
    renderSpine('apps', ENG);
    const rows = within(screen.getByRole('tabpanel')).getAllByRole('button');
    expect(rows[0]).toHaveTextContent('View who gets an app');
    expect(rows[0]).toHaveTextContent('Start here');
  });
});
