import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import Term from './Term';
import { bandEntry, bucketEntry, mv3Entry, surfaceEntry, tierEntry } from './glossaryFixture';

/**
 * A glossary word inside docs prose. It takes a dotted underline, and hover or focus opens a card
 * with the definition and a link to the page that owns it. `DocMarkdown` renders it; a page
 * author never writes one by hand.
 */
const meta = {
  title: 'Components/Docs site/Term',
  component: Term,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The card opens on a pointer resting on the term for the hover-intent delay, at once on keyboard focus, and on Enter or Space. It stays open while the pointer is over it, closes on Escape or when focus leaves, and a tap toggles it on a touch screen. One card is open at a time. A card with no owning page has no "Read more" line.',
      },
    },
  },
  argTypes: {
    entry: { description: 'The glossary entry the word belongs to.' },
    children: { description: 'The words as the prose wrote them.' },
  },
  decorators: [
    (Story) => (
      <div className="max-w-md pt-4 text-base text-neutral-700">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Term>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { entry: bucketEntry, children: 'bucket' },
  render: (args) => (
    <p>
      Each request waits in its <Term {...args} /> until the rate limit for that path allows it.
    </p>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const term = canvas.getByText('bucket');
    await expect(term).toHaveAccessibleDescription(/How the scheduler groups requests/);

    await userEvent.hover(term);
    const card = await canvas.findByRole('group', { name: 'bucket' });
    await expect(card).toHaveTextContent('How the scheduler groups requests');

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.queryByRole('group')).toBeNull());
  },
};

export const TwoOwners: Story = {
  args: { entry: surfaceEntry, children: 'surface' },
  render: (args) => (
    <p>
      Every <Term {...args} /> that shows a count draws it the same way.
    </p>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.hover(canvas.getByText('surface'));
    await canvas.findByRole('group');
    await expect(canvas.getByRole('link', { name: 'Component primitives' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Rule expression' })).toBeVisible();
  },
};

export const NoOwners: Story = {
  args: { entry: mv3Entry, children: 'MV3' },
  render: (args) => (
    <p>
      The extension targets <Term {...args} />, so its background runs as a service worker.
    </p>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.hover(canvas.getByText('MV3'));
    const card = await canvas.findByRole('group');
    await expect(card).toHaveTextContent('Manifest Version 3');
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};

export const WithBold: Story = {
  args: { entry: tierEntry, children: 'tier' },
  render: (args) => (
    <p>
      A verb with no undo goes in the <Term {...args} /> behind More.
    </p>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.hover(canvas.getByText('tier'));
    const card = await canvas.findByRole('group');
    await expect(within(card).getByText('More')).toBeVisible();
  },
};

export const NearRightEdge: Story = {
  args: { entry: bandEntry, children: 'band' },
  render: (args) => (
    <p className="text-right">
      The header stays put because it is a <Term {...args} />
    </p>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.hover(canvas.getByText('band'));
    await expect(await canvas.findByRole('group')).toBeVisible();
  },
};

export const Keyboard: Story = {
  args: { entry: bucketEntry, children: 'bucket' },
  render: (args) => (
    <p>
      Each request waits in its <Term {...args} /> until the rate limit for that path allows it.
    </p>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const term = canvasElement.querySelector('[data-term]');
    await userEvent.tab();
    await expect(term).toHaveFocus();
    await canvas.findByRole('group');

    await userEvent.tab();
    await expect(canvas.getByRole('link', { name: 'The request pipeline' })).toHaveFocus();
    await expect(canvas.getByRole('group')).toBeVisible();

    // Escape from inside the card closes it and hands focus back to the term.
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.queryByRole('group')).toBeNull());
    await expect(term).toHaveFocus();

    // Enter opens it again without moving focus.
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('group');
  },
};
