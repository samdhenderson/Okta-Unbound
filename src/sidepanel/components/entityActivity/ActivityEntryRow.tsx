/**
 * @module sidepanel/components/entityActivity/ActivityEntryRow
 * @description One row of an Activity list: a single event, or a story folding
 * several (one request or job, one rule's run, Okta's syncs, or one actor's
 * repeats on a day). The row opens in place: an event to its facts and pivots, a story to its
 * events.
 *
 * @remarks
 * - Built on `ListRow`'s `body` slot with an `IconButton` disclosure, the History rows' shape.
 * - Line one is the sentence, written from the page's point of view; line two is who did it.
 *   A non-success outcome says so in words before the sentence.
 * - Names are tenant data, rendered as escaped React text.
 * - The same row draws in the list and under the Activity picture, so the two cannot
 *   disagree.
 * - A press anywhere on the header that is not a link opens the row and, in the list,
 *   selects its events on the picture; the chevron is the keyboard's way to do both. The row
 *   the picture has selected is current (`aria-current`, highlighted).
 *
 * @see docs/activity.md
 */
import React, { useId, useState } from 'react';
import { Badge, Button, IconButton, ListRow } from '../shared';
import Icon, { type IconType } from '../shared/Icon';
import { formatTime } from '../../../shared/utils/dateFormat';
import {
  storyHeadline,
  type ActivityEntry,
  type ActivityItem,
  type StoryBasis,
} from '../../activity/activityItems';
import {
  ACTIVITY_KIND_LABELS,
  sentenceText,
  type ActivityKind,
  type ActivityViewpoint,
} from '../../activity/activitySentences';
import type { ActivityPivot } from '../../activity/activityScope';
import ActivitySentence from './ActivitySentence';
import AttributionChip from './AttributionChip';
import ActivityEventFacts from './ActivityEventFacts';
import { eventsText, outcomeText } from './activityCopy';

/** What a fold's events share, in words. */
const STORY_BASIS_LABEL: Record<StoryBasis, string> = {
  request: '1 request',
  import: '1 import job',
  rule: '1 rule, 1 day',
  sync: 'Okta, 1 day',
  repeat: 'Same actor and outcome, 1 day',
};

/** The glyph per kind. */
const KIND_ICON: Record<ActivityKind, IconType> = {
  membership: 'users',
  access: 'app',
  lifecycle: 'bolt',
  account: 'user',
  factors: 'shield',
  signin: 'key',
  settings: 'settings',
  rules: 'filter',
  policies: 'lock',
  other: 'list',
};

/** How many of a story's events show before *Show N more*. */
const STORY_PREVIEW = 5;

/** Props for {@link ActivityEntryRow}. */
export interface ActivityEntryRowProps {
  entry: ActivityEntry;
  viewpoint: ActivityViewpoint;
  /** The page is about the actor: leave the actor out of every chip. */
  hideActor?: boolean;
  isExpanded: boolean;
  onToggle: (id: string) => void;
  onPivot?: (pivot: ActivityPivot) => void;
  currentPivot?: Pick<ActivityPivot, 'by' | 'id'>;
  /** Pointer or focus on the row; the timeline marks its time. */
  onHover?: (published: string | null) => void;
  /** Pointer or focus on the row, as the events it holds; the picture rings their stop. */
  onPoint?: (itemIds: readonly string[] | null) => void;
  /** A press on the header or the chevron: select these events on the picture. */
  onSelect?: (itemIds: readonly string[]) => void;
  /** The picture's selection holds this row's events: highlighted, `aria-current`. */
  current?: boolean;
  /** Offered inside the opened row when its events are drawn on the picture. */
  onShowOnPicture?: () => void;
  /** Layout classes on the row (a scroll margin). */
  className?: string;
}

/** The outcome badge and sentence, as one line. */
const Statement: React.FC<{ item: ActivityItem }> = ({ item }) => (
  <>
    {item.outcome && (
      <Badge variant={item.outcomeClass === 'refused' ? 'danger' : 'neutral'} className="mr-1.5">
        {outcomeText(item.outcome)}
      </Badge>
    )}
    <span className="sr-only">{`${ACTIVITY_KIND_LABELS[item.kind]}: `}</span>
    <ActivitySentence sentence={item.sentence} />
  </>
);

/** `09:02` or `09:02–09:05`. */
function timeSpan(items: readonly ActivityItem[]): string {
  const newest = formatTime(items[0].published);
  const oldest = formatTime(items[items.length - 1].published);
  return newest === oldest ? newest : `${oldest}–${newest}`;
}

/** One entry row. */
const ActivityEntryRow: React.FC<ActivityEntryRowProps> = ({
  entry,
  viewpoint,
  hideActor = false,
  isExpanded,
  onToggle,
  onPivot,
  currentPivot,
  onHover,
  onPoint,
  onSelect,
  current = false,
  onShowOnPicture,
  className,
}) => {
  const bodyId = useId();
  const [shown, setShown] = useState(STORY_PREVIEW);
  const head = entry.type === 'event' ? entry.item : entry.items[0];
  const isStory = entry.type === 'story';
  const id = isStory ? entry.id : entry.item.id;
  const headline = isStory ? storyHeadline(entry, viewpoint) : head.sentence;
  const failures = isStory
    ? entry.items.filter((item) => item.outcomeClass === 'refused').length
    : 0;
  const sameActor =
    !isStory ||
    entry.items.every((item) => item.attribution.actor.id === head.attribution.actor.id);
  const itemIds = isStory ? entry.items.map((item) => item.id) : [entry.item.id];
  const press = () => {
    // Opening selects; closing leaves the picture where it is.
    if (!isExpanded) onSelect?.(itemIds);
    onToggle(id);
  };

  return (
    <ListRow
      as="li"
      density="row"
      state={current ? 'highlighted' : 'default'}
      ariaCurrent={current}
      className={className}
      dataAttributes={{ 'data-kind': head.kind, 'data-entry-id': id }}
      headerClassName={onSelect ? 'cursor-pointer' : undefined}
      onHeaderClick={(event) => {
        // Links and the chevron do their own thing; the rest of the header opens.
        if ((event.target as Element).closest('button, a, input')) return;
        press();
      }}
      body={
        <div
          id={bodyId}
          className="disclose"
          data-open={isExpanded}
          inert={!isExpanded || undefined}
        >
          <div>
            {isExpanded && onShowOnPicture && (
              <div className="border-t border-neutral-200 px-(--sp-row-x) pt-(--sp-row-y)">
                <Button variant="link" size="sm" onClick={onShowOnPicture}>
                  Show on picture
                </Button>
              </div>
            )}
            {entry.type === 'event' ? (
              isExpanded && (
                <ActivityEventFacts
                  item={entry.item}
                  onPivot={onPivot}
                  currentPivot={currentPivot}
                />
              )
            ) : (
              <ul className="space-y-1 border-t border-neutral-200 px-(--sp-row-x) py-(--sp-row-y)">
                {entry.items.slice(0, shown).map((item) => (
                  <li key={item.id} className="flex items-start gap-(--sp-inline) text-xs">
                    <div className="min-w-0 flex-1 text-neutral-900">
                      <Statement item={item} />
                      {!sameActor && (
                        <div className="mt-0.5">
                          <AttributionChip attribution={item.attribution} hideActor={hideActor} />
                        </div>
                      )}
                    </div>
                    <time dateTime={item.published} className="shrink-0 text-neutral-600">
                      {formatTime(item.published)}
                    </time>
                  </li>
                ))}
                {entry.items.length > shown && (
                  <li>
                    <Button variant="ghost" size="sm" onClick={() => setShown(entry.items.length)}>
                      {`Show ${(entry.items.length - shown).toLocaleString()} more`}
                    </Button>
                  </li>
                )}
              </ul>
            )}
          </div>
        </div>
      }
    >
      <div
        className="flex items-start gap-(--sp-inline)"
        onPointerEnter={() => {
          onHover?.(head.published);
          onPoint?.(itemIds);
        }}
        onPointerLeave={() => {
          onHover?.(null);
          onPoint?.(null);
        }}
        onFocus={() => {
          onHover?.(head.published);
          onPoint?.(itemIds);
        }}
        onBlur={() => {
          onHover?.(null);
          onPoint?.(null);
        }}
      >
        <Icon type={KIND_ICON[head.kind]} size="sm" className="mt-0.5 shrink-0 text-neutral-500" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-neutral-900">
            {isStory ? (
              <>
                {failures > 0 && (
                  <Badge variant="danger" className="mr-1.5">
                    {`${failures.toLocaleString()} failed`}
                  </Badge>
                )}
                <ActivitySentence sentence={headline} />
              </>
            ) : (
              <Statement item={head} />
            )}
          </p>
          {isStory && (
            <p className="text-xs text-neutral-600">
              {`${STORY_BASIS_LABEL[entry.basis]} · ${eventsText(entry.items.length)}`}
            </p>
          )}
          {!isStory && head.raw && (
            <p className="font-mono text-xs text-neutral-500">{head.eventType}</p>
          )}
          {!isStory && head.outcomeReason && head.outcome && (
            <p className="text-xs text-neutral-600">{`Reason: ${head.outcomeReason}`}</p>
          )}
          {sameActor && (
            <div className="mt-1">
              <AttributionChip attribution={head.attribution} hideActor={hideActor} />
            </div>
          )}
        </div>
        <time dateTime={head.published} className="shrink-0 text-xs text-neutral-600">
          {isStory ? timeSpan(entry.items) : formatTime(head.published)}
        </time>
        <IconButton
          label={`${isExpanded ? 'Hide' : 'Show'} details of ${sentenceText(headline)}`}
          variant="ghost"
          size="sm"
          expanded={isExpanded}
          controls={bodyId}
          className="-my-1 shrink-0"
          onClick={press}
        >
          <Icon
            type="chevron-right"
            size="sm"
            className={`transition-transform duration-(--dur-quick) ${isExpanded ? 'rotate-90' : ''}`}
          />
        </IconButton>
      </div>
    </ListRow>
  );
};

export default ActivityEntryRow;
