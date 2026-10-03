/**
 * @module hooks/useDetectedUser.test
 * @description Pins the request path {@link useDetectedUser}'s `loadUserById`
 * sends. The id arrives from a deep link — untrusted input (D-167) — so one
 * holding `/` must reach the scheduler as a single encoded segment rather than
 * addressing a different endpoint than the read names.
 *
 * Mocked at the `useOktaApi` facade (`docs/testing.md`; MSW is not used here).
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useDetectedUser } from './useDetectedUser';

const makeApiRequest = vi.hoisted(() => vi.fn());

vi.mock('./useOktaApi', () => ({
  useOktaApi: () => ({ makeApiRequest }),
}));

describe('useDetectedUser', () => {
  it('sends a hostile user id as one encoded path segment (D-167)', async () => {
    makeApiRequest.mockResolvedValue({ success: true, data: { id: 'x/lifecycle/deactivate' } });
    const { result } = renderHook(() =>
      useDetectedUser({
        targetTabId: 1,
        loadMemberships: vi.fn().mockResolvedValue(undefined),
        onSelectUser: vi.fn(),
        onError: vi.fn(),
        onLoadingChange: vi.fn(),
        onResetSearch: vi.fn(),
      }),
    );

    await result.current.loadUserById('x/lifecycle/deactivate');

    expect(makeApiRequest.mock.calls.map(([endpoint]) => endpoint)).toEqual([
      '/api/v1/users/x%2Flifecycle%2Fdeactivate',
    ]);
  });
});
