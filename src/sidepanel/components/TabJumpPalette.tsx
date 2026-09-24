/**
 * @module sidepanel/components/TabJumpPalette
 * @description The ⌘K palette: jump to a section, or find anything in the org.
 *
 * Open it with ⌘K / Ctrl+K (see
 * {@link module:sidepanel/hooks/useCommandPalette}, which owns the one global
 * listener), type a few letters, press Enter. It searches two things at once:
 *
 * - **Sections**: the entries in {@link module:sidepanel/tabs}. A fixed, tiny,
 *   local list, so it filters on every keystroke and costs nothing.
 * - **Entities**: groups, apps, rules, policies and users in the connected org.
 *   Debounced and paid for, driven by
 *   {@link module:sidepanel/hooks/useJumpResolver} through this component's
 *   optional entity props. A section jump must not get slower because the org is
 *   also being searched, so only one of the two halves waits.
 * - **Commands**, when the container hands any in: verbs with no destination, such
 *   as opening the user guide. Listed last, filtered on the same needle as the
 *   sections, and ordinary rows to the keyboard model.
 *
 * This component is **presentational**: it renders what it is handed and owns no
 * data ({@link module:sidepanel/components/CommandPalette} owns the hooks), which
 * is why every entity prop is optional: with none supplied this is a
 * sections-only palette.
 *
 * **One flat list, rendered as sections.** Section headings are a render-time
 * partition over one `flatRows` array, not a list of lists: the roving-focus model
 * is index arithmetic over that array. Build flat, slice to render; never the
 * reverse. A heading cannot land in the roving order because that order *is* the
 * flat array, which holds rows only.
 *
 * **Roving focus, not a combobox.** Roving focus (Down out of the input, Up/Down
 * between results, Enter to activate) puts real focus on a real `<button>`, is
 * axe-clean, and fits what activating a row here does: it navigates and closes,
 * and nothing cares where the caret was.
 *
 * `Input` has since grown a combobox mode, so this is no longer a choice made for
 * want of the other one. It stays the right model *here*. The Explorer's path
 * field is the opposite case and uses the opposite model: accepting a suggestion
 * there edits text the reader goes on typing, and its suggester's whole input is
 * `selectionStart`, which roving focus would destroy on the first arrow press.
 * `explorer/PathCombobox` holds that side of the argument; `docs/components.md`
 * holds the rule.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertMessage, EmptyState, Input, LoadingSpinner, Modal } from './shared';
import Icon, { type IconType } from './shared/Icon';
import PaletteRow from './palette/PaletteRow';
import { destinationLabel, KIND_ICON, oktaAdminTargetFor } from './home/jumpDestinations';
import { TAB_DEFS, type TabType } from '../tabs';
import type { JumpKind, JumpMode, JumpResult } from '../hooks/useJumpResolver';
import { oktaAdminEntityUrl } from '../../shared/utils/oktaUrl';

/**
 * The order entity sections appear in, and the copy above each. Fixed rather than
 * sorted by result count: a list whose sections reorder as you type is unreadable.
 */
const SECTION_ORDER: ReadonlyArray<{ kind: JumpKind; heading: string }> = [
  { kind: 'group', heading: 'Groups' },
  { kind: 'app', heading: 'Apps' },
  { kind: 'rule', heading: 'Rules' },
  { kind: 'policy', heading: 'Policies' },
  { kind: 'user', heading: 'Users' },
];

/**
 * Where a section's rows came from, so the palette can say it in one word. Users are
 * structurally absent from the local org snapshot, and a collection whose walk never
 * finished cannot be read as the whole org; both facts belong next to the rows they
 * describe.
 */
export interface SectionMeta {
  /** `true` when this kind's rows came from the local snapshot at zero cost. */
  fromSnapshot: boolean;
  /** `false` when the snapshot walk backing it has not finished. */
  complete: boolean;
}

/** Props for {@link TabJumpPalette}. */
interface TabJumpPaletteProps {
  /**
   * When false the palette closes. The underlying {@link Modal} holds the panel
   * in the DOM for one exit animation, hidden from the accessible tree.
   */
  isOpen: boolean;
  /**
   * Invoked on Escape, overlay click, the header close button, and after a
   * result is chosen. Typically `useCommandPalette().close`.
   */
  onClose: () => void;
  /**
   * The section currently on screen. Marked `aria-current="page"` and labelled
   * "Current" in the list, so the palette tells you where you already are.
   */
  activeTab: TabType;
  /**
   * Called with the chosen section id. This must be the same handler the icon
   * rail uses, so a jump and a click are indistinguishable to the rest of the
   * app (persistence, mount-on-first-activation, deep links).
   */
  onSelect: (tab: TabType) => void;
  /** Push the query out to the entity resolver. Omit it and the palette is
   * sections-only, which is what its own stories and tests render. */
  onEntityQueryChange?: (query: string) => void;
  /** What the entity resolver is doing, for the spinner and the status line. */
  entityMode?: JumpMode;
  /** Entity rows to render, already ordered within each kind. */
  entityResults?: JumpResult[];
  /** Entity search failure, rendered as a `danger` banner. */
  entityError?: string | null;
  /** Open one entity result. The palette closes itself afterwards. */
  onEntitySelect?: (result: JumpResult) => void;
  /**
   * Whether this build can open a given kind in-panel. An unreachable kind renders an
   * "Open in Okta" link instead of a dead control.
   */
  canReach?: (kind: JumpKind) => boolean;
  /** Per-kind provenance, for the section headings. See {@link SectionMeta}. */
  sectionMeta?: Partial<Record<JumpKind, SectionMeta>>;
  /** Command rows, listed after the sections. Omit for a sections-only palette. */
  commands?: ReadonlyArray<CommandRow>;
  /** Org origin, for the Okta links an unreachable kind falls back to. */
  oktaOrigin?: string | null;
  /**
   * Shortest query the entity search will act on, so the palette can say what it
   * is waiting for instead of looking broken. Mirrors `JUMP_SEARCH_MIN_CHARS`.
   */
  entityMinChars?: number;
}

/**
 * One command row: a verb with no destination, such as opening the user
 * guide. Listed after the sections, filtered by label the same way.
 */
export interface CommandRow {
  /** Stable id, for keys and tests. */
  id: string;
  /** Visible, searchable text. */
  label: string;
  /** Glyph from the shared {@link Icon} registry. */
  icon: IconType;
  /** What pressing the row does. The palette closes itself afterwards. */
  run: () => void;
}

/** One section row: a top-level destination from the rail. */
interface SectionRow {
  /** Stable id handed back to {@link TabJumpPaletteProps.onSelect}. */
  id: TabType;
  /** Visible, searchable text. */
  label: string;
  /** Glyph from the shared {@link Icon} registry. */
  icon: IconType;
}

/** What one row in the flat list is, so the keyboard model can stay index-based. */
type FlatRow =
  | { type: 'section'; row: SectionRow }
  | { type: 'entity'; row: JumpResult; heading: string | null }
  | { type: 'command'; row: CommandRow; heading: string | null };

/** The heading over the command rows, when any survive the filter. */
const COMMANDS_HEADING = 'Commands';

/**
 * The palette's one-word provenance mark for a section heading, or `null` when there
 * is nothing honest to add.
 */
function provenanceMark(meta: SectionMeta | undefined): string | null {
  if (!meta) return null;
  if (!meta.fromSnapshot) return 'live';
  return meta.complete ? 'from snapshot' : 'partial snapshot';
}

/**
 * The ⌘K palette: jump between sections, and search the org.
 *
 * Section filtering is a case-insensitive substring match on the label, on every
 * keystroke; entity results are handed in by the container and arrive on their own
 * schedule. The keyboard model spans both: Enter from the field activates the top row
 * of the whole list, Down enters it, Up/Down move within it (Up from the first row
 * returns to the field), Enter or Space activates, Escape closes.
 */
const TabJumpPalette: React.FC<TabJumpPaletteProps> = ({
  isOpen,
  onClose,
  activeTab,
  onSelect,
  onEntityQueryChange,
  entityMode = 'idle',
  entityResults,
  entityError = null,
  onEntitySelect,
  canReach,
  sectionMeta,
  commands,
  oktaOrigin,
  entityMinChars = 3,
}) => {
  const [query, setQuery] = useState('');
  // Roving tabindex anchor: exactly one row is in the tab order at a time.
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  // Typed as `HTMLElement` because eslint's `no-undef` runs off the explicit DOM
  // globals allow-list in `eslint.config.js`. All this ref does is `.focus()`.
  const rowRefs = useRef<Array<HTMLElement | null>>([]);
  const [prevOpen, setPrevOpen] = useState(isOpen);

  const searchesEntities = onEntityQueryChange !== undefined;
  const isSearching = entityMode === 'searching' || entityMode === 'resolving';

  const needle = query.trim().toLowerCase();

  const sectionRows = useMemo<SectionRow[]>(() => {
    const all = TAB_DEFS.map(({ id, label, icon }) => ({ id, label, icon }));
    if (!needle) return all;
    return all.filter((result) => result.label.toLowerCase().includes(needle));
  }, [needle]);

  // Commands filter on the same needle as sections: a local list, free on every keystroke.
  const commandRows = useMemo<ReadonlyArray<CommandRow>>(() => {
    if (!commands) return [];
    if (!needle) return commands;
    return commands.filter((command) => command.label.toLowerCase().includes(needle));
  }, [commands, needle]);

  // Held across a refining search: while the resolver is busy, the rows from the
  // previous settle stay on screen, so the list does not empty mid-word and replay its
  // entrance animation on every settle.
  const showEntities =
    (entityResults?.length ?? 0) > 0 && (entityMode === 'results' || isSearching);

  // ONE flat array. Sections below are slices of it, so `activeIndex`,
  // `rowRefs`, wrapping and Enter-takes-the-top all stay plain index arithmetic.
  const flatRows = useMemo<FlatRow[]>(() => {
    const rows: FlatRow[] = sectionRows.map((row) => ({ type: 'section' as const, row }));
    if (showEntities && entityResults) {
      for (const { kind, heading } of SECTION_ORDER) {
        const forKind = entityResults.filter((result) => result.kind === kind);
        forKind.forEach((row, index) => {
          // The heading rides on the first row of its run, so a section boundary
          // is derivable from the flat array rather than tracked beside it.
          rows.push({ type: 'entity', row, heading: index === 0 ? heading : null });
        });
      }
    }
    // Commands come last: a verb with no destination sits below every place to go.
    commandRows.forEach((row, index) => {
      rows.push({ type: 'command', row, heading: index === 0 ? COMMANDS_HEADING : null });
    });
    return rows;
  }, [sectionRows, entityResults, showEntities, commandRows]);

  // Every open starts from a clean palette. Adjusted during render rather than in an
  // effect, so the first committed frame of a re-opened palette shows the unfiltered
  // list, never the previous session's query for one frame.
  if (prevOpen !== isOpen) {
    setPrevOpen(isOpen);
    if (isOpen) {
      setQuery('');
      setActiveIndex(0);
    }
  }

  // Put the caret in the search field on open, deferred by a tick, on purpose.
  // `Modal` focuses its own header close button from a passive effect, and a child's
  // effects (and React's `autoFocus`) all run *before* its parent's, so focusing
  // synchronously here would lose that race. `TabJumpPalette.test.tsx` pins the
  // outcome as CHARACTERIZED.
  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  const handleSelect = useCallback(
    (tab: TabType) => {
      onSelect(tab);
      onClose();
    },
    [onSelect, onClose],
  );

  const handleEntitySelect = useCallback(
    (result: JumpResult) => {
      onEntitySelect?.(result);
      onClose();
    },
    [onEntitySelect, onClose],
  );

  const handleCommand = useCallback(
    (command: CommandRow) => {
      command.run();
      onClose();
    },
    [onClose],
  );

  const activateRow = useCallback(
    (entry: FlatRow) => {
      if (entry.type === 'section') handleSelect(entry.row.id);
      else if (entry.type === 'command') handleCommand(entry.row);
      else handleEntitySelect(entry.row);
    },
    [handleSelect, handleEntitySelect, handleCommand],
  );

  /** Move roving focus to `index`, wrapping at both ends. No-op with no results. */
  const focusRow = useCallback(
    (index: number) => {
      const count = flatRows.length;
      if (count === 0) return;
      const next = ((index % count) + count) % count;
      setActiveIndex(next);
      rowRefs.current[next]?.focus();
    },
    [flatRows.length],
  );

  const handleQueryChange = useCallback(
    (value: string) => {
      setQuery(value);
      // The old anchor may not exist in the new result set; the top row always does.
      setActiveIndex(0);
      // The two halves diverge here on purpose: sections re-filter synchronously
      // above, while the org search debounces behind this call. A section jump
      // must not get slower because an org search is also in flight.
      onEntityQueryChange?.(value);
    },
    [onEntityQueryChange],
  );

  const handleFieldKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusRow(0);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusRow(flatRows.length - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const top = flatRows[0];
      if (top) activateRow(top);
    }
  };

  const handleRowKeyDown = (event: React.KeyboardEvent<HTMLElement>, index: number) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusRow(index + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      // Up off the top of the list returns to the field, so the query is always
      // one key away, the roving model's replacement for a combobox's
      // never-leaves-the-input focus.
      if (index === 0) {
        setActiveIndex(0);
        inputRef.current?.focus();
      } else {
        focusRow(index - 1);
      }
    }
  };

  const entityCount = showEntities ? flatRows.length - sectionRows.length - commandRows.length : 0;
  const trimmedLength = query.trim().length;
  const belowFloor = searchesEntities && trimmedLength > 0 && trimmedLength < entityMinChars;
  const foundNothing =
    searchesEntities && entityMode === 'results' && entityCount === 0 && !entityError;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Jump to section" size="md">
      <Input
        type="search"
        value={query}
        onChange={handleQueryChange}
        onKeyDown={handleFieldKeyDown}
        inputRef={inputRef}
        ariaLabel="Search sections"
        placeholder={
          searchesEntities ? 'Search sections, groups, apps, users…' : 'Search sections…'
        }
        icon={<Icon type="search" size="sm" />}
        trailing={isSearching ? <LoadingSpinner size="sm" /> : undefined}
      />

      {/* Roving focus gives no implicit result announcement the way a combobox
          would, so the count is announced explicitly as the query narrows. */}
      <p role="status" className="sr-only">
        {sectionRows.length} {sectionRows.length === 1 ? 'section' : 'sections'} available
        {entityCount > 0 && `, ${entityCount} ${entityCount === 1 ? 'result' : 'results'}`}
        {commandRows.length > 0 &&
          `, ${commandRows.length} ${commandRows.length === 1 ? 'command' : 'commands'}`}
        {isSearching && ', searching'}
        {entityError && ', search failed'}
      </p>

      {entityError && (
        <div className="mt-3">
          <AlertMessage message={{ text: entityError, type: 'danger' }} />
        </div>
      )}

      {flatRows.length === 0 ? (
        <EmptyState
          icon="search"
          title="No sections match"
          description="No top-level section has that name. Try a shorter search."
        />
      ) : (
        // `.rise-in-stagger` steps its direct children 24ms apart, capped at the
        // 8th by pure CSS `:nth-child`; no index prop reaches a row.
        <ul className="mt-3 rise-in-stagger">
          {flatRows.map((entry, index) => {
            const rowRef = (element: HTMLElement | null) => {
              rowRefs.current[index] = element;
            };
            const tabIndex = index === activeIndex ? 0 : -1;

            if (entry.type === 'section') {
              const isCurrent = entry.row.id === activeTab;
              return (
                <li key={`section:${entry.row.id}`}>
                  <PaletteRow
                    icon={entry.row.icon}
                    label={entry.row.label}
                    isCurrent={isCurrent}
                    trailing={isCurrent ? 'Current' : undefined}
                    tabIndex={tabIndex}
                    rowRef={rowRef}
                    onClick={() => handleSelect(entry.row.id)}
                    onKeyDown={(event) => handleRowKeyDown(event, index)}
                  />
                </li>
              );
            }

            if (entry.type === 'command') {
              return (
                <React.Fragment key={`command:${entry.row.id}`}>
                  {entry.heading && (
                    <li className="mt-3 mb-1 px-(--sp-row-x) text-xs font-semibold uppercase tracking-wide text-neutral-500">
                      {entry.heading}
                    </li>
                  )}
                  <li>
                    <PaletteRow
                      icon={entry.row.icon}
                      label={entry.row.label}
                      tabIndex={tabIndex}
                      rowRef={rowRef}
                      onClick={() => handleCommand(entry.row)}
                      onKeyDown={(event) => handleRowKeyDown(event, index)}
                    />
                  </li>
                </React.Fragment>
              );
            }

            const { row, heading } = entry;
            const reachable = canReach?.(row.kind) ?? false;
            const oktaTarget = oktaAdminTargetFor(row);
            // An unreachable kind's route is the Okta console, and that route is the
            // *whole row*, not a link tucked inside it: an `<a>` nested in the row's
            // `<button>` is a `nested-interactive` axe violation.
            const href =
              !reachable && oktaTarget ? oktaAdminEntityUrl(oktaOrigin, oktaTarget) : null;
            const mark = reachable ? `${destinationLabel(row.kind)} ›` : href ? 'Okta ↗' : null;
            const provenance = provenanceMark(sectionMeta?.[row.kind]);

            return (
              <React.Fragment key={`entity:${row.kind}:${row.id}`}>
                {heading && (
                  // A plain `<li>`: `role="presentation"` strips a list item's
                  // semantics, and axe rejects a `<ul>` whose direct child is not an
                  // `<li>`. A heading cannot enter the roving order because that order
                  // is index arithmetic over `flatRows`, which holds rows only.
                  <li className="mt-3 mb-1 px-(--sp-row-x) text-xs font-semibold uppercase tracking-wide text-neutral-500">
                    {heading}
                    {provenance && (
                      <span className="ml-2 font-normal normal-case">· {provenance}</span>
                    )}
                  </li>
                )}
                <li>
                  <PaletteRow
                    icon={KIND_ICON[row.kind]}
                    label={row.name}
                    secondary={row.secondary}
                    trailing={mark}
                    tabIndex={tabIndex}
                    rowRef={rowRef}
                    href={href ?? undefined}
                    onClick={() => handleEntitySelect(row)}
                    onKeyDown={(event) => handleRowKeyDown(event, index)}
                    ariaLabel={
                      reachable
                        ? `${row.name}, open in ${destinationLabel(row.kind)}`
                        : href
                          ? `${row.name}, open in Okta`
                          : undefined
                    }
                  />
                </li>
              </React.Fragment>
            );
          })}
        </ul>
      )}

      {/* A muted line rather than a second `EmptyState`: the sections one above is
          the empty case for the whole panel, and two stacked read as a broken dialog. */}
      {belowFloor && (
        <p className="mt-3 text-xs text-neutral-500">
          Type {entityMinChars} {entityMinChars === 1 ? 'character' : 'characters'} to search the
          org.
        </p>
      )}
      {foundNothing && (
        // Never "no users match": that asserts an absence a 20-row capped
        // search cannot support. Say what actually happened.
        <p className="mt-3 text-xs text-neutral-500">Nothing in the org matched that search.</p>
      )}

      <p className="mt-4 text-xs text-neutral-500">
        <kbd className="font-sans">↑↓</kbd> to browse · <kbd className="font-sans">Enter</kbd> to
        jump · <kbd className="font-sans">Esc</kbd> to close
      </p>
    </Modal>
  );
};

export default TabJumpPalette;
