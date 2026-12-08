import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import ActionBar from './ActionBar';
import DetailSection from './DetailSection';
import Input from './Input';
import Rung from './Rung';

/** The box a rung is built on: its strip first, then its body. */
const meta = {
  title: 'Components/Design system/Rung',
  component: Rung,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'One rung of a tab: its action strip, then its body, in one box. A sticky strip only travels within its own parent, so the strip goes in `strip` and the list or sections go in `children`, never in a box of their own around the strip.\n\n' +
          "These stories pass `sticky={false}`, since a story has no page header to dock under. ActionBar's `StickyInAScroller` shows a strip docking in a `Rung`.\n\n" +
          'There is no `className`: `layout` places the rung, `enter` gives it an entrance, and `hidden` keeps it mounted while another rung is on screen.',
      },
    },
  },
  argTypes: {
    strip: { description: "The rung's `<Entity>ActionBar`, rendered first." },
    children: { description: 'The body, after the strip: what a sticky strip docks over.' },
    hidden: { description: 'Hidden, never unmounted, while another rung is on screen.' },
    enter: {
      description:
        'The entrance after a navigation: `push` slides in from the right, `pop` from the left.',
    },
    layout: {
      description:
        '`nested` fills its column, `column` is the tab column, `bleed` spans the panel with its strip.',
    },
  },
  args: {
    // Not sticky: a story has no page header to dock under.
    strip: (
      <ActionBar
        ariaLabel="Actions for the groups list"
        sticky={false}
        actions={[
          {
            id: 'export',
            label: 'Export list',
            icon: 'download',
            variant: 'primary',
            onClick: fn(),
          },
        ]}
        subRow={
          <Input
            value=""
            onChange={fn()}
            type="search"
            ariaLabel="Search groups"
            placeholder="Search groups…"
          />
        }
      />
    ),
    children: ['Membership source', 'Rules'].map((title) => (
      <DetailSection key={title} title={title}>
        <p className="text-sm text-neutral-600">The body of the rung, after its strip.</p>
      </DetailSection>
    )),
  },
} satisfies Meta<typeof Rung>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The strip, then the body, in one box. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const rung = canvasElement.querySelector('[data-rung]');
    const strip = within(canvasElement).getByRole('group', { name: 'Actions for the groups list' });
    await expect(rung?.firstElementChild).toBe(strip);
  },
};

/** A rung with no page verbs and no search: the body alone. */
export const NoStrip: Story = { args: { strip: null } };

/** Hidden behind another rung: mounted, not shown. */
export const Hidden: Story = {
  args: { hidden: true },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-rung]')).not.toBeVisible();
  },
};

/** The Selection tab's shape: the strip spans the panel, the body sits in the column. */
export const Bleed: Story = { args: { layout: 'bleed' }, parameters: { layout: 'fullscreen' } };
