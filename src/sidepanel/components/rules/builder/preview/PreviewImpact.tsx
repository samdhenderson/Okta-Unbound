/**
 * @module sidepanel/components/rules/builder/preview/PreviewImpact
 * @description What rides on each target group, one hop out and stated as one
 * hop: the Group Push apps the snapshot holds as assigned the group, and the
 * other rules that also assign into it, with the snapshot's age.
 */
import React from 'react';
import { Badge, EntityLink, type GroupNameResolver } from '../../../shared';
import { getRelativeTime } from '../../../../../shared/utils/dateFormat';
import { ruleStatusBadge } from '../../../../../shared/ruleUtils';
import type { GroupRuleStatus } from '../../../../../shared/types';
import type { ImpactList, PreviewImpact as PreviewImpactModel } from './impactModel';
import {
  IMPACT_NONE_TEXT,
  IMPACT_WITHHELD_TEXT,
  ONE_HOP_TEXT,
  PUSH_APPS_SCOPE_TEXT,
  snapshotAgeText,
} from './previewCopy';

/** Props for {@link PreviewImpact}. */
export interface PreviewImpactProps {
  /** The one-hop facts per target group. */
  impact: PreviewImpactModel;
  /** Names the group ids. */
  resolveGroupName?: GroupNameResolver;
}

/** A non-active rule's status, in the rule list's own words. */
const RuleStatusMark: React.FC<{ status: GroupRuleStatus }> = ({ status }) => {
  const badge = ruleStatusBadge(status);
  return (
    <Badge variant={badge.variant} title={badge.title}>
      {badge.text}
    </Badge>
  );
};

/** One labelled list, its "none" sentence, or its named absence. */
function ImpactRow<T extends { readonly id: string }>({
  label,
  list,
  none,
  render,
}: {
  label: string;
  list: ImpactList<T>;
  none: string;
  render: (item: T) => React.ReactNode;
}) {
  return (
    <div>
      <p className="text-xs font-medium text-neutral-600">{label}</p>
      {list.state === 'withheld' ? (
        <p className="text-xs italic text-neutral-600">{IMPACT_WITHHELD_TEXT[list.reason]}</p>
      ) : list.items.length === 0 ? (
        <p className="text-sm text-neutral-700">{none}</p>
      ) : (
        <ul className="mt-0.5 flex flex-wrap gap-(--sp-inline)">
          {list.items.map((item) => (
            <li key={item.id}>{render(item)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The one-hop impact block.
 *
 * @param props - See {@link PreviewImpactProps}.
 */
const PreviewImpact: React.FC<PreviewImpactProps> = ({ impact, resolveGroupName }) => {
  if (impact.groups.length === 0) return null;
  const age =
    impact.snapshotAt === null ? null : getRelativeTime(new Date(impact.snapshotAt).toISOString());
  return (
    <div className="space-y-2">
      <p className="text-xs text-neutral-600">{ONE_HOP_TEXT}</p>
      <ul className="space-y-3">
        {impact.groups.map((group) => (
          <li key={group.groupId} className="space-y-1.5 rounded-md bg-canvas p-(--sp-row-x)">
            <EntityLink type="group" id={group.groupId} name={resolveGroupName?.(group.groupId)} />
            <ImpactRow
              label="Group Push apps assigned this group"
              list={group.pushApps}
              none={IMPACT_NONE_TEXT.pushApps}
              render={(app) => <EntityLink type="app" id={app.id} name={app.name} />}
            />
            <ImpactRow
              label="Other rules assigning into it"
              list={group.otherRules}
              none={IMPACT_NONE_TEXT.otherRules}
              render={(rule) => (
                <span className="inline-flex items-center gap-(--sp-inline)">
                  <EntityLink type="rule" id={rule.id} name={rule.name} />
                  {rule.status !== 'ACTIVE' && <RuleStatusMark status={rule.status} />}
                </span>
              )}
            />
          </li>
        ))}
      </ul>
      <p className="text-xs text-neutral-600">
        {PUSH_APPS_SCOPE_TEXT} {snapshotAgeText(age)}
      </p>
    </div>
  );
};

export default PreviewImpact;
