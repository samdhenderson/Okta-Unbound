import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { DEMO_USER_PROFILE_SCHEMA } from '../../demo/profileSchema';
import { attributesFromSchema } from '../../../shared/rules/builder/suggest';
import { userProfileTypes } from '../../../shared/rules/builder/tree/schema';
import PolicyRuleExpression from './PolicyRuleExpression';

/** An app sign-in rule's custom expression on the Policies tab. */
const meta = {
  title: 'Components/App screens/Policies/PolicyRuleExpression',
  component: PolicyRuleExpression,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'An `ACCESS_POLICY` rule’s custom expression (`conditions.elCondition.condition`), ' +
          'read as sentences in the sentence editor’s words with every value as written, the ' +
          'expression itself beneath, and **Draft a change**, which edits a local copy to copy. ' +
          'Nothing here writes to Okta. A part the Identity Engine dialect does not read is ' +
          'kept as written with its reason; an `elCondition` that is not text is named as ' +
          'unreadable, never shown as none.',
      },
    },
  },
  args: {
    policyKind: 'app',
    // The fake org's profile schema, so `contains` on a profile attribute reads by its type.
    schema: {
      types: userProfileTypes(DEMO_USER_PROFILE_SCHEMA),
      userAttributes: attributesFromSchema(DEMO_USER_PROFILE_SCHEMA),
    },
    custom: {
      kind: 'expression',
      text: "device.profile.managed == true && (security.risk.level == 'LOW' || user.isMemberOf({'group.profile.name': 'IT', 'operator': 'EXACT'}))",
    },
  },
} satisfies Meta<typeof PolicyRuleExpression>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Device, risk and membership, nested as Okta's documented examples write them. */
export const DeviceRiskAndMembership: Story = {};

/** One condition: step up on high risk. */
export const SingleCondition: Story = {
  args: { custom: { kind: 'expression', text: "security.risk.level == 'HIGH'" } },
};

/** Method calls on a profile attribute, read by its schema type. */
export const ProfileMethods: Story = {
  args: {
    custom: {
      kind: 'expression',
      text: "user.profile.department.toLowerCase().contains('sales') && user.status == 'ACTIVE'",
    },
  },
};

/** A part the dialect does not read stays as written, with its reason. */
export const KeptPart: Story = {
  args: {
    custom: {
      kind: 'expression',
      text: "user.getGroups({'group.type': 'APP_GROUP'}).size() > 0 && security.risk.level != 'HIGH'",
    },
  },
};

/** An `elCondition` whose condition is not text: named, never shown as none. */
export const Unreadable: Story = {
  args: { custom: { kind: 'unreadable' } },
};

/** **Draft a change** opens the editor over a local copy, with Copy. */
export const Drafting: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Draft a change' }));
    await expect(canvas.getByTestId('custom-expression-draft')).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Copy expression' })).toBeEnabled();
    await expect(canvas.getByRole('button', { name: 'Close the draft' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  },
};

/** The Okta account management policy's rule: it reads the request's operation and authenticator. */
export const AccountManagement: Story = {
  args: {
    policyKind: 'accountManagement',
    custom: {
      kind: 'expression',
      text: "accessRequest.authenticator.key == 'okta_password' && accessRequest.operation == 'recover'",
    },
  },
};

/** A policy that does not state its kind: read neutrally, and no draft offered. */
export const KindNotStated: Story = {
  args: {
    policyKind: undefined,
    custom: { kind: 'expression', text: "security.risk.level == 'HIGH'" },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: 'Draft a change' })).toBeNull();
  },
};

/** An `elCondition` set to an empty expression: named empty, never as everyone matching. */
export const Blank: Story = {
  args: { custom: { kind: 'blank' } },
};
