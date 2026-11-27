/**
 * `useAddToGroup` — a failed add reports a typed sentence, never Okta's own text.
 *
 * Mocked at the `useOktaApi` facade; only the failure copy is pinned here.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { OktaUser } from '../../shared/types';

const api = vi.hoisted(() => ({
  addUserToGroup: vi.fn(),
  searchGroups: vi.fn(async () => []),
}));

vi.mock('./useOktaApi', () => ({
  useOktaApi: () => api,
}));

import { useAddToGroup } from './useAddToGroup';

const SENTINEL = 'SENTINEL-errorSummary';

const user: OktaUser = {
  id: '00uFAKE1',
  status: 'ACTIVE',
  profile: {
    login: 'ada@example.com',
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
  },
};

/** Mount, choose a group, and confirm the add. */
async function addAndConfirm() {
  const onResult = vi.fn();
  const hook = renderHook(() =>
    useAddToGroup({ targetTabId: 1, selectedUser: user, onResult, onAdded: vi.fn() }),
  );
  act(() => {
    hook.result.current.selectGroup({
      id: '00gFAKE1',
      name: 'Fake Engineering',
      description: '',
      type: 'OKTA_GROUP',
    });
  });
  await act(async () => {
    await hook.result.current.confirmAddToGroup();
  });
  return onResult;
}

beforeEach(() => {
  api.addUserToGroup.mockReset();
});

describe('useAddToGroup failure copy', () => {
  it('states a rejected add by its status', async () => {
    api.addUserToGroup.mockResolvedValue({ success: false, status: 403, error: SENTINEL });

    const onResult = await addAndConfirm();

    expect(onResult).toHaveBeenCalledWith({
      text: 'The user was not added to the group. Your admin role does not allow this.',
      type: 'danger',
    });
  });

  it('does not surface a thrown message', async () => {
    api.addUserToGroup.mockRejectedValue(new Error(SENTINEL));

    const onResult = await addAndConfirm();

    const text = (onResult.mock.calls[0]?.[0] as { text: string }).text;
    expect(text).toBe('The user was not added to the group. No reason was reported.');
    expect(text).not.toContain(SENTINEL);
  });
});
