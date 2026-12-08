/**
 * @module sidepanel/components/selection/SelectionTab
 * @description The `selection` section's body (reached from the panel top's count, or from
 * Go to): the surface that reviews the entity-selection basket, keeps a cohort worth
 * keeping, and spends it.
 *
 * @remarks
 * - The body is a `Tabs` shell over four panes, following `GroupDetailView`'s five-pane
 *   precedent: **Selection** (the roster), **Actions** (the verbs that spend a cohort),
 *   **Reports** (the read-only questions) and **Collections** (the saved cohorts). Every
 *   pane is one tap away and none is gated behind another.
 * - A pane with nothing in it stays, stating why in a sentence, so the strip never gains or
 *   loses a seat. A *section* inside a pane differs: an empty kind there is absent rather
 *   than stated as a zero. The tab strip is not a band: it scrolls with the body, so the
 *   rung's sticky bands are the header and the action strip.
 * - Every verb the panes offer comes from `selection/verbs/registry`, keyed by its `path`:
 *   `convert` renders beside the roster it edits, `write` in Actions, `read` in Reports.
 *   Adding a verb is adding a definition module; this file does not change. One
 *   {@link module:sidepanel/components/selection/run/useVerbRun} machine serves all three
 *   panes.
 * - All four panes are always rendered; the inactive ones carry the `hidden` attribute, so
 *   their local state (a pending collection load, a refusal, an armed clear confirm)
 *   survives a switch of pane. Anything in a pane that spends requests is gated on that
 *   pane's own active state (`isActive && pane === key`), not on the tab's alone.
 * - The strip's sub-row search filters the roster and the saved collections alike, and each
 *   pane states what it is showing of what it holds rather than restating the filtered
 *   number as the total.
 *
 * @see docs/selection-verbs.md
 */
import React, { useCallback, useMemo, useState } from 'react';
import { PageHeader, Rung, Tabs, type TabItem } from '../shared';
import { useSelection } from '../../selection/useSelection';
import { useCollections } from '../../selection/useCollections';
import { useOktaApi } from '../../hooks/useOktaApi';
import { buildVerbRegistry, verbsForPath } from '../../selection/verbs/registry';
import type { VerbContext } from '../../selection/verbs/types';
import type { CollectionRow } from '../../selection/collectionStore';
import SelectionActionBar from './SelectionActionBar';
import SaveCollectionModal, { type SaveScope } from './SaveCollectionModal';
import SelectionPane from './panes/SelectionPane';
import ActionsPane from './panes/ActionsPane';
import ReportsPane from './panes/ReportsPane';
import CollectionsPane from './panes/CollectionsPane';
import VerbRunner from './run/VerbRunner';
import { useVerbRun } from './run/useVerbRun';

/** Which pane is on screen. */
type SelectionPaneKey = 'selection' | 'actions' | 'reports' | 'collections';

/** Props for {@link SelectionTab}. */
export interface SelectionTabProps {
  /**
   * Whether the Selection tab is the visible one. The basket needs no fetch
   * (it lives in memory), but a collection's *load* does, so this carries the
   * house meaning as well as the house signature.
   */
  isActive?: boolean;
  /** Okta org origin. Collections are filed per org, and read per org. */
  oktaOrigin?: string;
  /** The Okta tab every request exits through. */
  targetTabId?: number | null;
}

/**
 * The Selection tab: the whole-basket strip, and the four panes under it.
 */
const SelectionTab: React.FC<SelectionTabProps> = ({
  isActive = true,
  oktaOrigin,
  targetTabId = null,
}) => {
  const { basket, total, counts, clearKind, clearAll, remove, addMany } = useSelection();
  const {
    collections,
    isReading,
    save,
    rename,
    remove: removeCollection,
  } = useCollections(oktaOrigin);

  const api = useOktaApi({ targetTabId, oktaOrigin });

  // The registry is static — `import.meta.glob` resolves it at build time — so
  // it is assembled once rather than on every basket change.
  const registry = useMemo(() => buildVerbRegistry(), []);
  const converters = useMemo(() => verbsForPath(registry, 'convert'), [registry]);
  const writes = useMemo(() => verbsForPath(registry, 'write'), [registry]);
  const reads = useMemo(() => verbsForPath(registry, 'read'), [registry]);

  // Built at the moment a stage needs one, so a verb always sees the basket as
  // it stands rather than as it stood when the pane rendered.
  const makeContext = useCallback(
    (
      report: (message: string) => void,
      values: Record<string, string>,
      memo: Map<string, unknown>,
    ): VerbContext => ({
      basket,
      counts,
      addMany,
      report,
      api,
      oktaOrigin: oktaOrigin ?? null,
      values,
      memo,
    }),
    [basket, counts, addMany, api, oktaOrigin],
  );
  const run = useVerbRun({ makeContext });

  /*
    An empty selection opens on Collections: with nothing ticked, the roster
    pane has nothing to show, and a saved cohort is the one thing here the
    reader can act on — this is how Go to reaches a collection with nothing
    ticked. Decided on each arrival (the tab stays mounted), never while the
    reader is already here. Derived during render, not in an effect.
  */
  const [pane, setPane] = useState<SelectionPaneKey>(() =>
    isActive && total === 0 ? 'collections' : 'selection',
  );
  const [wasActive, setWasActive] = useState(isActive);
  if (isActive !== wasActive) {
    setWasActive(isActive);
    if (isActive) setPane(total === 0 ? 'collections' : 'selection');
  }
  const [saveOpen, setSaveOpen] = useState(false);
  const [query, setQuery] = useState('');

  const existingNames = useMemo(() => collections.map((entry) => entry.name), [collections]);

  /**
   * The strip. Selection and Collections carry a size, badged only when there
   * is something to badge; Actions and Reports carry no number at all rather
   * than a `0` that would read as a finding. An empty count is omitted rather
   * than passed as `nonzero`: these sizes are local state, not a fetch landing,
   * so `nonzero`'s held-open badge slot would only leave a gap after the label.
   */
  const tabs: TabItem[] = [
    { key: 'selection', label: 'Selection', count: total > 0 ? total : undefined },
    { key: 'actions', label: 'Actions' },
    { key: 'reports', label: 'Reports' },
    {
      key: 'collections',
      label: 'Collections',
      count: collections.length > 0 ? collections.length : undefined,
    },
  ];

  const handleSave = (name: string, scope: SaveScope, rememberNames: boolean) => {
    const picked = scope === 'all' ? basket.picked : basket.picked.filter((r) => r.kind === scope);
    const rows: CollectionRow[] = picked.map((ref) =>
      // A name is kept only where it buys something: users are the one kind the
      // org snapshot cannot name for free. See `collectionStore`'s module doc.
      ref.kind === 'user' && rememberNames
        ? { kind: ref.kind, id: ref.id, name: ref.name }
        : { kind: ref.kind, id: ref.id },
    );
    return save(name, rows);
  };

  return (
    <div className="tab-content active" style={{ fontFamily: 'var(--font-primary)', padding: 0 }}>
      <PageHeader
        title="Selection"
        subtitle="Review what you've ticked across the panel, and keep it"
        sticky={isActive}
        tabId="selection"
        isActive={isActive}
      />

      <Rung
        layout="bleed"
        strip={
          <SelectionActionBar
            total={total}
            hasCollections={collections.length > 0}
            query={query}
            onQueryChange={setQuery}
            onSaveCollection={() => setSaveOpen(true)}
            onClearAll={clearAll}
            sticky={isActive}
          />
        }
      >
        <Tabs
          tabs={tabs}
          activeKey={pane}
          onChange={(key) => setPane(key as SelectionPaneKey)}
          variant="underline"
          ariaLabel="Selection sections"
        />

        <div className="mt-(--sp-rung)">
          <div hidden={pane !== 'selection'}>
            <SelectionPane
              basket={basket}
              counts={counts}
              query={query}
              onRemove={remove}
              onClearKind={clearKind}
              converters={converters}
              onRunConverter={run.start}
            />
          </div>

          <div hidden={pane !== 'actions'}>
            <ActionsPane verbs={writes} basket={basket} counts={counts} onRun={run.start} />
          </div>

          <div hidden={pane !== 'reports'}>
            <ReportsPane verbs={reads} basket={basket} counts={counts} onRun={run.start} />
          </div>

          <div hidden={pane !== 'collections'}>
            <CollectionsPane
              collections={collections}
              isReading={isReading}
              query={query}
              oktaOrigin={oktaOrigin}
              targetTabId={targetTabId}
              addMany={addMany}
              onDelete={removeCollection}
              onRename={rename}
              isActive={isActive && pane === 'collections'}
            />
          </div>
        </div>
      </Rung>

      <VerbRunner run={run} basket={basket} />

      <SaveCollectionModal
        isOpen={saveOpen}
        onClose={() => setSaveOpen(false)}
        counts={counts}
        existingNames={existingNames}
        onSave={handleSave}
      />
    </div>
  );
};

export default SelectionTab;
