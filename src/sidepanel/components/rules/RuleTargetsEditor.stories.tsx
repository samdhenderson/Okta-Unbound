import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import RuleTargetsEditor, { type RuleTargetsEditorProps } from './RuleTargetsEditor';
import { NavigationProvider } from '../../contexts/NavigationContext';
import { useRuleTargetEdit, type RuleTargetEditSeed } from '../../hooks/useRuleTargetEdit';
import type { FormattedRule } from '../../../shared/types';

const ENG = '00gFAKE00000000ENG01';
const CON = '00gFAKE00000000CON01';
const MGR = '00gFAKE00000000MGR01';
const PLAT = '00gFAKE0000000PLAT01';
const SEC = '00gFAKE00000000SEC01';

const navigationHandlers = { rule: fn(), group: fn(), user: fn(), app: fn(), policy: fn() };

const rule = (over: Partial<FormattedRule> = {}): FormattedRule => ({
  id: '00rFAKE0000000000002',
  name: 'Engineering by department',
  status: 'ACTIVE',
  condition: 'user.department == "Engineering"',
  conditionExpression: 'user.department == "Engineering"',
  groupIds: [ENG, CON],
  groupNames: ['Engineering - All', 'Contractors'],
  userAttributes: ['department'],
  created: '2024-01-15T09:00:00.000Z',
  lastUpdated: '2026-06-01T14:30:00.000Z',
  ...over,
});

/** A rule at 99 targets, for the past-the-limit frame. */
const NINETY_NINE = Array.from({ length: 99 }, (_, i) => `00gFAKE${String(i).padStart(13, '0')}`);

/** The story's props: the editor's, with a seeded draft in place of a live one. */
type EditorStoryArgs = Omit<RuleTargetsEditorProps, 'edit'> & {
  /** The draft as if the reader had already staged it. */
  seed?: RuleTargetEditSeed;
};

/** Holds a real draft, so every story is the editor driving its own hook. */
const Harness = ({ seed, ...props }: EditorStoryArgs) => {
  const edit = useRuleTargetEdit(props.rule, seed);
  return <RuleTargetsEditor {...props} edit={edit} />;
};

/** The rule detail rung's *Then add to groups* card, read-only and in edit mode. */
const meta = {
  title: 'Components/App screens/Rules/RuleTargetsEditor',
  tags: ['autodocs'],
  render: (args) => <Harness {...args} />,
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Target groups are edited inside the card that lists them. **Edit groups** sits in ' +
          'the card’s header — the verb’s object is this section, not the page — and becomes ' +
          '**Done editing**. It is omitted for a Broken rule or with no tab to write through.\n\n' +
          'In edit mode each group is a `ListRow`: kept rows plain, staged additions in the ' +
          '`added` tone, staged removals in the `removed` tone with the name struck through and ' +
          '**Undo**. Added and removed rows say what the change does to people. The footer states ' +
          'the net change and offers **Review change**, or says why there is nothing to review ' +
          'and offers nothing.',
      },
    },
  },
  decorators: [
    (Story) => (
      <NavigationProvider handlers={navigationHandlers}>
        <Story />
      </NavigationProvider>
    ),
  ],
  args: {
    rule: rule(),
    canEdit: true,
    onReview: fn(),
    searchGroups: fn(async () => [
      { id: MGR, name: 'Engineering Managers', type: 'OKTA_GROUP' },
      { id: '00gFAKE00000000ECN01', name: 'Engineering Contractors', type: 'OKTA_GROUP' },
    ]),
  },
  argTypes: {
    rule: { description: 'The rule on screen.' },
    canEdit: { description: 'Whether **Edit groups** is offered. `false` omits it.' },
    onReview: { description: 'Open the confirm on the staged change.' },
    searchGroups: { description: 'Search the org’s groups by name, for the picker.' },
    onMove: { description: 'Move a group to another rule. Omitted, the rows offer no move.' },
    seed: { description: 'Story-only: the draft as if already staged.' },
  },
} satisfies Meta<EditorStoryArgs>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Read-only, with the entry in the card's header. */
export const ReadOnly: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Edit groups' }));
    await expect(canvas.getByRole('button', { name: 'Done editing' })).toBeInTheDocument();
    await expect(
      canvas.getByRole('button', { name: 'Remove Contractors from this rule' }),
    ).toBeInTheDocument();
  },
};

/** No tab to write through (or a Broken rule): the card is read-only and offers no edit. */
export const WithoutEdit: Story = {
  args: { canEdit: false },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).queryByRole('button', { name: 'Edit groups' }),
    ).not.toBeInTheDocument();
  },
};

/** Edit mode with nothing staged: the footer says so, and offers no review. */
export const EditingNothingStaged: Story = {
  args: { seed: { editMode: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('Nothing changed. These groups match what Okta has.'),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Review change' })).not.toBeInTheDocument();
  },
};

/** One addition and one removal staged: tones, badges, consequences, the net count. */
export const StagedDiff: Story = {
  args: {
    seed: {
      editMode: true,
      added: [{ id: MGR, name: 'Engineering Managers' }],
      removedIds: [CON],
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Added')).toBeInTheDocument();
    await expect(canvas.getByText('Removed')).toBeInTheDocument();
    await expect(
      canvas.getByText(
        'People this rule added to Contractors are removed from Contractors once the rule is active.',
      ),
    ).toBeInTheDocument();
    await expect(
      canvas.getByText('Groups after this change: 2 · 1 added, 1 removed'),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Review change' }));
    await expect(args.onReview).toHaveBeenCalledTimes(1);
  },
};

/** Undo puts a removal back; the draft is unchanged again, so review is withdrawn. */
export const UndoARemoval: Story = {
  args: { seed: { editMode: true, removedIds: [CON] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Undo removing Contractors' }));
    await expect(canvas.queryByText('Removed')).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Review change' })).not.toBeInTheDocument();
  },
};

/** Removing the last group: the footer says a rule needs one, and offers only Discard. */
export const WouldLeaveZero: Story = {
  args: {
    rule: rule({ groupIds: [ENG], groupNames: ['Engineering - All'] }),
    seed: { editMode: true, removedIds: [ENG] },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('A rule needs at least one target group.')).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Discard' })).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Review change' })).not.toBeInTheDocument();
  },
};

/** Past Okta's 100: kept rows collapse to a count, and the footer states the limit. */
export const OverTheLimit: Story = {
  args: {
    rule: rule({ groupIds: NINETY_NINE, groupNames: undefined }),
    seed: {
      editMode: true,
      added: [
        { id: MGR, name: 'Engineering Managers' },
        { id: PLAT, name: 'Platform Engineers' },
        { id: SEC, name: 'Security Reviewers' },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('99 unchanged groups')).toBeInTheDocument();
    await expect(
      canvas.getByText('This change would leave 102 target groups. A rule holds at most 100.'),
    ).toBeInTheDocument();
  },
};

/** The picker: results push the footer down, and picking one stages it as Added. */
export const PickAGroup: Story = {
  args: { seed: { editMode: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByPlaceholderText('Search groups by name…'), 'eng');
    await userEvent.click(await canvas.findByText('Engineering Managers'));
    await expect(canvas.getByText('Added')).toBeInTheDocument();
    await expect(
      canvas.getByText('Everyone this rule matches will be added to Engineering Managers.'),
    ).toBeInTheDocument();
  },
};

/** With a move handler, each kept row also offers to move its group to another rule. */
export const WithMove: Story = {
  args: { seed: { editMode: true }, onMove: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Move Contractors to another rule…' }),
    );
    await expect(args.onMove).toHaveBeenCalledWith({ id: CON, name: 'Contractors' });
  },
};

/** The 360px floor, with a staged diff. */
export const Narrow: Story = {
  args: StagedDiff.args,
  parameters: { viewport: { value: 'sidepanelCompact' } },
};

/** The 480px default panel, with a staged diff. */
export const Default480: Story = {
  args: StagedDiff.args,
  parameters: { viewport: { value: 'sidepanelDefault' } },
};
