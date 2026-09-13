/**
 * @module sidepanel/components/selection/CollectionsSection
 * @description The Selection rung's *Saved collections* section — the named
 * cohorts of {@link module:sidepanel/selection/collectionStore}, listed so one
 * can be loaded back into the basket, renamed, or forgotten.
 *
 * A view only: every fact arrives as a prop and every verb leaves as a
 * callback, so the storage round-trip lives in the hook that owns it. It
 * replaces `GroupCollections`, which read `chrome.storage` itself, held its own
 * copy of the list, and could show two identically-named rows.
 *
 * ## Absent, not empty
 *
 * The section renders **nothing at all** while the first read is in flight, and
 * nothing when the org has no collections. A list that has not been read yet is
 * not "no collections" (`docs/claims.md`), and an empty shell with a heading
 * over a void asserts a fact this component has not been given — the Selection
 * tab owns the page-level empty state.
 *
 * ## A filtered heading stays honest
 *
 * Under an active query the heading keeps naming the whole set and the section
 * states what it is showing of it — `Showing 3 of 12.` A query that matches
 * nothing states the absence by name rather than leaving the reader looking at
 * a section that silently lost its rows.
 *
 * ## Deleting asks, and then leaves
 *
 * Forgetting a collection is irreversible with no symmetric undo, so it goes
 * through a confirm `Modal` naming the collection (`docs/action-bars.md`). The
 * confirmed row then holds its mount while `animate-collapse-out` runs, so the
 * list closes the gap behind it rather than snapping upward under the cursor —
 * skipped outright under `prefers-reduced-motion`.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Button, DetailSection, IconButton, Input, ListRow, Modal, typeNounForms } from '../shared';
import Icon from '../shared/Icon';
import { pluralNoun } from '../../../shared/utils/plural';
import { formatDateShort } from '../../../shared/utils/dateFormat';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { COLLECTION_LIMIT, COLLECTION_NAME_MAX } from '../../selection/collectionStore';
import type {
  Collection,
  CollectionRow,
  SaveOutcome,
  SaveRefusal,
} from '../../selection/collectionStore';
import type { SelectionKind } from '../../selection/selectionStore';

/**
 * Upper bound on the delete exit hold, in milliseconds. Mirrors `--dur-quick`,
 * the duration of `animate-collapse-out` in `tailwind.css` — keep the two in
 * step if that token moves. Only a fallback: the hold is normally released by
 * the row's own `animationend`.
 */
const DELETE_EXIT_MS = 140;

/**
 * The order kinds are named in a row's summary — people-shaped kinds lead,
 * matching `SelectionTab`'s section order so the two never disagree about which
 * kind reads first.
 */
const KIND_ORDER: readonly SelectionKind[] = ['user', 'group', 'app', 'rule', 'policy'];

/**
 * Why a rename was refused, said in plain language.
 *
 * Keyed by the store's reason code: the gate is the code, and this map is only
 * the sentence, so the copy can be rewritten without moving a decision
 * (`docs/claims.md`).
 */
const REFUSAL_COPY: Record<SaveRefusal, string> = {
  'duplicate-name': 'Another collection in this org already has that name.',
  'blank-name': 'A collection needs a name.',
  'name-too-long': `A name is at most ${COLLECTION_NAME_MAX} characters.`,
  'too-many': `This org already holds its limit of ${COLLECTION_LIMIT} collections.`,
  'too-big': 'That collection holds more entities than can be saved.',
  'no-origin': 'No Okta org is connected, so there is nothing to rename here.',
};

/**
 * What one collection holds, per kind — `12 users · 3 groups`.
 *
 * A kind with no rows is left out of the sentence entirely rather than stated
 * as a zero, and every noun comes from `typeNounForms`, so a collection of
 * policies never reads "3 policys".
 *
 * @param rows - The collection's saved entities.
 * @returns The summary, or `''` when the collection holds nothing.
 */
function summariseRows(rows: CollectionRow[]): string {
  const counts = new Map<SelectionKind, number>();
  for (const row of rows) counts.set(row.kind, (counts.get(row.kind) ?? 0) + 1);

  return KIND_ORDER.filter((kind) => (counts.get(kind) ?? 0) > 0)
    .map((kind) => {
      const count = counts.get(kind) ?? 0;
      return `${count.toLocaleString()} ${pluralNoun(count, typeNounForms[kind])}`;
    })
    .join(' · ');
}

/** Props for {@link CollectionsSection}. */
export interface CollectionsSectionProps {
  /** The org's saved collections, newest first. */
  collections: Collection[];
  /** True until the first read settles. */
  isReading: boolean;
  /** Active search query. '' means no filter. */
  query: string;
  /** Put a collection's entities back in the basket. */
  onLoad: (collection: Collection) => void;
  /** Forget one collection. */
  onDelete: (id: string) => void;
  /** Rename one. Resolves to the outcome so a collision can be reported in place. */
  onRename: (id: string, name: string) => Promise<SaveOutcome>;
}

/**
 * The saved-collections list: one row per named cohort, with Load, an inline
 * rename, and a confirmed delete.
 *
 * @param props - See {@link CollectionsSectionProps}.
 */
const CollectionsSection: React.FC<CollectionsSectionProps> = ({
  collections,
  isReading,
  query,
  onLoad,
  onDelete,
  onRename,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [refusal, setRefusal] = useState<SaveRefusal | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Collection | null>(null);
  // Id of the row currently sliding out, or null. The row stays mounted wearing
  // `.animate-collapse-out` until the animation ends (or the fallback fires),
  // and only then is `onDelete` called.
  const [exitingId, setExitingId] = useState<string | null>(null);
  const reducedMotion = useReducedMotion();

  const commitDelete = useCallback(
    (id: string) => {
      setExitingId((prev) => (prev === id ? null : prev));
      onDelete(id);
    },
    [onDelete],
  );

  // Fallback release for the exit hold: the row's own `animationend` normally
  // fires first, but this guarantees the delete still completes if the row is
  // unmounted some other way or the animation never dispatches (jsdom, tests).
  useEffect(() => {
    if (!exitingId) return;
    const id = exitingId;
    const timer = window.setTimeout(() => commitDelete(id), DELETE_EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [exitingId, commitDelete]);

  const startRename = (collection: Collection) => {
    setEditingId(collection.id);
    setEditName(collection.name);
    setRefusal(null);
  };

  const cancelRename = () => {
    setEditingId(null);
    setEditName('');
    setRefusal(null);
  };

  const commitRename = async (id: string) => {
    const outcome = await onRename(id, editName);
    if (outcome.refused !== null) {
      setRefusal(outcome.refused);
      return;
    }
    cancelRename();
  };

  const needle = query.trim().toLowerCase();
  const shown = needle
    ? collections.filter((entry) => entry.name.toLowerCase().includes(needle))
    : collections;

  // A list that has not been read yet is not an empty one, and an org with
  // nothing saved is a section that isn't there — never an empty shell.
  if (isReading || collections.length === 0) return null;

  const description = needle
    ? shown.length > 0
      ? `Showing ${shown.length.toLocaleString()} of ${collections.length.toLocaleString()}.`
      : `No collections match "${query.trim()}".`
    : undefined;

  return (
    <>
      <DetailSection
        title="Saved collections"
        description={description}
        itemCount={collections.length}
      >
        <div className="space-y-(--sp-inline)">
          {shown.map((collection) => {
            const summary = summariseRows(collection.rows);
            const isEditing = editingId === collection.id;

            return (
              // The exit animation runs on a wrapper rather than the row: the
              // gap-closing collapse needs an `animationend` listener, and the
              // row's chrome stays `ListRow`'s job either way.
              <div
                key={collection.id}
                className={
                  collection.id === exitingId ? 'pointer-events-none animate-collapse-out' : ''
                }
                onAnimationEnd={() => {
                  if (collection.id === exitingId) commitDelete(collection.id);
                }}
              >
                <ListRow density="compact">
                  {isEditing ? (
                    <div className="flex items-start gap-(--sp-field)">
                      <Input
                        value={editName}
                        onChange={(value) => {
                          setEditName(value);
                          setRefusal(null);
                        }}
                        size="sm"
                        ariaLabel={`Rename ${collection.name}`}
                        error={refusal ? REFUSAL_COPY[refusal] : undefined}
                        className="flex-1"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void commitRename(collection.id);
                          if (e.key === 'Escape') cancelRename();
                        }}
                      />
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => void commitRename(collection.id)}
                      >
                        Save
                      </Button>
                      <Button variant="ghost" size="sm" onClick={cancelRename}>
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-semibold text-neutral-900">
                          {collection.name}
                        </span>
                        <span className="text-xs text-neutral-500">
                          {summary === '' ? 'No entities saved' : summary} · Saved{' '}
                          {formatDateShort(collection.savedAt)}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="secondary"
                          size="xs"
                          ariaLabel={`Load ${collection.name}`}
                          onClick={() => onLoad(collection)}
                        >
                          Load
                        </Button>
                        <IconButton
                          label={`Rename ${collection.name}`}
                          variant="ghost"
                          onClick={() => startRename(collection)}
                        >
                          <Icon type="pencil" size="sm" />
                        </IconButton>
                        <IconButton
                          label={`Delete ${collection.name}`}
                          variant="ghost"
                          onClick={() => setPendingDelete(collection)}
                        >
                          <Icon type="trash" size="sm" />
                        </IconButton>
                      </span>
                    </div>
                  )}
                </ListRow>
              </div>
            );
          })}
        </div>
      </DetailSection>

      <Modal
        isOpen={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title={pendingDelete ? `Delete "${pendingDelete.name}"?` : ''}
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setPendingDelete(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                const target = pendingDelete;
                setPendingDelete(null);
                if (!target) return;
                if (reducedMotion) commitDelete(target.id);
                else setExitingId(target.id);
              }}
            >
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-neutral-700">
          This forgets the saved collection. The entities in it are untouched in Okta, and nothing
          restores the collection afterwards.
        </p>
      </Modal>
    </>
  );
};

export default CollectionsSection;
