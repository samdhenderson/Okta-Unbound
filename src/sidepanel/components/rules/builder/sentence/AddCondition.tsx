/**
 * @module sidepanel/components/rules/builder/sentence/AddCondition
 * @description A group's last item: "+ Add condition", and the picker it opens
 * in flow below it (`addOptions`): an attribute adds a condition with the
 * operator its type starts with; a group adds a membership row; a name test
 * adds a membership by name; a test or "Group: none of…" starts a row with no
 * subject yet. It is also where a dragged row drops to land at the group's end.
 */
import React, { useId, useRef, useState } from 'react';
import { Popover, TextLink } from '../../../shared';
import { SURFACES } from '../../../../../shared/rules/dialect/catalog';
import {
  MEMBERSHIP_FUNCTIONS,
  offeredOperators,
} from '../../../../../shared/rules/builder/sentence/availability';
import type { SentenceGroup } from '../../../../../shared/rules/builder/sentence/types';
import { addSections, groupSearchText } from './addOptions';
import { pendingDraft } from './PendingRow';
import { useSentence } from './sentenceContext';
import { ADD_TEXT } from './sentenceLabels';
import { DropLine } from './RowTile';
import { useGroupHits } from './useGroupHits';
import { spotKey, type DropSpot } from './useSentenceDrag';

/** Props for {@link AddCondition}. */
interface AddConditionProps {
  /** The group a condition is added to, at its end. */
  group: SentenceGroup;
}

/**
 * "+ Add condition" and its picker.
 *
 * @param props - See {@link AddConditionProps}.
 */
const AddCondition: React.FC<AddConditionProps> = ({ group }) => {
  const { editing, actions, choices, offer, searchGroups, rememberGroup, drag } = useSentence();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const panelId = `${useId()}-panel`;
  // The control that opened the picker, which focus returns to.
  const opener = useRef<HTMLElement | null>(null);
  const groups = useGroupHits(searchGroups, open ? query : '');
  const index = group.children.length;
  const spot: DropSpot = { kind: 'add', path: group.path, count: index };
  const line = drag.lineAt(spotKey(spot));
  const pending = (operator: Parameters<typeof editing.setPending>[0]) =>
    editing.setPending(operator);

  const sections = addSections({
    query,
    choices,
    offer,
    groups: searchGroups ? groups : undefined,
    handlers: {
      onAttribute: (choice) => {
        const operator = offeredOperators(choice.type, offer)[0];
        if (!operator) return;
        const draft = pendingDraft(
          { group: group.path, index, operator, negate: false },
          choice,
          SURFACES[offer.surface].dialect,
        );
        if (draft) actions.addRow(group.path, index, draft);
      },
      onGroup: (hit) => {
        rememberGroup(hit.id, hit.name);
        actions.addMembership(group.path, index, [hit.id]);
      },
      onGroupName: (by, name) =>
        actions.addRow(group.path, index, {
          kind: 'call',
          callee: MEMBERSHIP_FUNCTIONS[by][0],
          args: [{ kind: 'literal', value: name }],
        }),
      onTest: (operator) => pending({ group: group.path, index, operator, negate: false }),
      onNoneOf: () => pending({ group: group.path, index, operator: 'is', negate: true }),
    },
  });
  const footer = groupSearchText(searchGroups ? groups : undefined);

  return (
    <li className="relative flex min-w-0 flex-col gap-1 py-1" {...drag.over(spot)}>
      {line && <DropLine at="top" />}
      <span className="self-start">
        <TextLink
          size="sm"
          hasPopup="dialog"
          expanded={open}
          controls={panelId}
          onClick={() => {
            opener.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
            setQuery('');
            setOpen((was) => !was);
          }}
        >
          {ADD_TEXT.button}
        </TextLink>
      </span>
      <Popover
        id={panelId}
        open={open}
        onClose={() => setOpen(false)}
        returnFocusTo={opener}
        label={ADD_TEXT.title}
        title={ADD_TEXT.title}
        search={{
          value: query,
          onChange: setQuery,
          label: ADD_TEXT.searchLabel,
          placeholder: ADD_TEXT.search,
        }}
        sections={sections}
        emptyText={query.trim() ? ADD_TEXT.nothing(query.trim()) : undefined}
        footer={
          footer ? <p className="px-2 py-1.5 text-xs text-neutral-600">{footer}</p> : undefined
        }
      />
    </li>
  );
};

export default AddCondition;
