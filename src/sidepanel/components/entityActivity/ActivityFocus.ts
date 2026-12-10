/**
 * @module sidepanel/components/entityActivity/ActivityFocus
 * @description One selection for an Activity pane, shared by its picture and its
 * list, so choosing in either shows in both.
 *
 * @remarks
 * - The picture owns the selection: it publishes the events its selected stop was drawn from,
 *   and every list row holding one is current (`aria-current`).
 * - A row asks the picture to select it (a header press), and the picture answers by selecting
 *   the stop that holds it. A row under the pointer or focus is *pointed*, and the picture
 *   rings its stop.
 * - Nothing here reads: revealing a row raises how many the list draws, among events already
 *   held.
 * - `EntityActivityPane` provides it. A picture drawn outside a pane (the Users tab's report)
 *   finds none and offers no list links.
 *
 * @see docs/activity.md
 */
import { createContext, useContext } from 'react';
import type { ActivityItem } from '../../activity/activityItems';
import type { ActivityPivot } from '../../activity/activityScope';
import type { ActivityViewpoint } from '../../activity/activitySentences';

/** Where some events stand in the pane's list. */
export type ListPlace =
  /** A row holds them, or will once revealed. */
  | 'shown'
  /** They were read, and the filters in force hide every one. */
  | 'filtered-out'
  /** The list does not hold them (a check-in read for the picture alone). */
  | 'absent';

/** A row's ask to be selected on the picture; `seq` makes a repeat ask new. */
export interface FocusRequest {
  itemIds: readonly string[];
  seq: number;
}

/** The pane's *Read 3 more pages* press, as the readout offers it. */
export interface OlderEvents {
  /** Older events remain in the window. */
  available: boolean;
  /** A walk is reading. */
  reading: boolean;
  /** The last walk ended on a page that failed. */
  failed: boolean;
  onReadMore: () => void;
}

/** What {@link ActivityFocusContext} holds. */
export interface ActivityFocusValue {
  /** The events the picture's selection was drawn from. */
  selectedIds: ReadonlySet<string>;
  /** The picture states its selection's events. */
  publishSelected: (itemIds: readonly string[]) => void;
  /** The events every drawn mark stands for, so a row knows it is on the picture. */
  drawnIds: ReadonlySet<string>;
  /** The picture states every event it drew. */
  publishDrawn: (itemIds: readonly string[]) => void;
  /** Events held by the row under the pointer or focus. */
  pointed: readonly string[] | null;
  point: (itemIds: readonly string[] | null) => void;
  /** The latest row's ask to be selected. */
  request: FocusRequest | null;
  requestSelect: (itemIds: readonly string[]) => void;
  /** The list's events by id, for drawing a stop's events with the list's own row. */
  itemsById: ReadonlyMap<string, ActivityItem>;
  viewpoint: ActivityViewpoint;
  hideActor: boolean;
  onPivot?: (pivot: ActivityPivot) => void;
  currentPivot?: Pick<ActivityPivot, 'by' | 'id'>;
  /** Where these events stand in the list. */
  listPlace: (itemIds: readonly string[]) => ListPlace;
  /** Reveal the first row holding these events, scroll to it and focus its header. */
  showInList: (itemIds: readonly string[]) => void;
  /** Lift every filter, as the controls' chips do one at a time. */
  clearFilters: () => void;
  /** Narrow the list to the local day holding a moment. */
  onlyDay: (at: number) => void;
  /** The event the pane's detail sheet shows, or `null`. */
  openId: string | null;
  /** Show an event in the pane's detail sheet (a readout row's press). */
  open: (itemId: string) => void;
  /** The picture's plot registers itself, for *Show on picture*. */
  registerPlot: (element: HTMLElement | null) => void;
  /** Scroll the picture into view and focus its plot. */
  showOnPicture: () => void;
  older: OlderEvents;
}

/** The pane's focus; `null` outside a pane. */
export const ActivityFocusContext = createContext<ActivityFocusValue | null>(null);

/** The nearest pane's focus, or `null` outside one. */
export function useActivityFocus(): ActivityFocusValue | null {
  return useContext(ActivityFocusContext);
}

/**
 * The scroll margin a row or the picture takes so a sticky band never covers it:
 * the page header's, the docked strip's and the filter bar's published heights, plus the rung gap.
 * `PageHeader` publishes `--header-h`; a docked `ActionBar` publishes `--strip-h`
 * on its tab panel (0 on a rung with no docked strip).
 */
export const STICKY_SCROLL_MARGIN =
  'scroll-mt-[calc(var(--header-h,0px)+var(--strip-h,0px)+var(--filter-bar-h,0px)+var(--sp-rung))]';
