/**
 * @module sidepanel/featureFlags
 * @description Build-time switches for sections that exist in the tree but are
 * not ready to ship.
 *
 * @remarks
 * - A flag here is the only thing that withholds a section from a release. The tab
 *   registry, the panel mount and any sub-pane all read the same constant, so flipping it
 *   back to `true` restores the whole feature at once.
 * - A flagged-off section is unreachable rather than shown disabled: no rail seat, no ⌘K
 *   entry, no persisted-tab restore. A verb with nowhere to go is omitted, not shipped inert.
 */

/**
 * Sections held back from the current release while they are still being built.
 * Flip to `true` to ship.
 */
export const FEATURE_FLAGS = {
  /** The API Explorer tab (`ApiExplorerTab`), reached through ⌘K. */
  explorer: false,
  /** The SAML tracer pane inside the Explorer. Only reachable when `explorer` is on. */
  samlTracer: false,
} as const;
