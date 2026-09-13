/**
 * @module shared/snapshot/parseVersion.test
 * @description Tests for the snapshot's parse version and its lock fixture.
 *
 * Two jobs: that "no version" has exactly one meaning (not knowable, resolved
 * by one upgrade walk), and that `SPEC_FINGERPRINTS` fails when the wire
 * changes without `parseVersion`.
 */
import { describe, it, expect } from 'vitest';
import {
  fingerprintSpec,
  isParseVersionStale,
  readParseVersion,
  type SpecFingerprint,
  type VersionedSpec,
} from './parseVersion';
import { emptySyncMeta } from './syncMeta';
import type { SnapshotCollection, SyncMeta } from './types';
import { APP_GROUPS_SPEC, APPS_SPEC, GROUPS_SPEC, RULES_SPEC } from './snapshotSync';

const ORIGIN = 'https://example.okta.com';

/** A meta record with `parseVersion` set to whatever a test needs to try. */
function metaWith(parseVersion: unknown): SyncMeta {
  return { ...emptySyncMeta(ORIGIN, 'groups'), parseVersion } as SyncMeta;
}

/** A minimal spec at a given version. */
function specAt(parseVersion: number): VersionedSpec {
  return { collection: 'groups', parseVersion, firstUrl: '/api/v1/groups?limit=200' };
}

describe('readParseVersion', () => {
  it('reads a version a completed walk recorded', () => {
    expect(readParseVersion(metaWith(3))).toBe(3);
  });

  it('reads an absent field as "not knowable" rather than as version zero', () => {
    // Version 0 cannot be asserted retroactively, so the honest answer is
    // `null` — one upgrade walk per collection, once.
    const legacy = emptySyncMeta(ORIGIN, 'groups');
    expect('parseVersion' in legacy).toBe(false);
    expect(readParseVersion(legacy)).toBeNull();
  });

  it('reads an explicit null the same way as an absent field', () => {
    expect(readParseVersion(metaWith(null))).toBeNull();
  });

  it.each([
    ['a non-integer', 1.5],
    ['a negative number', -1],
    ['a string', '2'],
    ['a boolean', true],
  ])('treats %s on disk as no version at all', (_label, value) => {
    // IndexedDB is plaintext and locally modifiable, so a stored value is
    // validated rather than trusted; unreadable and never-written share one
    // remedy.
    expect(readParseVersion(metaWith(value))).toBeNull();
  });
});

describe('isParseVersionStale', () => {
  it('is not stale when the stored version matches the spec', () => {
    expect(isParseVersionStale(specAt(2), metaWith(2))).toBe(false);
  });

  it('is stale when the stored version is behind the spec', () => {
    expect(isParseVersionStale(specAt(2), metaWith(1))).toBe(true);
  });

  it('is stale when the stored version is ahead — a downgrade re-walks too', () => {
    // `parseVersion` is reversible on purpose (unlike `DB_VERSION`), so a build
    // that renumbers downward must still re-walk.
    expect(isParseVersionStale(specAt(1), metaWith(2))).toBe(true);
  });

  it('is stale for a never-synced org', () => {
    expect(isParseVersionStale(specAt(1), emptySyncMeta(ORIGIN, 'groups'))).toBe(true);
  });
});

describe('fingerprintSpec', () => {
  it('sorts preserveParams, so reordering them is not a false alarm', () => {
    const a = fingerprintSpec({ ...specAt(1), preserveParams: ['expand', 'search'] });
    const b = fingerprintSpec({ ...specAt(1), preserveParams: ['search', 'expand'] });
    expect(a.preserveParams).toEqual(['expand', 'search']);
    expect(a).toEqual(b);
  });

  it('moves when the first URL gains an expand', () => {
    const before = fingerprintSpec(specAt(1));
    const after = fingerprintSpec({
      ...specAt(1),
      firstUrl: '/api/v1/groups?limit=200&expand=app',
    });
    expect(after.firstUrl).not.toBe(before.firstUrl);
  });

  it('moves when identify changes, which is a change to the storage key', () => {
    const before = fingerprintSpec({ ...specAt(1), identify: () => null });
    const after = fingerprintSpec({ ...specAt(1), identify: () => ({ id: 'x' }) });
    expect(before.identifyHash).not.toBe(after.identifyHash);
    expect(before.identifyHash).toHaveLength(8);
  });

  it('records no identify hash and no shard provider for a plain listing', () => {
    expect(fingerprintSpec(specAt(1))).toMatchObject({
      identifyHash: null,
      shardProvider: null,
    });
  });

  it('names the shard provider, so swapping which apps are walked is visible', () => {
    async function pushEnabled() {
      return [];
    }
    expect(fingerprintSpec({ ...specAt(1), shards: pushEnabled }).shardProvider).toBe(
      'pushEnabled',
    );
  });
});

/**
 * The lock. One entry per shipped collection, recording the declared version
 * beside everything the spec contributes to the wire and to the write.
 *
 * **If a case below fails, do not re-record the value on reflex.** Ask first
 * whether the request or the write-time transform changed; if so, bump that
 * spec's `parseVersion` in the same commit. Re-recording is correct only for a
 * read-side change or a pure reformat of `identify`.
 */
const SPEC_FINGERPRINTS: Record<SnapshotCollection, SpecFingerprint> = {
  groups: {
    parseVersion: 1,
    firstUrl: '/api/v1/groups?limit=200&expand=stats&expand=app',
    preserveParams: ['expand'],
    shardProvider: null,
    identifyHash: null,
  },
  rules: {
    parseVersion: 1,
    firstUrl: '/api/v1/groups/rules?limit=200',
    preserveParams: [],
    shardProvider: null,
    identifyHash: null,
  },
  apps: {
    parseVersion: 1,
    firstUrl: '/api/v1/apps?limit=200',
    preserveParams: [],
    shardProvider: null,
    identifyHash: null,
  },
  appGroups: {
    parseVersion: 1,
    firstUrl: '/api/v1/apps/{appId}/groups?limit=200',
    preserveParams: [],
    shardProvider: 'pushEnabledAppShards',
    identifyHash: '41449c7c',
  },
};

describe('the shipped specs are locked to their versions', () => {
  it.each([
    ['groups', GROUPS_SPEC],
    ['rules', RULES_SPEC],
    ['apps', APPS_SPEC],
    ['appGroups', APP_GROUPS_SPEC],
  ] as const)('%s matches its recorded fingerprint', (name, spec) => {
    expect(fingerprintSpec(spec)).toEqual(SPEC_FINGERPRINTS[name]);
  });

  it('gives every collection a fingerprint entry', () => {
    // A new collection added without a lock entry is exactly the omission this
    // fixture exists to catch.
    expect(Object.keys(SPEC_FINGERPRINTS).sort()).toEqual(
      ['appGroups', 'apps', 'groups', 'rules'].sort(),
    );
  });
});
