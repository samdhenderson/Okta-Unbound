import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import AttributionChip from './AttributionChip';
import { USER_ITEMS, GROUP_ITEMS } from './entityActivity.fixtures';
import type { ActorAttribution } from '../../activity/actorAttribution';

const byClass = (cls: ActorAttribution['actorClass']) =>
  [...USER_ITEMS, ...GROUP_ITEMS].find((item) => item.attribution.actorClass === cls)!.attribution;

/** Who or what performed an event: the class of actor, its evidence, and the actor named. */
const meta = {
  title: 'Components/App screens/Activity/AttributionChip',
  component: AttributionChip,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: { attribution: byClass('workflows') },
} satisfies Meta<typeof AttributionChip>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Okta Workflows, through the account that authorized its connection. */
export const Workflows: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Workflows')).toHaveAttribute(
      'title',
      expect.stringContaining('Azuqua'),
    );
    await expect(canvas.getByText('via svc-workflows@example.com')).toBeVisible();
  },
};

/** A group rule: the rule links to its page. */
export const GroupRule: Story = { args: { attribution: byClass('group-rule') } };

/** An API token, by id, and its owner. */
export const ApiToken: Story = { args: { attribution: byClass('api-token') } };

/** A person. */
export const Person: Story = { args: { attribution: byClass('person') } };

/** The page's own user, acting on themself. */
export const Self: Story = { args: { attribution: byClass('self') } };

/** Okta itself, with no rule recorded. */
export const Okta: Story = {
  args: {
    attribution: {
      actorClass: 'okta-system',
      evidence: { code: 'actor-type', actorType: 'SystemPrincipal' },
      actor: { id: '0oaFAKEsystem', type: 'SystemPrincipal', name: 'Okta System' },
    },
  },
};

/** This panel's own write, matched by request id. */
export const Unbound: Story = { args: { attribution: byClass('this-extension') } };

/** An actor type the panel does not classify: no chip, the raw type shown. */
export const Unclassified: Story = {
  args: {
    attribution: {
      actorClass: 'unclassified',
      evidence: { code: 'actor-type-unmapped', actorType: 'PublicClientApp' },
      actor: { id: '0oaFAKEclient', type: 'PublicClientApp', name: 'HR sync' },
    },
  },
};
