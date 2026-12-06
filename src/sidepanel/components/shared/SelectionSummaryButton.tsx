/**
 * @module sidepanel/components/shared/SelectionSummaryButton
 * @description The chrome control that reports what is in the selection basket and opens the
 * surface that manages it. It lives in the panel top's second row, immediately left of Refresh.
 *
 * @remarks
 * - At rest it is a single glyph and a total, so its width is constant and the verb under the
 *   pointer never changes identity. Hovering or focusing it discloses the per-kind breakdown,
 *   but the accessible name already states the whole breakdown at rest, so a mouse-only and a
 *   keyboard-only reader end up knowing the same thing.
 * - At `total === 0` it renders `null`, not a disabled control and not a `(0)`. The basket
 *   lives in memory, so there is no loading state between "not yet read" and "empty", and
 *   absence always means empty (`docs/claims.md`, "a verb with no wired handler is omitted").
 * - The expanded breakdown is a white strip (one `neutral-200` border, `rounded-md`, the
 *   control's own height) absolutely positioned against the control's left edge. It can cover
 *   the address to its left without shifting Refresh or changing the band's own height.
 * - The strip's choreography lives in `tailwind.css` (`.basket-strip`) on the shared duration,
 *   easing and stagger tokens: it spreads leftward out of the control while each kind's chip
 *   pops in on a stagger, and gathers back with the chips held still and clipped. Reduced
 *   motion needs no code here, because the blanket rule collapses the transitions and the
 *   strip's own entry in that block zeroes the chip delays.
 * - A touch screen has no hover, so the first tap discloses the strip and the second opens the
 *   selection. Focus leaving the control re-arms the gate. A mouse click and a keyboard press
 *   open on the first activation.
 *
 * @see docs/claims.md
 */
import React, { useRef, useState } from 'react';
import Button from './Button';
import Icon from './Icon';
import { typeIcon, typeNounForms } from './entityKind';
import { pluralize } from '../../../shared/utils/plural';
import type { EntityType } from '../../contexts/NavigationContext';

/**
 * The breakdown's stable declared order, so it never reshuffles between
 * renders the way iterating `Object.keys(counts)` would. People-shaped kinds
 * lead because a selection is overwhelmingly users and groups; the
 * less-often-multi-selected kinds trail.
 */
const KIND_ORDER: readonly EntityType[] = ['user', 'group', 'app', 'rule', 'policy'];

/**
 * Join a list of phrases the Oxford-less way this codebase's copy uses
 * elsewhere: `"A"`, `"A and B"`, `"A, B and C"`.
 */
function joinNaturally(parts: readonly string[]): string {
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** Props for {@link SelectionSummaryButton}. */
export interface SelectionSummaryButtonProps {
  /**
   * One entry per non-empty kind. A kind with nothing selected is absent from this object;
   * it is never present holding `0`.
   */
  counts: Partial<Record<EntityType, number>>;
  /** How many entities are ticked across every kind. */
  total: number;
  /** Open the surface that manages the selection. */
  onOpen: () => void;
}

/**
 * Reports the size of the current selection and opens the surface that
 * manages it. Renders nothing when the selection is empty.
 *
 * @example
 * ```tsx
 * <SelectionSummaryButton
 *   counts={{ user: 3, group: 1, rule: 1 }}
 *   total={5}
 *   onOpen={openSelectionManager}
 * />
 * ```
 */
const SelectionSummaryButton: React.FC<SelectionSummaryButtonProps> = ({
  counts,
  total,
  onOpen,
}) => {
  // Touch only: whether a first tap has already disclosed the strip, so the
  // next tap opens rather than discloses again.
  const [touchExpanded, setTouchExpanded] = useState(false);
  // The pointer that started the current activation. A keyboard press fires no
  // pointer event, so this is cleared after every click — a stale `'touch'`
  // must never gate a later Enter.
  const pointerType = useRef('');

  if (total === 0) return null;

  const kinds = KIND_ORDER.filter((kind) => (counts[kind] ?? 0) > 0);
  const sentence = `${joinNaturally(
    kinds.map((kind) => pluralize(counts[kind] as number, typeNounForms[kind])),
  )} selected`;

  const handleClick = () => {
    const fromTouch = pointerType.current === 'touch';
    pointerType.current = '';
    if (fromTouch && !touchExpanded) {
      setTouchExpanded(true);
      return;
    }
    setTouchExpanded(false);
    onOpen();
  };

  return (
    <span
      className="basket-strip-host relative inline-flex shrink-0"
      data-expanded={touchExpanded}
      onPointerDown={(event) => {
        pointerType.current = event.pointerType;
      }}
      onBlur={() => setTouchExpanded(false)}
    >
      <Button
        variant="ghost"
        size="sm"
        icon="clipboard-check"
        onClick={handleClick}
        // The visible content is a bare number, which tells a screen-reader
        // user nothing on its own — the sentence is the name (see `Button`'s
        // own doc on when `ariaLabel` earns its keep).
        ariaLabel={sentence}
        title={sentence}
        // 32px, one step under `sm`: the panel top's second row, where it sits the
        // Okta pill's height beside Refresh.
        className="min-h-8!"
      >
        {total.toLocaleString()}
      </Button>
      {/*
        Out of flow on purpose: `right-full` hangs the strip off the control's
        left edge, so it may cover the subject name but never pushes the Refresh
        control beside it, and `inset-y-0` holds it to the control's own height
        so the band's resting height cannot change. `pointer-events-none` keeps
        a decoration from ever intercepting a click on whatever it covers.

        `z-40` only orders the strip within the panel top, whose own `z-40`
        context already sits above every band in the scroller and under the
        `ActivityBar` and the modal layer. Purely a convenience — the accessible name above
        already says everything this holds — so it is `aria-hidden`.
      */}
      <span
        aria-hidden="true"
        className={`
          basket-strip pointer-events-none absolute inset-y-0 right-full z-40 mr-1
          flex items-center gap-(--sp-inline) whitespace-nowrap rounded-md
          border border-neutral-200 bg-white px-2 text-xs font-medium text-neutral-700
        `
          .trim()
          .replace(/\s+/g, ' ')}
      >
        {kinds.map((kind, index) => (
          <span
            key={kind}
            className="inline-flex items-center gap-1"
            // The strip opens from its right edge, so the chip nearest the
            // control is uncovered first and pops first.
            style={{ '--i': kinds.length - 1 - index } as React.CSSProperties}
          >
            <Icon type={typeIcon[kind]} size="xs" className="shrink-0 text-neutral-500" />
            {(counts[kind] as number).toLocaleString()}
          </span>
        ))}
      </span>
    </span>
  );
};

export default SelectionSummaryButton;
