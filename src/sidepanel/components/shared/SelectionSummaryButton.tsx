/**
 * @module sidepanel/components/shared/SelectionSummaryButton
 * @description The chrome control that reports what is in the selection
 * basket and opens the surface that manages it.
 *
 * Lives in `ContextBar`'s trailing group, immediately left of Refresh. At
 * rest it is a single glyph and a total — constant width, nothing that could
 * overflow — because the trailing group is built so the verb under the
 * pointer never changes identity (`ContextBar`'s own module doc). Hovering
 * or focusing it discloses the per-kind breakdown, but that disclosure is
 * pure convenience: the accessible name already states the whole breakdown
 * at rest, so a mouse-only or a keyboard-only reader ends up knowing the
 * same thing either way.
 *
 * ## Nothing to act on is nothing shown
 *
 * At `total === 0` this renders `null`, not a disabled control and not a
 * `(0)`. The basket lives in memory, so there is no loading state between
 * "not yet read" and "empty" to render — absence here always means empty
 * (`docs/claims.md`, "a verb with no wired handler is omitted").
 *
 * ## Growing leftward without moving anything else
 *
 * The expanded breakdown is absolutely positioned and right-anchored, so it
 * can cover the subject name to its left without shifting the Refresh
 * control to its right or changing the band's own height — the same
 * constraint `ContextBar` states for its trailing group. Motion runs on the
 * shared duration/easing tokens only — `--dur-move`, the duration
 * `docs/motion.md` assigns to popovers, since this is a panel that arrives and
 * leaves rather than a pill that scales. Reduced motion needs no code here: the
 * blanket rule in `tailwind.css` already collapses every transition to 1ms, and
 * reimplementing it in a component would add a `matchMedia` subscription to
 * re-derive what CSS guarantees.
 */
import React from 'react';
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
   * One entry per **non-empty** kind. A kind with nothing selected is absent
   * from this object; it is never present holding `0` — absent is not zero.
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
  if (total === 0) return null;

  const kinds = KIND_ORDER.filter((kind) => (counts[kind] ?? 0) > 0);
  const sentence = `${joinNaturally(
    kinds.map((kind) => pluralize(counts[kind] as number, typeNounForms[kind])),
  )} selected`;

  return (
    <span className="group relative inline-flex shrink-0">
      <Button
        variant="ghost"
        size="sm"
        icon="clipboard-check"
        onClick={onOpen}
        // The visible content is a bare number, which tells a screen-reader
        // user nothing on its own — the sentence is the name (see `Button`'s
        // own doc on when `ariaLabel` earns its keep).
        ariaLabel={sentence}
        title={sentence}
      >
        {total.toLocaleString()}
      </Button>
      {/*
        Out of flow on purpose: this may cover the subject name to its left,
        but it must never push the Refresh control beside it, and the band's
        resting height must not change. `pointer-events-none` is permanent rather
        than a resting state: this panel sits directly over the button it
        describes, so letting it take pointer events would mean a hovered control
        swallows its own click and never opens anything.

        `z-40` is picked against `docs/page-shell.md`'s band ladder rather than
        reused by coincidence: it clears `ActionBar`'s `z-30`, which is the
        highest band inside the scroller, and stays under the `ActivityBar` and
        the modal layer. `ContextBar` sits above the scroll root, so in practice
        this never overlaps those bands — the value is chosen so that it would
        still resolve correctly if it ever did. `origin-right` plus a horizontal
        scale is what makes the growth read as leftward rather than as a
        fade. Purely a convenience — the accessible name above already says
        everything this holds — so it is `aria-hidden`.
      */}
      <span
        aria-hidden="true"
        className={`
          pointer-events-none absolute right-0 top-1/2 z-40 flex
          origin-right -translate-y-1/2 scale-x-75 items-center gap-(--sp-inline)
          whitespace-nowrap rounded-md border border-neutral-200 bg-white
          px-2 py-1 text-xs font-medium text-neutral-700 opacity-0 shadow-sm
          group-hover:scale-x-100 group-hover:opacity-100
          group-focus-within:scale-x-100 group-focus-within:opacity-100
          transition-all duration-(--dur-move) ease-(--ease-standard)
        `
          .trim()
          .replace(/\s+/g, ' ')}
      >
        {kinds.map((kind) => (
          <span key={kind} className="inline-flex items-center gap-1">
            <Icon type={typeIcon[kind]} size="xs" className="shrink-0 text-neutral-500" />
            {(counts[kind] as number).toLocaleString()}
          </span>
        ))}
      </span>
    </span>
  );
};

export default SelectionSummaryButton;
