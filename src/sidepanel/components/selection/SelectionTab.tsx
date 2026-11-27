/**
 * @module sidepanel/components/selection/SelectionTab
 * @description The `selection` section's body (reached from the panel top's count, or from Go to) — the surface that
 * reviews the entity-selection basket (ADR-0005), keeps a cohort worth keeping,
 * and spends it.
 *
 * ## Four panes, and none of them move
 *
 * The body is a `Tabs` shell over four panes, following `GroupDetailView`'s
 * five-pane precedent: **Selection** (the roster), **Actions** (the verbs that
 * spend a cohort), **Reports** (the read-only questions), and **Collections**
 * (the saved cohorts). Every pane is one tap away and none is gated behind
 * another.
 *
 * A pane with nothing in it **stays**, stating why in a sentence. A strip that
 * grew a seat as each verb landed — or lost one as a partition emptied — would
 * be chrome reshuffling under the reader, and the panes were chosen to stop
 * exactly that. This is a different question from a *section* inside a pane,
 * where an empty kind is still absent rather than stated as a zero
 * (`docs/claims.md`).
 *
 * The tab strip is not a band: it scrolls with the body, so the rung's sticky
 * bands are still the header and the action strip, unchanged.
 *
 * ## The verbs arrive from the registry, not from this file
 *
 * Every verb the panes offer comes from `selection/verbs/registry`, keyed by its
 * `path`: `convert` renders beside the roster it edits, `write` in Actions,
 * `read` in Reports. Adding a verb is adding a definition module; this file does
 * not change. One {@link module:sidepanel/components/selection/run/useVerbRun}
 * machine serves all three panes, so a run is measured, confirmed, executed and
 * reported the same way whichever pane started it.
 *
 * ## Panes stay mounted
 *
 * All four panes are always rendered; the inactive ones carry the `hidden`
 * attribute. Their local state — a pending collection load, a refusal, an armed
 * clear confirm — therefore survives a switch of pane. Each pane is fed by state
 * this container lifts (the basket, the collections, the query), and anything in a
 * pane that spends requests is gated on that pane's own active state
 * (`isActive && pane === key`), not on the tab's alone.
 *
 * ## One query, two panes
 *
 * The strip's sub-row search filters the roster and the saved collections
 * alike, and each pane keeps its own counts honest under it — the pane states
 * what it is showing of what it holds rather than quietly restating the
 * filtered number as the total.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { PageHeader, Tabs, type TabItem } from '../shared';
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
   * Whether the Selection tab is the visible one. The basket needs no fetch —
   * it lives in memory — but a collection's *load* does, so this carries the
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
 *
 * @param props - See {@link SelectionTabProps}.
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
   * The strip. Selection and Collections carry a size, so their counts are
   * badged only when there is something to badge (`nonzero`); Actions and
   * Reports carry no number at all rather than a `0` that would read as a
   * finding.
   */
  const tabs: TabItem[] = [
    { key: 'selection', label: 'Selection', count: total, countDisplay: 'nonzero' },
    { key: 'actions', label: 'Actions' },
    { key: 'reports', label: 'Reports' },
    {
      key: 'collections',
      label: 'Collections',
      count: collections.length,
      countDisplay: 'nonzero',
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

      <SelectionActionBar
        total={total}
        hasCollections={collections.length > 0}
        query={query}
        onQueryChange={setQuery}
        onSaveCollection={() => setSaveOpen(true)}
        onClearAll={clearAll}
        sticky={isActive}
      />

      <div className="max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter)">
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
      </div>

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
