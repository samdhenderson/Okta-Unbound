/**
 * Tests for usePublishedHeight.
 *
 * jsdom implements neither `ResizeObserver` nor layout, so both are stubbed: the observer
 * so the hook can arm at all, and `getBoundingClientRect` so there is a height to publish.
 * What is actually pinned here is the contract the sticky stack depends on — which element
 * receives the variable, and that it is removed again on the way out.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { usePublishedHeight } from './usePublishedHeight';

type Callback = () => void;

let callbacks: Callback[] = [];
const originalResizeObserver = globalThis.ResizeObserver;

/** Element whose measured height is a fixed 48px. */
const makeNode = (height = 48): HTMLElement => {
  const node = document.createElement('div');
  node.getBoundingClientRect = () => ({ height }) as DOMRect;
  return node;
};

beforeEach(() => {
  callbacks = [];
  globalThis.ResizeObserver = class {
    constructor(callback: Callback) {
      callbacks.push(callback);
    }
    observe() {}
    disconnect() {}
    unobserve() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  globalThis.ResizeObserver = originalResizeObserver;
  document.documentElement.style.removeProperty('--rail-h');
  document.body.innerHTML = '';
});

describe('usePublishedHeight', () => {
  it('publishes the measured height on the document root by default', () => {
    const node = makeNode(48);
    document.body.appendChild(node);

    renderHook(() => usePublishedHeight({ current: node }, '--rail-h'));

    expect(document.documentElement.style.getPropertyValue('--rail-h')).toBe('48px');
  });

  it('publishes onto the nearest matching ancestor when a scope is given', () => {
    // Every tab stays mounted, so a per-tab band must not write to a shared root —
    // a hidden panel would overwrite the visible one's offset.
    const scope = document.createElement('div');
    scope.setAttribute('data-header-scope', '');
    const node = makeNode(96);
    scope.appendChild(node);
    document.body.appendChild(scope);

    renderHook(() =>
      usePublishedHeight({ current: node }, '--header-h', { scopeSelector: '[data-header-scope]' }),
    );

    expect(scope.style.getPropertyValue('--header-h')).toBe('96px');
    expect(document.documentElement.style.getPropertyValue('--header-h')).toBe('');
  });

  it('republishes when the observer reports a resize', () => {
    let height = 48;
    const node = document.createElement('div');
    node.getBoundingClientRect = () => ({ height }) as DOMRect;
    document.body.appendChild(node);

    renderHook(() => usePublishedHeight({ current: node }, '--rail-h'));
    expect(document.documentElement.style.getPropertyValue('--rail-h')).toBe('48px');

    height = 72;
    callbacks.forEach((cb) => cb());

    expect(document.documentElement.style.getPropertyValue('--rail-h')).toBe('72px');
  });

  it('removes the variable on unmount so no stale offset is left behind', () => {
    const node = makeNode(48);
    document.body.appendChild(node);

    const { unmount } = renderHook(() => usePublishedHeight({ current: node }, '--rail-h'));
    unmount();

    expect(document.documentElement.style.getPropertyValue('--rail-h')).toBe('');
  });

  it('publishes nothing while disabled', () => {
    const node = makeNode(48);
    document.body.appendChild(node);

    renderHook(() => usePublishedHeight({ current: node }, '--rail-h', { enabled: false }));

    expect(document.documentElement.style.getPropertyValue('--rail-h')).toBe('');
    expect(callbacks).toHaveLength(0);
  });

  it('no-ops when the scope selector matches nothing', () => {
    const node = makeNode(48);
    document.body.appendChild(node);

    renderHook(() =>
      usePublishedHeight({ current: node }, '--header-h', { scopeSelector: '[data-nowhere]' }),
    );

    expect(document.documentElement.style.getPropertyValue('--header-h')).toBe('');
  });

  it('no-ops where ResizeObserver is unavailable rather than throwing', () => {
    // @ts-expect-error — deliberately removing the API the hook guards on.
    delete globalThis.ResizeObserver;
    const node = makeNode(48);
    document.body.appendChild(node);

    expect(() => renderHook(() => usePublishedHeight({ current: node }, '--rail-h'))).not.toThrow();
    expect(document.documentElement.style.getPropertyValue('--rail-h')).toBe('');
  });
});

describe('usePublishedHeight, shared', () => {
  /** A band in a scope whose box can come and go, as a rung is shown and hidden. */
  const makeBand = (height: number) => {
    const state = { height, shown: true };
    const node = document.createElement('div');
    node.getBoundingClientRect = () => ({ height: state.shown ? state.height : 0 }) as DOMRect;
    node.getClientRects = () => (state.shown ? [{}] : []) as unknown as DOMRectList;
    return { node, state };
  };

  const setup = () => {
    const scope = document.createElement('div');
    scope.setAttribute('data-header-scope', '');
    const list = makeBand(120);
    const detail = makeBand(56);
    scope.append(list.node, detail.node);
    document.body.appendChild(scope);
    const publish = (node: HTMLElement) =>
      renderHook(() =>
        usePublishedHeight({ current: node }, '--strip-h', {
          scopeSelector: '[data-header-scope]',
          shared: true,
        }),
      );
    return { scope, list, detail, publish };
  };

  it('lets a hidden band say nothing, so it cannot overwrite the one on screen', () => {
    const { scope, list, detail, publish } = setup();
    list.state.shown = false;
    publish(detail.node);
    publish(list.node);
    callbacks.forEach((cb) => cb());

    expect(scope.style.getPropertyValue('--strip-h')).toBe('56px');
  });

  it('hands the variable over when the rungs swap, in either order', () => {
    const { scope, list, detail, publish } = setup();
    detail.state.shown = false;
    publish(list.node);
    publish(detail.node);
    expect(scope.style.getPropertyValue('--strip-h')).toBe('120px');

    // Push the detail rung: the list's strip loses its box, the detail's gains one.
    list.state.shown = false;
    detail.state.shown = true;
    callbacks.forEach((cb) => cb());
    expect(scope.style.getPropertyValue('--strip-h')).toBe('56px');

    // And back: the observers fire in the same order, the detail's now leaving.
    list.state.shown = true;
    detail.state.shown = false;
    callbacks.forEach((cb) => cb());
    expect(scope.style.getPropertyValue('--strip-h')).toBe('120px');
  });

  it('withdraws the variable when the band on screen leaves for a rung with no strip', () => {
    const { scope, list, detail, publish } = setup();
    list.state.shown = false;
    publish(list.node);
    publish(detail.node);

    detail.state.shown = false;
    callbacks.forEach((cb) => cb());

    expect(scope.style.getPropertyValue('--strip-h')).toBe('');
  });

  it('leaves the variable alone when a band that does not hold it unmounts', () => {
    const { scope, list, detail, publish } = setup();
    list.state.shown = false;
    const hidden = publish(list.node);
    publish(detail.node);

    hidden.unmount();

    expect(scope.style.getPropertyValue('--strip-h')).toBe('56px');
  });
});
