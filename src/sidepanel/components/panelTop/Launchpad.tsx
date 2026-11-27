/**
 * @module sidepanel/components/panelTop/Launchpad
 * @description The launchpad, opened from the Menu button: one overlay that holds the org and session, a
 * search field, and — until the first keystroke — the launchpad (Go to, entity
 * actions, Jump back, Panel). After it, grouped search results for the rest of
 * the menu session.
 *
 * Presentational: state comes from
 * {@link module:sidepanel/components/panelTop/useLaunchpad}, search rows from
 * {@link module:sidepanel/components/panelTop/useLaunchpadSearch}. Every verb
 * arrives with its handler, so none renders without one.
 *
 * **Keyboard.** The items sit in a `role="menu"` below the head (the head's
 * field and close button are outside it, as a menu may own only groups and
 * items); every item is a `menuitem` out of the tab order,
 * and the menu moves focus itself. Down from the field enters the items, Up/Down
 * and Home/End move between them, Up from the first returns to the field. In
 * search mode the caret stays in the field and Up/Down move a highlight instead,
 * Enter opening the highlighted row. Escape closes from anywhere inside.
 *
 * Positioned `absolute` over its relatively positioned chrome parent, with its
 * left padding clearing the Menu button's column so the button (which sits above
 * the menu) stays in place.
 *
 * **Open and close.** It drops in (`.drop-in`) and, on close, rises out
 * (`.drop-out` under `data-state="closing"`) rather than vanishing:
 * {@link module:sidepanel/components/panelTop/useExitPresence} holds it mounted,
 * `inert`, for that one animation, showing what it showed at the moment it
 * closed. Each open remounts it, so its entrance plays every time. Reduced motion
 * and `[data-motion='off']` unmount it at once.
 */
import React, { useCallback, useId } from 'react';
import type { ReadFailure } from '../../../shared/readFailure';
import { IconButton, Input } from '../shared';
import Icon from '../shared/Icon';
import LaunchpadLaunchView, { type LaunchpadLaunchViewProps } from './LaunchpadLaunchView';
import LaunchpadResults, { type LaunchpadResultsProps } from './LaunchpadResults';
import {
  flattenGroups,
  KIND_TAG,
  type LaunchpadResultItem,
  type LaunchpadSessionKind,
} from './launchpadModel';
import { useExitPresence } from './useExitPresence';
import { shortcutLabel } from '../../../shared/utils/platform';

/** Props for {@link Launchpad}. */
export interface LaunchpadProps
  extends
    Omit<LaunchpadLaunchViewProps, 'pick'>,
    Omit<
      LaunchpadResultsProps,
      'pick' | 'query' | 'groups' | 'status' | 'error' | 'onRunCommand' | 'highlightIndex'
    > {
  /** Whether the menu is open. Closed, it plays its exit and then renders nothing. */
  open: boolean;
  /** The org's host (`example.okta.com`). `null` when there is no Okta tab. */
  org: string | null;
  /** Which session the head describes — picks the session line's colour. */
  sessionKind: LaunchpadSessionKind;
  /** The session line, stated by the caller from what it knows. */
  sessionLine: string;
  /** The search box's value. */
  query: string;
  /** Called on every keystroke in the search box. */
  onQueryChange: (query: string) => void;
  /** Sticky search mode: results replace the launchpad. */
  searching: boolean;
  /** Search result groups in render order. */
  resultGroups: LaunchpadResultsProps['groups'];
  /** Where search stands. */
  searchStatus: LaunchpadResultsProps['status'];
  /** The failure to show when `searchStatus` is `error`. */
  searchError?: string | null;
  /** Why the search failed, as a reason code. */
  searchFailure?: ReadFailure | null;
  /** Run the failed search again. */
  onRetrySearch?: () => void;
  /** The highlighted row across all groups, already clamped. */
  highlightIndex: number;
  /** Move the highlight by one across `count` rows. */
  onMoveHighlight: (delta: 1 | -1, count: number) => void;
  /** Enter with no row to open: resolve the Okta id in the box. */
  onSubmitId?: () => void;
  /** Close the menu — Escape, ✕, and after every pick. */
  onClose: () => void;
  /** The search field gained or lost focus — it blocks the pointer-leave close. */
  onInputFocusChange?: (focused: boolean) => void;
  /** Ref to the menu surface, so closing can tell whether focus was inside. */
  menuRef?: React.Ref<HTMLDivElement>;
  /** Ref to the search field, so opening from the keyboard can focus it. */
  inputRef?: React.Ref<HTMLInputElement>;
}

/** The session line's ink, by session — never read from the line's text. */
const SESSION_INK: Record<LaunchpadSessionKind, string> = {
  live: 'text-neutral-600',
  readonly: 'text-neutral-700',
  expiring: 'text-warning-text',
  lost: 'text-danger-text',
  none: 'text-neutral-600',
};

/**
 * The surface. `pl-17.5` is the Menu button's column — the same clearance as the
 * panel top's chrome bar. No top padding: the 48px head row is the chrome bar's
 * own band, so the Menu button (centred in that band) sits level with it.
 */
const surfaceClasses =
  'drop-in absolute top-0 -right-px -left-px z-10 flex min-h-full flex-col ' +
  'gap-(--sp-toolbar) rounded-md border border-t-0 border-neutral-200 bg-white ' +
  'pr-(--sp-row-x) pb-(--sp-row-y) pl-17.5 shadow-(--shadow-overlay)';

/** What the screen reader hears for the highlighted row. */
function announce(item: LaunchpadResultItem | undefined, index: number, total: number): string {
  if (!item) return '';
  const label =
    item.type === 'entity'
      ? `${item.entity.name}, ${KIND_TAG[item.entity.kind]}`
      : item.command.label;
  return `${label}, ${index + 1} of ${total}`;
}

/** What the surface adds to {@link LaunchpadProps}: the exit window. */
interface LaunchpadSurfaceProps extends LaunchpadProps {
  /** Playing the exit — `data-state="closing"`, and `inert`. */
  closing: boolean;
  /** The surface's own `animationend`, which ends the exit hold. */
  onExitEnd: (event: React.AnimationEvent<HTMLElement>) => void;
}

/** The launchpad: the Menu button's overlay, held through its exit animation. */
const Launchpad: React.FC<LaunchpadProps> = (props) => {
  // Closing resets the query and search mode, so the exit plays over the last
  // open render's props rather than flashing the launch view.
  const { present, closing, generation, shown, onAnimationEnd } = useExitPresence(
    props.open,
    props,
  );
  if (!present) return null;
  return (
    <LaunchpadSurface key={generation} {...shown} closing={closing} onExitEnd={onAnimationEnd} />
  );
};

/** The surface and its live region. */
const LaunchpadSurface: React.FC<LaunchpadSurfaceProps> = (props) => {
  const {
    closing,
    onExitEnd,
    org,
    sessionKind,
    sessionLine,
    query,
    onQueryChange,
    searching,
    resultGroups,
    searchStatus,
    searchError,
    searchFailure,
    onRetrySearch,
    highlightIndex,
    onMoveHighlight,
    onSubmitId,
    onClose,
    onInputFocusChange,
    menuRef,
    inputRef,
    onOpenEntity,
  } = props;
  const orgId = useId();

  const pick = useCallback(
    (run: () => void) => () => {
      run();
      onClose();
    },
    [onClose],
  );

  const flat = flattenGroups(resultGroups);

  const activate = (item: LaunchpadResultItem) => {
    if (item.type === 'entity') pick(() => onOpenEntity(item.entity))();
    else pick(item.command.run)();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    const menu = event.currentTarget;
    // The menu is non-modal: Tab off either end of the surface closes it, and the
    // close returns focus to the Menu button rather than to content hidden behind it.
    if (event.key === 'Tab') {
      const stops = Array.from(
        menu.querySelectorAll<HTMLElement>('button:not([tabindex="-1"]), input'),
      );
      const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
      if (event.target === edge) {
        event.preventDefault();
        onClose();
      }
      return;
    }
    const field = menu.querySelector<HTMLInputElement>('input[type="search"]');
    const items = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const focusItem = (index: number) => items[index]?.focus();

    if (event.target === field) {
      if (searching) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          onMoveHighlight(event.key === 'ArrowDown' ? 1 : -1, flat.length);
        } else if (event.key === 'Enter') {
          event.preventDefault();
          const item = flat[highlightIndex];
          if (item) activate(item);
          else onSubmitId?.();
        }
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        focusItem(0);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        focusItem(items.length - 1);
      }
      return;
    }

    const index = items.indexOf(event.target as HTMLElement);
    if (index < 0) return;
    const last = items.length - 1;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault();
      focusItem(Math.min(index + 1, last));
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault();
      // Up off the first item returns to the field, so the query is one key away.
      if (index === 0) field?.focus();
      else focusItem(index - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusItem(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusItem(last);
    }
  };

  return (
    <>
      {/* The surface holds the head (org, close, search) and the menu proper. Only
          the items sit inside `role="menu"`: a menu may own groups and items, never a
          text field or a plain button. */}
      <div
        ref={menuRef}
        className={surfaceClasses}
        data-state={closing ? 'closing' : 'open'}
        inert={closing}
        onKeyDown={handleKeyDown}
        onAnimationEnd={onExitEnd}
      >
        <div role="group" aria-labelledby={orgId} className="flex flex-col gap-2">
          <div className="flex min-h-12 min-w-0 items-center gap-2">
            <div className="flex min-w-0 flex-1 flex-col">
              <span id={orgId} className="truncate text-sm font-semibold text-neutral-900">
                {org ?? 'No Okta tab'}
              </span>
              <span className={`truncate text-xs ${SESSION_INK[sessionKind]}`}>{sessionLine}</span>
            </div>
            <IconButton label="Close" title="Close (Esc)" variant="subtle" onClick={onClose}>
              <Icon type="close" size="sm" />
            </IconButton>
          </div>
          <Input
            type="search"
            value={query}
            onChange={onQueryChange}
            ariaLabel="Search Okta"
            placeholder="Search groups, users, apps, rules…"
            inputRef={inputRef}
            onFocus={() => onInputFocusChange?.(true)}
            onBlur={() => onInputFocusChange?.(false)}
            trailing={
              <kbd className="font-sans text-xs text-neutral-600" aria-hidden="true">
                {shortcutLabel('k')}
              </kbd>
            }
          />
        </div>

        <div
          role="menu"
          aria-label="Go to and actions"
          className="flex flex-col gap-(--sp-toolbar)"
        >
          {searching ? (
            <LaunchpadResults
              {...props}
              groups={resultGroups}
              status={searchStatus}
              error={searchError}
              failure={searchFailure}
              onRetry={onRetrySearch}
              highlightIndex={highlightIndex}
              onRunCommand={(command) => command.run()}
              pick={pick}
            />
          ) : (
            <LaunchpadLaunchView {...props} pick={pick} />
          )}
        </div>
      </div>
      {/* Outside the menu: a menu may own only groups and items. The caret stays in
          the field while the highlight moves, so the row is announced here. */}
      <div role="status" className="sr-only">
        {searching ? announce(flat[highlightIndex], highlightIndex, flat.length) : ''}
      </div>
    </>
  );
};

export default Launchpad;
