/**
 * @module sidepanel/components/selection/SelectionTab
 * @description The rail-hidden `selection` section's body — the surface that
 * reviews the entity-selection basket (ADR-0005), keeps a cohort worth keeping,
 * and puts a kept one back.
 *
 * One `DetailSection` per **non-empty** kind, in a stable declared order, each
 * holding the entries ticked for that kind and a partition-scoped `Clear`
 * button. An empty kind never appears — the basket's own `counts` already omits
 * it, and this component does not reintroduce the zero (`docs/claims.md`,
 * "absent is not zero"). Above them, the org's saved collections.
 *
 * ## Clearing a partition asks first
 *
 * `Clear` on a section empties that whole partition, and nothing re-ticks it
 * for you — a 1,200-person cohort assembled over twenty minutes is gone on one
 * press, with no more of an undo than `Clear all` has. So it goes through the
 * same confirm `Modal` shape as `SelectionActionBar`'s `Clear all`, naming the
 * partition and its size rather than the whole basket.
 *
 * ## One query, and counts that stay true under it
 *
 * The strip's sub-row search filters the saved collections and the ticked
 * entries alike. A section's title always states the **real** partition count;
 * when a filter is active the section adds `Showing 3 of 12.` beneath it. A
 * title that quietly became a filtered count would be the confidently-wrong
 * number `docs/claims.md` forbids, and a section that vanished under a filter
 * would make the basket look smaller than it is.
 *
 * ## Loading a collection can cost requests, and says so first
 *
 * A collection stores ids, plus display names only for users saved with them.
 * Reopening one therefore resolves names — free for groups, rules and apps via
 * the org snapshot, one shared call for policies, and **one request per user**
 * otherwise. When a load would spend requests, the count is stated and confirmed
 * before anything is spent; when a row cannot be named at all, the load is
 * refused whole rather than quietly landing a smaller cohort than the one that
 * was saved.
 */
import React, { useMemo, useState } from 'react';
import {
  Button,
  DetailSection,
  EmptyState,
  IconButton,
  ListRow,
  Modal,
  PageHeader,
  typeIcon,
  typeNounForms,
} from '../shared';
import Icon from '../shared/Icon';
import { useSelection } from '../../selection/useSelection';
import { useCollections } from '../../selection/useCollections';
import { useCollectionLoader } from '../../selection/useCollectionLoader';
import { userFetchCount } from '../../selection/collectionNames';
import { SELECTION_LIMIT, type SelectionKind } from '../../selection/selectionStore';
import type { Collection, CollectionRow } from '../../selection/collectionStore';
import { pluralNoun, pluralize } from '../../../shared/utils/plural';
import SelectionActionBar from './SelectionActionBar';
import SaveCollectionModal, { type SaveScope } from './SaveCollectionModal';
import CollectionsSection from './CollectionsSection';

/**
 * The basket's section order — people-shaped kinds lead, matching
 * `SelectionSummaryButton`'s `KIND_ORDER` so the chrome's breakdown and this
 * tab's sections never disagree about which kind reads first.
 */
const KIND_ORDER: readonly SelectionKind[] = ['user', 'group', 'app', 'rule', 'policy'];

/** Irregular plural: a request count reads "1 request", "12 requests". */
const REQUEST = { one: 'request', other: 'requests' };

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
 * The Selection tab: saved collections, one section per non-empty basket
 * partition, a remove control per entry, and the strip that saves, searches,
 * or clears.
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
  const loader = useCollectionLoader({ targetTabId, oktaOrigin });

  // Armed by a section's `Clear`, drives the confirm modal below. Holding the
  // *kind* rather than a boolean lets one modal serve every section, and lets
  // the confirm read the partition's own name and count.
  const [pendingClearKind, setPendingClearKind] = useState<SelectionKind | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [query, setQuery] = useState('');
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

  const needle = query.trim().toLowerCase();
  const matches = (name: string) => needle.length === 0 || name.toLowerCase().includes(needle);

  const nonEmptyKinds = KIND_ORDER.filter((kind) => (counts[kind] ?? 0) > 0);
  const pendingCount = pendingClearKind ? (counts[pendingClearKind] ?? 0) : 0;
  const pendingNoun = pendingClearKind
    ? pluralNoun(pendingCount, typeNounForms[pendingClearKind])
    : '';

  const existingNames = useMemo(() => collections.map((entry) => entry.name), [collections]);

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

      <div className="max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) space-y-(--sp-rung)">
        <CollectionsSection
          collections={collections}
          isReading={isReading}
          query={query}
          onLoad={handleLoad}
          onDelete={removeCollection}
          onRename={rename}
        />

        {total === 0
          ? // Only a page with nothing saved *and* nothing ticked is empty. With
            // collections present the section above is the answer, and a second
            // "nothing here" beneath it would contradict it.
            collections.length === 0 &&
            !isReading && (
              <EmptyState
                icon="clipboard-check"
                title="Nothing selected"
                description="Tick rows on any rung — a group's member list, the Users tab, wherever you're working — and they land here. The running count shows up beside Refresh at the top of the panel."
              />
            )
          : nonEmptyKinds.map((kind) => {
              const count = counts[kind] ?? 0;
              const forms = typeNounForms[kind];
              const entries = basket.picked.filter((ref) => ref.kind === kind);
              const shown = entries.filter((ref) => matches(ref.name));

              return (
                <DetailSection
                  key={kind}
                  // The true partition count, always — a filter narrows what is
                  // listed, never what is claimed.
                  title={`${count.toLocaleString()} ${pluralNoun(count, forms)} selected`}
                  actions={
                    <Button
                      variant="ghost"
                      size="sm"
                      icon="trash"
                      ariaLabel={`Clear ${forms.other}`}
                      onClick={() => setPendingClearKind(kind)}
                    >
                      Clear
                    </Button>
                  }
                >
                  {needle.length > 0 && (
                    <p className="mb-(--sp-inline) text-xs text-neutral-600">
                      {shown.length === 0
                        ? `No ${forms.other} match "${query.trim()}".`
                        : `Showing ${shown.length.toLocaleString()} of ${count.toLocaleString()}.`}
                    </p>
                  )}
                  <div className="space-y-(--sp-inline)">
                    {shown.map((ref) => (
                      <ListRow key={ref.id} density="compact">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-2">
                            <Icon
                              type={typeIcon[kind]}
                              size="sm"
                              className="shrink-0 text-neutral-400"
                            />
                            <span className="truncate text-sm font-semibold text-neutral-900">
                              {ref.name}
                            </span>
                          </span>
                          <IconButton
                            label={`Remove ${ref.name} from the selection`}
                            variant="ghost"
                            onClick={() => remove({ kind: ref.kind, id: ref.id })}
                          >
                            <Icon type="close" size="sm" />
                          </IconButton>
                        </div>
                      </ListRow>
                    ))}
                  </div>
                </DetailSection>
              );
            })}
      </div>

      <SaveCollectionModal
        isOpen={saveOpen}
        onClose={() => setSaveOpen(false)}
        counts={counts}
        existingNames={existingNames}
        onSave={handleSave}
      />

      <Modal
        isOpen={pendingClearKind !== null}
        onClose={() => setPendingClearKind(null)}
        title={pendingClearKind ? `Clear selected ${pendingNoun}?` : ''}
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setPendingClearKind(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                if (pendingClearKind) clearKind(pendingClearKind);
                setPendingClearKind(null);
              }}
            >
              Clear
            </Button>
          </>
        }
      >
        <p className="text-sm text-neutral-700">
          Clear {pendingCount.toLocaleString()} selected {pendingNoun}? This cannot be undone.
        </p>
      </Modal>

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

export default SelectionTab;
