import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, fn, userEvent, waitFor, within } from 'storybook/test';
import { SentenceHarness } from './SentenceStoryHarness';
import { rowNamed, runMenuItem, sourceOf } from './sentenceStoryHelpers';

/** The sentence editor's finer interactions: typing, focus, menus, steps, lists, drag. */
const meta = {
  title: 'Components/App screens/Rules/Builder/Sentence/Interactions',
  component: SentenceHarness,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <div className="max-w-90">
        <Story />
      </div>
    ),
  ],
  args: { initial: 'user.department == "Sales"', onEditAsText: fn() },
} satisfies Meta<typeof SentenceHarness>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Typing into a value writes each keystroke and keeps focus in the field. */
export const TypingKeepsFocus: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('textbox', { name: 'Compared with' });
    await userEvent.type(field, 'X');
    await expect(sourceOf(canvas)).toBe('user.department == "SalesX"');
    await expect(canvas.getByRole('textbox', { name: 'Compared with' })).toHaveFocus();
    await userEvent.type(canvas.getByRole('textbox', { name: 'Compared with' }), 'YZ');
    await expect(sourceOf(canvas)).toBe('user.department == "SalesXYZ"');
  },
};

/** Escape closes a picker and hands focus back to the chip that opened it. */
export const EscapeReturnsFocus: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chip = canvas.getByRole('button', { name: 'Change attribute user.department' });
    await userEvent.click(chip);
    await canvas.findByRole('dialog', { name: 'Choose what to test' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.queryByRole('dialog')).not.toBeInTheDocument());
    await expect(chip).toHaveFocus();
  },
};

/** Escape closes a ⋯ menu and returns focus to its button. */
export const MenuEscapeReturnsFocus: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: /^More actions for/ });
    await userEvent.click(button);
    await canvas.findByRole('menu');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.queryByRole('menu')).not.toBeInTheDocument());
    await expect(button).toHaveFocus();
  },
};

/** Ignore case adds a lower-case step and lowers the text compared with. */
export const IgnoreCase: Story = {
  args: { initial: 'user.department == "Sales"' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = async (checked: boolean) => {
      const row = rowNamed(canvas, /department/);
      await userEvent.click(within(row).getAllByRole('button', { name: /^More actions for/ })[0]);
      const item = await canvas.findByRole('menuitemcheckbox', { name: /^Ignore case/ });
      await expect(item).toHaveAttribute('aria-checked', String(checked));
      await userEvent.click(item);
    };
    await toggle(false);
    await expect(sourceOf(canvas)).toBe('String.toLowerCase(user.department) == "sales"');
    await toggle(true);
    await expect(sourceOf(canvas)).toBe('user.department == "sales"');
  },
};

/** "Change to is not" flips the operator in place. */
export const MenuChangeTo: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await runMenuItem(canvas, rowNamed(canvas, /department/), /^Change to “is not”/);
    await expect(sourceOf(canvas)).toBe('user.department != "Sales"');
  },
};

/** Negate on a row with no inverse wraps it in a none-of group. */
export const MenuNegate: Story = {
  args: { initial: 'isMemberOfGroup("00gFAKE0000000000001") && user.title == "VP"' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await runMenuItem(canvas, rowNamed(canvas, /Membership|isMemberOf/), /^Negate/);
    await expect(sourceOf(canvas)).toBe(
      '!isMemberOfGroup("00gFAKE0000000000001") && user.title == "VP"',
    );
  },
};

const THREE = 'user.department == "Sales" && user.title == "VP" && user.countryCode == "US"';
const NESTED = 'user.department == "Sales" && (user.title == "VP" || user.userType == "Intern")';

/** A nested group's menu: Ungroup moves its rows into the parent. */
export const GroupUngroup: Story = {
  args: { initial: NESTED },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await runMenuItem(canvas, rowNamed(canvas, /^Group: any of/), /^Ungroup/);
    await expect(sourceOf(canvas)).toBe(
      'user.department == "Sales" && user.title == "VP" && user.userType == "Intern"',
    );
  },
};

/** A group's Delete removes it with everything inside. */
export const GroupDelete: Story = {
  args: { initial: NESTED },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await runMenuItem(canvas, rowNamed(canvas, /^Group: any of/), /^Delete group/);
    await expect(sourceOf(canvas)).toBe('user.department == "Sales"');
  },
};

/** Move out lifts a row out of its group, just after the group. */
export const MoveOut: Story = {
  args: { initial: NESTED },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await runMenuItem(canvas, rowNamed(canvas, /title/), /^Move out of/);
    await expect(sourceOf(canvas)).toBe(
      'user.department == "Sales" && user.userType == "Intern" && user.title == "VP"',
    );
  },
};

/** Moving a row down past a group puts it inside the group's start. */
export const MoveDownIntoGroup: Story = {
  args: { initial: NESTED },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await runMenuItem(canvas, rowNamed(canvas, /department/), /^Move down/);
    await expect(sourceOf(canvas)).toBe(
      'user.department == "Sales" || user.title == "VP" || user.userType == "Intern"',
    );
  },
};

/** A step with an argument opens its picker; the argument edits in place. */
export const StepArgument: Story = {
  args: { initial: 'String.substringBefore(user.email, "@") == "jsmith"' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /^part before/ }));
    const picker = await canvas.findByRole('dialog', { name: /^Step: part before/ });
    const arg = within(picker).getByRole('textbox');
    await userEvent.clear(arg);
    await userEvent.type(arg, '.');
    await expect(sourceOf(canvas)).toBe('String.substringBefore(user.email, ".") == "jsmith"');
    await userEvent.click(within(picker).getByRole('option', { name: /^Remove this step/ }));
    await expect(sourceOf(canvas)).toBe('user.email == "jsmith"');
  },
};

/** Adding a step that takes an argument opens that step's picker next. */
export const AddStepWithArgument: Story = {
  args: { initial: 'user.email == "jsmith"' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Change attribute user.email' }));
    const picker = await canvas.findByRole('dialog', { name: 'Choose what to test' });
    await userEvent.type(within(picker).getByRole('combobox'), 'part after');
    await userEvent.click(await canvas.findByRole('option', { name: /^Part after/ }));
    await expect(sourceOf(canvas)).toBe('String.substringAfter(user.email, "") == "jsmith"');
    await canvas.findByRole('dialog', { name: /^Step: part after/ });
  },
};

/** "is one of" holds a list: one field per item, × to remove, + value to add. */
export const ListValues: Story = {
  args: { initial: 'Arrays.contains({"a", "b"}, user.department)' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('combobox', { name: 'Operator' })).toHaveDisplayValue(
      'is one of',
    );
    await userEvent.click(canvas.getByRole('button', { name: '+ value' }));
    await expect(sourceOf(canvas)).toBe('Arrays.contains({"a", "b", ""}, user.department)');
    await userEvent.click(canvas.getByRole('button', { name: 'Remove “a”' }));
    await expect(sourceOf(canvas)).toBe('Arrays.contains({"b", ""}, user.department)');
  },
};

/** Join with more text, then + part. */
export const JoinParts: Story = {
  args: { initial: 'user.department == "Sales"' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /^More choices for Compared with/ }));
    await userEvent.click(await canvas.findByRole('option', { name: /^Join with more text/ }));
    await expect(sourceOf(canvas)).toBe('user.department == "Sales" + ""');
  },
};

/** Switching a membership to "a group whose name starts with" writes the name function. */
export const MembershipByName: Story = {
  args: { initial: 'isMemberOfGroup("00gFAKE0000000000001")' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.selectOptions(
      canvas.getByRole('combobox', { name: 'Match groups by' }),
      'a group whose name starts with',
    );
    await expect(sourceOf(canvas)).toBe('isMemberOfGroupNameStartsWith("Sales")');
  },
};

/** A pending row can be discarded; the text never changed. */
export const PendingDiscard: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: '+ Add condition' }));
    await userEvent.click(canvas.getByRole('tab', { name: 'Structure' }));
    await userEvent.click(await canvas.findByRole('option', { name: /^Group: none of/ }));
    await canvas.findByRole('dialog', { name: 'Choose what to test' });
    await userEvent.keyboard('{Escape}');
    await userEvent.click(canvas.getByRole('button', { name: 'Discard this condition' }));
    await expect(canvas.queryByText('Choose what to test to finish this condition.')).toBeNull();
    await expect(sourceOf(canvas)).toBe('user.department == "Sales"');
  },
};

/** Group mode changes in a nested group. */
export const NestedMode: Story = {
  args: { initial: NESTED },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const group = rowNamed(canvas, /^Group: any of/);
    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Match' }), 'all');
    await expect(sourceOf(canvas)).toBe(
      'user.department == "Sales" && (user.title == "VP" && user.userType == "Intern")',
    );
  },
};

/** Changing the root's mode. */
export const RootMode: Story = {
  args: { initial: 'user.department == "Sales" && user.title == "VP"' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.selectOptions(canvas.getAllByRole('combobox', { name: 'Match' })[0], 'any');
    await expect(sourceOf(canvas)).toBe('user.department == "Sales" || user.title == "VP"');
  },
};

/** Fire a drag from a row's handle and drop it on a target at a height. */
const drag = (handle: HTMLElement, target: HTMLElement, at: 'top' | 'bottom' | 'middle') => {
  const dataTransfer = new DataTransfer();
  fireEvent.dragStart(handle, { dataTransfer });
  const rect = target.getBoundingClientRect();
  const clientY =
    at === 'top' ? rect.top + 1 : at === 'bottom' ? rect.bottom - 1 : rect.top + rect.height / 2;
  fireEvent.dragOver(target, { dataTransfer, clientY });
  fireEvent.drop(target, { dataTransfer, clientY });
  fireEvent.dragEnd(handle, { dataTransfer });
};

/** Dropping on the top half of a row puts the dragged row before it. */
export const DragBefore: Story = {
  args: { initial: THREE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const handle = canvas.getByRole('img', { name: /^Drag to move Condition: user\.countryCode/ });
    drag(handle, rowNamed(canvas, /department/), 'top');
    await expect(sourceOf(canvas)).toBe(
      'user.countryCode == "US" && user.department == "Sales" && user.title == "VP"',
    );
  },
};

/** Dropping on the bottom half puts it after. */
export const DragAfter: Story = {
  args: { initial: THREE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const handle = canvas.getByRole('img', { name: /^Drag to move Condition: user\.department/ });
    drag(handle, rowNamed(canvas, /title/), 'bottom');
    await expect(sourceOf(canvas)).toBe(
      'user.title == "VP" && user.department == "Sales" && user.countryCode == "US"',
    );
  },
};

/** Dropping on "+ Add condition" puts the row at the group's end. */
export const DragToEnd: Story = {
  args: { initial: THREE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const handle = canvas.getByRole('img', { name: /^Drag to move Condition: user\.department/ });
    const add = canvas.getByRole('button', { name: '+ Add condition' }).closest('li');
    if (!add) throw new Error('no add row');
    drag(handle, add, 'middle');
    await expect(sourceOf(canvas)).toBe(
      'user.title == "VP" && user.countryCode == "US" && user.department == "Sales"',
    );
  },
};

/** Dropping on a group's header puts the row inside it, first. */
export const DragIntoGroup: Story = {
  args: { initial: NESTED },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const handle = canvas.getByRole('img', { name: /^Drag to move Condition: user\.department/ });
    const group = rowNamed(canvas, /^Group: any of/);
    const head = within(group).getAllByRole('img', { name: /^Drag to move Group/ })[0]
      .parentElement;
    if (!head) throw new Error('no header');
    drag(handle, head, 'bottom');
    await expect(sourceOf(canvas)).toBe(
      'user.department == "Sales" || user.title == "VP" || user.userType == "Intern"',
    );
  },
};

/** A group cannot be dropped into itself: the drop is refused and the text is untouched. */
export const DragGroupIntoItself: Story = {
  args: { initial: NESTED },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const group = rowNamed(canvas, /^Group: any of/);
    const handle = within(group).getAllByRole('img', { name: /^Drag to move Group/ })[0];
    const inner = rowNamed(canvas, /title/);
    drag(handle, inner, 'top');
    await expect(sourceOf(canvas)).toBe(NESTED);
  },
};

/** An unknown attribute is flagged on its row, with a link to choose another. */
export const UnknownAttribute: Story = {
  args: { initial: 'user.jobTitle == "VP"' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText(/“jobTitle” isn’t on the default user profile\./),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Choose another attribute' }));
    await canvas.findByRole('dialog', { name: 'Choose what to test' });
  },
};

/** Focused view: an edit inside keeps the view open. */
export const FocusedViewEdit: Story = {
  args: {
    initial:
      'user.department == "Sales" && (user.title == "VP" || (user.countryCode == "US" && (user.employeeNumber > 1000 || (user.isContractor == false && user.title == "Lead"))))',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /^Open the all of group/ }));
    const field = canvas.getAllByRole('textbox', { name: 'Compared with' }).at(-1);
    if (!field) throw new Error('no field');
    await userEvent.type(field, 'x');
    await expect(sourceOf(canvas)).toContain('user.title == "Leadx"');
    await expect(canvas.getByRole('navigation', { name: 'Group path' })).toBeInTheDocument();
  },
};

/** Escape in the add picker returns focus to "+ Add condition". */
export const AddEscapeReturnsFocus: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const add = canvas.getByRole('button', { name: '+ Add condition' });
    await userEvent.click(add);
    await canvas.findByRole('dialog', { name: 'Add a condition' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.queryByRole('dialog')).not.toBeInTheDocument());
    await expect(add).toHaveFocus();
  },
};

/** No condition yet: the editor offers + Add condition on an empty group. */
export const EmptyText: Story = {
  args: { initial: '' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: '+ Add condition' }));
    await userEvent.type(
      await canvas.findByRole('combobox', { name: /^Search attributes/ }),
      'title',
    );
    await userEvent.click(await canvas.findByRole('option', { name: /^Title/ }));
    await expect(sourceOf(canvas)).toBe('user.title == ""');
  },
};

/** A mapping's Use value is set by picking an attribute. */
export const MappingUsePick: Story = {
  args: { initial: 'user.firstName', surface: 'profileMapping', mappingTarget: 'appuser.username' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Change attribute user.firstName' }));
    await userEvent.type(await canvas.findByRole('combobox'), 'login');
    await userEvent.click(await canvas.findByRole('option', { name: /^Username/ }));
    await expect(sourceOf(canvas)).toBe('user.login');
  },
};

/** A group search that fails says so. */
export const GroupSearchFails: Story = {
  args: {
    initial: 'isMemberOfGroup("00gFAKE0000000000001")',
    searchGroups: () => Promise.reject(new Error('offline')),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: '+ Group' }));
    await userEvent.type(await canvas.findByRole('combobox', { name: /^Search groups/ }), 'Sup');
    await expect(await canvas.findByText(/Group search did not answer/)).toBeInTheDocument();
  },
};
