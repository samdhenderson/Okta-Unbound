/**
 * @module shared/utils/platform
 * @description The platform's modifier chord, named for the keyboard in front of the reader.
 *
 * @remarks
 * - The panel's one chord (`useCommandPalette`) accepts ⌘ and Ctrl alike. The only question
 *   is what to print: ⌘K on macOS, Ctrl+K everywhere else.
 * - The platform comes from User-Agent Client Hints (`navigator.userAgentData.platform`), a
 *   structured field that Chromium fills in, since this is a Chrome extension. It is not
 *   parsed from the user-agent string.
 * - Where client hints are absent (a non-Chromium story runner), the legacy
 *   `navigator.platform` field stands in. Neither needs a permission.
 */

/** The two keyboards the panel prints a chord for. */
export type ChordPlatform = 'mac' | 'other';

/** The slice of `navigator` the platform is read from. */
export interface PlatformSource {
  /** User-Agent Client Hints, where the browser provides them. */
  userAgentData?: { platform?: string };
  /** The legacy platform string, such as `MacIntel`, `Win32`, or `Linux x86_64`. */
  platform?: string;
}

/**
 * Which keyboard `source` describes. Pure, so every branch is testable without a
 * browser.
 *
 * @param source - A `navigator`, or a stand-in with the same two fields.
 */
export function chordPlatformOf(source: PlatformSource | undefined): ChordPlatform {
  const named = source?.userAgentData?.platform ?? source?.platform ?? '';
  return /^mac/i.test(named) ? 'mac' : 'other';
}

/**
 * The chord for `key` as the reader's keyboard labels it: `⌘K` on macOS, `Ctrl+K`
 * elsewhere.
 *
 * @param key - The letter, in any case; printed upper-case.
 * @param platform - Defaults to this browser's, read from `navigator`.
 */
export function shortcutLabel(
  key: string,
  platform: ChordPlatform = chordPlatformOf(
    typeof navigator === 'undefined' ? undefined : (navigator as PlatformSource),
  ),
): string {
  const letter = key.toUpperCase();
  return platform === 'mac' ? `⌘${letter}` : `Ctrl+${letter}`;
}
