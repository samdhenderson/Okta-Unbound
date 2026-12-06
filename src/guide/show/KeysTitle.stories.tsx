import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import KeysTitle from './KeysTitle';
import { keyPath } from '../../sidepanel/components/shared/unboundGeometry';
import { transformOf } from './keysFrame';
import { LOCKUP, N, settledPoses } from './keysGeometry';
import '../guide.css';

const PASSAGE = (
  <p className="text-base leading-7 text-pretty text-neutral-800">
    Unbound for Okta is a side panel that sits beside the Okta admin console. It answers the
    questions the console makes you work for, without leaving the page you are on.
  </p>
);

/**
 * The overture's title card: the mark as 18 keys, with the lockup beside it.
 *
 * The keys arrive as a track descending the right of the mark's place, taken up
 * one at a time by the right spoke as the ring rolls; on the frame the ring
 * closes it unfurls into the Unbound U in one clockwise wave; the U slides left
 * and the lockup lands, "Unbound" with "for Okta" under it. Then the U curls
 * back into the ring, the ring sheds its bottom spoke as a tie on each step, and
 * the track runs off to the left, taking "for Okta" with it. What is left is the
 * name, and the passage arrives under it. The keys themselves are 18 changing
 * formation and nothing else: none is created, destroyed, or faded, and the
 * closed ring is never a resting pose.
 *
 * The roll comes from the title animation's design handoff, the U
 * and its tween from the side panel's mark (`unboundGeometry.ts`), and
 * `keysGeometry.ts` joins the two.
 *
 * It is a wide screen treatment, so `guide.css` shows it only from `64rem`. On
 * a narrower canvas the card is absent by design and the overture's heading is
 * plain display type instead.
 */
const meta = {
  component: KeysTitle,
  title: 'Components/User guide/Show/KeysTitle',
  args: { passage: PASSAGE },
  decorators: [
    (Story) => (
      <div className="guide-show guide-show-card flex flex-col justify-center bg-canvas px-10">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof KeysTitle>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Motion off: the settled U with the whole lockup beside it and the passage
 * already under it. This is the still, the first paint and the reduced-motion
 * pose. It is the title rather than the resolution on purpose: a reader who gets
 * no motion should see the mark and its whole name, not the one word that only
 * reads because the byline left. It is never the closed ring.
 */
export const Still: Story = {
  play: async ({ canvasElement }) => {
    const keys = canvasElement.querySelectorAll<SVGPathElement>('.guide-keys-title path');
    await expect(keys).toHaveLength(N);

    // Every key is where the U puts it, in the U's own outline for that key.
    const u = settledPoses();
    for (const [id, key] of Array.from(keys).entries()) {
      await expect(key).toHaveAttribute('transform', transformOf(u[id]));
      await expect(key).toHaveAttribute('d', keyPath(u[id].m));
    }

    // The lockup, both lines up: the name, and the byline under it.
    const words = canvasElement.querySelectorAll('.guide-keys-title-word');
    await expect(Array.from(words, (word) => word.textContent)).toEqual([
      LOCKUP.name,
      LOCKUP.byline,
    ]);
    for (const word of words) await expect(word).toHaveAttribute('opacity', '1.000');

    await expect(canvasElement.querySelector('.guide-card')).toHaveAttribute('data-passage', 'in');
    await expect(canvasElement.querySelector('.guide-card-passage')).toHaveTextContent(
      'sits beside the Okta admin console',
    );
  },
};

/**
 * Motion on. The headless runner loads no motion scale, so the gate skips the
 * clock and this asserts the still too; watch it in the explorer, where the card
 * plays as soon as it is half in view, once, and holds where it resolves.
 */
export const Plays: Story = {
  parameters: { motion: 'on' },
  play: async ({ canvasElement }) => {
    await expect(
      canvasElement.querySelectorAll<SVGPathElement>('.guide-keys-title path'),
    ).toHaveLength(N);
  },
};
