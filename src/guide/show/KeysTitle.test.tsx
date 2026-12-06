/**
 * The card measures SVG text, and SVG text metrics only exist where the
 * browser has laid the text out.
 *
 * The card is wide-screen only, but `guide.css` enforces that with
 * `display: none`, not by unmounting: below 64rem the component still mounts
 * and its effects still run against a subtree with no layout. WebKit answered
 * the SVG text metric calls the card once made there by throwing
 * `IndexSizeError`, because a non-rendered run has no addressable characters,
 * so every phone opening the hosted guide hit an unhandled DOMException on the
 * welcome chapter. The card now asks `getComputedTextLength`, behind the same
 * guard.
 *
 * jsdom reproduces the shape of that exactly: no layout, so `getClientRects()`
 * is empty and the SVG text metric methods are not implemented at all. Render
 * it here and an unguarded `measure()` dies on the first call. The guard is
 * what this pins.
 *
 * The story suite cannot cover this. It runs in a real browser but loads no
 * Tailwind (`docs/component-explorer.md`), so `display: none` never applies and
 * the card always measures as visible.
 */
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import KeysTitle from './KeysTitle';

describe('KeysTitle where the browser draws nothing', () => {
  it('mounts without reaching for metrics that do not exist', () => {
    expect(() => render(<KeysTitle passage={<p>A passage.</p>} />)).not.toThrow();
  });

  it('still renders the lockup, so the still is not lost with the measuring', () => {
    const { container } = render(<KeysTitle passage={<p>A passage.</p>} />);
    expect(container.textContent).toContain('Unbound');
    expect(container.textContent).toContain('for Okta');
  });
});
