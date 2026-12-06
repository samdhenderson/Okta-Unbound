import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import RuleBuilderActionBar from './RuleBuilderActionBar';

const rule = { name: 'Engineering – Auto-assign by department' };

/** The builder rung's strip: Save or Create when offered, Copy expression always. */
const meta = {
  title: 'Components/App screens/Rules/Builder/RuleBuilderActionBar',
  component: RuleBuilderActionBar,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The condition builder’s verbs. **Save** (an existing rule) or **Create** (a new ' +
          'one) leads as the `primary` — only when the rung’s save gate offers it; otherwise ' +
          'it is omitted, never disabled, and the rung states why once in the Condition ' +
          'section. **Copy expression** is always here, `secondary`, and copies even text ' +
          'that does not parse.\n\n' +
          '**Save & activate** (inactive rule) and **Create & activate** turn the rule on, ' +
          'which adds everyone who matches and is not undone by deactivating it again, so both ' +
          'start behind **More**. Every write verb opens the `VerbRunner` confirm first.',
      },
    },
  },
  args: {
    rule,
    getExpression: () => 'user.department == "Engineering"',
    canCopy: true,
    isRunning: false,
    // Nothing scrolls in a story, so the strip renders at its resting geometry.
    sticky: false,
  },
  argTypes: {
    rule: { description: 'The rule being edited; `null` for a new rule. Names the strip.' },
    getExpression: { description: 'The editor text, read when **Copy expression** is pressed.' },
    canCopy: {
      description: 'Whether there is any text to copy. With none, Copy expression is omitted.',
    },
    onSave: { description: 'Opens the save confirm. Omitted while Save is not offered.' },
    onSaveAndActivate: {
      description: 'Opens the save confirm with activation. Inactive rules only.',
    },
    onUndo: { description: 'Steps the draft back one edit. Omitted with no earlier edit.' },
    onRedo: { description: 'Steps the draft forward. Omitted until an edit is undone.' },
    onDiscard: {
      description: 'Drops the draft, after the confirm. Omitted when there is no draft.',
    },
    onCreate: { description: 'Opens the create confirm. Omitted while Create is not offered.' },
    onCreateAndActivate: { description: 'Opens the create confirm with activation.' },
    isRunning: { description: 'Whether a save or create is in flight.' },
    sticky: { description: 'Pin the strip below the header.' },
  },
} satisfies Meta<typeof RuleBuilderActionBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An active rule with a changed condition: Save leads, Copy follows, no tier. */
export const SaveOffered: Story = {
  args: { onSave: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.onSave).toHaveBeenCalledTimes(1);
    await expect(canvas.getByRole('button', { name: 'Copy expression' })).toBeEnabled();
    await expect(canvas.queryByRole('button', { name: 'More' })).not.toBeInTheDocument();
  },
};

/** An inactive rule: Save in the row, and Save & activate behind **More**. */
export const SaveAndActivateInTier: Story = {
  args: { onSave: fn(), onSaveAndActivate: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'More' }));
    const activate = canvas.getByRole('button', { name: 'Save & activate' });
    await expect(activate).toHaveAttribute('title', expect.stringMatching(/removes no one/));
    await userEvent.click(activate);
    await expect(args.onSaveAndActivate).toHaveBeenCalledTimes(1);
  },
};

/** Save withheld (unverified fact, unparseable text, nothing changed): Copy alone, no `primary`. */
export const SaveWithheld: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Copy expression' })).toBeEnabled();
  },
};

/** A new rule whose draft carries a name and targets: Create leads, Create & activate in the tier. */
export const NewRuleCreate: Story = {
  args: { rule: null, onCreate: fn(), onCreateAndActivate: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('group', { name: 'Actions for the new rule' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Create' }));
    await expect(args.onCreate).toHaveBeenCalledTimes(1);
  },
};

/** An empty editor: Copy expression is omitted until there is text, never shown disabled. */
export const NothingToCopy: Story = {
  args: { rule: null, canCopy: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: 'Copy expression' })).toBeNull();
  },
};

/** A save in flight: the leading verb shows it. */
export const Saving: Story = {
  args: { onSave: fn(), isRunning: true },
};

/** The 360px floor: Save and Copy share the row. */
export const Narrow: Story = {
  args: { onSave: fn(), onSaveAndActivate: fn() },
  parameters: { viewport: { value: 'sidepanelCompact' } },
};

/** Undo edit and Redo edit are reversible row verbs: pressed once, no confirm. */
export const UndoRedo: Story = {
  args: { onSave: fn(), onUndo: fn(), onRedo: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Undo edit' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Redo edit' }));
    await expect(args.onUndo).toHaveBeenCalledTimes(1);
    await expect(args.onRedo).toHaveBeenCalledTimes(1);
  },
};

/** With no history to step through, neither verb is on the strip. */
export const NoHistory: Story = {
  args: { onSave: fn() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: 'Undo edit' })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Redo edit' })).not.toBeInTheDocument();
  },
};

/** Discard draft sits behind More and asks first; the confirm states the consequence. */
export const DiscardConfirm: Story = {
  args: { onSave: fn(), onDiscard: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'More' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Discard draft' }));
    await expect(args.onDiscard).not.toHaveBeenCalled();
    const dialog = within(await within(document.body).findByRole('dialog'));
    await expect(dialog.getByText(/cannot be undone/)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Discard draft' }));
    await expect(args.onDiscard).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(within(document.body).queryByRole('dialog')).toBeNull());
  },
};
