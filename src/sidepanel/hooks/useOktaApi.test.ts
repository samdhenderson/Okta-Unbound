import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useOktaApi } from './useOktaApi';
import type { OktaUser, MessageResponse } from '../../shared/types';
import type { DeprovisionedMeasure, DeprovisionedRemoval } from './useOktaApi/groupCleanup';

// Mock chrome APIs
const mockRuntimeSendMessage = vi.fn();
const mockTabsSendMessage = vi.fn();
globalThis.chrome = {
  runtime: {
    // Plan-ledger control messages are answered inline rather than from the
    // scripted queue below: they ride the same channel but are not requests, and
    // letting them consume a `mockResolvedValueOnce` would desynchronise every
    // scripted sequence in this file.
    sendMessage: (message: { action?: string }) =>
      message?.action === 'updateOperationPlan'
        ? Promise.resolve({ success: true })
        : mockRuntimeSendMessage(message),
  },
  tabs: {
    sendMessage: mockTabsSendMessage,
  },
} as any;

// Mock undo manager
vi.mock('../../shared/undoManager', () => ({
  logAction: vi.fn(),
  logBulkRemoveAction: vi.fn(),
  logFailedMembershipRun: vi.fn(),
  logBulkAddAction: vi.fn(),
  newRunId: vi.fn(() => 'run_fake'),
}));

describe('useOktaApi', () => {
  const targetTabId = 123;
  const mockOnResult = vi.fn();
  const mockOnProgress = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Regression: every function the hook returns must keep its identity across
  // renders, or an effect listing one in its deps re-runs forever.
  describe('referential stability', () => {
    it('keeps every returned operation identity-stable across re-renders', () => {
      const stableOnResult = vi.fn();
      const stableOnProgress = vi.fn();

      const { result, rerender } = renderHook(() =>
        useOktaApi({ targetTabId, onResult: stableOnResult, onProgress: stableOnProgress }),
      );

      const first = result.current;
      rerender();
      rerender();
      const second = result.current;

      // The exact function UsersTab's debounced group-search effect depends on.
      expect(second.searchGroups).toBe(first.searchGroups);

      // ...and the rest of the surface, so the trap cannot reappear elsewhere.
      const operations = Object.keys(first).filter(
        (key) => typeof first[key as keyof typeof first] === 'function',
      ) as Array<keyof typeof first>;
      const unstable = operations.filter((key) => second[key] !== first[key]);
      expect(unstable).toEqual([]);

      // The whole object too, so `const api = useOktaApi(...)` is dep-array safe.
      expect(second).toBe(first);
    });

    it('rebuilds operations when targetTabId changes', () => {
      const { result, rerender } = renderHook(
        ({ tabId }) => useOktaApi({ targetTabId: tabId, onResult: mockOnResult }),
        { initialProps: { tabId: 123 } },
      );

      const before = result.current.searchGroups;
      rerender({ tabId: 456 });

      expect(result.current.searchGroups).not.toBe(before);
    });
  });

  describe('sendMessage', () => {
    it('should send message to target tab', async () => {
      const mockResponse: MessageResponse = {
        success: true,
        data: { test: 'data' },
      };
      mockRuntimeSendMessage.mockResolvedValue(mockResponse);

      const { result } = renderHook(() =>
        useOktaApi({ targetTabId, onResult: mockOnResult, onProgress: mockOnProgress }),
      );

      const response = await act(async () => {
        return result.current.makeApiRequest('/api/v1/test', { reason: 'Test request' });
      });

      expect(mockRuntimeSendMessage).toHaveBeenCalledWith({
        action: 'scheduleApiRequest',
        endpoint: '/api/v1/test',
        method: 'GET',
        body: undefined,
        tabId: targetTabId,
        priority: 'normal',
        reason: 'Test request',
      });
      expect(response).toEqual(mockResponse);
    });

    it('should throw error when no target tab ID', async () => {
      const { result } = renderHook(() =>
        useOktaApi({ targetTabId: null, onResult: mockOnResult, onProgress: mockOnProgress }),
      );

      await expect(async () => {
        await result.current.makeApiRequest('/api/v1/test', { reason: 'Test request' });
      }).rejects.toThrow('No target tab ID - not connected to Okta page');
    });
  });

  describe('getAllGroupMembers - Pagination', () => {
    it('should fetch all pages with exactly 200 members', async () => {
      const page1Users: OktaUser[] = Array.from({ length: 200 }, (_, i) => ({
        id: `user${i + 1}`,
        status: 'ACTIVE',
        profile: {
          login: `user${i + 1}@example.com`,
          email: `user${i + 1}@example.com`,
          firstName: `First${i + 1}`,
          lastName: `Last${i + 1}`,
        },
      }));

      mockRuntimeSendMessage.mockResolvedValueOnce({
        success: true,
        data: page1Users,
        headers: {
          link: '<https://example.okta.com/api/v1/groups/group1/users?limit=200&after=cursor1>; rel="next"',
        },
      });

      mockRuntimeSendMessage.mockResolvedValueOnce({
        success: true,
        data: [],
        headers: {},
      });

      const { result } = renderHook(() =>
        useOktaApi({ targetTabId, onResult: mockOnResult, onProgress: mockOnProgress }),
      );

      const members = await act(async () => {
        return result.current.getAllGroupMembers('group1');
      });

      expect(members).toHaveLength(200);
      expect(mockRuntimeSendMessage).toHaveBeenCalledTimes(2);
      expect(mockOnResult).toHaveBeenCalledWith({ message: 'Fetching page 1...', type: 'info' });
      expect(mockOnResult).toHaveBeenCalledWith({ message: 'Fetching page 2...', type: 'info' });
    });

    it('should fetch all pages with 201 members (2 pages)', async () => {
      const page1Users: OktaUser[] = Array.from({ length: 200 }, (_, i) => ({
        id: `user${i + 1}`,
        status: 'ACTIVE',
        profile: {
          login: `user${i + 1}@example.com`,
          email: `user${i + 1}@example.com`,
          firstName: `First${i + 1}`,
          lastName: `Last${i + 1}`,
        },
      }));

      const page2Users: OktaUser[] = [
        {
          id: 'user201',
          status: 'ACTIVE',
          profile: {
            login: 'user201@example.com',
            email: 'user201@example.com',
            firstName: 'First201',
            lastName: 'Last201',
          },
        },
      ];

      mockRuntimeSendMessage
        .mockResolvedValueOnce({
          success: true,
          data: page1Users,
          headers: {
            link: '<https://example.okta.com/api/v1/groups/group1/users?limit=200&after=cursor1>; rel="next"',
          },
        })
        .mockResolvedValueOnce({
          success: true,
          data: page2Users,
          headers: {},
        });

      const { result } = renderHook(() =>
        useOktaApi({ targetTabId, onResult: mockOnResult, onProgress: mockOnProgress }),
      );

      const members = await act(async () => {
        return result.current.getAllGroupMembers('group1');
      });

      expect(members).toHaveLength(201);
      expect(mockRuntimeSendMessage).toHaveBeenCalledTimes(2);
      expect(mockOnResult).toHaveBeenCalledWith({
        message: 'Page 1: Loaded 200 members (Total: 200)',
        type: 'info',
      });
      expect(mockOnResult).toHaveBeenCalledWith({
        message: 'Page 2: Loaded 1 members (Total: 201)',
        type: 'info',
      });
    });

    it('should fetch all pages with 1000+ members (6 pages)', async () => {
      const createMockUsers = (start: number, count: number): OktaUser[] =>
        Array.from({ length: count }, (_, i) => ({
          id: `user${start + i + 1}`,
          status: 'ACTIVE',
          profile: {
            login: `user${start + i + 1}@example.com`,
            email: `user${start + i + 1}@example.com`,
            firstName: `First${start + i + 1}`,
            lastName: `Last${start + i + 1}`,
          },
        }));

      // Mock 6 pages: 5 pages of 200 + 1 page of 50 = 1050 total
      for (let i = 0; i < 5; i++) {
        mockRuntimeSendMessage.mockResolvedValueOnce({
          success: true,
          data: createMockUsers(i * 200, 200),
          headers: {
            link: `<https://example.okta.com/api/v1/groups/group1/users?limit=200&after=cursor${i + 1}>; rel="next"`,
          },
        });
      }

      mockRuntimeSendMessage.mockResolvedValueOnce({
        success: true,
        data: createMockUsers(1000, 50),
        headers: {},
      });

      const { result } = renderHook(() =>
        useOktaApi({ targetTabId, onResult: mockOnResult, onProgress: mockOnProgress }),
      );

      const members = await act(async () => {
        return result.current.getAllGroupMembers('group1');
      });

      expect(members).toHaveLength(1050);
      expect(mockRuntimeSendMessage).toHaveBeenCalledTimes(6);
    });

    it('should handle cursor-based pagination with various page sizes', async () => {
      const page1 = Array.from({ length: 100 }, (_, i) => ({
        id: `user${i + 1}`,
        status: 'ACTIVE',
        profile: {
          login: `user${i + 1}@example.com`,
          email: `user${i + 1}@example.com`,
          firstName: `First${i + 1}`,
          lastName: `Last${i + 1}`,
        },
      }));

      const page2 = Array.from({ length: 100 }, (_, i) => ({
        id: `user${i + 101}`,
        status: 'ACTIVE',
        profile: {
          login: `user${i + 101}@example.com`,
          email: `user${i + 101}@example.com`,
          firstName: `First${i + 101}`,
          lastName: `Last${i + 101}`,
        },
      }));

      mockRuntimeSendMessage
        .mockResolvedValueOnce({
          success: true,
          data: page1,
          headers: {
            link: '<https://example.okta.com/api/v1/groups/group1/users?limit=100&after=abc123>; rel="next"',
          },
        })
        .mockResolvedValueOnce({
          success: true,
          data: page2,
          headers: {},
        });

      const { result } = renderHook(() =>
        useOktaApi({ targetTabId, onResult: mockOnResult, onProgress: mockOnProgress }),
      );

      const members = await act(async () => {
        return result.current.getAllGroupMembers('group1');
      });

      expect(members).toHaveLength(200);
      expect(mockRuntimeSendMessage).toHaveBeenCalledWith({
        action: 'scheduleApiRequest',
        endpoint: '/api/v1/groups/group1/users?limit=200&expand=group-rules',
        method: 'GET',
        body: undefined,
        tabId: targetTabId,
        priority: 'normal',
        reason: 'Load all group members',
        // The walk declares a plan, so every page carries its id. Matched by
        // shape, not value — the id is a fresh UUID per operation.
        planId: expect.any(String),
      });
    });

    it('should throw error on failed pagination request', async () => {
      mockRuntimeSendMessage.mockResolvedValueOnce({
        success: false,
        error: 'Network error',
      });

      const { result } = renderHook(() =>
        useOktaApi({ targetTabId, onResult: mockOnResult, onProgress: mockOnProgress }),
      );

      await expect(async () => {
        await result.current.getAllGroupMembers('group1');
      }).rejects.toThrow('Network error');
    });

    it('should handle Link header without next rel', async () => {
      const users: OktaUser[] = [
        {
          id: 'user1',
          status: 'ACTIVE',
          profile: {
            login: 'user1@example.com',
            email: 'user1@example.com',
            firstName: 'First1',
            lastName: 'Last1',
          },
        },
      ];

      mockRuntimeSendMessage.mockResolvedValueOnce({
        success: true,
        data: users,
        headers: {
          link: '<https://example.okta.com/api/v1/groups/group1/users?limit=200>; rel="self"',
        },
      });

      const { result } = renderHook(() =>
        useOktaApi({ targetTabId, onResult: mockOnResult, onProgress: mockOnProgress }),
      );

      const members = await act(async () => {
        return result.current.getAllGroupMembers('group1');
      });

      expect(members).toHaveLength(1);
      expect(mockRuntimeSendMessage).toHaveBeenCalledTimes(1);
    });
  });

  describe('scanGroupMfa', () => {
    it('fetches factors per user with low priority and summarizes results', async () => {
      // alice: sms (enrolled, 1 factor); bob: no factors
      mockRuntimeSendMessage
        .mockResolvedValueOnce({
          success: true,
          data: [{ id: 'f1', factorType: 'sms', provider: 'OKTA', status: 'ACTIVE' }],
        })
        .mockResolvedValueOnce({ success: true, data: [] });

      const { result } = renderHook(() =>
        useOktaApi({ targetTabId, onResult: mockOnResult, onProgress: mockOnProgress }),
      );

      const map = await act(async () => {
        return result.current.scanGroupMfa(['alice', 'bob']);
      });

      expect(mockRuntimeSendMessage).toHaveBeenCalledWith({
        action: 'scheduleApiRequest',
        endpoint: '/api/v1/users/alice/factors',
        method: 'GET',
        body: undefined,
        tabId: targetTabId,
        priority: 'low',
        reason: 'MFA scan',
        // The scan declares a plan (one /factors call per member), so every
        // request carries its id. Matched by shape — the id is a fresh UUID.
        planId: expect.any(String),
      });
      expect(map.get('alice')).toMatchObject({
        enrolled: true,
        factorCount: 1,
        factorLabels: ['SMS'],
      });
      expect(map.get('bob')).toMatchObject({ enrolled: false, factorCount: 0, factorLabels: [] });
    });

    it('tolerates failed factor requests (summarizes as no factors)', async () => {
      mockRuntimeSendMessage
        .mockResolvedValueOnce({ success: false, error: 'boom' })
        .mockResolvedValueOnce({
          success: true,
          data: [{ id: 'f1', factorType: 'push', provider: 'OKTA', status: 'ACTIVE' }],
        });

      const { result } = renderHook(() =>
        useOktaApi({ targetTabId, onResult: mockOnResult, onProgress: mockOnProgress }),
      );

      // Progress now flows through the shared operation runner (ProgressContext),
      // not a per-call callback; here we just assert the scan tolerates failures.
      const map = await act(async () => {
        return result.current.scanGroupMfa(['x', 'y']);
      });

      expect(map.get('x')).toMatchObject({ enrolled: false, factorCount: 0 });
      expect(map.get('y')).toMatchObject({ enrolled: true, factorLabels: ['Okta Verify Push'] });
    });
  });

  // Retargeted from `removeDeprovisioned` to the two halves that replaced it on
  // the shared write flow — `measureDeprovisioned` (read) and
  // `removeDeprovisionedMembers` (write). Each old case is kept; its
  // `onResult` chatter assertions become assertions on the typed results the
  // operation now returns, since the run dialog reads those instead.
  describe('deprovisioned-member removal', () => {
    const admin = {
      success: true,
      data: { email: 'admin@example.com', id: 'admin1', profile: { email: 'admin@example.com' } },
    };
    const okGroup = {
      success: true,
      data: { type: 'OKTA_GROUP', profile: { name: 'Test Group' } },
    };
    const deprovisioned = (id: string): OktaUser => ({
      id,
      status: 'DEPROVISIONED',
      profile: {
        login: `${id}@example.com`,
        email: `${id}@example.com`,
        firstName: 'User',
        lastName: id,
      },
    });

    it('should remove all deprovisioned users', async () => {
      const active: OktaUser = { ...deprovisioned('user2'), status: 'ACTIVE' };
      mockRuntimeSendMessage.mockResolvedValueOnce(admin);
      mockRuntimeSendMessage.mockResolvedValueOnce(okGroup);
      mockRuntimeSendMessage.mockResolvedValueOnce({
        success: true,
        data: [deprovisioned('user1'), active],
        headers: {},
      });
      mockRuntimeSendMessage.mockResolvedValueOnce({ success: true });

      const { result } = renderHook(() =>
        useOktaApi({ targetTabId, onResult: mockOnResult, onProgress: mockOnProgress }),
      );

      const out: { removal?: DeprovisionedRemoval } = {};
      await act(async () => {
        const measured = await result.current.measureDeprovisioned('group1');
        if (measured.kind !== 'measured') throw new Error('expected a measured group');
        // Was "Found 1 deprovisioned users".
        expect(measured.users.map((user) => user.id)).toEqual(['user1']);
        out.removal = await result.current.removeDeprovisionedMembers(
          'group1',
          measured.groupName,
          measured.users,
          measured.actor,
        );
      });

      // Was "Removed: …" and "Complete: 1 removed, 0 failed".
      expect(out.removal?.results.map((item) => item.status)).toEqual(['fulfilled']);
    });

    it('should stop on 403 error', async () => {
      mockRuntimeSendMessage.mockResolvedValueOnce(admin);
      mockRuntimeSendMessage.mockResolvedValueOnce(okGroup);
      mockRuntimeSendMessage.mockResolvedValueOnce({
        success: true,
        data: [deprovisioned('user1'), deprovisioned('user2')],
        headers: {},
      });
      // Both removes return 403 (a blanket permissions wall). Under the concurrent
      // runner both in-flight removes settle, then stop-on-403 halts any further work.
      mockRuntimeSendMessage
        .mockResolvedValueOnce({ success: false, status: 403, error: 'Forbidden' })
        .mockResolvedValueOnce({ success: false, status: 403, error: 'Forbidden' });

      const { result } = renderHook(() =>
        useOktaApi({ targetTabId, onResult: mockOnResult, onProgress: mockOnProgress }),
      );

      const out: { removal?: DeprovisionedRemoval } = {};
      await act(async () => {
        const measured = await result.current.measureDeprovisioned('group1');
        if (measured.kind !== 'measured') throw new Error('expected a measured group');
        out.removal = await result.current.removeDeprovisionedMembers(
          'group1',
          measured.groupName,
          measured.users,
          measured.actor,
        );
      });

      // Was "403 Forbidden: …", "Stopping after first 403 error" and
      // "Complete: 0 removed, 2 failed".
      expect(out.removal?.stoppedByError).toBe(true);
      expect(out.removal?.results.every((item) => item.status === 'rejected')).toBe(true);
    });

    it('should not allow modification of APP_GROUP', async () => {
      mockRuntimeSendMessage.mockResolvedValueOnce(admin);
      mockRuntimeSendMessage.mockResolvedValueOnce({
        success: true,
        data: { type: 'APP_GROUP', profile: { name: 'App Group' } },
      });

      const { result } = renderHook(() =>
        useOktaApi({ targetTabId, onResult: mockOnResult, onProgress: mockOnProgress }),
      );

      const out: { measured?: DeprovisionedMeasure } = {};
      await act(async () => {
        out.measured = await result.current.measureDeprovisioned('group1');
      });

      // Was "ERROR: Cannot modify APP_GROUP". Refused before the roster is read.
      expect(out.measured).toEqual({ kind: 'app-group', groupName: 'App Group' });
      expect(mockRuntimeSendMessage).toHaveBeenCalledTimes(2);
    });

    it('should handle rate limiting with 100ms delays', async () => {
      vi.useFakeTimers();

      mockRuntimeSendMessage.mockResolvedValueOnce(admin);
      mockRuntimeSendMessage.mockResolvedValueOnce(okGroup);
      mockRuntimeSendMessage.mockResolvedValueOnce({
        success: true,
        data: [deprovisioned('user1'), deprovisioned('user2'), deprovisioned('user3')],
        headers: {},
      });
      mockRuntimeSendMessage.mockResolvedValue({ success: true });

      const { result } = renderHook(() =>
        useOktaApi({ targetTabId, onResult: mockOnResult, onProgress: mockOnProgress }),
      );

      const removePromise = act(async () => {
        const measured = await result.current.measureDeprovisioned('group1');
        if (measured.kind !== 'measured') throw new Error('expected a measured group');
        await result.current.removeDeprovisionedMembers(
          'group1',
          measured.groupName,
          measured.users,
          measured.actor,
        );
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
        await vi.advanceTimersByTimeAsync(100);
        await vi.advanceTimersByTimeAsync(100);
      });

      await removePromise;

      vi.useRealTimers();

      expect(mockRuntimeSendMessage).toHaveBeenCalledTimes(6); // getCurrentUser + group + members + 3 removes
    });
  });

  describe('Error Handling', () => {
    it('should handle network failures gracefully', async () => {
      mockRuntimeSendMessage.mockRejectedValueOnce(new Error('Network error'));

      const { result } = renderHook(() =>
        useOktaApi({ targetTabId, onResult: mockOnResult, onProgress: mockOnProgress }),
      );

      await expect(async () => {
        await result.current.makeApiRequest('/api/v1/test', { reason: 'Test request' });
      }).rejects.toThrow('Network error');
    });

    it('should handle 404 errors', async () => {
      mockRuntimeSendMessage.mockResolvedValueOnce({
        success: false,
        status: 404,
        error: 'Not found',
      });

      const { result } = renderHook(() =>
        useOktaApi({ targetTabId, onResult: mockOnResult, onProgress: mockOnProgress }),
      );

      const response = await act(async () => {
        return result.current.makeApiRequest('/api/v1/nonexistent', { reason: 'Test request' });
      });

      expect(response.success).toBe(false);
      expect(response.status).toBe(404);
    });

    it('should handle 500 errors', async () => {
      mockRuntimeSendMessage.mockResolvedValueOnce({
        success: false,
        status: 500,
        error: 'Internal server error',
      });

      const { result } = renderHook(() =>
        useOktaApi({ targetTabId, onResult: mockOnResult, onProgress: mockOnProgress }),
      );

      const response = await act(async () => {
        return result.current.makeApiRequest('/api/v1/test', { reason: 'Test request' });
      });

      expect(response.success).toBe(false);
      expect(response.status).toBe(500);
    });
  });
});
