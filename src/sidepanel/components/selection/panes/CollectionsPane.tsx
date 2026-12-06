/**
 * @module sidepanel/components/selection/panes/CollectionsPane
 * @description The Selection rung's **Collections** pane: the org's saved cohorts, and the
 * machinery that puts one back in the basket.
 *
 * @remarks
 * - A collection stores ids, plus display names only for users saved with them. Reopening
 *   one resolves names: free for groups, rules and apps via the org snapshot, one shared
 *   call for policies, and one request per user otherwise.
 * - When a load would spend requests, the count is stated and confirmed before anything is
 *   spent. When a row cannot be named at all, the load is refused whole rather than quietly
 *   landing a smaller cohort than the one that was saved.
 * - Loading is additive: rows merge into the basket rather than replacing it, and a row
 *   already ticked is not doubled (the basket keys on `{kind, id}`).
 * - The loader and its three outcome modals live here rather than on the rung, because
 *   their object is a collection and nothing outside this pane can arm them.
 *
 * @see docs/action-bars.md
 */
import React, { useState } from 'react';
import { Button, EmptyState, Modal } from '../../shared';
import CollectionsSection from '../CollectionsSection';
import { useCollectionLoader } from '../../../selection/useCollectionLoader';
import { userFetchCount } from '../../../selection/collectionNames';
import { SELECTION_LIMIT } from '../../../selection/selectionStore';
import type { Collection, CollectionRow, SaveOutcome } from '../../../selection/collectionStore';
import type { AddOutcome, SelectionRef } from '../../../selection/selectionStore';
import { pluralize } from '../../../../shared/utils/plural';

/** Irregular plural: a request count reads "1 request", "12 requests". */
const REQUEST = { one: 'request', other: 'requests' };

/** Props for {@link CollectionsPane}. */
export interface CollectionsPaneProps {
  /** The org's saved collections, newest first. */
  collections: Collection[];
  /** True until the first read settles. */
  isReading: boolean;
  /** Active search text from the rung's strip. `''` means no filter. */
  query: string;
  /** Okta org origin. Names are resolved per org. */
  oktaOrigin?: string;
  /** The Okta tab a name lookup exits through. */
  targetTabId?: number | null;
  /**
   * Whether this pane is the one on screen. The pane stays mounted while
   * hidden, so the one thing in it that spends requests, a collection's
   * load, is gated on this rather than on the pane merely existing.
   * Defaults to `true`.
   */
  isActive?: boolean;
  /** Tick a loaded collection's rows. Additive: rows merge into the basket, never replace it. */
  addMany: (refs: Omit<SelectionRef, 'pickedAt'>[]) => AddOutcome;
  /** Forget one collection. */
  onDelete: (id: string) => void;
  /** Rename one. Resolves to the outcome so a collision can be reported in place. */
  onRename: (id: string, name: string) => Promise<SaveOutcome>;
}

/**
 * The saved-collections pane: the list, the cost confirm a name lookup needs,
 * and the two refusals a load can end in.
 */
const CollectionsPane: React.FC<CollectionsPaneProps> = ({
  collections,
  isReading,
  query,
  oktaOrigin,
  targetTabId = null,
  isActive = true,
  addMany,
  onDelete,
  onRename,
}) => {
  const loader = useCollectionLoader({ targetTabId, oktaOrigin });

  // A load that would spend requests waits here until the reader agrees to the
  // cost, which is stated as a count rather than a duration.
  const [pendingLoad, setPendingLoad] = useState<{ collection: Collection; cost: number } | null>(
    null,
  );
  // Rows a load could not name. Stated rather than swallowed — the load is
  // refused whole, so the basket is unchanged and the reader is told why.
  const [unnamed, setUnnamed] = useState<CollectionRow[] | null>(null);
  // A load that would push a partition past `SELECTION_LIMIT` is refused whole
  // by the basket rather than truncated, so the count stays true. Say so.
  const [refusedCount, setRefusedCount] = useState<number | null>(null);

  /** Put a collection's rows back in the basket, once anything owed is paid. */
  const runLoad = async (collection: Collection) => {
    const { refs, unnamed: blocked } = await loader.load(collection);
    if (blocked.length > 0) {
      setUnnamed(blocked);
      return;
    }
    // Merged into the basket rather than replacing it. Loading is additive on
    // purpose: replacing would silently discard whatever was already ticked,
    // which is a destructive act with no undo and would have to ask first
    // (`docs/action-bars.md`). Composing two saved cohorts is also the useful
    // case, and an admin who wants exactly this set can clear and then load.
    //
    // The basket keys on `{kind, id}`, so a row already ticked is not doubled.
    const outcome = addMany(refs);
    if (outcome.refused > 0) setRefusedCount(outcome.refused);
  };

  const handleLoad = (collection: Collection) => {
    // A hidden pane spends nothing: no plan is read and no lookup is started.
    if (!isActive) return;
    const plan = loader.plan(collection);
    // Every policy in the collection arrives in one list read, so it counts once
    // however many there are. Users, groups and apps each cost a call of their own.
    const cost =
      userFetchCount(plan) +
      (plan.needsFetch.group?.length ?? 0) +
      (plan.needsFetch.app?.length ?? 0) +
      (plan.needsFetch.policy?.length ? 1 : 0);

    // Ask only when there is actually something to spend. A plan can be
    // non-immediate with a cost of zero — every unresolved row is one the
    // snapshot says is *gone* — and offering to "look up 0 names" would be a
    // sentence with no true reading. Let the load run and report what it found.
    if (cost === 0) {
      void runLoad(collection);
      return;
    }
    setPendingLoad({ collection, cost });
  };

  return (
    <div role="tabpanel" aria-label="Collections" className="space-y-(--sp-rung)">
      <CollectionsSection
        collections={collections}
        isReading={isReading}
        query={query}
        onLoad={handleLoad}
        onDelete={onDelete}
        onRename={onRename}
      />

      {/* A list that has not been read yet is not "no collections", so the
          absence is only claimed once the first read has settled. */}
      {!isReading && collections.length === 0 && (
        <EmptyState
          icon="clipboard"
          title="No saved collections"
          description="Save what you've ticked as a collection and it lands here, ready to load back into the basket on another day."
        />
      )}

      <Modal
        isOpen={pendingLoad !== null}
        onClose={() => setPendingLoad(null)}
        title="Look up the names first?"
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setPendingLoad(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                const target = pendingLoad?.collection;
                setPendingLoad(null);
                if (target) void runLoad(target);
              }}
            >
              Look up and load
            </Button>
          </>
        }
      >
        <p className="text-sm text-neutral-700">
          {/* A count of requests, not an estimate of seconds: the first is a fact
              this app can state, the second would be a guess (`docs/claims.md`). */}
          This collection was saved without display names, so loading it takes{' '}
          {pluralize(pendingLoad?.cost ?? 0, REQUEST)}.
        </p>
      </Modal>

      <Modal
        isOpen={refusedCount !== null}
        onClose={() => setRefusedCount(null)}
        title="Nothing was loaded"
        size="sm"
        footer={
          <Button variant="secondary" size="sm" onClick={() => setRefusedCount(null)}>
            Close
          </Button>
        }
      >
        <p className="text-sm text-neutral-700">
          Loading this collection would take one kind past the {SELECTION_LIMIT.toLocaleString()}
          -entry limit, so the selection is unchanged. Clear a partition and load it again.
        </p>
      </Modal>

      <Modal
        isOpen={unnamed !== null}
        onClose={() => setUnnamed(null)}
        title="Nothing was loaded"
        size="sm"
        footer={
          <Button variant="secondary" size="sm" onClick={() => setUnnamed(null)}>
            Close
          </Button>
        }
      >
        <p className="text-sm text-neutral-700">
          {(unnamed?.length ?? 0).toLocaleString()} of this collection&rsquo;s entries could not be
          named, so the selection is unchanged. Loading part of a saved cohort would hand the next
          verb a smaller set than the one you kept.
        </p>
      </Modal>
    </div>
  );
};

export default CollectionsPane;
