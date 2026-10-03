/**
 * Tests for the attribute read behind Find's picker: nothing is read until a
 * predicate slot opens, and a failed read is reported as failed, never as an
 * org with no attributes.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { resetEntityCache } from '../cache/entityCache';
import type { AskApi } from '../ask/engines/types';
import type { OktaUserProfileSchema } from '../../shared/schemas/okta';
import { useAskAttributes } from './useAskAttributes';

const SCHEMA: OktaUserProfileSchema = {
  definitions: { custom: { properties: { department: { title: 'Department', type: 'string' } } } },
};

const apiWith = (schema: OktaUserProfileSchema | null) =>
  ({ getUserProfileSchema: vi.fn(async () => schema) }) as unknown as AskApi & {
    getUserProfileSchema: ReturnType<typeof vi.fn>;
  };

beforeEach(() => resetEntityCache());

describe('useAskAttributes', () => {
  it('reads nothing until enabled, then lists the org’s attributes', async () => {
    const api = apiWith(SCHEMA);
    const { result, rerender } = renderHook(
      ({ enabled }) => useAskAttributes(api, 'https://example.okta.com', enabled),
      { initialProps: { enabled: false } },
    );
    // Let any read that was wrongly started reach the transport before asserting.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(result.current.list).toEqual({ status: 'loading' });
    expect(api.getUserProfileSchema).not.toHaveBeenCalled();

    rerender({ enabled: true });
    await waitFor(() =>
      expect(result.current.list).toEqual({
        status: 'ready',
        attributes: [{ key: 'department', label: 'Department' }],
      }),
    );
  });

  it('reports a schema that did not arrive as failed', async () => {
    const api = apiWith(null);
    const { result } = renderHook(() => useAskAttributes(api, 'https://example.okta.com', true));
    await waitFor(() => expect(result.current.list).toEqual({ status: 'failed' }));
  });

  it('reads the schema again on retry, after a failed read', async () => {
    const api = apiWith(null);
    const { result } = renderHook(() => useAskAttributes(api, 'https://example.okta.com', true));
    await waitFor(() => expect(result.current.list).toEqual({ status: 'failed' }));

    api.getUserProfileSchema.mockResolvedValue(SCHEMA);
    act(() => result.current.retry());
    expect(result.current.list).toEqual({ status: 'loading' });
    await waitFor(() =>
      expect(result.current.list).toEqual({
        status: 'ready',
        attributes: [{ key: 'department', label: 'Department' }],
      }),
    );
    expect(api.getUserProfileSchema).toHaveBeenCalledTimes(2);
  });
});
