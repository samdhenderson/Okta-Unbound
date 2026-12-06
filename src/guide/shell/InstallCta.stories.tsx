import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import InstallCta from './InstallCta';
import '../guide.css';

/**
 * The hosted guide's install link, in both the shapes it is used in. Neither
 * story sets the host flag: the component is flag-free, and its two call sites
 * decide whether it renders at all (`guide/host`).
 */
const meta = {
  title: 'Components/User guide/Shell/InstallCta',
  component: InstallCta,
  tags: ['autodocs'],
  parameters: { layout: 'centered' },
} satisfies Meta<typeof InstallCta>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The dock's foot. */
export const Rail: Story = {
  args: { variant: 'rail' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByRole('link', { name: /Chrome Web Store/ });
    await expect(new URL(link.getAttribute('href') ?? '').hostname).toBe(
      'chromewebstore.google.com',
    );
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  },
};

/** Inside a chapter's section, at reading size. */
export const Band: Story = {
  args: { variant: 'band' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: /Chrome Web Store/ })).toHaveAttribute(
      'target',
      '_blank',
    );
  },
};
