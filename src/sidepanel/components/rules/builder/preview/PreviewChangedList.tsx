/**
 * @module sidepanel/components/rules/builder/preview/PreviewChangedList
 * @description The first people whose membership of a target group would change,
 * each expandable to the clause ledger for the draft condition — the evidence for
 * why they join or leave.
 *
 * The heading states the total only when it is known (`Showing the first 20 of
 * 312 changes`); otherwise it says how many are listed and why no total is
 * stated. A list is never presented as a population.
 *
 * The ledger is handed no group list: none was read for these users, so a
 * group-membership clause reads "not evaluated" rather than failing.
 */
import React, { useId, useState } from 'react';
import {
  Badge,
  Button,
  ClauseLedger,
  EntityLink,
  ListRow,
  type GroupNameResolver,
} from '../../../shared';
import type { MembershipChange } from '../../../../../shared/rules/builder/preview/previewInputs';
import type { OktaUser } from '../../../../../shared/types';
import { userDisplayName } from '../../../../../shared/utils/userDisplay';
import type { PreviewOutcome } from './previewOutcome';
import { changedHeading } from './previewCopy';

/** Props for {@link PreviewChangedList}. */
export interface PreviewChangedListProps {
  /** The first changes and their total, when known. */
  changed: PreviewOutcome['changed'];
  /** The users the sample names, by id. **PII:** rendered, never logged. */
  sampleUsers: ReadonlyMap<string, OktaUser>;
  /** The draft condition the changes were decided against. Untrusted. */
  expression: string;
  /** Names group ids in the rows and the ledger. */
  resolveGroupName?: GroupNameResolver;
}

/** One person, their change, and the ledger behind it. */
const ChangedRow: React.FC<{
  change: MembershipChange;
  user: OktaUser | undefined;
  expression: string;
  resolveGroupName?: GroupNameResolver;
}> = ({ change, user, expression, resolveGroupName }) => {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const name = user ? userDisplayName(user) : change.userId;
  const joins = change.change === 'join';
  return (
    <ListRow
      as="li"
      density="compact"
      body={
        user ? (
          <div id={bodyId} className="disclose" data-open={open} inert={!open || undefined}>
            <div>
              <div className="border-t border-neutral-200 px-(--sp-row-x) pb-(--sp-row-y) pt-2">
                {open && (
                  <ClauseLedger
                    expression={expression}
                    user={user}
                    resolveGroupName={resolveGroupName}
                  />
                )}
              </div>
            </div>
          </div>
        ) : undefined
      }
    >
      <div className="flex items-start gap-(--sp-inline)">
        <div className="min-w-0 flex-1">
          <p data-row-primary className="truncate text-sm font-semibold text-neutral-900">
            {name}
          </p>
          {user && (
            <p className="truncate font-mono text-xs text-neutral-500">{user.profile.login}</p>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-(--sp-inline)">
            <Badge variant={joins ? 'success' : 'danger'}>{joins ? 'Joins' : 'Leaves'}</Badge>
            <EntityLink
              type="group"
              id={change.groupId}
              name={resolveGroupName?.(change.groupId)}
            />
          </div>
        </div>
        {user && (
          <Button
            variant="link"
            size="sm"
            expanded={open}
            controls={bodyId}
            ariaLabel={`Why ${name} ${joins ? 'joins' : 'leaves'}`}
            onClick={() => setOpen((value) => !value)}
          >
            Why
          </Button>
        )}
      </div>
    </ListRow>
  );
};

/**
 * The changed-people sample.
 *
 * @param props - See {@link PreviewChangedListProps}.
 */
const PreviewChangedList: React.FC<PreviewChangedListProps> = ({
  changed,
  sampleUsers,
  expression,
  resolveGroupName,
}) => (
  <div className="space-y-2">
    <p className="text-sm text-neutral-700">
      {changedHeading(changed.sample.length, changed.total)}
    </p>
    {changed.sample.length > 0 && (
      <ul className="space-y-3">
        {changed.sample.map((change) => (
          <ChangedRow
            key={`${change.groupId}:${change.userId}:${change.change}`}
            change={change}
            user={sampleUsers.get(change.userId)}
            expression={expression}
            resolveGroupName={resolveGroupName}
          />
        ))}
      </ul>
    )}
  </div>
);

export default PreviewChangedList;
