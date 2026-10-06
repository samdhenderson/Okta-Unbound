/**
 * @module sidepanel/components/rules/builder/sentence/MembershipRow
 * @description A group-membership row: "Member of [these groups ▾]", each
 * group a badge with ×, then "+ Group"; or, by name, "Member of [a group whose
 * name starts with ▾]" and the name in a field. "Member of any of" once it
 * names more than one group.
 *
 * A group id is named when the host (or a pick made here) knows its name.
 * Otherwise the id itself is shown, in a neutral badge that says no name is
 * loaded for it — not that the group does not exist, which this view cannot
 * know.
 */
import React from 'react';
import { Badge, IconButton, Select, TextLink } from '../../../shared';
import Icon from '../../../shared/Icon';
import type { Placed } from '../../../../../shared/rules/builder/sentence/editKit';
import { offeredMemberships } from '../../../../../shared/rules/builder/sentence/availability';
import type {
  MembershipBy,
  SentenceMembership,
} from '../../../../../shared/rules/builder/sentence/types';
import { useSentence } from './sentenceContext';
import { MEMBERSHIP_KIND_LABEL, MEMBERSHIP_TEXT } from './sentenceLabels';
import RowTile from './RowTile';
import { pathKey } from './treePaths';
import { useRowPanel } from './useRowPanel';
import ValueTokens from './ValueTokens';

/** Props for {@link MembershipRow}. */
interface MembershipRowProps {
  /** The membership row, with its group. */
  placed: Placed & { readonly item: SentenceMembership };
}

/**
 * A membership row.
 *
 * @param props - See {@link MembershipRowProps}.
 */
const MembershipRow: React.FC<MembershipRowProps> = ({ placed }) => {
  const { item } = placed;
  const { actions, offer, resolveGroupName, searchGroups } = useSentence();
  const control = useRowPanel();
  const ids = item.groupIds ?? [];
  // By ids is offered only where a group can be picked: there is no id to write otherwise.
  const kinds = offeredMemberships(offer).filter(
    (by) => by !== 'ids' || searchGroups || item.by === 'ids',
  );
  const options = (kinds.includes(item.by) ? kinds : [item.by, ...kinds]).map((by) => ({
    value: by,
    label: MEMBERSHIP_KIND_LABEL[by],
  }));
  // Focus returns to the control that opened the search: "+ Group", or the kind select.
  const openGroups = () =>
    control.open(
      { kind: 'groups' },
      document.activeElement instanceof HTMLElement ? document.activeElement : null,
    );
  const choose = (by: MembershipBy) => {
    if (by === item.by) return;
    if (by === 'ids') {
      openGroups();
      return;
    }
    const first = ids[0];
    actions.setMembershipBy(item.path, { by, name: (first && resolveGroupName(first)) ?? '' });
  };

  return (
    <RowTile placed={placed} control={control} membership={item}>
      <span className="text-sm text-neutral-900">
        {item.by === 'ids' && ids.length > 1
          ? MEMBERSHIP_TEXT.memberOfAny
          : MEMBERSHIP_TEXT.memberOf}
      </span>
      <span className={`inline-block shrink-0 ${item.by === 'ids' ? 'w-34' : 'w-56'} max-w-full`}>
        <Select
          size="sm"
          ariaLabel={MEMBERSHIP_TEXT.kindLabel}
          value={item.by}
          options={options}
          onChange={(next) => choose(next as MembershipBy)}
        />
      </span>
      {item.by === 'ids' &&
        ids.map((id, index) => {
          const name = resolveGroupName(id);
          return (
            <span key={`${id}-${index}`} className="inline-flex items-center gap-0.5">
              {name ? (
                <Badge variant="primary">{name}</Badge>
              ) : (
                <Badge variant="neutral" title={MEMBERSHIP_TEXT.noName}>
                  <span className="font-mono">{id}</span>
                </Badge>
              )}
              <IconButton
                label={MEMBERSHIP_TEXT.removeGroup(name ?? id)}
                size="sm"
                variant="ghost"
                onClick={() => actions.removeGroupId(item.path, index)}
              >
                <Icon type="close" size="xs" />
              </IconButton>
            </span>
          );
        })}
      {(item.by === 'ids' || control.panel?.kind === 'groups') && searchGroups && (
        <TextLink
          size="sm"
          onClick={openGroups}
          hasPopup="dialog"
          expanded={control.panel?.kind === 'groups'}
          controls={control.id}
        >
          {MEMBERSHIP_TEXT.addGroup}
        </TextLink>
      )}
      {item.by !== 'ids' &&
        (item.names ?? []).map((name) => (
          <ValueTokens
            key={pathKey(name.path)}
            value={name}
            row={item.path}
            place={{ role: 'value', want: 'text', combinable: false }}
            label={MEMBERSHIP_TEXT.nameLabel}
            control={control}
          />
        ))}
    </RowTile>
  );
};

export default MembershipRow;
