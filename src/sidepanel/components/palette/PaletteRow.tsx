/**
 * @module sidepanel/components/palette/PaletteRow
 * @description One row in the ⌘K palette's result list — a section to jump to,
 * or an entity to open.
 *
 * A raw `<button>`/`<a>` under the `docs/components.md` §3 exception: the row
 * needs a roving `tabIndex`, an `onKeyDown`, and a ref for programmatic focus,
 * and neither `Button` nor `ListRow` exposes that set.
 *
 * The row renders as an `<a>` when given an `href` and a `<button>` otherwise —
 * one interactive element per row, since a link inside a button is a
 * `nested-interactive` axe violation. Both forms carry the same roving
 * `tabIndex`, so the list's Up/Down arithmetic stays a plain walk over its rows.
 */
import React from 'react';
import Icon, { type IconType } from '../shared/Icon';

/** Props for {@link PaletteRow}. */
export interface PaletteRowProps {
  /** Glyph from the shared {@link Icon} registry. */
  icon: IconType;
  /** Primary line — the section name, or the entity's name. */
  label: string;
  /** Optional second line: a description, a status, a login. */
  secondary?: string;
  /**
   * Right-edge mark: where the row goes (`Groups ›`), or an "Open in Okta" link
   * when a kind is unreachable in-panel.
   */
  trailing?: React.ReactNode;
  /**
   * Whether this row is the section the reader is already on. Marks the row
   * `aria-current="page"` and tints it.
   */
  isCurrent?: boolean;
  /**
   * The roving anchor: exactly one row in the list carries `0`, every other
   * carries `-1`, so the whole list is one tab stop.
   */
  tabIndex: number;
  /**
   * Focus target for the list's Up/Down handling. Typed `HTMLElement` because the
   * row may be an `<a>` or a `<button>`; the caller only calls `.focus()`.
   */
  rowRef?: (element: HTMLElement | null) => void;
  /**
   * Open this row in the Okta admin console instead of in-panel; makes the row an
   * `<a>`. The caller has already validated the origin (`oktaAdminEntityUrl`).
   */
  href?: string;
  /** Activate this row. Ignored, and unnecessary, when {@link PaletteRowProps.href} is set. */
  onClick?: () => void;
  /** Arrow-key handling, owned by the list so it can see its neighbours. */
  onKeyDown?: (event: React.KeyboardEvent<HTMLElement>) => void;
  /** Accessible name, when the visible label alone is ambiguous. */
  ariaLabel?: string;
}

/** Render one palette row. */
const PaletteRow: React.FC<PaletteRowProps> = ({
  icon,
  label,
  secondary,
  trailing,
  isCurrent = false,
  tabIndex,
  rowRef,
  href,
  onClick,
  onKeyDown,
  ariaLabel,
}) => {
  const className = `press press-subtle w-full flex items-center gap-(--sp-inline) px-(--sp-row-x) py-(--sp-row-y) rounded-md text-left text-sm
      transition-colors duration-(--dur-instant)
      focus:outline-2 focus:outline-offset-2 focus:outline-primary
      ${isCurrent ? 'bg-primary-light text-primary-text font-semibold' : 'text-neutral-900 hover:bg-neutral-50'}`;

  const body = (
    <>
      <Icon
        type={icon}
        size="sm"
        className={`shrink-0 ${isCurrent ? 'text-primary-text' : 'text-neutral-500'}`}
      />
      <span className="flex-1 min-w-0">
        <span className="block truncate">{label}</span>
        {secondary && <span className="block truncate text-xs text-neutral-600">{secondary}</span>}
      </span>
      {trailing && <span className="shrink-0 text-xs font-medium">{trailing}</span>}
    </>
  );

  const shared = {
    ref: rowRef,
    tabIndex,
    'aria-current': isCurrent ? ('page' as const) : undefined,
    'aria-label': ariaLabel,
    onKeyDown,
    className,
  };

  return href ? (
    <a {...shared} href={href} target="_blank" rel="noopener noreferrer">
      {body}
    </a>
  ) : (
    <button {...shared} type="button" onClick={onClick}>
      {body}
    </button>
  );
};

export default PaletteRow;
