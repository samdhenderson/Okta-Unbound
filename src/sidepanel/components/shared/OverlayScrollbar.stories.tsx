import React, { useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, waitFor, within } from 'storybook/test';
import OverlayScrollbar, { type ScrollInsets } from './OverlayScrollbar';

/** A 240px scroller with its overlay thumb, the shape `App` gives the panel's scroll root. */
const Scroller: React.FC<{ rows: number; insets?: (scroller: HTMLElement) => ScrollInsets }> = ({
  rows,
  insets,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <>
      <div
        ref={ref}
        role="region"
        aria-label="Rows"
        tabIndex={0}
        // Inline: the story runner compiles no Tailwind, and the scroller must overflow.
        style={{ height: 240, width: 320, overflowY: 'auto' }}
        className="border border-neutral-200 bg-canvas"
      >
        {Array.from({ length: rows }, (_, i) => (
          <p key={i} className="border-b border-neutral-200 px-4 py-2 text-sm text-neutral-700">
            Row {i + 1}
          </p>
        ))}
      </div>
      <OverlayScrollbar scrollerRef={ref} insets={insets} />
    </>
  );
};

const meta = {
  title: 'Components/Design system/OverlayScrollbar',
  component: Scroller,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          "The panel scroll root's scrollbar, drawn over the scroller's right edge so the scroller keeps its full width. Mounting it hides the native scrollbar.\n\n" +
          'The track runs between `insets`, kept clear for bands pinned at the top and bottom. The thumb can be dragged; the scroller still scrolls by wheel, touch and keyboard.',
      },
    },
  },
  argTypes: {
    rows: { description: 'How many rows the scroller holds.' },
    insets: { description: 'Pixels kept clear at the top and bottom of the track.' },
  },
  args: { rows: 40 },
} satisfies Meta<typeof Scroller>;

export default meta;
type Story = StoryObj<typeof meta>;

const parts = (canvasElement: HTMLElement) => ({
  scroller: within(canvasElement).getByRole('region', { name: 'Rows' }),
  thumb: within(canvasElement).getByTestId('overlay-scrollbar'),
});

/** Content taller than the scroller: the thumb follows the scroll and can be dragged. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const { scroller, thumb } = parts(canvasElement);
    await expect(window.getComputedStyle(scroller).scrollbarWidth).toBe('none');
    await waitFor(() => expect(thumb).toBeVisible());
    // Decoration only: the scroller itself is what assistive tech and the keyboard scroll.
    await expect(thumb).toHaveAttribute('aria-hidden', 'true');
    const box = scroller.getBoundingClientRect();
    await expect(thumb.getBoundingClientRect().top).toBeCloseTo(box.top + 4, 0);

    scroller.scrollTop = scroller.scrollHeight;
    await waitFor(() =>
      expect(thumb.getBoundingClientRect().bottom).toBeCloseTo(box.bottom - 4, 0),
    );

    scroller.scrollTop = 0;
    const startY = thumb.getBoundingClientRect().top + 10;
    fireEvent.pointerDown(thumb, { button: 0, clientY: startY });
    fireEvent.pointerMove(window, { clientY: startY + 60 });
    fireEvent.pointerUp(window, { clientY: startY + 60 });
    await expect(scroller.scrollTop).toBeGreaterThan(0);
  },
};

/** The track kept clear of a 48px band at the top and a 36px one at the bottom. */
export const WithInsets: Story = {
  args: { insets: () => ({ top: 48, bottom: 36 }) },
  play: async ({ canvasElement }) => {
    const { scroller, thumb } = parts(canvasElement);
    await waitFor(() => expect(thumb).toBeVisible());
    const box = scroller.getBoundingClientRect();
    await expect(thumb.getBoundingClientRect().top).toBeCloseTo(box.top + 48 + 4, 0);
    scroller.scrollTop = scroller.scrollHeight;
    await waitFor(() =>
      expect(thumb.getBoundingClientRect().bottom).toBeCloseTo(box.bottom - 36 - 4, 0),
    );
  },
};

/** Content that fits: no thumb. */
export const NothingToScroll: Story = {
  args: { rows: 3 },
  play: async ({ canvasElement }) => {
    await expect(parts(canvasElement).thumb).not.toBeVisible();
  },
};
