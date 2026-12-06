/**
 * @module sidepanel/components/entityActivity/doneBy/DoneByLists
 * @description The Done-by picture's moment content: the people, groups, apps,
 * and rules, policies and settings a person's actions named, each a history
 * list whose rows open their page and, for people, groups and apps, tick into the
 * selection. What the selected stop names leads, under *Named here*.
 *
 * @remarks
 * - A group's row adds its member count from the org snapshot, stated with when the snapshot
 *   read it, and offers one read of the apps it grants, stated as today's.
 * - Neither is ever stated as what the group held when the change was made.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { Button, EntityLink } from '../../shared';
import { instrumentWhen as when } from '../../../activity/instrument';
import type { GroupAssignedApp } from '../../../hooks/useOktaApi/appProfileOperations';
import HistoryList from '../HistoryList';
import { counted, type HistoryRowFacts } from '../history';
import { DONE_BY_PILLS, type DoneByList } from './doneByHistory';

/** One group's apps, as far as they have been read. */
export type GroupAppsRead =
  | { kind: 'reading' }
  | { kind: 'read'; apps: readonly GroupAssignedApp[] }
  | { kind: 'forbidden' }
  | { kind: 'failed' };

/** Props for {@link DoneByLists}. */
export interface DoneByListsProps {
  /** The lists that have rows, from `doneByLists`. */
  lists: readonly DoneByList[];
  /** What the rows belong to; a new key starts every list over. */
  momentKey: string;
  /** Member counts from the org snapshot, by group id. */
  counts: ReadonlyMap<string, number>;
  /** When the snapshot last read every group, epoch ms. */
  walkedAt: number | null;
  /** Each group's apps, as far as they have been read. */
  groupApps: Readonly<Record<string, GroupAppsRead>>;
  /** Read a group's apps; omitted when no Okta tab is connected. */
  onReadGroupApps?: (groupId: string) => void;
}

/** A group's members when the snapshot read them, or why they are not stated. */
function membersLine(
  id: string,
  counts: ReadonlyMap<string, number>,
  walkedAt: number | null,
): string {
  const count = counts.get(id);
  if (count === undefined) return 'Member count not in the org snapshot.';
  const members = counted(count, ['member', 'members']);
  return walkedAt === null
    ? `${members} in the org snapshot.`
    : `${members} when the org snapshot read every group, ${when(walkedAt)}.`;
}

/** A group's apps today, the read that states them, or why they are not stated. */
const GroupApps: React.FC<{
  row: HistoryRowFacts;
  read: GroupAppsRead | undefined;
  onRead?: (groupId: string) => void;
}> = ({ row, read, onRead }) => {
  if (read?.kind === 'read') {
    if (read.apps.length === 0) return <p>Today it grants no apps.</p>;
    return (
      <div className="flex flex-wrap items-center gap-(--sp-inline)">
        <span>Today it grants</span>
        {read.apps.map((app) => (
          <EntityLink
            key={app.id}
            type="app"
            id={app.id}
            name={app.label ?? undefined}
            unresolvedLabel={app.label === null ? 'Label not sent' : undefined}
            unresolvedReason="Okta sent no label for this app, only its id."
          />
        ))}
      </div>
    );
  }
  if (read?.kind === 'forbidden') {
    return <p>Okta refused the read: your admin role cannot read which apps it grants.</p>;
  }
  if (!onRead) return null;
  return (
    <div className="flex flex-wrap items-center gap-(--sp-inline)">
      <Button
        variant="ghost"
        size="sm"
        onClick={() => onRead(row.id)}
        loading={read?.kind === 'reading'}
        disabled={read?.kind === 'reading'}
        ariaLabel={`Read apps ${row.name ?? 'this group'} grants`}
      >
        Read apps
      </Button>
      <span>1 read.</span>
      <p role="status" className={`w-full ${read?.kind === 'failed' ? 'text-danger-text' : ''}`}>
        {read?.kind === 'reading'
          ? 'Reading…'
          : read?.kind === 'failed'
            ? 'The read failed; nothing was added.'
            : ''}
      </p>
    </div>
  );
};

/** The lists. */
const DoneByLists: React.FC<DoneByListsProps> = ({
  lists,
  momentKey,
  counts,
  walkedAt,
  groupApps,
  onReadGroupApps,
}) => {
  if (lists.length === 0)
    return (
      <p className="text-sm text-neutral-800">
        The actions read name no other person, group, app or setting.
      </p>
    );
  return (
    <>
      {lists.map((list) => (
        <HistoryList
          key={list.lane}
          heading={list.heading}
          momentKey={momentKey}
          type={list.type}
          rows={list.rows}
          noun={list.noun}
          pills={DONE_BY_PILLS}
          summary={list.summary}
          selectable={list.selectable}
          extra={
            list.lane === 'groups'
              ? (row) => (
                  <div className="text-xs text-neutral-600">
                    <p>{membersLine(row.id, counts, walkedAt)}</p>
                    <GroupApps row={row} read={groupApps[row.id]} onRead={onReadGroupApps} />
                  </div>
                )
              : undefined
          }
        />
      ))}
    </>
  );
};

export default DoneByLists;
