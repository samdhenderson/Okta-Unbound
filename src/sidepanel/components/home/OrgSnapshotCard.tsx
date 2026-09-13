/**
 * @module sidepanel/components/home/OrgSnapshotCard
 * @description The Home tab's third region: what is worth fixing in this org.
 *
 * A findings list, two rows long. Each row is one actionable count — *4 group
 * rules paused* — and pressing it opens that tab with the matching filter
 * applied; the collection totals are a caption underneath. All of it reads from
 * the background-owned org snapshot, so a warm org renders at **zero requests**.
 * Which two rows, and the tests a third must pass, live in
 * {@link module:sidepanel/hooks/useOrgFigures}.
 *
 * The row reads left to right — a 20px glyph, the finding as a sentence, the
 * count in a fixed `3ch` right-aligned slot, the chevron — so the sentence is
 * what you scan and the number is what you land on. The glyph lead is identical
 * to {@link module:sidepanel/components/home/WorkingSetRow}'s, so the entity
 * rows above and the findings below read as one column.
 *
 * A finding with something to open is a control. Three rows are not, and each
 * says why on its own face: a collection still being read (a skeleton, holding
 * the number slot's width), a collection that cannot support a number (an em
 * dash and a sentence naming the missing read), and a walked **zero** (a
 * `text-success-text` glyph, nothing to open). "Nothing to fix" and "nothing
 * known" must not look the same.
 *
 * The footnote quotes the oldest walk behind the card and offers a Refresh. With
 * any collection unwalked there is no honest age, and the line says so. The four
 * states a figure can be in live in
 * {@link module:sidepanel/components/home/orgFigures}.
 */
import React from 'react';
import { Eyebrow, IconButton, ListRow, Skeleton } from '../shared';
// `Icon` is deliberately not in the barrel, so it keeps its direct import.
import Icon from '../shared/Icon';
import { getRelativeTime } from '../../../shared/utils/dateFormat';
import type { ListViewRequest, ListViewTab } from '../../listViewRequest';
import type { OrgBox, OrgSubCount } from './orgFigures';

/** Props for {@link OrgSnapshotCard}. */
export interface OrgSnapshotCardProps {
  /** One entry per collection: its total, and the findings drawn from it. */
  boxes: OrgBox[];
  /** Epoch millis of the oldest finished walk, or `null` when there is none. */
  readAt: number | null;
  /** Whether a refresh is in flight. */
  isRefreshing: boolean;
  /** Force a full walk. */
  onRefresh: () => void;
  /** Whether a refresh can be issued (needs a connected Okta tab). */
  canRefresh: boolean;
  /** Open a tab's list unfiltered — what a total in the caption does. */
  onOpenTab: (tab: ListViewTab) => void;
  /** Open a tab's list with a filter applied — what a finding does. */
  onOpenListView: (request: ListViewRequest) => void;
}

/**
 * The number slot. Fixed `3ch` and right-aligned so every row's digits stack
 * into one column and the loading placeholder holds the figure's width.
 */
const NUMBER_SLOT = 'shrink-0 min-w-[3ch] text-right text-base font-semibold tabular-nums';

/** Which colour the leading glyph takes, which is the row's whole state in one mark. */
function glyphTone(subCount: OrgSubCount): string {
  if (subCount.status === 'reading') return 'text-neutral-300';
  // A walked zero is an answer, and the only good news on this card.
  if (subCount.value === 0) return 'text-success-text';
  return 'text-neutral-400';
}

/**
 * The row interior, identical in every state. `items-center`, never
 * `items-start`: everything sits on the row midline, so a two-line label grows
 * the row symmetrically.
 */
const FindingBody: React.FC<{
  subCount: OrgSubCount;
  noteId: string;
  isControl: boolean;
}> = ({ subCount, noteId, isControl }) => {
  const recessed = subCount.value === null;

  return (
    <div className="flex min-w-0 items-center gap-3">
      <Icon type={subCount.icon} size="md" className={`shrink-0 ${glyphTone(subCount)}`} />

      <div className="min-w-0 flex-1">
        {subCount.status === 'reading' ? (
          <div className="space-y-1">
            <Skeleton
              variant="text"
              size="sm"
              width="w-3/4"
              label={`Reading ${subCount.label}`}
              className="text-left"
            />
            {/* The note's placeholder. `label=""` because the line above already
                carries this row's one announcement; a second `role="status"`
                would say the same thing twice. */}
            <Skeleton variant="text" size="sm" width="w-1/2" label="" />
          </div>
        ) : (
          <>
            <p
              className={`text-pretty text-sm font-medium ${
                recessed ? 'text-neutral-600' : 'text-neutral-900'
              }`}
            >
              {subCount.label}
            </p>
            {subCount.note && (
              <p
                id={noteId}
                className={`text-xs ${
                  subCount.status === 'partial' ? 'text-warning-text' : 'text-neutral-600'
                }`}
              >
                {subCount.note}
              </p>
            )}
          </>
        )}
      </div>

      <span
        data-testid="org-finding-value"
        className={`${NUMBER_SLOT} ${recessed ? 'text-neutral-400' : 'text-neutral-900'}`}
        // The em dash and the placeholder are shape; the note beside them
        // carries the meaning.
        aria-hidden={subCount.value === null ? 'true' : undefined}
      >
        {subCount.status === 'reading' ? '·' : (subCount.value?.toLocaleString() ?? '—')}
      </span>

      {isControl ? (
        <Icon type="chevron-right" size="xs" className="shrink-0 text-neutral-400" />
      ) : (
        // Holds the chevron's 12px so the number column stays aligned between a
        // row you can open and one you cannot.
        <span aria-hidden="true" className="w-3 shrink-0" />
      )}
    </div>
  );
};

/** One finding row: a `ListRow` card, a control only when there is something to open. */
const Finding: React.FC<{
  subCount: OrgSubCount;
  onOpen: (request: ListViewRequest) => void;
}> = ({ subCount, onOpen }) => {
  const noteId = `org-finding-note-${subCount.key}`;
  // A zero is a real answer with nothing behind it; a `null` has nothing to
  // stand behind at all. Neither may be a control.
  const isControl = subCount.value !== null && subCount.value > 0;

  if (!isControl) {
    return (
      <ListRow as="li" density="comfortable">
        <FindingBody subCount={subCount} noteId={noteId} isControl={false} />
      </ListRow>
    );
  }

  return (
    <li>
      {/*
        `as="button"` rather than a `<li>` with an `onClick`: the row is the
        click target, and a click target has to be reachable from the keyboard
        and announce itself as a control. `ListRow` supplies the focus ring and
        `.press` for it. The accessible name carries the number as well as the
        sentence — the count is the fact, and a name of "Group rules paused"
        alone would drop it — and `describedBy` adds the note, which is where a
        partial walk says so.
      */}
      <ListRow
        as="button"
        density="comfortable"
        onClick={() => onOpen(subCount.request)}
        ariaLabel={`${subCount.label} — ${subCount.value?.toLocaleString()}`}
        describedBy={subCount.note ? noteId : undefined}
      >
        <FindingBody subCount={subCount} noteId={noteId} isControl />
      </ListRow>
    </li>
  );
};

/**
 * Render the org snapshot card.
 *
 * @param props - See {@link OrgSnapshotCardProps}.
 */
const OrgSnapshotCard: React.FC<OrgSnapshotCardProps> = ({
  boxes,
  readAt,
  isRefreshing,
  onRefresh,
  canRefresh,
  onOpenTab,
  onOpenListView,
}) => {
  const age = readAt === null ? null : getRelativeTime(new Date(readAt).toISOString());
  const findings = boxes.flatMap((box) => box.subCounts);
  // A total with no number is left out of the caption: the findings list
  // already carries the sentence explaining what is missing.
  const totals = boxes.filter((box) => box.value !== null);

  return (
    <section aria-label="This org" className="space-y-2">
      <div className="flex items-center justify-between gap-(--sp-inline)">
        <Eyebrow as="h3">This org</Eyebrow>
        {/*
          One control, not one per collection: `syncSnapshot` is org-wide — it
          walks every collection and coalesces concurrent callers per origin —
          so a per-row refresh could not refresh only that row.
        */}
        <IconButton
          label="Refresh this org"
          variant="ghost"
          onClick={onRefresh}
          disabled={!canRefresh || isRefreshing}
        >
          <Icon type="refresh" size="sm" className={isRefreshing ? 'animate-spin' : undefined} />
        </IconButton>
      </div>

      {/*
        Cards with a gap, not one bordered container with `divide-y`: two rows do
        not make a table-like surface, and as cards they carry `ListRow`'s own
        hover border and press response.
      */}
      <ul className="space-y-1">
        {findings.map((subCount) => (
          <Finding key={subCount.key} subCount={subCount} onOpen={onOpenListView} />
        ))}
      </ul>

      {totals.length > 0 && (
        <p className="flex flex-wrap items-baseline gap-(--sp-inline) text-xs text-neutral-600">
          {totals.map((box, index) => (
            <React.Fragment key={box.key}>
              {index > 0 && (
                <span aria-hidden="true" className="text-neutral-300">
                  ·
                </span>
              )}
              {/*
                Chromeless text-link, the same one `GroupFilterPanel`'s "Clear
                all" takes: there is no shared text-link primitive, and a
                `Button` would out-weigh the findings the card leads with.
                `.press` (not `-subtle`) because the target is a word, not a row.
              */}
              <button
                type="button"
                onClick={() => onOpenTab(box.tab)}
                className="press rounded-sm px-0.5 text-primary-text underline decoration-primary-highlight underline-offset-2 hover:bg-primary-light active:brightness-90 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
              >
                {box.status === 'partial' ? 'at least ' : ''}
                {box.value?.toLocaleString()} {box.noun}
              </button>
            </React.Fragment>
          ))}
        </p>
      )}

      <p className="text-xs text-neutral-600">
        {age
          ? `Counts as Okta reports them · read ${age}`
          : // Not omitted, and not guessed: say why there is no age.
            'Counts as Okta reports them. No age stated — not every collection has finished a read.'}
      </p>
    </section>
  );
};

export default OrgSnapshotCard;
