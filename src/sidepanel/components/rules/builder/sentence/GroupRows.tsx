/**
 * @module sidepanel/components/rules/builder/sentence/GroupRows
 * @description A group's rows on its rail, and a group standing as a row.
 *
 * - {@link GroupBody}: the rows, on a 14px rail (a 2px `neutral-200` line,
 *   rows padded 12px past it), then a pending row being added, then "+ Add
 *   condition". No card in a card, no AND/OR badges: the group's mode, said
 *   once in its header, is the connective.
 * - {@link GroupRow}: a nested group — its header (⋮⋮, the mode select, "of:",
 *   its ⋯) and its body. A group nested past `MAX_INDENT_DEPTH` folds to one
 *   tile (`FoldedGroup`), opened on its own as the focused view.
 */
import React from 'react';
import { Select } from '../../../shared';
import type { Placed } from '../../../../../shared/rules/builder/sentence/editKit';
import type { GroupMode, SentenceGroup } from '../../../../../shared/rules/builder/sentence/types';
import { MAX_INDENT_DEPTH } from '../expression/expressionModel';
import AddCondition from './AddCondition';
import { FoldedGroup } from './OtherRows';
import PendingRow from './PendingRow';
import { useSentence } from './sentenceContext';
import { MODE_OPTIONS, SENTENCE_TEXT } from './sentenceLabels';
import SentenceRow from './SentenceRow';
import RowTile from './RowTile';
import { pathKey, samePath } from './treePaths';
import { useRowPanel } from './useRowPanel';

/** Props for {@link ModeSelect}. */
interface ModeSelectProps {
  /** The group. */
  group: SentenceGroup;
}

/**
 * A group's mode select: all, any or none — 92px wide.
 *
 * @param props - See {@link ModeSelectProps}.
 */
export const ModeSelect: React.FC<ModeSelectProps> = ({ group }) => {
  const { actions } = useSentence();
  return (
    <span className="inline-block w-23 shrink-0">
      <Select
        size="sm"
        ariaLabel={SENTENCE_TEXT.mode}
        value={group.mode}
        options={MODE_OPTIONS}
        onChange={(next) => actions.setMode(group.path, next as GroupMode)}
      />
    </span>
  );
};

/** Props for {@link GroupBody}. */
interface GroupBodyProps {
  /** The group. */
  group: SentenceGroup;
  /** The depth its rows are at. */
  depth: number;
  /** The list's accessible name. */
  label: string;
}

/**
 * A group's rows on its rail.
 *
 * @param props - See {@link GroupBodyProps}.
 */
export const GroupBody: React.FC<GroupBodyProps> = ({ group, depth, label }) => {
  const { editing } = useSentence();
  const { pending } = editing;
  return (
    <ul
      aria-label={label}
      className="ml-1 flex min-w-0 flex-col border-l-2 border-neutral-200 pl-3"
    >
      {group.children.map((child, index) => (
        <SentenceRow
          key={pathKey(child.path)}
          placed={{ item: child, parent: group, index }}
          depth={depth}
        />
      ))}
      {pending && samePath(pending.group, group.path) && <PendingRow pending={pending} />}
      <AddCondition group={group} />
    </ul>
  );
};

/** Props for {@link GroupRow}. */
interface GroupRowProps {
  /** The group, with the group holding it. */
  placed: Placed & { readonly item: SentenceGroup };
  /** Its depth: the root's rows are at 1. */
  depth: number;
}

/**
 * A nested group, or its folded tile past the indent limit.
 *
 * @param props - See {@link GroupRowProps}.
 */
export const GroupRow: React.FC<GroupRowProps> = ({ placed, depth }) => {
  const control = useRowPanel();
  const { item, parent, index } = placed;
  if (depth > MAX_INDENT_DEPTH) return <FoldedGroup placed={placed} />;
  return (
    <RowTile
      placed={placed}
      variant="header"
      control={control}
      tileSpot={{
        kind: 'head',
        path: item.path,
        ...(parent ? { parent: { group: parent.path, index } } : {}),
      }}
      nested={<GroupBody group={item} depth={depth + 1} label={`${item.mode} of`} />}
    >
      <ModeSelect group={item} />
      <span className="text-sm text-neutral-600">{SENTENCE_TEXT.of}</span>
    </RowTile>
  );
};
