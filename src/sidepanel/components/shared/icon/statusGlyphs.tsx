/**
 * @module sidepanel/components/shared/icon/142,166
 * @description The glyphs for status and direction: check, alert, arrows, chevrons, close, clock and the Okta ring.
 * @see docs/components.md
 */
import { MARK_VIEWBOX, stillMarkKeys } from '../unboundGeometry';

/** The still ring's 18 key paths, computed once from the mark's own geometry. */
const RING_KEYS = stillMarkKeys('ring');

export const statusGlyphs = (baseClasses: string) => ({
  check: (
    <svg className={baseClasses} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
    </svg>
  ),
  alert: (
    <svg className={baseClasses} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
      />
    </svg>
  ),
  bolt: (
    <svg className={baseClasses} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M13 10V3L4 14h7v7l9-11h-7z"
      />
    </svg>
  ),
  // Back, to the previous place: a full arrow, so it never reads as a crumb's chevron.
  'arrow-left': (
    <svg className={baseClasses} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M10 19l-7-7m0 0l7-7m-7 7h18"
      />
    </svg>
  ),
  'chevron-left': (
    <svg className={baseClasses} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
    </svg>
  ),
  'chevron-right': (
    <svg className={baseClasses} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
    </svg>
  ),
  // The disclosure glyph. The caller rotates it 180deg when the region opens,
  // a rotation, never a swap to `minus`, so the control's width cannot change.
  'chevron-down': (
    <svg className={baseClasses} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
    </svg>
  ),
  // Up a level, as in a folder tree: the section switcher's way back to a section's root.
  'corner-up-left': (
    <svg className={baseClasses} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M9 14L4 9l5-5M20 20v-7a4 4 0 00-4-4H4"
      />
    </svg>
  ),
  // Filled, so it never reads as a turned copy of the path's `›` separator. The
  // path field's section switcher turns it over while open.
  'caret-down': (
    <svg className={baseClasses} fill="currentColor" viewBox="0 0 24 24">
      <path d="M5 8h14l-7 9z" />
    </svg>
  ),
  // The dismiss glyph. Prefer `<Icon type="close" />` over inlining this path.
  close: (
    <svg className={baseClasses} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
    </svg>
  ),
  clock: (
    <svg className={baseClasses} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  ),
  // The Unbound mark's still ring: on an action that opens an Okta tab. Filled, not stroked.
  'okta-ring': (
    <svg className={`${baseClasses} overflow-visible`} fill="currentColor" viewBox={MARK_VIEWBOX}>
      {RING_KEYS.map((key, i) => (
        <path key={i} d={key.d} transform={key.transform} />
      ))}
    </svg>
  ),
});
