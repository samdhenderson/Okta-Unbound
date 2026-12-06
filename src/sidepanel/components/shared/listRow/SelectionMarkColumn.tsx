/**
 * @module sidepanel/components/shared/listRow/SelectionMarkColumn
 * @description The leading checkbox column of a tickable `ListRow`, collapsed to zero width until Select mode or a tick opens it.
 * @see docs/component-primitives.md
 */
import React from 'react';
import Checkbox from '../Checkbox';
import type { ListRowSelection } from '../ListRowTypes';

/**
 * The leading mark. `data-shown` drives the width/opacity transition in
 * `tailwind.css` (`.select-mark`); the trailing gap lives inside the clipped
 * column so a collapsed mark leaves no stray gap behind it.
 */
export const SelectionMarkColumn: React.FC<{
  selection: ListRowSelection;
  shown: boolean;
  inputId: string;
  /** Set while the list is in Select mode: Escape on the checkbox leaves it. */
  onEscape?: () => void;
}> = ({ selection, shown, inputId, onEscape }) => (
  // `relative z-10`: above a `StretchedButton` overlay in the interior, so a
  // ticked row's mark stays pressable outside Select mode.
  <div className="select-mark relative z-10" data-shown={shown} inert={!shown || undefined}>
    <div>
      <span
        className="flex pe-(--sp-field) pt-0.5"
        data-select-input
        onKeyDown={
          onEscape
            ? (event) => {
                if (event.key !== 'Escape') return;
                event.preventDefault();
                onEscape();
              }
            : undefined
        }
      >
        <Checkbox
          appearance="mark"
          id={inputId}
          checked={selection.checked}
          onChange={() => selection.onToggle()}
          aria-label={selection.label}
        />
      </span>
    </div>
  </div>
);
