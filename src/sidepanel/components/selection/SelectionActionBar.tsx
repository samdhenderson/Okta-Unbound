/**
 * @module sidepanel/components/selection/SelectionActionBar
 * @description The Selection rung's verb strip: the wrapper for the basket, following
 * `UserActionBar`'s reference shape.
 *
 * @remarks
 * - Two verbs act on the whole page, and they sit in different places because the questions
 *   in `docs/action-bars.md` separate them.
 * - `Save as collection` is in the row, and is the strip's one `primary`. Its object is the
 *   whole basket, and opening the modal counts as acting. Nothing is destroyed, and a saved
 *   collection can simply be deleted again, so it has no business behind **More** with a
 *   confirm.
 * - `Clear all` sits in the tier behind **More**, with a confirm `Modal` stating the
 *   consequence: nothing re-ticks the basket, so a second press cannot undo the first. It
 *   is hand-drawn in {@link ActionBarProps.expansion} rather than declared as an
 *   `ActionDescriptor`, because a descriptor carries no JSX and so cannot hold the
 *   consequence sentence that sits beside the button.
 * - Clearing one partition is not here. Its object is one kind's data rather than the whole
 *   page, so the roster pane offers it on that section (`DetailSection.actions`).
 * - The band renders whenever there is a basket or a collection, because an org with saved
 *   collections has something to search and load even with nothing ticked. Both verbs need
 *   a basket as their object, so they are omitted individually rather than taking the
 *   search field down with them. A verb with no object is omitted, never shipped disabled.
 *
 * @see docs/action-bars.md
 */
import React, { useState } from 'react';
import { ActionBar, Button, Input, Modal, type ActionDescriptor } from '../shared';
import Icon from '../shared/Icon';
import { pluralize, type NounForms } from '../../../shared/utils/plural';

/** Irregular plural: the basket holds "entities", not "entitys". */
const ENTITY: NounForms = { one: 'entity', other: 'entities' };

/** Props for {@link SelectionActionBar}. */
export interface SelectionActionBarProps {
  /**
   * How many entities are in the basket, across every kind. Governs whether the
   * two verbs appear at all, and is quoted in the confirm modal's copy.
   */
  total: number;
  /**
   * Whether this org has any saved collection.
   *
   * Keeps the band, and therefore the search field, alive on a page that has
   * collections to look through but nothing ticked.
   */
  hasCollections: boolean;
  /** Current search text. `''` means no filter. */
  query: string;
  /** Called as the reader types. */
  onQueryChange: (value: string) => void;
  /** Open the save-a-collection modal. */
  onSaveCollection: () => void;
  /** Empty the whole basket. Wired to `useSelection().clearAll`. */
  onClearAll: () => void;
  /**
   * Pin the strip below the header while the page scrolls under it. Defaults to
   * `true`; pass `false` in a story, where there is nothing to scroll.
   */
  sticky?: boolean;
}

/**
 * The Selection rung's action strip: `Save as collection` in the row, `Clear
 * all` behind **More** with a confirm modal, and the page's search field in the
 * band's sub-row.
 *
 * @example
 * ```tsx
 * <SelectionActionBar
 *   total={selection.total}
 *   hasCollections={collections.length > 0}
 *   query={query}
 *   onQueryChange={setQuery}
 *   onSaveCollection={() => setSaveOpen(true)}
 *   onClearAll={selection.clearAll}
 * />
 * ```
 */
const SelectionActionBar: React.FC<SelectionActionBarProps> = ({
  total,
  hasCollections,
  query,
  onQueryChange,
  onSaveCollection,
  onClearAll,
  sticky = true,
}) => {
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Nothing ticked and nothing saved means nothing to act on and nothing to
  // search — the band would be chrome around an empty page.
  if (total === 0 && !hasCollections) return null;

  const actions: ActionDescriptor[] =
    total > 0
      ? [
          {
            id: 'save-collection',
            label: 'Save as collection',
            icon: 'plus',
            variant: 'primary',
            priority: 'pinned',
            onClick: onSaveCollection,
            title: 'Name this selection and keep it',
            testId: 'save-collection',
          },
        ]
      : [];

  return (
    <ActionBar
      ariaLabel="Actions for the selection basket"
      sticky={sticky}
      actions={actions}
      testId="selection-action-bar"
      subRow={
        <Input
          type="search"
          value={query}
          onChange={onQueryChange}
          placeholder="Search what you've picked, and what you've saved..."
          size="lg"
          icon={<Icon type="search" size="md" />}
          ariaLabel="Search the selection and saved collections"
        />
      }
      expansion={
        total > 0 ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-(--sp-field)">
              <span className="text-xs text-danger-text">
                Empties every partition. There is no undo.
              </span>
              <Button variant="danger" size="sm" icon="trash" onClick={() => setConfirmOpen(true)}>
                Clear all
              </Button>
            </div>
            <Modal
              isOpen={confirmOpen}
              onClose={() => setConfirmOpen(false)}
              title="Clear all selected entities?"
              size="sm"
              footer={
                <>
                  <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(false)}>
                    Cancel
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      onClearAll();
                      setConfirmOpen(false);
                    }}
                  >
                    Clear all
                  </Button>
                </>
              }
            >
              <p className="text-sm text-neutral-700">
                Clear all {pluralize(total, ENTITY)}? This cannot be undone.
              </p>
            </Modal>
          </>
        ) : undefined
      }
    />
  );
};

export default SelectionActionBar;
