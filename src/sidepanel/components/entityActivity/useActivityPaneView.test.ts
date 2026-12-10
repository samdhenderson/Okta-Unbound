/**
 * Hook tests for the pane's view of a read: an open event the filters hide closes its sheet,
 * a kind pressed on the histogram narrows in memory without a read, and *Show N more*
 * announces what it drew.
 */
import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useActivityPaneView } from './useActivityPaneView';
import { readyState, USER_ITEMS } from './entityActivity.fixtures';

/** The hook over the user fixture; no org, so nothing is read from storage. */
function render(onCategoryChange = vi.fn()) {
  const list = { current: document.createElement('div') };
  const hook = renderHook(() =>
    useActivityPaneView({
      state: readyState(USER_ITEMS),
      viewpoint: 'user',
      hideActor: false,
      surface: 'user-about',
      oktaOrigin: null,
      isActive: true,
      onCategoryChange,
      onReadMore: vi.fn(),
      histogram: true,
      list,
    }),
  );
  return { ...hook, onCategoryChange };
}

const landedId = USER_ITEMS.find((item) => item.outcomeClass === 'landed')?.id ?? '';

describe('useActivityPaneView: the open event and the filters', () => {
  it('closes the sheet when a filter hides the event it shows', () => {
    const { result } = render();
    expect(landedId).not.toBe('');
    act(() => result.current.open.show(landedId));
    expect(result.current.openItem?.id).toBe(landedId);
    act(() => result.current.filters.only('outcome', 'refused', 'include'));
    expect(result.current.filtered.some((item) => item.id === landedId)).toBe(false);
    expect(result.current.openItem).toBeNull();
    expect(result.current.open.openId).toBeNull();
  });

  it('keeps the sheet while the event stays in the list', () => {
    const { result } = render();
    act(() => result.current.open.show(landedId));
    act(() => result.current.filters.only('outcome', 'landed', 'include'));
    expect(result.current.open.openId).toBe(landedId);
  });

  it('leaves an event opened from the histogram, outside the list, open', () => {
    const { result } = render();
    act(() => result.current.filters.only('outcome', 'refused', 'include'));
    act(() => result.current.open.show(landedId));
    expect(result.current.open.openId).toBe(landedId);
  });
});

describe('useActivityPaneView: a kind pressed on the histogram', () => {
  it('narrows in memory, starts no read, and puts the kind on its pill', () => {
    const { result, onCategoryChange } = render();
    const kind = USER_ITEMS[0].kind;
    const all = result.current.filtered.length;
    act(() => result.current.onKind(kind));
    expect(onCategoryChange).not.toHaveBeenCalled();
    expect(result.current.filtered.length).toBeLessThan(all);
    expect(result.current.filtered.every((item) => item.kind === kind)).toBe(true);
    expect(result.current.histogramKinds.include).toContain(kind);
    // The histogram is still fed every kind, so the other pills stay.
    expect(new Set(result.current.histogramItems.map((item) => item.kind)).size).toBeGreaterThan(1);
  });

  it('is pressed again to widen, and cleared by Clear', () => {
    const { result } = render();
    const kind = USER_ITEMS[0].kind;
    const all = result.current.filtered.length;
    act(() => result.current.onKind(kind));
    act(() => result.current.onKind(kind));
    expect(result.current.filtered).toHaveLength(all);
    act(() => result.current.onKind(kind));
    act(() => result.current.clear());
    expect(result.current.filtered).toHaveLength(all);
    expect(result.current.histogramKinds.include).toEqual([]);
  });
});
