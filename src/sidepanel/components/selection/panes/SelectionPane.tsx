/**
 * @module sidepanel/components/selection/panes/SelectionPane
 * @description The Selection rung's **Selection** pane — the roster of what is
 * currently ticked, one `DetailSection` per **non-empty** kind in a stable
 * declared order, each with its entries and a partition-scoped `Clear`.
 *
 * An empty kind never appears: the basket's own `counts` already omits it, and
 * this pane does not reintroduce the zero (`docs/claims.md`, "absent is not
 * zero").
 *
 * ## Clearing a partition asks first
 *
 * `Clear` empties that whole partition and nothing re-ticks it for you — a
 * 1,200-person cohort assembled over twenty minutes is gone on one press, with
 * no more of an undo than `Clear all` has. So it goes through the same confirm
 * `Modal` shape as `SelectionActionBar`'s `Clear all`, naming the partition and
 * its size rather than the whole basket. The confirm is owned here because its
 * object is one section's data, not the page.
 *
 * ## Converters sit with the roster they edit
 *
 * A `convert` verb — *Add these groups' members to the user selection* — shapes
 * the selection rather than Okta, so it belongs beside the list it changes
 * rather than in Actions among the verbs that spend requests on the org. Every
 * converter is additive by construction: the verb contract hands it `addMany`
 * and nothing else, so no converter can untick its own source.
 *
 * The converter strip is **omitted** when nothing in it can run, rather than
 * standing empty above the roster — an unavailable verb has no object, and a
 * verb with no object is not shown (`docs/claims.md`).
 *
 * ## Counts that stay true under a filter
 *
 * A section's title always states the **real** partition count; under an active
 * query the section adds `Showing 3 of 12.` beneath it. A title that quietly
 * became a filtered count would be the confidently-wrong number
 * `docs/claims.md` forbids.
 */
import React, { useState } from 'react';
import {
  Button,
  DetailSection,
  EmptyState,
  IconButton,
  ListRow,
  Modal,
  typeIcon,
  typeNounForms,
} from '../../shared';
import Icon from '../../shared/Icon';
import { pluralNoun } from '../../../../shared/utils/plural';
import { costSentence } from '../../../selection/verbs/costSentence';
import { availableVerbs } from '../../../selection/verbs/registry';
import type { BasketVerb } from '../../../selection/verbs/types';
import type { SelectionBasket, SelectionKind } from '../../../selection/selectionStore';

/**
 * The pane's section order — people-shaped kinds lead, matching
 * `SelectionSummaryButton`'s `KIND_ORDER` so the chrome's breakdown and this
 * roster never disagree about which kind reads first.
 */
const KIND_ORDER: readonly SelectionKind[] = ['user', 'group', 'app', 'rule', 'policy'];

/** Props for {@link SelectionPane}. */
export interface SelectionPaneProps {
  /** The basket being reviewed. */
  basket: SelectionBasket;
  /** Entities ticked per kind. A kind with none is absent from the record. */
  counts: Partial<Record<SelectionKind, number>>;
  /** Active search text from the rung's strip. `''` means no filter. */
  query: string;
  /** Untick one entity. */
  onRemove: (ref: { kind: SelectionKind; id: string }) => void;
  /** Empty one partition, once the reader has confirmed it here. */
  onClearKind: (kind: SelectionKind) => void;
  /**
   * Every `convert` verb in the registry, available or not. Defaults to none,
   * which is the state a story renders in.
   */
  converters?: readonly BasketVerb[];
  /** Start a converter. Required only once `converters` is non-empty. */
  onRunConverter?: (verb: BasketVerb) => void;
}

/**
 * The roster of the selection basket: one section per non-empty kind, a remove
 * control per entry, and a confirmed per-partition `Clear`.
 *
 * @param props - See {@link SelectionPaneProps}.
 */
const SelectionPane: React.FC<SelectionPaneProps> = ({
  basket,
  counts,
  query,
  onRemove,
  onClearKind,
  converters = [],
  onRunConverter,
}) => {
  // Armed by a section's `Clear`, drives the confirm modal below. Holding the
  // *kind* rather than a boolean lets one modal serve every section, and lets
  // the confirm read the partition's own name and count.
  const [pendingClearKind, setPendingClearKind] = useState<SelectionKind | null>(null);

  const needle = query.trim().toLowerCase();
  const matches = (name: string) => needle.length === 0 || name.toLowerCase().includes(needle);

  const nonEmptyKinds = KIND_ORDER.filter((kind) => (counts[kind] ?? 0) > 0);
  const pendingCount = pendingClearKind ? (counts[pendingClearKind] ?? 0) : 0;
  const pendingNoun = pendingClearKind
    ? pluralNoun(pendingCount, typeNounForms[pendingClearKind])
    : '';

  const total = nonEmptyKinds.reduce((sum, kind) => sum + (counts[kind] ?? 0), 0);

  // A converter with no handler would be a verb that cannot run, so the strip
  // needs both a runnable verb and somewhere to send it.
  const runnableConverters = onRunConverter ? availableVerbs(converters, counts, basket) : [];

  return (
    <div role="tabpanel" aria-label="Selection" className="space-y-(--sp-rung)">
      {total === 0 ? (
        <EmptyState
          icon="clipboard-check"
          title="Nothing selected"
          description="Tick rows on any rung — a group's member list, the Users tab, wherever you're working — and they land here. The running count shows up beside Refresh at the top of the panel."
        />
      ) : (
        <>
          {runnableConverters.length > 0 && onRunConverter && (
            <DetailSection title="Shape the selection">
              <div className="space-y-(--sp-inline)">
                {runnableConverters.map((verb) => (
                  <ListRow key={verb.id} density="compact">
                    <div className="flex items-start justify-between gap-(--sp-field)">
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-neutral-900">
                          {verb.title}
                        </span>
                        <span className="block text-xs text-neutral-600">
                          {costSentence(verb.cost(basket))}
                        </span>
                      </span>
                      <Button
                        variant="secondary"
                        size="sm"
                        ariaLabel={verb.title}
                        onClick={() => onRunConverter(verb)}
                      >
                        {verb.label}
                      </Button>
                    </div>
                  </ListRow>
                ))}
              </div>
            </DetailSection>
          )}

          {nonEmptyKinds.map((kind) => {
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
                      <div className="flex items-center justify-between gap-(--sp-inline)">
                        <span className="flex min-w-0 items-center gap-(--sp-inline)">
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
                          onClick={() => onRemove({ kind: ref.kind, id: ref.id })}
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
        </>
      )}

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
                if (pendingClearKind) onClearKind(pendingClearKind);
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
    </div>
  );
};

export default SelectionPane;
