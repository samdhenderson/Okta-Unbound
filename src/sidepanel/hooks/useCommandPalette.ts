/**
 * @module sidepanel/hooks/useCommandPalette
 * @description Owns the side panel's single global ⌘K / Ctrl+K shortcut.
 *
 * @remarks
 * - Every tab stays mounted, so a `window` listener registered inside a tab component
 *   would fire once per mounted tab for one keypress. Call this once, from the shell.
 * - The handler calls `preventDefault()` so Chrome's own ⌘K/Ctrl+K does not swallow it, and
 *   ignores auto-repeat so holding the chord does not strobe the surface it drives.
 * - The shell passes {@link UseCommandPaletteOptions.onChord}, which toggles the launchpad
 *   (the Menu button's menu) with the caret in its search field.
 */
import { useEffect, useRef } from 'react';

/** Options for {@link useCommandPalette}. */
export interface UseCommandPaletteOptions {
  /** Called once per press of the bare chord. The surface it drives owns its own open state. */
  onChord: () => void;
}

/**
 * Register the app-wide ⌘K / Ctrl+K shortcut. Call this exactly once, from the app shell.
 *
 * @example
 * ```tsx
 * useCommandPalette({ onChord: () => toggleLaunchpad({ focusSearch: true }) });
 * ```
 */
export function useCommandPalette({ onChord }: UseCommandPaletteOptions): void {
  // Read when the chord lands, so a fresh callback each render never re-binds the listener.
  const onChordRef = useRef(onChord);
  useEffect(() => {
    onChordRef.current = onChord;
  });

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
      onChordRef.current();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
}
