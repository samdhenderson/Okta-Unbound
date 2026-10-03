/**
 * Tests for a scoped picker's choices: an app's groups listed whole and by
 * name, a user's values limited to attributes the org can search and values a
 * search can carry, nothing read while the scoped slot is closed, and a read
 * that failed reported as failed rather than as an empty list.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { resetEntityCache } from '../cache/entityCache';
import type { AttributeList } from '../ask/attributes';
import type { AskApi } from '../ask/engines/types';
import type { RequestResult } from '../../shared/scheduler/types';
import { useAskScope } from './useAskScope';

const ORIGIN = 'https://example.okta.com';
const APP = { kind: 'app' as const, id: '0oaFAKE0000000000001', name: 'Salesforce' };
const USER = { kind: 'user' as const, id: '00uFAKE0000000000001', name: 'Joe Park' };

const groupRow = (id: string, name: string) => ({
  id,
  priority: 0,
  _embedded: { group: { id, type: 'OKTA_GROUP', profile: { name } } },
});
const USER_BODY = {
  id: USER.id,
  status: 'ACTIVE',
  profile: {
    login: 'joe@example.com',
    email: 'joe@example.com',
    firstName: 'Joe',
    lastName: 'Park',
    department: 'Engineering',
    costCenter: 'CC\u0007',
  },
};
const ATTRIBUTES: AttributeList = {
  status: 'ready',
  attributes: [
    { key: 'costCenter', label: 'Cost center' },
    { key: 'department', label: 'Department' },
    { key: 'title', label: 'Title' },
  ],
};

const apiAnswering = (answer: (endpoint: string) => RequestResult) => {
  const makeApiRequest = vi.fn(async (endpoint: string) => answer(endpoint));
  return { api: { makeApiRequest } as unknown as AskApi, makeApiRequest };
};
const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

beforeEach(() => resetEntityCache());

describe('useAskScope', () => {
  it('offers nothing narrower without a scope', () => {
    const { api } = apiAnswering(() => ({ success: true, status: 200, data: [] }));
    const { result } = renderHook(() =>
      useAskScope({ api, oktaOrigin: ORIGIN, scope: null, attributes: ATTRIBUTES, enabled: true }),
    );
    expect(result.current).toEqual({ kind: 'none' });
  });

  it('lists every group an app is assigned to, by name', async () => {
    const { api } = apiAnswering(() => ({
      success: true,
      status: 200,
      data: [
        groupRow('00gFAKE0000000000002', 'Sales'),
        groupRow('00gFAKE0000000000001', 'Engineering'),
      ],
    }));
    const scope = { kind: 'groups-granting-app' as const, app: APP };
    const { result } = renderHook(() =>
      useAskScope({ api, oktaOrigin: ORIGIN, scope, attributes: ATTRIBUTES, enabled: true }),
    );
    await waitFor(() =>
      expect(result.current).toMatchObject({
        kind: 'granting-groups',
        groups: { status: 'ready', items: [{ name: 'Engineering' }, { name: 'Sales' }] },
      }),
    );
  });

  it('reports an unread app as failed, not as an app with no groups', async () => {
    const { api } = apiAnswering(() => ({ success: false, status: 500 }));
    const scope = { kind: 'groups-granting-app' as const, app: APP };
    const { result } = renderHook(() =>
      useAskScope({ api, oktaOrigin: ORIGIN, scope, attributes: ATTRIBUTES, enabled: true }),
    );
    await waitFor(() => expect(result.current).toMatchObject({ groups: { status: 'failed' } }));
  });

  it('offers the user’s own values for searchable attributes only', async () => {
    const { api } = apiAnswering(() => ({ success: true, status: 200, data: USER_BODY }));
    const scope = { kind: 'predicate-from-user' as const, user: USER };
    const { result } = renderHook(() =>
      useAskScope({ api, oktaOrigin: ORIGIN, scope, attributes: ATTRIBUTES, enabled: true }),
    );
    // costCenter holds a control character no search may carry; title is not on the profile.
    await waitFor(() =>
      expect(result.current).toMatchObject({
        kind: 'held-values',
        values: {
          status: 'ready',
          items: [{ key: 'department', label: 'Department', value: 'Engineering' }],
        },
      }),
    );
  });

  it('reads nothing while the scoped slot is closed', async () => {
    const { api, makeApiRequest } = apiAnswering(() => ({
      success: true,
      status: 200,
      data: USER_BODY,
    }));
    const scope = { kind: 'predicate-from-user' as const, user: USER };
    renderHook(() =>
      useAskScope({ api, oktaOrigin: ORIGIN, scope, attributes: ATTRIBUTES, enabled: false }),
    );
    const app = { kind: 'groups-granting-app' as const, app: APP };
    renderHook(() =>
      useAskScope({ api, oktaOrigin: ORIGIN, scope: app, attributes: ATTRIBUTES, enabled: false }),
    );
    await flush();
    expect(makeApiRequest).not.toHaveBeenCalled();
  });
});
