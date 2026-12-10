/**
 * @module sidepanel/components/apps/detail/AccessGroupRow
 * @description One group in the Access tree: its name, type, size and priority, with a
 * disclosure for what fills it and which app attributes it sets.
 *
 * @remarks
 * - Same shape as `groups/detail/GroupAppRow`: the facts in the header, the explanation
 *   disclosed.
 * - Costs no request. Every fact came from the org snapshot or the assignment read, and an
 *   unread member count is absent rather than `0`.
 * - A rule is shown by name, status badge and condition. The condition goes through the shared
 *   `RuleExpressionText`, which names the group ids inside it.
 * - Group names, rule text and attribute values are tenant data: escaped React text, never
 *   logged.
 */
import React, { useId } from 'react';
import {
  Badge,
  EntityLink,
  Eyebrow,
  IconButton,
  ListRow,
  RuleExpressionText,
  type GroupNameResolver,
} from '../../shared';
import Icon from '../../shared/Icon';
import { groupTypeMark } from '../../groups/groupIdentity';
import { ruleStatusBadge } from '../../../../shared/ruleUtils';
import type { AccessGroupRow as AccessGroupRowModel } from './appAccess';
import { attributeValueText, fillText, groupLabel } from './appAccessText';

/** Props for {@link AccessGroupRow}. */
export interface AccessGroupRowProps {
  /** The row's model, from `buildAppAccess`. */
  row: AccessGroupRowModel;
  /** The app's display label, for an app group sourced from it. */
  appLabel: string;
  /** Whether the disclosure is open. Owned by the tree. */
  expanded: boolean;
  /** Called with the group id when the disclosure control is pressed. */
  onToggle: (groupId: string) => void;
  /** Names the group ids inside a rule condition. */
  resolveGroupName?: GroupNameResolver;
}

/** The type badge: Active Directory for a directory-mastered group, else Okta's type. */
function typeBadge(row: AccessGroupRowModel) {
  if (row.fill.kind === 'directory')
    return { text: 'Active Directory', variant: 'warning' as const };
  return row.type ? groupTypeMark(row.type) : null;
}

/** One assigned group, with its fill disclosure. */
const AccessGroupRow: React.FC<AccessGroupRowProps> = ({
  row,
  appLabel,
  expanded,
  onToggle,
  resolveGroupName,
}) => {
  const disclosureId = useId();
  const name = groupLabel(row.name);
  const badge = typeBadge(row);
  const fill = fillText(row.fill, appLabel);

  return (
    <ListRow
      as="li"
      density="row"
      dataAttributes={{ 'data-group-id': row.groupId }}
      body={
        <div
          id={disclosureId}
          className="disclose"
          data-open={expanded}
          inert={!expanded || undefined}
        >
          <div>
            <div className="space-y-3 border-t border-neutral-200 px-3 pb-3 pt-2">
              {row.fill.kind === 'rules' ? (
                <div className="space-y-2">
                  <Eyebrow as="div">
                    {row.fill.rules.length === 1 ? 'Filled by a rule' : 'Filled by rules'}
                  </Eyebrow>
                  <ul className="space-y-2">
                    {row.fill.rules.map((rule) => {
                      const status = ruleStatusBadge(rule.status);
                      return (
                        <li key={rule.id} className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <span className="min-w-0 text-xs font-medium text-neutral-900">
                              {rule.name}
                            </span>
                            <Badge
                              variant={status.variant}
                              title={status.title}
                              className="shrink-0"
                            >
                              {status.text}
                            </Badge>
                          </div>
                          {rule.expression && (
                            <RuleExpressionText
                              text={rule.expression}
                              resolveGroupName={resolveGroupName}
                              tone="subdued"
                            />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  <p className="text-xs text-neutral-600">
                    Members can also be added directly; a rule does not stop that.
                  </p>
                </div>
              ) : (
                <p className="text-xs text-neutral-700">{fill}</p>
              )}

              {row.attributes.length > 0 && (
                <div>
                  <Eyebrow as="div" className="mb-1">
                    Sets on {appLabel}
                  </Eyebrow>
                  <ul className="flex flex-wrap gap-(--sp-inline)">
                    {row.attributes.map((attribute) => (
                      <li
                        key={attribute.key}
                        className="min-w-0 break-all rounded-md border border-neutral-200 bg-canvas px-2 py-0.5 font-mono text-xs text-neutral-700"
                      >
                        {attribute.key} = {attributeValueText(attribute.value)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {row.name !== null && <EntityLink type="group" id={row.groupId} name={name} />}
            </div>
          </div>
        </div>
      }
    >
      <div className="flex items-start gap-2">
        <Icon type="users" size="sm" className="mt-0.5 shrink-0 text-neutral-400" />
        <div className="min-w-0 flex-1">
          <span className="line-clamp-2 break-words text-sm font-semibold text-neutral-900">
            {name}
          </span>
          {row.name === null && (
            <span className="block break-all font-mono text-xs text-neutral-500">
              {row.groupId}
            </span>
          )}
          <span className="block text-xs text-neutral-600">
            {[
              row.memberCount !== null
                ? `${row.memberCount.toLocaleString()} ${row.memberCount === 1 ? 'member' : 'members'}`
                : null,
              row.rank !== null ? `Priority ${row.rank}` : 'No priority reported',
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
        {badge && (
          <Badge variant={badge.variant} className="shrink-0">
            {badge.text}
          </Badge>
        )}
        <IconButton
          label={`${expanded ? 'Hide' : 'Show'} what fills ${name}`}
          variant="ghost"
          size="sm"
          expanded={expanded}
          controls={disclosureId}
          className="shrink-0"
          onClick={() => onToggle(row.groupId)}
        >
          <Icon
            type="chevron-right"
            size="sm"
            className={`transition-transform duration-(--dur-quick) ${expanded ? 'rotate-90' : ''}`}
          />
        </IconButton>
      </div>
    </ListRow>
  );
};

export default AccessGroupRow;
