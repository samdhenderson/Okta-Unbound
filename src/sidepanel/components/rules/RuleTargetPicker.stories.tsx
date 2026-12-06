import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import RuleTargetPicker from './RuleTargetPicker';

const MGR = '00gFAKE00000000MGR01';
const ENG = '00gFAKE00000000ENG01';

/** The inline group picker under the rule card's edit-mode rows. */
const meta = {
  title: 'Components/App screens/Rules/RuleTargetPicker',
  component: RuleTargetPicker,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          '`SearchDropdown` over the org’s groups. Results render in flow, pushing the card’s ' +
          'footer down rather than covering it. Groups already on the rule or staged are left ' +
          'out, so a pick is always a real addition. The searcher states its own minimum: ' +
          'matched against a walked org snapshot it answers from one character, anywhere in ' +
          'the name; Okta’s live `q=` search waits for two and matches the start.',
      },
    },
  },
  args: {
    searchGroups: fn(async () => [
      { id: ENG, name: 'Engineering - All', type: 'OKTA_GROUP' },
      { id: MGR, name: 'Engineering Managers', type: 'OKTA_GROUP' },
    ]),
    takenIds: new Set([ENG]),
    onPick: fn(),
  },
  argTypes: {
    searchGroups: { description: 'Search the org’s groups by name.' },
    takenIds: { description: 'Ids already on the rule or staged, left out of the results.' },
    onPick: { description: 'Stage the picked group.' },
  },
} satisfies Meta<typeof RuleTargetPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Empty, waiting for a name. */
export const Default: Story = {};

/**
 * The live `q=` search: the group already on the rule is left out, and a pick stages
 * the other.
 */
export const Results: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByPlaceholderText('Search groups by name…'), 'eng');
    const hit = await canvas.findByText('Engineering Managers');
    await expect(canvas.queryByText('Engineering - All')).not.toBeInTheDocument();
    await userEvent.click(hit);
    await expect(args.onPick).toHaveBeenCalledWith({ id: MGR, name: 'Engineering Managers' });
  },
};

/** The snapshot's groups, as a walked snapshot holds them. */
const SNAPSHOT_GROUPS = [
  { id: ENG, name: 'Engineering - All', type: 'OKTA_GROUP' },
  { id: MGR, name: 'Engineering Managers', type: 'OKTA_GROUP' },
  { id: '00gFAKE00000000DERM1', name: 'Dermatology', type: 'OKTA_GROUP' },
];

/**
 * Matched against a walked org snapshot: one character is enough, and a match
 * anywhere in the name counts — "atology" finds "Dermatology".
 */
export const MatchesAnywhere: Story = {
  args: {
    searchGroups: Object.assign(
      fn(async (query: string) =>
        SNAPSHOT_GROUPS.filter((group) => group.name.toLowerCase().includes(query.toLowerCase())),
      ),
      { minQuery: 1 },
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByPlaceholderText('Search groups by name…');
    await userEvent.type(field, 'D');
    await expect(await canvas.findByText('Dermatology')).toBeInTheDocument();
    await userEvent.clear(field);
    await userEvent.type(field, 'atology');
    await expect(await canvas.findByText('Dermatology')).toBeInTheDocument();
  },
};
