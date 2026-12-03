/**
 * @module sidepanel/components/panelTop/Launchpad
 * @description The launchpad's column, opened from the Menu button: the org and
 * session, a search field, and — until the first keystroke — the launch view
 * (the Okta tab's offer, the entity's actions, Jump back, Panel). After it,
 * grouped search results for the rest of the menu session. The sections are not
 * here: they are the spine the Menu button grows into
 * ({@link module:sidepanel/components/panelTop/LaunchpadSpine}), and this column
 * sits to its left.
 *
 * Presentational: state comes from
 * {@link module:sidepanel/components/panelTop/useLaunchpad}, search rows from
 * {@link module:sidepanel/components/panelTop/useLaunchpadSearch}. Every verb
 * arrives with its handler, so none renders without one.
 *
 * **The surface is full-bleed** over the panel top — the panel's whole width,
 * from its top edge — with its column padded to `--sp-gutter`, so the org line,
 * the field and every group start on the same left edge as the page beneath. Its
 * right padding clears the spine. The page behind it dims; a press on the dim
 * closes the menu.
 *
 * **Keyboard.** The items sit in a `role="menu"` below the field (the field is
 * outside it, as a menu may own only groups and items); every item is a
 * `menuitem` out of the tab order, and the menu moves focus itself
 * ({@link module:sidepanel/components/panelTop/useLaunchpadKeys}). In search mode
 * the caret stays in the field and a highlight moves instead.
 *
 * **Open and close.** The surface grows out of the Menu button — wide on the
 * `reach` spring, tall on the spine's — and its blocks rise in on the
 * `.menu-cascade` stagger. Closing folds it back into the button:
 * {@link module:sidepanel/components/panelTop/useExitPresence} holds it mounted,
 * `inert`, until `spine-surface-lift` ends, showing what it showed at the moment
 * it closed. Each open remounts it, so its entrance plays every time. Reduced
 * motion crossfades it in and unmounts it at once; `[data-motion='off']`
 * unmounts it at once.
 */
import React, { useCallback, useId } from 'react';
import type { ReadFailure } from '../../../shared/readFailure';
import { Input } from '../shared';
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
import { useLaunchpadKeys } from './useLaunchpadKeys';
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
  /** How many sections the spine holds, so the surface always clears it. */
  sectionCount: number;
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
  /** Close the menu — Escape, a press on the dim, and after every pick. */
  onClose: () => void;
  /** Right at the end of the field's text: move focus to the spine's section on screen. */
  onCrossToSpine?: () => void;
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

/** What the screen reader hears for the highlighted row. */
function announce(item: LaunchpadResultItem | undefined, index: number, total: number): string {
  if (!item) return '';
  const label =
    item.type === 'entity'
      ? `${item.entity.name}, ${KIND_TAG[item.entity.kind]}`
      : item.command.label;
  return `${label}, ${index + 1} of ${total}`;
}

/** One staggered block of the column. `--i` is its place in the cascade. */
const cascade = (i: number) => ({ '--i': i }) as React.CSSProperties;

/** What the surface adds to {@link LaunchpadProps}: the exit window. */
interface LaunchpadSurfaceProps extends LaunchpadProps {
  /** Playing the exit — `data-state="closing"`, and `inert`. */
  closing: boolean;
  /** The surface's `animationend`, which ends the exit hold. */
  onExitEnd: (event: React.AnimationEvent<HTMLElement>) => void;
}

/** The launchpad's column: the Menu button's overlay, held through its exit. */
const Launchpad: React.FC<LaunchpadProps> = (props) => {
  // Closing resets the query and search mode, so the exit plays over the last
  // open render's props rather than flashing the launch view.
  const { present, closing, generation, shown, onAnimationEnd } = useExitPresence(
    props.open,
    props,
    { exitAnimation: 'spine-surface-lift', exitToken: '--dur-spine-close' },
  );
  if (!present) return null;
  return (
    <LaunchpadSurface key={generation} {...shown} closing={closing} onExitEnd={onAnimationEnd} />
  );
};

/** Whether the launch view has anything to show; an empty `role="menu"` is not allowed. */
function hasLaunchItems(props: LaunchpadProps): boolean {
  return (
    Boolean(props.offer) ||
    props.actions.length > 0 ||
    props.recents.length > 0 ||
    props.commands.length > 0
  );
}

/** The surface, the dim behind it, and its live region. */
const LaunchpadSurface: React.FC<LaunchpadSurfaceProps> = (props) => {
  const {
    closing,
    onExitEnd,
    sectionCount,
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
    onCrossToSpine,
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

  const handleKeyDown = useLaunchpadKeys({
    searching,
    rows: flat,
    highlightIndex,
    onMoveHighlight,
    onActivate: (item) =>
      item.type === 'entity' ? pick(() => onOpenEntity(item.entity))() : pick(item.command.run)(),
    onSubmitId,
    onClose,
    onCrossToSpine,
  });

  const state = closing ? 'closing' : 'open';
  const showMenu = searching || hasLaunchItems(props);

  return (
    <>
      <div
        aria-hidden="true"
        data-state={state}
        className={`launchpad-dim fixed inset-0 bg-neutral-900/7 ${closing ? 'animate-overlay-out' : 'animate-overlay-in'}`}
        onPointerDown={closing ? undefined : onClose}
      />
      <div
        ref={menuRef}
        className="launchpad-surface"
        data-state={state}
        style={{ '--spine-n': sectionCount } as React.CSSProperties}
        inert={closing}
        onKeyDown={handleKeyDown}
        onAnimationEnd={onExitEnd}
      >
        <div className="launchpad-surface-reach">
          <div className="launchpad-surface-drop">
            <div className="launchpad-column flex flex-col gap-2">
              <div
                role="group"
                aria-labelledby={orgId}
                className="menu-cascade flex min-h-10 min-w-0 flex-col justify-center"
                style={cascade(0)}
              >
                <span id={orgId} className="truncate text-sm font-semibold text-neutral-900">
                  {org ?? 'No Okta tab'}
                </span>
                <span className={`truncate text-xs ${SESSION_INK[sessionKind]}`}>
                  {sessionLine}
                </span>
              </div>
              <div className="flex flex-col gap-4">
                <div className="menu-cascade" style={cascade(1)}>
                  <Input
                    type="search"
                    value={query}
                    onChange={onQueryChange}
                    ariaLabel="Search Okta"
                    placeholder="Search groups, users, apps, rules…"
                    icon={<Icon type="search" size="sm" />}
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
                {/* Only the items sit inside `role="menu"`: a menu may own groups
                    and items, never a text field or a plain heading. */}
                <div
                  role={showMenu ? 'menu' : undefined}
                  aria-label={showMenu ? (searching ? 'Search results' : 'Actions') : undefined}
                  className="flex flex-col gap-4"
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
            </div>
          </div>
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
