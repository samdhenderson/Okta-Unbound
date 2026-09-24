/**
 * @module background/guideOnUpdate
 * @description Decides whether an extension update is worth opening the user
 * guide for.
 *
 * The roadmap chapter changes when a feature lands, and features land on minor
 * releases. A patch release fixes something without adding anything to read,
 * so it opens nothing: nobody wants a new tab every time a bug is fixed.
 */

/** The `major.minor` prefix of a semver string, or `null` when it has no such prefix. */
function majorMinor(version: string): string | null {
  const match = /^(\d+)\.(\d+)/.exec(version);
  return match ? `${match[1]}.${match[2]}` : null;
}

/**
 * True when an update from `previousVersion` to `currentVersion` crosses a
 * `major.minor` boundary. A missing or unparseable previous version returns
 * false, because there is no evidence a chapter changed.
 */
export function crossesMinorVersion(
  previousVersion: string | undefined,
  currentVersion: string,
): boolean {
  if (!previousVersion) return false;
  const before = majorMinor(previousVersion);
  const after = majorMinor(currentVersion);
  if (before === null || after === null) return false;
  return before !== after;
}
