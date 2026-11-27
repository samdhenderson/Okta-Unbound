/**
 * @module sidepanel/components/apps/profiles/FitGroupsSection
 * @description *One group away*: per assigned group, the people who would hold
 * exactly their app profile through it if they joined — with *Add N users to
 * {group}*, or the reason people can't be added to that group stated inline.
 *
 * The refusal is decided by the group's **type code** (`OKTA_GROUP`), never its
 * name, through the verb's own `addRefusal`, so the row and the confirm can't
 * disagree. A group whose type the snapshot does not hold still offers the add:
 * the verb's preflight reads the type fresh and refuses there.
 *
 * The add is omitted — never disabled — when there is no wired run (no Okta
 * tab, or a write already made this scan stale).
 */
import React from 'react';
import { Button, DetailSection, ListRow } from '../../shared';
import { pluralize } from '@/shared/utils/plural';
import { addRefusal } from '../../../selection/verbs/addFitUsersToGroup';
import GroupName from './GroupName';
import ProfileUserList from './ProfileUserList';
import type { FitGroup } from './profilesModel';
import { valueText } from './profilesText';

/** Props for {@link FitGroupsSection}. */
export interface FitGroupsSectionProps {
  /** Each fitting group, largest first. */
  fits: readonly FitGroup[];
  /** Distinct people who fit at least one group. */
  count: number;
  /** Names a group id from the snapshot. */
  resolveGroupName: (groupId: string) => string | undefined;
  /** An attribute's display title. */
  attributeTitle: (name: string) => string;
  /** Open the add confirm for one group; omitted when no run may be offered. */
  onAdd?: (fit: FitGroup) => void;
}

/** One fitting group's sentence: how many it fits and what it sets. */
function fitLine(fit: FitGroup, attributeTitle: (name: string) => string): string {
  const fits = `Fits ${pluralize(fit.users.length, 'user')} exactly`;
  if (fit.sets.length === 0) return `${fits}. Its assignment sets no compared attribute.`;
  const sets = fit.sets
    .map(([name, value]) => `${attributeTitle(name)} = ${valueText(value)}`)
    .join(', ');
  return `${fits} · sets ${sets}`;
}

/**
 * The groups one join away.
 *
 * @param props - See {@link FitGroupsSectionProps}.
 */
const FitGroupsSection: React.FC<FitGroupsSectionProps> = ({
  fits,
  count,
  resolveGroupName,
  attributeTitle,
  onAdd,
}) => {
  const listed = fits.reduce((sum, fit) => sum + fit.users.length, 0);
  return (
    <DetailSection
      title="One group away"
      description={`${pluralize(fits.length, 'group')} ${fits.length === 1 ? 'fits' : 'fit'} ${pluralize(count, 'user')} exactly.${
        listed > count ? ' Someone who fits two groups is listed under each.' : ''
      }`}
    >
      <ul aria-label="Groups people fit" className="space-y-3">
        {fits.map((fit) => {
          // Never the id dressed up as a name: an unknown name is "this group".
          const name = resolveGroupName(fit.groupId) ?? null;
          // Only a type the snapshot knows can refuse here; an unknown one is the
          // preflight's to read.
          const refusal = fit.groupType === null ? null : addRefusal(fit.groupType, name);
          return (
            <ListRow as="li" key={fit.groupId} density="comfortable">
              <div className="min-w-0 space-y-(--sp-field)">
                <div>
                  <p className="text-sm font-semibold text-neutral-900">
                    <GroupName groupId={fit.groupId} resolveGroupName={resolveGroupName} />
                  </p>
                  <p className="text-xs text-neutral-600">{fitLine(fit, attributeTitle)}</p>
                </div>
                <ProfileUserList users={fit.users} label={`Users ${name ?? 'this group'} fits`} />
                {refusal ? (
                  <p className="text-xs text-neutral-700">{refusal}</p>
                ) : (
                  onAdd && (
                    <Button size="sm" variant="secondary" onClick={() => onAdd(fit)}>
                      Add {pluralize(fit.users.length, 'user')} to {name ?? 'this group'}
                    </Button>
                  )
                )}
              </div>
            </ListRow>
          );
        })}
      </ul>
    </DetailSection>
  );
};

export default FitGroupsSection;
