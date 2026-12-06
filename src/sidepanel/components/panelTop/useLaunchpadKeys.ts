/**
 * @module sidepanel/components/panelTop/useLaunchpadKeys
 * @description The launchpad column's keyboard, as one `onKeyDown` for its surface.
 *
 * @remarks
 * - Escape closes from anywhere inside. Tab off either end of the surface closes too: the menu
 *   is non-modal, and the close hands focus back to the Menu button rather than to content
 *   hidden behind it.
 * - From the field, Right at the end of its text crosses to the spine.
 * - From the field in the launch view, Down and Up enter the items at either end.
 * - From the field in search mode, Down and Up move the highlight. Enter opens the
 *   highlighted row, or resolves the id in the box when there is none.
 * - Among the items, Down/Right and Up/Left step, and Home and End jump. Up off the first
 *   returns to the field, so the query is one key away.
 *
 * @see docs/page-shell.md
 */
import type { KeyboardEvent } from 'react';
import type { LaunchpadResultItem } from './launchpadModel';

/** What {@link useLaunchpadKeys} needs from the surface. */
export interface LaunchpadKeysOptions {
  /** Sticky search mode: the field moves a highlight instead of focus. */
  searching: boolean;
  /** Every result row across all groups, in render order. */
  rows: ReadonlyArray<LaunchpadResultItem>;
  /** The highlighted row, already clamped. */
  highlightIndex: number;
  /** Move the highlight by one across `count` rows. */
  onMoveHighlight: (delta: 1 | -1, count: number) => void;
  /** Open a result row, then close. */
  onActivate: (item: LaunchpadResultItem) => void;
  /** Enter with no row to open: resolve the Okta id in the box. */
  onSubmitId?: () => void;
  /** Close the menu. */
  onClose: () => void;
  /** Right at the end of the field's text: move focus to the spine. */
  onCrossToSpine?: () => void;
}

/** Whether the field's caret sits after its last character, with nothing selected. */
function caretAtEnd(field: HTMLInputElement): boolean {
  return field.selectionStart === field.value.length && field.selectionEnd === field.value.length;
}

/**
 * The surface's key handler.
 *
 * @returns The `onKeyDown` for the surface element.
 */
export function useLaunchpadKeys({
  searching,
  rows,
  highlightIndex,
  onMoveHighlight,
  onActivate,
  onSubmitId,
  onClose,
  onCrossToSpine,
}: LaunchpadKeysOptions): (event: KeyboardEvent<HTMLDivElement>) => void {
  const fieldKey = (event: KeyboardEvent, field: HTMLInputElement, items: HTMLElement[]) => {
    if (event.key === 'ArrowRight' && caretAtEnd(field) && onCrossToSpine) {
      event.preventDefault();
      onCrossToSpine();
    } else if (searching) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        onMoveHighlight(event.key === 'ArrowDown' ? 1 : -1, rows.length);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        const item = rows[highlightIndex];
        if (item) onActivate(item);
        else onSubmitId?.();
      }
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      items[event.key === 'ArrowDown' ? 0 : items.length - 1]?.focus();
    }
  };

  return (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    const surface = event.currentTarget;
    if (event.key === 'Tab') {
      const stops = Array.from(
        surface.querySelectorAll<HTMLElement>('button:not([tabindex="-1"]), input'),
      );
      const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
      if (event.target === edge) {
        event.preventDefault();
        onClose();
      }
      return;
    }
    const field = surface.querySelector<HTMLInputElement>('input[type="search"]');
    const items = Array.from(surface.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    if (field && event.target === field) {
      fieldKey(event, field, items);
      return;
    }

    const index = items.indexOf(event.target as HTMLElement);
    if (index < 0) return;
    const last = items.length - 1;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault();
      items[Math.min(index + 1, last)]?.focus();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault();
      if (index === 0) field?.focus();
      else items[index - 1]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[last]?.focus();
    }
  };
}
