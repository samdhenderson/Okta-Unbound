/**
 * @module sidepanel/export/descriptors/appGroups.test
 * @description Unit tests for the App Groups export descriptor — a pure
 * declarative object, so these assertions cover its shape: the search-to-select
 * endpoint builder, the group deep-link config, and lenient schema acceptance.
 */

import { describe, it, expect } from 'vitest';
import { buildExportEndpoint } from '../endpoint';
import appGroupsDescriptor, { appGroupSchema } from './appGroups';

describe('appGroupsDescriptor', () => {
  it('builds the app-scoped groups endpoint from the chosen app id', () => {
    expect(appGroupsDescriptor.context.kind).toBe('search-to-select');
    if (appGroupsDescriptor.context.kind !== 'search-to-select') return;
    expect(appGroupsDescriptor.context.endpoint('0oaFAKE1')).toBe('/api/v1/apps/0oaFAKE1/groups');
  });

  it('deep-links each row as a group', () => {
    expect(appGroupsDescriptor.linkify?.idColumnId).toBe('id');
    expect(appGroupsDescriptor.linkify?.target({ id: '00gFAKE1' })).toEqual({
      type: 'group',
      id: '00gFAKE1',
    });
  });

  it('accepts a minimal app-group row', () => {
    expect(appGroupSchema.parse({ id: '00gFAKE1', priority: 1 })).toMatchObject({
      id: '00gFAKE1',
      priority: 1,
    });
  });
});

/**
 * An id is untrusted input (D-167): one holding `/` must stay a single encoded
 * segment, or it addresses a different endpoint than the export names.
 */
describe('hostile ids reach the request as one encoded segment (D-167)', () => {
  it('encodes the chosen app id', () => {
    expect(buildExportEndpoint(appGroupsDescriptor, { contextId: 'x/lifecycle/deactivate' })).toBe(
      '/api/v1/apps/x%2Flifecycle%2Fdeactivate/groups?limit=200',
    );
  });
});
