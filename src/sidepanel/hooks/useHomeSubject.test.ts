/**
 * Tests for Home's subject: the Okta tab's entity is offered and nothing is
 * read; pulling a group in reads its member count once, only while Home is on
 * screen; the subject is released by Stop using, by losing the Okta tab and by
 * a change of org; and a tab that moves on is reported, not followed.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { resetEntityCache } from '../cache/entityCache';
import type { EntityFactsApi } from '../entityFacts/entityFacts';
import type { TabEntity } from './useHoleCandidates';
import { useHomeSubject, type UseHomeSubjectOptions } from './useHomeSubject';

const ORIGIN = 'https://example.okta.com';
const ADA: TabEntity = { kind: 'user', id: '00uFAKE0000000000001', label: 'Ada Lovelace' };
const ENG: TabEntity = { kind: 'group', id: '00gFAKE0000000000001', label: 'Engineering' };
const APP: TabEntity = { kind: 'app', id: '0oaFAKE0000000000001', label: 'Salesforce' };
const POLICY: TabEntity = { kind: 'policy', id: 'rstFAKE0000000000001', label: 'Default' };

const GROUP_BODY = {
  id: ENG.id,
  type: 'OKTA_GROUP',
  profile: { name: 'Engineering' },
  _embedded: { stats: { usersCount: 1284 } },
};

let makeApiRequest = vi.fn();
const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

beforeEach(() => {
  resetEntityCache();
  makeApiRequest = vi.fn(async () => ({ success: true, status: 200, data: GROUP_BODY }));
});

function render(initial: Partial<UseHomeSubjectOptions>) {
  const base: UseHomeSubjectOptions = {
    api: { makeApiRequest } as unknown as EntityFactsApi,
    oktaOrigin: ORIGIN,
    targetTabId: 1,
    tabEntity: ADA,
    isActive: true,
  };
  return renderHook(
    (props: Partial<UseHomeSubjectOptions>) => useHomeSubject({ ...base, ...props }),
    {
      initialProps: initial,
    },
  );
}

describe('useHomeSubject', () => {
  it('offers the Okta tab’s user and reads nothing, before and after Use here', async () => {
    const { result } = render({});
    expect(result.current.offer).toEqual({ kind: 'user', id: ADA.id, name: 'Ada Lovelace' });
    expect(result.current.subject).toBeNull();
    expect(result.current.offerIsFree).toBe(true);
    act(() => result.current.use());
    expect(result.current.subject).toEqual({ kind: 'user', id: ADA.id, name: 'Ada Lovelace' });
    expect(result.current.offer).toBeNull();
    await flush();
    expect(makeApiRequest).not.toHaveBeenCalled();
  });

  it('reads nothing for a group until it is used, then reads its count once', async () => {
    const { result } = render({ tabEntity: ENG });
    await flush();
    expect(makeApiRequest).not.toHaveBeenCalled();
    expect(result.current.offerIsFree).toBe(false);

    act(() => result.current.use());
    await waitFor(() => expect(result.current.facts.memberCount).toBe(1284));
    expect(result.current.facts.groupType).toBe('OKTA_GROUP');
    expect(makeApiRequest).toHaveBeenCalledTimes(1);
    expect(makeApiRequest.mock.calls[0][0]).toBe(`/api/v1/groups/${ENG.id}?expand=stats`);
  });

  it('holds the read while Home is off screen', async () => {
    const { result, rerender } = render({ tabEntity: ENG, isActive: false });
    act(() => result.current.use());
    await flush();
    expect(makeApiRequest).not.toHaveBeenCalled();
    expect(result.current.facts.memberCount).toBeNull();
    rerender({ tabEntity: ENG, isActive: true });
    await waitFor(() => expect(makeApiRequest).toHaveBeenCalledTimes(1));
  });

  it('withholds the count when the read fails, rather than showing zero', async () => {
    makeApiRequest = vi.fn(async () => ({ success: false, status: 500 }));
    const { result } = render({ tabEntity: ENG });
    act(() => result.current.use());
    await waitFor(() => expect(makeApiRequest).toHaveBeenCalled());
    await flush();
    expect(result.current.facts.memberCount).toBeNull();
    expect(result.current.subject?.name).toBe('Engineering');
  });

  it('offers nothing on an app page or a policy page, or with no Okta tab', () => {
    expect(render({ tabEntity: APP }).result.current.offer).toBeNull();
    expect(render({ tabEntity: POLICY }).result.current.offer).toBeNull();
    expect(render({ targetTabId: null }).result.current.offer).toBeNull();
  });

  it('reports a tab that moved on, and switches only on Use instead', () => {
    const { result, rerender } = render({});
    act(() => result.current.use());
    rerender({ tabEntity: ENG });
    expect(result.current.moved).toBe(true);
    expect(result.current.subject?.id).toBe(ADA.id);
    expect(result.current.offer?.id).toBe(ENG.id);
    act(() => result.current.use());
    expect(result.current.subject?.id).toBe(ENG.id);
    expect(result.current.moved).toBe(false);
  });

  it('keeps the subject when the tab leaves the entity for a page with none', () => {
    const { result, rerender } = render({});
    act(() => result.current.use());
    rerender({ tabEntity: null });
    expect(result.current.subject?.id).toBe(ADA.id);
    expect(result.current.moved).toBe(false);
  });

  it('releases on Stop using', () => {
    const { result } = render({});
    act(() => result.current.use());
    act(() => result.current.stop());
    expect(result.current.subject).toBeNull();
    expect(result.current.offer?.id).toBe(ADA.id);
  });

  it('releases when the Okta tab goes away, and does not come back with it', () => {
    const { result, rerender } = render({});
    act(() => result.current.use());
    rerender({ targetTabId: null });
    expect(result.current.subject).toBeNull();
    rerender({ targetTabId: 1, tabEntity: ENG });
    expect(result.current.subject).toBeNull();
  });

  it('releases when the org changes', () => {
    const { result, rerender } = render({});
    act(() => result.current.use());
    rerender({ oktaOrigin: 'https://other.okta.com' });
    expect(result.current.subject).toBeNull();
    rerender({ oktaOrigin: ORIGIN });
    expect(result.current.subject).toBeNull();
  });
});
