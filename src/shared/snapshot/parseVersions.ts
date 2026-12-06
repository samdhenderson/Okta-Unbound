/**
 * @module shared/snapshot/parseVersions
 * @description The `parseVersion` each collection's walk currently ships, as plain constants.
 * Import a number from here to say "this snapshot was written by the current walk" without
 * importing the sync engine.
 *
 * @remarks
 * - They live apart from the specs in `shared/snapshot/snapshotSync` so a surface such as the
 *   demo org's seed or the stories' seeds does not pull the sync engine into the panel bundle.
 *   The specs read these constants, so the two cannot drift.
 * - Bump a value here when the walk's request or its stored shape changes. The lock test in
 *   `parseVersion.test.ts` fails a wire change that forgets to.
 * - `shared/snapshot/parseVersion` holds how a stored version is read and compared.
 */
import type { SnapshotCollection } from './types';

/**
 * The current parse version of each collection's walk.
 *
 * `groups` is 2: the walk stopped asking for `expand=app`. Rows written before
 * parse versioning record none at all, so those orgs take one upgrade walk too.
 */
export const PARSE_VERSIONS: Readonly<Record<SnapshotCollection, number>> = {
  groups: 2,
  rules: 1,
  apps: 1,
  appGroups: 1,
};
