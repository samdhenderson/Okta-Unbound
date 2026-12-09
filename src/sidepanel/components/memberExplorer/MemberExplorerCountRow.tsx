/**
 * @module sidepanel/components/memberExplorer/MemberExplorerCountRow
 * @description The member explorer's heading row: how much of the roster is shown and selected, beside the selection controls and Copy members.
 * @see docs/component-primitives.md
 */
import React from 'react';
import Button from '../shared/Button';
import ListSelectionControls from '../shared/ListSelectionControls';
import type { SelectMode } from '../shared/selectMode';

interface MemberExplorerCountRowProps {
  /** Members that survived the search and filters. */
  shownCount: number;
  /** Members in the full roster. */
  totalCount: number;
  /** Members of this roster in the basket. */
  selectedHere: number;
  selectMode: SelectMode;
  allFilteredSelected: boolean;
  anyShownSelected: boolean;
  onSelectShown: () => void;
  onDeselectShown: () => void;
  onCopyMembers: () => void;
}

const MemberExplorerCountRow: React.FC<MemberExplorerCountRowProps> = ({
  shownCount,
  totalCount,
  selectedHere,
  selectMode,
  allFilteredSelected,
  anyShownSelected,
  onSelectShown,
  onDeselectShown,
  onCopyMembers,
}) => (
  <div className="flex flex-wrap-reverse items-center justify-between gap-x-3 gap-y-1">
    <h3 className="text-sm font-semibold text-neutral-900">
      Members
      {/*
      Both parts from first paint — `250 of 250`, never a bare `250` that
      grows into `47 of 250` and pushes the Copy button beside it in this
      `justify-between` row. `tabular-nums` holds it still as digits change.
    */}
      <span className="ml-2 text-xs font-medium tabular-nums text-neutral-700">
        {shownCount.toLocaleString()} of {totalCount.toLocaleString()}
      </span>
      {/*
      The one place either number is written as prose, and the reason the
      Select-all control below carries no count of its own. Omitted at
      zero rather than rendered `0 selected` — an empty basket is an
      absence, not a figure the reader asked for (`docs/claims.md`).

      This is the same rule the shared `ListCountLine` carries for a list
      rung, in a different composition: there the counts are a standalone
      line above the rows, here they are a suffix inside the section's
      own heading. `ListCountLine` renders a `<p>`, which cannot live in
      an `<h3>`, and "Members Showing 47 of 250" is not a sentence — so
      this surface states the same facts in its own markup rather than
      bending the primitive to fit one caller.
    */}
      {selectedHere > 0 && (
        <span className="ml-2 text-xs font-medium tabular-nums text-primary-text">
          · {selectedHere.toLocaleString()} selected
        </span>
      )}
    </h3>
    {/*
    Selection furniture, then the verb. The shared cluster is the same
    one every list's count row carries — *Deselect shown*, *Select all
    shown*, **Select** — and *Copy members* follows it as this section's
    own verb. This surface is a section of the group detail rung, whose
    one strip is `GroupActionBar`, so the controls live on the section's
    own control line rather than in a second band.
  */}
    <ListSelectionControls
      selectMode={selectMode}
      shown={{
        boundary:
          shownCount === 0 ? 'none-selectable' : allFilteredSelected ? 'all-taken' : 'available',
        anyShownSelected,
        onSelectShown,
        onDeselectShown,
        /*
        A disabled control owes the reader the boundary it is standing on,
        not a restatement of its label.
      */
        selectShownTitle:
          shownCount === 0
            ? 'No members match the current search and filters'
            : allFilteredSelected
              ? `All ${shownCount.toLocaleString()} members matching the current search and filters are already selected`
              : `Add the ${shownCount.toLocaleString()} members matching the current search and filters to the selection; people ticked elsewhere stay ticked`,
        deselectShownTitle:
          'Untick the members matching the current search and filters; people ticked elsewhere stay ticked',
      }}
    >
      <Button
        variant="secondary"
        size="sm"
        icon="clipboard"
        onClick={onCopyMembers}
        disabled={shownCount === 0}
        title="Copy the listed members as names or emails"
      >
        Copy members
      </Button>
    </ListSelectionControls>
  </div>
);

export default MemberExplorerCountRow;
