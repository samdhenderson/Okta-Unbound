/**
 * Tests for what the concierge says: a group's count joins the line only once
 * read, the line is unsettled until then, every card carries only the page,
 * an unready card says what is left to choose, and Pin is omitted once pinned.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { resetEntityCache } from '../cache/entityCache';
import type { EntityFactsApi } from '../entityFacts/entityFacts';
import { useConcierge, type UseConciergeOptions } from './useConcierge';

const ORIGIN = 'https://example.okta.com';
const GROUP = { kind: 'group' as const, id: '00gFAKE0000000000001', name: 'Engineering' };
const USER = { kind: 'user' as const, id: '00uFAKE0000000000001', name: 'Joe Park' };

const groupApi = () => {
  const makeApiRequest = vi.fn(async () => ({
    success: true,
    status: 200,
    data: {
      id: GROUP.id,
      profile: { name: 'Engineering' },
      _embedded: { stats: { usersCount: 1284 } },
    },
  }));
  return { api: { makeApiRequest } as unknown as EntityFactsApi, makeApiRequest };
};

const options = (extra: Partial<UseConciergeOptions>): UseConciergeOptions => ({
  api: groupApi().api,
  oktaOrigin: ORIGIN,
  page: GROUP,
  connected: true,
  isActive: true,
  isPinned: () => false,
  ...extra,
});

beforeEach(() => resetEntityCache());

describe('useConcierge', () => {
  it('names the group, then its member count once read', async () => {
    const { result } = renderHook(() => useConcierge(options({})));
    expect(result.current.settled).toBe(false);
    expect(result.current.line).toBe('You’re on Engineering. What would you like to know?');
    await waitFor(() => expect(result.current.settled).toBe(true));
    expect(result.current.line).toBe(
      'You’re on Engineering, a group of 1,284 members. What would you like to know?',
    );
  });

  it('reads nothing for a page that is not a group, and is settled at once', () => {
    const { api, makeApiRequest } = groupApi();
    const { result } = renderHook(() => useConcierge(options({ api, page: USER })));
    expect(result.current.settled).toBe(true);
    expect(makeApiRequest).not.toHaveBeenCalled();
  });

  it('offers cards that carry only the page, saying what is left to choose', () => {
    const { result } = renderHook(() => useConcierge(options({ page: USER })));
    const texts = result.current.cards.map(({ text, how }) => [text, how]);
    expect(texts).toEqual([
      ['Can Joe Park reach …?', 'You choose the app.'],
      ['Compare Joe Park with …', 'You choose the other user.'],
      ['Find users who share Joe Park’s…', 'You pick the attribute; the value is Joe Park’s own.'],
    ]);
  });

  it('omits Pin once the page is pinned', () => {
    const unpinned = renderHook(() => useConcierge(options({})));
    expect(unpinned.result.current.cards.map((c) => c.text)).toContain('Pin Engineering');
    const pinned = renderHook(() => useConcierge(options({ isPinned: () => true })));
    expect(pinned.result.current.cards.map((c) => c.text)).not.toContain('Pin Engineering');
  });

  it('states what Pin spends in the cost model’s own words', () => {
    const { result } = renderHook(() => useConcierge(options({})));
    const pin = result.current.cards.find((c) => c.card.kind === 'pin');
    expect(pin?.how).toBe('Keeps it on Home until you unpin it. Takes no requests.');
  });

  it('offers no card without a connected tab, and says how to get one', () => {
    const { result } = renderHook(() => useConcierge(options({ connected: false })));
    expect(result.current.cards).toEqual([]);
    expect(result.current.line).toMatch(/^Open a user, a group or an app/);
  });
});
