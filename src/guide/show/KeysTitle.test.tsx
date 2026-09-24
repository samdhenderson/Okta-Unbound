/**
 * The card measures SVG text, and SVG text metrics only exist where the
 * browser has laid the text out.
 *
 * The card is wide-screen only, but `guide.css` enforces that with
 * `display: none`, not by unmounting: below 64rem the component still mounts
 * and its effects still run against a subtree with no layout. WebKit answers
 * `getSubStringLength`/`getStartPositionOfChar` there by throwing
 * `IndexSizeError`, because a non-rendered run has no addressable characters,
 * so every phone opening the hosted guide hit an unhandled DOMException on the
 * welcome chapter.
 *
 * jsdom reproduces the shape of that exactly: no layout, so `getClientRects()`
 * is empty and the SVG text metric methods are not implemented at all. Render
 * it here and an unguarded `measure()` dies on the first call. The guard is
 * what this pins.
 *
 * The story suite cannot cover this. It runs in a real browser but loads no
 * Tailwind (`docs/storybook-infra.md`), so `display: none` never applies and
 * the card always measures as visible.
 */
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import KeysTitle from './KeysTitle';

describe('KeysTitle where the browser draws nothing', () => {
  it('mounts without reaching for metrics that do not exist', () => {
    expect(() =>
      render(<KeysTitle text="Okta, unbound." passage={<p>A passage.</p>} />),
    ).not.toThrow();
  });

  it('still renders the sentence, so the still is not lost with the measuring', () => {
    const { container } = render(<KeysTitle text="Okta, unbound." passage={<p>A passage.</p>} />);
    expect(container.textContent).toContain('unbound');
  });
});
