/**
 * @module guide/chapters/parts/homeSpine
 * @description Home's spine as the guide shows it: the real `TaskSpine`, its rows from the
 * real task registry, and the real foot chip, fed the demo org instead of a hook.
 *
 * @remarks
 * - `useHomeSubject` reads a group's member count from Okta, which the frame rule forbids,
 *   so the count comes from the demo org and the subject's verbs are local state.
 * - A press goes nowhere: a guide frame is read, not run.
 * - The Launchpad chapter shares this spine, so the Home a launchpad opens over is the one
 *   the Home chapter explains.
 *
 * @see docs/guide.md
 */
import React, { useId, useState } from 'react';
import TaskSpine from '../../../sidepanel/components/home/spine/TaskSpine';
import SubjectFoot from '../../../sidepanel/components/home/spine/SubjectFoot';
import ContractLine from '../../../sidepanel/components/home/spine/ContractLine';
import {
  SUBJECT_TASK_KIND,
  tasksFor,
  type SubjectRef,
  type TaskCapabilities,
  type TaskKind,
} from '../../../sidepanel/components/home/spine/taskRegistry';
import type { HomeSubject } from '../../../sidepanel/hooks/useHomeSubject';
import { currentGroupsById } from '../../../sidepanel/demo/snapshot';
import { DEMO_ORIGIN } from '../../../sidepanel/demo/org';

/** Everything the panel can open, as the shell registers it. */
const CAPS: TaskCapabilities = {
  canNavigateTo: () => true,
  canDraftRule: () => true,
  canOpenUsersReport: () => true,
};

/**
 * A demo group's member count, as `expand=stats` reports it. The panel reads it
 * from Okta, which the frame rule forbids here (`docs/guide.md`).
 */
function demoMemberCount(groupId: string): number | null {
  return currentGroupsById().get(groupId)?._embedded?.stats?.usersCount ?? null;
}

const noop = () => {};

/** Props for {@link GuideSpine}. */
export interface GuideSpineProps {
  /** The kind the frame opens on. */
  initialKind?: TaskKind;
  /** The Okta tab's user or group, offered by the chip. */
  offer?: SubjectRef | null;
  /** A subject already in use when the frame opens. */
  subject?: SubjectRef | null;
}

/**
 * The spine and its contract line. The kinds switch, the chip's panel opens, and Use here
 * and Stop using change the rows.
 */
const GuideSpine: React.FC<GuideSpineProps> = ({
  initialKind = 'users',
  offer = null,
  subject: initialSubject = null,
}) => {
  const [kind, setKind] = useState<TaskKind>(initialKind);
  const [subject, setSubject] = useState<SubjectRef | null>(initialSubject);
  const contractId = `${useId()}-contract`;
  const memberCount = subject?.kind === 'group' ? demoMemberCount(subject.id) : null;
  const groupType =
    subject?.kind === 'group' ? (currentGroupsById().get(subject.id)?.type ?? null) : null;
  const shownOffer = offer && offer.id !== subject?.id ? offer : null;

  const home: HomeSubject = {
    subject,
    offer: shownOffer,
    moved: subject !== null && shownOffer !== null,
    offerIsFree: shownOffer?.kind !== 'group',
    facts: { loading: false, memberCount, groupType },
    use: () => {
      if (!shownOffer) return;
      setSubject(shownOffer);
      setKind(SUBJECT_TASK_KIND[shownOffer.kind]);
    },
    stop: () => setSubject(null),
  };

  return (
    <div className="space-y-3">
      <TaskSpine
        kind={kind}
        onKindChange={setKind}
        view={tasksFor(kind, subject, { memberCount, groupType }, CAPS)}
        subjectName={subject?.name ?? null}
        plain={false}
        onPress={noop}
        openRowId={null}
        rowRef={() => noop}
        describedBy={contractId}
        foot={
          <SubjectFoot
            home={home}
            host={new URL(DEMO_ORIGIN).host}
            onOpenPage={noop}
            onChipGone={noop}
          />
        }
      />
      <ContractLine id={contractId} state="live" />
    </div>
  );
};

export default GuideSpine;
