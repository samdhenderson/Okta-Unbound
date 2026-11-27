/**
 * @module sidepanel/components/apps/detail/ActivityDayList
 * @description An app's System Log events, one block per day, newest first:
 * an icon for the kind of change, the event as a sentence, and its time.
 *
 * Pure render over {@link module:sidepanel/components/apps/detail/appActivity}'s
 * items. An event whose outcome was not `SUCCESS` says so in words, ahead of the
 * sentence. Names inside a sentence are tenant data — escaped React text.
 */
import React from 'react';
import { Badge, Eyebrow } from '../../shared';
import Icon, { type IconType } from '../../shared/Icon';
import { formatDateShort, formatTime } from '../../../../shared/utils/dateFormat';
import { ACTIVITY_KIND_LABELS, type ActivityDay, type ActivityKind } from './appActivity';

/** Props for {@link ActivityDayList}. */
export interface ActivityDayListProps {
  /** The days to draw, newest first. */
  days: ActivityDay[];
}

/** The glyph per kind of change. */
const KIND_ICON: Record<ActivityKind, IconType> = {
  assignments: 'users',
  settings: 'settings',
  status: 'bolt',
  other: 'list',
};

/** Okta's `FAILURE` → `Failure`. */
function outcomeText(outcome: string): string {
  return outcome.charAt(0) + outcome.slice(1).toLowerCase();
}

/** The events, grouped by day. */
const ActivityDayList: React.FC<ActivityDayListProps> = ({ days }) => (
  <div className="space-y-(--sp-rung)" data-testid="activity-days">
    {days.map((day) => (
      <section key={day.key} aria-labelledby={`activity-day-${day.key}`}>
        <Eyebrow as="h3" id={`activity-day-${day.key}`} className="mb-1.5">
          {formatDateShort(day.items[0].published)}
        </Eyebrow>
        <ul className="divide-y divide-neutral-100 rounded-md border border-neutral-200 bg-white">
          {day.items.map((item) => (
            <li
              key={item.id}
              className="flex items-start gap-(--sp-inline) px-(--sp-row-x) py-(--sp-row-y)"
              data-kind={item.kind}
            >
              <Icon
                type={KIND_ICON[item.kind]}
                size="sm"
                className="mt-0.5 shrink-0 text-neutral-400"
              />
              <div className="min-w-0 flex-1">
                {/* An event that did not succeed says so before its sentence, so
                    neither a sighted reader nor a screen reader takes it as a
                    change that landed. */}
                {item.outcome && (
                  <Badge
                    variant={item.outcome === 'FAILURE' ? 'danger' : 'neutral'}
                    className="mb-1"
                    title="Okta's outcome for this event"
                  >
                    {`Outcome: ${outcomeText(item.outcome)}`}
                  </Badge>
                )}
                <p className="text-sm text-neutral-900">
                  <span className="sr-only">{ACTIVITY_KIND_LABELS[item.kind]}: </span>
                  {item.sentence}
                </p>
              </div>
              <time dateTime={item.published} className="shrink-0 text-xs text-neutral-500">
                {formatTime(item.published)}
              </time>
            </li>
          ))}
        </ul>
      </section>
    ))}
  </div>
);

export default ActivityDayList;
