/**
 * Unit tests for the three password writes.
 *
 * Driven through a fully-mocked `CoreApi` (`docs/testing.md`; MSW is not used
 * here). Three things carry the weight and the rest is ordinary:
 *
 * - `'failed'` (Okta answered and refused) must stay distinct from `'unknown'`
 *   (the call threw, so the write may have applied).
 * - A temporary password must survive `oktaUserSchema`, which strips credential
 *   material — the value is lifted off the raw body before validation.
 * - The typed password must not appear in any returned value or error string.
 *   Every fixture below is an obvious fake.
 */
import { describe, it, expect, vi } from 'vitest';
import { createPasswordOperations } from './passwordOperations';
import type { CoreApi } from './core';
import { makeFakeCore } from '@/test/factories/coreApi';

/** A value no org would accept, so a leak into an assertion is unmistakable. */
const FAKE_PASSWORD = 'not-a-real-password-FAKE';

/** Build a fake CoreApi whose transport is fully mocked. */
const makeCore = (overrides: Partial<CoreApi> = {}): CoreApi =>
  makeFakeCore({
    makeApiRequest: vi.fn().mockResolvedValue({ success: true, data: {} }),
    ...overrides,
  });

/** A user payload that satisfies `oktaUserSchema`. */
const validUser = (overrides: Record<string, unknown> = {}) => ({
  id: '00uFAKE1',
  status: 'ACTIVE',
  profile: {
    login: 'jane@example.com',
    email: 'jane@example.com',
    firstName: 'Jane',
    lastName: 'Doe',
  },
  ...overrides,
});

describe('setUserPassword', () => {
  it('posts the credential body to the user endpoint', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue({ success: true, data: validUser() });
    const { setUserPassword } = createPasswordOperations(makeCore({ makeApiRequest }));

    const result = await setUserPassword('00uFAKE1', FAKE_PASSWORD);

    expect(makeApiRequest).toHaveBeenCalledWith('/api/v1/users/00uFAKE1', {
      method: 'POST',
      body: { credentials: { password: { value: FAKE_PASSWORD } } },
      reason: 'Set user password',
    });
    expect(result).toEqual({ kind: 'saved', user: expect.objectContaining({ id: '00uFAKE1' }) });
  });

  it('refuses an empty value without issuing a request', async () => {
    const makeApiRequest = vi.fn();
    const { setUserPassword } = createPasswordOperations(makeCore({ makeApiRequest }));

    await expect(setUserPassword('00uFAKE1', '')).rejects.toThrow(/empty password/i);
    expect(makeApiRequest).not.toHaveBeenCalled();
  });

  it("passes Okta's own rejection message through, because it names the policy rule", async () => {
    const makeApiRequest = vi.fn().mockResolvedValue({
      success: false,
      error: 'Password requirements were not met. Password must contain a number.',
    });
    const { setUserPassword } = createPasswordOperations(makeCore({ makeApiRequest }));

    const result = await setUserPassword('00uFAKE1', FAKE_PASSWORD);

    expect(result).toEqual({
      kind: 'failed',
      error: 'Password requirements were not met. Password must contain a number.',
    });
  });

  it("reports 'unknown' when the call throws, because the write may have applied", async () => {
    const makeApiRequest = vi.fn().mockRejectedValue(new Error('port closed'));
    const { setUserPassword } = createPasswordOperations(makeCore({ makeApiRequest }));

    const result = await setUserPassword('00uFAKE1', FAKE_PASSWORD);

    expect(result.kind).toBe('unknown');
  });

  it("reports 'unknown' when Okta accepts but returns an unreadable user", async () => {
    // The transport said yes, so claiming 'failed' would tell an admin the
    // account is unchanged when it very likely is not.
    const makeApiRequest = vi
      .fn()
      .mockResolvedValue({ success: true, data: { nothing: 'useful' } });
    const { setUserPassword } = createPasswordOperations(makeCore({ makeApiRequest }));

    const result = await setUserPassword('00uFAKE1', FAKE_PASSWORD);

    expect(result.kind).toBe('unknown');
  });

  it('never carries the password back in the result', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue({ success: true, data: validUser() });
    const { setUserPassword } = createPasswordOperations(makeCore({ makeApiRequest }));

    const result = await setUserPassword('00uFAKE1', FAKE_PASSWORD);

    expect(JSON.stringify(result)).not.toContain(FAKE_PASSWORD);
  });

  it('never carries the password back on the failure arm either', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue({ success: false, error: 'rejected' });
    const { setUserPassword } = createPasswordOperations(makeCore({ makeApiRequest }));

    const result = await setUserPassword('00uFAKE1', FAKE_PASSWORD);

    expect(JSON.stringify(result)).not.toContain(FAKE_PASSWORD);
  });
});

describe('expirePassword', () => {
  it('posts to the expire_password lifecycle endpoint with no body', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue({ success: true, data: validUser() });
    const { expirePassword } = createPasswordOperations(makeCore({ makeApiRequest }));

    const result = await expirePassword('00uFAKE1');

    expect(makeApiRequest).toHaveBeenCalledWith(
      '/api/v1/users/00uFAKE1/lifecycle/expire_password',
      { method: 'POST', reason: 'Expire user password' },
    );
    expect(result.kind).toBe('saved');
  });

  it('never reports a temporary password', async () => {
    // This endpoint returns none; a caller branching on 'saved-with-temp' must
    // not be reachable from here even if a body happened to carry the key.
    const makeApiRequest = vi
      .fn()
      .mockResolvedValue({ success: true, data: validUser({ tempPassword: 'ignored-FAKE' }) });
    const { expirePassword } = createPasswordOperations(makeCore({ makeApiRequest }));

    const result = await expirePassword('00uFAKE1');

    expect(result.kind).toBe('saved');
    expect(JSON.stringify(result)).not.toContain('ignored-FAKE');
  });
});

describe('expirePasswordWithTempPassword', () => {
  it('returns the temporary password Okta generated', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue({
      success: true,
      data: validUser({ status: 'PASSWORD_EXPIRED', tempPassword: 'TempFAKE123' }),
    });
    const { expirePasswordWithTempPassword } = createPasswordOperations(
      makeCore({ makeApiRequest }),
    );

    const result = await expirePasswordWithTempPassword('00uFAKE1');

    expect(makeApiRequest).toHaveBeenCalledWith(
      '/api/v1/users/00uFAKE1/lifecycle/expire_password_with_temp_password',
      { method: 'POST', reason: 'Expire password with temporary password' },
    );
    expect(result).toEqual({
      kind: 'saved-with-temp',
      user: expect.objectContaining({ status: 'PASSWORD_EXPIRED' }),
      tempPassword: 'TempFAKE123',
    });
  });

  it('lifts the value off the raw body, which the schema would have stripped', async () => {
    // `oktaUserSchema` is deliberately not `.passthrough()` on credential
    // material, so reading `tempPassword` after validation would always find
    // nothing. This test fails if that ordering is ever reversed.
    const makeApiRequest = vi.fn().mockResolvedValue({
      success: true,
      data: validUser({ tempPassword: 'TempFAKE123', credentials: { password: {} } }),
    });
    const { expirePasswordWithTempPassword } = createPasswordOperations(
      makeCore({ makeApiRequest }),
    );

    const result = await expirePasswordWithTempPassword('00uFAKE1');

    expect(result.kind).toBe('saved-with-temp');
    // The validated user that comes back carries no credential material.
    if (result.kind === 'saved-with-temp') {
      expect(JSON.stringify(result.user)).not.toContain('TempFAKE123');
    }
  });

  it("reports 'unknown' when Okta accepts but names no temporary password", async () => {
    // There is nothing to read out to the person waiting for it, so "done" would
    // send an admin to a value that does not exist.
    const makeApiRequest = vi.fn().mockResolvedValue({ success: true, data: validUser() });
    const { expirePasswordWithTempPassword } = createPasswordOperations(
      makeCore({ makeApiRequest }),
    );

    const result = await expirePasswordWithTempPassword('00uFAKE1');

    expect(result.kind).toBe('unknown');
  });

  it("reports 'unknown' when the temporary password is not a string", async () => {
    const makeApiRequest = vi
      .fn()
      .mockResolvedValue({ success: true, data: validUser({ tempPassword: 12345 }) });
    const { expirePasswordWithTempPassword } = createPasswordOperations(
      makeCore({ makeApiRequest }),
    );

    const result = await expirePasswordWithTempPassword('00uFAKE1');

    expect(result.kind).toBe('unknown');
  });
});

/**
 * An id is untrusted input (D-167): one holding `/` must stay a single encoded
 * segment, or it addresses a different endpoint than the operation names.
 */
describe('hostile ids reach the transport as one encoded segment (D-167)', () => {
  it('encodes the user id on all three password writes', async () => {
    const hostile = 'x/lifecycle/deactivate';
    const core = makeCore();
    const ops = createPasswordOperations(core);

    await ops.setUserPassword(hostile, FAKE_PASSWORD);
    await ops.expirePassword(hostile);
    await ops.expirePasswordWithTempPassword(hostile);

    const makeApiRequest = vi.mocked(core.makeApiRequest);
    expect(makeApiRequest.mock.calls.map(([endpoint]) => endpoint)).toEqual([
      '/api/v1/users/x%2Flifecycle%2Fdeactivate',
      '/api/v1/users/x%2Flifecycle%2Fdeactivate/lifecycle/expire_password',
      '/api/v1/users/x%2Flifecycle%2Fdeactivate/lifecycle/expire_password_with_temp_password',
    ]);
  });
});
