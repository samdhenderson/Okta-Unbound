/**
 * Tests for the lifecycle hook's credential hygiene.
 *
 * The detail-rung tests cover the verbs themselves. What needs pinning here is
 * what happens to a one-time password when the selected user changes underneath
 * it — a cross-tab deep link swaps the user without anyone closing the modal, and
 * a temp password shown against the wrong name is a credential handed to the
 * wrong reader.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { OktaUser } from '../../shared/types';

const expirePasswordWithTempPassword = vi.fn();
const suspendUser = vi.fn();
const resetPassword = vi.fn();

vi.mock('./useOktaApi', () => ({
  useOktaApi: () => ({
    suspendUser,
    unsuspendUser: vi.fn(),
    resetPassword,
    setUserPassword: vi.fn(),
    expirePassword: vi.fn(),
    expirePasswordWithTempPassword,
    getUserById: vi.fn(async () => null),
  }),
}));

vi.mock('../../shared/undoManager', () => ({ logPasswordChangeAction: vi.fn() }));

const { useUserLifecycleActions } = await import('./useUserLifecycleActions');

/** A user, fake throughout. */
const user = (id: string): OktaUser =>
  ({
    id,
    status: 'ACTIVE',
    profile: { login: `${id}@example.com`, firstName: 'Ada', lastName: 'Lovelace' },
  }) as OktaUser;

const renderForUser = (selectedUser: OktaUser | null, onResult = vi.fn()) =>
  renderHook(
    ({ selected }: { selected: OktaUser | null }) =>
      useUserLifecycleActions({
        targetTabId: 1,
        selectedUser: selected,
        onResult,
        onUserStatusRefresh: vi.fn(),
      }),
    { initialProps: { selected: selectedUser } },
  );

beforeEach(() => {
  expirePasswordWithTempPassword.mockReset();
  expirePasswordWithTempPassword.mockResolvedValue({
    kind: 'saved-with-temp',
    tempPassword: 'FAKE-TEMP-VALUE',
  });
});

describe('useUserLifecycleActions', () => {
  it('drops a generated temp password when the selected user changes', async () => {
    const { result, rerender } = renderForUser(user('00uFAKE000000000001'));

    act(() => result.current.setPendingLifecycleAction('resetPassword'));
    await act(async () => {
      await result.current.confirmLifecycleAction({ mode: 'temp' });
    });
    expect(result.current.tempPassword).toBe('FAKE-TEMP-VALUE');

    rerender({ selected: user('00uFAKE000000000002') });

    expect(result.current.tempPassword).toBeNull();
  });

  it('disarms a confirm that was armed against a different user', () => {
    const { result, rerender } = renderForUser(user('00uFAKE000000000001'));

    act(() => result.current.setPendingLifecycleAction('suspend'));
    expect(result.current.pendingLifecycleAction).toBe('suspend');

    rerender({ selected: user('00uFAKE000000000002') });

    expect(result.current.pendingLifecycleAction).toBeNull();
  });

  it('keeps both when the same user object is merely re-rendered', async () => {
    const selected = user('00uFAKE000000000001');
    const { result, rerender } = renderForUser(selected);

    act(() => result.current.setPendingLifecycleAction('resetPassword'));
    await act(async () => {
      await result.current.confirmLifecycleAction({ mode: 'temp' });
    });

    // A refreshed status produces a new object for the same id; that is not a
    // different user, and must not drop what is on screen.
    rerender({ selected: { ...selected, status: 'PASSWORD_EXPIRED' } as OktaUser });

    expect(result.current.tempPassword).toBe('FAKE-TEMP-VALUE');
  });

  describe('a failed action never shows Okta\u2019s own text', () => {
    const SENTINEL = 'SENTINEL-errorSummary';

    it('states a rejected suspend by its status', async () => {
      suspendUser.mockResolvedValue({ success: false, status: 403, error: SENTINEL });
      const onResult = vi.fn();
      const { result } = renderForUser(user('00uFAKE000000000001'), onResult);

      act(() => result.current.setPendingLifecycleAction('suspend'));
      await act(async () => {
        await result.current.confirmLifecycleAction();
      });

      expect(onResult).toHaveBeenCalledWith({
        text: 'The operation failed. Your admin role does not allow this.',
        type: 'danger',
      });
    });

    it('states a rejected reset email by its status', async () => {
      resetPassword.mockResolvedValue({ success: false, status: 500, error: SENTINEL });
      const onResult = vi.fn();
      const { result } = renderForUser(user('00uFAKE000000000001'), onResult);

      act(() => result.current.setPendingLifecycleAction('resetPassword'));
      await act(async () => {
        await result.current.confirmLifecycleAction({ mode: 'email-reset' });
      });

      const text = (onResult.mock.calls[0]?.[0] as { text: string }).text;
      expect(text).toBe('The operation failed. Okta returned a server error (500).');
      expect(text).not.toContain(SENTINEL);
    });

    it('does not surface a thrown message', async () => {
      suspendUser.mockRejectedValue(new Error(SENTINEL));
      const onResult = vi.fn();
      const { result } = renderForUser(user('00uFAKE000000000001'), onResult);

      act(() => result.current.setPendingLifecycleAction('suspend'));
      await act(async () => {
        await result.current.confirmLifecycleAction();
      });

      const text = (onResult.mock.calls[0]?.[0] as { text: string }).text;
      expect(text).toBe('The operation failed. No reason was reported.');
      expect(text).not.toContain(SENTINEL);
    });
  });
});
