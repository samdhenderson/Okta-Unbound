/**
 * @module sidepanel/export/descriptors/groups.test
 * @description Unit coverage for the Groups (with stats) export descriptor:
 * identity/endpoint/`expand=stats` contract, local stats-aware schema acceptance
 * of an `_embedded.stats` row (and the `memberCount` accessor reading it), and
 * lenient parsing of a row missing `_embedded` (stats accessor → undefined).
 */

import { describe, it, expect } from 'vitest';
import { buildExportEndpoint } from '../endpoint';
import { generateCSV } from '@/shared/utils/csvUtils';
import { groupsDescriptor, groupWithStatsSchema, selectedGroupsDescriptor } from './groups';

describe('groups descriptor', () => {
  it('declares stable identity, endpoint, and expand=stats default query', () => {
    expect(groupsDescriptor.id).toBe('groups');
    expect(groupsDescriptor.endpoint).toBe('/api/v1/groups');
    expect(groupsDescriptor.defaultQuery.expand).toBe('stats');
  });

  it('parses a row with _embedded.stats and memberCount reads usersCount', () => {
    const row = {
      id: '00gFAKE1',
      type: 'OKTA_GROUP',
      profile: { name: 'Sales', description: 'Sales team' },
      _embedded: { stats: { usersCount: 42, appsCount: 3, groupPushMappingsCount: 1 } },
    };
    const parsed = groupWithStatsSchema.parse(row);
    const col = groupsDescriptor.columnCatalog.find((c) => c.id === 'memberCount');
    expect(col).toBeDefined();
    expect(col!.accessor(parsed)).toBe(42);
  });

  it('parses a lenient row missing _embedded (stats accessor → undefined)', () => {
    const row = { id: '00gFAKE2', profile: { name: 'Engineering' } };
    const parsed = groupWithStatsSchema.parse(row);
    const col = groupsDescriptor.columnCatalog.find((c) => c.id === 'memberCount');
    expect(col!.accessor(parsed)).toBeUndefined();
  });

  it('emits lastMembershipUpdated as its own column, distinct from lastUpdated', () => {
    // Two clocks: `lastUpdated` moves on a rename, this one when the roster
    // changes. An access review reads the second.
    const row = {
      id: '00gFAKE3',
      profile: { name: 'AWS Prod - Admin' },
      lastUpdated: '2026-08-01T00:00:00.000Z',
      lastMembershipUpdated: '2023-01-15T00:00:00.000Z',
    };
    const parsed = groupWithStatsSchema.parse(row);

    const membership = groupsDescriptor.columnCatalog.find((c) => c.id === 'lastMembershipUpdated');
    expect(membership).toBeDefined();
    expect(membership!.defaultEnabled).toBe(false);
    expect(membership!.format!(membership!.accessor(parsed), parsed)).toBe('2023-01-15');

    const profile = groupsDescriptor.columnCatalog.find((c) => c.id === 'lastUpdated');
    expect(profile!.format!(profile!.accessor(parsed), parsed)).toBe('2026-08-01');
  });

  it('formats an absent lastMembershipUpdated as N/A rather than dropping the row', () => {
    const parsed = groupWithStatsSchema.parse({ id: '00gFAKE4', profile: { name: 'Legal' } });
    const col = groupsDescriptor.columnCatalog.find((c) => c.id === 'lastMembershipUpdated');
    expect(col!.format!(col!.accessor(parsed), parsed)).toBe('N/A');
  });
});

/*
  Retargeted from groupsListCsv.test: the Groups list's *Export list* now forwards
  its filtered ids to this descriptor (ADR-0024's single export path), so the
  file's cells are this catalog's, projected the way `runExport` projects them
  (a nullish value is an empty cell) and escaped by `generateCSV`.
*/
describe('the Groups list file, through this descriptor', () => {
  const defaults = groupsDescriptor.columnCatalog.filter((c) => c.defaultEnabled);
  const project = (raw: unknown[]) => {
    const rows = raw.map((r) => groupWithStatsSchema.parse(r));
    return generateCSV(
      defaults.map((c) => c.label),
      rows.map((row) =>
        defaults.map((c) => {
          const v = c.accessor(row);
          return v == null ? '' : String(v);
        }),
      ),
    );
  };

  it('leads with the group id and name, and names the member count', () => {
    expect(defaults.map((c) => c.label)).toEqual([
      'Group ID',
      'Type',
      'Group Name',
      'Description',
      'Member Count',
    ]);
  });

  it('writes an unread member count as a blank cell, not 0', () => {
    const csv = project([{ id: '00gFAKE1', type: 'OKTA_GROUP', profile: { name: 'Eng' } }]);
    expect(csv.split('\n')[1]).toBe('00gFAKE1,OKTA_GROUP,Eng,,');
  });

  it('keeps a read zero as 0', () => {
    const csv = project([
      { id: '00gFAKE1', profile: { name: 'Eng' }, _embedded: { stats: { usersCount: 0 } } },
    ]);
    expect(csv.split('\n')[1].endsWith(',0')).toBe(true);
  });

  it.each(['=SUM(A1)', '+cmd|calc', '-2+3', '@SUM(A1)'])(
    'writes a formula-shaped group name %j as text',
    (name) => {
      const csv = project([{ id: '00gFAKE1', profile: { name } }]);
      expect(csv).toContain(`'${name}`);
    },
  );

  it('doubles embedded quotes and keeps commas and newlines inside one field', () => {
    const csv = project([
      { id: '00gFAKE1', profile: { name: 'Sales, EMEA', description: 'the "best"\nteam' } },
    ]);
    expect(csv).toContain('"Sales, EMEA"');
    expect(csv).toContain('"the ""best""\nteam"');
  });

  it('carries the push-mapping count, off by default, from expand=stats', () => {
    const col = groupsDescriptor.columnCatalog.find((c) => c.id === 'pushMappings')!;
    const row = groupWithStatsSchema.parse({
      id: '00gFAKE1',
      profile: { name: 'Eng' },
      _embedded: { stats: { groupPushMappingsCount: 2 } },
    });
    expect(col.defaultEnabled).toBe(false);
    expect(col.accessor(row)).toBe(2);
  });

  it('can be id-scoped: rowId is the group id', () => {
    expect(groupsDescriptor.rowId!(groupWithStatsSchema.parse({ id: '00gFAKE9' }))).toBe(
      '00gFAKE9',
    );
  });
});

describe('selectedGroupsDescriptor', () => {
  it('scopes to the ticked groups and keeps expand=stats on the per-tick read', () => {
    const { context } = selectedGroupsDescriptor;
    if (context.kind !== 'from-selection') throw new Error('expected from-selection context');

    expect(selectedGroupsDescriptor.id).toBe('groups-selected');
    expect(context.kinds).toEqual(['group']);
    expect(context.rows).toBe('entity');
    expect(context.endpoint({ kind: 'group', id: '00gFAKE1' })).toBe('/api/v1/groups/00gFAKE1');
    // Without expand=stats the shared catalog's count columns would read absent.
    expect(context.query).toEqual({ expand: 'stats' });
  });

  it('reuses the whole-org catalog and schema rather than adding its own', () => {
    expect(selectedGroupsDescriptor.columnCatalog).toBe(groupsDescriptor.columnCatalog);
    expect(selectedGroupsDescriptor.schema).toBe(groupWithStatsSchema);
  });
});

/**
 * An id is untrusted input (D-167): one holding `/` must stay a single encoded
 * segment, or it addresses a different endpoint than the export names.
 */
describe('hostile ids reach the request as one encoded segment (D-167)', () => {
  it('encodes the ticked group id', () => {
    expect(
      buildExportEndpoint(selectedGroupsDescriptor, {
        selectionRef: { kind: 'group', id: 'x/lifecycle/deactivate' },
      }),
    ).toBe('/api/v1/groups/x%2Flifecycle%2Fdeactivate?expand=stats');
  });
});
