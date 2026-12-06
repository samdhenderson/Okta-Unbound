import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import PathLine from './PathLine';
import { FAKE_GROUP } from './storyFixtures';

/** The panel top's path line: Back, section, trail, entity and id. */
const meta = {
  title: 'Components/App screens/Sidepanel/PanelTop/PathLine',
  component: PathLine,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Where the panel is: `[Back] Section › [crumb ›] Entity [id]` in one 40px field. ' +
          'Back sits flush at its left, named for where it goes, and is omitted when there is ' +
          'nowhere to go back to. The section label and each crumb go back up to their level ' +
          'within the section; past one crumb the rest fold into "N more levels", which opens ' +
          'a menu of the hidden levels, and if the name still truncates the last shown crumb ' +
          'folds too. The name fills what is left and truncates. "ID" and its copy glyph copy the ' +
          'whole id and confirm in place. It never describes the live Okta tab.',
      },
    },
  },
  argTypes: {
    section: { description: 'The section label. Always shown.' },
    onSectionClick: { description: 'Go back to the section root; wired only with an entity open.' },
    crumbs: { description: 'Levels between the section and the entity, root-first.' },
    name: { description: 'The open entity’s name; omit at a section root.' },
    id: { description: 'The open entity’s id, copied on click.' },
    back: { description: 'The panel’s Back: where it goes and how. Omitted with nowhere to go.' },
    label: { description: 'The path landmark’s name.' },
    fading: { description: 'Fade the path out — the first half of a navigation crossfade.' },
  },
  args: {
    section: 'Groups',
    onSectionClick: fn(),
    name: FAKE_GROUP.name,
    id: FAKE_GROUP.id,
    back: { label: 'Amara Okonkwo', onBack: fn() },
  },
} satisfies Meta<typeof PathLine>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An entity open, reached from somewhere Back can return to. */
export const Default: Story = {};

/** A section root with nowhere to go back to: the section name alone. */
export const SectionRoot: Story = { args: { name: undefined, id: undefined, back: null } };

/** A deep trail: past the first level the rest fold into a menu, each going back to its level. */
export const LongTrail: Story = {
  args: {
    section: 'Rules',
    crumbs: [
      { key: 'a', label: 'Eng - by department', onSelect: fn() },
      { key: 'b', label: 'Platform - by cost center', onSelect: fn() },
      { key: 'c', label: 'SRE - by title', onSelect: fn() },
    ],
    name: 'On-call - by team',
    id: '0prFAKEr4team4',
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    // Two levels fold; three once the name would truncate beside the first.
    await userEvent.click(canvas.getByRole('button', { name: /^[23] more levels$/ }));
    const menu = canvas.getByRole('menu', { name: 'Hidden levels' });
    await userEvent.click(
      within(menu).getByRole('menuitem', { name: 'Platform - by cost center' }),
    );
    await expect(args.crumbs?.[1].onSelect).toHaveBeenCalledOnce();
  },
};

/** The same trail at the 360px floor. */
export const LongTrailNarrow: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
  args: LongTrail.args,
};

/** A name too long for the line truncates; the section stays whole. */
export const LongName: Story = {
  args: { name: 'engineering.platform.infrastructure.on-call.secondary-rotation' },
};
