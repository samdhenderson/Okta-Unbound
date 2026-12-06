/**
 * @module guide/chapters/parts/panelTop
 * @description The top of the panel as the guide shows it: the real `PanelTop`,
 * its Menu button, its Okta context and the `Launchpad`, fed the demo org's fixtures.
 *
 * @remarks
 * - `PanelTopFrame` is presentational: every pose is a prop, so a show beat can hold the
 *   launchpad shut, open, mid search or settled.
 * - `GuidePanelTop` is the poke-able shape: the panel's own `useLaunchpad` owns opening, closing,
 *   the query and the highlight, and the frame keeps where the panel is, so choosing a section
 *   or a row moves the path line the way the panel does, and Back returns along the way the
 *   reader came. It leaves out the close on pointer leave, because in a page a reader moves the
 *   pointer away to read the legend, and a frame that shut every time they did could not be
 *   read.
 * - The org search is a stand-in (`useStandInSearch`): three characters or more and it holds the
 *   "searching" status for one `--dur-tell` beat, then settles on the same four rows whatever
 *   was typed. The grouping and the status line are the panel's own pure functions
 *   (`launchpadSearch`), so the frame groups and words its answer exactly as the panel does.
 * - Fixtures and pure helpers live in `parts/panelTopFixtures`.
 * - Everything here sits under the frame rule (`docs/guide.md`): nothing it imports reaches the
 *   API, storage, or `chrome`.
 *
 * @see docs/guide.md
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PanelTop from '../../../sidepanel/components/panelTop/PanelTop';
import LaunchpadSpine from '../../../sidepanel/components/panelTop/LaunchpadSpine';
import OktaContext from '../../../sidepanel/components/panelTop/OktaContext';
import { resolveOktaContext } from '../../../sidepanel/components/panelTop/resolveOktaContext';
import type { PathBack } from '../../../sidepanel/components/panelTop/PathLine';
import Launchpad from '../../../sidepanel/components/panelTop/Launchpad';
import { useLaunchpad } from '../../../sidepanel/components/panelTop/useLaunchpad';
import { resolvePanelTopMark } from '../../../sidepanel/components/panelTop/usePanelTopMark';
import {
  deriveSearchStatus,
  type SettledSearch,
} from '../../../sidepanel/components/panelTop/launchpadSearch';
import {
  entityKeyOf,
  flattenGroups,
  LAUNCHPAD_SECTIONS,
  LAUNCHPAD_SESSION_LINE,
  type LaunchpadEntity,
  type LaunchpadResultGroup,
  type LaunchpadSearchStatus,
} from '../../../sidepanel/components/panelTop/launchpadModel';
import { useReducedMotion } from '../../../sidepanel/hooks/useReducedMotion';
import type { TabType } from '../../../sidepanel/tabs';
import {
  COMMANDS,
  GUIDE_ORG,
  MARK_AT_REST,
  OKTA_LIVE,
  RECENTS,
  SEARCH_HITS,
  SEARCH_MIN_CHARS,
  SECTION_OF,
  actionsFor,
  groupsFor,
  searchBeatMs,
  sectionLabel,
  type GuidePlace,
} from './panelTopFixtures';

const noop = () => {};

/** A place's identity, so choosing where you already are records nothing. */
const placeKey = (place: GuidePlace) => place.entity?.id ?? place.section;

/* ------------------------------------------------------------------------ */
/* The presentational frame                                                  */
/* ------------------------------------------------------------------------ */

/** Props for {@link PanelTopFrame}. */
export interface PanelTopFrameProps {
  /** Where the panel is. */
  place: GuidePlace;
  /** Whether the launchpad is open. */
  open: boolean;
  /** The search box's value. */
  query?: string;
  /** Search mode: results replace the launch view. */
  searching?: boolean;
  /** Result groups for search mode. */
  groups?: ReadonlyArray<LaunchpadResultGroup>;
  /** Where search stands. */
  status?: LaunchpadSearchStatus;
  /** The highlighted result row. */
  highlightIndex?: number;
  /** The selection control, before Refresh. */
  selection?: React.ReactNode;
  /** The address landmark's name, when one page draws several frames. */
  addressLabel?: string;
  /** The panel's Back, when the frame has somewhere to go back to. */
  back?: PathBack | null;
  /** Wiring from `useLaunchpad`, for the poke-able frame. Omitted, every verb is a no-op. */
  wiring?: Partial<FrameWiring>;
}

/** What the poke-able frame wires into the static one. */
interface FrameWiring {
  onMark: () => void;
  markKeyDown: (event: React.KeyboardEvent) => void;
  markRef: (element: HTMLElement | null) => void;
  menuRef: (element: HTMLElement | null) => void;
  spineRef: (element: HTMLElement | null) => void;
  focusSearch: () => void;
  focusSection: () => void;
  inputRef: (element: HTMLInputElement | null) => void;
  onQueryChange: (query: string) => void;
  onMoveHighlight: (delta: 1 | -1, count: number) => void;
  onClose: () => void;
  onInputFocusChange: (focused: boolean) => void;
  onSelectSection: (id: TabType) => void;
  onOpenEntity: (entity: LaunchpadEntity) => void;
  onSectionRoot: () => void;
}

/**
 * The panel top in one pose: mark, address, session word, an optional
 * selection control and Refresh, with the launchpad over them when `open`.
 * The launchpad overlays whatever follows the frame, as it does in the panel.
 */
export const PanelTopFrame: React.FC<PanelTopFrameProps> = ({
  place,
  open,
  query = '',
  searching = false,
  groups = [],
  status = 'idle',
  highlightIndex = 0,
  selection,
  addressLabel,
  back = null,
  wiring = {},
}) => {
  const { section, entity } = place;
  const label = sectionLabel(section);
  const currentEntityKey = entity ? entityKeyOf(entity) : null;
  const recents = RECENTS.filter((recent) => entityKeyOf(recent) !== currentEntityKey);
  const live = LAUNCHPAD_SESSION_LINE.live;

  return (
    <PanelTop
      trigger={
        <LaunchpadSpine
          open={open}
          mark={resolvePanelTopMark({ ...MARK_AT_REST, menuOpen: open })}
          triggerRef={wiring.markRef}
          handlers={{
            onClick: wiring.onMark ?? noop,
            onKeyDown: wiring.markKeyDown ?? noop,
          }}
          sections={LAUNCHPAD_SECTIONS}
          currentSection={section}
          onSelectSection={wiring.onSelectSection ?? noop}
          onClose={wiring.onClose ?? noop}
          onCrossToSearch={wiring.focusSearch}
          spineRef={wiring.spineRef}
        />
      }
      address={
        entity
          ? {
              section: label,
              onSectionClick: wiring.onSectionRoot ?? noop,
              name: entity.name,
              id: entity.id,
              label: addressLabel,
            }
          : { section: label, label: addressLabel }
      }
      addressKey={entity?.id ?? section}
      back={back}
      context={<OktaContext state={resolveOktaContext(OKTA_LIVE)} />}
      selection={selection}
      onRefresh={noop}
      menuOpen={open}
      menu={
        <Launchpad
          open={open}
          sectionCount={LAUNCHPAD_SECTIONS.length}
          org={GUIDE_ORG}
          sessionKind={live.kind}
          sessionLine={live.line}
          query={query}
          onQueryChange={wiring.onQueryChange ?? noop}
          searching={searching}
          resultGroups={groups}
          searchStatus={status}
          minChars={SEARCH_MIN_CHARS}
          highlightIndex={highlightIndex}
          onMoveHighlight={wiring.onMoveHighlight ?? noop}
          onClose={wiring.onClose ?? noop}
          onCrossToSpine={wiring.focusSection}
          onInputFocusChange={wiring.onInputFocusChange}
          menuRef={wiring.menuRef}
          inputRef={wiring.inputRef}
          onOpenEntity={wiring.onOpenEntity ?? noop}
          currentEntityKey={currentEntityKey}
          actionsLabel={entity?.name ?? label}
          actions={actionsFor(entity)}
          recents={recents}
          commands={COMMANDS}
        />
      }
    />
  );
};

/* ------------------------------------------------------------------------ */
/* The stand-in search                                                       */
/* ------------------------------------------------------------------------ */

/** What {@link useStandInSearch} returns. */
interface StandInSearch {
  /** Call on every keystroke, with the box's new value. */
  onQuery: (query: string) => void;
  /** Result groups for the query in the box. */
  groups: LaunchpadResultGroup[];
  /** Where the search stands. */
  status: LaunchpadSearchStatus;
}

/**
 * A stand-in for the org search behind the launchpad. The rows are the same
 * four whatever is typed; what it reproduces is the timing: below three
 * characters it waits, at three it searches for one beat, and the rows from the
 * last answer stay up while a refinement runs, so the list never empties mid word.
 */
function useStandInSearch(query: string): StandInSearch {
  const reduced = useReducedMotion();
  const [settled, setSettled] = useState<SettledSearch | null>(null);
  const [inFlight, setInFlight] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onQuery = useCallback(
    (next: string) => {
      window.clearTimeout(timer.current);
      const needle = next.trim();
      if (needle.length < SEARCH_MIN_CHARS) {
        setInFlight(false);
        return;
      }
      const answer: SettledSearch = { needle, mode: 'results', results: SEARCH_HITS };
      const beat = searchBeatMs(reduced);
      if (beat === 0) {
        setSettled(answer);
        return;
      }
      setInFlight(true);
      timer.current = window.setTimeout(() => {
        setSettled(answer);
        setInFlight(false);
      }, beat);
    },
    [reduced],
  );

  const trimmed = query.trim();
  const status = deriveSearchStatus({
    trimmed,
    isIdQuery: false,
    mode: inFlight ? 'searching' : 'idle',
    settled,
    minChars: SEARCH_MIN_CHARS,
  });
  const groups = useMemo(
    () => groupsFor(trimmed, status, settled?.results ?? []),
    [trimmed, status, settled],
  );
  return { onQuery, groups, status };
}

/* ------------------------------------------------------------------------ */
/* The poke-able frame                                                       */
/* ------------------------------------------------------------------------ */

/** Props for {@link GuidePanelTop}. */
export interface GuidePanelTopProps {
  /** Where the panel starts. */
  initial: GuidePlace;
  /** Open the launchpad on mount, so the reader meets it open. */
  openOnMount?: boolean;
  /** Type this into the search field on mount (implies `openOnMount`). */
  initialQuery?: string;
  /** The selection control, before Refresh. */
  selection?: React.ReactNode;
  /** Told each time the place on screen changes. */
  onPlaceChange?: (place: GuidePlace) => void;
}

/**
 * The panel top, live: the Menu button opens the launchpad (click, Enter, Space
 * or Down; never a hover), the button again or Escape shuts it, and a pick
 * moves the address. See the module description for what it leaves out.
 */
export const GuidePanelTop: React.FC<GuidePanelTopProps> = ({
  initial,
  openOnMount = false,
  initialQuery,
  selection,
  onPlaceChange,
}) => {
  const [place, setPlace] = useState<GuidePlace>(initial);
  // The places left, oldest first: the frame's own Back, as the panel's history
  // keeps it (memory only, popped and never pushed by Back).
  const [left, setLeft] = useState<ReadonlyArray<GuidePlace>>([]);
  const {
    isOpen,
    query,
    searching,
    highlightFor,
    open,
    close,
    setQuery,
    moveHighlight,
    attachMark,
    attachMenu,
    attachSpine,
    attachInput,
    markHandlers,
    onInputFocusChange,
    focusSearch,
    focusSection,
  } = useLaunchpad();
  const search = useStandInSearch(query);
  const { onQuery } = search;

  const handleQuery = useCallback(
    (next: string) => {
      setQuery(next);
      onQuery(next);
    },
    [setQuery, onQuery],
  );

  // Mount only: the frame opens once, as a reader arrives, and never again.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !(openOnMount || initialQuery)) return;
    opened.current = true;
    open();
    if (initialQuery) handleQuery(initialQuery);
  }, [openOnMount, initialQuery, open, handleQuery]);

  const go = (next: GuidePlace) => {
    if (placeKey(next) === placeKey(place)) return;
    setLeft((prev) => [...prev, place]);
    setPlace(next);
    onPlaceChange?.(next);
  };
  const previous = left.at(-1);
  const back: PathBack | null = previous
    ? {
        label: previous.entity?.name ?? sectionLabel(previous.section),
        onBack: () => {
          setLeft((prev) => prev.slice(0, -1));
          setPlace(previous);
          onPlaceChange?.(previous);
        },
      }
    : null;

  const flatCount = flattenGroups(search.groups).length;

  return (
    <PanelTopFrame
      place={place}
      open={isOpen}
      query={query}
      searching={searching}
      groups={search.groups}
      status={search.status}
      highlightIndex={highlightFor(flatCount)}
      selection={selection}
      back={back}
      wiring={{
        onMark: markHandlers.onClick,
        markKeyDown: markHandlers.onKeyDown,
        markRef: attachMark,
        menuRef: attachMenu,
        spineRef: attachSpine,
        focusSearch,
        focusSection,
        inputRef: attachInput,
        onQueryChange: handleQuery,
        onMoveHighlight: moveHighlight,
        onClose: close,
        onInputFocusChange,
        onSelectSection: (section) => go({ section }),
        onOpenEntity: (entity) => go({ section: SECTION_OF[entity.kind], entity }),
        onSectionRoot: () => go({ section: place.section }),
      }}
    />
  );
};
