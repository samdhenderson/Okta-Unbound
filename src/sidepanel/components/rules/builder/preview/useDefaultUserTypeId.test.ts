/*
 * useDefaultUserTypeId: the org's default user type is read once, cache-first,
 * only while active and connected; exactly one `default: true` type answers, and
 * anything else leaves it null so the custom-type count withholds. Fakes only.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetEntityCache } from '../../../../cache/entityCache';
import type { CoreApi } from '../../../../hooks/useOktaApi/core';
import { defaultUserTypeIdOf, useDefaultUserTypeId } from './useDefaultUserTypeId';

const ORIGIN = 'https://example.okta.com';
const TYPES = [
  { id: 'otyFAKE0000000000001', default: true, name: 'user' },
  { id: 'otyFAKE0000000000002', default: false, name: 'contractor' },
];

const serving = (data: unknown, success = true) =>
  vi.fn(async () => ({ success, data, headers: {} })) as unknown as CoreApi['makeApiRequest'] &
    ReturnType<typeof vi.fn>;

beforeEach(() => resetEntityCache());

describe('defaultUserTypeIdOf', () => {
  it('names the one type flagged default', () => {
    expect(defaultUserTypeIdOf(TYPES)).toBe('otyFAKE0000000000001');
  });

  it('is null for none, several, or a malformed payload', () => {
    expect(defaultUserTypeIdOf([{ id: 'otyFAKE0000000000002', default: false }])).toBeNull();
    expect(defaultUserTypeIdOf(TYPES.map((type) => ({ ...type, default: true })))).toBeNull();
    expect(defaultUserTypeIdOf({ not: 'a list' })).toBeNull();
    expect(defaultUserTypeIdOf([{ default: true }])).toBeNull();
  });
});

describe('useDefaultUserTypeId', () => {
  it('reads GET /api/v1/meta/types/user once and returns the default type id', async () => {
    const request = serving(TYPES);
    const { result, rerender } = renderHook(
      (props: Parameters<typeof useDefaultUserTypeId>[0]) => useDefaultUserTypeId(props),
      { initialProps: { makeApiRequest: request, isActive: true, oktaOrigin: ORIGIN } },
    );
    await waitFor(() => expect(result.current).toBe('otyFAKE0000000000001'));
    rerender({ makeApiRequest: request, isActive: true, oktaOrigin: ORIGIN });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe('/api/v1/meta/types/user');
  });

  it('reads nothing while inactive or with no Okta tab', () => {
    const request = serving(TYPES);
    renderHook(() =>
      useDefaultUserTypeId({ makeApiRequest: request, isActive: false, oktaOrigin: ORIGIN }),
    );
    renderHook(() =>
      useDefaultUserTypeId({ makeApiRequest: null, isActive: true, oktaOrigin: ORIGIN }),
    );
    expect(request).not.toHaveBeenCalled();
  });

  it('stays null when the read fails', async () => {
    const request = serving(undefined, false);
    const { result } = renderHook(() =>
      useDefaultUserTypeId({ makeApiRequest: request, isActive: true, oktaOrigin: ORIGIN }),
    );
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    expect(result.current).toBeNull();
  });
});
