/**
 * @module sidepanel/components/entityActivity/ActivityPivotStack
 * @description Holds the investigation views opened from an Activity pane. The pane stays
 * mounted underneath, hidden, so *Back* returns to it with its filters, open rows and
 * read events exactly as they were.
 *
 * @remarks
 * - A pivot from a view stacks another view on top. Every view under it stays mounted too.
 * - Focus follows the stack. A pushed view takes focus, and Back returns it to the control
 *   that opened the view.
 *
 * @see docs/activity.md
 */
import React, {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import ActivityQueryView from './ActivityQueryView';
import type { ReadActivity } from './useEntityActivity';
import type { ActivityPivot } from '../../activity/activityScope';
import type { ActivityRange } from '../../activity/activityWindow';
import {
  getRecordedRequestIds,
  subscribeRecordedRequestIds,
} from '../../activity/recordedRequestIds';

/** Props for {@link ActivityPivotStack}. */
export interface ActivityPivotStackProps {
  /** The entity the root pane is about, for the first Back control. */
  rootLabel: string;
  readActivity: ReadActivity;
  connected: boolean;
  isActive: boolean;
  ruleNames?: ReadonlyMap<string, string>;
  /** The root pane's range: a view opened from it opens at this range. Defaults to 90 days. */
  range?: ActivityRange;
  /** The validated org origin, for Okta links and saved views in the views. */
  oktaOrigin?: string | null;
  /** The root pane, given the handler that opens a pivot. */
  children: (onPivot: (pivot: ActivityPivot) => void) => React.ReactNode;
}

const DEFAULT_RANGE: ActivityRange = { kind: 'preset', preset: '90d' };

/** The label a view's Back control returns to. */
function labelOf(pivot: ActivityPivot): string {
  if (pivot.by === 'actor') return pivot.label;
  return pivot.by === 'transaction' ? 'the request' : 'the session';
}

/** The stack. */
const ActivityPivotStack: React.FC<ActivityPivotStackProps> = ({
  rootLabel,
  readActivity,
  connected,
  isActive,
  ruleNames,
  range = DEFAULT_RANGE,
  oktaOrigin = null,
  children,
}) => {
  // Each level keeps the control that opened it, so Back can hand focus back, and the range
  // it opens at: the range of the view it was opened from.
  const [stack, setStack] = useState<
    { pivot: ActivityPivot; opener: HTMLElement | null; range: ActivityRange }[]
  >([]);
  const [focusTarget, setFocusTarget] = useState<'top' | HTMLElement | null>(null);
  const idPrefix = useId();
  const levelId = (level: number) => `${idPrefix}-level-${level}`;

  const rootRange = useRef(range);
  useEffect(() => {
    rootRange.current = range;
  });
  const push = useCallback((pivot: ActivityPivot, from?: ActivityRange) => {
    const active = document.activeElement;
    setStack((prev) => [
      ...prev,
      {
        pivot,
        opener: active instanceof HTMLElement ? active : null,
        range: from ?? rootRange.current,
      },
    ]);
    setFocusTarget('top');
  }, []);
  // The root pane's pivots open at the pane's range; a view's own pass the range it is on.
  const pushFromRoot = useCallback((pivot: ActivityPivot) => push(pivot), [push]);
  const pop = useCallback(() => {
    setFocusTarget(stack[stack.length - 1]?.opener ?? null);
    setStack((prev) => prev.slice(0, -1));
  }, [stack]);

  useEffect(() => {
    if (focusTarget === null) return;
    if (focusTarget === 'top') document.getElementById(levelId(stack.length))?.focus();
    else focusTarget.focus();
    setFocusTarget(null);
    // levelId is derived from the stable useId prefix.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTarget, stack.length]);

  const recordedRequestIds = useSyncExternalStore(
    subscribeRecordedRequestIds,
    getRecordedRequestIds,
  );
  const depth = stack.length;

  return (
    <>
      <div hidden={depth > 0} className={depth > 0 ? 'hidden' : undefined}>
        {children(pushFromRoot)}
      </div>
      {stack.map(({ pivot, range: opensAt }, index) => {
        const level = index + 1;
        const visible = level === depth;
        return (
          <div
            key={`${index}:${pivot.by}:${pivot.id}`}
            id={levelId(level)}
            role="group"
            aria-labelledby={`${levelId(level)}-heading`}
            tabIndex={-1}
            hidden={!visible}
            className={visible ? 'focus:outline-none' : 'hidden'}
          >
            <ActivityQueryView
              pivot={pivot}
              onBack={pop}
              onPivot={push}
              initialRange={opensAt}
              oktaOrigin={oktaOrigin}
              headingId={`${levelId(level)}-heading`}
              backLabel={index > 0 ? labelOf(stack[index - 1].pivot) : rootLabel}
              readActivity={readActivity}
              recordedRequestIds={recordedRequestIds}
              connected={connected}
              isActive={isActive && visible}
              ruleNames={ruleNames}
            />
          </div>
        );
      })}
    </>
  );
};

export default ActivityPivotStack;
