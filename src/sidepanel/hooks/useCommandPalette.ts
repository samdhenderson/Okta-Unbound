/**
 * @module sidepanel/hooks/useCommandPalette
 * @description Owns the side panel's single global ⌘K / Ctrl+K shortcut.
 *
 * Every tab stays mounted, so a `window` listener registered inside a tab component would
 * fire once per mounted tab for one keypress. Call this once, from the shell.
 *
 * The handler calls `preventDefault()` so Chrome's own ⌘K/Ctrl+K does not swallow it, and
 * ignores auto-repeat so holding the chord does not strobe the palette.
 */
import { useCallback, useEffect, useState } from 'react';

/** Open/close state for the ⌘K palette, plus the imperative controls the shell needs. */
export interface CommandPaletteControls {
  /** Whether the palette is currently requested open. */
  isOpen: boolean;
  /** Open the palette (e.g. from a toolbar affordance). */
  open: () => void;
  /** Close the palette — passed to the palette's `onClose`. */
  close: () => void;
}

/**
 * Register the app-wide ⌘K / Ctrl+K shortcut and track whether the jump-to palette is
 * open. Call this exactly once, from the app shell. The chord toggles.
 *
 * @example
 * ```tsx
 * const palette = useCommandPalette();
 * return <TabJumpPalette isOpen={palette.isOpen} onClose={palette.close} … />;
 * ```
 */
export function useCommandPalette(): CommandPaletteControls {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    // `globalThis.`-qualified because eslint's `no-undef` runs off the explicit
    // DOM globals allow-list in `eslint.config.js`, which has no `KeyboardEvent`.
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      // Alt+⌘K / Ctrl+Alt+K belong to other things; only the bare chord counts.
      if (event.altKey || !(event.metaKey || event.ctrlKey)) return;
      if (event.key !== 'k' && event.key !== 'K') return;
      // Holding the chord down would otherwise toggle once per repeat.
      if (event.repeat) return;
      event.preventDefault();
      setIsOpen((prev) => !prev);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  return { isOpen, open, close };
}
