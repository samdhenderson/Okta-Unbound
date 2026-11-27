/**
 * @module sidepanel/components/apps/profiles/CantMoveSection
 * @description *Can't move as-is*: one collapsed row counting the people no
 * group fits exactly. Opened, it shows the groups they are one attribute away
 * from — with the diff list and why no add is offered — then the
 * configurations nothing fits, then anyone who could not be compared.
 *
 * No add is offered for a near match: joining would change the attribute that
 * differs, which is a change to someone's access the reader did not ask for.
 */
import React from 'react';
import { DetailSection, ListRow } from '../../shared';
import { pluralize } from '@/shared/utils/plural';
import ClusterList from './ClusterList';
import GroupName from './GroupName';
import ProfileUserList from './ProfileUserList';
import type { ClusterRow, NearGroup, NearUser, WithheldBucket } from './profilesModel';
import { groupSideText, unknownCauseText, valueText } from './profilesText';

/** Props for {@link CantMoveSection}. */
export interface CantMoveSectionProps {
  /** Groups one attribute away, largest first. */
  near: readonly NearGroup[];
  /** Distinct people near a group. */
  nearCount: number;
  /** Clusters holding someone nothing fits. */
  noFit: readonly ClusterRow[];
  /** Distinct people nothing fits. */
  noFitCount: number;
  /** People whose outcome could not be decided. */
  withheld: readonly WithheldBucket[];
  /** Every compared attribute's name, for the *Matched* line. */
  compared: readonly string[];
  /** Names a group id from the snapshot. */
  resolveGroupName: (groupId: string) => string | undefined;
  /** An attribute's display title. */
  attributeTitle: (name: string) => string;
}

/** A sub-heading inside the section. */
const SubHeading: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h3 className="text-sm font-semibold text-neutral-900">{children}</h3>
);

/**
 * Who can't move, and why.
 *
 * @param props - See {@link CantMoveSectionProps}.
 */
const CantMoveSection: React.FC<CantMoveSectionProps> = ({
  near,
  nearCount,
  noFit,
  noFitCount,
  withheld,
  compared,
  resolveGroupName,
  attributeTitle,
}) => {
  const total = nearCount + noFitCount;
  const notCompared = withheld.reduce((sum, bucket) => sum + bucket.users.length, 0);
  const summary = [
    total > 0 ? `${pluralize(total, 'user')} no group fits exactly` : null,
    notCompared > 0 ? `${pluralize(notCompared, 'user')} could not be compared` : null,
  ]
    .filter(Boolean)
    .join('; ');
  const titles = (names: readonly string[]) => names.map(attributeTitle).join(', ');
  const diffLine = (entry: NearUser) => (
    <p className="text-xs text-neutral-600">
      Has <span className="font-mono">{valueText(entry.diff.userValue)}</span>; the group gives{' '}
      <span className="font-mono">{groupSideText(entry.diff.groupValue)}</span>
    </p>
  );

  return (
    <DetailSection
      title="Can't move as-is"
      collapsible
      defaultOpen={false}
      summary={<p className="text-sm text-neutral-700">{summary}.</p>}
    >
      <div className="space-y-(--sp-rung)">
        {near.length > 0 && (
          <div className="space-y-(--sp-field)">
            <SubHeading>One attribute away ({pluralize(nearCount, 'user')})</SubHeading>
            {near.length > 1 && (
              <p className="text-xs text-neutral-600">
                Counts are per group: someone near two groups is listed under each.
              </p>
            )}
            <ul aria-label="Groups people are one attribute away from" className="space-y-3">
              {near.map((group) => {
                const changed = group.attributes;
                const matched = compared.filter((name) => !changed.includes(name));
                const where =
                  group.groupId === null ? (
                    'The groups they are already in'
                  ) : (
                    <GroupName groupId={group.groupId} resolveGroupName={resolveGroupName} />
                  );
                return (
                  <ListRow as="li" key={group.groupId ?? 'held'} density="comfortable">
                    <div className="min-w-0 space-y-(--sp-field)">
                      <p className="text-sm font-semibold text-neutral-900">
                        {where}
                        <span className="ml-(--sp-inline) text-xs font-normal text-neutral-600">
                          {pluralize(group.users.length, 'user')}
                        </span>
                      </p>
                      {matched.length > 0 && (
                        <p className="text-xs text-neutral-600">Matched: {titles(matched)}.</p>
                      )}
                      <p className="text-xs text-neutral-700">
                        No add offered: joining changes their {titles(changed)}.
                      </p>
                      <ProfileUserList
                        users={group.users.map((entry) => entry.user)}
                        label={`Users one attribute away from ${
                          group.groupId === null
                            ? 'their groups'
                            : (resolveGroupName(group.groupId) ?? 'this group')
                        }`}
                        detail={(user) => {
                          const entry = group.users.find(
                            (candidate) => candidate.user.id === user.id,
                          );
                          return entry ? diffLine(entry) : null;
                        }}
                      />
                    </div>
                  </ListRow>
                );
              })}
            </ul>
          </div>
        )}

        {noFit.length > 0 && (
          <div className="space-y-(--sp-field)">
            <SubHeading>No group fits ({pluralize(noFitCount, 'user')})</SubHeading>
            <ClusterList
              rows={noFit}
              label="Configurations no group fits"
              attributeTitle={attributeTitle}
            />
          </div>
        )}

        {withheld.length > 0 && (
          <div className="space-y-(--sp-field)">
            <SubHeading>Not compared</SubHeading>
            {withheld.map((bucket) => (
              <div key={`${bucket.attribute}:${bucket.cause}`} className="space-y-(--sp-field)">
                <p className="text-xs text-neutral-700">
                  {pluralize(bucket.users.length, 'user')}: {attributeTitle(bucket.attribute)} could
                  not be compared because {unknownCauseText(bucket.cause)}.
                </p>
                <ProfileUserList
                  users={bucket.users}
                  label={`Users whose ${attributeTitle(bucket.attribute)} could not be compared`}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </DetailSection>
  );
};

export default CantMoveSection;
