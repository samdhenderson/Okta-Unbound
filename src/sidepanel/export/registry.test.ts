/**
 * @module sidepanel/export/registry.test
 * @description Unit tests for the descriptor registry assembly.
 *
 * Pins that `buildRegistry` keys descriptors by their `id`, includes the
 * reference `users` descriptor, and that `listDescriptors` returns them sorted by
 * `displayName`. Descriptors auto-register via `import.meta.glob`, so this guards
 * the shape the entity hub and engine rely on.
 *
 * It also pins the invariant that a descriptor resolves its rows exactly one
 * way: naming both an endpoint and a snapshot source — or neither — is ambiguous
 * where the tab branches, so it is refused here rather than at download time.
 */
import { describe, it, expect, vi } from 'vitest';
import { buildRegistry, groupDescriptors, hubSectionOf, listDescriptors } from './registry';
import type { ExportApiDeps } from './types.deps';
import type { SelectionBasket, SelectionKind } from '@/sidepanel/selection/selectionStore';

/** Stub the live search deps; the users descriptor never invokes them. */
const deps: ExportApiDeps = { searchGroups: vi.fn() };

/** A basket holding one ticked entity of the given kind. */
function basketOf(kind: SelectionKind): SelectionBasket {
  return { picked: [{ kind, id: `00${kind}FAKE1`, name: 'Ticked', pickedAt: 0 }] };
}

describe('buildRegistry', () => {
  it('includes the users descriptor keyed by its id', () => {
    const registry = buildRegistry(deps);

    expect(registry['users']).toBeDefined();
    expect(registry['users'].id).toBe('users');
    expect(registry['users'].displayName).toBe('Users');
  });

  it('keys every descriptor by its own id', () => {
    const registry = buildRegistry(deps);
    for (const [key, descriptor] of Object.entries(registry)) {
      expect(descriptor.id).toBe(key);
    }
  });
});

describe('row-acquisition invariant', () => {
  it('resolves every descriptor exactly one way', () => {
    for (const descriptor of Object.values(buildRegistry(deps))) {
      const isSnapshot = descriptor.source?.kind === 'snapshot';
      // A snapshot descriptor has no endpoint to walk; an endpoint descriptor
      // reaches its rows through `endpoint`, through a search-to-select context
      // that builds one, or through a from-selection context that builds one
      // per ticked entity.
      const namesAnEndpoint =
        descriptor.endpoint !== undefined ||
        descriptor.context.kind === 'search-to-select' ||
        descriptor.context.kind === 'from-selection';
      expect(isSnapshot).not.toBe(namesAnEndpoint);
    }
  });

  it('leaves every endpoint descriptor with no source at all', () => {
    // Absent `source` means endpoint. If a descriptor silently gains a snapshot
    // source, the invariant above catches it.
    const endpointDescriptors = Object.values(buildRegistry(deps)).filter(
      (descriptor) => descriptor.source?.kind !== 'snapshot',
    );

    expect(endpointDescriptors.length).toBeGreaterThan(0);
    expect(endpointDescriptors.every((descriptor) => descriptor.source === undefined)).toBe(true);
  });

  it('registers the three report descriptors from one module', () => {
    const registry = buildRegistry(deps);

    expect(registry['report-group-cleanup']?.source?.kind).toBe('snapshot');
    expect(registry['report-unmaintained-app-access']?.source?.kind).toBe('snapshot');
    expect(registry['report-dormant-app-access']?.source?.kind).toBe('snapshot');
  });
});

describe('from-selection availability', () => {
  const registry = buildRegistry(deps);

  it('registers the three selection-scoped descriptors', () => {
    expect(registry['users-selected']?.context.kind).toBe('from-selection');
    expect(registry['groups-selected']?.context.kind).toBe('from-selection');
    expect(registry['group-memberships-selected']?.context.kind).toBe('from-selection');
  });

  it('omits every from-selection descriptor when nothing is ticked', () => {
    // Absent, not disabled: an export of nothing is not an export.
    const ids = listDescriptors(registry, { picked: [] }).map((d) => d.id);
    expect(ids).not.toContain('users-selected');
    expect(ids).not.toContain('groups-selected');
    expect(ids).not.toContain('group-memberships-selected');
  });

  it('omits them for a caller that passes no basket at all', () => {
    const ids = listDescriptors(registry).map((d) => d.id);
    expect(ids).not.toContain('users-selected');
  });

  it('lists only the descriptors whose partition is non-empty', () => {
    const userIds = listDescriptors(registry, basketOf('user')).map((d) => d.id);
    expect(userIds).toContain('users-selected');
    // A ticked user is not a group: the group-scoped selection exports stay absent.
    expect(userIds).not.toContain('groups-selected');
    expect(userIds).not.toContain('group-memberships-selected');

    const groupIds = listDescriptors(registry, basketOf('group')).map((d) => d.id);
    expect(groupIds).toContain('groups-selected');
    expect(groupIds).toContain('group-memberships-selected');
    expect(groupIds).not.toContain('users-selected');
  });

  it('never drops a whole-org or search-to-select descriptor for an empty basket', () => {
    const ids = listDescriptors(registry, { picked: [] }).map((d) => d.id);
    expect(ids).toContain('users');
    expect(ids).toContain('groups');
    expect(ids).toContain('group-memberships');
  });
});

describe('listDescriptors', () => {
  it('returns the descriptors sorted by display name', () => {
    const registry = buildRegistry(deps);
    const list = listDescriptors(registry);

    expect(list.length).toBeGreaterThan(0);
    const names = list.map((d) => d.displayName);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });
});

describe('groupDescriptors', () => {
  const registry = buildRegistry(deps);
  const idsIn = (groups: ReturnType<typeof groupDescriptors>, section: string) =>
    groups.find((g) => g.section === section)?.descriptors.map((d) => d.id) ?? [];

  it('sections by structure, with no selection section while the basket is empty', () => {
    const groups = groupDescriptors(listDescriptors(registry));
    expect(groups.map((g) => g.section)).toEqual(['whole-org', 'one-entity', 'report']);
    expect(idsIn(groups, 'whole-org')).toEqual(expect.arrayContaining(['users', 'groups', 'apps']));
    expect(idsIn(groups, 'one-entity')).toEqual(expect.arrayContaining(['group-memberships']));
    expect(idsIn(groups, 'report')).toEqual(
      expect.arrayContaining([
        'report-group-cleanup',
        'report-unmaintained-app-access',
        'report-dormant-app-access',
      ]),
    );
  });

  it('leads with the selection section while the basket feeds one', () => {
    const groups = groupDescriptors(listDescriptors(registry, basketOf('user')));
    expect(groups[0].section).toBe('selection');
    expect(idsIn(groups, 'selection')).toEqual(['users-selected']);
  });

  it('keeps display-name order within a section', () => {
    for (const group of groupDescriptors(listDescriptors(registry))) {
      const names = group.descriptors.map((d) => d.displayName);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    }
  });

  it('decides the section from context and source, never from the name', () => {
    expect(hubSectionOf({ ...registry['users'], displayName: 'Report: Users' })).toBe('whole-org');
    expect(hubSectionOf(registry['report-group-cleanup'])).toBe('report');
    expect(hubSectionOf(registry['group-memberships'])).toBe('one-entity');
    expect(hubSectionOf(registry['users-selected'])).toBe('selection');
  });
});
