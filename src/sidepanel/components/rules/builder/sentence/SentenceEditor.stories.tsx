import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { SentenceHarness } from './SentenceStoryHarness';
import { rowNamed, runMenuItem, sourceOf } from './sentenceStoryHelpers';

/** The sentence editor: an expression read as sentences, edited as text patches. */
const meta = {
  title: 'Components/App screens/Rules/Builder/Sentence/SentenceEditor',
  component: SentenceHarness,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The rule builder’s Visual mode: “Users who match [all ▾] of:” then one row per ' +
          'condition on the group’s rail. Functions that test are operators (“does not ' +
          'contain”); functions that transform are steps on an attribute chip; negation is a ' +
          'group mode (“none of”); text Visual cannot show stays as written, with the reason.\n\n' +
          'Every edit is a patch to the one source text, printed under each story, so bytes no ' +
          'edit touched never change. Groups indent three levels; a deeper group folds to one ' +
          'tile and opens on its own, with a breadcrumb back out.\n\n' +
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
    surface: { description: 'The surface: a group rule, or a profile mapping.' },
    mappingTarget: { description: 'The attribute a profile mapping writes, named in the eyebrow.' },
    problem: { description: 'Why the text does not parse, shown on the kept tile.' },
    onEditAsText: { description: 'Kept text’s Edit in Text, called with the text’s span.' },
  },
  args: { initial: 'user.department == "Sales"', onEditAsText: fn() },
} satisfies Meta<typeof SentenceHarness>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Text-function tests read as operators: "contains", "starts with". */
export const TextFunctionsAsOperators: Story = {
  args: {
    initial:
      'String.stringContains(user.email, "@contractor.com") || String.startsWith(user.login, "ext-")',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [first, second] = canvas.getAllByRole('combobox', { name: 'Operator' });
    await expect(first).toHaveDisplayValue('contains');
    await expect(second).toHaveDisplayValue('starts with');
    await userEvent.selectOptions(first, 'does not contain');
    await expect(sourceOf(canvas)).toBe(
      '!String.stringContains(user.email, "@contractor.com") || String.startsWith(user.login, "ext-")',
    );
  },
};

/** A step chain on an attribute chip; a lower-case step added through the value picker. */
export const StepChain: Story = {
  args: { initial: 'String.substringBefore(user.email, "@") == "jsmith"' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: /^part before “@”/ })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Change attribute user.email' }));
    await userEvent.click(await canvas.findByRole('option', { name: /^Lower case/ }));
    await expect(sourceOf(canvas)).toBe(
      'String.toLowerCase(String.substringBefore(user.email, "@")) == "jsmith"',
    );
  },
};

/** A list item reads as the "first item" step; a lower-case step is added on top. */
export const ListItemStep: Story = {
  args: { initial: 'user.roles[0] == "admin"' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: /first item/ })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Change attribute user.roles' }));
    await userEvent.click(await canvas.findByRole('option', { name: /^Lower case/ }));
    await expect(sourceOf(canvas)).toBe('String.toLowerCase(user.roles[0]) == "admin"');
  },
};

/** Membership by id: named groups as badges, one id the org does not name, "+ Group". */
export const Membership: Story = {
  args: {
    initial:
      'isMemberOfAnyGroup("00gFAKE0000000000004", "00gFAKE0000000000005", "00gFAKE0000000000009")',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Member of any of')).toBeInTheDocument();
    await expect(canvas.getByText('Doctors')).toBeInTheDocument();
    await expect(canvas.getByTitle('No name is loaded for this group id.')).toHaveTextContent(
      '00gFAKE0000000000009',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Remove Doctors' }));
    await expect(sourceOf(canvas)).toBe(
      'isMemberOfAnyGroup("00gFAKE0000000000005", "00gFAKE0000000000009")',
    );
    await userEvent.click(canvas.getByRole('button', { name: '+ Group' }));
    await userEvent.type(canvas.getByRole('combobox', { name: /^Search groups/ }), 'Supp');
    await userEvent.click(await canvas.findByRole('option', { name: /Support/ }));
    await expect(sourceOf(canvas)).toBe(
      'isMemberOfAnyGroup("00gFAKE0000000000005", "00gFAKE0000000000009", "00gFAKE0000000000003")',
    );
  },
};

/** `!( … || … )` reads as a "none of" group; switching it to "any" drops the `!`. */
export const NegationAsMode: Story = {
  args: {
    initial:
      'user.department == "Sales" && !(user.title == "Contractor" || user.userType == "Intern")',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const group = rowNamed(canvas, /^Group: none of/);
    const mode = within(group).getByRole('combobox', { name: 'Match' });
    await expect(mode).toHaveDisplayValue('none');
    await userEvent.selectOptions(mode, 'any');
    await expect(sourceOf(canvas)).toBe(
      'user.department == "Sales" && (user.title == "Contractor" || user.userType == "Intern")',
    );
  },
};

const DEEP =
  'user.department == "Sales" && (user.title == "VP" || (user.countryCode == "US" && (user.employeeNumber > 1000 || (user.isContractor == false && user.title == "Lead"))))';

/** A group past the indent depth folds to one tile; Open shows it alone, with a breadcrumb back. */
export const DeepNestingFocusView: Story = {
  args: { initial: DEEP },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /^Open the all of group/ }));
    const crumbs = canvas.getByRole('navigation', { name: 'Group path' });
    const current = within(crumbs).getAllByRole('listitem').at(-1);
    await waitFor(() => expect(current).toHaveFocus());
    await expect(current).toHaveAttribute('aria-current', 'location');
    await expect(current).toHaveTextContent('all of');
    await expect(canvas.queryByRole('button', { name: /^Open the/ })).not.toBeInTheDocument();
    await userEvent.click(within(crumbs).getByRole('button', { name: 'Whole condition' }));
    await expect(
      canvas.getByRole('button', { name: /^Open the all of group/ }),
    ).toBeInTheDocument();
    await expect(sourceOf(canvas)).toBe(DEEP);
  },
};

/**
 * Arithmetic Visual cannot show stays as written. In a comparison it is a dashed chip
 * that opens the text; Edit in Text hands its span to the host.
 */
export const KeptAsWritten: Story = {
  args: { initial: 'user.department == "Finance" && user.employeeNumber + 1 > 10' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', {
        name: 'user.employeeNumber + 1. Kept as written. Uses arithmetic, which Visual can’t show. Open in Text to edit',
      }),
    );
    await expect(args.onEditAsText).toHaveBeenCalledWith([32, 55]);
    await expect(sourceOf(canvas)).toBe(
      'user.department == "Finance" && user.employeeNumber + 1 > 10',
    );
  },
};

/** A whole clause Visual cannot show is a dashed row: the text, why it is kept, Edit in Text. */
export const KeptRowWithReason: Story = {
  args: { initial: 'user.department == "Finance" && user.employeeNumber * 2' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const row = rowNamed(canvas, /employeeNumber \* 2/);
    await expect(row).toHaveTextContent(
      'Kept as written. Uses arithmetic, which Visual can’t show.',
    );
    await userEvent.click(within(row).getByRole('button', { name: 'Edit in Text' }));
    await expect(args.onEditAsText).toHaveBeenCalledWith([32, 55]);
  },
};

const THREE = 'user.department == "Sales" && user.title == "VP" && user.countryCode == "US"';

/** ⋯ → Move down swaps a row with the one below. */
export const MenuMoveDown: Story = {
  args: { initial: THREE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await runMenuItem(canvas, rowNamed(canvas, /department/), /^Move down/);
    await expect(sourceOf(canvas)).toBe(
      'user.title == "VP" && user.department == "Sales" && user.countryCode == "US"',
    );
  },
};

/** ⋯ → Group with next wraps two rows in a group of the opposite mode. */
export const MenuGroupWithNext: Story = {
  args: { initial: THREE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await runMenuItem(canvas, rowNamed(canvas, /department/), /^Group with next/);
    await expect(sourceOf(canvas)).toBe(
      '(user.department == "Sales" || user.title == "VP") && user.countryCode == "US"',
    );
  },
};

/** ⋯ → Duplicate copies a row after itself. */
export const MenuDuplicate: Story = {
  args: { initial: THREE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await runMenuItem(canvas, rowNamed(canvas, /title/), /^Duplicate/);
    await expect(sourceOf(canvas)).toBe(
      'user.department == "Sales" && user.title == "VP" && user.title == "VP" && user.countryCode == "US"',
    );
  },
};

/** ⋯ → Delete removes the row. */
export const MenuDelete: Story = {
  args: { initial: THREE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await runMenuItem(canvas, rowNamed(canvas, /title/), /^Delete/);
    await expect(sourceOf(canvas)).toBe('user.department == "Sales" && user.countryCode == "US"');
  },
};

/** A menu item that cannot run stays visible and says why. */
export const MenuDisabledReason: Story = {
  args: { initial: THREE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = rowNamed(canvas, /department/);
    await userEvent.click(within(row).getAllByRole('button', { name: /^More actions for/ })[0]);
    const up = await canvas.findByRole('menuitem', { name: /^Move up/ });
    await expect(up).toHaveAttribute('aria-disabled', 'true');
    await expect(up).toHaveAccessibleDescription('Already first');
  },
};

/** + Add condition: one search; picking an attribute adds a row with its operator. */
export const AddConditionAttribute: Story = {
  args: { initial: 'user.department == "Sales"' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: '+ Add condition' }));
    await userEvent.type(canvas.getByRole('combobox', { name: /^Search attributes/ }), 'title');
    await userEvent.click(await canvas.findByRole('option', { name: /^Title/ }));
    await expect(sourceOf(canvas)).toBe('user.department == "Sales" && user.title == ""');
  },
};

/** The Groups tab lists the kinds of membership; choosing one collects its name. */
export const AddConditionGroups: Story = {
  args: { initial: 'user.department == "Sales"' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: '+ Add condition' }));
    await userEvent.click(canvas.getByRole('tab', { name: 'Groups' }));
    await expect(canvas.getByRole('tab', { name: 'Groups' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(
      canvas.getByRole('option', { name: /A group whose name starts with/ }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole('option', { name: /A group whose name starts with/ }));
    await userEvent.type(
      canvas.getByRole('combobox', { name: 'Search attributes, groups or tests' }),
      'Eng',
    );
    await userEvent.click(await canvas.findByRole('option', { name: /name starts with “Eng”/ }));
    await expect(sourceOf(canvas)).toBe(
      'user.department == "Sales" && isMemberOfGroupNameStartsWith("Eng")',
    );
  },
};

/** Picking a test starts a pending row with its subject picker open. */
export const AddConditionTest: Story = {
  args: { initial: 'user.department == "Sales"' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: '+ Add condition' }));
    await userEvent.click(canvas.getByRole('tab', { name: 'Tests' }));
    await userEvent.click(await canvas.findByRole('option', { name: /^Text contains/ }));
    const picker = await canvas.findByRole('dialog', { name: 'Choose what to test' });
    await expect(canvas.getByText('Choose what to test to finish this condition.')).toBeVisible();
    await expect(sourceOf(canvas)).toBe('user.department == "Sales"');
    await userEvent.type(within(picker).getByRole('combobox'), 'title');
    await userEvent.click(await within(picker).findByRole('option', { name: /^Title/ }));
    await expect(sourceOf(canvas)).toBe(
      'user.department == "Sales" && String.stringContains(user.title, "")',
    );
  },
};

/** Alt+↓ moves the focused row down. */
export const KeyboardMove: Story = {
  args: { initial: THREE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    rowNamed(canvas, /department/).focus();
    await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
    await expect(sourceOf(canvas)).toBe(
      'user.title == "VP" && user.department == "Sales" && user.countryCode == "US"',
    );
    await waitFor(() => expect(rowNamed(canvas, /department/)).toHaveFocus());
  },
};

/** Delete on a focused row removes it; focus goes to the row that took its place. */
export const KeyboardDelete: Story = {
  args: { initial: THREE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    rowNamed(canvas, /title/).focus();
    await userEvent.keyboard('{Delete}');
    await expect(sourceOf(canvas)).toBe('user.department == "Sales" && user.countryCode == "US"');
    await waitFor(() => expect(rowNamed(canvas, /countryCode/)).toHaveFocus());
  },
};

/** A profile mapping: the condition reads "If the user matches", then Use and Otherwise use. */
export const ProfileMapping: Story = {
  args: {
    initial: 'user.department == "Engineering" ? user.firstName + "." + user.lastName : user.email',
    surface: 'profileMapping',
    mappingTarget: 'appuser.username',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Value · appuser.username')).toBeInTheDocument();
    await expect(canvas.getByText('If the user matches')).toBeInTheDocument();
    await expect(canvas.getByText('Use')).toBeInTheDocument();
    await expect(canvas.getByText('Otherwise use')).toBeInTheDocument();
    await expect(
      canvas.getByRole('button', { name: 'Change attribute user.email' }),
    ).toBeInTheDocument();
  },
};

/** `a ?: b` reads "a if not set, use b". */
export const ProfileMappingFallback: Story = {
  args: {
    initial: 'user.nickName ?: user.firstName',
    surface: 'profileMapping',
    mappingTarget: 'appuser.displayName',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('if not set, use')).toBeInTheDocument();
    await expect(
      canvas.getByRole('button', { name: 'Change attribute user.nickName' }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole('button', { name: 'Change attribute user.firstName' }),
    ).toBeInTheDocument();
  },
};

/** Text that does not parse: one kept tile, with the parse failure under it. */
export const Unparseable: Story = {
  args: {
    initial: 'user.department == ',
    problem: 'Expected an expression at character 20.',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Kept as written\./)).toBeInTheDocument();
    await expect(canvas.getByText('Expected an expression at character 20.')).toBeInTheDocument();
    // Depends on ef62d931: the unparseable row offers no ⋯ menu, whose verbs would all refuse.
    await expect(canvas.queryByRole('button', { name: /^More actions for/ })).toBeNull();
  },
};

/** A root "none of" around one attribute says how an unset attribute reads (depends on ef62d931). */
export const NoneOfOneAttribute: Story = {
  args: { initial: '!user.isContractor' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText(
        'Okta can’t evaluate this for users where this is not set, so it does not match them.',
      ),
    ).toBeInTheDocument();
  },
};

const BUSY =
  'user.department == "Sales" && String.stringContains(user.email, "@contractor.com") && isMemberOfAnyGroup("00gFAKE0000000000004", "00gFAKE0000000000005") && user.employeeNumber + 1 > 10';

/** The whole editor at the 360px panel: nothing scrolls sideways. */
export const Compact: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
  args: { initial: BUSY },
};

/** The same text at the 480px default. */
export const Default: Story = {
  parameters: { viewport: { value: 'sidepanelDefault' } },
  args: { initial: BUSY },
};

/** The same text at the 720px wide panel. */
export const Wide: Story = {
  parameters: { viewport: { value: 'sidepanelWide' } },
  args: { initial: BUSY },
};
