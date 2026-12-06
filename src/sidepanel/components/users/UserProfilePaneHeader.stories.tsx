import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import UserProfilePaneHeader, {
  type ProfileDisplayCustomizeControls,
  type ProfileEditControls,
} from './UserProfilePaneHeader';

/** The edit cluster in its resting, nothing-typed-yet state. */
const controls: ProfileEditControls = {
  canEdit: true,
  isEditing: false,
  changeCount: 0,
  hasInvalid: false,
  onBeginEdit: fn(),
  onCancelEdit: fn(),
  onSave: fn(),
};

/** Customization offered, not under way: the gear is live and the rows are read-only. */
const customize: ProfileDisplayCustomizeControls = {
  isCustomizing: false,
  onBegin: fn(),
  onCommit: fn(),
  onCancel: fn(),
};

/** The Profile pane's header strip: what is shown, the display gear, and the edit verbs. */
const meta = {
  title: 'Components/App screens/Users/UserProfilePaneHeader',
  component: UserProfilePaneHeader,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          "The Profile pane's top strip: a constant summary sentence, and beside it a cluster that names the mode — **Edit** plus the gear in read mode, **Cancel + Save** with a dirty count in value-edit mode, a `Customizing display` badge in customize mode.\n\n" +
          'A verb that cannot act is **absent, not disabled**: no Edit when nothing is editable, no gear mid-draft or while customizing. Save refuses an empty or invalid edit, and the line beside it always says why.',
      },
    },
  },
  argTypes: {
    shown: { description: 'How many attributes the filter and configuration leave on screen.' },
    total: { description: 'How many distinct attributes the profile has in total.' },
    ruleReadCount: { description: 'How many of the shown attributes a granting rule reads.' },
    customize: {
      description: 'The display-customization mode flag and verbs. Absent renders no gear at all.',
    },
    edit: { description: 'The edit verbs; absent on a surface that does not offer editing.' },
  },
  args: {
    shown: 12,
    total: 21,
    ruleReadCount: 2,
    customize,
  },
  decorators: [
    (Story: () => React.ReactElement) => (
      <div className="bg-canvas p-4">
        {/* The rung wraps the panes in one white card; the strip itself is chromeless. */}
        <div className="rounded-md border border-neutral-200 bg-white">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof UserProfilePaneHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * A surface that does not offer editing at all — the Compare view's read-only
 * columns, or the pane before the org's schema has arrived. Summary and gear only.
 */
export const ReadOnly: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    await expect(
      canvas.getByRole('button', { name: 'Configure attribute display' }),
    ).toBeInTheDocument();
  },
};

/**
 * Editing is offered, but this profile has nothing editable — the button is gone
 * rather than dead.
 */
export const NothingEditable: Story = {
  args: { edit: { ...controls, canEdit: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  },
};

/** At least one attribute can be edited, so the verb is offered beside the gear — and pressing it begins the edit. */
export const Editable: Story = {
  args: { edit: controls },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const edit = canvas.getByRole('button', { name: 'Edit' });
    await expect(edit).toBeEnabled();

    await userEvent.click(edit);
    await expect(args.edit?.onBeginEdit).toHaveBeenCalledTimes(1);

    await userEvent.click(canvas.getByRole('button', { name: 'Configure attribute display' }));
    await expect(args.customize?.onBegin).toHaveBeenCalledTimes(1);
  },
};

/**
 * Edit mode, nothing typed. Save is disabled and the line beside it says so — the
 * state a bare disabled button would leave unexplained.
 */
export const EditingClean: Story = {
  args: { edit: { ...controls, isEditing: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Save' })).toBeDisabled();
    await expect(canvas.getByText('No changes yet')).toBeInTheDocument();
  },
};

/** Two attributes drafted: the count names what Save would write, and Save is live. */
export const EditingDirty: Story = {
  args: { edit: { ...controls, isEditing: true, changeCount: 2 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('2 changes')).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Save' })).toBeEnabled();
  },
};

/** One change, singular — the count never says "changes" for one. */
export const EditingOneChange: Story = {
  args: { edit: { ...controls, isEditing: true, changeCount: 1 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('1 change')).toBeInTheDocument();
  },
};

/**
 * A drafted value fails validation. Save refuses even though there are changes,
 * and the reason is stated ahead of the count rather than instead of the button.
 */
export const EditingInvalid: Story = {
  args: { edit: { ...controls, isEditing: true, changeCount: 2, hasInvalid: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Save' })).toBeDisabled();
    await expect(canvas.getByText('Fix the highlighted values')).toBeInTheDocument();
  },
};

/**
 * Customize mode: the rows below have become the display editor, so the header carries
 * the mode and nothing else.
 */
export const Customizing: Story = {
  args: { edit: controls, customize: { ...customize, isCustomizing: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Customizing display')).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole('button', { name: 'Configure attribute display' }),
    ).not.toBeInTheDocument();
  },
};

/**
 * A surface with no customization wired at all — no gear, rather than a gear
 * that would do nothing.
 */
export const NoCustomization: Story = {
  args: { customize: undefined, edit: controls },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByRole('button', { name: 'Configure attribute display' }),
    ).not.toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Edit' })).toBeEnabled();
  },
};

/** The 360px floor: the edit cluster wraps onto its own row rather than being squeezed. */
export const Narrow: Story = {
  args: { edit: { ...controls, isEditing: true, changeCount: 2 } },
  parameters: { viewport: { value: 'sidepanelCompact' } },
};
