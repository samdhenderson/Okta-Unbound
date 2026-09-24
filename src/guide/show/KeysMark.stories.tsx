import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import KeysMark from './KeysMark';
import { CX1, CY, N, R } from './keysGeometry';
import { chapterById } from '../chapters';
import '../guide.css';

const SENTENCE = chapterById('welcome').headline;

/**
 * The overture's title where the card cannot go: the mark building itself above
 * the headline, on a phone.
 *
 * `KeysTitle` is a landscape composition, the logo with the sentence set beside
 * it, and it is hidden below `64rem` because a narrow screen cannot hold it at a
 * legible size. This is what narrow gets instead. It is the card's own first
 * scene and nothing more: the same eighteen keys descending the same track and
 * taken up one at a time by the rolling circle, at the centre the logo settles
 * on. The slide left, the wordmark and the railroad all belonged to the
 * sentence, and the sentence is the plain display type underneath.
 *
 * It draws no text, which is deliberate rather than incidental: the card once
 * shipped an `IndexSizeError` to every phone by measuring SVG text in a subtree
 * the browser was not drawing (`KeysTitle.test.tsx`). Nothing here measures
 * anything.
 *
 * The decorator is the overture's own screen, headline included, so what the
 * explorer shows is the arrangement a reader gets and not the mark on its own.
 * The explorer's canvas is wide, so `guide.css` would hide it here; the
 * decorator's inline width is what puts it below the breakpoint, and an inline
 * width is also the only kind the headless runner can see
 * (`docs/storybook-infra.md`).
 */
const meta = {
  component: KeysMark,
  title: 'Guide/Show/KeysMark',
  decorators: [
    (Story) => (
      <div
        className="guide-show guide-show-card flex flex-col justify-center gap-6 bg-canvas px-6"
        style={{ inlineSize: '390px' }}
      >
        <Story />
        <h2 className="text-4xl font-semibold leading-none tracking-tight text-balance text-neutral-900">
          {SENTENCE}
        </h2>
      </div>
    ),
  ],
} satisfies Meta<typeof KeysMark>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Motion off: the settled mark, which is both the first paint and the
 * reduced-motion pose. The finished picture is the logo, so a reader who gets no
 * motion gets the logo.
 */
export const Still: Story = {
  play: async ({ canvasElement }) => {
    const keys = canvasElement.querySelectorAll<SVGPathElement>('.guide-keys-mark path');
    await expect(keys).toHaveLength(N);

    // Every key is one spoke of the finished mark: at the spoke radius from the
    // logo's centre, and no two on the same bearing.
    const bearings = new Set<number>();
    for (const key of keys) {
      const transform = key.getAttribute('transform');
      if (!transform) throw new Error('A key was never posed');
      const [, x, y] = /^translate\((-?[\d.]+) (-?[\d.]+)\)/.exec(transform) ?? [];
      const [, deg] = /rotate\((-?[\d.]+)\)/.exec(transform) ?? [];
      await expect(Math.hypot(Number(x) - CX1, Number(y) - CY)).toBeCloseTo(R, 0);
      bearings.add(Math.round(Number(deg)));
    }
    await expect(bearings.size).toBe(N);

    // It says nothing. The headline beside it is the sentence, and the mark is
    // hidden from the reader who is listening rather than looking.
    await expect(canvasElement.querySelector('.guide-keys-mark')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    await expect(canvasElement.querySelector('.guide-keys-mark')?.textContent).toBe('');
  },
};

/**
 * Motion on. The headless runner loads no motion scale, so the gate skips the
 * clock and this asserts the still too; watch it in the explorer, where the mark
 * assembles as soon as it is half in view, once, and holds.
 */
export const Plays: Story = {
  parameters: { motion: 'on' },
  play: async ({ canvasElement }) => {
    await expect(
      canvasElement.querySelectorAll<SVGPathElement>('.guide-keys-mark path'),
    ).toHaveLength(N);
  },
};
