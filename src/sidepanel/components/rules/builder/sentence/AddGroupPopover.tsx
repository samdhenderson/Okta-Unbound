/**
 * @module sidepanel/components/rules/builder/sentence/AddGroupPopover
 * @description The membership row's "+ Group" picker: the org's group search,
 * leaving out the groups the row already names. Picking one adds its id to
 * the row — or, on a row that names groups by name, switches it to these
 * groups by id.
 */
import React, { useState } from 'react';
import { Popover } from '../../../shared';
import type { SentenceMembership } from '../../../../../shared/rules/builder/sentence/types';
import { groupSearchText } from './addOptions';
import { useSentence } from './sentenceContext';
import { ADD_TEXT, MEMBERSHIP_TEXT } from './sentenceLabels';
import { useGroupHits } from './useGroupHits';
import type { RowPanelControl } from './useRowPanel';

/** Props for {@link AddGroupPopover}. */
interface AddGroupPopoverProps {
  /** The membership row. */
  item: SentenceMembership;
  /** The row's panel, which this is. */
  control: RowPanelControl;
}

/**
 * The add-group picker.
 *
 * @param props - See {@link AddGroupPopoverProps}.
 */
const AddGroupPopover: React.FC<AddGroupPopoverProps> = ({ item, control }) => {
  const { actions, searchGroups, rememberGroup } = useSentence();
  const [query, setQuery] = useState('');
  const groups = useGroupHits(searchGroups, query, item.groupIds ?? []);
  const hits = groups.status === 'done' ? groups.hits : [];
  const footer = groupSearchText(groups);
  return (
    <Popover
      id={control.id}
      open
      onClose={control.close}
      returnFocusTo={control.trigger}
      label={MEMBERSHIP_TEXT.addGroupTitle}
      title={MEMBERSHIP_TEXT.addGroupTitle}
      search={{
        value: query,
        onChange: setQuery,
        label: MEMBERSHIP_TEXT.searchGroups,
        placeholder: MEMBERSHIP_TEXT.searchGroups,
      }}
      sections={[
        {
          id: 'groups',
          title: ADD_TEXT.groups,
          options: hits.map((hit) => ({
            id: hit.id,
            label: hit.name,
            meta: hit.id,
            metaMono: true,
            onSelect: () => {
              rememberGroup(hit.id, hit.name);
              if (item.by === 'ids') actions.addGroupId(item.path, hit.id);
              else actions.setMembershipBy(item.path, { by: 'ids', groupIds: [hit.id] });
            },
          })),
        },
      ]}
      emptyText={groups.status === 'done' ? ADD_TEXT.nothing(query.trim()) : undefined}
      footer={footer ? <p className="px-2 py-1.5 text-xs text-neutral-600">{footer}</p> : undefined}
    />
  );
};

export default AddGroupPopover;
