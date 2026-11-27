import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useGroupCopy } from './useGroupCopy';
import type { OktaGroup, OktaUser } from '../../shared/types';

const addUserToGroup = vi.fn();
vi.mock('./useOktaApi', () => ({ useOktaApi: () => ({ addUserToGroup }) }));

const user = (id: string): OktaUser =>
  ({
    id,
    status: 'ACTIVE',
    profile: {
      login: `${id}@example.com`,
      firstName: 'Ada',
      lastName: 'L',
      email: `${id}@example.com`,
    },
  }) as unknown as OktaUser;
const group = { id: '00gFAKE1', profile: { name: 'Engineering' } } as unknown as OktaGroup;

describe('useGroupCopy', () => {
  it('states a refused add by its status, never by Okta’s text', async () => {
    addUserToGroup.mockResolvedValue({
      success: false,
      status: 403,
      error: 'errorSummary: You do not have permission to perform the requested action',
    });
    const { result } = renderHook(() =>
      useGroupCopy({
        targetTabId: 1,
        contextUser: user('00uFAKE1'),
        comparedUser: user('00uFAKE2'),
        onContextGroupsChanged: vi.fn(),
        onComparedGroupsChanged: vi.fn(),
      }),
    );

    await act(async () => {
      await result.current.addToCompared(group);
    });

    expect(result.current.addError).toBe(
      'Okta did not confirm adding them to Engineering. Your admin role does not allow this.',
    );
    expect(result.current.addError).not.toContain('errorSummary');
  });
});
