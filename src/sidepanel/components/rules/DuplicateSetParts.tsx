/**
 * @module sidepanel/components/rules/DuplicateSetParts
 * @description The pieces the Duplicates rung's cards are built from: a member
 * rule's row, the not-mergeable card, the merged summary, and an inline list of
 * group names.
 *
 * Split from `DuplicateSetCard` to keep each file small; none of these reads
 * Okta or holds state. A member row is a `ListRow`; a keepable one is chosen
 * through a `StretchedButton` radio, so the card's own **View** and **Rename**
 * stay separate controls rather than buttons nested inside a button.
 */
import React, { useId } from 'react';
import {
  Badge,
  Button,
  DetailSection,
  ListRow,
  RawExpressionWell,
  StretchedButton,
} from '../shared';
import { getRelativeTime } from '../../../shared/utils/dateFormat';
import { ruleStatusBadge } from '../../../shared/ruleUtils';
import type { FormattedRule } from '../../../shared/types';
import type { DuplicateSet } from '../../../shared/rules/duplicateSets';
import { groupCount, joinNames, ruleCount, type GroupNameLookup } from './ruleMergeCopy';

/** A rule's status mark: `ACTIVE`, `INACTIVE`, or `danger` **Broken** (D-085). */
export const RuleStatusMark: React.FC<{ status: FormattedRule['status'] }> = ({ status }) => {
  const { text, variant, title } = ruleStatusBadge(status);
  return (
    <Badge variant={variant} title={title}>
      {text}
    </Badge>
  );
};

/** Props for {@link GroupNames}. */
interface GroupNamesProps {
  ids: readonly string[];
  groupName: GroupNameLookup;
}

/**
 * Group ids as a sentence of names. An id this view has no name for is shown
 * in mono, never dressed as a name.
 */
export const GroupNames: React.FC<GroupNamesProps> = ({ ids, groupName }) => (
  <>
    {ids.map((id, index) => {
      const name = groupName(id);
      return (
        <React.Fragment key={id}>
          {index > 0 && (index === ids.length - 1 ? ' and ' : ', ')}
          {name ? (
            <span className="text-neutral-900">{name}</span>
          ) : (
            <span
              className="font-mono text-xs text-neutral-700"
              title="No name loaded for this group"
            >
              {id}
            </span>
          )}
        </React.Fragment>
      );
    })}
  </>
);

/** Props for {@link MemberRow}. */
interface MemberRowProps {
  rule: FormattedRule;
  /** Whether this is the kept rule. */
  kept: boolean;
  /** Keep this rule. Omitted for a rule that cannot be kept (Broken). */
  onKeep?: () => void;
  /** Push this rule's detail rung. */
  onView: () => void;
  /** Why it is kept, on the kept row. Omitted when the reader chose it. */
  reason?: string;
  /** A control beside **View** — the kept row's **Rename**. */
  extra?: React.ReactNode;
}

/** One member rule of a mergeable set. */
export const MemberRow: React.FC<MemberRowProps> = ({
  rule,
  kept,
  onKeep,
  onView,
  reason,
  extra,
}) => {
  const nameId = useId();
  const created = getRelativeTime(rule.created);
  return (
    <ListRow density="compact" state={kept ? 'selected' : 'default'} className="relative">
      {onKeep && (
        <StretchedButton
          label={`Keep ${rule.name}`}
          checked={kept}
          describedBy={nameId}
          onClick={onKeep}
        />
      )}
      <div className="flex items-start justify-between gap-(--sp-inline)">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-(--sp-inline)">
            <span id={nameId} data-row-primary className="text-sm font-semibold text-neutral-900">
              {rule.name}
            </span>
            <RuleStatusMark status={rule.status} />
            {kept && <Badge variant="primary">Kept</Badge>}
          </div>
          <p className="text-xs text-neutral-600">
            {groupCount(rule.groupIds.length)}
            {created && ` · created ${created}`}
          </p>
          {!onKeep && (
            <p className="text-xs text-neutral-600">
              Broken: Okta only deletes it, so it can be retired but not kept.
            </p>
          )}
          {kept && reason && <p className="text-xs text-neutral-700">{reason}</p>}
        </div>
        <div className="relative z-10 flex shrink-0 items-center gap-(--sp-inline)">
          {extra}
          <Button variant="ghost" size="sm" onClick={onView} ariaLabel={`View ${rule.name}`}>
            View
          </Button>
        </div>
      </div>
    </ListRow>
  );
};

/** One rule's exclusions as a sentence fragment, names where they are known. */
const Exclusions: React.FC<{ rule: FormattedRule; groupName: GroupNameLookup }> = ({
  rule,
  groupName,
}) => {
  const groups = rule.excludedGroupIds ?? [];
  const users = rule.excludedUserIds ?? [];
  if (groups.length === 0 && users.length === 0) return <>Excludes no one.</>;
  return (
    <>
      Excludes{' '}
      {groups.map((id, i) => (
        <React.Fragment key={id}>
          {i > 0 && ', '}
          <GroupNames ids={[id]} groupName={groupName} /> (group)
        </React.Fragment>
      ))}
      {groups.length > 0 && users.length > 0 && ', '}
      {users.map((id, i) => (
        <React.Fragment key={id}>
          {i > 0 && ', '}
          <span className="font-mono text-xs">{id}</span> (user)
        </React.Fragment>
      ))}
      .
    </>
  );
};

/** Props for {@link ExclusionsDifferCard}. */
interface ExclusionsDifferCardProps {
  set: DuplicateSet;
  ordinal: number;
  groupName: GroupNameLookup;
  onViewRule: (rule: FormattedRule) => void;
  defaultOpen: boolean;
}

/**
 * A set that shares a condition but not its exclusions. States the exact
 * difference, rule by rule, and offers no merge: merging would change who is
 * matched, so there is no verb to withhold.
 */
export const ExclusionsDifferCard: React.FC<ExclusionsDifferCardProps> = ({
  set,
  ordinal,
  groupName,
  onViewRule,
  defaultOpen,
}) => (
  <DetailSection
    title={`Set ${ordinal} · not mergeable`}
    description={ruleCount(set.rules.length)}
    collapsible
    defaultOpen={defaultOpen}
    summary={<p className="text-sm text-neutral-700">{joinNames(set.rules.map((r) => r.name))}</p>}
  >
    <div className="space-y-(--sp-field)">
      <RawExpressionWell expression={set.expression} resolveGroupName={groupName} />
      <p className="text-sm text-neutral-700">
        Same condition, different exclusions. Merging would change who is matched.
      </p>
      <ul className="space-y-(--sp-inline)">
        {set.rules.map((rule) => (
          <ListRow key={rule.id} as="li" density="compact">
            <div className="flex items-start justify-between gap-(--sp-inline)">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-(--sp-inline)">
                  <span className="text-sm font-semibold text-neutral-900">{rule.name}</span>
                  <RuleStatusMark status={rule.status} />
                </div>
                <p className="text-xs text-neutral-600">
                  <Exclusions rule={rule} groupName={groupName} />
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onViewRule(rule)}
                ariaLabel={`View ${rule.name}`}
              >
                View
              </Button>
            </div>
          </ListRow>
        ))}
      </ul>
    </div>
  </DetailSection>
);

/** Props for {@link MergedSetCard}. */
interface MergedSetCardProps {
  ordinal: number;
  keptName: string;
  groupTotal: number;
  retiredNames: readonly string[];
  unretiredNames: readonly string[];
}

/**
 * A set merged in this visit, collapsed to what happened. Plays `affirm-flash`
 * once as it lands; the motion token's duration and the reduced-motion freeze
 * are the animation's own.
 */
export const MergedSetCard: React.FC<MergedSetCardProps> = ({
  ordinal,
  keptName,
  groupTotal,
  retiredNames,
  unretiredNames,
}) => (
  <div className="animate-affirm-flash rounded-md">
    <DetailSection title={`Set ${ordinal} · merged`}>
      <p className="text-sm text-neutral-700">
        Kept {keptName} with {groupCount(groupTotal)}.
        {retiredNames.length > 0 && ` Retired ${joinNames(retiredNames)}.`}
        {unretiredNames.length > 0 &&
          ` ${joinNames(unretiredNames)} ${unretiredNames.length === 1 ? 'is' : 'are'} not retired.`}
      </p>
    </DetailSection>
  </div>
);
