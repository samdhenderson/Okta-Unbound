/**
 * @module sidepanel/components/entityActivity/ActivityEntryRow
 * @description One row of an Activity list: an event, or a fold of several that share a request,
 * an import job, a rule's run, Okta's syncs or one actor's repeats on a day.
 *
 * @remarks
 * - Line one is the sentence and the time; line two is the actor, the place and, for an event no
 *   template states, the raw type. Rank is the mark column (alert, bar, glyph) and the sentence's
 *   weight, and the accessible name starts `Refused.` or `Notable.`, so it never rests on paint.
 * - A press anywhere on the row calls `onOpen`; only a fold has a chevron, which expands it in
 *   place. The list owns what is open and renders a fold's members as rows of their own.
 * - Names are tenant data, rendered as escaped React text. The row is a bare `memo`, and hover and
 *   focus reach the pane through `onPoint` and `onHover` without re-rendering any other row.
 *
 * @see docs/activity.md
 */
import React, { useMemo } from 'react';
import { Badge, IconButton, ListRow, StretchedButton } from '../shared';
import Icon from '../shared/Icon';
import type { ActivityEntry, ActivityItem } from '../../activity/activityItems';
import {
  foldSubtitle,
  foldSubtitleParts,
  foldSummary,
  headlineRefused,
  type FoldSummary,
} from '../../activity/digest/foldHeadline';
import { sentenceText, type ActivityViewpoint } from '../../activity/activitySentences';
import { OUTCOME_WORD } from '../../activity/outcome';
import ActivitySentence from './ActivitySentence';
import ActivityRowMark from './ActivityRowMark';
import ActivityRowMeta from './ActivityRowMeta';
import { useActorText } from './activityActor';
import { outcomeText } from './activityCopy';
import {
  RANK_PREFIX,
  rowRank,
  rowRawType,
  rowSentence,
  rowSource,
  rowTime,
  type RowRank,
} from './activityRow';

/** Props for {@link ActivityEntryRow}. */
export interface ActivityEntryRowProps {
  entry: ActivityEntry;
  viewpoint: ActivityViewpoint;
  /** The fold's summary, when the list has it; a fold without one summarises itself. */
  summary?: FoldSummary | null;
  /** The page is about the actor: leave the actor out of line two. */
  hideActor?: boolean;
  /** A fold is open (its members follow it as rows). */
  isExpanded?: boolean;
  onToggle?: (id: string) => void;
  /** A press on the row: open this event (a fold opens its lead event). */
  onOpen: (itemId: string) => void;
  /** The opened event, when this entry holds it. */
  openId?: string | null;
  /** One member of an open fold: one compact line, indented. */
  member?: boolean;
  /** The key the list roves by, when it differs from the entry's id (a member). */
  rowId?: string;
  /** The row is the list's tab stop. Omit it outside a roving list. */
  tabbable?: boolean;
  /** Pointer or focus on the row; the timeline marks its time. */
  onHover?: (published: string | null) => void;
  /** Pointer or focus on the row, as the events it holds; the picture rings their stop. */
  onPoint?: (itemIds: readonly string[] | null) => void;
  /** A press on the row: select these events on the picture. */
  onSelect?: (itemIds: readonly string[]) => void;
  /** The picture's selection holds this row's events: highlighted, `aria-current`. */
  current?: boolean;
  /** Layout classes on the row (a scroll margin). */
  className?: string;
}

const WEIGHT: Record<RowRank, string> = {
  refused: 'font-semibold text-neutral-900',
  notable: 'font-semibold text-neutral-900',
  standard: 'font-medium text-neutral-900',
  routine: 'font-normal text-neutral-700',
};

/** The outcome badge: `Refused`, or Okta's own word for any other result. */
const OutcomeBadge: React.FC<{ item: ActivityItem }> = ({ item }) => {
  if (item.outcomeClass === 'refused') {
    return (
      <Badge variant="danger" className="mr-1.5 align-middle">
        {OUTCOME_WORD.refused}
      </Badge>
    );
  }
  if (item.outcomeClass === 'other' && item.outcome) {
    return <Badge className="mr-1.5 align-middle">{outcomeText(item.outcome)}</Badge>;
  }
  return null;
};

/** One row of the list. */
const ActivityEntryRow: React.FC<ActivityEntryRowProps> = ({
  entry,
  viewpoint,
  summary,
  hideActor = false,
  isExpanded = false,
  onToggle,
  onOpen,
  openId = null,
  member = false,
  rowId,
  tabbable,
  onHover,
  onPoint,
  onSelect,
  current = false,
  className = '',
}) => {
  const isFold = entry.type === 'story';
  const head = isFold ? entry.items[0] : entry.item;
  const id = rowId ?? (isFold ? entry.id : entry.item.id);
  const folded = useMemo(
    () => (isFold ? (summary ?? foldSummary(entry, viewpoint)) : null),
    [entry, isFold, summary, viewpoint],
  );
  const itemIds = useMemo(
    () => (isFold ? entry.items.map((item) => item.id) : [entry.item.id]),
    [entry, isFold],
  );
  const actorText = useActorText(head.attribution);

  const rank: RowRank = folded
    ? headlineRefused(folded.headline)
      ? 'refused'
      : folded.headline.notable
        ? 'notable'
        : folded.minTier === 3
          ? 'routine'
          : 'standard'
    : rowRank(head);
  const compact = member || (!isFold && rank === 'routine');
  const sentence = folded ? folded.headline.sentence : rowSentence(head);
  const text = sentenceText(sentence);
  const time = rowTime(isFold ? entry.items : [head]);
  const sharedActorName = folded?.sharedActor && !hideActor ? (actorText ?? undefined) : undefined;
  const subtitle = folded ? foldSubtitle(folded, sharedActorName) : null;
  const subtitleParts = folded ? foldSubtitleParts(folded, sharedActorName) : null;
  const opened = !isFold && openId === head.id;
  const openTarget = folded ? folded.headline.leadItem.id : head.id;
  const label = [`${RANK_PREFIX[rank]}${text}`, subtitle, time.text].filter(Boolean).join(', ');

  const point = (on: boolean) => {
    onHover?.(on ? head.published : null);
    onPoint?.(on ? itemIds : null);
  };
  const press = () => {
    onSelect?.(itemIds);
    onOpen(openTarget);
  };

  return (
    <ListRow
      as="li"
      frame="flush"
      density="row"
      state={current || opened ? 'highlighted' : 'default'}
      ariaCurrent={current || opened}
      onPointerEnter={() => point(true)}
      onPointerLeave={() => point(false)}
      onFocus={() => point(true)}
      onBlur={() => point(false)}
      className={`hover:bg-neutral-50 ${compact ? 'min-h-7' : 'min-h-13'} ${member ? 'bg-neutral-50 pl-9' : ''} ${className}`}
      dataAttributes={{
        'data-row-id': id,
        'data-entry-id': id,
        'data-kind': head.kind,
        ...(opened ? { 'data-opened': 'true' } : {}),
      }}
    >
      <StretchedButton
        label={label}
        title=""
        current={current || opened}
        onClick={press}
        tabIndex={tabbable === undefined ? undefined : tabbable ? 0 : -1}
      />
      <div
        className={`pointer-events-none relative z-10 flex @container ${compact ? 'items-center' : 'items-start'} gap-(--sp-inline) [&_a]:pointer-events-auto [&_button]:pointer-events-auto`}
      >
        <ActivityRowMark rank={rank} kind={head.kind} compact={compact} />
        <div className="min-w-0 flex-1">
          {compact ? (
            <p className={`truncate text-xs ${WEIGHT[rank]}`}>
              <OutcomeBadge item={head} />
              <ActivitySentence sentence={sentence} />
              {!hideActor && (
                <span className="font-normal text-neutral-600">
                  {' · '}
                  {actorText ?? <span className="italic">Not logged</span>}
                </span>
              )}
            </p>
          ) : (
            <>
              <p className={`line-clamp-2 text-sm ${WEIGHT[rank]}`}>
                {folded ? (
                  headlineRefused(folded.headline) && (
                    <Badge variant="danger" className="mr-1.5 align-middle">
                      {OUTCOME_WORD.refused}
                    </Badge>
                  )
                ) : (
                  <OutcomeBadge item={head} />
                )}
                <ActivitySentence sentence={sentence} />
              </p>
              {subtitleParts ? (
                <p className="flex min-w-0 text-xs text-neutral-600">
                  {subtitleParts.map((part, i) => {
                    // A name or a reason may be long: it gives way. A count never does.
                    const cut = part.kind === 'actor' || part.kind === 'reason';
                    return (
                      <React.Fragment key={part.kind}>
                        {i > 0 && <span className="shrink-0 whitespace-pre"> · </span>}
                        <span
                          title={cut ? part.text : undefined}
                          className={cut ? 'min-w-0 truncate' : 'shrink-0 whitespace-nowrap'}
                        >
                          {part.text}
                        </span>
                      </React.Fragment>
                    );
                  })}
                </p>
              ) : (
                <ActivityRowMeta
                  attribution={head.attribution}
                  hideActor={hideActor}
                  source={rowSource(head)}
                  rawType={rowRawType(head, text)}
                />
              )}
            </>
          )}
        </div>
        <time
          dateTime={head.published}
          className="shrink-0 text-right text-xs whitespace-nowrap text-neutral-600 tabular-nums"
        >
          {time.text}
          {time.from && <small className="block text-xs text-neutral-600">{time.from}</small>}
        </time>
        {isFold && (
          <IconButton
            label={`Show the events in ${text}`}
            variant="subtle"
            size="sm"
            expanded={isExpanded}
            className="-my-1 shrink-0"
            onClick={() => onToggle?.(id)}
          >
            <Icon
              type="chevron-right"
              size="sm"
              className={`transition-transform duration-(--dur-quick) ${isExpanded ? 'rotate-90' : ''}`}
            />
          </IconButton>
        )}
      </div>
    </ListRow>
  );
};

export default React.memo(ActivityEntryRow);
