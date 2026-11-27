/**
 * @module sidepanel/components/shared/SortPill
 * @description A sort-toggle pill: a {@link FilterPill} that shows a directional
 * caret when its field is the active sort, rotating it for descending order.
 *
 * Filter panels reuse this instead of hand-rolling a raw `<button>` + inline caret
 * per sort field. Generic over the caller's sort-field union so it stays type-safe.
 *
 * An active pill states its direction in its accessible name (`Name, sorted
 * descending`) through an `sr-only` span; the caret itself stays `aria-hidden`.
 * `aria-sort` is not valid on a pressed button, so the name carries the fact.
 *
 * An order with no direction (Rules' `Group similar`) omits `descending`: the
 * pill then draws no caret and states no direction, rather than claiming one.
 */
import FilterPill from './FilterPill';

/** Props for {@link SortPill}. */
interface SortPillProps<T extends string> {
  /** The sort field this pill selects. */
  field: T;
  /** Human-readable label shown on the pill. */
  label: string;
  /** The currently active sort field (the pill fills when it matches `field`). */
  activeField: T;
  /**
   * Whether the active sort is descending — rotates the caret 180°. Omit it for
   * an order that has no direction: no caret is drawn and none is announced.
   */
  descending?: boolean;
  /** Toggle this field as the sort (or flip direction if already active). */
  onToggle: (field: T) => void;
}

/**
 * A sort-field toggle rendered as a {@link FilterPill}.
 *
 * @example
 * ```tsx
 * <SortPill field="name" label="Name" activeField={sortBy} descending={sortDesc} onToggle={toggleSort} />
 * ```
 */
function SortPill<T extends string>({
  field,
  label,
  activeField,
  descending,
  onToggle,
}: SortPillProps<T>) {
  const active = activeField === field;
  const directed = active && descending !== undefined;
  return (
    <FilterPill active={active} onClick={() => onToggle(field)}>
      <span className="flex items-center gap-1">
        {label}
        {directed && (
          <span className="sr-only">
            {descending ? ', sorted descending' : ', sorted ascending'}
          </span>
        )}
        {directed && (
          <svg
            className={`w-3 h-3 transition-transform duration-(--dur-instant) ${descending ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
          </svg>
        )}
      </span>
    </FilterPill>
  );
}

export default SortPill;
