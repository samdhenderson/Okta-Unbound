/**
 * @module sidepanel/components/entityActivity/ActivityDetailSheet
 * @description One event's facts in a docked bottom sheet: what happened and when, the
 * outcome, the actor, the targets, the source, Okta's verdicts, and (collapsed) the ids,
 * pivots and raw type.
 *
 * @remarks
 * - A section named by its sentence, not a dialog: no trap, no `aria-modal`, so the list
 *   behind it stays usable and the caller can step it with the arrow keys.
 * - Stepping to an end disables the pressed step button; focus moves to the other one (or Close).
 * - Escape inside the sheet calls `onClose`; the caller returns focus to the row.
 * - The value menu is the caller's: the sheet reports which value and where it was pressed.
 *
 * @see docs/activity.md
 */
import React, { useEffect, useId, useMemo, useRef, type ComponentRef } from 'react';
import { Badge, IconButton } from '../shared';
import Icon from '../shared/Icon';
import type { ActivityItem } from '../../activity/activityItems';
import type { ActivityPivot } from '../../activity/activityScope';
import { formatInstant } from '../../../shared/utils/dateFormat';
import ActivitySentence from './ActivitySentence';
import { deriveDetail } from './activityDetail';
import { ActivitySheetRecord } from './ActivitySheetRecord';
import { ActivitySheetSections } from './ActivitySheetSections';
import { useRuleNames } from './ruleNames';
import type { ValueMenuHandler } from './ActivitySheetParts';

/** Props for {@link ActivityDetailSheet}. */
export interface ActivityDetailSheetProps {
  /** The open event; `null` renders nothing. */
  item: ActivityItem | null;
  /** The validated org origin; an Okta link is drawn only when it and the id are valid. */
  oktaOrigin: string | null;
  /** Close the sheet (the close button, Escape). The caller returns focus to the row. */
  onClose: () => void;
  /** Step to the previous (`-1`, up the list) or next (`1`) event. */
  onStep: (dir: 1 | -1) => void;
  /** Whether there is an event before this one. Defaults to `true`. */
  canStepPrevious?: boolean;
  /** Whether there is an event after this one. Defaults to `true`. */
  canStepNext?: boolean;
  /** Open the row value menu for a pressed actor, target or IP value. */
  onValueMenu?: ValueMenuHandler;
  /** Open a pivot; omitted where the pane offers none. */
  onPivot?: (pivot: ActivityPivot) => void;
  /** The pivot this pane already is, so it is not offered again. */
  currentPivot?: Pick<ActivityPivot, 'by' | 'id'>;
  /** Controls the pane adds beside the time (*Show on picture*); omitted when it has none. */
  actions?: React.ReactNode;
  /** Placement classes; the default docks to the bottom of the scroller. */
  className?: string;
}

/**
 * The sheet's height, one value for the sheet and for the list's scroll margin behind it
 * (`ActivityDayList`): a share of the panel, capped so the list keeps room on a short one.
 */
export const SHEET_HEIGHT = 'clamp(12rem,55vh,30rem)';
/** The list's rows scroll clear of a docked sheet: {@link SHEET_HEIGHT} as a class. */
export const DOCKED_ROW_SCROLL_MARGIN = '[&_li[data-row-id]]:scroll-mb-[clamp(12rem,55vh,30rem)]';
const DOCK = 'sticky bottom-0 z-30 h-[clamp(12rem,55vh,30rem)]';

/** The sheet. */
const ActivityDetailSheet: React.FC<ActivityDetailSheetProps> = ({
  item,
  oktaOrigin,
  onClose,
  onStep,
  canStepPrevious = true,
  canStepNext = true,
  onValueMenu,
  onPivot,
  currentPivot,
  actions,
  className = DOCK,
}) => {
  const bodyRef = useRef<HTMLDivElement>(null);
  const previous = useRef<ComponentRef<'button'>>(null);
  const next = useRef<ComponentRef<'button'>>(null);
  const close = useRef<ComponentRef<'button'>>(null);
  const stepped = useRef<1 | -1 | null>(null);
  const titleId = useId();
  const ruleNames = useRuleNames();
  const itemId = item?.id;
  const detail = useMemo(
    () =>
      item
        ? deriveDetail(item, oktaOrigin, { offerPivots: Boolean(onPivot), currentPivot, ruleNames })
        : null,
    [item, oktaOrigin, onPivot, currentPivot, ruleNames],
  );

  // A new event starts at its top, not where the last one was scrolled to.
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [itemId]);

  // The step that reached an end disabled the button that was pressed: focus moves on to the
  // other step, or Close, rather than falling to the page.
  useEffect(() => {
    const dir = stepped.current;
    stepped.current = null;
    if (dir === null) return;
    const [here, other, canOther] =
      dir === 1
        ? [canStepNext, previous.current, canStepPrevious]
        : [canStepPrevious, next.current, canStepNext];
    if (!here) (canOther ? other : close.current)?.focus();
  }, [itemId, canStepPrevious, canStepNext]);

  const step = (dir: 1 | -1) => {
    stepped.current = dir;
    onStep(dir);
  };

  if (!item || !detail) return null;

  return (
    <section
      aria-labelledby={titleId}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault();
          onClose();
        }
      }}
      className={`flex flex-col border-t-2 border-neutral-900 bg-white ${className}`}
    >
      <header className="flex items-start gap-2 border-b border-neutral-200 py-2 pr-3 pl-4">
        <div className="min-w-0 flex-1">
          <p id={titleId} className="text-sm font-semibold text-neutral-900">
            {detail.badge && (
              <Badge variant={detail.badge.tone} className="mr-1.5 align-middle">
                {detail.badge.word}
              </Badge>
            )}
            <ActivitySentence sentence={detail.sentence} />
          </p>
          {(detail.when || actions) && (
            <div className="flex flex-wrap items-center gap-x-(--sp-inline)">
              {detail.when && (
                <time dateTime={detail.when.iso} className="text-xs text-neutral-600">
                  {formatInstant(detail.when.at)}
                </time>
              )}
              {actions}
            </div>
          )}
        </div>
        <IconButton
          label="Previous event"
          variant="subtle"
          disabled={!canStepPrevious}
          buttonRef={previous}
          onClick={() => step(-1)}
        >
          <Icon type="chevron-down" size="sm" className="rotate-180" />
        </IconButton>
        <IconButton
          label="Next event"
          variant="subtle"
          disabled={!canStepNext}
          buttonRef={next}
          onClick={() => step(1)}
        >
          <Icon type="chevron-down" size="sm" />
        </IconButton>
        <IconButton label="Close" variant="subtle" buttonRef={close} onClick={onClose}>
          <Icon type="close" size="sm" />
        </IconButton>
      </header>
      <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <ActivitySheetSections detail={detail} onValueMenu={onValueMenu} />
        <ActivitySheetRecord detail={detail} item={item} onPivot={onPivot} />
      </div>
    </section>
  );
};

export default ActivityDetailSheet;
