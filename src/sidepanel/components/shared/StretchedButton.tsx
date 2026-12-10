/**
 * @module sidepanel/components/shared/StretchedButton
 * @description An invisible full-bleed button that makes an enclosing card or row activatable:
 * the "stretched link" pattern, as a real `<button>`.
 *
 * @remarks
 * - It renders an empty, absolutely-positioned button covering its positioned ancestor and
 *   sitting behind the card's own controls, so content stays plain content and nothing is
 *   nested inside a button.
 * - The intended click target must be a positioned ancestor (`relative`); scope that ancestor to
 *   the clickable region.
 * - Sibling controls must be `relative z-10`, or they sit under the overlay and become
 *   unclickable.
 * - `label` is the same for every card in a list, so pass `describedBy` pointing at the element
 *   naming this card.
 * - The overlay paints nothing, so instead of the shared `.press` scale it takes a faint
 *   `--color-neutral-900` wash on `:active`.
 * - `onIntent` reads a dwell on the card (pointer resting on it, or focus landing on it)
 *   through {@link module:sidepanel/hooks/useIntentPrefetch}, so a card that opens something
 *   can start loading it before the click.
 *
 * @see docs/components.md
 */
import React from 'react';
import { useIntentPrefetch } from '../../hooks/useIntentPrefetch';

/** Props for {@link StretchedButton}. */
interface StretchedButtonProps {
  /** Accessible name, required since the button has no visible content. */
  label: string;
  /** Activation handler. */
  onClick: () => void;
  /**
   * `id` of the element that names the specific card (usually its title), read
   * after the label so identically-named overlays stay distinguishable.
   */
  describedBy?: string;
  /**
   * For a card whose surface is the disclosure trigger; reflected as
   * `aria-expanded`. Pair with {@link StretchedButtonProps.controls}, and scope the
   * overlay to the header region: a trigger over the whole card also fires on
   * clicks inside what it just opened.
   */
  expanded?: boolean;
  /** `id` of the region this button shows/hides; reflected as `aria-controls`. */
  controls?: string;
  /**
   * For a card that is one choice in a set, such as the merge's kept rule.
   * Set, the overlay takes `role="radio"` and reports this as `aria-checked`;
   * wrap the cards in a `role="radiogroup"`. Omit it for a card that navigates
   * or discloses. Paint the choice on the card too (`ListRow`'s `selected`).
   */
  checked?: boolean;
  /**
   * For a radio set with roving focus: `0` on the checked card, `-1` on the
   * rest, so the set is one Tab stop and the owner moves the choice with the
   * arrow keys. Omit it everywhere else.
   */
  tabIndex?: 0 | -1;
  /** The card is the current item of its set; reflected as `aria-current`. */
  current?: boolean;
  /** Tooltip text; defaults to `label`. An empty string shows none. */
  title?: string;
  disabled?: boolean;
  /**
   * Called once when a pointer rests on the card, or focus lands on it, for the
   * dwell in `INTENT_DWELL_MS`; leaving or blurring first cancels it, and it fires
   * at most once per hover. For prefetching what `onClick` will open, never
   * for anything the user would see or have to undo. Omit to read no intent.
   */
  onIntent?: () => void;
  /** Extra classes merged after the base positioning classes. */
  className?: string;
}

/**
 * An invisible button that covers its positioned ancestor, making the whole card or row
 * activatable while leaving its content, and its own controls, untouched. See the module
 * remarks for the layout contract.
 *
 * @example
 * ```tsx
 * <div className="relative rounded-md border p-3">
 *   <StretchedButton label="View group details" describedBy={nameId} onClick={open} />
 *   <h3 id={nameId}>{group.name}</h3>
 *   <div className="relative z-10">
 *     <IconButton label="Expand" onClick={toggle}>…</IconButton>
 *   </div>
 * </div>
 * ```
 */
const StretchedButton: React.FC<StretchedButtonProps> = ({
  label,
  onClick,
  describedBy,
  expanded,
  controls,
  checked,
  tabIndex,
  title,
  current,
  disabled = false,
  className = '',
  onIntent,
}) => {
  // A disabled card opens nothing, so it has nothing to prefetch.
  const intent = useIntentPrefetch(disabled ? undefined : onIntent);
  return (
    <button
      type="button"
      aria-label={label}
      aria-describedby={describedBy}
      aria-expanded={expanded}
      aria-controls={controls}
      role={checked === undefined ? undefined : 'radio'}
      aria-checked={checked}
      aria-current={current ? 'true' : undefined}
      tabIndex={tabIndex}
      title={title ?? label}
      onClick={onClick}
      {...intent}
      disabled={disabled}
      className={`absolute inset-0 z-0 h-full w-full rounded-md transition-colors duration-(--dur-instant) active:bg-neutral-900/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed ${className}`}
    />
  );
};

export default StretchedButton;
