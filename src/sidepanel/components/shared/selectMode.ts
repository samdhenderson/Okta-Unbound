/**
 * @module sidepanel/components/shared/selectMode
 * @description Select mode: the one way a list row is ticked.
 *
 * Outside the mode a tap on a row does what the row does — opens it, expands it,
 * follows its link. Inside it, a tap anywhere on the row ticks it instead. The
 * reader enters and leaves with the **Select** control on the list's count row
 * ({@link sidepanel/components/shared/ListSelectionControls}), and every row that
 * declares a `selection` on {@link sidepanel/components/shared/ListRow} follows
 * the mode through this context, so a list needs no per-row prop to join it.
 *
 * Three pieces, and why each exists:
 *
 * - {@link useSelectMode} owns the on/off state and the sentence a screen reader
 *   hears when it changes. Local state on purpose: the mode belongs to one list
 *   on one screen, and leaving the screen should not leave rows somewhere else
 *   ticking on tap.
 * - `SelectModeScope` (its own module) publishes the state to the rows beneath it. It
 *   renders no element of its own, so wrapping a list cannot disturb the
 *   spacing rhythm (`space-y-*`) of the box it sits in.
 * - {@link useSelectModeScope} is what `ListRow` reads. Context rather than a
 *   prop, because the rows are memoised behind hand-written comparators and a
 *   context change reaches a consumer whatever its parent decided.
 *
 * **Escape leaves the mode** from wherever focus is while it is on — a row's
 * checkbox (the only focusable thing in a row in the mode) or the Select
 * control itself — and focus goes back to the control. Each of those handles
 * the key on its own element, so an Escape pressed inside a dialog is that
 * dialog's alone.
 *
 * Ticks survive the mode. Leaving it never clears the selection; a ticked row
 * keeps its mark at rest, and can be unticked there without re-entering.
 */
import { createContext, useCallback, useContext, useId, useState } from 'react';

/** What {@link useSelectMode} hands a list. */
export interface SelectMode {
  /** Whether tapping a row ticks it. */
  active: boolean;
  /** Enter or leave the mode. */
  toggle: () => void;
  /** Leave the mode, and put focus back on the control that entered it. */
  exit: () => void;
  /**
   * The sentence the last change should announce, or `''` before anything
   * changed — a live region that speaks on mount says something nobody did.
   */
  announcement: string;
  /**
   * The `id` of the wrapper around the Select control, so {@link SelectMode.exit}
   * can return focus to it. An id rather than a ref: `Button` forwards none, and
   * this object is read during render, where a ref may not be.
   */
  controlId: string;
}

/** Announced on entering — what a tap now does, which is the whole change. */
export const SELECT_MODE_ON = 'Select mode on. Tapping a row ticks it.';
/** Announced on leaving. */
export const SELECT_MODE_OFF = 'Select mode off. Tapping a row opens it again.';

/**
 * Own one list's Select mode.
 *
 * @returns The state, its two transitions, the announcement and the control's id.
 */
export function useSelectMode(): SelectMode {
  const [active, setActive] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const controlId = useId();

  const toggle = useCallback(() => {
    setAnnouncement(active ? SELECT_MODE_OFF : SELECT_MODE_ON);
    setActive(!active);
  }, [active]);

  const exit = useCallback(() => {
    setActive(false);
    setAnnouncement(SELECT_MODE_OFF);
    document.getElementById(controlId)?.querySelector('button')?.focus();
  }, [controlId]);

  return { active, toggle, exit, announcement, controlId };
}

/** What a row reads from its list's scope. */
export interface SelectModeScopeValue {
  /** Whether a tap on a row ticks it. */
  active: boolean;
  /** Leave the mode; a row calls it on Escape. */
  exit: () => void;
}

const NO_SCOPE: SelectModeScopeValue = { active: false, exit: () => undefined };

/** The scope's channel. Provided only by `SelectModeScope`. */
export const SelectModeContext = createContext<SelectModeScopeValue>(NO_SCOPE);

/**
 * The nearest `SelectModeScope`'s state. Outside any scope the mode is off,
 * so a row rendered on its own — a story, a picker — opens on tap.
 */
export function useSelectModeScope(): SelectModeScopeValue {
  return useContext(SelectModeContext);
}
