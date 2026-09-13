/**
 * @module sidepanel/demo/state
 * @description The demo org's mutable half: profile edits applied on top of the
 * frozen seed.
 *
 * {@link module:sidepanel/demo/users}'s `demoUsers` stays a deterministic array
 * built once from a seeded PRNG. Writes accumulate here as a map of per-user
 * profile patches, and a reader asks for the merged view — so the seed stays
 * diffable, reset is a `.clear()`, and with no patches applied the merged view
 * is the seed array itself by identity.
 *
 * {@link revision} is the invalidation signal:
 * {@link module:sidepanel/demo/memberships} re-derives every rule-fed group when
 * a profile changes, and a monotonic counter cannot get out of step the way a
 * boolean dirty flag can when two writes land back to back.
 *
 * Nothing here ships. Rollup follows the manifest entry graph and nothing there
 * reaches this module; it lives under `src` so tsc, eslint and knip still see it.
 */
import type { OktaUser } from '../../shared/types';
import { demoUsers } from './users';

/** The subset of a profile a demo write may change. */
export type DemoProfilePatch = Partial<OktaUser['profile']>;

/** Per-user profile patches, keyed by Okta id. Empty until something writes. */
const patches = new Map<string, DemoProfilePatch>();

/** Bumped on every write. See the module note on invalidation. */
let revision = 0;

/** Memoised merged view, rebuilt only when {@link revision} moves. */
let cachedRevision = -1;
let cachedUsers: OktaUser[] = demoUsers;
let cachedById: ReadonlyMap<string, OktaUser> = new Map(demoUsers.map((u) => [u.id, u]));

function rebuild(): void {
  if (cachedRevision === revision) return;
  cachedUsers =
    patches.size === 0
      ? // By identity, not by copy. A scene that never writes must not pay for
        // this module existing.
        demoUsers
      : demoUsers.map((user) => {
          const patch = patches.get(user.id);
          if (!patch) return user;
          return {
            ...user,
            // The wall clock, not the dataset's frozen anchor: this date is
            // produced by an action the viewer just watched, and freezing it
            // would report a live edit as having happened a month ago.
            lastUpdated: new Date().toISOString(),
            profile: { ...user.profile, ...patch },
          };
        });
  cachedById = new Map(cachedUsers.map((user) => [user.id, user]));
  cachedRevision = revision;
}

/**
 * How many writes have been applied. Consumers memoise against this rather than
 * against the user array, whose identity is stable on the untouched path.
 */
export function demoRevision(): number {
  return revision;
}

/**
 * Apply a profile patch, the way a sparse `POST /api/v1/users/{id}` would.
 *
 * Merged onto any patch already held for that user rather than replacing it, so
 * two successive edits to different attributes both survive.
 *
 * @param userId - Okta id of the user being written.
 * @param patch - The attributes to change. Keys absent from it are untouched.
 */
export function applyProfilePatch(userId: string, patch: DemoProfilePatch): void {
  const existing = patches.get(userId);
  patches.set(userId, existing ? { ...existing, ...patch } : { ...patch });
  revision += 1;
}

/**
 * Drop every write, returning the org to its authored state. Called from a
 * scene's `beforeEach`: a take that inherited the last take's edits would film
 * an org nobody can reproduce.
 */
export function resetDemoWrites(): void {
  if (patches.size === 0) return;
  patches.clear();
  revision += 1;
}

/** The org's people as they stand now: the seed with every write applied. */
export function currentUsers(): readonly OktaUser[] {
  rebuild();
  return cachedUsers;
}

/** One person as they stand now, or `undefined` if this org has no such id. */
export function currentUserById(userId: string): OktaUser | undefined {
  rebuild();
  return cachedById.get(userId);
}
