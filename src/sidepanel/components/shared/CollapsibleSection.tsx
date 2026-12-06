/**
 * @module sidepanel/components/shared/CollapsibleSection
 * @description Bordered card whose header toggles the body open and closed.
 *
 * @remarks
 * - Uncontrolled by default, seeded by `defaultOpen`. Pass `open` with `onOpenChange` to control
 *   it (a caller that must open it on its own, as the Export filter does when a preset lands in
 *   Advanced).
 * - The body height animates via the shared `.disclose` grid wrapper, so children stay mounted
 *   while collapsed, held out of the tab order and the accessible tree with `inert` rather than
 *   unmounted.
 * - A `summary` line under the header says what the closed body holds, so collapsing it does not
 *   hide the answer.
 *
 * @see docs/components.md
 */
import React, { useId, useState } from 'react';

interface CollapsibleSectionProps {
  /** Header label. */
  title: string;
  /** Whether the section starts expanded (uncontrolled). Defaults to `true`. */
  defaultOpen?: boolean;
  /** Controlled open state. Pass with {@link CollapsibleSectionProps.onOpenChange}. */
  open?: boolean;
  /** Called with the next open state when the header is pressed. */
  onOpenChange?: (open: boolean) => void;
  /**
   * Body content. Stays mounted while the section is collapsed (hidden by the
   * `.disclose` height animation and made `inert`), so it keeps its own state.
   * Collapsing does not reset or unmount it.
   */
  children: React.ReactNode;
  /** Optional count rendered as a small badge next to the title. */
  itemCount?: number;
  /**
   * One line shown under the header while the section is closed, saying what
   * the body holds (e.g. which columns are on). Omitted while open.
   */
  summary?: string;
}

/**
 * A collapsible section with a clickable header that expands/collapses its body.
 *
 * @example
 * ```tsx
 * <CollapsibleSection title="Advanced filters" itemCount={activeFilters.length}>
 *   <FilterControls />
 * </CollapsibleSection>
 * ```
 */
const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  title,
  defaultOpen = true,
  open,
  onOpenChange,
  children,
  itemCount,
  summary,
}) => {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isOpen = open ?? uncontrolledOpen;
  const bodyId = useId();

  const toggle = () => {
    const next = !isOpen;
    if (open === undefined) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  return (
    <div className="rounded-md border border-neutral-200 bg-white overflow-hidden">
      <button
        className="w-full flex items-center justify-between px-5 py-3.5 text-left font-semibold text-neutral-900 bg-white hover:bg-neutral-50 transition-colors duration-(--dur-instant) border-b border-neutral-200"
        onClick={toggle}
        type="button"
        aria-expanded={isOpen}
        aria-controls={bodyId}
      >
        <div className="flex items-center gap-3">
          <svg
            className={`w-4 h-4 text-neutral-400 transition-transform duration-(--dur-instant) ease-standard ${isOpen ? 'rotate-90' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
          <span className="text-sm font-semibold">{title}</span>
          {itemCount !== undefined && (
            <span className="px-2 py-0.5 bg-neutral-50 rounded-md text-xs font-medium text-neutral-600 border border-neutral-200">
              {itemCount}
            </span>
          )}
        </div>
      </button>
      {summary !== undefined && !isOpen && (
        <p className="px-5 py-2.5 text-xs text-neutral-600" data-testid="collapsible-summary">
          {summary}
        </p>
      )}
      {/* `.disclose` animates `grid-template-rows` between 0fr and 1fr, so the body
          collapses with no JS measurement. Its direct child is the clipping row; the
          padding lives one level further in so it is clipped rather than holding the
          row open. */}
      <div id={bodyId} className="disclose" data-open={isOpen} inert={!isOpen || undefined}>
        <div>
          <div className="p-5">{children}</div>
        </div>
      </div>
    </div>
  );
};

export default CollapsibleSection;
