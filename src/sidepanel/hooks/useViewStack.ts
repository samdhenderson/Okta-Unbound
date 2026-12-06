/**
 * @module sidepanel/hooks/useViewStack
 * @description Generic push/pop sub-navigation stack for a tab shell, with a breadcrumb trail
 * and focus management. A tab shell instantiates it once, renders its list at the root and a
 * detail view for the current entry.
 *
 * @remarks
 * - Render the detail view as a **sibling** of the list and hide the list (`hidden`) rather
 *   than unmounting it. The hook preserves navigation state only, so any component-local list
 *   state, and the trigger element focus is restored to, dies if the list unmounts.
 *   `display: none` still destroys `scrollTop`, so capture and restore scroll position
 *   separately.
 * - The container ref is the consumer's own and is passed **in** as an option rather than
 *   returned: React Compiler's `react-hooks/refs` rule treats any object carrying a ref as a
 *   ref, and would reject every `nav.<field>` read during render.
 * - Focus mirrors {@link Modal}: recorded at `push`, moved into the pushed view, restored on
 *   `pop`. There is no focus trap, because a pushed view sits in the page flow and the
 *   surrounding chrome must stay keyboard-reachable. {@link ViewStack.transition} is a
 *   decorative CSS hint that gates nothing, and focus lands before the first animation frame.
 * - The current crumb also carries {@link ViewStackCrumb.restore}: a closure over the stack
 *   exactly as it stands, which puts it back from anywhere later. That is how the panel's Back
 *   returns to a rung after the reader has moved on, because the panel's history keeps the
 *   closure, never the entries. A restore moves no focus: the reader pressed Back, and focus
 *   stays where they pressed it.
 */

import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/**
 * Tabbable-element selector. Kept identical to `components/shared/Modal.tsx` so focus
 * behaves the same whether a view is pushed or opened as a dialog.
 */
const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Move focus to the first tabbable element inside `node`, or to `node` itself when it
 * holds none, which is what a push does to its view. Exported for a view that mounts after its
 * push already ran (a lazily loaded rung), so it can take focus on arrival instead.
 *
 * @param node - The pushed view's root.
 */
export function focusIntoView(node: HTMLElement): void {
  const first = node.querySelector<HTMLElement>(FOCUSABLE);
  (first ?? node).focus?.();
}

/** One rung of the breadcrumb trail returned by {@link useViewStack}. */
export interface ViewStackCrumb {
  /** Stable React key for the crumb. */
  key: string;
  /** Human-readable label: `rootLabel` for the root, `getLabel(entry)` otherwise. */
  label: string;
  /** Stack depth this crumb represents; `0` is the root (list) view. */
  depth: number;
  /** True for the last crumb, i.e. the view currently on screen. */
  isCurrent: boolean;
  /**
   * Navigates back to this crumb. `undefined` on the current crumb, which is not
   * actionable, so render it as plain text with `aria-current="page"`.
   */
  onSelect?: () => void;
  /**
   * On the current crumb only: puts the stack back exactly as it is now, from
   * wherever it has moved to since. The panel's history holds this for Back. It
   * moves no focus. `undefined` on every other crumb.
   */
  restore?: () => void;
}

/** Configuration for {@link useViewStack}. */
export interface UseViewStackOptions<TEntry> {
  /** Label for the root (list) view, the first crumb of the trail. */
  rootLabel: string;
  /** Projects a pushed entry to its breadcrumb label. */
  getLabel: (entry: TEntry) => string;
  /** Projects a pushed entry to a stable React key. Defaults to the entry's depth. */
  getKey?: (entry: TEntry, depth: number) => string;
  /**
   * Ref on the pushed view's container, owned by the consumer. Give that element
   * `tabIndex={-1}` so it can take focus when it holds no focusable child. Omit it to
   * skip moving focus into the pushed view; restoration on `pop` still works.
   */
  viewRef?: React.RefObject<HTMLElement | null>;
  /** Set `false` when the consumer manages focus itself. Defaults to `true`. */
  manageFocus?: boolean;
}

/**
 * Direction of the most recent navigation, for picking an entrance animation. `null`
 * before the first push, so the tab's initial render does not animate.
 */
export type ViewStackTransition = 'push' | 'pop' | null;

/** Navigation state and mutators returned by {@link useViewStack}. */
export interface ViewStack<TEntry> {
  /** The pushed entries, root-first. Empty at the root. */
  entries: readonly TEntry[];
  /** The entry currently on screen, or `undefined` at the root (list) view. */
  currentEntry: TEntry | undefined;
  /** Number of pushed entries; `0` at the root. */
  depth: number;
  /** Convenience for `depth === 0`: render the list when true. */
  isRoot: boolean;
  /** Root crumb plus one crumb per pushed entry, in order. */
  trail: ViewStackCrumb[];
  /**
   * Direction of the most recent navigation. Apply `animate-push-in` /
   * `animate-pop-in` to the arriving surface; a CSS hint only, it never gates focus.
   */
  transition: ViewStackTransition;
  /** Pushes a new entry on top of the stack and moves focus into the pushed view. */
  push: (entry: TEntry) => void;
  /** Pops one level, restoring focus to whatever triggered that push. No-op at the root. */
  pop: () => void;
  /**
   * Pops back to a given depth (`0` = root), restoring focus to the element that
   * triggered the first popped push.
   */
  popTo: (depth: number) => void;
  /** Clears the whole stack back to the root view. Equivalent to `popTo(0)`. */
  reset: () => void;
}

/**
 * Owns a tab's push/pop sub-navigation stack: the pushed entries, the breadcrumb
 * trail, and focus move/restore across a push and pop.
 *
 * Instantiate it once per tab shell, and render the detail view as a sibling of the
 * list rather than in place of it (see the module remarks).
 *
 * @typeParam TEntry - A small descriptor identifying a pushed view (`{ id, name }`)
 * rather than a whole loaded entity, so the detail view owns its own fetching.
 */
export function useViewStack<TEntry>({
  rootLabel,
  getLabel,
  getKey,
  viewRef,
  manageFocus = true,
}: UseViewStackOptions<TEntry>): ViewStack<TEntry> {
  // Entries and direction share one state object so a push commits the arriving view
  // and its entrance animation in the same render; deriving direction in an effect
  // would paint one un-animated frame first.
  // `restored` marks a commit made by a crumb's `restore` — the panel's Back — so the
  // focus effect moves nothing for it.
  const [{ entries, transition, restored }, setState] = useState<{
    entries: readonly TEntry[];
    transition: ViewStackTransition;
    restored: boolean;
  }>({ entries: [], transition: null, restored: false });
  const depth = entries.length;

  /** `focusOrigins[d]` is the element focused just before the push that created depth `d + 1`. */
  const focusOrigins = useRef<(HTMLElement | null)[]>([]);
  /** Captured in `push` (before the re-render) and filed into `focusOrigins` by the effect. */
  const pendingOrigin = useRef<HTMLElement | null>(null);
  /** Depth at the previous commit, so the effect can tell a push from a pop. */
  const previousDepth = useRef(0);

  const push = useCallback((entry: TEntry) => {
    pendingOrigin.current = document.activeElement as HTMLElement | null;
    setState((prev) => ({
      entries: [...prev.entries, entry],
      transition: 'push',
      restored: false,
    }));
  }, []);

  const popTo = useCallback((targetDepth: number) => {
    const next = Math.max(0, targetDepth);
    setState((prev) =>
      next >= prev.entries.length
        ? prev
        : { entries: prev.entries.slice(0, next), transition: 'pop', restored: false },
    );
  }, []);

  const pop = useCallback(() => {
    setState((prev) =>
      prev.entries.length === 0
        ? prev
        : {
            entries: prev.entries.slice(0, prev.entries.length - 1),
            transition: 'pop',
            restored: false,
          },
    );
  }, []);

  const reset = useCallback(() => {
    setState((prev) =>
      prev.entries.length === 0 ? prev : { entries: [], transition: 'pop', restored: false },
    );
  }, []);

  /** Put a snapshot of the stack back. Only the current crumb's `restore` calls this. */
  const restoreTo = useCallback((snapshot: readonly TEntry[]) => {
    setState((prev) =>
      prev.entries === snapshot ? prev : { entries: snapshot, transition: 'pop', restored: true },
    );
  }, []);

  // Move focus into a pushed view, and restore it to the trigger on the way back.
  // No trap: the view sits in the page flow, so surrounding chrome stays tabbable.
  useEffect(() => {
    const previous = previousDepth.current;
    previousDepth.current = depth;
    // A restore came from the panel's Back: focus stays on Back. The origins the
    // restored rungs were pushed from are not known, so a later pop restores none.
    if (restored) {
      pendingOrigin.current = null;
      focusOrigins.current = Array.from({ length: depth }, () => null);
      return;
    }
    if (depth === previous) return;

    if (depth > previous) {
      focusOrigins.current[previous] = pendingOrigin.current;
      pendingOrigin.current = null;
      if (!manageFocus) return;
      const node = viewRef?.current;
      if (!node) return;
      focusIntoView(node);
      return;
    }

    const origin = focusOrigins.current[depth] ?? null;
    focusOrigins.current.length = depth;
    if (!manageFocus) return;
    // The trigger may have unmounted while the detail view was open; skip if so.
    if (origin?.isConnected) origin.focus?.();
  }, [entries, restored, depth, manageFocus, viewRef]);

  const trail = useMemo<ViewStackCrumb[]>(() => {
    const crumbs: ViewStackCrumb[] = [
      {
        key: 'view-stack-root',
        label: rootLabel,
        depth: 0,
        isCurrent: entries.length === 0,
        onSelect: entries.length === 0 ? undefined : () => popTo(0),
        restore: entries.length === 0 ? () => restoreTo(entries) : undefined,
      },
    ];

    entries.forEach((entry, index) => {
      const crumbDepth = index + 1;
      const isCurrent = crumbDepth === entries.length;
      crumbs.push({
        key: getKey ? getKey(entry, crumbDepth) : `view-stack-${crumbDepth}`,
        label: getLabel(entry),
        depth: crumbDepth,
        isCurrent,
        onSelect: isCurrent ? undefined : () => popTo(crumbDepth),
        restore: isCurrent ? () => restoreTo(entries) : undefined,
      });
    });

    return crumbs;
  }, [entries, rootLabel, getLabel, getKey, popTo, restoreTo]);

  return {
    entries,
    currentEntry: entries.length === 0 ? undefined : entries[entries.length - 1],
    depth,
    isRoot: depth === 0,
    trail,
    transition,
    push,
    pop,
    popTo,
    reset,
  };
}
