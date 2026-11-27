/**
 * @module sidepanel/components/apps/profiles/CoveredSection
 * @description *Already covered by a group*: the people whose individual
 * assignment holds exactly the profile the groups they are already in would
 * give them — per group (or set of groups), with the hand-off to convert.
 *
 * **Convert is a hand-off, not a write.** Okta documents no API that turns a
 * direct assignment into a group one; the Admin Console's *Convert assignments*
 * does it. So the action is an `OpenInOktaLink` to the app's Assignments tab,
 * built from the validated origin, app id and app type key, and nothing is
 * written from here.
 */
import React from 'react';
import { DetailSection, ListRow, OpenInOktaLink } from '../../shared';
import { pluralize } from '@/shared/utils/plural';
import GroupName from './GroupName';
import ProfileUserList from './ProfileUserList';
import type { CoveredSet } from './profilesModel';

/** The app the Convert hand-off opens on its Assignments tab. */
export interface ConvertTarget {
  /** The connected org's origin; the link is omitted without one. */
  oktaOrigin: string | null | undefined;
  /** The app's id. */
  appId: string;
  /** The app's type key (its Okta `name`); the link is omitted without one. */
  appName: string | null | undefined;
}

/** A covered set's list label — the groups' names, never their ids. */
function coveredLabel(
  groupIds: readonly string[],
  resolveGroupName: (groupId: string) => string | undefined,
): string {
  const names = groupIds.map(resolveGroupName);
  return names.every((name): name is string => name !== undefined)
    ? `Users already covered by ${names.join(' and ')}`
    : `Users already covered by ${groupIds.length === 1 ? 'this group' : 'these groups'}`;
}

/** Props for {@link CoveredSection}. */
export interface CoveredSectionProps {
  /** The app's display label. */
  appLabel: string;
  /** Who is covered, per set of groups, largest first. */
  sets: readonly CoveredSet[];
  /** Distinct people covered. */
  count: number;
  /** Names a group id from the snapshot. */
  resolveGroupName: (groupId: string) => string | undefined;
  /** Where Convert opens. */
  convert: ConvertTarget;
}

/**
 * The covered people, per group.
 *
 * @param props - See {@link CoveredSectionProps}.
 */
const CoveredSection: React.FC<CoveredSectionProps> = ({
  appLabel,
  sets,
  count,
  resolveGroupName,
  convert,
}) => (
  <DetailSection
    title="Already covered by a group"
    description={`${pluralize(count, 'user')} already ${count === 1 ? 'gets' : 'get'} exactly their ${appLabel} profile from the groups they are in. Their individual assignment adds nothing.`}
    actions={
      <OpenInOktaLink
        oktaOrigin={convert.oktaOrigin}
        target={{ type: 'app', id: convert.appId, name: convert.appName, tab: 'assignments' }}
        label="Convert in Okta"
      />
    }
  >
    <div className="space-y-(--sp-field)">
      <ul aria-label="Covered users, by group" className="space-y-3">
        {sets.map((set) => (
          <ListRow as="li" key={set.key} density="comfortable">
            <div className="min-w-0 space-y-(--sp-field)">
              <p className="text-sm font-semibold text-neutral-900">
                {set.groupIds.map((groupId, index) => (
                  <React.Fragment key={groupId}>
                    {index > 0 && ' + '}
                    <GroupName groupId={groupId} resolveGroupName={resolveGroupName} />
                  </React.Fragment>
                ))}
                <span className="ml-(--sp-inline) text-xs font-normal text-neutral-600">
                  {pluralize(set.users.length, 'user')}
                </span>
              </p>
              <ProfileUserList
                users={set.users}
                label={coveredLabel(set.groupIds, resolveGroupName)}
              />
            </div>
          </ListRow>
        ))}
      </ul>
      <p className="text-xs text-neutral-600">
        Convert opens the app&apos;s Assignments in the Admin Console. Nothing is written here.
      </p>
    </div>
  </DetailSection>
);

export default CoveredSection;
