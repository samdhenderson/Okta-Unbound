/**
 * @module sidepanel/hooks/useCopyToClipboard
 * @description Shared copy-to-clipboard hook with a transient "copied" confirmation.
 *
 * @remarks
 * - Centralizes the copy-then-confirm pattern used by {@link CopyButton} and the inline
 *   id-copy affordances.
 * - `copy(text)` writes via the async Clipboard API and flips `copied` on for 1.5 s
 *   (`COPIED_RESET_MS`). A blocked clipboard (permissions or insecure context) fails
 *   quietly, so callers never see an unhandled rejection.
 * - The reset timer is cleared on unmount.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

/** How long the `copied` confirmation stays on after a successful copy. */
const COPIED_RESET_MS = 1500;

/** Return shape of {@link useCopyToClipboard}. */
export interface UseCopyToClipboardResult {
  /** True for ~1.5 s after a successful copy; drives "Copied!" affordances. */
  copied: boolean;
  /**
   * Write `text` to the clipboard; failures are swallowed and leave `copied`
   * false. Resolves `true` once the write landed, `false` when it was refused.
   */
  copy: (text: string) => Promise<boolean>;
}

/**
 * Copy text to the clipboard with a self-resetting confirmation flag.
 *
 * @example
 * ```tsx
 * const { copied, copy } = useCopyToClipboard();
 * <IconButton label={copied ? 'Copied!' : 'Copy ID'} onClick={() => copy(group.id)} />
 * ```
 */
export function useCopyToClipboard(): UseCopyToClipboardResult {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear any pending reset on unmount so no setState fires on an unmounted tree.
  useEffect(
    () => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    },
    [],
  );

  const copy = useCallback(
    (text: string): Promise<boolean> =>
      navigator.clipboard.writeText(text).then(
        () => {
          setCopied(true);
          if (timerRef.current !== null) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => setCopied(false), COPIED_RESET_MS);
          return true;
        },
        () => {
          // Clipboard can be blocked (permissions / insecure context); fail quietly.
          return false;
        },
      ),
    [],
  );

  return { copied, copy };
}
