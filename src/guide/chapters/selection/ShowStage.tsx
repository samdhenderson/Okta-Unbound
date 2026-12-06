/**
 * @module guide/chapters/selection/ShowStage
 * @description The Selection chapter's opening show: the stage every beat is drawn on.
 * @see docs/guide.md
 */
import React from 'react';
import Assemble from '../../show/Assemble';
import SelectionPane from '../../../sidepanel/components/selection/panes/SelectionPane';
import VerbList from '../../../sidepanel/components/selection/panes/VerbList';
import VerbRunner from '../../../sidepanel/components/selection/run/VerbRunner';
import { SelectionSummaryButton, Tabs, type TabItem } from '../../../sidepanel/components/shared';
import { useCountUp } from '../../../sidepanel/hooks/useCountUp';
import type { SelectionKind } from '../../../sidepanel/selection/selectionStore';
import {
  actions,
  collections,
  groupOverlap,
  noop,
  nothing,
  partition,
  profileConfirm,
  usersAndGroup,
  usersAndGroupCounts,
} from './fixtures';
import { PanelTopStrip } from './frames';

/** The rung's pane strip, as `SelectionTab` builds it: sizes badged only once there is one. */
const paneTabs = (total: number): TabItem[] => [
  { key: 'selection', label: 'Selection', count: total, countDisplay: 'nonzero' },
  { key: 'actions', label: 'Actions' },
  { key: 'reports', label: 'Reports' },
  { key: 'collections', label: 'Collections', count: collections.length, countDisplay: 'nonzero' },
];

/** The rows of the Selection pane, and each section's heading above them. */
const PANE_PIECES = 'section h2, section .space-y-\\(--sp-inline\\) > *';

/** The rows of a `VerbList`, one level under its own wrapper. */
const VERB_PIECES = ':scope > div > *';

/** The preflight lines inside the confirm. */
const CONFIRM_PIECES = '[role="dialog"] li';

/**
 * The stage for every beat: the panel top, the pane strip, and the pane the
 * beat is on. The basket fills on beat 1, and the count in the strip and the
 * badge on the Selection tab climb together from nothing, since they are the
 * same number said twice. Beat 2 moves to Actions, and beat 3 opens the
 * profile verb's confirm over it.
 */
export const ShowStage: React.FC<{ beat: number }> = ({ beat }) => {
  const filled = beat >= 1;
  const users = useCountUp(filled ? partition(usersAndGroup, 'user') : 0).value;
  const groups = useCountUp(filled ? partition(usersAndGroup, 'group') : 0).value;
  const total = users + groups;
  const counts: Partial<Record<SelectionKind, number>> = {
    ...(users > 0 ? { user: users } : {}),
    ...(groups > 0 ? { group: groups } : {}),
  };
  const pane = beat >= 2 ? 'actions' : 'selection';

  return (
    <div className="flex flex-col gap-(--sp-gutter)">
      <PanelTopStrip scene="the show">
        {/* The control is absent at zero rather than showing one, which is
            `SelectionSummaryButton`'s own rule; the key makes it rise in on
            the beat that fills the basket. */}
        <span key={String(filled)} className="inline-flex animate-rise-in">
          <SelectionSummaryButton counts={counts} total={total} onOpen={noop} />
        </span>
      </PanelTopStrip>
      {/* `SelectionTab`'s own stack: the strip, then `--sp-rung` to the pane. */}
      <div>
        <Tabs
          tabs={paneTabs(total)}
          activeKey={pane}
          onChange={noop}
          variant="underline"
          ariaLabel="Selection sections"
        />
        <div className="mt-(--sp-rung)">
          {pane === 'selection' ? (
            filled ? (
              <Assemble selector={PANE_PIECES}>
                <SelectionPane
                  basket={usersAndGroup}
                  counts={usersAndGroupCounts}
                  query=""
                  onRemove={noop}
                  onClearKind={noop}
                />
              </Assemble>
            ) : (
              <SelectionPane
                basket={nothing}
                counts={{}}
                query=""
                onRemove={noop}
                onClearKind={noop}
              />
            )
          ) : (
            <Assemble selector={VERB_PIECES}>
              <VerbList
                verbs={[...actions, groupOverlap]}
                basket={usersAndGroup}
                counts={usersAndGroupCounts}
                onRun={noop}
                emptyIcon="bolt"
                emptyTitle="No actions yet"
                emptyDescription="None are wired yet."
              />
            </Assemble>
          )}
        </div>
      </div>
      {beat >= 3 ? (
        <Assemble selector={CONFIRM_PIECES}>
          <VerbRunner run={profileConfirm(noop)} basket={usersAndGroup} />
        </Assemble>
      ) : null}
    </div>
  );
};
