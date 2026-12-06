import { useMemo, useState, type FC } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { createDoc } from '../../../../../shared/rules/builder/document';
import SentenceEditor, { type SentenceEditorProps } from './SentenceEditor';
import {
  resolveStoryGroup,
  searchStoryGroups,
  STORY_ATTRIBUTES,
  storyTypes,
} from './sentenceShapeFixtures';

/** Props for the story harness. */
type HarnessProps = Partial<Omit<SentenceEditorProps, 'doc' | 'onPatch'>> & {
  /** The text the story starts from. */
  initial: string;
};

/** The editor over local text, which it prints under the rows so a story shows what an edit wrote. */
const Harness: FC<HarnessProps> = ({ initial, ...props }) => {
  const [source, setSource] = useState(initial);
  const doc = useMemo(() => createDoc(source), [source]);
  return (
    <div className="space-y-(--sp-card)">
      <SentenceEditor
        doc={doc}
        surface="groupRule"
        schema={storyTypes}
        attributes={STORY_ATTRIBUTES}
        searchGroups={searchStoryGroups}
        resolveGroupName={resolveStoryGroup}
        onPatch={setSource}
        onEditAsText={() => undefined}
        {...props}
      />
      <p className="font-mono text-xs break-all text-neutral-600" data-testid="source">
        {source === '' ? '(empty)' : source}
      </p>
    </div>
  );
};

/** The sentence editor: an expression read as sentences, one row per condition on its group's rail. */
const meta = {
  title: 'Components/App screens/Rules/Builder/Sentence/SentenceEditor/Shapes',
  component: Harness,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The rule builder’s Visual mode. “Users who match **all** of:” then one row per ' +
          'condition: its subject, an operator that fits the subject’s type, and its value. ' +
          'Groups nest on a rail; a group nested past three levels folds to one tile and opens ' +
          'on its own with a breadcrumb back out. Membership is picked by group and written by ' +
          'id. Text the editor does not model stays as written, with **Edit in Text**.\n\n' +
          'Every edit is a text patch to the one source, printed under each story, so bytes no ' +
          'edit touched never change.\n\n' +
          '**Related internals:** `useSentenceEditing`, `shared/rules/builder/sentence`.',
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="max-w-90">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    initial: { description: 'The text the story starts from.' },
    surface: { description: 'The surface; decides sources, functions and the root line.' },
  },
  args: { initial: 'user.department == "Sales"' },
} satisfies Meta<typeof Harness>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three levels of all/any, each on its own rail. */
export const NestedThreeDeep: Story = {
  args: {
    initial:
      'user.department == "Sales" && (user.title == "VP" || (user.countryCode == "US" && user.employeeNumber > 1000))',
  },
};

/** Membership by id (badges named by the resolver) and by name. */
export const Membership: Story = {
  args: {
    initial:
      'isMemberOfAnyGroup("00gFAKE0000000000001", "00gFAKE0000000000003") || isMemberOfGroupNameStartsWith("Sales")',
  },
};

/** A chain of function steps on an attribute. */
export const FunctionSteps: Story = {
  args: {
    initial:
      'String.toLowerCase(String.append(String.substringBefore(user.email, "@"), "x")) == "abcx"',
  },
};

/** Text joined with `+`: each part is its own field, and **+ part** appends one. */
export const JoinedText: Story = {
  args: { initial: 'user.firstName + " " + user.lastName == "Ann Lee"' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText('+ part'));
    await expect(canvas.getByTestId('source')).toHaveTextContent(
      'user.firstName + " " + user.lastName + "" == "Ann Lee"',
    );
  },
};

/** An id the resolver has no name for is shown as the id, and says no name is loaded. */
export const UnresolvedGroupId: Story = {
  args: { initial: 'isMemberOfGroup("00gFAKE0000000000099")' },
};

/** **none of** reads a `!` around an `||` group: neither row may hold. */
export const NoneOf: Story = {
  args: { initial: '!(user.department == "Sales" || user.title == "VP")' },
};

/** A list on the right: a field per item with ×, then **+ value**. */
export const ListItems: Story = {
  args: { initial: 'Arrays.contains({"Sales", "Support"}, user.department)' },
};

/** `String.join` shows its separator, then each text as a part. */
export const JoinFunction: Story = {
  args: { initial: 'String.join(" ", user.firstName, user.lastName) == "Ann Lee"' },
};

/** A value with a fallback reads "first if not set, use then". */
export const FallbackValue: Story = {
  args: { initial: 'user.nickname ?: user.firstName', surface: 'profileMapping' },
};

/** A value surface’s ternary: the condition, then **Use** and **Otherwise use**. */
export const ConditionalMapping: Story = {
  args: {
    initial: 'user.isContractor ? "Contractor" : user.department',
    surface: 'profileMapping',
  },
};

/** A long value and a long attribute path wrap inside the row and never scroll the panel sideways. */
export const LongValue: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
  args: {
    initial: `user.department == "${'Engineering and Platform Reliability '.repeat(4)}"`,
  },
};

/** Presence checks have no value field. */
export const IsSetAndIsNotSet: Story = {
  args: { initial: 'user.title != null && user.department == null' },
};

/** Ignore case is shown on in the row’s menu, as lower case around the attribute. */
export const IgnoreCase: Story = {
  args: { initial: 'String.toLowerCase(user.department) == "engineering"' },
};

/** Arithmetic is kept as written beside the rows the editor models. */
export const Kept: Story = {
  args: { initial: 'user.department == "Sales" && user.employeeNumber + 1 > 10' },
};

/** Text that does not parse is one kept row, with the parse failure. */
export const Unparseable: Story = {
  args: {
    initial: 'user.department == ',
    problem: 'Expected an expression at character 20.',
  },
};

/** No condition yet: a single **+ Add condition**. */
export const Empty: Story = {
  args: { initial: '' },
};

/** A value surface: the root is a value, and other sources are readable. */
export const ProfileMapping: Story = {
  args: { initial: 'String.append(user.department, " team")', surface: 'profileMapping' },
};

/** A group four levels down folds to a tile, and opens as the focused view at the 360px panel. */
export const DeepNestingFocusView: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
  args: {
    initial:
      'user.department == "Sales" && (user.title == "VP" || (user.countryCode == "US" && (user.employeeNumber > 1000 || (user.isContractor == false && user.title != "x"))))',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /^Open the all of group/ }));
    const crumbs = canvas.getByRole('navigation', { name: 'Group path' });
    await expect(within(crumbs).getByRole('listitem', { current: 'location' })).toHaveTextContent(
      'all of',
    );
  },
};
