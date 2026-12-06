import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { attributesFromSchema } from '../../../shared/rules/builder/suggest';
import { userProfileTypes } from '../../../shared/rules/builder/tree/schema';
import { DEMO_USER_PROFILE_SCHEMA } from '../../demo/profileSchema';
import CustomExpressionDraft from './CustomExpressionDraft';

/** The draft editor for an app sign-in rule's custom expression. */
const meta = {
  title: 'Components/App screens/Policies/CustomExpressionDraft',
  component: CustomExpressionDraft,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The sentence editor on the `appSignIn` surface and a text field over one local copy ' +
          'of the expression, with **Copy expression**. Edits are written in Identity Engine ' +
          'EL (`user.profile.x.contains(…)`, `user.isMemberOf({…})`). Nothing is saved to ' +
          'Okta; the admin pastes the draft into the rule.',
      },
    },
  },
  args: {
    initial: "security.risk.level == 'HIGH' || user.profile.department == 'Finance'",
    schema: {
      types: userProfileTypes(DEMO_USER_PROFILE_SCHEMA),
      userAttributes: attributesFromSchema(DEMO_USER_PROFILE_SCHEMA),
    },
  },
} satisfies Meta<typeof CustomExpressionDraft>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A two-condition expression, ready to edit. */
export const Default: Story = {};

/** Editing the text updates the draft; Reset returns to the rule's expression. */
export const EditAndReset: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByLabelText('Expression text');
    const reset = canvas.getByRole('button', { name: 'Reset to the rule’s expression' });
    await expect(reset).toBeDisabled();
    await userEvent.clear(field);
    await userEvent.type(field, "session.amr.contains('mfa')");
    await expect(reset).toBeEnabled();
    await userEvent.click(reset);
    await expect(field).toHaveValue(
      "security.risk.level == 'HIGH' || user.profile.department == 'Finance'",
    );
  },
};
