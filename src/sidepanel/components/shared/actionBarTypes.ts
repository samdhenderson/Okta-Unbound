/**
 * @module sidepanel/components/shared/actionBarTypes
 * @description The data an `ActionBar` is handed: one descriptor per verb, and
 * the priority that decides where it may live when the row runs out of room.
 *
 * Held apart from `ActionBar.tsx` so the strip's two halves — the page row and
 * the selection bar it can crossfade into (`ActionBarSelection.tsx`) — can share
 * the types without importing each other. `ActionBar` re-exports both, so a
 * caller still imports them from there.
 */
import type { ButtonVariant } from './Button';
import type { IconType } from './Icon';

/**
 * Where an action is allowed to live when the bar runs out of room.
 *
 * - `pinned` — never overflows; the row wraps before this action leaves it.
 * - `flex` — overflows when it does not fit. The last declared leaves first.
 * - `tier` — never appears in the bar; it lives behind **More** from the start.
 */
export type ActionPriority = 'pinned' | 'flex' | 'tier';

/** One page-level verb. Data only — a descriptor carries no JSX. */
export interface ActionDescriptor {
  /** Stable identity: the width-cache key, the React key, and `data-action-id`. */
  id: string;
  /** Visible label and accessible name. Sentence case. */
  label: string;
  /** Leading glyph. Dropped from every bar action at once when the row tightens. */
  icon?: IconType;
  /** Defaults to `secondary`. At most one `primary` per strip. */
  variant?: ButtonVariant;
  onClick: () => void;
  disabled?: boolean;
  /**
   * Why the verb is unavailable, as one sentence. Stands the button down as
   * `aria-disabled` — focusable, announced, click suppressed — instead of the
   * natively `disabled` form a keyboard user cannot reach. See `Button`.
   */
  unavailableReason?: string;
  loading?: boolean;
  /** Native tooltip. Use it for the *why*, never to restate the label. */
  title?: string;
  /** Defaults to `flex` — except a `primary` action, which defaults to `pinned`. */
  priority?: ActionPriority;
  /** Optional test handle, rendered on the action's wrapper. */
  testId?: string;
}

/** A `primary` verb is the page's main action, so it defaults to never overflowing. */
export const priorityOf = (action: ActionDescriptor): ActionPriority =>
  action.priority ?? (action.variant === 'primary' ? 'pinned' : 'flex');
