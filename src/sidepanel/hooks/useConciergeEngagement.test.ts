/**
 * Tests for the concierge cards' engagement: any act on a page hides them, and
 * arriving on another page shows them again.
 */
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useConciergeEngagement } from './useConciergeEngagement';

const setup = () =>
  renderHook(({ pageKey, acts }) => useConciergeEngagement(pageKey, acts), {
    initialProps: { pageKey: 'group:00gFAKE0000000000001' as string | null, acts: 0 },
  });

describe('useConciergeEngagement', () => {
  it('shows the cards on arrival', () => {
    expect(setup().result.current.shown).toBe(true);
  });

  it('hides them once the Ask card sees an act', () => {
    const hook = setup();
    hook.rerender({ pageKey: 'group:00gFAKE0000000000001', acts: 1 });
    expect(hook.result.current.shown).toBe(false);
  });

  it('hides them on an act the Ask card does not see', () => {
    const hook = setup();
    act(() => hook.result.current.engage());
    expect(hook.result.current.shown).toBe(false);
  });

  it('keeps them hidden on the same page, whatever happens next', () => {
    const hook = setup();
    hook.rerender({ pageKey: 'group:00gFAKE0000000000001', acts: 1 });
    hook.rerender({ pageKey: 'group:00gFAKE0000000000001', acts: 4 });
    expect(hook.result.current.shown).toBe(false);
  });

  it('shows them again on another page, until the reader acts there', () => {
    const hook = setup();
    act(() => hook.result.current.engage());
    hook.rerender({ pageKey: 'user:00uFAKE0000000000001', acts: 3 });
    expect(hook.result.current.shown).toBe(true);
    hook.rerender({ pageKey: 'user:00uFAKE0000000000001', acts: 4 });
    expect(hook.result.current.shown).toBe(false);
  });
});
